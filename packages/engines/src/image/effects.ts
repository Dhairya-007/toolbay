import {
  bool, humanBytes, num, reExtension, sniffMime, str, suffixName,
  type OutputFile, type Tool, type ToolResult,
} from "@toolbay/toolkit";
import { decode, encode, flatten, scaleTo, type EncoderKey, type Raster } from "../raster.ts";
import {
  adjust, blur, difference, filter, grain, sharpen, toAscii, vignette,
  type FilterName, type Pixels,
} from "./pixels.ts";

const ACCEPT = ["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif", "image/bmp"];
const ext = (mime: string) => ({ "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png", "image/avif": "avif" }[mime] ?? "png");
const keep = (mime: string): EncoderKey => (mime === "image/jpeg" ? "jpeg" : mime === "image/webp" ? "webp" : "png");

function ctx(r: Raster): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const g = (r.canvas as HTMLCanvasElement).getContext("2d") as CanvasRenderingContext2D | null;
  if (!g) throw new Error("Could not acquire a 2D context");
  return g;
}

/** Read the pixels, hand them to a transform, write them back. */
async function transform(
  bytes: Uint8Array,
  name: string,
  fn: (px: Pixels) => Pixels,
  quality = 92,
): Promise<OutputFile> {
  const mime = sniffMime(bytes, name);
  const raster = await decode(bytes, mime);
  const g = ctx(raster);
  const px = g.getImageData(0, 0, raster.width, raster.height);
  g.putImageData(fn(px), 0, 0);
  const out = await encode(keep(mime) === "jpeg" ? flatten(raster, "#ffffff") : raster, keep(mime), quality);
  return { name: reExtension(name, ext(out.mime)), type: out.mime, bytes: out.bytes };
}

