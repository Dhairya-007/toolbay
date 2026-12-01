/**
 * Encoders and decoders: Base64 (standard and URL-safe), URL percent-encoding,
 * HTML entities, and JWT inspection.
 *
 * All of them operate on bytes via TextEncoder rather than on UTF-16 code
 * units, because `btoa("é")` throws and `btoa(unescape(encodeURIComponent(s)))`
 * - the usual workaround - relies on a function deprecated for twenty years.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: false });

export function bytesToBase64(bytes: Uint8Array, urlSafe = false): string {
  let binary = "";
  // Chunked: String.fromCharCode(...bytes) overflows the call stack somewhere
  // around a hundred thousand arguments.
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  const b64 = btoa(binary);
  return urlSafe ? b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : b64;
}

export function base64ToBytes(input: string): Uint8Array {
  // Accept either alphabet, and restore padding the URL-safe form drops.
  let s = input.trim().replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  const pad = s.length % 4;
  if (pad === 2) s += "==";
  else if (pad === 3) s += "=";
  else if (pad === 1) throw new Error("This is not valid Base64 - its length is impossible.");

  let binary: string;
  try {
    binary = atob(s);
  } catch {
    throw new Error("This is not valid Base64. Check for stray characters.");
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export const encodeBase64 = (text: string, urlSafe = false): string =>
  bytesToBase64(encoder.encode(text), urlSafe);

export const decodeBase64 = (b64: string): string => decoder.decode(base64ToBytes(b64));

/* ------------------------------------------------------------------- URL */

export function encodeUrl(text: string, component: boolean): string {
  return component ? encodeURIComponent(text) : encodeURI(text);
}

export function decodeUrl(text: string, component: boolean): string {
  try {
    return component ? decodeURIComponent(text) : decodeURI(text);
  } catch {
    throw new Error("This contains an invalid percent-escape, such as a lone % or %ZZ.");
  }
}

/* ------------------------------------------------------------------ HTML */

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]!);
}

export function unescapeHtml(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    // Ampersand last, or "&amp;lt;" would decode twice.
    .replace(/&amp;/g, "&");
}

/* ------------------------------------------------------------------- JWT */

export interface JwtParts {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
  /** Claims rendered as human dates, with expiry worked out. */
  timing: Array<{ claim: string; raw: number; iso: string; note: string }>;
  warnings: string[];
}

const TIME_CLAIMS: Record<string, string> = {
  exp: "Expires",
  iat: "Issued at",
  nbf: "Not valid before",
  auth_time: "Authenticated at",
  updated_at: "Updated at",
};

export function decodeJwt(token: string): JwtParts {
  const t = token.trim().replace(/^Bearer\s+/i, "");
  const parts = t.split(".");
  if (parts.length !== 3) {
    throw new Error(
      `A JWT has three dot-separated parts; this has ${parts.length}. ` +
        `If you copied it from a header, drop the "Bearer " prefix.`,
    );
  }

  const readPart = (part: string, name: string): Record<string, unknown> => {
    let json: string;
    try {
      json = decoder.decode(base64ToBytes(part));
    } catch {
      throw new Error(`The ${name} is not valid Base64URL.`);
    }
    try {
      const parsed: unknown = JSON.parse(json);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("not an object");
      }
      return parsed as Record<string, unknown>;
    } catch {
      throw new Error(`The ${name} decoded, but it is not a JSON object.`);
    }
  };

  const header = readPart(parts[0]!, "header");
  const payload = readPart(parts[1]!, "payload");

  const now = Math.floor(Date.now() / 1000);
  const timing: JwtParts["timing"] = [];
  const warnings: string[] = [];

  for (const [claim, label] of Object.entries(TIME_CLAIMS)) {
    const raw = payload[claim];
    if (typeof raw !== "number") continue;
    // Tokens in the wild sometimes carry milliseconds. 10^11 seconds is the
    // year 5138, so anything larger is certainly milliseconds.
    const seconds = raw > 1e11 ? Math.floor(raw / 1000) : raw;
    const delta = seconds - now;
    const human =
      Math.abs(delta) < 60
        ? `${Math.abs(delta)}s ${delta < 0 ? "ago" : "from now"}`
        : Math.abs(delta) < 3600
          ? `${Math.round(Math.abs(delta) / 60)}m ${delta < 0 ? "ago" : "from now"}`
          : Math.abs(delta) < 86400
            ? `${Math.round(Math.abs(delta) / 3600)}h ${delta < 0 ? "ago" : "from now"}`
            : `${Math.round(Math.abs(delta) / 86400)}d ${delta < 0 ? "ago" : "from now"}`;

    timing.push({ claim: `${label} (${claim})`, raw, iso: new Date(seconds * 1000).toISOString(), note: human });

    if (claim === "exp" && delta < 0) warnings.push(`This token expired ${human}.`);
    if (claim === "nbf" && delta > 0) warnings.push(`This token is not valid for another ${human}.`);
  }

  if (header["alg"] === "none") {
    warnings.push('The algorithm is "none", meaning the token is unsigned. Never trust one.');
  }

  return { header, payload, signature: parts[2]!, timing, warnings };
}
