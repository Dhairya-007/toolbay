/**
 * Search metadata for every tool page.
 *
 * Why this is a separate module rather than fields on `Tool`: the tool
 * definitions are about behaviour, and mixing 40 lines of marketing copy into
 * each one makes them unreadable. More importantly, this file is the one place
 * to audit what the site claims in search results.
 *
 * The strategy is deliberate. A generic "free online tools" site cannot
 * out-rank the incumbents on head terms like "image compressor" - they have a
 * decade of backlinks. What it can win is the qualified long tail, where the
 * searcher has already decided they do not want to upload their file:
 *
 *   "compress image without uploading"
 *   "remove exif data offline"
 *   "trim video locally in browser"
 *
 * Those phrases have low competition and convert far better, because the page
 * is genuinely the thing they were looking for. So every record below leads
 * with the privacy qualifier rather than burying it.
 */

import { BRAND } from "./brand.ts";
import type { Tool } from "./types.ts";

export interface FaqEntry {
  q: string;
  a: string;
}

export interface ToolSeo {
  /** Under ~60 characters before the brand suffix, or Google truncates it. */
  title: string;
  /** 150-160 characters. Longer gets cut; shorter wastes the slot. */
  description: string;
  h1: string;
  keywords: string[];
  /** Two or three sentences of genuinely useful prose, shown above the tool. */
  intro: string;
  howTo: string[];
  faqs: FaqEntry[];
  related: string[];
}

const PRIVACY_FAQ: FaqEntry = {
  q: "Are my files uploaded to a server?",
  a:
    `No. ${BRAND.name} has no server and no backend. Every tool runs inside your own browser ` +
    `using WebAssembly and the Canvas API, so your file never leaves your device. You can ` +
    `confirm this by opening your browser's network tab while the tool runs, or by ` +
    `disconnecting from the internet - the tools keep working.`,
};

const COST_FAQ: FaqEntry = {
  q: "Is it free, and is there a file size limit?",
  a:
    `It is free and open source under the ${BRAND.license} licence, with no account, no watermark ` +
    `and no daily cap. The only limit is your device's memory, since processing happens locally. ` +
    `The desktop app handles larger files than a browser tab can.`,
};

const DESKTOP_FAQ: FaqEntry = {
  q: "What does the desktop app add?",
  a:
    `The desktop app is the same tools with direct filesystem access: it processes whole folders, ` +
    `handles files too large for a browser tab, and works completely offline. It is a free ` +
    `download for Windows (.exe) and macOS (.dmg).`,
};

/**
 * Per-tool overrides. Anything omitted is generated from the tool definition by
 * `seoFor`, so a newly added tool still gets a complete, valid page.
 */
