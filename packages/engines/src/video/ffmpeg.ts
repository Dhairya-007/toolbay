/**
 * One ffmpeg.wasm instance, shared by every video tool.
 *
 * Design notes that matter:
 *
 * - The WASM core is ~32 MB. Loading it eagerly would make the whole site feel
 *   broken, so it is fetched on first use and cached for the session. Callers
 *   get progress for the download as well as the encode.
 * - We use the single-threaded core deliberately. The multi-threaded core is
 *   faster but needs SharedArrayBuffer, which needs COOP/COEP headers, which
 *   breaks on plain static hosting and blocks third-party embeds. Single
 *   threaded works everywhere; the desktop app uses the native binary instead
 *   and is far faster than either.
 * - ffmpeg writes to a virtual in-memory filesystem. We always clean up, even
 *   on failure, because the FS persists across runs within a session and a
 *   leaked 500 MB file will take the tab down with it.
 */

import type { RunContext } from "@toolbay/toolkit";

export interface FFmpegLike {
  load(opts?: { coreURL?: string; wasmURL?: string }): Promise<void>;
  writeFile(path: string, data: Uint8Array): Promise<unknown>;
  readFile(path: string): Promise<Uint8Array | string>;
  deleteFile(path: string): Promise<unknown>;
  exec(args: string[]): Promise<number>;
  on(event: string, cb: (payload: never) => void): void;
  terminate?(): void;
}

let instance: FFmpegLike | null = null;
let loading: Promise<FFmpegLike> | null = null;

/** Log lines from the last run, so a failure can show the real reason. */
let lastLog: string[] = [];

const CDN = "https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd";

export class FFmpegUnavailable extends Error {
  constructor(cause?: unknown) {
    super(
      "The video engine could not be loaded. It is a ~32 MB download on first " +
        "use and needs a working network connection. The desktop app bundles it " +
        "instead and works fully offline.",
    );
    this.name = "FFmpegUnavailable";
    this.cause = cause;
  }
}

export async function getFFmpeg(ctx?: RunContext): Promise<FFmpegLike> {
  if (instance) return instance;
  if (loading) return loading;

  loading = (async () => {
    ctx?.onProgress?.(0.02, "Fetching the video engine (about 32 MB, once per session)");
    try {
      // Imported lazily so the main bundle never carries it.
      const mod = (await import("@ffmpeg/ffmpeg")) as unknown as {
        FFmpeg: new () => FFmpegLike;
      };
      const ff = new mod.FFmpeg();

      ff.on("log", ((e: { message: string }) => {
        lastLog.push(e.message);
        if (lastLog.length > 400) lastLog.shift();
      }) as never);

      await ff.load({ coreURL: `${CDN}/ffmpeg-core.js`, wasmURL: `${CDN}/ffmpeg-core.wasm` });
      instance = ff;
      ctx?.onProgress?.(0.15, "Video engine ready");
      return ff;
    } catch (cause) {
      loading = null;
      throw new FFmpegUnavailable(cause);
    }
  })();

  return loading;
}

/** True once the core is in memory, so the UI can hide the download warning. */
export const isEngineReady = (): boolean => instance !== null;

export interface FFmpegRun {
  /** Input bytes and the name ffmpeg should see (extension matters to it). */
  inputName: string;
  inputBytes: Uint8Array;
  /** Extra inputs, e.g. a watermark image or a second clip to concatenate. */
  extraInputs?: Array<{ name: string; bytes: Uint8Array }>;
  outputName: string;
  /** Full argument list excluding the trailing output name. */
  args: (paths: { input: string; output: string }) => string[];
  /** Total duration in seconds, used to turn ffmpeg's time output into a %. */
  durationSeconds?: number;
}

/**
 * Run one ffmpeg invocation and return the output bytes.
 *
 * ffmpeg.wasm reports progress as a fraction that is unreliable for some
 * filters, so when a duration is known we parse `time=` out of the log instead,
 * which is monotonic and accurate.
 */
