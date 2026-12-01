/**
 * Dense real linear algebra, written for the "show me the steps" case rather
 * than for speed. Gauss-Jordan with partial pivoting throughout; every routine
 * that can explain itself records the row operations it performed.
 */

export type Matrix = number[][];

export class MatrixError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MatrixError";
  }
}

/** Parse rows of whitespace/comma-separated numbers. Fractions are accepted. */
export function parseMatrix(text: string): Matrix {
  const rows = text
    .trim()
    .split(/[\n;]+/)
    .map((r) => r.trim())
    .filter((r) => r.length > 0);
  if (rows.length === 0) throw new MatrixError("No rows found");

  const out: Matrix = rows.map((row, i) => {
    const cells = row
      .replace(/[[\]]/g, "")
      .split(/[,\s]+/)
      .filter((c) => c.length > 0);
    return cells.map((c) => {
      const frac = /^(-?\d+)\/(\d+)$/.exec(c);
      const v = frac ? Number(frac[1]) / Number(frac[2]) : Number(c);
      if (!Number.isFinite(v)) {
        throw new MatrixError(`Row ${i + 1}: "${c}" is not a number`);
      }
      return v;
    });
  });

  const width = out[0]!.length;
  for (let i = 1; i < out.length; i++) {
    if (out[i]!.length !== width) {
      throw new MatrixError(
        `Row ${i + 1} has ${out[i]!.length} entries but row 1 has ${width}. Rows must be the same length.`,
      );
    }
  }
  return out;
}

export const rows = (m: Matrix): number => m.length;
export const cols = (m: Matrix): number => m[0]?.length ?? 0;
export const clone = (m: Matrix): Matrix => m.map((r) => [...r]);

export function identity(n: number): Matrix {
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
}

/** Trim floating-point noise so 0.9999999999999998 prints as 1. */
export function tidy(x: number): number {
  if (!Number.isFinite(x)) return x;
  const r = Math.round(x);
  if (Math.abs(x - r) < 1e-10) return r === 0 ? 0 : r;
  return Number(x.toPrecision(12));
}

export const tidyMatrix = (m: Matrix): Matrix => m.map((r) => r.map(tidy));

export function formatMatrix(m: Matrix): string {
  const cells = m.map((r) => r.map((v) => String(tidy(v))));
  const widths: number[] = [];
  for (const row of cells) {
    row.forEach((c, j) => {
      widths[j] = Math.max(widths[j] ?? 0, c.length);
    });
  }
  return cells.map((r) => r.map((c, j) => c.padStart(widths[j] ?? 0)).join("  ")).join("\n");
}

export function multiply(a: Matrix, b: Matrix): Matrix {
  if (cols(a) !== rows(b)) {
    throw new MatrixError(
      `Cannot multiply ${rows(a)}x${cols(a)} by ${rows(b)}x${cols(b)}: ` +
        `the first matrix's column count must equal the second's row count.`,
    );
  }
  const out: Matrix = Array.from({ length: rows(a) }, () => new Array(cols(b)).fill(0));
  for (let i = 0; i < rows(a); i++) {
    for (let k = 0; k < cols(a); k++) {
      const aik = a[i]![k]!;
      if (aik === 0) continue;
      for (let j = 0; j < cols(b); j++) out[i]![j]! += aik * b[k]![j]!;
    }
  }
  return out;
}

export function transpose(m: Matrix): Matrix {
  return Array.from({ length: cols(m) }, (_, j) => Array.from({ length: rows(m) }, (_, i) => m[i]![j]!));
}

export function add(a: Matrix, b: Matrix, sign = 1): Matrix {
  if (rows(a) !== rows(b) || cols(a) !== cols(b)) {
    throw new MatrixError(
      `Cannot add a ${rows(a)}x${cols(a)} and a ${rows(b)}x${cols(b)} matrix: shapes must match.`,
    );
  }
  return a.map((r, i) => r.map((v, j) => v + sign * b[i]![j]!));
}

export interface Elimination {
  matrix: Matrix;
  rank: number;
  /** Product of pivots, sign-adjusted for row swaps. Square inputs only. */
  determinant: number | null;
  pivotColumns: number[];
  steps: string[];
}

/**
 * Gauss-Jordan elimination to reduced row echelon form with partial pivoting.
 * Partial pivoting (taking the largest-magnitude pivot) is not optional here:
 * without it, a matrix like [[1e-18, 1], [1, 1]] loses all precision.
 */
export function rref(input: Matrix, { trace = false }: { trace?: boolean } = {}): Elimination {
  const m = clone(input);
  const R = rows(m);
  const C = cols(m);
  const steps: string[] = [];
  const pivotColumns: number[] = [];
  let swaps = 0;
  let pivotProduct = 1;
  let row = 0;

  for (let col = 0; col < C && row < R; col++) {
    let best = row;
    for (let r = row + 1; r < R; r++) {
      if (Math.abs(m[r]![col]!) > Math.abs(m[best]![col]!)) best = r;
    }
    if (Math.abs(m[best]![col]!) < 1e-12) continue;

    if (best !== row) {
      [m[row], m[best]] = [m[best]!, m[row]!];
      swaps++;
      if (trace) steps.push(`Swap R${row + 1} and R${best + 1}`);
    }

    const pivot = m[row]![col]!;
    pivotProduct *= pivot;
    pivotColumns.push(col);

    if (pivot !== 1) {
      for (let j = 0; j < C; j++) m[row]![j]! /= pivot;
      if (trace) steps.push(`R${row + 1} = R${row + 1} / ${tidy(pivot)}`);
    }

    for (let r = 0; r < R; r++) {
      if (r === row) continue;
      const factor = m[r]![col]!;
      if (Math.abs(factor) < 1e-14) continue;
      for (let j = 0; j < C; j++) m[r]![j]! -= factor * m[row]![j]!;
      if (trace) steps.push(`R${r + 1} = R${r + 1} - (${tidy(factor)}) * R${row + 1}`);
    }
    row++;
  }

  const square = R === C;
  const determinant = square ? (pivotColumns.length < R ? 0 : pivotProduct * (swaps % 2 ? -1 : 1)) : null;

  return { matrix: tidyMatrix(m), rank: pivotColumns.length, determinant, pivotColumns, steps };
}

