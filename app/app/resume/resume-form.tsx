"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiPath, readError } from "@/lib/client/api";
import { btn, input } from "../_components/ui";

export function ResumeForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await fetch(apiPath("/ingest/resume"), { method: "POST", body: new FormData(e.currentTarget) });
      if (!res.ok) throw new Error(await readError(res));
      router.push("/app/stories");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Upload PDF, DOCX or TXT (max 5 MB)</span>
        <input name="file" type="file" accept=".pdf,.docx,.txt,application/pdf" className="text-sm" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">…or paste the text</span>
        <textarea name="text" rows={10} className={input} />
      </label>
      <div className="flex items-center gap-3">
        <button className={btn} disabled={pending}>
          {pending ? "Reading your resume…" : "Save and draft stories"}
        </button>
        {pending && <span className="text-sm text-neutral-500">This takes up to a minute.</span>}
      </div>
      <p role="alert" className="min-h-5 text-sm text-red-700 dark:text-red-400">
        {error}
      </p>
    </form>
  );
}
