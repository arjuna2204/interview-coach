import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { Transport, TransportRequest, TransportResult } from "../types";

/**
 * Real transport. Server-side only: the key comes from the environment and is
 * never passed through this module's API.
 *
 * Models with server-side refusal fallbacks (Opus 5.5, Sonnet 5.5) are called on
 * the beta endpoint with `fallbacks: "default"`, so a safety-classifier decline is
 * retried on a fallback model inside the same call. See DECISIONS.md D-007.
 */
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"]);
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export class AnthropicTransport implements Transport {
  private readonly client: Anthropic;

  constructor(apiKey: string) {
    // The SDK retries 429/5xx/connection errors itself (maxRetries 2).
    this.client = new Anthropic({ apiKey, maxRetries: 2 });
  }

  private params(req: TransportRequest) {
    const outputConfig: Anthropic.Beta.BetaOutputConfig = {};
    if (req.effort) outputConfig.effort = req.effort;
    if (req.outputSchema) {
      const fmt = zodOutputFormat(req.outputSchema);
      outputConfig.format = { type: "json_schema", schema: fmt.schema };
    }
    const useFallbacks = FALLBACK_MODELS.has(req.model);
    return {
      model: req.model,
      max_tokens: req.maxTokens,
      system: req.system.map((b) => ({
        type: "text" as const,
        text: b.text,
        ...(b.cache ? { cache_control: { type: "ephemeral" as const } } : {}),
      })),
      messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
      ...(Object.keys(outputConfig).length ? { output_config: outputConfig } : {}),
      ...(useFallbacks ? { betas: [FALLBACK_BETA], fallbacks: "default" as const } : {}),
    } satisfies Anthropic.Beta.MessageCreateParamsNonStreaming;
  }

  async complete(req: TransportRequest): Promise<TransportResult> {
    const msg = await this.client.beta.messages.create(this.params(req), { timeout: req.timeoutMs });
    return toResult(msg);
  }

  stream(req: TransportRequest) {
    const s = this.client.beta.messages.stream(this.params(req), { timeout: req.timeoutMs });
    async function* deltas() {
      for await (const event of s) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield event.delta.text;
        }
      }
    }
    return { deltas: deltas(), final: s.finalMessage().then(toResult) };
  }
}

function toResult(msg: Anthropic.Beta.BetaMessage): TransportResult {
  const text = msg.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  return {
    text,
    model: msg.model,
    stopReason: msg.stop_reason ?? null,
    usage: {
      inputTokens: msg.usage.input_tokens,
      outputTokens: msg.usage.output_tokens,
      cacheReadTokens: msg.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: msg.usage.cache_creation_input_tokens ?? 0,
    },
  };
}
