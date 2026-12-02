/**
 * Loads an existing PDF far enough to work with its pages.
 *
 * A PDF is read back to front. The last line but one gives the byte offset of
 * the cross-reference table, that table gives the offset of every object, and
 * the trailer names the catalogue. Walking forward from the header is not how
 * the format is meant to be read and gives the wrong answer for any file that
 * has been incrementally updated, where the same object number appears several
 * times and only the newest counts.
 *
 * What this deliberately does not do: decode content streams, render anything,
 * or decrypt. Merging, splitting, reordering and rotating pages need the object
 * graph and nothing else - page content is copied through as opaque bytes. That
 * is what keeps this a few hundred lines instead of a few hundred thousand.
 */
import {
  Lexer,
  get,
  indexOfAscii,
  isArray,
  isDict,
  isName,
  isRef,
  isStream,
  lastIndexOfAscii,
  latin1,
  type PdfDict,
  type PdfRef,
  type PdfStream,
  type PdfValue,
} from "./pdf-lex.ts";

/** Where an object lives. */
type Slot =
  | { at: "file"; offset: number }
  | { at: "objstm"; stream: number; index: number };

export interface PdfPage {
  /** Object number of the page, for reference rewriting. */
  readonly num: number;
  readonly dict: PdfDict;
  /** `[x0, y0, x1, y1]`, inherited from an ancestor if the page omits it. */
  readonly mediaBox: readonly [number, number, number, number];
  /** Clockwise display rotation in degrees, normalised to 0, 90, 180 or 270. */
  readonly rotate: number;
  readonly width: number;
  readonly height: number;
}

export interface PdfDocument {
  readonly bytes: Uint8Array;
  readonly version: string;
  readonly trailer: PdfDict;
  readonly pages: readonly PdfPage[];
  /** Every object number that is a page, so a reference to one can be spotted. */
  readonly pageNums: ReadonlySet<number>;
  /** Follows a reference, or returns the value unchanged. Never throws. */
  resolve(v: PdfValue): PdfValue;
  /** True when the cross-reference table had to be rebuilt by scanning. */
  readonly recovered: boolean;
}

/** Keys a page inherits from its ancestors in the page tree. */
const INHERITABLE = ["Resources", "MediaBox", "CropBox", "Rotate"] as const;

