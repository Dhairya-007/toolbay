import { Download, Package, Info, CheckCircle2 } from "lucide-react";
import type { ToolResult } from "@toolbay/toolkit";
import { humanBytes, objectUrl, saveFile, saveZip } from "../lib/files.ts";

export function ResultPanel({ result }: { result: ToolResult }) {
  const images = result.files.filter((f) => f.type.startsWith("image/"));
  const showGallery = images.length > 0 && images.length <= 24;

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-2.5 rounded-xl border border-accent-600/30 bg-accent-600/5 p-4">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-accent-400" aria-hidden />
        <p className="text-sm leading-relaxed text-ink-100">{result.summary}</p>
      </div>

      {result.values.length > 0 && (
        <dl className="grid gap-3 sm:grid-cols-2">
          {result.values.map((v, i) => (
            <div key={`${v.label}-${i}`} className="rounded-xl border border-ink-800 bg-ink-850 p-3.5">
              <dt className="text-xs uppercase tracking-wide text-ink-400">{v.label}</dt>
              <dd className="mt-1 break-words font-mono text-sm text-ink-100">{v.value}</dd>
              {v.detail && (
                <pre className="mt-2.5 max-h-56 overflow-auto rounded-lg bg-ink-950 p-3 font-mono text-xs leading-relaxed text-ink-200">
                  {v.detail}
                </pre>
              )}
            </div>
          ))}
        </dl>
      )}

      {showGallery && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {images.map((f, i) => (
            <li key={`${f.name}-${i}`} className="overflow-hidden rounded-xl border border-ink-800 bg-ink-850">
              <img
                src={objectUrl(f)}
                alt={f.name}
                loading="lazy"
                className="aspect-square w-full bg-ink-950 object-contain"
              />
              <div className="p-2.5">
                <p className="truncate text-xs font-medium" title={f.name}>
                  {f.name}
                </p>
                <p className="mt-0.5 font-mono text-[0.7rem] text-ink-400">{humanBytes(f.bytes.byteLength)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {result.files.length > 0 && (
        <div>
          <div className="flex flex-wrap gap-2">
            {result.files.length > 1 && (
              <button
                type="button"
                onClick={() => saveZip(result.files)}
                className="inline-flex items-center gap-2 rounded-lg bg-accent-500 px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-accent-400"
              >
                <Package className="h-4 w-4" aria-hidden />
                Download all {result.files.length} as ZIP
              </button>
            )}
            {result.files.slice(0, 12).map((f, i) => (
              <button
                key={`${f.name}-${i}`}
                type="button"
                onClick={() => saveFile(f)}
                className="inline-flex items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-sm hover:border-ink-600 hover:bg-ink-850"
              >
                <Download className="h-4 w-4" aria-hidden />
                <span className="max-w-[16rem] truncate">{f.name}</span>
                <span className="font-mono text-xs text-ink-400">{humanBytes(f.bytes.byteLength)}</span>
              </button>
            ))}
          </div>
          {result.files.length > 12 && (
            <p className="mt-2 text-xs text-ink-400">
              Showing 12 of {result.files.length} files individually. Use the ZIP for all of them.
            </p>
          )}
        </div>
      )}

      {result.notes && result.notes.length > 0 && (
        <ul className="space-y-2">
          {result.notes.map((n, i) => (
            <li key={i} className="flex gap-2.5 rounded-lg border border-ink-800 bg-ink-850/60 p-3 text-xs leading-relaxed text-ink-300">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" aria-hidden />
              {n}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