const parseHex = (s: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(s.trim());
  if (!m) throw new Error(`"${s}" is not a six-digit hex colour.`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/* ----------------------------------------------------------------- adjust */

export const imageAdjust: Tool = {
  id: "image-adjust",
  name: "Image Adjustments",
  blurb: "Brightness, contrast, saturation, hue and gamma - applied to a whole batch at once.",
  category: "image",
  tags: ["batch"],
  icon: "SlidersHorizontal",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 100, accept: ACCEPT },
  params: [
    { kind: "number", id: "brightness", label: "Brightness", min: -100, max: 100, default: 0 },
    { kind: "number", id: "contrast", label: "Contrast", min: -100, max: 100, default: 0 },
    { kind: "number", id: "saturation", label: "Saturation", min: -100, max: 100, default: 0, hint: "-100 is fully grey." },
    { kind: "number", id: "hue", label: "Hue rotation", min: -180, max: 180, default: 0, unit: "deg" },
    { kind: "number", id: "gamma", label: "Gamma", min: 0.2, max: 3, step: 0.05, default: 1, hint: "Below 1 lifts the shadows; above 1 deepens them." },
  ],
  agent: {
    verbs: ["brighten", "adjust image", "contrast", "saturation", "darken", "exposure"],
    description: "Adjusts brightness, contrast, saturation, hue and gamma on one or more images.",
    consumes: ["image/"],
  },
  async run(input, params, c): Promise<ToolResult> {
    const a = {
      brightness: num(params, "brightness"), contrast: num(params, "contrast"),
      saturation: num(params, "saturation"), hue: num(params, "hue"), gamma: num(params, "gamma"),
    };
    const files: OutputFile[] = [];
    for (let i = 0; i < input.files.length; i++) {
      c.signal?.throwIfAborted();
      const f = input.files[i]!;
      c.onProgress?.(i / input.files.length, f.name);
      files.push(await transform(f.bytes, suffixName(f.name, "-adjusted"), (px) => adjust(px, a)));
    }
    c.onProgress?.(1);
    const changed = Object.entries(a).filter(([k, v]) => v !== (k === "gamma" ? 1 : 0));
    return {
      files,
      values: [{ label: "Applied", value: changed.length ? changed.map(([k, v]) => `${k} ${v > 0 && k !== "gamma" ? "+" : ""}${v}`).join(", ") : "nothing - every slider is at its default" }],
      summary: `Adjusted ${files.length} image${files.length === 1 ? "" : "s"}.`,
    };
  },
};

export const imageFilter: Tool = {
  id: "image-filter",
  name: "Image Filters",
  blurb: "Greyscale, sepia, invert, threshold, posterize and duotone, applied to a whole batch.",
  category: "image",
  tags: ["batch"],
  icon: "Contrast",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 100, accept: ACCEPT },
  params: [
    {
      kind: "select", id: "filter", label: "Filter", default: "grayscale",
      options: [
        { value: "grayscale", label: "Greyscale" }, { value: "sepia", label: "Sepia" },
        { value: "invert", label: "Invert" }, { value: "threshold", label: "Threshold - pure black and white" },
        { value: "posterize", label: "Posterize - reduce to n levels" }, { value: "duotone", label: "Duotone" },
      ],
    },
    { kind: "number", id: "level", label: "Threshold", min: 0, max: 255, default: 128, visibleWhen: { param: "filter", equals: "threshold" } },
    { kind: "number", id: "steps", label: "Levels", min: 2, max: 32, default: 5, visibleWhen: { param: "filter", equals: "posterize" } },
    { kind: "text", id: "shadow", label: "Shadow colour", default: "#1a1a3a", visibleWhen: { param: "filter", equals: "duotone" } },
    { kind: "text", id: "highlight", label: "Highlight colour", default: "#ffd166", visibleWhen: { param: "filter", equals: "duotone" } },
  ],
  agent: {
    verbs: ["grayscale", "greyscale", "black and white", "sepia", "invert image", "duotone", "posterize", "threshold"],
    description: "Applies a colour filter: greyscale, sepia, invert, threshold, posterize or duotone.",
    asks: ["filter"],
    consumes: ["image/"],
  },
  async run(input, params, c): Promise<ToolResult> {
    const name = str(params, "filter") as FilterName;
    const opts = {
      level: num(params, "level"),
      steps: Math.max(2, Math.round(num(params, "steps"))),
      shadow: parseHex(str(params, "shadow")),
      highlight: parseHex(str(params, "highlight")),
    };
    const files: OutputFile[] = [];
    for (let i = 0; i < input.files.length; i++) {
      c.signal?.throwIfAborted();
      const f = input.files[i]!;
      c.onProgress?.(i / input.files.length, f.name);
      files.push(await transform(f.bytes, suffixName(f.name, `-${name}`), (px) => filter(px, name, opts)));
    }
    c.onProgress?.(1);
    return { files, values: [{ label: "Filter", value: name }], summary: `Applied ${name} to ${files.length} image${files.length === 1 ? "" : "s"}.` };
  },
};

export const imageBlur: Tool = {
  id: "image-blur",
  name: "Blur an Image",
  blurb: "Gaussian-style blur over a whole image, at any radius, without the cost growing with it.",
  category: "image",
  tags: ["batch"],
  icon: "Droplet",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 50, accept: ACCEPT },
  params: [
    { kind: "number", id: "radius", label: "Radius", min: 1, max: 80, default: 8, unit: "px" },
    { kind: "number", id: "passes", label: "Quality", min: 1, max: 5, default: 3, hint: "Each pass makes the blur rounder. Three is indistinguishable from a true Gaussian." },
  ],
  agent: {
    verbs: ["blur image", "soften", "gaussian blur", "blur whole image"],
    description: "Blurs an entire image. Use the Blur & Censor tool instead to obscure one region.",
    consumes: ["image/"],
  },
  async run(input, params, c): Promise<ToolResult> {
    const radius = Math.round(num(params, "radius"));
    const passes = Math.round(num(params, "passes"));
    const files: OutputFile[] = [];
    for (let i = 0; i < input.files.length; i++) {
      c.signal?.throwIfAborted();
      const f = input.files[i]!;
      c.onProgress?.(i / input.files.length, f.name);
      files.push(await transform(f.bytes, suffixName(f.name, "-blurred"), (px) => blur(px, radius, passes)));
    }
    c.onProgress?.(1);
    return {
      files,
      values: [{ label: "Radius", value: `${radius}px, ${passes} passes` }],
      summary: `Blurred ${files.length} image${files.length === 1 ? "" : "s"}.`,
      notes: ["A separable box blur run three times. It approximates a Gaussian closely and costs the same at radius 80 as at radius 2, where a true convolution would be 6400 multiplies per pixel."],
    };
  },
};

