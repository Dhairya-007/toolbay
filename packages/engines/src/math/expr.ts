/**
 * A small expression engine: tokenizer, recursive-descent parser, evaluator,
 * symbolic differentiator and numeric root finder.
 *
 * Written from scratch rather than wrapping `eval` or a CAS. Two reasons, and
 * the first is the important one:
 *
 *   1. `eval` on user input is an arbitrary-code-execution hole. ToolForge
 *      ships as a desktop app with filesystem access, so an expression field
 *      that reaches the JS evaluator would be a genuine vulnerability, not a
 *      theoretical one. This parser can only ever produce a number.
 *   2. An AST lets us differentiate symbolically and show the steps, which is
 *      the thing a student actually wants from a "solver".
 *
 * Grammar, loosest to tightest:
 *
 *   expr    := term (('+' | '-') term)*
 *   term    := unary (('*' | '/' | '%' | implicit) unary)*
 *   unary   := ('-' | '+') unary | power
 *   power   := postfix ('^' unary)?          -- right associative
 *   postfix := primary '!'*
 *   primary := number | constant | variable | func '(' args ')' | '(' expr ')'
 */

export type Node =
  | { kind: "num"; value: number }
  | { kind: "var"; name: string }
  | { kind: "bin"; op: "+" | "-" | "*" | "/" | "^" | "%"; left: Node; right: Node }
  | { kind: "neg"; arg: Node }
  | { kind: "fact"; arg: Node }
  | { kind: "call"; name: string; args: Node[] };

/**
 * Prototype-safe membership test.
 *
 * `"constructor" in {}` is `true`, and so is `"toString" in FUNCTIONS`. Using a
 * bare `in` here let an expression resolve inherited Object.prototype members:
 * `constructor` evaluated to a function object, and the unknown-function guard
 * in the parser accepted `toString(1)`. Every lookup against a user-supplied or
 * literal-object table goes through this instead.
 */
function has(table: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(table, key);
}

export const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
  phi: (1 + Math.sqrt(5)) / 2,
};

type Fn = { arity: number | "any"; apply: (args: number[]) => number };

export const FUNCTIONS: Record<string, Fn> = {
  sin: { arity: 1, apply: ([x]) => Math.sin(x!) },
  cos: { arity: 1, apply: ([x]) => Math.cos(x!) },
  tan: { arity: 1, apply: ([x]) => Math.tan(x!) },
  asin: { arity: 1, apply: ([x]) => Math.asin(x!) },
  acos: { arity: 1, apply: ([x]) => Math.acos(x!) },
  atan: { arity: 1, apply: ([x]) => Math.atan(x!) },
  atan2: { arity: 2, apply: ([y, x]) => Math.atan2(y!, x!) },
  sinh: { arity: 1, apply: ([x]) => Math.sinh(x!) },
  cosh: { arity: 1, apply: ([x]) => Math.cosh(x!) },
  tanh: { arity: 1, apply: ([x]) => Math.tanh(x!) },
  ln: { arity: 1, apply: ([x]) => Math.log(x!) },
  log: { arity: "any", apply: (a) => (a.length === 2 ? Math.log(a[0]!) / Math.log(a[1]!) : Math.log10(a[0]!)) },
  log2: { arity: 1, apply: ([x]) => Math.log2(x!) },
  exp: { arity: 1, apply: ([x]) => Math.exp(x!) },
  sqrt: { arity: 1, apply: ([x]) => Math.sqrt(x!) },
  cbrt: { arity: 1, apply: ([x]) => Math.cbrt(x!) },
  abs: { arity: 1, apply: ([x]) => Math.abs(x!) },
  sign: { arity: 1, apply: ([x]) => Math.sign(x!) },
  floor: { arity: 1, apply: ([x]) => Math.floor(x!) },
  ceil: { arity: 1, apply: ([x]) => Math.ceil(x!) },
  round: { arity: "any", apply: (a) => (a.length === 2 ? roundTo(a[0]!, a[1]!) : Math.round(a[0]!)) },
  trunc: { arity: 1, apply: ([x]) => Math.trunc(x!) },
  min: { arity: "any", apply: (a) => Math.min(...a) },
  max: { arity: "any", apply: (a) => Math.max(...a) },
  hypot: { arity: "any", apply: (a) => Math.hypot(...a) },
  gcd: { arity: "any", apply: (a) => a.reduce((x, y) => gcd(x, y)) },
  lcm: { arity: "any", apply: (a) => a.reduce((x, y) => (x * y) / gcd(x, y)) },
  mean: { arity: "any", apply: (a) => a.reduce((x, y) => x + y, 0) / a.length },
  sum: { arity: "any", apply: (a) => a.reduce((x, y) => x + y, 0) },
  deg: { arity: 1, apply: ([x]) => (x! * 180) / Math.PI },
  rad: { arity: 1, apply: ([x]) => (x! * Math.PI) / 180 },
};

