import { Link } from "react-router-dom";
import { BRAND, catalogLd, softwareApplicationLd } from "@toolbay/toolkit";
import { registry } from "@toolbay/engines";
import { ToolRow } from "../components/ToolCard.tsx";
import { PlatformDownload } from "../components/PlatformDownload.tsx";
import { HeroCanvas } from "../components/HeroCanvas.tsx";
import { Magnetic, Reveal, RevealHeading, Tilt } from "../components/Reveal.tsx";
import { useSeo } from "../lib/seo.ts";

const FEATURED = [
  "image-compress",
  "image-strip-metadata",
  "video-trim",
  "video-to-gif",
  "image-convert",
  "math-evaluate",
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

  const featured = FEATURED.map((id) => registry.get(id)).filter((t): t is NonNullable<typeof t> => !!t);

  return (
    <>
      {/* Opening statement. The claim is the headline, because the claim is the
          entire reason to use this over the established alternatives. The 3D
          field sits behind it and is purely decorative - it mounts after idle
          and never delays this text, which is the page's LCP element. */}
      <section className="rule-b relative isolate flex min-h-[92vh] items-end overflow-hidden">
        <HeroCanvas />

        <div className="hero-copy mx-auto w-full max-w-[76rem] px-6 pb-24 pt-32 lg:px-10">
          <Reveal as="p" className="t-label mb-8">
            {registry.tools.length} tools &nbsp;/&nbsp; zero uploads
          </Reveal>

          <RevealHeading
            lines={["Your files never", "leave this tab."]}
            className="t-display max-w-[13ch]"
          />

          <Reveal delay={220}>
            <p className="t-lead measure-wide mt-9">
              Compress, convert, resize, trim and redact &mdash; image, video and maths tools that
              run entirely on your own machine. No server, no account, no watermark, no file size
              limit.
            </p>
          </Reveal>

          <Reveal delay={340}>
            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Magnetic>
                <Link to="/tools" className="btn btn-primary">
                  Browse the tools
                </Link>
              </Magnetic>
              <Magnetic>
                <PlatformDownload />
              </Magnetic>
            </div>
          </Reveal>
        </div>
      </section>

      {/* A continuous strip of every tool name. It does the job the hero
          normally does with a wall of feature cards - showing breadth - in one
          line and with no chrome at all. */}
      <section className="rule-b marquee py-5">
        <div className="marquee-track t-data text-ink-faint">
          {/* The strip needs its content twice so the loop has no seam. Only
              the first copy carries links: 27 duplicate <a> targets on the
              homepage would dilute the internal linking for no benefit, and
              the second copy is decorative by definition. */}
          <span className="flex shrink-0">
            {registry.tools.map((t) => (
              <Link
                key={t.id}
                to={`/tools/${t.id}`}
                className="shrink-0 whitespace-nowrap px-5 transition-colors hover:text-accent"
              >
                {t.name}
                <span className="pl-5 text-rule">/</span>
              </Link>
            ))}
          </span>
          <span className="flex shrink-0" aria-hidden>
            {registry.tools.map((t) => (
              <span key={t.id} className="shrink-0 whitespace-nowrap px-5">
                {t.name}
                <span className="pl-5 text-rule">/</span>
              </span>
            ))}
          </span>
        </div>
      </section>

      {/* The argument, as a ruled table rather than a row of icon cards. Each
          row is a claim paired with how to check it - the honesty is the pitch. */}
      <section className="mx-auto max-w-[76rem] px-6 py-20 lg:px-10">
        <Reveal as="h2" className="t-label">
          Why it is different
        </Reveal>

        <dl className="mt-10">
          {[
            {
              claim: "There is no server to upload to",
              detail:
                "Every tool runs in your browser using WebAssembly and Canvas. Open your Network tab while a tool runs - your file appears in no request.",
            },
            {
              claim: "It keeps working with the wifi off",
              detail:
                "Load the page once and the tools still run. That is the proof the processing was never happening somewhere else.",
            },
            {
              claim: "No queue, no cap, no watermark",
              detail:
                "No upload wait, no daily limit, no account, nothing stamped on your output. The only ceiling is your own machine.",
            },
            {
              claim: "Agents that ask before they act",
              detail:
                "Describe the outcome; an agent picks the tools, asks about anything it cannot safely guess, and shows you the plan before touching a file.",
            },
          ].map((row, i) => (
            <Reveal
              key={row.claim}
              delay={i * 80}
              className="rule-b grid gap-x-10 gap-y-2 py-7 first:border-t first:border-rule md:grid-cols-[22rem_1fr]"
            >
              <dt className="t-head">{row.claim}</dt>
              <dd className="measure-wide text-ink-muted">{row.detail}</dd>
            </Reveal>
          ))}
        </dl>
      </section>

      {/* Tool index. A list, so 83 names stay scannable without pagination. */}
      <section className="mx-auto max-w-[76rem] px-6 pb-20 lg:px-10">
        <Reveal className="rule-draw flex items-baseline justify-between gap-6 pb-4">
          <h2 className="t-title">Popular tools</h2>
          <Link to="/tools" className="link shrink-0 text-[0.9375rem]">
            All {registry.tools.length}
          </Link>
        </Reveal>

        <div>
          {featured.map((t, i) => (
            <Reveal key={t.id} delay={i * 60}>
              <ToolRow tool={t} index={i} />
            </Reveal>
          ))}
        </div>
      </section>

      {/* The agent feature, shown as an actual transcript rather than described.
          Showing the clarifying question is the whole point of the feature. */}
      <section className="rule-t rule-b bg-paper-sunk">
        <div className="mx-auto grid max-w-[76rem] gap-14 px-6 py-20 lg:grid-cols-[1fr_1.1fr] lg:px-10">
          <Reveal>
            <h2 className="t-label">Agents</h2>
            <p className="t-title mt-6 max-w-[14ch]">Say what you want. It asks what it needs.</p>
            <p className="measure mt-6 text-ink-muted">
              Four specialists. Scout routes, Pixel handles images, Reel handles video, Axiom
              handles maths. One question at a time, never more than four, and the full plan
              before anything runs.
            </p>
            <p className="measure mt-4 text-[0.9375rem] text-ink-muted">
              It works with no API key, planning on your device with built-in rules. Add an
              Anthropic key and Claude plans instead &mdash; your request text and filenames are
              sent, never your file contents.
            </p>
            <Magnetic className="mt-8">
              <Link to="/agents" className="btn btn-ghost">
                Try the agents
              </Link>
            </Magnetic>
          </Reveal>

          <Reveal delay={120} className="scene">
            <Tilt className="t-data bg-paper-raised rule-t rule-b p-7 leading-[1.9] sm:border sm:border-rule">
            <p className="text-ink-faint">you</p>
            <p className="mt-1 text-ink">make these 40 photos safe to post publicly</p>

            <p className="mt-6 text-accent">Pixel</p>
            <p className="mt-1 text-ink">
              Two things matter here: the GPS tags, and the embedded thumbnails. Do you also want
              them resized, or keep full resolution?
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="border border-accent px-2.5 py-1 text-accent">Resize to 1600px</span>
              <span className="border border-rule px-2.5 py-1 text-ink-muted">Keep full size</span>
            </div>

            <p className="mt-6 text-accent">Pixel</p>
            <p className="mt-1 text-ink">
              Plan: strip metadata from 40 images, then cap width at 1600px.
            </p>
            </Tilt>
          </Reveal>
        </div>
      </section>

      {/* Download. A statement and two links, not a boxed call-to-action band. */}
      <section className="mx-auto max-w-[76rem] px-6 py-24 lg:px-10">
        <Reveal className="grid gap-10 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <h2 className="t-title max-w-[18ch]">Or run it as a desktop app</h2>
            <p className="measure-wide mt-6 text-ink-muted">
              The same {registry.tools.length} tools, plus whole-folder processing, native-speed
              video, and no browser memory ceiling. Around 10&nbsp;MB. It never phones home.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Magnetic>
              <PlatformDownload variant="primary" />
            </Magnetic>
            <Magnetic>
              <Link to="/download" className="btn btn-ghost">
                All platforms
              </Link>
            </Magnetic>
          </div>
        </Reveal>
      </section>
    </>
  );
}
