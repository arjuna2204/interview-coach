import { z } from "zod";

/**
 * Zod schemas for every structured LLM output that feeds code.
 * Kept to the JSON Schema subset structured outputs support: objects with
 * required keys, arrays, enums, nullable. Range checks the API can't enforce
 * are still enforced here, client-side, by Zod.
 */

export const COMPETENCIES = [
  "leadership",
  "teamwork",
  "conflict",
  "failure",
  "analytical",
  "initiative",
  "communication",
  "technical",
  "ethics",
  "client_focus",
] as const;
export const Competency = z.enum(COMPETENCIES);
export type Competency = z.infer<typeof Competency>;

export const QUESTION_CATEGORIES = ["behavioral", "technical", "case", "why_us"] as const;
export const QuestionCategory = z.enum(QUESTION_CATEGORIES);

const nonEmpty = z.string().trim().min(1);

// ---------------------------------------------------------------- resume (§6.1)

export const ParsedResume = z.object({
  education: z.array(
    z.object({
      institution: nonEmpty,
      degree: z.string().nullable(),
      field: z.string().nullable(),
      dates: z.string().nullable(),
      details: z.array(z.string()),
    }),
  ),
  experience: z.array(
    z.object({
      org: nonEmpty,
      role: z.string().nullable(),
      dates: z.string().nullable(),
      bullets: z.array(z.string()),
    }),
  ),
  skills: z.array(z.string()),
  certifications: z.array(z.string()),
  facts: z
    .array(
      z.object({
        statement: nonEmpty.describe("One atomic, verifiable fact, stated in third person."),
        source: nonEmpty.describe("The exact resume line or bullet the fact comes from."),
      }),
    )
    .min(1),
});
export type ParsedResume = z.infer<typeof ParsedResume>;

// ---------------------------------------------------------------- stories (§6.2)

export const StoryDraft = z.object({
  title: nonEmpty,
  situation: z.string(),
  task: z.string(),
  action: z.string(),
  result: z.string(),
  metrics: z.array(z.string()),
  competencies: z.array(Competency).min(1),
  fact_refs: z.array(z.string()).describe("Fact ids (e.g. F3) every part of the story traces to."),
});
export type StoryDraft = z.infer<typeof StoryDraft>;

export const StoryExtraction = z.object({ stories: z.array(StoryDraft) });
export type StoryExtraction = z.infer<typeof StoryExtraction>;

// ---------------------------------------------------------------- job (§6.3)

export const ParsedJob = z.object({
  company: z.string().nullable(),
  title: z.string().nullable(),
  level: z.string().nullable(),
  requirements: z.array(
    z.object({
      text: nonEmpty,
      type: z.enum(["must", "nice"]),
      competency: z.string(),
    }),
  ),
  responsibilities: z.array(z.string()),
  signals: z.array(z.string()).describe("Hints about what the team values, e.g. 'fast-paced', 'client-facing'."),
  is_job_description: z.boolean().describe("False if the text is not a job description."),
});
export type ParsedJob = z.infer<typeof ParsedJob>;

// ---------------------------------------------------------------- questions (§6.6, basic)

export const GeneratedQuestion = z.object({
  category: QuestionCategory,
  competency: Competency,
  difficulty: z.number().int().min(1).max(3),
  text: nonEmpty,
  why_asked: nonEmpty,
});
export type GeneratedQuestion = z.infer<typeof GeneratedQuestion>;

export const QuestionSet = z.object({ questions: z.array(GeneratedQuestion).min(1) });

// ---------------------------------------------------------------- interviewer (§6.7)

export const InterviewerDecision = z.object({
  reason: z.string().describe("One sentence: why probe or move on."),
  action: z.enum(["followup", "next", "redirect"]),
  focus: z.string().nullable().describe("For a follow-up: the specific thing the candidate said that needs probing."),
});
export type InterviewerDecision = z.infer<typeof InterviewerDecision>;

// ---------------------------------------------------------------- rewrite (§6.9)

export const RewriteOutput = z.object({
  rewrite: nonEmpty,
  used_fact_ids: z.array(z.string()),
  placeholders: z.array(z.object({ text: nonEmpty, what_is_needed: nonEmpty })),
});
export type RewriteOutput = z.infer<typeof RewriteOutput>;

/** Edits that remove unsupported claims from a rewrite. Applied by lib/core/claims.ts. */
export const ClaimEdit = z.object({
  quote: nonEmpty,
  problem: nonEmpty,
  replacement: z.string(),
  placeholders: z.array(z.object({ text: nonEmpty, what_is_needed: nonEmpty })),
});
export type ClaimEdit = z.infer<typeof ClaimEdit>;
export const ClaimCheckOutput = z.object({ edits: z.array(ClaimEdit) });

// ---------------------------------------------------------------- grade (§6.8)

/** Grade schema is built per rubric so every criterion key is required. See lib/core/grading.ts. */
export function gradeSchemaFor(criterionKeys: string[]) {
  const criterion = z.object({
    evidence_quote: z.string().describe("Exact words from the candidate's answer this score is based on."),
    reasoning: nonEmpty,
    score: z.number().int().min(1).max(5),
  });
  const scores = z.object(Object.fromEntries(criterionKeys.map((k) => [k, criterion])));
  return z.object({
    scores,
    overall: z.number().int().min(1).max(5),
    main_fix: nonEmpty,
    strengths: z.array(z.string()).max(2),
    red_flags: z.array(z.string()),
    answered_the_question: z.boolean(),
  });
}

export type CriterionScore = { evidence_quote: string; reasoning: string; score: number };
export type GradeOutput = {
  scores: Record<string, CriterionScore>;
  overall: number;
  main_fix: string;
  strengths: string[];
  red_flags: string[];
  answered_the_question: boolean;
};
