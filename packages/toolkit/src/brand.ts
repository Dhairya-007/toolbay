/**
 * Every user-visible name, URL and tagline lives here.
 *
 * Renaming the project should be a one-file change, so nothing else in the
 * codebase hardcodes the product name - not the page titles, not the manifest,
 * not the structured data.
 */
export const BRAND = {
  name: "Toolbay",
  /** Used in <title> suffixes. Keep it short; titles get truncated at ~60 chars. */
  shortName: "Toolbay",
  tagline: "Image, video and maths tools that never upload your files",
  /**
   * The one-sentence pitch. This is the meta description on the home page and
   * the repository's description, so it carries the keywords that matter.
   */
  description:
    "Free offline image, video and maths tools that run entirely on your device. " +
    "Compress, convert, resize, trim and edit without uploading anything. " +
    "Works in your browser or as a desktop app for Windows and macOS.",

  /** Set these before deploying - they appear in canonical URLs and sitemaps. */
  siteUrl: "https://toolbay.dev",
  repoUrl: "https://github.com/Dhairya-007/toolbay",
  author: "Dhairya-007",
  license: "MIT",

  /** Latest release tag, used to build download URLs. */
  version: "0.1.0",
} as const;

/** Where the installers live. GitHub Releases needs no server of our own. */
export function downloadUrl(platform: "mac-arm" | "mac-intel" | "windows" | "linux"): string {
  const base = `${BRAND.repoUrl}/releases/latest/download`;
  const v = BRAND.version;
  switch (platform) {
    case "mac-arm":
      return `${base}/${BRAND.name}_${v}_aarch64.dmg`;
    case "mac-intel":
      return `${base}/${BRAND.name}_${v}_x64.dmg`;
    case "windows":
      return `${base}/${BRAND.name}_${v}_x64-setup.exe`;
    case "linux":
      return `${base}/${BRAND.name}_${v}_amd64.AppImage`;
  }
}

export type Platform = "mac-arm" | "mac-intel" | "windows" | "linux" | "unknown";

/**
 * Guess the visitor's platform so the hero shows one obvious button instead of
 * a grid of four. `userAgentData` is the modern path; the UA string is the
 * fallback. Apple Silicon cannot be detected reliably from a browser, so we
 * default macOS to arm64 (the overwhelming majority since 2020) and always
 * leave the other builds one click away.
 */
export function detectPlatform(nav?: Navigator): Platform {
  if (typeof navigator === "undefined" && !nav) return "unknown";
  const n = nav ?? navigator;
  const ua = n.userAgent ?? "";
  const platformHint =
    (n as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? "";
  const hay = `${platformHint} ${ua}`.toLowerCase();

  if (hay.includes("win")) return "windows";
  if (hay.includes("mac")) return "mac-arm";
  if (hay.includes("linux") && !hay.includes("android")) return "linux";
  return "unknown";
}

export const PLATFORM_LABELS: Record<Platform, string> = {
  "mac-arm": "macOS (Apple Silicon)",
  "mac-intel": "macOS (Intel)",
  windows: "Windows",
  linux: "Linux",
  unknown: "your platform",
};
