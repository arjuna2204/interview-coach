import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ownerRepo } from "@/lib/auth/page-owner";
import type { StoredScores } from "@/lib/core/workflows";
import { rubricForCategory } from "@/lib/llm/rubrics";
import { Section, WithPlaceholders, btnQuiet } from "../../../_components/ui";
import { GradeTrigger } from "./grade-trigger";

export default async function ReviewPage({ params }: PageProps<"/app/sessions/[id]/review">) {
  const { id } = await params;
  const { repo } = await ownerRepo();
  const session = await repo.getSession(id);
  if (!session) notFound();
  if (session.state.phase !== "done") redirect(`/app/sessions/${id}`);

  const [turns, grades, questions] = await Promise.all([
    repo.listTurns(id),
    repo.listGradesForSession(id),
    repo.listQuestions({ ids: session.state.questionIds }),
  ]);
  const byTurn = new Map(grades.map((g) => [g.turnId, g]));
  const items = session.state.questionIds
    .map((qid) => questions.find((q) => q.id === qid))
    .filter((q) => !!q)
    .map((q) => {
      const qTurns = turns.filter((t) => t.questionId === q.id);
      const grade = qTurns.map((t) => byTurn.get(t.id)).find(Boolean) ?? null;
      return { q, qTurns, answered: qTurns.some((t) => t.role === "candidate"), grade };
    });
  const pending = items.some((i) => i.answered && !i.grade);

  return (
    <>
      <h1 className="mb-1 text-2xl font-semibold">Feedback</h1>
      <p className="mb-6 text-sm text-neutral-500">
        Scored 1–5 by a separate grader against anchored rubrics. Most first attempts score 2–3; a 4 would impress a demanding interviewer.
      </p>
      {pending && <GradeTrigger sessionId={id} />}

      {items.map(({ q, qTurns, answered, grade }, i) => {
        const stored = grade?.scores as StoredScores | undefined;
        const rubric = rubricForCategory(q.category);
        return (
          <Section key={q.id} title={`${i + 1}. ${q.text}`}>
            {!answered ? (
              <p className="text-sm text-neutral-500">Not reached.</p>
            ) : (
              <div className="space-y-4 text-sm">
                <details>
                  <summary className="cursor-pointer text-neutral-600 dark:text-neutral-400">Transcript</summary>
                  <div className="mt-2 space-y-2">
                    {qTurns.map((t) => (
                      <p key={t.id} className="whitespace-pre-wrap">
                        <span className="font-medium">{t.role === "interviewer" ? "Interviewer" : "You"}:</span> {t.text}
                      </p>
                    ))}
                  </div>
                </details>

                {grade && stored ? (
                  <>
                    <div className="flex items-baseline gap-3">
                      <span className="text-3xl font-semibold tabular-nums">{grade.overall}</span>
                      <span className="text-neutral-500">/ 5 overall</span>
                    </div>
                    <div className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
                      <div className="mb-1 text-xs font-medium uppercase tracking-wide text-neutral-500">Main fix</div>
                      <p>{grade.mainFix}</p>
                    </div>
                    <table className="w-full text-left">
                      <tbody>
                        {rubric.criteria.map((c) => {
                          const s = stored.scores[c.key];
                          if (!s) return null;
                          return (
                            <tr key={c.key} className="border-t border-neutral-200 align-top dark:border-neutral-800">
                              <td className="w-40 py-2 pr-3 font-medium">{c.name}</td>
                              <td className="w-10 py-2 pr-3 tabular-nums">{s.score}</td>
                              <td className="py-2">
                                <q className="text-neutral-600 italic dark:text-neutral-400">{s.evidence_quote}</q>
                                <div>{s.reasoning}</div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {stored.strengths.length > 0 && (
                      <p>
                        <span className="font-medium">Strengths:</span> {stored.strengths.join("; ")}
                      </p>
                    )}
                    {stored.red_flags.length > 0 && (
                      <p className="text-red-800 dark:text-red-300">
                        <span className="font-medium">Red flags:</span> {stored.red_flags.join("; ")}
                      </p>
                    )}
                    {!grade.rewrite && (
                      <p className="text-neutral-500">
                        No stronger version for this answer: one couldn&apos;t be written and checked against your facts.
                      </p>
                    )}
                    {grade.rewrite && (
                      <div className="rounded-md bg-neutral-50 p-3 dark:bg-neutral-900">
                        <div className="mb-1 text-xs font-medium uppercase tracking-wide text-neutral-500">Stronger version (your facts only)</div>
                        <p className="whitespace-pre-wrap leading-relaxed">
                          <WithPlaceholders text={grade.rewrite} />
                        </p>
                        {grade.rewritePlaceholders.length > 0 && (
                          <ul className="mt-2 list-disc pl-5 text-xs text-neutral-600 dark:text-neutral-400">
                            {grade.rewritePlaceholders.map((p, k) => (
                              <li key={k}>
                                <code>{p.text}</code>: {p.what_is_needed}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-neutral-500">{pending ? "Grading…" : "Couldn't grade this answer."}</p>
                )}
              </div>
            )}
          </Section>
        );
      })}

      {session.jobId && (
        <Link href={`/app/jobs/${session.jobId}`} className={btnQuiet}>
          Practice this again
        </Link>
      )}
    </>
  );
}
