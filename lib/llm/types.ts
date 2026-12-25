import type { ZodType } from "zod";
import type { TokenUsage } from "./pricing";

/** Which model tier a call uses. Mapped to concrete model ids from env. */
export type ModelTier = "interviewer" | "grader" | "fast";

export type CallType =
  | "parse_resume"
  | "extract_stories"
  | "parse_job"
  | "research_company"
  | "fitgap"
  | "generate_questions"
  | "interview_turn"
  | "grade"
  | "rewrite"
  | "check_claims"
  | "summarize_session"
  | "eval_judge"
  | "healthcheck";

export type Mode = "personal" | "demo" | "eval" | "system";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

/** One block of system prompt. `cache` marks the end of a stable prefix. */
export type SystemBlock = { text: string; cache?: boolean };

export type ChatMessage = { role: "user" | "assistant"; content: string };

/** Who the call is for. Used for tracing and budget checks. */
export type CallContext = {
  mode: Mode;
  profileId?: string | null;
  sessionId?: string | null;
  /** Per-session USD budget. Calls are refused once spentUsd reaches maxUsd. */
  sessionBudget?: { maxUsd: number; spentUsd: number };
};

/** What a transport receives. Provider-neutral. */
export type TransportRequest = {
  model: string;
  system: SystemBlock[];
  messages: ChatMessage[];
  maxTokens: number;
  effort?: Effort;
  /** Zod schema for structured output; omitted for free text. */
  outputSchema?: ZodType;
  timeoutMs: number;
  /** Metadata a mock transport can route on; real transports ignore it. */
  meta: { callType: CallType; promptVersion: string };
};

export type TransportResult = {
  text: string;
  model: string;
  usage: TokenUsage;
  stopReason: string | null;
};

export interface Transport {
  complete(req: TransportRequest): Promise<TransportResult>;
  /** Yields text deltas; resolves `final` once the stream ends. */
  stream(req: TransportRequest): {
    deltas: AsyncIterable<string>;
    final: Promise<TransportResult>;
  };
}

export type TraceRecord = {
  profileId: string | null;
  sessionId: string | null;
  mode: Mode;
  callType: CallType;
  promptVersion: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  latencyMs: number;
  usdCost: number;
  success: boolean;
  /** Error class and a short message. Never prompt or answer text. */
  error: string | null;
};

export interface TraceSink {
  write(trace: TraceRecord): Promise<void>;
}

/**
 * Checked before every call and told about the cost after it.
 * `check` throws BudgetExceededError to block a call before it reaches the model.
 */
export interface BudgetGuard {
  check(ctx: CallContext): Promise<void>;
  record(ctx: CallContext, usdCost: number): Promise<void>;
}
