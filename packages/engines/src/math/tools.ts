import { num, str, type Tool, type OutputValue, type ToolResult } from "@toolbay/toolkit";
import { differentiate, evaluate, ExprError, findRoots, format, parse, simplify } from "./expr.ts";
import {
  determinant,
  eigenvalues,
  formatMatrix,
  inverse,
  MatrixError,
  multiply,
  parseMatrix,
  rref,
  solve,
  transpose,
  cols as mCols,
  rows as mRows,
} from "./matrix.ts";
import { convert, DIMENSIONS, resolveUnit } from "./units.ts";

/** Render a number for display without scientific notation for ordinary sizes. */
function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return v > 0 ? "Infinity" : Number.isNaN(v) ? "undefined" : "-Infinity";
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return v.toLocaleString("en-US");
  const abs = Math.abs(v);
  if (abs >= 1e-6 && abs < 1e15) return String(Number(v.toPrecision(12)));
  return v.toExponential(8);
}

/** Parse "x = 3, y = 4" or newline-separated assignments into a vars map. */
function parseVars(text: string): Record<string, number> {
  const vars: Record<string, number> = Object.create(null) as Record<string, number>;
  for (const part of text.split(/[\n,;]+/)) {
    const m = /^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)\s*$/.exec(part);
    if (!m) continue;
    try {
      vars[m[1]!] = evaluate(parse(m[2]!), vars);
    } catch {
      throw new ExprError(`Could not read the value for "${m[1]}"`, 0);
    }
  }
  return vars;
}

/* ----------------------------------------------------------- 1. calculator */

