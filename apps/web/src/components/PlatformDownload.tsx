import { useEffect, useState } from "react";
import { BRAND, detectPlatform, downloadUrl, PLATFORM_LABELS, type Platform } from "@toolbay/toolkit";

/**
 * One obvious download for the visitor's own platform.
 *
 * Detection runs in an effect, not during render: this component is prerendered
 * at build time where `navigator` does not exist. The static markup carries the
 * neutral label and upgrades on hydration.
 */
export function PlatformDownload({ variant = "ghost" }: { variant?: "ghost" | "primary" }) {
  const [platform, setPlatform] = useState<Platform>("unknown");
  useEffect(() => setPlatform(detectPlatform()), []);

  const href = platform === "unknown" ? `${BRAND.repoUrl}/releases/latest` : downloadUrl(platform);

  return (
    <a href={href} className={`btn ${variant === "primary" ? "btn-primary" : "btn-ghost"}`}>
      {platform === "unknown" ? "Download the app" : `Download for ${PLATFORM_LABELS[platform]}`}
    </a>
  );
}
