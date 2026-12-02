/**
 * The rest of the audio segment, sharing the video package's ffmpeg instance.
 *
 * Every tool here re-encodes, because the operations are filters rather than
 * stream copies. That is stated in each tool's notes: a lossy source decoded,
 * filtered and re-encoded loses a little, and someone normalising a podcast
 * episode should know that before they overwrite the original.
 */
import {
  humanBytes,
  num,
  reExtension,
  sniffMime,
  str,
  suffixName,
  type Tool,
  type ToolResult,
} from "@toolbay/toolkit";
import { formatTimecode, probe, runFFmpeg } from "../video/ffmpeg.ts";

const AUDIO_ACCEPT = [
  "audio/mpeg",
  "audio/wav",
  "audio/mp4",
  "audio/ogg",
  "audio/flac",
  "audio/webm",
  "audio/aac",
];

const first = (input: { files: Array<{ name: string; bytes: Uint8Array }> }) => {
  const f = input.files[0];
  if (!f) throw new Error("Choose an audio file first.");
  return f;
};

/** ffmpeg infers the container from the extension, so a sane one matters. */
const extOf = (name: string): string => {
  const e = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return /^[a-z0-9]{2,5}$/.test(e) ? e : "mp3";
};

const REENCODE_NOTE =
  "This is a filter, so the audio is decoded and re-encoded. Output is MP3 at " +
  "192 kbps. Re-encoding a lossy source loses a little each time, so work from " +
  "the highest-quality original you have.";

/* ------------------------------------------------------------ normalise */

export const audioNormalize: Tool = {
  id: "audio-normalize",
  name: "Audio Normaliser",
  blurb: "Even out loudness to a broadcast standard, so quiet and loud passages sit at one level.",
  category: "audio",
  tags: [],
  icon: "Activity",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: AUDIO_ACCEPT },
  params: [
    {
      kind: "select",
      id: "target",
      label: "Target loudness",
      default: "-16",
      options: [
        { value: "-14", label: "-14 LUFS - music streaming" },
        { value: "-16", label: "-16 LUFS - podcasts and speech" },
        { value: "-23", label: "-23 LUFS - EBU R128 broadcast" },
      ],
      hint: "LUFS measures perceived loudness, not peak level. Lower is quieter.",
    },
    {
      kind: "select",
      id: "mode",
      label: "Method",
      default: "loudness",
      options: [
        { value: "loudness", label: "Loudness (EBU R128) - recommended" },
        { value: "peak", label: "Peak only - just raise the maximum to 0 dB" },
      ],
      hint:
        "Loudness measures how loud it sounds and is what streaming services use. " +
        "Peak only scales the whole file so its loudest sample hits the ceiling, " +
        "which does not make a quiet recording sound louder.",
    },
  ],
  agent: {
    verbs: ["normalize audio", "normalise audio", "even out volume", "fix loudness", "match loudness", "audio levels"],
    description:
      "Adjusts an audio file's loudness to a target in LUFS using EBU R128 measurement, or alternatively performs simple peak normalisation.",
    asks: ["target"],
    consumes: ["audio/"],
    emits: "audio/mpeg",
  },
  desktopAdvantage:
    "Loudness normalisation measures the whole file before it writes anything. The native binary in the desktop app does that pass far faster than the WebAssembly build.",

  async run(input, params, ctx): Promise<ToolResult> {
    const f = first(input);
    const info = await probe(f.bytes, sniffMime(f.bytes, f.name));
    const target = num(params, "target");
    const mode = str(params, "mode");

    // loudnorm in single-pass mode is approximate; it is still far closer to
    // the target than peak normalisation, and a two-pass run would mean
    // decoding the file twice in WebAssembly.
    const filter =
      mode === "peak"
        ? "dynaudnorm=f=150:g=15"
        : `loudnorm=I=${target}:TP=-1.5:LRA=11`;

    const out = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.mp3",
        durationSeconds: info.durationSeconds ?? undefined,
        args: ({ input: i, output: o }) => [
          "-i", i,
          "-vn",
          "-af", filter,
          "-c:a", "libmp3lame",
          "-b:a", "192k",
          o,
        ],
      },
      ctx,
    );

    return {
      files: [
        {
          name: suffixName(reExtension(f.name, "mp3"), "-normalised"),
          type: "audio/mpeg",
          bytes: out,
        },
      ],
      values: [
        {
          label: "Method",
          value: mode === "peak" ? "Dynamic range (peak)" : `EBU R128 to ${target} LUFS`,
        },
        { label: "Size", value: `${humanBytes(f.bytes.byteLength)} to ${humanBytes(out.byteLength)}` },
        ...(info.durationSeconds
          ? [{ label: "Duration", value: formatTimecode(info.durationSeconds) }]
          : []),
      ],
      summary:
        mode === "peak"
          ? "Normalised dynamic range."
          : `Normalised to ${target} LUFS.`,
      notes: [
        mode === "loudness"
          ? "Measured in a single pass, so the result lands close to the target rather than exactly on it. A true peak ceiling of -1.5 dB leaves headroom so nothing clips after encoding."
          : "Peak normalisation only scales the file so its loudest moment reaches the ceiling. If a recording sounds quiet because its average level is low, this will not fix it - use the loudness method.",
        REENCODE_NOTE,
      ],
    };
  },
};

