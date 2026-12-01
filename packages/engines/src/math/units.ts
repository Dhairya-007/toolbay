/**
 * Unit conversion by reduction to an SI base, so every pair within a dimension
 * is reachable without an N^2 table.
 *
 * Temperature is handled separately because it is affine, not linear: a factor
 * alone cannot express the zero-point offset between Celsius and Kelvin.
 */

export interface Unit {
  id: string;
  label: string;
  /** Multiply by this to reach the dimension's base unit. */
  factor: number;
  aliases?: string[];
}

export interface Dimension {
  id: string;
  label: string;
  base: string;
  units: Unit[];
}

export const DIMENSIONS: Dimension[] = [
  {
    id: "length",
    label: "Length",
    base: "m",
    units: [
      { id: "nm", label: "Nanometre", factor: 1e-9 },
      { id: "um", label: "Micrometre", factor: 1e-6, aliases: ["micron"] },
      { id: "mm", label: "Millimetre", factor: 1e-3 },
      { id: "cm", label: "Centimetre", factor: 1e-2 },
      { id: "m", label: "Metre", factor: 1, aliases: ["meter"] },
      { id: "km", label: "Kilometre", factor: 1e3 },
      { id: "in", label: "Inch", factor: 0.0254, aliases: ["inch", "inches"] },
      { id: "ft", label: "Foot", factor: 0.3048, aliases: ["foot", "feet"] },
      { id: "yd", label: "Yard", factor: 0.9144 },
      { id: "mi", label: "Mile", factor: 1609.344, aliases: ["mile", "miles"] },
      { id: "nmi", label: "Nautical mile", factor: 1852 },
      { id: "ly", label: "Light year", factor: 9.4607304725808e15 },
    ],
  },
  {
    id: "mass",
    label: "Mass",
    base: "kg",
    units: [
      { id: "mg", label: "Milligram", factor: 1e-6 },
      { id: "g", label: "Gram", factor: 1e-3, aliases: ["gram", "grams"] },
      { id: "kg", label: "Kilogram", factor: 1, aliases: ["kilo", "kilos"] },
      { id: "t", label: "Tonne", factor: 1000, aliases: ["tonne", "metric ton"] },
      { id: "oz", label: "Ounce", factor: 0.028349523125 },
      { id: "lb", label: "Pound", factor: 0.45359237, aliases: ["pound", "pounds", "lbs"] },
      { id: "st", label: "Stone", factor: 6.35029318 },
      { id: "ton_us", label: "US ton", factor: 907.18474 },
    ],
  },
  {
    id: "data",
    label: "Data",
    base: "B",
    units: [
      { id: "b", label: "Bit", factor: 1 / 8 },
      { id: "B", label: "Byte", factor: 1 },
      { id: "KB", label: "Kilobyte (1000)", factor: 1e3 },
      { id: "KiB", label: "Kibibyte (1024)", factor: 1024 },
      { id: "MB", label: "Megabyte (1000^2)", factor: 1e6 },
      { id: "MiB", label: "Mebibyte (1024^2)", factor: 1024 ** 2 },
      { id: "GB", label: "Gigabyte (1000^3)", factor: 1e9 },
      { id: "GiB", label: "Gibibyte (1024^3)", factor: 1024 ** 3 },
      { id: "TB", label: "Terabyte (1000^4)", factor: 1e12 },
      { id: "TiB", label: "Tebibyte (1024^4)", factor: 1024 ** 4 },
    ],
  },
  {
    id: "time",
    label: "Time",
    base: "s",
    units: [
      { id: "ms", label: "Millisecond", factor: 1e-3 },
      { id: "s", label: "Second", factor: 1, aliases: ["sec", "seconds"] },
      { id: "min", label: "Minute", factor: 60, aliases: ["minute", "minutes"] },
      { id: "h", label: "Hour", factor: 3600, aliases: ["hr", "hour", "hours"] },
      { id: "d", label: "Day", factor: 86400, aliases: ["day", "days"] },
      { id: "wk", label: "Week", factor: 604800 },
      { id: "yr", label: "Year (365 d)", factor: 31536000 },
    ],
  },
  {
    id: "speed",
    label: "Speed",
    base: "m/s",
    units: [
      { id: "m/s", label: "Metres per second", factor: 1 },
      { id: "km/h", label: "Kilometres per hour", factor: 1 / 3.6, aliases: ["kph", "kmh"] },
      { id: "mph", label: "Miles per hour", factor: 0.44704 },
      { id: "kn", label: "Knot", factor: 0.514444, aliases: ["knot", "knots"] },
      { id: "ft/s", label: "Feet per second", factor: 0.3048 },
    ],
  },
  {
    id: "area",
    label: "Area",
    base: "m2",
    units: [
      { id: "mm2", label: "Square millimetre", factor: 1e-6 },
      { id: "cm2", label: "Square centimetre", factor: 1e-4 },
      { id: "m2", label: "Square metre", factor: 1 },
      { id: "ha", label: "Hectare", factor: 1e4 },
      { id: "km2", label: "Square kilometre", factor: 1e6 },
      { id: "in2", label: "Square inch", factor: 0.00064516 },
      { id: "ft2", label: "Square foot", factor: 0.09290304 },
      { id: "ac", label: "Acre", factor: 4046.8564224, aliases: ["acre", "acres"] },
      { id: "mi2", label: "Square mile", factor: 2589988.110336 },
    ],
  },
  {
    id: "volume",
    label: "Volume",
    base: "L",
    units: [
      { id: "mL", label: "Millilitre", factor: 1e-3 },
      { id: "L", label: "Litre", factor: 1, aliases: ["liter", "litre"] },
      { id: "m3", label: "Cubic metre", factor: 1000 },
      { id: "tsp", label: "Teaspoon (US)", factor: 0.00492892159375 },
      { id: "tbsp", label: "Tablespoon (US)", factor: 0.01478676478125 },
      { id: "cup", label: "Cup (US)", factor: 0.2365882365 },
      { id: "pt", label: "Pint (US)", factor: 0.473176473 },
      { id: "qt", label: "Quart (US)", factor: 0.946352946 },
      { id: "gal", label: "Gallon (US)", factor: 3.785411784, aliases: ["gallon", "gallons"] },
      { id: "gal_uk", label: "Gallon (imperial)", factor: 4.54609 },
    ],
  },
  {
    id: "temperature",
    label: "Temperature",
    base: "K",
    units: [
      { id: "C", label: "Celsius", factor: 1, aliases: ["celsius", "centigrade"] },
      { id: "F", label: "Fahrenheit", factor: 1, aliases: ["fahrenheit"] },
      { id: "K", label: "Kelvin", factor: 1, aliases: ["kelvin"] },
      { id: "R", label: "Rankine", factor: 1 },
    ],
  },
];

