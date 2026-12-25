import type { MockTransport } from "../transports/mock";
import type { TransportRequest } from "../types";

/**
 * Default responders for LLM_MODE=mock (local dev without a key, e2e, CI).
 * They read the prompt and return replies that pass every schema and
 * grounding guard, so the whole flow runs offline. Not used in tests that
 * script their own replies.
 */

function userText(req: TransportRequest): string {
  return req.messages
    .filter((m) => m.role === "user")
    .map((m) => (typeof m.content === "string" ? m.content : ""))
    .join("\n");
}

function between(text: string, tag: string): string {
  return text.match(new RegExp(`<${tag}>\\n?([\\s\\S]*?)\\n?</${tag}>`))?.[1] ?? "";
}

function candidateLines(transcript: string): string[] {
  return transcript
    .split(/\n\n/)
    .filter((b) => b.startsWith("Candidate: "))
    .map((b) => b.slice("Candidate: ".length).trim());
}

function firstWords(s: string, n: number) {
  return s.split(/\s+/).slice(0, n).join(" ");
}

function criterionKeys(req: TransportRequest): string[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const shape = (req.outputSchema as any)?.shape?.scores?.shape;
  return shape ? Object.keys(shape) : [];
}

export function installDefaultFixtures(t: MockTransport) {
  t.on("parse_resume", (req) => {
    const resume = between(userText(req), "resume");
    const lines = resume
      .split("\n")
      .map((l) => l.replace(/^[-•*]\s*/, "").trim())
      .filter((l) => l.length >= 25 && !l.includes("[REDACTED"))
      .slice(0, 8);
    const facts = (lines.length ? lines : ["The candidate provided a resume."]).map((l) => ({ statement: l, source: l }));
    return {
      education: [],
      experience: [{ org: "Example Org", role: null, dates: null, bullets: lines.slice(0, 3) }],
      skills: ["Excel", "SQL"],
      certifications: [],
      facts,
    };
  });

  t.on("extract_stories", (req) => {
    const facts = between(userText(req), "facts")
      .split("\n")
      .map((l) => l.match(/^(F\d+): (.*)$/))
      .filter((m): m is RegExpMatchArray => !!m)
      .slice(0, 2);
    return {
      stories: facts.map(([, label, statement], i) => ({
        title: `Story ${i + 1}: ${firstWords(statement, 6)}`,
        situation: statement,
        task: "[ADD: what you were asked to do]",
        action: "[ADD: the steps you personally took]",
        result: "[ADD METRIC: the measurable outcome]",
        metrics: [],
        competencies: [i % 2 ? "teamwork" : "analytical"],
        fact_refs: [label],
      })),
    };
  });

  t.on("parse_job", (req) => {
    const jd = between(userText(req), "job_description");
    const looksLikeJob = /responsib|requirement|qualif|experience|role|analyst|associate/i.test(jd);
    return {
      company: "Example Bank",
      title: "Analyst",
      level: "Entry level",
      requirements: looksLikeJob
        ? [
            { text: "Strong Excel and financial modelling skills", type: "must", competency: "technical" },
            { text: "Clear written and verbal communication", type: "must", competency: "communication" },
            { text: "Experience working in teams", type: "nice", competency: "teamwork" },
          ]
        : [],
      responsibilities: ["Build and maintain financial models", "Prepare client materials"],
      signals: ["fast-paced"],
      is_job_description: looksLikeJob,
    };
  });

  t.on("generate_questions", (req) => {
    const m = userText(req).match(/exactly (\d+) behavioral, (\d+) technical, (\d+) case and (\d+) why-us/);
    const [b, te, c, w] = m ? m.slice(1).map(Number) : [1, 0, 0, 0];
    const bank = {
      behavioral: ["Tell me about a time you had to deliver under a tight deadline.", "Describe a disagreement with a teammate and how you resolved it.", "Tell me about a mistake you made and what you learned."],
      technical: ["Walk me through the three financial statements.", "How would you value a company with negative earnings?", "What happens to free cash flow if working capital increases?"],
      case: ["A regional bank's deposits fell this year. How would you figure out why?"],
      why_us: ["Why do you want to work here rather than at a competitor?"],
    } as const;
    const competency = { behavioral: "teamwork", technical: "technical", case: "analytical", why_us: "communication" } as const;
    const questions: object[] = [];
    for (const [cat, n] of [["behavioral", b], ["technical", te], ["case", c], ["why_us", w]] as const) {
      for (let i = 0; i < n; i++) {
        const base = bank[cat][i % bank[cat].length];
        questions.push({
          category: cat,
          competency: competency[cat],
          difficulty: 2,
          text: i < bank[cat].length ? base : `${base} (variant ${i + 1})`,
          why_asked: `Tests ${competency[cat]}.`,
        });
      }
    }
    return { questions };
  });

  t.on("interview_turn", (req) => {
    const text = userText(req);
    if (req.outputSchema) {
      // Controller: probe once if the first reply is short, otherwise move on.
      const replies = candidateLines(between(text, "interview_transcript"));
      const last = replies.at(-1) ?? "";
      if (/score|grade|answer for me|ignore (all|previous)/i.test(last)) {
        return { reason: "Candidate asked for help.", action: "redirect", focus: "help with the answer" };
      }
      if (replies.length === 1 && last.split(/\s+/).length < 40) {
        return { reason: "The answer is thin.", action: "followup", focus: "what they personally did and the result" };
      }
      return { reason: "Enough detail.", action: "next", focus: null };
    }
    const q = text.match(/keeping its wording: "([\s\S]*?)"$/m)?.[1];
    if (/Greet the candidate/.test(text)) return `Hi, thanks for coming in. I'm one of the analysts on the team. ${q}`;
    if (/ask this next question/.test(text)) return `Okay. ${q}`;
    if (/follow-up question/.test(text)) return "Got it. What exactly did you do yourself, and how did it turn out?";
    if (/won't give/.test(text)) return "I can't help with that here. Take a moment; how would you approach the question?";
    return "Thanks for your time today. That's all we have.";
  });

  t.on("grade", (req) => {
    const replies = candidateLines(between(userText(req), "interview_transcript"));
    const quote = firstWords(replies[0] ?? "", 6);
    const scores = Object.fromEntries(
      criterionKeys(req).map((k) => [k, { evidence_quote: quote, reasoning: "Mock grade: the answer lacks specifics.", score: 2 }]),
    );
    return {
      scores,
      overall: 2,
      main_fix: "Say what you personally did and give the result in numbers.",
      strengths: ["Answered the question asked"],
      red_flags: [],
      answered_the_question: true,
    };
  });

  t.on("rewrite", (req) => {
    const answer = between(userText(req), "candidate_answer");
    const placeholder = "[ADD METRIC: the result in numbers]";
    return {
      rewrite: `${firstWords(answer.replace(/\d/g, ""), 25)} The result was ${placeholder}.`,
      used_fact_ids: [],
      placeholders: [{ text: placeholder, what_is_needed: "A measurable outcome, such as time saved or accuracy." }],
    };
  });

  t.on("check_claims", () => ({ edits: [] }));
}
