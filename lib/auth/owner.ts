import "server-only";
import { createUserClient } from "@/lib/supabase/server";
import { isAllowedEmail, ownerEmails } from "./allowlist";

export class UnauthorizedError extends Error {
  constructor() {
    super("Not signed in as the owner");
    this.name = "UnauthorizedError";
  }
}

/**
 * Returns the owner's Supabase client and personal profile id, or throws.
 * Every personal-mode route handler calls this; RLS is the second layer.
 */
export async function requireOwner() {
  const supabase = await createUserClient();
  const { data } = await supabase.auth.getClaims();
  const email = (data?.claims?.email as string | undefined) ?? null;
  if (!isAllowedEmail(email, ownerEmails())) throw new UnauthorizedError();

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("mode", "personal")
    .maybeSingle();
  if (error || !profile) throw new UnauthorizedError();

  return { supabase, profileId: profile.id as string, email: email! };
}
