import { describe, expect, it } from "vitest";
import { z } from "zod";
import { MemorySpendStore, SpendCapGuard } from "@/lib/llm/budget";
import { LLMClient, type StructuredCall } from "@/lib/llm/client";
import { BudgetExceededError, LLMError } from "@/lib/llm/errors";
import { MemoryTraceSink } from "@/lib/llm/trace-sinks";
import { MockTransport } from "@/lib/llm/transports/mock";
import type { CallContext } from "@/lib/llm/types";

const Schema = z.object({ score: z.number().int().min(1).max(5), reason: z.string() });

function setup(opts: { store?: MemorySpendStore; failTrace?: boolean } = {}) {
  const transport = new MockTransport();
  const sink = new MemoryTraceSink();
  const errors: string[] = [];
  let t = 1000;
  const store = opts.store ?? new MemorySpendStore();
  const client = new LLMClient({
    transport,
    models: { interviewer: "claude-sonnet-5-5", grader: "claude-opus-5-5", fast: "claude-haiku-5-5" },
    traceSink: opts.failTrace
      ? { write: async () => Promise.reject(new Error("db down")) }
      : sink,
    budget: new SpendCapGuard(store, { personalMonthlyCapUsd: 10 }),
    now: () => (t += 50),
    onInternalError: (m) => errors.push(m),
  });
  return { client, transport, sink, errors, store };
}

function call(ctx: CallContext = { mode: "personal", profileId: "p1" }): StructuredCall<z.infer<typeof Schema>> {
  return {
    callType: "grade",
    promptVersion: "grader.v1",
    tier: "grader",
    system: [{ text: "Grade it." }],
    messages: [{ role: "user", content: "answer" }],
    schema: Schema,
    ctx,
  };
}

describe("LLMClient.structured", () => {
  it("returns validated data and writes one trace with cost", async () => {
    const { client, transport, sink } = setup();
    transport.enqueue("grade", { score: 3, reason: "ok" });
    const res = await client.structured(call());
    expect(res.data).toEqual({ score: 3, reason: "ok" });
    expect(res.attempts).toBe(1);
    expect(sink.traces).toHaveLength(1);
    expect(sink.traces[0]).toMatchObject({
      callType: "grade",
      promptVersion: "grader.v1",
      model: "claude-opus-5-5",
      success: true,
      mode: "personal",
      profileId: "p1",
    });
    expect(sink.traces[0].usdCost).toBeGreaterThan(0);
    expect(transport.calls[0].outputSchema).toBe(Schema);
  });

  it("routes tiers to models", async () => {
    const { client, transport } = setup();
    transport.enqueue("grade", { score: 1, reason: "x" });
    await client.structured({ ...call(), tier: "fast" });
    expect(transport.calls[0].model).toBe("claude-haiku-5-5");
  });

  it("retries once with the validation error, then succeeds", async () => {
    const { client, transport, sink } = setup();
    transport.enqueue("grade", { score: 9, reason: "too high" }, { score: 4, reason: "fixed" });
    const res = await client.structured(call());
    expect(res.data.score).toBe(4);
    expect(res.attempts).toBe(2);
    const retryMsgs = transport.calls[1].messages;
    expect(retryMsgs.at(-1)?.content).toMatch(/score/);
    expect(retryMsgs.at(-2)?.role).toBe("assistant");
    expect(sink.traces).toHaveLength(2);
  });

  it("treats non-JSON as a validation failure and fails cleanly after the retry", async () => {
    const { client, transport } = setup();
    transport.enqueue("grade", "not json", "still not json");
    await expect(client.structured(call())).rejects.toMatchObject({ code: "schema_invalid" });
    expect(transport.calls).toHaveLength(2);
  });

  it("retries when output was truncated at max_tokens", async () => {
    const { client, transport } = setup();
    transport.enqueue(
      "grade",
      { __result: true, text: '{"score": 3', stopReason: "max_tokens" },
      { score: 3, reason: "short" },
    );
    const res = await client.structured(call());
    expect(res.attempts).toBe(2);
  });

  it("throws a refusal error without retrying", async () => {
    const { client, transport } = setup();
    transport.enqueue("grade", { __result: true, text: "", stopReason: "refusal" });
    await expect(client.structured(call())).rejects.toMatchObject({ code: "refusal" });
    expect(transport.calls).toHaveLength(1);
  });

  it("wraps provider errors and traces the failure", async () => {
    const { client, transport, sink } = setup();
    transport.enqueue("grade", new Error("overloaded"));
    await expect(client.structured(call())).rejects.toBeInstanceOf(LLMError);
    expect(sink.traces[0]).toMatchObject({ success: false });
    expect(sink.traces[0].error).toMatch(/overloaded/);
  });

  it("times out slow calls", async () => {
    const { client, transport } = setup();
    transport.on("grade", () => new Promise(() => {}));
    await expect(client.structured({ ...call(), timeoutMs: 20 })).rejects.toMatchObject({ code: "timeout" });
  });

  it("never lets a trace-write failure break the call", async () => {
    const { client, transport, errors } = setup({ failTrace: true });
    transport.enqueue("grade", { score: 2, reason: "x" });
    await expect(client.structured(call())).resolves.toBeTruthy();
    expect(errors[0]).toMatch(/trace write failed/);
  });

  it("does not put prompt or answer text in traces", async () => {
    const { client, transport, sink } = setup();
    transport.enqueue("grade", { score: 2, reason: "SECRET_ANSWER_TEXT" });
    await client.structured({ ...call(), messages: [{ role: "user", content: "SECRET_RESUME_TEXT" }] });
    const serialized = JSON.stringify(sink.traces);
    expect(serialized).not.toContain("SECRET_RESUME_TEXT");
    expect(serialized).not.toContain("SECRET_ANSWER_TEXT");
  });
});

