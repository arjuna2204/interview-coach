import Link from "next/link";

const NAV = [
  { href: "/app", label: "Dashboard" },
  { href: "/app/resume", label: "Resume" },
  { href: "/app/stories", label: "Stories" },
  { href: "/app/jobs/new", label: "Add job" },
];

export default function OwnerLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-neutral-200 dark:border-neutral-800">
        <nav className="mx-auto flex w-full max-w-3xl items-center gap-5 px-5 py-3 text-sm">
          <span className="font-semibold">Interview Coach</span>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white">
              {n.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8">{children}</main>
    </div>
  );
}
