// Rebuild the synthetic test set. No fonts, images or real records are bundled from third parties.
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, 'samples');
const money = n => (n / 100).toFixed(2);
const pad = n => String(n).padStart(2,'0');
const layouts = ['thermal','bilingual','table'];
const effects = ['clean','tilt','faded','crease'];
function entry(i, demo) {
  const day = demo ? 16 + Math.floor(i/4) : 1 + Math.floor(i/2);
  const member = demo ? ['0142','0208','0142','0208','0142','0208','0142','0208'][i] :
    String((i*137+51)%10000).padStart(4,'0');
  const kg = demo ? [840,635,750,525,810,710,835,645][i] : 153 + (i*173)%1530;
  const buffalo = (demo ? i%2 : i%5<2);
  const rate = demo ? [4200,5600,4100,5500,4250,5400,4200,5550][i] : (buffalo?5100:3340)+(i*65)%810;
  const shift = (demo ? i%4<2 : i%2===0) ? 'AM':'PM';
  const subtotal = Math.floor((kg*rate+50)/100);
  const fields = {member,date:'2026-12-'+pad(day),shift,milk:buffalo?'BUFFALO':'COW',
    kg:money(kg),fat:((buffalo?6.1:3.6)+(i*7%11)/10).toFixed(1),snf:(8.4+i*3%7/10).toFixed(1),
    rate:money(rate),amount:money(subtotal+(demo ? (i===5?-1200:0) : ([7,18,29].includes(i)?-500:0)))};
  if(!demo && [9,22,35].includes(i)) fields[['snf','fat','rate'][[9,22,35].indexOf(i)]]=null;
  return fields;
}
function markup(f,id,j,k){
  const values=[f.member, f.date.split('-').reverse().join('/'), f.shift, f.milk,
    f.kg, f.fat, f.snf, f.rate, f.amount].map(x=>x??'----');
  const titles=['Sangam Milk Society','दूध संकलन केंद्र','NANDAN DAIRY SOCIETY'];
  const keys=[
    ['Producer ID','Date','Shift','Milk type','Weight (kg)','FAT %','SNF %','Rate Rs/kg','Total Rs'],
    ['सदस्य / Member','दिनांक / Date','पाली / Shift','दूध / Milk','वजन / Kg','वसा / Fat %','एस एन एफ / SNF %','दर / Rs per kg','रकम / Rs'],
    ['Member no.','Date','Session','Milk','Qty kg','Fat (%)','SNF (%)','Price /kg','Amount INR']][j];
  const rows=(j===2?[1,2,0,3,5,6,4,7,8]:[0,1,2,3,4,5,6,7,8]).map(i=>
    '<section><span>'+keys[i]+'</span><b>'+values[i]+'</b></section>').join('');
  const rot=[0,-3.5,1,2][k];
  return `<!doctype html><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;background:linear-gradient(117deg,#c4c5c0,#81888c);display:grid;place-items:center;height:100vh}
  article{position:relative;background:linear-gradient(75deg,#f6f5ec,#fffefa,#f3f2eb);padding:23px 28px;box-shadow:5px 8px 17px #2225;width:478px;transform:rotate(${rot}deg) skewY(${k===1?1.5:0}deg);
  font:22px ${j===0?'"Courier New",monospace':'Arial,"Nirmala UI",sans-serif'};color:${k===2?'#858478':'#22221f'};filter:blur(${k===2?0.65:0}px)}
  h1{text-align:center;margin:0;font-size:28px}header,footer{text-align:center;font-size:16px;letter-spacing:1px;margin:10px 0}
  main{border-block:2px dashed;margin:19px 0 15px;padding:8px 0}
  section{line-height:1.2;display:flex;justify-content:space-between;padding:7px 2px}
  section:last-child{border-top:2px dashed;font-size:26px;margin-top:7px;padding-top:14px;font-weight:bold}
  ${j===2?'main{display:grid;grid-template-columns:1fr 1fr;border:1px solid;padding:0}section{display:grid;padding:10px 16px;border:1px solid}span{font-size:17px}b{margin-top:4px}section:last-child{display:flex;grid-column:1/-1;align-items:center;border-top:1px solid;margin:0}':''}
  ${k===3?'article:after{content:"";position:absolute;inset:0;background:linear-gradient(12deg,transparent 46%,#59493933 49%,#fff9 49.8%,transparent 51%,transparent 75%,#bfa88544 76%,#fff9 77%,transparent 79%)}':''}
  </style><article><h1>${titles[j]}</h1><header>MILK COLLECTION &nbsp; / &nbsp; ${id}</header><main>${rows}</main><footer>SYNTHETIC SAMPLE · KEEP THIS SLIP</footer></article>`;
}
(async()=>{
  const browser=await chromium.launch(process.env.CHROME ? {channel:'chrome'}:{});
  try{
    const page=await browser.newPage({viewport:{width:570,height:712},deviceScaleFactor:1.4});
    for(const demo of [true,false]){
      const dir=path.join(root,demo?'demo':'target'); fs.mkdirSync(dir,{recursive:true});
      const data=[], ledger=['member,date,shift,amount'];
      for(let i=0;i<(demo?8:36);i++){
        const id=(demo?'D':'T')+String(i+1).padStart(3,'0'), fields=entry(i,demo);
        const j=i%3,k=demo?[0,1,0,0,3,1,0,2][i]:Math.floor(i/3)%4;
        await page.setContent(markup(fields,id,j,k));
        await page.evaluate(()=>document.fonts.ready);
        await page.screenshot({path:path.join(dir,id+'.jpg'),quality:k===2?52:84});
        data.push({id,layout:layouts[j],condition:effects[k],fields});
        if(!((demo && i===2)||(!demo && i%11===3))){
          const delta=(demo?i===0:i%10===0)?-2500:0;
          ledger.push([fields.member,fields.date,fields.shift,money(Math.round(+fields.amount*100)+delta)].join(','));
        }
      }
      fs.writeFileSync(path.join(dir,'labels.json'),JSON.stringify(data,null,2)+'\n');
      fs.writeFileSync(path.join(dir,'register.csv'),ledger.join('\n')+'\n');
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
