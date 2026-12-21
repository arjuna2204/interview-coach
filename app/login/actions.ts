"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { isAllowedEmail, ownerEmails } from "@/lib/auth/allowlist";
import { createUserClient } from "@/lib/supabase/server";
import { BASE_PATH } from "@/lib/paths";

export type LoginState = { status: "idle" | "sent" | "error"; message?: string };

/**
 * Sends a magic link, but only to allowlisted emails. Non-allowlisted emails
 * get the same "check your inbox" reply so the allowlist can't be probed.
 */
export async function sendMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = z.email().safeParse(String(formData.get("email") ?? "").trim());
  if (!parsed.success) return { status: "error", message: "Enter a valid email address." };

  const email = parsed.data.toLowerCase();
  if (isAllowedEmail(email, ownerEmails())) {
    const h = await headers();
    const origin = h.get("origin") ?? `https://${h.get("host")}`;
    const supabase = await createUserClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${origin}${BASE_PATH}/auth/callback?next=/app` },
    });
    if (error) return { status: "error", message: "Couldn't send the link. Try again in a minute." };
  }
  return { status: "sent", message: "If that email is allowed, a sign-in link is on its way." };
}
