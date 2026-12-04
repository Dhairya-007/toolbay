<div align="center">

<img src="assets/icon.png" width="104" alt="">

# Toolbay

**Image, video, maths and developer tools that never upload your files.**

100 tools that run entirely on your own machine — in a browser tab, or as a
desktop app. No server, no account, no watermark, no file size limit.

[![CI](https://github.com/Dhairya-007/toolbay/actions/workflows/ci.yml/badge.svg)](https://github.com/Dhairya-007/toolbay/actions/workflows/ci.yml)
[![Security](https://github.com/Dhairya-007/toolbay/actions/workflows/security.yml/badge.svg)](https://github.com/Dhairya-007/toolbay/actions/workflows/security.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Download for Windows / macOS](https://github.com/Dhairya-007/toolbay/releases/latest) ·
[Use it in the browser](https://toolbay.dev) ·
[How to verify the privacy claim](#verify-it-yourself)

</div>

---

## Why this exists

Every free tool site works the same way: you upload your photo to a stranger's
server, it comes back smaller, and you take their word for what happened in
between. For a holiday snap, fine. For a passport scan, a contract, a medical
image, or footage you have not published yet, that is a genuinely bad trade —
and it is the only option most of those sites offer.

Toolbay does the work in your browser. There is no server to upload to, because
there is no server. You can confirm that in about thirty seconds:

> Open any tool, open your browser's Network tab, and run it. No request carries
> your file. Then turn off your wifi and run it again — it still works, because
> the processing was never happening somewhere else.

That is the whole idea. Everything below is detail.

## The tools

All 100 of them, in eight segments. Everything here runs on your own machine.

<table>
<tr><td valign="top" width="25%">

**Image** — 24

- Image Compressor
- Image Converter
- Image Resizer
- **Metadata Remover**
- Image Cropper
- Rotate & Flip
- Watermark
- Blur & Censor
- Favicon Generator
- Colour Palette Extractor
- Border & Padding
- Collage & Contact Sheet
- Image Upscaler
- Image to Data URI
- Image Adjustments
- Image Filters
- Blur an Image
- Sharpen an Image
- Vignette
- Add Film Grain
- Image to ASCII Art
- Compare Two Images
- Split an Image into Tiles
- PNG to ICO Converter

</td><td valign="top" width="25%">

**Developer** — 24

- **JSON Formatter**
- **JWT Decoder**
- Base64 Encoder & Decoder
- URL Encoder & Decoder
- HTML Entity Encoder
- Hash Generator
- **Password Generator**
- UUID Generator
- **QR Code Generator**
- Regex Tester
- Number Base Converter
- Markdown to HTML
- Cron Expression Explainer
- .env to JSON Converter
- JSON to TypeScript
- Caesar Cipher & ROT13
- Morse Code Translator
- Text to Binary Converter
- **Hex Viewer**
- **HMAC Generator**
- **Find Invisible Characters**
- JSON Flattener
- JSON Diff
- SQL Formatter

</td><td valign="top" width="25%">

**Maths** — 14

- **Expression Solver**
- Matrix Calculator
- Unit Converter
- Prime Factorisation
- GCD & LCM Calculator
- Statistics Calculator
- Quadratic Equation Solver
- Fraction Converter
- Combinations & Permutations
- Loan & Mortgage Calculator
- Compound Interest Calculator
- Roman Numeral Converter
- Date Difference Calculator
- Percentage Calculator

**Text** — 7

- Case Converter
- Word & Character Counter
- Text Compare
- Lorem Ipsum Generator
- Sort & Deduplicate Lines
- Find & Replace
- Extract Emails, URLs & More

</td><td valign="top" width="25%">

**Video** — 10

- **Video Trimmer**
- Video Compressor
- Video to GIF
- Video Converter
- Remove Audio
- Extract Audio
- Resize & Crop Video
- Change Speed
- Extract Frames
- Reverse Video

**Audio** — 8

- Audio Converter
- Audio Trimmer
- Audio Normaliser
- Audio Speed Changer
- Audio Volume
- Audio Joiner
- Audio Silence Trimmer
- Audio Channel Converter

**Document** — 7

- Images to PDF
- PDF Merger
- PDF Splitter
- PDF Page Selector
- PDF Page Remover
- PDF Rotator
- PDF Inspector

**Data** — 6

- Colour Converter
- CSV to JSON Converter
- CSV Cleaner
- CSV Merger
- Timestamp Converter
- YAML and JSON Converter

</td></tr>
</table>

Image, maths, developer and data tools run instantly in pure JavaScript and Canvas. Video runs on
`ffmpeg` compiled to WebAssembly — a 32 MB download on first use, then cached.
The desktop app uses the native binary instead and is roughly ten times faster.

## Agents that ask before they act

Four specialists — **Scout** routes, **Pixel** does images, **Reel** does video,
**Axiom** does maths. You describe the outcome; the agent works out the steps.

```
you    make these 40 photos safe to post publicly

Pixel  Two things matter here: the GPS tags, and the embedded
       thumbnails. Do you also want them resized, or keep full
       resolution?

       [ Resize to 1600px ]  [ Keep full size ]

you    Resize to 1600px

Pixel  Plan:
         1. Metadata Remover  — strip EXIF, GPS and thumbnails
         2. Image Resizer     — cap width at 1600px
       Assumption: applying this to all 40 files.

       [ Run it ]  [ Change something ]
```

It asks one question at a time, only about things it cannot safely guess, and
never more than four. You see the full plan before anything touches a file.

**It works with no API key.** The default planner is a rule-based one that runs
entirely on your device, so the feature does not evaporate when you are offline.
Add an Anthropic key and Claude plans instead, which handles vaguer requests —
your request text and filenames go to Anthropic, **never your file contents**,
and the key is held in memory for the tab only — never written to disk, so a
refresh clears it.

## Quick start

```bash
git clone https://github.com/Dhairya-007/toolbay.git
cd toolbay
npm install
npm run dev          # http://localhost:5173
```

```bash
npm test             # 2,194 assertions, no test framework needed
npm run typecheck
npm run build        # builds + prerenders all 113 routes
npm run check        # the four guards below
```

Four checks guard failures that produce no error message of their own. They run
in CI, and the first three run on every commit via a hook `npm install` installs:

| Command | Catches |
| --- | --- |
| `npm run check:secrets` | A key, token or `.env` about to be committed, and any persistent write outside the theme preference |
| `npm run check:exports` | A name exported by two files a barrel star-exports — which resolves to `undefined`, not an error |
| `npm run check:ascii` | Non-ASCII in GLSL, which stops the shader compiling and falls back to a gradient silently |
| `npm run check:counts` | A number in this README or `CLAUDE.md` that no longer matches the code |

Every bug this project has shipped and fixed is written up in
[`docs/MISTAKES.md`](docs/MISTAKES.md), with the guard that stops each one
recurring.

Building the desktop app additionally needs the [Rust toolchain](https://rustup.rs):

```bash
npm run desktop:build    # produces .dmg / .exe / .AppImage
```

## How it works

```
packages/toolkit     The tool contract, registry, SEO records, structured data
packages/engines     The 100 tools. Pure functions: bytes in, bytes out
packages/agent       Routing, the offline planner, the Claude planner, execution
apps/web             The site. Vite + React, prerendered to static HTML
apps/desktop         Tauri 2 shell — the same web build plus filesystem access
```

The design decision everything else follows from: **a tool receives bytes and
returns bytes.** It never imports React, never touches `window`, never opens a
socket. That is what lets one implementation run in a browser tab, in a Web
Worker, and inside the desktop app with no branching — and it is what makes the
no-network guarantee something a CI rule can enforce rather than something the
README merely asserts.

Each tool also declares an `agent` facet describing itself for a reader who
cannot see the screen. That is how the agents know what a tool is for, what it
accepts, what it produces, and which parameters are worth interrupting a human
about. Adding a tool makes it available to the agents automatically.

Every route is prerendered to real static HTML at build time. A client-rendered
SPA serves crawlers an empty `<div>`, and most link-preview fetchers do not run
JavaScript at all — so CI fails the build if a tool page drops below 1,500
characters of rendered text.

## Verify it yourself

Claims like this are cheap, so here is how to check each one.

| Claim | How to check |
|---|---|
| Files are never uploaded | Network tab while a tool runs. Or: load the page, disable wifi, keep working. |
| No analytics or tracking | No cookie banner, because there are no cookies. CI greps for tracker domains and fails. |
| Engines make no network calls | `.github/workflows/security.yml` greps for `fetch`/`XMLHttpRequest`/`WebSocket` in `packages/engines` and fails the build. |
| Agents never send file contents | Read `planWithModel` in `packages/agent/src/model.ts` — it builds a filename list, not a byte payload. |
| The desktop app cannot reach the network | There is no HTTP client in `apps/desktop/src-tauri/Cargo.toml`, and its capability file grants no network permission. |

The [privacy page](apps/web/src/pages/Privacy.tsx) also documents the limits
honestly — the ffmpeg CDN fetch, and the fact that stripping metadata does not
remove what is visible in the pixels.

## Contributing

New tools are welcome, and the structure makes them small to add: implement the
contract in `packages/engines`, add an SEO record, and the catalog, the agents,
the sitemap and the tool page all pick it up. See [CONTRIBUTING.md](CONTRIBUTING.md).

Also worth knowing: this repo ships four Claude Code subagents in
[`.claude/agents/`](.claude/agents) — `tool-author`, `seo-auditor`,
`privacy-auditor` and `perf-budget` — that encode the rules above so they are
applied rather than just documented.

## Licence

MIT. See [LICENSE](LICENSE).
