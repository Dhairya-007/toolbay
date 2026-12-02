/**
 * Builds a new PDF from pages taken out of existing ones.
 *
 * Merging, splitting, reordering, rotating and deleting pages are all the same
 * operation: choose some pages, in some order, and write a document containing
 * them. None of it requires understanding page content. A page's drawing
 * instructions, fonts and images are copied through as opaque bytes, and only
 * the object graph around them is rebuilt.
 *
 * Two details carry most of the correctness:
 *
 * A page's `/Parent` points back at the node that owns it, and that node's
 * `/Kids` lists every sibling. Following it while copying would pull the whole
 * source document in through the first page, so `/Parent` is rewritten to the
 * new page tree and never traversed.
 *
 * A page may inherit `/Resources`, `/MediaBox`, `/CropBox` and `/Rotate` from
 * an ancestor. Detaching it from its tree loses those ancestors, so they are
 * written onto the page itself before it is copied. Omitting this is how a
 * merged page comes out blank or the wrong size.
 */
import {
  array,
  dict,
  get,
  isArray,
  isDict,
  isName,
  isRef,
  isStream,
  isString,
  name,
  ref,
  type PdfDict,
  type PdfValue,
} from "./pdf-lex.ts";
import type { PdfDocument, PdfPage } from "./pdf-read.ts";

export interface PageSelection {
  readonly doc: PdfDocument;
  readonly page: PdfPage;
  /** Absolute display rotation to write, in degrees. Defaults to the page's own. */
  readonly rotate?: number;
}

export interface AssembleOptions {
  /** Entries for the document information dictionary. Omitted entirely if empty. */
  readonly info?: Readonly<Record<string, string>>;
}

/** Keys an assembled page must carry itself, since its ancestors are gone. */
const INHERITABLE = ["Resources", "MediaBox", "CropBox", "Rotate"] as const;

/**
 * Keys dropped from a copied page.
 *
 * `/Annots` holds links, form fields and comments, which reference their own
 * page and often the document's form and outline trees. Carrying them across
 * correctly means rebuilding those trees; carrying them across naively leaves
 * references into a document that no longer exists. Dropping them is the
 * honest option, and the tools say so in their notes.
 */
const DROP_FROM_PAGE = ["Annots", "B", "Thumb", "PieceInfo", "StructParents", "Tabs"] as const;

export function assemblePdf(
  selections: readonly PageSelection[],
  options: AssembleOptions = {},
): Uint8Array {
  if (selections.length === 0) {
    throw new Error("No pages were selected, so there is nothing to write.");
  }

  const out = new ObjectTable();

  // 1 is the catalogue and 2 the page tree, so a reader finds them immediately.
  const catalogNum = out.reserve();
  const pagesNum = out.reserve();

  const pageNums: number[] = [];

  for (const sel of selections) {
    const copier = new Copier(sel.doc, out);
    const source = sel.page.dict;

    const entries = new Map<string, PdfValue>();
    for (const [key, value] of source.map) {
      if ((DROP_FROM_PAGE as readonly string[]).includes(key)) continue;
      if (key === "Parent") continue; // rewritten below
      entries.set(key, copier.copy(value));
    }

    // Materialise anything the page was inheriting.
    for (const key of INHERITABLE) {
      if (entries.has(key)) continue;
      if (key === "MediaBox") {
        const [a, b, c, d] = sel.page.mediaBox;
        entries.set("MediaBox", array([a, b, c, d]));
        continue;
      }
      if (key === "Rotate") continue; // always written explicitly below
      const inheritedValue = inheritedFrom(sel.doc, source, key);
      if (inheritedValue !== null) entries.set(key, copier.copy(inheritedValue));
    }

    const rotate = normaliseRotation(sel.rotate ?? sel.page.rotate);
    if (rotate === 0) entries.delete("Rotate");
    else entries.set("Rotate", rotate);

    entries.set("Type", name("Page"));
    entries.set("Parent", ref(pagesNum));

    const num = out.reserve();
    out.set(num, dict(entries));
    pageNums.push(num);
  }

  out.set(
    pagesNum,
    dict([
      ["Type", name("Pages")],
      ["Count", pageNums.length],
      ["Kids", array(pageNums.map((n) => ref(n)))],
    ]),
  );

  const catalogEntries: Array<[string, PdfValue]> = [
    ["Type", name("Catalog")],
    ["Pages", ref(pagesNum)],
  ];
  out.set(catalogNum, dict(catalogEntries));

  let infoNum: number | null = null;
  const info = options.info ?? {};
  const infoKeys = Object.keys(info);
  if (infoKeys.length > 0) {
    infoNum = out.reserve();
    out.set(
      infoNum,
      dict(infoKeys.map((k) => [k, pdfText(info[k]!)] as [string, PdfValue])),
    );
  }

  return serialise(out, catalogNum, infoNum);
}

