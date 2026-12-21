import type { SupabaseClient } from "@supabase/supabase-js";
import type { FactRow, StoryRow } from "@/lib/core/facts";
import type { MachineState } from "@/lib/core/interview/machine";
import type { ParsedJob, ParsedResume } from "@/lib/llm/schemas";
import type { CompetencyScoreRow, GradeRow, JobRow, NewStory, QuestionRow, Repo, SessionRow, TurnRow } from "./repo";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Supabase-backed Repo. Every query filters on profile_id, even though RLS
 * already does for the owner: the same code runs with the service role for
 * demo profiles, where the filter is the only guard.
 */
export class SupabaseRepo implements Repo {
  constructor(
    private readonly db: SupabaseClient,
    readonly profileId: string,
    private readonly mode: "personal" | "demo" = "personal",
  ) {}

  private check<T>(res: { data: T; error: { message: string } | null }, what: string): T {
    if (res.error) throw new Error(`db: ${what} failed: ${res.error.message}`);
    return res.data;
  }

  async saveResume(rawText: string, parsed: ParsedResume) {
    const pid = this.profileId;
    const prev = this.check(
      await this.db.from("resumes").select("version").eq("profile_id", pid).order("version", { ascending: false }).limit(1),
      "read resume version",
    ) as any[];
    this.check(await this.db.from("resumes").update({ is_current: false }).eq("profile_id", pid).eq("is_current", true), "retire resume");
    const row = this.check(
      await this.db
        .from("resumes")
        .insert({ profile_id: pid, raw_text: rawText, parsed_json: parsed, version: (prev[0]?.version ?? 0) + 1, is_current: true })
        .select("id")
        .single(),
      "insert resume",
    ) as any;
    return { id: row.id as string };
  }

  async getCurrentResume() {
    const row = this.check(
      await this.db.from("resumes").select("id, raw_text, parsed_json").eq("profile_id", this.profileId).eq("is_current", true).maybeSingle(),
      "read resume",
    ) as any;
    return row ? { id: row.id, rawText: row.raw_text, parsed: row.parsed_json } : null;
  }

  async replaceFacts(resumeId: string, facts: { statement: string; sourceRef: string }[]) {
    this.check(await this.db.from("facts").delete().eq("profile_id", this.profileId), "clear facts");
    if (!facts.length) return [];
    const rows = this.check(
      await this.db
        .from("facts")
        .insert(facts.map((f) => ({ profile_id: this.profileId, resume_id: resumeId, statement: f.statement, source_ref: f.sourceRef })))
        .select("id, statement"),
      "insert facts",
    ) as any[];
    return rows as FactRow[];
  }

  async listFacts() {
    return this.check(
      await this.db.from("facts").select("id, statement").eq("profile_id", this.profileId).order("created_at"),
      "list facts",
    ) as FactRow[];
  }

  private static story(r: any): StoryRow {
    return {
      id: r.id,
      title: r.title,
      situation: r.situation,
      task: r.task,
      action: r.action,
      result: r.result,
      metrics: r.metrics ?? [],
      competencies: r.competencies ?? [],
      verified: r.verified,
    };
  }

  async insertStories(stories: NewStory[]) {
    if (!stories.length) return [];
    const rows = this.check(
      await this.db
        .from("stories")
        .insert(stories.map((s) => ({ ...s, profile_id: this.profileId })))
        .select("*"),
      "insert stories",
    ) as any[];
    return rows.map(SupabaseRepo.story);
  }

  async listStories() {
    const rows = this.check(
      await this.db.from("stories").select("*").eq("profile_id", this.profileId).order("created_at"),
      "list stories",
    ) as any[];
    return rows.map(SupabaseRepo.story);
  }

  async updateStory(id: string, patch: Partial<NewStory>) {
    this.check(
      await this.db
        .from("stories")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("profile_id", this.profileId)
        .eq("id", id),
      "update story",
    );
  }

  async deleteStory(id: string) {
    this.check(await this.db.from("stories").delete().eq("profile_id", this.profileId).eq("id", id), "delete story");
  }

  async deleteUnverifiedResumeStories() {
    this.check(
      await this.db.from("stories").delete().eq("profile_id", this.profileId).eq("source", "resume").eq("verified", false),
      "clear draft stories",
    );
  }

