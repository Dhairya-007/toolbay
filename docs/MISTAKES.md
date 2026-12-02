# Mistakes log

Every real defect introduced in this repository, what caused it, and what
stops it coming back. Entries are only removed if the lesson stops applying.

This exists because the same classes of error recur. A bug that is written
down once and reread costs ten seconds; the same bug found again in review
costs an hour, and found in production costs more than that.

**Read this before writing code here.** Most entries have a guard — a test, a
CI step or a convention. Where a guard exists, it is named. Where one does
not, the entry says so, which is itself useful information.

---

## Silent correctness bugs

These are the dangerous ones: the code ran, returned plausible output, and
was wrong.

### `in` walks the prototype chain

`"constructor" in {}` is `true`. The expression evaluator used `in` to look up
variables, constants and functions, so `constructor` resolved to a function
object and `toString(1)` passed the unknown-function guard.

**Fix:** every lookup against a user-supplied or literal object goes through
`Object.prototype.hasOwnProperty.call`.
**Guard:** `tests/expr.test.mjs` probes `constructor`, `toString`, `valueOf`,
`hasOwnProperty` and `__proto__` as both variables and functions.

### `Object.assign` cannot write a `__proto__` key

The YAML mapping builder accumulated into `Object.create(null)` - correct, so
that a key named `constructor` stays a key - and then copied it out with
`Object.assign({}, out)` to hand back an ordinary object.

`Object.assign` *assigns*, and assigning to `__proto__` invokes the inherited
setter: it replaces the target's prototype instead of creating a property. So a
YAML document with a `__proto__` key silently lost it, and `{...out}` would
have done the same.

**Fix:** copy with `Object.defineProperty`, which defines rather than assigns.
**Guard:** `tests/formats.test.mjs` asserts `__proto__: 1` survives as an own
key and that the object's prototype is untouched.
**Lesson:** this is the prototype-chain family from the other direction. The
entries above are about *reading* an inherited key by accident; this is about
being unable to *write* a real one. Reaching for a null prototype solves the
first and does nothing for the second, because the problem moves to whatever
copies the object out.

### A vacuous test hid the bug it was written for

A fixture for the flatten round trip was written as an object literal:

    { "constructor": 1, "__proto__": 2 }

In an object literal `__proto__` is the prototype setter, not a key. That
object has no `__proto__` property - `Object.keys` returns `["constructor"]` -
so the assertion passed while testing nothing.

It was hiding a real defect. `flattenJson` wrote `out[path] = value` and
`unflattenJson` wrote `node[step.key] = value`; both assign, so both lost a
`__proto__` key, as did the key-sorting helpers in two tools. Building the
fixture with `JSON.parse`, which does create a real own key, failed four
assertions immediately.

**Fix:** one exported `setJsonKey` using `defineProperty`, used everywhere an
object is keyed by document content.
**Guard:** `tests/formats.test.mjs` asserts the key survives the parser, the
writer, flatten, and all four tools end to end - not just the module.
**Lesson:** CodeQL found this, not the test suite, via "Values of type number
cannot be used as prototypes". A test that cannot fail is indistinguishable
from a test that passes, which is the same lesson as the `check-exports` entry
above - and this is the third appearance of the prototype family in this file.
Fixing one call site never helps; the next object built by assignment has it
again.

### Measured a ReDoS alert and this time it was real

CodeQL flagged the YAML number pattern `\d+\.?\d*` as a polynomial ReDoS: two
variable-length digit runs either side of an optional dot, so a long all-digit
string that fails to match makes the engine try every split.

Measured, as the `fromMorse` entry below says to: 6.0ms at 2,000 characters,
90.9ms at 8,000, 367.4ms at 16,000. Four times the work for twice the input.

**Fix:** require the dot inside the optional group - `\d+(?:\.\d*)?` - which
removes the ambiguity. Identical answers on seventeen probes, flat at 0.1ms at
every size.
**Lesson:** the `fromMorse` finding measured linear and was rewritten only for
clarity. This one measured quadratic. The alert text was the same in both
cases, and measuring is the only thing that distinguished them - which is the
argument for measuring rather than either fixing on faith or dismissing on
instinct.

