import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OwnerDeps } from "@/lib/api/deps";
import { UnauthorizedError } from "@/lib/auth/owner";
import { MemoryRepo } from "@/lib/db/memory-repo";
import { installDefaultFixtures } from "@/lib/llm/fixtures/default";
import type { MockTransport } from "@/lib/llm/transports/mock";
import { MemoryRateLimiter } from "@/lib/ratelimit";
import { SYNTHETIC_JD } from "../support/fixtures";
import { testLLM } from "../support/llm";

let current: OwnerDeps | Error;
let transport: MockTransport;

vi.mock("@/lib/api/deps", () => ({
  PERSONAL_SESSION_MAX_USD: 3,
  ownerDeps: async () => {
    if (current instanceof Error) throw current;
    return current;
  },
}));

const { POST: ingestJob } = await import("@/app/api/ingest/job/route");
const { POST: generate } = await import("@/app/api/questions/generate/route");
const { POST: start } = await import("@/app/api/interview/start/route");
const { POST: turn } = await import("@/app/api/interview/turn/route");
const { POST: finish } = await import("@/app/api/session/[id]/finish/route");

const ORIGIN = "http://localhost:3100";
function req(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${ORIGIN}/interview-coach/api${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, ...headers },
    body: JSON.stringify(body),
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  const llm = testLLM();
  transport = llm.transport;
  installDefaultFixtures(transport);
  const repo = new MemoryRepo();
  current = {
    llm: llm.client,
    repo,
    profileId: repo.profileId,
    ctx: { mode: "personal", profileId: repo.profileId },
    limiter: new MemoryRateLimiter(),
  };
});

describe("API routes", () => {
  it("401 when not the owner", async () => {
    current = new UnauthorizedError();
    const res = await ingestJob(req("/ingest/job", { text: SYNTHETIC_JD }));
    expect(res.status).toBe(401);
  });

  it("401 on a cross-site POST", async () => {
    const res = await ingestJob(req("/ingest/job", { text: SYNTHETIC_JD }, { origin: "https://evil.example" }));
    expect(res.status).toBe(401);
  });

  it("400 on invalid input", async () => {
    const res = await ingestJob(req("/ingest/job", { text: "too short" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("bad_request");
  });

  it("blocks job URLs that point at internal addresses", async () => {
    const res = await ingestJob(req("/ingest/job", { url: "http://169.254.169.254/latest/meta-data" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("blocked_host");
  });

  it("happy path: job → questions → session → streamed turn → finish", async () => {
    const job = await (await ingestJob(req("/ingest/job", { text: SYNTHETIC_JD }))).json();
    expect(job.jobId).toBeTruthy();

    const gen = await generate(req("/questions/generate", { jobId: job.jobId, type: "behavioral", count: 1, difficulty: 2 }));
    const { questions } = await gen.json();
    expect(questions).toHaveLength(1);

    const s = await (
      await start(req("/interview/start", { jobId: job.jobId, questionIds: [questions[0].id], interviewType: "behavioral", persona: "rushed_md" }))
    ).json();

    const t0 = await turn(req("/interview/turn", { sessionId: s.sessionId }));
    expect(t0.headers.get("content-type")).toContain("text/plain");
    expect(t0.headers.get("x-turn-kind")).toBe("intro_and_ask");
    expect(await t0.text()).toContain(questions[0].text);

    // Grading before the interview ends is refused.
    expect((await finish(req(`/session/${s.sessionId}/finish`, {}), params(s.sessionId))).status).toBe(409);

    const long = "I personally rebuilt the reporting pipeline and walked the team through it. ".repeat(6);
    const t1 = await turn(req("/interview/turn", { sessionId: s.sessionId, answer: long }));
    expect(t1.headers.get("x-session-phase")).toBe("done");
    await t1.text();

    const f = await finish(req(`/session/${s.sessionId}/finish`, {}), params(s.sessionId));
    expect(f.status).toBe(200);
    expect(await f.json()).toEqual({ graded: 1, failed: 0, skipped: 0 });
  });

  it("502 with a clean message when the model's JSON is invalid twice", async () => {
    transport.enqueue("parse_job", "nope", { company: 1 });
    const res = await ingestJob(req("/ingest/job", { text: SYNTHETIC_JD }));
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error.code).toBe("llm_schema_invalid");
    expect(JSON.stringify(body)).not.toMatch(/company|nope/);
    expect(transport.callsOf("parse_job")).toHaveLength(2);
  });

  it("504 when the model times out", async () => {
    const { LLMError } = await import("@/lib/llm/errors");
    transport.enqueue("parse_job", new LLMError("timed out", "timeout"));
    const res = await ingestJob(req("/ingest/job", { text: SYNTHETIC_JD }));
    expect(res.status).toBe(504);
  });

  it("422 when the text isn't a job description", async () => {
    const res = await ingestJob(req("/ingest/job", { text: "Recipe: boil pasta, add salt, stir in tomatoes and basil. ".repeat(3) }));
    expect(res.status).toBe(422);
  });

  it("429 with retry-after once the rate limit is hit", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) {
      statuses.push((await ingestJob(req("/ingest/job", { text: "x" }))).status);
    }
    expect(statuses.slice(0, 20).every((s) => s === 400)).toBe(true);
    const last = await ingestJob(req("/ingest/job", { text: "x" }));
    expect(last.status).toBe(429);
    expect(last.headers.get("retry-after")).toBe("3600");
  });
});
