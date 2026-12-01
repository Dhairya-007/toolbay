import {
  bool,
  humanBytes,
  num,
  reExtension,
  sniffMime,
  str,
  suffixName,
  type Tool,
  type ToolResult,
} from "@toolbay/toolkit";
import { formatTimecode, parseTimecode, probe, runFFmpeg, runFFmpegMulti } from "./ffmpeg.ts";

const VIDEO_ACCEPT = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-matroska",
  "video/x-msvideo",
];

const DESKTOP_PITCH =
  "In the browser this runs on a 32 MB WASM build of ffmpeg, single-threaded. " +
  "The desktop app calls the native ffmpeg binary with every core, which is " +
  "roughly an order of magnitude faster, and works offline.";

/** Shared preamble for every video tool's agent facet. */
const consumesVideo = ["video/"];

function firstFile(input: { files: Array<{ name: string; bytes: Uint8Array }> }) {
  const f = input.files[0];
  if (!f) throw new Error("Choose a video file first.");
  return f;
}

/* ------------------------------------------------------------------ 1. trim */

export const videoTrim: Tool = {
  id: "video-trim",
  name: "Video Trimmer",
  blurb: "Cut a clip out of a video without re-encoding, so it is instant and lossless.",
  category: "video",
  icon: "Scissors",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: VIDEO_ACCEPT },
  params: [
    { kind: "text", id: "start", label: "Start at", default: "0", placeholder: "0:05 or 5" },
    { kind: "text", id: "end", label: "End at", default: "", placeholder: "0:30 (blank = to the end)" },
    {
      kind: "toggle",
      id: "reencode",
      label: "Re-encode for a frame-exact cut",
      default: false,
      hint: "Off is instant but snaps to the nearest keyframe, so the cut can land up to a second early. On is exact but slow.",
    },
  ],
  agent: {
    verbs: ["trim", "cut", "clip", "shorten", "extract segment", "crop time"],
    description:
      "Cuts a time range out of a video. Prefer the stream-copy mode unless the user needs a " +
      "frame-exact boundary. Start and end are timecodes.",
    asks: ["start", "end"],
    consumes: consumesVideo,
    emits: "video/mp4",
  },
  desktopAdvantage: DESKTOP_PITCH,

  async run(input, params, ctx): Promise<ToolResult> {
    const f = firstFile(input);
    const mime = sniffMime(f.bytes, f.name);
    const info = await probe(f.bytes, mime);

    const start = parseTimecode(str(params, "start"));
    const endRaw = str(params, "end").trim();
    const end = endRaw ? parseTimecode(endRaw) : (info.durationSeconds ?? 0);

    if (end > 0 && end <= start) {
      throw new Error(
        `The end (${formatTimecode(end)}) must be after the start (${formatTimecode(start)}).`,
      );
    }
    if (info.durationSeconds && start >= info.durationSeconds) {
      throw new Error(
        `The start (${formatTimecode(start)}) is past the end of the clip, which is ${formatTimecode(info.durationSeconds)} long.`,
      );
    }

    const duration = end > start ? end - start : undefined;
    const reencode = bool(params, "reencode");

    const bytes = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.mp4",
        durationSeconds: duration,
        args: ({ input: i, output: o }) => [
          // -ss before -i seeks by keyframe index: fast, and the only sane
          // choice for stream copy.
          "-ss",
          String(start),
          ...(duration ? ["-t", String(duration)] : []),
          "-i",
          i,
          ...(reencode
            ? ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "aac"]
            : ["-c", "copy"]),
          "-movflags",
          "+faststart",
          o,
        ],
      },
      ctx,
    );

    return {
      files: [{ name: suffixName(reExtension(f.name, "mp4"), "-trimmed"), type: "video/mp4", bytes }],
      values: [
        { label: "Range", value: `${formatTimecode(start)} to ${end > start ? formatTimecode(end) : "end"}` },
        { label: "Output size", value: humanBytes(bytes.byteLength) },
        { label: "Mode", value: reencode ? "Re-encoded (frame exact)" : "Stream copy (lossless)" },
      ],
      summary: `Trimmed ${formatTimecode(start)}-${end > start ? formatTimecode(end) : "end"} into a ${humanBytes(bytes.byteLength)} clip.`,
      notes: reencode
        ? undefined
        : ["Stream copy snaps the start to the nearest keyframe. Enable re-encoding if the cut must be exact."],
    };
  },
};

