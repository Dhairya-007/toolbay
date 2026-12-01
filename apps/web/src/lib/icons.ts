import type { ComponentType } from "react";
import {
  AppWindow,
  ArrowLeftRight,
  Code,
  Crop,
  EyeOff,
  Film,
  Gauge,
  Grid3x3,
  Images,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Music,
  Palette,
  RefreshCw,
  Rewind,
  RotateCw,
  Scaling,
  Scissors,
  ShieldOff,
  Sigma,
  Square,
  Stamp,
  VolumeX,
  Wrench,
} from "lucide-react";

type IconProps = { className?: string; strokeWidth?: number; "aria-hidden"?: boolean };

/**
 * Explicit icon map.
 *
 * This was `import * as Lucide from "lucide-react"` with a dynamic lookup,
 * which is far tidier to write - and pulled the entire 780 KB icon library
 * into the bundle, because a namespace import with a computed key cannot be
 * tree-shaken. Naming each icon costs one line per tool and takes the icon
 * chunk to a few kilobytes.
 *
 * A tool whose `icon` is not listed here falls back rather than crashing the
 * catalog, so adding a tool without touching this file still works.
 */
const ICONS: Record<string, ComponentType<IconProps>> = {
  AppWindow,
  ArrowLeftRight,
  Code,
  Crop,
  EyeOff,
  Film,
  Gauge,
  Grid3x3,
  Images,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Music,
  Palette,
  RefreshCw,
  Rewind,
  RotateCw,
  Scaling,
  Scissors,
  ShieldOff,
  Sigma,
  Square,
  Stamp,
  VolumeX,
};

export function icon(name: string): ComponentType<IconProps> {
  return ICONS[name] ?? Wrench;
}