  private static job(r: any): JobRow {
    return {
      id: r.id,
      company: r.company,
      title: r.title,
      jdRaw: r.jd_raw,
      parsed: r.jd_parsed_json,
      interviewType: r.interview_type,
      interviewDate: r.interview_date,
      createdAt: r.created_at,
    };
  }

  async createJob(input: { jdRaw: string; parsed: ParsedJob; interviewType: string | null; interviewDate: string | null }) {
    const row = this.check(
      await this.db
        .from("jobs")
        .insert({
          profile_id: this.profileId,
          company: input.parsed.company,
          title: input.parsed.title,
          jd_raw: input.jdRaw,
          jd_parsed_json: input.parsed,
          interview_type: input.interviewType,
          interview_date: input.interviewDate,
        })
        .select("*")
        .single(),
      "insert job",
    );
    return SupabaseRepo.job(row);
  }

  async getJob(id: string) {
    const row = this.check(
      await this.db.from("jobs").select("*").eq("profile_id", this.profileId).eq("id", id).maybeSingle(),
      "read job",
    );
    return row ? SupabaseRepo.job(row) : null;
  }

  async listJobs() {
    const rows = this.check(
      await this.db.from("jobs").select("*").eq("profile_id", this.profileId).order("created_at", { ascending: false }),
      "list jobs",
    ) as any[];
    return rows.map(SupabaseRepo.job);
  }

  private static question(r: any): QuestionRow {
    return {
      id: r.id,
      jobId: r.job_id,
      category: r.category,
      competency: r.competency,
      difficulty: r.difficulty,
      text: r.text,
      rationale: r.rationale,
      source: r.source,
    };
  }

  async insertQuestions(jobId: string | null, qs: Omit<QuestionRow, "id" | "jobId">[]) {
    if (!qs.length) return [];
    const rows = this.check(
      await this.db
        .from("questions")
        .insert(qs.map((q) => ({ ...q, profile_id: this.profileId, job_id: jobId })))
        .select("*"),
      "insert questions",
    ) as any[];
    return rows.map(SupabaseRepo.question);
  }

  async listQuestions(filter: { jobId?: string; ids?: string[] }) {
    let q = this.db.from("questions").select("*").eq("profile_id", this.profileId);
    if (filter.jobId) q = q.eq("job_id", filter.jobId);
    if (filter.ids) q = q.in("id", filter.ids);
    const rows = this.check(await q.order("created_at"), "list questions") as any[];
    return rows.map(SupabaseRepo.question);
  }

  private static session(r: any): SessionRow {
    return {
      id: r.id,
      jobId: r.job_id,
      mode: r.mode,
      interviewType: r.interview_type,
      persona: r.persona,
      state: r.state as MachineState,
      startedAt: r.started_at,
      endedAt: r.ended_at,
      inputTokens: r.input_tokens,
      outputTokens: r.output_tokens,
      usdCost: Number(r.usd_cost),
    };
  }

  async createSession(input: { jobId: string | null; interviewType: string; persona: string; state: MachineState }) {
    const row = this.check(
      await this.db
        .from("sessions")
        .insert({
          profile_id: this.profileId,
          job_id: input.jobId,
          mode: this.mode,
          interview_type: input.interviewType,
          persona: input.persona,
          state: input.state,
        })
        .select("*")
        .single(),
      "insert session",
    );
    return SupabaseRepo.session(row);
  }

  async getSession(id: string) {
    const row = this.check(
      await this.db.from("sessions").select("*").eq("profile_id", this.profileId).eq("id", id).maybeSingle(),
      "read session",
    );
    return row ? SupabaseRepo.session(row) : null;
  }

  async listSessions(filter?: { jobId?: string }) {
    let q = this.db.from("sessions").select("*").eq("profile_id", this.profileId);
    if (filter?.jobId) q = q.eq("job_id", filter.jobId);
    const rows = this.check(await q.order("started_at", { ascending: false }).limit(100), "list sessions") as any[];
    return rows.map(SupabaseRepo.session);
  }