/* -------------------------------------------------------------- 2. compress */

export const videoCompress: Tool = {
  id: "video-compress",
  name: "Video Compressor",
  blurb: "Shrink a video with H.264 CRF - pick a quality, not a bitrate you have to guess at.",
  category: "video",
  icon: "Minimize2",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: VIDEO_ACCEPT },
  params: [
    {
      kind: "number",
      id: "crf",
      label: "Quality (CRF)",
      min: 16,
      max: 36,
      step: 1,
      default: 26,
      hint: "Lower is better quality and a bigger file. 23 is visually lossless, 26 is a good default, 30 is noticeably soft.",
    },
    {
      kind: "select",
      id: "preset",
      label: "Encoding speed",
      default: "veryfast",
      options: [
        { value: "ultrafast", label: "Ultrafast - largest file" },
        { value: "veryfast", label: "Very fast" },
        { value: "medium", label: "Medium - smaller file, much slower" },
      ],
    },
    {
      kind: "select",
      id: "scale",
      label: "Resolution",
      default: "keep",
      options: [
        { value: "keep", label: "Keep original" },
        { value: "1080", label: "Cap at 1080p" },
        { value: "720", label: "Cap at 720p" },
        { value: "480", label: "Cap at 480p" },
      ],
    },
    { kind: "toggle", id: "stripAudio", label: "Remove the audio track", default: false },
  ],
  agent: {
    verbs: ["compress", "shrink", "reduce size", "make smaller", "optimise video"],
    description:
      "Re-encodes a video at a chosen CRF quality to reduce file size, optionally capping the " +
      "resolution. Capping resolution saves far more than CRF alone.",
    asks: ["crf", "scale"],
    consumes: consumesVideo,
    emits: "video/mp4",
  },
  desktopAdvantage: DESKTOP_PITCH,

  async run(input, params, ctx): Promise<ToolResult> {
    const f = firstFile(input);
    const mime = sniffMime(f.bytes, f.name);
    const info = await probe(f.bytes, mime);
    const crf = Math.round(num(params, "crf"));
    const preset = str(params, "preset");
    const scale = str(params, "scale");
    const stripAudio = bool(params, "stripAudio");

    const vf =
      scale === "keep"
        ? []
        : // -2 keeps the other edge even, which H.264 requires.
          ["-vf", `scale='min(${scale === "1080" ? 1920 : scale === "720" ? 1280 : 854},iw)':-2`];

    const bytes = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.mp4",
        durationSeconds: info.durationSeconds ?? undefined,
        args: ({ input: i, output: o }) => [
          "-i",
          i,
          "-c:v",
          "libx264",
          "-preset",
          preset,
          "-crf",
          String(crf),
          ...vf,
          ...(stripAudio ? ["-an"] : ["-c:a", "aac", "-b:a", "128k"]),
          "-movflags",
          "+faststart",
          o,
        ],
      },
      ctx,
    );

    const saved = f.bytes.byteLength - bytes.byteLength;
    const pct = Math.round((saved / f.bytes.byteLength) * 100);
    return {
      files: [{ name: suffixName(reExtension(f.name, "mp4"), "-compressed"), type: "video/mp4", bytes }],
      values: [
        { label: "Original", value: humanBytes(f.bytes.byteLength) },
        { label: "Compressed", value: humanBytes(bytes.byteLength) },
        { label: "Saved", value: `${humanBytes(Math.max(0, saved))} (${pct}%)` },
      ],
      summary: `Compressed to ${humanBytes(bytes.byteLength)}, saving ${pct}%.`,
      notes: saved <= 0 ? ["The result was no smaller - the source was already efficiently encoded. Try a higher CRF or a lower resolution."] : undefined,
    };
  },
};

