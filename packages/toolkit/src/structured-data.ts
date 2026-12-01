/**
 * JSON-LD structured data and the sitemap/robots generators.
 *
 * Structured data is what produces the FAQ accordions and rich results in
 * search listings. It has to agree with the visible page text - Google checks,
 * and a mismatch gets the markup ignored or the site penalised - so every
 * builder here takes the same objects the page renders from.
 */

import { BRAND } from "./brand.ts";
import { canonical, faqsWithDefaults, pageTitle, seoFor, toolPath, type ToolSeo } from "./seo.ts";
import type { Registry } from "./registry.ts";
import type { Tool } from "./types.ts";

type Json = Record<string, unknown>;

/** The site-wide software entity. Emitted on the home page only. */
export function softwareApplicationLd(): Json {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: BRAND.name,
    description: BRAND.description,
    url: BRAND.siteUrl,
    applicationCategory: "MultimediaApplication",
    operatingSystem: "Windows, macOS, Linux, Web",
    // A free app still needs an Offer for the price to appear in results.
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    license: `https://opensource.org/licenses/${BRAND.license}`,
    isAccessibleForFree: true,
    author: { "@type": "Person", name: BRAND.author },
    softwareVersion: BRAND.version,
    downloadUrl: `${BRAND.repoUrl}/releases/latest`,
    featureList: [
      "Runs entirely offline - no upload",
      "Image compression, conversion, resizing and cropping",
      "EXIF and GPS metadata removal",
      "Video trimming, compression and GIF conversion",
      "Expression solver, matrix calculator and unit converter",
      "AI agents that chain tools together",
    ],
  };
}

/** One tool page, as a WebApplication. */
export function toolLd(tool: Tool, seo: ToolSeo): Json {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: tool.name,
    description: seo.description,
    url: canonical(toolPath(tool.id)),
    applicationCategory: tool.category === "math" ? "UtilitiesApplication" : "MultimediaApplication",
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript and a browser from 2021 or later.",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    isAccessibleForFree: true,
    isPartOf: { "@type": "WebSite", name: BRAND.name, url: BRAND.siteUrl },
  };
}

/** FAQPage markup. This is what produces the expandable Q&A in results. */
export function faqLd(seo: ToolSeo): Json {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqsWithDefaults(seo).map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

export function howToLd(tool: Tool, seo: ToolSeo): Json {
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: `How to use the ${tool.name}`,
    description: seo.description,
    totalTime: "PT1M",
    tool: [{ "@type": "HowToTool", name: `${BRAND.name} ${tool.name}` }],
    step: seo.howTo.map((text, i) => ({
      "@type": "HowToStep",
      position: i + 1,
      name: `Step ${i + 1}`,
      text,
    })),
  };
}

export function breadcrumbLd(tool: Tool): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: BRAND.siteUrl },
      { "@type": "ListItem", position: 2, name: "Tools", item: canonical("/tools") },
      { "@type": "ListItem", position: 3, name: tool.name, item: canonical(toolPath(tool.id)) },
    ],
  };
}

/** The catalog as an ItemList, so search engines can see the full inventory. */
export function catalogLd(registry: Registry): Json {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `${BRAND.name} tools`,
    numberOfItems: registry.tools.length,
    itemListElement: registry.tools.map((t, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: t.name,
      description: t.blurb,
      url: canonical(toolPath(t.id)),
    })),
  };
}

/* ------------------------------------------------------------- sitemap/robots */

export interface SitemapEntry {
  path: string;
  priority: number;
  changefreq: "daily" | "weekly" | "monthly";
}

export function sitemapEntries(registry: Registry): SitemapEntry[] {
  return [
    { path: "/", priority: 1.0, changefreq: "weekly" },
    { path: "/tools", priority: 0.9, changefreq: "weekly" },
    { path: "/agents", priority: 0.8, changefreq: "weekly" },
    { path: "/download", priority: 0.8, changefreq: "monthly" },
    { path: "/privacy", priority: 0.5, changefreq: "monthly" },
    ...registry.categories().map((c) => ({
      path: `/tools/category/${c}`,
      priority: 0.8,
      changefreq: "weekly" as const,
    })),
    ...registry.tools.map((t) => ({
      path: toolPath(t.id),
      priority: 0.9,
      changefreq: "monthly" as const,
    })),
  ];
}

export function buildSitemap(registry: Registry, lastmod = new Date().toISOString().slice(0, 10)): string {
  const urls = sitemapEntries(registry)
    .map(
      (e) =>
        `  <url>\n    <loc>${canonical(e.path)}</loc>\n    <lastmod>${lastmod}</lastmod>\n` +
        `    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority.toFixed(1)}</priority>\n  </url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function buildRobots(): string {
  return [
    "User-agent: *",
    "Allow: /",
    "",
    "# No crawl-delay: the site is static files, crawl it as fast as you like.",
    `Sitemap: ${BRAND.siteUrl}/sitemap.xml`,
    "",
  ].join("\n");
}

/* ------------------------------------------------------------------- <head> */

export interface MetaInput {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  /** Absolute or site-relative image for social cards. */
  image?: string;
  ld?: Json[];
}

const escapeAttr = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Render the full <head> metadata block as HTML.
 *
 * Used by the prerender script at build time, so crawlers get real tags in the
 * served HTML rather than tags a client-side router writes after hydration -
 * which is the single most common reason a React tool site never ranks.
 */
export function renderMeta(input: MetaInput): string {
  const url = canonical(input.path);
  const image = input.image
    ? input.image.startsWith("http")
      ? input.image
      : `${BRAND.siteUrl}${input.image}`
    : `${BRAND.siteUrl}/og-default.png`;

  const tags = [
    `<title>${escapeAttr(input.title)}</title>`,
    `<meta name="description" content="${escapeAttr(input.description)}">`,
    input.keywords?.length
      ? `<meta name="keywords" content="${escapeAttr(input.keywords.join(", "))}">`
      : "",
    `<link rel="canonical" href="${escapeAttr(url)}">`,
    `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">`,
    `<meta name="author" content="${escapeAttr(BRAND.author)}">`,

    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${escapeAttr(BRAND.name)}">`,
    `<meta property="og:title" content="${escapeAttr(input.title)}">`,
    `<meta property="og:description" content="${escapeAttr(input.description)}">`,
    `<meta property="og:url" content="${escapeAttr(url)}">`,
    `<meta property="og:image" content="${escapeAttr(image)}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,

    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escapeAttr(input.title)}">`,
    `<meta name="twitter:description" content="${escapeAttr(input.description)}">`,
    `<meta name="twitter:image" content="${escapeAttr(image)}">`,

    `<meta name="theme-color" content="#0b0f14" media="(prefers-color-scheme: dark)">`,
    `<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">`,
  ].filter(Boolean);

  for (const ld of input.ld ?? []) {
    // JSON-LD inside a <script> must not contain a literal </script>.
    const json = JSON.stringify(ld).replace(/</g, "\\u003c");
    tags.push(`<script type="application/ld+json">${json}</script>`);
  }

  return tags.join("\n    ");
}

/** Every piece of head metadata for one tool page, in one call. */
export function toolMeta(tool: Tool): MetaInput {
  const seo = seoFor(tool);
  return {
    title: pageTitle(seo),
    description: seo.description,
    path: toolPath(tool.id),
    keywords: seo.keywords,
    image: `/og/${tool.id}.png`,
    ld: [toolLd(tool, seo), faqLd(seo), howToLd(tool, seo), breadcrumbLd(tool)],
  };
}