export function findDimension(unitId: string): Dimension | undefined {
  return DIMENSIONS.find((d) => d.units.some((u) => u.id === unitId));
}

export function findUnit(dim: Dimension, unitId: string): Unit | undefined {
  return dim.units.find((u) => u.id === unitId);
}

/** Resolve a free-text unit name, e.g. "miles" -> the `mi` unit. */
export function resolveUnit(text: string): { dimension: Dimension; unit: Unit } | undefined {
  const q = text.trim().toLowerCase();
  for (const dimension of DIMENSIONS) {
    for (const unit of dimension.units) {
      if (
        unit.id.toLowerCase() === q ||
        unit.label.toLowerCase() === q ||
        unit.aliases?.some((a) => a.toLowerCase() === q)
      ) {
        return { dimension, unit };
      }
    }
  }
  return undefined;
}

const toKelvin: Record<string, (v: number) => number> = {
  C: (v) => v + 273.15,
  F: (v) => (v - 32) / 1.8 + 273.15,
  K: (v) => v,
  R: (v) => v / 1.8,
};

const fromKelvin: Record<string, (k: number) => number> = {
  C: (k) => k - 273.15,
  F: (k) => (k - 273.15) * 1.8 + 32,
  K: (k) => k,
  R: (k) => k * 1.8,
};

export function convert(value: number, fromId: string, toId: string): number {
  const dim = findDimension(fromId);
  if (!dim) throw new Error(`Unknown unit "${fromId}"`);
  const toDim = findDimension(toId);
  if (!toDim) throw new Error(`Unknown unit "${toId}"`);
  if (dim.id !== toDim.id) {
    throw new Error(
      `Cannot convert ${dim.label.toLowerCase()} to ${toDim.label.toLowerCase()} - different dimensions.`,
    );
  }

  if (dim.id === "temperature") {
    const up = toKelvin[fromId];
    const down = fromKelvin[toId];
    if (!up || !down) throw new Error("Unsupported temperature scale");
    return down(up(value));
  }

  const from = findUnit(dim, fromId)!;
  const to = findUnit(dim, toId)!;
  return (value * from.factor) / to.factor;
}
