/**
 * Interviewer state machine (§6.7): INTRO → ASK → LISTEN → (FOLLOWUP ≤ max) → NEXT → … → WRAP.
 *
 * Pure and deterministic. The model only *suggests* followup / next / redirect;
 * this code enforces every cap, so a model that always says "followup" still
 * can't exceed the limits.
 */

export type Limits = {
  maxQuestions: number;
  maxFollowups: number; // per question
  maxRedirects: number; // per question (asks for answers/scores, off-topic)
  maxCandidateTurns: number; // whole session, a hard stop
};

export const DEFAULT_LIMITS: Limits = { maxQuestions: 6, maxFollowups: 2, maxRedirects: 2, maxCandidateTurns: 30 };

export type Phase = "not_started" | "awaiting_answer" | "done";

export type MachineState = {
  phase: Phase;
  questionIds: string[];
  index: number;
  followupsUsed: number;
  redirectsUsed: number;
  candidateTurns: number;
  limits: Limits;
};

export type Decision = "followup" | "next" | "redirect";

export type MachineEvent = { type: "start" } | { type: "answer"; decision: Decision } | { type: "end" };

export type Effect =
  | { type: "intro_and_ask"; index: number }
  | { type: "ask"; index: number }
  | { type: "followup"; index: number }
  | { type: "redirect"; index: number }
  | { type: "wrap" };

export class InvalidTransitionError extends Error {
  constructor(phase: Phase, event: MachineEvent["type"]) {
    super(`Can't ${event} when the interview is ${phase.replace("_", " ")}`);
    this.name = "InvalidTransitionError";
  }
}

export function initialState(questionIds: string[], limits: Partial<Limits> = {}): MachineState {
  const l = { ...DEFAULT_LIMITS, ...limits };
  return {
    phase: "not_started",
    questionIds: questionIds.slice(0, l.maxQuestions),
    index: 0,
    followupsUsed: 0,
    redirectsUsed: 0,
    candidateTurns: 0,
    limits: l,
  };
}

const done = (s: MachineState): { state: MachineState; effect: Effect } => ({
  state: { ...s, phase: "done" },
  effect: { type: "wrap" },
});

export function step(s: MachineState, e: MachineEvent): { state: MachineState; effect: Effect } {
  if (s.phase === "done") throw new InvalidTransitionError(s.phase, e.type);

  if (e.type === "end") return done(s);

  if (e.type === "start") {
    if (s.phase !== "not_started") throw new InvalidTransitionError(s.phase, e.type);
    if (s.questionIds.length === 0) return done(s);
    return { state: { ...s, phase: "awaiting_answer", index: 0 }, effect: { type: "intro_and_ask", index: 0 } };
  }

  // answer
  if (s.phase !== "awaiting_answer") throw new InvalidTransitionError(s.phase, e.type);
  const counted = { ...s, candidateTurns: s.candidateTurns + 1 };
  if (counted.candidateTurns >= s.limits.maxCandidateTurns) return done(counted);

  if (e.decision === "followup" && counted.followupsUsed < s.limits.maxFollowups) {
    return {
      state: { ...counted, followupsUsed: counted.followupsUsed + 1 },
      effect: { type: "followup", index: counted.index },
    };
  }
  if (e.decision === "redirect" && counted.redirectsUsed < s.limits.maxRedirects) {
    return {
      state: { ...counted, redirectsUsed: counted.redirectsUsed + 1 },
      effect: { type: "redirect", index: counted.index },
    };
  }

  // next (or a capped followup/redirect)
  const nextIndex = counted.index + 1;
  if (nextIndex >= counted.questionIds.length) return done({ ...counted, index: nextIndex });
  return {
    state: { ...counted, index: nextIndex, followupsUsed: 0, redirectsUsed: 0 },
    effect: { type: "ask", index: nextIndex },
  };
}

export function currentQuestionId(s: MachineState): string | null {
  return s.phase === "awaiting_answer" ? (s.questionIds[s.index] ?? null) : null;
}