### A formatter that commented out code

The SQL formatter emitted a `--` comment and then continued the same line, so

    select a, -- trailing
     b from t

formatted to `-- trailing b` and `b` became part of the comment. The query
still ran. It returned one fewer column.

A formatter has exactly one invariant - it may move whitespace and nothing
else - and this broke it in the most damaging way available, silently and in
output someone would paste straight into a database client.

**Fix:** a `--` comment always ends its line. Fixing that exposed a second
bug: the continuation resumed at column zero, because indentation was applied
when a line was *started* rather than when its first token landed. It is now
applied lazily.
**Guard:** `tests/formats.test.mjs` re-tokenizes the formatter's output for
fourteen queries and asserts the tokens match the input, ignoring keyword case.
The tool does the same check at runtime and refuses to return output that fails
it.
**Lesson:** where a transformation has an invariant that can be checked
cheaply, check it at runtime and not only in the tests. The test suite covers
the queries someone thought of; the runtime check covers the rest.

### The rank of an augmented matrix is not the rank of the matrix

`inverse()` built `[A | I]`, reduced it, and compared the total rank to `n`.
For a singular `A` the elimination happily takes a pivot from the identity
block and reports full rank, so `inverse([[1,2],[2,4]])` returned nonsense
instead of refusing.

**Fix:** count pivots in the left block only.
**Guard:** `tests/matrix-units.test.mjs` asserts five singular shapes are
rejected and four invertible ones round-trip to the identity.

### Reed-Solomon generator polynomial built in the wrong order

The QR generator polynomial was accumulated ascending (constant term first)
while the division indexed `gen[i + 1]` assuming descending. It produced
parity that looked like parity. Every code generated would have failed to
scan, and nothing short of pointing a phone at one would have revealed it.

**Fix:** build descending; the comment in `qr.ts` explains why.
**Guard:** `tests/qr.test.mjs` checks the RS syndromes are zero — a codeword
evaluated at `alpha^0..alpha^(ec-1)` must vanish. Structural checks alone
would not have caught this.

### Off-by-one in a magic-byte check

`sniffMime` guarded a 12-byte read with `b.length > 12`, so a file that was
*exactly* twelve bytes — a minimal MP4 `ftyp` header — fell through and was
misidentified.

**Fix:** `>= 12`. When reading `n` bytes, the guard is `>= n`.

### An inherited key passed a truthiness guard

`extract()` looked its pattern up with `PATTERNS[kind]` and guarded with
`if (!re)`. `PATTERNS["constructor"]` resolves up the prototype chain to a
function, which is truthy, so the guard passed and the caller got an empty
array instead of "unknown extraction type".

This is the `in`-walks-the-prototype-chain bug above, wearing a different
hat - the lesson had been written down and still did not transfer, because
the first instance used `in` and this one used truthiness. The shared rule is
narrower than either: **any** lookup on an object keyed by caller-supplied
input goes through `hasOwnProperty`.

**Guard:** `tests/ciphers.test.mjs` runs the same five probes the expression
evaluator does.

### Phrase matching that required contiguity

Tool selection matched agent verbs as contiguous substrings, so the verb
`remove gps` never matched "remove **the** gps data". Worse, scoring counted
generic words from tool names, so "remove the gps **data**" selected the Data
URI encoder over the metadata remover.

**Fix:** match all words of a phrase, order-independent, plus a stopword list
so common nouns in tool names carry no weight.
**Guard:** `tests/agent.test.mjs` asserts specific requests route to specific
tools.

---

## Things that fail silently at runtime

### A guard reported success having checked nothing

`check-exports` built its root from `new URL("..", import.meta.url).pathname`.
A file URL percent-encodes its path, so in a checkout under a directory whose
name contains a space the root came back as `open%20source/toolbay` - a
directory that does not exist. The barrel read was wrapped in
`catch { continue }`, commented "no barrel, nothing to collide", so all three
packages were skipped and the script printed

    check-exports: no duplicate star-exports.

