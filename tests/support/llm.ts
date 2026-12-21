import { LLMClient } from "@/lib/llm/client";
import { MemorySpendStore, SpendCapGuard } from "@/lib/llm/budget";
import { MemoryTraceSink } from "@/lib/llm/trace-sinks";
import { MockTransport } from "@/lib/llm/transports/mock";

export function testLLM(opts: { store?: MemorySpendStore } = {}) {
  const transport = new MockTransport();
  const sink = new MemoryTraceSink();
  const client = new LLMClient({
    transport,
    models: { interviewer: "claude-sonnet-5-5", grader: "claude-opus-5-5", fast: "claude-haiku-5-5" },
    traceSink: sink,
    budget: new SpendCapGuard(opts.store ?? new MemorySpendStore(), { personalMonthlyCapUsd: 50 }),
  });
  return { client, transport, sink };
}

export async function drain(it: AsyncIterable<string>) {
  let s = "";
  for await (const d of it) s += d;
  return s;
}
