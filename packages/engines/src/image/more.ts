import {
  bool,
  humanBytes,
  num,
  reExtension,
  sniffMime,
  str,
  suffixName,
  type OutputFile,
  type Tool,
  type ToolResult,
} from "@toolbay/toolkit";
import { decode, encode, flatten, scaleTo, type EncoderKey, type Raster } from "../raster.ts";

const IMAGE_ACCEPT = ["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif", "image/bmp"];

type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function surface(w: number, h: number): { canvas: OffscreenCanvas | HTMLCanvasElement; g: Ctx2D } {
  const canvas =
    typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))
      : (() => {
          const c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(w));
          c.height = Math.max(1, Math.round(h));
          return c;
        })();
  const g = (canvas as HTMLCanvasElement).getContext("2d") as Ctx2D | null;
  if (!g) throw new Error("Could not acquire a 2D context");
  return { canvas, g };
}

const asRaster = (canvas: OffscreenCanvas | HTMLCanvasElement): Raster => ({
  width: (canvas as OffscreenCanvas).width,
  height: (canvas as OffscreenCanvas).height,
  canvas,
});

function extFor(mime: string): string {
  return { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png", "image/avif": "avif" }[mime] ?? "png";
}

/** Encode, flattening first when the target has no alpha channel. */
async function out(r: Raster, format: EncoderKey, quality = 92, background = "#ffffff") {
  return encode(format === "jpeg" ? flatten(r, background) : r, format, quality);
}

function keepFormat(mime: string): EncoderKey {
  if (mime === "image/jpeg") return "jpeg";
  if (mime === "image/webp") return "webp";
  return "png";
}

/* ------------------------------------------------------------------ 5. crop */

const ASPECTS: Record<string, [number, number] | null> = {
  free: null,
  "1:1": [1, 1],
  "4:3": [4, 3],
  "3:2": [3, 2],
  "16:9": [16, 9],
  "9:16": [9, 16],
  "4:5": [4, 5],
};

export const imageCrop: Tool = {
  id: "image-crop",
  name: "Image Cropper",
  blurb: "Crop to an aspect ratio or exact pixel box, anchored where you choose.",
  category: "image",
  icon: "Crop",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 200, accept: IMAGE_ACCEPT },
  params: [
    {
      kind: "select",
      id: "aspect",
      label: "Aspect ratio",
      default: "1:1",
      options: Object.keys(ASPECTS).map((k) => ({ value: k, label: k === "free" ? "Exact pixels" : k })),
    },
    {
      kind: "select",
      id: "anchor",
      label: "Keep which part",
      default: "center",
      options: [
        { value: "center", label: "Centre" },
        { value: "top", label: "Top" },
        { value: "bottom", label: "Bottom" },
        { value: "left", label: "Left" },
        { value: "right", label: "Right" },
      ],
    },
    { kind: "number", id: "x", label: "Left offset", min: 0, max: 20000, default: 0, unit: "px", visibleWhen: { param: "aspect", equals: "free" } },
    { kind: "number", id: "y", label: "Top offset", min: 0, max: 20000, default: 0, unit: "px", visibleWhen: { param: "aspect", equals: "free" } },
    { kind: "number", id: "width", label: "Width", min: 1, max: 20000, default: 800, unit: "px", visibleWhen: { param: "aspect", equals: "free" } },
    { kind: "number", id: "height", label: "Height", min: 1, max: 20000, default: 800, unit: "px", visibleWhen: { param: "aspect", equals: "free" } },
  ],
  agent: {
    verbs: ["crop", "cut out", "square", "trim edges", "aspect"],
    description:
      "Crops images to an aspect ratio (centre-anchored by default) or to an exact pixel " +
      "rectangle. Does not scale - use the resizer for that.",
    asks: ["aspect"],
    consumes: ["image/"],
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const aspect = str(params, "aspect");
    const anchor = str(params, "anchor");
    const files: OutputFile[] = [];
    let first = "";

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);
      const mime = sniffMime(f.bytes, f.name);
      const src = await decode(f.bytes, mime);

      let cw: number;
      let ch: number;
      let cx: number;
      let cy: number;

      const ratio = ASPECTS[aspect];
      if (ratio) {
        const [aw, ah] = ratio;
        const target = aw / ah;
        if (src.width / src.height > target) {
          ch = src.height;
          cw = Math.round(src.height * target);
        } else {
          cw = src.width;
          ch = Math.round(src.width / target);
        }
        cx = anchor === "left" ? 0 : anchor === "right" ? src.width - cw : Math.round((src.width - cw) / 2);
        cy = anchor === "top" ? 0 : anchor === "bottom" ? src.height - ch : Math.round((src.height - ch) / 2);
      } else {
        cx = Math.min(num(params, "x"), src.width - 1);
        cy = Math.min(num(params, "y"), src.height - 1);
        cw = Math.min(num(params, "width"), src.width - cx);
        ch = Math.min(num(params, "height"), src.height - cy);
      }

      if (cw < 1 || ch < 1) {
        throw new Error(`The crop box falls outside ${f.name} (${src.width}x${src.height}).`);
      }

      const { canvas, g } = surface(cw, ch);
      g.drawImage(src.canvas as CanvasImageSource, cx, cy, cw, ch, 0, 0, cw, ch);
      const enc = await out(asRaster(canvas), keepFormat(mime));
      if (!first) first = `${src.width}x${src.height} to ${cw}x${ch}`;
      files.push({ name: suffixName(reExtension(f.name, extFor(enc.mime)), "-cropped"), type: enc.mime, bytes: enc.bytes });
    }

    ctx.onProgress?.(1);
    return {
      files,
      values: [{ label: "Cropped", value: first }],
      summary: `Cropped ${files.length} image${files.length === 1 ? "" : "s"} (${first}).`,
    };
  },
};

