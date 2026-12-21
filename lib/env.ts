import "server-only";
import { z } from "zod";

/**
 * Server environment, validated once on first use. Secrets live only here;
 * never import this module from a client component ("server-only" enforces it).
 */
const csv = z
  .string()
  .default("")
  .transform((s) =>
    s
      .split(",")
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean),
  );

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),

  // "live" calls Anthropic; "mock" uses the recorded-fixture client (tests, CI, e2e).
  LLM_MODE: z.enum(["live", "mock"]).default("live"),
  ANTHROPIC_API_KEY: z.string().optional(),
  MODEL_INTERVIEWER: z.string().default("claude-sonnet-5-5"),
  MODEL_GRADER: z.string().default("claude-opus-5-5"),
  MODEL_FAST: z.string().default("claude-haiku-5-5"),

  OWNER_EMAILS: csv,
  PERSONAL_MONTHLY_CAP_USD: z.coerce.number().positive().default(50),

  DEMO_SESSION_SECRET: z.string().min(32),
  IP_HASH_SALT: z.string().min(16),
  CRON_SECRET: z.string().min(16),
  PREP_PACK_HOOK_TOKEN: z.string().min(32).optional(),

  SEC_USER_AGENT: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    // List variable names only; never echo values.
    const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid or missing server environment variables: ${names}`);
  }
  if (parsed.data.LLM_MODE === "live" && !parsed.data.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is required when LLM_MODE=live");
  }
  cached = parsed.data;
  return cached;
}

/** For tests only. */
export function __resetServerEnvCache() {
  cached = undefined;
}
