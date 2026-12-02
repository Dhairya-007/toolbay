import { humanBytes, sniffMime, str, num, type Tool, type ToolResult } from "@toolbay/toolkit";
import { decode, encode, flatten } from "../raster.ts";
import { imagesToPdf, type PageSize } from "./pdf.ts";

export const imagesToPdfTool: Tool = {
  id: "images-to-pdf",
  name: "Images to PDF",
  blurb: "Combine photos or scans into a single PDF, in order, without uploading them.",
  category: "document",
  tags: ["convert", "batch"],
  icon: "FileStack",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 200, accept: ["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif", "image/bmp"] },
  params: [
    {
      kind: "select", id: "pageSize", label: "Page size", default: "fit",
      options: [
        { value: "fit", label: "Fit each page to its image" },
        { value: "a4", label: "A4" },
        { value: "letter", label: "US Letter" },
      ],
      hint: "Fit avoids any white border. A4 or Letter is what you want if it will be printed.",
    },
    { kind: "number", id: "margin", label: "Margin", min: 0, max: 100, default: 36, unit: "pt", visibleWhen: { param: "pageSize", equals: "a4" } },
    { kind: "number", id: "quality", label: "Image quality", min: 40, max: 100, default: 85, unit: "%", hint: "Images are stored as JPEG inside the PDF. Lower means a smaller file." },
  ],
  agent: {
    verbs: ["images to pdf", "photos to pdf", "make pdf", "combine images pdf", "jpg to pdf", "scan to pdf"],
    description: "Combines one or more images into a single PDF document, one image per page.",
    asks: ["pageSize"],
    consumes: ["image/"],
    emits: "application/pdf",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const pageSize = str(params, "pageSize") as PageSize;
    const quality = num(params, "quality");
    const margin = num(params, "margin");

    const pages: Array<{ jpeg: Uint8Array; width: number; height: number }> = [];

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const f = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, f.name);

      const raster = await decode(f.bytes, sniffMime(f.bytes, f.name));
      // PDF's DCTDecode filter takes JPEG verbatim, and JPEG has no alpha, so
      // transparency is flattened onto white rather than turning black.
      const enc = await encode(flatten(raster, "#ffffff"), "jpeg", quality);
      if (enc.mime !== "image/jpeg") {
        throw new Error("This browser could not produce JPEG data, which the PDF format needs here.");
      }
      pages.push({ jpeg: enc.bytes, width: raster.width, height: raster.height });
    }

    const pdf = imagesToPdf(pages, pageSize, margin);
    ctx.onProgress?.(1);

    return {
      files: [{ name: "document.pdf", type: "application/pdf", bytes: pdf }],
      values: [
        { label: "Pages", value: String(pages.length) },
        { label: "Size", value: humanBytes(pdf.byteLength) },
        { label: "Page size", value: pageSize === "fit" ? "matched to each image" : pageSize.toUpperCase() },
      ],
      summary: `Built a ${pages.length}-page PDF (${humanBytes(pdf.byteLength)}).`,
      notes: [
        "Pages follow the order the files are listed in - drag them into order before running if it matters.",
        "Images are embedded as JPEG. To combine, split, reorder or rotate PDFs that already exist, use the PDF merger, splitter, page selector or rotator.",
      ],
    };
  },
};

export const documentTools: Tool[] = [imagesToPdfTool];
