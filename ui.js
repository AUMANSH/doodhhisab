'use strict';
const $ = id => document.getElementById(id);
const esc = x => String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = paise => paise==null?'—':(paise/100).toLocaleString('en-IN',{style:'currency',currency:'INR'});
const words={
 guide:['Guide','मदद'],new:['+ New batch','+ नया बैच'],title:['Milk settlement review','दूध भुगतान की जाँच'],
 export:['Export CSV','CSV निकालें'],restore:['Reload example','उदाहरण फिर से खोलें'],
 privacy:['Session only. Export your review before closing or replacing this batch.','बंद करने या नया बैच शुरू करने से पहले CSV सहेजें।'],
 demo:['Example batch  /  labelled samples','उदाहरण  /  पहले से दर्ज नमूने'],
 led:['Register','रजिस्टर'],slips:['Milk slips','दूध पर्चियाँ'],members:['members','सदस्य'],ok:['Matched','मेल खाया'],
 needs:['To review','जाँच बाकी'],delta:['Register gap','राशि का अंतर'],all:['All','सभी'],find:['Member ID','सदस्य कोड'],
 member:['Member','सदस्य'],date:['Date','दिनांक'],shift:['Shift','पाली'],milk:['Milk type','दूध'],fat:['Fat %','वसा %'],snf:['SNF %','एसएनएफ %'],
 kg:['Weight (kg)','वजन (कि.ग्रा.)'],rate:['Rate / kg','दर / कि.ग्रा.'],amount:['Slip total','पर्ची राशि'],status:['Status','स्थिति'],
 gap:['Amount gap','राशि अलग'],absent:['No entry','दर्ज नहीं'],duplicate:['Repeat slip','दोहरी पर्ची'],math:['Math error','गणना त्रुटि'],
 orphan:['No slip','पर्ची नहीं'],unlinked:['No register','रजिस्टर नहीं'],multi:['Repeat entry','दोहरी प्रविष्टि'],check:['Check fields','विवरण जाँचें'],
 save:['Save review','जाँच सहेजें'],edit:['Review fields','विवरण जाँचें'],next:['Next issue →','अगली जाँच →'],notes:['Review note','टिप्पणी'],
 zoom:['Enlarge','बड़ा करें'],empty:['No matching entries','कोई प्रविष्टि नहीं'],load:['Open batch','बैच खोलें'],replace:['Replace register','रजिस्टर बदलें'],
 template:['CSV template','CSV नमूना'],clear:['Restore original','मूल विवरण'],under:['below','कम'],over:['above','ज़्यादा']
};
let lang=0, slips=[], ledger=[], rows=[], source='', selected=0, tab='all', timer;
const t = k => words[k][lang], tr=(en,hi)=>lang?hi:en;
const LIVE = /*LIVE*/null;
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4000)}
function modal(title,html){$('modalTitle').textContent=title;$('content').innerHTML=html;$('modal').showModal()}
$('close').onclick=()=>$('modal').close();
function download(name,body){
 const url=URL.createObjectURL(new Blob([body],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function setBatch(data,demo=false){
 if(!Array.isArray(data.slips)||!data.slips.length||data.slips.length>100)throw Error('Expected 1–100 slips.');
 const next= data.slips.map((s,i)=>{
   if(!/^data:image\/(jpeg|webp|png);base64,[a-zA-Z0-9+/]+=*$/.test(s.image)||!s.fields||typeof s.fields!=='object')throw Error('Invalid page '+(i+1));
   const fields=Object.fromEntries(Desk.fields.map(k=>[k,String(s.fields[k]??'').slice(0,64)]));
   return {id:String(s.id||i+1).slice(0,45),image:s.image,fields,original:{...fields},note:''};
 });
 const reg=Desk.register(data.register||'');
 slips=next;ledger=reg;source=demo?'':String(data.source||'Imported')+' · '+String(data.mode||'');
 selected=0;tab='all';$('find').value='';render();$('list').scrollTop=0;
}
const tag=k=>'<span class="tag '+k+'">'+t(k)+'</span>';
function render(){
 document.documentElement.lang=lang?'hi':'en';
 document.querySelectorAll('[data-i]').forEach(el=>el.textContent=t(el.dataset.i));
 $('lang').textContent=lang?'English':'हिन्दी';
 $('reader').textContent=LIVE?'Patram 1.5 · '+LIVE:tr('Offline review desk','ऑफ़लाइन जाँच');
 $('mode').textContent=source||t('demo');
 $('intro').textContent=source?tr('Check every exception against its source before settling.','भुगतान से पहले हर अंतर की मूल पर्ची से जाँच करें।'):tr('Eight synthetic slips with prefilled values. No model inference in this example.','आठ काल्पनिक पर्चियाँ। इस उदाहरण के आँकड़े पहले से भरे हैं।');
 $('find').placeholder=t('find');$('find').setAttribute('aria-label',t('find'));
 rows=Desk.audit(slips,ledger);
 const matches=rows.filter(r=>!r.flags.length).length;
 const sum=rows.reduce((n,r)=>n+r.exposure,0);
 $('stats').innerHTML=[
  [t('slips'),slips.length,new Set(slips.map(s=>s.fields.member).filter(Boolean)).size+' '+t('members')],
  [t('ok'),matches,tr('Amount and weight checks pass','मिलान व गणना सही')],
  [t('needs'),rows.length-matches,tr('Includes missing entries','गायब प्रविष्टियाँ शामिल')],
  [t('delta'),money(sum),tr('Absolute gaps on valid pairs','केवल वैध जोड़ों का अंतर')]
 ].map(([a,b,c])=>'<div class="metric"><span>'+a+'</span><strong>'+b+'</strong><small>'+c+'</small></div>').join('');
 showList();
}
function date(v){
 const d=new Date(v+'T00:00:00Z');
 return isNaN(+d)?'—':d.toLocaleDateString(lang?'hi-IN':'en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
}
function showList(){
 $('tabs').innerHTML=['all','needs','ok'].map(k=>'<button aria-pressed="'+(tab===k)+'" data-tab="'+k+'">'+t(k)+'</button>').join('');
 const list=rows.filter(r=>(tab==='all'||(tab==='needs')===!!r.flags.length) && String(r.fields.member).toLowerCase().includes($('find').value.trim().toLowerCase()));
 if(!list.some(r=>r.index===selected))selected=list[0]?.index??-1;
 $('list').innerHTML='<div class="row labels"><span>'+t('member')+'</span><span>'+t('date')+'</span><span>'+t('amount')+'</span><span>'+t('status')+'</span></div>'+
 (list.map(r=>'<button class="row '+(r.index===selected?'picked':'')+'" data-idx="'+r.index+'"><span><b>'+esc(r.fields.member||'—')+'</b><small>'+esc(slips[r.index]?.id||t('led'))+(slips[r.index]?.note?' •':'')+'</small></span><span>'+date(r.fields.date)+'<small>'+esc(r.fields.shift)+'</small></span><span>'+money(r.amt)+'</span>'+tag(r.status)+'</button>').join('')||'<p class="empty">'+t('empty')+'</p>');
 $('foot').textContent=tr('Showing '+list.length+' of '+rows.length+' rows  ·  '+ledger.length+' register entries',list.length+' / '+rows.length+' पंक्तियाँ  ·  '+ledger.length+' रजिस्टर प्रविष्टियाँ');
 detail(rows.find(r=>r.index===selected));
}
function message(k,r){
 const gap=money(Math.abs(r.diff));
 const diff=r.diff>0?t('under'):t('over');
 return ({
 ok:tr('The printed total agrees with the register and the weight × rate calculation.','पर्ची, वजन × दर और रजिस्टर की राशि एक समान हैं।'),
 gap:tr('The register is '+gap+' '+diff+' the slip. Check the entry before payout.','रजिस्टर की राशि पर्ची से '+gap+' '+diff+' है। भुगतान से पहले जाँचें।'),
 absent:tr('No register entry for this member, date and shift. Check the original log.','इस सदस्य, दिनांक और पाली की प्रविष्टि नहीं मिली। मूल रजिस्टर देखें।'),
 orphan:tr('A register row has no matching slip. Request the paper copy.','रजिस्टर के लिए पर्ची नहीं मिली। मूल पर्ची माँगें।'),
 duplicate:tr('Several slips share this member, date and shift. Verify each delivery.','इस सदस्य की एक ही पाली में कई पर्चियाँ हैं। हर पर्ची जाँचें।'),
 multi:tr('Multiple rows in the register. Check for split deliveries.','रजिस्टर में कई प्रविष्टियाँ हैं। जाँचें कि दूध कई बार दिया गया था या नहीं।'),
 check:tr('One or more values are missing or invalid. Check the paper slip.','कुछ विवरण गायब या गलत हैं। मूल पर्ची जाँचें।'),
 unlinked:tr('Import the settlement register to compare amounts.','राशि मिलाने के लिए रजिस्टर खोलें।'),
 math:tr('Weight × rate gives '+money(r.expected)+'. Verify the printed amount, rate and any adjustments.','वजन × दर से '+money(r.expected)+' मिलता है। राशि और दर जाँचें।')
 })[k];
}
function detail(r){
 const dest=$('detail');
 if(!r){dest.innerHTML='<p class="empty">'+t('empty')+'</p>';return}
 const s=slips[r.index],f=r.fields;
 const items=[[t('milk'),f.milk],[t('kg'),f.kg],[t('fat')+' / '+t('snf'),(f.fat||'—')+' / '+(f.snf||'—')],[t('rate'),money(Desk.scaled(f.rate))],[t('amount'),money(r.amt)],[t('led'),money(r.recorded)]];
 dest.innerHTML='<div class="phead"><div><h2>'+t('member')+' '+esc(f.member||'—')+'</h2><p>'+esc([s?.id||t('led'),f.date,f.shift].join(' · '))+'</p></div>'+tag(r.status)+'</div>'+
 (s?'<div class="detailgrid"><button class="scan" id="zoom"><img alt="Slip '+esc(s.id)+'" src="'+s.image+'"><span>＋ '+t('zoom')+'</span></button><div>'+items.map(([k,v])=>'<div class="line"><span>'+k+'</span><b>'+esc(v||'—')+'</b></div>').join('')+'</div></div>':'<p>'+t('led')+' '+money(r.recorded)+'</p>')+
 '<div class="callout '+r.status+'"><b>'+esc(r.expected!=null?f.kg+' kg × '+money(Desk.scaled(f.rate))+' = '+money(r.expected):t(r.status))+'</b>'+
 (r.flags.length?r.flags:['ok']).map(k=>'<p>'+message(k,r)+'</p>').join('')+'</div>'+
 (s?.note?'<p class="note">'+esc(s.note)+'</p>':'')+
 '<div class="actions">'+(s?'<button class="primary" id="edit">'+t('edit')+'</button>':'')+'<button id="next">'+t('next')+'</button></div>';
 if(s){
   $('zoom').onclick=()=>modal(s.id,'<img alt="Slip" src="'+s.image+'">');
   $('edit').onclick=()=>edit(s);
 }
 $('next').onclick=()=>{
   const issues=rows.filter(x=>x.flags.length);
   if(!issues.length)return toast(t('empty'));
   selected=(issues.find(x=>x.index>selected)||issues[0]).index;tab='needs';$('find').value='';showList();
   document.querySelector('.picked')?.scrollIntoView({block:'nearest'});
 };
}
function edit(s){
 const markup=Desk.fields.map(k=>'<label>'+t(k)+'<input maxlength="64" name="'+k+'" value="'+esc(s.fields[k])+'"></label>').join('');
 modal(t('edit')+' · '+s.id,'<form id="editor"><div class="edit">'+markup+'<label class="wide">'+t('notes')+'<textarea rows="2" maxlength="320" name="note">'+esc(s.note)+'</textarea></label></div><p class="hint">'+tr('Copy the printed values only. Use YYYY-MM-DD, AM / PM and COW / BUFFALO. The register stays unchanged.','मूल पर्ची के मान भरें। YYYY-MM-DD, AM / PM और COW / BUFFALO का उपयोग करें। रजिस्टर नहीं बदलेगा।')+'</p><div class="actions"><button class="primary">'+t('save')+'</button><button type="button" id="undo">'+t('clear')+'</button></div></form>');
 $('undo').onclick=()=>Desk.fields.forEach(k=>$('editor').elements.namedItem(k).value=s.original[k]);
 $('editor').onsubmit=e=>{
   e.preventDefault();const data=new FormData(e.target);
   for(const k of Desk.fields)s.fields[k]=data.get(k).trim().toUpperCase();
   s.note=data.get('note').trim();$('modal').close();render();
 };
}
const readFile=file=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('File read failed'));r.readAsDataURL(file)});
$('open').onclick=()=>{
 modal(t('load'),'<p>'+tr('Use synthetic, public or permitted samples only. A new batch replaces this session.','केवल काल्पनिक, सार्वजनिक या अधिकृत नमूने चुनें। नया बैच वर्तमान सत्र को बदल देगा।')+'</p>'+
 '<h3>'+tr('1. Patram results (.json) or slip photos','1. Patram परिणाम (.json) या पर्चियाँ')+'</h3><p class="hint">'+(LIVE?tr('Up to 40 photos, one slip per page.','अधिकतम 40 पर्चियाँ, हर फ़ोटो में एक।'):tr('Offline mode accepts a desk JSON from the GPU notebook. Start the GPU server to read new photos.','ऑफ़लाइन मोड में GPU नोटबुक की JSON फ़ाइल चुनें। नई फ़ोटो के लिए GPU सर्वर चलाएँ।'))+'</p><input id="pack" type="file" multiple accept=".json'+(LIVE?',image/jpeg,image/webp,image/png':'')+'">'+
 '<h3>2. '+t('led')+' (.csv)</h3><p class="hint">'+tr('Choose only a CSV to replace the register for the current slips.','केवल CSV चुनने पर वर्तमान पर्चियों का रजिस्टर बदलेगा।')+'</p><input id="csv" type="file" accept=".csv"><button class="link" id="template">'+t('template')+'</button><div id="error" role="alert"></div><div class="actions"><button id="go" class="primary">'+t('load')+'</button></div>');
 $('template').onclick=()=>download('register.csv',SAMPLE.register);
 $('go').onclick=async()=>{
   const files=[...$('pack').files], file=$('csv').files[0], go=$('go'), error=$('error');
   go.disabled=true;error.textContent='';
   try{
     if(file?.size>1000000||files.reduce((n,f)=>n+f.size,0)>64000000)throw Error('Batch too large.');
     const csv=file?await file.text():undefined;
     if(csv!==undefined)Desk.register(csv);
     if(files.length===0 && file){ledger=Desk.register(csv);render()}
     else if(files.length===1 && files[0].name.toLowerCase().endsWith('.json')){
       const pack=JSON.parse(await files[0].text());if(csv!==undefined)pack.register=csv;setBatch(pack);
     }else if(files.length && files.length<=40 && LIVE){
       const next=[];
       for(const f of files){
         go.textContent=(next.length+1)+' / '+files.length;
         if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>8000000)throw Error('JPEG, PNG or WebP only, up to 8 MB per slip.');
         const resp=await fetch('/read',{method:'POST',body:f,headers:{'X-Desk':'local'}});
         const obj=await resp.json();if(!resp.ok)throw Error(obj.error);
         next.push({id:f.name,fields:obj.fields,image:await readFile(f)});
       }
       setBatch({source:'Patram 1.5',mode:LIVE,register:csv,slips:next});
     }else throw Error(tr('Select a desk JSON or a register CSV.','JSON या CSV चुनें।'));
     $('modal').close();
   }catch(e){error.textContent=e.message}
   finally{go.disabled=false;go.textContent=t('load')}
 };
};
$('help').onclick=()=>modal(t('guide'),tr(
 '<h3>1. Bring one collection centre</h3><p>Use one slip per member, date and shift, in kilograms. For a new batch, open the JSON generated by the notebook, or read photos with the local Patram GPU server. Pair them with a gross-amount register.</p><h3>2. Check each exception</h3><p>Compare the photo against the extracted fields. Record an observation or correct a transcription. A repeated shift may be a valid second delivery. Check it manually.</p><h3>3. Share the review</h3><p>Export the CSV with original values, edits, notes and flags. The gap adds absolute differences for unique pairs with valid arithmetic. It excludes missing or ambiguous entries. This desk cannot approve or change payments.</p>',
 '<h3>1. एक केंद्र का हिसाब</h3><p>एक सदस्य की एक तारीख और पाली में एक ही पर्ची रखें। वजन किलोग्राम में हो। नोटबुक से JSON परिणाम या GPU सर्वर से फ़ोटो चुनें और सकल राशि की CSV जोड़ें।</p><h3>2. मूल पर्ची जाँचें</h3><p>हर अंतर का मिलान करें। गलत पढ़े गए मान सुधारें या टिप्पणी जोड़ें। दो पर्चियों का मतलब दो अलग आपूर्तियाँ भी हो सकता है।</p><h3>3. समीक्षा सहेजें</h3><p>CSV में मूल मान, संशोधन और टिप्पणी सहेजें। कुल अंतर में केवल सही गणना वाले अद्वितीय जोड़े हैं। यह ऐप भुगतान नहीं करता।</p>'));
$('lang').onclick=()=>{lang=1-lang;render()};
$('reset').onclick=()=>{if(confirm(tr('Replace this session with the example?','वर्तमान सत्र बदलें?')))setBatch(SAMPLE,true)};
$('download').onclick=()=>download('doodhhisab-review.csv','\ufeff'+Desk.csv(rows,slips));
$('tabs').onclick=e=>{if(e.target.dataset.tab){tab=e.target.dataset.tab;showList();$('list').scrollTop=0}};
$('find').oninput=showList;
$('list').onclick=e=>{const b=e.target.closest('[data-idx]');if(!b)return;selected=Number(b.dataset.idx);showList();if(innerWidth<=900)$('detail').scrollIntoView({behavior:'smooth'})};
setBatch(SAMPLE,true);
