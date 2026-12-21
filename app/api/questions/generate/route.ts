import { z } from "zod";
import { ownerDeps } from "@/lib/api/deps";
import { assertSameOrigin, handle } from "@/lib/api/route";
import { generateAndSaveQuestions } from "@/lib/core/workflows";
import { OWNER_LIMITS } from "@/lib/ratelimit";

export const maxDuration = 90;

const Body = z.object({
  jobId: z.string().uuid(),
  type: z.enum(["behavioral", "technical", "case", "why_us", "mixed"]),
  count: z.number().int().min(1).max(10),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});

export async function POST(req: Request) {
  return handle("questions.generate", async () => {
    assertSameOrigin(req);
    const deps = await ownerDeps();
    await deps.limiter.hit(`owner:${deps.profileId}:generate`, OWNER_LIMITS.generate.limit, OWNER_LIMITS.generate.windowSeconds);
    const body = Body.parse(await req.json());
    const questions = await generateAndSaveQuestions(deps, body);
    return Response.json({ questions });
  });
}