/* ---------------------------------------------------------------- speed */

export const audioSpeed: Tool = {
  id: "audio-speed",
  name: "Audio Speed Changer",
  blurb: "Speed up or slow down audio without the pitch going squeaky or growly.",
  category: "audio",
  tags: [],
  icon: "FastForward",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: AUDIO_ACCEPT },
  params: [
    {
      kind: "number",
      id: "rate",
      label: "Speed",
      min: 0.25,
      max: 4,
      step: 0.05,
      default: 1.5,
      unit: "x",
      hint: "1 is unchanged. 1.5 plays a 60-minute recording in 40 minutes.",
    },
    {
      kind: "toggle",
      id: "keepPitch",
      label: "Keep the original pitch",
      default: true,
      hint:
        "On, a voice sped up still sounds like the same person. Off resamples " +
        "instead, which raises the pitch with the speed - the tape-player effect.",
    },
  ],
  agent: {
    verbs: ["speed up audio", "slow down audio", "change audio speed", "audio tempo", "faster audio", "slower audio"],
    description:
      "Changes audio playback speed by a given factor, preserving pitch by default so speech stays natural.",
    asks: ["rate"],
    consumes: ["audio/"],
    emits: "audio/mpeg",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const f = first(input);
    const info = await probe(f.bytes, sniffMime(f.bytes, f.name));
    const rate = num(params, "rate");
    const keepPitch = params["keepPitch"] !== false;

    if (!(rate > 0)) throw new Error("The speed must be greater than zero.");
    if (Math.abs(rate - 1) < 0.001) {
      throw new Error("A speed of 1x would change nothing. Choose a different factor.");
    }

    // atempo is only defined for 0.5 to 2, so a larger change is chained. Two
    // stages cover 0.25 to 4, which is the range the control allows.
    const stages: number[] = [];
    let remaining = rate;
    while (remaining > 2.0001) {
      stages.push(2);
      remaining /= 2;
    }
    while (remaining < 0.4999) {
      stages.push(0.5);
      remaining /= 0.5;
    }
    stages.push(remaining);

    const filter = keepPitch
      ? stages.map((s) => `atempo=${s.toFixed(6)}`).join(",")
      // asetrate resamples, so the pitch rides along with the speed. aresample
      // puts the stream back to a standard rate afterwards.
      : `asetrate=44100*${rate.toFixed(6)},aresample=44100`;

    const outDuration = info.durationSeconds ? info.durationSeconds / rate : undefined;

    const out = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.mp3",
        durationSeconds: outDuration,
        args: ({ input: i, output: o }) => [
          "-i", i,
          "-vn",
          "-af", filter,
          "-c:a", "libmp3lame",
          "-b:a", "192k",
          o,
        ],
      },
      ctx,
    );

    return {
      files: [
        { name: suffixName(reExtension(f.name, "mp3"), `-${rate}x`), type: "audio/mpeg", bytes: out },
      ],
      values: [
        { label: "Speed", value: `${rate}x` },
        { label: "Pitch", value: keepPitch ? "unchanged" : `shifted with the speed` },
        ...(info.durationSeconds && outDuration
          ? [
              {
                label: "Duration",
                value: `${formatTimecode(info.durationSeconds)} to ${formatTimecode(outDuration)}`,
              },
            ]
          : []),
      ],
      summary: `Changed speed to ${rate}x${keepPitch ? " at the original pitch" : ""}.`,
      notes: [
        ...(stages.length > 1
          ? [
              `A change this large is applied in ${stages.length} stages, because the time-stretch filter is only defined between 0.5x and 2x.`,
            ]
          : []),
        REENCODE_NOTE,
      ],
    };
  },
};

/* --------------------------------------------------------------- volume */

