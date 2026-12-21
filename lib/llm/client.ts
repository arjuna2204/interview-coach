import type { ZodType } from "zod";
import { BudgetExceededError, describeError, LLMError } from "./errors";
import { costUsd } from "./pricing";
import type {
  BudgetGuard,
  CallContext,
  CallType,
  ChatMessage,
  Effort,
  ModelTier,
  SystemBlock,
  TraceRecord,
  TraceSink,
  Transport,
  TransportRequest,
  TransportResult,
} from "./types";

/**
 * The one way the app talks to a model. Every call:
 *  - checks budgets first (demo daily cap, personal monthly cap, session budget),
 *  - routes the tier to a model id,
 *  - records a trace (tokens, latency, cost, success) with no prompt/answer text,
 *  - for structured calls, validates with Zod and retries once with the error.
 */

export type BaseCall = {
  callType: CallType;
  promptVersion: string;
  tier: ModelTier;
  system: SystemBlock[];
  messages: ChatMessage[];
  ctx: CallContext;
  maxTokens?: number;
  effort?: Effort;
  timeoutMs?: number;
};

export type StructuredCall<T> = BaseCall & { schema: ZodType<T> };

export type CallResult<T> = {
  data: T;
  model: string;
  usdCost: number;
  attempts: number;
};

export type StreamHandle = {
  deltas: AsyncIterable<string>;
  done: Promise<{ text: string; model: string; usdCost: number; firstTokenMs: number | null }>;
};

export type LLMClientDeps = {
  transport: Transport;
  models: Record<ModelTier, string>;
  traceSink: TraceSink;
  budget?: BudgetGuard;
  now?: () => number;
  /** Hook for structured logging of trace-write failures. */
  onInternalError?: (msg: string) => void;
};

const DEFAULT_MAX_TOKENS: Record<ModelTier, number> = {
  interviewer: 1024,
  grader: 8000,
  fast: 4000,
};
const DEFAULT_TIMEOUT_MS = 60_000;

export class LLMClient {
  private readonly now: () => number;

  constructor(private readonly deps: LLMClientDeps) {
    this.now = deps.now ?? (() => Date.now());
  }

  modelFor(tier: ModelTier): string {
    return this.deps.models[tier];
  }

  async structured<T>(call: StructuredCall<T>): Promise<CallResult<T>> {
    await this.checkBudget(call.ctx);
    const model = this.modelFor(call.tier);
    let messages = [...call.messages];
    let totalCost = 0;

    for (let attempt = 1; attempt <= 2; attempt++) {
      const req = this.buildRequest(call, model, messages, call.schema);
      const result = await this.runComplete(call, req);
      totalCost += result.usdCost;

      const validation = this.validate(result.result, call.schema);
      if (validation.ok) {
        return { data: validation.data, model: result.result.model, usdCost: totalCost, attempts: attempt };
      }
      if (attempt === 2) {
        throw new LLMError(`Structured output failed validation twice: ${validation.error}`, "schema_invalid");
      }
      // Retry once, telling the model exactly what was wrong.
      messages = [
        ...messages,
        { role: "assistant", content: result.result.text || "(empty)" },
        {
          role: "user",
          content: `Your previous reply did not match the required JSON schema. Problems: ${validation.error}. Reply again with corrected JSON only.`,
        },
      ];
    }
    // Unreachable; keeps the type checker happy.
    throw new LLMError("unreachable", "schema_invalid");
  }

  /** Free-text completion (no schema). */
  async text(call: BaseCall): Promise<{ text: string; model: string; usdCost: number }> {
    await this.checkBudget(call.ctx);
    const model = this.modelFor(call.tier);
    const req = this.buildRequest(call, model, call.messages);
    const { result, usdCost } = await this.runComplete(call, req);
    if (result.stopReason === "refusal") throw new LLMError("Model declined the request", "refusal");
    return { text: result.text, model: result.model, usdCost };
  }