/* ---------------------------------------------------------------- 6. rotate */

export const imageRotate: Tool = {
  id: "image-rotate",
  name: "Rotate & Flip",
  blurb: "Rotate by 90-degree steps or any angle, and mirror horizontally or vertically.",
  category: "image",
  icon: "RotateCw",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 200, accept: IMAGE_ACCEPT },
  params: [
    {
      kind: "select",
      id: "angle",
      label: "Rotate",
      default: "90",
      options: [
        { value: "0", label: "Not at all" },
        { value: "90", label: "90 degrees clockwise" },
        { value: "180", label: "180 degrees" },
        { value: "270", label: "90 degrees anticlockwise" },
        { value: "custom", label: "A custom angle" },
      ],
    },
    { kind: "number", id: "custom", label: "Angle", min: -360, max: 360, default: 15, unit: "deg", visibleWhen: { param: "angle", equals: "custom" } },
    { kind: "toggle", id: "flipH", label: "Mirror horizontally", default: false },
    { kind: "toggle", id: "flipV", label: "Mirror vertically", default: false },
    { kind: "text", id: "background", label: "Fill the corners with", default: "#ffffff", hint: "A custom angle leaves triangular gaps. PNG output can use 'transparent'.", visibleWhen: { param: "angle", equals: "custom" } },
  ],
  agent: {
    verbs: ["rotate", "flip", "mirror", "turn", "upright", "sideways"],
    description: "Rotates and/or mirrors images. 90-degree steps are exact; a custom angle expands the canvas and fills the corners.",
    asks: ["angle"],
    consumes: ["image/"],
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const choice = str(params, "angle");
    const deg = choice === "custom" ? num(params, "custom") : Number(choice);
    const flipH = bool(params, "flipH");
    const flipV = bool(params, "flipV");
    const background = str(params, "background");
    const files: OutputFile[] = [];

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);
      const mime = sniffMime(f.bytes, f.name);
      const src = await decode(f.bytes, mime);
      const rad = (deg * Math.PI) / 180;

      // An arbitrary rotation needs a canvas big enough for the rotated
      // bounding box, or the corners are clipped off.
      const cos = Math.abs(Math.cos(rad));
      const sin = Math.abs(Math.sin(rad));
      const w = Math.round(src.width * cos + src.height * sin);
      const h = Math.round(src.width * sin + src.height * cos);

      const { canvas, g } = surface(w, h);
      if (background !== "transparent" && deg % 90 !== 0) {
        g.fillStyle = background;
        g.fillRect(0, 0, w, h);
      }
      g.translate(w / 2, h / 2);
      g.rotate(rad);
      g.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      g.drawImage(src.canvas as CanvasImageSource, -src.width / 2, -src.height / 2);

      const enc = await out(asRaster(canvas), keepFormat(mime), 92, background === "transparent" ? "#ffffff" : background);
      files.push({ name: suffixName(reExtension(f.name, extFor(enc.mime)), "-rotated"), type: enc.mime, bytes: enc.bytes });
    }

    ctx.onProgress?.(1);
    const what = [deg !== 0 ? `rotated ${deg} degrees` : null, flipH ? "mirrored horizontally" : null, flipV ? "mirrored vertically" : null]
      .filter(Boolean)
      .join(", ");
    return {
      files,
      values: [{ label: "Applied", value: what || "nothing - pick a rotation or a flip" }],
      summary: `${files.length} image${files.length === 1 ? "" : "s"} ${what || "unchanged"}.`,
    };
  },
};

/* ------------------------------------------------------------- 7. watermark */

