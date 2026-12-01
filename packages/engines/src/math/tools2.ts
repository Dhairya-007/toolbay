import { num, str, type Tool, type OutputValue, type ToolResult } from "@toolbay/toolkit";
import {
  amortise, combinations, compoundInterest, dateDifference, decimalToFraction, describe,
  divisors, factorial, fractionToDecimal, fromRoman, gcd, isPrime, lcm, parseNumbers,
  permutations, primeFactors, simplifyFraction, solveQuadratic, toRoman,
} from "./numbers.ts";

const need = (t: string | undefined, msg: string): string => {
  const v = (t ?? "").trim();
  if (!v) throw new Error(msg);
  return v;
};
const fmt = (n: number, places = 2) =>
  n.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places });
const trim = (n: number) => (Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(10))));

export const primeTool: Tool = {
  id: "prime-factors",
  name: "Prime Factorisation",
  blurb: "Break a number into its prime factors, list its divisors and test whether it is prime.",
  category: "math",
  tags: ["inspect"],
  icon: "Grid2x2",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [],
  agent: {
    verbs: ["prime factors", "factorise", "factorize", "is prime", "divisors"],
    description: "Factorises an integer into primes and lists its divisors.",
    consumes: [""],
  },
  async run(input): Promise<ToolResult> {
    const raw = need(input.text, "Enter a whole number.").replace(/[\s,_]/g, "");
    if (!/^\d+$/.test(raw)) throw new Error("Enter a positive whole number.");
    const n = BigInt(raw);
    if (n > 10n ** 18n) throw new Error("That is above 10^18 - trial division would take too long to be useful.");

    const factors = primeFactors(n);
    const expanded = factors.flatMap((f) => Array.from({ length: f.power }, () => f.prime.toString()));
    const pretty = factors.map((f) => (f.power === 1 ? `${f.prime}` : `${f.prime}^${f.power}`)).join(" x ");
    const divs = n <= 10n ** 9n ? divisors(n) : null;

    const values: OutputValue[] = [
      { label: "Prime factorisation", value: pretty },
      { label: "As a product", value: expanded.join(" x ") },
      { label: "Distinct primes", value: String(factors.length) },
      { label: "Is prime", value: isPrime(n) ? "yes" : "no" },
    ];
    if (divs) {
      values.push({ label: "Divisors", value: `${divs.length} of them`, detail: divs.join(", ") });
      const sum = divs.slice(0, -1).reduce((a, b) => a + b, 0n);
      values.push({
        label: "Perfect number",
        value: sum === n ? "yes - it equals the sum of its proper divisors" : "no",
      });
    }
    return { files: [], values, summary: `${n} = ${pretty}` };
  },
};

export const gcdTool: Tool = {
  id: "gcd-lcm",
  name: "GCD & LCM Calculator",
  blurb: "Greatest common divisor and least common multiple of any list of numbers.",
  category: "math",
  tags: [],
  icon: "Combine",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [],
  agent: {
    verbs: ["gcd", "lcm", "greatest common divisor", "least common multiple", "hcf"],
    description: "Computes the GCD and LCM of a list of integers.",
    consumes: [""],
  },
  async run(input): Promise<ToolResult> {
    const parts = need(input.text, "Enter two or more whole numbers.").split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 2) throw new Error("Enter at least two numbers.");
    const nums = parts.map((p) => {
      if (!/^-?\d+$/.test(p)) throw new Error(`"${p}" is not a whole number.`);
      return BigInt(p);
    });
    const g = nums.reduce((a, b) => gcd(a, b));
    const l = nums.reduce((a, b) => lcm(a, b));
    return {
      files: [],
      values: [
        { label: "GCD", value: g.toString() },
        { label: "LCM", value: l.toString() },
        { label: "Numbers", value: nums.join(", ") },
        { label: "Coprime", value: g === 1n ? "yes - they share no common factor" : "no" },
      ],
      summary: `GCD ${g}, LCM ${l}.`,
    };
  },
};

