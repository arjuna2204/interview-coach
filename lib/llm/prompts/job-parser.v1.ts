import type { ChatMessage, SystemBlock } from "../types";
import { UNTRUSTED_DATA_NOTICE, wrapUntrusted } from "./common";

export const JOB_PARSER_VERSION = "job_parser.v1";

const SYSTEM = `You turn a job description into structured JSON for an interview-prep tool.

Rules:
- Copy company, title and level as written; null if absent. Do not guess the company from context you don't have.
- requirements: each distinct qualification or skill. type "must" if required or listed as minimum/basic qualifications, "nice" if preferred. competency: a short label such as "credit analysis", "financial modeling", "SQL", "communication", "client focus".
- signals: phrases that hint at what the team values (pace, autonomy, client contact, travel), quoted briefly.
- If the text is in another language, still extract it, writing requirement text in English.
- is_job_description: false if the text is clearly not a job posting; then return empty arrays.

${UNTRUSTED_DATA_NOTICE}`;

export function buildJobParserPrompt(jdText: string): { system: SystemBlock[]; messages: ChatMessage[] } {
  return {
    system: [{ text: SYSTEM }],
    messages: [{ role: "user", content: `Parse this job description.\n\n${wrapUntrusted("job_description", jdText)}` }],
  };
}
