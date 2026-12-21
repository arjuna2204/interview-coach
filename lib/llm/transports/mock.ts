import type { CallType, Transport, TransportRequest, TransportResult } from "../types";

/**
 * Deterministic transport for tests, CI and e2e. Never touches the network.
 *
 * Register a responder per call type. A responder returns either a string
 * (the model's text), an object (serialised as JSON), a full result, or throws.
 * Queue several replies with `enqueue` to script retries and failures.
 */
export type MockReply =
  | string
  | Record<string, unknown>
  | unknown[]
  | (Partial<TransportResult> & { __result: true })
  | Error;

export type MockResponder = (req: TransportRequest) => MockReply | Promise<MockReply>;

export class MockTransport implements Transport {
  readonly calls: TransportRequest[] = [];
  private readonly responders = new Map<CallType, MockResponder>();
  private readonly queues = new Map<CallType, MockReply[]>();

  constructor(
    private readonly opts: { latencyMs?: number; tokensPerChar?: number; chunkSize?: number } = {},
  ) {}

  on(callType: CallType, responder: MockResponder): this {
    this.responders.set(callType, responder);
    return this;
  }

  /** Replies used in order before falling back to the responder. */
  enqueue(callType: CallType, ...replies: MockReply[]): this {
    const q = this.queues.get(callType) ?? [];
    q.push(...replies);
    this.queues.set(callType, q);
    return this;
  }

  callsOf(callType: CallType) {
    return this.calls.filter((c) => c.meta.callType === callType);
  }

  async complete(req: TransportRequest): Promise<TransportResult> {
    this.calls.push(req);
    if (this.opts.latencyMs) await sleep(this.opts.latencyMs);
    const reply = await this.nextReply(req);
    return this.toResult(req, reply);
  }

  stream(req: TransportRequest) {
    this.calls.push(req);
    const resultPromise = (async () => {
      if (this.opts.latencyMs) await sleep(this.opts.latencyMs);
      return this.toResult(req, await this.nextReply(req));
    })();
    const chunkSize = this.opts.chunkSize ?? 12;
    async function* deltas() {
      const r = await resultPromise;
      for (let i = 0; i < r.text.length; i += chunkSize) yield r.text.slice(i, i + chunkSize);
    }
    return { deltas: deltas(), final: resultPromise };
  }

  private async nextReply(req: TransportRequest): Promise<MockReply> {
    const q = this.queues.get(req.meta.callType);
    if (q && q.length) return q.shift()!;
    const responder = this.responders.get(req.meta.callType);
    if (!responder) throw new Error(`MockTransport: no responder for ${req.meta.callType}`);
    return responder(req);
  }

  private toResult(req: TransportRequest, reply: MockReply): TransportResult {
    if (reply instanceof Error) throw reply;
    const tpc = this.opts.tokensPerChar ?? 0.25;
    const inputChars =
      req.system.reduce((n, b) => n + b.text.length, 0) +
      req.messages.reduce((n, m) => n + m.content.length, 0);
    let text: string;
    let partial: Partial<TransportResult> = {};
    if (typeof reply === "string") text = reply;
    else if (typeof reply === "object" && reply !== null && "__result" in reply) {
      partial = reply as Partial<TransportResult>;
      text = partial.text ?? "";
    } else text = JSON.stringify(reply);
    return {
      text,
      model: partial.model ?? req.model,
      stopReason: partial.stopReason ?? "end_turn",
      usage: partial.usage ?? {
        inputTokens: Math.ceil(inputChars * tpc),
        outputTokens: Math.ceil(text.length * tpc),
      },
    };
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