export async function readPdf(bytes: Uint8Array): Promise<PdfDocument> {
  if (bytes.length < 32) {
    throw new Error("This file is too small to be a PDF.");
  }

  const headerAt = indexOfAscii(bytes.subarray(0, 1024), "%PDF-");
  if (headerAt < 0) {
    throw new Error(
      "This file does not start with a PDF header (%PDF-). If it came from a " +
        "download, it may be an error page saved with a .pdf name.",
    );
  }
  const version = latin1(bytes, headerAt + 5, headerAt + 8);

  const slots = new Map<number, Slot>();
  let trailer: PdfDict | null = null;
  let recovered = false;

  try {
    trailer = await readXrefChain(bytes, slots);
  } catch {
    trailer = null;
  }

  // No usable table, or one that does not name a catalogue: rebuild it by
  // scanning for `N G obj`. Real readers all do this, and a surprising number
  // of PDFs in the wild need it.
  if (!trailer || slots.size === 0) {
    recovered = true;
    trailer = scanObjects(bytes, slots) ?? trailer;
  }

  if (!trailer) {
    throw new Error(
      "This PDF has no readable cross-reference table or trailer, so its pages " +
        "cannot be located. It is likely truncated.",
    );
  }

  if (get(trailer, "Encrypt") !== null) {
    throw new Error(
      "This PDF is encrypted. Remove the password with the application that " +
        "produced it, then try again - decrypting it here is out of scope.",
    );
  }

  const cache = new Map<number, PdfValue>();
  const objstmCache = new Map<number, Map<number, PdfValue>>();

  /** Reads an object straight out of the file at a known offset. */
  const parseAt = (offset: number, expect: number): PdfValue => {
    if (offset < 0 || offset >= bytes.length) return null;
    const lex = new Lexer(bytes, offset);
    const num = lex.parse();
    const gen = lex.parse();
    if (typeof num !== "number" || typeof gen !== "number") return null;
    if (!lex.eat("obj")) return null;
    // A table whose offsets are shifted by a few bytes is common. Insisting the
    // object number matches is what makes the mismatch visible instead of
    // silently returning the neighbouring object.
    if (num !== expect) return null;
    return lex.parse(lengthResolver);
  };

  // Resolving a stream's /Length may itself need a lookup, so this is passed
  // into the lexer rather than the lexer knowing about the document.
  const lengthResolver = (r: PdfRef): PdfValue => {
    const slot = slots.get(r.num);
    if (!slot || slot.at !== "file") return null;
    const lex = new Lexer(bytes, slot.offset);
    const num = lex.parse();
    lex.parse();
    if (num !== r.num || !lex.eat("obj")) return null;
    const v = lex.parse();
    return typeof v === "number" ? v : null;
  };

  const resolve = (v: PdfValue): PdfValue => {
    let hops = 0;
    while (isRef(v)) {
      if (++hops > 64) return null; // a reference cycle
      const r: PdfRef = v;
      if (cache.has(r.num)) {
        v = cache.get(r.num) ?? null;
        continue;
      }
      const slot = slots.get(r.num);
      let out: PdfValue = null;
      if (slot?.at === "file") {
        out = parseAt(slot.offset, r.num);
      } else if (slot?.at === "objstm") {
        out = objstmCache.get(slot.stream)?.get(r.num) ?? null;
      }
      cache.set(r.num, out);
      v = out;
    }
    return v;
  };

  // Object streams must be inflated before anything inside them can be read,
  // and inflation is asynchronous, so it happens once up front. Resolution
  // stays synchronous, which keeps every caller simple.
  const streamNums = new Set<number>();
  for (const slot of slots.values()) if (slot.at === "objstm") streamNums.add(slot.stream);

  for (const num of streamNums) {
    const slot = slots.get(num);
    if (slot?.at !== "file") continue;
    const stm = parseAt(slot.offset, num);
    if (!isStream(stm)) continue;
    try {
      objstmCache.set(num, await readObjectStream(stm, resolve));
    } catch {
      // A damaged object stream loses the objects inside it, not the document.
      objstmCache.set(num, new Map());
    }
  }

  const root = resolve(get(trailer, "Root"));
  let pagesRoot = isDict(root) ? resolve(get(root, "Pages")) : null;

  // A recovered trailer may name no catalogue. Finding the page tree by type
  // is the fallback, and is how a file with a damaged trailer still opens.
  if (!isDict(pagesRoot)) {
    pagesRoot = findPagesByType(slots, resolve);
  }

  const pageNums = new Set<number>();
  const pages: PdfPage[] = [];

  if (isDict(pagesRoot)) {
    collectPages(pagesRoot, resolve, pages, pageNums, new Map(), new Set(), slots);
  }

  if (pages.length === 0) {
    // Last resort: any object that calls itself a page, in object-number order.
    for (const [num] of [...slots].sort((a, b) => a[0] - b[0])) {
      const v = resolve({ kind: "ref", num, gen: 0 });
      if (isDict(v) && isName(get(v, "Type"), "Page")) {
        pageNums.add(num);
        pages.push(describePage(num, v, new Map()));
      }
    }
  }

  if (pages.length === 0) {
    throw new Error(
      "No pages were found in this PDF. Its page tree is missing or unreadable.",
    );
  }

  return { bytes, version, trailer, pages, pageNums, resolve, recovered };
}

/* ------------------------------------------------- cross-reference tables */

/**
 * Reads the table at `startxref` and every table it chains back to.
 *
 * Earlier tables are only consulted for objects the newer ones do not define,
 * because an incremental update rewrites an object by appending a new one and
 * pointing the newest table at it.
 */
async function readXrefChain(
  bytes: Uint8Array,
  slots: Map<number, Slot>,
): Promise<PdfDict | null> {
  const marker = lastIndexOfAscii(bytes, "startxref", bytes.length);
  if (marker < 0) return null;

  const lex = new Lexer(bytes, marker + "startxref".length);
  const first = lex.parse();
  if (typeof first !== "number") return null;

  let trailer: PdfDict | null = null;
  const seen = new Set<number>();
  const queue: number[] = [first];

  while (queue.length > 0) {
    const offset = queue.shift()!;
    if (offset < 0 || offset >= bytes.length || seen.has(offset)) continue;
    seen.add(offset);
    if (seen.size > 256) break; // a malformed /Prev loop

    const section = await readXrefSection(bytes, offset, slots);
    if (!section) continue;
    if (!trailer) trailer = section;

    const prev = get(section, "Prev");
    if (typeof prev === "number") queue.push(prev);
    // A hybrid file keeps a classic table for old readers and an xref stream
    // with the objects the classic table cannot describe.
    const hybrid = get(section, "XRefStm");
    if (typeof hybrid === "number") queue.push(hybrid);
  }

  return trailer;
}

