import { z } from "zod";
import { ownerDeps } from "@/lib/api/deps";
import { assertSameOrigin, handle } from "@/lib/api/route";
import { startSession } from "@/lib/core/interview/session";
import { PERSONAS, type PersonaId } from "@/lib/llm/prompts/interviewer.v1";

const Body = z.object({
  jobId: z.string().uuid().nullable(),
  questionIds: z.array(z.string().uuid()).min(1).max(10),
  interviewType: z.enum(["behavioral", "technical", "case", "why_us", "mixed"]),
  persona: z.enum(Object.keys(PERSONAS) as [PersonaId, ...PersonaId[]]),
});

/** Creates the session. The first interviewer turn comes from /api/interview/turn with no answer. */
export async function POST(req: Request) {
  return handle("interview.start", async () => {
    assertSameOrigin(req);
    const deps = await ownerDeps();
    const body = Body.parse(await req.json());
    const session = await startSession(deps, body);
    return Response.json({ sessionId: session.id });
  });
}