export function determinant(m: Matrix): number {
  if (rows(m) !== cols(m)) {
    throw new MatrixError(`Only a square matrix has a determinant; this one is ${rows(m)}x${cols(m)}.`);
  }
  const det = rref(m).determinant;
  return tidy(det ?? 0);
}

export function inverse(m: Matrix): Matrix {
  const n = rows(m);
  if (n !== cols(m)) {
    throw new MatrixError(`Only a square matrix can be inverted; this one is ${n}x${cols(m)}.`);
  }
  // Augment with the identity and reduce: [A | I] -> [I | A^-1].
  const aug = m.map((r, i) => [...r, ...identity(n)[i]!]);
  const { matrix, pivotColumns } = rref(aug);

  // A is invertible iff elimination finds n pivots in the LEFT block. Testing
  // the augmented matrix's total rank instead is wrong: for a singular A, the
  // elimination happily takes a pivot from the identity block and reports full
  // rank. [[1,2],[2,4]] augments to rank 2 that way and returns nonsense.
  const leftRank = pivotColumns.filter((c) => c < n).length;
  if (leftRank < n) {
    throw new MatrixError(
      `This matrix is singular (rank ${leftRank} of ${n}), so it has no inverse. ` +
        `Its determinant is 0.`,
    );
  }
  return tidyMatrix(matrix.map((r) => r.slice(n)));
}

/**
 * Real eigenvalues via the unshifted QR algorithm on a Hessenberg-free dense
 * matrix. Converges for symmetric and most well-conditioned inputs; complex
 * pairs are reported as unresolved rather than silently wrong.
 */
export function eigenvalues(m: Matrix, iterations = 500): { real: number[]; complexPairs: number } {
  const n = rows(m);
  if (n !== cols(m)) throw new MatrixError("Eigenvalues require a square matrix.");
  let a = clone(m);

  for (let it = 0; it < iterations; it++) {
    const { q, r } = qrDecompose(a);
    a = multiply(r, q);
  }

  const real: number[] = [];
  let complexPairs = 0;
  let i = 0;
  while (i < n) {
    const sub = i + 1 < n ? Math.abs(a[i + 1]![i]!) : 0;
    if (sub < 1e-7) {
      real.push(tidy(a[i]![i]!));
      i++;
    } else {
      // A 2x2 block that refuses to decouple: either a complex pair or a real
      // pair the unshifted iteration cannot separate. Solve the block directly.
      const p = a[i]![i]!;
      const q2 = a[i]![i + 1]!;
      const r2 = a[i + 1]![i]!;
      const s = a[i + 1]![i + 1]!;
      const tr = p + s;
      const det = p * s - q2 * r2;
      const disc = tr * tr - 4 * det;
      if (disc >= 0) {
        const root = Math.sqrt(disc);
        real.push(tidy((tr + root) / 2), tidy((tr - root) / 2));
      } else {
        complexPairs++;
      }
      i += 2;
    }
  }
  return { real: real.sort((x, y) => y - x), complexPairs };
}

/** Gram-Schmidt QR. Adequate at the sizes this tool accepts. */
function qrDecompose(a: Matrix): { q: Matrix; r: Matrix } {
  const n = rows(a);
  const q: Matrix = Array.from({ length: n }, () => new Array(n).fill(0));
  const r: Matrix = Array.from({ length: n }, () => new Array(n).fill(0));

  for (let j = 0; j < n; j++) {
    const v: number[] = Array.from({ length: n }, (_, i) => a[i]![j]!);
    for (let k = 0; k < j; k++) {
      let dot = 0;
      for (let i = 0; i < n; i++) dot += q[i]![k]! * a[i]![j]!;
      r[k]![j] = dot;
      for (let i = 0; i < n; i++) v[i]! -= dot * q[i]![k]!;
    }
    let norm = 0;
    for (let i = 0; i < n; i++) norm += v[i]! * v[i]!;
    norm = Math.sqrt(norm);
    r[j]![j] = norm;
    for (let i = 0; i < n; i++) q[i]![j] = norm < 1e-14 ? 0 : v[i]! / norm;
  }
  return { q, r };
}

/** Solve Ax = b. Returns null when the system is inconsistent. */
export function solve(a: Matrix, b: number[]): { solution: number[] | null; note: string } {
  const n = rows(a);
  if (b.length !== n) {
    throw new MatrixError(`The right-hand side has ${b.length} entries but the matrix has ${n} rows.`);
  }
  const aug = a.map((r, i) => [...r, b[i]!]);
  const { matrix, pivotColumns } = rref(aug);
  const varCount = cols(a);

  // A pivot in the augmented column means a row reading 0 = nonzero.
  if (pivotColumns.includes(varCount)) {
    return { solution: null, note: "This system is inconsistent - it has no solution." };
  }
  // Count pivots among the coefficient columns only - see the note in inverse().
  const coefficientRank = pivotColumns.filter((c) => c < varCount).length;
  if (coefficientRank < varCount) {
    return {
      solution: null,
      note: `This system is underdetermined (rank ${coefficientRank}, ${varCount} unknowns), so it has infinitely many solutions.`,
    };
  }
  const solution = matrix.slice(0, varCount).map((r) => tidy(r[varCount]!));
  return { solution, note: "Unique solution." };
}
