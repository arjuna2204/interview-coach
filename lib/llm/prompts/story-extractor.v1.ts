import { COMPETENCIES } from "../schemas";
import type { ChatMessage, SystemBlock } from "../types";
import { NO_FABRICATION_RULE, renderFacts, UNTRUSTED_DATA_NOTICE, type LabeledFact } from "./common";

export const STORY_EXTRACTOR_VERSION = "story_extractor.v1";

const SYSTEM = `You draft reusable STAR interview stories from a candidate's verified facts.

Rules:
- ${NO_FABRICATION_RULE}
- Every sentence must trace to one or more facts. List those fact ids in fact_refs.
- Where a STAR part is unknown, write a placeholder such as [ADD: what was the result?] or [ADD: your specific role]. Expect results and conflict details to be missing often; do not fill them in.
- Write in first person, as the candidate would say it, but keep only what the facts support.
- metrics: copy numbers exactly as they appear in the facts. Never compute or round new numbers.
- Tag each story with 1-3 competencies from: ${COMPETENCIES.join(", ")}.
- Draft 3-8 stories, preferring facts with actions and outcomes. Skip facts too thin to make a story.

${UNTRUSTED_DATA_NOTICE}`;

export function buildStoryExtractorPrompt(facts: LabeledFact[]): { system: SystemBlock[]; messages: ChatMessage[] } {
  return {
    system: [{ text: SYSTEM }],
    messages: [{ role: "user", content: `Draft STAR stories from these facts.\n\n${renderFacts(facts)}` }],
  };
}