describe("budgets", () => {
  it("refuses demo calls once the daily cap is hit, without calling the model", async () => {
    const store = new MemorySpendStore();
    store.cap = 2;
    store.demoSpent = 2;
    const { client, transport } = setup({ store });
    await expect(client.structured(call({ mode: "demo" }))).rejects.toBeInstanceOf(BudgetExceededError);
    expect(transport.calls).toHaveLength(0);
  });

  it("adds demo spend after each call", async () => {
    const store = new MemorySpendStore();
    const { client, transport } = setup({ store });
    transport.enqueue("grade", { score: 3, reason: "x" });
    await client.structured(call({ mode: "demo" }));
    expect(store.demoSpent).toBeGreaterThan(0);
  });

  it("refuses personal calls over the monthly cap", async () => {
    const store = new MemorySpendStore();
    store.personal.set("p1", 10);
    const { client, transport } = setup({ store });
    await expect(client.structured(call())).rejects.toMatchObject({ scope: "personal_monthly" });
    expect(transport.calls).toHaveLength(0);
  });

  it("enforces a per-session budget and tracks spend into it", async () => {
    const { client, transport } = setup();
    const ctx: CallContext = { mode: "personal", profileId: "p1", sessionBudget: { maxUsd: 0.0001, spentUsd: 0 } };
    transport.enqueue("grade", { score: 3, reason: "x".repeat(400) });
    await client.structured(call(ctx));
    expect(ctx.sessionBudget!.spentUsd).toBeGreaterThan(0.0001);
    await expect(client.structured(call(ctx))).rejects.toMatchObject({ scope: "session" });
  });
});

describe("LLMClient.streamText", () => {
  it("streams deltas, then reports text, cost and first-token time", async () => {
    const { client, transport, sink } = setup();
    transport.enqueue("interview_turn", "Tell me about a time you disagreed with a manager.");
    const handle = await client.streamText({
      callType: "interview_turn",
      promptVersion: "interviewer.v1",
      tier: "interviewer",
      system: [{ text: "You are an interviewer." }],
      messages: [{ role: "user", content: "start" }],
      ctx: { mode: "personal", profileId: "p1" },
    });
    let joined = "";
    for await (const d of handle.deltas) joined += d;
    const done = await handle.done;
    expect(joined).toBe(done.text);
    expect(done.text).toMatch(/disagreed/);
    expect(done.firstTokenMs).not.toBeNull();
    expect(sink.traces[0]).toMatchObject({ callType: "interview_turn", model: "claude-sonnet-5-5", success: true });
  });

  it("checks the budget before opening the stream", async () => {
    const store = new MemorySpendStore();
    store.demoSpent = 5;
    const { client, transport } = setup({ store });
    await expect(
      client.streamText({
        callType: "interview_turn",
        promptVersion: "interviewer.v1",
        tier: "interviewer",
        system: [],
        messages: [{ role: "user", content: "hi" }],
        ctx: { mode: "demo" },
      }),
    ).rejects.toBeInstanceOf(BudgetExceededError);
    expect(transport.calls).toHaveLength(0);
  });
});