export const imageSharpen: Tool = {
  id: "image-sharpen",
  name: "Sharpen an Image",
  blurb: "Unsharp mask with a noise threshold, so detail is enhanced without amplifying grain.",
  category: "image",
  tags: ["batch"],
  icon: "Focus",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 50, accept: ACCEPT },
  params: [
    { kind: "number", id: "amount", label: "Amount", min: 10, max: 300, default: 80, unit: "%" },
    { kind: "number", id: "radius", label: "Radius", min: 1, max: 10, default: 2, unit: "px" },
    { kind: "number", id: "threshold", label: "Noise threshold", min: 0, max: 60, default: 6, hint: "Differences smaller than this are left alone - it is what stops sharpening from amplifying sensor noise." },
  ],
  agent: {
    verbs: ["sharpen", "unsharp", "enhance detail", "make sharper"],
    description: "Sharpens an image with an unsharp mask and a noise threshold.",
    consumes: ["image/"],
  },
  async run(input, params, c): Promise<ToolResult> {
    const amount = num(params, "amount");
    const radius = num(params, "radius");
    const threshold = num(params, "threshold");
    const files: OutputFile[] = [];
    for (let i = 0; i < input.files.length; i++) {
      c.signal?.throwIfAborted();
      const f = input.files[i]!;
      c.onProgress?.(i / input.files.length, f.name);
      files.push(await transform(f.bytes, suffixName(f.name, "-sharp"), (px) => sharpen(px, amount, radius, threshold), 95));
    }
    c.onProgress?.(1);
    return {
      files,
      values: [{ label: "Settings", value: `${amount}% at ${radius}px, threshold ${threshold}` }],
      summary: `Sharpened ${files.length} image${files.length === 1 ? "" : "s"}.`,
      notes: ["Sharpening cannot recover detail that was never captured - it increases local contrast at edges so they read as crisper."],
    };
  },
};

export const imageVignette: Tool = {
  id: "image-vignette",
  name: "Vignette",
  blurb: "Darken the edges to draw the eye to the centre, with a smooth falloff and no visible ring.",
  category: "image",
  tags: [],
  icon: "Aperture",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 50, accept: ACCEPT },
  params: [
    { kind: "number", id: "amount", label: "Strength", min: 5, max: 100, default: 45, unit: "%" },
    { kind: "number", id: "size", label: "Clear area", min: 0, max: 90, default: 40, unit: "%", hint: "How much of the centre stays untouched." },
  ],
  agent: {
    verbs: ["vignette", "darken edges", "vignetting"],
    description: "Darkens the corners and edges of an image, falling off smoothly from a clear centre.",
    consumes: ["image/"],
  },
  async run(input, params, c): Promise<ToolResult> {
    const amount = num(params, "amount");
    const size = num(params, "size");
    const files: OutputFile[] = [];
    for (let i = 0; i < input.files.length; i++) {
      c.signal?.throwIfAborted();
      const f = input.files[i]!;
      c.onProgress?.(i / input.files.length, f.name);
      files.push(await transform(f.bytes, suffixName(f.name, "-vignette"), (px) => vignette(px, amount, size)));
    }
    c.onProgress?.(1);
    return { files, values: [{ label: "Vignette", value: `${amount}% from ${size}%` }], summary: `Added a vignette to ${files.length} image${files.length === 1 ? "" : "s"}.` };
  },
};

export const imageGrain: Tool = {
  id: "image-grain",
  name: "Add Film Grain",
  blurb: "Add monochrome or colour noise, which also helps hide banding in flat gradients.",
  category: "image",
  tags: [],
  icon: "Grip",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 50, accept: ACCEPT },
  params: [
    { kind: "number", id: "amount", label: "Amount", min: 1, max: 100, default: 20, unit: "%" },
    { kind: "toggle", id: "monochrome", label: "Monochrome grain", default: true, hint: "Per-channel noise reads as digital artefacts; monochrome reads as film." },
  ],
  agent: {
    verbs: ["grain", "film grain", "add noise", "noise"],
    description: "Adds film-style grain to an image.",
    consumes: ["image/"],
  },
  async run(input, params, c): Promise<ToolResult> {
    const amount = num(params, "amount");
    const mono = bool(params, "monochrome");
    const files: OutputFile[] = [];
    for (let i = 0; i < input.files.length; i++) {
      c.signal?.throwIfAborted();
      const f = input.files[i]!;
      c.onProgress?.(i / input.files.length, f.name);
      files.push(await transform(f.bytes, suffixName(f.name, "-grain"), (px) => grain(px, amount, mono), 95));
    }
    c.onProgress?.(1);
    return {
      files,
      values: [{ label: "Grain", value: `${amount}%, ${mono ? "monochrome" : "colour"}` }],
      summary: `Added grain to ${files.length} image${files.length === 1 ? "" : "s"}.`,
      notes: ["A little grain also masks the banding that appears when a smooth gradient is saved as 8-bit JPEG."],
    };
  },
};

