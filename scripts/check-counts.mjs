#!/usr/bin/env node
/**
 * Fails when a number stated in the documentation no longer matches reality.
 *
 * Every count in this repository's prose is a checkable claim: the tool total,
 * the assertion total, the number of prerendered routes. They drift silently -
 * a PR adds eleven tools and the README still says 45 - and a wrong number
 * where a reader can verify it undermines every number they cannot, which for
 * a project whose entire pitch is "your files never leave your device" is the
 * expensive kind of sloppiness.
 *
 * The README once claimed 1031 assertions when the real figure was 931. Nobody
 * would have checked. That is exactly why it mattered.
 *
 *   node scripts/check-counts.mjs           tools and routes (fast)
 *   node scripts/check-counts.mjs --tests   also runs the suite for assertions
 */
import { readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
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
const WITH_TESTS = process.argv.includes("--tests");

const { registry } = await import(join(ROOT, "packages/engines/src/index.ts"));
const { sitemapEntries } = await import(join(ROOT, "packages/toolkit/src/structured-data.ts"));

/* ------------------------------------------------------- measured truth */

const actual = {
  tools: registry.tools.length,
  routes: sitemapEntries(registry).length,
  categories: registry.categories().length,
};

if (WITH_TESTS) {
  // Each test file prints "N passed, M failed" on its last line.
  let total = 0;
  for (const file of readdirSync(join(ROOT, "tests")).filter((f) => f.endsWith(".test.mjs"))) {
    const run = spawnSync(process.execPath, [join(ROOT, "tests", file)], { encoding: "utf8" });
    const m = /(\d+) passed/.exec(run.stdout ?? "");
    if (!m) {
      console.error(`check-counts: could not read an assertion count from ${file}`);
      process.exit(1);
    }
    total += Number(m[1]);
  }
  actual.assertions = total;
}

/* --------------------------------------------------------- stated claims */

/**
 * Where each number is written down. A claim is a regex with one capture
 * group holding the figure, so the check reports the file and the stale value
 * rather than just "something is wrong".
 */
const CLAIMS = [
  { file: "README.md", key: "tools", re: /^(\d[\d,]*) tools that run entirely on your own machine/m },
  { file: "README.md", key: "tools", re: /^All (\d[\d,]*) of them, in \w+ segments/m },
  { file: "README.md", key: "tools", re: /packages\/engines\s+The (\d[\d,]*) tools\./ },
  { file: "README.md", key: "routes", re: /prerenders all (\d[\d,]*) routes/ },
  { file: "README.md", key: "assertions", re: /# (\d[\d,]*) assertions/ },
  { file: "CLAUDE.md", key: "tools", re: /^(\d[\d,]*) tools in \w+ segments/m },
  { file: "CLAUDE.md", key: "tools", re: /packages\/engines\s+The (\d[\d,]*) tools\./ },
  { file: "CLAUDE.md", key: "routes", re: /prerender (\d[\d,]*) routes/ },
  { file: "CLAUDE.md", key: "assertions", re: /# (\d[\d,]*) assertions/ },
];

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const SEGMENT_CLAIMS = [
  { file: "README.md", key: "categories", re: /in (\w+) segments/ },
  { file: "CLAUDE.md", key: "categories", re: /in (\w+) segments/ },
];

let failures = 0;
let checked = 0;

for (const { file, key, re } of CLAIMS) {
  if (actual[key] === undefined) continue; // assertions, without --tests
  const text = readFileSync(join(ROOT, file), "utf8");
  const m = re.exec(text);
  if (!m) {
    failures++;
    console.error(`  ${file}: expected a "${key}" claim matching ${re} and found none.`);
    console.error(`    Either the wording changed - update this check - or the claim was dropped.`);
    continue;
  }
  checked++;
  const stated = Number(m[1].replace(/,/g, ""));
  if (stated !== actual[key]) {
    failures++;
    console.error(`  ${file}: says ${stated} ${key}, actual is ${actual[key]}`);
    console.error(`    "${m[0].trim()}"`);
  }
}

for (const { file, key, re } of SEGMENT_CLAIMS) {
  const text = readFileSync(join(ROOT, file), "utf8");
  const m = re.exec(text);
  if (!m) continue;
  checked++;
  const stated = WORDS.indexOf(m[1].toLowerCase());
  if (stated !== actual[key]) {
    failures++;
    console.error(`  ${file}: says "${m[1]}" segments, actual is ${actual[key]} (${WORDS[actual[key]] ?? "?"})`);
  }
}

if (failures > 0) {
  console.error(`\ncheck-counts: ${failures} stale claim(s) of ${checked + failures} checked.\n`);
  process.exit(1);
}

const summary = Object.entries(actual).map(([k, v]) => `${v} ${k}`).join(", ");
console.log(`check-counts: ${checked} claim(s) match - ${summary}.`);
