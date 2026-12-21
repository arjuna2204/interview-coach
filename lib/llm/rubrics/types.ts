export type ScoreLevel = 1 | 3 | 5;

/** A sample answer pinned to a score level, with the question it answers. */
export type AnchorExample = { question: string; answer: string; why: string };

export type Criterion = {
  key: string;
  name: string;
  description: string;
  /** What a 1, 3 and 5 look like. 2 and 4 sit between them. */
  anchors: Record<ScoreLevel, string>;
  /** At least one sample answer per level (spec §8). */
  examples: Record<ScoreLevel, AnchorExample[]>;
};

export type RubricId = "behavioral" | "technical" | "case" | "why_us";

export type Rubric = {
  id: RubricId;
  version: string;
  title: string;
  criteria: Criterion[];
  /** Extra grading rules specific to this rubric. */
  notes: string[];
};
