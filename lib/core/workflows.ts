import { NotFoundError, type Repo } from "@/lib/db/repo";
import type { LLMClient } from "@/lib/llm/client";
import { rubricForCategory } from "@/lib/llm/rubrics";
import type { GradeOutput } from "@/lib/llm/schemas";
import type { CallContext } from "@/lib/llm/types";
import { updateCompetency } from "./competency";
import { labelFacts, labelStories } from "./facts";
import { gradeExchange, GRADER_VERSION, rewriteAnswer } from "./grading";
import { extractStories, parseJob, parseResume } from "./ingest";
import { generateQuestions, type InterviewType } from "./questions";

/**
 * Multi-step flows used by the API routes. Each takes the LLM client, a
 * profile-scoped repo and the call context, so tests can run them with
 * MockTransport + MemoryRepo.
 */
export type Ctx = { llm: LLMClient; repo: Repo; ctx: CallContext; log?: (event: string, f: Record<string, unknown>) => void };

/** Resume text → saved resume, facts, and draft (unverified) stories. */
export async function ingestResume({ llm, repo, ctx }: Ctx, rawText: string) {
  const { redactedText, redactionCounts, parsed } = await parseResume(llm, ctx, rawText);
  const { id: resumeId } = await repo.saveResume(redactedText, parsed);
  const facts = await repo.replaceFacts(
    resumeId,
    parsed.facts.map((f) => ({ statement: f.statement, sourceRef: f.source })),
  );
  const { stories } = await extractStories(llm, ctx, facts);
  // Re-ingesting replaces unconfirmed drafts; confirmed and hand-written stories stay.
  await repo.deleteUnverifiedResumeStories();
  const saved = await repo.insertStories(
    stories.map((s) => ({
      title: s.title,
      situation: s.situation,
      task: s.task,
      action: s.action,
      result: s.result,
      metrics: s.metrics,
      competencies: s.competencies,
      source: "resume" as const,
      verified: false,
    })),
  );
  return { resumeId, redactionCounts, factCount: facts.length, stories: saved };
}

export async function ingestJob(
  { llm, repo, ctx }: Ctx,
  input: { jdText: string; interviewType: string | null; interviewDate: string | null },
) {
  const { parsed } = await parseJob(llm, ctx, input.jdText);
  return repo.createJob({ jdRaw: input.jdText, parsed, interviewType: input.interviewType, interviewDate: input.interviewDate });
}

export class SessionInProgressError extends Error {
  constructor() {
    super("Finish the interview before grading it.");
    this.name = "SessionInProgressError";
  }
}

export class MissingJobError extends Error {
  constructor() {
    super("Job not found or not parsed");
    this.name = "MissingJobError";
  }
}

