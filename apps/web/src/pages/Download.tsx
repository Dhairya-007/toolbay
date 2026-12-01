import { Apple, MonitorDown, Terminal, ShieldAlert, Github } from "lucide-react";
import { BRAND, downloadUrl } from "@toolbay/toolkit";
import { registry } from "@toolbay/engines";
import { Hero } from "../components/Layout.tsx";
import { useSeo } from "../lib/seo.ts";

const BUILDS = [
  { platform: "mac-arm" as const, icon: Apple, label: "macOS - Apple Silicon", ext: ".dmg", note: "M1 and later" },
  { platform: "mac-intel" as const, icon: Apple, label: "macOS - Intel", ext: ".dmg", note: "2020 and earlier" },
  { platform: "windows" as const, icon: MonitorDown, label: "Windows 10 and 11", ext: ".exe", note: "64-bit installer" },
  { platform: "linux" as const, icon: Terminal, label: "Linux", ext: ".AppImage", note: "x86_64" },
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
      <Hero eyebrow={`Version ${BRAND.version}`} title="Get the desktop app">
        <p className="mt-5 max-w-2xl leading-relaxed text-ink-300">
          All {registry.tools.length} tools, plus whole-folder processing, native-speed video, and
          no browser memory ceiling. Around 10 MB. No account, no telemetry, no network calls.
        </p>
      </Hero>

      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2">
          {BUILDS.map((b) => (
            <a
              key={b.platform}
              href={downloadUrl(b.platform)}
              className="group flex items-center gap-4 rounded-xl border border-ink-800 bg-ink-850/60 p-5 transition-colors hover:border-ink-600 hover:bg-ink-850"
            >
              <b.icon className="h-7 w-7 shrink-0 text-ink-200" aria-hidden />
              <div className="min-w-0">
                <p className="font-semibold">{b.label}</p>
                <p className="mt-0.5 text-sm text-ink-400">
                  {b.note} - <span className="font-mono">{b.ext}</span>
                </p>
              </div>
              <span className="ml-auto shrink-0 text-sm text-accent-400 opacity-0 transition-opacity group-hover:opacity-100">
                Download
              </span>
            </a>
          ))}
        </div>

        <div className="mt-8 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-5">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden />
          <div className="text-sm leading-relaxed text-amber-100/90">
            <p className="font-semibold text-amber-200">About the install warnings</p>
            <p className="mt-1.5">
              These builds are not yet signed with a paid certificate, so macOS says the developer
              cannot be verified and Windows SmartScreen shows a warning. That is a statement about
              a certificate, not about the contents.
            </p>
            <p className="mt-2">
              On macOS: right-click the app and choose Open, then Open again. On Windows: More info,
              then Run anyway. If you would rather not, every tool works in the browser, and you can{" "}
              <a href={BRAND.repoUrl} className="underline hover:text-amber-200" target="_blank" rel="noreferrer noopener">
                read the source and build it yourself
              </a>
              .
            </p>
          </div>
        </div>

        <div className="mt-8 rounded-xl border border-ink-800 bg-ink-850/60 p-5">
          <h2 className="flex items-center gap-2 font-semibold">
            <Github className="h-4 w-4" aria-hidden />
            Build it from source
          </h2>
          <p className="mt-2 text-sm text-ink-300">
            Requires Node 20+ and the Rust toolchain. Takes a few minutes on a first build.
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-ink-950 p-4 font-mono text-xs leading-relaxed text-ink-200">
{`git clone ${BRAND.repoUrl}.git
cd ${BRAND.name.toLowerCase()}
npm install
npm run desktop:build`}
          </pre>
        </div>
      </div>
    </>
  );
}
