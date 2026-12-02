/**
 * Tools that read an existing PDF: merge, split, select, remove, rotate, inspect.
 *
 * All six are the same operation underneath - choose pages, in an order, and
 * write a document containing them - so they share `readPdf` and `assemblePdf`
 * and differ only in how they arrive at the selection.
 *
 * None of them decode page content. That is what makes them fast on a large
 * file and what keeps them exact: a page's drawing instructions, fonts and
 * images are copied through byte for byte, so nothing is re-encoded and
 * nothing degrades.
 */
import {
  humanBytes,
  num,
  str,
  suffixName,
  type InputFile,
  type Tool,
  type ToolResult,
} from "@toolbay/toolkit";
import { readPdf, type PdfDocument } from "./pdf-read.ts";
import { assemblePdf, normaliseRotation, type PageSelection } from "./pdf-write.ts";
import { describePages, invertPageSpec, parsePageSpec } from "./page-spec.ts";

const PDF_ONLY = { min: 1, max: 200, accept: ["application/pdf"] };

/** Shared note: what copying pages cannot carry across. */
const INTERACTIVE_NOTE =
  "Links, form fields and comments are not carried over - they reference the " +
  "document they came from, and pointing them at a new one would need its " +
  "form and outline trees rebuilt. Page content, fonts and images are copied " +
  "byte for byte and are unchanged.";

const RECOVERED_NOTE =
  "This file's cross-reference table was unreadable, so the objects were " +
  "located by scanning. The result should be checked before the original is " +
  "discarded.";

/** Reads one input, with the file name in any error so a batch is diagnosable. */
async function load(file: InputFile): Promise<PdfDocument> {
  try {
    return await readPdf(file.bytes);
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    throw new Error(`${file.name}: ${why}`);
  }
}

function sizeNote(before: number, after: number): string {
  const delta = after - before;
  if (delta === 0) return `Size unchanged at ${humanBytes(after)}.`;
  const direction = delta < 0 ? "smaller" : "larger";
  return `${humanBytes(after)}, ${humanBytes(Math.abs(delta))} ${direction} than the input.`;
}

/* ---------------------------------------------------------------- pdf-merge */

export const pdfMerge: Tool = {
  id: "pdf-merge",
  name: "PDF Merger",
  blurb: "Join several PDFs into one, in the order you list them, without uploading anything.",
  category: "document",
  tags: ["batch", "privacy"],
  icon: "Combine",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 2, max: 200, accept: ["application/pdf"] },
  params: [],
  agent: {
    verbs: ["merge pdf", "combine pdf", "join pdf", "merge pdfs", "concatenate pdf", "append pdf"],
    description:
      "Concatenates two or more PDF files into a single document, keeping every page in the order the files are given.",
    consumes: ["application/pdf"],
    emits: "application/pdf",
  },

  async run(input, _params, ctx): Promise<ToolResult> {
    const selections: PageSelection[] = [];
    const notes: string[] = [];
    let inputBytes = 0;
    let recovered = false;

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const file = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, file.name);

      const doc = await load(file);
      recovered ||= doc.recovered;
      inputBytes += file.bytes.length;
      for (const page of doc.pages) selections.push({ doc, page });
    }

    const bytes = assemblePdf(selections);
    ctx.onProgress?.(1);

    if (recovered) notes.push(RECOVERED_NOTE);
    notes.push(INTERACTIVE_NOTE);

    return {
      files: [{ name: "merged.pdf", type: "application/pdf", bytes }],
      values: [
        { label: "Files joined", value: String(input.files.length) },
        { label: "Pages", value: String(selections.length) },
        { label: "Size", value: humanBytes(bytes.byteLength) },
      ],
      summary: `Merged ${input.files.length} files into one ${selections.length}-page PDF (${humanBytes(bytes.byteLength)}).`,
      notes: [...notes, sizeNote(inputBytes, bytes.byteLength)],
    };
  },
};

/* ---------------------------------------------------------------- pdf-split */

