const { seoFor, pageTitle, faqsWithDefaults, renderMeta, toolMeta, buildSitemap, buildRobots, Registry } = await import("@toolbay/toolkit");
// fake tools covering both shapes
const mk=(id,name,cat,text=false)=>({id,name,blurb:"Does a thing.",category:cat,icon:"X",weight:"light",
  surfaces:["web"],params:[],takesText:text,agent:{verbs:["do","make"],description:"d",consumes:[""]}});
const ids=["image-compress","image-strip-metadata","video-trim","math-matrix","brand-new-tool"];
let fail=0;
for(const id of ids){
  const t=mk(id,id.replace(/-/g," "),id.split("-")[0]==="math"?"math":"image",id.startsWith("math"));
  const s=seoFor(t);
  const title=pageTitle(s);
  if(!s.title||!s.description) {console.log("FAIL empty seo",id);fail++;}
  if(s.description.length<80){console.log(`WARN short desc ${id}: ${s.description.length}`);}
  if(s.description.length>200){console.log(`FAIL desc too long ${id}: ${s.description.length}`);fail++;}
  if(title.length>75){console.log(`WARN long title ${id}: ${title.length} "${title}"`);}
  if(!s.howTo.length){console.log("FAIL no howto",id);fail++;}
  const faqs=faqsWithDefaults(s);
  if(faqs.length<3){console.log("FAIL too few faqs",id);fail++;}
  const qs=faqs.map(f=>f.q); if(new Set(qs).size!==qs.length){console.log("FAIL duplicate faq",id);fail++;}
  const meta=toolMeta(t);
  const html=renderMeta(meta);
  for(const need of ["<title>","og:title","twitter:card","canonical","application/ld+json","og:image"]){
    if(!html.includes(need)){console.log(`FAIL meta missing ${need}`,id);fail++;}
  }
  // JSON-LD must parse
  for(const m of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)){
    try{JSON.parse(m[1].replace(/\\u003c/g,"<"));}catch(e){console.log("FAIL bad JSON-LD",id,e.message);fail++;}
  }
  console.log(`ok ${id}  title=${title.length}ch desc=${s.description.length}ch faqs=${faqs.length} kw=${s.keywords.length}`);
}
const reg=new Registry(ids.map(id=>mk(id,id,"image")));
const sm=buildSitemap(reg);
if(!sm.includes("<urlset")||!sm.includes("/tools/image-compress")){console.log("FAIL sitemap");fail++;}
if(!buildRobots().includes("Sitemap:")){console.log("FAIL robots");fail++;}
console.log("\nsitemap urls:", (sm.match(/<loc>/g)||[]).length, "| failures:", fail);
process.exit(fail?1:0);
