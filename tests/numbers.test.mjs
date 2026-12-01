const E = await import("@toolbay/engines");
let pass=0,fail=0;
const chk=(n,ok,x="")=>{ok?pass++:(fail++,console.log("FAIL",n,x));};
const near=(a,b,t=1e-9)=>Math.abs(a-b)<=t;

/* primes */
chk("factor 360", JSON.stringify(E.primeFactors(360n).map(f=>[f.prime.toString(),f.power]))==='[["2",3],["3",2],["5",1]]');
chk("factor prime", E.primeFactors(97n).length===1);
chk("factor large", E.primeFactors(1000003n).map(f=>f.prime.toString()).join()==="1000003");
chk("factor product reconstructs", (()=>{let p=1n;for(const f of E.primeFactors(123456n))p*=f.prime**BigInt(f.power);return p===123456n;})());
try{E.primeFactors(1n);chk("rejects 1",false);}catch{pass++;}
chk("isPrime 2", E.isPrime(2n));
chk("isPrime 97", E.isPrime(97n));
chk("not prime 1", !E.isPrime(1n));
chk("not prime 91", !E.isPrime(91n));
chk("large prime", E.isPrime(2147483647n));
chk("gcd", E.gcd(48n,18n)===6n);
chk("gcd negative", E.gcd(-48n,18n)===6n);
chk("lcm", E.lcm(4n,6n)===12n);
chk("divisors 28", E.divisors(28n).map(String).join()==="1,2,4,7,14,28");
chk("divisors perfect square", E.divisors(36n).length===9);

/* fractions */
const f1=E.simplifyFraction(6n,8n);
chk("simplify", f1.numerator===3n&&f1.denominator===4n);
const f2=E.simplifyFraction(1n,-2n);
chk("sign on numerator", f2.numerator===-1n&&f2.denominator===2n);
const d1=E.decimalToFraction("0.75");
chk("0.75 = 3/4", d1.numerator===3n&&d1.denominator===4n);
const d2=E.decimalToFraction("0.1");
chk("0.1 exact (no float error)", d2.numerator===1n&&d2.denominator===10n, `${d2.numerator}/${d2.denominator}`);
const d3=E.decimalToFraction("0.(3)");
chk("0.(3) = 1/3", d3.numerator===1n&&d3.denominator===3n, `${d3.numerator}/${d3.denominator}`);
const d4=E.decimalToFraction("0.1(6)");
chk("0.1(6) = 1/6", d4.numerator===1n&&d4.denominator===6n, `${d4.numerator}/${d4.denominator}`);
chk("negative decimal", E.decimalToFraction("-0.5").numerator===-1n);
chk("fraction to decimal", E.fractionToDecimal({numerator:1n,denominator:4n})==="0.25");
chk("fraction to decimal repeating", E.fractionToDecimal({numerator:1n,denominator:3n}).startsWith("0.333333"));

/* statistics */
const s=E.describe([2,4,4,4,5,5,7,9]);
chk("mean", s.mean===5);
chk("median", s.median===4.5, s.median);
chk("mode", s.mode.join()==="4", s.mode);
chk("population stdDev = 2", near(s.stdDev,2), s.stdDev);
chk("sample stdDev", near(s.sampleStdDev,2.138089935,1e-6), s.sampleStdDev);
chk("range", s.range===7);
chk("count", s.count===8);
const q=E.describe([1,2,3,4,5,6,7,8,9,10]);
chk("q1 interpolated", near(q.q1,3.25), q.q1);
chk("q3 interpolated", near(q.q3,7.75), q.q3);
const o=E.describe([1,2,3,4,100]);
chk("outlier detected", o.outliers.includes(100), JSON.stringify(o.outliers));
chk("no mode when all unique", E.describe([1,2,3]).mode.length===0);
chk("parse numbers mixed separators", E.parseNumbers("1, 2\n3  4;5").join()==="1,2,3,4,5");
try{E.parseNumbers("1,x");chk("rejects non-number",false);}catch(e){chk("rejects non-number",/not a number/.test(e.message));}
try{E.describe([]);chk("rejects empty",false);}catch{pass++;}

