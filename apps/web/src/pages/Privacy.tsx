import { BRAND } from "@toolbay/toolkit";
import { Hero } from "../components/Layout.tsx";
import { useSeo } from "../lib/seo.ts";

const STEPS = [
  "Open any tool, then open your browser's developer tools and select the Network tab.",
  "Choose a file and run the tool. Watch the request list.",
  "No request carries your file. The only network activity is loading the page itself, and for video tools a one-time fetch of the ffmpeg WebAssembly binary.",
  "Stronger test: load the page, turn off your wifi, then use the tools. They keep working, because the processing was never happening elsewhere.",
];

export function Privacy() {
  useSeo({
    title: `Privacy - No Uploads, No Tracking | ${BRAND.shortName}`,
    description: `${BRAND.name} has no server, no account and no analytics. Your files are processed on your own device. Here is exactly what does and does not leave your machine.`,
    path: "/privacy",
    keywords: ["private image tools", "no upload file tools", "offline file processing privacy", "tools without tracking"],
  });

  return (
    <>
      <Hero
        index="Verifiable, not just promised"
        title="What leaves your device: almost nothing"
        lead="Every privacy-focused file site makes the same promise. The difference here is that you can check it in about thirty seconds, and the answer does not depend on trusting us."
      />

      <div className="mx-auto max-w-[76rem] px-6 py-16 lg:px-10">
        <div className="measure-wide space-y-16">
          <section>
            <h2 className="t-label">Check it yourself</h2>
            <ol className="mt-6">
              {STEPS.map((s, i) => (
                <li key={i} className="rule-b grid grid-cols-[2.5rem_1fr] gap-x-4 py-4 first:border-t first:border-rule">
                  <span className="t-data text-ink-faint">{String(i + 1).padStart(2, "0")}</span>
                  <span className="leading-relaxed">{s}</span>
                </li>
              ))}
            </ol>
          </section>

          <section>
            <h2 className="t-label">What we store</h2>
            <p className="mt-5 leading-relaxed">
              Nothing on a server, because there is no server &mdash; the site is static files on
              a CDN. In your browser we store exactly one thing: whether you chose the light or
              dark theme. No cookies, no analytics, no identifiers, nothing about you or your
              files.
            </p>
            <p className="mt-4 leading-relaxed">
              That includes the optional API key for the agents. It is held in memory for as long as
              the tab is open and is never written to disk, so a refresh clears it. Persisting other
              people&rsquo;s secrets to disk, where any script on the page could read them back,
              would contradict the rest of this page.
            </p>
            <p className="mt-4 leading-relaxed">
              There is no analytics script, no tracking pixel, and no cookie banner &mdash; because
              there are no cookies to warn you about.
            </p>
          </section>

          <section>
            <h2 className="t-label">The one exception: agents</h2>
            <p className="mt-5 leading-relaxed">
              If you add an API key, the agents send your <strong>request text and your filenames</strong>{" "}
              to Anthropic in order to plan the work. They never send file contents &mdash; planning
              needs the names and types, not the bytes. That request goes from your browser straight
              to Anthropic; it does not pass through anything of ours.
            </p>
            <p className="mt-4 leading-relaxed">
              Without a key, the agents plan using rules that run entirely on your device and make
              no network calls at all. That is the default.
            </p>
          </section>

          <section>
            <h2 className="t-label">Honest limits</h2>
            <ul className="mt-6">
              {[
                "Video tools fetch the ffmpeg WebAssembly binary from a public CDN on first use. That request reveals your IP to the CDN, as loading any web page does. The desktop app bundles it and makes no such request.",
                "Whoever hosts the site can see that your browser requested the page, the same as any website. They cannot see your files, because your files are never part of a request.",
                "Removing metadata from an image does not remove information visible in the pixels. If a photo shows a street sign, that is still in the picture.",
              ].map((l, i) => (
                <li key={i} className="rule-b py-4 leading-relaxed first:border-t first:border-rule">
                  {l}
                </li>
              ))}
              <li className="rule-b py-4 leading-relaxed">
                The code is{" "}
                <a className="link" href={BRAND.repoUrl} target="_blank" rel="noreferrer noopener">
                  open source
                </a>
                . If any of the above were untrue, it would be visible in the repository.
              </li>
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