/* ------------------------------------------------------------------ 3. gif */

export const videoToGif: Tool = {
  id: "video-to-gif",
  name: "Video to GIF",
  blurb: "Turn a clip into a GIF with a generated colour palette, so it does not look like 1998.",
  category: "video",
  icon: "Film",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: VIDEO_ACCEPT },
  params: [
    { kind: "text", id: "start", label: "Start at", default: "0" },
    { kind: "number", id: "duration", label: "Length", min: 0.2, max: 60, step: 0.1, default: 5, unit: "s" },
    { kind: "number", id: "fps", label: "Frame rate", min: 5, max: 30, default: 12, unit: "fps" },
    { kind: "number", id: "width", label: "Width", min: 100, max: 1200, step: 10, default: 480, unit: "px" },
    {
      kind: "toggle",
      id: "highQuality",
      label: "Generate an optimal palette",
      default: true,
      hint: "Two passes instead of one. Much better colour, roughly double the time.",
    },
  ],
  agent: {
    verbs: ["gif", "to gif", "animated gif", "make a gif"],
    description: "Converts a segment of video into an animated GIF at a chosen size and frame rate.",
    asks: ["start", "duration"],
    consumes: consumesVideo,
    emits: "image/gif",
  },
  desktopAdvantage: DESKTOP_PITCH,

  async run(input, params, ctx): Promise<ToolResult> {
    const f = firstFile(input);
    const start = parseTimecode(str(params, "start"));
    const duration = num(params, "duration");
    const fps = Math.round(num(params, "fps"));
    const width = Math.round(num(params, "width"));
    const hq = bool(params, "highQuality");

    // The palettegen/paletteuse pair is what separates a decent GIF from a
    // dithered mess: one pass picks 256 optimal colours, the second maps to it.
    const filter = hq
      ? `fps=${fps},scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`
      : `fps=${fps},scale=${width}:-1:flags=lanczos`;

    const bytes = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.gif",
        durationSeconds: duration,
        args: ({ input: i, output: o }) => [
          "-ss", String(start),
          "-t", String(duration),
          "-i", i,
          "-filter_complex", filter,
          "-loop", "0",
          o,
        ],
      },
      ctx,
    );

    return {
      files: [{ name: reExtension(f.name, "gif"), type: "image/gif", bytes }],
      values: [
        { label: "Size", value: humanBytes(bytes.byteLength) },
        { label: "Dimensions", value: `${width}px wide at ${fps} fps` },
        { label: "Length", value: `${duration}s from ${formatTimecode(start)}` },
      ],
      summary: `Made a ${humanBytes(bytes.byteLength)} GIF, ${duration}s at ${fps} fps.`,
      notes: bytes.byteLength > 5_000_000
        ? ["That GIF is large. Dropping the frame rate or the width shrinks it fastest - GIF has no interframe compression worth the name."]
        : undefined,
    };
  },
};

/* -------------------------------------------------------------- 4. convert */

