import { Link } from "react-router-dom";
import { ArrowRight, ShieldCheck, WifiOff, Zap, Github, Download, Bot } from "lucide-react";
import { BRAND, catalogLd, softwareApplicationLd } from "@toolbay/toolkit";
import { registry } from "@toolbay/engines";
import { Hero } from "../components/Layout.tsx";
import { ToolCard } from "../components/ToolCard.tsx";
import { PlatformDownload } from "../components/PlatformDownload.tsx";
import { useSeo } from "../lib/seo.ts";

const PILLARS = [
  {
    icon: ShieldCheck,
    title: "Your files never leave",
    body: "There is no server to send them to. Every tool runs in your browser with WebAssembly and Canvas. Open the network tab and watch - nothing goes out.",
  },
  {
    icon: WifiOff,
    title: "Works with the wifi off",
    body: "Load the page once and the tools keep working offline. The desktop app never needs a connection at all.",
  },
  {
    icon: Zap,
    title: "No queue, no limits",
    body: "No upload wait, no daily cap, no watermark, no account. The only limit is your own machine.",
  },
  {
    icon: Bot,
    title: "Agents that ask first",
    body: "Describe the outcome and an agent works out the steps, asks about anything ambiguous, and shows you the plan before touching a file.",
  },
];

export function Home() {
  useSeo({
    title: `${BRAND.name} - ${BRAND.tagline}`,
    description: BRAND.description,
    path: "/",
    keywords: [
      "offline image tools", "compress image without uploading", "video tools no upload",
      "private file tools", "remove exif offline", "local image compressor",
      "browser video trimmer", "free tools no watermark",
    ],
    ld: [softwareApplicationLd(), catalogLd(registry)],
  });

  const featured = [
    "image-compress", "image-strip-metadata", "video-trim", "video-to-gif",
    "image-convert", "math-evaluate", "image-favicon", "video-compress",
  ]
    .map((id) => registry.get(id))
    .filter((t): t is NonNullable<typeof t> => !!t);

  return (
    <>
      <Hero eyebrow={`${registry.tools.length} tools, zero uploads`} title={BRAND.tagline}>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-300">
          Compress, convert, resize, trim and redact - all of it on your own device. Use it in a
          browser tab, or install the desktop app for whole folders and files too big for a tab.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            to="/tools"
            className="inline-flex items-center gap-2 rounded-xl bg-accent-500 px-5 py-3 font-semibold text-ink-950 transition-colors hover:bg-accent-400"
          >
            Browse all {registry.tools.length} tools
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
          <PlatformDownload />
          <a
            href={BRAND.repoUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-2 rounded-xl border border-ink-700 px-5 py-3 text-ink-200 transition-colors hover:border-ink-600 hover:text-ink-100"
          >
            <Github className="h-4 w-4" aria-hidden />
            Source
          </a>
        </div>
      </Hero>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((p) => (
            <div key={p.title} className="rounded-xl border border-ink-800 bg-ink-850/50 p-5">
              <p.icon className="h-6 w-6 text-accent-500" aria-hidden />
              <h2 className="mt-4 font-semibold">{p.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-300">{p.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Popular tools</h2>
            <p className="mt-1.5 text-sm text-ink-300">Each one has its own page, and each one runs locally.</p>
          </div>
          <Link to="/tools" className="shrink-0 text-sm text-accent-400 hover:underline">
            All {registry.tools.length} tools
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {featured.map((t) => (
            <ToolCard key={t.id} tool={t} />
          ))}
        </div>
      </section>

      <section className="border-y border-ink-800 bg-ink-950/50">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-16 sm:px-6 lg:grid-cols-2">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full border border-violet-soft/30 bg-violet-soft/5 px-3 py-1 text-xs font-medium text-violet-soft">
              <Bot className="h-3.5 w-3.5" aria-hidden />
              Four specialist agents
            </p>
            <h2 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
              Say what you want. It asks what it needs.
            </h2>
            <p className="mt-4 leading-relaxed text-ink-300">
              Ask for "these photos stripped of GPS and resized to 1600px" and an agent picks the
              tools, chains them in order, and asks you about the one detail it cannot safely guess.
              You see the full plan before anything runs.
            </p>
            <p className="mt-4 text-sm leading-relaxed text-ink-400">
              It works without an API key, using rules that run on your device. Add a key and
              Claude plans instead, which handles vaguer requests - your file contents are still
              never sent anywhere.
            </p>
            <Link
              to="/agents"
              className="mt-6 inline-flex items-center gap-2 rounded-xl border border-ink-700 px-5 py-3 font-medium transition-colors hover:border-ink-600 hover:bg-ink-850"
            >
              Try the agents
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <div className="rounded-xl border border-ink-800 bg-ink-900 p-5 font-mono text-sm">
            <p className="text-ink-400">you</p>
            <p className="mt-1 text-ink-100">make these 40 photos safe to post publicly</p>
            <p className="mt-4 text-amber-soft">Pixel</p>
            <p className="mt-1 text-ink-200">
              Two things matter here: the GPS tags, and the embedded thumbnails. Do you also want
              them resized, or keep full resolution?
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="rounded border border-accent-500 bg-accent-500/15 px-2 py-1 text-accent-400">Resize to 1600px</span>
              <span className="rounded border border-ink-700 px-2 py-1 text-ink-300">Keep full size</span>
            </div>
            <p className="mt-4 text-amber-soft">Pixel</p>
            <p className="mt-1 text-ink-200">
              Plan: remove metadata from 40 images, then cap width at 1600px. Run it?
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-ink-800 bg-grid p-8 text-center sm:p-12">
          <Download className="mx-auto h-8 w-8 text-accent-500" aria-hidden />
          <h2 className="mt-4 text-2xl font-bold tracking-tight">Get it as a desktop app</h2>
          <p className="mx-auto mt-3 max-w-xl leading-relaxed text-ink-300">
            Same tools, plus whole-folder processing, native speed on video, and files bigger than a
            browser tab can hold. Around 10 MB, and it never phones home.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <PlatformDownload />
            <Link to="/download" className="rounded-xl border border-ink-700 px-5 py-3 text-ink-200 hover:bg-ink-850">
              All platforms
            </Link>
          </div>
        </div>
      </section>

    </>
  );
}