/**
 * Walks up `/Parent` for an inheritable key the page itself omits.
 *
 * `readPdf` already resolves these while walking the tree, but a page reached
 * any other way - the recovery path, for instance - has no recorded ancestry,
 * so this is the fallback.
 */
function inheritedFrom(doc: PdfDocument, page: PdfDict, key: string): PdfValue {
  let node: PdfValue = doc.resolve(get(page, "Parent"));
  for (let hops = 0; hops < 64 && isDict(node); hops++) {
    const v = get(node, key);
    if (v !== null) return v;
    node = doc.resolve(get(node, "Parent"));
  }
  return null;
}

export function normaliseRotation(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  return (((Math.round(degrees / 90) * 90) % 360) + 360) % 360;
}

/* ------------------------------------------------------------ object copying */

/** Objects destined for the output file, keyed by their new number. */
class ObjectTable {
  private readonly values = new Map<number, PdfValue>();
  private next = 1;

  reserve(): number {
    return this.next++;
  }

  set(num: number, value: PdfValue): void {
    this.values.set(num, value);
  }

  get count(): number {
    return this.next - 1;
  }

  entries(): Iterable<[number, PdfValue]> {
    return this.values.entries();
  }
}

/**
 * Copies one source document's objects into the output, renumbering as it goes.
 *
 * A map from old number to new number does two jobs: it renumbers, and it stops
 * a cycle. The page tree is a tree, but `/Resources` graphs are not - two pages
 * routinely share a font, and an object may reference itself through a chain.
 */
class Copier {
  // Written as explicit fields rather than constructor parameter properties:
  // those need a transform, and `node --experimental-strip-types` only erases.
  private readonly moved = new Map<number, number>();
  private readonly doc: PdfDocument;
  private readonly out: ObjectTable;

  constructor(doc: PdfDocument, out: ObjectTable) {
    this.doc = doc;
    this.out = out;
  }

  copy(value: PdfValue, depth = 0): PdfValue {
    if (depth > 128) return null; // pathological nesting

    if (isRef(value)) {
      const existing = this.moved.get(value.num);
      if (existing !== undefined) return ref(existing);

      // A reference to a page that was not selected would dangle. Null is a
      // legal value anywhere a reference is, so this degrades rather than
      // breaking the file.
      if (this.doc.pageNums.has(value.num)) return null;

      const target = this.doc.resolve(value);
      if (target === null) return null;

      // Reserved before copying the target, so a cycle through it terminates.
      const num = this.out.reserve();
      this.moved.set(value.num, num);
      this.out.set(num, this.copy(target, depth + 1));
      return ref(num);
    }

    if (isArray(value)) {
      return array(value.items.map((item) => this.copy(item, depth + 1)));
    }

    if (isDict(value)) {
      const entries = new Map<string, PdfValue>();
      for (const [key, v] of value.map) entries.set(key, this.copy(v, depth + 1));
      return dict(entries);
    }

    if (isStream(value)) {
      const entries = new Map<string, PdfValue>();
      for (const [key, v] of value.dict.map) {
        if (key === "Length") continue; // rewritten to the real byte count
        entries.set(key, this.copy(v, depth + 1));
      }
      entries.set("Length", value.raw.length);
      return { kind: "stream", dict: dict(entries), raw: value.raw };
    }

    return value;
  }
}

/* -------------------------------------------------------------- serialisation */

/** A string for a text field, as UTF-16BE with a byte-order mark. */
function pdfText(text: string): PdfValue {
  // PDFDocEncoding covers Latin-1 and nothing else, so anything outside it
  // needs UTF-16. Always using UTF-16 avoids having to decide.
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xfe;
  bytes[1] = 0xff;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    bytes[2 + i * 2] = (c >> 8) & 0xff;
    bytes[3 + i * 2] = c & 0xff;
  }
  return { kind: "string", bytes };
}