export const videoConvert: Tool = {
  id: "video-convert",
  name: "Video Converter",
  blurb: "Convert between MP4, WebM and MOV, or rewrap without re-encoding when the codec allows.",
  category: "video",
  icon: "RefreshCw",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: VIDEO_ACCEPT },
  params: [
    {
      kind: "select",
      id: "format",
      label: "Convert to",
      default: "mp4",
      options: [
        { value: "mp4", label: "MP4 (H.264) - plays everywhere" },
        { value: "webm", label: "WebM (VP9) - smaller, web native" },
        { value: "mov", label: "MOV - editing software" },
      ],
    },
    { kind: "number", id: "crf", label: "Quality (CRF)", min: 16, max: 36, default: 24 },
    {
      kind: "toggle",
      id: "rewrapOnly",
      label: "Only change the container",
      default: false,
      hint: "Instant and lossless, but only works if the existing codec is legal in the target container.",
    },
  ],
  agent: {
    verbs: ["convert", "change format", "to mp4", "to webm", "export as"],
    description: "Changes a video's container and codec. Use rewrap-only when the user wants speed and no quality loss.",
    asks: ["format"],
    consumes: consumesVideo,
  },
  desktopAdvantage: DESKTOP_PITCH,

  async run(input, params, ctx): Promise<ToolResult> {
    const f = firstFile(input);
    const mime = sniffMime(f.bytes, f.name);
    const info = await probe(f.bytes, mime);
    const format = str(params, "format");
    const crf = Math.round(num(params, "crf"));
    const rewrap = bool(params, "rewrapOnly");

    const codec =
      rewrap
        ? ["-c", "copy"]
        : format === "webm"
          ? ["-c:v", "libvpx-vp9", "-crf", String(crf), "-b:v", "0", "-c:a", "libopus"]
          : ["-c:v", "libx264", "-preset", "veryfast", "-crf", String(crf), "-c:a", "aac"];

    const bytes = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: `out.${format}`,
        durationSeconds: info.durationSeconds ?? undefined,
        args: ({ input: i, output: o }) => [
          "-i", i,
          ...codec,
          ...(format === "mp4" ? ["-movflags", "+faststart"] : []),
          o,
        ],
      },
      ctx,
    );

    const mimeOut = format === "webm" ? "video/webm" : format === "mov" ? "video/quicktime" : "video/mp4";
    return {
      files: [{ name: reExtension(f.name, format), type: mimeOut, bytes }],
      values: [
        { label: "Format", value: format.toUpperCase() },
        { label: "Size", value: `${humanBytes(f.bytes.byteLength)} to ${humanBytes(bytes.byteLength)}` },
      ],
      summary: `Converted to ${format.toUpperCase()} (${humanBytes(bytes.byteLength)}).`,
    };
  },
};

/* ----------------------------------------------------------- 5. mute / audio */

export const videoMute: Tool = {
  id: "video-mute",
  name: "Remove Audio",
  blurb: "Strip the audio track out of a video. Instant - the video stream is copied untouched.",
  category: "video",
  icon: "VolumeX",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: VIDEO_ACCEPT },
  params: [],
  agent: {
    verbs: ["mute", "remove audio", "silence", "strip sound", "no sound"],
    description: "Removes the audio track from a video, copying the video stream without re-encoding.",
    consumes: consumesVideo,
    emits: "video/mp4",
  },

  async run(input, _params, ctx): Promise<ToolResult> {
    const f = firstFile(input);
    const bytes = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.mp4",
        args: ({ input: i, output: o }) => ["-i", i, "-c:v", "copy", "-an", "-movflags", "+faststart", o],
      },
      ctx,
    );
    return {
      files: [{ name: suffixName(reExtension(f.name, "mp4"), "-muted"), type: "video/mp4", bytes }],
      values: [{ label: "Size", value: humanBytes(bytes.byteLength) }],
      summary: "Removed the audio track.",
    };
  },
};

