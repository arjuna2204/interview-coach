import { describe, expect, it } from "vitest";
import { gradeExchange, rewriteAnswer } from "@/lib/core/grading";
import { extractStories, parseJob, NotAJobDescriptionError } from "@/lib/core/ingest";
import { interviewTurn, startSession } from "@/lib/core/interview/session";
import { finishSession } from "@/lib/core/workflows";
import { MemoryRepo } from "@/lib/db/memory-repo";
import { BudgetExceededError, LLMError } from "@/lib/llm/errors";
import { installDefaultFixtures } from "@/lib/llm/fixtures/default";
import { RUBRICS } from "@/lib/llm/rubrics";
import { drain, testLLM } from "../support/llm";

const ctx = { mode: "personal" as const, profileId: "p1" };
const answer = "I rebuilt the credit report in SQL and cut prep from 3 days to 1 day.";
const exchange = [
  { role: "interviewer" as const, text: "Tell me about a time you improved a process." },
  { role: "candidate" as const, text: answer },
];
const keys = RUBRICS.behavioral.criteria.map((c) => c.key);

function grade(quote: string) {
  return {
    scores: Object.fromEntries(keys.map((k) => [k, { evidence_quote: quote, reasoning: "r", score: 3 }])),
    overall: 3,
    main_fix: "Quantify the impact.",
    strengths: [],
    red_flags: [],
    answered_the_question: true,
  };
}

const gradeInput = {
  rubric: RUBRICS.behavioral,
  question: { text: "Tell me about a time you improved a process.", category: "behavioral", competency: "initiative" },
  exchange,
  job: { company: null, title: null, level: null },
  facts: [],
};

describe("grader evidence guard", () => {
  it("retries once when a quote isn't in the answer, then succeeds", async () => {
    const { client, transport } = testLLM();
    transport.enqueue("grade", grade("I single-handedly saved the bank"), grade("rebuilt the credit report in SQL"));
    const out = await gradeExchange(client, ctx, gradeInput);
    expect(out.grade.overall).toBe(3);
    const calls = transport.callsOf("grade");
    expect(calls).toHaveLength(2);
    expect(JSON.stringify(calls[1].messages)).toContain("not verbatim");
  });

  it("fails cleanly after two bad replies", async () => {
    const { client, transport } = testLLM();
    transport.enqueue("grade", grade("made up"), grade("still made up"));
    await expect(gradeExchange(client, ctx, gradeInput)).rejects.toMatchObject({ code: "schema_invalid" });
  });
});

describe("rewriter grounding guard", () => {
  const input = {
    question: { text: "Q", category: "behavioral" },
    candidateText: answer,
    grade: grade("x"),
    facts: [{ label: "F1", statement: "Coordinated a 4-person team." }],
    stories: [],
  };

  it("rejects invented numbers and unknown fact ids, then accepts a grounded rewrite", async () => {
    const { client, transport } = testLLM();
    transport.enqueue(
      "rewrite",
      { rewrite: "I cut prep by 80% for 12 teams.", used_fact_ids: ["F9"], placeholders: [] },
      {
        rewrite: "I led a 4-person effort and cut prep from 3 days to 1 day, saving [ADD METRIC: hours per month].",
        used_fact_ids: ["F1"],
        placeholders: [{ text: "[ADD METRIC: hours per month]", what_is_needed: "Hours saved" }],
      },
    );
    transport.enqueue("check_claims", { edits: [] });
    const out = await rewriteAnswer(client, ctx, input);
    expect(out.rewrite.used_fact_ids).toEqual(["F1"]);
    const retryMsg = JSON.stringify(transport.callsOf("rewrite")[1].messages);
    expect(retryMsg).toMatch(/80/);
    expect(retryMsg).toMatch(/F9/);
  });

  it("requires listed placeholders to match the text", async () => {
    const { client, transport } = testLLM();
    const bad = { rewrite: "Did it [ADD: what].", used_fact_ids: [], placeholders: [] };
    transport.enqueue("rewrite", bad, bad);
    await expect(rewriteAnswer(client, ctx, input)).rejects.toBeInstanceOf(LLMError);
  });
});

