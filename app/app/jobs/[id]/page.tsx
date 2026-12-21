import Link from "next/link";
import { notFound } from "next/navigation";
import { ownerRepo } from "@/lib/auth/page-owner";
import { PERSONAS } from "@/lib/llm/prompts/interviewer.v1";
import { Empty, Section } from "../../_components/ui";
import { JobActions } from "./job-actions";

export default async function JobPage({ params }: PageProps<"/app/jobs/[id]">) {
  const { id } = await params;
  const { repo } = await ownerRepo();
  const job = await repo.getJob(id);
  if (!job) notFound();
  const [questions, sessions] = await Promise.all([repo.listQuestions({ jobId: id }), repo.listSessions({ jobId: id })]);
  const personas = Object.entries(PERSONAS).map(([id, p]) => ({ id, name: p.name }));

  return (
    <>
      <h1 className="text-2xl font-semibold">{job.title ?? "Untitled role"}</h1>
      <p className="mb-6 text-neutral-600 dark:text-neutral-400">
        {job.company ?? "Unknown company"}
        {job.parsed?.level ? ` · ${job.parsed.level}` : ""}
        {job.interviewDate ? ` · interview ${job.interviewDate}` : ""}
      </p>

      <Section title="Requirements">
        <ul className="space-y-1 text-sm">
          {job.parsed?.requirements.map((r, i) => (
            <li key={i}>
              <span className={r.type === "must" ? "font-medium" : "text-neutral-600 dark:text-neutral-400"}>{r.text}</span>
              <span className="ml-2 text-xs text-neutral-500">
                {r.type} · {r.competency}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <JobActions jobId={job.id} questions={questions.map((q) => ({ id: q.id, text: q.text, category: q.category }))} personas={personas} />

      <Section title="Sessions for this job">
        {sessions.length ? (
          <ul className="text-sm">
            {sessions.map((s) => (
              <li key={s.id}>
                <Link className="hover:underline" href={s.state.phase === "done" ? `/app/sessions/${s.id}/review` : `/app/sessions/${s.id}`}>
                  {new Date(s.startedAt).toLocaleString()} · {s.interviewType} · {s.state.phase === "done" ? "finished" : "in progress"}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No sessions yet.</Empty>
        )}
      </Section>
    </>
  );
}