/* quadratic */
const qa=E.solveQuadratic(1,-3,2);
chk("two real roots", qa.roots.length===2 && qa.roots.includes("2") && qa.roots.includes("1"), JSON.stringify(qa.roots));
chk("discriminant", qa.discriminant===1);
const qb=E.solveQuadratic(1,2,1);
chk("repeated root", qb.roots.length===1 && qb.roots[0]==="-1", JSON.stringify(qb.roots));
const qc=E.solveQuadratic(1,0,1);
chk("complex roots", qc.roots[0].includes("i"), qc.roots[0]);
chk("vertex", E.solveQuadratic(1,-4,3).vertex.x===2);
try{E.solveQuadratic(0,1,2);chk("rejects a=0",false);}catch(e){chk("rejects a=0",/linear/.test(e.message));}

/* combinatorics */
chk("5! = 120", E.factorial(5)===120n);
chk("0! = 1", E.factorial(0)===1n);
chk("20! exact", E.factorial(20)===2432902008176640000n);
chk("C(5,2)=10", E.combinations(5,2)===10n);
chk("C(52,5)=2598960", E.combinations(52,5)===2598960n);
chk("C(n,0)=1", E.combinations(10,0)===1n);
chk("C symmetric", E.combinations(10,3)===E.combinations(10,7));
chk("P(5,2)=20", E.permutations(5,2)===20n);
try{E.combinations(3,5);chk("rejects r>n",false);}catch{pass++;}

/* finance */
const loan=E.amortise(200000,5,30);
chk("mortgage payment", near(loan.monthlyPayment,1073.64,0.01), loan.monthlyPayment);
chk("total > principal", loan.totalPaid>200000);
chk("interest consistent", near(loan.totalInterest, loan.totalPaid-200000, 0.01));
chk("schedule 30 years", loan.schedule.length===30, loan.schedule.length);
chk("final balance ~0", loan.schedule[29].balance<1, loan.schedule[29].balance);
const zero=E.amortise(1200,0,1);
chk("zero rate divides evenly", near(zero.monthlyPayment,100), zero.monthlyPayment);
const ci=E.compoundInterest(1000,10,10,1,0);
chk("compound 1000@10% 10y", near(ci.final,2593.74,0.01), ci.final);
chk("compound contributions tracked", E.compoundInterest(0,10,1,12,100).contributed===1200);

/* roman */
chk("1994 = MCMXCIV", E.toRoman(1994)==="MCMXCIV");
chk("4 = IV", E.toRoman(4)==="IV");
chk("3999 max", E.toRoman(3999)==="MMMCMXCIX");
chk("roman round trip", Array.from({length:200},(_,i)=>i*19+1).every(n=>E.fromRoman(E.toRoman(n))===n));
try{E.toRoman(0);chk("rejects 0",false);}catch(e){chk("rejects 0",/1 to 3999/.test(e.message));}
try{E.fromRoman("IIII");chk("rejects malformed",false);}catch(e){chk("rejects malformed",/well-formed/.test(e.message));}
try{E.fromRoman("ABC");chk("rejects non-roman",false);}catch{pass++;}

/* dates */
const dd=E.dateDifference(new Date("2020-01-01"), new Date("2024-03-15"));
chk("years", dd.years===4, dd.years);
chk("months", dd.months===2, dd.months);
chk("days", dd.days===14, dd.days);
chk("total days", dd.totalDays===1535, dd.totalDays);
chk("weekdays+weekends = total", dd.weekdays+dd.weekends===dd.totalDays);
chk("order independent", E.dateDifference(new Date("2024-03-15"),new Date("2020-01-01")).totalDays===1535);
chk("leap year spans", E.dateDifference(new Date("2024-02-28"),new Date("2024-03-01")).totalDays===2);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