const OVERRIDES: Record<string, Partial<ToolSeo>> = {
  /* ------------------------------------------------------------------ image */
  "image-compress": {
    title: "Compress Images Without Uploading",
    description:
      "Compress JPEG, PNG and WebP images in your browser. Nothing is uploaded, there is no file limit and no watermark. See the exact byte saving before you download.",
    keywords: [
      "compress image without uploading", "offline image compressor", "compress jpeg locally",
      "reduce image file size", "image compressor no upload", "private image compression",
      "compress png offline", "batch image compressor", "webp compressor",
    ],
    intro:
      "Most image compressors upload your photo to someone else's server, compress it there and ask you to trust the deletion policy. This one does the work in your browser, so the file never travels. Pick a quality, watch the byte count, and download when you are happy.",
    faqs: [
      {
        q: "What quality setting should I use?",
        a: "78 is a good default - almost indistinguishable from the original on photographs while cutting file size by half or more. Flat colour and screenshots show artifacts sooner, so stay above 85 for those. Below 50 is visible on any image.",
      },
      {
        q: "Which format should I pick?",
        a: "WebP for the web: it is 25-35% smaller than JPEG at the same quality and every current browser supports it. JPEG if the file goes somewhere old or into a system you do not control. AVIF is smaller still but slow to encode. PNG only shrinks here by resampling, because it is already lossless.",
      },
      {
        q: "Why did my file get bigger?",
        a: "Small images of flat colour sometimes encode larger in WebP than in their original format. The tool detects this and keeps the original rather than handing you a worse file, and tells you it did.",
      },
    ],
    related: ["image-resize", "image-convert", "image-strip-metadata"],
  },
  "image-strip-metadata": {
    title: "Remove EXIF & GPS Data From Photos",
    description:
      "See the GPS coordinates, camera serial and timestamps hidden in your photos, then strip them. Runs entirely offline - the photo you are protecting is never uploaded.",
    keywords: [
      "remove exif data", "remove gps from photo", "strip metadata from image", "exif remover offline",
      "delete photo location data", "anonymise photo", "remove camera metadata",
      "photo privacy tool", "exif viewer and remover",
    ],
    intro:
      "A photo straight from a phone carries where it was taken, when, on what device, and sometimes the owner's name. This tool reads those tags and shows you them first - so you can see what was about to leak - then removes them by re-encoding the pixels into a clean file. Uploading a photo to a privacy tool rather defeats the purpose, so this one never does.",
    faqs: [
      {
        q: "What exactly gets removed?",
        a: "Everything outside the pixel data: GPS coordinates and altitude, camera make, model and serial number, lens serial, capture timestamp, owner and artist fields, software tags, maker notes, and the embedded thumbnail. Removal works by re-encoding the image into a fresh container, so no ancillary block survives - not just the ones listed.",
      },
      {
        q: "Does it reduce image quality?",
        a: "Stripping metadata requires a re-encode, so a lossy format loses a little. At the default 95% quality the difference is not visible. Choose PNG output if you need it mathematically lossless.",
      },
      {
        q: "Why does the embedded thumbnail matter?",
        a: "EXIF can hold a second, independent copy of the image. If you cropped something sensitive out of a photo, the thumbnail may still show the uncropped original - this has leaked real information more than once. It gets removed here.",
      },
      PRIVACY_FAQ,
    ],
    related: ["image-censor", "image-compress", "image-convert"],
  },
  "image-convert": {
    title: "Convert Images - PNG, JPG, WebP, AVIF",
    description:
      "Convert between PNG, JPEG, WebP and AVIF in your browser. Batch conversion, no upload, no account, no watermark. Handles transparency correctly.",
    keywords: [
      "convert png to jpg", "convert to webp", "image converter offline", "png to webp",
      "jpg to png converter", "avif converter", "heic to jpg", "batch image converter no upload",
    ],
    intro:
      "Format conversion without a round trip to a server. Drop in a batch, pick the target format, and the files are converted locally. Transparency is flattened onto a colour you choose when the target format has no alpha channel, rather than silently turning it black.",
    faqs: [
      {
        q: "Can it convert HEIC photos from my iPhone?",
        a: "In the browser, only if your browser can decode HEIC - Safari can, most others cannot. The desktop app handles HEIC everywhere. If a conversion fails, that is why, and the tool says so rather than failing silently.",
      },
      {
        q: "What happens to transparency converting PNG to JPEG?",
        a: "JPEG has no alpha channel. Transparent pixels would otherwise go black, so the tool flattens them onto a background colour you pick - white by default.",
      },
    ],
    related: ["image-compress", "image-resize", "image-base64"],
  },
  "image-resize": {
    title: "Resize Images in Bulk, Offline",
    description:
      "Resize images by percentage, by one edge, or to fit a box. Batch processing in your browser with no upload and no file size cap. Aspect ratio kept by default.",
    keywords: [
      "resize image online", "bulk image resizer", "resize image without uploading",
      "image resizer offline", "batch resize photos", "resize to 1080p", "thumbnail generator",
    ],
    intro:
      "Resizing is the single biggest lever on image file size - bigger than any quality slider. Drop in a folder's worth of images, choose how you want them sized, and get them all back at once. Aspect ratio is preserved unless you explicitly ask for exact dimensions.",
    faqs: [
      {
        q: "What is the difference between 'fit' and 'exact'?",
        a: "Fit scales the image down until it sits inside the box you give, keeping its proportions - nothing is distorted or cropped. Exact forces both dimensions, which stretches the image if the aspect ratio does not match. Use fit unless you know you want the distortion.",
      },
      {
        q: "Can it make images larger?",
        a: "Yes, but use the dedicated upscaler, which enlarges in steps and holds detail noticeably better than a single jump.",
      },
    ],
    related: ["image-compress", "image-crop", "image-upscale"],
  },
  "image-crop": {
    title: "Crop Images to Any Aspect Ratio",
    description:
      "Crop images to 1:1, 16:9, 9:16, 4:5 or an exact pixel box, anchored where you choose. Batch cropping in the browser with no upload.",
    keywords: [
      "crop image online", "crop to square", "crop image to aspect ratio", "bulk crop images",
      "instagram crop tool", "crop without uploading", "9:16 crop",
    ],
    intro:
      "Crop a batch of images to the same aspect ratio in one pass - square for a feed, 9:16 for a story, 16:9 for a slide. Choose which part of the frame to keep when the crop has to discard something.",
    faqs: [
      {
        q: "Does cropping reduce quality?",
        a: "Cropping itself discards only the pixels outside the box; the rest are untouched. The re-encode that follows loses a little in lossy formats, which is why the tool keeps your source format and encodes at high quality.",
      },
    ],
    related: ["image-resize", "image-censor", "image-border"],
  },
  "image-censor": {
    title: "Blur or Censor Part of an Image",
    description:
      "Permanently pixelate, blur or black out a face, licence plate or address in an image. The pixels are discarded, not covered - and nothing is uploaded.",
    keywords: [
      "blur face in photo", "censor image online", "pixelate image", "redact image",
      "hide licence plate", "black out part of image", "blur private information",
    ],
    intro:
      "Covering something with a black rectangle in an image editor often leaves the original pixels underneath, recoverable by anyone who looks. This tool resamples the region away, so there is no layer to peel back and no original left in the file.",
    faqs: [
      {
        q: "Can the censored area be recovered?",
        a: "No. Pixelating works by scaling the region down and back up, which destroys the information rather than hiding it. Unlike a drawn-on rectangle in a layered editor, there is no original underneath. Choose a large block size for anything genuinely sensitive - fine pixelation on text has been reversed before.",
      },
      {
        q: "Which method should I use for a face?",
        a: "Pixelate with a strength of 20 or more. It is obviously deliberate, which matters if anyone questions whether the image was altered, and it is harder to reverse than a light blur.",
      },
      PRIVACY_FAQ,
    ],
    related: ["image-strip-metadata", "image-crop", "image-watermark"],
  },
  "image-watermark": {
    title: "Add a Watermark to Images in Bulk",
    description:
      "Stamp text across images in a corner or tiled diagonally so it cannot be cropped out. Batch watermarking in your browser, no upload required.",
    keywords: [
      "add watermark to image", "bulk watermark photos", "watermark text on image",
      "tiled watermark", "copyright images", "free watermark tool no upload",
    ],
    intro:
      "Add your name, a copyright line or a CONFIDENTIAL stamp across a batch of images. Tiled mode repeats the text diagonally over the whole frame, which is the only placement that survives someone cropping the corners off.",
    faqs: [
      {
        q: "How do I stop someone cropping the watermark off?",
        a: "Use tiled mode. A corner watermark takes one crop to remove; a diagonal tile across the whole frame cannot be removed without destroying the image. Keep opacity around 40% so it is visible without ruining the picture.",
      },
    ],
    related: ["image-border", "image-collage", "image-compress"],
  },
  "image-favicon": {
    title: "Favicon Generator - ICO and PNG Set",
    description:
      "Turn one image into favicon.ico plus every PNG size browsers and phones ask for, with the manifest and HTML snippet. Generated locally, no upload.",
    keywords: [
      "favicon generator", "create favicon.ico", "apple touch icon generator",
      "png to ico", "site icon generator", "webmanifest generator", "favicon from image",
    ],
    intro:
      "A complete favicon set is more than one file: browsers want 16 and 32 pixel PNGs, iOS wants a 180 pixel touch icon, Android wants 192 and 512, and older Windows still wants a real multi-resolution .ico. This generates all of them from one source image, plus the manifest and the markup to paste into your head.",
    faqs: [
      {
        q: "Do I still need favicon.ico in 2026?",
        a: "Yes, for two reasons: browsers request /favicon.ico from the site root whether or not you link it, and some tooling and older Windows contexts only read ICO. It costs a couple of kilobytes, so include it.",
      },
      {
        q: "What size should my source image be?",
        a: "At least 512x512 and square. Smaller sources get upscaled for the Android icons and look soft. Simple, high-contrast artwork works best - fine detail disappears at 16 pixels.",
      },
    ],
    related: ["image-palette", "image-convert", "image-resize"],
  },
  "image-palette": {
    title: "Extract a Colour Palette From an Image",
    description:
      "Pull the dominant colours out of any image as hex, RGB and ready-to-paste CSS variables. Uses k-means clustering, runs locally, nothing uploaded.",
    keywords: [
      "extract colors from image", "color palette generator", "dominant color from image",
      "image to css variables", "hex colors from photo", "color picker from image",
    ],
    intro:
      "Build a palette from a photograph, a screenshot or a logo. The tool clusters the image's pixels rather than sampling a few points, so the colours it returns are the ones that actually dominate the image, with the share of pixels each one accounts for.",
    faqs: [
      {
        q: "How does it decide which colours are dominant?",
        a: "k-means clustering in RGB space with deterministic k-means++ seeding, so the same image always gives the same palette. Near-white and near-black are filtered out by default, because backgrounds otherwise crowd out everything interesting.",
      },
    ],
    related: ["image-favicon", "image-base64", "image-border"],
  },
  "image-collage": {
    title: "Make a Collage or Contact Sheet",
    description:
      "Arrange images into a grid - a contact sheet, a before and after, a moodboard - with captions and spacing you control. Built in your browser.",
    keywords: [
      "photo collage maker", "contact sheet generator", "combine images into one",
      "image grid maker", "side by side images", "moodboard maker free",
    ],
    intro:
      "Lay several images out in one grid image. Set the columns, the cell size and the gap; choose whether images fill their cell or sit inside it whole. Optionally caption each one with its filename, which makes this a quick contact sheet for reviewing a shoot.",
    faqs: [
      {
        q: "What is the difference between cover and contain?",
        a: "Cover scales each image until it fills its cell and crops the overflow, giving a tidy grid with no gaps. Contain fits the whole image inside the cell and leaves background showing. Cover looks better for a moodboard; contain is right when you must see every image in full.",
      },
    ],
    related: ["image-border", "image-resize", "image-watermark"],
  },
  "image-border": {
    title: "Add a Border or Padding to an Image",
    description:
      "Add a solid border, breathing room or rounded corners around images in bulk. Runs in your browser with no upload and no watermark.",
    keywords: [
      "add border to image", "image padding tool", "rounded corners image",
      "add frame to photo", "white border instagram", "bulk add border",
    ],
    intro:
      "Add a frame or some breathing room around an image - useful for slides, thumbnails and social posts where an edge-to-edge image looks cramped. Rounded corners need a format with transparency, so the tool switches to PNG automatically and tells you why.",
    faqs: [],
    related: ["image-collage", "image-crop", "image-watermark"],
  },
  "image-upscale": {
    title: "Upscale an Image Without Uploading",
    description:
      "Enlarge images 1.5x to 4x using stepped resampling, which holds edge detail better than a single jump. Runs locally in your browser.",
    keywords: [
      "upscale image", "enlarge image without losing quality", "increase image resolution",
      "image upscaler free", "2x image upscale", "make image bigger",
    ],
    intro:
      "Enlarge an image in several gentle passes rather than one big jump, which keeps edges noticeably tighter. This is honest resampling, not AI super-resolution: it will not invent detail that was never captured, and the tool says so rather than implying otherwise.",
    faqs: [
      {
        q: "Is this AI upscaling?",
        a: "No. It is stepped bicubic resampling, which smooths rather than reconstructs. AI super-resolution genuinely does invent plausible detail and can do better on photographs, but it needs a model of several hundred megabytes. A blurry source stays blurry here - that is the honest answer.",
      },
      {
        q: "Why enlarge in multiple passes?",
        a: "Each pass resamples from an already-smoothed source, which produces tighter edges than one large interpolation. The difference is visible at 3x and above.",
      },
    ],
    related: ["image-resize", "image-compress", "image-convert"],
  },
  "image-base64": {
    title: "Convert an Image to a Base64 Data URI",
    description:
      "Encode images as base64 data URIs for CSS or HTML, with the real size cost shown. Runs in your browser - the image is never uploaded.",
    keywords: [
      "image to base64", "base64 encode image", "data uri generator", "inline image css",
      "png to base64", "convert image to data url",
    ],
    intro:
      "Encode an image as a data URI to inline it in CSS or HTML, saving an HTTP request. The tool shows the real byte cost, because base64 adds about a third to the size and inlined images cannot be cached separately - worth it under a few kilobytes, rarely above.",
    faqs: [
      {
        q: "When is inlining an image actually a good idea?",
        a: "Below roughly 4 KB, for an image needed on first paint - a small icon or a logo in critical CSS. Above that, the 33% size penalty and the loss of separate caching outweigh the saved request.",
      },
    ],
    related: ["image-convert", "image-compress", "image-palette"],
  },
  "image-rotate": {
    title: "Rotate and Flip Images in Bulk",
    description:
      "Rotate images by 90 degree steps or any angle, and mirror them horizontally or vertically. Batch processing in your browser, nothing uploaded.",
    keywords: [
      "rotate image online", "flip image", "mirror image", "rotate photo 90 degrees",
      "bulk rotate images", "straighten photo",
    ],
    intro:
      "Rotate or mirror a batch of images at once. Ninety degree steps are exact and lossless in effect; a custom angle expands the canvas so the corners are not clipped and fills the gaps with a colour you choose.",
    faqs: [],
    related: ["image-crop", "image-resize", "image-border"],
  },

  /* ------------------------------------------------------------------ video */
  "video-trim": {
    title: "Trim a Video Without Uploading It",
    description:
      "Cut a clip out of a video in your browser. Stream-copy mode is instant and lossless. No upload, no file size limit, no watermark on the output.",
    keywords: [
      "trim video online", "cut video without uploading", "video trimmer no watermark",
      "video cutter browser", "trim mp4 locally", "lossless video trim", "free video cutter",
    ],
    intro:
      "Most online video cutters upload your whole file, which for a phone video means waiting on a slow connection before anything happens. This runs ffmpeg in your browser, so trimming starts immediately and your footage never leaves the machine. Stream-copy mode does not re-encode at all, so it is near-instant and loses nothing.",
    faqs: [
      {
        q: "Why is my cut slightly early?",
        a: "Stream copy can only cut at a keyframe, which may be up to a second before the time you asked for. That is the price of not re-encoding. Switch on 'frame-exact' for a precise cut - it re-encodes, so it is slower but lands exactly where you asked.",
      },
      {
        q: "Is there a file size limit?",
        a: "No imposed limit, but a browser tab has a memory ceiling - around 2 GB in practice. Above that, use the desktop app, which streams through the native ffmpeg binary and has no such limit.",
      },
      DESKTOP_FAQ,
      PRIVACY_FAQ,
    ],
    related: ["video-compress", "video-to-gif", "video-resize"],
  },
  "video-compress": {
    title: "Compress Video in Your Browser",
    description:
      "Shrink an MP4 with H.264 CRF quality control. Runs locally via WebAssembly - no upload, no queue, no watermark, no account.",
    keywords: [
      "compress video online", "reduce video file size", "compress mp4 without uploading",
      "video compressor no watermark", "shrink video for email", "compress video locally",
    ],
    intro:
      "Compress a video by choosing a quality rather than guessing at a bitrate. CRF targets a consistent visual quality and lets the encoder spend bits where they matter. Capping the resolution usually saves more than the quality slider does, so the tool offers both.",
    faqs: [
      {
        q: "What CRF value should I use?",
        a: "26 is a good default. 23 is visually lossless for most footage, 30 is noticeably soft. Each step of about 6 roughly halves or doubles the file size. If the result is still too big, lower the resolution before pushing CRF past 30 - the result looks better.",
      },
      {
        q: "Why is it slow?",
        a: "The browser version runs a single-threaded WebAssembly build of ffmpeg, which is perhaps ten times slower than native. The desktop app uses the real ffmpeg binary across every core. For anything over a couple of minutes of footage, the app is worth the download.",
      },
      DESKTOP_FAQ,
    ],
    related: ["video-trim", "video-convert", "video-resize"],
  },
  "video-to-gif": {
    title: "Convert Video to GIF, Locally",
    description:
      "Turn a clip into an animated GIF with a generated colour palette, so it does not look dithered. Runs in your browser - no upload, no watermark.",
    keywords: [
      "video to gif", "mp4 to gif converter", "make a gif from video",
      "gif maker no watermark", "convert video to gif online free", "high quality gif",
    ],
    intro:
      "GIF is limited to 256 colours, which is why most converters produce a muddy, dithered mess. This one runs a two-pass palette generation - one pass to choose the optimal 256 colours for your specific clip, a second to map onto them - which is the difference between a GIF that looks deliberate and one that looks broken.",
    faqs: [
      {
        q: "My GIF is enormous. How do I shrink it?",
        a: "Drop the frame rate first, then the width. GIF has no meaningful interframe compression, so every frame costs nearly full price - halving the frame rate nearly halves the file. Ten to twelve frames per second still reads as motion.",
      },
      {
        q: "Should I use a GIF at all?",
        a: "Often not. A short MP4 or WebM is typically five to ten times smaller at better quality, and every platform now autoplays them. Use GIF when the destination genuinely only accepts GIF.",
      },
    ],
    related: ["video-trim", "video-frames", "video-compress"],
  },
  "video-convert": {
    title: "Convert Video - MP4, WebM, MOV",
    description:
      "Convert between MP4, WebM and MOV in your browser, or rewrap the container without re-encoding. No upload and no watermark.",
    keywords: [
      "convert video online", "mp4 to webm", "mov to mp4 converter",
      "video converter no upload", "webm converter", "free video format converter",
    ],
    intro:
      "Change a video's container and codec locally. If the existing codec is already legal in the target container, rewrap-only mode just repackages the streams - instant and perfectly lossless, where a full conversion would spend minutes to produce something slightly worse.",
    faqs: [
      {
        q: "When can I use rewrap-only mode?",
        a: "When the codec inside is already valid for the target container - H.264 video moving from MOV to MP4, for instance. If it is not, ffmpeg reports an error and you need a real conversion. It costs nothing to try rewrap first.",
      },
    ],
    related: ["video-compress", "video-trim", "video-extract-audio"],
  },
  "video-extract-audio": {
    title: "Extract Audio From Video to MP3",
    description:
      "Pull the soundtrack out of a video as MP3, WAV or AAC. Runs in your browser with no upload, no account and no file size cap.",
    keywords: [
      "extract audio from video", "video to mp3", "mp4 to mp3 converter",
      "rip audio from video", "get audio from mp4", "video to mp3 no upload",
    ],
    intro:
      "Extract a video's audio track and encode it as a standalone file. Useful for pulling a lecture into a podcast app or getting a voice memo out of a screen recording. Because it runs locally, there is no upload wait and no question about where the recording ended up.",
    faqs: [
      {
        q: "Which format and bitrate should I pick?",
        a: "MP3 at 192 kbps for speech or general listening - universally playable and small. WAV if the audio is going into an editor and you want no further loss. AAC is more efficient than MP3 at the same bitrate but slightly less universal.",
      },
    ],
    related: ["video-mute", "video-convert", "video-trim"],
  },
  "video-mute": {
    title: "Remove Audio From a Video",
    description:
      "Strip the audio track out of a video. Instant, because the video stream is copied untouched. Runs in your browser with no upload.",
    keywords: [
      "remove audio from video", "mute video online", "silence video",
      "strip sound from mp4", "mute video no upload",
    ],
    intro:
      "Remove a video's audio without touching the picture. The video stream is copied bit for bit, so this is instant and loses nothing - unlike a re-encode, which would cost minutes and a little quality for no reason.",
    faqs: [],
    related: ["video-extract-audio", "video-trim", "video-compress"],
  },
  "video-resize": {
    title: "Resize or Crop Video for Reels & Shorts",
    description:
      "Crop a video to 9:16 vertical, 1:1 square or 4:5 portrait for Reels, Shorts and TikTok. Runs locally - no upload, no watermark.",
    keywords: [
      "crop video to 9:16", "resize video for reels", "vertical video converter",
      "square video for instagram", "tiktok video crop", "change video aspect ratio",
    ],
    intro:
      "Reframe landscape footage for a vertical feed. Crop-to-fill keeps the frame edge to edge and discards the sides; pad-to-fit keeps the whole picture and adds bars. Which is right depends on whether your subject is centred - the tool does not guess for you.",
    faqs: [
      {
        q: "Should I crop or pad?",
        a: "Crop if your subject sits near the centre: it fills the screen, which performs better on vertical feeds. Pad if the composition matters and losing the sides would ruin it. Cropping 16:9 to 9:16 discards about 70% of the width, so check the result.",
      },
    ],
    related: ["video-trim", "video-compress", "video-speed"],
  },
  "video-speed": {
    title: "Speed Up or Slow Down a Video",
    description:
      "Change video playback speed from 0.25x to 8x with audio kept in sync and in pitch. Runs in your browser with nothing uploaded.",
    keywords: [
      "speed up video", "slow motion video", "change video speed",
      "timelapse from video", "video speed changer online", "2x video speed",
    ],
    intro:
      "Retime a clip without the audio turning into chipmunks. The audio is stretched with ffmpeg's atempo filter, which changes duration while preserving pitch, and chains multiple stages for speed changes beyond 2x where a single pass would fail.",
    faqs: [
      {
        q: "Does the audio change pitch?",
        a: "No. A naive speed change shifts pitch along with duration; this uses time-stretching that keeps pitch where it was. You can also drop the audio entirely, which is usually what you want for a timelapse.",
      },
    ],
    related: ["video-trim", "video-resize", "video-compress"],
  },
  "video-frames": {
    title: "Extract Frames From a Video",
    description:
      "Pull still images out of a video - one frame at a timecode, a frame every N seconds, or N frames spread evenly. Runs locally, no upload.",
    keywords: [
      "extract frames from video", "video to images", "video screenshot tool",
      "get thumbnail from video", "video frame grabber", "mp4 to png frames",
    ],
    intro:
      "Turn video into stills: grab a single thumbnail at an exact timecode, sample a frame every few seconds for a contact sheet, or spread a fixed number of frames across the whole clip regardless of its length.",
    faqs: [
      {
        q: "JPEG or PNG?",
        a: "JPEG for contact sheets and previews - far smaller, and the source video was lossy anyway so there is little to preserve. PNG if a frame is going into a design tool and you want no further generation loss.",
      },
    ],
    related: ["video-to-gif", "video-trim", "image-collage"],
  },
  "video-reverse": {
    title: "Reverse a Video Clip",
    description:
      "Play a video backwards, with the audio reversed too. Runs in your browser - short clips only, because reversing buffers every frame.",
    keywords: [
      "reverse video online", "play video backwards", "reverse video free",
      "backwards video maker", "rewind video effect",
    ],
    intro:
      "Reverse a clip, audio included. Reversing is memory-bound by nature - every frame has to be held before the last one can be written first - so the browser version caps at 60 seconds and tells you up front rather than crashing your tab.",
    faqs: [
      {
        q: "Why the 60 second limit?",
        a: "Reversing requires buffering the entire decoded video in memory, which a browser tab cannot do for a long clip. The limit is there so you get a clear message instead of a crashed tab. The desktop app has no such ceiling.",
      },
    ],
    related: ["video-speed", "video-trim", "video-to-gif"],
  },

  /* ------------------------------------------------------------------- math */
  "math-evaluate": {
    title: "Expression Solver With Steps",
    description:
      "Evaluate expressions, take symbolic derivatives and find real roots. Shows its working and verifies derivatives numerically. Runs entirely in your browser.",
    keywords: [
      "online calculator with steps", "derivative calculator", "symbolic differentiation",
      "find roots of equation", "expression evaluator", "math solver free", "calculus calculator",
    ],
    intro:
      "A calculator that parses your expression into a syntax tree rather than handing it to the JavaScript evaluator, which means it can differentiate symbolically and show the result as algebra. Every derivative is spot-checked against a finite difference, so a wrong answer gets flagged rather than quietly returned.",
    faqs: [
      {
        q: "What syntax does it accept?",
        a: "Standard notation with implicit multiplication: 2x, 3(x+1) and 2sin(x) all work. Powers use ^ or **, factorials use !, and constants pi, e, tau and phi are built in, along with the usual trigonometric, logarithmic and rounding functions.",
      },
      {
        q: "How do I know the derivative is right?",
        a: "The tool evaluates both the symbolic derivative and a central finite difference at a probe point and compares them. If they disagree it says so in the notes rather than presenting the answer as correct.",
      },
      {
        q: "Does it find complex roots?",
        a: "No - only real roots, by scanning for sign changes and bisecting. A root that touches the axis without crossing it, like x squared at zero, can be missed; the tool says so rather than reporting none found as if it were certain.",
      },
    ],
    related: ["math-matrix", "math-units"],
  },
  "math-matrix": {
    title: "Matrix Calculator With Row Operations",
    description:
      "Determinant, inverse, rank, RREF, eigenvalues, products and Ax=b - with the row operations shown. Runs in your browser, nothing uploaded.",
    keywords: [
      "matrix calculator", "determinant calculator", "matrix inverse calculator",
      "rref calculator with steps", "eigenvalue calculator", "solve linear system",
      "gauss jordan calculator",
    ],
    intro:
      "Linear algebra with the working shown. Elimination uses partial pivoting, which is what keeps results accurate on badly scaled matrices where a textbook algorithm loses every significant digit. Inverses are verified by multiplying back out, so you can see the identity rather than take it on trust.",
    faqs: [
      {
        q: "How do I enter a matrix?",
        a: "One row per line, entries separated by spaces or commas. Brackets and semicolons are accepted, so both '1 2\\n3 4' and '[1, 2]; [3, 4]' work. Fractions like 1/2 are understood.",
      },
      {
        q: "Why does it say my matrix is singular?",
        a: "Its rows are linearly dependent, so the determinant is zero and no inverse exists. The RREF option shows you which rows collapse, and the rank tells you by how much it falls short.",
      },
      {
        q: "Are the eigenvalues exact?",
        a: "They are computed numerically by QR iteration, so they are accurate rather than exact. Real eigenvalues of symmetric matrices are reliable. Complex conjugate pairs are detected and reported as such rather than approximated with a wrong real number.",
      },
    ],
    related: ["math-evaluate", "math-units"],
  },
  "math-units": {
    title: "Unit Converter - Length, Mass, Data, Temp",
    description:
      "Convert length, mass, data, time, speed, area, volume and temperature. Handles the KB-versus-KiB distinction and temperature's zero-point offset correctly.",
    keywords: [
      "unit converter", "convert km to miles", "kg to pounds converter", "GB to GiB",
      "celsius to fahrenheit", "data size converter", "metric imperial converter",
    ],
    intro:
      "Conversion across eight dimensions, including the two that most converters get wrong: data sizes, where KB and KiB differ by 2.4% and compound badly at terabyte scale, and temperature, where an affine offset means there is no single multiplier to apply.",
    faqs: [
      {
        q: "What is the difference between KB and KiB?",
        a: "A kilobyte is 1,000 bytes; a kibibyte is 1,024. The gap is 2.4% and it compounds - at terabyte scale it is about 10%, which is exactly why the drive you bought as 1 TB shows as 931 GB. Both are listed separately here.",
      },
      {
        q: "Why is there no conversion factor for temperature?",
        a: "Temperature scales have different zero points as well as different step sizes, so conversion is affine rather than linear - you cannot just multiply. Zero Celsius is 32 Fahrenheit, not zero. The tool applies the offset and omits the meaningless 'factor' row.",
      },
    ],
    related: ["math-evaluate", "math-matrix"],
  },
};

