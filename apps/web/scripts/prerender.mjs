/**
 * Prerenders every route to static HTML, then writes the sitemap, robots.txt
 * and the Open Graph card sources.
 *
 * Runs after `vite build` and `vite build --ssr`. Each route becomes a real
 * file on disk, which means:
 *   - crawlers and link-preview fetchers get complete markup with no JS,
 *   - the first paint is server markup that React hydrates rather than replaces,
 *   - a static host serves /tools/image-compress without an SPA rewrite.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const dist = join(root, "dist");

const { render } = await import(join(root, "dist-ssr", "entry-server.js"));
const { registry } = await import("@toolbay/engines");
const {
  BRAND, buildRobots, buildSitemap, catalogLd, renderMeta, seoFor, sitemapEntries,
  softwareApplicationLd, toolMeta, pageTitle,
} = await import("@toolbay/toolkit");

const template = await readFile(join(dist, "index.html"), "utf8");

if (!template.includes("<!--prerender-->") || !template.includes("<!--meta-->")) {
  throw new Error("dist/index.html is missing the <!--prerender--> or <!--meta--> placeholder.");
}

/** Head metadata for the non-tool routes. Tool routes come from toolMeta. */
function staticMeta(path) {
  switch (path) {
    case "/":
      return {
        title: `${BRAND.name} - ${BRAND.tagline}`,
        description: BRAND.description,
        path,
        keywords: [
          "offline image tools", "compress image without uploading", "video tools no upload",
          "private file tools", "remove exif offline", "local image compressor",
          "browser video trimmer", "free tools no watermark",
        ],
        ld: [softwareApplicationLd(), catalogLd(registry)],
      };
    case "/tools":
      return {
        title: `All ${registry.tools.length} Tools - No Upload | ${BRAND.shortName}`,
        description: BRAND.description,
        path,
        keywords: ["free online tools no upload", "offline tools", "private file tools"],
        ld: [catalogLd(registry)],
      };
    case "/agents":
      return {
        title: `AI Agents That Chain Local Tools | ${BRAND.shortName}`,
        description:
          "Describe what you want and a specialist agent picks the tools, asks about anything ambiguous, and shows the plan before running. Your files stay on your device.",
        path,
        keywords: ["ai file processing agent", "agent that chains tools", "local ai image workflow"],
      };
    case "/download":
      return {
        title: `Download for Windows and macOS - Free | ${BRAND.shortName}`,
        description: `Download ${BRAND.name} free for Windows (.exe) and macOS (.dmg). Offline image, video and maths tools with whole-folder processing. Around 10 MB, open source, no telemetry.`,
        path,
        keywords: ["download offline image tools", "free video tools exe", "image tools dmg mac"],
      };
    case "/privacy":
      return {
        title: `Privacy - No Uploads, No Tracking | ${BRAND.shortName}`,
        description: `${BRAND.name} has no server, no account and no analytics. Your files are processed on your own device. Here is exactly what does and does not leave your machine.`,
        path,
        keywords: ["private image tools", "no upload file tools", "offline file processing privacy"],
      };
    default: {
      const category = path.replace("/tools/category/", "");
      return {
        title: `${category[0].toUpperCase()}${category.slice(1)} Tools - No Upload | ${BRAND.shortName}`,
        description: `Free ${category} tools that run entirely in your browser. No upload, no account, no watermark, no file size limit.`,
        path,
        keywords: [`${category} tools no upload`, `offline ${category} tools`, `free ${category} tools`],
        ld: [catalogLd(registry)],
      };
    }
  }
}

const routes = sitemapEntries(registry).map((e) => e.path);
let written = 0;
let bytes = 0;

for (const path of routes) {
  const toolId = path.startsWith("/tools/") && !path.startsWith("/tools/category/")
    ? path.slice("/tools/".length)
    : null;
  const tool = toolId ? registry.get(toolId) : null;

  const meta = tool ? toolMeta(tool) : staticMeta(path);
  const body = render(path);
  const html = template
    .replace("<!--meta-->", renderMeta(meta))
    .replace("<!--prerender-->", body);

  const outPath = path === "/" ? join(dist, "index.html") : join(dist, path, "index.html");
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, html, "utf8");
  written++;
  bytes += Buffer.byteLength(html);
}

await writeFile(join(dist, "sitemap.xml"), buildSitemap(registry), "utf8");
await writeFile(join(dist, "robots.txt"), buildRobots(), "utf8");

/* ---------------------------------------------------- Open Graph card sources */

/**
 * Writes one SVG card per tool. These are the source of truth for social
 * previews; `npm run og` converts them to PNG, which is what Twitter, Slack
 * and Facebook actually accept - none of them render SVG.
 */
function ogCard(title, subtitle, tag) {
  const wrap = (text, max) => {
    const words = text.split(" ");
    const lines = [];
    let line = "";
    for (const w of words) {
      if ((line + " " + w).trim().length > max) {
        lines.push(line.trim());
        line = w;
      } else {
        line += " " + w;
      }
    }
    if (line.trim()) lines.push(line.trim());
    return lines.slice(0, 3);
  };
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const lines = wrap(title, 26);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0b0f14"/>
      <stop offset="1" stop-color="#10151c"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <g stroke="#ffffff" stroke-opacity="0.04">
    ${Array.from({ length: 13 }, (_, i) => `<line x1="${i * 96}" y1="0" x2="${i * 96}" y2="630"/>`).join("")}
    ${Array.from({ length: 7 }, (_, i) => `<line x1="0" y1="${i * 96}" x2="1200" y2="${i * 96}"/>`).join("")}
  </g>
  <rect x="72" y="70" width="52" height="52" rx="13" fill="#2dd4bf"/>
  <path d="M98 82 l18 7 v14 c0 10.6-7.2 18.7-18 22-10.8-3.3-18-11.4-18-22 V89 Z" fill="#07090c"/>
  <text x="142" y="106" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="30" font-weight="700" fill="#dde4ea">${esc(BRAND.name)}</text>
  <text x="1128" y="106" text-anchor="end" font-family="system-ui,-apple-system,sans-serif" font-size="22" fill="#2dd4bf">${esc(tag)}</text>
  ${lines
    .map(
      (l, i) =>
        `<text x="72" y="${255 + i * 74}" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="64" font-weight="700" fill="#ffffff">${esc(l)}</text>`,
    )
    .join("\n  ")}
  <text x="72" y="${270 + lines.length * 74}" font-family="system-ui,-apple-system,sans-serif" font-size="27" fill="#8798a8">${esc(subtitle)}</text>
  <rect x="72" y="516" width="1056" height="1" fill="#1e2733"/>
  <text x="72" y="564" font-family="system-ui,-apple-system,sans-serif" font-size="23" fill="#b6c2cd">Runs in your browser - nothing is uploaded</text>
</svg>`;
}

await mkdir(join(dist, "og"), { recursive: true });
let cards = 0;
for (const tool of registry.tools) {
  const seo = seoFor(tool);
  await writeFile(join(dist, "og", `${tool.id}.svg`), ogCard(seo.title, tool.blurb, tool.category), "utf8");
  cards++;
}
await writeFile(
  join(dist, "og-default.svg"),
  ogCard(BRAND.tagline, `${registry.tools.length} tools, zero uploads`, "free & open source"),
  "utf8",
);

console.log(
  `prerendered ${written} routes (${(bytes / 1024).toFixed(0)} KB of HTML), ` +
    `${cards + 1} OG card sources, sitemap with ${sitemapEntries(registry).length} URLs`,
);
