import { z } from "zod";
import { ownerDeps, PERSONAL_SESSION_MAX_USD } from "@/lib/api/deps";
import { assertSameOrigin, handle } from "@/lib/api/route";
import { interviewTurn, MAX_ANSWER_CHARS } from "@/lib/core/interview/session";
import { describeError } from "@/lib/llm/errors";
import { log } from "@/lib/log";
import { OWNER_LIMITS } from "@/lib/ratelimit";

export const maxDuration = 60;

const Body = z.object({
  sessionId: z.string().uuid(),
  answer: z.string().max(MAX_ANSWER_CHARS + 1000).optional(),
  durationMs: z.number().int().min(0).max(3_600_000).optional(),
});

/**
 * Streams the interviewer's next words as text/plain. `x-session-phase` says
 * whether the interview is over after this turn. No scores, ever.
 */
export async function POST(req: Request) {
  return handle("interview.turn", async () => {
    assertSameOrigin(req);
    const deps = await ownerDeps();
    await deps.limiter.hit(`owner:${deps.profileId}:turn`, OWNER_LIMITS.turn.limit, OWNER_LIMITS.turn.windowSeconds);
    const body = Body.parse(await req.json());

    const turn = await interviewTurn(
      deps,
      { ...deps.ctx, sessionBudget: { maxUsd: PERSONAL_SESSION_MAX_USD, spentUsd: 0 } },
      body,
    );

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const d of turn.deltas) controller.enqueue(encoder.encode(d));
          await turn.saved;
          controller.close();
        } catch (err) {
          log.error("interview.stream_failed", { err: describeError(err) });
          controller.error(err);
        }
      },
    });
    return new Response(stream, {
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        "x-session-phase": turn.effect.type === "wrap" ? "done" : "awaiting_answer",
        "x-turn-kind": turn.effect.type,
      },
    });
  });
}
