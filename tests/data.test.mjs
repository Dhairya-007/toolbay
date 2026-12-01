const E = await import("@toolbay/engines");
let pass=0, fail=0;
const chk=(n,ok,x="")=>{ok?pass++:(fail++,console.log("FAIL",n,x));};
const near=(a,b,t=0.01)=>Math.abs(a-b)<=t;

/* ---------------- colour ---------------- */
chk("hex6", JSON.stringify(E.parseColor("#3b82f6"))==='{"r":59,"g":130,"b":246,"a":1}');
chk("hex3 expands", JSON.stringify(E.parseColor("#abc"))===JSON.stringify(E.parseColor("#aabbcc")));
chk("hex8 alpha", near(E.parseColor("#ff000080").a, 0.502, 0.01));
chk("rgb() spaces", JSON.stringify(E.parseColor("rgb(59 130 246)"))==='{"r":59,"g":130,"b":246,"a":1}');
chk("rgb() commas", JSON.stringify(E.parseColor("rgb(59, 130, 246)"))==='{"r":59,"g":130,"b":246,"a":1}');
chk("named", E.colorToHex(E.parseColor("red"))==="#ff0000");
try{E.parseColor("notacolour");chk("rejects nonsense",false);}catch(e){chk("rejects nonsense",/not a colour/.test(e.message));}

// hsl round trip across the hue circle
let hslOk = true;
for (const hex of ["#3b82f6","#ff0000","#00ff00","#0000ff","#808080","#ffffff","#000000","#f59e0b","#8b5cf6"]) {
  const rgb = E.parseColor(hex);
  const {h,s,l} = E.rgbToHsl(rgb);
  const back = E.hslToRgb(h, s/100, l/100);
  if (Math.abs(back.r-rgb.r)>2||Math.abs(back.g-rgb.g)>2||Math.abs(back.b-rgb.b)>2) { hslOk=false; console.log("  hsl drift",hex,back); }
}
chk("hsl round trips", hslOk);

// oklch round trip
let okOk = true;
for (const hex of ["#3b82f6","#e23c17","#ffffff","#000000","#22c55e","#a855f7"]) {
  const rgb = E.parseColor(hex);
  const {l,c,h} = E.rgbToOklch(rgb);
  const back = E.oklchToRgb(l,c,h);
  if (Math.abs(back.r-rgb.r)>2||Math.abs(back.g-rgb.g)>2||Math.abs(back.b-rgb.b)>2) { okOk=false; console.log("  oklch drift",hex,back); }
}
chk("oklch round trips", okOk);

// WCAG against values the spec itself fixes
chk("black on white = 21", near(E.contrastRatio(E.parseColor("#000"),E.parseColor("#fff")), 21, 0.01));
chk("white on white = 1", near(E.contrastRatio(E.parseColor("#fff"),E.parseColor("#fff")), 1, 0.001));
chk("symmetric", near(E.contrastRatio(E.parseColor("#333"),E.parseColor("#fff")), E.contrastRatio(E.parseColor("#fff"),E.parseColor("#333"))));
const v = E.wcag(E.parseColor("#767676"), E.parseColor("#ffffff"));
chk("#767676 on white is the AA boundary", v.aaNormal && near(v.ratio,4.54,0.05), v.ratio);
const bad = E.wcag(E.parseColor("#aaaaaa"), E.parseColor("#ffffff"));
chk("light grey fails", !bad.aaNormal && /Fails|large text/.test(bad.summary), bad.summary);
const fixed = E.suggestAccessible(E.parseColor("#aaaaaa"), E.parseColor("#ffffff"));
chk("suggestion reaches AA", fixed && E.contrastRatio(fixed, E.parseColor("#ffffff"))>=4.5, fixed&&E.colorToHex(fixed));

/* ---------------- CSV ---------------- */
const opt={delimiter:",",hasHeader:true};
chk("quoted comma", JSON.stringify(E.parseCsv('a,b\n"Smith, John",2',opt))==='[["a","b"],["Smith, John","2"]]');
chk("escaped quote", E.parseCsv('x\n"say ""hi"""',opt)[1][0]==='say "hi"');
chk("newline in field", E.parseCsv('x\n"line1\nline2"',opt)[1][0]==="line1\nline2");
chk("crlf", JSON.stringify(E.parseCsv("a,b\r\n1,2",opt))==='[["a","b"],["1","2"]]');
chk("BOM stripped", E.parseCsv("﻿name,age\nx,1",opt)[0][0]==="name");
chk("tab delimiter", JSON.stringify(E.parseCsv("a\tb\n1\t2",{delimiter:"\\t",hasHeader:true}))==='[["a","b"],["1","2"]]');
chk("trailing newline no blank row", E.parseCsv("a,b\n1,2\n",opt).length===2);
const objs = E.csvToJson('name,age\nAda,36\nAlan,41',opt);
chk("csv->json", JSON.stringify(objs)==='[{"name":"Ada","age":"36"},{"name":"Alan","age":"41"}]');
chk("duplicate headers disambiguated", Object.keys(E.csvToJson("a,a\n1,2",opt)[0]).join()==="a,a_2");
chk("json->csv", E.jsonToCsv([{a:1,b:2},{a:3,b:4}])==="a,b\n1,2\n3,4");
chk("json->csv unions keys", E.jsonToCsv([{a:1},{b:2}])==="a,b\n1,\n,2");
chk("json->csv escapes", E.jsonToCsv([{a:'x,y'}])==='a\n"x,y"');
try{E.jsonToCsv({a:1});chk("json->csv needs array",false);}catch(e){chk("json->csv needs array",/array/.test(e.message));}
// round trip
const rt = '"Smith, John",42\n"say ""hi""",7';
chk("csv round trip", E.toCsv(E.parseCsv(rt,{delimiter:",",hasHeader:false}))===rt);
const st = E.inspectCsv(E.parseCsv("a,b\n1,\n2,3",opt));
chk("csv stats", st.rows===3&&st.columns===2&&st.emptyCells===1, JSON.stringify(st));