const NAME_SAFE = /^[A-Za-z0-9_.+\-]*$/;

function encodeName(n: string): string {
  if (NAME_SAFE.test(n)) return `/${n}`;
  let out = "/";
  for (const ch of n) {
    const code = ch.charCodeAt(0);
    out += NAME_SAFE.test(ch) ? ch : `#${code.toString(16).padStart(2, "0")}`;
  }
  return out;
}

function formatNumber(n: number): string {
  if (Number.isInteger(n)) return String(n);
  // Six places is beyond any resolution a PDF coordinate needs, and trimming
  // the zeros keeps the file from bloating on every transform matrix.
  return n.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
}

function serialise(table: ObjectTable, catalogNum: number, infoNum: number | null): Uint8Array {
  const chunks: Uint8Array[] = [];
  const enc = new TextEncoder();
  let length = 0;

  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === "string" ? enc.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };

  push("%PDF-1.7\n");
  // High bytes in a comment mark the file as binary for transfer tools that
  // would otherwise mangle line endings.
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const offsets = new Map<number, number>();

  for (const [num, value] of table.entries()) {
    offsets.set(num, length);
    push(`${num} 0 obj\n`);
    writeValue(value, push);
    push("\nendobj\n");
  }

  const xrefAt = length;
  const size = table.count + 1;

  push(`xref\n0 ${size}\n`);
  push("0000000000 65535 f \n");
  for (let num = 1; num <= table.count; num++) {
    // An object number that was reserved but never written is a free entry.
    // Writing it as in-use with offset zero would make the file unreadable.
    const at = offsets.get(num);
    push(
      at === undefined
        ? "0000000000 65535 f \n"
        : `${String(at).padStart(10, "0")} 00000 n \n`,
    );
  }

  const trailerEntries = [`/Size ${size}`, `/Root ${catalogNum} 0 R`];
  if (infoNum !== null) trailerEntries.push(`/Info ${infoNum} 0 R`);
  push(`trailer\n<< ${trailerEntries.join(" ")} >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

function writeValue(value: PdfValue, push: (d: Uint8Array | string) => void, depth = 0): void {
  if (depth > 256) {
    push("null");
    return;
  }

  if (value === null) {
    push("null");
    return;
  }
  if (typeof value === "boolean") {
    push(value ? "true" : "false");
    return;
  }
  if (typeof value === "number") {
    push(formatNumber(value));
    return;
  }
  if (isName(value)) {
    push(encodeName(value.name));
    return;
  }
  if (isRef(value)) {
    push(`${value.num} ${value.gen} R`);
    return;
  }
  if (isString(value)) {
    push(writeString(value.bytes));
    return;
  }
  if (isArray(value)) {
    push("[");
    value.items.forEach((item, i) => {
      if (i > 0) push(" ");
      writeValue(item, push, depth + 1);
    });
    push("]");
    return;
  }
  if (isDict(value)) {
    writeDict(value, push, depth);
    return;
  }
  if (isStream(value)) {
    writeDict(value.dict, push, depth);
    push("\nstream\n");
    push(value.raw);
    push("\nendstream");
    return;
  }
}

function writeDict(d: PdfDict, push: (data: Uint8Array | string) => void, depth: number): void {
  push("<<");
  for (const [key, v] of d.map) {
    push(` ${encodeName(key)} `);
    writeValue(v, push, depth + 1);
  }
  push(" >>");
}

/**
 * A literal string, escaped.
 *
 * Hex would be simpler but doubles the size, and these carry metadata a person
 * may well read in a text editor.
 */
function writeString(bytes: Uint8Array): string {
  let out = "(";
  for (const b of bytes) {
    if (b === 0x28) out += "\\(";
    else if (b === 0x29) out += "\\)";
    else if (b === 0x5c) out += "\\\\";
    else if (b === 0x0a) out += "\\n";
    else if (b === 0x0d) out += "\\r";
    else if (b === 0x09) out += "\\t";
    else if (b < 0x20 || b > 0x7e) out += `\\${b.toString(8).padStart(3, "0")}`;
    else out += String.fromCharCode(b);
  }
  return out + ")";
}
