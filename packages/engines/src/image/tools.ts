import {
  humanBytes,
  num,
  reExtension,
  sniffMime,
  str,
  suffixName,
  type Tool,
  type OutputFile,
  type ToolResult,
} from "@toolbay/toolkit";
import { decode, encode, fitDimensions, flatten, scaleTo, type EncoderKey } from "../raster.ts";
import { readMetadata } from "./exif.ts";

const IMAGE_ACCEPT = ["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif", "image/bmp"];

/** Formats that cannot carry an alpha channel and so need flattening first. */
const OPAQUE_ONLY: ReadonlySet<EncoderKey> = new Set<EncoderKey>(["jpeg"]);

async function encodeFor(
  raster: Awaited<ReturnType<typeof decode>>,
  format: EncoderKey,
  quality: number,
  background: string,
): Promise<{ bytes: Uint8Array; mime: string }> {
  const source = OPAQUE_ONLY.has(format) ? flatten(raster, background) : raster;
  return encode(source, format, quality);
}

/** Extension for the MIME we actually produced, not the one we asked for. */
function extFor(mime: string): string {
  const map: Record<string, string> = {
    "image/webp": "webp",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/avif": "avif",
  };
  return map[mime] ?? "bin";
}

/* ------------------------------------------------------------- 1. compress */

export const imageCompress: Tool = {
  id: "image-compress",
  name: "Image Compressor",
  blurb: "Shrink PNG, JPEG and WebP files with a live quality preview and a real byte count.",
  category: "image",
  icon: "Minimize2",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 200, accept: IMAGE_ACCEPT },
  params: [
    {
      kind: "number",
      id: "quality",
      label: "Quality",
      min: 1,
      max: 100,
      step: 1,
      default: 78,
      unit: "%",
      hint: "78 is usually indistinguishable from the original. Below 50 shows artifacts on flat colour.",
    },
    {
      kind: "select",
      id: "format",
      label: "Output format",
      default: "webp",
      options: [
        { value: "webp", label: "WebP - smallest, universal support since 2020" },
        { value: "jpeg", label: "JPEG - widest compatibility, no transparency" },
        { value: "avif", label: "AVIF - smallest of all, slower to encode" },
        { value: "png", label: "PNG - lossless, only shrinks via resampling" },
      ],
    },
    {
      kind: "number",
      id: "maxWidth",
      label: "Cap width at",
      min: 0,
      max: 10000,
      step: 100,
      default: 0,
      unit: "px",
      hint: "0 leaves dimensions alone. Capping is usually the single biggest win.",
    },
    {
      kind: "text",
      id: "background",
      label: "Flatten transparency onto",
      default: "#ffffff",
      visibleWhen: { param: "format", equals: "jpeg" },
      hint: "JPEG has no alpha channel, so transparent pixels need a colour.",
    },
  ],
  agent: {
    verbs: ["compress", "shrink", "optimise", "optimize", "reduce size", "make smaller"],
    description:
      "Re-encodes images at a chosen quality to reduce file size, optionally capping the " +
      "longest edge first. Reports the exact byte saving per file.",
    asks: ["format", "quality"],
    consumes: ["image/"],
    emits: "image/webp",
  },
  desktopAdvantage:
    "The desktop app compresses a whole folder in place and keeps going while you work on something else.",

  async run(input, params, ctx): Promise<ToolResult> {
    const format = str(params, "format") as EncoderKey;
    const quality = num(params, "quality");
    const maxWidth = num(params, "maxWidth");
    const background = str(params, "background");

    const files: OutputFile[] = [];
    const notes: string[] = [];
    let before = 0;
    let after = 0;

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);

      const mime = sniffMime(f.bytes, f.name);
      let raster = await decode(f.bytes, mime);

      if (maxWidth > 0 && raster.width > maxWidth) {
        const dims = fitDimensions(raster.width, raster.height, "width", { width: maxWidth });
        raster = scaleTo(raster, dims.width, dims.height);
      }

      const out = await encodeFor(raster, format, quality, background);

      // Re-encoding does not always win: a small PNG of flat colour can grow
      // as WebP. Keeping the larger file would be a bug, so fall back.
      if (out.bytes.byteLength >= f.bytes.byteLength && maxWidth === 0) {
        files.push({ name: f.name, type: mime, bytes: f.bytes });
        before += f.bytes.byteLength;
        after += f.bytes.byteLength;
        notes.push(`${f.name} was already smaller than the re-encoded version - kept as-is.`);
        continue;
      }

      files.push({
        name: reExtension(f.name, extFor(out.mime)),
        type: out.mime,
        bytes: out.bytes,
      });
      before += f.bytes.byteLength;
      after += out.bytes.byteLength;
    }

    ctx.onProgress?.(1);
    const saved = before - after;
    const pct = before > 0 ? Math.round((saved / before) * 100) : 0;

    return {
      files,
      values: [
        { label: "Original", value: humanBytes(before) },
        { label: "Compressed", value: humanBytes(after) },
        { label: "Saved", value: `${humanBytes(saved)} (${pct}%)` },
      ],
      summary: `Compressed ${files.length} image${files.length === 1 ? "" : "s"}, saving ${humanBytes(saved)} (${pct}%).`,
      notes,
    };
  },
};

