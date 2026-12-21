import { z } from "zod";
import { ownerDeps } from "@/lib/api/deps";
import { assertSameOrigin, handle } from "@/lib/api/route";
import { ingestJob } from "@/lib/core/workflows";
import { htmlToText, safeFetchText } from "@/lib/net/safe-fetch";
import { OWNER_LIMITS } from "@/lib/ratelimit";

export const maxDuration = 60;

const Body = z
  .object({
    text: z.string().max(40_000).optional(),
    url: z.string().url().max(2000).optional(),
    interviewType: z.enum(["behavioral", "technical", "case", "why_us", "mixed"]).nullable().optional(),
    interviewDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  })
  .refine((b) => (b.text?.trim().length ?? 0) >= 100 || b.url, { message: "Paste the job description or give a link." });

export async function POST(req: Request) {
  return handle("ingest.job", async () => {
    assertSameOrigin(req);
    const deps = await ownerDeps();
    await deps.limiter.hit(`owner:${deps.profileId}:ingest`, OWNER_LIMITS.ingest.limit, OWNER_LIMITS.ingest.windowSeconds);
    const body = Body.parse(await req.json());

    let jdText = body.text?.trim() ?? "";
    if (!jdText && body.url) {
      const page = await safeFetchText(body.url);
      jdText = (page.contentType.includes("html") ? htmlToText(page.text) : page.text).slice(0, 40_000);
    }
    const job = await ingestJob(deps, {
      jdText,
      interviewType: body.interviewType ?? null,
      interviewDate: body.interviewDate ?? null,
    });
    return Response.json({ jobId: job.id, company: job.company, title: job.title });
  });
}
