import { randomUUID } from "node:crypto";
import type { FactRow, StoryRow } from "@/lib/core/facts";
import type { ParsedJob, ParsedResume } from "@/lib/llm/schemas";
import type { CompetencyScoreRow, GradeRow, JobRow, NewStory, QuestionRow, Repo, SessionRow, TurnRow } from "./repo";

/** In-memory Repo for tests and local mock runs. One instance = one profile. */
export class MemoryRepo implements Repo {
  resumes: { id: string; rawText: string; parsed: ParsedResume | null; isCurrent: boolean }[] = [];
  facts: (FactRow & { resumeId: string; sourceRef: string })[] = [];
  stories: (StoryRow & { source: "resume" | "user" })[] = [];
  jobs: JobRow[] = [];
  questions: QuestionRow[] = [];
  sessions: SessionRow[] = [];
  turns: TurnRow[] = [];
  grades: GradeRow[] = [];
  competencies = new Map<string, CompetencyScoreRow>();

  constructor(readonly profileId: string = randomUUID()) {}

  private now() {
    return new Date().toISOString();
  }

  async saveResume(rawText: string, parsed: ParsedResume) {
    for (const r of this.resumes) r.isCurrent = false;
    const row = { id: randomUUID(), rawText, parsed, isCurrent: true };
    this.resumes.push(row);
    return { id: row.id };
  }
  async getCurrentResume() {
    const r = this.resumes.find((x) => x.isCurrent);
    return r ? { id: r.id, rawText: r.rawText, parsed: r.parsed } : null;
  }

  async replaceFacts(resumeId: string, facts: { statement: string; sourceRef: string }[]) {
    this.facts = facts.map((f) => ({ id: randomUUID(), statement: f.statement, sourceRef: f.sourceRef, resumeId }));
    return this.facts.map(({ id, statement }) => ({ id, statement }));
  }
  async listFacts() {
    return this.facts.map(({ id, statement }) => ({ id, statement }));
  }

  async insertStories(stories: NewStory[]) {
    const rows = stories.map((s) => ({ id: randomUUID(), ...s }));
    this.stories.push(...rows);
    return rows.map(stripSource);
  }
  async listStories() {
    return this.stories.map(stripSource);
  }
  async updateStory(id: string, patch: Partial<NewStory>) {
    const s = this.stories.find((x) => x.id === id);
    if (s) Object.assign(s, patch);
  }
  async deleteStory(id: string) {
    this.stories = this.stories.filter((s) => s.id !== id);
  }
  async deleteUnverifiedResumeStories() {
    this.stories = this.stories.filter((s) => s.verified || s.source !== "resume");
  }

  async createJob(input: { jdRaw: string; parsed: ParsedJob; interviewType: string | null; interviewDate: string | null }) {
    const row: JobRow = {
      id: randomUUID(),
      company: input.parsed.company,
      title: input.parsed.title,
      jdRaw: input.jdRaw,
      parsed: input.parsed,
      interviewType: input.interviewType,
      interviewDate: input.interviewDate,
      createdAt: this.now(),
    };
    this.jobs.push(row);
    return row;
  }
  async getJob(id: string) {
    return this.jobs.find((j) => j.id === id) ?? null;
  }
  async listJobs() {
    return [...this.jobs].reverse();
  }

  async insertQuestions(jobId: string | null, qs: Omit<QuestionRow, "id" | "jobId">[]) {
    const rows = qs.map((q) => ({ ...q, id: randomUUID(), jobId }));
    this.questions.push(...rows);
    return rows;
  }
  async listQuestions(filter: { jobId?: string; ids?: string[] }) {
    return this.questions.filter(
      (q) => (!filter.jobId || q.jobId === filter.jobId) && (!filter.ids || filter.ids.includes(q.id)),
    );
  }

  async createSession(input: { jobId: string | null; interviewType: string; persona: string; state: SessionRow["state"] }) {
    const row: SessionRow = {
      id: randomUUID(),
      jobId: input.jobId,
      mode: "personal",
      interviewType: input.interviewType,
      persona: input.persona,
      state: input.state,
      startedAt: this.now(),
      endedAt: null,
      inputTokens: 0,
      outputTokens: 0,
      usdCost: 0,
    };
    this.sessions.push(row);
    return row;
  }
  async getSession(id: string) {
    const s = this.sessions.find((x) => x.id === id);
    return s ? structuredClone(s) : null;
  }
  async listSessions(filter?: { jobId?: string }) {
    return this.sessions.filter((s) => !filter?.jobId || s.jobId === filter.jobId).reverse();
  }
  async updateSession(id: string, patch: { state?: SessionRow["state"]; endedAt?: string; addUsd?: number }) {
    const s = this.sessions.find((x) => x.id === id);
    if (!s) return;
    if (patch.state) s.state = structuredClone(patch.state);
    if (patch.endedAt) s.endedAt = patch.endedAt;
    if (patch.addUsd) s.usdCost = Math.round((s.usdCost + patch.addUsd) * 1e6) / 1e6;
  }

  async appendTurn(input: Omit<TurnRow, "id" | "idx" | "createdAt">) {
    const idx = this.turns.filter((t) => t.sessionId === input.sessionId).length;
    const row: TurnRow = { ...input, id: randomUUID(), idx, createdAt: this.now() };
    this.turns.push(row);
    return row;
  }
  async listTurns(sessionId: string) {
    return this.turns.filter((t) => t.sessionId === sessionId).sort((a, b) => a.idx - b.idx);
  }

  async insertGrade(input: Omit<GradeRow, "id">) {
    const row = { ...input, id: randomUUID() };
    this.grades.push(row);
    return row;
  }
  async listGradesForSession(sessionId: string) {
    const turnIds = new Set(this.turns.filter((t) => t.sessionId === sessionId).map((t) => t.id));
    return this.grades.filter((g) => turnIds.has(g.turnId));
  }

  async listCompetencyScores() {
    return [...this.competencies.values()];
  }
  async upsertCompetencyScore(row: CompetencyScoreRow) {
    this.competencies.set(row.competency, row);
  }
}

function stripSource(s: StoryRow & { source?: string }): StoryRow {
  const { id, title, situation, task, action, result, metrics, competencies, verified } = s;
  return { id, title, situation, task, action, result, metrics, competencies, verified };
}