export const mathEvaluate: Tool = {
  id: "math-evaluate",
  name: "Expression Solver",
  blurb: "Evaluate an expression, take its derivative, or find where it equals zero - with steps.",
  category: "math",
  icon: "Sigma",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select",
      id: "mode",
      label: "What to do",
      default: "evaluate",
      options: [
        { value: "evaluate", label: "Evaluate" },
        { value: "derivative", label: "Differentiate" },
        { value: "roots", label: "Find real roots" },
        { value: "table", label: "Table of values" },
      ],
    },
    {
      kind: "text",
      id: "variables",
      label: "Variable values",
      default: "",
      placeholder: "x = 3, y = 1.5",
      hint: "Leave empty for a purely numeric expression.",
      visibleWhen: { param: "mode", equals: "evaluate" },
    },
    {
      kind: "text",
      id: "respectTo",
      label: "Differentiate with respect to",
      default: "x",
      visibleWhen: { param: "mode", equals: "derivative" },
    },
    { kind: "number", id: "from", label: "Search from", min: -1e6, max: 1e6, default: -20 },
    { kind: "number", id: "to", label: "Search to", min: -1e6, max: 1e6, default: 20 },
    {
      kind: "number",
      id: "steps",
      label: "Rows",
      min: 2,
      max: 500,
      default: 20,
      visibleWhen: { param: "mode", equals: "table" },
    },
  ],
  agent: {
    verbs: ["calculate", "evaluate", "solve", "differentiate", "derivative", "roots", "zeros", "compute"],
    description:
      "Evaluates a mathematical expression, differentiates it symbolically, or finds its real " +
      "roots numerically. Takes the expression as text, not a file.",
    asks: ["mode"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const source = (input.text ?? "").trim();
    if (!source) throw new Error("Enter an expression first, for example  2*sin(pi/4) + 1");

    const mode = str(params, "mode");
    const ast = parse(source);
    const values: OutputValue[] = [];
    const notes: string[] = [];

    if (mode === "evaluate") {
      const vars = parseVars(str(params, "variables"));
      const result = evaluate(ast, vars);
      const simplified = format(simplify(ast));
      values.push({ label: "Result", value: fmtNum(result) });
      if (simplified !== source && simplified !== fmtNum(result)) {
        values.push({ label: "Simplified", value: simplified });
      }
      const names = Object.keys(vars);
      if (names.length) {
        values.push({ label: "With", value: names.map((n) => `${n} = ${fmtNum(vars[n]!)}`).join(", ") });
      }
      return { files: [], values, summary: `${source} = ${fmtNum(result)}`, notes };
    }

    if (mode === "derivative") {
      const v = str(params, "respectTo").trim() || "x";
      const d = simplify(differentiate(ast, v));
      const second = (() => {
        try {
          return format(simplify(differentiate(d, v)));
        } catch {
          return null;
        }
      })();
      values.push({ label: `f(${v})`, value: format(simplify(ast)) });
      values.push({ label: `f'(${v})`, value: format(d) });
      if (second) values.push({ label: `f''(${v})`, value: second });

      // Spot-check the symbolic result against a central difference. A silent
      // mismatch here would be the worst kind of bug in a maths tool.
      try {
        const probe = 1.2345;
        const h = 1e-6;
        const numeric = (evaluate(ast, { [v]: probe + h }) - evaluate(ast, { [v]: probe - h })) / (2 * h);
        const symbolic = evaluate(d, { [v]: probe });
        if (Number.isFinite(numeric) && Number.isFinite(symbolic)) {
          const tol = 1e-4 * Math.max(1, Math.abs(symbolic));
          notes.push(
            Math.abs(numeric - symbolic) <= tol
              ? `Verified numerically at ${v} = ${probe}: symbolic ${fmtNum(symbolic)} vs finite difference ${fmtNum(numeric)}.`
              : `Numeric check disagrees at ${v} = ${probe} (${fmtNum(symbolic)} vs ${fmtNum(numeric)}). Treat the result with suspicion.`,
          );
        }
      } catch {
        /* the probe point may be outside the domain - not an error */
      }
      return { files: [], values, summary: `d/d${v} of ${source} = ${format(d)}`, notes };
    }

    if (mode === "roots") {
      const lo = num(params, "from");
      const hi = num(params, "to");
      if (hi <= lo) throw new Error("The upper bound must be greater than the lower bound.");
      const vars: Record<string, number> = Object.create(null) as Record<string, number>;
      const roots = findRoots(
        (x) => {
          vars["x"] = x;
          return evaluate(ast, vars);
        },
        lo,
        hi,
      );
      if (roots.length === 0) {
        return {
          files: [],
          values: [{ label: "Real roots", value: "none found" }],
          summary: `No real roots of ${source} on [${lo}, ${hi}].`,
          notes: ["Try widening the interval. Complex roots are not searched for."],
        };
      }
      roots.forEach((r, i) => {
        values.push({ label: `Root ${i + 1}`, value: fmtNum(r) });
      });
      notes.push(
        "Found by scanning for sign changes and bisecting. A root that touches the axis without crossing it (a repeated root) can be missed.",
      );
      return {
        files: [],
        values,
        summary: `${roots.length} real root${roots.length === 1 ? "" : "s"} on [${lo}, ${hi}].`,
        notes,
      };
    }

    // table
    const lo = num(params, "from");
    const hi = num(params, "to");
    const steps = Math.max(2, Math.round(num(params, "steps")));
    const lines: string[] = ["x\tf(x)"];
    const vars: Record<string, number> = Object.create(null) as Record<string, number>;
    for (let i = 0; i < steps; i++) {
      const x = lo + ((hi - lo) * i) / (steps - 1);
      vars["x"] = x;
      let y: string;
      try {
        y = fmtNum(evaluate(ast, vars));
      } catch {
        y = "undefined";
      }
      lines.push(`${fmtNum(x)}\t${y}`);
    }
    const csv = lines.join("\n");
    return {
      files: [
        {
          name: "table.csv",
          type: "text/csv",
          bytes: new TextEncoder().encode(csv.replace(/\t/g, ",")),
        },
      ],
      values: [{ label: "Table", value: `${steps} rows`, detail: csv }],
      summary: `Tabulated ${source} at ${steps} points on [${lo}, ${hi}].`,
    };
  },
};

/* --------------------------------------------------------------- 2. matrix */

