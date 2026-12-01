/**
 * Timestamp conversion.
 *
 * The thing every other converter gets wrong is units: a bare number can be
 * seconds, milliseconds, microseconds or nanoseconds, and guessing wrong is
 * off by three orders of magnitude. Magnitude tells you which, and this says
 * which one it chose rather than silently picking.
 */

export type TimeUnit = "seconds" | "milliseconds" | "microseconds" | "nanoseconds";

export function detectUnit(value: number): TimeUnit {
  const abs = Math.abs(value);
  // Boundaries sit between plausible modern dates in each unit.
  if (abs >= 1e17) return "nanoseconds";
  if (abs >= 1e14) return "microseconds";
  if (abs >= 1e11) return "milliseconds";
  return "seconds";
}

const TO_MS: Record<TimeUnit, number> = {
  seconds: 1000,
  milliseconds: 1,
  microseconds: 1 / 1000,
  nanoseconds: 1 / 1e6,
};

export interface TimeResult {
  unit: TimeUnit;
  iso: string;
  utc: string;
  local: string;
  relative: string;
  epochSeconds: number;
  epochMillis: number;
  dayOfWeek: string;
  timeZone: string;
}

export function fromEpoch(value: number, unit?: TimeUnit): TimeResult {
  const chosen = unit ?? detectUnit(value);
  const ms = value * TO_MS[chosen];
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`${value} interpreted as ${chosen} is not a date the calendar can represent.`);
  }
  return describe(d, chosen);
}

export function fromText(input: string): TimeResult {
  const s = input.trim();
  if (!s) throw new Error("Enter a timestamp or a date.");

  if (/^-?\d+(\.\d+)?$/.test(s)) return fromEpoch(Number(s));

  const d = new Date(s);
  if (Number.isNaN(d.getTime())) {
    throw new Error(
      `"${input}" is not a date I can read. Try an epoch number, or an ISO string like 2026-03-14T18:22:00Z.`,
    );
  }
  return describe(d, "milliseconds");
}

function describe(d: Date, unit: TimeUnit): TimeResult {
  const now = Date.now();
  const delta = d.getTime() - now;
  const abs = Math.abs(delta);

  const units: Array<[number, Intl.RelativeTimeFormatUnit]> = [
    [1000, "second"], [60, "minute"], [60, "hour"], [24, "day"], [30, "month"], [12, "year"],
  ];
  let v = abs;
  let label: Intl.RelativeTimeFormatUnit = "second";
  for (const [div, next] of units) {
    if (v < div) break;
    v /= div;
    label = next;
  }
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const relative = rtf.format(Math.round(v) * (delta < 0 ? -1 : 1), label);

  return {
    unit,
    iso: d.toISOString(),
    utc: d.toUTCString(),
    local: d.toLocaleString("en-GB", { dateStyle: "full", timeStyle: "long" }),
    relative,
    epochSeconds: Math.floor(d.getTime() / 1000),
    epochMillis: d.getTime(),
    dayOfWeek: d.toLocaleDateString("en-GB", { weekday: "long" }),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}
