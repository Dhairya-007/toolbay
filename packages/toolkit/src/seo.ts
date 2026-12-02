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
  /* --------------------------------------------------- text / developer */
  "json-format": {
    title: "JSON Formatter & Validator",
    description:
      "Format, validate and minify JSON in your browser. Errors are pointed at the exact line and column. Nothing is uploaded, so you can paste production data safely.",
    keywords: [
      "json formatter", "json validator", "json beautifier", "json minify",
      "format json online", "json pretty print", "json lint", "json formatter no upload",
    ],
    intro:
      "JSON.parse tells you there was an unexpected token at position 412. You are looking at a 400-line document. This turns that offset into a line, a column and a caret under the offending character, which is the whole reason to use a tool instead of a console. It also sorts keys, so two documents can actually be compared.",
    faqs: [
      {
        q: "Is it safe to paste production data in here?",
        a: "Yes, and that is the point. There is no server: parsing and formatting happen in your browser with the built-in JSON parser. Open your Network tab while you use it - nothing is sent. Most online formatters post your document to a backend.",
      },
      {
        q: "Why does sorting keys matter?",
        a: "Two JSON documents can be identical in meaning but ordered differently, which makes a plain text diff useless. Sorting both first means the diff shows only what actually changed.",
      },
    ],
    related: ["csv-json", "jwt-decode", "text-diff"],
  },
  "jwt-decode": {
    title: "JWT Decoder - Runs Offline",
    description:
      "Decode a JSON Web Token's header and payload and see when it expires. Runs in your browser, so a token with real credentials never leaves your machine.",
    keywords: [
      "jwt decoder", "decode jwt", "jwt debugger", "json web token decoder",
      "jwt decode online", "jwt expiry checker", "decode token offline",
    ],
    intro:
      "A JWT usually carries a live session. Pasting one into a website means handing someone else a working credential, and most JWT debuggers are websites that do exactly that. This one decodes in your browser: the token is never transmitted. It reads the header and payload, converts the timestamp claims into real dates, works out whether the token has expired, and warns you when the algorithm is set to none.",
    faqs: [
      {
        q: "Does this verify the signature?",
        a: "No, deliberately. Verification needs the signing secret, and pasting that into any web page is a bad idea even when the page is honest. This decodes only. Verify signatures in your own code or on your own machine.",
      },
      {
        q: "Is it safe to paste a real token?",
        a: "Safer than anywhere else: the decoding is local and the token is never part of a network request. Check it yourself with the Network tab. That said, a token in your clipboard and browser history is still a token - rotate it if it was production and you are unsure.",
      },
      {
        q: "Why warn about alg: none?",
        a: '"none" means the token is unsigned, so anybody can forge one. It was a real vulnerability in several libraries that accepted it. If you see it on a token your system issued, that is a bug worth fixing today.',
      },
    ],
    related: ["base64-encode", "hash-generator", "json-format"],
  },
  "base64-encode": {
    title: "Base64 Encoder & Decoder",
    description:
      "Encode and decode Base64, including the URL-safe alphabet. Handles accents and emoji correctly, and runs entirely in your browser.",
    keywords: [
      "base64 encode", "base64 decode", "base64 converter", "url safe base64",
      "base64 online", "decode base64 string", "base64 encoder no upload",
    ],
    intro:
      "Base64 in a browser is a minefield: btoa throws on any character above U+00FF, so the usual workaround leans on unescape, deprecated for twenty years. This encodes through UTF-8 bytes, so accents, Chinese and emoji all survive the round trip. It also handles the URL-safe alphabet that JWTs and query strings use.",
    faqs: [
      {
        q: "What is URL-safe Base64?",
        a: "It swaps + and / for - and _ and drops the = padding, because the standard characters have meaning inside a URL. JWTs use it for every segment. This tool reads either alphabet automatically when decoding.",
      },
      {
        q: "Is Base64 encryption?",
        a: "No. It is an encoding, fully reversible by anyone, with no key involved. It makes binary safe to carry in text. It provides no secrecy at all - never use it to hide anything.",
      },
    ],
    related: ["jwt-decode", "url-encode", "hash-generator"],
  },
  "url-encode": {
    title: "URL Encoder & Decoder",
    description:
      "Percent-encode and decode URLs and query parameters, with the correct escaping for each. Runs in your browser with nothing uploaded.",
    keywords: [
      "url encode", "url decode", "percent encoding", "urlencode online",
      "query string encoder", "escape url", "uri component encoder",
    ],
    intro:
      "There are two different jobs here and using the wrong one quietly breaks things. Encoding a whole URL must leave the slashes and question mark alone or the address stops working; encoding a single value must escape them, or a stray ampersand splits your parameter in two. This tool makes the choice explicit instead of guessing.",
    faqs: [
      {
        q: "Which option do I want?",
        a: 'Use "a value inside a URL" for anything you are putting into a query parameter - it escapes / ? & and =. Use "a whole URL" when you have a complete address and only want the unsafe characters escaped.',
      },
    ],
    related: ["base64-encode", "html-entities", "json-format"],
  },
  "html-entities": {
    title: "HTML Entity Encoder & Decoder",
    description:
      "Escape text for safe insertion into HTML, or decode entities back to characters. Runs locally with nothing uploaded.",
    keywords: [
      "html encode", "html entities", "escape html", "html decoder",
      "html entity converter", "htmlspecialchars online",
    ],
    intro:
      "Five characters are structural in HTML, and putting any of them into a page unescaped is how cross-site scripting starts. This escapes those five and decodes them back, including numeric and hexadecimal entities.",
    faqs: [
      {
        q: "Is escaping these five enough to prevent XSS?",
        a: "In normal element content, yes. Inside an attribute, a URL, a style block or a script tag the rules differ and escaping alone is not sufficient. Use your framework's contextual escaping for those - this tool is for handling text, not for securing a template.",
      },
    ],
    related: ["url-encode", "base64-encode", "case-convert"],
  },
  "hash-generator": {
    title: "SHA-256 & MD5 Hash Generator",
    description:
      "Compute SHA-256, SHA-512, SHA-1 and MD5 hashes of text or a file, in your browser. The file is never uploaded, however large it is.",
    keywords: [
      "sha256 generator", "md5 generator", "hash generator", "checksum calculator",
      "sha512 hash", "file checksum online", "verify download checksum",
    ],
    intro:
      "Verifying a downloaded file against a published checksum means hashing the file. Uploading a multi-gigabyte installer to a website to do that is absurd, and slow. This hashes it where it already is, using your browser's own crypto implementation.",
    faqs: [
      {
        q: "Which algorithm should I use?",
        a: "SHA-256 unless you are matching a checksum someone else published. MD5 and SHA-1 are cryptographically broken - deliberate collisions can be produced - but they are still perfectly fine for spotting accidental corruption in a download.",
      },
      {
        q: "Can I hash a large file?",
        a: "Yes. The SHA family runs through SubtleCrypto, your browser's native implementation, which is hardware-accelerated. The limit is your available memory, not an upload size cap.",
      },
      {
        q: "Can I use this to hash passwords?",
        a: "No. A raw hash of any kind is the wrong tool for passwords - they need a slow, salted function such as argon2 or bcrypt. A fast hash is exactly what an attacker wants.",
      },
    ],
    related: ["password-generator", "uuid-generator", "jwt-decode"],
  },
  "password-generator": {
    title: "Strong Password Generator - Offline",
    description:
      "Generate strong random passwords in your browser using the cryptographic RNG. Nothing is transmitted or stored, and you can see the entropy behind each one.",
    keywords: [
      "password generator", "strong password generator", "random password",
      "secure password generator", "offline password generator", "passphrase generator",
    ],
    intro:
      "A password generated on someone else's server is a password that someone else has seen. This one is generated in your browser by crypto.getRandomValues and never leaves it. It also shows the entropy, which is the only honest measure of strength - not a coloured bar.",
    faqs: [
      {
        q: "How do I know these are really random?",
        a: "They come from crypto.getRandomValues, the browser's cryptographically secure generator, with rejection sampling on top. Taking a random byte modulo the alphabet size - what most generators do - quietly makes the first few characters more likely. The test suite checks the distribution.",
      },
      {
        q: "How long should a password be?",
        a: "Aim for 80 bits of entropy or more, which the figure on this page shows directly. With all four character sets that is about 13 characters; the 24-character default gives roughly 157 bits, which no amount of compute will brute force.",
      },
      {
        q: "Are the passwords stored anywhere?",
        a: "No. They exist in the page and nowhere else - no server, no localStorage, no history. Reload and they are gone forever, so copy the one you want before you navigate away.",
      },
    ],
    related: ["hash-generator", "uuid-generator", "qr-code"],
  },
  "uuid-generator": {
    title: "UUID Generator - v4 and v7",
    description:
      "Generate UUID version 4 or version 7 in bulk. v7 sorts chronologically, which makes it a far better database key. Runs entirely in your browser.",
    keywords: [
      "uuid generator", "guid generator", "uuid v4", "uuid v7",
      "generate uuid online", "bulk uuid generator", "random id generator",
    ],
    intro:
      "Version 4 is 122 bits of randomness and the right default. Version 7 puts a millisecond timestamp in the high bits, so identifiers sort by creation time - which matters more than it sounds if you use them as primary keys.",
    faqs: [
      {
        q: "When should I use v7 instead of v4?",
        a: "As a database primary key. Random v4 keys scatter inserts across the whole B-tree index, fragmenting it and hurting write throughput. v7 keys land at the end in order, which behaves like an auto-increment while staying globally unique.",
      },
      {
        q: "Can two UUIDs ever collide?",
        a: "In practice no. v4 has 122 random bits; you would need to generate billions per second for decades before a collision became likely. These come from the browser's cryptographic RNG, not Math.random.",
      },
    ],
    related: ["password-generator", "hash-generator", "timestamp-convert"],
  },
  "qr-code": {
    title: "QR Code Generator - No Upload",
    description:
      "Create a QR code for a link, WiFi network or contact card, encoded in your browser. Download as SVG so it stays sharp at any print size.",
    keywords: [
      "qr code generator", "free qr code", "wifi qr code", "qr code svg",
      "qr generator no signup", "create qr code offline", "vcard qr code",
    ],
    intro:
      "QR codes are usually generated on a server, which means the thing you encoded - a WiFi password, a private link, a phone number - has been handed to a stranger. The encoder here is implemented in full and runs in your browser: Reed-Solomon error correction, all eight mask patterns, the lot. The output is SVG, so it is sharp on a poster as well as a screen.",
    faqs: [
      {
        q: "Which error-correction level should I choose?",
        a: "M is the sensible default. Go to Q or H if the code will be printed somewhere it might get scuffed, covered or printed small - higher levels survive more damage but hold less data. L gives you the most capacity for a long URL.",
      },
      {
        q: "Will a WiFi QR code work on any phone?",
        a: "iOS and Android have both read the standard WIFI: format from the camera for years. Pick the right security type - choosing WPA for an open network will make the join fail.",
      },
      {
        q: "Do these codes expire or get tracked?",
        a: "No. The code encodes your content directly, with no redirect through anyone's domain. That is the difference from a free generator that quietly wraps your link in a tracking URL which can later be changed or switched off.",
      },
    ],
    related: ["image-convert", "password-generator", "url-encode"],
  },
  "case-convert": {
    title: "Case Converter & Slug Generator",
    description:
      "Convert text between camelCase, snake_case, kebab-case, Title Case and more, or turn it into a URL slug. Runs in your browser.",
    keywords: [
      "case converter", "camelcase converter", "snake case", "kebab case",
      "title case converter", "slug generator", "text case changer",
    ],
    intro:
      "Splits on every boundary a human might mean - spaces, punctuation and camelCase humps - so myHTTPServer becomes my-http-server rather than my-h-t-t-p-server. Title Case leaves minor words lowercase unless they open or close the title. The slug option strips accents properly, so café becomes cafe and not caf.",
    faqs: [
      {
        q: "Why did my acronym convert oddly?",
        a: "Runs of capitals are treated as one word, so HTTPServer splits into HTTP and Server. That is almost always what you want; if not, insert a space before converting.",
      },
    ],
    related: ["text-stats", "lorem-ipsum", "html-entities"],
  },
  "text-stats": {
    title: "Word & Character Counter",
    description:
      "Count words, characters, sentences and paragraphs, with reading and speaking time. Counts emoji as one character, the way a reader does.",
    keywords: [
      "word counter", "character count", "word count tool", "reading time calculator",
      "letter counter", "count characters online", "essay word count",
    ],
    intro:
      "Counts what you would count by hand, including the parts most counters get wrong: an emoji is one character to a reader even though it is several code units, and a family emoji is one character even though it is seven. Reading time assumes 238 words a minute and speaking time 130, both measured averages rather than round numbers someone picked.",
    faqs: [
      {
        q: "Why does your character count differ from another tool?",
        a: "Most count UTF-16 code units, so an emoji counts as two and a flag as four. This counts graphemes - what a person sees as one character. For a Twitter-style limit the code-unit count may be what you need, so the tool shows both ways of slicing it.",
      },
    ],
    related: ["case-convert", "text-diff", "lorem-ipsum"],
  },
  "text-diff": {
    title: "Text Compare - Find the Difference",
    description:
      "Compare two blocks of text line by line and see exactly what was added and removed. Runs in your browser with nothing uploaded.",
    keywords: [
      "text diff", "compare text online", "text comparison tool", "diff checker",
      "find difference between two texts", "compare two files online",
    ],
    intro:
      "Uses a longest-common-subsequence diff, which is what git uses, so inserting one line at the top reports one addition rather than marking everything below it as changed. Useful for contracts, configuration files and anything you would rather not paste into a stranger's server.",
    faqs: [
      {
        q: "Why is this better than a naive line-by-line comparison?",
        a: "A naive comparison aligns line 1 with line 1 forever, so a single inserted line makes every subsequent line look different. An LCS diff finds the longest shared sequence first, so it reports the one real change.",
      },
    ],
    related: ["json-format", "text-stats", "case-convert"],
  },
  "regex-test": {
    title: "Regex Tester With Capture Groups",
    description:
      "Test a regular expression against your text and see every match, numbered group and named group. Runs locally in your browser.",
    keywords: [
      "regex tester", "regular expression tester", "regex online", "test regex",
      "regex match checker", "javascript regex tester", "regex capture groups",
    ],
    intro:
      "Shows every match with its position, each numbered capture group and any named groups. Uses the browser's own regular expression engine, so what you see here is exactly what your JavaScript will do - not a close approximation from a different flavour.",
    faqs: [
      {
        q: "Which flavour of regex is this?",
        a: "JavaScript's, because it runs in your browser's engine. Most patterns carry across to other languages, but lookbehind, named group syntax and Unicode property escapes differ - check before copying a pattern into Python or PCRE.",
      },
      {
        q: "My pattern matches nothing. What now?",
        a: "Check the flags first. Without i the match is case sensitive, and without m the anchors ^ and $ only match the very start and end of the whole text rather than each line.",
      },
    ],
    related: ["text-diff", "case-convert", "json-format"],
  },
  "lorem-ipsum": {
    title: "Lorem Ipsum Generator",
    description:
      "Generate placeholder text by words, sentences or paragraphs. Deterministic, so the same request gives the same text. Runs in your browser.",
    keywords: [
      "lorem ipsum generator", "placeholder text", "dummy text generator",
      "filler text", "lorem ipsum paragraphs", "fake text generator",
    ],
    intro:
      "Placeholder text for layouts. Deliberately deterministic: the same settings produce the same text every time, so your mockup does not reshuffle itself every time you regenerate and make two screenshots impossible to compare.",
    faqs: [],
    related: ["text-stats", "case-convert", "image-collage"],
  },

  /* ------------------------------------------------------------- data */
  "color-convert": {
    title: "Colour Converter & Contrast Checker",
    description:
      "Convert between hex, RGB, HSL and OKLCH, and check WCAG contrast. Suggests an accessible alternative when a pair fails.",
    keywords: [
      "color converter", "hex to rgb", "rgb to hex", "hsl converter",
      "contrast checker", "wcag contrast", "oklch converter", "accessible color checker",
    ],
    intro:
      "Converts between the formats CSS understands, including OKLCH - which is worth knowing because it is perceptually uniform. Change OKLCH lightness and the colour looks proportionally lighter; change HSL lightness and it does not, which is why 50% yellow and 50% blue look nothing alike. It also checks contrast against WCAG and, when a pair fails, suggests a fix.",
    faqs: [
      {
        q: "What contrast ratio do I actually need?",
        a: "4.5:1 for body text and 3:1 for large text, which is 18pt or 14pt bold, to meet WCAG AA. AAA asks for 7:1. Below 3:1 is unusable at any size.",
      },
      {
        q: "How is the accessible suggestion chosen?",
        a: "It keeps the hue and chroma and moves only the lightness, in OKLCH rather than HSL, until the pair clears 4.5:1. That keeps it recognisably the same colour instead of drifting toward grey, which is what adjusting in HSL tends to do.",
      },
      {
        q: "Why should I care about OKLCH?",
        a: "Because a palette built in HSL has uneven perceived brightness, and you end up hand-tuning each step. Build it in OKLCH and a lightness ramp looks like an even ramp. Every current browser supports it in CSS.",
      },
    ],
    related: ["image-palette", "image-censor", "qr-code"],
  },
  "csv-json": {
    title: "CSV to JSON Converter",
    description:
      "Convert CSV to JSON or back, with correct handling of quoted fields, embedded commas and newlines. Runs in your browser with no upload.",
    keywords: [
      "csv to json", "json to csv", "csv converter", "convert csv online",
      "csv parser", "csv to json no upload", "tsv to json",
    ],
    intro:
      "Parsed with a proper character-level state machine rather than splitting on commas, which breaks on the first quoted field containing one - and real exports are full of them. Handles escaped quotes, newlines inside fields, CRLF, tabs and the byte-order mark Excel writes.",
    faqs: [
      {
        q: "Why are all my numbers strings?",
        a: "CSV has no types - everything in the file is text. Guessing which columns are numbers goes wrong on postcodes, phone numbers and IDs with leading zeros, so nothing is coerced. Convert the columns you know are numeric yourself.",
      },
      {
        q: "Can it handle a spreadsheet export with commas inside fields?",
        a: 'Yes. That is exactly the case a naive split gets wrong. A field like "Smith, John" stays one field, and doubled quotes inside a quoted field decode correctly.',
      },
    ],
    related: ["csv-clean", "json-format", "timestamp-convert"],
  },
  "csv-clean": {
    title: "CSV Cleaner - Fix a Messy Export",
    description:
      "Trim whitespace, drop empty rows, pad ragged rows and remove duplicates from a messy CSV. Runs in your browser with nothing uploaded.",
    keywords: [
      "clean csv", "csv cleaner", "fix csv file", "remove duplicate rows csv",
      "tidy csv online", "csv formatter",
    ],
    intro:
      "Real exports arrive with padded fields, blank rows at the end, rows shorter than the header and duplicates from a bad join. This fixes all four and tells you what it changed, rather than silently handing back something different.",
    faqs: [
      {
        q: "What counts as a duplicate row?",
        a: "Every field matching exactly, after trimming if that option is on. The header is never treated as a duplicate. Rows that differ only in whitespace collapse together when trimming is enabled, which is usually what you want.",
      },
    ],
    related: ["csv-json", "json-format", "text-diff"],
  },
  "timestamp-convert": {
    title: "Unix Timestamp Converter",
    description:
      "Convert Unix timestamps to readable dates and back. Detects whether a number is seconds, milliseconds, microseconds or nanoseconds, and says which.",
    keywords: [
      "unix timestamp converter", "epoch converter", "timestamp to date",
      "epoch time", "convert timestamp online", "milliseconds to date",
    ],
    intro:
      "The thing other converters get wrong is units. A bare number can be seconds, milliseconds, microseconds or nanoseconds, and guessing wrong puts you out by a factor of a thousand. This decides from the magnitude and tells you which it chose, so you can catch it when it is wrong.",
    faqs: [
      {
        q: "How does it know which unit my number is?",
        a: "By magnitude. A seconds timestamp for any plausible modern date is about ten digits, milliseconds thirteen, microseconds sixteen and nanoseconds nineteen. The unit it picked is shown first so you can check it rather than trust it.",
      },
      {
        q: "What time zone does it use?",
        a: "Both. You get UTC and your own local time, with the zone named, because mixing the two up is the other classic timestamp bug.",
      },
    ],
    related: ["csv-json", "uuid-generator", "math-units"],
  },

  "number-base": {
    title: "Number Base Converter - Hex, Binary, Decimal",
    description:
      "Convert between binary, octal, decimal, hexadecimal and base 36. Uses big integers, so 64-bit values keep every digit instead of rounding.",
    keywords: ["hex to decimal", "decimal to binary", "number base converter", "binary converter", "hex converter", "base36"],
    intro:
      "Most converters parse into a JavaScript number, which silently rounds anything past 2^53 - so a 64-bit identifier comes back wrong in the last few digits. This parses with BigInt, so the value you put in is the value you get out.",
    faqs: [
      {
        q: "Why does my large number convert incorrectly elsewhere?",
        a: "Because JavaScript numbers are 64-bit floats and lose precision above 9,007,199,254,740,991. A Snowflake ID or a 64-bit hash exceeds that, and the last digits quietly change. This tool uses arbitrary-precision integers.",
      },
    ],
    related: ["hash-generator", "base64-encode", "timestamp-convert"],
  },
  "markdown-html": {
    title: "Markdown to HTML Converter",
    description:
      "Convert Markdown to clean HTML in your browser. Raw HTML in the source is escaped, so pasted content cannot inject script.",
    keywords: ["markdown to html", "md to html", "markdown converter", "markdown preview", "convert markdown online"],
    intro:
      "Handles headings, emphasis, code, links, images, lists, quotes, rules and tables. Everything is escaped before any markup is inserted, so a document containing a script tag renders as visible text rather than running - which is not true of every converter.",
    faqs: [
      {
        q: "Does it support all of CommonMark?",
        a: "No - a useful subset. Headings, emphasis, inline and fenced code, links, images, ordered and unordered lists, block quotes, horizontal rules and tables. Footnotes, reference links and nested lists are not implemented.",
      },
      {
        q: "Is raw HTML passed through?",
        a: "No, deliberately. Many converters allow it, which makes pasting someone else's Markdown an XSS risk. Here it is escaped and shows as text.",
      },
    ],
    related: ["html-entities", "json-format", "text-stats"],
  },
  "cron-parse": {
    title: "Cron Expression Explainer & Next Run",
    description:
      "Explain a cron expression in plain English and see exactly when it next runs. Includes the day-of-month and day-of-week rule most people get wrong.",
    keywords: ["cron expression", "crontab generator", "cron parser", "explain cron", "cron next run", "cron schedule checker"],
    intro:
      "Reads each of the five fields, says what it means, and lists the next runs so you can check the schedule does what you think. It also surfaces the rule that catches nearly everyone: when both day-of-month and day-of-week are restricted, cron fires if either matches - not both.",
    faqs: [
      {
        q: "Why does my schedule run more often than I expect?",
        a: 'Almost always the day rule. "0 0 13 * 5" does not mean "Friday the 13th" - it means the 13th of any month OR any Friday. When both day fields are restricted, cron ORs them.',
      },
      {
        q: "Which time zone are the next runs in?",
        a: "Yours, as the page shows. A server running the same expression uses its own time zone, which is a common and expensive surprise. Check what your scheduler is set to.",
      },
      {
        q: "Does it support six-field expressions?",
        a: "No. Five fields is standard cron. Six-field forms that add seconds come from Quartz and Spring, and are not interchangeable.",
      },
    ],
    related: ["timestamp-convert", "regex-test", "json-format"],
  },
  "env-json": {
    title: ".env to JSON Converter - Offline",
    description:
      "Convert a .env file to JSON or back, handling quotes, comments and export prefixes. Runs in your browser, which matters because .env files hold credentials.",
    keywords: ["env to json", "dotenv converter", "json to env", "environment variables converter", "parse .env file"],
    intro:
      "A .env file is usually a list of live secrets. Pasting one into a website is handing over your database password, and most online converters are websites. This one runs in your browser and transmits nothing - which is the only responsible way to offer this conversion.",
    faqs: [
      {
        q: "Is it safe to paste a real .env file?",
        a: "Safer than anywhere else: the parsing is local and nothing is sent. Confirm with your Network tab. Even so, treat anything that passes through a clipboard with care, and rotate credentials you are unsure about.",
      },
      {
        q: "How are quotes handled?",
        a: "Both kinds are stripped. Inside double quotes, \\n becomes a newline and escaped quotes are honoured, as dotenv does. Unquoted values have trailing comments removed.",
      },
    ],
    related: ["json-format", "password-generator", "json-types"],
  },
  "json-types": {
    title: "JSON to TypeScript Interface Generator",
    description:
      "Generate TypeScript interfaces from a sample JSON response, including nested objects and union types for mixed arrays. Runs in your browser.",
    keywords: ["json to typescript", "generate typescript types", "json to interface", "typescript type generator", "infer types from json"],
    intro:
      "Paste an API response and get interfaces for it, with nested objects extracted into their own named types and mixed arrays described as unions rather than flattened to any. Identical shapes are detected and reused instead of being duplicated under different names.",
    faqs: [
      {
        q: "Why is a field marked optional?",
        a: "Because it was null in your sample. Null usually means the key is sometimes absent, so it is marked optional rather than typed as null.",
      },
      {
        q: "Can I trust the output as-is?",
        a: "Treat it as a starting point. It is inferred from one example, so a field that happens to be present will look required and a number that happens to be an integer is typed as number. Check it against the actual schema.",
      },
    ],
    related: ["json-format", "env-json", "csv-json"],
  },
  "sort-lines": {
    title: "Sort & Deduplicate Lines Online",
    description:
      "Sort, reverse, shuffle, number or de-duplicate lines of text, with natural number ordering. Runs in your browser with nothing uploaded.",
    keywords: ["sort lines", "remove duplicate lines", "deduplicate text", "alphabetize list", "shuffle lines", "sort text online"],
    intro:
      "Sorting uses natural ordering, so \"item 9\" comes before \"item 10\" rather than after it - which is what a plain string sort gets wrong and what you almost always want.",
    faqs: [
      {
        q: "What is natural ordering?",
        a: "Numbers inside text are compared as numbers. A plain sort puts \"item 10\" before \"item 9\" because 1 precedes 9 as a character. Natural ordering compares 10 against 9 and gets it right.",
      },
    ],
    related: ["find-replace", "text-diff", "text-stats"],
  },
  "find-replace": {
    title: "Find & Replace Text Online",
    description:
      "Replace text across a whole document, literally or with a regular expression including $1 backreferences. Runs locally with nothing uploaded.",
    keywords: ["find and replace", "replace text online", "bulk find replace", "regex replace", "search and replace tool"],
    intro:
      "Literal mode escapes your search text, so searching for \"a.b\" finds exactly that rather than matching \"axb\" - a trap in tools that quietly treat everything as a pattern. Turn on regex when you want the power, and use $1 and $2 in the replacement to reuse captured groups.",
    faqs: [
      {
        q: "Why did my search for a dot match everything?",
        a: "In a tool that always uses regular expressions, a dot means any character. Here literal mode escapes it, so a dot is a dot. Turn regex on only when you mean to.",
      },
    ],
    related: ["sort-lines", "regex-test", "text-diff"],
  },
  "audio-convert": {
    title: "Audio Converter - MP3, WAV, FLAC, M4A",
    description:
      "Convert audio between MP3, WAV, M4A, OGG and FLAC in your browser. No upload, no account, no file size limit beyond your own machine.",
    keywords: ["audio converter", "wav to mp3", "convert audio online", "m4a to mp3", "flac converter", "audio converter no upload"],
    intro:
      "Runs ffmpeg compiled to WebAssembly, so the file is converted where it already is. A long recording never has to crawl up your connection first, and a confidential interview never reaches anyone else's disk.",
    faqs: [
      {
        q: "Which bitrate should I pick?",
        a: "192 kbps is transparent for most listening. 128 is fine for speech and podcasts. 320 is the practical maximum for MP3 and mostly matters if the file will be edited again.",
      },
      {
        q: "Will converting to FLAC improve quality?",
        a: "No. FLAC is lossless, so it preserves exactly what it is given - but what a lossy MP3 discarded is gone. Converting MP3 to FLAC makes a much larger file that sounds identical.",
      },
    ],
    related: ["audio-trim", "video-extract-audio", "video-mute"],
  },
  "audio-trim": {
    title: "Trim Audio Online - No Upload",
    description:
      "Cut a section out of an audio file with optional fade in and out. Runs in your browser, so the recording never leaves your device.",
    keywords: ["trim audio", "cut audio online", "audio trimmer", "crop mp3", "audio cutter free", "trim mp3 online"],
    intro:
      "Cut out the section you want and fade the edges so the cut does not click. Useful for ringtones, podcast clips and trimming dead air off the front of a recording - all without sending the audio anywhere.",
    faqs: [
      {
        q: "Why add a fade?",
        a: "Cutting mid-waveform produces an audible click, because the signal jumps instantly from some value to silence. A fade of even a tenth of a second removes it.",
      },
    ],
    related: ["audio-convert", "video-extract-audio", "video-trim"],
  },
  "images-to-pdf": {
    title: "Images to PDF Converter - No Upload",
    description:
      "Combine photos or scans into a single PDF in your browser. Nothing is uploaded, which matters when the pages are documents you are scanning.",
    keywords: ["images to pdf", "jpg to pdf", "png to pdf", "photos to pdf", "scan to pdf", "combine images into pdf", "image to pdf no upload"],
    intro:
      "People convert images to PDF to send a passport, a contract or a signed form. Those are exactly the pages that should not pass through a stranger's server. This writes the PDF in your browser: the images are embedded as JPEG and the file is assembled locally.",
    faqs: [
      {
        q: "Which page size should I choose?",
        a: "Fit, unless it will be printed. Fit makes each page exactly the size of its image, so there is no white border and nothing is scaled. Choose A4 or Letter when the document has to go on paper.",
      },
      {
        q: "What order do the pages come out in?",
        a: "The order the files are listed in. Arrange them before running - a scan of page 10 sorted before page 2 is the usual cause of a jumbled document.",
      },
      {
        q: "Can it merge or split existing PDFs?",
        a: "Not this tool - it builds a document from images. The PDF merger, splitter, page selector, page remover and rotator work on PDFs that already exist, all of them in your browser.",
      },
    ],
    related: ["image-compress", "image-crop", "image-strip-metadata"],
  },

  "pdf-merge": {
    title: "Merge PDF Files - Nothing Uploaded",
    description:
      "Join PDFs into one document in your browser. The files never leave your machine, which matters when they are contracts, invoices or medical records.",
    keywords: ["merge pdf", "combine pdf", "join pdf files", "pdf merger", "merge pdf offline", "merge pdf no upload", "concatenate pdf"],
    intro:
      "Every free PDF merger asks you to upload the documents first. The documents people merge are the ones they should least want on someone else's server: signed contracts, bank statements, a passport scan and a utility bill going to a landlord. This reads and writes the PDFs on your own machine, and the page content is copied byte for byte, so nothing is re-compressed.",
    faqs: [
      {
        q: "What order do the pages come out in?",
        a: "The order the files are listed in, and within each file its own page order. Arrange the files before running.",
      },
      {
        q: "Does merging reduce the quality?",
        a: "No. Page content, fonts and embedded images are copied across unchanged - they are not decoded or re-encoded, so a merged page is byte-identical to the original.",
      },
      {
        q: "Why is the merged file a slightly different size?",
        a: "Unused objects are dropped and the cross-reference table is rebuilt, so the result is often a little smaller than the inputs added together. Occasionally it is larger, when two files shared nothing and both sets of fonts have to be kept.",
      },
      {
        q: "What about links, bookmarks and form fields?",
        a: "Those are not carried over. They point into the document they came from, and redirecting them means rebuilding its form and outline trees. Page content is unaffected.",
      },
    ],
    related: ["pdf-split", "pdf-select-pages", "images-to-pdf"],
  },

  "pdf-split": {
    title: "Split a PDF - Runs in Your Browser",
    description:
      "Break a PDF into one file per page, or into fixed-size chunks. Runs entirely on your device, so the document is never uploaded.",
    keywords: ["split pdf", "pdf splitter", "separate pdf pages", "burst pdf", "split pdf offline", "extract pdf pages", "split pdf no upload"],
    intro:
      "Splitting is usually the step before sending one page of something to someone who should not see the other nineteen. Uploading the whole document to do that defeats the point. This splits it locally, either one file per page or in chunks of whatever size you choose.",
    faqs: [
      {
        q: "How are the output files named?",
        a: "After the original, with the page number appended and zero-padded - page-01, page-02 and so on - so your file manager sorts them correctly. Without the padding, page 10 sorts before page 2.",
      },
      {
        q: "Can I split at specific pages instead?",
        a: "Use the PDF page selector, which takes a range like 1-3,7,10-last and writes exactly those pages. Chunks here are fixed-size only.",
      },
      {
        q: "Is anything lost?",
        a: "Page content, fonts and images are copied unchanged. Links, bookmarks and form fields are not carried over, since they reference the document being split.",
      },
    ],
    related: ["pdf-merge", "pdf-select-pages", "pdf-remove-pages"],
  },

  "pdf-select-pages": {
    title: "Extract and Reorder PDF Pages Offline",
    description:
      "Keep only the pages you name, in the order you name them. Also reorders and reverses a PDF. Nothing is uploaded.",
    keywords: ["extract pdf pages", "pdf page range", "reorder pdf pages", "rearrange pdf", "reverse pdf", "keep pdf pages", "pdf page extractor"],
    intro:
      "A page selection is written as numbers, ranges and commas: 1-3,7,10-last. The order is kept as you write it, so 3,1,2 reorders the document and last-1 reverses it - which is why there is no separate tool for either.",
    faqs: [
      {
        q: "How do I write the page range?",
        a: "Numbers and ranges separated by commas: 1-3,7,10-last. A trailing dash means to the end, so 7- is page seven onwards. The word last stands for the final page, so you do not have to count.",
      },
      {
        q: "How do I reverse a PDF?",
        a: "Enter last-1. Ranges count backwards when the first number is higher, so the pages come out in reverse order.",
      },
      {
        q: "Can I repeat a page?",
        a: "Yes. 1,1,2 writes page one twice. It is occasionally what you want for a cover sheet, so it is allowed rather than rejected.",
      },
    ],
    related: ["pdf-remove-pages", "pdf-split", "pdf-rotate"],
  },

  "pdf-remove-pages": {
    title: "Delete Pages From a PDF - No Upload",
    description:
      "Remove the pages you name and keep the rest in their original order, entirely in your browser.",
    keywords: ["delete pdf pages", "remove pdf pages", "pdf page remover", "remove page from pdf", "delete last page pdf", "remove pdf pages offline"],
    intro:
      "Removing a page is the privacy operation of the two - the page being dropped is usually the one that should not be seen. Doing that through an upload form means handing over the page you are trying to remove. This does it on your own machine.",
    faqs: [
      {
        q: "Which pages are kept?",
        a: "Everything you do not list, in its original order. Write the ones to remove as numbers and ranges: 1,4-6,last.",
      },
      {
        q: "Can I remove every page?",
        a: "No - a PDF has to have at least one page, so the tool refuses rather than writing a file no reader will open.",
      },
      {
        q: "Is the removed page really gone?",
        a: "Yes. The new document is assembled from the pages you kept, so the removed page's content is not in the file at all - not hidden, not merely unreferenced.",
      },
    ],
    related: ["pdf-select-pages", "pdf-split", "pdf-merge"],
  },

  "pdf-rotate": {
    title: "Rotate PDF Pages - Exact and Reversible",
    description:
      "Turn PDF pages 90, 180 or 270 degrees, all of them or just the ones you name. Runs on your device.",
    keywords: ["rotate pdf", "rotate pdf pages", "turn pdf pages", "fix pdf orientation", "rotate pdf offline", "pdf landscape to portrait"],
    intro:
      "A sideways scan is a rotation attribute, not a problem with the image. This sets that attribute, so the page content is never re-drawn or re-compressed: the operation is exact and turning it back leaves you with the original bytes.",
    faqs: [
      {
        q: "Does rotating lose quality?",
        a: "No. A PDF page carries a rotation attribute that readers apply when displaying it. Changing that number does not touch the page content, so nothing is re-encoded.",
      },
      {
        q: "What if a page is already rotated?",
        a: "The turn is added to whatever the page already had. A page recorded at 90 degrees, turned another 90, ends up at 180 - which is what you would expect from looking at it.",
      },
      {
        q: "Can I rotate just some pages?",
        a: "Yes. Leave the pages field as all for the whole document, or give a range like 1-3,7. Pages you do not list are written unchanged.",
      },
    ],
    related: ["pdf-select-pages", "pdf-info", "pdf-split"],
  },

  "pdf-info": {
    title: "PDF Inspector - Page Count, Size and Rotation",
    description:
      "Report a PDF's page count, page dimensions, rotation and version without opening a reader or uploading the file.",
    keywords: ["pdf page count", "pdf info", "inspect pdf", "pdf page size", "pdf metadata viewer", "how many pages in pdf", "check pdf"],
    intro:
      "Useful before doing anything else to a document: how many pages there are, whether they are all the same size, which are rotated, and whether the file's cross-reference table is intact. Nothing is uploaded and no file is produced - it only reports.",
    faqs: [
      {
        q: "Why does it say my page is A4 when the dimensions look odd?",
        a: "Page sizes are stored in points and writers round them differently. A box measuring 595.276 by 841.89 points is A4, so sizes within two points of a standard are named rather than only measured.",
      },
      {
        q: "What does a damaged cross-reference table mean?",
        a: "A PDF ends with a table of where every object is. If that table is unreadable the objects have to be found by scanning the file instead. The document usually still opens, but it is damaged, and that is worth knowing before you discard the original.",
      },
      {
        q: "Can it read an encrypted PDF?",
        a: "No. Password-protected PDFs are refused with a clear message rather than guessed at. Remove the password in the application that set it.",
      },
    ],
    related: ["pdf-select-pages", "pdf-rotate", "image-strip-metadata"],
  },

  "audio-normalize": {
    title: "Normalise Audio Loudness - Runs in Your Browser",
    description:
      "Even out loudness to -14, -16 or -23 LUFS using EBU R128 measurement. Runs on your device; the recording is never uploaded.",
    keywords: ["normalize audio", "audio loudness", "lufs normalize", "ebu r128", "even out volume", "podcast loudness", "normalise audio online"],
    intro:
      "Loudness is not volume. A recording can peak at 0 dB and still sound quiet, because what you hear is the average over time rather than the loudest instant - which is why peak normalisation so often does nothing useful. This measures loudness the way streaming services do, in LUFS, and moves the whole file to the target.",
    faqs: [
      { q: "Which target should I choose?", a: "-16 LUFS for speech and podcasts, -14 for music headed to Spotify or Apple Music, -23 for broadcast. If you are unsure and it is someone talking, -16." },
      { q: "Why not just use peak normalisation?", a: "Peak normalisation scales the file until its loudest sample reaches the ceiling. If a recording is quiet because its average level is low - the usual case - the peak is already near the ceiling and nothing changes. It is offered here as a second method, with that caveat stated on the control." },
      { q: "Is the result exactly on target?", a: "Close, not exact. The measurement is made in a single pass, because a two-pass run means decoding the whole file twice in WebAssembly. A true peak ceiling of -1.5 dB leaves headroom so nothing clips after encoding." },
    ],
    related: ["audio-volume", "audio-convert", "audio-silence-trim"],
  },

  "audio-speed": {
    title: "Change Audio Speed Without Changing Pitch",
    description:
      "Speed up or slow down a recording from 0.25x to 4x, keeping the original pitch so speech stays natural. Nothing is uploaded.",
    keywords: ["speed up audio", "slow down audio", "change audio speed", "audio tempo", "pitch preserve", "audiobook speed", "podcast faster"],
    intro:
      "Playing a recording faster normally raises its pitch, which is the tape-player effect and makes a voice unlistenable. Time-stretching changes the duration without touching the pitch, so a lecture at 1.5x still sounds like the same person speaking, only quicker.",
    faqs: [
      { q: "Will the voice sound squeaky?", a: "Not with pitch preservation on, which is the default. Turn it off only if you specifically want the tape-player effect." },
      { q: "How fast can I go?", a: "0.25x to 4x. The underlying time-stretch filter is only defined between 0.5x and 2x, so anything beyond that is applied in stages - the tool says how many it used." },
      { q: "Does it sound worse at high speeds?", a: "Time-stretching introduces artefacts that grow with the factor. Up to about 2x on speech it is hard to notice; at 4x it is audible." },
    ],
    related: ["audio-trim", "audio-convert", "video-speed"],
  },

  "audio-volume": {
    title: "Change Audio Volume by a Set Amount",
    description:
      "Make a file louder or quieter by a precise number of decibels, with a limiter so a boost does not clip. Runs locally.",
    keywords: ["increase audio volume", "make audio louder", "audio gain", "boost volume", "reduce audio volume", "amplify audio", "quieter audio"],
    intro:
      "A fixed gain moves everything by the same amount: useful when you know the file is 6 dB too quiet, and the wrong tool when some passages are loud and others are not. For that, the normaliser is what you want.",
    faqs: [
      { q: "How many decibels is 'twice as loud'?", a: "Roughly +6 dB, and -6 dB for half. Decibels are logarithmic, so the numbers are smaller than people expect." },
      { q: "What does the limiter do?", a: "Catches anything that would exceed the ceiling after the boost. Without it, a gain larger than the available headroom clips, which sounds like crackling and cannot be undone." },
      { q: "Why is my file still uneven?", a: "A fixed gain cannot even anything out - it moves the quiet and loud parts together. Use the normaliser, which measures loudness over time." },
    ],
    related: ["audio-normalize", "audio-convert", "audio-channels"],
  },

  "audio-join": {
    title: "Join Audio Files Into One - No Upload",
    description:
      "Concatenate several audio files end to end, with an optional gap of silence between them. Runs entirely on your device.",
    keywords: ["join audio", "merge audio files", "combine mp3", "concatenate audio", "append audio", "stitch audio files", "merge audio offline"],
    intro:
      "Joining audio is where a naive tool quietly produces a broken file. If the inputs differ in sample rate or channel count, concatenating them without conversion gives a file that plays at the wrong speed partway through and nothing reports an error. Everything here is resampled to a common format first.",
    faqs: [
      { q: "What order do they come out in?", a: "The order the files are listed in. Arrange them before running." },
      { q: "Can I join files of different formats?", a: "Yes - MP3, WAV, M4A, OGG and FLAC can be mixed freely. They are decoded and resampled to 44.1 kHz stereo before joining, which is what makes mismatched inputs line up." },
      { q: "Can I put a pause between them?", a: "Yes, up to ten seconds, inserted between every pair. Useful for separating chapters or takes." },
    ],
    related: ["audio-trim", "audio-convert", "audio-silence-trim"],
  },

  "audio-silence-trim": {
    title: "Remove Silence From Audio - Runs Locally",
    description:
      "Cut dead air from the start and end of a recording, or long pauses throughout. Nothing is uploaded.",
    keywords: ["trim silence", "remove silence audio", "cut dead air", "strip silence", "remove pauses audio", "silence remover"],
    intro:
      "Every recording starts with a few seconds of someone reaching for the stop button. Trimming the edges is safe and usually all that is needed. Trimming pauses from the middle shortens the recording and changes its timing, which matters if it has to stay in sync with video.",
    faqs: [
      { q: "Too much or too little was removed. What do I change?", a: "The threshold. It decides what counts as silence; -50 dB suits a quiet room, and a recording with audible room noise or hiss needs a higher value, towards -30." },
      { q: "Why is trimming the edges slower than I expect?", a: "Removing silence from the end means reversing the stream, trimming its new start and reversing it back, because the underlying filter only works forwards. That reads the whole file twice." },
      { q: "Will it cut pauses in the middle of speech?", a: "Only with the second option selected, and only pauses longer than the minimum you set. The edges-only option never touches the middle." },
    ],
    related: ["audio-trim", "audio-normalize", "audio-join"],
  },

  "audio-channels": {
    title: "Stereo to Mono Converter - No Upload",
    description:
      "Fold stereo down to mono, or extract one channel on its own. Halves the file size for speech. Runs on your device.",
    keywords: ["stereo to mono", "audio to mono", "mono to stereo", "extract left channel", "split audio channels", "convert audio channels"],
    intro:
      "Speech recorded in stereo is usually the same signal twice, at double the file size for no benefit. Folding it to mono halves the size and loses nothing. Taking a single channel is for the other case: an interview where two people ended up on separate sides.",
    faqs: [
      { q: "Will mono sound worse?", a: "For a single voice, no - there was nothing in the stereo image to lose. For music, yes: anything panned apart gets summed together, and it is not reversible." },
      { q: "Can I turn mono into real stereo?", a: "No. Duplicating one channel into two gives two identical channels and a file twice the size. That option exists only for software that insists on two channels, and the tool says so." },
      { q: "How do I know which channel to keep?", a: "Listen first. Taking one channel discards the other completely, so check before running this on your only copy." },
    ],
    related: ["audio-convert", "audio-normalize", "video-extract-audio"],
  },

  "yaml-json": {
    title: "YAML to JSON Converter - Both Directions, No Upload",
    description:
      "Convert YAML to JSON or JSON to YAML in your browser, with errors reported by line number. Nothing is uploaded.",
    keywords: ["yaml to json", "json to yaml", "yaml converter", "convert yaml", "yaml parser online", "yaml to json offline"],
    intro:
      "The files people convert are docker-compose files, CI workflows and Kubernetes manifests - which routinely contain credentials, internal hostnames and private registry paths. Pasting one into a web form sends all of that to a server. This converts locally.",
    faqs: [
      { q: "Why did my value 'no' become a string instead of false?", a: "Because that is correct, and the opposite has broken a great many configuration files. YAML 1.1 treated yes, no, on and off as booleans, which is why a country code of NO became false. This follows YAML 1.2, where only true and false are boolean." },
      { q: "What YAML does it not support?", a: "Anchors, aliases, merge keys, explicit tags and files containing more than one document. Each is reported by name and line number rather than guessed at, because a converter that quietly drops an anchor hands back a file that is subtly not the one you gave it." },
      { q: "Will a round trip change my file?", a: "The data survives exactly. Comments do not - JSON has nowhere to put them - and the formatting will be normalised. Multi-line strings are written as literal blocks so they stay readable." },
    ],
    related: ["json-format", "json-flatten", "env-json"],
  },

  "csv-merge": {
    title: "Merge CSV Files - Columns Matched by Name",
    description:
      "Stack several CSV exports into one file, lining up columns by header rather than position. Runs entirely in your browser.",
    keywords: ["merge csv", "combine csv files", "join csv", "concatenate csv", "stack csv", "merge csv online", "csv merger offline"],
    intro:
      "Merging CSVs by hand goes wrong when two exports list the same columns in a different order - the data ends up in the wrong fields and nothing warns you. This matches columns by header name, so order does not matter.",
    faqs: [
      { q: "What if the files have different columns?", a: "Three choices: keep every column and leave the gaps blank, keep only the columns present in every file, or refuse the merge entirely. The tool names the columns it dropped or left blank, so a lost column is visible rather than discovered later in a spreadsheet." },
      { q: "Does the column order matter?", a: "No. That is the point - columns are matched by name. The output follows the first file's order, with any new columns appended." },
      { q: "How do I tell which file a row came from?", a: "Turn on the source column, which adds the originating file name to every row." },
    ],
    related: ["csv-json", "csv-clean", "yaml-json"],
  },

  "json-flatten": {
    title: "Flatten JSON to Dotted Paths, and Back",
    description:
      "Collapse nested JSON into one level of path-to-value pairs, or expand it again. Runs on your device.",
    keywords: ["flatten json", "unflatten json", "json dotted paths", "json to key value", "expand json", "json flattener"],
    intro:
      "A flat list of paths is far easier to grep, diff or paste into a spreadsheet than a deeply nested document. Flattening is also how you find out what a large API response actually contains.",
    faqs: [
      { q: "Which path style should I use?", a: "Bracket style if you intend to expand it again - it quotes awkward keys and round-trips exactly. Dot style is shorter and fine for reading, but it cannot represent a key that contains a dot, so expanding it would give you a different document. The tool warns when your input has such keys." },
      { q: "What happens to empty objects and arrays?", a: "They are kept as values rather than dropped, because dropping them means expanding the result gives back a different document." },
      { q: "Can it expand a flat map back?", a: "Yes, with the mode set to expand. Array indices are recognised, so a.b[0] rebuilds an array rather than an object with a key of 0." },
    ],
    related: ["json-format", "json-diff", "json-types"],
  },

  "json-diff": {
    title: "Compare Two JSON Documents by Structure",
    description:
      "Find the paths that differ between two JSON documents, ignoring key order and formatting. Runs in your browser.",
    keywords: ["json diff", "compare json", "json difference", "diff two json files", "json compare online", "what changed json"],
    intro:
      "A line diff is the wrong tool for JSON. Reformat a document or reorder its keys and every line shows as changed while nothing actually differs; move a value three levels deeper and the diff tells you nothing useful. A structural comparison answers the real question: which paths differ, and how.",
    faqs: [
      { q: "How do I give it two documents?", a: "Paste both into the box with a line containing only --- between them." },
      { q: "Does key order count as a difference?", a: "Not by default. Key order carries no meaning in JSON, so both sides are sorted before comparing. You can turn that off." },
      { q: "Why does inserting one array element show as many changes?", a: "Arrays are compared by position, so everything after an insertion shifts and is reported as changed. Matching elements by content instead needs a guess about what counts as the same element, and a wrong guess is more misleading than a noisy but literal answer." },
    ],
    related: ["json-format", "json-flatten", "text-diff"],
  },

  "sql-format": {
    title: "SQL Formatter - Any Dialect, No Upload",
    description:
      "Lay out a one-line query across readable lines without changing what it does. Runs entirely on your device.",
    keywords: ["sql formatter", "format sql", "pretty print sql", "beautify sql", "sql indent", "sql formatter online", "format sql query"],
    intro:
      "Queries are the thing you least want to paste into a stranger's web form: they carry table names, column names and often literal values from production. This formats locally, and it does not parse the SQL, so every dialect is accepted and no valid query is rejected for being unfamiliar.",
    faqs: [
      { q: "Can it break my query?", a: "It is not supposed to be able to. The formatter only moves whitespace, and it re-reads its own output and compares the tokens before handing anything back - if they differ it refuses and tells you your SQL is unchanged. That check earned its place: it caught a bug where a line comment swallowed the next column." },
      { q: "Which dialects does it support?", a: "All of them, because it does not parse. It recognises keywords for layout and casing and leaves everything else alone, so Postgres, MySQL, SQLite, SQL Server and BigQuery all work." },
      { q: "Why is my table's column list formatted as t(a, b)?", a: "Nothing distinguishes a table followed by a column list from a function call without knowing the schema, and this does not read schemas. Both forms are valid SQL." },
    ],
    related: ["json-format", "csv-json", "markdown-html"],
  },

  "prime-factors": {
    title: "Prime Factorisation Calculator",
    description: "Break any number into its prime factors, list every divisor and test primality. Exact big-integer arithmetic, computed in your browser.",
    keywords: ["prime factorisation", "prime factors calculator", "factorize number", "is prime", "divisors of a number"],
    intro: "Trial division up to the square root, stepping only through 6k±1 because every prime above 3 has that form. Exact for anything up to 10^18, and it lists the divisors and flags perfect numbers along the way.",
    faqs: [{ q: "How large a number can it handle?", a: "Up to 10^18. Above that, trial division takes longer than anyone will wait - factoring genuinely large numbers is the hard problem RSA rests on." }],
    related: ["gcd-lcm", "combinations-permutations", "number-base"],
  },
  "gcd-lcm": {
    title: "GCD & LCM Calculator",
    description: "Greatest common divisor and least common multiple of any list of whole numbers, with exact arithmetic and no upload.",
    keywords: ["gcd calculator", "lcm calculator", "greatest common divisor", "least common multiple", "hcf calculator"],
    intro: "Takes any number of integers, not just two, and reports whether they are coprime. Uses the Euclidean algorithm, so it stays fast on very large values.",
    faqs: [{ q: "What does coprime mean?", a: "Their GCD is 1 - they share no factor other than 1. It matters in fraction reduction and in cryptography, where coprimality is what makes a modular inverse exist." }],
    related: ["prime-factors", "fraction-convert", "percentage-calculator"],
  },
  "statistics-calculator": {
    title: "Statistics Calculator - Mean, Median, SD",
    description: "Mean, median, mode, standard deviation, quartiles and outliers from a list of numbers. Runs in your browser with nothing uploaded.",
    keywords: ["statistics calculator", "standard deviation calculator", "mean median mode", "quartile calculator", "outlier detection"],
    intro: "Gives both population and sample standard deviation, because using the wrong one is the most common mistake in a basic statistics answer. Quartiles are interpolated the way spreadsheets do it, so the numbers match what you would get in Excel.",
    faqs: [
      { q: "Population or sample standard deviation?", a: "Sample, almost always. Population divides by n and assumes your numbers are the entire group. Sample divides by n-1 and assumes they are a sample of something larger, which is usually the case." },
      { q: "How are outliers decided?", a: "More than 1.5 interquartile ranges below Q1 or above Q3 - the same rule a box plot uses for its whiskers." },
    ],
    related: ["percentage-calculator", "math-evaluate", "csv-json"],
  },
  "quadratic-solve": {
    title: "Quadratic Equation Solver With Steps",
    description: "Solve ax² + bx + c = 0 including complex roots, with the discriminant, the vertex and what the discriminant tells you.",
    keywords: ["quadratic equation solver", "quadratic formula calculator", "solve quadratic", "discriminant calculator", "roots of quadratic"],
    intro: "Reports the discriminant and says what it means, because that single number decides everything: positive gives two real roots, zero gives one repeated root, negative gives a conjugate pair and a parabola that never touches the x-axis.",
    faqs: [{ q: "What if a is zero?", a: "Then it is not quadratic - it is linear, and the quadratic formula divides by zero. The tool says so and gives the linear root instead of returning nonsense." }],
    related: ["math-evaluate", "math-matrix", "statistics-calculator"],
  },
  "fraction-convert": {
    title: "Decimal to Fraction Converter",
    description: "Convert decimals to exact fractions and back, including repeating decimals written as 0.1(6). Simplifies to lowest terms.",
    keywords: ["decimal to fraction", "fraction to decimal", "simplify fraction", "repeating decimal to fraction", "fraction calculator"],
    intro: "Parses the digits directly rather than going through a floating-point number, so 0.1 gives 1/10 and not 3602879701896397/36028797018963968. Repeating decimals are supported with bracket notation.",
    faqs: [{ q: "How do I enter a repeating decimal?", a: "Put the repeating part in brackets: 0.(3) is a third, 0.1(6) is a sixth. The tool solves it algebraically rather than approximating." }],
    related: ["percentage-calculator", "math-evaluate", "gcd-lcm"],
  },
  "combinations-permutations": {
    title: "Combinations & Permutations Calculator",
    description: "nCr, nPr and factorials with exact big-integer arithmetic, so results stay precise however large they get.",
    keywords: ["combination calculator", "permutation calculator", "ncr calculator", "npr", "factorial calculator", "how many combinations"],
    intro: "The difference matters: combinations ignore order, permutations do not. Picking 5 cards from 52 is C(52,5) = 2,598,960 hands; dealing them in order is P(52,5), which is 120 times larger.",
    faqs: [{ q: "Which one do I need?", a: "If rearranging your selection makes it a different answer, use permutations. If not, use combinations. A lottery draw is combinations; a race podium is permutations." }],
    related: ["prime-factors", "statistics-calculator", "percentage-calculator"],
  },
  "loan-calculator": {
    title: "Loan & Mortgage Repayment Calculator",
    description: "Monthly payment, total interest and a year-by-year amortisation schedule. Runs in your browser - your finances are not uploaded.",
    keywords: ["loan calculator", "mortgage calculator", "monthly payment calculator", "amortisation schedule", "repayment calculator"],
    intro: "Shows the amortisation year by year, which is where the real lesson is: in the early years almost all of the payment is interest, and the balance barely moves. The total interest figure is usually the number worth looking at hardest.",
    faqs: [
      { q: "Which currency is this in?", a: "Whichever you entered - the maths is identical. No currency symbol is assumed." },
      { q: "Does it include tax, insurance or fees?", a: "No. It is principal and interest only. A real mortgage payment includes more, so treat this as the floor rather than the total." },
    ],
    related: ["compound-interest", "percentage-calculator", "statistics-calculator"],
  },
  "compound-interest": {
    title: "Compound Interest Calculator",
    description: "Project savings with regular contributions, and see how much of the final balance is growth rather than your own deposits.",
    keywords: ["compound interest calculator", "savings calculator", "investment calculator", "future value calculator", "interest calculator"],
    intro: "Separates what you put in from what the return added, which is the figure that actually demonstrates compounding. Over long periods the growth usually exceeds the contributions, and seeing the crossover year is the point of the exercise.",
    faqs: [{ q: "Is this before or after inflation?", a: "Before - and before tax and fees too. Over thirty years inflation alone can halve what the final number is worth, so subtract your expected inflation rate from the return for a figure in today's money." }],
    related: ["loan-calculator", "percentage-calculator", "statistics-calculator"],
  },
  "roman-numerals": {
    title: "Roman Numeral Converter",
    description: "Convert numbers to Roman numerals and back. Malformed numerals like IIII are rejected rather than silently accepted.",
    keywords: ["roman numeral converter", "roman numerals", "number to roman", "roman to number", "roman numeral translator"],
    intro: "Converts in both directions and validates by round-tripping, so a malformed numeral is caught and the correct form suggested. IIII is not valid; IV is.",
    faqs: [{ q: "Why do Roman numerals stop at 3999?", a: "There is no standard character for 5000. Larger values historically used a bar above a numeral to multiply it by a thousand, which has no agreed plain-text form." }],
    related: ["number-base", "date-difference", "percentage-calculator"],
  },
  "date-difference": {
    title: "Date Difference & Working Days Calculator",
    description: "Days, weeks, months and years between two dates, including a count of weekdays only. Runs in your browser.",
    keywords: ["date difference calculator", "days between dates", "working days calculator", "age calculator", "date duration"],
    intro: "Gives both the calendar breakdown - years, months and days - and the raw totals, plus a weekday count for anything measured in working days. Leave the second date blank to measure from a date to today, which is how you get an age.",
    faqs: [{ q: "Are public holidays excluded?", a: "No. Weekday counts exclude Saturday and Sunday only, because holidays differ by country and often by region within one." }],
    related: ["timestamp-convert", "percentage-calculator", "roman-numerals"],
  },
  "percentage-calculator": {
    title: "Percentage Calculator",
    description: "Percentage of a number, percentage change, and what percentage one number is of another - with the working shown.",
    keywords: ["percentage calculator", "percent change calculator", "percentage increase", "what percent of", "percent off calculator"],
    intro: "Four calculations people actually need, with the arithmetic written out so the answer can be checked rather than trusted. Percentage change uses the absolute value of the starting number, so a change from a negative value still reports a sensible direction.",
    faqs: [{ q: "Why is percentage change from zero undefined?", a: "Because any increase from nothing is infinite as a proportion. The tool says so rather than returning a misleading number." }],
    related: ["fraction-convert", "statistics-calculator", "compound-interest"],
  },

  "image-adjust": {
    title: "Adjust Image Brightness & Contrast",
    description: "Brightness, contrast, saturation, hue and gamma across a whole batch of images, in your browser. No upload, no watermark.",
    keywords: ["adjust image brightness", "image contrast online", "saturation editor", "gamma correction", "batch photo adjust"],
    intro: "Applies tone and colour adjustments to every image you drop at once. The order is deliberate: gamma and brightness first, then contrast, then saturation last so it works on the final tones rather than being undone by a later change.",
    faqs: [{ q: "What does gamma do that brightness does not?", a: "Brightness shifts every pixel by the same amount and flattens the image. Gamma applies a curve, so it lifts shadows while leaving highlights roughly where they are - usually what you actually want from an underexposed photo." }],
    related: ["image-filter", "image-sharpen", "image-compress"],
  },
  "image-filter": {
    title: "Image Filters - Greyscale, Sepia, Duotone",
    description: "Apply greyscale, sepia, invert, threshold, posterize or duotone to a batch of images in your browser. Nothing is uploaded.",
    keywords: ["grayscale image", "sepia filter", "invert image colors", "duotone generator", "posterize image", "threshold image"],
    intro: "Greyscale uses proper luminance weights rather than averaging the channels, which is why reds come out at a believable brightness instead of nearly black. Threshold and posterize are useful for stencils and screen-print artwork.",
    faqs: [{ q: "Why does averaging RGB make a bad greyscale?", a: "The eye is far more sensitive to green than blue. A plain average turns bright red almost black. The correct weights are roughly 21% red, 72% green, 7% blue." }],
    related: ["image-adjust", "image-palette", "color-convert"],
  },
  "image-blur": {
    title: "Blur an Image Online",
    description: "Apply a Gaussian-style blur at any radius, to a whole batch, in your browser. The cost does not grow with the radius.",
    keywords: ["blur image online", "gaussian blur", "blur photo", "soften image", "blur background"],
    intro: "A separable box blur run three times, which approximates a Gaussian closely enough that the difference is invisible - and costs the same at radius 80 as at radius 2. A true Gaussian convolution at that radius would be 6400 multiplies per pixel.",
    faqs: [{ q: "How is this different from the Blur & Censor tool?", a: "This blurs the whole image for a visual effect. Blur & Censor obscures one rectangular region irreversibly, for hiding a face or an address." }],
    related: ["image-censor", "image-sharpen", "image-adjust"],
  },
  "image-sharpen": {
    title: "Sharpen an Image Online",
    description: "Unsharp mask with a noise threshold, so detail is enhanced without amplifying grain. Batch processing, no upload.",
    keywords: ["sharpen image", "unsharp mask", "make image sharper", "enhance photo detail", "image clarity"],
    intro: "An unsharp mask with a threshold, which is what every photo editor means by sharpening. The threshold is the important part: differences below it are left alone, so flat areas keep their smoothness instead of turning into visible noise.",
    faqs: [{ q: "Can sharpening recover a blurry photo?", a: "No. It increases contrast at edges so they read as crisper. Detail that was never captured cannot be restored - anything claiming otherwise is inventing it." }],
    related: ["image-blur", "image-upscale", "image-adjust"],
  },
  "image-vignette": {
    title: "Add a Vignette to a Photo",
    description: "Darken the edges of an image to draw the eye inward, with a smooth falloff and no visible ring. Runs in your browser.",
    keywords: ["vignette effect", "darken photo edges", "add vignette online", "photo vignette", "vignette generator", "image edge darkening"],
    intro: "The falloff uses a smoothstep curve rather than a linear ramp, which is what stops the edge of the vignette from showing as a faint ring - the giveaway of a cheap effect.",
    faqs: [],
    related: ["image-grain", "image-adjust", "image-border"],
  },
  "image-grain": {
    title: "Add Film Grain to an Image",
    description: "Add monochrome or colour noise for a film look, which also hides the banding that appears in flat gradients.",
    keywords: ["film grain", "add noise to image", "grain effect", "photo grain overlay", "grain generator", "analog film look"],
    intro: "Monochrome grain by default, because per-channel noise reads as digital artefacts rather than film. A small amount is also the standard fix for banding in a smooth gradient saved as 8-bit JPEG.",
    faqs: [{ q: "Why would grain improve an image?", a: "Dithering. A smooth gradient in 8 bits shows visible steps; a little noise breaks the step edges up so the eye reads a continuous ramp." }],
    related: ["image-vignette", "image-adjust", "image-compress"],
  },
  "image-ascii": {
    title: "Image to ASCII Art Converter",
    description: "Turn any picture into ASCII art, sampled by average brightness per cell so fine detail reads as shading rather than noise.",
    keywords: ["image to ascii", "ascii art generator", "photo to text art", "ascii converter", "text art from image"],
    intro: "Each character averages the whole cell it covers instead of sampling one pixel, which is the difference between readable shading and speckle. Character cells are treated as twice as tall as they are wide, so the result keeps the original proportions.",
    faqs: [{ q: "Why does it look stretched?", a: "Display it in a monospace font. In a proportional font every character is a different width and the image collapses." }],
    related: ["image-filter", "text-stats", "image-split"],
  },
  "image-compare": {
    title: "Compare Two Images - Find the Difference",
    description: "See exactly what changed between two images, with differences amplified so subtle changes are visible. Runs in your browser.",
    keywords: ["compare images", "image difference", "spot the difference tool", "image diff online", "pixel comparison"],
    intro: "Produces a difference map where black means identical, and reports both the number of changed pixels and the mean difference. Useful for checking whether a compression setting actually altered anything you can see.",
    faqs: [{ q: "Why are the differences so bright?", a: "They are multiplied by four. A one-or-two-level difference is invisible at true scale, and invisible differences are exactly the ones you need a tool to find." }],
    related: ["image-compress", "text-diff", "image-adjust"],
  },
  "image-split": {
    title: "Split an Image into Tiles",
    description: "Slice an image into a grid for an Instagram carousel, a sprite sheet or a puzzle. Runs in your browser with no upload.",
    keywords: ["split image", "image splitter", "instagram grid maker", "slice image into tiles", "cut image into pieces"],
    intro: "Tiles are named row-column, so sorting the files by name rebuilds the grid in order. If the image does not divide evenly the tool says exactly how many pixels were dropped rather than silently stretching anything.",
    faqs: [{ q: "What grid should I use for an Instagram carousel?", a: "Three columns by one row from a 3:1 image is the common panorama split. Crop to the exact ratio first, or the edges get trimmed." }],
    related: ["image-crop", "image-collage", "image-resize"],
  },
  "image-ico": {
    title: "PNG to ICO Converter",
    description: "Make a Windows .ico from any image with every size embedded in one file. Built in your browser, not on a server.",
    keywords: ["png to ico", "ico converter", "make favicon ico", "windows icon converter", "create ico file"],
    intro: "A real multi-resolution ICO container with each size stored as a PNG inside it, which is what Windows and browsers expect. The source is squared from the centre first so no size comes out distorted.",
    faqs: [{ q: "How is this different from the Favicon Generator?", a: "The favicon generator produces the whole set a website needs - PNGs, the Apple touch icon, the manifest and the markup. This produces one .ico, which is what you want for a desktop application or a single file." }],
    related: ["image-favicon", "image-convert", "image-resize"],
  },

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
  "caesar-cipher": {
    title: "Caesar Cipher and ROT13 - Encode, Decode and Crack",
    description:
      "Apply ROT13, Atbash or any Caesar shift, or crack an unknown shift by letter frequency. Runs entirely in your browser.",
    keywords: [
      "caesar cipher", "rot13", "rot13 decoder", "atbash cipher",
      "caesar cipher decoder", "crack caesar cipher", "letter shift cipher",
      "substitution cipher online",
    ],
    intro:
      "A Caesar shift moves every letter the same distance down the alphabet. ROT13 is the shift of 13 that web forums used to hide spoilers, and because 13 is half of 26 it decodes itself. Atbash flips the alphabet end to end instead. None of this is encryption - there are only 25 shifts to try, which is why the crack mode works.",
    faqs: [
      {
        q: "How does cracking a Caesar cipher without the key work?",
        a: "By trying all 26 shifts and scoring each against the letter frequencies of English. The score is a chi-squared statistic, which weights rare letters properly: too many Zs is far more suspicious than slightly too many Es. The lowest score is almost always the plaintext, and on a short message the top few candidates are shown so you can pick the one that reads.",
      },
      {
        q: "Is a Caesar cipher secure for anything?",
        a: "No. With 25 possible keys it falls to a wristwatch, let alone a computer, and frequency analysis breaks it even without trying every key. Use it for puzzles and spoilers. For anything real you want AES, and for text in a browser the hash and HMAC tools are the honest options.",
      },
      {
        q: "Does it keep punctuation and capitals?",
        a: "Yes. Only letters shift; spaces, digits and punctuation pass through unchanged, and case is preserved. That means the shape of the message survives a round trip - which is also why a Caesar cipher is so easy to break.",
      },
    ],
    related: ["morse-code", "text-binary", "hash-generator"],
  },
  "morse-code": {
    title: "Morse Code Translator - Text to Morse and Back",
    description:
      "Translate text to Morse code or decode Morse back to text, with the full ITU letter, digit and punctuation table. Runs entirely in your browser.",
    keywords: [
      "morse code translator", "text to morse code", "morse code decoder",
      "morse code to text", "morse code converter", "sos morse code",
      "learn morse code",
    ],
    intro:
      "The full ITU table: letters, digits and the punctuation that has an official code. Letters are separated by a space and words by a slash, which is the convention every other Morse tool follows, so the output pastes straight into them.",
    faqs: [
      {
        q: "What do the spaces and slashes mean?",
        a: "A single space ends a letter and a slash ends a word. In transmitted Morse those gaps are timed - one unit between symbols, three between letters, seven between words - but written down, the space and the slash carry the same information. Decoding here also accepts three or more spaces as a word break, since that is what hand-spaced Morse usually looks like.",
      },
      {
        q: "Why were some of my characters dropped?",
        a: "Only characters with an official ITU code can be written in Morse. Anything else - emoji, accented letters, most symbols - has no representation, so it is dropped and the tool lists exactly which characters went missing rather than leaving you to notice the output is short.",
      },
    ],
    related: ["caesar-cipher", "text-binary", "case-convert"],
  },
  "text-binary": {
    title: "Text to Binary, Hex, Decimal and Octal Converter",
    description:
      "Convert text to binary, hexadecimal, decimal or octal and back. Proper UTF-8, so emoji and accents survive. Runs in your browser.",
    keywords: [
      "text to binary", "binary to text", "text to hex", "hex to text",
      "binary translator", "text to decimal", "ascii to binary",
      "binary converter online",
    ],
    intro:
      "Converts in both directions across four radices. The bytes come from UTF-8, not UTF-16 code units, which is what makes an emoji or an accented letter come back out the same as it went in - a converter built on charCodeAt will not.",
    faqs: [
      {
        q: "Why does one emoji produce four bytes?",
        a: "Because UTF-8 encodes anything outside ASCII in two to four bytes, and emoji sit high enough in Unicode to need all four. A tool that reads JavaScript characters instead would split it into two surrogate halves, each meaningless on its own, and the text would not survive a round trip.",
      },
      {
        q: "Can I paste hex without separators?",
        a: "Yes. Unseparated hex is split into byte pairs, with an optional 0x prefix ignored, because that is how hex is usually copied out of a debugger. Spaces and commas work too, in any of the four formats.",
      },
      {
        q: "What happens to an invalid byte?",
        a: "You get an error naming the token that failed. Anything outside 0-255, or that is not a number in the chosen radix, stops the conversion rather than silently becoming a replacement character - a wrong byte in the middle of a decode is worth knowing about.",
      },
    ],
    related: ["hex-dump", "base64-encode", "caesar-cipher"],
  },
  "hex-dump": {
    title: "Hex Viewer - Inspect Any File's Bytes",
    description:
      "View any file as hex with offsets and an ASCII gutter, in the familiar hexdump -C layout. Nothing is uploaded.",
    keywords: [
      "hex viewer", "hex dump online", "hex editor online", "file hex viewer",
      "view file bytes", "hexdump online", "binary file viewer",
      "inspect file header",
    ],
    intro:
      "Offset, hex columns, printable ASCII - the same layout as hexdump -C, so what you see here is diffable against the command line. Useful for reading a file's magic bytes when the extension is lying to you.",
    faqs: [
      {
        q: "Why does it only show the first part of a large file?",
        a: "A hex dump is about three and a half times the length of its input, so a 2 MB file becomes 7 MB of text and the tab locks up laying it out. The default reads the first 64 KB and tells you how much it skipped; raise the limit if you need more.",
      },
      {
        q: "How do I identify a file whose extension is wrong?",
        a: "Read the first few bytes. PNG starts with 89 50 4E 47, a JPEG with FF D8 FF, a PDF with 25 50 44 46 (\"%PDF\"), and a ZIP - which includes .docx and .xlsx - with 50 4B 03 04 (\"PK\"). Those magic bytes are what every file-type detector actually reads.",
      },
      {
        q: "Is this an editor?",
        a: "No, it is a viewer. It never writes to your file. If you need to change bytes, a desktop hex editor is the right tool; this is for looking.",
      },
    ],
    related: ["text-binary", "image-strip-metadata", "invisible-characters"],
  },
  "hmac-generator": {
    title: "HMAC Generator - SHA-256, SHA-512 and More",
    description:
      "Generate an HMAC signature with SHA-1, SHA-256, SHA-384 or SHA-512. Your secret stays in the page and is never sent anywhere.",
    keywords: [
      "hmac generator", "hmac sha256", "hmac sha512", "hmac online",
      "generate hmac signature", "webhook signature", "hmac calculator",
      "verify webhook signature",
    ],
    intro:
      "HMAC proves a message came from someone holding the shared secret and arrived unmodified. It is what webhook signatures are built from - Stripe, GitHub and most other providers sign their payloads this way and expect you to recompute the digest to verify them.",
    faqs: [
      {
        q: "How is HMAC different from just hashing the secret and the message together?",
        a: "HMAC hashes twice with two derived keys, which closes the length-extension attack that naive concatenation allows. With SHA-256 and a plain hash of secret-then-message, an attacker who never learns the secret can still append data and produce a valid digest. HMAC's construction exists specifically to stop that.",
      },
      {
        q: "Is it safe to paste a real signing secret here?",
        a: "The page never sends it anywhere - the HMAC is computed by your browser's Web Crypto, there is no request, and the secret is not written to storage, so closing the tab is the end of it. Whether to paste a production secret into any web page is still your call, and the honest answer is that a local script is the more cautious choice.",
      },
      {
        q: "Which algorithm should I use?",
        a: "SHA-256 unless something else requires otherwise. SHA-1 is broken for collisions but HMAC-SHA1 is not yet practically forgeable, so it survives in older APIs; use it to verify those, not for anything new. SHA-384 and SHA-512 are fine and no slower on 64-bit hardware.",
      },
    ],
    related: ["hash-generator", "jwt-decode", "uuid-generator"],
  },
  "invisible-characters": {
    title: "Invisible Character Detector - Find Zero-Width Text",
    description:
      "Find zero-width spaces, bidirectional overrides and other hidden characters, named and located. Nothing is uploaded.",
    keywords: [
      "invisible character detector", "zero width space remover",
      "remove invisible characters", "find hidden characters",
      "zero width space checker", "unicode watermark detector",
      "text fingerprint detector", "bidi override detector",
    ],
    intro:
      "Eighteen code points that occupy no space but are really there: zero-width spaces and joiners, directional marks and overrides, word joiners, soft hyphens, the byte-order mark. Each one found is named, located and counted, and you get a cleaned copy.",
    faqs: [
      {
        q: "Why would text contain invisible characters?",
        a: "Usually by accident, from a word processor or a PDF copy-paste, where they quietly break string comparisons in a way no amount of staring will reveal. Sometimes deliberately: a distinct pattern of zero-width characters per recipient is the standard way to watermark a shared document, so a leak identifies who it came from.",
      },
      {
        q: "What is a bidirectional override and why does it matter?",
        a: "A control character that reverses the display order of the text after it, so what you read is not the order the bytes are in. It can make a filename or a line of source code display as something other than what it is - the Trojan Source technique - which is why these are worth seeing in anything you did not write yourself.",
      },
      {
        q: "Does it show where they are?",
        a: "Yes - each character is reported by Unicode name and code point with its positions in the text, not just a count. If you only want them gone, take the cleaned copy; if you want to know what you were sent, the positions are the interesting part.",
      },
    ],
    related: ["hex-dump", "text-stats", "find-replace"],
  },
  "extract-from-text": {
    title: "Extract Emails, URLs and IPs From Text",
    description:
      "Pull every email address, URL, IP, date, hashtag or hex colour out of a block of text. Runs entirely in your browser.",
    keywords: [
      "extract emails from text", "extract urls from text", "email extractor",
      "url extractor", "extract ip addresses", "find all links in text",
      "extract phone numbers", "text scraper online",
    ],
    intro:
      "Eight patterns over whatever you paste: emails, URLs, IPv4 addresses, numbers, dates, hashtags, mentions and hex colours. Deduplicates and sorts on request, which is usually what you want before pasting the result into a spreadsheet.",
    faqs: [
      {
        q: "Will it find every email address?",
        a: "It will find anything shaped like one. Fully validating an email address with a regular expression is famously impossible - the grammar allows quoted strings, comments and nested parentheses - and the only real test is sending a message. The pattern here is deliberately permissive, so it prefers a false positive to a miss.",
      },
      {
        q: "Why are URLs inside brackets handled specially?",
        a: "Because a URL pattern that accepts any non-space character swallows the closing bracket of a Markdown link and the closing quote of an HTML attribute. The pattern stops at those characters, which is what makes links pasted from documents and source code come out usable.",
      },
      {
        q: "Does the IP pattern reject invalid addresses?",
        a: "Yes. Each octet must be 0-255, so 999.1.1.1 is not reported. Four groups of digits separated by dots is not an address, and a pattern that matched them would be noise in exactly the logs you would use this on.",
      },
    ],
    related: ["find-replace", "sort-lines", "text-stats"],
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
