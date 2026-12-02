/**
 * Tests for the PDF reader and writer.
 *
 * Fixtures are built here rather than committed as binaries, so each test says
 * in code exactly which structure it is exercising - a classic cross-reference
 * table, an xref stream with PNG prediction, objects packed into an object
 * stream, an incremental update, a damaged table. A committed PDF would hide
 * all of that behind a file name.
 *
 * The round trips matter most. A PDF that parses but writes a document no
 * reader opens is the failure mode to be afraid of here, in the same way the
 * QR generator could emit parity that looked like parity.
 */
const E = await import("@toolbay/engines");
const K = await import("@toolbay/toolkit");

let pass = 0, fail = 0;
const chk = (n, ok, x = "") => { ok ? pass++ : (fail++, console.log("FAIL", n, x)); };
const enc = (s) => new TextEncoder().encode(s);
const latin1 = (b) => new TextDecoder("latin1").decode(b);

/* ----------------------------------------------------------- fixture builders */

/** Assembles numbered objects into a PDF with a classic cross-reference table. */
function classic(objs, { root = 1, extraTrailer = "" } = {}) {
  let out = "%PDF-1.4\n";
  const offsets = [];
  for (let i = 1; i < objs.length; i++) {
    if (objs[i] === undefined) continue;
    offsets[i] = out.length;
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objs.length; i++) {
    out += offsets[i] === undefined
      ? "0000000000 65535 f \n"
      : `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objs.length} /Root ${root} 0 R${extraTrailer} >>\nstartxref\n${xref}\n%%EOF\n`;
  return enc(out);
}

/** A document of `n` pages; the media box is inherited from /Pages by default. */
function pages(n, { rotate = null, perPageBox = false, resources = true } = {}) {
  const objs = [];
  const kids = [];
  for (let i = 0; i < n; i++) kids.push(`${3 + i * 2} 0 R`);
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] =
    `<< /Type /Pages /Count ${n} /Kids [${kids.join(" ")}]` +
    (perPageBox ? "" : " /MediaBox [0 0 200 400]") +
    (resources ? " /Resources << /ProcSet [/PDF /Text] >>" : "") +
    " >>";
  for (let i = 0; i < n; i++) {
    const pid = 3 + i * 2, cid = pid + 1;
    const body = `BT /F1 12 Tf 10 20 Td (marker-${i + 1}) Tj ET\n`;
    objs[pid] =
      `<< /Type /Page /Parent 2 0 R /Contents ${cid} 0 R` +
      (rotate !== null ? ` /Rotate ${rotate}` : "") +
      (perPageBox ? ` /MediaBox [0 0 ${300 + i} 500]` : "") +
      " >>";
    objs[cid] = `<< /Length ${body.length} >>\nstream\n${body}endstream`;
  }
  return objs;
}