export async function generateAndSaveQuestions(
  { llm, repo, ctx }: Ctx,
  input: { jobId: string; type: InterviewType; count: number; difficulty: 1 | 2 | 3 },
) {
  const job = await repo.getJob(input.jobId);
  if (!job?.parsed) throw new MissingJobError();
  const facts = await repo.listFacts();
  const existing = await repo.listQuestions({ jobId: job.id });
  const { questions } = await generateQuestions(llm, ctx, {
    job: job.parsed,
    facts,
    type: input.type,
    count: input.count,
    difficulty: input.difficulty,
    avoid: existing.map((q) => q.text),
  });
  return repo.insertQuestions(
    job.id,
    questions.map((q) => ({
      category: q.category,
      competency: q.competency,
      difficulty: q.difficulty,
      text: q.text,
      rationale: q.why_asked,
      source: "generated",
    })),
  );
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

export type StoredScores = Pick<GradeOutput, "scores" | "strengths" | "red_flags" | "answered_the_question">;

/**
 * Grades every answered question in a finished session (separate grader call,
 * then a grounded rewrite) and updates competency scores. Idempotent: questions
 * that already have a grade are skipped. A failure on one question doesn't
 * lose the others.
 */
export async function finishSession({ llm, repo, ctx, log }: Ctx, sessionId: string) {
  const session = await repo.getSession(sessionId);
  if (!session) throw new NotFoundError("Session");
  if (session.state.phase !== "done") throw new SessionInProgressError();

  const [turns, grades, questions, facts, stories, job] = await Promise.all([
    repo.listTurns(sessionId),
    repo.listGradesForSession(sessionId),
    repo.listQuestions({ ids: session.state.questionIds }),
    repo.listFacts(),
    repo.listStories(),
    session.jobId ? repo.getJob(session.jobId) : Promise.resolve(null),
  ]);
  const gradedTurnIds = new Set(grades.map((g) => g.turnId));
  const { labeled: labeledFacts } = labelFacts(facts);
  // Only confirmed stories may feed a rewrite.
  const { labeled: labeledStories } = labelStories(stories.filter((s) => s.verified));
  const callCtx: CallContext = { ...ctx, sessionId };

  const todo = questions
    .map((q) => {
      const qTurns = turns.filter((t) => t.questionId === q.id);
      const candidate = qTurns.filter((t) => t.role === "candidate");
      const anchor = candidate.at(-1);
      return { q, qTurns, candidate, anchor };
    })
    .filter((x) => x.anchor && !x.qTurns.some((t) => gradedTurnIds.has(t.id)));

  let failed = 0;
  let addUsd = 0;
  const competencyUpdates: { competency: string; score: number }[] = [];

  await mapLimit(todo, 2, async ({ q, qTurns, candidate, anchor }) => {
    try {
      const rubric = rubricForCategory(q.category);
      const exchange = qTurns.map((t) => ({ role: t.role, text: t.text }));
      const g = await gradeExchange(llm, callCtx, {
        rubric,
        question: { text: q.text, category: q.category, competency: q.competency },
        exchange,
        job: { company: job?.company ?? null, title: job?.title ?? null, level: job?.parsed?.level ?? null },
        facts: labeledFacts,
      });
      addUsd += g.usdCost;
      let rewrite: Awaited<ReturnType<typeof rewriteAnswer>> | null = null;
      try {
        rewrite = await rewriteAnswer(llm, callCtx, {
          question: { text: q.text, category: q.category },
          candidateText: candidate.map((t) => t.text).join("\n\n"),
          grade: g.grade,
          facts: labeledFacts,
          stories: labeledStories,
        });
        addUsd += rewrite.usdCost;
      } catch (err) {
        log?.("finish.rewrite_failed", { questionId: q.id, err: (err as Error).name });
      }
      const stored: StoredScores = {
        scores: g.grade.scores,
        strengths: g.grade.strengths,
        red_flags: g.grade.red_flags,
        answered_the_question: g.grade.answered_the_question,
      };
      await repo.insertGrade({
        turnId: anchor!.id,
        rubricVersion: rubric.version,
        promptVersion: GRADER_VERSION,
        scores: stored,
        overall: g.grade.overall,
        mainFix: g.grade.main_fix,
        rewrite: rewrite?.rewrite.rewrite ?? null,
        rewritePlaceholders: rewrite?.rewrite.placeholders ?? [],
        graderModel: g.model,
      });
      if (q.competency) competencyUpdates.push({ competency: q.competency, score: g.grade.overall });
    } catch (err) {
      failed++;
      log?.("finish.grade_failed", { questionId: q.id, err: (err as Error).name });
      // Budget exhaustion stops the whole run.
      if ((err as { code?: string }).code === "budget" || (err as Error).name === "BudgetExceededError") throw err;
    }
  });

  // Competency updates are applied sequentially so two grades for one competency both count.
  if (competencyUpdates.length) {
    const current = new Map((await repo.listCompetencyScores()).map((c) => [c.competency, c]));
    for (const u of competencyUpdates) {
      const next = updateCompetency(current.get(u.competency), u.competency, u.score);
      current.set(u.competency, next);
      await repo.upsertCompetencyScore(next);
    }
  }
  if (addUsd) await repo.updateSession(sessionId, { addUsd });

  return { graded: todo.length - failed, failed, skipped: questions.length - todo.length };
}