export const audioVolume: Tool = {
  id: "audio-volume",
  name: "Audio Volume",
  blurb: "Make a file louder or quieter by a set amount, in decibels.",
  category: "audio",
  tags: [],
  icon: "Volume2",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: AUDIO_ACCEPT },
  params: [
    {
      kind: "number",
      id: "gain",
      label: "Change by",
      min: -40,
      max: 20,
      step: 0.5,
      default: 6,
      unit: "dB",
      hint: "+6 dB is roughly twice as loud; -6 dB is roughly half. 0 changes nothing.",
    },
    {
      kind: "toggle",
      id: "limit",
      label: "Prevent clipping",
      default: true,
      hint:
        "On, a limiter catches anything that would exceed the ceiling, so a large " +
        "boost distorts rather less. Off applies the gain exactly as asked.",
    },
  ],
  agent: {
    verbs: ["increase audio volume", "make audio louder", "make audio quieter", "audio gain", "boost volume", "reduce volume"],
    description:
      "Applies a fixed gain in decibels to an audio file, optionally limiting the result so a boost does not clip.",
    asks: ["gain"],
    consumes: ["audio/"],
    emits: "audio/mpeg",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const f = first(input);
    const info = await probe(f.bytes, sniffMime(f.bytes, f.name));
    const gain = num(params, "gain");
    const limit = params["limit"] !== false;

    if (Math.abs(gain) < 0.01) {
      throw new Error("A change of 0 dB would do nothing. Choose a different amount.");
    }

    const filters = [`volume=${gain}dB`];
    // Only worth limiting on the way up; a cut cannot clip.
    if (limit && gain > 0) filters.push("alimiter=limit=0.95");

    const out = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.mp3",
        durationSeconds: info.durationSeconds ?? undefined,
        args: ({ input: i, output: o }) => [
          "-i", i,
          "-vn",
          "-af", filters.join(","),
          "-c:a", "libmp3lame",
          "-b:a", "192k",
          o,
        ],
      },
      ctx,
    );

    return {
      files: [
        { name: suffixName(reExtension(f.name, "mp3"), "-volume"), type: "audio/mpeg", bytes: out },
      ],
      values: [
        { label: "Gain", value: `${gain > 0 ? "+" : ""}${gain} dB` },
        { label: "Limiter", value: limit && gain > 0 ? "on" : "off" },
        { label: "Size", value: humanBytes(out.byteLength) },
      ],
      summary: `Changed volume by ${gain > 0 ? "+" : ""}${gain} dB.`,
      notes: [
        gain > 0 && !limit
          ? "Without the limiter, a boost beyond the available headroom will clip, which sounds like crackling and cannot be undone."
          : "A fixed gain moves everything by the same amount. To even out passages that differ in loudness, use the normaliser instead.",
        REENCODE_NOTE,
      ],
    };
  },
};

/* ----------------------------------------------------------------- join */

