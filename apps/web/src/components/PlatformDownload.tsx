import { useEffect, useState } from "react";
import { Download, Apple, MonitorDown } from "lucide-react";
import { BRAND, detectPlatform, downloadUrl, PLATFORM_LABELS, type Platform } from "@toolbay/toolkit";

/**
 * One obvious download button for the visitor's own platform.
 *
 * Detection happens in an effect rather than during render because this
 * component is prerendered at build time, where `navigator` does not exist.
 * The server-rendered markup shows the neutral label and upgrades on hydration.
 */
export function PlatformDownload() {
  const [platform, setPlatform] = useState<Platform>("unknown");
  useEffect(() => setPlatform(detectPlatform()), []);

  const Icon = platform.startsWith("mac") ? Apple : platform === "windows" ? MonitorDown : Download;
  const href = platform === "unknown" ? `${BRAND.repoUrl}/releases/latest` : downloadUrl(platform);

  return (
    <a
      href={href}
      className="inline-flex items-center gap-2 rounded-xl border border-ink-600 bg-ink-800 px-5 py-3 font-semibold text-ink-100 transition-colors hover:border-ink-400 hover:bg-ink-700"
    >
      <Icon className="h-4 w-4" aria-hidden />
      {platform === "unknown" ? "Download the app" : `Download for ${PLATFORM_LABELS[platform]}`}
    </a>
  );
}
