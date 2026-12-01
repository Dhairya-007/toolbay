import type { ToolResult } from "@toolbay/toolkit";
import { humanBytes, objectUrl, saveFile, saveZip } from "../lib/files.ts";

export function ResultPanel({ result }: { result: ToolResult }) {
  const images = result.files.filter((f) => f.type.startsWith("image/"));
  const showGallery = images.length > 0 && images.length <= 24;

  return (
    <div>
      <div className="rule-b-strong pb-3">
        <p className="t-label">Result</p>
      </div>
      <p className="mt-5 text-[1.0625rem]">{result.summary}</p>

      {/* Values as a definition table. The numbers are the substance of most of
          these tools, so they get a real table rather than a grid of boxes. */}
      {result.values.length > 0 && (
        <dl className="mt-8">
          {result.values.map((v, i) => (
            <div
              key={`${v.label}-${i}`}
              className="rule-b grid gap-x-8 gap-y-1 py-3 first:border-t first:border-rule sm:grid-cols-[minmax(0,16rem)_1fr]"
            >
              <dt className="t-data text-ink-muted">{v.label}</dt>
              <dd className="t-data break-words text-ink">
                {v.value}
                {v.detail && (
                  <pre className="mt-3 max-h-64 overflow-auto bg-paper-sunk p-4 leading-relaxed">
                    {v.detail}
                  </pre>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {showGallery && (
        <ul className="mt-8 grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
          {images.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <img
                src={objectUrl(f)}
                alt={f.name}
                loading="lazy"
                className="aspect-square w-full bg-paper-sunk object-contain outline outline-1 outline-rule"
              />
              <p className="mt-2 truncate text-[0.8125rem]" title={f.name}>
                {f.name}
              </p>
              <p className="t-data text-ink-faint">{humanBytes(f.bytes.byteLength)}</p>
            </li>
          ))}
        </ul>
      )}

      {result.files.length > 0 && (
        <div className="mt-8 flex flex-wrap gap-3">
          {result.files.length > 1 && (
            <button type="button" onClick={() => saveZip(result.files)} className="btn btn-primary">
              Download all {result.files.length} as ZIP
            </button>
          )}
          {result.files.slice(0, 10).map((f, i) => (
            <button
              key={`${f.name}-${i}`}
              type="button"
              onClick={() => saveFile(f)}
              className="btn btn-ghost"
            >
              <span className="max-w-[15rem] truncate">{f.name}</span>
              <span className="t-data text-ink-faint">{humanBytes(f.bytes.byteLength)}</span>
            </button>
          ))}
          {result.files.length > 10 && (
            <p className="t-data self-center text-ink-faint">
              + {result.files.length - 10} more in the ZIP
            </p>
          )}
        </div>
      )}

      {result.notes && result.notes.length > 0 && (
        <ul className="mt-8 space-y-3">
          {result.notes.map((n, i) => (
            <li key={i} className="border-l-2 border-rule pl-4 text-[0.875rem] leading-relaxed text-ink-muted">
              {n}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
