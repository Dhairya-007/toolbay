/**
 * The single decode/encode path for every image tool.
 *
 * All four image tools funnel through here so that format support, EXIF
 * orientation and the "re-encode drops metadata" guarantee are implemented
 * once. Uses OffscreenCanvas where available (so the tools work inside a Web
 * Worker and keep the UI responsive) and falls back to a DOM canvas.
 */

export interface Raster {
  width: number;
  height: number;
  /** An OffscreenCanvas or HTMLCanvasElement, already painted. */
  canvas: OffscreenCanvas | HTMLCanvasElement;
}

type AnyCtx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function makeCanvas(w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  throw new Error("No canvas implementation available in this environment");
}

function ctx2d(c: OffscreenCanvas | HTMLCanvasElement): AnyCtx {
  const g = (c as HTMLCanvasElement).getContext("2d", { alpha: true }) as AnyCtx | null;
  if (!g) throw new Error("Could not acquire a 2D context");
  return g;
}

/**
 * Decode bytes into a painted canvas.
 *
 * `createImageBitmap` applies EXIF orientation when told to, which is what we
 * want: a phone photo that displays upright in Photos should not come out
 * rotated. The orientation tag is then meaningless, and dropping it during
 * re-encode is correct rather than lossy.
 */
export async function decode(bytes: Uint8Array, mime: string): Promise<Raster> {
  const blob = new Blob([toArrayBuffer(bytes)], { type: mime || "application/octet-stream" });

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch (cause) {
    throw new Error(
      `This build of your browser could not decode ${mime || "that file"}. ` +
        `HEIC and some RAW formats are not supported in-browser; the desktop app handles them.`,
      { cause },
    );
  }

  const canvas = makeCanvas(bitmap.width, bitmap.height);
  ctx2d(canvas).drawImage(bitmap, 0, 0);
  const out = { width: bitmap.width, height: bitmap.height, canvas };
  bitmap.close();
  return out;
}

/** Scale a raster with a good-quality resample. */
export function scaleTo(src: Raster, width: number, height: number): Raster {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const canvas = makeCanvas(w, h);
  const g = ctx2d(canvas);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(src.canvas as CanvasImageSource, 0, 0, src.width, src.height, 0, 0, w, h);
  return { width: w, height: h, canvas };
}

/**
 * Flatten transparency onto a solid colour. Needed before encoding to JPEG,
 * which has no alpha channel - without this, transparent pixels go black.
 */
export function flatten(src: Raster, background: string): Raster {
  const canvas = makeCanvas(src.width, src.height);
  const g = ctx2d(canvas);
  g.fillStyle = background;
  g.fillRect(0, 0, src.width, src.height);
  g.drawImage(src.canvas as CanvasImageSource, 0, 0);
  return { width: src.width, height: src.height, canvas };
}

export const ENCODERS = {
  webp: "image/webp",
  jpeg: "image/jpeg",
  png: "image/png",
  avif: "image/avif",
} as const;

export type EncoderKey = keyof typeof ENCODERS;

/**
 * Encode a raster. Returns the bytes and the MIME type that was actually
 * produced - browsers silently fall back to PNG for formats they cannot
 * encode, and callers need to know so the file extension stays honest.
 */
export async function encode(
  raster: Raster,
  format: EncoderKey,
  quality: number,
): Promise<{ bytes: Uint8Array; mime: string }> {
  const target = ENCODERS[format];
  const q = Math.min(1, Math.max(0.01, quality / 100));
  const c = raster.canvas;

  let blob: Blob;
  if (typeof (c as OffscreenCanvas).convertToBlob === "function") {
    blob = await (c as OffscreenCanvas).convertToBlob({ type: target, quality: q });
  } else {
    blob = await new Promise<Blob>((resolve, reject) => {
      (c as HTMLCanvasElement).toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Encoding produced no data"))),
        target,
        q,
      );
    });
  }

  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || target };
}

/** Which of the lossy/lossless encoders this browser can actually produce. */
export async function supportedEncoders(): Promise<EncoderKey[]> {
  const probe = makeCanvas(1, 1);
  const out: EncoderKey[] = [];
  for (const key of Object.keys(ENCODERS) as EncoderKey[]) {
    try {
      const { mime } = await encode({ width: 1, height: 1, canvas: probe }, key, 80);
      if (mime === ENCODERS[key]) out.push(key);
    } catch {
      /* unsupported - omit */
    }
  }
  return out;
}

/**
 * A correctly-sized ArrayBuffer view. `bytes.buffer` alone is wrong whenever
 * the Uint8Array is a subarray of a larger buffer, which is routine after
 * slicing a file - it would silently include neighbouring bytes.
 */
export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
    return bytes.buffer as ArrayBuffer;
  }
  return bytes.slice().buffer as ArrayBuffer;
}

/** Resolve a fit mode to concrete pixel dimensions. */
export function fitDimensions(
  srcW: number,
  srcH: number,
  mode: "scale" | "width" | "height" | "fit" | "exact",
  opts: { percent?: number; width?: number; height?: number },
): { width: number; height: number } {
  const ratio = srcW / srcH;
  switch (mode) {
    case "scale": {
      const p = (opts.percent ?? 100) / 100;
      return { width: srcW * p, height: srcH * p };
    }
    case "width": {
      const w = opts.width ?? srcW;
      return { width: w, height: w / ratio };
    }
    case "height": {
      const h = opts.height ?? srcH;
      return { width: h * ratio, height: h };
    }
    case "fit": {
      const bw = opts.width ?? srcW;
      const bh = opts.height ?? srcH;
      const s = Math.min(bw / srcW, bh / srcH, 1);
      return { width: srcW * s, height: srcH * s };
    }
    case "exact":
      return { width: opts.width ?? srcW, height: opts.height ?? srcH };
  }
}