/** One table, classic or stream, returning its trailer dictionary. */
async function readXrefSection(
  bytes: Uint8Array,
  offset: number,
  slots: Map<number, Slot>,
): Promise<PdfDict | null> {
  const lex = new Lexer(bytes, offset);
  lex.skipSpace();

  if (lex.eat("xref")) {
    // Classic: subsections of `start count` then fixed 20-byte entries.
    while (true) {
      lex.skipSpace();
      if (lex.eat("trailer")) {
        const t = lex.parse();
        return isDict(t) ? t : null;
      }
      const start = lex.parse();
      const count = lex.parse();
      if (typeof start !== "number" || typeof count !== "number") return null;
      if (count < 0 || count > 50_000_000) return null;

      for (let i = 0; i < count; i++) {
        lex.skipSpace();
        const at = lex.parse();
        const gen = lex.parse();
        lex.skipSpace();
        const type = String.fromCharCode(bytes[lex.pos] ?? 0x20);
        lex.pos++;
        if (typeof at !== "number" || typeof gen !== "number") return null;
        const num = start + i;
        // 'f' is a free entry. First definition wins: the newest table is read
        // first, so an older one must not overwrite it.
        if (type === "n" && !slots.has(num)) slots.set(num, { at: "file", offset: at });
      }
    }
  }

  // An xref stream (PDF 1.5 and later) is an ordinary object whose payload is
  // a binary table, usually Flate-compressed with PNG "up" prediction.
  const num = lex.parse();
  lex.parse();
  if (typeof num !== "number" || !lex.eat("obj")) return null;
  const stm = lex.parse();
  if (!isStream(stm)) return null;
  if (!isName(get(stm, "Type"), "XRef")) return null;

  // Inflated here rather than queued for later. An xref stream has to be
  // readable before any object can be located, so its own /Length, /W, /Index
  // and /Size are direct values by necessity - which is why `identity` is a
  // sufficient resolver at this point.
  try {
    const rows = await decodeStream(stm, identity);
    readXrefStreamRows(rows, stm, identity, slots);
  } catch {
    // An unreadable xref stream falls back to the /Prev chain, and failing
    // that, to rebuilding the table by scanning.
  }

  return stm.dict;
}

/** No table is available while the table itself is being read. */
const identity = (v: PdfValue): PdfValue => v;

/* ------------------------------------------------------------- object streams */

/** Parses the objects packed inside a `/Type /ObjStm`. */
async function readObjectStream(
  stm: PdfStream,
  resolve: (v: PdfValue) => PdfValue,
): Promise<Map<number, PdfValue>> {
  const data = await decodeStream(stm, resolve);
  const count = resolve(get(stm, "N"));
  const first = resolve(get(stm, "First"));
  const out = new Map<number, PdfValue>();
  if (typeof count !== "number" || typeof first !== "number") return out;

  // The header is `num offset` pairs, offsets relative to /First.
  const head = new Lexer(data, 0);
  const entries: Array<[number, number]> = [];
  for (let i = 0; i < count; i++) {
    const num = head.parse();
    const at = head.parse();
    if (typeof num !== "number" || typeof at !== "number") break;
    entries.push([num, at]);
  }

  for (const [num, at] of entries) {
    const lex = new Lexer(data, first + at);
    out.set(num, lex.parse());
  }
  return out;
}

/* ------------------------------------------------------------------ recovery */

/**
 * Rebuilds the object table by scanning for `N G obj`.
 *
 * Used when the cross-reference table is missing, truncated or wrong. Later
 * definitions overwrite earlier ones, which matches an incremental update:
 * the last copy in the file is the current one.
 */
