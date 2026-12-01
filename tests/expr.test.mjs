const E = "@toolbay/engines";
const { parse, evaluate, differentiate, simplify, format, findRoots } = await import(E);
let pass=0, fail=0;
const near=(a,b,t=1e-9)=>Math.abs(a-b)<=t;
function ev(src, vars){ return evaluate(parse(src), vars||{}); }
function chk(name, got, want){
  const ok = typeof want==='number' ? near(got,want,1e-7) : got===want;
  if(ok){pass++;} else {fail++; console.log(`FAIL ${name}: got ${got} want ${want}`);}
}
// arithmetic + precedence
chk("prec", ev("2+3*4"), 14);
chk("pow right assoc", ev("2^3^2"), 512);
chk("unary in exp", ev("2^-2"), 0.25);
chk("implicit mult", ev("2(3+4)"), 14);
chk("implicit var", ev("2x", {x:5}), 10);
chk("implicit fn", ev("2sin(0)+1"), 1);
chk("paren", ev("(2+3)*4"), 20);
chk("mod", ev("17%5"), 2);
chk("sub assoc", ev("10-3-2"), 5);
chk("div assoc", ev("100/10/2"), 5);
chk("sci notation", ev("1.5e3"), 1500);
chk("neg sci", ev("2e-2"), 0.02);
chk("constants pi", ev("pi"), Math.PI);
chk("e const", ev("e"), Math.E);
chk("2e then name", ev("2e"), 2*Math.E);
chk("factorial", ev("5!"), 120);
chk("fact half gamma", Math.round(ev("0.5!")*1e6)/1e6, Math.round(Math.sqrt(Math.PI)/2*1e6)/1e6);
chk("nested fn", ev("sqrt(abs(-16))"), 4);
chk("log10", ev("log(1000)"), 3);
chk("log base", ev("log(8,2)"), 3);
chk("hypot", ev("hypot(3,4)"), 5);
chk("gcd", ev("gcd(12,18)"), 6);
chk("** alias", ev("2**10"), 1024);
chk("deg", ev("deg(pi)"), 180);
chk("round places", ev("round(3.14159,2)"), 3.14);
// derivative
const d=(s,v='x')=>format(simplify(differentiate(parse(s),v)));
chk("d/dx x^2", d("x^2"), "2 * x");
chk("d/dx sin", d("sin(x)"), "cos(x)");
chk("d/dx x^3+2x", d("x^3+2*x"), "3 * x^2 + 2");
chk("d/dx const", d("5"), "0");
chk("d/dx exp", d("exp(x)"), "exp(x)");
chk("d/dx ln", d("ln(x)"), "1 / x");
chk("chain", d("sin(x^2)"), "cos(x^2) * 2 * x");
// numeric check of derivative correctness (more meaningful than string match)
for (const src of ["x^3-2*x+1","sin(x)*cos(x)","exp(x)/x","sqrt(x^2+1)","tan(x)","ln(x^2+3)","x^4/(x+2)"]) {
  const f=parse(src), df=simplify(differentiate(f,"x"));
  for (const x0 of [0.3,1.1,2.7]) {
    const h=1e-6;
    const numeric=(evaluate(f,{x:x0+h})-evaluate(f,{x:x0-h}))/(2*h);
    const sym=evaluate(df,{x:x0});
    if(Math.abs(numeric-sym)>1e-4*Math.max(1,Math.abs(sym))){fail++;console.log(`FAIL deriv ${src} @${x0}: sym=${sym} num=${numeric}`);} else pass++;
  }
}
// roots
const r1=findRoots(x=>evaluate(parse("x^2-4"),{x}),-10,10);
chk("roots x^2-4 count", r1.length, 2);
chk("roots sorted", JSON.stringify(r1), JSON.stringify([-2,2]));
const r2=findRoots(x=>evaluate(parse("x^3-6*x^2+11*x-6"),{x}),-10,10);
chk("cubic 3 roots", r2.length, 3);
chk("cubic vals", JSON.stringify(r2), JSON.stringify([1,2,3]));
// errors must throw, not silently coerce
for (const bad of ["2+", "(1+2", "foo(3)", "1 $ 2", "", "sin(1,2)"]) {
  try { parse(bad); fail++; console.log(`FAIL should reject: "${bad}"`);} catch { pass++; }
}
// security: no code execution path
for (const probe of ["constructor","toString","valueOf","hasOwnProperty","__proto__"]) {
  try { const v=ev(probe); fail++; console.log(`FAIL proto leak as var "${probe}":`, v);} catch { pass++; }
  try { const v=ev(probe+"(1)"); fail++; console.log(`FAIL proto leak as fn "${probe}":`, v);} catch { pass++; }
}
// a user-supplied vars map must not expose inherited keys either
try { const v=ev("toString", Object.create({toString: 5})); fail++; console.log("FAIL inherited var:",v);} catch { pass++; }
chk("own var still works", ev("toString", {toString: 7}), 7);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
