import "server-only";
import { redirect } from "next/navigation";
import { SupabaseRepo } from "@/lib/db/supabase-repo";
import { requireOwner, UnauthorizedError } from "./owner";

/** For owner pages: the profile-scoped repo, or a redirect to sign-in. */
export async function ownerRepo() {
  try {
    const { supabase, profileId, email } = await requireOwner();
    return { repo: new SupabaseRepo(supabase, profileId, "personal"), email };
  } catch (e) {
    if (e instanceof UnauthorizedError) redirect("/login?error=not_allowed");
    throw e;
  }
}
