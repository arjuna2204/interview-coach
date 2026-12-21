import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { isIP } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";
import { isBlockedIp } from "./ip";

/**
 * Fetches a user-supplied URL safely (§12):
 * - http/https only, default ports only, no credentials in the URL;
 * - every resolved IP is checked at connect time (blocks DNS rebinding too);
 * - redirects followed manually (max 3), each hop re-checked;
 * - timeout and response-size cap.
 */

export class SafeFetchError extends Error {
  constructor(
    message: string,
    readonly code: "bad_url" | "blocked_host" | "timeout" | "too_large" | "bad_status" | "bad_type" | "network",
  ) {
    super(message);
    this.name = "SafeFetchError";
  }
}

export type SafeFetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  /** For tests: replace DNS. */
  lookup?: (host: string) => Promise<string[]>;
};

const DEFAULTS = { timeoutMs: 8000, maxBytes: 2 * 1024 * 1024, maxRedirects: 3 };

export function validateUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SafeFetchError("That doesn't look like a valid URL.", "bad_url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SafeFetchError("Only http and https links are allowed.", "bad_url");
  }
  if (url.username || url.password) throw new SafeFetchError("Links with credentials aren't allowed.", "bad_url");
  if (url.port && url.port !== "80" && url.port !== "443") {
    throw new SafeFetchError("Links to non-standard ports aren't allowed.", "blocked_host");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new SafeFetchError("That address isn't allowed.", "blocked_host");
  }
  if (isIP(host) && isBlockedIp(host)) throw new SafeFetchError("That address isn't allowed.", "blocked_host");
  return url;
}

function defaultLookup(host: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    dnsLookup(host, { all: true }, (err, addrs: LookupAddress[]) => (err ? reject(err) : resolve(addrs.map((a) => a.address))));
  });
}

/** Resolve and reject if ANY address is blocked (avoids mixed public/private answers). */
export async function resolveSafely(host: string, lookup = defaultLookup): Promise<string[]> {
  if (isIP(host)) {
    if (isBlockedIp(host)) throw new SafeFetchError("That address isn't allowed.", "blocked_host");
    return [host];
  }
  let addrs: string[];
  try {
    addrs = await lookup(host);
  } catch {
    throw new SafeFetchError("We couldn't reach that site.", "network");
  }
  if (!addrs.length || addrs.some(isBlockedIp)) throw new SafeFetchError("That address isn't allowed.", "blocked_host");
  return addrs;
}

export async function safeFetchText(rawUrl: string, opts: SafeFetchOptions = {}): Promise<{ url: string; text: string; contentType: string }> {
  const { timeoutMs, maxBytes, maxRedirects } = { ...DEFAULTS, ...opts };
  const lookup = opts.lookup ?? defaultLookup;

  // Connect-time check: the agent resolves through our validator, so the IP we
  // checked is the IP we connect to.
  const agent = new Agent({
    connect: {
      lookup: (hostname, _options, cb) => {
        resolveSafely(hostname, lookup).then(
          (addrs) => cb(null, addrs.map((address) => ({ address, family: isIP(address) as 4 | 6 }))),
          (err) => cb(err as Error, []),
        );
      },
    },
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let url = validateUrl(rawUrl);
    for (let hop = 0; ; hop++) {
      await resolveSafely(url.hostname.replace(/^\[|\]$/g, ""), lookup);
      let res;
      try {
        res = await undiciFetch(url, {
          dispatcher: agent,
          redirect: "manual",
          signal: controller.signal,
          headers: { "user-agent": "InterviewCoachBot/1.0 (+job description fetch)", accept: "text/html,text/plain" },
        });
      } catch (err) {
        if (controller.signal.aborted) throw new SafeFetchError("That site took too long to respond.", "timeout");
        if (err instanceof SafeFetchError) throw err;
        const cause = (err as { cause?: unknown }).cause;
        if (cause instanceof SafeFetchError) throw cause;
        throw new SafeFetchError("We couldn't reach that site.", "network");
      }

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc || hop >= maxRedirects) throw new SafeFetchError("Too many redirects.", "bad_status");
        url = validateUrl(new URL(loc, url).toString());
        continue;
      }
      if (!res.ok) throw new SafeFetchError(`The site returned an error (${res.status}).`, "bad_status");

      const contentType = res.headers.get("content-type") ?? "";
      if (!/text\/html|text\/plain|application\/xhtml/.test(contentType)) {
        throw new SafeFetchError("That link isn't a web page we can read.", "bad_type");
      }
      const declared = Number(res.headers.get("content-length") ?? 0);
      if (declared > maxBytes) throw new SafeFetchError("That page is too large.", "too_large");

      const reader = res.body?.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel();
            throw new SafeFetchError("That page is too large.", "too_large");
          }
          chunks.push(value);
        }
      }
      const text = new TextDecoder("utf-8").decode(Buffer.concat(chunks));
      return { url: url.toString(), text, contentType };
    }
  } catch (err) {
    if (controller.signal.aborted && !(err instanceof SafeFetchError)) {
      throw new SafeFetchError("That site took too long to respond.", "timeout");
    }
    throw err;
  } finally {
    clearTimeout(timer);
    await agent.close().catch(() => {});
  }
}

/** Crude but safe HTML-to-text: drops scripts, styles, comments and hidden elements. */
export function htmlToText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<([a-z0-9]+)[^>]*(?:hidden|display\s*:\s*none|visibility\s*:\s*hidden|aria-hidden="true")[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*/g, "\n\n")
    .trim();
}
