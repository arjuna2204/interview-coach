import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Interview Coach" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-6 py-16">
      <div>
        <h1 className="text-2xl font-semibold">Owner sign-in</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Personal mode is private. Visitors can try the public demo without signing in.
        </p>
      </div>
      {error === "not_allowed" && (
        <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          That account doesn&apos;t have access to personal mode.
        </p>
      )}
      {error === "link_invalid" && (
        <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          That sign-in link didn&apos;t work. Links expire after an hour, work once, and must be opened in
          the same browser you requested them from. Request a new one below.
        </p>
      )}
      <LoginForm />
    </main>
  );
}