function roundTo(x: number, places: number): number {
  const f = 10 ** places;
  return Math.round(x * f) / f;
}

function gcd(a: number, b: number): number {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b) [a, b] = [b, a % b];
  return a;
}

/* ---------------------------------------------------------------- tokenize */

type Token =
  | { t: "num"; v: number; at: number }
  | { t: "name"; v: string; at: number }
  | { t: "op"; v: string; at: number };

export class ExprError extends Error {
  /** Character offset in the source, for caret placement in the UI. */
  readonly position: number;

  constructor(message: string, position: number) {
    super(message);
    this.name = "ExprError";
    this.position = position;
  }
}

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (c === " " || c === "\t" || c === "\n" || c === "\r") {
      i++;
      continue;
    }
    if (c >= "0" && c <= "9") {
      const start = i;
      while (i < src.length && /[0-9]/.test(src[i]!)) i++;
      if (src[i] === ".") {
        i++;
        while (i < src.length && /[0-9]/.test(src[i]!)) i++;
      }
      if (src[i] === "e" || src[i] === "E") {
        const save = i;
        i++;
        if (src[i] === "+" || src[i] === "-") i++;
        if (/[0-9]/.test(src[i] ?? "")) {
          while (i < src.length && /[0-9]/.test(src[i]!)) i++;
        } else {
          i = save; // "2e" followed by a name: treat `e` as the constant
        }
      }
      out.push({ t: "num", v: Number(src.slice(start, i)), at: start });
      continue;
    }
    if (c === "." && /[0-9]/.test(src[i + 1] ?? "")) {
      const start = i;
      i++;
      while (i < src.length && /[0-9]/.test(src[i]!)) i++;
      out.push({ t: "num", v: Number(src.slice(start, i)), at: start });
      continue;
    }
    if (/[a-zA-Z_]/.test(c)) {
      const start = i;
      while (i < src.length && /[a-zA-Z0-9_]/.test(src[i]!)) i++;
      out.push({ t: "name", v: src.slice(start, i), at: start });
      continue;
    }
    if ("+-*/^%(),!".includes(c)) {
      // Accept ** as an alias for ^, which people type out of habit.
      if (c === "*" && src[i + 1] === "*") {
        out.push({ t: "op", v: "^", at: i });
        i += 2;
        continue;
      }
      out.push({ t: "op", v: c, at: i });
      i++;
      continue;
    }
    throw new ExprError(`Unexpected character "${c}"`, i);
  }
  return out;
}

/* ------------------------------------------------------------------- parse */

