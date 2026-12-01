/** Number theory, statistics and everyday calculators. */

/* ---------------------------------------------------------- factorisation */

/** Trial division to sqrt(n). Exact for everything a browser form will take. */
export function primeFactors(n: bigint): Array<{ prime: bigint; power: number }> {
  if (n < 2n) throw new Error("Prime factorisation needs an integer of 2 or more.");
  const out: Array<{ prime: bigint; power: number }> = [];
  let v = n;

  const take = (p: bigint) => {
    let power = 0;
    while (v % p === 0n) {
      v /= p;
      power++;
    }
    if (power > 0) out.push({ prime: p, power });
  };

  take(2n);
  take(3n);
  // Every prime above 3 is 6k±1, so step through those two residues only.
  for (let p = 5n; p * p <= v; p += 6n) {
    take(p);
    take(p + 2n);
  }
  if (v > 1n) out.push({ prime: v, power: 1 });
  return out;
}

export function isPrime(n: bigint): boolean {
  if (n < 2n) return false;
  if (n % 2n === 0n) return n === 2n;
  if (n % 3n === 0n) return n === 3n;
  for (let p = 5n; p * p <= n; p += 6n) {
    if (n % p === 0n || n % (p + 2n) === 0n) return false;
  }
  return true;
}

export function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y) [x, y] = [y, x % y];
  return x;
}

export const lcm = (a: bigint, b: bigint): bigint => (a === 0n || b === 0n ? 0n : (a * b) / gcd(a, b) * (a * b < 0n ? -1n : 1n));

export function divisors(n: bigint): bigint[] {
  if (n < 1n) throw new Error("Divisors need a positive integer.");
  const small: bigint[] = [];
  const large: bigint[] = [];
  for (let d = 1n; d * d <= n; d++) {
    if (n % d === 0n) {
      small.push(d);
      if (d !== n / d) large.push(n / d);
    }
  }
  return [...small, ...large.reverse()];
}

/* ---------------------------------------------------------------- fractions */

export interface Fraction { numerator: bigint; denominator: bigint }

export function simplifyFraction(n: bigint, d: bigint): Fraction {
  if (d === 0n) throw new Error("A fraction cannot have a denominator of zero.");
  const g = gcd(n, d) || 1n;
  let num = n / g;
  let den = d / g;
  // Keep the sign on the numerator, so -1/-2 reads as 1/2.
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  return { numerator: num, denominator: den };
}

/**
 * Exact decimal to fraction, including repeating decimals written as 0.1(6).
 * Parsing the digits directly avoids the float error that makes 0.1 come back
 * as 3602879701896397/36028797018963968.
 */
export function decimalToFraction(input: string): Fraction {
  const s = input.trim();
  const repeat = /^(-?)(\d*)\.(\d*)\((\d+)\)$/.exec(s);
  if (repeat) {
    const sign = repeat[1] === "-" ? -1n : 1n;
    const whole = repeat[2] || "0";
    const fixed = repeat[3] ?? "";
    const rep = repeat[4]!;
    // (whole.fixed_rep - whole.fixed) / (10^(f+r) - 10^f)
    const all = BigInt(whole + fixed + rep);
    const head = BigInt(whole + (fixed || ""));
    const den = 10n ** BigInt(fixed.length + rep.length) - 10n ** BigInt(fixed.length);
    return simplifyFraction(sign * (all - head), den);
  }

  const plain = /^(-?)(\d*)(?:\.(\d+))?$/.exec(s);
  if (!plain || (!plain[2] && !plain[3])) throw new Error(`"${input}" is not a number I can read.`);
  const sign = plain[1] === "-" ? -1n : 1n;
  const whole = plain[2] || "0";
  const frac = plain[3] ?? "";
  return simplifyFraction(sign * BigInt(whole + frac), 10n ** BigInt(frac.length));
}