export const videoExtractAudio: Tool = {
  id: "video-extract-audio",
  name: "Extract Audio",
  blurb: "Pull the soundtrack out of a video as MP3, WAV or AAC.",
  category: "video",
  icon: "Music",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: VIDEO_ACCEPT },
  params: [
    {
      kind: "select",
      id: "format",
      label: "Audio format",
      default: "mp3",
      options: [
        { value: "mp3", label: "MP3 - universal" },
        { value: "wav", label: "WAV - uncompressed, large" },
        { value: "aac", label: "AAC (m4a) - efficient" },
      ],
    },
    {
      kind: "select",
      id: "bitrate",
      label: "Bitrate",
      default: "192k",
      options: [
        { value: "128k", label: "128 kbps" },
        { value: "192k", label: "192 kbps" },
        { value: "320k", label: "320 kbps" },
      ],
      visibleWhen: { param: "format", equals: "mp3" },
    },
  ],
  agent: {
    verbs: ["extract audio", "get audio", "rip audio", "to mp3", "audio only", "soundtrack"],
    description: "Extracts the audio stream from a video and encodes it as a standalone audio file.",
    asks: ["format"],
    consumes: consumesVideo,
    emits: "audio/mpeg",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const f = firstFile(input);
    const info = await probe(f.bytes, sniffMime(f.bytes, f.name));
    const format = str(params, "format");
    const ext = format === "aac" ? "m4a" : format;

    const codec =
      format === "wav"
        ? ["-c:a", "pcm_s16le"]
        : format === "aac"
          ? ["-c:a", "aac", "-b:a", "192k"]
          : ["-c:a", "libmp3lame", "-b:a", str(params, "bitrate")];

    const bytes = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: `out.${ext}`,
        durationSeconds: info.durationSeconds ?? undefined,
        args: ({ input: i, output: o }) => ["-i", i, "-vn", ...codec, o],
      },
      ctx,
    );

    const mimeOut = format === "wav" ? "audio/wav" : format === "aac" ? "audio/mp4" : "audio/mpeg";
    return {
      files: [{ name: reExtension(f.name, ext), type: mimeOut, bytes }],
      values: [
        { label: "Format", value: format.toUpperCase() },
        { label: "Size", value: humanBytes(bytes.byteLength) },
        ...(info.durationSeconds ? [{ label: "Duration", value: formatTimecode(info.durationSeconds) }] : []),
      ],
      summary: `Extracted ${format.toUpperCase()} audio (${humanBytes(bytes.byteLength)}).`,
      notes: ["If the video has no audio track, ffmpeg reports an error rather than writing a silent file."],
    };
  },
};

/* ------------------------------------------------------------- 6. transform */

export const videoResize: Tool = {
  id: "video-resize",
  name: "Resize & Crop Video",
  blurb: "Scale a video or crop it to an aspect ratio - including vertical for Reels and Shorts.",
  category: "video",
  icon: "Crop",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: VIDEO_ACCEPT },
  params: [
    {
      kind: "select",
      id: "target",
      label: "Target shape",
      default: "scale",
      options: [
        { value: "scale", label: "Just scale to a width" },
        { value: "9:16", label: "Vertical 9:16 - Reels, Shorts, TikTok" },
        { value: "1:1", label: "Square 1:1 - feed posts" },
        { value: "4:5", label: "Portrait 4:5 - Instagram" },
        { value: "16:9", label: "Widescreen 16:9" },
      ],
    },
    { kind: "number", id: "width", label: "Output width", min: 128, max: 3840, step: 2, default: 1080, unit: "px" },
    {
      kind: "select",
      id: "fit",
      label: "How to fit",
      default: "crop",
      options: [
        { value: "crop", label: "Crop to fill - no bars, edges lost" },
        { value: "pad", label: "Pad to fit - whole frame kept, bars added" },
      ],
      visibleWhen: { param: "target", equals: "9:16" },
    },
    { kind: "number", id: "crf", label: "Quality (CRF)", min: 16, max: 34, default: 23 },
  ],
  agent: {
    verbs: ["resize video", "crop video", "vertical", "reels", "shorts", "tiktok", "square video", "aspect ratio"],
    description:
      "Scales or crops a video to a target aspect ratio. Use for requests about Reels, Shorts, " +
      "TikTok (9:16), square feed posts (1:1) or Instagram portrait (4:5).",
    asks: ["target"],
    consumes: consumesVideo,
    emits: "video/mp4",
  },
  desktopAdvantage: DESKTOP_PITCH,

  async run(input, params, ctx): Promise<ToolResult> {
    const f = firstFile(input);
    const info = await probe(f.bytes, sniffMime(f.bytes, f.name));
    const target = str(params, "target");
    const width = Math.round(num(params, "width") / 2) * 2; // H.264 needs even dims
    const fit = str(params, "fit");
    const crf = Math.round(num(params, "crf"));

    let vf: string;
    if (target === "scale") {
      vf = `scale=${width}:-2`;
    } else {
      const [aw, ah] = target.split(":").map(Number) as [number, number];
      const height = Math.round((width * ah) / aw / 2) * 2;
      vf =
        fit === "pad" && target === "9:16"
          ? // Fit the whole frame inside, then letterbox to exact dimensions.
            `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black`
          : // Fill the frame, then centre-crop the overflow.
            `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`;
    }

    const bytes = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.mp4",
        durationSeconds: info.durationSeconds ?? undefined,
        args: ({ input: i, output: o }) => [
          "-i", i,
          "-vf", vf,
          "-c:v", "libx264", "-preset", "veryfast", "-crf", String(crf),
          "-c:a", "copy",
          "-movflags", "+faststart",
          o,
        ],
      },
      ctx,
    );

    return {
      files: [{ name: suffixName(reExtension(f.name, "mp4"), `-${target.replace(":", "x")}`), type: "video/mp4", bytes }],
      values: [
        { label: "Shape", value: target === "scale" ? `${width}px wide` : `${target} at ${width}px wide` },
        ...(info.width ? [{ label: "Source", value: `${info.width}x${info.height}` }] : []),
        { label: "Size", value: humanBytes(bytes.byteLength) },
      ],
      summary: `Reframed to ${target === "scale" ? `${width}px wide` : target}.`,
    };
  },
};

