/**
 * Tests for the guard scripts themselves.
 *
 * The guards are the only thing standing between this repository and the
 * defects in docs/MISTAKES.md, so a guard that stops working is worse than the
 * bug it was written for: the green line claims the check happened.
 *
 * That is not hypothetical. check-exports built its root from
 * `new URL("..", import.meta.url).pathname`, which stays percent-encoded, and
 * wrapped the barrel read in `catch { continue }`. In a checkout under a
 * directory whose name contains a space it skipped every package and printed
 * "no duplicate star-exports". CI never saw it, because the runner's workspace
 * path has no space in it.
 *
 * So these tests run the real scripts from a temporary directory whose path
 * contains a space, against fixtures with a known answer.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

let pass = 0,
  fail = 0;
const chk = (n, ok, x = "") => {
  ok ? pass++ : (fail++, console.log("FAIL", n, x));
};

/** A scratch directory whose path contains a space, holding one guard script. */
function stage(script) {
  const dir = mkdtempSync(join(tmpdir(), "toolbay guards "));
  mkdirSync(join(dir, "scripts"), { recursive: true });
  copyFileSync(join(ROOT, "scripts", script), join(dir, "scripts", script));
  return dir;
}

function run(dir, script) {
  const r = spawnSync(process.execPath, [join(dir, "scripts", script)], { encoding: "utf8" });
  return { code: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

/** A package whose barrel star-exports the given files. */
function fixturePackage(dir, pkg, files) {
  const src = join(dir, "packages", pkg, "src");
  mkdirSync(src, { recursive: true });
  const names = Object.keys(files);
  writeFileSync(
    join(src, "index.ts"),
    names.map((f) => `export * from "./${f}.ts";`).join("\n") + "\n",
  );
  for (const [name, body] of Object.entries(files)) writeFileSync(join(src, `${name}.ts`), body);
}

/* ------------------------------------------- the class of bug, statically */

// Catches the same mistake anywhere in the repository, including in a script
// these tests do not exercise directly.
{
  const tracked = spawnSync("git", ["ls-files", "*.mjs", "*.ts", "*.tsx"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .stdout.split("\n")
    .filter(Boolean);

  const offenders = tracked.filter((f) => {
    // This file states the pattern as a string in order to search for it, so
    // it matches itself. Excluded by path rather than by obfuscating the
    // pattern, which would make the check harder to read than the bug.
    if (f === "tests/guards.test.mjs") return false;
    let text;
    try {
      text = readFileSync(join(ROOT, f), "utf8");
    } catch {
      return false;
    }
    // `.pathname` on a file URL is percent-encoded. Use fileURLToPath.
    return /import\.meta\.url\s*\)\s*\.pathname|import\.meta\.url\s*\)\s*\n\s*\.pathname/.test(text);
  });

  chk(
    "no file derives a path from import.meta.url via .pathname",
    offenders.length === 0,
    offenders.join(", "),
  );
  chk("the static scan found files to scan", tracked.length > 50, String(tracked.length));
}

/* ------------------------------------------------------------ check-exports */

// The regression. A genuine collision, reached through a percent-encoded path.
{
  const dir = stage("check-exports.mjs");
  fixturePackage(dir, "engines", {
    hash: "export function toHex(n: number): string {\n  return n.toString(16);\n}\n",
    color: "export function toHex(n: number): string {\n  return String(n);\n}\n",
  });
  const { code, out } = run(dir, "check-exports.mjs");
  chk("check-exports finds a collision through a path with a space", code === 1, out.trim());
  chk("check-exports names the colliding symbol", /toHex/.test(out), out.trim());
  rmSync(dir, { recursive: true, force: true });
}

{
  const dir = stage("check-exports.mjs");
  fixturePackage(dir, "engines", {
    hash: "export function toHex(n: number): string {\n  return n.toString(16);\n}\n",
    color: "export function colorToHex(n: number): string {\n  return String(n);\n}\n",
  });
  const { code, out } = run(dir, "check-exports.mjs");
  chk("check-exports passes when names are distinct", code === 0, out.trim());
  // The count is the part that makes a vacuous pass visible.
  chk("check-exports reports how many names it examined", /\b2 names across 2 files\b/.test(out), out.trim());
  rmSync(dir, { recursive: true, force: true });
}

{
  // No packages at all: the exact shape of the original failure.
  const dir = stage("check-exports.mjs");
  const { code, out } = run(dir, "check-exports.mjs");
  chk("check-exports refuses to report success having found nothing", code === 1, out.trim());
  chk("check-exports says why it refused", /Refusing to report success/.test(out), out.trim());
  rmSync(dir, { recursive: true, force: true });
}

{
  // An unreadable barrel must not be mistaken for an absent one.
  const dir = stage("check-exports.mjs");
  const src = join(dir, "packages", "engines", "src");
  mkdirSync(src, { recursive: true });
  writeFileSync(join(src, "index.ts"), 'export * from "./missing.ts";\n');
  const { code, out } = run(dir, "check-exports.mjs");
  chk("check-exports fails on a barrel re-exporting a missing file", code === 1, out.trim());
  rmSync(dir, { recursive: true, force: true });
}

/* -------------------------------------------------------------- check-ascii */

{
  const dir = stage("check-ascii.mjs");
  mkdirSync(join(dir, "apps", "web", "src"), { recursive: true });
  mkdirSync(join(dir, "packages"), { recursive: true });
  // A shader with a full-width digit: the bug the script was written for.
  writeFileSync(
    join(dir, "packages", "bad.ts"),
    "const frag = `precision mediump float;\nvoid main() {\n  gl_FragColor = vec4(2.７, 0.0, 0.0, 1.0);\n}`;\n",
  );
  const { code, out } = run(dir, "check-ascii.mjs");
  chk("check-ascii catches a non-ASCII digit in a shader", code === 1, out.trim());
  rmSync(dir, { recursive: true, force: true });
}

{
  const dir = stage("check-ascii.mjs");
  mkdirSync(join(dir, "apps", "web", "src"), { recursive: true });
  mkdirSync(join(dir, "packages"), { recursive: true });
  writeFileSync(
    join(dir, "packages", "ok.ts"),
    "const frag = `precision mediump float;\nvoid main() {\n  gl_FragColor = vec4(2.7, 0.0, 0.0, 1.0);\n}`;\n",
  );
  const { code, out } = run(dir, "check-ascii.mjs");
  chk("check-ascii passes clean shader source through a path with a space", code === 0, out.trim());
  // An em dash in a comment is prose, not shader input.
  writeFileSync(
    join(dir, "packages", "prose.ts"),
    "const frag = `precision mediump float;\n// trail — accumulates\nvoid main() { gl_FragColor = vec4(1.0); }`;\n",
  );
  chk("check-ascii allows non-ASCII in a shader comment", run(dir, "check-ascii.mjs").code === 0);
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
