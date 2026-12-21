import { redirect } from "next/navigation";
import { requireOwner, UnauthorizedError } from "@/lib/auth/owner";

export default async function OwnerHome() {
  let email: string;
  try {
    ({ email } = await requireOwner());
  } catch (e) {
    if (e instanceof UnauthorizedError) redirect("/login?error=not_allowed");
    throw e;
  }
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-4 px-6 py-16">
      <h1 className="text-2xl font-semibold">Personal mode</h1>
      <p className="text-neutral-700">Signed in as {email}. Setup, prep packs and sessions arrive in Phase 1.</p>
    </main>
  );
}
