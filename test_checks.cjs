const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs');
const D=require('./checks.js');
const slips=require('./samples/demo/labels.json');
const reg=D.register(fs.readFileSync('./samples/demo/register.csv','utf8'));
const one=slips[0], f=one.fields;
test('example has three distinct exceptions',()=>{
 const a=D.audit(slips,reg);
 assert.deepEqual(a.map(x=>x.status),['gap','ok','absent','ok','ok','math','ok','ok']);
 assert.equal(a.reduce((n,x)=>n+x.exposure,0),2500);
 assert.equal(a.at(-1).expected,35798);
});
test('second delivery or duplicated ledger never inflates gap',()=>{
 const twins=D.audit([one,one],[reg[0]]);
 assert(twins.every(r=>r.status==='duplicate'&&r.exposure===0));
 const [multi]=D.audit([one],[reg[0],reg[0]]);
 assert.equal(multi.status,'multi');assert.equal(multi.exposure,0);
});
test('incomplete, mismatched, and invalid inputs',()=>{
 for(const bad of [{kg:'1 L'},{member:'=CMD'},{date:'2026-02-30'},{snf:null},{shift:'am'},{milk:'?'},{rate:'0'}]){
  const [r]=D.audit([{fields:{...f,...bad}}],[reg[0]]);
  assert.equal(r.status,'check');assert.equal(r.exposure,0);
 }
 assert.equal(D.audit([one],[])[0].status,'unlinked');
 assert.equal(D.audit([],[reg[0]])[0].status,'orphan');
 assert.throws(()=>D.register('id,amount\n25,2'));
 assert.throws(()=>D.register('member,date,shift,amount\n0142,2026-02-30,AM,5'));
});
test('register preserves member codes, rejects precision loss and escapes CSV formulas',()=>{
 assert.equal(reg[0].member,'0142');assert.equal(D.scaled('0.005'),null);
 const edited=[{...one,note:'=SUM(1,2)'}];
 assert.match(D.csv(D.audit(edited,reg),edited),/'=SUM/);
});
test('missing shift is not an arithmetic gap',()=>{
 const [r,orphan]=D.audit([one],[{...reg[0],shift:'PM'}]);
 assert.equal(r.status,'absent');assert.equal(orphan.status,'orphan');
 assert.equal(r.exposure,0);
});
test('fixture-level checks for all 36 labelled inputs, independent of any reader',()=>{
 const rows=D.audit(require('./samples/target/labels.json'),D.register(fs.readFileSync('./samples/target/register.csv','utf8')));
 const tally={};for(const r of rows)tally[r.status]=(tally[r.status]||0)+1;
 assert.deepEqual(tally,{gap:4,absent:3,math:3,ok:23,check:3});
 console.log('Label replay only',tally);
});
