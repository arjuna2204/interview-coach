import { COMPETENCIES, type ParsedJob } from "../schemas";
import type { ChatMessage, SystemBlock } from "../types";
import { renderFacts, UNTRUSTED_DATA_NOTICE, wrapUntrusted, type LabeledFact } from "./common";

export const QUESTION_GENERATOR_VERSION = "question_generator.v2";

export type QuestionMix = { behavioral: number; technical: number; case: number; why_us: number };

const SYSTEM = `You write interview questions a real interviewer at the hiring firm would ask for this role.

Rules:
- Match the role: finance roles get finance technicals (accounting, valuation, credit, CRE, markets); analytics roles get SQL, Python, statistics and data cases; AI/strategy roles get AI/ML basics and judgment cases.
- Behavioral questions target specific competencies. Prefer ones where the candidate's facts look thin, so practice is useful.
- competency: the one skill the question mainly tests, from: ${COMPETENCIES.join(", ")}. Progress is tracked by this label.
- Technical questions have a checkable answer. Case questions name a concrete scenario with a few numbers.
- difficulty: 1 = screening, 2 = typical first round, 3 = superday / senior interviewer.
- why_asked: one sentence on what the question tests and why it's relevant to this candidate and role.
- Write each question as the interviewer would say it, in one or two sentences. No numbering.
- Never repeat a question from the avoid list.

${UNTRUSTED_DATA_NOTICE}`;

export function buildQuestionGeneratorPrompt(input: {
  job: ParsedJob;
  facts: LabeledFact[];
  mix: QuestionMix;
  difficulty: 1 | 2 | 3;
  avoid: string[];
}): { system: SystemBlock[]; messages: ChatMessage[] } {
  const { job, mix } = input;
  const jobSummary = [
    `Company: ${job.company ?? "unknown"}`,
    `Title: ${job.title ?? "unknown"}`,
    `Level: ${job.level ?? "unknown"}`,
    "Requirements:",
    ...job.requirements.map((r) => `- (${r.type}) ${r.text} [${r.competency}]`),
    "Responsibilities:",
    ...job.responsibilities.map((r) => `- ${r}`),
  ].join("\n");
  const user = [
    `Write exactly ${mix.behavioral} behavioral, ${mix.technical} technical, ${mix.case} case and ${mix.why_us} why-us questions at difficulty around ${input.difficulty}.`,
    "",
    wrapUntrusted("job_description", jobSummary),
    "",
    "Candidate facts:",
    renderFacts(input.facts),
    "",
    "Avoid these questions:",
    input.avoid.length ? input.avoid.map((q) => `- ${q}`).join("\n") : "(none)",
  ].join("\n");
  return { system: [{ text: SYSTEM }], messages: [{ role: "user", content: user }] };
}
