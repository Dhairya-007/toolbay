/**
 * Ciphers, radix conversion, HMAC and invisible-character detection.
 *
 * The HMAC vectors are the published RFC 2202 / RFC 4231 ones. A hash function
 * that is subtly wrong still returns a plausible-looking hex string, so the
 * only real test is a value computed by someone else.
 */
const E = "@toolbay/engines";
const {
  caesar, atbash, crackCaesar, toMorse, fromMorse, morseUnsupported,
  textToBinary, binaryToText, hexDump, hmac, findInvisible, extract,
} = await import(E);

let pass = 0, fail = 0;
function chk(name, got, want) {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else { fail++; console.log(`FAIL ${name}:\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
}
function throws(name, fn) {
  try { fn(); fail++; console.log(`FAIL ${name}: expected a throw`); } catch { pass++; }
}

/* ------------------------------------------------------------ caesar */

chk("rot13", caesar("Hello, World!", 13), "Uryyb, Jbeyq!");
chk("rot13 is its own inverse", caesar(caesar("Attack at dawn", 13), 13), "Attack at dawn");
chk("shift wraps", caesar("xyz", 3), "abc");
chk("case preserved", caesar("AbC", 1), "BcD");
chk("negative shift", caesar("abc", -1), "zab");
chk("shift over 26 normalises", caesar("abc", 29), caesar("abc", 3));
chk("non-letters untouched", caesar("a-1 b!", 1), "b-1 c!");
chk("zero shift is identity", caesar("Hello", 0), "Hello");

chk("atbash", atbash("abc xyz"), "zyx cba");
chk("atbash is its own inverse", atbash(atbash("Hello, World!")), "Hello, World!");
chk("atbash case preserved", atbash("AbZ"), "ZyA");

// Chi-squared should put the real plaintext first on a reasonable sample.
const secret = caesar("the quick brown fox jumps over the lazy dog every single day", 7);
chk("crack finds the shift", crackCaesar(secret)[0].shift, 7);
chk("crack returns all 26", crackCaesar(secret).length, 26);
chk("crack is sorted ascending", crackCaesar(secret).every((r, i, a) => i === 0 || a[i - 1].score <= r.score), true);

/* ------------------------------------------------------------- morse */

chk("morse sos", toMorse("SOS"), "... --- ...");
chk("morse word break", toMorse("hi there"), ".... .. / - .... . .-. .");
chk("morse round trip", fromMorse(toMorse("hello world")), "hello world");
chk("morse digits", toMorse("42"), "....- ..---");
chk("morse decodes wide spacing", fromMorse(".... ..    - .... . .-. ."), "hi there");
chk("morse unsupported listed", morseUnsupported("hi #~"), ["#", "~"]);
chk("morse unsupported ignores spaces", morseUnsupported("a b"), []);
throws("morse rejects unwritable text", () => toMorse("###"));
chk("morse unknown symbol decodes to ?", fromMorse("........"), "?");

/* ------------------------------------------------------------ binary */

chk("to binary", textToBinary("Hi", "binary", " "), "01001000 01101001");
chk("to hex", textToBinary("Hi", "hex", " "), "48 69");
chk("to decimal", textToBinary("Hi", "decimal", " "), "72 105");
chk("to octal", textToBinary("Hi", "octal", " "), "110 151");
chk("binary round trip", binaryToText(textToBinary("Hello", "binary", " "), "binary"), "Hello");
chk("hex round trip", binaryToText(textToBinary("Hello", "hex", " "), "hex"), "Hello");
chk("decimal round trip", binaryToText(textToBinary("Hello", "decimal", " "), "decimal"), "Hello");
chk("octal round trip", binaryToText(textToBinary("Hello", "octal", " "), "octal"), "Hello");

// UTF-8, not UTF-16: the euro sign is three bytes, each in range.
chk("utf-8 bytes not code units", textToBinary("€", "hex", " "), "e2 82 ac");
chk("utf-8 round trip", binaryToText("e2 82 ac", "hex"), "€");
chk("astral round trip", binaryToText(textToBinary("\u{1F600}", "hex", " "), "hex"), "\u{1F600}");
chk("separator-free hex", binaryToText("48656c6c6f", "hex"), "Hello");
chk("0x prefix tolerated", binaryToText("0x48656c6c6f", "hex"), "Hello");
chk("comma separated", binaryToText("72,101,108,108,111", "decimal"), "Hello");
throws("byte above 255 rejected", () => binaryToText("300", "decimal"));
throws("non-numeric token rejected", () => binaryToText("zz", "hex"));

/* ----------------------------------------------------------- hexdump */

const dump = hexDump(new TextEncoder().encode("Hello, hex dump!"), 8);
chk("dump offsets", dump.split("\n").map((l) => l.slice(0, 8)), ["00000000", "00000008"]);
chk("dump ascii gutter", dump.split("\n")[0].endsWith("|Hello, h|"), true);
chk("dump hides unprintables", hexDump(new Uint8Array([0x00, 0x41, 0x7f]), 8).endsWith("|.A.|"), true);
// A short final row must still line the gutter up with the one above it.
const ragged = hexDump(new Uint8Array([1, 2, 3]), 8).split("\n")[0];
chk("short row still aligned", ragged.indexOf("|"), dump.split("\n")[0].indexOf("|"));
chk("empty input gives empty dump", hexDump(new Uint8Array(0)), "");

/* -------------------------------------------------------------- hmac */

// RFC 2202 test case 2 and RFC 4231 test case 2.
chk("hmac-sha1 rfc2202", await hmac("what do ya want for nothing?", "Jefe", "SHA-1"),
  "effcdf6ae5eb2fa2d27416d5f184df9c259a7c79");
chk("hmac-sha256 rfc4231", await hmac("what do ya want for nothing?", "Jefe", "SHA-256"),
  "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
chk("hmac-sha512 rfc4231", await hmac("what do ya want for nothing?", "Jefe", "SHA-512"),
  "164b7a7bfcf819e2e395fbe73b56e0a387bd64222e831fd610270cd7ea250554" +
  "9758bf75c05a994a6d034f65f8f0e6fdcaeab1a34d4a6b4b636e070a38bce737");
chk("hmac differs by key", (await hmac("x", "a", "SHA-256")) === (await hmac("x", "b", "SHA-256")), false);
chk("hmac length sha384", (await hmac("x", "k", "SHA-384")).length, 96);

/* ------------------------------------------------------- invisibles */

const spiked = "he​llo﻿ wor­ld";
const report = findInvisible(spiked);
chk("invisible total", report.total, 3);
chk("invisible cleaned", report.cleaned, "hello world");
chk("invisible named", report.found.map((f) => f.code).sort(), ["U+00AD", "U+200B", "U+FEFF"]);
chk("clean text reports nothing", findInvisible("hello").total, 0);
chk("clean text is unchanged", findInvisible("hello").cleaned, "hello");
chk("invisible counts repeats", findInvisible("a​b​c").found[0].count, 2);
chk("bidi override caught", findInvisible("a‮b").total, 1);

/* ---------------------------------------------------------- extract */

chk("extract emails", extract("mail a@b.com and c@d.co.uk now", "emails", true), ["a@b.com", "c@d.co.uk"]);
chk("extract urls", extract("see https://a.test/x and http://b.test", "urls", true),
  ["https://a.test/x", "http://b.test"]);
chk("url stops at markdown bracket", extract("[x](https://a.test/p) y", "urls", true), ["https://a.test/p"]);
chk("extract ipv4", extract("10.0.0.1 and 255.255.255.255", "ipv4", true), ["10.0.0.1", "255.255.255.255"]);
chk("ipv4 rejects out of range", extract("999.1.1.1", "ipv4", true), []);
chk("extract hashtags", extract("#one and #two-three", "hashtags", true), ["#one", "#two-three"]);
chk("extract hex colours", extract("#fff and #ff00aa", "hexColors", true), ["#fff", "#ff00aa"]);
chk("extract dates", extract("2026-01-02 and 3/4/26", "dates", true), ["2026-01-02", "3/4/26"]);
chk("unique removes repeats", extract("a@b.com a@b.com", "emails", true), ["a@b.com"]);
chk("non-unique keeps repeats", extract("a@b.com a@b.com", "emails", false), ["a@b.com", "a@b.com"]);
throws("unknown pattern rejected", () => extract("x", "nope", true));
// An inherited key is truthy, so a truthiness check alone would let it through
// and silently return no matches. Same class of bug as the expression evaluator.
for (const probe of ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"]) {
  throws(`inherited key rejected: ${probe}`, () => extract("x", probe, true));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
