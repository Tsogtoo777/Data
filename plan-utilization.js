(function(){
'use strict';
const ID='planUtilization', $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n||0).toLocaleString('mn-MN',{maximumFractionDigits:1});
const sum=(a,k)=>a.reduce((v,x)=>v+Number(x[k]||0),0);
async function readAll(path){
 const out=[];
 for(let offset=0;;offset+=500){
  const rows=await api(path+'&limit=500&offset='+offset);
  if(!Array.isArray(rows))throw Error('Supabase-ийн хариу буруу байна.');
  out.push(...rows);if(rows.length<500)return out;
 }
}
function section(){let s=$(ID);if(!s){s=document.createElement('section');s.id=ID;s.style.display='none';document.querySelector('main').append(s);}return s;}
function init(){
 const nav=document.querySelector('nav');if(!nav||nav.querySelector('[data-plan-utilization]'))return;
 const b=document.createElement('button');b.type='button';b.textContent='Төлөвлөгөө ба гүйцэтгэл';b.dataset.planUtilization='1';nav.insertBefore(b,$('logoutButton')||null);b.addEventListener('click',open);section();
}
function open(){
 ['dash','allTimeline','eq','hour','production','shiftReview','handover','report'].forEach(id=>{const e=$(id);if(e)e.style.display='none';});
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.planUtilization==='1'));
 section().style.display='block';render();load();
}
function render(){
 const s=section(), y=new Date().getFullYear();
 s.innerHTML='<div class="card pva-head"><div><h2>Төлөвлөгөө ба гүйцэтгэл</h2><small>2026 оны төлөвлөгөө · DATA Event-ийн бодит бүртгэл · UTC+8</small></div><div class="pva-filter"><label>Эхлэх<input id="pvaFrom" type="date" value="2026-01-01"></label><label>Дуусах<input id="pvaTo" type="date" value="2026-12-31"></label><button class="primary" id="pvaRefresh">Шинэчлэх</button></div></div><div id="pvaStatus" class="card">Supabase-аас мэдээлэл уншиж байна…</div><div id="pvaKpis" class="stats"></div><div id="pvaTable" class="card"></div><div id="pvaActual" class="card"></div><div class="card pva-note"><b>Өгөгдлийн тайлбар</b><p>Төлөвлөгөө нь 2026 төлөвлөгөө.xlsx-ийн өдөрчилсөн утга. Өрөмдлөгийн бодит гүйцэтгэлийг тууш метрээр шууд харьцуулна. Тээврийн рейсийг тусад нь харуулна. Рейсийг тонн эсвэл м³ болгон хувиргах даацын баталгаатай коэффициент байхгүй тул хүдэр, хөрс, уулын цулын гүйцэтгэл гэж таамгаар тооцохгүй.</p><p>Гаднын Excel-ийн Экс Цагийн бүтээл болон Dashboard файлууд ирээгүй тул Excel-ийн томьёогоор гарсан тоонуудыг импортлоогүй.</p></div>';
 $('pvaRefresh').addEventListener('click',load);
}
async function load(){
 const status=$('pvaStatus'),btn=$('pvaRefresh');if(!status)return;btn.disabled=true;status.textContent='Төлөвлөгөө болон бодит бүртгэлийг уншиж байна…';
 try{
  const from=$('pvaFrom').value,to=$('pvaTo').value;if(!from||!to||from>to)throw Error('Огнооны муж буруу байна.');
  const imports=await readAll('ets_plan_imports_v1?select=id,plan_year,source_filename,imported_at&plan_year=eq.2026&order=imported_at.desc');
  if(!imports.length)throw Error('2026 оны төлөвлөгөөний импорт олдсонгүй.');
  const imp=imports[0];
  const plans=await readAll('ets_production_plan_daily_v1?select=plan_date,metric_code,metric_name,unit,planned_value,equipment_name&import_id=eq.'+encodeURIComponent(imp.id)+'&plan_date=gte.'+from+'&plan_date=lte.'+to+'&order=plan_date.asc');
  const actual=await readAll('production_logs?select=id,production_date,amount,measure_type,material_type,production_type,equipment_name,equipment_id,hour_slot&production_date=gte.'+from+'&production_date=lte.'+to+'&order=production_date.asc');
  const pmap=new Map();for(const p of plans){const k=p.metric_code+'|'+(p.equipment_name||'');const x=pmap.get(k)||{code:p.metric_code,name:p.metric_name,unit:p.unit,plan:0,days:0};x.plan+=Number(p.planned_value||0);x.days++;pmap.set(k,x);}
  const drill=actual.filter(x=>x.measure_type==='тууш метр'&&['Өрөмдсөн цооног','Өрмийн бүтээл'].includes(String(x.production_type||'')));
  const recovery=actual.filter(x=>x.measure_type==='тууш метр'&&['Сэргээлсэн цооног','Сэргээлт'].includes(String(x.production_type||'')));
  const trips=actual.filter(x=>x.measure_type==='рейс');
  const pDrill=sum([...pmap.values()].filter(x=>x.code==='drilling'),'plan');
  const pRecovery=sum([...pmap.values()].filter(x=>x.code==='drilling_recovered'),'plan');
  const aDrill=sum(drill,'amount'),aRecovery=sum(recovery,'amount');
  const pct=(a,p)=>p>0?fmt(a/p*100)+'%':'—';
  const kpis=[['Төлөвлөгөөний мөр',plans.length.toLocaleString('mn-MN')],['Өрөмдлөгийн төлөвлөгөө',fmt(pDrill)+' тууш.м'],['Өрмийн бодит бүтээл',fmt(aDrill)+' тууш.м'],['Өрөмдлөгийн биелэлт',pct(aDrill,pDrill)],['Сэргээлтийн бодит',fmt(aRecovery)+' тууш.м'],['Рейсийн бодит',fmt(sum(trips,'amount'))+' рейс']];
  $('pvaKpis').innerHTML=kpis.map(([n,v])=>'<div class="stat"><small>'+esc(n)+'</small><b>'+esc(v)+'</b></div>').join('');
  const rows=[...pmap.values()].sort((a,b)=>a.name.localeCompare(b.name,'mn'));
  $('pvaTable').innerHTML='<h3>Төлөвлөгөө · сонгосон хугацаа</h3><div class="pva-scroll"><table><thead><tr><th>Үзүүлэлт</th><th>Нэгж</th><th>Төлөвлөгөө</th><th>Өдөр</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+esc(x.unit||'')+'</td><td>'+fmt(x.code==='stripping_ratio'&&x.days?x.plan/x.days:x.plan)+(x.code==='stripping_ratio'?' дундаж':'')+'</td><td>'+x.days+'</td></tr>').join('')+'</tbody></table></div>';
  const byMat=new Map();for(const t of trips){const k=t.material_type||'Тодорхойгүй';byMat.set(k,(byMat.get(k)||0)+Number(t.amount||0));}
  const tripRows=[...byMat].sort((a,b)=>b[1]-a[1]);
  $('pvaActual').innerHTML='<h3>Бодит гүйцэтгэл · DATA Event</h3><div class="pva-scroll"><table><thead><tr><th>Үзүүлэлт</th><th>Бодит</th><th>Бүртгэл</th><th>Харьцуулалт</th></tr></thead><tbody><tr><td>Өрмийн бүтээл</td><td>'+fmt(aDrill)+' тууш.м</td><td>'+drill.length+'</td><td>'+pct(aDrill,pDrill)+'</td></tr><tr><td>Сэргээлт</td><td>'+fmt(aRecovery)+' тууш.м</td><td>'+recovery.length+'</td><td>'+pct(aRecovery,pRecovery)+'</td></tr>'+tripRows.map(([n,v])=>'<tr><td>'+esc(n)+' · рейс</td><td>'+fmt(v)+'</td><td>'+trips.filter(t=>(t.material_type||'Тодорхойгүй')===n).length+'</td><td>Төлөвлөгөөний нэгж таарахгүй</td></tr>').join('')+'</tbody></table></div>';
  const dates=actual.map(x=>x.production_date).filter(Boolean).sort();
  status.innerHTML='<b>'+esc(from)+' — '+esc(to)+'</b> · Эх сурвалж: '+esc(imp.source_filename)+' · '+plans.length.toLocaleString('mn-MN')+' төлөвлөгөөний мөр · '+actual.length+' бодит бүртгэл. '+(dates.length?'Бодит бүртгэлийн огноо: '+dates[0]+' — '+dates[dates.length-1]+'.':'Энэ хугацаанд бодит бүртгэл алга.')+' <span class="pva-tag">Өрөмдлөгийн метрийг шууд харьцуулсан</span>';
 }catch(e){status.innerHTML='<span class="err">Тайлан уншиж чадсангүй: '+esc(e.message)+'</span>';}
 finally{btn.disabled=false;}
}
const css=document.createElement('style');css.textContent='#planUtilization{max-width:1800px;margin:auto;padding:18px 20px 34px;color:var(--ui-text,inherit)}#planUtilization .card{border:1px solid var(--ui-line,#293244);border-radius:16px;padding:20px;background:var(--ui-card,#151b27);margin-bottom:14px}#planUtilization .pva-head{display:flex;justify-content:space-between;align-items:center;gap:18px;flex-wrap:wrap;background:linear-gradient(125deg,rgba(37,99,235,.13),transparent)}#planUtilization h2{margin:0 0 5px;font-size:26px}#planUtilization small{color:var(--ui-muted,#9aa7b8)}#planUtilization .pva-filter{display:flex;align-items:end;gap:10px;flex-wrap:wrap}#planUtilization label{font-size:12px;color:var(--ui-muted,#9aa7b8)}#planUtilization input{display:block;margin-top:5px;padding:9px;border:1px solid var(--ui-line,#293244);border-radius:9px;background:var(--ui-card,#151b27);color:inherit}#planUtilization button{min-height:38px;border-radius:9px;padding:0 16px}#planUtilization .stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:14px 0}#planUtilization .stat{border:1px solid var(--ui-line,#293244);border-radius:14px;padding:16px;background:var(--ui-card,#151b27)}#planUtilization .stat small{display:block;font-size:12px}#planUtilization .stat b{display:block;font-size:24px;margin-top:8px;font-variant-numeric:tabular-nums}#planUtilization h3{margin:0 0 12px;font-size:17px}#planUtilization .pva-scroll{overflow:auto;border:1px solid var(--ui-line,#293244);border-radius:11px}#planUtilization table{width:100%;border-collapse:collapse;min-width:550px}#planUtilization th,#planUtilization td{padding:11px 14px;border-bottom:1px solid var(--ui-line,#293244);text-align:left;font-size:12px}#planUtilization th{color:var(--ui-muted,#9aa7b8);background:rgba(148,163,184,.06)}#planUtilization .pva-tag{display:inline-block;margin:5px;padding:4px 8px;border-radius:20px;background:rgba(34,197,94,.12);color:#22c55e;font-size:11px}#planUtilization .pva-note p{font-size:12px;line-height:1.65;color:var(--ui-muted,#9aa7b8)}#planUtilization .err{color:#fca5a5}@media(max-width:760px){#planUtilization{padding:10px}#planUtilization .stats{grid-template-columns:repeat(2,minmax(0,1fr))}#planUtilization .stat b{font-size:19px}#planUtilization .card{padding:14px}}';document.head.append(css);
document.addEventListener('DOMContentLoaded',init);if(document.readyState!=='loading')init();
document.addEventListener('click',e=>{if(e.target.closest?.('nav button[data-page]'))setTimeout(()=>{const s=$(ID);if(s)s.style.display='none';},0);});
window.PlanUtilization={open,load};
})();