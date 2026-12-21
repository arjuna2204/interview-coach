import { UNTRUSTED_DATA_NOTICE, wrapUntrusted } from "./untrusted";

export { UNTRUSTED_DATA_NOTICE, wrapUntrusted };

export type LabeledFact = { label: string; statement: string };
export type LabeledStory = {
  label: string;
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  metrics: string[];
};

/** Facts as "F1: ..." lines inside a <facts> data tag. */
export function renderFacts(facts: LabeledFact[]): string {
  const body = facts.length ? facts.map((f) => `${f.label}: ${f.statement}`).join("\n") : "(none)";
  return wrapUntrusted("facts", body);
}

export function renderStories(stories: LabeledStory[]): string {
  const body = stories.length
    ? stories
        .map(
          (s) =>
            `${s.label}: ${s.title}\n  Situation: ${s.situation}\n  Task: ${s.task}\n  Action: ${s.action}\n  Result: ${s.result}` +
            (s.metrics.length ? `\n  Metrics: ${s.metrics.join("; ")}` : ""),
        )
        .join("\n\n")
    : "(none)";
  return wrapUntrusted("story_bank", body);
}

export const NO_FABRICATION_RULE =
  "Never invent experience, employers, metrics, credentials, dates or outcomes. Use only facts present in the provided data. Where a fact is missing, write a placeholder in square brackets that starts with ADD, for example [ADD: the dollar size of the loan].";