/** Build the complete SEO record for a tool, filling gaps from its definition. */
export function seoFor(tool: Tool): ToolSeo {
  const o = OVERRIDES[tool.id] ?? {};
  const noun = tool.name.toLowerCase();

  return {
    title: o.title ?? `${tool.name} - Free, No Upload`,
    description:
      o.description ??
      `${tool.blurb} Runs entirely in your browser with no upload, no account and no watermark. Free and open source.`,
    // Default the H1 to the keyword-bearing title rather than the bare tool
    // name: "Remove EXIF & GPS Data From Photos" is both clearer to a reader
    // and better aligned with what people search for than "Metadata Remover".
    h1: o.h1 ?? o.title ?? tool.name,
    keywords: o.keywords ?? [
      noun,
      `${noun} online`,
      `${noun} free`,
      `${noun} no upload`,
      `offline ${noun}`,
      ...tool.agent.verbs.slice(0, 4),
    ],
    intro: o.intro ?? `${tool.blurb} Everything happens on your own device - the file never leaves it.`,
    howTo:
      o.howTo ??
      (tool.takesText
        ? [
            `Type or paste your input into the ${tool.name} field.`,
            "Choose the options you want.",
            "Read the result, and download it if the tool produced a file.",
          ]
        : [
            `Drop your file onto the page, or click to choose one. Nothing is uploaded.`,
            "Adjust the options to taste.",
            "Press Run, then download the result.",
          ]),
    faqs: o.faqs ?? [PRIVACY_FAQ, COST_FAQ, DESKTOP_FAQ],
    related: o.related ?? [],
  };
}

/** Ensure the standard FAQs appear on every page without duplicating them. */
export function faqsWithDefaults(seo: ToolSeo): FaqEntry[] {
  const out = [...seo.faqs];
  for (const extra of [PRIVACY_FAQ, COST_FAQ, DESKTOP_FAQ]) {
    if (!out.some((f) => f.q === extra.q)) out.push(extra);
  }
  return out;
}

export const pageTitle = (seo: ToolSeo): string => `${seo.title} | ${BRAND.shortName}`;
export const toolPath = (id: string): string => `/tools/${id}`;
export const canonical = (path: string): string => `${BRAND.siteUrl}${path === "/" ? "" : path}`;