/* -------------------------------------------------------------- 2. convert */

export const imageConvert: Tool = {
  id: "image-convert",
  name: "Image Converter",
  blurb: "Convert between PNG, JPEG, WebP and AVIF without touching the pixels you care about.",
  category: "image",
  icon: "RefreshCw",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 200, accept: IMAGE_ACCEPT },
  params: [
    {
      kind: "select",
      id: "format",
      label: "Convert to",
      default: "png",
      options: [
        { value: "png", label: "PNG" },
        { value: "jpeg", label: "JPEG" },
        { value: "webp", label: "WebP" },
        { value: "avif", label: "AVIF" },
      ],
    },
    {
      kind: "number",
      id: "quality",
      label: "Quality",
      min: 1,
      max: 100,
      default: 92,
      unit: "%",
      hint: "Ignored for PNG, which is lossless.",
    },
    {
      kind: "text",
      id: "background",
      label: "Flatten transparency onto",
      default: "#ffffff",
      visibleWhen: { param: "format", equals: "jpeg" },
    },
  ],
  agent: {
    verbs: ["convert", "change format", "turn into", "export as", "save as"],
    description:
      "Changes an image's container format. Use when the user names a target format " +
      "(PNG, JPEG, WebP, AVIF) rather than a size goal.",
    asks: ["format"],
    consumes: ["image/"],
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const format = str(params, "format") as EncoderKey;
    const quality = num(params, "quality");
    const background = str(params, "background");
    const files: OutputFile[] = [];
    const notes: string[] = [];

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);
      const mime = sniffMime(f.bytes, f.name);
      const raster = await decode(f.bytes, mime);
      const out = await encodeFor(raster, format, quality, background);

      if (out.mime !== `image/${format === "jpeg" ? "jpeg" : format}`) {
        notes.push(
          `Your browser cannot encode ${format.toUpperCase()}; ${f.name} was written as ${out.mime} instead.`,
        );
      }
      files.push({ name: reExtension(f.name, extFor(out.mime)), type: out.mime, bytes: out.bytes });
    }

    ctx.onProgress?.(1);
    return {
      files,
      values: [{ label: "Converted", value: `${files.length} file${files.length === 1 ? "" : "s"}` }],
      summary: `Converted ${files.length} image${files.length === 1 ? "" : "s"} to ${format.toUpperCase()}.`,
      notes,
    };
  },
};

/* --------------------------------------------------------------- 3. resize */

export const imageResize: Tool = {
  id: "image-resize",
  name: "Image Resizer",
  blurb: "Resize by percentage, by one edge, or to fit inside a box - aspect ratio kept by default.",
  category: "image",
  icon: "Scaling",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 200, accept: IMAGE_ACCEPT },
  params: [
    {
      kind: "select",
      id: "mode",
      label: "Resize by",
      default: "scale",
      options: [
        { value: "scale", label: "Percentage" },
        { value: "width", label: "Target width" },
        { value: "height", label: "Target height" },
        { value: "fit", label: "Fit inside a box" },
        { value: "exact", label: "Exact dimensions (may distort)" },
      ],
    },
    {
      kind: "number",
      id: "percent",
      label: "Scale",
      min: 1,
      max: 400,
      default: 50,
      unit: "%",
      visibleWhen: { param: "mode", equals: "scale" },
    },
    { kind: "number", id: "width", label: "Width", min: 1, max: 20000, default: 1920, unit: "px" },
    { kind: "number", id: "height", label: "Height", min: 1, max: 20000, default: 1080, unit: "px" },
    {
      kind: "select",
      id: "format",
      label: "Output format",
      default: "keep",
      options: [
        { value: "keep", label: "Same as input" },
        { value: "png", label: "PNG" },
        { value: "jpeg", label: "JPEG" },
        { value: "webp", label: "WebP" },
      ],
    },
    { kind: "number", id: "quality", label: "Quality", min: 1, max: 100, default: 90, unit: "%" },
  ],
  agent: {
    verbs: ["resize", "scale", "shrink to", "make it", "thumbnail", "fit to"],
    description:
      "Changes an image's pixel dimensions. Prefer mode 'fit' with a width and height when " +
      "the user gives a bound like '1080p' or 'under 800px'; 'scale' when they give a percentage.",
    asks: ["mode"],
    consumes: ["image/"],
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const mode = str(params, "mode") as "scale" | "width" | "height" | "fit" | "exact";
    const requested = str(params, "format");
    const quality = num(params, "quality");
    const files: OutputFile[] = [];
    let firstDims = "";

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);
      const mime = sniffMime(f.bytes, f.name);
      const raster = await decode(f.bytes, mime);

      const dims = fitDimensions(raster.width, raster.height, mode, {
        percent: num(params, "percent"),
        width: num(params, "width"),
        height: num(params, "height"),
      });
      const scaled = scaleTo(raster, dims.width, dims.height);
      if (!firstDims) firstDims = `${raster.width}x${raster.height} to ${scaled.width}x${scaled.height}`;

      const format: EncoderKey =
        requested === "keep"
          ? mime === "image/jpeg"
            ? "jpeg"
            : mime === "image/webp"
              ? "webp"
              : "png"
          : (requested as EncoderKey);

      const out = await encodeFor(scaled, format, quality, "#ffffff");
      files.push({
        name: suffixName(reExtension(f.name, extFor(out.mime)), `-${scaled.width}w`),
        type: out.mime,
        bytes: out.bytes,
      });
    }

    ctx.onProgress?.(1);
    return {
      files,
      values: [{ label: "Resized", value: firstDims || `${files.length} files` }],
      summary: `Resized ${files.length} image${files.length === 1 ? "" : "s"} (${firstDims}).`,
    };
  },
};

