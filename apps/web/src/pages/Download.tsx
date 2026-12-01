import { BRAND, downloadUrl } from "@toolbay/toolkit";
import { registry } from "@toolbay/engines";
import { Hero } from "../components/Layout.tsx";
import { useSeo } from "../lib/seo.ts";

const BUILDS = [
  { platform: "mac-arm" as const, label: "macOS", note: "Apple Silicon, M1 and later", ext: "dmg" },
  { platform: "mac-intel" as const, label: "macOS", note: "Intel, 2020 and earlier", ext: "dmg" },
  { platform: "windows" as const, label: "Windows", note: "10 and 11, 64-bit installer", ext: "exe" },
  { platform: "linux" as const, label: "Linux", note: "x86_64 AppImage", ext: "AppImage" },
];

export function Download() {
  useSeo({
    title: `Download for Windows and macOS - Free | ${BRAND.shortName}`,
    description: `Download ${BRAND.name} free for Windows (.exe) and macOS (.dmg). Offline image, video and maths tools with whole-folder processing. Around 10 MB, open source, no telemetry.`,
    path: "/download",
    keywords: [
      "download offline image tools", "free video tools exe", "image tools dmg mac",
      "offline tools desktop app", "open source media tools download",
    ],
  });

  return (
    <>
      <Hero
        index={`Version ${BRAND.version}`}
        title="Get the desktop app"
        lead={`All ${registry.tools.length} tools, plus whole-folder processing, native-speed video, and no browser memory ceiling. Around 10 MB. No account, no telemetry, no network calls.`}
      />

      <div className="mx-auto max-w-[76rem] px-6 py-14 lg:px-10">
        <div className="grid gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <section>
            <h2 className="t-label">Builds</h2>
            <div className="mt-5">
              {BUILDS.map((b) => (
                <a
                  key={b.platform}
                  href={downloadUrl(b.platform)}
                  className="rule-b group grid grid-cols-[1fr_auto] items-baseline gap-x-8 gap-y-1 py-5 first:border-t first:border-rule"
                >
                  <span className="text-[1.0625rem] font-medium transition-colors group-hover:text-accent">
                    {b.label}
                  </span>
                  <span className="t-data text-ink-faint">.{b.ext}</span>
                  <span className="col-span-2 text-[0.9375rem] text-ink-muted">{b.note}</span>
                </a>
              ))}
            </div>
          </section>

          <aside className="space-y-12">
            <section className="rule-t pt-6">
              <h2 className="t-label">About the install warning</h2>
              <p className="mt-4 text-[0.9375rem] leading-relaxed text-ink-muted">
                These builds are not signed with a paid certificate, so macOS says the developer
                cannot be verified and Windows SmartScreen warns. That is a statement about a
                certificate, not about the contents.
              </p>
              <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink-muted">
                On macOS: right-click the app, choose Open, then Open again. On Windows: More info,
                then Run anyway. If you would rather not, every tool works in the browser and the
                source is public.
              </p>
            </section>

            <section className="rule-t pt-6">
              <h2 className="t-label">Build from source</h2>
              <p className="mt-4 text-[0.9375rem] text-ink-muted">Needs Node 20+ and the Rust toolchain.</p>
              <pre className="t-data mt-4 overflow-x-auto bg-paper-sunk p-4 leading-relaxed">
{`git clone ${BRAND.repoUrl}.git
cd ${BRAND.name.toLowerCase()}
npm install
npm run desktop:build`}
              </pre>
            </section>
          </aside>
        </div>
      </div>
    </>
  );
}