function scanObjects(bytes: Uint8Array, slots: Map<number, Slot>): PdfDict | null {
  slots.clear();
  let at = 0;
  while (true) {
    at = indexOfAscii(bytes, "obj", at);
    if (at < 0) break;
    const next = at + 3;

    // Walk back over `G` and `N`, which must be whitespace-separated integers.
    let i = at - 1;
    while (i >= 0 && (bytes[i] === 0x20 || bytes[i] === 0x0d || bytes[i] === 0x0a || bytes[i] === 0x09)) i--;
    const genEnd = i + 1;
    while (i >= 0 && bytes[i]! >= 0x30 && bytes[i]! <= 0x39) i--;
    const genStart = i + 1;
    if (genStart === genEnd) { at = next; continue; }
    while (i >= 0 && (bytes[i] === 0x20 || bytes[i] === 0x0d || bytes[i] === 0x0a || bytes[i] === 0x09)) i--;
    const numEnd = i + 1;
    while (i >= 0 && bytes[i]! >= 0x30 && bytes[i]! <= 0x39) i--;
    const numStart = i + 1;
    if (numStart === numEnd) { at = next; continue; }

    const num = Number.parseInt(latin1(bytes, numStart, numEnd), 10);
    if (Number.isFinite(num)) slots.set(num, { at: "file", offset: numStart });
    at = next;
  }

  // Prefer the last trailer in the file; fall back to any catalogue object.
  let trailerAt = lastIndexOfAscii(bytes, "trailer", bytes.length);
  while (trailerAt >= 0) {
    const lex = new Lexer(bytes, trailerAt + "trailer".length);
    const t = lex.parse();
    if (isDict(t) && get(t, "Root") !== null) return t;
    trailerAt = lastIndexOfAscii(bytes, "trailer", trailerAt - 1);
  }
  return null;
}

/** Any object declaring `/Type /Pages` with no parent, for a damaged trailer. */
function findPagesByType(
  slots: Map<number, Slot>,
  resolve: (v: PdfValue) => PdfValue,
): PdfDict | null {
  let fallback: PdfDict | null = null;
  for (const [num] of slots) {
    const v = resolve({ kind: "ref", num, gen: 0 });
    if (!isDict(v)) continue;
    if (isName(get(v, "Type"), "Catalog")) {
      const p = resolve(get(v, "Pages"));
      if (isDict(p)) return p;
    }
    if (isName(get(v, "Type"), "Pages") && get(v, "Parent") === null) fallback ??= v;
  }
  return fallback;
}

/* ----------------------------------------------------------------- page tree */

/**
 * Walks the page tree in reading order, carrying inherited attributes down.
 *
 * A page may omit /MediaBox, /Resources, /CropBox and /Rotate and take them
 * from an ancestor. Those have to be captured here, because detaching a page
 * from its tree - which is what every one of these tools does - loses the
 * ancestors they came from.
 */
function collectPages(
  node: PdfDict,
  resolve: (v: PdfValue) => PdfValue,
  out: PdfPage[],
  nums: Set<number>,
  inherited: Map<string, PdfValue>,
  guard: Set<PdfDict>,
  slots: Map<number, Slot>,
): void {
  if (guard.has(node) || out.length > 100_000) return;
  guard.add(node);

  const here = new Map(inherited);
  for (const key of INHERITABLE) {
    const v = get(node, key);
    if (v !== null) here.set(key, v);
  }

  const kids = resolve(get(node, "Kids"));
  if (!isArray(kids)) return;

  for (const kid of kids.items) {
    const num = isRef(kid) ? kid.num : -1;
    const d = resolve(kid);
    if (!isDict(d)) continue;

    const isLeaf = isName(get(d, "Type"), "Page") || (get(d, "Kids") === null && get(d, "Contents") !== null);
    if (isLeaf) {
      if (num >= 0) nums.add(num);
      out.push(describePage(num, d, here));
    } else {
      collectPages(d, resolve, out, nums, here, guard, slots);
    }
  }
}