export const mathMatrix: Tool = {
  id: "math-matrix",
  name: "Matrix Calculator",
  blurb: "Determinant, inverse, rank, RREF, eigenvalues and products - with the row operations shown.",
  category: "math",
  icon: "Grid3x3",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select",
      id: "operation",
      label: "Operation",
      default: "determinant",
      options: [
        { value: "determinant", label: "Determinant" },
        { value: "inverse", label: "Inverse" },
        { value: "rref", label: "Reduced row echelon form" },
        { value: "rank", label: "Rank" },
        { value: "transpose", label: "Transpose" },
        { value: "eigenvalues", label: "Eigenvalues (real)" },
        { value: "multiply", label: "Multiply by a second matrix" },
        { value: "solve", label: "Solve Ax = b" },
      ],
    },
    {
      kind: "text",
      id: "second",
      label: "Second matrix / right-hand side",
      default: "",
      multiline: true,
      placeholder: "1 0\n0 1",
      hint: "For Ax = b, enter b as a single row or column.",
      visibleWhen: { param: "operation", equals: "multiply" },
    },
    {
      kind: "text",
      id: "rhs",
      label: "Right-hand side b",
      default: "",
      multiline: true,
      placeholder: "5 10",
      visibleWhen: { param: "operation", equals: "solve" },
    },
    { kind: "toggle", id: "showSteps", label: "Show row operations", default: true },
  ],
  agent: {
    verbs: ["matrix", "determinant", "inverse", "eigenvalue", "rref", "rank", "linear system"],
    description:
      "Linear algebra on a matrix supplied as text (rows separated by newlines, entries by " +
      "spaces or commas). Supports determinant, inverse, RREF, rank, transpose, eigenvalues, " +
      "matrix products and solving Ax = b.",
    asks: ["operation"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const text = (input.text ?? "").trim();
    if (!text) throw new Error("Enter a matrix, one row per line, for example  1 2\\n3 4");

    const a = parseMatrix(text);
    const op = str(params, "operation");
    const showSteps = params["showSteps"] !== false;
    const values: OutputValue[] = [];
    const shape = `${mRows(a)}x${mCols(a)}`;

    try {
      switch (op) {
        case "determinant": {
          const d = determinant(a);
          const { steps } = rref(a, { trace: showSteps });
          values.push({ label: `Determinant (${shape})`, value: fmtNum(d) });
          if (d === 0) {
            values.push({ label: "Note", value: "Singular - no inverse, rows are linearly dependent." });
          }
          if (showSteps && steps.length) {
            values.push({ label: "Row operations", value: `${steps.length} steps`, detail: steps.join("\n") });
          }
          return { files: [], values, summary: `det = ${fmtNum(d)}` };
        }
        case "inverse": {
          const inv = inverse(a);
          values.push({ label: "Inverse", value: shape, detail: formatMatrix(inv) });
          const check = multiply(a, inv);
          values.push({ label: "Verification (A x A-inverse)", value: "should be the identity", detail: formatMatrix(check) });
          return { files: [], values, summary: `Inverted a ${shape} matrix.` };
        }
        case "rref": {
          const r = rref(a, { trace: showSteps });
          values.push({ label: "RREF", value: shape, detail: formatMatrix(r.matrix) });
          values.push({ label: "Rank", value: String(r.rank) });
          if (showSteps && r.steps.length) {
            values.push({ label: "Row operations", value: `${r.steps.length} steps`, detail: r.steps.join("\n") });
          }
          return { files: [], values, summary: `Reduced a ${shape} matrix; rank ${r.rank}.` };
        }
        case "rank": {
          const r = rref(a);
          values.push({ label: "Rank", value: String(r.rank) });
          values.push({
            label: "Interpretation",
            value:
              r.rank === Math.min(mRows(a), mCols(a))
                ? "Full rank - rows and columns are linearly independent."
                : `Rank deficient by ${Math.min(mRows(a), mCols(a)) - r.rank}.`,
          });
          return { files: [], values, summary: `Rank ${r.rank} of a ${shape} matrix.` };
        }
        case "transpose": {
          const t = transpose(a);
          values.push({ label: "Transpose", value: `${mRows(t)}x${mCols(t)}`, detail: formatMatrix(t) });
          return { files: [], values, summary: `Transposed a ${shape} matrix.` };
        }
        case "eigenvalues": {
          const { real, complexPairs } = eigenvalues(a);
          real.forEach((v, i) => values.push({ label: `Lambda ${i + 1}`, value: fmtNum(v) }));
          if (complexPairs > 0) {
            values.push({
              label: "Complex eigenvalues",
              value: `${complexPairs} conjugate pair${complexPairs === 1 ? "" : "s"} not reported`,
            });
          }
          return {
            files: [],
            values,
            summary: `Found ${real.length} real eigenvalue${real.length === 1 ? "" : "s"}.`,
            notes: [
              "Computed by QR iteration. Real eigenvalues are reliable for symmetric matrices; " +
                "complex pairs are detected and reported rather than approximated.",
            ],
          };
        }
        case "multiply": {
          const b = parseMatrix(str(params, "second"));
          const product = multiply(a, b);
          values.push({
            label: "Product",
            value: `${mRows(product)}x${mCols(product)}`,
            detail: formatMatrix(product),
          });
          return { files: [], values, summary: `Multiplied ${shape} by ${mRows(b)}x${mCols(b)}.` };
        }
        case "solve": {
          const rhsText = str(params, "rhs");
          const parsed = parseMatrix(rhsText);
          // Accept b as a row or a column.
          const b = mRows(parsed) === 1 ? parsed[0]! : parsed.map((r) => r[0]!);
          const { solution, note } = solve(a, b);
          if (!solution) {
            values.push({ label: "No unique solution", value: note });
            return { files: [], values, summary: note };
          }
          solution.forEach((v, i) => values.push({ label: `x${i + 1}`, value: fmtNum(v) }));
          values.push({ label: "Status", value: note });
          return { files: [], values, summary: `Solved for ${solution.length} unknowns.` };
        }
        default:
          throw new Error(`Unknown operation: ${op}`);
      }
    } catch (e) {
      if (e instanceof MatrixError) throw new Error(e.message);
      throw e;
    }
  },
};

