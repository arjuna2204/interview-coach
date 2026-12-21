"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { postJson } from "@/lib/client/api";
import { btn, btnQuiet, Empty, input, Section } from "../../_components/ui";

type Q = { id: string; text: string; category: string };
type Type = "behavioral" | "technical" | "case" | "why_us" | "mixed";

export function JobActions({ jobId, questions, personas }: { jobId: string; questions: Q[]; personas: { id: string; name: string }[] }) {
  const router = useRouter();
  const [type, setType] = useState<Type>("mixed");
  const [count, setCount] = useState(4);
  const [difficulty, setDifficulty] = useState<1 | 2 | 3>(2);
  const [persona, setPersona] = useState(personas[0]?.id ?? "hr_screener");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<"gen" | "start" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setBusy("gen");
    setError(null);
    try {
      const { questions: qs } = await postJson<{ questions: Q[] }>("/questions/generate", { jobId, type, count, difficulty });
      setSelected(new Set(qs.map((q) => q.id)));
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function start() {
    setBusy("start");
    setError(null);
    try {
      const ids = questions.filter((q) => selected.has(q.id)).map((q) => q.id);
      const { sessionId } = await postJson<{ sessionId: string }>("/interview/start", {
        jobId,
        questionIds: ids,
        interviewType: type,
        persona,
      });
      router.push(`/app/sessions/${sessionId}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  return (
    <>
      <Section title="Generate questions">
        <div className="grid grid-cols-3 gap-3 text-sm">
          <label className="flex flex-col gap-1">
            Type
            <select className={input} value={type} onChange={(e) => setType(e.target.value as Type)}>
              <option value="mixed">Mixed</option>
              <option value="behavioral">Behavioral</option>
              <option value="technical">Technical</option>
              <option value="case">Case</option>
              <option value="why_us">Why us</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            How many
            <input className={input} type="number" min={1} max={10} value={count} onChange={(e) => setCount(Number(e.target.value))} />
          </label>
          <label className="flex flex-col gap-1">
            Difficulty
            <select className={input} value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value) as 1 | 2 | 3)}>
              <option value={1}>Warm-up</option>
              <option value={2}>Standard</option>
              <option value={3}>Hard</option>
            </select>
          </label>
        </div>
        <button className={`${btnQuiet} mt-3`} onClick={generate} disabled={busy !== null}>
          {busy === "gen" ? "Writing questions…" : "Generate"}
        </button>
      </Section>

      <Section title={`Questions (${questions.length})`}>
        {questions.length ? (
          <ul className="space-y-2 text-sm">
            {questions.map((q) => (
              <li key={q.id}>
                <label className="flex gap-2">
                  <input type="checkbox" checked={selected.has(q.id)} onChange={() => toggle(q.id)} />
                  <span>
                    {q.text} <span className="text-xs text-neutral-500">{q.category}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Generate a set to get started.</Empty>
        )}
        <div className="mt-4 flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1">
            Interviewer
            <select className={input} value={persona} onChange={(e) => setPersona(e.target.value)}>
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button className={btn} onClick={start} disabled={busy !== null || selected.size === 0}>
            {busy === "start" ? "Starting…" : `Start interview (${selected.size})`}
          </button>
        </div>
        <p role="alert" className="mt-2 min-h-5 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      </Section>
    </>
  );
}