and exited 0. The guard against the entry below - the one that costs the most
to find per character of cause - could silently stop guarding, and its output
was indistinguishable from a real pass. CI never saw it, because the runner's
workspace path has no space in it.

Proved by appending a second `toHex` to `text/lines.ts`: the check passed from
a path containing a space and failed correctly from a space-free copy of the
same code.

`check-ascii` and `check-counts` had the same root bug and crashed with ENOENT
instead, which is the safe way to fail.

**Fix:** `fileURLToPath`, which is the documented way to turn a file URL into a
path and decodes the escapes. `.pathname` is a URL component and only a
filesystem path by coincidence. A missing barrel is now tested with
`existsSync`, the only condition that legitimately means "nothing here"; any
other read failure is reported.
**Guard:** `tests/guards.test.mjs` runs the real scripts from a temporary
directory whose path contains a space, and statically scans every tracked file
for a path derived from `import.meta.url` via `.pathname`.
**Lesson:** the scripts now print what they examined -
`no duplicate star-exports (425 names across 49 files)` - and refuse to report
success at zero. "Nothing found" and "nothing looked for" print identically
otherwise, and only one of them is good news. A guard that cannot fail is worse
than no guard, because the green line claims the check happened.

### Strip-only type removal cannot transform, only erase

A class written with constructor parameter properties typechecked, built, and
then crashed every test file that imported it:

    SyntaxError [ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX]:
    TypeScript parameter property is not supported in strip-only mode

Packages here are run by bare `node --experimental-strip-types`, which deletes
type annotations and does nothing else. Parameter properties, enums, namespaces
and import-equals all need code generated, so they are valid TypeScript that
this project cannot run. `CLAUDE.md` noted the `.ts`-extension consequence of
source-only packages but not this one.

**Guard:** `erasableSyntaxOnly` in `tsconfig.base.json`. `tsc` now reports
TS1294 on the offending line instead of the failure arriving as a crashed test.

### A duplicate star-export resolves to `undefined`

`color.ts` and `hash.ts` both exported `toHex`. Re-exporting both through the
package barrel makes the name ambiguous, and an ambiguous star-export is
`undefined` rather than an error. `E.toHex is not a function`, at the call
site, far from the cause.

**Fix:** renamed to `colorToHex`. Later the same thing nearly happened with
`luminance`, resolved by renaming the image one to `luma` — which is the
correct term for it anyway.
**Guard:** `npm run check:exports` fails on any duplicate exported name.

### SDK error classes were named exports, not properties

`Anthropic.AuthenticationError` is `undefined`. Every `instanceof` in the
error handler would have thrown `TypeError`, masking the real failure.

**Fix:** import the classes by name.
**Lesson:** never assume a library hangs its errors off the default export.
Check the actual export shape.

### A lost WebGL context was permanent

`webglcontextlost` was handled; `webglcontextrestored` was not. The first
time the browser reclaimed the context, the scene was gone for good. Changing
`color-scheme` triggers exactly that on some drivers, so flipping the theme
appeared to "break the 3D".

**Fix:** a generation counter rebuilds every GPU object on restore.
**Lesson:** `preventDefault` on context loss is a promise to rebuild. If you
make it, keep it.

---

## Build and configuration

### The CI workflows never ran. Not once.

Every workflow triggered on `branches: [main]`. The default branch is
`master`. The API reported **0 runs in total** across the repository's whole
history, and only one of three workflows was even registered.

Everything "verified" before that point had been verified locally only.

**Fix:** `branches: [master, main]`.
**Lesson:** after adding a workflow, confirm a run actually appears. A badge
proves nothing — a workflow that never triggers shows no badge at all, which
reads the same as "no problems".

### Config and Cargo features disagreed, so the app could not build

`tauri.conf.json` enabled `assetProtocol`, but the `tauri` crate was declared
with no features. Tauri's build script refuses to continue when the config
allowlist and the crate features disagree. The desktop app had never
compiled, and nobody noticed because CI was dead and there is no Rust
toolchain on the development machine.

**Guard:** the `Rust check` CI job — which only started working once the
branch-name bug above was fixed. The two defects hid each other.

### Full-width Unicode digits in a shader

