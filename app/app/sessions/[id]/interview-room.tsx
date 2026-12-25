"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiPath, postJson, readError } from "@/lib/client/api";
import { joinSpeech, useSpeechInput } from "@/lib/client/speech";
import { btn, btnQuiet, input } from "../../_components/ui";

type Turn = { role: "interviewer" | "candidate"; text: string };

function useElapsed(runningSince: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!runningSince) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [runningSince]);
  if (!runningSince) return "0:00";
  const s = Math.max(0, Math.floor((now - runningSince) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function InterviewRoom(props: {
  sessionId: string;
  phase: "not_started" | "awaiting_answer" | "done";
  questionNumber: number;
  totalQuestions: number;
  initialTurns: Turn[];
}) {
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>(props.initialTurns);
  const [answer, setAnswer] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askedAt, setAskedAt] = useState<number | null>(props.phase === "awaiting_answer" ? Date.now() : null);
  const [questionNumber, setQuestionNumber] = useState(props.questionNumber);
  const started = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);
  const elapsed = useElapsed(streaming || done ? null : askedAt);
  const appendSpeech = useCallback((text: string) => setAnswer((a) => joinSpeech(a, text)), []);
  const speech = useSpeechInput(appendSpeech);
  // While dictating, show the phrase in progress after the text recognised so far.
  const shownAnswer = speech.listening ? joinSpeech(answer, speech.interim) : answer;

  // Braces matter: newer browsers return a Promise from scrollIntoView, and an
  // effect that returns anything but a cleanup function crashes React.
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  const runTurn = useCallback(
    async (candidate?: string) => {
      setStreaming(true);
      setError(null);
      const durationMs = askedAt ? Date.now() - askedAt : undefined;
      let baseLen = 0;
      setTurns((t) => {
        baseLen = t.length;
        return candidate !== undefined ? [...t, { role: "candidate", text: candidate }] : t;
      });
      try {
        const res = await fetch(apiPath("/interview/turn"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sessionId: props.sessionId, answer: candidate, durationMs }),
        });
        if (!res.ok || !res.body) throw new Error(await readError(res));
        const kind = res.headers.get("x-turn-kind");
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        setTurns((t) => [...t, { role: "interviewer", text: "" }]);
        for (;;) {
          const { done: end, value } = await reader.read();
          if (end) break;
          setTurns((t) => {
            const copy = t.slice();
            const last = copy[copy.length - 1];
            copy[copy.length - 1] = { ...last, text: last.text + value };
            return copy;
          });
        }
        if (kind === "ask") setQuestionNumber((n) => n + 1);
        if (res.headers.get("x-session-phase") === "done") setDone(true);
        else setAskedAt(Date.now());
      } catch (err) {
        setError((err as Error).message || "The connection dropped. Try sending again.");
        // Roll back to before this turn and let them resend the same answer.
        setTurns((t) => t.slice(0, baseLen));
        if (candidate !== undefined) setAnswer(candidate);
      } finally {
        setStreaming(false);
      }
    },
    [askedAt, props.sessionId],
  );

  useEffect(() => {
    if (props.phase === "not_started" && !started.current) {
      started.current = true;
      void runTurn();
    }
  }, [props.phase, runTurn]);

  function submit() {
    const text = shownAnswer.trim();
    if (!text || streaming || done) return;
    speech.cancel();
    setAnswer("");
    void runTurn(text);
  }

  async function endEarly() {
    if (!confirm("End the interview now? Answers so far will be graded.")) return;
    speech.cancel();
    try {
      await postJson(`/session/${props.sessionId}/end`, {});
      router.push(`/app/sessions/${props.sessionId}/review`);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between text-sm text-neutral-500">
        <span>
          Question {questionNumber} of {props.totalQuestions}
        </span>
        <span aria-label="Time on this answer" className="tabular-nums">
          {elapsed}
        </span>
      </div>

      <ol className="flex flex-col gap-4" aria-live="polite">
        {turns.map((t, i) => (
          <li key={i} className={t.role === "interviewer" ? "max-w-[85%]" : "ml-auto max-w-[85%]"}>
            <div className="mb-1 text-xs text-neutral-500">{t.role === "interviewer" ? "Interviewer" : "You"}</div>
            <div
              className={
                t.role === "interviewer"
                  ? "whitespace-pre-wrap rounded-lg bg-neutral-100 px-4 py-3 dark:bg-neutral-900"
                  : "whitespace-pre-wrap rounded-lg border border-neutral-200 px-4 py-3 dark:border-neutral-800"
              }
            >
              {t.text || "…"}
            </div>
          </li>
        ))}
      </ol>
      <div ref={bottom} />

      {done ? (
        <div className="flex items-center gap-3">
          <p className="text-sm">The interview is over.</p>
          <button className={btn} onClick={() => router.push(`/app/sessions/${props.sessionId}/review`)}>
            See feedback
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <label htmlFor="answer" className="sr-only">
            Your answer
          </label>
          <textarea
            id="answer"
            rows={6}
            className={input}
            value={shownAnswer}
            disabled={streaming}
            readOnly={speech.listening}
            placeholder={
              speech.supported ? "Press the mic and speak, or type your answer." : "Answer as you would out loud."
            }
            onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <div className="flex items-center justify-between">
            <button className={btnQuiet} onClick={endEarly} disabled={streaming}>
              End interview
            </button>
            <div className="flex items-center gap-3">
              <span className="hidden text-xs text-neutral-500 sm:inline">Ctrl/⌘ + Enter</span>
              {speech.supported && (
                <button
                  type="button"
                  className={
                    speech.listening
                      ? `${btnQuiet} border-red-400 text-red-700 dark:border-red-500 dark:text-red-400`
                      : btnQuiet
                  }
                  onClick={speech.listening ? speech.stop : speech.start}
                  disabled={streaming}
                  aria-pressed={speech.listening}
                >
                  <span aria-hidden className={speech.listening ? "animate-pulse" : undefined}>
                    ●{" "}
                  </span>
                  {speech.listening ? "Stop" : "Speak"}
                </button>
              )}
              <button className={btn} onClick={submit} disabled={streaming || !shownAnswer.trim()}>
                {streaming ? "…" : "Send"}
              </button>
            </div>
          </div>
        </div>
      )}
      <p role="alert" className="min-h-5 text-sm text-red-700 dark:text-red-400">
        {error ?? speech.error}
      </p>
    </div>
  );
}
