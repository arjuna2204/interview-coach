import "server-only";
import { serverEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/server";
import { SpendCapGuard, SupabaseSpendStore } from "./budget";
import { LLMClient } from "./client";
import { SupabaseTraceSink } from "./trace-sinks";
import { AnthropicTransport } from "./transports/anthropic";
import { installDefaultFixtures } from "./fixtures/default";
import { MockTransport } from "./transports/mock";
import type { Transport } from "./types";

let client: LLMClient | undefined;
let mockTransport: MockTransport | undefined;

/** The app-wide LLM client. Mode comes from LLM_MODE (live | mock). */
export function getLLM(): LLMClient {
  if (client) return client;
  const env = serverEnv();
  const admin = createAdminClient();

  let transport: Transport;
  if (env.LLM_MODE === "mock") {
    if (!mockTransport) {
      mockTransport = new MockTransport({ latencyMs: 150 });
      installDefaultFixtures(mockTransport);
    }
    transport = mockTransport;
  } else {
    transport = new AnthropicTransport(env.ANTHROPIC_API_KEY!);
  }

  client = new LLMClient({
    transport,
    models: {
      interviewer: env.MODEL_INTERVIEWER,
      grader: env.MODEL_GRADER,
      fast: env.MODEL_FAST,
    },
    traceSink: new SupabaseTraceSink(admin),
    budget: new SpendCapGuard(new SupabaseSpendStore(admin), {
      personalMonthlyCapUsd: env.PERSONAL_MONTHLY_CAP_USD,
    }),
    onInternalError: (msg) => log.warn("llm.internal", { msg }),
  });
  return client;
}

/** In mock mode, lets e2e fixtures register responders. Undefined in live mode. */
export function getMockTransport(): MockTransport | undefined {
  getLLM();
  return mockTransport;
}
