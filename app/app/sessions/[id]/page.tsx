import { notFound, redirect } from "next/navigation";
import { ownerRepo } from "@/lib/auth/page-owner";
import { InterviewRoom } from "./interview-room";

export default async function SessionPage({ params }: PageProps<"/app/sessions/[id]">) {
  const { id } = await params;
  const { repo } = await ownerRepo();
  const session = await repo.getSession(id);
  if (!session) notFound();
  if (session.state.phase === "done") redirect(`/app/sessions/${id}/review`);
  const turns = await repo.listTurns(id);
  return (
    <InterviewRoom
      sessionId={id}
      phase={session.state.phase}
      questionNumber={Math.min(session.state.index + 1, session.state.questionIds.length)}
      totalQuestions={session.state.questionIds.length}
      initialTurns={turns.map((t) => ({ role: t.role, text: t.text }))}
    />
  );
}
