import { redactContactDetails } from "@/lib/ingest/redact";
import type { LLMClient } from "@/lib/llm/client";
import { buildJobParserPrompt, JOB_PARSER_VERSION } from "@/lib/llm/prompts/job-parser.v1";
import { buildResumeParserPrompt, RESUME_PARSER_VERSION } from "@/lib/llm/prompts/resume-parser.v1";
import { buildStoryExtractorPrompt, STORY_EXTRACTOR_VERSION } from "@/lib/llm/prompts/story-extractor.v1";
import { ParsedJob, ParsedResume, StoryExtraction } from "@/lib/llm/schemas";
import type { CallContext } from "@/lib/llm/types";
import { labelFacts, type FactRow } from "./facts";
import { findPlaceholders, unsupportedNumbers } from "./grounding";

/** Resume text → redacted text + structured resume + atomic facts. */
export async function parseResume(llm: LLMClient, ctx: CallContext, rawText: string) {
  const { text: redacted, counts } = redactContactDetails(rawText);
  const { system, messages } = buildResumeParserPrompt(redacted);
  // Guard: fact numbers must come from the resume itself.
  const schema = ParsedResume.superRefine((v, c) => {
    for (const [i, f] of v.facts.entries()) {
      const bad = unsupportedNumbers(f.statement, [redacted]);
      if (bad.length) {
        c.addIssue({ code: "custom", path: ["facts", i, "statement"], message: `numbers not in the resume: ${bad.join(", ")}` });
      }
    }
  });
  const res = await llm.structured({
    callType: "parse_resume",
    promptVersion: RESUME_PARSER_VERSION,
    tier: "fast",
    system,
    messages,
    schema,
    maxTokens: 8000,
    ctx,
  });
  return { redactedText: redacted, redactionCounts: counts, parsed: res.data, promptVersion: RESUME_PARSER_VERSION };
}

/** Facts → draft STAR stories, every part traceable to facts. Stories start unverified. */
export async function extractStories(llm: LLMClient, ctx: CallContext, facts: FactRow[]) {
  const { labeled, labelToId } = labelFacts(facts);
  const factText = labeled.map((f) => f.statement);
  const { system, messages } = buildStoryExtractorPrompt(labeled);
  const schema = StoryExtraction.superRefine((v, c) => {
    v.stories.forEach((s, i) => {
      const unknown = s.fact_refs.filter((r) => !labelToId.has(r));
      if (unknown.length) {
        c.addIssue({ code: "custom", path: ["stories", i, "fact_refs"], message: `unknown fact ids: ${unknown.join(", ")}` });
      }
      if (!s.fact_refs.length) {
        c.addIssue({ code: "custom", path: ["stories", i, "fact_refs"], message: "each story must cite at least one fact" });
      }
      const body = [s.situation, s.task, s.action, s.result, ...s.metrics].join("\n");
      const bad = unsupportedNumbers(body, factText);
      if (bad.length) {
        c.addIssue({
          code: "custom",
          path: ["stories", i],
          message: `numbers not in any fact: ${bad.join(", ")}; use an [ADD: ...] placeholder instead`,
        });
      }
    });
  });
  const res = await llm.structured({
    callType: "extract_stories",
    promptVersion: STORY_EXTRACTOR_VERSION,
    tier: "interviewer",
    system,
    messages,
    schema,
    maxTokens: 8000,
    ctx,
  });
  return {
    stories: res.data.stories.map((s) => ({
      ...s,
      factIds: s.fact_refs.map((r) => labelToId.get(r)!),
      hasPlaceholders: findPlaceholders([s.situation, s.task, s.action, s.result].join(" ")).length > 0,
    })),
    promptVersion: STORY_EXTRACTOR_VERSION,
  };
}

export class NotAJobDescriptionError extends Error {
  constructor() {
    super("That text doesn't look like a job description.");
    this.name = "NotAJobDescriptionError";
  }
}

export async function parseJob(llm: LLMClient, ctx: CallContext, jdText: string) {
  const { system, messages } = buildJobParserPrompt(jdText);
  const res = await llm.structured({
    callType: "parse_job",
    promptVersion: JOB_PARSER_VERSION,
    tier: "fast",
    system,
    messages,
    schema: ParsedJob,
    maxTokens: 4000,
    ctx,
  });
  if (!res.data.is_job_description || res.data.requirements.length === 0) throw new NotAJobDescriptionError();
  return { parsed: res.data, promptVersion: JOB_PARSER_VERSION };
}
