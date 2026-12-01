const M = await import("@toolbay/engines");
const U = M;
let pass=0,fail=0;
const near=(a,b,t=1e-9)=>Math.abs(a-b)<=t;
function chk(n,ok,extra=""){ if(ok)pass++; else {fail++;console.log("FAIL",n,extra);} }

// determinant
chk("det 2x2", near(M.determinant([[1,2],[3,4]]), -2));
chk("det 3x3", near(M.determinant([[6,1,1],[4,-2,5],[2,8,7]]), -306));
chk("det identity", near(M.determinant(M.identity(5)), 1));
chk("det singular", near(M.determinant([[1,2],[2,4]]), 0));
// pivoting precision: naive elimination destroys this one
chk("det ill-conditioned", near(M.determinant([[1e-18,1],[1,1]]), -1, 1e-9),
    M.determinant([[1e-18,1],[1,1]]));
// inverse round-trip
const A=[[4,7,2],[3,6,1],[2,5,3]];
const Ai=M.inverse(A);
const I=M.multiply(A,Ai);
chk("inverse roundtrip", I.every((r,i)=>r.every((v,j)=>near(v, i===j?1:0, 1e-9))), JSON.stringify(M.tidyMatrix(I)));
for (const sing of [[[1,2],[2,4]], [[0,0],[0,0]], [[1,2,3],[4,5,6],[7,8,9]], [[1,1],[1,1]], [[2,4,6],[1,2,3],[3,6,9]]]) {
  try { const bad=M.inverse(sing); chk("singular rejected "+JSON.stringify(sing), false, "returned "+JSON.stringify(bad)); }
  catch(e){ chk("singular rejected "+JSON.stringify(sing), /singular/.test(e.message), e.message); }
}
// and every invertible one must round-trip
for (const inv of [[[1,2],[3,4]], [[2,0],[0,2]], [[4,7,2],[3,6,1],[2,5,3]], [[1,0,0],[0,1,0],[0,0,1]]]) {
  const r=M.multiply(inv, M.inverse(inv));
  chk("invertible roundtrip "+JSON.stringify(inv), r.every((row,i)=>row.every((v,j)=>near(v,i===j?1:0,1e-9))));
}
try { M.inverse([[1,2,3],[4,5,6]]); chk("nonsquare rejected", false);} catch(e){ chk("nonsquare rejected", true); }
// multiply shape error
try { M.multiply([[1,2]],[[1,2]]); chk("mul shape err", false);} catch(e){ chk("mul shape err", /Cannot multiply/.test(e.message)); }
chk("multiply", JSON.stringify(M.multiply([[1,2],[3,4]],[[5,6],[7,8]]))===JSON.stringify([[19,22],[43,50]]));
chk("transpose", JSON.stringify(M.transpose([[1,2,3],[4,5,6]]))===JSON.stringify([[1,4],[2,5],[3,6]]));
// rank / rref
chk("rank deficient", M.rref([[1,2],[2,4]]).rank===1);
chk("rank full", M.rref([[1,2],[3,4]]).rank===2);
// solve
const s1=M.solve([[2,1],[1,3]],[5,10]);
chk("solve unique", s1.solution && near(s1.solution[0],1) && near(s1.solution[1],3), JSON.stringify(s1));
const s2=M.solve([[1,1],[2,2]],[1,5]);
chk("solve inconsistent", s2.solution===null && /no solution/.test(s2.note), JSON.stringify(s2));
const s3=M.solve([[1,1],[2,2]],[1,2]);
chk("solve underdetermined", s3.solution===null && /infinitely/.test(s3.note), JSON.stringify(s3));
// eigenvalues of a symmetric matrix (known: 2 and 4 for [[3,1],[1,3]])
const ev=M.eigenvalues([[3,1],[1,3]]);
chk("eigen symmetric", near(ev.real[0],4,1e-6)&&near(ev.real[1],2,1e-6), JSON.stringify(ev));
const ev2=M.eigenvalues([[2,0,0],[0,3,4],[0,4,9]]);
chk("eigen 3x3", ev2.real.length===3, JSON.stringify(ev2));
// complex pair must be reported, not faked
const ev3=M.eigenvalues([[0,-1],[1,0]]);
chk("eigen complex flagged", ev3.complexPairs===1, JSON.stringify(ev3));
// parse
chk("parse ws", JSON.stringify(M.parseMatrix("1 2\n3 4"))===JSON.stringify([[1,2],[3,4]]));
chk("parse commas+brackets", JSON.stringify(M.parseMatrix("[1, 2]; [3, 4]"))===JSON.stringify([[1,2],[3,4]]));
chk("parse fractions", JSON.stringify(M.parseMatrix("1/2 3/4"))===JSON.stringify([[0.5,0.75]]));
try{M.parseMatrix("1 2\n3");chk("ragged rejected",false);}catch(e){chk("ragged rejected",/same length/.test(e.message));}
try{M.parseMatrix("1 abc");chk("nonnum rejected",false);}catch(e){chk("nonnum rejected",true);}

// units
chk("km->mi", near(U.convert(5,"km","mi"), 3.106855961, 1e-6), U.convert(5,"km","mi"));
chk("C->F", near(U.convert(100,"C","F"), 212));
chk("F->C", near(U.convert(32,"F","C"), 0));
chk("C->K", near(U.convert(0,"C","K"), 273.15));
chk("K->F", near(U.convert(255.372,"K","F"), 0, 1e-2));
chk("affine not linear", near(U.convert(0,"C","F"), 32));
chk("GiB->MiB", near(U.convert(1,"GiB","MiB"), 1024));
chk("GB vs GiB distinct", !near(U.convert(1,"GB","B"), U.convert(1,"GiB","B")));
chk("lb->kg", near(U.convert(1,"lb","kg"), 0.45359237));
chk("mph->kmh", near(U.convert(60,"mph","km/h"), 96.56064, 1e-5));
try{U.convert(1,"kg","m");chk("dimension mismatch",false);}catch(e){chk("dimension mismatch",/different dimensions/.test(e.message));}
chk("resolve alias", U.resolveUnit("miles")?.unit.id==="mi");
chk("resolve label", U.resolveUnit("Kilogram")?.unit.id==="kg");
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