  /** Streaming free text, for the interviewer. Budget is checked before the stream opens. */
  async streamText(call: BaseCall): Promise<StreamHandle> {
    await this.checkBudget(call.ctx);
    const model = this.modelFor(call.tier);
    const req = this.buildRequest(call, model, call.messages);
    const started = this.now();
    let firstTokenMs: number | null = null;
    const { deltas, final } = this.deps.transport.stream(req);
    const now = this.now;

    let resolveDone!: (v: Awaited<StreamHandle["done"]>) => void;
    let rejectDone!: (e: unknown) => void;
    const done = new Promise<Awaited<StreamHandle["done"]>>((res, rej) => {
      resolveDone = res;
      rejectDone = rej;
    });
    // Avoid unhandled rejections if the caller only consumes deltas.
    done.catch(() => {});

    const trace = this.trace.bind(this);
    const recordSpend = this.recordSpend.bind(this);
    async function* wrapped() {
      let text = "";
      try {
        for await (const d of deltas) {
          if (firstTokenMs === null) firstTokenMs = now() - started;
          text += d;
          yield d;
        }
        const result = await final;
        const usdCost = costUsd(result.model, result.usage);
        await trace(call, result.model, started, result, usdCost, null);
        await recordSpend(call.ctx, usdCost);
        resolveDone({ text, model: result.model, usdCost, firstTokenMs });
      } catch (err) {
        await trace(call, model, started, null, 0, err);
        rejectDone(err);
        throw err;
      }
    }
    return { deltas: wrapped(), done };
  }

  // -------------------------------------------------------------------------

  private buildRequest(
    call: BaseCall,
    model: string,
    messages: ChatMessage[],
    outputSchema?: ZodType,
  ): TransportRequest {
    return {
      model,
      system: call.system,
      messages,
      maxTokens: call.maxTokens ?? DEFAULT_MAX_TOKENS[call.tier],
      effort: call.effort,
      outputSchema,
      timeoutMs: call.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      meta: { callType: call.callType, promptVersion: call.promptVersion },
    };
  }

  private async runComplete(call: BaseCall, req: TransportRequest) {
    const started = this.now();
    let result: TransportResult;
    try {
      result = await withTimeout(this.deps.transport.complete(req), req.timeoutMs);
    } catch (err) {
      await this.trace(call, req.model, started, null, 0, err);
      if (err instanceof LLMError) throw err;
      throw new LLMError(describeError(err), "provider", { cause: err });
    }
    const usdCost = costUsd(result.model, result.usage);
    await this.trace(call, result.model, started, result, usdCost, null);
    await this.recordSpend(call.ctx, usdCost);
    return { result, usdCost };
  }

  private validate<T>(
    result: TransportResult,
    schema: ZodType<T>,
  ): { ok: true; data: T } | { ok: false; error: string } {
    if (result.stopReason === "refusal") {
      throw new LLMError("Model declined the request", "refusal");
    }
    if (result.stopReason === "max_tokens") {
      return { ok: false, error: "output was cut off at max_tokens; be more concise" };
    }
    let json: unknown;
    try {
      json = JSON.parse(result.text);
    } catch {
      return { ok: false, error: "reply was not valid JSON" };
    }
    const parsed = schema.safeParse(json);
    if (parsed.success) return { ok: true, data: parsed.data };
    const issues = parsed.error.issues
      .slice(0, 8)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    return { ok: false, error: issues };
  }

  private async checkBudget(ctx: CallContext) {
    if (ctx.sessionBudget && ctx.sessionBudget.spentUsd >= ctx.sessionBudget.maxUsd) {
      throw new BudgetExceededError("session", "This session has used its budget");
    }
    await this.deps.budget?.check(ctx);
  }

  private async recordSpend(ctx: CallContext, usdCost: number) {
    if (ctx.sessionBudget) ctx.sessionBudget.spentUsd += usdCost;
    try {
      await this.deps.budget?.record(ctx, usdCost);
    } catch (err) {
      this.deps.onInternalError?.(`budget.record failed: ${describeError(err)}`);
    }
  }

  private async trace(
    call: BaseCall,
    model: string,
    started: number,
    result: TransportResult | null,
    usdCost: number,
    err: unknown,
  ) {
    const record: TraceRecord = {
      profileId: call.ctx.profileId ?? null,
      sessionId: call.ctx.sessionId ?? null,
      mode: call.ctx.mode,
      callType: call.callType,
      promptVersion: call.promptVersion,
      model,
      inputTokens: result?.usage.inputTokens ?? 0,
      outputTokens: result?.usage.outputTokens ?? 0,
      cacheReadTokens: result?.usage.cacheReadTokens ?? 0,
      cacheWriteTokens: result?.usage.cacheWriteTokens ?? 0,
      latencyMs: Math.max(0, Math.round(this.now() - started)),
      usdCost,
      success: err == null,
      error: err == null ? null : describeError(err),
    };
    try {
      await this.deps.traceSink.write(record);
    } catch (e) {
      // Tracing must never break a user-facing call.
      this.deps.onInternalError?.(`trace write failed: ${describeError(e)}`);
    }
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new LLMError(`Timed out after ${ms}ms`, "timeout")), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