export function fractionToDecimal(f: Fraction, places = 12): string {
  const neg = (f.numerator < 0n) !== (f.denominator < 0n);
  let n = f.numerator < 0n ? -f.numerator : f.numerator;
  const d = f.denominator < 0n ? -f.denominator : f.denominator;
  const whole = n / d;
  n = (n % d) * 10n ** BigInt(places);
  const frac = (n / d).toString().padStart(places, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

/* -------------------------------------------------------------- statistics */

export interface Stats {
  count: number; sum: number; mean: number; median: number; mode: number[];
  min: number; max: number; range: number;
  variance: number; stdDev: number; sampleStdDev: number;
  q1: number; q3: number; iqr: number; outliers: number[];
}

export function describe(values: number[]): Stats {
  if (values.length === 0) throw new Error("Enter some numbers, separated by commas, spaces or newlines.");
  const v = [...values].sort((a, b) => a - b);
  const n = v.length;
  const sum = v.reduce((a, b) => a + b, 0);
  const mean = sum / n;

  const at = (p: number): number => {
    // Linear interpolation between order statistics - the method most
    // spreadsheets use, so the numbers match what people expect.
    const idx = (n - 1) * p;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    return lo === hi ? v[lo]! : v[lo]! + (idx - lo) * (v[hi]! - v[lo]!);
  };

  const counts = new Map<number, number>();
  for (const x of v) counts.set(x, (counts.get(x) ?? 0) + 1);
  const top = Math.max(...counts.values());
  const mode = top > 1 ? [...counts].filter(([, c]) => c === top).map(([x]) => x) : [];

  const variance = v.reduce((a, x) => a + (x - mean) ** 2, 0) / n;
  const sampleVar = n > 1 ? v.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1) : 0;

  const q1 = at(0.25);
  const q3 = at(0.75);
  const iqr = q3 - q1;
  const outliers = v.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr);

  return {
    count: n, sum, mean, median: at(0.5), mode,
    min: v[0]!, max: v[n - 1]!, range: v[n - 1]! - v[0]!,
    variance, stdDev: Math.sqrt(variance), sampleStdDev: Math.sqrt(sampleVar),
    q1, q3, iqr, outliers,
  };
}

export function parseNumbers(input: string): number[] {
  return input
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map((t) => {
      const n = Number(t);
      if (!Number.isFinite(n)) throw new Error(`"${t}" is not a number.`);
      return n;
    });
}

/* ------------------------------------------------------------- quadratic */

export interface QuadraticResult {
  discriminant: number;
  roots: string[];
  vertex: { x: number; y: number };
  nature: string;
}

export function solveQuadratic(a: number, b: number, c: number): QuadraticResult {
  if (a === 0) throw new Error("With a = 0 this is linear, not quadratic. The root is x = " + (b === 0 ? "undefined" : String(-c / b)) + ".");
  const d = b * b - 4 * a * c;
  const vx = -b / (2 * a);
  const vertex = { x: vx, y: a * vx * vx + b * vx + c };

  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(10))));

  if (d > 0) {
    const r = Math.sqrt(d);
    return { discriminant: d, roots: [fmt((-b + r) / (2 * a)), fmt((-b - r) / (2 * a))], vertex, nature: "Two distinct real roots" };
  }
  if (d === 0) return { discriminant: d, roots: [fmt(-b / (2 * a))], vertex, nature: "One repeated real root" };

  const re = -b / (2 * a);
  const im = Math.sqrt(-d) / (2 * a);
  return {
    discriminant: d,
    roots: [`${fmt(re)} + ${fmt(Math.abs(im))}i`, `${fmt(re)} - ${fmt(Math.abs(im))}i`],
    vertex,
    nature: "Two complex conjugate roots - the parabola never crosses the x-axis",
  };
}

/* ---------------------------------------------------------- combinatorics */

export function factorial(n: number): bigint {
  if (n < 0 || !Number.isInteger(n)) throw new Error("Factorial needs a whole number of 0 or more.");
  if (n > 2000) throw new Error("That factorial has tens of thousands of digits. Try 2000 or less.");
  let acc = 1n;
  for (let i = 2n; i <= BigInt(n); i++) acc *= i;
  return acc;
}

/** Multiplicative form: keeps the intermediate values small. */
export function combinations(n: number, r: number): bigint {
  if (r < 0 || n < 0 || r > n) throw new Error("Needs 0 <= r <= n.");
  let acc = 1n;
  const k = BigInt(Math.min(r, n - r));
  for (let i = 0n; i < k; i++) acc = (acc * BigInt(n - Number(i))) / (i + 1n);
  return acc;
}

export function permutations(n: number, r: number): bigint {
  if (r < 0 || n < 0 || r > n) throw new Error("Needs 0 <= r <= n.");
  let acc = 1n;
  for (let i = 0; i < r; i++) acc *= BigInt(n - i);
  return acc;
}

/* ---------------------------------------------------------------- finance */

