# Contributing

## Getting set up

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # must pass before you open a PR
npm run typecheck  # must pass too
```

Node 20 or later. The desktop app additionally needs [Rust](https://rustup.rs).

## Adding a tool

This is the most useful contribution, and it is deliberately small. A tool
touches five places:

1. **The engine** — `packages/engines/src/<category>/`. Implement the `Tool`
   interface from `@toolbay/toolkit` and add it to the category's array.
2. **The registry** — assembled in `packages/engines/src/index.ts`.
3. **The SEO record** — `OVERRIDES` in `packages/toolkit/src/seo.ts`. Without
   one, the tool gets a generic generated page that will not rank.
4. **The agent facet** — the `agent` field on the tool, so the agents can use it.
5. **Tests** — `tests/agent.test.mjs` validates every tool's shape
   automatically. Add cases for interesting behaviour.

The catalog, the agents, the sitemap, the tool page and the structured data all
derive from the registry, so there is no list to keep in sync.

### Rules

- **No network calls in a tool.** CI fails the build if it finds one. This is
  the product's central promise, not a style preference.
- **No React, no `window`** inside an engine. Bytes in, bytes out — that is what
  lets the same code run in a tab, a worker and the desktop app.
- **Keep `agent.asks` short.** Each entry is a question a human must answer
  before anything runs. Two is usually right.
- **Error messages should be actionable.** Say what was wrong and what to try.
- **Do not overstate.** If a result is an estimate, say so in `notes`. The
  upscaler explicitly tells people it is not AI super-resolution, because it
  is not.

## Style

TypeScript strict mode, no `any`. Comments explain *why*, not *what* — if a
line needs a comment to say what it does, rename something instead. Where a
non-obvious choice was made (partial pivoting, two-pass GIF palettes, stream
copy versus re-encode), leave a note explaining the trade-off.

## Secrets

A pre-commit hook scans staged changes and refuses anything that looks like a
credential. `npm install` wires it up; `npm run hooks:install` does it by hand
if you skipped install scripts. CI runs the same scan over every tracked file
and over the whole history.

If it flags something that is genuinely safe - documentation showing the shape
of a key, for instance - mark that line `toolbay-allow-secret` rather than
loosening the patterns. The marker is greppable, so the exceptions stay
reviewable.

Never commit with `--no-verify`. A key that reaches a public repository is
scraped within minutes; rotating it is the only remedy, and deleting the line
afterwards does not remove it from the objects.

## Pull requests

Keep them focused — one tool, or one fix. Say what you changed and why, and
mention anything you could not verify. If you used an AI assistant, that is
fine; say so, and make sure you understand and have tested what it wrote.