describe("claim check on rewrites", () => {
  const input = {
    question: { text: "Q", category: "behavioral" },
    candidateText: answer,
    grade: grade("x"),
    facts: [],
    stories: [],
  };
  const lie = "Those checks have paid off since.";
  const draft = { rewrite: `I rebuilt the credit report in SQL. ${lie}`, used_fact_ids: [], placeholders: [] };
  const edit = (replacement: string, placeholders: { text: string; what_is_needed: string }[] = []) => ({
    edits: [{ quote: lie, problem: "invented later success", replacement, placeholders }],
  });

  it("removes an unsupported claim and sends the checker only the candidate's own sources", async () => {
    const { client, transport } = testLLM();
    transport.enqueue("rewrite", draft);
    transport.enqueue("check_claims", edit(""));
    const out = await rewriteAnswer(client, ctx, input);
    expect(out.rewrite.rewrite).toBe("I rebuilt the credit report in SQL.");
    expect(out.claimsRemoved).toBe(1);
    // The grader's advice can contain example claims, so it must not look like a source.
    expect(JSON.stringify(transport.callsOf("check_claims")[0].messages)).not.toContain("Quantify the impact.");
  });

  it("turns a needed detail into a listed placeholder", async () => {
    const { client, transport } = testLLM();
    const gap = { text: "[ADD: what changed afterwards]", what_is_needed: "A real later result" };
    transport.enqueue("rewrite", draft);
    transport.enqueue("check_claims", edit(gap.text, [gap]));
    const out = await rewriteAnswer(client, ctx, input);
    expect(out.rewrite.rewrite).toBe(`I rebuilt the credit report in SQL. ${gap.text}`);
    expect(out.rewrite.placeholders).toEqual([gap]);
  });

  it("makes the checker retry if its own edit adds a claim, and never returns an unchecked rewrite", async () => {
    const { client, transport } = testLLM();
    transport.enqueue("rewrite", draft);
    transport.enqueue("check_claims", edit("Those checks caught 3 errors."), edit("Those checks impressed the CFO."));
    await expect(rewriteAnswer(client, ctx, input)).rejects.toMatchObject({ code: "schema_invalid" });
    expect(JSON.stringify(transport.callsOf("check_claims")[1].messages)).toMatch(/adds words not in the sentence.*caught/);
  });
});

describe("story extraction guard", () => {
  it("rejects stories with numbers not in any fact", async () => {
    const { client, transport } = testLLM();
    const story = (result: string) => ({
      stories: [{ title: "T", situation: "s", task: "t", action: "a", result, metrics: [], competencies: ["analytical"], fact_refs: ["F1"] }],
    });
    transport.enqueue("extract_stories", story("Saved $2m."), story("[ADD METRIC: savings]"));
    const out = await extractStories(client, ctx, [{ id: "uuid-1", statement: "Rebuilt a report." }]);
    expect(out.stories[0].factIds).toEqual(["uuid-1"]);
    expect(out.stories[0].hasPlaceholders).toBe(true);
  });
});

describe("job parser", () => {
  it("rejects text that isn't a job description", async () => {
    const { client, transport } = testLLM();
    installDefaultFixtures(transport);
    await expect(parseJob(client, ctx, "My favourite pasta recipe with tomatoes and garlic.")).rejects.toBeInstanceOf(NotAJobDescriptionError);
  });
});

describe("interviewer resilience", () => {
  async function session(repo: MemoryRepo, deps: { llm: ReturnType<typeof testLLM>["client"]; repo: MemoryRepo }) {
    const [q] = await repo.insertQuestions(null, [
      { category: "behavioral", competency: "teamwork", difficulty: 2, text: "Tell me about a team project.", rationale: null, source: "test" },
    ]);
    const s = await startSession(deps, { jobId: null, questionIds: [q.id], interviewType: "behavioral", persona: "hr_screener" });
    await drain((await interviewTurn(deps, ctx, { sessionId: s.id })).deltas);
    return s;
  }

  it("moves on if the controller call fails twice", async () => {
    const { client, transport } = testLLM();
    installDefaultFixtures(transport);
    const repo = new MemoryRepo("p1");
    const deps = { llm: client, repo };
    const s = await session(repo, deps);
    transport.enqueue("interview_turn", "not json", "still not json");
    const t = await interviewTurn(deps, ctx, { sessionId: s.id, answer: "short" });
    expect(t.effect.type).toBe("wrap");
    await drain(t.deltas);
  });

  it("enforces the per-session budget", async () => {
    const { client, transport } = testLLM();
    installDefaultFixtures(transport);
    const repo = new MemoryRepo("p1");
    const deps = { llm: client, repo };
    const s = await session(repo, deps);
    await repo.updateSession(s.id, { addUsd: 5 });
    await expect(
      interviewTurn(deps, { ...ctx, sessionBudget: { maxUsd: 3, spentUsd: 0 } }, { sessionId: s.id, answer: "hi" }),
    ).rejects.toBeInstanceOf(BudgetExceededError);
  });

  it("refuses to grade a session in progress", async () => {
    const { client, transport } = testLLM();
    installDefaultFixtures(transport);
    const repo = new MemoryRepo("p1");
    const s = await session(repo, { llm: client, repo });
    await expect(finishSession({ llm: client, repo, ctx }, s.id)).rejects.toThrow(/Finish the interview/);
  });
});
