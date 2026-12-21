"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/client/api";
import { btnQuiet } from "../../../_components/ui";

/** Kicks off grading once when the review page has ungraded answers. */
export function GradeTrigger({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const ran = useRef(-1);

  useEffect(() => {
    if (ran.current === attempt) return;
    ran.current = attempt;
    setError(null);
    postJson<{ failed: number }>(`/session/${sessionId}/finish`, {})
      .then((r) => {
        if (r.failed > 0) setError(`${r.failed} answer(s) couldn't be graded.`);
        router.refresh();
      })
      .catch((err: Error) => setError(err.message));
  }, [attempt, sessionId, router]);

  return (
    <div className="mb-6 rounded-md border border-neutral-200 p-3 text-sm dark:border-neutral-800" aria-live="polite">
      {error ? (
        <span className="flex items-center gap-3">
          <span className="text-red-700 dark:text-red-400">{error}</span>
          <button className={btnQuiet} onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </button>
        </span>
      ) : (
        "Grading your answers. This can take a minute…"
      )}
    </div>
  );
}
