import type { ClaimEdit, RewriteOutput } from "@/lib/llm/schemas";
import { extractNumbers, findPlaceholders, PLACEHOLDER_RE } from "./grounding";

/**
 * Applies the claim checker's edits to a rewrite. The checker can only cut
 * wording or leave a gap: outside placeholders, a replacement may use words
 * from the sentence it replaces, phrases the candidate used in their answer
 * (to undo an overstatement), and the joining words below. That keeps the
 * check itself from introducing a new claim.
 */
const JOINING_WORDS = new Set(
  "a an and as at but by for from he i in is it its my of on or our she that the their them then they this to was we were with".split(" "),
);

function words(s: string): string[] {
  return (
    s
      .replace(PLACEHOLDER_RE, " ")
      .toLowerCase()
      .replace(/[\u2018\u2019]/g, "'")
      .match(/[\p{L}\p{N}']+/gu) ?? []
  );
}

/** Runs of consecutive words in `text` that are neither allowed nor a phrase from the candidate's answer. */
function addedPhrases(text: string, allowed: Set<string>, candidateWords: string): string[] {
  const runs: string[][] = [[]];
  for (const w of words(text)) {
    if (allowed.has(w) || JOINING_WORDS.has(w)) runs.push([]);
    else runs[runs.length - 1].push(w);
  }
  return runs.map((r) => r.join(" ")).filter((r) => r && !candidateWords.includes(` ${r} `));
}

export function applyClaimEdits(draft: RewriteOutput, edits: ClaimEdit[], candidateText: string): { result: RewriteOutput; problems: string[] } {
  const problems: string[] = [];
  const candidateWords = ` ${words(candidateText).join(" ")} `;
  const spans: { start: number; end: number; text: string }[] = [];
  const needs = new Map(draft.placeholders.map((p) => [p.text, p.what_is_needed]));

  for (const e of edits) {
    const quote = e.quote.trim();
    const start = quote ? draft.rewrite.indexOf(quote) : -1;
    if (start === -1) {
      problems.push(`quote is not copied exactly from the rewrite: "${quote}"`);
      continue;
    }
    if (draft.rewrite.indexOf(quote, start + 1) !== -1) problems.push(`quote appears more than once; quote the whole sentence: "${quote}"`);
    const added = addedPhrases(e.replacement, new Set(words(quote)), candidateWords);
    const numbers = new Set([...extractNumbers(quote), ...extractNumbers(candidateText)]);
    added.push(...extractNumbers(e.replacement).filter((n) => !numbers.has(n)));
    if (added.length) problems.push(`replacement adds words not in the sentence or the candidate's answer: ${[...new Set(added)].join(", ")}`);
    for (const p of e.placeholders) if (!needs.has(p.text)) needs.set(p.text, p.what_is_needed);
    spans.push({ start, end: start + quote.length, text: e.replacement.trim() });
  }

  spans.sort((a, b) => a.start - b.start);
  if (spans.some((s, i) => i > 0 && s.start < spans[i - 1].end)) problems.push("edits overlap; use one edit per sentence");

  let text = "";
  let at = 0;
  for (const s of spans) {
    text += draft.rewrite.slice(at, s.start) + s.text;
    at = Math.max(at, s.end);
  }
  text = (text + draft.rewrite.slice(at))
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text) problems.push("the edits remove the whole rewrite");

  const inText = [...new Set(findPlaceholders(text))];
  for (const p of inText) if (!needs.has(p)) problems.push(`new placeholder missing from the placeholders list: ${p}`);

  return {
    result: {
      ...draft,
      rewrite: text,
      placeholders: inText.map((p) => ({ text: p, what_is_needed: needs.get(p) ?? "" })),
    },
    problems,
  };
}