export function parse(src: string): Node {
  const tokens = tokenize(src);
  let p = 0;

  const peek = (): Token | undefined => tokens[p];
  const atOp = (v: string): boolean => {
    const t = tokens[p];
    return !!t && t.t === "op" && t.v === v;
  };
  const eat = (v: string): boolean => {
    if (atOp(v)) {
      p++;
      return true;
    }
    return false;
  };
  const expect = (v: string): void => {
    if (!eat(v)) {
      const t = peek();
      throw new ExprError(`Expected "${v}"`, t ? t.at : src.length);
    }
  };

  function parseExpr(): Node {
    let left = parseTerm();
    for (;;) {
      if (eat("+")) left = { kind: "bin", op: "+", left, right: parseTerm() };
      else if (eat("-")) left = { kind: "bin", op: "-", left, right: parseTerm() };
      else return left;
    }
  }

  function parseTerm(): Node {
    let left = parseUnary();
    for (;;) {
      if (eat("*")) left = { kind: "bin", op: "*", left, right: parseUnary() };
      else if (eat("/")) left = { kind: "bin", op: "/", left, right: parseUnary() };
      else if (eat("%")) left = { kind: "bin", op: "%", left, right: parseUnary() };
      else {
        // Implicit multiplication: 2x, 3(x+1), 2sin(x), (a)(b).
        const t = peek();
        const implicit =
          !!t && (t.t === "num" || t.t === "name" || (t.t === "op" && t.v === "("));
        if (!implicit) return left;
        left = { kind: "bin", op: "*", left, right: parseUnary() };
      }
    }
  }

  function parseUnary(): Node {
    if (eat("-")) return { kind: "neg", arg: parseUnary() };
    if (eat("+")) return parseUnary();
    return parsePower();
  }

  function parsePower(): Node {
    const base = parsePostfix();
    // Right-associative, and binds tighter than unary minus on the right:
    // 2^-3 parses, and 2^3^2 is 2^(3^2).
    if (eat("^")) return { kind: "bin", op: "^", left: base, right: parseUnary() };
    return base;
  }

  function parsePostfix(): Node {
    let node = parsePrimary();
    while (eat("!")) node = { kind: "fact", arg: node };
    return node;
  }

  function parsePrimary(): Node {
    const t = peek();
    if (!t) throw new ExprError("Unexpected end of expression", src.length);

    if (t.t === "num") {
      p++;
      return { kind: "num", value: t.v };
    }

    if (t.t === "name") {
      p++;
      const lower = t.v.toLowerCase();
      if (atOp("(")) {
        if (!has(FUNCTIONS, lower)) throw new ExprError(`Unknown function "${t.v}"`, t.at);
        p++;
        const args: Node[] = [];
        if (!atOp(")")) {
          args.push(parseExpr());
          while (eat(",")) args.push(parseExpr());
        }
        expect(")");
        const fn = FUNCTIONS[lower]!;
        if (fn.arity !== "any" && args.length !== fn.arity) {
          throw new ExprError(
            `${t.v} takes ${fn.arity} argument${fn.arity === 1 ? "" : "s"}, got ${args.length}`,
            t.at,
          );
        }
        return { kind: "call", name: lower, args };
      }
      if (has(CONSTANTS, lower)) return { kind: "num", value: CONSTANTS[lower]! };
      return { kind: "var", name: t.v };
    }

    if (t.t === "op" && t.v === "(") {
      p++;
      const inner = parseExpr();
      expect(")");
      return inner;
    }

    throw new ExprError(`Unexpected "${t.v}"`, t.at);
  }

  const ast = parseExpr();
  if (p < tokens.length) {
    const t = tokens[p]!;
    throw new ExprError(`Unexpected "${t.t === "num" ? t.v : t.v}" after a complete expression`, t.at);
  }
  return ast;
}

/* ---------------------------------------------------------------- evaluate */

export function evaluate(node: Node, vars: Record<string, number> = {}): number {
  switch (node.kind) {
    case "num":
      return node.value;
    case "var": {
      const key = node.name;
      if (has(vars, key)) return assertNumber(vars[key], key);
      const lower = key.toLowerCase();
      if (has(vars, lower)) return assertNumber(vars[lower], lower);
      if (has(CONSTANTS, lower)) return CONSTANTS[lower]!;
      throw new ExprError(`"${key}" has no value. Define it, or remove it.`, 0);
    }
    case "neg":
      return -evaluate(node.arg, vars);
    case "fact":
      return factorial(evaluate(node.arg, vars));
    case "bin": {
      const a = evaluate(node.left, vars);
      const b = evaluate(node.right, vars);
      switch (node.op) {
        case "+": return a + b;
        case "-": return a - b;
        case "*": return a * b;
        case "/": return a / b;
        case "%": return a % b;
        case "^": return a ** b;
      }
    }
    // eslint-disable-next-line no-fallthrough
    case "call": {
      if (!has(FUNCTIONS, node.name)) {
        throw new ExprError(`Unknown function "${node.name}"`, 0);
      }
      return FUNCTIONS[node.name]!.apply(node.args.map((a) => evaluate(a, vars)));
    }
  }
}

