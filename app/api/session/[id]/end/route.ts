import { ownerDeps } from "@/lib/api/deps";
import { assertSameOrigin, handle } from "@/lib/api/route";
import { endSession } from "@/lib/core/interview/session";

export async function POST(req: Request, ctx: RouteContext<"/api/session/[id]/end">) {
  return handle("session.end", async () => {
    assertSameOrigin(req);
    const { id } = await ctx.params;
    const deps = await ownerDeps();
    const s = await endSession(deps, id);
    return Response.json({ phase: s.state.phase });
  });
}
