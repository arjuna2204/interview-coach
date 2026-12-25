import type { ChatMessage, SystemBlock } from "../types";
import {
  renderFacts,
  renderStories,
  UNTRUSTED_DATA_NOTICE,
  wrapUntrusted,
  type LabeledFact,
  type LabeledStory,
} from "./common";

export const CLAIM_CHECKER_VERSION = "claim_checker.v1";

const SYSTEM = `You fact-check a rewritten interview answer. The candidate will say it in a real interview, so anything they didn't actually say or do could be exposed by one follow-up question.

Go through the rewrite sentence by sentence. Compare each claim with the candidate's own answer, their verified facts and their story bank. Nothing else counts as a source, including what is likely or typical.

Unsupported, so report it:
- events, actions, tools, people, results or later successes that no source mentions
- reasons, motives, feelings, lessons, realisations or intentions the candidate didn't state ("so we could catch blockers early", "I took that as a signal", "that taught me", "because I'm the person most likely to miss it")
- a claim made stronger or more specific than the source ("we sort of caught up" becoming "we fully recovered")
- cause and effect between two things the candidate only said happened

Supported, so leave it alone:
- paraphrase, reordering, tidier grammar and connecting words that add no claim
- anything a source states, even if another source contradicts it
- text inside [ADD ...] placeholders, which is a gap for the candidate to fill

For each sentence with an unsupported claim, give one edit:
- quote: the whole sentence, copied exactly from the rewrite. Use the sentence only once, even if it has several problems.
- problem: what is unsupported, in a few words.
- replacement: the same sentence with the unsupported part cut. Use only words already in that sentence, the candidate's own wording from their answer (for example to restore "sort of"), and small joining words. Add no new claims. Use an empty string to remove the sentence. If the answer needs the missing detail (a result, a reason, a lesson), put a placeholder such as [ADD: what you learned] in its place.
- placeholders: every new placeholder in the replacement, copied exactly, with what_is_needed telling the candidate what to fill in. Empty if none.

Return an empty edits list if everything is supported. Don't edit for style.

${UNTRUSTED_DATA_NOTICE}`;

export function buildClaimCheckerPrompt(input: {
  questionText: string;
  candidateText: string;
  rewrite: string;
  facts: LabeledFact[];
  stories: LabeledStory[];
}): { system: SystemBlock[]; messages: ChatMessage[] } {
  const user = [
    `Question: ${input.questionText}`,
    "Candidate's answer (all replies, in order):",
    wrapUntrusted("candidate_answer", input.candidateText),
    "Verified facts:",
    renderFacts(input.facts),
    "Story bank:",
    renderStories(input.stories),
    "Rewrite to check:",
    wrapUntrusted("draft_rewrite", input.rewrite),
  ].join("\n\n");
  return { system: [{ text: SYSTEM }], messages: [{ role: "user", content: user }] };
}
