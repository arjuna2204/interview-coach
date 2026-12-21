import type { LLMClient } from "@/lib/llm/client";
import {
  buildQuestionGeneratorPrompt,
  QUESTION_GENERATOR_VERSION,
  type QuestionMix,
} from "@/lib/llm/prompts/question-generator.v1";
import { QuestionSet, type ParsedJob } from "@/lib/llm/schemas";
import type { CallContext } from "@/lib/llm/types";
import { labelFacts, type FactRow } from "./facts";
import { normalizeForMatch } from "./grounding";

export type InterviewType = "behavioral" | "technical" | "case" | "why_us" | "mixed";

/** Basic question mix per interview type (weighted selection comes in Phase 3). */
export function mixFor(type: InterviewType, count: number): QuestionMix {
  const n = Math.max(1, count);
  switch (type) {
    case "behavioral":
      return { behavioral: n, technical: 0, case: 0, why_us: 0 };
    case "technical":
      return { behavioral: 0, technical: n, case: 0, why_us: 0 };
    case "case":
      return { behavioral: 0, technical: 0, case: n, why_us: 0 };
    case "why_us":
      return { behavioral: 0, technical: 0, case: 0, why_us: n };
    case "mixed": {
      // roughly 2 behavioral : 2 technical : 1 case : 1 why-us
      const why = n >= 4 ? 1 : 0;
      const kase = n >= 5 ? 1 : 0;
      const rest = n - why - kase;
      const technical = Math.floor(rest / 2);
      return { behavioral: rest - technical, technical, case: kase, why_us: why };
    }
  }
}

export async function generateQuestions(
  llm: LLMClient,
  ctx: CallContext,
  input: { job: ParsedJob; facts: FactRow[]; type: InterviewType; count: number; difficulty: 1 | 2 | 3; avoid: string[] },
) {
  const mix = mixFor(input.type, input.count);
  const { labeled } = labelFacts(input.facts);
  const { system, messages } = buildQuestionGeneratorPrompt({
    job: input.job,
    facts: labeled,
    mix,
    difficulty: input.difficulty,
    avoid: input.avoid,
  });
  const avoidSet = new Set(input.avoid.map(normalizeForMatch));
  const schema = QuestionSet.superRefine((v, c) => {
    const counts = { behavioral: 0, technical: 0, case: 0, why_us: 0 };
    for (const q of v.questions) counts[q.category]++;
    for (const k of Object.keys(mix) as (keyof QuestionMix)[]) {
      if (counts[k] !== mix[k]) {
        c.addIssue({ code: "custom", path: ["questions"], message: `expected ${mix[k]} ${k} questions, got ${counts[k]}` });
      }
    }
    v.questions.forEach((q, i) => {
      if (avoidSet.has(normalizeForMatch(q.text))) {
        c.addIssue({ code: "custom", path: ["questions", i, "text"], message: "repeats a question from the avoid list" });
      }
    });
  });
  const res = await llm.structured({
    callType: "generate_questions",
    promptVersion: QUESTION_GENERATOR_VERSION,
    tier: "interviewer",
    system,
    messages,
    schema,
    maxTokens: 6000,
    ctx,
  });
  return { questions: res.data.questions, promptVersion: QUESTION_GENERATOR_VERSION };
}