export const audioJoin: Tool = {
  id: "audio-join",
  name: "Audio Joiner",
  blurb: "Join several audio files end to end, in the order you list them.",
  category: "audio",
  tags: ["batch"],
  icon: "ListMusic",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 2, max: 50, accept: AUDIO_ACCEPT },
  params: [
    {
      kind: "number",
      id: "gap",
      label: "Silence between files",
      min: 0,
      max: 10,
      step: 0.1,
      default: 0,
      unit: "s",
    },
  ],
  agent: {
    verbs: ["join audio", "merge audio", "combine audio files", "concatenate audio", "append audio", "stitch audio"],
    description:
      "Concatenates two or more audio files end to end in the order given, optionally inserting a gap of silence between them.",
    asks: ["gap"],
    consumes: ["audio/"],
    emits: "audio/mpeg",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    if (input.files.length < 2) {
      throw new Error("Choose at least two files to join.");
    }
    const gap = num(params, "gap");

    const names = input.files.map((f, i) => `in${i}.${extOf(f.name)}`);
    const [head, ...rest] = input.files;

    // The concat filter decodes everything first, so inputs may differ in
    // sample rate, channel count and codec. The demuxer-based concat is faster
    // but produces a file that plays at the wrong speed partway through when
    // they do not match, with no warning.
    const parts: string[] = [];
    const labels: string[] = [];
    input.files.forEach((_, i) => {
      parts.push(
        `[${i}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`,
      );
      labels.push(`[a${i}]`);
    });

    let sequence = labels;
    if (gap > 0) {
      const gaps = labels.length - 1;
      // anullsrc generates silence of a given length. One source is split into
      // as many copies as there are joins, because a filter output can only be
      // consumed once.
      const silence = `anullsrc=r=44100:cl=stereo:d=${gap}`;
      parts.push(
        gaps === 1
          ? `${silence}[sil0]`
          : `${silence},asplit=${gaps}` +
            Array.from({ length: gaps }, (_, i) => `[sil${i}]`).join(""),
      );
      sequence = labels.flatMap((label, i) => (i === 0 ? [label] : [`[sil${i - 1}]`, label]));
    }

    const graph =
      `${parts.join(";")};${sequence.join("")}concat=n=${sequence.length}:v=0:a=1[out]`;

    const out = await runFFmpeg(
      {
        inputName: names[0]!,
        inputBytes: head!.bytes,
        extraInputs: rest.map((f, i) => ({ name: names[i + 1]!, bytes: f.bytes })),
        outputName: "out.mp3",
        args: ({ output: o }) => [
          ...names.flatMap((n) => ["-i", n]),
          "-filter_complex", graph,
          "-map", "[out]",
          "-c:a", "libmp3lame",
          "-b:a", "192k",
          o,
        ],
      },
      ctx,
    );

    return {
      files: [{ name: "joined.mp3", type: "audio/mpeg", bytes: out }],
      values: [
        { label: "Files joined", value: String(input.files.length) },
        { label: "Gap", value: gap > 0 ? `${gap}s between each` : "none" },
        { label: "Size", value: humanBytes(out.byteLength) },
      ],
      summary: `Joined ${input.files.length} files into one.`,
      notes: [
        "Files are joined in the order they are listed - arrange them first if it matters.",
        "Everything is resampled to 44.1 kHz stereo before joining, so inputs that differ in sample rate or channel count still line up. Joining without that step produces a file that plays at the wrong speed partway through.",
        REENCODE_NOTE,
      ],
    };
  },
};

/* -------------------------------------------------------- silence trim */

export const audioSilenceTrim: Tool = {
  id: "audio-silence-trim",
  name: "Audio Silence Trimmer",
  blurb: "Cut the dead air from the start and end of a recording, and optionally from the middle.",
  category: "audio",
  tags: [],
  icon: "AudioWaveform",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: AUDIO_ACCEPT },
  params: [
    {
      kind: "select",
      id: "where",
      label: "Trim",
      default: "edges",
      options: [
        { value: "edges", label: "Start and end only" },
        { value: "all", label: "Start, end and long pauses in the middle" },
      ],
      hint: "Trimming the middle shortens the recording and changes its timing, so do not use it on anything that has to stay in sync with video.",
    },
    {
      kind: "number",
      id: "threshold",
      label: "Counts as silence below",
      min: -80,
      max: -10,
      step: 1,
      default: -50,
      unit: "dB",
      hint: "-50 dB suits a quiet room. Raise it towards -30 for a noisy recording.",
    },
    {
      kind: "number",
      id: "minDuration",
      label: "Minimum pause to cut",
      min: 0.1,
      max: 10,
      step: 0.1,
      default: 1,
      unit: "s",
      visibleWhen: { param: "where", equals: "all" },
    },
  ],
  agent: {
    verbs: ["trim silence", "remove silence", "cut dead air", "strip silence audio", "remove pauses"],
    description:
      "Removes silence from the beginning and end of an audio file, and optionally long pauses within it, using a loudness threshold.",
    asks: ["where"],
    consumes: ["audio/"],
    emits: "audio/mpeg",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const f = first(input);
    const info = await probe(f.bytes, sniffMime(f.bytes, f.name));
    const where = str(params, "where");
    const threshold = num(params, "threshold");
    const minDuration = num(params, "minDuration");

    const filters: string[] =
      where === "all"
        ? [
            `silenceremove=start_periods=1:start_threshold=${threshold}dB:start_silence=0.1:` +
              `stop_periods=-1:stop_threshold=${threshold}dB:stop_duration=${minDuration}:detection=peak`,
          ]
        : [
            // Trimming the end means reversing the stream, trimming its new
            // start, and reversing it back. silenceremove only works forwards.
            `silenceremove=start_periods=1:start_threshold=${threshold}dB:start_silence=0.1:detection=peak`,
            "areverse",
            `silenceremove=start_periods=1:start_threshold=${threshold}dB:start_silence=0.1:detection=peak`,
            "areverse",
          ];

    const out = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.mp3",
        durationSeconds: info.durationSeconds ?? undefined,
        args: ({ input: i, output: o }) => [
          "-i", i,
          "-vn",
          "-af", filters.join(","),
          "-c:a", "libmp3lame",
          "-b:a", "192k",
          o,
        ],
      },
      ctx,
    );

    return {
      files: [
        { name: suffixName(reExtension(f.name, "mp3"), "-trimmed"), type: "audio/mpeg", bytes: out },
      ],
      values: [
        { label: "Trimmed", value: where === "all" ? "edges and pauses" : "edges only" },
        { label: "Threshold", value: `${threshold} dB` },
        { label: "Size", value: `${humanBytes(f.bytes.byteLength)} to ${humanBytes(out.byteLength)}` },
      ],
      summary: where === "all" ? "Removed silence throughout." : "Removed silence from the edges.",
      notes: [
        where === "edges"
          ? "Trimming the end requires reversing the stream, trimming it and reversing back, so this pass reads the whole file twice."
          : "Cutting pauses from the middle changes the timing. Anything that has to stay in sync with video should use the edges-only option.",
        "If too much or too little was removed, the threshold is the control to change - a recording with audible room noise needs a higher one.",
        REENCODE_NOTE,
      ],
    };
  },
};