`2.７` and `0.６` reached a GLSL source string. GLSL would have failed to
compile, the shader would silently fall back, and the page would have shown
the gradient placeholder with no visible error.

**Guard:** `npm run check:ascii` rejects non-ASCII in shader sources.
**Lesson:** when generated text lands in a language with no tolerance for it,
check the bytes rather than trusting that it looks right.

### Counted something that could never happen

The CSV merger counted blank rows as it merged, and promised in its notes to
report "skipped N blank rows". `parseCsv` already drops blank rows as it reads,
so the counter was always zero and the note never appeared.

Harmless in effect, and worth an entry anyway: the code read as though it
handled a case it never saw, so the next person to touch it would have
preserved a branch that does nothing. Dead code that claims to do something is
worse than no code.

**Lesson:** before writing a filter, check whether the thing it filters can
reach it. Found by a test asserting the note was present, which is the only
reason it surfaced at all.

### A regex backreference inside a character class

`[\s\1]` is not a backreference — it is whitespace, or the character `\x01`.
It silently broke Markdown horizontal rules.
**Fix:** repeat the group: `(?:\s*\1){2,}`.

### A new category existed but rendered nowhere

`Registry.categories()` filtered against a hardcoded order array. Adding
`audio`, `document` and `developer` to the `Category` type was not enough —
they were absent from that array, so their tools existed in the registry and
appeared on no page.

**Lesson:** an allowlist that silently drops unknown values is a trap. The
comment there now says a new category must be added.

---

## Claims that stopped being true

The project's whole pitch is a set of checkable claims. A claim that drifts
out of date is worse than one never made.

### Secrets were written to disk

The agent API key was kept in `localStorage`, which writes someone else's
credential to their disk where any script on the origin can read it back. For
a project whose central claim is that nothing of yours is reachable, this was
the wrong trade.

**Fix:** a module-level variable, cleared by a refresh.
**Guard:** `check-secrets.mjs` fails if anything but the theme preference
writes to persistent storage, or if the agent package touches `localStorage`.

### The privacy page contradicted the code — twice

First it described the key as stored in `localStorage` after that stopped
being true. Then, while fixing that, it was changed to claim "no
localStorage" at all — which was *also* false, because the theme preference
uses it.

**Lesson:** when a claim changes, grep for every place that states it. A
privacy page is not marketing copy; it is a specification, and an inaccurate
one is a lie regardless of intent.

### "It cannot merge or split existing PDFs" - until it could

`document/pdf.ts` wrote PDFs and could not read them, and three places said so:
the module comment ("deliberately out of scope"), a note shown under the Images
to PDF tool, and an FAQ on its page answering "Can it merge or split existing
PDFs?" with "No."

Adding a reader made all three false in one commit. The FAQ was the one that
mattered, because a reader would have believed it and gone elsewhere.

**Lesson:** this is the third time a claim has drifted - after the privacy page
described a `localStorage` key that no longer existed, and then claimed no
`localStorage` at all while the theme preference used it. The rule that keeps
working is the one from those entries: when a capability changes, grep for every
sentence that describes the old behaviour before writing the new one. Three
matches here, and the one in the user-visible FAQ was the least obvious.

### A fabricated number in the README

The README said 1031 assertions. The real figure was 931. Nobody would have
checked, which is exactly why it matters: a number that is wrong where it can
be verified undermines every number that cannot.

**Guard:** `npm run check:counts` recomputes every count the documentation
states and fails on a mismatch.

---

## Performance

### A namespace import cannot be tree-shaken

`import * as Lucide from "lucide-react"` with a computed key pulled the
entire 780 KB icon library into the bundle. A bundler cannot know which
members a dynamic lookup will use, so it keeps all of them.

**Fix:** an explicit map. The later redesign removed icons entirely.
**Guard:** the budget table in `.claude/agents/perf-budget.md`.

### A destructive clear in a handler that could run while paused

The theme-change handler called `gl.clear()`, wiping the accumulated trail
buffer. If the hero happened to be scrolled off-screen the render loop is
paused, so nothing ever redrew it.

