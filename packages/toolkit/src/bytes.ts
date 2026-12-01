/**
 * Byte helpers shared by engines. Kept free of DOM types where possible so the
 * engines stay testable under plain Node.
 */

export function readU16BE(b: Uint8Array, o: number): number {
  return ((b[o] ?? 0) << 8) | (b[o + 1] ?? 0);
}

export function readU32BE(b: Uint8Array, o: number): number {
  return (
    (((b[o] ?? 0) << 24) | ((b[o + 1] ?? 0) << 16) | ((b[o + 2] ?? 0) << 8) | (b[o + 3] ?? 0)) >>>
    0
  );
}

export function readU16LE(b: Uint8Array, o: number): number {
  return (b[o] ?? 0) | ((b[o + 1] ?? 0) << 8);
}

export function readU32LE(b: Uint8Array, o: number): number {
  return (
    ((b[o] ?? 0) | ((b[o + 1] ?? 0) << 8) | ((b[o + 2] ?? 0) << 16) | ((b[o + 3] ?? 0) << 24)) >>> 0
  );
}

export function humanBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "-";
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

/** Replace a file's extension, preserving the rest of the name. */
export function reExtension(name: string, ext: string): string {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  return `${stem}.${ext.replace(/^\./, "")}`;
}

/** Add a suffix before the extension: ("a.png", "-small") -> "a-small.png". */
export function suffixName(name: string, suffix: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return name + suffix;
  return name.slice(0, dot) + suffix + name.slice(dot);
}

/**
 * Sniff a MIME type from magic bytes. Browsers lie about `File.type` for files
 * dragged from some applications, and the OS file picker in Tauri gives us
 * nothing at all, so we never trust the reported type for dispatch.
 */
export function sniffMime(b: Uint8Array, fallbackName = ""): string {
  const starts = (...sig: number[]) => sig.every((v, i) => b[i] === v);

  if (starts(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (starts(0x42, 0x4d)) return "image/bmp";
  if (b.length >= 12 && starts(0x52, 0x49, 0x46, 0x46)) {
    const tag = String.fromCharCode(b[8] ?? 0, b[9] ?? 0, b[10] ?? 0, b[11] ?? 0);
    if (tag === "WEBP") return "image/webp";
    if (tag === "WAVE") return "audio/wav";
    if (tag === "AVI ") return "video/x-msvideo";
  }
  if (b.length >= 12) {
    const brand = String.fromCharCode(b[4] ?? 0, b[5] ?? 0, b[6] ?? 0, b[7] ?? 0);
    if (brand === "ftyp") {
      const sub = String.fromCharCode(b[8] ?? 0, b[9] ?? 0, b[10] ?? 0, b[11] ?? 0);
      if (sub.startsWith("avif") || sub.startsWith("avis")) return "image/avif";
      if (sub.startsWith("heic") || sub.startsWith("heix") || sub.startsWith("mif1"))
        return "image/heic";
      if (sub.startsWith("qt")) return "video/quicktime";
      return "video/mp4";
    }
  }
  if (starts(0x1a, 0x45, 0xdf, 0xa3)) return "video/webm";
  if (starts(0x25, 0x50, 0x44, 0x46)) return "application/pdf";
  if (starts(0x50, 0x4b, 0x03, 0x04)) return "application/zip";

  const ext = fallbackName.slice(fallbackName.lastIndexOf(".") + 1).toLowerCase();
  const byExt: Record<string, string> = {
    svg: "image/svg+xml",
    csv: "text/csv",
    json: "application/json",
    txt: "text/plain",
    md: "text/markdown",
    mkv: "video/x-matroska",
  };
  return byExt[ext] ?? "application/octet-stream";
}
