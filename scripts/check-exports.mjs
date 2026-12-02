#!/usr/bin/env node
/**
 * Fails on a name exported by two files that a barrel re-exports with `export *`.
 *
 * This is the bug that costs the most to find per character of cause. An
 * ambiguous star-export is not an error in ES modules - it resolves to
 * `undefined`. So the failure arrives as `E.toHex is not a function` at some
 * call site with no relation to either file that exported it, and nothing in
 * the build or the typechecker says a word.
 *
 * It has happened once (color.ts and hash.ts both exported `toHex`) and nearly
 * happened a second time (`luminance`, in pixels.ts and color.ts). Both were
 * found by reading, which is not a strategy.
 *
 *   node scripts/check-exports.mjs
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Resolved with `fileURLToPath`, not `new URL(...).pathname`.
 *
 * A file URL percent-encodes its path, so for a checkout under a directory
 * whose name contains a space, `.pathname` yields `open%20source/toolbay` -
 * a directory that does not exist. Every path built from it fails to resolve,
 * and a guard that cannot read the repository is not guarding it.
 */
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PACKAGES = ["packages/toolkit", "packages/engines", "packages/agent"];

/** Every .ts file under a directory, recursively. */
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (name.endsWith(".ts") && !name.endsWith(".d.ts")) out.push(path);
  }
  return out;
}

/**
 * Exported names from one file.
 *
 * A regex rather than a real parser: these files are hand-written in a narrow
 * style, every export is top-level, and a parser would mean a dependency for
 * a check that has to stay fast enough to run on every commit. The patterns
 * are anchored to the start of a line so a nested or commented export cannot
 * match.
 */
function exportsOf(path) {
  const text = readFileSync(path, "utf8");
  const names = new Set();

  for (const m of text.matchAll(
    /^export\s+(?:async\s+)?(?:function|const|let|var|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm,
  )) {
    names.add(m[1]);
  }
  // `export { a, b as c }` - the exported name is what follows `as`.
  for (const m of text.matchAll(/^export\s*\{([^}]*)\}/gm)) {
    for (const part of m[1].split(",")) {
      const bits = part.trim().split(/\s+as\s+/);
      const name = (bits[1] ?? bits[0] ?? "").trim().replace(/^type\s+/, "");
      if (name && name !== "default") names.add(name);
    }
  }
  return names;
}

/** Files a barrel pulls in with `export * from`. */
function starReexports(barrel) {
  const text = readFileSync(barrel, "utf8");
  const dir = join(barrel, "..");
  return [...text.matchAll(/^export\s+\*\s+from\s+["'](\.[^"']+)["']/gm)].map((m) =>
    join(dir, m[1]),
  );
}

let failures = 0;
let checkedNames = 0;
let checkedFiles = 0;

for (const pkg of PACKAGES) {
  const barrel = join(ROOT, pkg, "src/index.ts");

  // A missing barrel is fine - nothing to collide. Any other read failure is
  // not, and must not be mistaken for one.
  //
  // This previously caught every error and skipped the package, so when ROOT
  // resolved to a directory that did not exist the check reported success
  // having examined nothing. A guard that cannot fail is worse than no guard:
  // the green line says the collision was looked for.
  if (!existsSync(barrel)) continue;

  let files;
  try {
    files = starReexports(barrel);
  } catch (err) {
    console.error(`check-exports: cannot read ${relative(ROOT, barrel)}: ${err.message}`);
    failures++;
    continue;
  }

  const owners = new Map(); // name -> [file, ...]
  for (const file of files) {
    let names;
    try {
      names = exportsOf(file);
    } catch {
      console.error(`check-exports: ${relative(ROOT, barrel)} re-exports a missing file: ${relative(ROOT, file)}`);
      failures++;
      continue;
    }
    checkedFiles++;
    for (const name of names) {
      checkedNames++;
      if (!owners.has(name)) owners.set(name, []);
      owners.get(name).push(relative(ROOT, file));
    }
  }

  for (const [name, where] of owners) {
    if (where.length > 1) {
      failures++;
      console.error(`\n  ${pkg}: "${name}" is exported by ${where.length} files that the barrel star-exports:`);
      for (const w of where) console.error(`    ${w}`);
      console.error(`  An ambiguous star-export resolves to undefined, not an error.`);
      console.error(`  Rename one of them, or export it from the barrel explicitly.`);
    }
  }
}

if (failures > 0) {
  console.error(`\ncheck-exports: ${failures} collision(s).\n`);
  process.exit(1);
}

// Report what was actually examined. "No collisions" across zero names means
// the check did not run, and the only way to tell those apart is to say so.
if (checkedNames === 0) {
  console.error(
    `check-exports: found no exported names at all under ${PACKAGES.join(", ")}.\n` +
      `  Either the packages moved or ROOT is wrong. Refusing to report success.`,
  );
  process.exit(1);
}
console.log(
  `check-exports: no duplicate star-exports (${checkedNames} names across ${checkedFiles} files).`,
);
