"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { postJson } from "@/lib/client/api";
import { btn, input } from "../../_components/ui";

export function JobForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = String(f.get("text") ?? "").trim();
    const url = String(f.get("url") ?? "").trim();
    setPending(true);
    setError(null);
    try {
      const { jobId } = await postJson<{ jobId: string }>("/ingest/job", {
        text: text || undefined,
        url: text ? undefined : url || undefined,
        interviewType: f.get("interviewType") || null,
        interviewDate: f.get("interviewDate") || null,
      });
      router.push(`/app/jobs/${jobId}`);
    } catch (err) {
      setError((err as Error).message);
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 text-sm">
      <label className="flex flex-col gap-1">
        <span className="font-medium">Job description</span>
        <textarea name="text" rows={12} className={input} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-medium">…or a link</span>
        <input name="url" type="url" placeholder="https://" className={input} />
      </label>
      <div className="grid grid-cols-2 gap-4">
        <label className="flex flex-col gap-1">
          Interview type (if known)
          <select name="interviewType" className={input} defaultValue="">
            <option value="">Not sure</option>
            <option value="behavioral">Behavioral</option>
            <option value="technical">Technical</option>
            <option value="case">Case</option>
            <option value="mixed">Mixed</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Interview date
          <input name="interviewDate" type="date" className={input} />
        </label>
      </div>
      <button className={btn} disabled={pending}>
        {pending ? "Reading the job…" : "Save job"}
      </button>
      <p role="alert" className="min-h-5 text-red-700 dark:text-red-400">
        {error}
      </p>
    </form>
  );
}
