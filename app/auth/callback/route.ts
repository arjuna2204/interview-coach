import { NextResponse, type NextRequest } from "next/server";
import { createUserClient } from "@/lib/supabase/server";
import { BASE_PATH } from "@/lib/paths";

// Exchanges the magic-link code for a session cookie, then redirects.
// Redirect URLs are built with BASE_PATH explicitly: in a route handler,
// request.nextUrl loses the basePath when cloned and redirected.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const nextParam = request.nextUrl.searchParams.get("next") ?? "/app";
  // Only allow same-site relative redirects.
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/app";
  const origin = request.nextUrl.origin;

  if (code) {
    const supabase = await createUserClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(`${BASE_PATH}${next}`, origin));
    console.warn(`auth callback: code exchange failed (${error.code ?? error.name})`);
  }
  return NextResponse.redirect(new URL(`${BASE_PATH}/login?error=link_invalid`, origin));
}
