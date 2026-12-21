import type { LabeledFact, LabeledStory } from "@/lib/llm/prompts/common";

export type FactRow = { id: string; statement: string };
export type StoryRow = {
  id: string;
  title: string;
  situation: string | null;
  task: string | null;
  action: string | null;
  result: string | null;
  metrics: string[];
  competencies: string[];
  verified: boolean;
};

/** Short labels (F1, F2...) for prompts, with a map back to DB ids. */
export function labelFacts(facts: FactRow[]): { labeled: LabeledFact[]; labelToId: Map<string, string> } {
  const labelToId = new Map<string, string>();
  const labeled = facts.map((f, i) => {
    const label = `F${i + 1}`;
    labelToId.set(label, f.id);
    return { label, statement: f.statement };
  });
  return { labeled, labelToId };
}

export function labelStories(stories: StoryRow[]): { labeled: LabeledStory[]; labelToId: Map<string, string> } {
  const labelToId = new Map<string, string>();
  const labeled = stories.map((s, i) => {
    const label = `S${i + 1}`;
    labelToId.set(label, s.id);
    return {
      label,
      title: s.title,
      situation: s.situation ?? "",
      task: s.task ?? "",
      action: s.action ?? "",
      result: s.result ?? "",
      metrics: s.metrics,
    };
  });
  return { labeled, labelToId };
}

export function storyText(s: LabeledStory): string {
  return [s.title, s.situation, s.task, s.action, s.result, ...s.metrics].join("\n");
}
