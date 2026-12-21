#!/usr/bin/env node
// Fails if a secret-looking string is in a tracked file or in the client bundle.
// Usage: node scripts/scan-secrets.mjs            (tracked files)
//        node scripts/scan-secrets.mjs --bundle   (also .next/static after a build)
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const PATTERNS = [
  { name: "Anthropic API key", re: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "Supabase secret key", re: /sb_secret_[A-Za-z0-9_-]{16,}/ },
  // base64 of "service_role" inside a JWT payload
  { name: "Supabase service_role JWT", re: /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*c2VydmljZV9yb2xl[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+/ },
  { name: "Private key block", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "GitHub token", re: /gh[pousr]_[A-Za-z0-9]{30,}/ },
  { name: "AWS access key", re: /AKIA[0-9A-Z]{16}/ },
];

// Names of server-only env vars must never appear in client JS with a value.
const SERVER_ONLY_VARS = ["SUPABASE_SECRET_KEY", "ANTHROPIC_API_KEY", "DEMO_SESSION_SECRET", "IP_HASH_SALT", "CRON_SECRET", "PREP_PACK_HOOK_TOKEN"];

const ALLOW_FILES = new Set(["scripts/scan-secrets.mjs"]);

function scanText(label, text, findings) {
  for (const { name, re } of PATTERNS) {
    if (re.test(text)) findings.push(`${label}: ${name}`);
  }
}

const findings = [];

const tracked = execSync("git ls-files -co --exclude-standard", { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);
for (const f of tracked) {
  if (ALLOW_FILES.has(f) || !existsSync(f) || statSync(f).size > 2_000_000) continue;
  scanText(f, readFileSync(f, "utf8"), findings);
}

if (process.argv.includes("--bundle")) {
  const dir = ".next/static";
  if (!existsSync(dir)) {
    console.error("No .next/static found. Run `npm run build` first.");
    process.exit(2);
  }
  const walk = (d) =>
    readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  for (const f of walk(dir)) {
    const text = readFileSync(f, "utf8");
    scanText(f, text, findings);
    for (const v of SERVER_ONLY_VARS) {
      if (text.includes(v)) findings.push(`${f}: mentions server-only variable ${v}`);
    }
  }
}

if (findings.length) {
  console.error("Possible secrets found:\n" + findings.map((x) => `  - ${x}`).join("\n"));
  process.exit(1);
}
console.log(`Secret scan clean (${tracked.length} files${process.argv.includes("--bundle") ? " + client bundle" : ""}).`);