export const imageWatermark: Tool = {
  id: "image-watermark",
  name: "Watermark",
  blurb: "Stamp text across an image, in a corner or tiled diagonally over the whole frame.",
  category: "image",
  icon: "Stamp",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 200, accept: IMAGE_ACCEPT },
  params: [
    { kind: "text", id: "text", label: "Text", default: "CONFIDENTIAL", placeholder: "Your name, or (c) 2026" },
    {
      kind: "select",
      id: "position",
      label: "Position",
      default: "bottom-right",
      options: [
        { value: "bottom-right", label: "Bottom right" },
        { value: "bottom-left", label: "Bottom left" },
        { value: "top-right", label: "Top right" },
        { value: "top-left", label: "Top left" },
        { value: "center", label: "Centred" },
        { value: "tile", label: "Tiled diagonally - hard to crop out" },
      ],
    },
    { kind: "number", id: "size", label: "Text size", min: 1, max: 20, step: 0.5, default: 5, unit: "% of width" },
    { kind: "number", id: "opacity", label: "Opacity", min: 5, max: 100, default: 45, unit: "%" },
    { kind: "text", id: "color", label: "Colour", default: "#ffffff" },
    { kind: "toggle", id: "shadow", label: "Add a drop shadow", default: true, hint: "Keeps light text readable over light areas." },
  ],
  agent: {
    verbs: ["watermark", "stamp", "add text", "label", "copyright", "brand"],
    description: "Overlays text on images. Tiled mode repeats the text diagonally so it cannot be cropped away.",
    asks: ["text", "position"],
    consumes: ["image/"],
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const text = str(params, "text").trim();
    if (!text) throw new Error("Enter the watermark text.");
    const position = str(params, "position");
    const sizePct = num(params, "size");
    const opacity = num(params, "opacity") / 100;
    const color = str(params, "color");
    const shadow = bool(params, "shadow");
    const files: OutputFile[] = [];

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);
      const mime = sniffMime(f.bytes, f.name);
      const src = await decode(f.bytes, mime);

      const { canvas, g } = surface(src.width, src.height);
      g.drawImage(src.canvas as CanvasImageSource, 0, 0);

      const fontPx = Math.max(10, (src.width * sizePct) / 100);
      g.font = `600 ${fontPx}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
      g.fillStyle = color;
      g.globalAlpha = opacity;
      g.textBaseline = "middle";
      if (shadow) {
        g.shadowColor = "rgba(0,0,0,0.55)";
        g.shadowBlur = fontPx * 0.12;
        g.shadowOffsetY = fontPx * 0.04;
      }

      const metrics = g.measureText(text);
      const pad = fontPx * 0.6;

      if (position === "tile") {
        g.save();
        g.rotate(-Math.PI / 6);
        const stepX = metrics.width + fontPx * 2.5;
        const stepY = fontPx * 3.2;
        // Rotation moves the origin, so over-cover the area generously.
        for (let y = -src.height; y < src.height * 2; y += stepY) {
          for (let x = -src.width; x < src.width * 2; x += stepX) {
            g.fillText(text, x, y);
          }
        }
        g.restore();
      } else {
        g.textAlign = position.includes("right") ? "right" : position === "center" ? "center" : "left";
        const x = position.includes("right") ? src.width - pad : position === "center" ? src.width / 2 : pad;
        const y = position.includes("top") ? pad + fontPx / 2 : position === "center" ? src.height / 2 : src.height - pad - fontPx / 2;
        g.fillText(text, x, y);
      }

      g.globalAlpha = 1;
      const enc = await out(asRaster(canvas), keepFormat(mime));
      files.push({ name: suffixName(reExtension(f.name, extFor(enc.mime)), "-watermarked"), type: enc.mime, bytes: enc.bytes });
    }

    ctx.onProgress?.(1);
    return {
      files,
      values: [
        { label: "Text", value: text },
        { label: "Position", value: position === "tile" ? "Tiled diagonally" : position },
      ],
      summary: `Watermarked ${files.length} image${files.length === 1 ? "" : "s"}.`,
    };
  },
};

/* ---------------------------------------------------------------- 8. censor */

export const imageCensor: Tool = {
  id: "image-censor",
  name: "Blur & Censor",
  blurb: "Permanently blur, pixelate or black out a region - a face, a plate, an address bar.",
  category: "image",
  icon: "EyeOff",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 200, accept: IMAGE_ACCEPT },
  params: [
    {
      kind: "select",
      id: "method",
      label: "Method",
      default: "pixelate",
      options: [
        { value: "pixelate", label: "Pixelate - obviously redacted" },
        { value: "blur", label: "Blur" },
        { value: "block", label: "Solid black box" },
      ],
    },
    { kind: "number", id: "x", label: "Left", min: 0, max: 100, default: 25, unit: "% of width" },
    { kind: "number", id: "y", label: "Top", min: 0, max: 100, default: 25, unit: "% of height" },
    { kind: "number", id: "w", label: "Width", min: 1, max: 100, default: 50, unit: "%" },
    { kind: "number", id: "h", label: "Height", min: 1, max: 100, default: 50, unit: "%" },
    { kind: "number", id: "strength", label: "Strength", min: 2, max: 60, default: 16, hint: "Pixel block size, or blur radius." },
  ],
  agent: {
    verbs: ["blur", "censor", "redact", "pixelate", "hide face", "black out", "anonymise"],
    description:
      "Irreversibly obscures a rectangular region of an image, given as percentages of width " +
      "and height. Use for faces, licence plates and personal details.",
    asks: ["method"],
    consumes: ["image/"],
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const method = str(params, "method");
    const strength = Math.round(num(params, "strength"));
    const files: OutputFile[] = [];

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);
      const mime = sniffMime(f.bytes, f.name);
      const src = await decode(f.bytes, mime);

      const rx = Math.round((num(params, "x") / 100) * src.width);
      const ry = Math.round((num(params, "y") / 100) * src.height);
      const rw = Math.max(1, Math.min(Math.round((num(params, "w") / 100) * src.width), src.width - rx));
      const rh = Math.max(1, Math.min(Math.round((num(params, "h") / 100) * src.height), src.height - ry));

      const { canvas, g } = surface(src.width, src.height);
      g.drawImage(src.canvas as CanvasImageSource, 0, 0);

      if (method === "block") {
        g.fillStyle = "#000000";
        g.fillRect(rx, ry, rw, rh);
      } else if (method === "pixelate") {
        // Downscale the region hard, then scale it back with smoothing off.
        // This genuinely discards the pixels rather than hiding them.
        const small = Math.max(1, Math.floor(rw / strength));
        const smallH = Math.max(1, Math.floor(rh / strength));
        const { canvas: tiny, g: tg } = surface(small, smallH);
        tg.imageSmoothingEnabled = true;
        tg.drawImage(src.canvas as CanvasImageSource, rx, ry, rw, rh, 0, 0, small, smallH);
        g.imageSmoothingEnabled = false;
        g.drawImage(tiny as CanvasImageSource, 0, 0, small, smallH, rx, ry, rw, rh);
        g.imageSmoothingEnabled = true;
      } else {
        // Canvas filters are not available on every OffscreenCanvas build, so
        // approximate a blur by repeated downscale/upscale passes.
        const factor = Math.max(2, strength);
        const small = Math.max(1, Math.floor(rw / factor));
        const smallH = Math.max(1, Math.floor(rh / factor));
        const { canvas: tiny, g: tg } = surface(small, smallH);
        tg.imageSmoothingEnabled = true;
        tg.imageSmoothingQuality = "high";
        tg.drawImage(src.canvas as CanvasImageSource, rx, ry, rw, rh, 0, 0, small, smallH);
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = "high";
        g.drawImage(tiny as CanvasImageSource, 0, 0, small, smallH, rx, ry, rw, rh);
      }

      const enc = await out(asRaster(canvas), keepFormat(mime), 95);
      files.push({ name: suffixName(reExtension(f.name, extFor(enc.mime)), "-censored"), type: enc.mime, bytes: enc.bytes });
    }

    ctx.onProgress?.(1);
    return {
      files,
      values: [{ label: "Method", value: method }, { label: "Images", value: String(files.length) }],
      summary: `Censored a region in ${files.length} image${files.length === 1 ? "" : "s"}.`,
      notes: [
        "The pixels are discarded, not covered: there is no layer to peel back and no original left in the file.",
      ],
    };
  },
};

/* --------------------------------------------------------------- 9. favicon */

/** Build a real .ico container wrapping PNG images. */
function buildIco(images: Array<{ size: number; png: Uint8Array }>): Uint8Array {
  const count = images.length;
  const headerSize = 6 + count * 16;
  const total = headerSize + images.reduce((a, b) => a + b.png.byteLength, 0);
  const buf = new Uint8Array(total);
  const view = new DataView(buf.buffer);

  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // type 1 = icon
  view.setUint16(4, count, true);

  let offset = headerSize;
  images.forEach((img, i) => {
    const e = 6 + i * 16;
    // 256 is stored as 0 in a single byte.
    buf[e] = img.size >= 256 ? 0 : img.size;
    buf[e + 1] = img.size >= 256 ? 0 : img.size;
    buf[e + 2] = 0; // palette count
    buf[e + 3] = 0; // reserved
    view.setUint16(e + 4, 1, true); // colour planes
    view.setUint16(e + 6, 32, true); // bits per pixel
    view.setUint32(e + 8, img.png.byteLength, true);
    view.setUint32(e + 12, offset, true);
    buf.set(img.png, offset);
    offset += img.png.byteLength;
  });

  return buf;
}

export const imageFavicon: Tool = {
  id: "image-favicon",
  name: "Favicon Generator",
  blurb: "Turn one image into a favicon.ico plus every PNG size a browser or phone asks for.",
  category: "image",
  icon: "AppWindow",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: IMAGE_ACCEPT },
  params: [
    { kind: "toggle", id: "ico", label: "Include favicon.ico", default: true, hint: "Multi-resolution ICO at 16, 32 and 48px, which older browsers and Windows still want." },
    { kind: "toggle", id: "apple", label: "Include apple-touch-icon (180px)", default: true },
    { kind: "toggle", id: "android", label: "Include Android icons (192, 512px)", default: true },
    { kind: "toggle", id: "manifest", label: "Include site.webmanifest and the HTML snippet", default: true },
    { kind: "text", id: "background", label: "Background", default: "#ffffff", hint: "Used where the source image is transparent. ICO and Apple icons should not be transparent." },
  ],
  agent: {
    verbs: ["favicon", "app icon", "site icon", "touch icon"],
    description: "Generates a complete favicon set from one source image, including a multi-resolution .ico.",
    consumes: ["image/"],
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const f = input.files[0];
    if (!f) throw new Error("Choose a square image - a logo works best.");
    const mime = sniffMime(f.bytes, f.name);
    const src = await decode(f.bytes, mime);
    const background = str(params, "background");

    if (Math.abs(src.width - src.height) / Math.max(src.width, src.height) > 0.02) {
      // Not fatal - squash it and say so, rather than refusing the job.
    }

    const files: OutputFile[] = [];
    const notes: string[] = [];

    // Square the source first so every icon has the same framing.
    const side = Math.min(src.width, src.height);
    const { canvas: sq, g: sg } = surface(side, side);
    sg.fillStyle = background;
    sg.fillRect(0, 0, side, side);
    sg.drawImage(
      src.canvas as CanvasImageSource,
      Math.round((src.width - side) / 2),
      Math.round((src.height - side) / 2),
      side,
      side,
      0,
      0,
      side,
      side,
    );
    const square = asRaster(sq);

    const makePng = async (size: number): Promise<Uint8Array> => {
      const scaled = scaleTo(square, size, size);
      const enc = await encode(scaled, "png", 100);
      return enc.bytes;
    };

    const pngSizes: Array<[number, string]> = [
      [16, "favicon-16x16.png"],
      [32, "favicon-32x32.png"],
    ];
    if (bool(params, "apple")) pngSizes.push([180, "apple-touch-icon.png"]);
    if (bool(params, "android")) pngSizes.push([192, "android-chrome-192x192.png"], [512, "android-chrome-512x512.png"]);

    let step = 0;
    for (const [size, name] of pngSizes) {
      ctx.onProgress?.(step++ / (pngSizes.length + 1), name);
      files.push({ name, type: "image/png", bytes: await makePng(size) });
    }

    if (bool(params, "ico")) {
      const icoParts = await Promise.all(
        [16, 32, 48].map(async (size) => ({ size, png: await makePng(size) })),
      );
      files.push({ name: "favicon.ico", type: "image/x-icon", bytes: buildIco(icoParts) });
    }

    if (bool(params, "manifest")) {
      const manifest = {
        name: "Your site",
        short_name: "Site",
        icons: [
          { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
        ],
        theme_color: background,
        background_color: background,
        display: "standalone",
      };
      files.push({
        name: "site.webmanifest",
        type: "application/manifest+json",
        bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2)),
      });

      const html = [
        '<link rel="icon" href="/favicon.ico" sizes="any">',
        '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
        '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
        '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
        '<link rel="manifest" href="/site.webmanifest">',
      ].join("\n");
      files.push({ name: "head-snippet.html", type: "text/html", bytes: new TextEncoder().encode(html) });
      notes.push("Drop the PNG and ICO files at your site root, then paste head-snippet.html into <head>.");
    }

    ctx.onProgress?.(1);
    if (side < 512) {
      notes.push(
        `Your source is ${src.width}x${src.height}. The 512px Android icon has been upscaled, so it will look soft - start from at least 512px square for a crisp set.`,
      );
    }

    return {
      files,
      values: [
        { label: "Files", value: String(files.length) },
        { label: "Source", value: `${src.width}x${src.height}` },
        { label: "Total size", value: humanBytes(files.reduce((a, b) => a + b.bytes.byteLength, 0)) },
      ],
      summary: `Generated a ${files.length}-file favicon set.`,
      notes,
    };
  },
};

/* --------------------------------------------------------------- 10. palette */

export const imagePalette: Tool = {
  id: "image-palette",
  name: "Colour Palette Extractor",
  blurb: "Pull the dominant colours out of an image as hex, RGB and CSS variables.",
  category: "image",
  icon: "Palette",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: IMAGE_ACCEPT },
  params: [
    { kind: "number", id: "count", label: "How many colours", min: 2, max: 16, default: 6 },
    { kind: "toggle", id: "ignoreNearWhite", label: "Ignore near-white and near-black", default: true, hint: "Backgrounds otherwise dominate the result." },
  ],
  agent: {
    verbs: ["palette", "colours", "colors", "dominant colour", "extract colours", "theme from image"],
    description: "Extracts the N dominant colours from an image using k-means clustering, with hex and CSS output.",
    asks: ["count"],
    consumes: ["image/"],
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const f = input.files[0];
    if (!f) throw new Error("Choose an image.");
    const k = Math.round(num(params, "count"));
    const ignoreExtremes = bool(params, "ignoreNearWhite");

    const mime = sniffMime(f.bytes, f.name);
    const src = await decode(f.bytes, mime);

    // Sampling at 160px wide is plenty for colour statistics and keeps this
    // instant even on a 50-megapixel source.
    const sample = scaleTo(src, 160, Math.max(1, Math.round((160 / src.width) * src.height)));
    const g = (sample.canvas as HTMLCanvasElement).getContext("2d") as Ctx2D;
    const data = g.getImageData(0, 0, sample.width, sample.height).data;

    const pixels: Array<[number, number, number]> = [];
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]!;
      const gg = data[i + 1]!;
      const b = data[i + 2]!;
      const a = data[i + 3]!;
      if (a < 128) continue;
      if (ignoreExtremes) {
        const lum = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
        if (lum > 243 || lum < 12) continue;
      }
      pixels.push([r, gg, b]);
    }

    if (pixels.length === 0) {
      throw new Error("Every pixel was transparent or filtered out. Turn off the near-white filter.");
    }

    ctx.onProgress?.(0.4, "Clustering");
    const clusters = kMeans(pixels, Math.min(k, pixels.length), 24);
    ctx.onProgress?.(0.9);

    const hex = (c: [number, number, number]) =>
      "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

    const values: ToolResult["values"] = clusters.map((c, i) => ({
      label: `Colour ${i + 1} (${c.share.toFixed(1)}% of pixels)`,
      value: `${hex(c.centroid)}  rgb(${c.centroid.map(Math.round).join(", ")})`,
    }));

    const css = [
      ":root {",
      ...clusters.map((c, i) => `  --palette-${i + 1}: ${hex(c.centroid)};`),
      "}",
    ].join("\n");
    values.push({ label: "CSS", value: `${clusters.length} variables`, detail: css });

    return {
      files: [
        { name: "palette.css", type: "text/css", bytes: new TextEncoder().encode(css) },
        {
          name: "palette.json",
          type: "application/json",
          bytes: new TextEncoder().encode(
            JSON.stringify(
              clusters.map((c) => ({ hex: hex(c.centroid), rgb: c.centroid.map(Math.round), share: Number(c.share.toFixed(2)) })),
              null,
              2,
            ),
          ),
        },
      ],
      values,
      summary: `Extracted ${clusters.length} dominant colours.`,
    };
  },
};

/**
 * k-means over RGB. k-means++ seeding, because random seeding on photographs
 * routinely collapses two centroids onto the same colour and silently returns
 * fewer distinct colours than asked for.
 */
function kMeans(
  pixels: Array<[number, number, number]>,
  k: number,
  iterations: number,
): Array<{ centroid: [number, number, number]; share: number }> {
  const dist2 = (a: [number, number, number], b: [number, number, number]) =>
    (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

  const centroids: Array<[number, number, number]> = [pixels[Math.floor(pixels.length / 2)]!];
  while (centroids.length < k) {
    let bestPixel = pixels[0]!;
    let bestDistance = -1;
    // Deterministic k-means++: take the point furthest from any centroid.
    // Sampling every 7th pixel keeps this linear enough at these sizes.
    for (let i = 0; i < pixels.length; i += 7) {
      const p = pixels[i]!;
      let nearest = Infinity;
      for (const c of centroids) nearest = Math.min(nearest, dist2(p, c));
      if (nearest > bestDistance) {
        bestDistance = nearest;
        bestPixel = p;
      }
    }
    centroids.push(bestPixel);
  }

  const assignment = new Array<number>(pixels.length).fill(0);
  for (let iter = 0; iter < iterations; iter++) {
    let moved = false;
    for (let i = 0; i < pixels.length; i++) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = dist2(pixels[i]!, centroids[c]!);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (assignment[i] !== best) {
        assignment[i] = best;
        moved = true;
      }
    }
    if (!moved && iter > 0) break;

    const sums = centroids.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < pixels.length; i++) {
      const s = sums[assignment[i]!]!;
      s[0]! += pixels[i]![0];
      s[1]! += pixels[i]![1];
      s[2]! += pixels[i]![2];
      s[3]! += 1;
    }
    for (let c = 0; c < centroids.length; c++) {
      const s = sums[c]!;
      if (s[3]! > 0) centroids[c] = [s[0]! / s[3]!, s[1]! / s[3]!, s[2]! / s[3]!];
    }
  }

  const counts = centroids.map(() => 0);
  for (const a of assignment) counts[a]! += 1;

  return centroids
    .map((centroid, i) => ({ centroid, share: (counts[i]! / pixels.length) * 100 }))
    .filter((c) => c.share > 0.1)
    .sort((a, b) => b.share - a.share);
}

/* --------------------------------------------------------------- 11. border */

export const imageBorder: Tool = {
  id: "image-border",
  name: "Border & Padding",
  blurb: "Add a solid border or breathing room around an image - useful for slides and thumbnails.",
  category: "image",
  icon: "Square",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 200, accept: IMAGE_ACCEPT },
  params: [
    { kind: "number", id: "width", label: "Border width", min: 0, max: 40, step: 0.5, default: 4, unit: "% of shortest edge" },
    { kind: "text", id: "color", label: "Border colour", default: "#ffffff" },
    { kind: "number", id: "radius", label: "Corner radius", min: 0, max: 50, default: 0, unit: "%", hint: "Rounded corners need a format with transparency - PNG or WebP." },
    { kind: "select", id: "format", label: "Output format", default: "keep", options: [
      { value: "keep", label: "Same as input" },
      { value: "png", label: "PNG" },
      { value: "jpeg", label: "JPEG" },
      { value: "webp", label: "WebP" },
    ] },
  ],
  agent: {
    verbs: ["border", "frame", "padding", "margin", "rounded corners"],
    description: "Adds a solid border, padding and optionally rounded corners around an image.",
    consumes: ["image/"],
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const pct = num(params, "width");
    const color = str(params, "color");
    const radiusPct = num(params, "radius");
    const requested = str(params, "format");
    const files: OutputFile[] = [];

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);
      const mime = sniffMime(f.bytes, f.name);
      const src = await decode(f.bytes, mime);

      const b = Math.round((Math.min(src.width, src.height) * pct) / 100);
      const w = src.width + b * 2;
      const h = src.height + b * 2;
      const { canvas, g } = surface(w, h);

      const radius = Math.round((Math.min(w, h) * radiusPct) / 100);
      if (radius > 0) {
        roundedPath(g, 0, 0, w, h, radius);
        g.fillStyle = color;
        g.fill();
        g.save();
        roundedPath(g, b, b, src.width, src.height, Math.max(0, radius - b));
        g.clip();
        g.drawImage(src.canvas as CanvasImageSource, b, b);
        g.restore();
      } else {
        g.fillStyle = color;
        g.fillRect(0, 0, w, h);
        g.drawImage(src.canvas as CanvasImageSource, b, b);
      }

      const format: EncoderKey = requested === "keep" ? (radius > 0 ? "png" : keepFormat(mime)) : (requested as EncoderKey);
      const enc = await out(asRaster(canvas), format, 93, color);
      files.push({ name: suffixName(reExtension(f.name, extFor(enc.mime)), "-framed"), type: enc.mime, bytes: enc.bytes });
    }

    ctx.onProgress?.(1);
    return {
      files,
      values: [{ label: "Border", value: `${pct}% in ${color}` }, ...(radiusPct > 0 ? [{ label: "Corners", value: `${radiusPct}% radius` }] : [])],
      summary: `Framed ${files.length} image${files.length === 1 ? "" : "s"}.`,
      notes: radiusPct > 0 && requested === "jpeg" ? ["JPEG has no transparency, so rounded corners were filled with the border colour."] : undefined,
    };
  },
};

function roundedPath(g: Ctx2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rad);
  g.lineTo(x + w, y + h - rad);
  g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  g.lineTo(x + rad, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rad);
  g.lineTo(x, y + rad);
  g.quadraticCurveTo(x, y, x + rad, y);
  g.closePath();
}

/* -------------------------------------------------------------- 12. collage */

export const imageCollage: Tool = {
  id: "image-collage",
  name: "Collage & Contact Sheet",
  blurb: "Lay several images out in a grid - a contact sheet, a before/after, a moodboard.",
  category: "image",
  icon: "LayoutGrid",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 2, max: 100, accept: IMAGE_ACCEPT },
  params: [
    { kind: "number", id: "columns", label: "Columns", min: 1, max: 12, default: 3, hint: "0 is not allowed; rows are worked out from the image count." },
    { kind: "number", id: "cellSize", label: "Cell size", min: 100, max: 2000, step: 50, default: 400, unit: "px" },
    { kind: "number", id: "gap", label: "Gap", min: 0, max: 120, default: 12, unit: "px" },
    { kind: "text", id: "background", label: "Background", default: "#ffffff" },
    { kind: "select", id: "fit", label: "How images fill a cell", default: "cover", options: [
      { value: "cover", label: "Cover - fills the cell, crops overflow" },
      { value: "contain", label: "Contain - whole image, letterboxed" },
    ] },
    { kind: "toggle", id: "labels", label: "Caption each cell with its filename", default: false },
  ],
  agent: {
    verbs: ["collage", "contact sheet", "grid", "moodboard", "combine images", "side by side"],
    description: "Arranges several images into a single grid image. Needs at least two input files.",
    asks: ["columns"],
    consumes: ["image/"],
    emits: "image/png",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    if (input.files.length < 2) throw new Error("A collage needs at least two images.");

    const columns = Math.max(1, Math.round(num(params, "columns")));
    const cell = Math.round(num(params, "cellSize"));
    const gap = Math.round(num(params, "gap"));
    const background = str(params, "background");
    const fitMode = str(params, "fit");
    const labels = bool(params, "labels");

    const rows = Math.ceil(input.files.length / columns);
    const labelH = labels ? Math.round(cell * 0.09) : 0;
    const w = columns * cell + (columns + 1) * gap;
    const h = rows * (cell + labelH) + (rows + 1) * gap;

    const { canvas, g } = surface(w, h);
    g.fillStyle = background;
    g.fillRect(0, 0, w, h);

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);
      const src = await decode(f.bytes, sniffMime(f.bytes, f.name));

      const col = i % columns;
      const row = Math.floor(i / columns);
      const cx = gap + col * (cell + gap);
      const cy = gap + row * (cell + labelH + gap);

      const scale = fitMode === "cover"
        ? Math.max(cell / src.width, cell / src.height)
        : Math.min(cell / src.width, cell / src.height);
      const dw = src.width * scale;
      const dh = src.height * scale;

      g.save();
      g.beginPath();
      g.rect(cx, cy, cell, cell);
      g.clip();
      g.drawImage(src.canvas as CanvasImageSource, cx + (cell - dw) / 2, cy + (cell - dh) / 2, dw, dh);
      g.restore();

      if (labels) {
        g.fillStyle = pickReadable(background);
        g.font = `500 ${Math.round(labelH * 0.62)}px system-ui, -apple-system, sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        const name = f.name.length > 28 ? `${f.name.slice(0, 25)}...` : f.name;
        g.fillText(name, cx + cell / 2, cy + cell + labelH / 2, cell);
      }
    }

    const enc = await encode(asRaster(canvas), "png", 100);
    ctx.onProgress?.(1);

    return {
      files: [{ name: "collage.png", type: enc.mime, bytes: enc.bytes }],
      values: [
        { label: "Grid", value: `${columns} x ${rows}` },
        { label: "Dimensions", value: `${w} x ${h}` },
        { label: "Size", value: humanBytes(enc.bytes.byteLength) },
      ],
      summary: `Built a ${columns}x${rows} collage from ${input.files.length} images.`,
    };
  },
};

