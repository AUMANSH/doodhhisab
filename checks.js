'use strict';
const Desk = (() => {
  const fields = ['member','date','shift','milk','kg','fat','snf','rate','amount'];
  const clean = v => String(v ?? '').trim();
  const key = f => [f.member,f.date,f.shift].map(clean).join('|');
  function validKey(f) {
    const d = new Date(clean(f.date)+'T00:00:00Z');
    return /^[0-9A-Z][0-9A-Z-]{0,23}$/.test(clean(f.member)) && ['AM','PM'].includes(f.shift) &&
      /^\d{4}-\d{2}-\d{2}$/.test(f.date) && !isNaN(+d) && d.toISOString().slice(0,10)===f.date;
  }
  // Integer paise and grams. Input bounds keep products below MAX_SAFE_INTEGER.
  function scaled(v,places=2) {
    const s = clean(v);
    if(!/^\d{1,5}(\.\d+)?$/.test(s)) return null;
    const [whole,frac=''] = s.split('.');
    return frac.length>places ? null : Number(whole+frac.padEnd(places,'0'));
  }
  function register(csv) {
    if(!clean(csv)) return [];
    const [head,...lines]=csv.trim().replace(/^\uFEFF/,'').split(/\r?\n/);
    if(head.trim()!=='member,date,shift,amount') throw Error('Use the CSV template header: member,date,shift,amount');
    if(lines.length>5000) throw Error('Maximum 5,000 register entries per session.');
    return lines.filter(line=>line.trim()).map((line,i)=>{
      const parts=line.split(',').map(x=>x.trim().replace(/^"([^"]*)"$/,'$1'));
      const [member,date,shift,amount]=parts;
      const f={member,date,shift,amount};
      if(parts.length!==4 || !validKey(f) || scaled(amount)===null)
        throw Error('Invalid register row '+(i+2)+'. Use YYYY-MM-DD, AM or PM and a numeric amount.');
      return f;
    });
  }
  function audit(slips,ledger) {
    const group = new Map(), counts=new Map();
    for(const v of ledger) {
      const k=key(v);
      if(!group.has(k)) group.set(k,[]);
      group.get(k).push(v);
    }
    for(const s of slips) if(validKey(s.fields)) {
      const k=key(s.fields);
      counts.set(k,(counts.get(k)||0)+1);
    }
    const rows=slips.map((s,index)=>{
      const f=s.fields, k=key(f), hits=validKey(f)?group.get(k)||[]:[];
      const rate=scaled(f.rate), grams=scaled(f.kg,3), amt=scaled(f.amount);
      const expected=rate && grams ? Math.floor((rate*grams+500)/1000) : null;
      const flags=[];
      if(!validKey(f) || !amt || !expected || !['COW','BUFFALO'].includes(f.milk) ||
        ![f.fat,f.snf].every(v=>scaled(v)>0&&scaled(v)<=10000)) flags.push('check');
      if(validKey(f) && counts.get(k)>1) flags.push('duplicate');
      if(hits.length>1) flags.push('multi');
      if(expected!==null&&amt!==null&&amt!==expected) flags.push('math');
      if(validKey(f) && !hits.length) flags.push(ledger.length?'absent':'unlinked');
      const recorded=hits.length===1?scaled(hits[0].amount):null;
      const diff=amt!==null&&recorded!==null?amt-recorded:null;
      if(diff) flags.push('gap');
      return {index,fields:f,flags,amt,recorded,diff,expected,status:flags[0]||'ok',
              // Do not count incomplete, duplicate, or inconsistent slips as exposure.
              exposure:flags.length===1&&flags[0]==='gap'?Math.abs(diff):0};
    });
    ledger.forEach((f,i)=>{
      if(!counts.has(key(f))) {
        const flags=group.get(key(f)).length===1?['orphan']:['multi','orphan'];
        rows.push({index:slips.length+i,fields:f,flags,amt:null,recorded:scaled(f.amount),
                   diff:null,expected:null,status:flags[0],exposure:0,orphan:true});
      }
    });
    return rows;
  }
  function csv(rows,slips) {
    const cell = x => {
      let s=clean(x);
      if(/^[=+@\-\t\r]/.test(s)) s="'"+s;
      return '"'+s.replaceAll('"','""')+'"';
    };
    const val = x => x==null?'':(x/100).toFixed(2);
    const header=['source_id',...fields,'register_inr','calculated_inr','status','note','original_fields'];
    return [header,...rows.map(r=>{
      const s=slips[r.index];
      return [s?.id||'register',...fields.map(k=>s?.fields[k]??''),val(r.recorded),val(r.expected),
        r.flags.join('|')||'ok',s?.note||'',JSON.stringify(s?.original||r.fields)];
    })].map(row=>row.map(cell).join(',')).join('\r\n');
  }
  return {fields,key,scaled,register,audit,csv};
})();
if(typeof module!=='undefined') module.exports=Desk;