export const pdfSplit: Tool = {
  id: "pdf-split",
  name: "PDF Splitter",
  blurb: "Break a PDF into separate files, one per page or in fixed-size chunks.",
  category: "document",
  tags: ["batch", "privacy"],
  icon: "Scissors",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: ["application/pdf"] },
  params: [
    {
      kind: "select",
      id: "mode",
      label: "Split into",
      default: "each",
      options: [
        { value: "each", label: "One file per page" },
        { value: "chunks", label: "Fixed-size chunks" },
      ],
    },
    {
      kind: "number",
      id: "size",
      label: "Pages per file",
      min: 1,
      max: 1000,
      default: 10,
      visibleWhen: { param: "mode", equals: "chunks" },
    },
  ],
  agent: {
    verbs: ["split pdf", "separate pdf pages", "burst pdf", "break up pdf", "one page per file"],
    description:
      "Splits a single PDF into several files, either one per page or in chunks of a given number of pages.",
    asks: ["mode"],
    consumes: ["application/pdf"],
    emits: "application/pdf",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const file = input.files[0]!;
    const doc = await load(file);
    const mode = str(params, "mode");
    const size = mode === "chunks" ? Math.max(1, Math.round(num(params, "size"))) : 1;

    const groups: number[][] = [];
    for (let i = 0; i < doc.pages.length; i += size) {
      groups.push(
        Array.from({ length: Math.min(size, doc.pages.length - i) }, (_, k) => i + k),
      );
    }

    // Zero-padded so a shell or file manager sorts the output correctly. Twelve
    // files named 1..12 sort as 1, 10, 11, 12, 2 without it.
    const pad = String(groups.length).length;

    const files = groups.map((group, index) => {
      ctx.signal?.throwIfAborted();
      ctx.onProgress?.(index / groups.length);
      const bytes = assemblePdf(group.map((p) => ({ doc, page: doc.pages[p]! })));
      const label =
        size === 1
          ? `page-${String(group[0]! + 1).padStart(pad, "0")}`
          : `pages-${group[0]! + 1}-${group[group.length - 1]! + 1}`;
      return {
        name: suffixName(file.name, `-${label}`),
        type: "application/pdf",
        bytes,
      };
    });
    ctx.onProgress?.(1);

    const notes = [INTERACTIVE_NOTE];
    if (doc.recovered) notes.unshift(RECOVERED_NOTE);
    if (groups.length === 1) {
      notes.unshift(
        `This document has ${doc.pages.length} page${doc.pages.length === 1 ? "" : "s"}, ` +
          "so splitting it produced a single file.",
      );
    }

    return {
      files,
      values: [
        { label: "Pages in", value: String(doc.pages.length) },
        { label: "Files out", value: String(files.length) },
        {
          label: "Total size",
          value: humanBytes(files.reduce((a, f) => a + f.bytes.byteLength, 0)),
        },
      ],
      summary: `Split ${doc.pages.length} pages into ${files.length} file${files.length === 1 ? "" : "s"}.`,
      notes,
    };
  },
};

/* --------------------------------------------------------- pdf-select-pages */

export const pdfSelectPages: Tool = {
  id: "pdf-select-pages",
  name: "PDF Page Selector",
  blurb: "Keep only the pages you name, in the order you name them - so it reorders and reverses too.",
  category: "document",
  tags: ["privacy"],
  icon: "ListFilter",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: ["application/pdf"] },
  params: [
    {
      kind: "text",
      id: "pages",
      label: "Pages",
      default: "1-last",
      placeholder: "1-3,7,10-last",
      hint:
        "Numbers, ranges and commas. Order is kept as written, so 3,1,2 reorders " +
        "and last-1 reverses the document. 7- means page 7 to the end.",
    },
  ],
  agent: {
    verbs: [
      "extract pdf pages",
      "keep pdf pages",
      "select pdf pages",
      "pdf page range",
      "reorder pdf pages",
      "reverse pdf",
    ],
    description:
      "Writes a new PDF containing only the given pages, in the given order. Because the order is preserved, it also reorders or reverses a document.",
    asks: ["pages"],
    consumes: ["application/pdf"],
    emits: "application/pdf",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const file = input.files[0]!;
    const doc = await load(file);
    const wanted = parsePageSpec(str(params, "pages"), doc.pages.length);

    ctx.onProgress?.(0.5);
    const bytes = assemblePdf(wanted.map((p) => ({ doc, page: doc.pages[p]! })));
    ctx.onProgress?.(1);

    const notes = [INTERACTIVE_NOTE, sizeNote(file.bytes.length, bytes.byteLength)];
    if (doc.recovered) notes.unshift(RECOVERED_NOTE);

    return {
      files: [{ name: suffixName(file.name, "-pages"), type: "application/pdf", bytes }],
      values: [
        { label: "Kept", value: `${wanted.length} of ${doc.pages.length}` },
        { label: "Pages", value: describePages(wanted) },
        { label: "Size", value: humanBytes(bytes.byteLength) },
      ],
      summary: `Kept ${wanted.length} of ${doc.pages.length} pages (${describePages(wanted)}).`,
      notes,
    };
  },
};

/* --------------------------------------------------------- pdf-remove-pages */

