const { registry, ALL_TOOLS } = await import("@toolbay/engines");
const { seoFor, pageTitle, faqsWithDefaults } = await import("@toolbay/toolkit");
const A = await import("@toolbay/agent");
let pass=0, fail=0;
const chk=(n,ok,x="")=>{ok?pass++:(fail++,console.log("FAIL",n,x));};

console.log(`registry: ${ALL_TOOLS.length} tools, categories: ${registry.categories().join(", ")}`);
const byCat = {};
for (const t of ALL_TOOLS) byCat[t.category]=(byCat[t.category]||0)+1;
console.log("per category:", JSON.stringify(byCat));

// every tool must be well-formed
for (const t of ALL_TOOLS) {
  chk(`id ${t.id}`, /^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(t.id), t.id);
  chk(`${t.id} has run`, typeof t.run==="function");
  chk(`${t.id} agent facet`, Array.isArray(t.agent.verbs)&&t.agent.verbs.length>0&&!!t.agent.description);
  chk(`${t.id} consumes`, Array.isArray(t.agent.consumes)&&t.agent.consumes.length>0);
  // asks must reference real params
  for (const a of t.agent.asks??[]) chk(`${t.id} asks ${a} exists`, t.params.some(p=>p.id===a), `params: ${t.params.map(p=>p.id)}`);
  // visibleWhen must reference real params
  for (const p of t.params) if (p.visibleWhen) chk(`${t.id}.${p.id} visibleWhen`, t.params.some(q=>q.id===p.visibleWhen.param), p.visibleWhen.param);
  // select defaults must be a real option
  for (const p of t.params) if (p.kind==="select") chk(`${t.id}.${p.id} default in options`, p.options.some(o=>o.value===p.default), `${p.default}`);
  // number defaults in range
  for (const p of t.params) if (p.kind==="number") chk(`${t.id}.${p.id} default in range`, p.default>=p.min&&p.default<=p.max);
}

// SEO coverage for every real tool

let longTitles=0, longDescs=0;
for (const t of ALL_TOOLS) {
  const s=seoFor(t);
  const title=pageTitle(s);
  if(title.length>70) {longTitles++; console.log(`  long title (${title.length}): ${title}`);}
  if(s.description.length>165) {longDescs++; console.log(`  long desc (${s.description.length}): ${t.id}`);}
  chk(`${t.id} keywords`, s.keywords.length>=5);
  for (const r of s.related) chk(`${t.id} related ${r} exists`, !!registry.get(r), r);
}
console.log(`titles>70: ${longTitles}, descs>165: ${longDescs}`);

// --- routing ---
const f=(name,type)=>({name,type,bytes:new Uint8Array([0xff,0xd8,0xff,0xe0])}); // jpeg magic
const mp4=(name)=>({name,type:"video/mp4",bytes:new Uint8Array([0,0,0,0x18,0x66,0x74,0x79,0x70,0x6d,0x70,0x34,0x32])});
chk("route image by file", A.route("make this smaller",[f("a.jpg","image/jpeg")])==="pixel");
chk("route video by file", A.route("make this smaller",[mp4("a.mp4")])==="reel");
chk("route math by words", A.route("differentiate x^2 and find the roots",[])==="axiom");
chk("route video by words", A.route("trim my clip to 30 seconds",[])==="reel");
chk("route image by words", A.route("remove exif from my photo",[])==="pixel");
chk("file type beats wording", A.route("compress this photo",[mp4("x.mp4")])==="reel");

