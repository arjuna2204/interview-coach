import { ownerDeps } from "@/lib/api/deps";
import { assertSameOrigin, handle } from "@/lib/api/route";
import { ingestResume } from "@/lib/core/workflows";
import { extractResumeText, UploadError, validateResumeText } from "@/lib/ingest/extract";
import { OWNER_LIMITS } from "@/lib/ratelimit";

export const maxDuration = 120;

/** Multipart: either `file` (PDF/DOCX/TXT) or `text` (pasted resume). */
export async function POST(req: Request) {
  return handle("ingest.resume", async () => {
    assertSameOrigin(req);
    const deps = await ownerDeps();
    await deps.limiter.hit(`owner:${deps.profileId}:ingest`, OWNER_LIMITS.ingest.limit, OWNER_LIMITS.ingest.windowSeconds);

    const form = await req.formData();
    const file = form.get("file");
    const pasted = form.get("text");
    let text: string;
    if (file instanceof File && file.size > 0) {
      ({ text } = await extractResumeText(new Uint8Array(await file.arrayBuffer()), file.name));
    } else if (typeof pasted === "string" && pasted.trim()) {
      text = validateResumeText(pasted);
    } else {
      throw new UploadError("Upload a file or paste your resume text.", "no_text");
    }

    const out = await ingestResume(deps, text);
    return Response.json({
      resumeId: out.resumeId,
      factCount: out.factCount,
      storyCount: out.stories.length,
      redacted: out.redactionCounts,
    });
  });
}