export const videoSpeed: Tool = {
  id: "video-speed",
  name: "Change Speed",
  blurb: "Speed a video up or slow it down, keeping the audio in sync and in pitch.",
  category: "video",
  icon: "Gauge",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: VIDEO_ACCEPT },
  params: [
    {
      kind: "select",
      id: "rate",
      label: "Speed",
      default: "2",
      options: [
        { value: "0.25", label: "0.25x - quarter speed" },
        { value: "0.5", label: "0.5x - half speed" },
        { value: "1.5", label: "1.5x" },
        { value: "2", label: "2x" },
        { value: "4", label: "4x" },
        { value: "8", label: "8x - timelapse" },
      ],
    },
    {
      kind: "toggle",
      id: "keepAudio",
      label: "Keep the audio",
      default: true,
      hint: "Audio is retimed without changing pitch. Turn off for a silent timelapse.",
    },
  ],
  agent: {
    verbs: ["speed up", "slow down", "timelapse", "slow motion", "faster", "slower", "2x"],
    description: "Changes video playback speed. Audio is retimed with atempo so it stays in sync and in pitch.",
    asks: ["rate"],
    consumes: consumesVideo,
    emits: "video/mp4",
  },
  desktopAdvantage: DESKTOP_PITCH,

  async run(input, params, ctx): Promise<ToolResult> {
    const f = firstFile(input);
    const info = await probe(f.bytes, sniffMime(f.bytes, f.name));
    const rate = Number(str(params, "rate"));
    const keepAudio = bool(params, "keepAudio");

    // atempo only accepts 0.5-2.0, so larger changes chain multiple stages.
    const atempoChain = (r: number): string => {
      const stages: number[] = [];
      let remaining = r;
      while (remaining > 2) {
        stages.push(2);
        remaining /= 2;
      }
      while (remaining < 0.5) {
        stages.push(0.5);
        remaining /= 0.5;
      }
      stages.push(remaining);
      return stages.map((s) => `atempo=${s.toFixed(6)}`).join(",");
    };

    const bytes = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.mp4",
        durationSeconds: info.durationSeconds ? info.durationSeconds / rate : undefined,
        args: ({ input: i, output: o }) =>
          keepAudio
            ? [
                "-i", i,
                "-filter_complex",
                `[0:v]setpts=${(1 / rate).toFixed(6)}*PTS[v];[0:a]${atempoChain(rate)}[a]`,
                "-map", "[v]", "-map", "[a]",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                "-movflags", "+faststart",
                o,
              ]
            : [
                "-i", i,
                "-filter:v", `setpts=${(1 / rate).toFixed(6)}*PTS`,
                "-an",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                "-movflags", "+faststart",
                o,
              ],
      },
      ctx,
    );

    return {
      files: [{ name: suffixName(reExtension(f.name, "mp4"), `-${rate}x`), type: "video/mp4", bytes }],
      values: [
        { label: "Speed", value: `${rate}x` },
        ...(info.durationSeconds
          ? [
              {
                label: "Duration",
                value: `${formatTimecode(info.durationSeconds)} to ${formatTimecode(info.durationSeconds / rate)}`,
              },
            ]
          : []),
      ],
      summary: `Changed speed to ${rate}x.`,
    };
  },
};

