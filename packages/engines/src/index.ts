import { Registry, type Tool } from "@toolbay/toolkit";
import { imageTools } from "./image/tools.ts";
import { moreImageTools } from "./image/more.ts";
import { mathTools } from "./math/tools.ts";
import { videoTools } from "./video/tools.ts";
import { textTools } from "./text/tools.ts";
import { dataTools } from "./data/tools.ts";
import { moreTextTools } from "./text/tools2.ts";
import { audioTools } from "./audio/tools.ts";
import { moreAudioTools } from "./audio/more.ts";
import { documentTools } from "./document/tools.ts";
import { pdfTools } from "./document/pdf-tools.ts";
import { moreMathTools } from "./math/tools2.ts";
import { effectTools } from "./image/effects.ts";
import { cipherTools } from "./text/tools3.ts";
import { moreDataTools } from "./data/more.ts";
import { dev2Tools } from "./text/dev2.ts";

/** Every tool, in catalog order. */
export const ALL_TOOLS: Tool[] = [
  ...imageTools,
  ...moreImageTools,
  ...mathTools,
  ...videoTools,
  ...textTools,
  ...dataTools,
  ...moreTextTools,
  ...audioTools,
  ...moreAudioTools,
  ...documentTools,
  ...pdfTools,
  ...moreMathTools,
  ...effectTools,
  ...cipherTools,
  ...moreDataTools,
  ...dev2Tools,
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
export * from "./math/numbers.ts";
export * from "./video/tools.ts";
export * from "./video/ffmpeg.ts";
export * from "./raster.ts";
export * from "./text/json.ts";
export * from "./text/encoding.ts";
export * from "./text/hash.ts";
export * from "./text/qr.ts";
export * from "./document/pdf.ts";
export * from "./text/lines.ts";
export * from "./text/convert.ts";
export * from "./text/tools.ts";
export * from "./data/tools.ts";
export * from "./text/tools2.ts";
export * from "./audio/tools.ts";
export * from "./audio/more.ts";
export * from "./document/tools.ts";
export * from "./document/pdf-tools.ts";
export * from "./document/pdf-lex.ts";
export * from "./document/pdf-read.ts";
export * from "./document/pdf-write.ts";
export * from "./document/page-spec.ts";
export * from "./math/tools2.ts";
export * from "./image/effects.ts";
export * from "./text/tools3.ts";
export * from "./text/ciphers.ts";
export * from "./data/more.ts";
export * from "./data/yaml.ts";
export * from "./text/dev2.ts";
export * from "./text/json-ops.ts";
export * from "./text/sql.ts";
export * from "./image/pixels.ts";
export * from "./data/time.ts";
export * from "./data/csv.ts";
export * from "./data/color.ts";
export * from "./text/textops.ts";
