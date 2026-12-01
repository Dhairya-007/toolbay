import { Registry, type Tool } from "@toolbay/toolkit";
import { imageTools } from "./image/tools.ts";
import { moreImageTools } from "./image/more.ts";
import { mathTools } from "./math/tools.ts";
import { videoTools } from "./video/tools.ts";
import { textTools } from "./text/tools.ts";
import { dataTools } from "./data/tools.ts";

/** Every tool, in catalog order. */
export const ALL_TOOLS: Tool[] = [
  ...imageTools,
  ...moreImageTools,
  ...mathTools,
  ...videoTools,
  ...textTools,
  ...dataTools,
];

/** The canonical registry. Surfaces filter it at startup. */
export const registry = new Registry(ALL_TOOLS);

export * from "./image/tools.ts";
export * from "./image/more.ts";
export * from "./image/exif.ts";
export * from "./math/tools.ts";
export * from "./math/expr.ts";
export * from "./math/matrix.ts";
export * from "./math/units.ts";
export * from "./video/tools.ts";
export * from "./video/ffmpeg.ts";
export * from "./raster.ts";
export * from "./text/json.ts";
export * from "./text/encoding.ts";
export * from "./text/hash.ts";
export * from "./text/qr.ts";
export * from "./text/tools.ts";
export * from "./data/tools.ts";
export * from "./data/time.ts";
export * from "./data/csv.ts";
export * from "./data/color.ts";
export * from "./text/textops.ts";
