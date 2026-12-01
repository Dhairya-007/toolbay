/**
 * Runs every test file and reports a combined result.
 *
 * Deliberately not using a test framework. The engines are plain TypeScript
 * that `node --experimental-strip-types` runs directly, so a runner would add
 * a dependency and a build step for no benefit. CI runs this exact command.
 */
import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const files = (await readdir(here)).filter((f) => f.endsWith(".test.mjs")).sort();

let failed = 0;
for (const file of files) {
  process.stdout.write(`\n\x1b[1m── ${file}\x1b[0m\n`);
  const code = await new Promise((resolve) => {
    spawn(process.execPath, [join(here, file)], { stdio: "inherit" }).on("close", resolve);
  });
  if (code !== 0) failed++;
}

process.stdout.write(
  failed === 0
    ? `\n\x1b[32mAll ${files.length} test files passed.\x1b[0m\n`
    : `\n\x1b[31m${failed} of ${files.length} test files failed.\x1b[0m\n`,
);
process.exit(failed ? 1 : 0);