export const statsTool: Tool = {
  id: "statistics-calculator",
  name: "Statistics Calculator",
  blurb: "Mean, median, mode, standard deviation, quartiles and outliers from a list of numbers.",
  category: "math",
  tags: ["inspect"],
  icon: "ChartNoAxesColumn",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [],
  agent: {
    verbs: ["statistics", "mean", "median", "standard deviation", "average", "stats"],
    description: "Descriptive statistics for a list of numbers, including quartiles and outliers.",
    consumes: [""],
  },
  async run(input): Promise<ToolResult> {
    const s = describe(parseNumbers(need(input.text, "Enter numbers separated by commas, spaces or newlines.")));
    return {
      files: [],
      values: [
        { label: "Count", value: String(s.count) },
        { label: "Sum", value: trim(s.sum) },
        { label: "Mean", value: trim(s.mean) },
        { label: "Median", value: trim(s.median) },
        { label: "Mode", value: s.mode.length ? s.mode.map(trim).join(", ") : "none - every value is unique" },
        { label: "Minimum", value: trim(s.min) },
        { label: "Maximum", value: trim(s.max) },
        { label: "Range", value: trim(s.range) },
        { label: "Standard deviation (population)", value: trim(s.stdDev) },
        { label: "Standard deviation (sample)", value: trim(s.sampleStdDev) },
        { label: "Variance", value: trim(s.variance) },
        { label: "Q1 / Q3", value: `${trim(s.q1)} / ${trim(s.q3)}` },
        { label: "Interquartile range", value: trim(s.iqr) },
        { label: "Outliers", value: s.outliers.length ? s.outliers.map(trim).join(", ") : "none" },
      ],
      summary: `n=${s.count}, mean ${trim(s.mean)}, median ${trim(s.median)}, sd ${trim(s.stdDev)}.`,
      notes: [
        "Population standard deviation divides by n, sample divides by n-1. Use the sample figure when your numbers are a sample of something larger, which is usually the case.",
        "Outliers are values more than 1.5 interquartile ranges beyond Q1 or Q3 - the rule a box plot uses.",
      ],
    };
  },
};

export const quadraticTool: Tool = {
  id: "quadratic-solve",
  name: "Quadratic Equation Solver",
  blurb: "Solve ax² + bx + c = 0, including complex roots, with the vertex and discriminant.",
  category: "math",
  tags: [],
  icon: "Sigma",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: false,
  params: [
    { kind: "number", id: "a", label: "a", min: -1e6, max: 1e6, step: 0.1, default: 1 },
    { kind: "number", id: "b", label: "b", min: -1e6, max: 1e6, step: 0.1, default: -3 },
    { kind: "number", id: "c", label: "c", min: -1e6, max: 1e6, step: 0.1, default: 2 },
  ],
  agent: {
    verbs: ["quadratic", "solve equation", "quadratic formula", "roots of"],
    description: "Solves a quadratic equation given its three coefficients.",
    asks: ["a", "b", "c"],
    consumes: [""],
  },
  async run(_input, params): Promise<ToolResult> {
    const a = num(params, "a"), b = num(params, "b"), c = num(params, "c");
    const r = solveQuadratic(a, b, c);
    const sign = (v: number) => (v < 0 ? `- ${Math.abs(v)}` : `+ ${v}`);
    return {
      files: [],
      values: [
        { label: "Equation", value: `${a}x² ${sign(b)}x ${sign(c)} = 0` },
        { label: "Discriminant", value: `${trim(r.discriminant)}` },
        { label: "Nature", value: r.nature },
        ...r.roots.map((root, i) => ({ label: `x${r.roots.length > 1 ? `${i + 1}` : ""}`, value: root })),
        { label: "Vertex", value: `(${trim(r.vertex.x)}, ${trim(r.vertex.y)})` },
      ],
      summary: `${r.nature}: ${r.roots.join(", ")}`,
      notes: ["The discriminant decides everything: positive gives two real roots, zero gives one, negative gives a conjugate pair."],
    };
  },
};

