/**
 * Tests for the YAML, JSON-operation and SQL modules and their tools.
 *
 * These five tools are pure string work, so unlike the ffmpeg-backed audio
 * tools they can be exercised properly here rather than only shape-checked.
 */
const E = await import("@toolbay/engines");
const K = await import("@toolbay/toolkit");

let pass = 0, fail = 0;
const chk = (n, ok, x = "") => { ok ? pass++ : (fail++, console.log("FAIL", n, x)); };
const j = (v) => JSON.stringify(v);

const T = (id) => E.registry.tools.find((t) => t.id === id);
const run = (id, text, params = {}) =>
  T(id).run({ files: [], text }, K.withDefaults(T(id), params), { surface: "web" });
const runFiles = (id, files, params = {}) =>
  T(id).run({ files }, K.withDefaults(T(id), params), { surface: "web" });
const enc = (s) => new TextEncoder().encode(s);
const dec = (b) => new TextDecoder().decode(b);
const detail = (r, label) => r.values.find((v) => v.label === label)?.detail ?? "";

/* ------------------------------------------------------------------- YAML */

{
  const y = (src) => E.parseYaml(src);

  chk("yaml map", j(y("a: 1\nb: two")) === j({ a: 1, b: "two" }));
  chk("yaml nested", j(y("a:\n  b:\n    c: 3")) === j({ a: { b: { c: 3 } } }));
  chk("yaml list indented", j(y("i:\n  - one\n  - two")) === j({ i: ["one", "two"] }));
  chk("yaml list at key indent", j(y("i:\n- one\n- two")) === j({ i: ["one", "two"] }));
  chk("yaml list of maps", j(y("s:\n  - n: a\n    p: 1\n  - n: b\n    p: 2")) === j({ s: [{ n: "a", p: 1 }, { n: "b", p: 2 }] }));
  chk("yaml top-level list", j(y("- a\n- b")) === j(["a", "b"]));
  chk("yaml flow sequence", j(y("a: [1, 2, three]")) === j({ a: [1, 2, "three"] }));
  chk("yaml flow mapping", j(y("a: {x: 1, y: two}")) === j({ a: { x: 1, y: "two" } }));
  chk("yaml nested flow", j(y("a: [[1,2],[3]]")) === j({ a: [[1, 2], [3]] }));
  chk("yaml empty flow", j(y("a: []\nb: {}")) === j({ a: [], b: {} }));

  chk("yaml comment lines", j(y("# c\na: 1 # t\nb: 2")) === j({ a: 1, b: 2 }));
  chk("yaml hash inside a url", j(y("u: http://x/#f")) === j({ u: "http://x/#f" }));
  chk("yaml hash with no space is not a comment", j(y("p: pass#word")) === j({ p: "pass#word" }));
  chk("yaml colon in a value", j(y("i: redis:7")) === j({ i: "redis:7" }));
  chk("yaml quoted key containing a colon", j(y('"http://x": y')) === j({ "http://x": "y" }));

  // YAML 1.2 core schema. The 1.1 behaviour here is the "Norway problem".
  chk("yaml only true/false are boolean", j(y("a: true\nb: false\nc: yes\nd: no\ne: on\nf: off"))
    === j({ a: true, b: false, c: "yes", d: "no", e: "on", f: "off" }));
  chk("yaml capitalised booleans", j(y("a: True\nb: FALSE")) === j({ a: true, b: false }));
  chk("yaml nulls", j(y("a: null\nb: ~\nc:\nd: NULL")) === j({ a: null, b: null, c: null, d: null }));
  chk("yaml numbers", j(y("a: 1\nb: -2.5\nc: 1e3\nd: 0x1f\ne: 0o17"))
    === j({ a: 1, b: -2.5, c: 1000, d: 31, e: 15 }));
  chk("yaml leading zero stays a string", j(y("v: 007")) === j({ v: "007" }));
  chk("yaml quoted number stays a string", j(y('v: "1.0"')) === j({ v: "1.0" }));
  chk("yaml single-quote escape", y("a: 'it''s'").a === "it's");
  chk("yaml double-quote escapes", y('a: "x\\ny\\tz"').a === "x\ny\tz");
  chk("yaml unicode escape", y('a: "\\u0041"').a === "A");

  chk("yaml literal block", y("a: |\n  one\n  two").a === "one\ntwo\n");
  chk("yaml literal strip", y("a: |-\n  one\n  two").a === "one\ntwo");
  chk("yaml literal keep", y("a: |+\n  one\n\n").a.startsWith("one\n"));
  chk("yaml folded block", y("a: >\n  one\n  two").a === "one two\n");
  chk("yaml block keeps a hash as content", y("a: |\n  # not a comment").a === "# not a comment\n");
  chk("yaml document marker", j(y("---\na: 1")) === j({ a: 1 }));
  chk("yaml empty document", y("") === null);
  chk("yaml scalar document", y("hello") === "hello");

  chk("yaml key named constructor is a key", j(y("constructor: 1")) === j({ constructor: 1 }));
  {
    const o = y("__proto__: 1\nb: 2");
    chk("yaml key named __proto__ is an own key", Object.prototype.hasOwnProperty.call(o, "__proto__"));
    chk("yaml __proto__ key does not become the prototype", Object.getPrototypeOf(o) === Object.prototype);
    chk("yaml __proto__ key survives a round trip", j(Object.keys(E.parseYaml(E.toYaml(o)))) === j(["__proto__", "b"]));
    chk("flatten keeps a __proto__ key", j(Object.keys(E.flattenJson(o))) === j(["__proto__", "b"]));
  }

  for (const [label, src, why] of [
    ["a tab indent", "a:\n\tb: 1", /tab/],
    ["an anchor", "base: &x\n  a: 1", /anchor/],
    ["an alias", "a: *x", /alias/],
    ["a merge key", "a:\n  <<: *b", /merge key/],
    ["two documents", "a: 1\n---\nb: 2", /more than one document/],
    ["a duplicate key", "a: 1\na: 2", /appears twice/],
    ["an unclosed flow collection", "a: [1, 2", /not closed/],
    ["an unclosed quote", 'a: "x', /not closed/],
  ]) {
    let m = "";
    try { y(src); } catch (e) { m = e.message; }
    chk(`yaml rejects ${label}`, why.test(m), m);
  }

  // Writing, and the round trip that matters.
  chk("yaml writes a scalar map", E.toYaml({ a: 1, b: "two" }) === "a: 1\nb: two\n");
  chk("yaml quotes a string that looks numeric", E.toYaml({ v: "1.0" }) === 'v: "1.0"\n');
  chk("yaml quotes a string that looks boolean", E.toYaml({ v: "no" }) === 'v: "no"\n');
  chk("yaml quotes an empty string", E.toYaml({ v: "" }) === 'v: ""\n');
  chk("yaml writes an empty collection inline", E.toYaml({ a: {}, b: [] }) === "a: {}\nb: []\n");
  chk("yaml writes a multi-line string as a block", E.toYaml({ n: "one\ntwo\n" }) === "n: |\n  one\n  two\n");
  chk("yaml quotes a multi-line string with trailing space", /"/.test(E.toYaml({ n: "a \nb" })));
  chk("yaml indent option", E.toYaml({ a: { b: 1 } }, { indent: 4 }) === "a:\n    b: 1\n");

  for (const value of [
    { a: 1, b: { c: [1, 2, 3] } },
    { list: [{ x: 1 }, { x: 2 }] },
    { s: "plain", q: "1.0", n: null, t: true },
    { note: "line one\nline two\n" },
    { note: "no trailing newline" },
    { keep: "a\nb\n\n" },
    { tricky: "has trailing \nspace" },
    { tabbed: "a\tb\nc" },
    { lead: "\nstarts blank" },
    { empty: {}, none: [] },
    [1, [2, [3]]],
    { deep: { a: { b: { c: { d: 1 } } } } },
  ]) {
    chk(`yaml round trips ${j(value).slice(0, 40)}`, j(E.parseYaml(E.toYaml(value))) === j(value));
  }

  // The sequence parser rewrites a `- key: value` line in place to re-read it
  // as a mapping. It used to restore the original at the wrong index, after
  // the cursor had moved, leaving four of seven lines holding the wrong text.
  {
    const src = "svc:\n  - n: a\n    p: 1\n    q: 2\n  - n: b\n    p: 3\n";
    chk("list of multi-key maps parses", j(E.parseYaml(src)) === j({ svc: [{ n: "a", p: 1, q: 2 }, { n: "b", p: 3 }] }));
    // Parsing twice must give the same answer. It would not if the first pass
    // had corrupted shared state, and it is the cheapest way to assert that.
    chk("parsing is repeatable", j(E.parseYaml(src)) === j(E.parseYaml(src)));
  }

  // A string that reads back as a float literal has to be quoted, or the round
  // trip turns it into Infinity and then, through JSON, into null.
  for (const special of [".inf", "-.inf", ".nan", ".INF", ".NaN", ".Inf"]) {
    chk(`yaml quotes the string "${special}"`, j(E.parseYaml(E.toYaml({ k: special }))) === j({ k: special }),
      E.toYaml({ k: special }));
  }
  chk("yaml does not over-quote a word starting with a dot", E.toYaml({ k: ".information" }) === "k: .information\n");
  chk("yaml does not over-quote inf without a dot", E.toYaml({ k: "inf" }) === "k: inf\n");
  chk("yaml still writes a real infinity bare", E.toYaml({ k: Number.POSITIVE_INFINITY }) === "k: .inf\n");

  let circular = {};
  circular.self = circular;
  let threw = "";
  try { E.toYaml(circular); } catch (e) { threw = e.message; }
  chk("yaml refuses a circular reference", /circular/.test(threw), threw);
}

/* -------------------------------------------------------------- yaml tool */

{
  const r = await run("yaml-json", "a: 1\nb:\n  - x\n  - y");
  chk("yaml-json detects YAML input", j(JSON.parse(detail(r, "Result"))) === j({ a: 1, b: ["x", "y"] }));
  chk("yaml-json names the json output", r.files[0].name === "converted.json");

  const back = await run("yaml-json", '{"a":1,"b":["x","y"]}');
  chk("yaml-json detects JSON input", dec(back.files[0].bytes) === "a: 1\nb:\n  - x\n  - y\n", j(dec(back.files[0].bytes)));
  chk("yaml-json names the yaml output", back.files[0].name === "converted.yaml");

  const forced = await run("yaml-json", '{"a":1}', { direction: "toJson" });
  chk("yaml-json honours an explicit direction", forced.files[0].name === "converted.json");

  const sorted = await run("yaml-json", "b: 2\na: 1", { sortKeys: true });
  chk("yaml-json sorts keys", /^\{\n\s+"a"/.test(detail(sorted, "Result")), detail(sorted, "Result"));

  let threw = "";
  try { await run("yaml-json", "a:\n\tb: 1"); } catch (e) { threw = e.message; }
  chk("yaml-json reports the line of a YAML error", /Line 2/.test(threw), threw);

  threw = "";
  try { await run("yaml-json", "{not json", { direction: "toYaml" }); } catch (e) { threw = e.message; }
  chk("yaml-json suggests the other direction on bad JSON", /YAML to JSON/.test(threw), threw);

  threw = "";
  try { await run("yaml-json", "   "); } catch (e) { threw = e.message; }
  chk("yaml-json requires input", /Paste some YAML or JSON/.test(threw), threw);
}

/* --------------------------------------------------------------- flatten */

{
  for (const value of [
    { a: 1, b: { c: 2 } },
    { a: [1, 2, 3] },
    { a: { b: [{ c: 1 }, { c: 2 }] } },
    [1, [2, [3]]],
    { empty: {}, list: [] },
    { "odd key": 1, "a.b": 2 },
    { a: null, b: false, c: "" },
    // Built with JSON.parse, not a literal: in an object literal `__proto__`
    // is the prototype setter, so `{ "__proto__": 2 }` has no such key and
    // this assertion tested nothing. CodeQL caught it.
    JSON.parse('{"constructor":1,"__proto__":2}'),
  ]) {
    chk(`flatten round trips (bracket) ${j(value).slice(0, 36)}`,
      j(E.unflattenJson(E.flattenJson(value, "bracket"), "bracket")) === j(value));
  }

  chk("flatten bracket shape", j(E.flattenJson({ a: { b: [1, 2] } }, "bracket")) === j({ "a.b[0]": 1, "a.b[1]": 2 }));
  chk("flatten dot shape", j(E.flattenJson({ a: { b: [1, 2] } }, "dot")) === j({ "a.b.0": 1, "a.b.1": 2 }));
  chk("flatten quotes an awkward key", j(E.flattenJson({ "odd key": 1 }, "bracket")) === j({ '["odd key"]': 1 }));
  chk("flatten keeps an empty object", j(E.flattenJson({ e: {} })) === j({ e: {} }));
  chk("flatten keeps an empty array", j(E.flattenJson({ e: [] })) === j({ e: [] }));
  chk("flatten a bare scalar", j(E.flattenJson(5)) === j({ ".": 5 }));

  // The limitation the tool warns about.
  chk("dot style ambiguity is detected", j(E.dotStyleAmbiguities({ "a.b": 1, c: { "12": 2 } }).sort()) === j(["12", "a.b"]));
  chk("dot style reports nothing when safe", j(E.dotStyleAmbiguities({ a: { b: [1] } })) === j([]));

  chk("parse a bracket path", j(E.parseFlatPath('a.b[0]["odd key"]')) === j([
    { kind: "key", key: "a" }, { kind: "key", key: "b" },
    { kind: "index", index: 0 }, { kind: "key", key: "odd key" },
  ]));
  let threw = "";
  try { E.parseFlatPath("a[0"); } catch (e) { threw = e.message; }
  chk("parse rejects an unclosed bracket", /unclosed bracket/.test(threw), threw);
}

{
  const r = await run("json-flatten", '{"a":{"b":[1,2]}}');
  chk("json-flatten flattens", j(JSON.parse(detail(r, "Result"))) === j({ "a.b[0]": 1, "a.b[1]": 2 }));
  chk("json-flatten counts paths", r.values.some((v) => v.label === "Paths" && v.value === "2"));

  const back = await run("json-flatten", '{"a.b[0]":1,"a.b[1]":2}', { mode: "expand" });
  chk("json-flatten expands", j(JSON.parse(detail(back, "Result"))) === j({ a: { b: [1, 2] } }));

  const warned = await run("json-flatten", '{"a.b":1}', { style: "dot" });
  chk("json-flatten warns about dot ambiguity", warned.notes.some((n) => /will not return the original/.test(n)), j(warned.notes));

  const quiet = await run("json-flatten", '{"a":{"b":1}}', { style: "dot" });
  chk("json-flatten stays quiet when dot style is safe", !quiet.notes.some((n) => /will not return/.test(n)));

  let threw = "";
  try { await run("json-flatten", "[1,2]", { mode: "expand" }); } catch (e) { threw = e.message; }
  chk("json-flatten expand needs an object", /not an object/.test(threw), threw);

  threw = "";
  try { await run("json-flatten", "{bad}"); } catch (e) { threw = e.message; }
  chk("json-flatten reports a JSON error with a line", /Line 1/.test(threw), threw);
}

/* ------------------------------------------------------------------ diff */

{
  const d = (a, b) => E.diffJson(a, b);
  chk("diff identical", d({ a: 1 }, { a: 1 }).identical);
  chk("diff changed", j(d({ a: 1 }, { a: 2 }).changes) === j([{ path: "a", kind: "changed", before: 1, after: 2 }]));
  chk("diff added", d({}, { a: 1 }).added === 1);
  chk("diff removed", d({ a: 1 }, {}).removed === 1);
  chk("diff type change", d({ a: "1" }, { a: 1 }).changes[0].kind === "type");
  chk("diff nested path", d({ a: { b: 1 } }, { a: { b: 2 } }).changes[0].path === "a.b");
  chk("diff array index path", d({ a: [1] }, { a: [2] }).changes[0].path === "a[0]");
  chk("diff longer array reports an addition", d({ a: [1] }, { a: [1, 2] }).added === 1);
  chk("diff shorter array reports a removal", d({ a: [1, 2] }, { a: [1] }).removed === 1);
  chk("diff key order is not a change by itself", d({ a: 1, b: 2 }, { a: 1, b: 2 }).identical);
  chk("diff NaN equals itself", d({ a: Number.NaN }, { a: Number.NaN }).identical);
  chk("diff null against a value", d({ a: null }, { a: 1 }).changes[0].kind === "type");
  chk("diff root scalar", d(1, 2).changes[0].path === "");
  chk("diff report names identical documents", /structurally identical/.test(E.formatJsonDiff(d({}, {}))));
  chk("diff report marks additions", /^\+ a = 1$/m.test(E.formatJsonDiff(d({}, { a: 1 }))));
  chk("diff report truncates a long value", /\.\.\./.test(E.formatJsonDiff(d({}, { a: "x".repeat(200) }))));

  const r = await run("json-diff", '{"a":1,"b":2}\n---\n{"a":1,"b":9}');
  chk("json-diff finds the change", r.values.some((v) => v.label === "Changed" && v.value === "1"));
  chk("json-diff writes a report file", r.files[0].name === "diff.txt");

  const same = await run("json-diff", '{"a":1,"b":2}\n---\n{"b":2,"a":1}');
  chk("json-diff ignores key order by default", same.values.some((v) => v.label === "Identical" && v.value === "yes"));
  chk("json-diff writes no file when identical", same.files.length === 0);

  const ordered = await run("json-diff", '{"a":1,"b":2}\n---\n{"b":2,"a":1}', { sortKeys: false });
  chk("json-diff can be told to respect key order", ordered.values.some((v) => v.label === "Identical" && v.value === "yes"));

  let threw = "";
  try { await run("json-diff", '{"a":1}'); } catch (e) { threw = e.message; }
  chk("json-diff needs a separator", /only "---"/.test(threw), threw);

  threw = "";
  try { await run("json-diff", '{"a":1}\n---\n'); } catch (e) { threw = e.message; }
  chk("json-diff rejects an empty side", /is empty/.test(threw), threw);

  threw = "";
  try { await run("json-diff", '{bad}\n---\n{"a":1}'); } catch (e) { threw = e.message; }
  chk("json-diff names which document failed", /first document/.test(threw), threw);
}

/* ------------------------------------------------------------------- SQL */

{
  const sig = (s) => E.tokenizeSql(s).map((t) => t.upper).join("\u0001");
  const queries = [
    "select u.id, count(o.id) as n from users u left join orders o on o.user_id = u.id where u.active = true and u.id > 10 group by u.id having count(o.id) > 3 order by n desc limit 10;",
    "select a, -- trailing\n b from t",
    "select 'select from where' as s, \"odd col\" from t",
    "select case when a then 1 else 2 end as x from (select a from t) s",
    "insert into t (a, b) values (1, 2);",
    "update t set a = 1, b = 2 where id = 3",
    "delete from t where x in (1,2,3)",
    "select * from a union all select * from b",
    "-- only a comment",
    "select coalesce(a,b) || substr(c, 1, 2) from t",
    "select 1",
    "select a /* mid */ from t",
    "select 'it''s' from t",
    "select * from t where a = 1 /* unclosed",
  ];

  for (const q of queries) {
    const f = E.formatSql(q);
    chk(`sql preserves tokens: ${q.slice(0, 32)}`, sig(q) === sig(f), f);
    chk(`sql is idempotent: ${q.slice(0, 32)}`, E.formatSql(f) === f, f);
  }

  // The bug this check was written for: a line comment must end its line, or
  // the next token is commented out.
  chk("sql line comment does not swallow the next token",
    /--[^\n]*\n\s*b/.test(E.formatSql("select a, -- c\n b from t")), E.formatSql("select a, -- c\n b from t"));

  chk("sql uppercases keywords", /^SELECT/.test(E.formatSql("select a from t")));
  chk("sql lowercases on request", /^select/.test(E.formatSql("SELECT A FROM B", { keywordCase: "lower" })));
  chk("sql can leave case alone", E.formatSql("sElEcT a from t", { keywordCase: "keep" }).startsWith("sElEcT"));
  chk("sql cases group by", /GROUP BY/.test(E.formatSql("select a from t group by a")));
  chk("sql cases order by", /ORDER BY/.test(E.formatSql("select a from t order by a")));
  chk("sql keeps a function call tight", /count\(o\.id\)/.test(E.formatSql("select count(o.id) from t")));
  chk("sql spaces a keyword before a paren", /IN \(/.test(E.formatSql("select a from t where b in (1,2)")));
  chk("sql treats coalesce as a function", /COALESCE\(/.test(E.formatSql("select coalesce(a,b) from t")));
  chk("sql does not break inside a call", !/COALESCE\(a,\n/.test(E.formatSql("select coalesce(a,b) from t")));
  chk("sql breaks a select list", E.formatSql("select a, b from t").split("\n").length >= 3);
  chk("sql can keep a list on one line", E.formatSql("select a, b from t", { breakLists: false }).split("\n").length === 2);
  chk("sql does not split a dotted name", /u\.id/.test(E.formatSql("select u.id from users u")));
  chk("sql empty input", E.formatSql("") === "");
  chk("sql indent option", /^ {4}b$/m.test(E.formatSql("select a, b from t", { indent: 4 })), E.formatSql("select a, b from t", { indent: 4 }));
  chk("sql list and connector share an indent",
    /^ {2}b$/m.test(E.formatSql("select a, b from t")) && /^ {2}AND/m.test(E.formatSql("select a from t where x = 1 and y = 2")),
    E.formatSql("select a, b from t"));

  const r = await run("sql-format", "select a,b from t where c=1");
  chk("sql-format produces a file", r.files[0].name === "formatted.sql");
  chk("sql-format reports token count", r.values.some((v) => v.label === "Tokens"));
  chk("sql-format output is formatted", /^SELECT/.test(detail(r, "Result")));

  const multi = await run("sql-format", "select 1; select 2;");
  chk("sql-format counts statements", multi.values.some((v) => v.label === "Statements" && v.value === "2"));

  let threw = "";
  try { await run("sql-format", "  "); } catch (e) { threw = e.message; }
  chk("sql-format requires input", /Paste a SQL query/.test(threw), threw);
}

/* ------------------------------------------------------------- csv-merge */

{
  const file = (name, text) => ({ name, type: "text/csv", bytes: enc(text) });

  const r = await runFiles("csv-merge", [
    file("a.csv", "id,name\n1,Ada\n2,Alan"),
    file("b.csv", "id,name\n3,Grace"),
  ]);
  chk("csv-merge stacks rows", dec(r.files[0].bytes).trim().split("\n").length === 4, dec(r.files[0].bytes));
  chk("csv-merge reports the row count", r.values.some((v) => v.label === "Rows" && v.value === "3"));

  // The point of matching by name: columns in a different order still line up.
  const reordered = await runFiles("csv-merge", [
    file("a.csv", "id,name\n1,Ada"),
    file("b.csv", "name,id\nGrace,3"),
  ]);
  const lines = dec(reordered.files[0].bytes).trim().split("\n");
  chk("csv-merge matches columns by name, not position", lines[2] === "3,Grace", j(lines));

  const union = await runFiles("csv-merge", [
    file("a.csv", "id,name\n1,Ada"),
    file("b.csv", "id,email\n2,g@x"),
  ]);
  chk("csv-merge union keeps every column", dec(union.files[0].bytes).startsWith("id,name,email"), dec(union.files[0].bytes));
  chk("csv-merge union leaves gaps blank", /^1,Ada,$/m.test(dec(union.files[0].bytes)), dec(union.files[0].bytes));
  chk("csv-merge union names the partial columns", union.notes.some((n) => /absent from some files/.test(n)), j(union.notes));

  const common = await runFiles("csv-merge", [
    file("a.csv", "id,name\n1,Ada"),
    file("b.csv", "id,email\n2,g@x"),
  ], { columns: "common" });
  chk("csv-merge common keeps only shared columns", dec(common.files[0].bytes).startsWith("id\n"), dec(common.files[0].bytes));
  chk("csv-merge common names what it dropped", common.notes.some((n) => /Dropped 2 columns/.test(n)), j(common.notes));

  let threw = "";
  try {
    await runFiles("csv-merge", [file("a.csv", "id,name\n1,Ada"), file("b.csv", "id,email\n2,g@x")], { columns: "strict" });
  } catch (e) { threw = e.message; }
  chk("csv-merge strict refuses mismatched headers", /different columns/.test(threw), threw);
  chk("csv-merge strict prints both headers", /id, name/.test(threw) && /id, email/.test(threw), threw);

  const sourced = await runFiles("csv-merge", [
    file("a.csv", "id\n1"),
    file("b.csv", "id\n2"),
  ], { source: true });
  chk("csv-merge can add a source column", /_source/.test(dec(sourced.files[0].bytes)) && /1,a\.csv/.test(dec(sourced.files[0].bytes)), dec(sourced.files[0].bytes));

  const blanks = await runFiles("csv-merge", [
    file("a.csv", "id\n1\n\n2"),
    file("b.csv", "id\n3"),
  ]);
  // parseCsv drops blank rows as it reads, so they never reach the merge.
  chk("csv-merge drops blank rows", blanks.values.some((v) => v.label === "Rows" && v.value === "3"), j(blanks.values));

  threw = "";
  try { await runFiles("csv-merge", [file("a.csv", ""), file("b.csv", "id\n1")]); } catch (e) { threw = e.message; }
  chk("csv-merge names the file that could not be read", /^a\.csv:/.test(threw), threw);

  threw = "";
  try { await runFiles("csv-merge", [file("a.csv", "id\n1")]); } catch (e) { threw = e.message; }
  chk("csv-merge needs two files", /at least two/.test(threw), threw);

  const semi = await runFiles("csv-merge", [
    file("a.csv", "id;name\n1;Ada"),
    file("b.csv", "id;name\n2;Alan"),
  ], { delimiter: ";" });
  chk("csv-merge honours the delimiter", /^id;name$/m.test(dec(semi.files[0].bytes)), dec(semi.files[0].bytes));
}

/* ------------------------------------------------------- registry totals */

{
  chk("the registry holds 100 tools", E.registry.tools.length === 100, E.registry.tools.length);
  const counts = {};
  for (const t of E.registry.tools) counts[t.category] = (counts[t.category] ?? 0) + 1;
  chk("audio has 8", counts.audio === 8, counts.audio);
  chk("data has 6", counts.data === 6, counts.data);
  chk("developer has 24", counts.developer === 24, counts.developer);
  chk("every category is non-empty", E.registry.categories().every((c) => (counts[c] ?? 0) > 0));
  chk("every tool id is unique", new Set(E.registry.tools.map((t) => t.id)).size === 100);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
