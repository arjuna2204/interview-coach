import type { GradeOutput } from "../schemas";
import type { ChatMessage, SystemBlock } from "../types";
import {
  NO_FABRICATION_RULE,
  renderFacts,
  renderStories,
  UNTRUSTED_DATA_NOTICE,
  wrapUntrusted,
  type LabeledFact,
  type LabeledStory,
} from "./common";

export const REWRITER_VERSION = "rewriter.v2";

const SYSTEM = `You rewrite a candidate's interview answer into a stronger version they could actually give.

Grounding rules (most important):
- ${NO_FABRICATION_RULE}
- Allowed sources: the candidate's own replies, their verified facts, and their story bank. Nothing else.
- Every number, name, employer, tool, date and outcome in the rewrite must appear in an allowed source. If the stronger answer needs one that isn't there, write a placeholder like [ADD METRIC: loan size in $] or [ADD: what happened at committee].
- The same goes for claims without numbers. Do not state a reason, motive, feeling, lesson, reaction, consequence or later success the candidate didn't give, even if it is likely or harmless ("so we could catch problems early", "that taught me", "it has paid off since"). Leave it out, or use a placeholder if the answer needs it.
- Before finishing, check each sentence: if you can't point to the source for a claim, cut it or replace it with a placeholder.
- Copy each placeholder exactly into the placeholders list with what_is_needed explaining what to fill in.
- used_fact_ids: the fact ids (F1, F2, ...) you drew on. Empty if none.

Quality:
- Fix the grader's main issue first. Use clear STAR structure for behavioral answers, step-by-step reasoning for technical ones, and a framework plus recommendation for cases.
- First person, natural spoken English, about 150-250 words. No headings or bullets.

${UNTRUSTED_DATA_NOTICE}`;

export function buildRewriterPrompt(input: {
  question: { text: string; category: string };
  candidateText: string;
  grade: Pick<GradeOutput, "main_fix" | "red_flags" | "strengths">;
  facts: LabeledFact[];
  stories: LabeledStory[];
}): { system: SystemBlock[]; messages: ChatMessage[] } {
  const user = [
    `Question (${input.question.category}): ${input.question.text}`,
    "",
    "Candidate's answer (all replies, in order):",
    wrapUntrusted("candidate_answer", input.candidateText),
    "",
    `Grader's main fix: ${input.grade.main_fix}`,
    input.grade.red_flags.length ? `Red flags to remove: ${input.grade.red_flags.join("; ")}` : "",
    input.grade.strengths.length ? `Keep these strengths: ${input.grade.strengths.join("; ")}` : "",
    "",
    "Verified facts:",
    renderFacts(input.facts),
    "",
    "Story bank:",
    renderStories(input.stories),
  ]
    .filter((l) => l !== "")
    .join("\n");
  return { system: [{ text: SYSTEM }], messages: [{ role: "user", content: user }] };
}