**Lesson:** a handler that runs outside the render loop must not destroy
state the render loop is responsible for restoring.

---

## SEO

### Duplicate links diluted the homepage

The marquee needs its content twice to loop seamlessly. Both copies were
links, giving the homepage 54 `<a>` elements pointing at 27 URLs.

**Fix:** only the first copy carries links; the second is decorative and
`aria-hidden`.

### Prerendering is load-bearing and fails quietly

If the prerender step degrades to an empty SPA shell, every tool page stops
ranking and **nothing else in the build fails**.

**Guard:** CI asserts each tool page contains a title, canonical link,
JSON-LD and more than 1,500 characters of rendered text.

---

## Findings worth keeping even when they are not bugs

### A ReDoS alert that measured linear

CodeQL flagged `\s*\/\s*|\s{3,}` in `fromMorse` as a polynomial ReDoS: two
branches that can match the same run of whitespace. Measured, it does not blow
up - a million spaces split in 2.2 ms, because the second branch consumes the
run the first one backtracks over, so the cost stays linear.

It was rewritten anyway, to a single unambiguous quantifier.

**Lesson:** the choice on a scanner finding is fix or dismiss, and dismissals
compound - a few of them and nobody reads the alerts any more. Where the fix
is small and leaves the code clearer, take it, and say in the commit message
that the original was measured and was not exploitable. Claiming to have fixed
a denial of service that never existed is its own kind of inaccuracy.

---

## Process

### Merged a pull request with a check still pending

The wait loop polled a fixed number of times and then merged if nothing had
*failed yet*. "Not failed" is not "passed".

**Fix:** `scripts/ship-pr.sh` refuses to merge unless every check has
finished and passed.

### A test passed on the right exit code for the wrong reason

A fixture for the guard tests wrote a barrel containing
`export * from "./hash"` - without the `.ts` extension this project uses. The
script reported two missing files and exited 1, and the assertion
"check-exports finds a collision" passed on that exit code, while nothing about
a collision had happened. It only surfaced because a second assertion checked
the output actually named `toHex`.

**Lesson:** an exit code cannot distinguish a right answer from a wrong one
that happens to fail the same way. Where a test asserts that something was
rejected, assert on *why* - the message, the named symbol - not only that it
was.

### A static scan matched itself

The scan added to catch `import.meta.url).pathname` anywhere in the repository
flagged the test file that contains it, because the pattern is written there as
a string in order to be searched for.

Excluded by path with a comment, rather than by obfuscating the pattern - a
check nobody can read is its own problem. The scan also asserts it found more
than fifty files to look at, since a scan that silently matches nothing is the
failure being guarded against two entries above.

### Wrote a count by measuring it, and it was still wrong

The assertion total was measured, written into the README and CLAUDE.md, and
was wrong within the hour - the measurement summed the "N passed" lines, and
one test file reported only failures, so its 77 assertions were invisible. The
real figure was 1,639, not 1,562.

**Lesson:** measuring is not verifying. The measurement had a blind spot and
nothing would have revealed it except a second tool computing the same number
a different way. `check:counts` now does, and this is the first thing it found.

### Appended to a file by slicing its end, and truncated it

A block of SEO records was added with `text[:-2] + block + "};"`, on the
assumption that the file ended with the closing brace of the object being
extended. It did not - several exported functions followed it, and they were
silently deleted. The typecheck caught it, as `Unterminated template literal`
300 lines away from the actual damage.

**Lesson:** never anchor an edit to the end of a file. Anchor it to the text
being changed - a unique nearby string - so the edit fails loudly when the
assumption is wrong instead of destroying what came after.

### Merged with squash and lost the commit history

The first PR shipped under the new many-small-commits approach was merged with
`--squash`, collapsing 24 reviewable commits into one on `master`. The commits
survive on the PR page and nowhere else.

**Fix:** `ship-pr.sh` uses `--merge`.

### Asserted work was done without being able to see it

Several rounds of UI work were described as finished when they had never been
rendered — there is no browser in the development environment.

**Lesson:** state plainly what was verified and how. "Typechecks and builds"
is not "looks right", and conflating them wastes the reviewer's time.
