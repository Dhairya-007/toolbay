import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BRAND, catalogLd, type Category } from "@toolbay/toolkit";
import { registry } from "@toolbay/engines";
import { ToolRow } from "../components/ToolCard.tsx";
import { PinnedRail } from "../components/PinnedRail.tsx";
import { Reveal } from "../components/Reveal.tsx";
import { useSeo } from "../lib/seo.ts";

const CATEGORY_COPY: Record<Category, { title: string; blurb: string; keywords: string[] }> = {
  image: {
    title: "Image tools that never upload your photos",
    blurb:
      "Compress, convert, resize, crop, watermark and redact images entirely in your browser. Batch processing, no file size cap, no watermark on the output.",
    keywords: ["offline image tools", "image compressor no upload", "batch image editor", "remove exif", "image converter free"],
  },
  video: {
    title: "Video tools that run on your own machine",
    blurb:
      "Trim, compress, convert and reframe video without uploading a byte. Powered by ffmpeg compiled to WebAssembly, so it runs in the tab.",
    keywords: ["video tools no upload", "trim video online free", "compress video browser", "video to gif", "ffmpeg wasm tools"],
  },
  audio: {
    title: "Audio tools, no upload required",
    blurb:
      "Convert between MP3, WAV, M4A, OGG and FLAC, or trim a recording with clean fades. Runs on the same local ffmpeg build as the video tools.",
    keywords: ["audio converter no upload", "trim audio online", "wav to mp3", "convert audio browser", "flac converter"],
  },
  document: {
    title: "Document tools",
    blurb:
      "Turn photos and scans into a single PDF without handing the pages to anyone. Written locally, one image per page.",
    keywords: ["images to pdf", "jpg to pdf", "scan to pdf no upload", "photos to pdf offline"],
  },
  developer: {
    title: "Developer tools that never see your data",
    blurb:
      "Format JSON, decode a JWT, hash a file, generate a password or a QR code. What you paste into these is often a credential, which is exactly why it should not travel.",
    keywords: [
      "developer tools no upload", "json formatter", "jwt decoder offline", "hash generator",
      "password generator", "qr code generator", "base64 encoder", "regex tester",
    ],
  },
  text: {
    title: "Text tools",
    blurb:
      "Count, compare, sort, de-duplicate and rewrite text. Small jobs that should not require sending a document anywhere.",
    keywords: ["word counter", "text diff", "sort lines", "find and replace", "case converter"],
  },
  data: {
    title: "Data tools for messy real-world files",
    blurb:
      "Convert CSV to JSON and back, clean a ragged export, convert colours and check contrast, and make sense of a Unix timestamp.",
    keywords: ["csv to json", "csv cleaner", "colour converter", "contrast checker", "timestamp converter"],
  },
  math: {
    title: "Maths tools with the working shown",
    blurb:
      "An expression solver with symbolic derivatives, a matrix calculator that shows its row operations, and a unit converter that gets KB versus KiB right.",
    keywords: ["derivative calculator", "matrix calculator steps", "unit converter", "expression solver", "rref calculator"],
  },
};

export function Tools() {
  const { category } = useParams<{ category?: Category }>();
  const [query, setQuery] = useState("");

  const copy = category ? CATEGORY_COPY[category] : null;
  const scoped = useMemo(() => (category ? registry.byCategory(category) : [...registry.tools]), [category]);
  const shown = useMemo(() => {
    if (!query.trim()) return scoped;
    const ids = new Set(registry.search(query).map((t) => t.id));
    return scoped.filter((t) => ids.has(t.id));
  }, [query, scoped]);

  useSeo({
    title: copy ? `${copy.title} | ${BRAND.shortName}` : `All ${registry.tools.length} Tools - No Upload | ${BRAND.shortName}`,
    description: copy?.blurb ?? BRAND.description,
    path: category ? `/tools/category/${category}` : "/tools",
    keywords: copy?.keywords ?? ["free online tools no upload", "offline tools", "private file tools"],
    ld: [catalogLd(registry)],
  });

  const grouped = !category && !query.trim();

  return (
    <>
      <div className="rule-b">
        <div className="mx-auto max-w-[76rem] px-6 pb-12 pt-14 lg:px-10">
          <p className="t-label mb-7">
            {category ? `${scoped.length} ${category} tools` : `${registry.tools.length} tools`}
          </p>
          <h1 className="t-title max-w-[18ch]">{copy?.title ?? "Every tool, running on your device"}</h1>
          <p className="t-lead measure-wide mt-6">
            {copy?.blurb ??
              "Nothing here uploads your files. Pick a tool and it runs in this tab, or install the desktop app for whole folders and larger files."}
          </p>

          <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search - try 'exif', 'gif', 'matrix'"
              className="field max-w-sm"
              aria-label="Search tools"
            />
            <nav className="t-data flex flex-wrap items-center gap-5" aria-label="Categories">
              <Link
                to="/tools"
                className={!category ? "text-accent" : "text-ink-muted transition-colors hover:text-ink"}
              >
                all
              </Link>
              {registry.categories().map((c) => (
                <Link
                  key={c}
                  to={`/tools/category/${c}`}
                  className={c === category ? "text-accent" : "text-ink-muted transition-colors hover:text-ink"}
                >
                  {c}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </div>

      {/* A pinned band that travels sideways as you scroll past it. Only on
          the unfiltered index: on a filtered view people are looking for
          something specific and a scroll-length detour would be in the way. */}
      {grouped && (
        <PinnedRail className="rule-b hidden lg:block">
          {registry.categories().map((c) => {
            const tools = registry.byCategory(c);
            return (
              <section
                key={c}
                className="flex h-[76vh] w-[86vw] shrink-0 flex-col justify-between border-r border-rule px-14 py-16"
              >
                <div>
                  <p className="t-label">{tools.length} tools</p>
                  <h2 className="t-display mt-6 capitalize">{c}</h2>
                  <p className="t-lead measure mt-6">{CATEGORY_COPY[c].blurb}</p>
                </div>
                <ul className="t-data grid max-w-3xl grid-cols-2 gap-x-10 gap-y-1 sm:grid-cols-3">
                  {tools.map((t) => (
                    <li key={t.id}>
                      <Link to={`/tools/${t.id}`} className="link-wipe text-ink-muted hover:text-accent">
                        {t.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </PinnedRail>
      )}

      <div className="mx-auto max-w-[76rem] px-6 py-14 lg:px-10">
        {shown.length === 0 ? (
          <p className="text-ink-muted">
            Nothing matched &ldquo;{query}&rdquo;.{" "}
            <button type="button" onClick={() => setQuery("")} className="link">
              Clear the search
            </button>
          </p>
        ) : grouped ? (
          <div className="space-y-20">
            {registry.categories().map((c) => (
              <section key={c} id={c}>
                <Reveal className="rule-draw flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 pb-3">
                  <h2 className="t-head capitalize">{c}</h2>
                  <p className="measure text-[0.9375rem] text-ink-muted">{CATEGORY_COPY[c].blurb}</p>
                </Reveal>
                <div>
                  {registry.byCategory(c).map((t, i) => (
                    <Reveal key={t.id} delay={Math.min(i, 8) * 45}>
                      <ToolRow tool={t} index={i} />
                    </Reveal>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div>
            {shown.map((t, i) => (
              <Reveal key={t.id} delay={Math.min(i, 8) * 45}>
                <ToolRow tool={t} index={i} />
              </Reveal>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
