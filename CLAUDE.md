# Toolbay — working notes for Claude

## What this is

27 image, video and maths tools that run entirely on the user's device. A static
site (Vite + React, prerendered) and a Tauri desktop app share one engine layer.
There is no backend. There is no database. There is nothing to deploy but files.

## The rule everything else serves

**A user's file never leaves their device.** This is the only reason to choose
Toolbay over the dozens of established upload-based tool sites. Treat it as a
hard invariant:

- Tool engines must not call `fetch`, `XMLHttpRequest`, `WebSocket` or
  `sendBeacon`. CI greps for these and fails the build.
- The two documented exceptions are the ffmpeg WASM fetch and, when the user
  supplies their own key, agent planning — which sends request text and
  filenames, never file bytes.
- **Never persist a secret.** The agent API key is a module-level variable and
  must stay one. It was in localStorage once; writing other people's keys to
  their disk contradicts everything else this project claims. No cookies, no
  localStorage, no IndexedDB anywhere in the app.
- If a change makes a claim on the privacy page untrue, fix the page in the same
  change or do not make the change.

## Architecture

```
packages/toolkit   Tool contract, registry, brand, SEO records, structured data
packages/engines   The 27 tools. Pure: bytes in, bytes out
packages/agent     Routing, offline planner, Claude planner, plan execution
apps/web           Vite + React, prerendered to static HTML at build time
apps/desktop       Tauri 2 shell over the same web build
```

Packages are **source-only** — Vite bundles them straight from `src`, and
`node --experimental-strip-types` runs them for tests. That is why relative
imports use `.ts` extensions and `tsconfig` sets `noEmit`. Do not add a build
step to a package.

## Commands

```bash
npm run dev        # dev server
npm test           # 488 assertions, no framework
npm run typecheck
npm run build      # build + prerender 35 routes
```

Run `npm test` and `npm run typecheck` before reporting work done.

## Specialist agents

`.claude/agents/` holds four subagents with the detailed rules:
`tool-author`, `seo-auditor`, `privacy-auditor`, `perf-budget`. Use them for
work in their area rather than re-deriving the constraints.

## Traps this repo has already hit

These were real bugs, found and fixed. Do not reintroduce them.

- **`in` walks the prototype chain.** `"constructor" in {}` is `true`. The
  expression engine resolves every lookup via `hasOwnProperty` for this reason.
- **Namespace imports cannot be tree-shaken.** `import * as Lucide` with a
  computed key pulled in 780 KB of icons. The redesign dropped icons entirely;
  if any library comes back, import its members by name.
- **Augmented-matrix rank is not the matrix's rank.** `inverse()` counts pivots
  in the *left block only*; counting all columns reports a singular matrix as
  invertible and returns nonsense.
- **Anthropic SDK error classes are named exports**, not properties of the
  default export. `Anthropic.AuthenticationError` is `undefined`.
- **`react-router-dom/server` does not exist in v7.** `StaticRouter` is in
  `react-router`.
- **Prerendering is load-bearing for SEO.** If tool pages regress to an empty
  SPA shell, every page silently stops ranking. CI asserts rendered text length.

## Design system

Editorial/Swiss, defined once in `apps/web/src/styles/app.css`. The rules are
deliberate rejections of the generated-template look, so do not drift back:

- **No cards.** Hairline rules (`.rule-t` / `.rule-b`) and whitespace divide
  content. A bordered, rounded, tinted box around every block is the clearest
  tell of a template.
- **No shadows, no gradients, no glows.** Depth comes from type size and space.
- **Square corners.** The only radius is 2px, on form controls.
- **One accent**, vermilion, used sparingly: the live thing on the page, and
  warnings. Everything else is ink on warm paper.
- **Type classes, not utility piles**: `.t-display`, `.t-title`, `.t-head`,
  `.t-lead`, `.t-label`, `.t-data`. The hierarchy lives in one file so it
  cannot drift per page.
- **Every number uses `.t-data`** (Plex Mono, tabular figures): byte counts,
  coordinates, matrices, timecodes, percentages.
- **Prose respects the measure** (`.measure` / `.measure-wide`). Full-width
  paragraphs are hard to read whatever the window.

## Writing style for user-facing text

Plain, specific and honest. No marketing adjectives. State limits rather than
hiding them — the upscaler says it is not AI super-resolution, the trimmer says
stream copy snaps to a keyframe. That candour is a feature of the product.
