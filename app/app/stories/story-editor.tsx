"use client";

import { useActionState } from "react";
import type { StoryRow } from "@/lib/core/facts";
import { COMPETENCIES } from "@/lib/llm/schemas";
import { btn, btnQuiet, input, WithPlaceholders } from "../_components/ui";
import { deleteStoryAction, saveStory, type StoryActionState } from "./actions";

const FIELDS = ["situation", "task", "action", "result"] as const;

export function StoryEditor({ story }: { story: StoryRow | null }) {
  const [state, action, pending] = useActionState<StoryActionState, FormData>(saveStory, {});
  const gaps = story ? FIELDS.some((f) => /\[ADD/.test(story[f] ?? "")) : false;

  return (
    <details open={!story} className="rounded-md border border-neutral-200 p-4 dark:border-neutral-800">
      <summary className="cursor-pointer">
        <span className="font-medium">{story?.title ?? "New story"}</span>
        {story && !story.verified && (
          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">unverified</span>
        )}
        {gaps && <span className="ml-2 text-xs text-neutral-500">has gaps</span>}
      </summary>
      {story && (
        <div className="mt-3 space-y-1 text-sm text-neutral-700 dark:text-neutral-300">
          {FIELDS.map((f) => (
            <p key={f}>
              <span className="font-medium capitalize">{f}:</span> <WithPlaceholders text={story[f] ?? ""} />
            </p>
          ))}
        </div>
      )}
      <form action={action} className="mt-4 flex flex-col gap-3 text-sm">
        {story && <input type="hidden" name="id" value={story.id} />}
        <label className="flex flex-col gap-1">
          Title
          <input name="title" defaultValue={story?.title ?? ""} className={input} required />
        </label>
        {FIELDS.map((f) => (
          <label key={f} className="flex flex-col gap-1 capitalize">
            {f}
            <textarea name={f} defaultValue={story?.[f] ?? ""} rows={2} className={input} />
          </label>
        ))}
        <label className="flex flex-col gap-1">
          Metrics (one per line, only real numbers)
          <textarea name="metrics" defaultValue={story?.metrics.join("\n") ?? ""} rows={2} className={input} />
        </label>
        <fieldset className="flex flex-wrap gap-3">
          <legend className="mb-1">Competencies</legend>
          {COMPETENCIES.map((c) => (
            <label key={c} className="flex items-center gap-1">
              <input type="checkbox" name="competencies" value={c} defaultChecked={story?.competencies.includes(c)} />
              {c}
            </label>
          ))}
        </fieldset>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="verified" defaultChecked={story?.verified ?? true} />
          This is accurate (confirmed)
        </label>
        <div className="flex items-center gap-3">
          <button className={btn} disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </button>
          {state.ok && <span className="text-green-700 dark:text-green-400">Saved.</span>}
          {state.error && <span role="alert" className="text-red-700 dark:text-red-400">{state.error}</span>}
        </div>
      </form>
      {story && (
        <form action={deleteStoryAction} className="mt-3">
          <input type="hidden" name="id" value={story.id} />
          <button className={btnQuiet}>Delete story</button>
        </form>
      )}
    </details>
  );
}
