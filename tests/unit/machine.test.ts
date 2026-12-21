import { describe, expect, it } from "vitest";
import { currentQuestionId, initialState, InvalidTransitionError, step, type MachineState } from "@/lib/core/interview/machine";

const ids = ["q1", "q2", "q3"];

function run(s: MachineState, ...decisions: ("followup" | "next" | "redirect")[]) {
  const effects: string[] = [];
  for (const d of decisions) {
    const r = step(s, { type: "answer", decision: d });
    s = r.state;
    effects.push(r.effect.type);
  }
  return { s, effects };
}

describe("interview state machine", () => {
  it("starts with intro and walks through questions to wrap", () => {
    const start = step(initialState(ids), { type: "start" });
    expect(start.effect).toEqual({ type: "intro_and_ask", index: 0 });
    expect(currentQuestionId(start.state)).toBe("q1");
    const { s, effects } = run(start.state, "next", "next", "next");
    expect(effects).toEqual(["ask", "ask", "wrap"]);
    expect(s.phase).toBe("done");
  });

  it("caps follow-ups per question even if the model always asks for one", () => {
    const start = step(initialState(ids, { maxFollowups: 2 }), { type: "start" }).state;
    const { s, effects } = run(start, "followup", "followup", "followup", "followup");
    expect(effects).toEqual(["followup", "followup", "ask", "followup"]);
    expect(currentQuestionId(s)).toBe("q2");
    expect(s.followupsUsed).toBe(1);
  });

  it("caps redirects separately", () => {
    const start = step(initialState(ids, { maxRedirects: 1 }), { type: "start" }).state;
    const { effects } = run(start, "redirect", "redirect");
    expect(effects).toEqual(["redirect", "ask"]);
  });

  it("stops at the hard turn cap", () => {
    const start = step(initialState(ids, { maxCandidateTurns: 2, maxFollowups: 5 }), { type: "start" }).state;
    const { s, effects } = run(start, "followup", "followup");
    expect(effects).toEqual(["followup", "wrap"]);
    expect(s.phase).toBe("done");
  });

  it("limits the number of questions", () => {
    expect(initialState(["a", "b", "c", "d"], { maxQuestions: 2 }).questionIds).toEqual(["a", "b"]);
  });

  it("rejects invalid transitions", () => {
    const s = initialState(ids);
    expect(() => step(s, { type: "answer", decision: "next" })).toThrow(InvalidTransitionError);
    const started = step(s, { type: "start" }).state;
    expect(() => step(started, { type: "start" })).toThrow(InvalidTransitionError);
    const ended = step(started, { type: "end" }).state;
    expect(ended.phase).toBe("done");
    expect(() => step(ended, { type: "end" })).toThrow(InvalidTransitionError);
  });

  it("wraps immediately with no questions", () => {
    expect(step(initialState([]), { type: "start" }).effect.type).toBe("wrap");
  });
});
