#!/usr/bin/env node
/**
 * Fails on a non-ASCII character inside GLSL shader source.
 *
 * GLSL has no tolerance for characters outside its own small alphabet, and the
 * failure is invisible: the shader does not compile, the canvas falls back to
 * its static placeholder, and nothing is logged that anyone would see. A page
 * that renders a gradient instead of the scene looks like a design decision.
 *
 * This happened with full-width Unicode digits - `2.７` and `0.６` - which are
 * indistinguishable from the ASCII ones at a glance in most editors.
 *
 * Only shader sources are checked. The rest of the project is prose and should
 * be free to use real typography.
 *
 *   node scripts/check-ascii.mjs
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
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
const SEARCH = ["apps/web/src", "packages"];
const SKIP = /(^|\/)(node_modules|dist|dist-ssr|target|\.vite)(\/|$)/;

/** Markers that mean a template literal in this file is GLSL. */
const GLSL = /precision\s+(?:lowp|mediump|highp)\s+float|gl_Position|gl_FragColor|\bvoid\s+main\s*\(\)/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (SKIP.test(path)) continue;
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(ts|tsx|glsl|vert|frag)$/.test(name)) out.push(path);
  }
  return out;
}

let failures = 0;
let scanned = 0;

for (const base of SEARCH) {
  for (const file of walk(join(ROOT, base))) {
    const text = readFileSync(file, "utf8");
    if (!GLSL.test(text)) continue;
    scanned++;

    text.split("\n").forEach((line, i) => {
      // Comments are prose even inside a shader file, and an em dash there is
      // never compiled. Only flag characters the GPU will actually be handed.
      const code = line.replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "");
      const bad = [...code].filter((c) => c.charCodeAt(0) > 0x7f);
      if (bad.length === 0) return;

      failures++;
      const points = [...new Set(bad)]
        .map((c) => `${JSON.stringify(c)} (U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")})`)
        .join(", ");
      console.error(`\n  ${relative(ROOT, file)}:${i + 1}  non-ASCII in shader source`);
      console.error(`    ${points}`);
      console.error(`    ${line.trim()}`);
    });
  }
}

if (failures > 0) {
  console.error(
    `\ncheck-ascii: ${failures} line(s) with non-ASCII in GLSL.\n` +
      `  GLSL will not compile, the canvas will fall back silently, and nothing\n` +
      `  will be logged. Replace these with their ASCII equivalents.\n`,
  );
  process.exit(1);
}
console.log(`check-ascii: ${scanned} shader file(s), all ASCII.`);