export const fractionTool: Tool = {
  id: "fraction-convert",
  name: "Fraction Converter",
  blurb: "Convert decimals to exact fractions and back, including repeating decimals like 0.1(6).",
  category: "math",
  tags: ["convert"],
  icon: "Divide",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "direction", label: "Convert", default: "to-fraction",
      options: [
        { value: "to-fraction", label: "Decimal to fraction" },
        { value: "to-decimal", label: "Fraction to decimal" },
        { value: "simplify", label: "Simplify a fraction" },
      ],
    },
  ],
  agent: {
    verbs: ["fraction", "decimal to fraction", "simplify fraction", "fraction to decimal"],
    description: "Converts between decimals and exact fractions, and reduces fractions to lowest terms.",
    asks: ["direction"],
    consumes: [""],
  },
  async run(input, params): Promise<ToolResult> {
    const src = need(input.text, "Enter a decimal like 0.75, or a fraction like 6/8.");
    const mode = str(params, "direction");

    if (mode === "to-fraction") {
      const f = decimalToFraction(src);
      return {
        files: [],
        values: [
          { label: "Fraction", value: `${f.numerator}/${f.denominator}` },
          { label: "Back to decimal", value: fractionToDecimal(f) },
        ],
        summary: `${src} = ${f.numerator}/${f.denominator}`,
        notes: ["Parsed from the digits rather than through a float, so 0.1 gives 1/10 instead of 3602879701896397/36028797018963968."],
      };
    }

    const m = /^(-?\d+)\s*\/\s*(-?\d+)$/.exec(src);
    if (!m) throw new Error('Enter a fraction as "numerator/denominator", for example 6/8.');
    const f = simplifyFraction(BigInt(m[1]!), BigInt(m[2]!));
    return {
      files: [],
      values: [
        { label: "Simplified", value: `${f.numerator}/${f.denominator}` },
        { label: "Decimal", value: fractionToDecimal(f) },
        { label: "Percentage", value: `${fractionToDecimal({ numerator: f.numerator * 100n, denominator: f.denominator }, 4)}%` },
      ],
      summary: `${src} = ${f.numerator}/${f.denominator}`,
    };
  },
};

export const combinatoricsTool: Tool = {
  id: "combinations-permutations",
  name: "Combinations & Permutations",
  blurb: "nCr, nPr and factorials with exact big-integer arithmetic.",
  category: "math",
  tags: [],
  icon: "Shuffle",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: false,
  params: [
    { kind: "number", id: "n", label: "n (total items)", min: 0, max: 2000, default: 52 },
    { kind: "number", id: "r", label: "r (chosen)", min: 0, max: 2000, default: 5 },
  ],
  agent: {
    verbs: ["combinations", "permutations", "ncr", "npr", "factorial", "how many ways"],
    description: "Computes combinations, permutations and factorials exactly.",
    asks: ["n", "r"],
    consumes: [""],
  },
  async run(_input, params): Promise<ToolResult> {
    const n = Math.round(num(params, "n"));
    const r = Math.round(num(params, "r"));
    const c = combinations(n, r);
    const p = permutations(n, r);
    return {
      files: [],
      values: [
        { label: `C(${n}, ${r}) - order does not matter`, value: c.toLocaleString("en-US") },
        { label: `P(${n}, ${r}) - order matters`, value: p.toLocaleString("en-US") },
        { label: `${n}!`, value: n <= 170 ? factorial(n).toLocaleString("en-US") : `${factorial(n).toString().length} digits` },
      ],
      summary: `C(${n},${r}) = ${c.toLocaleString("en-US")}, P(${n},${r}) = ${p.toLocaleString("en-US")}`,
      notes: ["Computed with big integers, so the values stay exact. A five-card poker hand is C(52,5) = 2,598,960."],
    };
  },
};

export const loanTool: Tool = {
  id: "loan-calculator",
  name: "Loan & Mortgage Calculator",
  blurb: "Monthly payment, total interest and a year-by-year amortisation schedule.",
  category: "math",
  tags: [],
  icon: "Landmark",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: false,
  params: [
    { kind: "number", id: "principal", label: "Amount borrowed", min: 100, max: 1e9, step: 1000, default: 250000 },
    { kind: "number", id: "rate", label: "Annual interest rate", min: 0, max: 40, step: 0.05, default: 5.5, unit: "%" },
    { kind: "number", id: "years", label: "Term", min: 1, max: 50, default: 25, unit: "years" },
  ],
  agent: {
    verbs: ["loan", "mortgage", "monthly payment", "amortisation", "repayment"],
    description: "Calculates the monthly repayment and total interest on a loan.",
    asks: ["principal", "rate", "years"],
    consumes: [""],
  },
  async run(_input, params): Promise<ToolResult> {
    const principal = num(params, "principal");
    const r = amortise(principal, num(params, "rate"), num(params, "years"));
    const schedule = r.schedule
      .map((y) => `Year ${String(y.year).padStart(2)}  interest ${fmt(y.interest).padStart(12)}  principal ${fmt(y.principal).padStart(12)}  balance ${fmt(y.balance).padStart(13)}`)
      .join("\n");
    return {
      files: [],
      values: [
        { label: "Monthly payment", value: fmt(r.monthlyPayment) },
        { label: "Total repaid", value: fmt(r.totalPaid) },
        { label: "Total interest", value: fmt(r.totalInterest) },
        { label: "Interest as a share", value: `${fmt((r.totalInterest / principal) * 100, 1)}% of the amount borrowed` },
        { label: "Schedule", value: `${r.schedule.length} years`, detail: schedule },
      ],
      summary: `${fmt(r.monthlyPayment)} a month; ${fmt(r.totalInterest)} of interest over the term.`,
      notes: ["Currency-agnostic - the figures are in whatever unit you entered. Taxes, insurance and fees are not included."],
    };
  },
};

