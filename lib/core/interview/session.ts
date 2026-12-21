import type { LLMClient } from "@/lib/llm/client";
import { LLMError } from "@/lib/llm/errors";
import {
  buildDecisionPrompt,
  buildVoicePrompt,
  INTERVIEWER_DECISION_VERSION,
  INTERVIEWER_VOICE_VERSION,
  PERSONAS,
  type ExchangeTurn,
  type PersonaId,
  type VoiceAction,
} from "@/lib/llm/prompts/interviewer.v1";
import { InterviewerDecision } from "@/lib/llm/schemas";
import type { CallContext } from "@/lib/llm/types";
import { NotFoundError, type QuestionRow, type Repo, type SessionRow, type TurnRow } from "@/lib/db/repo";
import { currentQuestionId, initialState, step, type Decision, type Effect, type Limits } from "./machine";

export const MAX_ANSWER_CHARS = 50_000;

export class AnswerTooLongError extends Error {
  constructor() {
    super(`Answers are limited to ${MAX_ANSWER_CHARS.toLocaleString()} characters.`);
    this.name = "AnswerTooLongError";
  }
}

export type Deps = { llm: LLMClient; repo: Repo; log?: (event: string, fields: Record<string, unknown>) => void };

export function isPersona(p: string): p is PersonaId {
  return p in PERSONAS;
}

export async function startSession(
  deps: Deps,
  input: { jobId: string | null; questionIds: string[]; interviewType: string; persona: PersonaId; limits?: Partial<Limits> },
): Promise<SessionRow> {
  if (!input.questionIds.length) throw new Error("A session needs at least one question");
  const qs = await deps.repo.listQuestions({ ids: input.questionIds });
  if (qs.length !== new Set(input.questionIds).size) throw new NotFoundError("Question");
  return deps.repo.createSession({
    jobId: input.jobId,
    interviewType: input.interviewType,
    persona: input.persona,
    state: initialState(input.questionIds, input.limits),
  });
}

function exchangeFor(turns: TurnRow[], questionId: string | null): ExchangeTurn[] {
  if (!questionId) return [];
  return turns.filter((t) => t.questionId === questionId).map((t) => ({ role: t.role, text: t.text }));
}

function toVoiceAction(effect: Effect, questions: Map<string, QuestionRow>, ids: string[], focus: string | null): VoiceAction {
  switch (effect.type) {
    case "intro_and_ask":
      return { type: "intro_and_ask", questionText: questions.get(ids[effect.index])!.text };
    case "ask":
      return { type: "ask", questionText: questions.get(ids[effect.index])!.text };
    case "followup":
      return { type: "followup", focus: focus || "the part of their answer that was least specific" };
    case "redirect":
      return { type: "redirect", focus: focus || "help with the answer" };
    case "wrap":
      return { type: "wrap" };
  }
}

export type TurnResult = {
  effect: Effect;
  /** Interviewer text deltas. Consume fully; the turn is saved when the stream ends. */
  deltas: AsyncIterable<string>;
  /** Resolves after the interviewer turn and new state are saved. */
  saved: Promise<{ phase: string }>;
};

/**
 * One interviewer turn. With no answer, starts the interview. With an answer,
 * saves it, asks the controller model whether to probe, applies the state
 * machine (which enforces caps), then streams the interviewer's words.
 */
