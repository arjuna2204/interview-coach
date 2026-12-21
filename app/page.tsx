import Link from "next/link";

// Placeholder landing page. The full portfolio landing page is Phase 4.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-3xl font-semibold">AI Interview Coach</h1>
      <p className="text-neutral-700">
        Mock interviews for finance and analytics roles. A separate grader scores each answer against
        anchored rubrics, and rewrites only use facts you&apos;ve actually given it.
      </p>
      <p className="text-sm text-neutral-600">Under construction: Phase 0 (foundation).</p>
      <div className="flex gap-4">
        <Link href="/demo" className="rounded bg-neutral-900 px-4 py-2 font-medium text-white">
          Try the demo
        </Link>
        <Link href="/app" className="rounded border border-neutral-400 px-4 py-2 font-medium">
          Owner sign-in
        </Link>
      </div>
    </main>
  );
}
