import type { CompetencyScoreRow } from "@/lib/db/repo";

/** Weight of the newest observation in the rolling score. */
export const EWMA_ALPHA = 0.3;

/**
 * Exponentially weighted moving average of 1–5 scores. The first observation
 * sets the score; later ones move it by alpha. Rounded to 2 dp (DB numeric(4,2)).
 */
export function updateCompetency(prev: CompetencyScoreRow | undefined, competency: string, score: number, alpha = EWMA_ALPHA): CompetencyScoreRow {
  if (!Number.isFinite(score) || score < 1 || score > 5) throw new RangeError(`score out of range: ${score}`);
  const rolling = prev ? alpha * score + (1 - alpha) * prev.rollingScore : score;
  return {
    competency,
    rollingScore: Math.round(rolling * 100) / 100,
    nObservations: (prev?.nObservations ?? 0) + 1,
  };
}
