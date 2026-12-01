#!/usr/bin/env node
/**
 * Blocks secrets from entering the repository.
 *
 * Runs in two modes:
 *
 *   node scripts/check-secrets.mjs            scan staged changes (pre-commit)
 *   node scripts/check-secrets.mjs --all      scan every tracked file (CI)
 *
 * The pre-commit hook is the one that matters: CI tells you a secret leaked
 * *after* it is already in a push and, for a public repository, already
 * scraped. A key that reaches GitHub must be treated as burned regardless of
 * what you do next, so the only useful place to stop it is before the commit.
 *
 * A finding can be allowed deliberately with a `toolbay-allow-secret` comment
 * on the same line or the line above - for documentation that has to show the
 * shape of a key, for instance. That marker is itself greppable, so the
 * exceptions stay auditable.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, statSync } from "node:fs";

const ALL = process.argv.includes("--all");
const ALLOW = "toolbay-allow-secret";

/* ------------------------------------------------------------- detectors */

/**
 * Provider key formats. These are high confidence: the prefixes are issued by
 * the provider and do not occur by accident.
 */
const KEY_PATTERNS = [
  { name: "Anthropic API key", re: /sk-ant-[A-Za-z0-9_-]{15,}/ },
  { name: "OpenAI API key", re: /\bsk-(?:proj-)?[A-Za-z0-9]{32,}\b/ },
  { name: "AWS access key id", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "AWS secret access key", re: /aws_secret_access_key\s*[=:]\s*["']?[A-Za-z0-9/+=]{40}/i },
  { name: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  { name: "GitHub fine-grained token", re: /\bgithub_pat_[A-Za-z0-9_]{50,}\b/ },
  { name: "Google API key", re: /\bAIza[0-9A-Za-z_-]{33}\b/ },
  { name: "Slack token", re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
  { name: "Stripe live key", re: /\b[rs]k_live_[0-9A-Za-z]{20,}\b/ },
  { name: "npm token", re: /\bnpm_[A-Za-z0-9]{36}\b/ },
  { name: "Private key block", re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP |DSA )?PRIVATE KEY-----/ },
  { name: "JSON Web Token", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
];

/**
 * A long, random-looking value assigned to a secret-sounding name. Lower
 * confidence than the list above, so placeholders are filtered out below.
 */
const ASSIGNMENT =
  /\b(api[_-]?key|secret|token|passwd|password|private[_-]?key|access[_-]?key|auth|bearer|credential)\b\s*[:=]\s*["'`]([^"'`\n]{16,})["'`]/i;

/** Values that look secret-shaped but are obviously stand-ins. */
const PLACEHOLDER =
  /^(?:x{3,}|\.{3,}|<.*>|\{\{.*\}\}|\$\{.*\}|your[-_ ]|my[-_ ]|example|placeholder|changeme|dummy|test|fake|sample|redacted|sk-ant-\.{3}|sk-ant-api03-\.|\*{3,}|none|null|undefined|true|false)/i;

/** Shannon entropy per character - random keys sit well above English text. */
function entropy(s) {
  const freq = new Map();
  for (const c of s) freq.set(c, (freq.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/** Things that are not secrets but are still nobody else's business. */
const PRIVACY_PATTERNS = [
  { name: "Absolute home path", re: /\/(?:Users|home)\/[A-Za-z0-9._-]+\//, hint: "use a relative path or $HOME" },
];

/* ------------------------------------------------------------- file sets */

const SKIP_DIRS = /(^|\/)(node_modules|dist|dist-ssr|\.git|target|coverage|\.vite)(\/|$)/;
const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|icns|woff2?|ttf|otf|mp4|mov|webm|mp3|wav|pdf|zip|wasm|lock)$/i;

function stagedFiles() {
  const out = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMR"], {
    encoding: "utf8",
  });
  return out.split("\n").filter(Boolean);
}

function trackedFiles() {
  return execFileSync("git", ["ls-files"], { encoding: "utf8" }).split("\n").filter(Boolean);
}

/* ---------------------------------------------------------------- scan */

const findings = [];

function scanFile(path) {
  if (SKIP_DIRS.test(path) || BINARY.test(path)) return;
  if (!existsSync(path) || statSync(path).isDirectory()) return;

  // The scanner describes the very patterns it hunts for, so it would always
  // flag itself.
  if (path.endsWith("scripts/check-secrets.mjs")) return;

  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return;
  }
  if (text.includes("\0")) return; // binary that slipped past the extension list

  const lines = text.split("\n");
  lines.forEach((line, i) => {
    const prev = lines[i - 1] ?? "";
    if (line.includes(ALLOW) || prev.includes(ALLOW)) return;

    for (const { name, re } of KEY_PATTERNS) {
      const m = re.exec(line);
      if (m) {
        findings.push({ path, line: i + 1, name, sample: redact(m[0]), severity: "secret" });
        return;
      }
    }

    const a = ASSIGNMENT.exec(line);
    if (a) {
      const value = a[2];
      if (!PLACEHOLDER.test(value) && entropy(value) > 3.4 && /[0-9]/.test(value) && /[A-Za-z]/.test(value)) {
        findings.push({
          path,
          line: i + 1,
          name: `High-entropy value assigned to "${a[1]}"`,
          sample: redact(value),
          severity: "secret",
        });
        return;
      }
    }

    for (const { name, re, hint } of PRIVACY_PATTERNS) {
      const m = re.exec(line);
      if (m) {
        findings.push({ path, line: i + 1, name, sample: m[0], severity: "privacy", hint });
        return;
      }
    }
  });
}

/** Never print a secret in full - a build log is not a safe place for it. */
function redact(s) {
  if (s.length <= 12) return `${s.slice(0, 3)}***`;
  return `${s.slice(0, 7)}...${s.slice(-3)} (${s.length} chars)`;
}

/* --------------------------------------------------- structural policies */

function checkStagedPaths(files) {
  for (const f of files) {
    if (/(^|\/)\.env(\.|$)/.test(f) && !f.endsWith(".env.example")) {
      findings.push({ path: f, line: 0, name: "Environment file staged", sample: f, severity: "secret" });
    }
    if (/\.(pem|p12|pfx|key|keystore|jks)$/i.test(f)) {
      findings.push({ path: f, line: 0, name: "Key or certificate file staged", sample: f, severity: "secret" });
    }
    if (/(^|\/)(id_rsa|id_ed25519|\.npmrc|\.netrc|credentials)$/.test(f)) {
      findings.push({ path: f, line: 0, name: "Credential file staged", sample: f, severity: "secret" });
    }
  }
}

/**
 * This project's own rule: the agent API key is held in memory and nowhere
 * else. Any persistent write outside the theme preference is a regression.
 */
function checkNoPersistedSecrets(files) {
  const re = /(localStorage|sessionStorage)\.setItem|indexedDB|document\.cookie\s*=/;
  for (const f of files) {
    if (!/\.(ts|tsx)$/.test(f) || SKIP_DIRS.test(f) || !existsSync(f)) continue;
    const text = readFileSync(f, "utf8");
    text.split("\n").forEach((line, i) => {
      if (line.trim().startsWith("*") || line.trim().startsWith("//")) return;
      if (!re.test(line)) return;
      if (f.endsWith("apps/web/src/lib/theme.ts")) return; // the one allowed write
      findings.push({
        path: f,
        line: i + 1,
        name: "Persistent storage write",
        sample: line.trim().slice(0, 70),
        severity: "policy",
        hint: "secrets must stay in memory; only the theme preference may persist",
      });
    });
    // Actual calls only. The word appears in a comment in model.ts explaining
    // why the key is NOT stored there, and flagging that would push someone to
    // delete the explanation to silence the check.
    if (f.startsWith("packages/agent/")) {
      text.split("\n").forEach((line, i) => {
        const code = line.trim();
        if (code.startsWith("*") || code.startsWith("//") || code.startsWith("/*")) return;
        if (/localStorage\s*\.\s*(get|set|remove)Item/.test(line)) {
          findings.push({
            path: f,
            line: i + 1,
            name: "Agent package calls localStorage",
            sample: code.slice(0, 70),
            severity: "policy",
            hint: "the API key is memory-only by design",
          });
        }
      });
    }
  }
}

/* ---------------------------------------------------------------- run */

const files = ALL ? trackedFiles() : stagedFiles();

if (files.length === 0) {
  console.log("check-secrets: nothing to scan.");
  process.exit(0);
}

for (const f of files) scanFile(f);
checkStagedPaths(files);
checkNoPersistedSecrets(files);

if (findings.length === 0) {
  console.log(`check-secrets: ${files.length} file(s) scanned, nothing found.`);
  process.exit(0);
}

const secrets = findings.filter((f) => f.severity !== "privacy");
console.error("\n  check-secrets found something that must not be committed:\n");
for (const f of findings) {
  const where = f.line ? `${f.path}:${f.line}` : f.path;
  console.error(`  [${f.severity}] ${f.name}`);
  console.error(`           ${where}`);
  console.error(`           ${f.sample}`);
  if (f.hint) console.error(`           -> ${f.hint}`);
  console.error("");
}
console.error("  If one of these is genuinely safe, put a `toolbay-allow-secret`");
console.error("  comment on that line or the line above, so the exception is visible.\n");

// A privacy finding alone is a warning; anything else blocks.
process.exit(secrets.length > 0 ? 1 : 0);
