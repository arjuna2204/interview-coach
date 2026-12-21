import type { SupabaseClient } from "@supabase/supabase-js";
import { BudgetExceededError } from "./errors";
import type { BudgetGuard, CallContext } from "./types";

/** Storage the spend guard needs. Separate so tests can use an in-memory fake. */
export interface SpendStore {
  demoDailyCapUsd(): Promise<number>;
  demoSpentTodayUsd(): Promise<number>;
  addDemoSpend(usd: number): Promise<void>;
  personalSpentThisMonthUsd(profileId: string): Promise<number>;
}

/**
 * Demo: global daily cap, read from app_settings, checked before every demo call.
 * Personal: monthly cap per profile (a safety net, set high; see D-008).
 */
export class SpendCapGuard implements BudgetGuard {
  constructor(
    private readonly store: SpendStore,
    private readonly opts: { personalMonthlyCapUsd: number },
  ) {}

  async check(ctx: CallContext) {
    if (ctx.mode === "demo") {
      const [cap, spent] = await Promise.all([this.store.demoDailyCapUsd(), this.store.demoSpentTodayUsd()]);
      if (spent >= cap) throw new BudgetExceededError("demo_daily", "The demo hit today's limit");
    } else if (ctx.mode === "personal" && ctx.profileId) {
      const spent = await this.store.personalSpentThisMonthUsd(ctx.profileId);
      if (spent >= this.opts.personalMonthlyCapUsd) {
        throw new BudgetExceededError("personal_monthly", "Monthly spend cap reached");
      }
    }
  }

  async record(ctx: CallContext, usdCost: number) {
    if (ctx.mode === "demo" && usdCost > 0) await this.store.addDemoSpend(usdCost);
  }
}

export class SupabaseSpendStore implements SpendStore {
  constructor(private readonly admin: SupabaseClient) {}

  async demoDailyCapUsd() {
    const { data, error } = await this.admin
      .from("app_settings")
      .select("value")
      .eq("key", "demo_daily_cap_usd")
      .maybeSingle();
    // Fail closed: if the cap can't be read, treat it as zero (demo off).
    if (error || !data) return 0;
    const n = Number(data.value);
    return Number.isFinite(n) ? n : 0;
  }

  async demoSpentTodayUsd() {
    const today = new Date().toISOString().slice(0, 10);
    const { data, error } = await this.admin
      .from("demo_daily_spend")
      .select("usd_spent")
      .eq("day", today)
      .maybeSingle();
    if (error) return Number.POSITIVE_INFINITY; // fail closed
    return data ? Number(data.usd_spent) : 0;
  }

  async addDemoSpend(usd: number) {
    const { error } = await this.admin.rpc("add_demo_spend", { p_usd: usd });
    if (error) throw new Error(`add_demo_spend failed: ${error.code}`);
  }

  async personalSpentThisMonthUsd(profileId: string) {
    const start = new Date();
    start.setUTCDate(1);
    start.setUTCHours(0, 0, 0, 0);
    const { data, error } = await this.admin
      .from("llm_traces")
      .select("usd_cost")
      .eq("profile_id", profileId)
      .gte("created_at", start.toISOString());
    if (error || !data) return 0; // owner-only; fail open so a DB hiccup doesn't lock the owner out
    return data.reduce((sum, r) => sum + Number(r.usd_cost), 0);
  }
}

export class MemorySpendStore implements SpendStore {
  cap = 2;
  demoSpent = 0;
  personal = new Map<string, number>();
  async demoDailyCapUsd() {
    return this.cap;
  }
  async demoSpentTodayUsd() {
    return this.demoSpent;
  }
  async addDemoSpend(usd: number) {
    this.demoSpent += usd;
  }
  async personalSpentThisMonthUsd(profileId: string) {
    return this.personal.get(profileId) ?? 0;
  }
}
