import "server-only";
import { UnauthorizedError } from "@/lib/auth/owner";
import { log } from "@/lib/log";
import { describeError } from "@/lib/llm/errors";
import { errorResponse, toApiError } from "./errors";

/** Wraps a route body: maps errors to safe responses and logs 5xx without payloads. */
export async function handle(route: string, fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    const e = toApiError(err);
    if (e.status >= 500) log.error("api.error", { route, status: e.status, err: describeError(err) });
    else log.info("api.reject", { route, status: e.status, code: e.code });
    return errorResponse(err);
  }
}

/** Rejects cross-site POSTs (defence in depth on top of SameSite cookies). */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) {
    throw new UnauthorizedError();
  }
}
