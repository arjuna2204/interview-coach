import Link from "next/link";
import { ownerRepo } from "@/lib/auth/page-owner";
import { Empty, Section, btnQuiet } from "./_components/ui";

export default async function Dashboard() {
  const { repo } = await ownerRepo();
  const [resume, stories, jobs, sessions, competencies] = await Promise.all([
    repo.getCurrentResume(),
    repo.listStories(),
    repo.listJobs(),
    repo.listSessions(),
    repo.listCompetencyScores(),
  ]);
  const unverified = stories.filter((s) => !s.verified).length;

  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Dashboard</h1>

      <Section title="Setup">
        <ul className="space-y-2 text-sm">
          <li>
            Resume: {resume ? "uploaded" : "not yet"} · <Link className="underline" href="/app/resume">{resume ? "Replace" : "Upload"}</Link>
          </li>
          <li>
            Stories: {stories.length} ({unverified} to confirm) · <Link className="underline" href="/app/stories">Review</Link>
          </li>
        </ul>
      </Section>

      <Section title="Jobs" action={<Link href="/app/jobs/new" className={btnQuiet}>Add job</Link>}>
        {jobs.length ? (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {jobs.map((j) => (
              <li key={j.id} className="py-2">
                <Link href={`/app/jobs/${j.id}`} className="hover:underline">
                  {j.title ?? "Untitled role"} · {j.company ?? "Unknown company"}
                </Link>
                {j.interviewDate && <span className="ml-2 text-sm text-neutral-500">interview {j.interviewDate}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Add a job description to generate questions and practise.</Empty>
        )}
      </Section>

      <Section title="Recent sessions">
        {sessions.length ? (
          <ul className="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
            {sessions.slice(0, 10).map((s) => (
              <li key={s.id} className="flex justify-between py-2">
                <Link href={s.state.phase === "done" ? `/app/sessions/${s.id}/review` : `/app/sessions/${s.id}`} className="hover:underline">
                  {s.interviewType ?? "Session"} · {new Date(s.startedAt).toLocaleDateString()}
                </Link>
                <span className="text-neutral-500">{s.state.phase === "done" ? "finished" : "in progress"}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No sessions yet.</Empty>
        )}
      </Section>

      {competencies.length > 0 && (
        <Section title="Competencies (rolling, 1–5)">
          <ul className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            {competencies.map((c) => (
              <li key={c.competency} className="rounded-md border border-neutral-200 p-2 dark:border-neutral-800">
                <div className="text-neutral-500">{c.competency}</div>
                <div className="font-medium">
                  {c.rollingScore.toFixed(1)} <span className="text-xs text-neutral-500">({c.nObservations})</span>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