  async updateSession(id: string, patch: { state?: MachineState; endedAt?: string; addUsd?: number }) {
    const update: Record<string, unknown> = {};
    if (patch.state) update.state = patch.state;
    if (patch.endedAt) update.ended_at = patch.endedAt;
    if (patch.addUsd) {
      const cur = await this.getSession(id);
      update.usd_cost = Math.round(((cur?.usdCost ?? 0) + patch.addUsd) * 1e6) / 1e6;
    }
    if (!Object.keys(update).length) return;
    this.check(await this.db.from("sessions").update(update).eq("profile_id", this.profileId).eq("id", id), "update session");
  }

  private static turn(r: any): TurnRow {
    return {
      id: r.id,
      sessionId: r.session_id,
      idx: r.idx,
      role: r.role,
      text: r.text,
      questionId: r.question_id,
      isFollowup: r.is_followup,
      durationMs: r.duration_ms,
      createdAt: r.created_at,
    };
  }

  async appendTurn(input: Omit<TurnRow, "id" | "idx" | "createdAt">) {
    // idx is unique per session; retry once if two writes race.
    for (let attempt = 0; attempt < 2; attempt++) {
      const last = this.check(
        await this.db
          .from("turns")
          .select("idx")
          .eq("profile_id", this.profileId)
          .eq("session_id", input.sessionId)
          .order("idx", { ascending: false })
          .limit(1),
        "read turn idx",
      ) as any[];
      const res = await this.db
        .from("turns")
        .insert({
          profile_id: this.profileId,
          session_id: input.sessionId,
          idx: (last[0]?.idx ?? -1) + 1,
          role: input.role,
          text: input.text,
          question_id: input.questionId,
          is_followup: input.isFollowup,
          duration_ms: input.durationMs,
        })
        .select("*")
        .single();
      if (!res.error) return SupabaseRepo.turn(res.data);
      if (res.error.code !== "23505" || attempt === 1) throw new Error(`db: insert turn failed: ${res.error.message}`);
    }
    throw new Error("unreachable");
  }

  async listTurns(sessionId: string) {
    const rows = this.check(
      await this.db.from("turns").select("*").eq("profile_id", this.profileId).eq("session_id", sessionId).order("idx"),
      "list turns",
    ) as any[];
    return rows.map(SupabaseRepo.turn);
  }

  private static grade(r: any): GradeRow {
    return {
      id: r.id,
      turnId: r.turn_id,
      rubricVersion: r.rubric_version,
      promptVersion: r.prompt_version,
      scores: r.scores_json,
      overall: r.overall,
      mainFix: r.main_fix,
      rewrite: r.rewrite,
      rewritePlaceholders: r.rewrite_placeholders ?? [],
      graderModel: r.grader_model,
    };
  }

  async insertGrade(input: Omit<GradeRow, "id">) {
    const row = this.check(
      await this.db
        .from("grades")
        .insert({
          profile_id: this.profileId,
          turn_id: input.turnId,
          rubric_version: input.rubricVersion,
          prompt_version: input.promptVersion,
          scores_json: input.scores,
          overall: input.overall,
          main_fix: input.mainFix,
          rewrite: input.rewrite,
          rewrite_placeholders: input.rewritePlaceholders,
          grader_model: input.graderModel,
        })
        .select("*")
        .single(),
      "insert grade",
    );
    return SupabaseRepo.grade(row);
  }

  async listGradesForSession(sessionId: string) {
    const turns = await this.listTurns(sessionId);
    if (!turns.length) return [];
    const rows = this.check(
      await this.db
        .from("grades")
        .select("*")
        .eq("profile_id", this.profileId)
        .in(
          "turn_id",
          turns.map((t) => t.id),
        ),
      "list grades",
    ) as any[];
    return rows.map(SupabaseRepo.grade);
  }

  async listCompetencyScores() {
    const rows = this.check(
      await this.db.from("competency_scores").select("*").eq("profile_id", this.profileId),
      "list competencies",
    ) as any[];
    return rows.map((r) => ({ competency: r.competency, rollingScore: Number(r.rolling_score), nObservations: r.n_observations }));
  }

  async upsertCompetencyScore(row: CompetencyScoreRow) {
    this.check(
      await this.db.from("competency_scores").upsert({
        profile_id: this.profileId,
        competency: row.competency,
        rolling_score: row.rollingScore,
        n_observations: row.nObservations,
        updated_at: new Date().toISOString(),
      }),
      "upsert competency",
    );
  }
}
