import { paramVisible, type Param, type ParamValues } from "@toolbay/toolkit";

/** Renders a tool's declared params. One switch, every tool. */
export function ParamControls({
  params,
  values,
  onChange,
  disabled,
}: {
  params: Param[];
  values: ParamValues;
  onChange: (next: ParamValues) => void;
  disabled?: boolean;
}) {
  const visible = params.filter((p) => paramVisible(p, values));
  if (visible.length === 0) {
    return <p className="text-sm text-ink-400">This tool has no options - it does one thing.</p>;
  }

  const set = (id: string, value: string | number | boolean) => onChange({ ...values, [id]: value });

  return (
    <div className="space-y-5">
      {visible.map((p) => (
        <div key={p.id}>
          {p.kind === "toggle" ? (
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={values[p.id] === true}
                disabled={disabled}
                onChange={(e) => set(p.id, e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-600 bg-ink-800 accent-accent-500"
              />
              <span>
                <span className="text-sm font-medium">{p.label}</span>
                {p.hint && <span className="mt-0.5 block text-xs leading-relaxed text-ink-400">{p.hint}</span>}
              </span>
            </label>
          ) : (
            <>
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <label htmlFor={`p-${p.id}`} className="text-sm font-medium">
                  {p.label}
                </label>
                {p.kind === "number" && (
                  <span className="font-mono text-xs text-accent-400">
                    {String(values[p.id] ?? p.default)}
                    {p.unit ? ` ${p.unit}` : ""}
                  </span>
                )}
              </div>

              {p.kind === "number" && (
                <div className="flex items-center gap-3">
                  <input
                    id={`p-${p.id}`}
                    type="range"
                    min={p.min}
                    max={p.max}
                    step={p.step ?? 1}
                    disabled={disabled}
                    value={Number(values[p.id] ?? p.default)}
                    onChange={(e) => set(p.id, Number(e.target.value))}
                    className="flex-1"
                  />
                  <input
                    type="number"
                    min={p.min}
                    max={p.max}
                    step={p.step ?? 1}
                    disabled={disabled}
                    value={Number(values[p.id] ?? p.default)}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (Number.isFinite(n)) set(p.id, Math.min(p.max, Math.max(p.min, n)));
                    }}
                    className="w-20 rounded-lg border border-ink-700 bg-ink-850 px-2 py-1 text-right font-mono text-sm"
                    aria-label={`${p.label} exact value`}
                  />
                </div>
              )}

              {p.kind === "select" && (
                <select
                  id={`p-${p.id}`}
                  disabled={disabled}
                  value={String(values[p.id] ?? p.default)}
                  onChange={(e) => set(p.id, e.target.value)}
                  className="w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm"
                >
                  {p.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              )}

              {p.kind === "text" &&
                (p.multiline ? (
                  <textarea
                    id={`p-${p.id}`}
                    rows={4}
                    disabled={disabled}
                    placeholder={p.placeholder}
                    value={String(values[p.id] ?? p.default)}
                    onChange={(e) => set(p.id, e.target.value)}
                    className="w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 font-mono text-sm"
                  />
                ) : (
                  <input
                    id={`p-${p.id}`}
                    type="text"
                    disabled={disabled}
                    placeholder={p.placeholder}
                    value={String(values[p.id] ?? p.default)}
                    onChange={(e) => set(p.id, e.target.value)}
                    className="w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm"
                  />
                ))}

              {p.hint && (
                <p className="mt-1.5 text-xs leading-relaxed text-ink-400">{p.hint}</p>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  );
}
