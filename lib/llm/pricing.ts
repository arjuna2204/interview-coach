/**
 * USD per million tokens, Anthropic first-party rates (checked 2026-12-20).
 * Cache writes use the 5-minute TTL rate (1.25x input).
 * Unknown models fall back to the most expensive known rate so cost is never
 * under-reported.
 */
export type ModelPrice = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
};

export const PRICES: Record<string, ModelPrice> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  // Haiku 5.5: rate for prompts up to 100K tokens. Our prompts stay well under.
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 },
};

const FALLBACK: ModelPrice = PRICES["claude-fable-5-2"];

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
};

export function priceFor(model: string): ModelPrice {
  return PRICES[model] ?? FALLBACK;
}

/** Cost in USD, rounded to 6 decimals (matches numeric(10,6) in the DB). */
export function costUsd(model: string, usage: TokenUsage): number {
  const p = priceFor(model);
  const raw =
    (usage.inputTokens * p.input +
      usage.outputTokens * p.output +
      (usage.cacheReadTokens ?? 0) * p.cacheRead +
      (usage.cacheWriteTokens ?? 0) * p.cacheWrite) /
    1_000_000;
  return Math.round(raw * 1e6) / 1e6;
}
