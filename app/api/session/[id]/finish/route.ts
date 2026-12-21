import { ownerDeps } from "@/lib/api/deps";
import { assertSameOrigin, handle } from "@/lib/api/route";
import { finishSession } from "@/lib/core/workflows";
import { OWNER_LIMITS } from "@/lib/ratelimit";

export const maxDuration = 300;

/** Grades every answered question (separate grader calls) and writes rewrites. Idempotent. */
export async function POST(req: Request, ctx: RouteContext<"/api/session/[id]/finish">) {
  return handle("session.finish", async () => {
    assertSameOrigin(req);
    const { id } = await ctx.params;
    const deps = await ownerDeps();
    await deps.limiter.hit(`owner:${deps.profileId}:finish`, OWNER_LIMITS.finish.limit, OWNER_LIMITS.finish.windowSeconds);
    const result = await finishSession(deps, id);
    return Response.json(result);
  });
}
