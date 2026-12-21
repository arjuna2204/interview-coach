import { describe, expect, it } from "vitest";
import { interviewTurn, startSession } from "@/lib/core/interview/session";
import { finishSession, generateAndSaveQuestions, ingestJob, ingestResume } from "@/lib/core/workflows";
import { MemoryRepo } from "@/lib/db/memory-repo";
import { installDefaultFixtures } from "@/lib/llm/fixtures/default";
import type { StoredScores } from "@/lib/core/workflows";
import { drain, testLLM } from "../support/llm";
import { SYNTHETIC_JD, SYNTHETIC_RESUME } from "../support/fixtures";

function setup() {
  const { client, transport, sink } = testLLM();
  installDefaultFixtures(transport);
  const repo = new MemoryRepo();
  const ctx = { mode: "personal" as const, profileId: repo.profileId };
  return { deps: { llm: client, repo, ctx }, transport, sink, repo };
}

describe("full personal-mode session (mock LLM)", () => {
  it("ingests, interviews, grades and rewrites end to end", async () => {
    const { deps, transport, repo, sink } = setup();

    // 1. Resume → redacted text, facts, unverified draft stories.
    const r = await ingestResume(deps, SYNTHETIC_RESUME);
    expect(r.redactionCounts).toMatchObject({ email: 1, phone: 1, url: 1 });
    const savedResume = await repo.getCurrentResume();
    expect(savedResume!.rawText).not.toMatch(/example\.com|555-0142|linkedin/);
    // The model never saw the contact details either.
    expect(JSON.stringify(transport.callsOf("parse_resume")[0].messages)).not.toMatch(/priya\.n@|555-0142/);
    expect(r.factCount).toBeGreaterThan(0);
    expect(r.stories.length).toBeGreaterThan(0);
    expect(r.stories.every((s) => !s.verified)).toBe(true);
    // Confirm one story so the rewriter can use it.
    await repo.updateStory(r.stories[0].id, { verified: true });

    // 2. Job + questions.
    const job = await ingestJob(deps, { jdText: SYNTHETIC_JD, interviewType: "behavioral", interviewDate: null });
    const qs = await generateAndSaveQuestions(deps, { jobId: job.id, type: "behavioral", count: 2, difficulty: 2 });
    expect(qs).toHaveLength(2);

    // 3. Interview: intro, short answer → follow-up, longer answer → next, answer → wrap.
    const session = await startSession(deps, { jobId: job.id, questionIds: qs.map((q) => q.id), interviewType: "behavioral", persona: "hr_screener" });
    const t0 = await interviewTurn(deps, deps.ctx, { sessionId: session.id });
    expect(t0.effect.type).toBe("intro_and_ask");
    expect(await drain(t0.deltas)).toContain(qs[0].text);

    const t1 = await interviewTurn(deps, deps.ctx, { sessionId: session.id, answer: "I rebuilt the credit report in SQL." });
    expect(t1.effect.type).toBe("followup");
    const followupText = await drain(t1.deltas);
    expect(followupText).not.toMatch(/\b[1-5]\s*\/\s*5|score|great answer/i);

    const long = "I rebuilt the monthly credit exposure report in SQL myself. ".repeat(6);
    const t2 = await interviewTurn(deps, deps.ctx, { sessionId: session.id, answer: long });
    expect(t2.effect.type).toBe("ask");
    await drain(t2.deltas);

    const t3 = await interviewTurn(deps, deps.ctx, { sessionId: session.id, answer: long });
    expect(t3.effect.type).toBe("wrap");
    await drain(t3.deltas);
    await t3.saved;
    const finished = await repo.getSession(session.id);
    expect(finished!.state.phase).toBe("done");
    expect(finished!.endedAt).toBeTruthy();
    expect(finished!.usdCost).toBeGreaterThan(0);

    // Interviewer and grader are separate calls; no grading during the interview.
    expect(transport.callsOf("grade")).toHaveLength(0);

    // 4. Grade + rewrite.
    const out = await finishSession(deps, session.id);
    expect(out).toEqual({ graded: 2, failed: 0, skipped: 0 });
    const grades = await repo.listGradesForSession(session.id);
    expect(grades).toHaveLength(2);
    const g = grades[0];
    expect(g.rubricVersion).toBe("behavioral.v1");
    expect(g.rewrite).toContain("[ADD METRIC");
    expect(g.rewritePlaceholders.length).toBeGreaterThan(0);
    expect(Object.keys((g.scores as StoredScores).scores)).toContain("structure");
    // The grader used the high-effort grader tier.
    expect(transport.callsOf("grade")[0].model).toBe("claude-opus-5-5");
    expect(transport.callsOf("grade")[0].effort).toBe("high");

    // Competencies updated; re-running finish is a no-op.
    expect((await repo.listCompetencyScores()).length).toBeGreaterThan(0);
    expect(await finishSession(deps, session.id)).toEqual({ graded: 0, failed: 0, skipped: 2 });

    // Traces carry no prompt or answer text.
    expect(JSON.stringify(sink.traces)).not.toMatch(/credit exposure report|priya/i);
  });

  it("re-ingesting keeps confirmed stories and replaces drafts", async () => {
    const { deps, repo } = setup();
    const first = await ingestResume(deps, SYNTHETIC_RESUME);
    await repo.updateStory(first.stories[0].id, { verified: true });
    await ingestResume(deps, SYNTHETIC_RESUME);
    const stories = await repo.listStories();
    expect(stories.filter((s) => s.verified)).toHaveLength(1);
    expect(stories.filter((s) => !s.verified)).toHaveLength(first.stories.length);
  });
});