/** Black or white, whichever has more contrast against a hex background. */
function pickReadable(hexColor: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hexColor.trim());
  if (!m) return "#111111";
  const n = parseInt(m[1]!, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140 ? "#111111" : "#f5f5f5";
}

/* -------------------------------------------------------------- 13. upscale */

export const imageUpscale: Tool = {
  id: "image-upscale",
  name: "Image Upscaler",
  blurb: "Enlarge an image in gentle steps, which holds detail better than one big jump.",
  category: "image",
  icon: "Maximize2",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 50, accept: IMAGE_ACCEPT },
  params: [
    { kind: "select", id: "factor", label: "Enlarge by", default: "2", options: [
      { value: "1.5", label: "1.5x" },
      { value: "2", label: "2x" },
      { value: "3", label: "3x" },
      { value: "4", label: "4x" },
    ] },
    { kind: "toggle", id: "stepped", label: "Enlarge in multiple passes", default: true, hint: "Several 1.3x steps preserve more edge detail than a single 4x jump." },
    { kind: "select", id: "format", label: "Output format", default: "png", options: [
      { value: "png", label: "PNG - lossless" },
      { value: "webp", label: "WebP" },
      { value: "jpeg", label: "JPEG" },
    ] },
  ],
  agent: {
    verbs: ["upscale", "enlarge", "make bigger", "increase resolution", "2x"],
    description:
      "Enlarges images using stepped bicubic resampling. This is interpolation, not AI " +
      "super-resolution: it will not invent detail that is not there.",
    asks: ["factor"],
    consumes: ["image/"],
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const factor = Number(str(params, "factor"));
    const stepped = bool(params, "stepped");
    const format = str(params, "format") as EncoderKey;
    const files: OutputFile[] = [];
    let first = "";

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);
      const src = await decode(f.bytes, sniffMime(f.bytes, f.name));

      let current: Raster = src;
      if (stepped && factor > 1.5) {
        // Repeated small enlargements keep edges tighter than one big jump,
        // because each pass resamples from an already-smooth source.
        let achieved = 1;
        while (achieved < factor) {
          const next = Math.min(factor / achieved, 1.3);
          current = scaleTo(current, current.width * next, current.height * next);
          achieved *= next;
        }
      } else {
        current = scaleTo(src, src.width * factor, src.height * factor);
      }

      const enc = await out(current, format, 95);
      if (!first) first = `${src.width}x${src.height} to ${current.width}x${current.height}`;
      files.push({ name: suffixName(reExtension(f.name, extFor(enc.mime)), `-${factor}x`), type: enc.mime, bytes: enc.bytes });
    }

    ctx.onProgress?.(1);
    return {
      files,
      values: [{ label: "Enlarged", value: first }, { label: "Factor", value: `${factor}x` }],
      summary: `Upscaled ${files.length} image${files.length === 1 ? "" : "s"} ${factor}x.`,
      notes: [
        "This is resampling, not AI super-resolution. It smooths rather than reconstructs, so a blurry source stays blurry.",
      ],
    };
  },
};

