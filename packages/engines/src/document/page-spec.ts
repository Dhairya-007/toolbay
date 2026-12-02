/**
 * Parses a page selection like `1-3,7,12-9` into page indices.
 *
 * Written as a shared module because three tools take the same input, and a
 * selection syntax that differs between them by a comma would be worse than
 * either one alone.
 *
 * Two deliberate properties:
 *
 * Order is preserved as written, so `3,1,2` reorders and `12-9` counts
 * backwards. That makes reversing a document a selection rather than a
 * separate tool.
 *
 * Duplicates are kept, so `1,1,2` writes page one twice. It is a reasonable
 * thing to want and refusing it would buy nothing.
 */

/** Human page numbers are 1-based; everything downstream is 0-based. */
export function parsePageSpec(spec: string, pageCount: number): number[] {
  if (pageCount <= 0) throw new Error("This document has no pages to select from.");

  const text = spec.trim();
  if (text === "" || text.toLowerCase() === "all") {
    return Array.from({ length: pageCount }, (_, i) => i);
  }

  const out: number[] = [];

  for (const rawPart of text.split(",")) {
    const part = rawPart.trim();
    if (part === "") continue;

    const range = /^(\d+|last)\s*-\s*(\d+|last)?$/i.exec(part);
    if (range) {
      const from = pageNumber(range[1]!, pageCount, part);
      // `7-` means "from seven to the end", which is the common case for
      // dropping a trailing section without counting the pages first.
      const to = range[2] === undefined ? pageCount : pageNumber(range[2], pageCount, part);
      const step = from <= to ? 1 : -1;
      for (let n = from; step > 0 ? n <= to : n >= to; n += step) out.push(n - 1);
      continue;
    }

    const single = /^(\d+|last)$/i.exec(part);
    if (single) {
      out.push(pageNumber(single[1]!, pageCount, part) - 1);
      continue;
    }

    throw new Error(
      `"${part}" is not a page selection. Use numbers, ranges and commas - ` +
        `for example 1-3,7,10-last. The document has ${pageCount} page${pageCount === 1 ? "" : "s"}.`,
    );
  }

  if (out.length === 0) {
    throw new Error("That selection matched no pages.");
  }
  return out;
}

function pageNumber(token: string, pageCount: number, part: string): number {
  if (token.toLowerCase() === "last") return pageCount;

  const n = Number.parseInt(token, 10);
  if (!Number.isFinite(n) || n < 1) {
    throw new Error(`Page numbers start at 1, so "${part}" is not valid.`);
  }
  if (n > pageCount) {
    throw new Error(
      `This document has ${pageCount} page${pageCount === 1 ? "" : "s"}, ` +
        `so "${part}" refers to a page that is not there.`,
    );
  }
  return n;
}

/** The pages a selection leaves behind, in document order. */
export function invertPageSpec(selected: readonly number[], pageCount: number): number[] {
  const drop = new Set(selected);
  const kept: number[] = [];
  for (let i = 0; i < pageCount; i++) if (!drop.has(i)) kept.push(i);
  return kept;
}

/** `1-3, 7` from `[0,1,2,6]`, for describing what happened. */
export function describePages(indices: readonly number[]): string {
  if (indices.length === 0) return "none";

  const parts: string[] = [];
  let start = indices[0]!;
  let prev = start;

  const flushRun = () => {
    parts.push(start === prev ? `${start + 1}` : `${start + 1}-${prev + 1}`);
  };

  // Stops at the last element and flushes afterwards. Reading one past the end
  // for an `undefined` sentinel worked, but an index loop that runs to
  // `<= length` reads as a bug whether or not it is one - and CodeQL agreed.
  for (let i = 1; i < indices.length; i++) {
    const cur = indices[i]!;
    // A run only continues while each page is exactly one past the last, so an
    // out-of-order selection is reported as written rather than collapsed.
    if (cur === prev + 1) {
      prev = cur;
      continue;
    }
    flushRun();
    start = cur;
    prev = cur;
  }
  flushRun();

  return parts.join(", ");
}
