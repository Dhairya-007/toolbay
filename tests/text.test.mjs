const E = await import("@toolbay/engines");
let pass=0, fail=0;
const chk=(n,ok,x="")=>{ok?pass++:(fail++,console.log("FAIL",n,x));};
const enc = new TextEncoder();

// --- MD5 against RFC 1321 test vectors ---
const MD5 = [
  ["", "d41d8cd98f00b204e9800998ecf8427e"],
  ["a", "0cc175b9c0f1b6a831c399e269772661"],
  ["abc", "900150983cd24fb0d6963f7d28e17f72"],
  ["message digest", "f96b697d7cb7938d525a2f31aaf161d0"],
  ["abcdefghijklmnopqrstuvwxyz", "c3fcd3d76192e4007dfb496cca67e13b"],
  ["ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", "d174ab98d277d9f5a5611c2c9f419d9f"],
  ["12345678901234567890123456789012345678901234567890123456789012345678901234567890", "57edf4a22be3c955ac49da2e2107b67a"],
];
for (const [input, want] of MD5) {
  const got = await E.hashBytes(enc.encode(input), "MD5");
  chk(`md5("${input.slice(0,18)}")`, got === want, `got ${got}`);
}
// multi-block + exact-block-boundary lengths
for (const n of [55, 56, 57, 63, 64, 65, 119, 120, 128, 1000]) {
  const got = await E.hashBytes(enc.encode("x".repeat(n)), "MD5");
  chk(`md5 len ${n} is 32 hex`, /^[0-9a-f]{32}$/.test(got), got);
}
// known long vector
chk("md5 1000 a's", await E.hashBytes(enc.encode("a".repeat(1000)), "MD5") === "cabe45dcc9ae5b66ba86600cca6b8ba8");

