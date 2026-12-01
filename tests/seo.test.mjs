const { seoFor, pageTitle, faqsWithDefaults, renderMeta, toolMeta, buildSitemap, buildRobots, Registry } = await import("@toolbay/toolkit");
// fake tools covering both shapes
const mk=(id,name,cat,text=false)=>({id,name,blurb:"Does a thing.",category:cat,icon:"X",weight:"light",
  surfaces:["web"],params:[],takesText:text,agent:{verbs:["do","make"],description:"d",consumes:[""]}});
const ids=["image-compress","image-strip-metadata","video-trim","math-matrix","brand-new-tool"];
let fail=0, pass=0;
// Every check counts a pass as well as a failure, so this file contributes to
// the suite total the same way the others do. It used to count only failures,
// which meant its assertions were invisible in the headline number.
const chk=(ok,msg)=>{ if(ok){pass++;} else {fail++; console.log(`FAIL ${msg}`);} };
for(const id of ids){
  const t=mk(id,id.replace(/-/g," "),id.split("-")[0]==="math"?"math":"image",id.startsWith("math"));
  const s=seoFor(t);
  const title=pageTitle(s);
  chk(s.title&&s.description, `empty seo ${id}`);
  if(s.description.length<80){console.log(`WARN short desc ${id}: ${s.description.length}`);}
  chk(s.description.length<=200, `desc too long ${id}: ${s.description.length}`);
  if(title.length>75){console.log(`WARN long title ${id}: ${title.length} "${title}"`);}
  chk(s.howTo.length>0, `no howto ${id}`);
  const faqs=faqsWithDefaults(s);
  chk(faqs.length>=3, `too few faqs ${id}`);
  const qs=faqs.map(f=>f.q); chk(new Set(qs).size===qs.length, `duplicate faq ${id}`);
  const meta=toolMeta(t);
  const html=renderMeta(meta);
  for(const need of ["<title>","og:title","twitter:card","canonical","application/ld+json","og:image"]){
    chk(html.includes(need), `meta missing ${need} ${id}`);
  }
  // JSON-LD must parse
  for(const m of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)){
    try{JSON.parse(m[1].replace(/\\u003c/g,"<"));pass++;}catch(e){console.log(`FAIL bad JSON-LD ${id} ${e.message}`);fail++;}
  }
  console.log(`ok ${id}  title=${title.length}ch desc=${s.description.length}ch faqs=${faqs.length} kw=${s.keywords.length}`);
}
const reg=new Registry(ids.map(id=>mk(id,id,"image")));
const sm=buildSitemap(reg);
chk(sm.includes("<urlset")&&sm.includes("/tools/image-compress"), "sitemap");
chk(buildRobots().includes("Sitemap:"), "robots");
console.log("\nsitemap urls:", (sm.match(/<loc>/g)||[]).length);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
