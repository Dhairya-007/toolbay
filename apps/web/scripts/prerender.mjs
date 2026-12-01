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
  <rect width="1200" height="630" fill="#faf9f6"/>
  <rect x="72" y="74" width="26" height="26" fill="#c0391a"/>
  <text x="112" y="97" font-family="IBM Plex Sans,system-ui,sans-serif" font-size="27" font-weight="600" letter-spacing="-0.8" fill="#16150f">${esc(BRAND.name)}</text>
  <text x="1128" y="97" text-anchor="end" font-family="IBM Plex Mono,ui-monospace,monospace" font-size="19" letter-spacing="2" fill="#94908a">${esc(tag.toUpperCase())}</text>
  <line x1="72" y1="132" x2="1128" y2="132" stroke="#e2ded3" stroke-width="1"/>
  ${lines
    .map(
      (l, i) =>
        `<text x="72" y="${262 + i * 76}" font-family="IBM Plex Sans,system-ui,sans-serif" font-size="66" font-weight="600" letter-spacing="-2.2" fill="#16150f">${esc(l)}</text>`,
    )
    .join("\n  ")}
  <text x="72" y="${282 + lines.length * 76}" font-family="IBM Plex Sans,system-ui,sans-serif" font-size="26" fill="#6a665c">${esc(subtitle)}</text>
  <line x1="72" y1="524" x2="1128" y2="524" stroke="#e2ded3" stroke-width="1"/>
  <text x="72" y="568" font-family="IBM Plex Sans,system-ui,sans-serif" font-size="23" fill="#16150f">Runs in your browser. Nothing is uploaded.</text>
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