/**
 * A variables map is built from user-typed "x = 3" lines, so a value may be
 * absent or non-numeric. Returning it unchecked would let a non-number escape
 * into arithmetic and surface as a confusing NaN much later.
 */
function assertNumber(v: unknown, key: string): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  throw new ExprError(`"${key}" is not set to a finite number`, 0);
}

function factorial(n: number): number {
  if (n < 0 || !Number.isInteger(n)) {
    // Extend to the reals via the gamma function so 0.5! is not an error.
    return gamma(n + 1);
  }
  if (n > 170) return Infinity;
  let acc = 1;
  for (let i = 2; i <= n; i++) acc *= i;
  return acc;
}

/** Lanczos approximation; good to ~15 significant figures. */
function gamma(z: number): number {
  const g = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  z -= 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < g.length; i++) x += g[i]! / (z + i + 1);
  const t = z + g.length - 0.5;
  return Math.sqrt(2 * Math.PI) * t ** (z + 0.5) * Math.exp(-t) * x;
}

/* ---------------------------------------------------------- differentiate */

const NUM = (value: number): Node => ({ kind: "num", value });

/** Symbolic derivative with respect to `v`. Result is passed through simplify. */
export function differentiate(node: Node, v: string): Node {
  switch (node.kind) {
    case "num":
      return NUM(0);
    case "var":
      return NUM(node.name === v ? 1 : 0);
    case "neg":
      return simplify({ kind: "neg", arg: differentiate(node.arg, v) });
    case "fact":
      throw new ExprError("The factorial is not differentiable in this tool", 0);
    case "bin": {
      const { op, left: f, right: g } = node;
      const df = differentiate(f, v);
      const dg = differentiate(g, v);
      switch (op) {
        case "+":
        case "-":
          return simplify({ kind: "bin", op, left: df, right: dg });
        case "*":
          // (fg)' = f'g + fg'
          return simplify({
            kind: "bin",
            op: "+",
            left: { kind: "bin", op: "*", left: df, right: g },
            right: { kind: "bin", op: "*", left: f, right: dg },
          });
        case "/":
          // (f/g)' = (f'g - fg') / g^2
          return simplify({
            kind: "bin",
            op: "/",
            left: {
              kind: "bin",
              op: "-",
              left: { kind: "bin", op: "*", left: df, right: g },
              right: { kind: "bin", op: "*", left: f, right: dg },
            },
            right: { kind: "bin", op: "^", left: g, right: NUM(2) },
          });
        case "^": {
          // Constant exponent is the common case: n*f^(n-1)*f'
          if (g.kind === "num") {
            return simplify({
              kind: "bin",
              op: "*",
              left: {
                kind: "bin",
                op: "*",
                left: NUM(g.value),
                right: { kind: "bin", op: "^", left: f, right: NUM(g.value - 1) },
              },
              right: df,
            });
          }
          // General case: f^g * (g'*ln f + g*f'/f)
          return simplify({
            kind: "bin",
            op: "*",
            left: node,
            right: {
              kind: "bin",
              op: "+",
              left: { kind: "bin", op: "*", left: dg, right: { kind: "call", name: "ln", args: [f] } },
              right: {
                kind: "bin",
                op: "*",
                left: g,
                right: { kind: "bin", op: "/", left: df, right: f },
              },
            },
          });
        }
        case "%":
          throw new ExprError("The modulo operator is not differentiable", 0);
      }
    }
    // eslint-disable-next-line no-fallthrough
    case "call": {
      const u = node.args[0]!;
      const du = differentiate(u, v);
      const chain = (outer: Node): Node =>
        simplify({ kind: "bin", op: "*", left: outer, right: du });

      switch (node.name) {
        case "sin":
          return chain({ kind: "call", name: "cos", args: [u] });
        case "cos":
          return chain({ kind: "neg", arg: { kind: "call", name: "sin", args: [u] } });
        case "tan":
          return chain({
            kind: "bin",
            op: "/",
            left: NUM(1),
            right: { kind: "bin", op: "^", left: { kind: "call", name: "cos", args: [u] }, right: NUM(2) },
          });
        case "exp":
          return chain(node);
        case "ln":
          return chain({ kind: "bin", op: "/", left: NUM(1), right: u });
        case "log":
          if (node.args.length === 1) {
            return chain({
              kind: "bin",
              op: "/",
              left: NUM(1),
              right: { kind: "bin", op: "*", left: u, right: { kind: "call", name: "ln", args: [NUM(10)] } },
            });
          }
          throw new ExprError("log with an explicit base is not differentiated here", 0);
        case "sqrt":
          return chain({
            kind: "bin",
            op: "/",
            left: NUM(1),
            right: { kind: "bin", op: "*", left: NUM(2), right: { kind: "call", name: "sqrt", args: [u] } },
          });
        case "sinh":
          return chain({ kind: "call", name: "cosh", args: [u] });
        case "cosh":
          return chain({ kind: "call", name: "sinh", args: [u] });
        case "tanh":
          return chain({
            kind: "bin",
            op: "-",
            left: NUM(1),
            right: { kind: "bin", op: "^", left: { kind: "call", name: "tanh", args: [u] }, right: NUM(2) },
          });
        case "abs":
          return chain({ kind: "call", name: "sign", args: [u] });
        case "asin":
          return chain({
            kind: "bin",
            op: "/",
            left: NUM(1),
            right: {
              kind: "call",
              name: "sqrt",
              args: [{ kind: "bin", op: "-", left: NUM(1), right: { kind: "bin", op: "^", left: u, right: NUM(2) } }],
            },
          });
        case "atan":
          return chain({
            kind: "bin",
            op: "/",
            left: NUM(1),
            right: { kind: "bin", op: "+", left: NUM(1), right: { kind: "bin", op: "^", left: u, right: NUM(2) } },
          });
        default:
          throw new ExprError(`No derivative rule for "${node.name}"`, 0);
      }
    }
  }
}