/* ------------------------------------------------------------- 7. frames */

export const videoFrames: Tool = {
  id: "video-frames",
  name: "Extract Frames",
  blurb: "Pull still frames out of a video at a chosen interval, or grab a single thumbnail.",
  category: "video",
  icon: "Images",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: VIDEO_ACCEPT },
  params: [
    {
      kind: "select",
      id: "mode",
      label: "What to extract",
      default: "interval",
      options: [
        { value: "single", label: "One frame at a timecode" },
        { value: "interval", label: "A frame every N seconds" },
        { value: "count", label: "N frames spread evenly" },
      ],
    },
    { kind: "text", id: "at", label: "Timecode", default: "0", visibleWhen: { param: "mode", equals: "single" } },
    { kind: "number", id: "every", label: "Every", min: 0.1, max: 600, step: 0.1, default: 2, unit: "s", visibleWhen: { param: "mode", equals: "interval" } },
    { kind: "number", id: "count", label: "How many", min: 1, max: 200, default: 12, visibleWhen: { param: "mode", equals: "count" } },
    { kind: "number", id: "width", label: "Width", min: 100, max: 3840, step: 10, default: 640, unit: "px" },
    {
      kind: "select",
      id: "format",
      label: "Image format",
      default: "jpg",
      options: [
        { value: "jpg", label: "JPEG" },
        { value: "png", label: "PNG - lossless, larger" },
      ],
    },
  ],
  agent: {
    verbs: ["extract frames", "screenshot", "thumbnail", "still", "frame grab", "contact sheet"],
    description:
      "Extracts still images from a video: a single frame at a timecode, a frame every N " +
      "seconds, or N frames spread across the clip.",
    asks: ["mode"],
    consumes: consumesVideo,
    emits: "image/jpeg",
  },
  desktopAdvantage: DESKTOP_PITCH,

  async run(input, params, ctx): Promise<ToolResult> {
    const f = firstFile(input);
    const info = await probe(f.bytes, sniffMime(f.bytes, f.name));
    const mode = str(params, "mode");
    const width = Math.round(num(params, "width"));
    const format = str(params, "format");
    const mimeOut = format === "png" ? "image/png" : "image/jpeg";
    const ext = extOf(f.name);
    const stem = f.name.replace(/\.[^.]+$/, "");

    if (mode === "single") {
      const at = parseTimecode(str(params, "at"));
      const bytes = await runFFmpeg(
        {
          inputName: `in.${ext}`,
          inputBytes: f.bytes,
          outputName: `out.${format}`,
          args: ({ input: i, output: o }) => [
            "-ss", String(at), "-i", i, "-frames:v", "1", "-vf", `scale=${width}:-2`, o,
          ],
        },
        ctx,
      );
      return {
        files: [{ name: `${stem}-${formatTimecode(at).replace(/[:.]/g, "-")}.${format}`, type: mimeOut, bytes }],
        values: [
          { label: "Frame at", value: formatTimecode(at) },
          { label: "Size", value: humanBytes(bytes.byteLength) },
        ],
        summary: `Grabbed one frame at ${formatTimecode(at)}.`,
      };
    }

    const duration = info.durationSeconds ?? 0;
    let fpsExpr: string;
    let expected: number;

    if (mode === "interval") {
      const every = num(params, "every");
      fpsExpr = `fps=1/${every}`;
      expected = duration > 0 ? Math.min(200, Math.ceil(duration / every)) : 50;
    } else {
      const count = Math.round(num(params, "count"));
      if (duration <= 0) {
        throw new Error(
          "Spreading frames evenly needs the clip's duration, which this browser could not read. " +
            "Use the 'every N seconds' mode instead.",
        );
      }
      fpsExpr = `fps=${(count / duration).toFixed(6)}`;
      expected = count;
    }

    const frames = await runFFmpegMulti(
      {
        inputName: `in.${ext}`,
        inputBytes: f.bytes,
        outputPattern: `frame-%04d.${format}`,
        expectedCount: expected,
        args: ({ input: i, output: o }) => [
          "-i", i, "-vf", `${fpsExpr},scale=${width}:-2`, "-vsync", "0", o,
        ],
      },
      ctx,
    );

    if (frames.length === 0) throw new Error("No frames were produced. The clip may be shorter than the interval.");

    return {
      files: frames.map((fr, idx) => ({
        name: `${stem}-frame-${String(idx + 1).padStart(3, "0")}.${format}`,
        type: mimeOut,
        bytes: fr.bytes,
      })),
      values: [
        { label: "Frames", value: String(frames.length) },
        { label: "Total size", value: humanBytes(frames.reduce((a, b) => a + b.bytes.byteLength, 0)) },
      ],
      summary: `Extracted ${frames.length} frames at ${width}px wide.`,
    };
  },
};

