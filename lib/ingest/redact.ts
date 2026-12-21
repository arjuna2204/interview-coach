/**
 * Removes contact details from resume text before any LLM sees it (§12).
 * Emails, phone numbers, street addresses, and profile URLs (LinkedIn, GitHub,
 * personal sites). Names are kept: they're needed to read the resume and are
 * not contact details.
 */

export type RedactionResult = { text: string; counts: { email: number; phone: number; address: number; url: number } };

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

// Phone: optional +country code, optional (area), separators of space . - , 7-15 digits.
// Requires at least 10 digits total (or 7+ with an explicit + prefix) to avoid eating years and amounts.
const PHONE_CANDIDATE = /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d[\d\s.-]{5,16}\d(?:\s?(?:x|ext\.?)\s?\d{1,5})?/gi;

// Street address: number + street name + street suffix, optionally followed by unit, city, state ZIP.
const STREET_SUFFIX =
  "(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Place|Pl|Way|Terrace|Ter|Parkway|Pkwy|Circle|Cir|Highway|Hwy|Square|Sq)";
const ADDRESS = new RegExp(
  String.raw`\b\d{1,6}\s+(?:[NSEW]\.?\s+)?(?:[A-Z][a-zA-Z0-9.'-]*\s+){1,4}${STREET_SUFFIX}\.?(?:,?\s*(?:Apt|Apartment|Suite|Ste|Unit|#)\.?\s*[\w-]+)?(?:,\s*[A-Z][a-zA-Z .'-]+)?(?:,\s*[A-Z]{2})?(?:\s+\d{5}(?:-\d{4})?)?`,
  "g",
);
// "City, ST 12345" on its own (often on the contact line).
const CITY_STATE_ZIP = /\b[A-Z][a-zA-Z .'-]+,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/g;

const PROFILE_URL =
  /\b(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/in|github\.com|twitter\.com|x\.com)\/[A-Za-z0-9_\-./%]+/gi;

function countDigits(s: string) {
  return (s.match(/\d/g) ?? []).length;
}

function looksLikePhone(s: string): boolean {
  const digits = countDigits(s);
  const trimmed = s.trim();
  if (digits < 7 || digits > 15) return false;
  // Date ranges and numeric amounts are common in resumes; require phone-like shape.
  if (/^\d{4}\s*[-–]\s*\d{4}$/.test(trimmed)) return false; // 2019-2023
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(trimmed)) return false; // 1,200,000
  if (trimmed.startsWith("+")) return digits >= 8;
  if (/\(\d{3}\)/.test(trimmed)) return digits >= 10;
  // Plain digit runs need 10+ digits and a separator pattern typical of phones, or exactly 10-11 digits.
  if (digits >= 10 && /\d{3}[\s.-]\d{3,4}[\s.-]?\d{0,4}/.test(trimmed)) return true;
  return digits >= 10 && digits <= 11 && /^\d+$/.test(trimmed.replace(/\s/g, ""));
}

export function redactContactDetails(input: string): RedactionResult {
  const counts = { email: 0, phone: 0, address: 0, url: 0 };
  let text = input;

  text = text.replace(EMAIL, () => {
    counts.email++;
    return "[REDACTED EMAIL]";
  });
  text = text.replace(PROFILE_URL, () => {
    counts.url++;
    return "[REDACTED URL]";
  });
  text = text.replace(ADDRESS, () => {
    counts.address++;
    return "[REDACTED ADDRESS]";
  });
  text = text.replace(CITY_STATE_ZIP, () => {
    counts.address++;
    return "[REDACTED ADDRESS]";
  });
  text = text.replace(PHONE_CANDIDATE, (m) => {
    // Keep surrounding whitespace the regex may have eaten.
    const lead = m.match(/^\s*/)?.[0] ?? "";
    const trail = m.match(/\s*$/)?.[0] ?? "";
    if (!looksLikePhone(m)) return m;
    counts.phone++;
    return `${lead}[REDACTED PHONE]${trail}`;
  });

  return { text, counts };
}
