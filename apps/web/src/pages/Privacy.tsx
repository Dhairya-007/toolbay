import { ShieldCheck, Network, HardDrive, Bot } from "lucide-react";
import { BRAND } from "@toolbay/toolkit";
import { Hero } from "../components/Layout.tsx";
import { useSeo } from "../lib/seo.ts";

export function Privacy() {
  useSeo({
    title: `Privacy - No Uploads, No Tracking | ${BRAND.shortName}`,
    description: `${BRAND.name} has no server, no account and no analytics. Your files are processed on your own device. Here is exactly what does and does not leave your machine.`,
    path: "/privacy",
    keywords: ["private image tools", "no upload file tools", "offline file processing privacy", "tools without tracking"],
  });

  return (
    <>
      <Hero eyebrow="Verifiable, not just promised" title="What leaves your device: almost nothing">
        <p className="mt-5 max-w-2xl leading-relaxed text-ink-300">
          Every privacy-focused file site makes the same promise. The difference here is that you can
          check it in about thirty seconds, and the answer does not depend on trusting us.
        </p>
      </Hero>

      <div className="mx-auto max-w-3xl space-y-12 px-4 py-14 sm:px-6">
        <section>
          <h2 className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
            <Network className="h-5 w-5 text-accent-500" aria-hidden />
            How to verify it yourself
          </h2>
          <ol className="mt-4 space-y-3 leading-relaxed text-ink-200">
            <li className="flex gap-3.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink-800 text-sm font-semibold">1</span>
              <span>Open any tool, then open your browser's developer tools and select the Network tab.</span>
            </li>
            <li className="flex gap-3.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink-800 text-sm font-semibold">2</span>
              <span>Choose a file and run the tool. Watch the request list.</span>
            </li>
            <li className="flex gap-3.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink-800 text-sm font-semibold">3</span>
              <span>
                No request carries your file. The only network activity is loading the page itself,
                and for video tools a one-time fetch of the ffmpeg WebAssembly binary.
              </span>
            </li>
            <li className="flex gap-3.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink-800 text-sm font-semibold">4</span>
              <span>
                Stronger test: load the page, turn off your wifi, then use the tools. They keep
                working, because the processing was never happening elsewhere.
              </span>
            </li>
          </ol>
        </section>

        <section>
          <h2 className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
            <HardDrive className="h-5 w-5 text-accent-500" aria-hidden />
            What we store
          </h2>
          <p className="mt-3 leading-relaxed text-ink-200">
            Nothing on a server, because there is no server - the site is static files on a CDN. In
            your own browser's local storage we keep one thing, and only if you add it: an Anthropic
            API key for the AI agents. You can remove it from the agents page at any time.
          </p>
          <p className="mt-3 leading-relaxed text-ink-200">
            There is no analytics script, no tracking pixel, no cookie banner, because there are no
            cookies to warn you about.
          </p>
        </section>

        <section>
          <h2 className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
            <Bot className="h-5 w-5 text-accent-500" aria-hidden />
            The one exception: AI agents
          </h2>
          <p className="mt-3 leading-relaxed text-ink-200">
            If you add an API key, the agents send your <strong>request text and your filenames</strong>{" "}
            to Anthropic in order to plan the work. They never send file contents - planning needs
            the names and types, not the bytes. That request goes from your browser straight to
            Anthropic; it does not pass through anything of ours.
          </p>
          <p className="mt-3 leading-relaxed text-ink-200">
            Without a key, the agents plan using rules that run entirely on your device and make no
            network calls at all. That is the default.
          </p>
        </section>

        <section>
          <h2 className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
            <ShieldCheck className="h-5 w-5 text-accent-500" aria-hidden />
            Honest limits
          </h2>
          <ul className="mt-3 list-inside list-disc space-y-2 leading-relaxed text-ink-200">
            <li>
              Video tools fetch the ffmpeg WebAssembly binary from a public CDN on first use. That
              request reveals your IP to the CDN, as loading any web page does. The desktop app
              bundles the binary and makes no such request.
            </li>
            <li>
              Whoever hosts the site can see that your browser requested the page, the same as any
              website. They cannot see your files, because your files are never part of a request.
            </li>
            <li>
              Removing metadata from an image does not remove information visible in the pixels. If
              a photo shows a street sign, that is still in the picture.
            </li>
            <li>
              The code is{" "}
              <a className="text-accent-400 underline" href={BRAND.repoUrl} target="_blank" rel="noreferrer noopener">
                open source
              </a>
              . If any of the above were untrue, it would be visible in the repository.
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}