export async function interviewTurn(
  deps: Deps,
  ctx: CallContext,
  input: { sessionId: string; answer?: string; durationMs?: number },
): Promise<TurnResult> {
  const { repo, llm } = deps;
  const session = await repo.getSession(input.sessionId);
  if (!session) throw new NotFoundError("Session");
  const questions = new Map((await repo.listQuestions({ ids: session.state.questionIds })).map((q) => [q.id, q]));
  let turns = await repo.listTurns(session.id);
  const persona: PersonaId = session.persona && isPersona(session.persona) ? session.persona : "hr_screener";
  const job = session.jobId ? await repo.getJob(session.jobId) : null;
  // Per-session budget: the caller sets the cap, spend so far comes from the session row.
  const callCtx: CallContext = {
    ...ctx,
    sessionId: session.id,
    sessionBudget: ctx.sessionBudget ? { maxUsd: ctx.sessionBudget.maxUsd, spentUsd: session.usdCost } : undefined,
  };
  let turnCost = 0;

  let transition: ReturnType<typeof step>;
  let focus: string | null = null;

  if (input.answer === undefined) {
    transition = step(session.state, { type: "start" });
  } else {
    const answer = input.answer.trim();
    if (answer.length > MAX_ANSWER_CHARS) throw new AnswerTooLongError();
    if (session.state.phase !== "awaiting_answer") {
      // Let the machine produce the right error.
      step(session.state, { type: "answer", decision: "next" });
    }
    const qid = currentQuestionId(session.state)!;
    const question = questions.get(qid)!;
    const candidateTurn = await repo.appendTurn({
      sessionId: session.id,
      role: "candidate",
      text: answer || "(no answer)",
      questionId: qid,
      isFollowup: session.state.followupsUsed + session.state.redirectsUsed > 0,
      durationMs: input.durationMs ?? null,
    });
    turns = [...turns, candidateTurn];

    let decision: Decision = "next";
    const followupsLeft = session.state.followupsUsed < session.state.limits.maxFollowups;
    const redirectsLeft = session.state.redirectsUsed < session.state.limits.maxRedirects;
    if (followupsLeft || redirectsLeft) {
      try {
        const { system, messages } = buildDecisionPrompt({
          questionText: question.text,
          questionCategory: question.category,
          exchange: exchangeFor(turns, qid),
          followupsUsed: session.state.followupsUsed,
        });
        const res = await llm.structured({
          callType: "interview_turn",
          promptVersion: INTERVIEWER_DECISION_VERSION,
          tier: "fast",
          system,
          messages,
          schema: InterviewerDecision,
          maxTokens: 400,
          effort: "low",
          timeoutMs: 15_000,
          ctx: callCtx,
        });
        decision = res.data.action;
        focus = res.data.focus;
        turnCost += res.usdCost;
      } catch (err) {
        // Budget errors must surface; a flaky controller just moves the interview on.
        if (!(err instanceof LLMError) || err.code === "budget") throw err;
        deps.log?.("interview.decision_failed", { code: err.code });
        decision = "next";
      }
    }
    transition = step(session.state, { type: "answer", decision });
  }

  const { state: nextState, effect } = transition;
  const voiceQuestionId = effect.type === "wrap" ? null : nextState.questionIds[effect.index];
  const voiceExchange =
    effect.type === "followup" || effect.type === "redirect" ? exchangeFor(turns, voiceQuestionId) : [];
  const { system, messages } = buildVoicePrompt({
    persona,
    company: job?.parsed?.company ?? job?.company ?? null,
    role: job?.parsed?.title ?? job?.title ?? null,
    exchange: voiceExchange,
    action: toVoiceAction(effect, questions, nextState.questionIds, focus),
  });

  const handle = await llm.streamText({
    callType: "interview_turn",
    promptVersion: INTERVIEWER_VOICE_VERSION,
    tier: "interviewer",
    system,
    messages,
    maxTokens: 300,
    effort: "low",
    timeoutMs: 30_000,
    ctx: callCtx,
  });

  let resolveSaved!: (v: { phase: string }) => void;
  let rejectSaved!: (e: unknown) => void;
  const saved = new Promise<{ phase: string }>((res, rej) => {
    resolveSaved = res;
    rejectSaved = rej;
  });
  saved.catch(() => {});

  async function* deltas() {
    for await (const d of handle.deltas) yield d;
    try {
      const done = await handle.done;
      await repo.appendTurn({
        sessionId: session!.id,
        role: "interviewer",
        text: done.text.trim(),
        questionId: voiceQuestionId,
        isFollowup: effect.type === "followup" || effect.type === "redirect",
        durationMs: null,
      });
      await repo.updateSession(session!.id, {
        state: nextState,
        addUsd: turnCost + done.usdCost,
        ...(nextState.phase === "done" ? { endedAt: new Date().toISOString() } : {}),
      });
      resolveSaved({ phase: nextState.phase });
    } catch (err) {
      rejectSaved(err);
      throw err;
    }
  }

  return { effect, deltas: deltas(), saved };
}

/** Ends the session early (the "End session" button). No model call. */
export async function endSession(deps: Deps, sessionId: string): Promise<SessionRow> {
  const session = await deps.repo.getSession(sessionId);
  if (!session) throw new NotFoundError("Session");
  if (session.state.phase === "done") return session;
  const { state } = step(session.state, { type: "end" });
  const endedAt = new Date().toISOString();
  await deps.repo.updateSession(sessionId, { state, endedAt });
  return { ...session, state, endedAt };
}
