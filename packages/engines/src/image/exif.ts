/**
 * A minimal, read-only EXIF/TIFF reader.
 *
 * Why this exists: the metadata-stripping tool could just re-encode the pixels
 * and be done - re-encoding drops every ancillary chunk for free. But then the
 * tool could only claim "metadata removed", which is exactly the unverifiable
 * promise every upload-based site already makes. Reading the tags first lets
 * the tool name what it found - "GPS: 37.7749, -122.4194", "Serial number",
 * the camera body - so the user can see the thing that was about to leak.
 *
 * Scope is deliberately narrow: the tags that identify a person, a place or a
 * device. It is not a general EXIF library.
 */

import { readU16BE, readU16LE, readU32BE, readU32LE } from "@toolbay/toolkit";

export interface MetadataFinding {
  label: string;
  value: string;
  /** Tags that directly identify a person, place or device. */
  sensitive: boolean;
}

/** TIFF tags we surface, by IFD. */
const IFD0_TAGS: Record<number, string> = {
  0x010f: "Camera make",
  0x0110: "Camera model",
  0x0131: "Software",
  0x013b: "Artist",
  0x8298: "Copyright",
  0x0132: "Date taken",
  0x9c9b: "Title",
  0x9c9c: "Comment",
  0x9c9d: "Author",
};

const EXIF_TAGS: Record<number, string> = {
  0x9003: "Date taken",
  0x927c: "Maker note",
  0x9286: "User comment",
  0xa430: "Camera owner",
  0xa431: "Body serial number",
  0xa433: "Lens make",
  0xa434: "Lens model",
  0xa435: "Lens serial number",
};

const SENSITIVE = new Set([
  "GPS position",
  "GPS altitude",
  "Camera owner",
  "Body serial number",
  "Lens serial number",
  "Artist",
  "Author",
  "Title",
  "Comment",
  "User comment",
  "Maker note",
  "Date taken",
]);

interface Reader {
  u16(o: number): number;
  u32(o: number): number;
}

/** Locate the EXIF APP1 payload inside a JPEG. Returns offset into `b`. */
function findJpegExif(b: Uint8Array): number | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let o = 2;
  while (o + 4 < b.length) {
    if (b[o] !== 0xff) {
      o++;
      continue;
    }
    const marker = b[o + 1] ?? 0;
    // Start of scan - pixel data begins, no more metadata segments.
    if (marker === 0xda) return null;
    const len = readU16BE(b, o + 2);
    if (len < 2) return null;
    if (marker === 0xe1) {
      const tag = String.fromCharCode(...b.slice(o + 4, o + 8));
      if (tag === "Exif") return o + 10;
    }
    o += 2 + len;
  }
  return null;
}