function describePage(num: number, d: PdfDict, inherited: Map<string, PdfValue>): PdfPage {
  const boxValue = get(d, "MediaBox") ?? inherited.get("MediaBox") ?? null;
  const box = normaliseBox(boxValue);

  const rotateValue = get(d, "Rotate") ?? inherited.get("Rotate") ?? 0;
  const raw = typeof rotateValue === "number" ? rotateValue : 0;
  // /Rotate may be any multiple of 90, including negative ones.
  const rotate = (((Math.round(raw / 90) * 90) % 360) + 360) % 360;

  const w = Math.abs(box[2] - box[0]);
  const h = Math.abs(box[3] - box[1]);
  // A quarter turn swaps the page's apparent dimensions.
  const swap = rotate === 90 || rotate === 270;

  return {
    num,
    dict: d,
    mediaBox: box,
    rotate,
    width: swap ? h : w,
    height: swap ? w : h,
  };
}

/** US Letter, the default when a page declares no box at all. */
const DEFAULT_BOX: readonly [number, number, number, number] = [0, 0, 612, 792];

function normaliseBox(v: PdfValue): readonly [number, number, number, number] {
  if (!isArray(v) || v.items.length < 4) return DEFAULT_BOX;
  const n = v.items.slice(0, 4).map((x) => (typeof x === "number" ? x : Number.NaN));
  if (n.some((x) => !Number.isFinite(x))) return DEFAULT_BOX;
  // A box may be given with its corners in either order.
  const [a, b, c, d] = n as [number, number, number, number];
  return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
}

/* -------------------------------------------------------------- stream codecs */

/**
 * Inflates a stream's payload.
 *
 * Only FlateDecode is handled, which is the filter every xref stream and
 * object stream uses in practice. Content streams are never decoded here -
 * they are copied through as raw bytes - so the other filters do not arise.
 */
export async function decodeStream(
  stm: PdfStream,
  resolve: (v: PdfValue) => PdfValue,
): Promise<Uint8Array> {
  const filter = resolve(get(stm, "Filter"));
  const names = isArray(filter)
    ? filter.items.map((f) => (isName(resolve(f)) ? (resolve(f) as { name: string }).name : ""))
    : isName(filter)
      ? [filter.name]
      : [];

  let data = stm.raw;
  for (const f of names) {
    if (f === "FlateDecode" || f === "Fl") data = await inflate(data);
    else if (f === "") continue;
    else {
      throw new Error(
        `This PDF uses the ${f} stream filter, which is not supported here.`,
      );
    }
  }

  const parms = resolve(get(stm, "DecodeParms")) ?? resolve(get(stm, "DP"));
  const p = isArray(parms) ? resolve(parms.items[0] ?? null) : parms;
  if (isDict(p)) {
    const predictor = resolve(get(p, "Predictor"));
    if (typeof predictor === "number" && predictor > 1) {
      const colors = numOr(resolve(get(p, "Colors")), 1);
      const bpc = numOr(resolve(get(p, "BitsPerComponent")), 8);
      const columns = numOr(resolve(get(p, "Columns")), 1);
      data = undoPredictor(data, predictor, colors, bpc, columns);
    }
  }

  return data;
}

function numOr(v: PdfValue, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error(
      "This browser cannot decompress PDF streams (DecompressionStream is " +
        "unavailable). Chrome 80, Firefox 113, Safari 16.4 or newer is needed.",
    );
  }
  // FlateDecode is zlib-wrapped, but a few writers emit a raw deflate stream.
  try {
    return await pipe(data, "deflate");
  } catch {
    return await pipe(data, "deflate-raw");
  }
}

async function pipe(data: Uint8Array, format: "deflate" | "deflate-raw"): Promise<Uint8Array> {
  const ds = new DecompressionStream(format);
  const writer = ds.writable.getWriter();

  // A BufferSource must be backed by an ArrayBuffer, and a Uint8Array's buffer
  // is typed as ArrayBufferLike - which includes SharedArrayBuffer. Copying in
  // that one case is correct and costs nothing here, since PDF bytes never
  // arrive on shared memory.
  const source: Uint8Array<ArrayBuffer> =
    data.buffer instanceof ArrayBuffer
      ? (data as Uint8Array<ArrayBuffer>)
      : new Uint8Array(data);

  // Not awaited: write() does not settle until the reader drains, so awaiting
  // it here before reading would deadlock on anything larger than the buffer.
  void writer.write(source);
  void writer.close();

  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = ds.readable.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }

  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/**
 * Reverses a PNG or TIFF predictor.
 *
 * Xref streams almost always use PNG "up" prediction (predictor 12), because
 * their rows are near-identical and the difference compresses to almost
 * nothing. Without this the table reads as noise.
 */
