import type { SupabaseClient } from "@supabase/supabase-js";
import type { TraceRecord, TraceSink } from "./types";

export class MemoryTraceSink implements TraceSink {
  readonly traces: TraceRecord[] = [];
  async write(trace: TraceRecord) {
    this.traces.push(trace);
  }
}

/** Writes to public.llm_traces with the service-role client. */
export class SupabaseTraceSink implements TraceSink {
  constructor(private readonly admin: SupabaseClient) {}

  async write(t: TraceRecord) {
    const { error } = await this.admin.from("llm_traces").insert({
      profile_id: t.profileId,
      session_id: t.sessionId,
      mode: t.mode,
      call_type: t.callType,
      prompt_version: t.promptVersion,
      model: t.model,
      input_tokens: t.inputTokens,
      output_tokens: t.outputTokens,
      cache_read_tokens: t.cacheReadTokens,
      cache_write_tokens: t.cacheWriteTokens,
      latency_ms: t.latencyMs,
      usd_cost: t.usdCost,
      success: t.success,
      error: t.error,
    });
    if (error) throw new Error(`llm_traces insert failed: ${error.code}`);
  }
}