export async function runFFmpeg(run: FFmpegRun, ctx: RunContext): Promise<Uint8Array> {
  const ff = await getFFmpeg(ctx);
  lastLog = [];

  const written: string[] = [];
  const cleanup = async () => {
    for (const path of written) {
      try {
        await ff.deleteFile(path);
      } catch {
        /* already gone */
      }
    }
  };

  const onLog = ((e: { message: string }) => {
    if (!run.durationSeconds) return;
    const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(e.message);
    if (!m) return;
    const seconds = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    const frac = Math.min(0.98, 0.15 + (seconds / run.durationSeconds!) * 0.83);
    ctx.onProgress?.(frac, "Encoding");
  }) as never;
  ff.on("log", onLog);

  try {
    ctx.signal?.throwIfAborted();
    await ff.writeFile(run.inputName, run.inputBytes);
    written.push(run.inputName);

    for (const extra of run.extraInputs ?? []) {
      await ff.writeFile(extra.name, extra.bytes);
      written.push(extra.name);
    }

    ctx.onProgress?.(0.18, "Encoding");
    const argv = run.args({ input: run.inputName, output: run.outputName });
    const code = await ff.exec(argv);

    if (code !== 0) {
      throw new Error(`ffmpeg exited with code ${code}.\n\n${tailLog()}`);
    }

    written.push(run.outputName);
    const data = await ff.readFile(run.outputName);
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;

    if (bytes.byteLength === 0) {
      throw new Error(`ffmpeg produced an empty file.\n\n${tailLog()}`);
    }
    ctx.onProgress?.(1);
    return bytes;
  } finally {
    await cleanup();
  }
}

/** Run ffmpeg and collect several outputs, e.g. extracted frames. */
export async function runFFmpegMulti(
  run: Omit<FFmpegRun, "outputName"> & { outputPattern: string; expectedCount: number },
  ctx: RunContext,
): Promise<Array<{ name: string; bytes: Uint8Array }>> {
  const ff = await getFFmpeg(ctx);
  lastLog = [];
  const written: string[] = [run.inputName];

  try {
    await ff.writeFile(run.inputName, run.inputBytes);
    for (const extra of run.extraInputs ?? []) {
      await ff.writeFile(extra.name, extra.bytes);
      written.push(extra.name);
    }

    ctx.onProgress?.(0.2, "Extracting");
    const code = await ff.exec(run.args({ input: run.inputName, output: run.outputPattern }));
    if (code !== 0) throw new Error(`ffmpeg exited with code ${code}.\n\n${tailLog()}`);

    const out: Array<{ name: string; bytes: Uint8Array }> = [];
    for (let i = 1; i <= run.expectedCount; i++) {
      const name = run.outputPattern.replace("%04d", String(i).padStart(4, "0"));
      try {
        const data = await ff.readFile(name);
        const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
        if (bytes.byteLength > 0) {
          out.push({ name, bytes });
          written.push(name);
        }
      } catch {
        break; // fewer frames than asked for - the clip was shorter
      }
      ctx.onProgress?.(0.2 + (i / run.expectedCount) * 0.78);
    }
    ctx.onProgress?.(1);
    return out;
  } finally {
    for (const path of written) {
      try {
        await ff.deleteFile(path);
      } catch {
        /* ignore */
      }
    }
  }
}

function tailLog(): string {
  return lastLog.slice(-14).join("\n") || "(ffmpeg produced no diagnostic output)";
}

/* ------------------------------------------------------------- probing */

export interface MediaInfo {
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}

/**
 * Read duration and dimensions without starting ffmpeg.
 *
 * Loading 32 MB of WASM just to learn how long a clip is would be absurd, and
 * we need the duration up front to validate trim ranges and show progress. The
 * browser's own demuxer already knows, so ask it.
 */
export async function probe(bytes: Uint8Array, mime: string): Promise<MediaInfo> {
  if (typeof document === "undefined") return { durationSeconds: null, width: null, height: null };

  const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: mime || "video/mp4" });
  const url = URL.createObjectURL(blob);
  const el = document.createElement("video");
  el.preload = "metadata";
  el.muted = true;

  try {
    const info = await new Promise<MediaInfo>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Timed out reading media metadata")), 15000);
      el.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve({
          durationSeconds: Number.isFinite(el.duration) ? el.duration : null,
          width: el.videoWidth || null,
          height: el.videoHeight || null,
        });
      };
      el.onerror = () => {
        clearTimeout(timer);
        // Not fatal: ffmpeg handles codecs the browser will not play.
        resolve({ durationSeconds: null, width: null, height: null });
      };
      el.src = url;
    });
    return info;
  } finally {
    URL.revokeObjectURL(url);
    el.removeAttribute("src");
  }
}

/** Parse "01:23.5", "83.5" or "1:02:03" into seconds. */
export function parseTimecode(input: string): number {
  const t = input.trim();
  if (!t) return 0;
  const parts = t.split(":").map((p) => Number(p));
  if (parts.some((p) => !Number.isFinite(p) || p < 0)) {
    throw new Error(`"${input}" is not a valid timecode. Use seconds, mm:ss or hh:mm:ss.`);
  }
  if (parts.length === 1) return parts[0]!;
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  throw new Error(`"${input}" has too many parts for a timecode.`);
}

export function formatTimecode(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
  const secStr = sec < 10 ? `0${sec.toFixed(2)}` : sec.toFixed(2);
  return h > 0 ? `${h}:${pad(m)}:${secStr}` : `${pad(m)}:${secStr}`;
}
