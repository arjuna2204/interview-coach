export class LLMError extends Error {
  constructor(
    message: string,
    readonly code: "schema_invalid" | "timeout" | "refusal" | "truncated" | "provider" | "budget",
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "LLMError";
  }
}

/** Thrown before a call when a spend cap or token budget would be exceeded. */
export class BudgetExceededError extends LLMError {
  constructor(
    readonly scope: "demo_daily" | "personal_monthly" | "session",
    message = "Budget exceeded",
  ) {
    super(message, "budget");
    this.name = "BudgetExceededError";
  }
}

/** Short, log-safe description of an error (no payloads). */
export function describeError(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`.slice(0, 300);
  return "UnknownError";
}
