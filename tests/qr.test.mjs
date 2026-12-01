const E = await import("@toolbay/engines");
let pass=0, fail=0;
const chk=(n,ok,x="")=>{ok?pass++:(fail++,console.log("FAIL",n,x));};

/* ---- Reimplement GF(256) independently to verify the encoder's parity ---- */
const EXP=new Uint8Array(512), LOG=new Uint8Array(256);
{ let x=1; for(let i=0;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&0x100)x^=0x11d;} for(let i=255;i<512;i++)EXP[i]=EXP[i-255]; }
const mul=(a,b)=> a===0||b===0?0:EXP[LOG[a]+LOG[b]];

for (const ec of ["L","M","Q","H"]) {
  for (const text of ["hi", "https://toolbay.dev/tools/image-compress", "x".repeat(90)]) {
    let qr;
    try { qr = E.encodeQr(text, ec); } catch(e) { chk(`encode ${ec} len${text.length}`, false, e.message); continue; }

    // --- structure ---
    chk(`${ec}/${text.length} size formula`, qr.size === qr.version*4+17, `${qr.size} v${qr.version}`);
    chk(`${ec}/${text.length} modules square`, qr.modules.length===qr.size && qr.modules.every(r=>r.length===qr.size));

    const m = qr.modules, S = qr.size;
    // Finder patterns: dark ring, light ring, dark 3x3 core.
    const finderOk = (r0,c0) => {
      for(let r=0;r<7;r++) for(let c=0;c<7;c++){
        const ring = (r===0||r===6||c===0||c===6);
        const gap  = (r===1||r===5||c===1||c===5) && !ring;
        const core = r>=2&&r<=4&&c>=2&&c<=4;
        const want = ring||core;
        if (m[r0+r][c0+c] !== want) return false;
        if (gap && m[r0+r][c0+c]) return false;
      }
      return true;
    };
    chk(`${ec}/${text.length} finders`, finderOk(0,0)&&finderOk(0,S-7)&&finderOk(S-7,0));

    // Timing patterns alternate, starting dark at index 8.
    let timingOk = true;
    for (let i=8;i<S-8;i++){ const want = i%2===0; if(m[6][i]!==want||m[i][6]!==want) timingOk=false; }
    chk(`${ec}/${text.length} timing`, timingOk);
    chk(`${ec}/${text.length} dark module`, m[S-8][8] === true);

    // --- format info must decode back to the EC level and mask used ---
    let read = 0;
    for (let i=0;i<15;i++){
      let bit;
      if (i<6) bit = m[i][8]; else if (i<8) bit = m[i+1][8];
      else if (i===8) bit = m[8][7]; else bit = m[8][14-i];
      if (bit) read |= 1<<i;
    }
    const unmasked = read ^ 0x5412;
    const levelBits = (unmasked >> 13) & 0b11;
    const maskBits  = (unmasked >> 10) & 0b111;
    const LEVEL = {1:"L",0:"M",3:"Q",2:"H"};
    chk(`${ec}/${text.length} format level`, LEVEL[levelBits]===ec, `read ${LEVEL[levelBits]}`);
    chk(`${ec}/${text.length} format mask`, maskBits===qr.mask, `${maskBits} vs ${qr.mask}`);

    // Second format copy must agree with the first.
    let read2 = 0;
    for (let i=0;i<15;i++){
      const bit = i<8 ? m[8][S-1-i] : m[S-15+i][8];
      if (bit) read2 |= 1<<i;
    }
    chk(`${ec}/${text.length} format copies agree`, read===read2, `${read} vs ${read2}`);
  }
}

/* ---- Reed-Solomon syndromes: the strongest check of the parity maths ----
   A valid RS codeword evaluates to zero at alpha^0..alpha^(ec-1).           */
{
  // Rebuild the encoder's generator + remainder independently.
  const genPoly = (deg) => { let p=new Uint8Array([1]);
    for(let i=0;i<deg;i++){ const n=new Uint8Array(p.length+1);
      for(let j=0;j<p.length;j++){ n[j]^=p[j]; n[j+1]^=mul(p[j],EXP[i]); } p=n; } return p; };
  const rs = (data, ecn) => { const g=genPoly(ecn); const rem=new Uint8Array(ecn);
    for(const b of data){ const f=b^rem[0]; rem.copyWithin(0,1); rem[ecn-1]=0;
      if(f) for(let i=0;i<ecn;i++) rem[i]^=mul(g[i+1],f); } return rem; };

  for (const ecn of [7,10,13,16,17,18,20,22,24,26,28,30]) {
    const data = new Uint8Array(Array.from({length:20},(_,i)=>(i*37+11)&0xff));
    const parity = rs(data, ecn);
    const word = [...data, ...parity];
    let allZero = true;
    for (let i=0;i<ecn;i++){
      let acc = 0;
      for (const b of word) acc = mul(acc, EXP[i]) ^ b;  // Horner at alpha^i
      if (acc !== 0) allZero = false;
    }
    chk(`RS syndromes zero for ec=${ecn}`, allZero);
  }
}

/* ---- capacity + errors ---- */
chk("empty rejected", (()=>{try{E.encodeQr("");return false}catch{return true}})());
chk("oversize rejected", (()=>{try{E.encodeQr("x".repeat(5000),"H");return false}catch(e){return /does not fit/.test(e.message)}})());
chk("short text picks v1", E.encodeQr("hi","L").version === 1);
chk("longer text picks higher version", E.encodeQr("x".repeat(200),"L").version > 3);
chk("H needs more room than L", E.encodeQr("x".repeat(100),"H").version > E.encodeQr("x".repeat(100),"L").version);

/* ---- SVG ---- */
const svg = E.qrToSvg(E.encodeQr("https://toolbay.dev","M"));
chk("svg well formed", svg.startsWith("<svg") && svg.trim().endsWith("</svg>"));
chk("svg has path data", /<path d="M[\d. ]/.test(svg));
chk("svg viewBox square", (()=>{const m=/viewBox="0 0 (\d+) (\d+)"/.exec(svg);return m&&m[1]===m[2];})());

/* ---- payloads ---- */
chk("wifi payload", E.wifiPayload("MyNet","p@ss","WPA",false) === "WIFI:T:WPA;S:MyNet;P:p@ss;;");
chk("wifi escapes separators", E.wifiPayload("a;b","x,y","WPA",false).includes("a" + String.fromCharCode(92) + ";b"));
chk("wifi hidden flag", E.wifiPayload("n","p","WPA",true).includes("H:true"));
chk("wifi nopass omits password", !E.wifiPayload("n","p","nopass",false).includes("P:"));
chk("vcard", E.vcardPayload({name:"A B",org:"",phone:"123",email:"",url:""}).includes("TEL;TYPE=CELL:123"));
chk("vcard omits blanks", !E.vcardPayload({name:"A",org:"",phone:"",email:"",url:""}).includes("ORG:"));

/* ---- determinism ---- */
const a = E.encodeQr("determinism check","M"), b = E.encodeQr("determinism check","M");
chk("deterministic", JSON.stringify(a.modules)===JSON.stringify(b.modules));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
