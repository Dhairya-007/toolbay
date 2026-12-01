import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Search } from "lucide-react";
import { BRAND, catalogLd, type Category } from "@toolbay/toolkit";
import { registry } from "@toolbay/engines";
import { Hero } from "../components/Layout.tsx";
import { ToolCard } from "../components/ToolCard.tsx";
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
  math: {
    title: "Maths tools with the working shown",
    blurb:
      "An expression solver with symbolic derivatives, a matrix calculator that shows its row operations, and a unit converter that gets KB versus KiB right.",
    keywords: ["derivative calculator", "matrix calculator steps", "unit converter", "expression solver", "rref calculator"],
  },
  text: { title: "Text tools", blurb: "Text utilities that run locally.", keywords: ["text tools offline"] },
  data: { title: "Data tools", blurb: "Data utilities that run locally.", keywords: ["data tools offline"] },
};

export function Tools() {
  const { category } = useParams<{ category?: Category }>();
  const [query, setQuery] = useState("");

  const copy = category ? CATEGORY_COPY[category] : null;
  const scoped = useMemo(
    () => (category ? registry.byCategory(category) : [...registry.tools]),
    [category],
  );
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

  const grouped = category ? null : registry.categories();

  return (
    <>
      <Hero
        eyebrow={category ? `${scoped.length} ${category} tools` : `${registry.tools.length} tools`}
        title={copy?.title ?? "Every tool, running on your device"}
      >
        <p className="mt-5 max-w-2xl leading-relaxed text-ink-300">
          {copy?.blurb ??
            "Nothing here uploads your files. Pick a tool and it runs in this tab, or install the desktop app for folders and larger files."}
        </p>
        <div className="mt-7 flex max-w-md items-center gap-2 rounded-xl border border-ink-700 bg-ink-850 px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-ink-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools - try 'exif', 'gif', 'matrix'"
            className="w-full bg-transparent text-sm outline-none"
            aria-label="Search tools"
          />
        </div>
        {category && (
          <nav className="mt-5 flex flex-wrap gap-2" aria-label="Categories">
            <Link to="/tools" className="rounded-lg border border-ink-700 px-3 py-1.5 text-sm hover:bg-ink-850">
              All tools
            </Link>
            {registry.categories().map((c) => (
              <Link
                key={c}
                to={`/tools/category/${c}`}
                className={`rounded-lg border px-3 py-1.5 text-sm capitalize ${
                  c === category ? "border-accent-500 bg-accent-500/10 text-accent-400" : "border-ink-700 hover:bg-ink-850"
                }`}
              >
                {c}
              </Link>
            ))}
          </nav>
        )}
      </Hero>

      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        {shown.length === 0 ? (
          <p className="text-ink-300">
            Nothing matched "{query}".{" "}
            <button type="button" onClick={() => setQuery("")} className="text-accent-400 hover:underline">
              Clear the search
            </button>
            .
          </p>
        ) : grouped && !query.trim() ? (
          <div className="space-y-14">
            {grouped.map((c) => (
              <section key={c} id={c}>
                <div className="mb-5 flex items-end justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold capitalize tracking-tight">{c} tools</h2>
                    <p className="mt-1 text-sm text-ink-400">{CATEGORY_COPY[c].blurb}</p>
                  </div>
                  <Link to={`/tools/category/${c}`} className="shrink-0 text-sm text-accent-400 hover:underline">
                    Category page
                  </Link>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {registry.byCategory(c).map((t) => (
                    <ToolCard key={t.id} tool={t} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {shown.map((t) => (
              <ToolCard key={t.id} tool={t} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