/* ------------------------------------------------------ 4. strip metadata */

export const imageStripMetadata: Tool = {
  id: "image-strip-metadata",
  name: "Metadata Remover",
  blurb: "Find the GPS coordinates, device serials and timestamps hidden in a photo, then remove them.",
  category: "image",
  icon: "ShieldOff",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 200, accept: IMAGE_ACCEPT },
  params: [
    {
      kind: "toggle",
      id: "report",
      label: "Show what was found before removing it",
      default: true,
      hint: "Reads the EXIF block and lists the identifying tags, so you can see what would have leaked.",
    },
    {
      kind: "select",
      id: "format",
      label: "Output format",
      default: "keep",
      options: [
        { value: "keep", label: "Same as input" },
        { value: "jpeg", label: "JPEG" },
        { value: "png", label: "PNG" },
        { value: "webp", label: "WebP" },
      ],
    },
    {
      kind: "number",
      id: "quality",
      label: "Quality",
      min: 1,
      max: 100,
      default: 95,
      unit: "%",
      hint: "Stripping metadata requires a re-encode, so lossy formats lose a little fidelity. 95 is visually lossless.",
    },
  ],
  agent: {
    verbs: ["strip", "remove metadata", "remove exif", "scrub", "anonymise", "anonymize", "remove gps", "remove location"],
    description:
      "Removes EXIF, GPS and other embedded metadata from images by re-encoding the pixels. " +
      "Use whenever the user mentions privacy, location, GPS, EXIF or sharing photos publicly.",
    consumes: ["image/"],
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const wantReport = params["report"] !== false;
    const requested = str(params, "format");
    const quality = num(params, "quality");

    const files: OutputFile[] = [];
    const notes: string[] = [];
    const values: ToolResult["values"] = [];
    let sensitiveCount = 0;
    let cleanFiles = 0;

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);
      const mime = sniffMime(f.bytes, f.name);

      if (wantReport) {
        const found = readMetadata(f.bytes, mime);
        if (found.length === 0) {
          cleanFiles++;
        } else {
          for (const m of found) {
            if (m.sensitive) sensitiveCount++;
            values.push({
              label: `${input.files.length > 1 ? `${f.name} - ` : ""}${m.label}`,
              value: m.value,
            });
          }
        }
      }

      const raster = await decode(f.bytes, mime);
      const format: EncoderKey =
        requested === "keep"
          ? mime === "image/png"
            ? "png"
            : mime === "image/webp"
              ? "webp"
              : "jpeg"
          : (requested as EncoderKey);

      const out = await encodeFor(raster, format, quality, "#ffffff");
      files.push({
        name: suffixName(reExtension(f.name, extFor(out.mime)), "-clean"),
        type: out.mime,
        bytes: out.bytes,
      });
    }

    ctx.onProgress?.(1);

    if (cleanFiles > 0) {
      notes.push(
        `${cleanFiles} file${cleanFiles === 1 ? " had" : "s had"} no readable metadata to begin with.`,
      );
    }
    notes.push(
      "Removal works by re-encoding the pixel data into a fresh container, so no ancillary chunk survives.",
    );

    const summary =
      sensitiveCount > 0
        ? `Removed metadata from ${files.length} image${files.length === 1 ? "" : "s"}, including ${sensitiveCount} identifying tag${sensitiveCount === 1 ? "" : "s"}.`
        : `Removed metadata from ${files.length} image${files.length === 1 ? "" : "s"}.`;

    return { files, values, summary, notes };
  },
};

export const imageTools: Tool[] = [imageCompress, imageConvert, imageResize, imageStripMetadata];