// --- SHA via SubtleCrypto ---
chk("sha256 abc", await E.hashBytes(enc.encode("abc"), "SHA-256") === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
chk("sha1 abc",   await E.hashBytes(enc.encode("abc"), "SHA-1")   === "a9993e364706816aba3e25717850c26c9cd0d89d");
chk("sha512 abc", (await E.hashBytes(enc.encode("abc"), "SHA-512")).startsWith("ddaf35a193617aba"));

// --- Base64 round trips incl. non-ASCII ---
for (const s of ["", "a", "ab", "abc", "hello world", "é", "日本語", "🎉 emoji", "a".repeat(5000)]) {
  chk(`b64 roundtrip ${JSON.stringify(s.slice(0,12))}`, E.decodeBase64(E.encodeBase64(s)) === s);
}
chk("b64 known", E.encodeBase64("hello") === "aGVsbG8=");
chk("b64 urlsafe no padding", !E.encodeBase64("hello world!!", true).includes("="));
chk("b64 urlsafe roundtrip", E.decodeBase64(E.encodeBase64("??>>??", true)) === "??>>??");
try { E.decodeBase64("a"); chk("b64 rejects impossible length", false); } catch { pass++; }
try { E.decodeBase64("!!!!"); chk("b64 rejects garbage", false); } catch { pass++; }

// --- URL + HTML ---
chk("url component", E.encodeUrl("a b&c=d", true) === "a%20b%26c%3Dd");
chk("url roundtrip", E.decodeUrl(E.encodeUrl("héllo wörld/?x=1", true), true) === "héllo wörld/?x=1");
try { E.decodeUrl("%ZZ", true); chk("url rejects bad escape", false); } catch(e) { chk("url rejects bad escape", /percent-escape/.test(e.message)); }
chk("html escape", E.escapeHtml('<a href="x">&</a>') === "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
chk("html roundtrip", E.unescapeHtml(E.escapeHtml('<b>"x" & \'y\'</b>')) === '<b>"x" & \'y\'</b>');
chk("html double-decode guard", E.unescapeHtml("&amp;lt;") === "&lt;");

// --- JSON errors point at the right line ---
try { E.parseJson('{\n  "a": 1,\n  "b": }\n}'); chk("json rejects", false); }
catch(e){ chk("json error has line", e.detail && e.detail.line >= 1, JSON.stringify(e.detail)); }
chk("json format", E.formatJson('{"b":1,"a":2}', 2).includes('\n  "b"'));
chk("json minify", E.minifyJson('{ "a" : [1, 2] }') === '{"a":[1,2]}');
chk("json sortKeys", JSON.stringify(E.sortKeys({b:1,a:{d:1,c:2}})) === '{"a":{"c":2,"d":1},"b":1}');
const st = E.inspectJson({a:[1,2,{b:"x"}],c:null,d:true});
chk("json stats", st.arrays===1 && st.objects===2 && st.nulls===1 && st.booleans===1, JSON.stringify(st));

// --- JWT ---
const mk = (h,p) => `${E.encodeBase64(JSON.stringify(h),true)}.${E.encodeBase64(JSON.stringify(p),true)}.sig`;
const future = Math.floor(Date.now()/1000) + 3600;
const past   = Math.floor(Date.now()/1000) - 3600;
const ok = E.decodeJwt(mk({alg:"HS256",typ:"JWT"},{sub:"123",exp:future,iat:past}));
chk("jwt header", ok.header.alg === "HS256");
chk("jwt payload", ok.payload.sub === "123");
chk("jwt timing rows", ok.timing.length === 2, JSON.stringify(ok.timing));
chk("jwt not expired", ok.warnings.length === 0, JSON.stringify(ok.warnings));
const dead = E.decodeJwt(mk({alg:"HS256"},{exp:past}));
chk("jwt expired warned", dead.warnings.some(w=>/expired/.test(w)), JSON.stringify(dead.warnings));
const none = E.decodeJwt(mk({alg:"none"},{sub:"x"}));
chk("jwt alg none warned", none.warnings.some(w=>/unsigned/.test(w)));
chk("jwt strips Bearer", E.decodeJwt("Bearer " + mk({alg:"HS256"},{a:1})).payload.a === 1);
chk("jwt ms timestamps", E.decodeJwt(mk({alg:"HS256"},{exp:future*1000})).timing[0].iso.startsWith("20"));
try { E.decodeJwt("a.b"); chk("jwt rejects 2 parts", false); } catch(e){ chk("jwt rejects 2 parts", /three/.test(e.message)); }

// --- UUID ---
const u4 = E.uuidV4();
chk("uuid v4 shape", /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(u4), u4);
const u7 = E.uuidV7();
chk("uuid v7 shape", /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(u7), u7);
chk("uuid v4 unique", new Set(Array.from({length:500},()=>E.uuidV4())).size === 500);
// v7 must sort by creation time
const a7 = E.uuidV7(); await new Promise(r=>setTimeout(r,3)); const b7 = E.uuidV7();
chk("uuid v7 sorts chronologically", a7 < b7, `${a7} vs ${b7}`);

// --- passwords ---
const opts = {length:24, lower:true, upper:true, digits:true, symbols:true, avoidAmbiguous:false};
const pw = E.generatePassword(opts);
chk("password length", pw.length === 24, pw);
chk("password unique", new Set(Array.from({length:200},()=>E.generatePassword(opts))).size === 200);
chk("ambiguous excluded", !/[Il1O0o]/.test(E.generatePassword({...opts, avoidAmbiguous:true, length:400})));
chk("digits only", /^[0-9]+$/.test(E.generatePassword({length:40,lower:false,upper:false,digits:true,symbols:false,avoidAmbiguous:false})));
try { E.generatePassword({...opts, lower:false,upper:false,digits:false,symbols:false}); chk("empty set rejected", false);} catch { pass++; }
chk("entropy maths", Math.round(E.passwordEntropy(16, 64)) === 96);
chk("crack time scales", /universe|years/.test(E.crackTime(128)), E.crackTime(128));
chk("weak is instant", E.crackTime(20) === "instantly", E.crackTime(20));
// distribution: no character should dominate a large sample
const big = E.generatePassword({length:20000,lower:true,upper:false,digits:false,symbols:false,avoidAmbiguous:false});
const counts = {}; for (const c of big) counts[c]=(counts[c]||0)+1;
const vals = Object.values(counts);
chk("rejection sampling is unbiased", Math.max(...vals)/Math.min(...vals) < 1.35, `spread ${Math.max(...vals)}/${Math.min(...vals)}`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