/** Constant folding plus the identity rules that make output readable. */
export function simplify(node: Node): Node {
  switch (node.kind) {
    case "num":
    case "var":
      return node;
    case "neg": {
      const a = simplify(node.arg);
      if (a.kind === "num") return NUM(-a.value);
      if (a.kind === "neg") return a.arg;
      return { kind: "neg", arg: a };
    }
    case "fact":
      return { kind: "fact", arg: simplify(node.arg) };
    case "call": {
      const args = node.args.map(simplify);
      if (args.every((a) => a.kind === "num") && has(FUNCTIONS, node.name)) {
        try {
          return NUM(FUNCTIONS[node.name]!.apply(args.map((a) => (a as { value: number }).value)));
        } catch {
          /* leave symbolic */
        }
      }
      return { kind: "call", name: node.name, args };
    }
    case "bin": {
      const l = simplify(node.left);
      const r = simplify(node.right);
      const isNum = (n: Node, v: number) => n.kind === "num" && n.value === v;

      if (l.kind === "num" && r.kind === "num") {
        const folded = evaluate({ kind: "bin", op: node.op, left: l, right: r });
        if (Number.isFinite(folded)) return NUM(folded);
      }

      switch (node.op) {
        case "+":
          if (isNum(l, 0)) return r;
          if (isNum(r, 0)) return l;
          if (r.kind === "neg") return simplify({ kind: "bin", op: "-", left: l, right: r.arg });
          break;
        case "-":
          if (isNum(r, 0)) return l;
          if (isNum(l, 0)) return simplify({ kind: "neg", arg: r });
          break;
        case "*":
          if (isNum(l, 0) || isNum(r, 0)) return NUM(0);
          if (isNum(l, 1)) return r;
          if (isNum(r, 1)) return l;
          if (isNum(l, -1)) return simplify({ kind: "neg", arg: r });
          if (isNum(r, -1)) return simplify({ kind: "neg", arg: l });
          break;
        case "/":
          if (isNum(r, 1)) return l;
          if (isNum(l, 0)) return NUM(0);
          break;
        case "^":
          if (isNum(r, 0)) return NUM(1);
          if (isNum(r, 1)) return l;
          if (isNum(l, 1)) return NUM(1);
          break;
      }
      return { kind: "bin", op: node.op, left: l, right: r };
    }
  }
}

