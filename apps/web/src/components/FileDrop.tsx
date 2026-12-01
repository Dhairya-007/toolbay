import { useCallback, useId, useRef, useState } from "react";
import type { InputFile, Tool } from "@toolbay/toolkit";
import { humanBytes, toInputFiles } from "../lib/files.ts";

/**
 * The file input.
 *
 * Note the wording: "choose", never "upload". Upload is the thing this product
 * exists to avoid, so using the word loosely in our own interface - as every
 * other tool site does - would quietly undercut the claim.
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
      onChange(max === 1 ? good.slice(0, 1) : [...files, ...good].slice(0, max));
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
        className={`cursor-pointer px-8 py-16 text-center transition-colors ${
          dragging
            ? "bg-accent-sunk outline outline-1 outline-accent"
            : "bg-paper-sunk outline outline-1 outline-rule hover:outline-ink-faint"
        }`}
      >
        <p className="t-head">Drop {max === 1 ? "a file" : "files"} here</p>
        <p id={id} className="mx-auto measure mt-2 text-[0.9375rem] text-ink-muted">
          Or click to choose. Processed on this device &mdash; nothing is sent anywhere.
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
        <div className="mt-4 border-l-2 border-accent bg-accent-sunk px-4 py-3">
          <p className="text-[0.9375rem] font-medium">
            This tool cannot read {rejected.length === 1 ? "one file" : `${rejected.length} files`}
          </p>
          <ul className="t-data mt-1.5 space-y-0.5 text-ink-muted">
            {rejected.slice(0, 3).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      {files.length > 0 && (
        <ul className="mt-6">
          {files.map((f, i) => (
            <li
              key={`${f.name}-${i}`}
              className="rule-b flex items-baseline gap-4 py-2.5 first:border-t first:border-rule"
            >
              <span className="truncate text-[0.9375rem]">{f.name}</span>
              <span className="t-data ml-auto shrink-0 text-ink-faint">
                {humanBytes(f.bytes.byteLength)}
              </span>
              <button
                type="button"
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="t-data shrink-0 text-ink-faint transition-colors hover:text-accent"
                aria-label={`Remove ${f.name}`}
              >
                remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
