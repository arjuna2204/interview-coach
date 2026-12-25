import type { LLMClient } from "@/lib/llm/client";
import type { LabeledFact, LabeledStory } from "@/lib/llm/prompts/common";
import { buildClaimCheckerPrompt, CLAIM_CHECKER_VERSION } from "@/lib/llm/prompts/claim-checker.v1";
import { buildGraderPrompt, GRADER_VERSION } from "@/lib/llm/prompts/grader.v1";
import type { ExchangeTurn } from "@/lib/llm/prompts/interviewer.v1";
import { buildRewriterPrompt, REWRITER_VERSION } from "@/lib/llm/prompts/rewriter.v1";
import type { Rubric } from "@/lib/llm/rubrics";
import { ClaimCheckOutput, gradeSchemaFor, RewriteOutput, type GradeOutput } from "@/lib/llm/schemas";
import type { CallContext } from "@/lib/llm/types";
import { applyClaimEdits } from "./claims";
import { storyText } from "./facts";
import { findPlaceholders, quoteAppearsIn, unsupportedNumbers, wordCount } from "./grounding";

export { GRADER_VERSION, REWRITER_VERSION };

/** Separate grader call (§6.8). Every evidence quote must appear in the candidate's words. */
export async function gradeExchange(
  llm: LLMClient,
  ctx: CallContext,
  input: {
    rubric: Rubric;
    question: { text: string; category: string; competency: string | null };
    exchange: ExchangeTurn[];
    job: { company: string | null; title: string | null; level: string | null };
    facts: LabeledFact[];
  },
): Promise<{ grade: GradeOutput; model: string; usdCost: number }> {
  const candidateText = input.exchange
    .filter((t) => t.role === "candidate")
    .map((t) => t.text)
    .join("\n\n");
  const keys = input.rubric.criteria.map((c) => c.key);
  const schema = gradeSchemaFor(keys).superRefine((v, c) => {
    for (const k of keys) {
      const q = (v.scores as Record<string, { evidence_quote: string }>)[k]?.evidence_quote ?? "";
      if (!quoteAppearsIn(q, candidateText)) {
        c.addIssue({ code: "custom", path: ["scores", k, "evidence_quote"], message: "quote is not verbatim from the candidate's replies" });
      }
    }
  });
  const { system, messages } = buildGraderPrompt({ ...input, candidateWordCount: wordCount(candidateText) });
  const res = await llm.structured({
    callType: "grade",
    promptVersion: GRADER_VERSION,
    tier: "grader",
    system,
    messages,
    schema,
    effort: "high",
    maxTokens: 8000,
    timeoutMs: 120_000,
    ctx,
  });
  return { grade: res.data as GradeOutput, model: res.model, usdCost: res.usdCost };
}

/**
 * Grounded rewrite (§6.9). Numbers must come from the answer, facts or stories;
 * placeholders listed exactly. A second call then finds unsupported claims in
 * the wording, and code cuts them. If that check fails, so does the rewrite:
 * an unchecked rewrite is never returned.
 */
export async function rewriteAnswer(
  llm: LLMClient,
  ctx: CallContext,
  input: {
    question: { text: string; category: string };
    candidateText: string;
    grade: GradeOutput;
    facts: LabeledFact[];
    stories: LabeledStory[];
  },
) {
  const factLabels = new Set(input.facts.map((f) => f.label));
  const sources = [input.candidateText, ...input.facts.map((f) => f.statement), ...input.stories.map(storyText)];
  const schema = RewriteOutput.superRefine((v, c) => {
    const inText = new Set(findPlaceholders(v.rewrite));
    const listed = new Set(v.placeholders.map((p) => p.text));
    for (const p of listed) if (!inText.has(p)) c.addIssue({ code: "custom", path: ["placeholders"], message: `placeholder not in rewrite: ${p}` });
    for (const p of inText) if (!listed.has(p)) c.addIssue({ code: "custom", path: ["placeholders"], message: `placeholder missing from list: ${p}` });
    const unknown = v.used_fact_ids.filter((id) => !factLabels.has(id));
    if (unknown.length) c.addIssue({ code: "custom", path: ["used_fact_ids"], message: `unknown fact ids: ${unknown.join(", ")}` });
    const bad = unsupportedNumbers(v.rewrite, sources);
    if (bad.length) {
      c.addIssue({ code: "custom", path: ["rewrite"], message: `numbers not in any source: ${bad.join(", ")}; use [ADD METRIC: ...] placeholders` });
    }
  });
  const { system, messages } = buildRewriterPrompt(input);
  const res = await llm.structured({
    callType: "rewrite",
    promptVersion: REWRITER_VERSION,
    tier: "grader",
    system,
    messages,
    schema,
    effort: "medium",
    maxTokens: 4000,
    timeoutMs: 120_000,
    ctx,
  });
  const checked = await checkClaims(llm, ctx, input, res.data);
  return {
    rewrite: checked.rewrite,
    claimsRemoved: checked.edits,
    model: res.model,
    usdCost: res.usdCost + checked.usdCost,
  };
}

async function checkClaims(
  llm: LLMClient,
  ctx: CallContext,
  input: { question: { text: string }; candidateText: string; facts: LabeledFact[]; stories: LabeledStory[] },
  draft: RewriteOutput,
) {
  const schema = ClaimCheckOutput.superRefine((v, c) => {
    for (const message of applyClaimEdits(draft, v.edits, input.candidateText).problems) c.addIssue({ code: "custom", path: ["edits"], message });
  });
  const { system, messages } = buildClaimCheckerPrompt({
    questionText: input.question.text,
    candidateText: input.candidateText,
    rewrite: draft.rewrite,
    facts: input.facts,
    stories: input.stories,
  });
  const res = await llm.structured({
    callType: "check_claims",
    promptVersion: CLAIM_CHECKER_VERSION,
    tier: "grader",
    system,
    messages,
    schema,
    effort: "medium",
    maxTokens: 4000,
    timeoutMs: 120_000,
    ctx,
  });
  return { rewrite: applyClaimEdits(draft, res.data.edits, input.candidateText).result, edits: res.data.edits.length, usdCost: res.usdCost };
}
