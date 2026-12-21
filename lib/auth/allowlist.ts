/** Pure helper so it can be unit-tested without env or network. */
export function isAllowedEmail(email: string | null | undefined, allowlist: string[]): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return allowlist.includes(normalized);
}

/** OWNER_EMAILS as a normalised list. Read directly so auth works without the full server env. */
export function ownerEmails(raw: string | undefined = process.env.OWNER_EMAILS): string[] {
  return (raw ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}