export const pdfRemovePages: Tool = {
  id: "pdf-remove-pages",
  name: "PDF Page Remover",
  blurb: "Delete the pages you name and keep the rest, in their original order.",
  category: "document",
  tags: ["privacy"],
  icon: "FileMinus",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: ["application/pdf"] },
  params: [
    {
      kind: "text",
      id: "pages",
      label: "Pages to remove",
      default: "1",
      placeholder: "1,4-6,last",
      hint: "Numbers, ranges and commas. Everything not listed is kept, in document order.",
    },
  ],
  agent: {
    verbs: [
      "remove pdf pages",
      "delete pdf pages",
      "drop pdf pages",
      "remove page from pdf",
      "delete last page pdf",
    ],
    description:
      "Writes a new PDF with the given pages deleted, keeping every other page in its original order.",
    asks: ["pages"],
    consumes: ["application/pdf"],
    emits: "application/pdf",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const file = input.files[0]!;
    const doc = await load(file);
    const doomed = parsePageSpec(str(params, "pages"), doc.pages.length);
    const kept = invertPageSpec(doomed, doc.pages.length);

    if (kept.length === 0) {
      throw new Error(
        `That would remove all ${doc.pages.length} pages, and a PDF must have at least one. ` +
          "Select fewer pages.",
      );
    }

    ctx.onProgress?.(0.5);
    const bytes = assemblePdf(kept.map((p) => ({ doc, page: doc.pages[p]! })));
    ctx.onProgress?.(1);

    const notes = [INTERACTIVE_NOTE, sizeNote(file.bytes.length, bytes.byteLength)];
    if (doc.recovered) notes.unshift(RECOVERED_NOTE);

    return {
      files: [{ name: suffixName(file.name, "-trimmed"), type: "application/pdf", bytes }],
      values: [
        { label: "Removed", value: describePages([...new Set(doomed)].sort((a, b) => a - b)) },
        { label: "Remaining", value: `${kept.length} of ${doc.pages.length}` },
        { label: "Size", value: humanBytes(bytes.byteLength) },
      ],
      summary: `Removed ${new Set(doomed).size} page${new Set(doomed).size === 1 ? "" : "s"}, leaving ${kept.length}.`,
      notes,
    };
  },
};

/* --------------------------------------------------------------- pdf-rotate */

export const pdfRotate: Tool = {
  id: "pdf-rotate",
  name: "PDF Rotator",
  blurb: "Turn pages a quarter, half or three-quarter turn, all of them or just the ones you name.",
  category: "document",
  tags: ["privacy"],
  icon: "RotateCw",
  weight: "medium",
  surfaces: ["web", "desktop"],
  files: { min: 1, max: 1, accept: ["application/pdf"] },
  params: [
    {
      kind: "select",
      id: "angle",
      label: "Turn",
      default: "90",
      options: [
        { value: "90", label: "90 degrees clockwise" },
        { value: "180", label: "180 degrees" },
        { value: "270", label: "90 degrees anticlockwise" },
      ],
    },
    {
      kind: "text",
      id: "pages",
      label: "Pages",
      default: "all",
      placeholder: "all, or 1-3,7",
      hint: "Leave as all to turn every page. Pages not listed are written unchanged.",
    },
  ],
  agent: {
    verbs: ["rotate pdf", "turn pdf pages", "fix pdf orientation", "rotate pdf page", "landscape pdf"],
    description:
      "Rotates the display orientation of PDF pages by 90, 180 or 270 degrees. This sets the page's rotation attribute rather than re-drawing it, so nothing is re-encoded.",
    asks: ["angle"],
    consumes: ["application/pdf"],
    emits: "application/pdf",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    const file = input.files[0]!;
    const doc = await load(file);
    const turn = normaliseRotation(num(params, "angle"));
    const target = new Set(parsePageSpec(str(params, "pages"), doc.pages.length));

    if (turn === 0) {
      throw new Error("A turn of 0 degrees would change nothing. Choose 90, 180 or 270.");
    }

    const selections: PageSelection[] = doc.pages.map((page, i) => ({
      doc,
      page,
      // Added to whatever the page already carried, so a page that was already
      // sideways ends up where the user expects rather than back upright.
      rotate: target.has(i) ? normaliseRotation(page.rotate + turn) : page.rotate,
    }));

    ctx.onProgress?.(0.5);
    const bytes = assemblePdf(selections);
    ctx.onProgress?.(1);

    const notes = [
      "Rotation is recorded as the page's display orientation, which is how a " +
        "PDF expresses it. The page content is untouched, so this is exact and " +
        "reversible.",
      INTERACTIVE_NOTE,
    ];
    if (doc.recovered) notes.unshift(RECOVERED_NOTE);

    return {
      files: [{ name: suffixName(file.name, "-rotated"), type: "application/pdf", bytes }],
      values: [
        { label: "Turned", value: `${turn} degrees` },
        { label: "Pages affected", value: `${target.size} of ${doc.pages.length}` },
        { label: "Size", value: humanBytes(bytes.byteLength) },
      ],
      summary: `Turned ${target.size} page${target.size === 1 ? "" : "s"} by ${turn} degrees.`,
      notes,
    };
  },
};

