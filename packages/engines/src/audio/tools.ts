import { humanBytes, reExtension, sniffMime, str, num, suffixName, type Tool, type ToolResult } from "@toolbay/toolkit";
import { formatTimecode, parseTimecode, probe, runFFmpeg } from "../video/ffmpeg.ts";

/**
 * Audio tools, sharing the video package's ffmpeg instance. If a visitor has
 * already used a video tool the engine is warm and these are immediate.
 */

const AUDIO_ACCEPT = ["audio/mpeg", "audio/wav", "audio/mp4", "audio/ogg", "audio/flac", "audio/webm", "audio/aac"];

const first = (input: { files: Array<{ name: string; bytes: Uint8Array }> }) => {
  const f = input.files[0];
  if (!f) throw new Error("Choose an audio file first.");
  return f;
};

const extOf = (name: string): string => {
  const e = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return /^[a-z0-9]{2,5}$/.test(e) ? e : "mp3";
};

export const audioConvert: Tool = {
  id: "audio-convert",
  name: "Audio Converter",
  blurb: "Convert between MP3, WAV, M4A, OGG and FLAC without uploading the file.",
  category: "audio",
  tags: ["convert"],
  icon: "AudioLines",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: AUDIO_ACCEPT },
  params: [
    {
      kind: "select", id: "format", label: "Convert to", default: "mp3",
      options: [
        { value: "mp3", label: "MP3 - universal" },
        { value: "wav", label: "WAV - uncompressed" },
        { value: "m4a", label: "M4A (AAC) - efficient" },
        { value: "ogg", label: "OGG Vorbis" },
        { value: "flac", label: "FLAC - lossless, compressed" },
      ],
    },
    {
      kind: "select", id: "bitrate", label: "Bitrate", default: "192k",
      options: [
        { value: "128k", label: "128 kbps - speech" },
        { value: "192k", label: "192 kbps - good" },
        { value: "256k", label: "256 kbps" },
        { value: "320k", label: "320 kbps - maximum" },
      ],
      hint: "Ignored for WAV and FLAC, which are lossless.",
    },
  ],
  agent: {
    verbs: ["convert audio", "to mp3", "audio format", "wav to mp3", "convert sound"],
    description: "Converts an audio file between MP3, WAV, M4A, OGG and FLAC.",
    asks: ["format"],
    consumes: ["audio/"],
    emits: "audio/mpeg",
  },
  desktopAdvantage: "The browser runs a WebAssembly build of ffmpeg. The desktop app uses the native binary and is far quicker on a long recording.",

  async run(input, params, ctx): Promise<ToolResult> {
    const f = first(input);
    const info = await probe(f.bytes, sniffMime(f.bytes, f.name));
    const format = str(params, "format");
    const bitrate = str(params, "bitrate");

    const codec =
      format === "wav" ? ["-c:a", "pcm_s16le"]
      : format === "flac" ? ["-c:a", "flac"]
      : format === "ogg" ? ["-c:a", "libvorbis", "-b:a", bitrate]
      : format === "m4a" ? ["-c:a", "aac", "-b:a", bitrate]
      : ["-c:a", "libmp3lame", "-b:a", bitrate];

    const out = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: `out.${format}`,
        durationSeconds: info.durationSeconds ?? undefined,
        args: ({ input: i, output: o }) => ["-i", i, "-vn", ...codec, o],
      },
      ctx,
    );

    const mime = { mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg", flac: "audio/flac" }[format] ?? "audio/mpeg";
    return {
      files: [{ name: reExtension(f.name, format), type: mime, bytes: out }],
      values: [
        { label: "Format", value: format.toUpperCase() },
        { label: "Size", value: `${humanBytes(f.bytes.byteLength)} to ${humanBytes(out.byteLength)}` },
        ...(info.durationSeconds ? [{ label: "Duration", value: formatTimecode(info.durationSeconds) }] : []),
      ],
      summary: `Converted to ${format.toUpperCase()} (${humanBytes(out.byteLength)}).`,
      notes: format === "wav" || format === "flac"
        ? ["Converting a lossy source to a lossless format cannot restore what was discarded - it only makes the file bigger."]
        : undefined,
    };
  },
};

export const audioTrim: Tool = {
  id: "audio-trim",
  name: "Audio Trimmer",
  blurb: "Cut a section out of an audio file, with an optional fade in and out.",
  category: "audio",
  tags: [],
  icon: "Scissors",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: AUDIO_ACCEPT },
  params: [
    { kind: "text", id: "start", label: "Start at", default: "0", placeholder: "0:15 or 15" },
    { kind: "text", id: "end", label: "End at", default: "", placeholder: "1:30 (blank = to the end)" },
    { kind: "number", id: "fade", label: "Fade in and out", min: 0, max: 10, step: 0.1, default: 0, unit: "s" },
  ],
  agent: {
    verbs: ["trim audio", "cut audio", "crop audio", "audio clip", "shorten audio"],
    description: "Cuts a time range out of an audio file, optionally fading the edges.",
    asks: ["start", "end"],
    consumes: ["audio/"],
    emits: "audio/mpeg",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const f = first(input);
    const info = await probe(f.bytes, sniffMime(f.bytes, f.name));
    const start = parseTimecode(str(params, "start"));
    const endRaw = str(params, "end").trim();
    const end = endRaw ? parseTimecode(endRaw) : (info.durationSeconds ?? 0);

    if (end > 0 && end <= start) {
      throw new Error(`The end (${formatTimecode(end)}) must be after the start (${formatTimecode(start)}).`);
    }
    const duration = end > start ? end - start : undefined;
    const fade = num(params, "fade");

    const filters: string[] = [];
    if (fade > 0 && duration) {
      filters.push(`afade=t=in:st=0:d=${fade}`, `afade=t=out:st=${Math.max(0, duration - fade)}:d=${fade}`);
    }

    const out = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.mp3",
        durationSeconds: duration,
        args: ({ input: i, output: o }) => [
          "-ss", String(start),
          ...(duration ? ["-t", String(duration)] : []),
          "-i", i,
          ...(filters.length ? ["-af", filters.join(",")] : []),
          "-c:a", "libmp3lame", "-b:a", "192k",
          o,
        ],
      },
      ctx,
    );

    return {
      files: [{ name: suffixName(reExtension(f.name, "mp3"), "-trimmed"), type: "audio/mpeg", bytes: out }],
      values: [
        { label: "Range", value: `${formatTimecode(start)} to ${end > start ? formatTimecode(end) : "end"}` },
        { label: "Size", value: humanBytes(out.byteLength) },
      ],
      summary: `Trimmed to ${duration ? formatTimecode(duration) : "the end"}.`,
    };
  },
};

export const audioTools: Tool[] = [audioConvert, audioTrim];
