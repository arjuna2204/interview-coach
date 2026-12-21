import { NextResponse, type NextRequest } from "next/server";
import { createUserClient } from "@/lib/supabase/server";

// Exchanges the magic-link code for a session cookie, then redirects.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const nextParam = request.nextUrl.searchParams.get("next") ?? "/app";
  // Only allow same-site relative redirects.
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/app";

  const url = request.nextUrl.clone();
  url.search = "";
  if (code) {
    const supabase = await createUserClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      url.pathname = next;
      return NextResponse.redirect(url);
    }
  }
  url.pathname = "/login";
  url.search = "?error=link_invalid";
  return NextResponse.redirect(url);
}