/* --------------------------------------------------------------- 8. reverse */

export const videoReverse: Tool = {
  id: "video-reverse",
  name: "Reverse Video",
  blurb: "Play a clip backwards, audio included.",
  category: "video",
  icon: "Rewind",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: VIDEO_ACCEPT },
  params: [{ kind: "toggle", id: "reverseAudio", label: "Reverse the audio too", default: true }],
  agent: {
    verbs: ["reverse", "backwards", "play backward", "rewind"],
    description: "Reverses a video clip. Memory-bound, because reversing requires buffering every frame.",
    consumes: consumesVideo,
    emits: "video/mp4",
  },
  desktopAdvantage:
    "Reversing buffers every frame in memory, so in a browser tab it is limited to short clips. The desktop app has no such ceiling.",

  async run(input, params, ctx): Promise<ToolResult> {
    const f = firstFile(input);
    const info = await probe(f.bytes, sniffMime(f.bytes, f.name));

    if (info.durationSeconds && info.durationSeconds > 60) {
      throw new Error(
        `Reversing holds every frame in memory, so the browser version is capped at 60 seconds; ` +
          `this clip is ${formatTimecode(info.durationSeconds)}. Trim it first, or use the desktop app.`,
      );
    }

    const withAudio = bool(params, "reverseAudio");
    const bytes = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.mp4",
        durationSeconds: info.durationSeconds ?? undefined,
        args: ({ input: i, output: o }) => [
          "-i", i,
          ...(withAudio ? ["-vf", "reverse", "-af", "areverse"] : ["-vf", "reverse", "-an"]),
          "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
          "-movflags", "+faststart",
          o,
        ],
      },
      ctx,
    );

    return {
      files: [{ name: suffixName(reExtension(f.name, "mp4"), "-reversed"), type: "video/mp4", bytes }],
      values: [{ label: "Size", value: humanBytes(bytes.byteLength) }],
      summary: "Reversed the clip.",
    };
  },
};

/* ------------------------------------------------------------------ helpers */

function extOf(name: string): string {
  const e = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return /^[a-z0-9]{2,5}$/.test(e) ? e : "mp4";
}

export const videoTools: Tool[] = [
  videoTrim,
  videoCompress,
  videoToGif,
  videoConvert,
  videoMute,
  videoExtractAudio,
  videoResize,
  videoSpeed,
  videoFrames,
  videoReverse,
];
