/**
 * Flattening, unflattening and structural comparison of JSON values.
 *
 * All three are things a text editor cannot do. A line diff of two JSON
 * documents reports every line changed when a formatter reordered the keys,
 * and reports nothing useful when one value moved three levels deeper. A
 * structural comparison answers the question actually being asked: which
 * paths differ, and how.
 */

export type FlatStyle = "bracket" | "dot";

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Sets a key without invoking the `__proto__` setter.
 *
 * `obj["__proto__"] = v` does not create a property - it replaces the object's
 * prototype, and the key is silently lost. Every object built here is keyed by
 * document content, and `__proto__` is a legal JSON key, so plain assignment is
 * never safe in this file.
 *
 * `defineProperty` defines rather than assigns, so it has no such behaviour.
 */
export function setJsonKey(
  target: Record<string, unknown>,
  key: string,
  value: unknown,
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

/** A key that needs bracket-and-quote notation rather than a bare dot. */
const SAFE_KEY = /^[A-Za-z_$][\w$]*$/;

function joinKey(base: string, key: string, style: FlatStyle): string {
  if (base === "") {
    return style === "dot" || SAFE_KEY.test(key) ? key : `[${JSON.stringify(key)}]`;
  }
  if (style === "dot") return `${base}.${key}`;
  return SAFE_KEY.test(key) ? `${base}.${key}` : `${base}[${JSON.stringify(key)}]`;
}

function joinIndex(base: string, index: number, style: FlatStyle): string {
  if (style === "dot") return base === "" ? String(index) : `${base}.${index}`;
  return `${base}[${index}]`;
}

/**
 * Collapses nested JSON into one level of `path -> scalar`.
 *
 * Empty objects and arrays are kept as values rather than vanishing, because
 * dropping them makes the result unflatten into a different document.
 */
export function flattenJson(value: unknown, style: FlatStyle = "bracket"): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  const walk = (node: unknown, path: string, depth: number): void => {
    if (depth > 512) {
      throw new Error("This document is nested more than 512 levels deep.");
    }
    if (Array.isArray(node)) {
      if (node.length === 0) {
        setJsonKey(out, path === "" ? "[]" : path, []);
        return;
      }
      node.forEach((item, i) => walk(item, joinIndex(path, i, style), depth + 1));
      return;
    }
    if (isPlainObject(node)) {
      const keys = Object.keys(node);
      if (keys.length === 0) {
        setJsonKey(out, path === "" ? "{}" : path, {});
        return;
      }
      for (const key of keys) walk(node[key], joinKey(path, key, style), depth + 1);
      return;
    }
    setJsonKey(out, path === "" ? "." : path, node);
  };

  walk(value, "", 0);
  return out;
}

/** One step of a parsed path: an object key or an array index. */
type Step = { kind: "key"; key: string } | { kind: "index"; index: number };

/**
 * Splits a flattened path back into steps.
 *
 * Handles `a.b[0]`, `a["odd key"].b` and the dot style's `a.b.0`. In dot style
 * a numeric segment is ambiguous - it could be an object key `"0"` or an array
 * index - and is treated as an index, which is the overwhelmingly common case.
 */
export function parseFlatPath(path: string, style: FlatStyle = "bracket"): Step[] {
  const steps: Step[] = [];
  let i = 0;

  const pushKey = (key: string) => {
    if (style === "dot" && /^\d+$/.test(key)) steps.push({ kind: "index", index: Number(key) });
    else steps.push({ kind: "key", key });
  };

  let buffer = "";
  while (i < path.length) {
    const ch = path[i]!;

    if (ch === ".") {
      if (buffer !== "") {
        pushKey(buffer);
        buffer = "";
      }
      i++;
      continue;
    }

    if (ch === "[") {
      if (buffer !== "") {
        pushKey(buffer);
        buffer = "";
      }
      const close = path.indexOf("]", i);
      if (close < 0) throw new Error(`Path "${path}" has an unclosed bracket.`);
      const inner = path.slice(i + 1, close);
      if (/^\d+$/.test(inner)) {
        steps.push({ kind: "index", index: Number(inner) });
      } else if (inner.startsWith('"')) {
        try {
          steps.push({ kind: "key", key: JSON.parse(inner) as string });
        } catch {
          throw new Error(`Path "${path}" has a bracket that is neither an index nor a quoted key.`);
        }
      } else {
        steps.push({ kind: "key", key: inner });
      }
      i = close + 1;
      continue;
    }

    buffer += ch;
    i++;
  }

  if (buffer !== "") pushKey(buffer);
  return steps;
}

/** Rebuilds nested JSON from a flattened map. */
export function unflattenJson(
  flat: Record<string, unknown>,
  style: FlatStyle = "bracket",
): unknown {
  const keys = Object.keys(flat);
  if (keys.length === 0) return {};
  if (keys.length === 1 && (keys[0] === "." || keys[0] === "{}" || keys[0] === "[]")) {
    const only = keys[0]!;
    return only === "{}" ? {} : only === "[]" ? [] : flat[only];
  }

  // The root's shape is decided by the first step of the first path.
  const firstSteps = parseFlatPath(keys[0]!, style);
  let root: unknown = firstSteps[0]?.kind === "index" ? [] : {};

  for (const path of keys) {
    const steps = parseFlatPath(path, style);
    if (steps.length === 0) continue;

    let node = root;
    for (let s = 0; s < steps.length; s++) {
      const step = steps[s]!;
      const last = s === steps.length - 1;
      const nextIsIndex = !last && steps[s + 1]!.kind === "index";

      if (step.kind === "index") {
        if (!Array.isArray(node)) {
          throw new Error(
            `Path "${path}" expects an array at step ${s + 1}, but a mapping is already there.`,
          );
        }
        if (last) node[step.index] = flat[path];
        else {
          node[step.index] ??= nextIsIndex ? [] : {};
          node = node[step.index];
        }
        continue;
      }

      if (Array.isArray(node) || !isPlainObject(node)) {
        throw new Error(
          `Path "${path}" expects a mapping at step ${s + 1}, but an array is already there.`,
        );
      }
      // Through hasOwnProperty, because these keys come from the document
      // being converted and `constructor` is a legal JSON key.
      if (last) setJsonKey(node, step.key, flat[path]);
      else {
        if (!Object.prototype.hasOwnProperty.call(node, step.key)) {
          setJsonKey(node, step.key, nextIsIndex ? [] : {});
        }
        node = node[step.key];
      }
    }
  }

  return root;
}