async function deflate(bytes) {
  const cs = new CompressionStream("deflate");
  const w = cs.writable.getWriter();
  void w.write(bytes);
  void w.close();
  const chunks = [];
  let total = 0;
  const r = cs.readable.getReader();
  while (true) {
    const { done, value } = await r.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/** PNG "up" prediction, which is what real xref streams use. */
function applyUpPredictor(rows, rowLen) {
  const n = rows.length / rowLen;
  const out = new Uint8Array(n * (rowLen + 1));
  let prev = new Uint8Array(rowLen);
  for (let r = 0; r < n; r++) {
    out[r * (rowLen + 1)] = 2; // filter type: Up
    for (let i = 0; i < rowLen; i++) {
      out[r * (rowLen + 1) + 1 + i] = (rows[r * rowLen + i] - prev[i]) & 0xff;
    }
    prev = rows.subarray(r * rowLen, (r + 1) * rowLen);
  }
  return out;
}

/**
 * A PDF whose table is an xref stream, optionally Flate-compressed and
 * PNG-predicted, and optionally with the catalogue and page tree packed into
 * an object stream.
 */
async function modern({ compress = true, predict = true, objstm = false } = {}) {
  const pageCount = 2;
  const parts = [];
  let out = "%PDF-1.5\n";
  const offsets = new Map();
  const inObjStm = new Map();

  const put = (num, body) => {
    offsets.set(num, out.length);
    out += `${num} 0 obj\n${body}\nendobj\n`;
  };

  const catalog = "<< /Type /Catalog /Pages 2 0 R >>";
  const pagesDict =
    `<< /Type /Pages /Count ${pageCount} /Kids [3 0 R 5 0 R] /MediaBox [0 0 210 420] >>`;

  if (!objstm) {
    put(1, catalog);
    put(2, pagesDict);
  }

  for (let i = 0; i < pageCount; i++) {
    const pid = 3 + i * 2, cid = pid + 1;
    const body = `BT /F1 12 Tf 10 20 Td (modern-${i + 1}) Tj ET\n`;
    put(pid, `<< /Type /Page /Parent 2 0 R /Contents ${cid} 0 R >>`);
    put(cid, `<< /Length ${body.length} >>\nstream\n${body}endstream`);
  }

  if (objstm) {
    // Streams cannot live in an object stream, so only the two dictionaries do.
    const header = "1 0 2 " + String(catalog.length + 1) + " ";
    const payload = `${catalog} ${pagesDict}`;
    const data = enc(header + payload);
    const body = compress ? await deflate(data) : data;
    inObjStm.set(1, 7);
    inObjStm.set(2, 7);
    offsets.set(7, out.length);
    out +=
      `7 0 obj\n<< /Type /ObjStm /N 2 /First ${header.length} /Length ${body.length}` +
      (compress ? " /Filter /FlateDecode" : "") +
      " >>\nstream\n";
    parts.push(enc(out));
    parts.push(body);
    out = "\nendstream\nendobj\n";
  }

  const xrefNum = 8;
  const size = xrefNum + 1;

  // Three fields: type, then offset or stream number, then generation or index.
  const W = [1, 4, 2];
  const rowLen = W[0] + W[1] + W[2];
  const rows = new Uint8Array(size * rowLen);
  const writeRow = (num, type, second, third) => {
    let at = num * rowLen;
    rows[at++] = type;
    for (let i = W[1] - 1; i >= 0; i--) rows[at + i] = (second >> (8 * (W[1] - 1 - i))) & 0xff;
    at += W[1];
    for (let i = W[2] - 1; i >= 0; i--) rows[at + i] = (third >> (8 * (W[2] - 1 - i))) & 0xff;
  };

  writeRow(0, 0, 0, 0xffff);
  for (let num = 1; num < size; num++) {
    if (inObjStm.has(num)) writeRow(num, 2, inObjStm.get(num), num - 1);
    else if (offsets.has(num)) writeRow(num, 1, offsets.get(num), 0);
    else writeRow(num, 0, 0, 0);
  }

  // The xref stream's own offset is only known once everything before it is
  // laid out, so its row is written last.
  const before = parts.reduce((a, p) => a + p.length, 0) + out.length;
  writeRow(xrefNum, 1, before, 0);

  let table = predict ? applyUpPredictor(rows, rowLen) : rows;
  if (compress) table = await deflate(table);

  out +=
    `${xrefNum} 0 obj\n<< /Type /XRef /Size ${size} /W [${W.join(" ")}] /Root 1 0 R ` +
    `/Length ${table.length}` +
    (compress ? " /Filter /FlateDecode" : "") +
    (predict ? ` /DecodeParms << /Predictor 12 /Columns ${rowLen} >>` : "") +
    " >>\nstream\n";
  parts.push(enc(out));
  parts.push(table);
  parts.push(enc(`\nendstream\nendobj\nstartxref\n${before}\n%%EOF\n`));

  const total = parts.reduce((a, p) => a + p.length, 0);
  const file = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { file.set(p, at); at += p.length; }
  return file;
}

const run = (tool, files, params = {}) =>
  tool.run({ files }, K.withDefaults(tool, params), { surface: "web" });

const asFile = (bytes, name = "in.pdf") => ({ name, type: "application/pdf", bytes });

/* ------------------------------------------------------------------- lexing */

{
  const L = E.Lexer;
  const parse = (s) => new L(enc(s)).parse();

  chk("lex integer", parse("42") === 42);
  chk("lex negative", parse("-7") === -7);
  chk("lex real", Math.abs(parse("3.5") - 3.5) < 1e-9);
  chk("lex leading-dot real", Math.abs(parse(".5") - 0.5) < 1e-9);
  chk("lex trailing-dot real", Math.abs(parse("4.") - 4) < 1e-9);
  chk("lex plus sign", parse("+6") === 6);
  chk("lex true", parse("true") === true);
  chk("lex false", parse("false") === false);
  chk("lex null", parse("null") === null);
  chk("lex name", E.isName(parse("/Type"), "Type"));
  chk("lex name hex escape", parse("/A#20B").name === "A B");
  chk("lex ref", (() => { const r = parse("12 0 R"); return E.isRef(r) && r.num === 12 && r.gen === 0; })());
  chk("two integers are not a ref", (() => {
    const a = parse("[12 0]");
    return E.isArray(a) && a.items.length === 2 && a.items[0] === 12 && a.items[1] === 0;
  })());
  chk("lex array", (() => { const a = parse("[1 /Two (three)]"); return E.isArray(a) && a.items.length === 3; })());
  chk("lex nested array", (() => {
    const a = parse("[1 [2 [3]]]");
    return E.isArray(a) && E.isArray(a.items[1]) && E.isArray(a.items[1].items[1]);
  })());

  chk("lex literal string", latin1(parse("(hello)").bytes) === "hello");
  chk("lex balanced parens", latin1(parse("(a (b) c)").bytes) === "a (b) c");
  chk("lex string escapes", latin1(parse("(a\\nb\\tc\\(d\\))").bytes) === "a\nb\tc(d)");
  chk("lex octal escape", parse("(\\101)").bytes[0] === 65);
  chk("lex line continuation", latin1(parse("(a\\\nb)").bytes) === "ab");
  chk("lex hex string", latin1(parse("<48656C6C6F>").bytes) === "Hello");
  chk("lex hex string odd digit pads", parse("<4>").bytes[0] === 0x40);
  chk("lex hex ignores whitespace", latin1(parse("<48 65\n6C>").bytes) === "Hel");

  chk("lex dict", (() => {
    const d = parse("<< /A 1 /B (two) >>");
    return E.isDict(d) && E.get(d, "A") === 1 && latin1(E.get(d, "B").bytes) === "two";
  })());
  chk("lex comments skipped", (() => {
    const d = parse("<< /A % a comment\n 1 >>");
    return E.isDict(d) && E.get(d, "A") === 1;
  })());
  chk("lex duplicate key keeps first", E.get(parse("<< /A 1 /A 2 >>"), "A") === 1);

  chk("lex stream", (() => {
    const s = parse("<< /Length 5 >>\nstream\nabcde\nendstream");
    return E.isStream(s) && latin1(s.raw) === "abcde";
  })());
  chk("lex stream with wrong /Length recovers", (() => {
    const s = parse("<< /Length 2 >>\nstream\nabcdefgh\nendstream");
    return E.isStream(s) && latin1(s.raw) === "abcdefgh";
  })());
  chk("lex stream with no /Length recovers", (() => {
    const s = parse("<< >>\nstream\nabc\nendstream");
    return E.isStream(s) && latin1(s.raw) === "abc";
  })());

  // The defect this repository has hit twice: a lookup keyed by caller input
  // that walks the prototype chain.
  for (const probe of ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"]) {
    chk(`dict lookup of "${probe}" is not inherited`, E.get(parse("<< /A 1 >>"), probe) === null);
  }
  chk("a dict can hold a key named constructor", E.get(parse("<< /constructor 7 >>"), "constructor") === 7);
  chk("get() on null is null", E.get(null, "A") === null);

  chk("lexer terminates on a stray delimiter", (() => {
    const l = new L(enc("]]]"));
    l.parse(); l.parse(); l.parse();
    return l.atEnd || l.pos > 0;
  })());
  chk("lexer terminates on an unclosed dict", (() => {
    const d = parse("<< /A 1");
    return E.isDict(d);
  })());
  chk("lexer terminates on an unclosed array", E.isArray(parse("[1 2")));
}

/* ------------------------------------------------------------ reading: basics */

{
  const doc = await E.readPdf(classic(pages(3)));
  chk("read page count", doc.pages.length === 3, doc.pages.length);
  chk("read version", doc.version === "1.4", doc.version);
  chk("read not recovered", doc.recovered === false);
  chk("inherited media box", JSON.stringify(doc.pages[0].mediaBox) === "[0,0,200,400]", JSON.stringify(doc.pages[0].mediaBox));
  chk("page width/height", doc.pages[0].width === 200 && doc.pages[0].height === 400);
  chk("page rotate default 0", doc.pages[0].rotate === 0);
  chk("pages in document order", doc.pages.every((p, i) => p.num === 3 + i * 2));

  const own = await E.readPdf(classic(pages(2, { perPageBox: true })));
  chk("own media box wins", JSON.stringify(own.pages[1].mediaBox) === "[0,0,301,500]", JSON.stringify(own.pages[1].mediaBox));

  const noBox = await E.readPdf(classic((() => {
    const o = pages(1, { perPageBox: true });
    o[2] = "<< /Type /Pages /Count 1 /Kids [3 0 R] >>";
    o[3] = "<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>";
    return o;
  })()));
  chk("missing box defaults to US Letter", JSON.stringify(noBox.pages[0].mediaBox) === "[0,0,612,792]", JSON.stringify(noBox.pages[0].mediaBox));

  const flipped = await E.readPdf(classic((() => {
    const o = pages(1);
    o[2] = "<< /Type /Pages /Count 1 /Kids [3 0 R] /MediaBox [200 400 0 0] >>";
    return o;
  })()));
  chk("reversed box corners normalised", JSON.stringify(flipped.pages[0].mediaBox) === "[0,0,200,400]", JSON.stringify(flipped.pages[0].mediaBox));
}

/* ------------------------------------------------------------------ rotation */

for (const [given, expected] of [[0, 0], [90, 90], [180, 180], [270, 270], [-90, 270], [360, 0], [450, 90], [-450, 270], [45, 90]]) {
  const doc = await E.readPdf(classic(pages(1, { rotate: given })));
  chk(`rotate ${given} normalises to ${expected}${given % 90 ? " (invalid, rounds to nearest)" : ""}`, doc.pages[0].rotate === expected, doc.pages[0].rotate);
}
{
  const doc = await E.readPdf(classic(pages(1, { rotate: 90 })));
  chk("quarter turn swaps reported size", doc.pages[0].width === 400 && doc.pages[0].height === 200);
  const half = await E.readPdf(classic(pages(1, { rotate: 180 })));
  chk("half turn keeps reported size", half.pages[0].width === 200 && half.pages[0].height === 400);
}

/* --------------------------------------------------------- reading: xref streams */

{
  const doc = await E.readPdf(await modern({ compress: true, predict: true }));
  chk("xref stream, flate + predictor", doc.pages.length === 2, doc.pages.length);
  chk("xref stream media box", JSON.stringify(doc.pages[0].mediaBox) === "[0,0,210,420]");
  chk("xref stream not recovered", doc.recovered === false);

  const plain = await E.readPdf(await modern({ compress: false, predict: false }));
  chk("xref stream, uncompressed", plain.pages.length === 2 && plain.recovered === false);

  const noPredict = await E.readPdf(await modern({ compress: true, predict: false }));
  chk("xref stream, flate without predictor", noPredict.pages.length === 2 && noPredict.recovered === false);

  const packed = await E.readPdf(await modern({ objstm: true }));
  chk("object stream holds the catalogue and page tree", packed.pages.length === 2, packed.pages.length);
  chk("object stream not recovered", packed.recovered === false);
  chk("object stream media box", JSON.stringify(packed.pages[0].mediaBox) === "[0,0,210,420]");
}

/* --------------------------------------------------- reading: damage and refusal */

{
  const broken = latin1(classic(pages(2))).replace(/startxref\n\d+/, "startxref\n999999");
  const doc = await E.readPdf(enc(broken));
  chk("recovers from a wrong startxref", doc.pages.length === 2, doc.pages.length);
  chk("reports that it recovered", doc.recovered === true);

  const noTable = latin1(classic(pages(2))).replace(/xref\n0 \d+\n[\s\S]*?trailer/, "trailer");
  const doc2 = await E.readPdf(enc(noTable));
  chk("recovers with no xref table at all", doc2.pages.length === 2 && doc2.recovered === true);

  let threw = "";
  try { await E.readPdf(enc("not a pdf at all, just some text here to pad it out")); }
  catch (e) { threw = e.message; }
  chk("refuses a file with no PDF header", /does not start with a PDF header/.test(threw), threw);

  threw = "";
  try { await E.readPdf(new Uint8Array(4)); } catch (e) { threw = e.message; }
  chk("refuses a file too small to be a PDF", /too small/.test(threw), threw);

  threw = "";
  try { await E.readPdf(classic(pages(1), { extraTrailer: " /Encrypt 9 0 R" })); }
  catch (e) { threw = e.message; }
  chk("refuses an encrypted PDF", /encrypted/i.test(threw), threw);

  threw = "";
  try { await E.readPdf(enc("%PDF-1.4\n" + "x".repeat(200) + "\n%%EOF\n")); }
  catch (e) { threw = e.message; }
  chk("refuses a PDF with no pages", /no pages|no readable cross-reference/i.test(threw), threw);
}

{
  // An incremental update appends a new copy of an object and a table pointing
  // at it. The newest definition must win.
  const base = latin1(classic(pages(1)));
  const firstXref = /startxref\n(\d+)/.exec(base)[1];
  let appended = base.slice(0, base.lastIndexOf("%%EOF") + 6);
  const newOffset = appended.length;
  appended += "3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Rotate 90 >>\nendobj\n";
  const xref2 = appended.length;
  appended +=
    `xref\n0 1\n0000000000 65535 f \n3 1\n${String(newOffset).padStart(10, "0")} 00000 n \n` +
    `trailer\n<< /Size 5 /Root 1 0 R /Prev ${firstXref} >>\nstartxref\n${xref2}\n%%EOF\n`;
  const doc = await E.readPdf(enc(appended));
  chk("incremental update: newest object wins", doc.pages[0].rotate === 90, doc.pages[0].rotate);
  chk("incremental update follows /Prev for the rest", doc.pages.length === 1);
}

/* ------------------------------------------------------------- page selection */

{
  const P = E.parsePageSpec;
  chk("spec single", JSON.stringify(P("3", 5)) === "[2]");
  chk("spec range", JSON.stringify(P("1-3", 5)) === "[0,1,2]");
  chk("spec open range", JSON.stringify(P("3-", 5)) === "[2,3,4]");
  chk("spec last", JSON.stringify(P("last", 5)) === "[4]");
  chk("spec to last", JSON.stringify(P("3-last", 5)) === "[2,3,4]");
  chk("spec descending reverses", JSON.stringify(P("3-1", 5)) === "[2,1,0]");
  chk("spec full reverse", JSON.stringify(P("last-1", 3)) === "[2,1,0]");
  chk("spec order preserved", JSON.stringify(P("3,1,2", 3)) === "[2,0,1]");
  chk("spec duplicates kept", JSON.stringify(P("1,1,2", 3)) === "[0,0,1]");
  chk("spec whitespace tolerated", JSON.stringify(P(" 1 - 2 , 3 ", 3)) === "[0,1,2]");
  chk("spec all", JSON.stringify(P("all", 3)) === "[0,1,2]");
  chk("spec empty means all", JSON.stringify(P("", 3)) === "[0,1,2]");
  for (const [bad, why] of [["0", /start at 1/], ["9", /not there/], ["abc", /not a page selection/], ["1-9", /not there/]]) {
    let m = "";
    try { P(bad, 3); } catch (e) { m = e.message; }
    chk(`spec rejects "${bad}"`, why.test(m), m);
  }
  chk("invert", JSON.stringify(E.invertPageSpec([0, 2], 5)) === "[1,3,4]");
  chk("invert all removes nothing", JSON.stringify(E.invertPageSpec([], 2)) === "[0,1]");
  chk("describe runs", E.describePages([0, 1, 2, 6, 8, 9]) === "1-3, 7, 9-10");
  chk("describe single", E.describePages([4]) === "5");
  chk("describe none", E.describePages([]) === "none");
  chk("describe keeps written order", E.describePages([4, 3, 2]) === "5, 4, 3");
}

/* -------------------------------------------------------------- round trips */

{
  const src = classic(pages(4));
  const doc = await E.readPdf(src);

  const subset = E.assemblePdf([
    { doc, page: doc.pages[2] },
    { doc, page: doc.pages[0] },
  ]);
  const back = await E.readPdf(subset);
  chk("round trip page count", back.pages.length === 2, back.pages.length);
  chk("round trip keeps inherited box", JSON.stringify(back.pages[0].mediaBox) === "[0,0,200,400]", JSON.stringify(back.pages[0].mediaBox));

  const text = latin1(subset);
  chk("round trip keeps selected content", /marker-3/.test(text) && /marker-1/.test(text));
  // The closure walk must not reach unselected pages through /Parent.
  chk("round trip drops unselected content", !/marker-2/.test(text) && !/marker-4/.test(text));
  chk("round trip writes a header", text.startsWith("%PDF-"));
  chk("round trip writes an EOF", text.trimEnd().endsWith("%%EOF"));
  chk("round trip writes a trailer", /trailer/.test(text) && /startxref/.test(text));
  chk("round trip has no dangling Parent", !/\/Parent 2 0 R/.test(text) || back.pages.length === 2);

  // Every offset in the written table must land on its own object header.
  const offsets = [...latin1(subset).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  chk("xref offsets all point at an object", offsets.length > 0 && offsets.every((o, i) => {
    const slice = latin1(subset).slice(o, o + 24);
    return new RegExp(`^${i + 1} 0 obj`).test(slice);
  }), JSON.stringify(offsets.slice(0, 4)));

  const rotated = await E.readPdf(E.assemblePdf([{ doc, page: doc.pages[0], rotate: 270 }]));
  chk("writer honours an explicit rotation", rotated.pages[0].rotate === 270);
  const normal = await E.readPdf(E.assemblePdf([{ doc, page: doc.pages[0], rotate: 450 }]));
  chk("writer normalises rotation", normal.pages[0].rotate === 90);

  let threw = "";
  try { E.assemblePdf([]); } catch (e) { threw = e.message; }
  chk("writer refuses an empty selection", /nothing to write/.test(threw), threw);

  // Writing a document read from an xref stream must produce a readable file.
  const m = await E.readPdf(await modern({ objstm: true }));
  const rewritten = await E.readPdf(E.assemblePdf(m.pages.map((p) => ({ doc: m, page: p }))));
  chk("object-stream document round trips", rewritten.pages.length === 2, rewritten.pages.length);
  chk("object-stream content survives", /modern-1/.test(latin1(E.assemblePdf(m.pages.map((p) => ({ doc: m, page: p }))))));

  // Rewriting repeatedly must stay stable rather than degrading.
  let chain = src;
  for (let i = 0; i < 4; i++) {
    const d = await E.readPdf(chain);
    chain = E.assemblePdf(d.pages.map((p) => ({ doc: d, page: p })));
  }
  const final = await E.readPdf(chain);
  chk("four rewrites keep every page", final.pages.length === 4, final.pages.length);
  chk("four rewrites keep content", /marker-4/.test(latin1(chain)));
  chk("four rewrites keep the box", JSON.stringify(final.pages[0].mediaBox) === "[0,0,200,400]");

  const dup = await E.readPdf(E.assemblePdf([
    { doc, page: doc.pages[0] },
    { doc, page: doc.pages[0] },
  ]));
  chk("the same page can be written twice", dup.pages.length === 2);
}

/* ------------------------------------------------------------------- the tools */

const T = (id) => E.registry.tools.find((t) => t.id === id);

{
  const tool = T("pdf-merge");
  chk("pdf-merge is registered", !!tool);
  const r = await run(tool, [asFile(classic(pages(2)), "a.pdf"), asFile(classic(pages(3)), "b.pdf")]);
  const out = await E.readPdf(r.files[0].bytes);
  chk("merge totals the pages", out.pages.length === 5, out.pages.length);
  chk("merge names the output", r.files[0].name === "merged.pdf");
  chk("merge reports the file count", r.values.some((v) => v.label === "Files joined" && v.value === "2"));
  chk("merge summary mentions pages", /5-page/.test(r.summary), r.summary);
  chk("merge notes the interactive limitation", r.notes.some((n) => /form fields/.test(n)));

  let threw = "";
  try { await run(tool, [asFile(classic(pages(1)), "ok.pdf"), asFile(enc("garbage not a pdf at all padded out here"), "bad.pdf")]); }
  catch (e) { threw = e.message; }
  chk("merge names the file that failed", /bad\.pdf/.test(threw), threw);
}

{
  const tool = T("pdf-split");
  const r = await run(tool, [asFile(classic(pages(3)), "doc.pdf")], { mode: "each" });
  chk("split produces one file per page", r.files.length === 3, r.files.length);
  chk("split pads the page number", r.files[0].name === "doc-page-1.pdf", r.files[0].name);
  chk("split output is readable", (await E.readPdf(r.files[1].bytes)).pages.length === 1);
  chk("split keeps the right page", /marker-2/.test(latin1(r.files[1].bytes)) && !/marker-1/.test(latin1(r.files[1].bytes)));

  const wide = await run(tool, [asFile(classic(pages(12)), "doc.pdf")], { mode: "each" });
  chk("split zero-pads to a stable width", wide.files[0].name === "doc-page-01.pdf", wide.files[0].name);

  const chunks = await run(tool, [asFile(classic(pages(7)), "doc.pdf")], { mode: "chunks", size: 3 });
  chk("split into chunks of 3 gives 3 files", chunks.files.length === 3, chunks.files.length);
  chk("chunk names show the range", chunks.files[0].name === "doc-pages-1-3.pdf", chunks.files[0].name);
  chk("last chunk holds the remainder", (await E.readPdf(chunks.files[2].bytes)).pages.length === 1);

  const one = await run(tool, [asFile(classic(pages(1)), "doc.pdf")], { mode: "each" });
  chk("splitting a single page says so", one.notes.some((n) => /single file/.test(n)), JSON.stringify(one.notes));
}

{
  const tool = T("pdf-select-pages");
  const r = await run(tool, [asFile(classic(pages(5)), "doc.pdf")], { pages: "4,2" });
  const out = await E.readPdf(r.files[0].bytes);
  chk("select keeps the named pages", out.pages.length === 2, out.pages.length);
  chk("select preserves the written order", (() => {
    const t = latin1(r.files[0].bytes);
    return t.indexOf("marker-4") < t.indexOf("marker-2");
  })());
  chk("select reports which pages", r.values.some((v) => v.label === "Pages" && v.value === "4, 2"), JSON.stringify(r.values));

  const rev = await run(tool, [asFile(classic(pages(3)), "doc.pdf")], { pages: "last-1" });
  const t = latin1(rev.files[0].bytes);
  chk("select can reverse a document", t.indexOf("marker-3") < t.indexOf("marker-1"));

  let threw = "";
  try { await run(tool, [asFile(classic(pages(2)), "doc.pdf")], { pages: "5" }); }
  catch (e) { threw = e.message; }
  chk("select rejects a page past the end", /not there/.test(threw), threw);
}

{
  const tool = T("pdf-remove-pages");
  const r = await run(tool, [asFile(classic(pages(4)), "doc.pdf")], { pages: "2,3" });
  const out = await E.readPdf(r.files[0].bytes);
  chk("remove drops the named pages", out.pages.length === 2, out.pages.length);
  const t = latin1(r.files[0].bytes);
  chk("remove keeps the others", /marker-1/.test(t) && /marker-4/.test(t));
  chk("removed content is really gone", !/marker-2/.test(t) && !/marker-3/.test(t));
  chk("remove reports what went", r.values.some((v) => v.label === "Removed" && v.value === "2-3"), JSON.stringify(r.values));

  let threw = "";
  try { await run(tool, [asFile(classic(pages(2)), "doc.pdf")], { pages: "1-2" }); }
  catch (e) { threw = e.message; }
  chk("remove refuses to empty the document", /at least one/.test(threw), threw);
}

{
  const tool = T("pdf-rotate");
  const r = await run(tool, [asFile(classic(pages(2)), "doc.pdf")], { angle: "90", pages: "all" });
  const out = await E.readPdf(r.files[0].bytes);
  chk("rotate turns every page", out.pages.every((p) => p.rotate === 90), out.pages.map((p) => p.rotate).join(","));

  const some = await run(tool, [asFile(classic(pages(3)), "doc.pdf")], { angle: "180", pages: "2" });
  const out2 = await E.readPdf(some.files[0].bytes);
  chk("rotate leaves unlisted pages alone", out2.pages.map((p) => p.rotate).join(",") === "0,180,0", out2.pages.map((p) => p.rotate).join(","));

  // A page already at 90, turned another 90, must end up at 180.
  const already = await run(tool, [asFile(classic(pages(1, { rotate: 90 })), "doc.pdf")], { angle: "90", pages: "all" });
  const out3 = await E.readPdf(already.files[0].bytes);
  chk("rotation is added to what the page had", out3.pages[0].rotate === 180, out3.pages[0].rotate);

  const full = await run(tool, [asFile(classic(pages(1, { rotate: 270 })), "doc.pdf")], { angle: "90", pages: "all" });
  chk("a full turn comes back to zero", (await E.readPdf(full.files[0].bytes)).pages[0].rotate === 0);
}

{
  const tool = T("pdf-info");
  const r = await run(tool, [asFile(classic(pages(3)), "doc.pdf")]);
  chk("info produces no file", r.files.length === 0);
  chk("info reports the page count", r.values[0].value === "3 pages", r.values[0].value);
  chk("info reports the version", /PDF version 1\.4/.test(r.values[0].detail), r.values[0].detail);
  chk("info groups pages of one size", (r.values[0].detail.match(/Pages 1-3/) ?? []).length === 1, r.values[0].detail);

  // A4 is 595.28 x 841.89pt; a writer rounding it must still read as A4.
  const a4 = classic((() => {
    const o = pages(1);
    o[2] = "<< /Type /Pages /Count 1 /Kids [3 0 R] /MediaBox [0 0 595.276 841.89] >>";
    return o;
  })());
  const ra4 = await run(tool, [asFile(a4, "a4.pdf")]);
  chk("info names A4 within tolerance", /A4/.test(ra4.values[0].detail), ra4.values[0].detail);

  const letter = classic((() => {
    const o = pages(1);
    o[2] = "<< /Type /Pages /Count 1 /Kids [3 0 R] /MediaBox [0 0 612 792] >>";
    return o;
  })());
  chk("info names US Letter", /US Letter/.test((await run(tool, [asFile(letter, "l.pdf")])).values[0].detail));

  const landscape = classic((() => {
    const o = pages(1);
    o[2] = "<< /Type /Pages /Count 1 /Kids [3 0 R] /MediaBox [0 0 841.89 595.276] >>";
    return o;
  })());
  chk("info reports landscape", /A4 landscape/.test((await run(tool, [asFile(landscape, "ls.pdf")])).values[0].detail));

  const odd = await run(tool, [asFile(classic(pages(1)), "odd.pdf")]);
  chk("info measures an unknown size in mm", /71 x 141 mm/.test(odd.values[0].detail), odd.values[0].detail);

  const multi = await run(tool, [asFile(classic(pages(2)), "a.pdf"), asFile(classic(pages(3)), "b.pdf")]);
  chk("info handles several files", multi.values.length === 2 && /5 pages in total/.test(multi.summary), multi.summary);

  const damaged = latin1(classic(pages(2))).replace(/startxref\n\d+/, "startxref\n999999");
  const warn = await run(tool, [asFile(enc(damaged), "bad.pdf")]);
  chk("info warns about a damaged table", warn.notes.some((n) => /located by scanning/.test(n)), JSON.stringify(warn.notes));
}

/* ------------------------------------------------------- category and metadata */

{
  const docTools = E.registry.tools.filter((t) => t.category === "document");
  chk("document category has 7 tools", docTools.length === 7, docTools.length);
  chk("every document tool declares a pdf agent facet", docTools.every((t) => t.agent.verbs.length >= 3));
  chk("every new pdf tool accepts application/pdf", docTools
    .filter((t) => t.id.startsWith("pdf-"))
    .every((t) => t.files.accept.includes("application/pdf")));
  chk("pdf-info emits nothing", !T("pdf-info").agent.emits);
  chk("the writing tools emit pdf", ["pdf-merge", "pdf-split", "pdf-select-pages", "pdf-remove-pages", "pdf-rotate"]
    .every((id) => T(id).agent.emits === "application/pdf"));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