export interface LoanResult {
  monthlyPayment: number; totalPaid: number; totalInterest: number;
  schedule: Array<{ year: number; interest: number; principal: number; balance: number }>;
}

export function amortise(principal: number, annualRate: number, years: number): LoanResult {
  if (principal <= 0) throw new Error("Enter an amount greater than zero.");
  if (years <= 0) throw new Error("Enter a term greater than zero.");

  const months = Math.round(years * 12);
  const r = annualRate / 100 / 12;
  // The zero-rate case divides by zero in the standard formula.
  const monthly = r === 0 ? principal / months : (principal * r) / (1 - (1 + r) ** -months);

  const schedule: LoanResult["schedule"] = [];
  let balance = principal;
  let yearInterest = 0;
  let yearPrincipal = 0;

  for (let m = 1; m <= months; m++) {
    const interest = balance * r;
    const princ = monthly - interest;
    balance -= princ;
    yearInterest += interest;
    yearPrincipal += princ;
    if (m % 12 === 0 || m === months) {
      schedule.push({
        year: Math.ceil(m / 12),
        interest: yearInterest,
        principal: yearPrincipal,
        balance: Math.max(0, balance),
      });
      yearInterest = 0;
      yearPrincipal = 0;
    }
  }

  return { monthlyPayment: monthly, totalPaid: monthly * months, totalInterest: monthly * months - principal, schedule };
}

export function compoundInterest(
  principal: number, annualRate: number, years: number, perYear: number, contribution: number,
): { final: number; contributed: number; interest: number; byYear: number[] } {
  const r = annualRate / 100 / perYear;
  const periods = Math.round(years * perYear);
  let balance = principal;
  const byYear: number[] = [];

  for (let i = 1; i <= periods; i++) {
    balance = balance * (1 + r) + contribution;
    if (i % perYear === 0) byYear.push(balance);
  }
  const contributed = principal + contribution * periods;
  return { final: balance, contributed, interest: balance - contributed, byYear };
}

/* ------------------------------------------------------------ roman / misc */

const ROMAN: Array<[number, string]> = [
  [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
  [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
];

export function toRoman(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 3999) {
    throw new Error("Roman numerals run from 1 to 3999 - there is no zero and no standard form above 3999.");
  }
  let v = n;
  let out = "";
  for (const [value, sym] of ROMAN) {
    while (v >= value) {
      out += sym;
      v -= value;
    }
  }
  return out;
}

export function fromRoman(s: string): number {
  const t = s.trim().toUpperCase();
  if (!/^[MDCLXVI]+$/.test(t)) throw new Error(`"${s}" contains characters that are not Roman numerals.`);
  const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let i = 0; i < t.length; i++) {
    const v = values[t[i]!]!;
    const next = values[t[i + 1]!] ?? 0;
    total += v < next ? -v : v;
  }
  // Round-tripping is the simplest way to reject malformed input like IIII.
  if (toRoman(total) !== t) throw new Error(`"${s}" is not a well-formed Roman numeral. Did you mean ${toRoman(total)}?`);
  return total;
}

/* --------------------------------------------------------------- date math */

export interface DateDiff {
  years: number; months: number; days: number;
  totalDays: number; totalWeeks: number; totalHours: number;
  weekdays: number; weekends: number;
}

export function dateDifference(from: Date, to: Date): DateDiff {
  const [a, b] = from <= to ? [from, to] : [to, from];

  let years = b.getFullYear() - a.getFullYear();
  let months = b.getMonth() - a.getMonth();
  let days = b.getDate() - a.getDate();
  if (days < 0) {
    months--;
    // Days in the month before the end date, which is what "1 month and n
    // days" has to mean for the arithmetic to reverse.
    days += new Date(b.getFullYear(), b.getMonth(), 0).getDate();
  }
  if (months < 0) {
    years--;
    months += 12;
  }

  const ms = b.getTime() - a.getTime();
  const totalDays = Math.floor(ms / 86400000);

  let weekdays = 0;
  const cursor = new Date(a);
  for (let i = 0; i < totalDays; i++) {
    const d = cursor.getDay();
    if (d !== 0 && d !== 6) weekdays++;
    cursor.setDate(cursor.getDate() + 1);
  }

  return {
    years, months, days,
    totalDays,
    totalWeeks: Math.floor(totalDays / 7),
    totalHours: Math.floor(ms / 3600000),
    weekdays,
    weekends: totalDays - weekdays,
  };
}
