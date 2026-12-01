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
    return <p className="text-[0.9375rem] text-ink-muted">No options &mdash; this tool does one thing.</p>;
  }

  const set = (id: string, value: string | number | boolean) => onChange({ ...values, [id]: value });

  return (
    <div>
      {visible.map((p) => (
        <div key={p.id} className="rule-b py-5 first:border-t first:border-rule">
          {p.kind === "toggle" ? (
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={values[p.id] === true}
                disabled={disabled}
                onChange={(e) => set(p.id, e.target.checked)}
                className="mt-1 h-[0.875rem] w-[0.875rem] shrink-0"
              />
              <span>
                <span className="text-[0.9375rem] font-medium">{p.label}</span>
                {p.hint && <span className="mt-1 block text-[0.8125rem] leading-relaxed text-ink-muted">{p.hint}</span>}
              </span>
            </label>
          ) : (
            <>
              <div className="mb-2.5 flex items-baseline justify-between gap-3">
                <label htmlFor={`p-${p.id}`} className="text-[0.9375rem] font-medium">
                  {p.label}
                </label>
                {p.kind === "number" && (
                  <span className="t-data text-accent">
                    {String(values[p.id] ?? p.default)}
                    {p.unit ? ` ${p.unit}` : ""}
                  </span>
                )}
              </div>

              {p.kind === "number" && (
                <div className="flex items-center gap-4">
                  <input
                    id={`p-${p.id}`}
                    type="range"
                    min={p.min}
                    max={p.max}
                    step={p.step ?? 1}
                    disabled={disabled}
                    value={Number(values[p.id] ?? p.default)}
                    onChange={(e) => set(p.id, Number(e.target.value))}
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
                    className="field t-data w-[4.5rem] shrink-0 text-right"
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
                  className="field"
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
                    className="field t-data"
                  />
                ) : (
                  <input
                    id={`p-${p.id}`}
                    type="text"
                    disabled={disabled}
                    placeholder={p.placeholder}
                    value={String(values[p.id] ?? p.default)}
                    onChange={(e) => set(p.id, e.target.value)}
                    className="field"
                  />
                ))}

              {p.hint && <p className="mt-2 text-[0.8125rem] leading-relaxed text-ink-muted">{p.hint}</p>}
            </>
          )}
        </div>
      ))}
    </div>
  );
}