function parseAscii(b: Uint8Array, o: number, count: number): string {
  let s = "";
  for (let i = 0; i < count; i++) {
    const c = b[o + i] ?? 0;
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s.trim();
}

function parseRational(r: Reader, o: number): number {
  const n = r.u32(o);
  const d = r.u32(o + 4);
  return d === 0 ? 0 : n / d;
}

/** DMS triplet -> signed decimal degrees. */
function parseGpsCoord(r: Reader, o: number, ref: string): number {
  const deg = parseRational(r, o);
  const min = parseRational(r, o + 8);
  const sec = parseRational(r, o + 16);
  const dec = deg + min / 60 + sec / 3600;
  return ref === "S" || ref === "W" ? -dec : dec;
}

interface IfdEntry {
  tag: number;
  type: number;
  count: number;
  valueOffset: number;
}

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

function readIfd(b: Uint8Array, r: Reader, tiffStart: number, ifdOffset: number): IfdEntry[] {
  const base = tiffStart + ifdOffset;
  if (base + 2 > b.length) return [];
  const count = r.u16(base);
  const out: IfdEntry[] = [];
  for (let i = 0; i < count; i++) {
    const e = base + 2 + i * 12;
    if (e + 12 > b.length) break;
    const type = r.u16(e + 2);
    const n = r.u32(e + 4);
    const size = (TYPE_SIZE[type] ?? 1) * n;
    // Values of 4 bytes or fewer are stored inline in the offset field.
    const valueOffset = size <= 4 ? e + 8 : tiffStart + r.u32(e + 8);
    out.push({ tag: r.u16(e), type, count: n, valueOffset });
  }
  return out;
}

function nextIfdOffset(b: Uint8Array, r: Reader, tiffStart: number, ifdOffset: number): number {
  const base = tiffStart + ifdOffset;
  if (base + 2 > b.length) return 0;
  const count = r.u16(base);
  const at = base + 2 + count * 12;
  return at + 4 <= b.length ? r.u32(at) : 0;
}

/**
 * Read the metadata we care about. Returns an empty array when the file has
 * none, which is the common and good case.
 */
export function readMetadata(bytes: Uint8Array, mime: string): MetadataFinding[] {
  if (mime === "image/png") return readPngMetadata(bytes);
  if (mime !== "image/jpeg" && mime !== "image/webp" && mime !== "image/avif") return [];

  const exifStart = mime === "image/jpeg" ? findJpegExif(bytes) : null;
  if (exifStart === null) return [];

  const tiff = exifStart;
  const byteOrder = readU16BE(bytes, tiff);
  const little = byteOrder === 0x4949;
  if (!little && byteOrder !== 0x4d4d) return [];

  const r: Reader = little
    ? { u16: (o) => readU16LE(bytes, o), u32: (o) => readU32LE(bytes, o) }
    : { u16: (o) => readU16BE(bytes, o), u32: (o) => readU32BE(bytes, o) };

  if (r.u16(tiff + 2) !== 0x002a) return [];

  const findings: MetadataFinding[] = [];
  const push = (label: string, value: string) => {
    const v = value.trim();
    if (!v) return;
    if (findings.some((f) => f.label === label)) return;
    findings.push({ label, value: v, sensitive: SENSITIVE.has(label) });
  };

  const readValue = (e: IfdEntry): string | null => {
    if (e.type === 2) return parseAscii(bytes, e.valueOffset, e.count);
    if (e.type === 3) return String(r.u16(e.valueOffset));
    if (e.type === 4) return String(r.u32(e.valueOffset));
    if (e.type === 5 || e.type === 10) return String(parseRational(r, e.valueOffset));
    if (e.type === 7) return e.count > 0 ? `${e.count} bytes of opaque data` : null;
    return null;
  };

  let exifIfd = 0;
  let gpsIfd = 0;

  const ifd0Offset = r.u32(tiff + 4);
  for (const e of readIfd(bytes, r, tiff, ifd0Offset)) {
    if (e.tag === 0x8769) {
      exifIfd = r.u32(e.valueOffset);
      continue;
    }
    if (e.tag === 0x8825) {
      gpsIfd = r.u32(e.valueOffset);
      continue;
    }
    const label = IFD0_TAGS[e.tag];
    if (label) {
      const v = readValue(e);
      if (v) push(label, v);
    }
  }

  if (exifIfd) {
    for (const e of readIfd(bytes, r, tiff, exifIfd)) {
      const label = EXIF_TAGS[e.tag];
      if (label) {
        const v = readValue(e);
        if (v) push(label, v);
      }
    }
  }

  if (gpsIfd) {
    let lat: number | null = null;
    let lon: number | null = null;
    let latRef = "N";
    let lonRef = "E";
    let alt: number | null = null;
    const entries = readIfd(bytes, r, tiff, gpsIfd);
    for (const e of entries) {
      if (e.tag === 0x0001) latRef = parseAscii(bytes, e.valueOffset, e.count) || "N";
      if (e.tag === 0x0003) lonRef = parseAscii(bytes, e.valueOffset, e.count) || "E";
    }
    for (const e of entries) {
      if (e.tag === 0x0002 && e.count >= 3) lat = parseGpsCoord(r, e.valueOffset, latRef);
      if (e.tag === 0x0004 && e.count >= 3) lon = parseGpsCoord(r, e.valueOffset, lonRef);
      if (e.tag === 0x0006) alt = parseRational(r, e.valueOffset);
    }
    if (lat !== null && lon !== null) {
      push("GPS position", `${lat.toFixed(6)}, ${lon.toFixed(6)}`);
    }
    if (alt !== null && alt !== 0) push("GPS altitude", `${alt.toFixed(1)} m`);
  }

  // A thumbnail in IFD1 is a second copy of the image, pre-redaction. It has
  // survived many a crop-based redaction, so it is worth calling out.
  const ifd1 = nextIfdOffset(bytes, r, tiff, ifd0Offset);
  if (ifd1) {
    for (const e of readIfd(bytes, r, tiff, ifd1)) {
      if (e.tag === 0x0202 && e.count >= 1) {
        const size = r.u32(e.valueOffset);
        if (size > 0) {
          findings.push({
            label: "Embedded thumbnail",
            value: `${size} bytes - a second, independent copy of the image`,
            sensitive: true,
          });
        }
      }
    }
  }

  return findings;
}

/** PNG keeps metadata in tEXt/iTXt/eXIf chunks rather than a TIFF block. */
function readPngMetadata(b: Uint8Array): MetadataFinding[] {
  const findings: MetadataFinding[] = [];
  let o = 8; // skip signature
  while (o + 8 <= b.length) {
    const len = readU32BE(b, o);
    const type = String.fromCharCode(b[o + 4] ?? 0, b[o + 5] ?? 0, b[o + 6] ?? 0, b[o + 7] ?? 0);
    const dataAt = o + 8;
    if (type === "IEND") break;
    if (len > b.length) break;

    if (type === "tEXt" || type === "iTXt") {
      const raw = b.slice(dataAt, dataAt + len);
      const nul = raw.indexOf(0);
      if (nul > 0) {
        const key = parseAscii(raw, 0, nul);
        const value = parseAscii(raw, nul + 1, Math.min(raw.length - nul - 1, 200));
        if (key && value) {
          findings.push({
            label: `PNG text: ${key}`,
            value,
            sensitive: /author|comment|copyright|source|software/i.test(key),
          });
        }
      }
    } else if (type === "eXIf") {
      findings.push({
        label: "Embedded EXIF block",
        value: `${len} bytes`,
        sensitive: true,
      });
    }
    o = dataAt + len + 4;
  }
  return findings;
}
