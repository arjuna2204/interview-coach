import { behavioralV1 } from "./behavioral.v1";
import { caseV1 } from "./case.v1";
import { technicalV1 } from "./technical.v1";
import type { Rubric, RubricId } from "./types";
import { whyUsV1 } from "./why_us.v1";

export type { Criterion, Rubric, RubricId } from "./types";

/** Current rubric per id. Bump the version file (and run evals) to change one. */
export const RUBRICS: Record<RubricId, Rubric> = {
  behavioral: behavioralV1,
  technical: technicalV1,
  case: caseV1,
  why_us: whyUsV1,
};

export type QuestionCategory = "behavioral" | "technical" | "case" | "why_us";

/** Each question category is graded with its own rubric. */
export function rubricForCategory(category: QuestionCategory): Rubric {
  return RUBRICS[category];
}

/** Renders a rubric for a grader prompt, anchors and examples included. */
export function renderRubric(r: Rubric): string {
  const lines: string[] = [`Rubric: ${r.title} (${r.version})`, ""];
  for (const c of r.criteria) {
    lines.push(`## ${c.name} [key: ${c.key}]`, c.description, "");
    for (const level of [1, 3, 5] as const) {
      lines.push(`Score ${level}: ${c.anchors[level]}`);
      for (const ex of c.examples[level]) {
        lines.push(`  Example (scores ${level}) for "${ex.question}":`, `    "${ex.answer}"`, `    Why: ${ex.why}`);
      }
    }
    lines.push("Scores 2 and 4 sit between the anchors above.", "");
  }
  if (r.notes.length) {
    lines.push("Rubric-specific rules:", ...r.notes.map((n) => `- ${n}`));
  }
  return lines.join("\n");
}
