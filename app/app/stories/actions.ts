"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ownerRepo } from "@/lib/auth/page-owner";
import { COMPETENCIES } from "@/lib/llm/schemas";

const StoryForm = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  situation: z.string().max(2000),
  task: z.string().max(2000),
  action: z.string().max(4000),
  result: z.string().max(2000),
  metrics: z.string().max(1000),
  competencies: z.array(z.enum(COMPETENCIES)).min(1),
  verified: z.boolean(),
});

export type StoryActionState = { ok?: boolean; error?: string };

export async function saveStory(_prev: StoryActionState, form: FormData): Promise<StoryActionState> {
  const parsed = StoryForm.safeParse({
    id: form.get("id") || undefined,
    title: form.get("title"),
    situation: form.get("situation") ?? "",
    task: form.get("task") ?? "",
    action: form.get("action") ?? "",
    result: form.get("result") ?? "",
    metrics: form.get("metrics") ?? "",
    competencies: form.getAll("competencies"),
    verified: form.get("verified") === "on",
  });
  if (!parsed.success) return { error: "Give the story a title and at least one competency." };
  const { id, metrics, ...rest } = parsed.data;
  const story = { ...rest, metrics: metrics.split("\n").map((m) => m.trim()).filter(Boolean) };
  const { repo } = await ownerRepo();
  if (id) await repo.updateStory(id, story);
  else await repo.insertStories([{ ...story, source: "user" }]);
  revalidatePath("/app/stories");
  return { ok: true };
}

export async function deleteStoryAction(form: FormData) {
  const id = z.string().uuid().parse(form.get("id"));
  const { repo } = await ownerRepo();
  await repo.deleteStory(id);
  revalidatePath("/app/stories");
}
