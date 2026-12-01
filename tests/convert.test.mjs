const E = await import("@toolbay/engines");
let pass=0, fail=0;
const chk=(n,ok,x="")=>{ok?pass++:(fail++,console.log("FAIL",n,x));};

/* ---- number base ---- */
const b = E.convertBase("255", 10);
chk("255 hex", b.hex==="FF", b.hex);
chk("255 binary", b.binary==="11111111");
chk("255 octal", b.octal==="377");
chk("255 bits", b.bits===8, b.bits);
chk("hex in", E.convertBase("ff",16).decimal==="255");
chk("0x prefix stripped", E.convertBase("0xFF",16).decimal==="255");
chk("binary in", E.convertBase("1010",2).decimal==="10");
chk("negative", E.convertBase("-42",10).hex==="-2A", E.convertBase("-42",10).hex);
chk("zero", E.convertBase("0",10).decimal==="0");
// BigInt: a 64-bit value must not lose low digits the way Number would
const big = E.convertBase("9007199254740993", 10);
chk("beyond Number.MAX_SAFE_INTEGER", big.decimal==="9007199254740993", big.decimal);
chk("huge hex round trip", E.convertBase(E.convertBase("18446744073709551615",10).hex,16).decimal==="18446744073709551615");
try{E.convertBase("9",2);chk("rejects bad digit",false);}catch(e){chk("rejects bad digit",/not a valid digit/.test(e.message));}
chk("separators ignored", E.convertBase("1_000_000",10).decimal==="1000000");

/* ---- markdown ---- */
const md = E.markdownToHtml;
chk("heading", md("# Title")==="<h1>Title</h1>");
chk("bold", md("**x**").includes("<strong>x</strong>"));
chk("italic", md("a *x* b").includes("<em>x</em>"));
chk("inline code", md("`y`").includes("<code>y</code>"));
chk("link", md("[t](https://x.com)").includes('<a href="https://x.com"'));
chk("ul", md("- a\n- b").includes("<ul>\n<li>a</li>\n<li>b</li>\n</ul>"));
chk("ol", md("1. a\n2. b").includes("<ol>"));
chk("blockquote", md("> q").includes("<blockquote>"));
chk("hr", md("---").includes("<hr>"));
chk("fence", md("```js\nlet a=1;\n```").includes('<pre><code class="language-js">'));
chk("table", md("| a | b |\n|---|---|\n| 1 | 2 |").includes("<th>a</th>"));
chk("paragraph joins lines", md("one\ntwo").includes("<p>one two</p>"));
// XSS: raw HTML must be escaped, including inside code fences
chk("escapes script", !md("<script>alert(1)</script>").includes("<script>"), md("<script>alert(1)</script>"));
chk("escapes in fence", !md("```\n<script>x</script>\n```").includes("<script>"));
chk("escapes in link text", md("[<b>x</b>](http://y)").includes("&lt;b&gt;"));

/* ---- cron ---- */
const c = E.parseCron("0 9 * * 1-5");
chk("cron 5 fields", c.fields.length===5);
chk("cron next runs", c.nextRuns.length===5, c.nextRuns.length);
chk("cron weekday meaning", /Mon/.test(c.fields[4].meaning), c.fields[4].meaning);
chk("cron every-15", /every 15 minutes/.test(E.parseCron("*/15 * * * *").fields[0].meaning));
chk("cron named month", E.parseCron("0 0 1 Jan *").fields[3].meaning==="Jan", E.parseCron("0 0 1 Jan *").fields[3].meaning);
try{E.parseCron("* * *");chk("cron rejects 3 fields",false);}catch(e){chk("cron rejects 3 fields",/five fields/.test(e.message));}
try{E.parseCron("70 * * * *");chk("cron rejects out of range",false);}catch(e){chk("cron rejects out of range",/between 0 and 59/.test(e.message));}
// the OR rule: dom AND dow both restricted means either may match
const or = E.parseCron("0 0 13 * 5");
chk("cron dom/dow OR rule", or.nextRuns.length===5);
chk("cron midnight-only runs are midnight", E.parseCron("0 0 * * *").nextRuns.every(r=>/00:00/.test(r)), E.parseCron("0 0 * * *").nextRuns[0]);

/* ---- dotenv ---- */
const env = E.envToJson('# c\nFOO=bar\nexport BAZ="hello world"\nQUX=\'single\'\nNUM=42\nWITH_HASH=val # trailing');
chk("env basic", env.FOO==="bar");
chk("env export prefix", env.BAZ==="hello world");
chk("env single quotes", env.QUX==="single");
chk("env strips trailing comment", env.WITH_HASH==="val", JSON.stringify(env.WITH_HASH));
chk("env skips comments", !("#c" in env));
chk("env->json->env round trip", E.envToJson(E.jsonToEnv({FOO:"bar",N:1})).FOO==="bar");
chk("json->env quotes spaces", E.jsonToEnv({A:"x y"})==='A="x y"');
chk("json->env uppercases keys", E.jsonToEnv({myKey:"v"}).startsWith("MYKEY="));
try{E.envToJson("nothing here");chk("env rejects empty",false);}catch{pass++;}
try{E.jsonToEnv([1,2]);chk("json->env rejects array",false);}catch(e){chk("json->env rejects array",/object/.test(e.message));}