export const imageAscii: Tool = {
  id: "image-ascii",
  name: "Image to ASCII Art",
  blurb: "Turn a picture into text, sampled by average brightness rather than point-sampled.",
  category: "image",
  tags: ["convert"],
  icon: "Type",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: ACCEPT },
  params: [
    { kind: "number", id: "columns", label: "Width", min: 20, max: 300, default: 100, unit: "chars" },
    {
      kind: "select", id: "ramp", label: "Character set", default: "standard",
      options: [
        { value: "standard", label: "Standard - 10 levels" },
        { value: "detailed", label: "Detailed - 70 levels" },
        { value: "blocks", label: "Block characters" },
        { value: "minimal", label: "Minimal - 5 levels" },
      ],
    },
    { kind: "toggle", id: "invert", label: "Invert", default: false, hint: "Turn on for light text on a dark background." },
  ],
  agent: {
    verbs: ["ascii art", "image to ascii", "ascii", "text art"],
    description: "Converts an image into ASCII art.",
    consumes: ["image/"],
  },
  async run(input, params, c): Promise<ToolResult> {
    const f = input.files[0];
    if (!f) throw new Error("Choose an image.");
    const ramps: Record<string, string> = {
      standard: " .:-=+*#%@",
      detailed: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
      blocks: " ░▒▓█",
      minimal: " .oO@",
    };
    const columns = Math.round(num(params, "columns"));
    const raster = await decode(f.bytes, sniffMime(f.bytes, f.name));
    // Downscale first: averaging a 50-megapixel image per cell is wasted work.
    const small = raster.width > columns * 4 ? scaleTo(raster, columns * 4, (raster.height / raster.width) * columns * 4) : raster;
    const g = ctx(small);
    const art = toAscii(g.getImageData(0, 0, small.width, small.height), columns, ramps[str(params, "ramp")]!, bool(params, "invert"));
    c.onProgress?.(1);
    return {
      files: [{ name: reExtension(f.name, "txt"), type: "text/plain", bytes: new TextEncoder().encode(art) }],
      values: [{ label: "ASCII", value: `${columns} x ${art.split("\n").length} characters`, detail: art }],
      summary: `Rendered as ${columns} columns of ASCII.`,
      notes: ["Each character averages its whole cell rather than sampling one pixel, which is why fine detail reads as shading instead of noise.", "Display in a monospace font or the proportions collapse."],
    };
  },
};