/* ---------------------------------------------------------------- 3. units */

export const mathUnits: Tool = {
  id: "math-units",
  name: "Unit Converter",
  blurb: "Convert length, mass, data, time, speed, area, volume and temperature.",
  category: "math",
  icon: "ArrowLeftRight",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    { kind: "number", id: "value", label: "Value", min: -1e15, max: 1e15, default: 1 },
    {
      kind: "select",
      id: "from",
      label: "From",
      default: "km",
      options: DIMENSIONS.flatMap((d) =>
        d.units.map((u) => ({ value: u.id, label: `${d.label}: ${u.label}` })),
      ),
    },
    {
      kind: "select",
      id: "to",
      label: "To",
      default: "mi",
      options: DIMENSIONS.flatMap((d) =>
        d.units.map((u) => ({ value: u.id, label: `${d.label}: ${u.label}` })),
      ),
    },
  ],
  agent: {
    verbs: ["convert", "how many", "unit", "unit conversion", "convert units"],
    description:
      "Converts a quantity between units of the same dimension. Unit ids are short forms like " +
      "km, mi, lb, kg, GiB, MB, C, F. Handles the affine offset for temperature correctly.",
    asks: ["from", "to"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    // A free-text request like "12 miles to km" wins over the dropdowns, so the
    // agent and the search box can both drive this tool with one string.
    const text = (input.text ?? "").trim();
    const phrase = /^\s*(-?[\d.]+(?:e-?\d+)?)\s*([a-zA-Z/%²³]+)\s*(?:to|in|as|->)\s*([a-zA-Z/%²³]+)\s*$/i.exec(text);

    let value: number;
    let fromId: string;
    let toId: string;

    if (phrase) {
      value = Number(phrase[1]);
      const f = resolveUnit(phrase[2]!);
      const t = resolveUnit(phrase[3]!);
      if (!f) throw new Error(`I do not know the unit "${phrase[2]}".`);
      if (!t) throw new Error(`I do not know the unit "${phrase[3]}".`);
      fromId = f.unit.id;
      toId = t.unit.id;
    } else {
      value = num(params, "value");
      fromId = str(params, "from");
      toId = str(params, "to");
    }

    const result = convert(value, fromId, toId);
    const fromU = resolveUnit(fromId)!;
    const toU = resolveUnit(toId)!;

    return {
      files: [],
      values: [
        { label: "Result", value: `${fmtNum(result)} ${toU.unit.id}` },
        { label: "From", value: `${fmtNum(value)} ${fromU.unit.id} (${fromU.unit.label})` },
        ...(fromU.dimension.id === "temperature"
          ? []
          : [{ label: "Factor", value: `1 ${fromId} = ${fmtNum(convert(1, fromId, toId))} ${toId}` }]),
      ],
      summary: `${fmtNum(value)} ${fromId} = ${fmtNum(result)} ${toId}`,
      notes:
        fromU.dimension.id === "temperature"
          ? ["Temperature scales have different zero points, so there is no single multiplier."]
          : undefined,
    };
  },
};

export const mathTools: Tool[] = [mathEvaluate, mathMatrix, mathUnits];