/* ---- json to types ---- */
const ts = E.jsonToTypes({id:1,name:"x",tags:["a"],nested:{ok:true},nothing:null});
chk("types has interface", ts.includes("export interface Root"), ts.slice(0,60));
chk("types number", /id: number/.test(ts));
chk("types string array", /tags: string\[\]/.test(ts), ts);
chk("types nested interface", /nested: Nested/.test(ts), ts);
chk("types null optional", /nothing\?: null/.test(ts), ts);
chk("mixed array union", /\(number \| string\)\[\]/.test(E.jsonToTypes({x:[1,"a"]})), E.jsonToTypes({x:[1,"a"]}));
chk("primitive root", E.jsonToTypes(42).includes("export type Root = number"));

/* ---- lines ---- */
const L = (i,o)=>E.processLines(i,{trim:false,dropEmpty:false,caseSensitive:true,sort:"none",dedupe:false,numbered:false,...o});
chk("dedupe", L("a\nb\na",{dedupe:true}).lines.join()==="a,b");
chk("dedupe case-insensitive", L("a\nA",{dedupe:true,caseSensitive:false}).lines.length===1);
chk("sort alpha", L("c\na\nb",{sort:"alpha"}).lines.join()==="a,b,c");
chk("sort natural numbers", L("item 10\nitem 9",{sort:"alpha"}).lines[0]==="item 9", L("item 10\nitem 9",{sort:"alpha"}).lines[0]);
chk("sort length", L("ccc\na\nbb",{sort:"length"}).lines.join()==="a,bb,ccc");
chk("reverse", L("a\nb\nc",{sort:"reverse"}).lines.join()==="c,b,a");
chk("drop empty", L("a\n\nb",{dropEmpty:true}).lines.length===2);
chk("trim", L("  a  ",{trim:true}).lines[0]==="a");
chk("numbered", L("a\nb",{numbered:true}).lines[0]==="1. a");
chk("shuffle preserves set", (()=>{const r=L("a\nb\nc\nd\ne",{sort:"shuffle"});return r.lines.slice().sort().join()==="a,b,c,d,e";})());
chk("removed count", L("a\na\nb",{dedupe:true}).removed===1);

/* ---- find replace ---- */
chk("plain replace", E.findReplace("a b a","a","X",{regex:false,caseSensitive:true,wholeWord:false}).output==="X b X");
chk("replace count", E.findReplace("aaa","a","b",{regex:false,caseSensitive:true,wholeWord:false}).count===3);
chk("case insensitive", E.findReplace("A a","a","x",{regex:false,caseSensitive:false,wholeWord:false}).count===2);
chk("whole word", E.findReplace("cat cats","cat","dog",{regex:false,caseSensitive:true,wholeWord:true}).output==="dog cats");
chk("escapes regex chars when literal", E.findReplace("a.b","a.b","x",{regex:false,caseSensitive:true,wholeWord:false}).output==="x");
chk("literal dot does not match any char", E.findReplace("axb","a.b","y",{regex:false,caseSensitive:true,wholeWord:false}).count===0);
chk("regex backreference", E.findReplace("john smith","(\\w+) (\\w+)","$2 $1",{regex:true,caseSensitive:true,wholeWord:false}).output==="smith john");
try{E.findReplace("x","([","y",{regex:true,caseSensitive:true,wholeWord:false});chk("rejects bad regex",false);}catch(e){chk("rejects bad regex",/not valid/.test(e.message));}

/* ---- pdf ---- */
const jpegMagic = new Uint8Array([0xff,0xd8,0xff,0xe0,0,0x10,0x4a,0x46,0x49,0x46,0,1,1,0,0,1,0,1,0,0,0xff,0xd9]);
const pdf = E.imagesToPdf([{jpeg:jpegMagic,width:100,height:200}],"fit");
const txt = new TextDecoder("latin1").decode(pdf);
chk("pdf header", txt.startsWith("%PDF-1.4"));
chk("pdf eof", txt.trimEnd().endsWith("%%EOF"));
chk("pdf has catalog", txt.includes("/Type /Catalog"));
chk("pdf page count", txt.includes("/Count 1"));
chk("pdf mediabox matches image", txt.includes("/MediaBox [0 0 100.00 200.00]"), /MediaBox[^\]]*\]/.exec(txt)?.[0]);
chk("pdf embeds jpeg", txt.includes("/Filter /DCTDecode"));
chk("pdf xref present", txt.includes("xref") && txt.includes("startxref"));
// the xref offset must actually point at the xref table
const m = /startxref\n(\d+)/.exec(txt);
chk("pdf startxref offset correct", m && txt.slice(Number(m[1]), Number(m[1])+4)==="xref", m && JSON.stringify(txt.slice(Number(m[1]),Number(m[1])+8)));
const multi = E.imagesToPdf([{jpeg:jpegMagic,width:10,height:10},{jpeg:jpegMagic,width:20,height:20}],"a4",36);
chk("pdf multipage", new TextDecoder("latin1").decode(multi).includes("/Count 2"));
chk("pdf a4 mediabox", new TextDecoder("latin1").decode(multi).includes("595.28 841.89"));
try{E.imagesToPdf([],"fit");chk("pdf rejects empty",false);}catch{pass++;}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
