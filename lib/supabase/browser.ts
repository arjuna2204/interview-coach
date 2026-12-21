"use client";
import { createBrowserClient } from "@supabase/ssr";

// Only public values here. The publishable key is safe in the browser: RLS
// guards every table.
export function createBrowserSupabase() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
