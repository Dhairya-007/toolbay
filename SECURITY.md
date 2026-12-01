# Security

## Reporting a vulnerability

Report privately through
[GitHub Security Advisories](https://github.com/Dhairya-007/toolbay/security/advisories/new).
Please do not open a public issue for a vulnerability.

Include what you did, what happened, and what you expected. A proof of concept
helps. You will get an acknowledgement within a few days.

## What counts as a vulnerability here

Toolbay has no server, no accounts and no user data to breach, so the usual
web application categories mostly do not apply. What does matter:

**Anything that causes a file to leave the user's device.** This is the
product's central claim. A dependency that phones home, a stray `fetch`, a
misconfigured CSP that permits an exfiltration path — all of these are treated
as the most serious class of bug in this repository, regardless of whether an
attacker is involved.

**Code execution from untrusted input.** The tools parse files from strangers:
EXIF blocks, media containers, matrices and expressions typed into a box. A
crafted input that escapes into code execution is critical.

> The expression engine in `packages/engines/src/math/expr.ts` is a hand-written
> parser rather than a wrapper around `eval` precisely because of this. It can
> only ever produce a number. It also resolves every lookup through
> `Object.prototype.hasOwnProperty` — an earlier version used `in`, which walks
> the prototype chain and let `constructor` resolve to a function object.

**Capability escalation in the desktop app.** The Tauri capability file in
`apps/desktop/src-tauri/capabilities/default.json` grants filesystem access to
the user's media directories and explicitly denies credential paths (`.ssh`,
`.aws`, `.gnupg`, `.git-credentials` and others). A path traversal that reaches
a denied location, or any route to shell or process execution, is in scope.

**Supply chain.** A dependency that is malicious, compromised, or that opens a
network connection the project does not expect.

## What is already enforced in CI

`.github/workflows/security.yml` runs on every push and weekly:

- CodeQL with the `security-and-quality` query set
- `npm audit` at high severity, and `cargo audit` for the Rust side
- A grep that **fails the build** if any tool engine contains `fetch`,
  `XMLHttpRequest`, `WebSocket` or `sendBeacon`
- A grep that fails the build if a tracking or analytics script appears

## Known and accepted limitations

These are documented rather than fixed, because fixing them would mean giving
up something more valuable.

- **The ffmpeg WebAssembly binary is fetched from a public CDN** on first use of
  a video tool. That reveals your IP to the CDN, as loading any page does. The
  desktop app bundles it and makes no such request.
- **Releases are unsigned.** Code signing needs a paid Apple certificate and a
  Windows EV certificate. macOS and Windows will warn on first launch. The
  build is reproducible from source if you would rather not trust the binary.
- **Agent planning sends request text and filenames to Anthropic** when you
  supply your own API key. It never sends file contents. Without a key, no
  network request is made at all.
- **The optional API key is held in memory only.** It is never written to
  localStorage, a cookie, or any other persistent store, so it cannot be read
  back off disk later and a refresh clears it. While the tab is open it is a
  JavaScript variable like any other, so anything that achieves script
  execution on the page could still read it — prefer a key with a low spend
  limit, as you would for anything pasted into a browser.