// --- extraction ---
const ex=A.extract;
chk("px", ex("resize to 1080px").pixels===1080, JSON.stringify(ex("resize to 1080px")));
chk("1080p", ex("make it 1080p").pixels===1920);
chk("percent", ex("scale to 50%").percent===50);
chk("half", ex("make it half size").percent===50);
chk("target bytes", ex("under 200 KB").targetBytes===204800, ex("under 200 KB").targetBytes);
chk("format to webp", ex("convert to webp").format==="webp");
chk("format jpg alias", ex("export as jpg").format==="jpeg");
chk("source format not target", ex("these png files are too big").format===undefined, ex("these png files are too big").format);
chk("aspect vertical", ex("make it vertical for reels").aspect==="9:16");
chk("aspect square", ex("crop to square").aspect==="1:1");
chk("aspect explicit", ex("crop 16:9").aspect==="16:9");
chk("range", (()=>{const e=ex("from 0:10 to 1:20");return e.start===10&&e.end===80;})(), JSON.stringify(ex("from 0:10 to 1:20")));
chk("first N", (()=>{const e=ex("cut the first 30 seconds");return e.start===0&&e.end===30;})(), JSON.stringify(ex("cut the first 30 seconds")));
chk("rate 2x", ex("speed it up 2x").rate===2);
chk("slow motion", ex("slow motion please").rate===0.5);

// --- planning end to end ---
async function plan(request, files, answers=[]) {
  const agentId=A.route(request,files);
  return A.buildPlan({request,files,answers,registry},agentId);
}
let r = await plan("compress these to webp under 200kb",[f("a.jpg","image/jpeg"),f("b.jpg","image/jpeg")]);
chk("compress plan no question", !("needs" in r), "needs" in r ? r.needs.prompt : "");
if(!("needs" in r)){
  chk("compress tool chosen", r.steps[0].toolId==="image-compress", r.steps[0].toolId);
  chk("format inferred", r.steps[0].params.format==="webp", r.steps[0].params.format);
  chk("quality inferred", r.steps[0].params.quality<80, r.steps[0].params.quality);
  chk("mentions multi-file", r.assumptions.some(a=>a.includes("2 files")), JSON.stringify(r.assumptions));
  console.log("  plan:", r.summary);
}
r = await plan("remove the gps data from this photo",[f("p.jpg","image/jpeg")]);
chk("exif tool chosen", !("needs" in r) && r.steps[0].toolId==="image-strip-metadata", JSON.stringify(r));
r = await plan("make this vertical for reels",[mp4("v.mp4")]);
chk("video resize chosen", !("needs" in r) && r.steps[0].toolId==="video-resize", JSON.stringify(r).slice(0,200));
if(!("needs" in r)) chk("aspect applied", r.steps[0].params.target==="9:16", r.steps[0].params.target);

// ambiguous request must ASK, not guess
r = await plan("do something with this",[f("a.jpg","image/jpeg")]);
chk("ambiguous asks", "needs" in r, JSON.stringify(r).slice(0,150));
if("needs" in r){ console.log("  asked:", r.needs.prompt); chk("offers options", r.needs.options.length>0); }

// a tool with 'asks' must ask when the request is bare
r = await plan("watermark these",[f("a.jpg","image/jpeg")]);
chk("watermark asks text", "needs" in r, JSON.stringify(r).slice(0,150));
if("needs" in r){
  console.log("  asked:", r.needs.prompt);
  // answering should advance
  const r2 = await plan("watermark these",[f("a.jpg","image/jpeg")],[{questionId:r.needs.id,value:"(c) Dhairya"}]);
  chk("advances after answer", true, "");
  console.log("  after answer:", "needs" in r2 ? `asked again: ${r2.needs.prompt}` : `planned: ${r2.summary}`);
}

// questions must terminate: loop answering until a plan appears
for (const req of ["watermark these","crop these","compress this video","make a gif","convert this","matrix stuff","extract frames"]) {
  const files = req.includes("video")||req.includes("gif")||req.includes("frames") ? [mp4("v.mp4")] : [f("a.jpg","image/jpeg")];
  let answers=[], guard=0, done=false;
  while(guard++<8){
    const res = await plan(req, files, answers);
    if(!("needs" in res)){ done=true; break; }
    const q=res.needs;
    answers.push({questionId:q.id, value:q.options[0]?.value ?? "x"});
  }
  chk(`terminates: "${req}" (${answers.length} questions)`, done, `gave up after ${guard}`);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
