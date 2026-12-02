/**
 * A minimal PDF writer, for turning images into a document.
 *
 * Writing a PDF is far easier than reading one: the format is a list of
 * objects and a cross-reference table of their byte offsets. JPEG data can be
 * embedded verbatim with the DCTDecode filter, so no re-encoding is needed and
 * no compression library is involved.
 *
 * This module only writes. Reading an existing PDF - which merging, splitting,
 * reordering and rotating all need - lives in pdf-lex.ts, pdf-read.ts and
 * pdf-write.ts, because locating objects through a cross-reference table is a
 * different problem from emitting them.
 */

export interface PdfImage {
  /** JPEG bytes. PNG must be converted to JPEG before it gets here. */
  jpeg: Uint8Array;
  width: number;
  height: number;
}

export type PageSize = "fit" | "a4" | "letter";

const SIZES: Record<string, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

export function imagesToPdf(images: PdfImage[], pageSize: PageSize, margin = 0): Uint8Array {
  if (images.length === 0) throw new Error("No images to place in the document.");

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;

  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === "string" ? enc.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };

  // Object 1 is the catalogue, 2 the page tree; each image then takes three
  // objects (page, content stream, image XObject).
  const objectCount = 2 + images.length * 3;
  const startObject = (n: number) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
  };

  push("%PDF-1.4\n");
  // A comment of high bytes marks the file as binary for transfer tools.
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  startObject(1);
  push("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  const pageIds = images.map((_, i) => 3 + i * 3);
  startObject(2);
  push(`<< /Type /Pages /Count ${images.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>\nendobj\n`);

  images.forEach((img, i) => {
    const pageId = 3 + i * 3;
    const contentId = pageId + 1;
    const imageId = pageId + 2;

    let pw: number;
    let ph: number;
    let dw: number;
    let dh: number;
    let ox: number;
    let oy: number;

    if (pageSize === "fit") {
      // One page exactly the size of the image: no letterboxing, no choices.
      pw = img.width;
      ph = img.height;
      dw = img.width;
      dh = img.height;
      ox = 0;
      oy = 0;
    } else {
      [pw, ph] = SIZES[pageSize]!;
      const availW = pw - margin * 2;
      const availH = ph - margin * 2;
      const scale = Math.min(availW / img.width, availH / img.height);
      dw = img.width * scale;
      dh = img.height * scale;
      ox = (pw - dw) / 2;
      oy = (ph - dh) / 2;
    }

    startObject(pageId);
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw.toFixed(2)} ${ph.toFixed(2)}] ` +
        `/Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );

    // PDF places an image by scaling a 1x1 unit square, so the transform
    // matrix carries both the size and the position.
    const content = `q\n${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${ox.toFixed(2)} ${oy.toFixed(2)} cm\n/Im0 Do\nQ\n`;
    startObject(contentId);
    push(`<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`);

    startObject(imageId);
    push(
      `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpeg.length} >>\nstream\n`,
    );
    push(img.jpeg);
    push("\nendstream\nendobj\n");
  });

  const xrefOffset = length;
  push(`xref\n0 ${objectCount + 1}\n`);
  push("0000000000 65535 f \n");
  for (let n = 1; n <= objectCount; n++) {
    push(`${String(offsets[n] ?? 0).padStart(10, "0")} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${objectCount + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
