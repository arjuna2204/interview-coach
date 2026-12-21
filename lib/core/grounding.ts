/**
 * Deterministic grounding checks. These back up the prompts: if a check fails,
 * the LLM client retries once with the problem spelled out, then fails cleanly.
 */

/** Lowercase, unify quotes/dashes, collapse whitespace, drop most punctuation at edges. */
export function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\s+/g, " ")
    .trim();
}

function stripEdgePunct(s: string) {
  return s.replace(/^[\s"'.,;:!?()[\]-]+|[\s"'.,;:!?()[\]-]+$/g, "");
}

/**
 * True if the quote appears in the source after normalization. Quotes joined
 * with "..." are checked piece by piece (each piece must appear, in order).
 */
export function quoteAppearsIn(quote: string, source: string): boolean {
  const src = normalizeForMatch(source);
  const pieces = normalizeForMatch(quote)
    .split(/\.\.\.|…/)
    .map(stripEdgePunct)
    .filter(Boolean);
  if (!pieces.length) return false;
  let from = 0;
  for (const p of pieces) {
    const at = src.indexOf(p, from);
    if (at === -1) return false;
    from = at + p.length;
  }
  return true;
}

/** Placeholders: [ADD ...] / [ADD: ...] / [ADD METRIC: ...]. */
export const PLACEHOLDER_RE = /\[ADD[^\]]*\]/g;

export function findPlaceholders(text: string): string[] {
  return text.match(PLACEHOLDER_RE) ?? [];
}

/**
 * Numbers that carry facts: amounts, percentages, multiples, counts, years.
 * Returns canonical strings (commas removed, trailing .0 dropped).
 * Single digits 0-9 used as plain words ("2 teammates") are included, since
 * counts can be fabricated too.
 */
export function extractNumbers(text: string): string[] {
  const withoutPlaceholders = text.replace(PLACEHOLDER_RE, " ");
  const out: string[] = [];
  const re = /(?<![\w.])\$?\d[\d,]*(?:\.\d+)?/g;
  for (const m of withoutPlaceholders.matchAll(re)) {
    out.push(canonicalNumber(m[0]));
  }
  return out;
}

function canonicalNumber(raw: string): string {
  let s = raw.replace(/^\$/, "").replace(/,/g, "");
  if (s.includes(".")) s = s.replace(/\.?0+$/, "");
  return s;
}

/**
 * Numbers in `text` that don't appear anywhere in the allowed sources.
 * Step labels like "1." at the start of a line and ordinals are ignored.
 */
export function unsupportedNumbers(text: string, sources: string[]): string[] {
  const allowed = new Set(sources.flatMap(extractNumbers));
  const cleaned = text.replace(/^\s*\d+[.)]\s/gm, " ");
  const missing = extractNumbers(cleaned).filter((n) => !allowed.has(n));
  return [...new Set(missing)];
}

export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}