/**
 * Keys that dot style cannot represent unambiguously.
 *
 * In dot style a key containing a `.` flattens to a path indistinguishable
 * from a nested one, and a key that is all digits is indistinguishable from an
 * array index. Both unflatten into a different document. Bracket style quotes
 * such keys and has neither problem.
 *
 * Reported rather than rejected: flattening is often a one-way operation - a
 * listing to read or grep - where the ambiguity does not matter. The tools call
 * this and say so when it does.
 */
export function dotStyleAmbiguities(value: unknown): string[] {
  const found = new Set<string>();

  const walk = (node: unknown, depth: number): void => {
    if (depth > 512) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    if (isPlainObject(node)) {
      for (const key of Object.keys(node)) {
        if (key.includes(".") || /^\d+$/.test(key)) found.add(key);
        walk(node[key], depth + 1);
      }
    }
  };

  walk(value, 0);
  return [...found];
}

/* ------------------------------------------------------------------ diff */

export type ChangeKind = "added" | "removed" | "changed" | "type";

export interface JsonChange {
  readonly path: string;
  readonly kind: ChangeKind;
  readonly before?: unknown;
  readonly after?: unknown;
}

export interface JsonDiffResult {
  readonly changes: JsonChange[];
  readonly added: number;
  readonly removed: number;
  readonly changed: number;
  readonly identical: boolean;
}

const MISSING = Symbol("missing");

function typeName(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
}

/**
 * Compares two JSON values structurally.
 *
 * Arrays are compared by index rather than matched up by content. Index
 * comparison reports an insertion at the front as "everything changed", which
 * is wrong-looking but honest; content matching would need a heuristic for
 * what counts as the same element, and a wrong guess there is worse than a
 * noisy-but-literal answer.
 */
export function diffJson(before: unknown, after: unknown): JsonDiffResult {
  const changes: JsonChange[] = [];

  const walk = (a: unknown, b: unknown, path: string, depth: number): void => {
    if (depth > 512) return;
    if (a === MISSING) {
      changes.push({ path, kind: "added", after: b });
      return;
    }
    if (b === MISSING) {
      changes.push({ path, kind: "removed", before: a });
      return;
    }

    const ta = typeName(a);
    const tb = typeName(b);
    if (ta !== tb) {
      changes.push({ path, kind: "type", before: a, after: b });
      return;
    }

    if (Array.isArray(a) && Array.isArray(b)) {
      const n = Math.max(a.length, b.length);
      for (let i = 0; i < n; i++) {
        walk(
          i < a.length ? a[i] : MISSING,
          i < b.length ? b[i] : MISSING,
          `${path}[${i}]`,
          depth + 1,
        );
      }
      return;
    }

    if (isPlainObject(a) && isPlainObject(b)) {
      // Union of both key sets, in a stable order: a's keys then b's new ones.
      const keys = [...Object.keys(a), ...Object.keys(b).filter((k) => !Object.prototype.hasOwnProperty.call(a, k))];
      for (const key of keys) {
        const child = path === "" ? key : `${path}.${key}`;
        walk(
          Object.prototype.hasOwnProperty.call(a, key) ? a[key] : MISSING,
          Object.prototype.hasOwnProperty.call(b, key) ? b[key] : MISSING,
          child,
          depth + 1,
        );
      }
      return;
    }

    // Both scalars of the same type. NaN is worth treating as equal to itself
    // here; a diff that reports a number as changed from NaN to NaN is noise.
    const same = a === b || (typeof a === "number" && typeof b === "number" && Number.isNaN(a) && Number.isNaN(b));
    if (!same) changes.push({ path, kind: "changed", before: a, after: b });
  };

  walk(before, after, "", 0);

  return {
    changes,
    added: changes.filter((c) => c.kind === "added").length,
    removed: changes.filter((c) => c.kind === "removed").length,
    changed: changes.filter((c) => c.kind === "changed" || c.kind === "type").length,
    identical: changes.length === 0,
  };
}

/** A readable report, one line per change. */
export function formatJsonDiff(result: JsonDiffResult): string {
  if (result.identical) return "The two documents are structurally identical.";

  const show = (v: unknown): string => {
    const s = JSON.stringify(v) ?? "undefined";
    return s.length > 80 ? `${s.slice(0, 77)}...` : s;
  };

  return result.changes
    .map((c) => {
      const at = c.path === "" ? "(root)" : c.path;
      switch (c.kind) {
        case "added":
          return `+ ${at} = ${show(c.after)}`;
        case "removed":
          return `- ${at} was ${show(c.before)}`;
        case "type":
          return `~ ${at} ${typeName(c.before)} -> ${typeName(c.after)}: ${show(c.before)} -> ${show(c.after)}`;
        default:
          return `~ ${at} ${show(c.before)} -> ${show(c.after)}`;
      }
    })
    .join("\n");
}