/* ------------------------------------------------------------------ format */

const PRECEDENCE: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2, "%": 2, "^": 3 };

export function format(node: Node): string {
  const go = (n: Node, parentPrec: number, isRight: boolean): string => {
    switch (n.kind) {
      case "num": {
        const v = n.value;
        if (Number.isInteger(v) && Math.abs(v) < 1e15) return String(v);
        return String(Number(v.toPrecision(12)));
      }
      case "var":
        return n.name;
      case "neg":
        return parentPrec > 1 ? `(-${go(n.arg, 4, false)})` : `-${go(n.arg, 4, false)}`;
      case "fact":
        return `${go(n.arg, 4, false)}!`;
      case "call":
        return `${n.name}(${n.args.map((a) => go(a, 0, false)).join(", ")})`;
      case "bin": {
        const prec = PRECEDENCE[n.op]!;
        const left = go(n.left, prec, false);
        const right = go(n.right, prec, true);
        const op = n.op === "^" ? "^" : ` ${n.op} `;
        const body = `${left}${op}${right}`;
        // Parenthesise when the parent binds tighter, or equally tight on the
        // side where the operator does not associate.
        const needs =
          prec < parentPrec ||
          (prec === parentPrec && isRight && (n.op === "-" || n.op === "/" || n.op === "%"));
        return needs ? `(${body})` : body;
      }
    }
  };
  return go(node, 0, false);
}

/* -------------------------------------------------------------- root find */

/**
 * Find real roots of f(x) = 0 on an interval by scanning for sign changes and
 * bisecting each one. Robust and derivative-free, which matters because the
 * expression may not be differentiable.
 */
export function findRoots(
  f: (x: number) => number,
  lo: number,
  hi: number,
  samples = 2000,
): number[] {
  const roots: number[] = [];
  const step = (hi - lo) / samples;
  let prevX = lo;
  let prevY = safe(f, lo);

  for (let i = 1; i <= samples; i++) {
    const x = lo + i * step;
    const y = safe(f, x);

    if (y === 0 && Number.isFinite(y)) {
      pushRoot(roots, x);
    } else if (
      Number.isFinite(prevY) &&
      Number.isFinite(y) &&
      Math.sign(prevY) !== Math.sign(y) &&
      prevY !== 0
    ) {
      pushRoot(roots, bisect(f, prevX, x));
    }
    prevX = x;
    prevY = y;
  }
  return roots;
}

function safe(f: (x: number) => number, x: number): number {
  try {
    const v = f(x);
    return typeof v === "number" ? v : NaN;
  } catch {
    return NaN;
  }
}

function bisect(f: (x: number) => number, a: number, b: number): number {
  let fa = safe(f, a);
  for (let i = 0; i < 100; i++) {
    const mid = (a + b) / 2;
    const fm = safe(f, mid);
    if (fm === 0 || Math.abs(b - a) < 1e-14) return mid;
    if (Math.sign(fm) === Math.sign(fa)) {
      a = mid;
      fa = fm;
    } else {
      b = mid;
    }
  }
  return (a + b) / 2;
}

/** Collapse roots that are the same to within tolerance, and tidy near-integers. */
function pushRoot(roots: number[], x: number): void {
  const snapped = Math.abs(x - Math.round(x)) < 1e-9 ? Math.round(x) : x;
  if (roots.some((r) => Math.abs(r - snapped) < 1e-7)) return;
  roots.push(snapped);
}
