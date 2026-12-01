/**
 * Converts the prerendered SVG social cards to PNG.
 *
 * Separate from the main build because it needs `sharp`, a native dependency
 * that would otherwise make `npm install` slower and more fragile for anyone
 * who only wants to run the site. Social previews need PNG - neither Twitter,
 * Slack nor Facebook renders SVG - so run this before announcing anywhere:
 *
 *   npm i -D sharp && npm run og
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");

let sharp;
try {
  ({ default: sharp } = await import("sharp"));
} catch {
  console.error("sharp is not installed. Run:  npm i -D sharp  then  npm run og");
  process.exit(1);
}

const convert = async (svgPath, pngPath) => {
  await writeFile(pngPath, await sharp(await readFile(svgPath)).png({ compressionLevel: 9 }).toBuffer());
};

await convert(join(dist, "og-default.svg"), join(dist, "og-default.png"));
let n = 1;
for (const file of await readdir(join(dist, "og"))) {
  if (!file.endsWith(".svg")) continue;
  await convert(join(dist, "og", file), join(dist, "og", file.replace(/\.svg$/, ".png")));
  n++;
}
console.log(`wrote ${n} PNG social cards`);