export const imageCompare: Tool = {
  id: "image-compare",
  name: "Compare Two Images",
  blurb: "Find what changed between two images, with the differences amplified so they are visible.",
  category: "image",
  tags: ["inspect"],
  icon: "SquareSplitHorizontal",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 2, max: 2, accept: ACCEPT },
  params: [],
  agent: {
    verbs: ["compare images", "image diff", "difference between images", "spot the difference"],
    description: "Compares two images of the same size and renders their pixel differences.",
    consumes: ["image/"],
  },
  async run(input, params, c): Promise<ToolResult> {
    void params;
    if (input.files.length !== 2) throw new Error("Choose exactly two images to compare.");
    const [fa, fb] = input.files as [typeof input.files[0], typeof input.files[0]];
    const ra = await decode(fa.bytes, sniffMime(fa.bytes, fa.name));
    const rb = await decode(fb.bytes, sniffMime(fb.bytes, fb.name));

    if (ra.width !== rb.width || ra.height !== rb.height) {
      throw new Error(
        `The images are different sizes: ${ra.width}x${ra.height} and ${rb.width}x${rb.height}. ` +
          `Resize one to match before comparing.`,
      );
    }

    const pa = ctx(ra).getImageData(0, 0, ra.width, ra.height);
    const pb = ctx(rb).getImageData(0, 0, rb.width, rb.height);
    const { diff, percent, changedPixels } = difference(pa, pb);

    ctx(ra).putImageData(diff, 0, 0);
    const out = await encode(ra, "png", 100);
    c.onProgress?.(1);

    const total = ra.width * ra.height;
    return {
      files: [{ name: "difference.png", type: out.mime, bytes: out.bytes }],
      values: [
        { label: "Identical", value: changedPixels === 0 ? "yes - the images match exactly" : "no" },
        { label: "Pixels changed", value: `${changedPixels.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} (${((changedPixels / total) * 100).toFixed(2)}%)` },
        { label: "Mean difference", value: `${percent.toFixed(3)}%` },
        { label: "Size", value: `${ra.width} x ${ra.height}` },
      ],
      summary: changedPixels === 0 ? "The two images are pixel-identical." : `${changedPixels.toLocaleString("en-US")} pixels differ.`,
      notes: ["Differences in the output are multiplied by four so a subtle change is actually visible. Black means identical."],
    };
  },
};

export const imageSplit: Tool = {
  id: "image-split",
  name: "Split an Image into Tiles",
  blurb: "Slice an image into a grid - for an Instagram carousel, a sprite sheet or a puzzle.",
  category: "image",
  tags: ["social"],
  icon: "Grid3x3",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: ACCEPT },
  params: [
    { kind: "number", id: "cols", label: "Columns", min: 1, max: 12, default: 3 },
    { kind: "number", id: "rows", label: "Rows", min: 1, max: 12, default: 1 },
    {
      kind: "select", id: "format", label: "Output format", default: "png",
      options: [{ value: "png", label: "PNG" }, { value: "jpeg", label: "JPEG" }, { value: "webp", label: "WebP" }],
    },
  ],
  agent: {
    verbs: ["split image", "slice image", "tiles", "carousel", "cut image into"],
    description: "Slices one image into a grid of separate images.",
    asks: ["cols", "rows"],
    consumes: ["image/"],
  },
  async run(input, params, c): Promise<ToolResult> {
    const f = input.files[0];
    if (!f) throw new Error("Choose an image.");
    const cols = Math.round(num(params, "cols"));
    const rows = Math.round(num(params, "rows"));
    const format = str(params, "format") as EncoderKey;

    const src = await decode(f.bytes, sniffMime(f.bytes, f.name));
    const tw = Math.floor(src.width / cols);
    const th = Math.floor(src.height / rows);
    if (tw < 1 || th < 1) throw new Error(`A ${cols} by ${rows} grid would make tiles smaller than a pixel.`);

    const files: OutputFile[] = [];
    const stem = f.name.replace(/\.[^.]+$/, "");

    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        c.signal?.throwIfAborted();
        c.onProgress?.((r * cols + col) / (rows * cols));
        const canvas = typeof OffscreenCanvas !== "undefined"
          ? new OffscreenCanvas(tw, th)
          : Object.assign(document.createElement("canvas"), { width: tw, height: th });
        const g = (canvas as HTMLCanvasElement).getContext("2d")!;
        g.drawImage(src.canvas as CanvasImageSource, col * tw, r * th, tw, th, 0, 0, tw, th);
        const enc = await encode({ width: tw, height: th, canvas }, format, 92);
        files.push({
          // Row-major numbering, so the natural file order rebuilds the grid.
          name: `${stem}-${String(r + 1).padStart(2, "0")}-${String(col + 1).padStart(2, "0")}.${ext(enc.mime)}`,
          type: enc.mime,
          bytes: enc.bytes,
        });
      }
    }
    c.onProgress?.(1);

    return {
      files,
      values: [
        { label: "Tiles", value: `${cols} x ${rows} = ${files.length}` },
        { label: "Tile size", value: `${tw} x ${th}` },
        { label: "Total", value: humanBytes(files.reduce((a, b) => a + b.bytes.byteLength, 0)) },
      ],
      summary: `Split into ${files.length} tiles of ${tw}x${th}.`,
      notes: [
        src.width % cols || src.height % rows
          ? `The image does not divide evenly, so up to ${src.width % cols}px on the right and ${src.height % rows}px at the bottom are dropped.`
          : "The image divided evenly - no pixels were lost.",
        "Files are named row-column, so sorting them by name rebuilds the grid.",
      ],
    };
  },
};

