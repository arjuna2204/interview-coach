import "server-only";
import { requireOwner } from "@/lib/auth/owner";
import type { Ctx } from "@/lib/core/workflows";
import { SupabaseRepo } from "@/lib/db/supabase-repo";
import { getLLM } from "@/lib/llm";
import { log } from "@/lib/log";
import { SupabaseRateLimiter, type RateLimiter } from "@/lib/ratelimit";
import { createAdminClient } from "@/lib/supabase/server";

export type OwnerDeps = Ctx & { limiter: RateLimiter; profileId: string };

/** Per-session spend cap for personal sessions (safety net against runaway loops). */
export const PERSONAL_SESSION_MAX_USD = 3;

/**
 * Resolves the signed-in owner and builds request-scoped dependencies.
 * The repo uses the owner's own client, so RLS applies on top of the
 * explicit profile filter.
 */
export async function ownerDeps(): Promise<OwnerDeps> {
  const { supabase, profileId } = await requireOwner();
  return {
    profileId,
    llm: getLLM(),
    repo: new SupabaseRepo(supabase, profileId, "personal"),
    ctx: { mode: "personal", profileId },
    limiter: new SupabaseRateLimiter(createAdminClient(), true, (msg) => log.warn("ratelimit.error", { msg })),
    log: (event, f) => log.info(event, f),
  };
}
