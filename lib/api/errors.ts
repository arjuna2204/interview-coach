import { ZodError } from "zod";
import { UnauthorizedError } from "@/lib/auth/owner";
import { InvalidTransitionError } from "@/lib/core/interview/machine";
import { AnswerTooLongError } from "@/lib/core/interview/session";
import { NotAJobDescriptionError } from "@/lib/core/ingest";
import { MissingJobError, SessionInProgressError } from "@/lib/core/workflows";
import { NotFoundError } from "@/lib/db/repo";
import { UploadError } from "@/lib/ingest/extract";
import { BudgetExceededError, LLMError } from "@/lib/llm/errors";
import { SafeFetchError } from "@/lib/net/safe-fetch";
import { RateLimitError } from "@/lib/ratelimit";

export type ApiError = { status: number; code: string; message: string; headers?: Record<string, string> };

/** Maps any thrown error to a safe HTTP response. Messages never include payloads. */
export function toApiError(err: unknown): ApiError {
  if (err instanceof UnauthorizedError) return { status: 401, code: "unauthorized", message: "Please sign in." };
  if (err instanceof RateLimitError) {
    return { status: 429, code: "rate_limited", message: err.message, headers: { "retry-after": String(err.retryAfterSeconds) } };
  }
  if (err instanceof BudgetExceededError) {
    return {
      status: 429,
      code: `budget_${err.scope}`,
      message: err.scope === "session" ? "This session reached its spending limit." : "The spending limit has been reached for now.",
    };
  }
  if (err instanceof ZodError) return { status: 400, code: "bad_request", message: "Some fields are missing or invalid." };
  if (err instanceof UploadError) return { status: 400, code: err.code, message: err.message };
  if (err instanceof SafeFetchError) return { status: 400, code: err.code, message: err.message };
  if (err instanceof NotAJobDescriptionError) return { status: 422, code: "not_a_job", message: err.message };
  if (err instanceof AnswerTooLongError) return { status: 413, code: "answer_too_long", message: err.message };
  if (err instanceof NotFoundError || err instanceof MissingJobError) return { status: 404, code: "not_found", message: "Not found." };
  if (err instanceof SessionInProgressError) return { status: 409, code: "in_progress", message: err.message };
  if (err instanceof InvalidTransitionError) return { status: 409, code: "invalid_state", message: err.message };
  if (err instanceof LLMError) {
    switch (err.code) {
      case "timeout":
        return { status: 504, code: "llm_timeout", message: "The model took too long. Please try again." };
      case "refusal":
        return { status: 422, code: "llm_refusal", message: "The model declined this request." };
      default:
        return { status: 502, code: `llm_${err.code}`, message: "The model returned something we couldn't use. Please try again." };
    }
  }
  return { status: 500, code: "internal", message: "Something went wrong." };
}

export function errorResponse(err: unknown): Response {
  const e = toApiError(err);
  return Response.json({ error: { code: e.code, message: e.message } }, { status: e.status, headers: e.headers });
}
