import { useCallback, useId, useRef, useState } from "react";
import { UploadCloud, X, FileWarning } from "lucide-react";
import type { InputFile, Tool } from "@toolbay/toolkit";
import { humanBytes, toInputFiles } from "../lib/files.ts";

/**
 * The file input.
 *
 * Note the wording throughout: "choose", never "upload". The word upload is
 * the thing we are differentiating against, so using it in our own UI - even
 * loosely, as most sites do - would undercut the whole claim.
 */
export function FileDrop({
  tool,
  files,
  onChange,
}: {
  tool: Tool;
  files: InputFile[];
  onChange: (files: InputFile[]) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const [rejected, setRejected] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const accept = tool.files?.accept ?? [];
  const max = tool.files?.max ?? 1;

  const take = useCallback(
    async (list: FileList | File[]) => {
      const incoming = await toInputFiles(list);
      const bad: string[] = [];
      const good = incoming.filter((f) => {
        if (accept.length === 0) return true;
        const ok = accept.some((a) => f.type === a || (a.endsWith("/") && f.type.startsWith(a)));
        if (!ok) bad.push(`${f.name} (${f.type || "unrecognised type"})`);
        return ok;
      });
      setRejected(bad);
      const combined = max === 1 ? good.slice(0, 1) : [...files, ...good].slice(0, max);
      onChange(combined);
    },
    [accept, files, max, onChange],
  );

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void take(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        role="button"
        tabIndex={0}
        aria-describedby={id}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
          dragging ? "border-accent-500 bg-accent-500/5" : "border-ink-700 bg-ink-850/40 hover:border-ink-600"
        }`}
      >
        <UploadCloud className="mx-auto h-9 w-9 text-ink-400" aria-hidden />
        <p className="mt-3 font-medium">
          Drop {max === 1 ? "a file" : "files"} here, or click to choose
        </p>
        <p id={id} className="mt-1.5 text-sm text-ink-400">
          Processed on this device. Nothing is sent anywhere.
          {max > 1 && ` Up to ${max} files.`}
        </p>
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          multiple={max > 1}
          accept={accept.join(",")}
          onChange={(e) => {
            if (e.target.files) void take(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {rejected.length > 0 && (
        <div className="mt-3 flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-200">
          <FileWarning className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">This tool cannot read {rejected.length === 1 ? "one file" : `${rejected.length} files`}:</p>
            <ul className="mt-1 list-inside list-disc text-amber-200/80">
              {rejected.slice(0, 3).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {files.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {files.map((f, i) => (
            <li
              key={`${f.name}-${i}`}
              className="flex items-center gap-3 rounded-lg border border-ink-800 bg-ink-850 px-3 py-2 text-sm"
            >
              <span className="truncate font-medium">{f.name}</span>
              <span className="ml-auto shrink-0 font-mono text-xs text-ink-400">{humanBytes(f.bytes.byteLength)}</span>
              <button
                type="button"
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="shrink-0 rounded p-1 text-ink-400 hover:bg-ink-800 hover:text-ink-100"
                aria-label={`Remove ${f.name}`}
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