/* ----------------------------------------------------------------- pdf-info */

/** Common page sizes in points, for naming a box rather than only measuring it. */
const KNOWN_SIZES: ReadonlyArray<{ name: string; w: number; h: number }> = [
  { name: "A3", w: 841.89, h: 1190.55 },
  { name: "A4", w: 595.28, h: 841.89 },
  { name: "A5", w: 419.53, h: 595.28 },
  { name: "US Letter", w: 612, h: 792 },
  { name: "US Legal", w: 612, h: 1008 },
  { name: "Tabloid", w: 792, h: 1224 },
];

function describeSize(w: number, h: number): string {
  const mm = (pt: number) => Math.round((pt / 72) * 25.4);
  for (const s of KNOWN_SIZES) {
    // Two points of tolerance: writers round page boxes differently and an A4
    // that measures 595.276 should still read as A4.
    const match =
      (Math.abs(w - s.w) < 2 && Math.abs(h - s.h) < 2) ||
      (Math.abs(w - s.h) < 2 && Math.abs(h - s.w) < 2);
    if (match) {
      const orientation = w > h ? " landscape" : "";
      return `${s.name}${orientation}`;
    }
  }
  return `${mm(w)} x ${mm(h)} mm`;
}

export const pdfInfo: Tool = {
  id: "pdf-info",
  name: "PDF Inspector",
  blurb: "Report a PDF's page count, page sizes, rotation and version without opening a reader.",
  category: "document",
  tags: ["inspect", "privacy"],
  icon: "FileSearch",
  weight: "light",
  surfaces: ["web", "desktop"],
  files: PDF_ONLY,
  params: [],
  agent: {
    verbs: ["pdf info", "inspect pdf", "pdf page count", "how many pages", "pdf page size"],
    description:
      "Reports the structure of one or more PDFs: page count, page dimensions, rotation, PDF version and whether the cross-reference table is intact. Produces no output file.",
    consumes: ["application/pdf"],
  },

  async run(input, _params, ctx): Promise<ToolResult> {
    const values: Array<{ label: string; value: string; detail?: string }> = [];
    const notes: string[] = [];
    let totalPages = 0;

    for (let i = 0; i < input.files.length; i++) {
      ctx.signal?.throwIfAborted();
      const file = input.files[i]!;
      ctx.onProgress?.(i / input.files.length, file.name);

      const doc = await load(file);
      totalPages += doc.pages.length;

      // Group consecutive pages that share a size, so a 400-page report reads
      // as one line rather than four hundred.
      const runs: string[] = [];
      let runStart = 0;
      const key = (n: number) => {
        const p = doc.pages[n]!;
        return `${describeSize(p.width, p.height)}|${p.rotate}`;
      };
      for (let n = 1; n <= doc.pages.length; n++) {
        if (n < doc.pages.length && key(n) === key(runStart)) continue;
        const p = doc.pages[runStart]!;
        const span = runStart === n - 1 ? `Page ${n}` : `Pages ${runStart + 1}-${n}`;
        const rot = p.rotate === 0 ? "" : `, rotated ${p.rotate} degrees`;
        runs.push(`${span}: ${describeSize(p.width, p.height)}${rot}`);
        runStart = n;
      }

      values.push({
        label: input.files.length === 1 ? "Pages" : file.name,
        value: `${doc.pages.length} page${doc.pages.length === 1 ? "" : "s"}`,
        detail: [
          `PDF version ${doc.version}`,
          `File size ${humanBytes(file.bytes.length)}`,
          ...runs,
        ].join("\n"),
      });

      if (doc.recovered) {
        notes.push(
          `${file.name}: the cross-reference table was unreadable and the objects ` +
            "were located by scanning, so this file is damaged even though it opens.",
        );
      }
    }
    ctx.onProgress?.(1);

    return {
      files: [],
      values,
      summary:
        input.files.length === 1
          ? `${totalPages} page${totalPages === 1 ? "" : "s"}.`
          : `Inspected ${input.files.length} files, ${totalPages} pages in total.`,
      notes: notes.length > 0 ? notes : undefined,
    };
  },
};

export const pdfTools: Tool[] = [
  pdfMerge,
  pdfSplit,
  pdfSelectPages,
  pdfRemovePages,
  pdfRotate,
  pdfInfo,
];