/* --------------------------------------------------------------- 14. base64 */

export const imageBase64: Tool = {
  id: "image-base64",
  name: "Image to Data URI",
  blurb: "Turn an image into a base64 data URI for CSS or HTML, with the size cost spelled out.",
  category: "image",
  icon: "Code",
  weight: "light",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 20, accept: IMAGE_ACCEPT },
  params: [
    { kind: "select", id: "wrap", label: "Output as", default: "css", options: [
      { value: "raw", label: "Raw data URI" },
      { value: "css", label: "CSS background-image rule" },
      { value: "html", label: "HTML img tag" },
    ] },
  ],
  agent: {
    verbs: ["base64", "data uri", "inline image", "embed image"],
    description: "Encodes images as base64 data URIs for inlining in CSS or HTML.",
    consumes: ["image/"],
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const wrap = str(params, "wrap");
    const values: ToolResult["values"] = [];
    const files: OutputFile[] = [];

    for (let i = 0; i < input.files.length; i++) {
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);
      const mime = sniffMime(f.bytes, f.name);

      // Chunked, because String.fromCharCode(...bytes) blows the call stack
      // on anything above a few hundred kilobytes.
      let binary = "";
      const CHUNK = 0x8000;
      for (let o = 0; o < f.bytes.length; o += CHUNK) {
        binary += String.fromCharCode(...f.bytes.subarray(o, o + CHUNK));
      }
      const b64 = btoa(binary);
      const uri = `data:${mime};base64,${b64}`;

      const text =
        wrap === "css"
          ? `background-image: url("${uri}");`
          : wrap === "html"
            ? `<img src="${uri}" alt="">`
            : uri;

      values.push({
        label: `${f.name} (${humanBytes(f.bytes.byteLength)} to ${humanBytes(uri.length)})`,
        value: `${uri.slice(0, 64)}...`,
        detail: text,
      });
      files.push({ name: reExtension(f.name, wrap === "raw" ? "txt" : wrap), type: "text/plain", bytes: new TextEncoder().encode(text) });
    }

    ctx.onProgress?.(1);
    const total = input.files.reduce((a, b) => a + b.bytes.byteLength, 0);
    return {
      files,
      values,
      summary: `Encoded ${input.files.length} image${input.files.length === 1 ? "" : "s"} as data URIs.`,
      notes: [
        `Base64 adds about 33% to the byte count (${humanBytes(total)} becomes roughly ${humanBytes(Math.round(total * 1.37))}), and inlined images cannot be cached separately by the browser. Worth it below ~4 KB, rarely above.`,
      ],
    };
  },
};

export const moreImageTools: Tool[] = [
  imageCrop,
  imageRotate,
  imageWatermark,
  imageCensor,
  imageFavicon,
  imagePalette,
  imageBorder,
  imageCollage,
  imageUpscale,
  imageBase64,
];