export const imageIco: Tool = {
  id: "image-ico",
  name: "PNG to ICO Converter",
  blurb: "Make a Windows .ico from any image, with every size embedded in one file.",
  category: "image",
  tags: ["convert", "web"],
  icon: "AppWindow",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: ACCEPT },
  params: [
    {
      kind: "select", id: "sizes", label: "Sizes to include", default: "standard",
      options: [
        { value: "standard", label: "16, 32, 48 - the usual set" },
        { value: "full", label: "16, 24, 32, 48, 64, 128, 256" },
        { value: "single", label: "256 only" },
      ],
    },
  ],
  agent: {
    verbs: ["ico", "png to ico", "make icon", "windows icon"],
    description: "Converts an image into a multi-resolution Windows ICO file.",
    consumes: ["image/"],
  },
  async run(input, params, c): Promise<ToolResult> {
    const f = input.files[0];
    if (!f) throw new Error("Choose an image.");
    const sets: Record<string, number[]> = {
      standard: [16, 32, 48],
      full: [16, 24, 32, 48, 64, 128, 256],
      single: [256],
    };
    const sizes = sets[str(params, "sizes")]!;
    const src = await decode(f.bytes, sniffMime(f.bytes, f.name));

    // Square it first, so no size distorts.
    const side = Math.min(src.width, src.height);
    const sq = typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(side, side)
      : Object.assign(document.createElement("canvas"), { width: side, height: side });
    const sg = (sq as HTMLCanvasElement).getContext("2d")!;
    sg.drawImage(src.canvas as CanvasImageSource, Math.round((src.width - side) / 2), Math.round((src.height - side) / 2), side, side, 0, 0, side, side);
    const square: Raster = { width: side, height: side, canvas: sq };

    const parts: Array<{ size: number; png: Uint8Array }> = [];
    for (let i = 0; i < sizes.length; i++) {
      c.onProgress?.(i / sizes.length);
      const s = sizes[i]!;
      const enc = await encode(scaleTo(square, s, s), "png", 100);
      parts.push({ size: s, png: enc.bytes });
    }

    // ICO container: a 6-byte header, a 16-byte directory entry per image,
    // then the PNG payloads.
    const headerSize = 6 + parts.length * 16;
    const total = headerSize + parts.reduce((a, b) => a + b.png.byteLength, 0);
    const buf = new Uint8Array(total);
    const view = new DataView(buf.buffer);
    view.setUint16(0, 0, true);
    view.setUint16(2, 1, true);
    view.setUint16(4, parts.length, true);

    let offset = headerSize;
    parts.forEach((p, i) => {
      const e = 6 + i * 16;
      // 256 is stored as 0: the field is a single byte.
      buf[e] = p.size >= 256 ? 0 : p.size;
      buf[e + 1] = p.size >= 256 ? 0 : p.size;
      view.setUint16(e + 4, 1, true);
      view.setUint16(e + 6, 32, true);
      view.setUint32(e + 8, p.png.byteLength, true);
      view.setUint32(e + 12, offset, true);
      buf.set(p.png, offset);
      offset += p.png.byteLength;
    });

    c.onProgress?.(1);
    return {
      files: [{ name: reExtension(f.name, "ico"), type: "image/x-icon", bytes: buf }],
      values: [
        { label: "Sizes", value: sizes.join(", ") },
        { label: "File size", value: humanBytes(buf.byteLength) },
      ],
      summary: `Built an ICO with ${sizes.length} resolution${sizes.length === 1 ? "" : "s"}.`,
      notes: side < Math.max(...sizes)
        ? [`Your source is ${side}px square, so the larger sizes were upscaled and will look soft.`]
        : undefined,
    };
  },
};

export const effectTools: Tool[] = [
  imageAdjust, imageFilter, imageBlur, imageSharpen, imageVignette,
  imageGrain, imageAscii, imageCompare, imageSplit, imageIco,
];
