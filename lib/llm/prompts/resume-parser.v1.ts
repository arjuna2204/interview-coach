import type { ChatMessage, SystemBlock } from "../types";
import { UNTRUSTED_DATA_NOTICE, wrapUntrusted } from "./common";

export const RESUME_PARSER_VERSION = "resume_parser.v1";

const SYSTEM = `You turn a resume into structured JSON for an interview-prep tool.

Rules:
- Copy information as written. Do not infer, embellish or normalise titles, dates, employers or numbers.
- If a field is missing (no dates, no degree), use null. Never guess.
- Contact details have already been removed and appear as [REDACTED ...]; ignore them.
- facts: break every bullet and line of substance into atomic facts, one claim each, in third person ("The candidate built..."). Keep every number exactly as written. Each fact's "source" is the exact resume line it came from.
- If the text is not a resume, return empty arrays except one fact stating "The document does not appear to be a resume." with the first line as its source.

${UNTRUSTED_DATA_NOTICE}`;

export function buildResumeParserPrompt(resumeText: string): { system: SystemBlock[]; messages: ChatMessage[] } {
  return {
    system: [{ text: SYSTEM }],
    messages: [{ role: "user", content: `Parse this resume.\n\n${wrapUntrusted("resume", resumeText)}` }],
  };
}