function undoPredictor(
  data: Uint8Array,
  predictor: number,
  colors: number,
  bpc: number,
  columns: number,
): Uint8Array {
  const bpp = Math.max(1, Math.ceil((colors * bpc) / 8));
  const rowLen = Math.ceil((colors * bpc * columns) / 8);

  if (predictor === 2) {
    // TIFF prediction: each component is a delta from the one to its left.
    if (bpc !== 8) return data;
    const out = new Uint8Array(data);
    for (let r = 0; r + rowLen <= out.length; r += rowLen) {
      for (let i = bpp; i < rowLen; i++) {
        out[r + i] = (out[r + i]! + out[r + i - bpp]!) & 0xff;
      }
    }
    return out;
  }

  // PNG prediction: one filter-type byte per row, then rowLen bytes.
  const stride = rowLen + 1;
  const rows = Math.floor(data.length / stride);
  const out = new Uint8Array(rows * rowLen);
  let prev = new Uint8Array(rowLen);

  for (let r = 0; r < rows; r++) {
    const type = data[r * stride]!;
    const src = data.subarray(r * stride + 1, r * stride + 1 + rowLen);
    const cur = new Uint8Array(src);

    for (let i = 0; i < rowLen; i++) {
      const a = i >= bpp ? cur[i - bpp]! : 0; // left
      const b = prev[i]!; // up
      const c = i >= bpp ? prev[i - bpp]! : 0; // up-left
      switch (type) {
        case 0: break;
        case 1: cur[i] = (cur[i]! + a) & 0xff; break;
        case 2: cur[i] = (cur[i]! + b) & 0xff; break;
        case 3: cur[i] = (cur[i]! + ((a + b) >> 1)) & 0xff; break;
        case 4: {
          const pa = Math.abs(b - c);
          const pb = Math.abs(a - c);
          const pc = Math.abs(a + b - 2 * c);
          const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          cur[i] = (cur[i]! + pred) & 0xff;
          break;
        }
        default: break;
      }
    }

    out.set(cur, r * rowLen);
    prev = cur;
  }

  return out;
}

/* ---------------------------------------------------- xref stream row reading */

/**
 * Reads the rows of an inflated xref stream into the slot table.
 *
 * `/W` gives the byte width of each of the three fields. A width of zero means
 * the field is absent and takes its default, which for the type field is 1 -
 * the case that matters, since a table of only offsets and generations would
 * otherwise read as all-free.
 */
export function readXrefStreamRows(
  data: Uint8Array,
  stm: PdfStream,
  resolve: (v: PdfValue) => PdfValue,
  slots: Map<number, Slot>,
): void {
  const w = resolve(get(stm, "W"));
  if (!isArray(w)) return;
  const widths = w.items.map((x) => (typeof resolve(x) === "number" ? (resolve(x) as number) : 0));
  if (widths.length < 3) return;

  const size = numOr(resolve(get(stm, "Size")), 0);
  const indexValue = resolve(get(stm, "Index"));
  const ranges: Array<[number, number]> = [];
  if (isArray(indexValue)) {
    for (let i = 0; i + 1 < indexValue.items.length; i += 2) {
      const start = resolve(indexValue.items[i] ?? null);
      const count = resolve(indexValue.items[i + 1] ?? null);
      if (typeof start === "number" && typeof count === "number") ranges.push([start, count]);
    }
  }
  if (ranges.length === 0) ranges.push([0, size]);

  const rowLen = widths.reduce((a, b) => a + b, 0);
  if (rowLen <= 0) return;

  let at = 0;
  const field = (width: number): number => {
    let v = 0;
    for (let i = 0; i < width; i++) v = v * 256 + (data[at + i] ?? 0);
    at += width;
    return v;
  };

  for (const [start, count] of ranges) {
    for (let i = 0; i < count; i++) {
      if (at + rowLen > data.length) return;
      const type = widths[0] === 0 ? 1 : field(widths[0]!);
      const second = field(widths[1]!);
      const third = field(widths[2]!);
      const num = start + i;

      if (slots.has(num)) continue; // the newest table wins
      if (type === 1) slots.set(num, { at: "file", offset: second });
      else if (type === 2) slots.set(num, { at: "objstm", stream: second, index: third });
      // type 0 is a free entry, and anything else is undefined by the spec.
    }
  }
}