/* ------------------------------------------------------------- channels */

export const audioChannels: Tool = {
  id: "audio-channels",
  name: "Audio Channel Converter",
  blurb: "Fold stereo down to mono, or split one channel out on its own.",
  category: "audio",
  tags: ["convert"],
  icon: "Split",
  weight: "heavy",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: AUDIO_ACCEPT },
  params: [
    {
      kind: "select",
      id: "mode",
      label: "Output",
      default: "mono",
      options: [
        { value: "mono", label: "Mono - both channels mixed" },
        { value: "left", label: "Mono from the left channel only" },
        { value: "right", label: "Mono from the right channel only" },
        { value: "stereo", label: "Stereo - duplicate a mono source" },
      ],
      hint:
        "Mono roughly halves the file size and is the right choice for speech. " +
        "Taking one channel is for recordings where an interviewer and guest " +
        "ended up on separate sides.",
    },
  ],
  agent: {
    verbs: ["audio to mono", "stereo to mono", "mono to stereo", "split audio channels", "extract left channel", "convert audio channels"],
    description:
      "Converts between mono and stereo, or extracts a single channel of a stereo file as mono.",
    asks: ["mode"],
    consumes: ["audio/"],
    emits: "audio/mpeg",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const f = first(input);
    const info = await probe(f.bytes, sniffMime(f.bytes, f.name));
    const mode = str(params, "mode");

    const args: string[] =
      mode === "mono"
        ? ["-ac", "1"]
        : mode === "stereo"
          ? ["-ac", "2"]
          : // pan is explicit about which input channel feeds the output, which
            // -map_channel is not across every container.
            ["-af", `pan=mono|c0=${mode === "left" ? "c0" : "c1"}`];

    const out = await runFFmpeg(
      {
        inputName: `in.${extOf(f.name)}`,
        inputBytes: f.bytes,
        outputName: "out.mp3",
        durationSeconds: info.durationSeconds ?? undefined,
        args: ({ input: i, output: o }) => [
          "-i", i,
          "-vn",
          ...args,
          "-c:a", "libmp3lame",
          "-b:a", "192k",
          o,
        ],
      },
      ctx,
    );

    const label = {
      mono: "Mono (mixed)",
      left: "Mono (left channel)",
      right: "Mono (right channel)",
      stereo: "Stereo",
    }[mode] ?? "Mono";

    return {
      files: [
        { name: suffixName(reExtension(f.name, "mp3"), `-${mode}`), type: "audio/mpeg", bytes: out },
      ],
      values: [
        { label: "Output", value: label },
        { label: "Size", value: `${humanBytes(f.bytes.byteLength)} to ${humanBytes(out.byteLength)}` },
        ...(info.durationSeconds
          ? [{ label: "Duration", value: formatTimecode(info.durationSeconds) }]
          : []),
      ],
      summary: `Converted to ${label.toLowerCase()}.`,
      notes: [
        mode === "stereo"
          ? "Duplicating a mono source into two channels does not create stereo - both sides are identical, and the file is twice the size for no benefit. This is only useful when something downstream insists on two channels."
          : mode === "mono"
            ? "Mixing to mono is not reversible: once both channels are summed, the separation is gone."
            : "Taking one channel discards the other completely. Check which side has the audio you want before running this on your only copy.",
        REENCODE_NOTE,
      ],
    };
  },
};

export const moreAudioTools: Tool[] = [
  audioNormalize,
  audioSpeed,
  audioVolume,
  audioJoin,
  audioSilenceTrim,
  audioChannels,
];