export const compoundTool: Tool = {
  id: "compound-interest",
  name: "Compound Interest Calculator",
  blurb: "Project savings with regular contributions, and see how much is growth rather than deposits.",
  category: "math",
  tags: [],
  icon: "TrendingUp",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: false,
  params: [
    { kind: "number", id: "principal", label: "Starting amount", min: 0, max: 1e9, step: 100, default: 1000 },
    { kind: "number", id: "contribution", label: "Added each period", min: 0, max: 1e6, step: 50, default: 100 },
    { kind: "number", id: "rate", label: "Annual return", min: -20, max: 50, step: 0.1, default: 7, unit: "%" },
    { kind: "number", id: "years", label: "Years", min: 1, max: 80, default: 20 },
    {
      kind: "select", id: "perYear", label: "Compounded", default: "12",
      options: [
        { value: "1", label: "Annually" }, { value: "4", label: "Quarterly" },
        { value: "12", label: "Monthly" }, { value: "365", label: "Daily" },
      ],
    },
  ],
  agent: {
    verbs: ["compound interest", "savings", "investment growth", "future value"],
    description: "Projects the future value of savings with regular contributions.",
    asks: ["principal", "rate", "years"],
    consumes: [""],
  },
  async run(_input, params): Promise<ToolResult> {
    const r = compoundInterest(
      num(params, "principal"), num(params, "rate"), num(params, "years"),
      Number(str(params, "perYear")), num(params, "contribution"),
    );
    const byYear = r.byYear.map((v, i) => `Year ${String(i + 1).padStart(2)}  ${fmt(v).padStart(16)}`).join("\n");
    return {
      files: [],
      values: [
        { label: "Final balance", value: fmt(r.final) },
        { label: "You put in", value: fmt(r.contributed) },
        { label: "Growth", value: fmt(r.interest) },
        { label: "Growth as a share", value: `${fmt((r.interest / Math.max(1, r.final)) * 100, 1)}% of the final balance` },
        { label: "By year", value: `${r.byYear.length} years`, detail: byYear },
      ],
      summary: `${fmt(r.final)} after the term, of which ${fmt(r.interest)} is growth.`,
      notes: ["A nominal return before inflation, tax and fees, all of which matter a great deal over decades."],
    };
  },
};

export const romanTool: Tool = {
  id: "roman-numerals",
  name: "Roman Numeral Converter",
  blurb: "Convert numbers to Roman numerals and back, rejecting malformed forms like IIII.",
  category: "math",
  tags: ["convert"],
  icon: "Columns3",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [],
  agent: {
    verbs: ["roman numeral", "roman numerals", "convert roman"],
    description: "Converts between Arabic numbers and Roman numerals in either direction.",
    consumes: [""],
  },
  async run(input): Promise<ToolResult> {
    const src = need(input.text, "Enter a number like 1994, or a numeral like MCMXCIV.");
    if (/^\d+$/.test(src)) {
      const roman = toRoman(Number(src));
      return { files: [], values: [{ label: "Roman", value: roman }], summary: `${src} = ${roman}` };
    }
    const n = fromRoman(src);
    return {
      files: [],
      values: [{ label: "Number", value: n.toLocaleString("en-US") }],
      summary: `${src.toUpperCase()} = ${n}`,
      notes: ["Malformed numerals are rejected rather than guessed at: IIII is not valid, IV is."],
    };
  },
};