/* ---------------- time ---------------- */
chk("detect seconds", E.detectUnit(1700000000)==="seconds");
chk("detect millis", E.detectUnit(1700000000000)==="milliseconds");
chk("detect micros", E.detectUnit(1700000000000000)==="microseconds");
chk("detect nanos", E.detectUnit(1700000000000000000)==="nanoseconds");
const t = E.fromEpoch(0,"seconds");
chk("epoch 0", t.iso==="1970-01-01T00:00:00.000Z", t.iso);
chk("epoch 0 weekday", t.dayOfWeek==="Thursday", t.dayOfWeek);
chk("ms and s agree", E.fromEpoch(1700000000,"seconds").iso===E.fromEpoch(1700000000000,"milliseconds").iso);
chk("parses ISO", E.fromText("2026-03-14T18:22:00Z").epochSeconds===Math.floor(Date.parse("2026-03-14T18:22:00Z")/1000));
chk("auto-detects bare number", E.fromText("1700000000").unit==="seconds");
chk("relative phrasing", /ago|in /.test(E.fromEpoch(Math.floor(Date.now()/1000)-7200,"seconds").relative));
try{E.fromText("not a date");chk("rejects nonsense date",false);}catch(e){chk("rejects nonsense date",/cannot|not a date/i.test(e.message));}

/* ---------------- text ops ---------------- */
chk("camel", E.convertCase("hello world foo","camel")==="helloWorldFoo");
chk("pascal", E.convertCase("hello world","pascal")==="HelloWorld");
chk("snake", E.convertCase("helloWorldFoo","snake")==="hello_world_foo");
chk("kebab from camel", E.convertCase("myHTTPServer","kebab")==="my-http-server", E.convertCase("myHTTPServer","kebab"));
chk("constant", E.convertCase("hello world","constant")==="HELLO_WORLD");
chk("title keeps minor words down", E.convertCase("the lord of the rings","title")==="The Lord of the Rings", E.convertCase("the lord of the rings","title"));
chk("sentence caps each sentence", E.convertCase("hello there. how are you?","sentence")==="Hello there. How are you?", E.convertCase("hello there. how are you?","sentence"));
chk("slug accents", E.slugify("Café Münster!")==="cafe-munster", E.slugify("Café Münster!"));
chk("slug trims separators", E.slugify("  --Hello--World--  ")==="hello-world", E.slugify("  --Hello--World--  "));

const s2 = E.textStats("Hello world. This is a test.\n\nSecond paragraph here.");
chk("stats words", s2.words===9, s2.words);
chk("stats sentences", s2.sentences===3, s2.sentences);
chk("stats paragraphs", s2.paragraphs===2, s2.paragraphs);
chk("stats unique", s2.uniqueWords===9, s2.uniqueWords);
chk("emoji is one character", E.textStats("👨‍👩‍👧‍👦").characters===1, E.textStats("👨‍👩‍👧‍👦").characters);

const d = E.diffLines("a\nb\nc","a\nx\nc");
chk("diff counts", d.added===1&&d.removed===1, JSON.stringify(d));
chk("diff keeps common lines", d.lines.filter(l=>l.type==="same").length===2);
const d2 = E.diffLines("a\nb\nc\nd","a\nNEW\nb\nc\nd");
chk("diff minimal on insert", d2.added===1&&d2.removed===0, `+${d2.added}/-${d2.removed}`);
chk("identical is empty diff", (()=>{const r=E.diffLines("x\ny","x\ny");return r.added===0&&r.removed===0;})());

const m = E.testRegex("(\\w+)@(\\w+)\\.com","", "a@b.com and c@d.com");
chk("regex matches", m.length===2, m.length);
chk("regex groups", m[0].groups[0]==="a"&&m[0].groups[1]==="b");
const nm = E.testRegex("(?<user>\\w+)@","","ada@x.com");
chk("regex named groups", nm[0].named.user==="ada", JSON.stringify(nm[0].named));
try{E.testRegex("([","", "x");chk("regex rejects bad pattern",false);}catch(e){chk("regex rejects bad pattern",/not valid/.test(e.message));}
chk("regex empty-match terminates", E.testRegex("a*","","bbb").length>0);

chk("lorem words count", E.lorem(12,"words",true).split(" ").length===12);
chk("lorem classic opening", E.lorem(20,"words",true).startsWith("lorem ipsum"));
chk("lorem deterministic", E.lorem(30,"words",false)===E.lorem(30,"words",false));
chk("lorem paragraphs", E.lorem(3,"paragraphs",true).split("\n\n").length===3);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
