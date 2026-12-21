import type { MachineState } from "@/lib/core/interview/machine";
import type { FactRow, StoryRow } from "@/lib/core/facts";
import type { ParsedJob, ParsedResume } from "@/lib/llm/schemas";

/**
 * Data access, always scoped to one profile. The Supabase implementation runs
 * as the owner (RLS) or, for demo profiles, as the service role with an explicit
 * profile_id filter. Services depend on this interface so tests can use MemoryRepo.
 */

export type JobRow = {
  id: string;
  company: string | null;
  title: string | null;
  jdRaw: string;
  parsed: ParsedJob | null;
  interviewType: string | null;
  interviewDate: string | null;
  createdAt: string;
};

export type QuestionRow = {
  id: string;
  jobId: string | null;
  category: "behavioral" | "technical" | "case" | "why_us";
  competency: string | null;
  difficulty: number;
  text: string;
  rationale: string | null;
  source: string;
};

export type SessionRow = {
  id: string;
  jobId: string | null;
  mode: "personal" | "demo";
  interviewType: string | null;
  persona: string | null;
  state: MachineState;
  startedAt: string;
  endedAt: string | null;
  inputTokens: number;
  outputTokens: number;
  usdCost: number;
};

export type TurnRow = {
  id: string;
  sessionId: string;
  idx: number;
  role: "interviewer" | "candidate";
  text: string;
  questionId: string | null;
  isFollowup: boolean;
  durationMs: number | null;
  createdAt: string;
};

export type GradeRow = {
  id: string;
  turnId: string;
  rubricVersion: string;
  promptVersion: string;
  scores: unknown;
  overall: number;
  mainFix: string;
  rewrite: string | null;
  rewritePlaceholders: { text: string; what_is_needed: string }[];
  graderModel: string;
};

export type NewStory = {
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  metrics: string[];
  competencies: string[];
  source: "resume" | "user";
  verified: boolean;
};

export interface Repo {
  readonly profileId: string;

  saveResume(rawText: string, parsed: ParsedResume): Promise<{ id: string }>;
  getCurrentResume(): Promise<{ id: string; rawText: string; parsed: ParsedResume | null } | null>;

  replaceFacts(resumeId: string, facts: { statement: string; sourceRef: string }[]): Promise<FactRow[]>;
  listFacts(): Promise<FactRow[]>;

  insertStories(stories: NewStory[]): Promise<StoryRow[]>;
  listStories(): Promise<StoryRow[]>;
  updateStory(id: string, patch: Partial<NewStory>): Promise<void>;
  deleteStory(id: string): Promise<void>;
  /** Removes unverified resume-sourced stories (before re-extracting). */
  deleteUnverifiedResumeStories(): Promise<void>;

  createJob(input: { jdRaw: string; parsed: ParsedJob; interviewType: string | null; interviewDate: string | null }): Promise<JobRow>;
  getJob(id: string): Promise<JobRow | null>;
  listJobs(): Promise<JobRow[]>;

  insertQuestions(jobId: string | null, qs: Omit<QuestionRow, "id" | "jobId">[]): Promise<QuestionRow[]>;
  listQuestions(filter: { jobId?: string; ids?: string[] }): Promise<QuestionRow[]>;

  createSession(input: { jobId: string | null; interviewType: string; persona: string; state: MachineState }): Promise<SessionRow>;
  getSession(id: string): Promise<SessionRow | null>;
  listSessions(filter?: { jobId?: string }): Promise<SessionRow[]>;
  updateSession(
    id: string,
    patch: { state?: MachineState; endedAt?: string; addUsd?: number },
  ): Promise<void>;

  appendTurn(input: Omit<TurnRow, "id" | "idx" | "createdAt">): Promise<TurnRow>;
  listTurns(sessionId: string): Promise<TurnRow[]>;

  insertGrade(input: Omit<GradeRow, "id">): Promise<GradeRow>;
  listGradesForSession(sessionId: string): Promise<GradeRow[]>;

  listCompetencyScores(): Promise<CompetencyScoreRow[]>;
  upsertCompetencyScore(row: CompetencyScoreRow): Promise<void>;
}

export type CompetencyScoreRow = { competency: string; rollingScore: number; nObservations: number };

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = "NotFoundError";
  }
}