export const dateDiffTool: Tool = {
  id: "date-difference",
  name: "Date Difference Calculator",
  blurb: "Days, weeks, months and years between two dates - including working days only.",
  category: "math",
  tags: [],
  icon: "CalendarRange",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: false,
  params: [
    { kind: "text", id: "from", label: "From", default: "2020-01-01", placeholder: "2020-01-01" },
    { kind: "text", id: "to", label: "To", default: "", placeholder: "blank = today" },
  ],
  agent: {
    verbs: ["date difference", "days between", "how many days", "age calculator", "working days"],
    description: "Calculates the time between two dates, including the number of weekdays.",
    asks: ["from", "to"],
    consumes: [""],
  },
  async run(_input, params): Promise<ToolResult> {
    const parse = (v: string, what: string): Date => {
      const d = new Date(v.trim());
      if (Number.isNaN(d.getTime())) throw new Error(`"${v}" is not a date I can read for the ${what} field. Try 2024-03-14.`);
      return d;
    };
    const from = parse(str(params, "from"), "from");
    const toRaw = str(params, "to").trim();
    const to = toRaw ? parse(toRaw, "to") : new Date();

    const d = dateDifference(from, to);
    return {
      files: [],
      values: [
        { label: "In full", value: `${d.years} years, ${d.months} months, ${d.days} days` },
        { label: "Total days", value: d.totalDays.toLocaleString("en-US") },
        { label: "Total weeks", value: d.totalWeeks.toLocaleString("en-US") },
        { label: "Total hours", value: d.totalHours.toLocaleString("en-US") },
        { label: "Weekdays", value: d.weekdays.toLocaleString("en-US") },
        { label: "Weekend days", value: d.weekends.toLocaleString("en-US") },
      ],
      summary: `${d.years} years, ${d.months} months and ${d.days} days - ${d.totalDays.toLocaleString("en-US")} days in total.`,
      notes: ["Weekday counts exclude Saturday and Sunday only. Public holidays vary by country and are not deducted."],
    };
  },
};

export const percentTool: Tool = {
  id: "percentage-calculator",
  name: "Percentage Calculator",
  blurb: "Percentage of a number, percentage change, and what percentage one number is of another.",
  category: "math",
  tags: [],
  icon: "Percent",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: false,
  params: [
    {
      kind: "select", id: "mode", label: "Work out", default: "of",
      options: [
        { value: "of", label: "X% of Y" },
        { value: "is-what", label: "X is what percent of Y" },
        { value: "change", label: "Percentage change from X to Y" },
        { value: "add", label: "Add X% to Y" },
      ],
    },
    { kind: "number", id: "x", label: "X", min: -1e12, max: 1e12, step: 0.01, default: 15 },
    { kind: "number", id: "y", label: "Y", min: -1e12, max: 1e12, step: 0.01, default: 200 },
  ],
  agent: {
    verbs: ["percent", "percentage", "percent of", "percentage change", "percent increase"],
    description: "Percentage calculations: a percentage of a number, a ratio as a percentage, or percentage change.",
    asks: ["mode"],
    consumes: [""],
  },
  async run(_input, params): Promise<ToolResult> {
    const x = num(params, "x");
    const y = num(params, "y");
    const mode = str(params, "mode");

    let label: string;
    let value: number;
    let working: string;

    switch (mode) {
      case "of":
        value = (x / 100) * y;
        label = `${trim(x)}% of ${trim(y)}`;
        working = `${trim(x)} / 100 x ${trim(y)} = ${trim(value)}`;
        break;
      case "is-what":
        if (y === 0) throw new Error("Cannot express a number as a percentage of zero.");
        value = (x / y) * 100;
        label = `${trim(x)} as a percentage of ${trim(y)}`;
        working = `${trim(x)} / ${trim(y)} x 100 = ${trim(value)}%`;
        break;
      case "change":
        if (x === 0) throw new Error("Percentage change from zero is undefined - any increase is infinite.");
        value = ((y - x) / Math.abs(x)) * 100;
        label = `Change from ${trim(x)} to ${trim(y)}`;
        working = `(${trim(y)} - ${trim(x)}) / ${trim(Math.abs(x))} x 100 = ${trim(value)}%`;
        break;
      default:
        value = y * (1 + x / 100);
        label = `${trim(y)} plus ${trim(x)}%`;
        working = `${trim(y)} x (1 + ${trim(x)}/100) = ${trim(value)}`;
    }

    return {
      files: [],
      values: [
        { label, value: mode === "is-what" || mode === "change" ? `${trim(value)}%` : trim(value) },
        { label: "Working", value: working },
        ...(mode === "change" ? [{ label: "Direction", value: value > 0 ? "increase" : value < 0 ? "decrease" : "no change" }] : []),
      ],
      summary: `${label} = ${trim(value)}${mode === "is-what" || mode === "change" ? "%" : ""}`,
    };
  },
};

export const moreMathTools: Tool[] = [
  primeTool, gcdTool, statsTool, quadraticTool, fractionTool, combinatoricsTool,
  loanTool, compoundTool, romanTool, dateDiffTool, percentTool,
];
