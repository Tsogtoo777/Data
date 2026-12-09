(function(){
'use strict';
const ID='planUtilization';
const OFFSET=8*60*60*1000;
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const localDay=ms=>new Date(ms+OFFSET).toISOString().slice(0,10);
function bounds(day,shift){
 const start=Date.parse(day+'T'+(shift==='өдөр'?'07':'19')+':00:00+08:00');
 if(!Number.isFinite(start))throw Error('Огноо буруу байна.');
 return [start,start+12*3600000];
}
function category(status){return window.DataStatusCatalog?.index(status)??-1;}
function overlap(a,b,c,d){return Math.max(0,Math.min(b,d)-Math.max(a,c));}
function pct(n,d){return d>0?(n/d*100):0;}
function fmt(n){return (n||0).toLocaleString('mn-MN',{minimumFractionDigits:1,maximumFractionDigits:1});}
function dur(ms){return fmt(ms/3600000)+' цаг';}
function getSection(){
 let s=$(ID);if(!s){s=document.createElement('section');s.id=ID;s.style.display='none';document.querySelector('main').append(s);}
 return s;
}
function init(){
 const menu=$('extraPanelD2');if(!menu||menu.querySelector('[data-plan-utilization]'))return;
 const btn=document.createElement('button');btn.type='button';btn.textContent='Төлөвлөгөө ба гүйцэтгэл';btn.dataset.planUtilization='1';menu.append(btn);
 btn.addEventListener('click',()=>open());
 getSection();
}
function open(){
 ['dash','allTimeline','eq','hour','production','shiftReview','handover','report'].forEach(id=>{const el=$(id);if(el)el.style.display='none';});
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.planUtilization==='1'));
 const details=$('extraMenuD2');if(details){details.open=false;details.classList.add('selected');}
 const section=getSection();section.style.display='block';
 renderShell();load();
}
function renderShell(){
 const now=window.MeterCoreQ6?.shiftNow?.()||{day:localDay(Date.now()),shift:'өдөр'};
 const section=getSection();
 section.innerHTML='<div class="card plan-head"><div><h2>Төлөвлөгөө ба гүйцэтгэл</h2><small>DATA Event · бодит бүртгэлээс тооцсон · UTC+8</small></div><div class="plan-filters"><label>Огноо<input id="puDate" type="date" value="'+esc(now.day)+'"></label><label>Ээлж<select id="puShift"><option value="өдөр" '+(now.shift==='өдөр'?'selected':'')+'>Өдөр 07:00–19:00</option><option value="шөнө" '+(now.shift==='шөнө'?'selected':'')+'>Шөнө 19:00–07:00</option></select></label><button class="primary" id="puRefresh">Шинэчлэх</button></div></div><div id="puStatus" class="card" role="status">Мэдээлэл уншиж байна…</div><div id="puKpis" class="stats"></div><div id="puBreakdown" class="card"></div><div id="puTable" class="card"></div><div class="card"><b>Тооцооны тайлбар</b><p>Бэлэн байдал = (ээлжийн төлөвлөсөн цаг − төлөвлөгөөт засвар − бүртгэгдсэн эвдрэл/засварын цаг) ÷ төлөвлөсөн цаг.</p><p>Бэлэн цагийн ашиглалт = бүтээлтэй цаг ÷ бэлэн цаг.</p><p>Нийт цагийн ашиглалт = бүтээлтэй цаг ÷ ээлжийн төлөвлөсөн цаг.</p><small>Норматив, бэлэн нөөц, оператор/талбайн хүлээлт зэрэг нь тусдаа ангилалд үлдэнэ. Бүртгэлгүй цагийг бүтээлтэй гэж тооцохгүй. Давхардсан бүртгэлийг анхааруулна.</small></div>';
 $('puRefresh').addEventListener('click',load);
 $('puDate').addEventListener('change',load);$('puShift').addEventListener('change',load);
}
async function readAll(path){
 const rows=[];
 for(let offset=0;;offset+=500){
  const part=await api(path+'&limit=500&offset='+offset);
  if(!Array.isArray(part))throw Error('Серверийн хариу буруу.');
  rows.push(...part);if(part.length<500)return rows;
 }
}
async function load(){
 const status=$('puStatus');if(!status)return;
 const button=$('puRefresh');if(button)button.disabled=true;
 status.textContent='Supabase-аас тухайн ээлжийн мэдээллийг уншиж байна…';
 try{
  if(!navigator.onLine)throw Error('Энэ тайланг гаргахад интернэт холболт шаардлагатай.');
  const day=$('puDate').value,shift=$('puShift').value,[lo,hi]=bounds(day,shift),asOf=Math.min(Date.now(),hi);
  if(lo>Date.now())throw Error('Ирээдүйн ээлж сонгосон байна.');
  const equipmentRows=await readAll('equipment?select=id,name,equipment_type&order=name');
  const q='equipment_events?select=id,equipment_id,status,start_time,end_time&start_time=lt.'+encodeURIComponent(new Date(asOf).toISOString())+'&or=(end_time.gt.'+encodeURIComponent(new Date(lo).toISOString())+',end_time.is.null)&order=start_time.asc,id.asc';
  const eventRows=await readAll(q);
  const byId=new Map(equipmentRows.map(e=>[String(e.id),{equipment:e,productive:0,planned:0,breakdown:0,ready:0,normative:0,operating:0,supply:0,external:0,unclassified:0,events:[]}]));
  let overlapCount=0,overlapMs=0,gapMs=0,openCount=0;
  for(const e of eventRows){
   const key=String(e.equipment_id),r=byId.get(key);if(!r)continue;
   const start=Date.parse(e.start_time),end=e.end_time?Date.parse(e.end_time):asOf;
   if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)continue;
   const a=Math.max(start,lo),b=Math.min(end,asOf);if(b<=a)continue;
   if(!e.end_time)openCount++;
   r.events.push({start:a,end:b,status:e.status,category:category(e.status)});
  }
  // Sweep timelines: overlapping records are excluded from KPI totals.
  for(const r of byId.values()){
   const points=[...new Set([lo,asOf,...r.events.flatMap(e=>[e.start,e.end])])].sort((a,b)=>a-b);
   for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],ms=b-a;if(ms<=0)continue;
    const active=r.events.filter(e=>e.start<b&&e.end>a);
    if(active.length===0){gapMs+=ms;continue;}
    if(active.length>1){overlapCount++;overlapMs+=ms;continue;}
    const c=active[0].category;
    if(c===0)r.productive+=ms;else if(c===1)r.ready+=ms;else if(c===2)r.normative+=ms;else if(c===3)r.operating+=ms;else if(c===4)r.planned+=ms;else if(c===5)r.breakdown+=ms;else if(c===6)r.supply+=ms;else if(c===7)r.external+=ms;else r.unclassified+=ms;
   }
  }
  const rows=[...byId.values()].map(r=>{
   const plannedMs=Math.max(0,asOf-lo),down=r.planned+r.breakdown,available=Math.max(0,plannedMs-down);
   return {...r,plannedMs,available,availability:pct(available,plannedMs),uoa:pct(r.productive,available),asset:pct(r.productive,plannedMs)};
  });
  const sum=k=>rows.reduce((a,r)=>a+r[k],0),plannedMs=Math.max(0,asOf-lo)*rows.length,prod=sum('productive'),pm=sum('planned'),bd=sum('breakdown'),avail=Math.max(0,plannedMs-pm-bd);
  const metrics=[
   ['Техникийн бэлэн байдал',pct(avail,plannedMs),'(ээлжийн цаг − төлөвлөгөөт засвар − эвдрэл/засвар) ÷ ээлжийн цаг'],
   ['Бэлэн цагийн ашиглалт',pct(prod,avail),'давхардалгүй бүтээлтэй цаг ÷ бэлэн цаг'],
   ['Нийт цагийн ашиглалт',pct(prod,plannedMs),'давхардалгүй бүтээлтэй цаг ÷ ээлжийн цаг'],
   ['Бүтээлтэй цаг',dur(prod),'Зөвхөн давхардалгүй бүтээлтэй төлөв'],
   ['Төлөвлөгөөт засвар',dur(pm),'DATA Event-ийн бодит төлөвийн бүртгэл'],
   ['Эвдрэл, засвар',dur(bd),'DATA Event-ийн бодит төлөвийн бүртгэл']
  ];
  $('puKpis').innerHTML=metrics.map(([label,value,sub])=>'<div class="stat"><small>'+esc(label)+'</small><b>'+ (typeof value==='number'?fmt(value)+'%':esc(value))+'</b><small>'+esc(sub)+'</small></div>').join('');
  const categories=[['Бүтээлтэй',prod],['Бэлэн нөөцөнд',sum('ready')],['Норматив',sum('normative')],['Ашиглалтаас шалтгаалсан',sum('operating')],['Төлөвлөгөөт засвар',pm],['Эвдрэл / засвар',bd],['Сэлбэг хангамж',sum('supply')],['Гадны нөлөөлөл',sum('external')],['Ангилагдаагүй',sum('unclassified')]];
  $('puBreakdown').innerHTML='<h3>Ээлжийн цагийн задаргаа</h3><div class="pu-bars">'+categories.map(([n,v])=>'<div class="pu-bar"><span>'+esc(n)+'</span><div><i style="width:'+Math.min(100,pct(v,plannedMs))+'%"></i></div><b>'+dur(v)+'</b></div>').join('')+'</div>';
  $('puTable').innerHTML='<h3>Техник тус бүр</h3><div class="pu-scroll"><table><thead><tr><th>Техник</th><th>Бэлэн байдал</th><th>Бэлэн цагийн ашиглалт</th><th>Нийт ашиглалт</th><th>Бүтээлтэй</th><th>Төлөвлөгөөт засвар</th><th>Эвдрэл/засвар</th></tr></thead><tbody>'+rows.map(r=>'<tr><td><b>'+esc(r.equipment.name)+'</b><small>'+esc(r.equipment.equipment_type||'')+'</small></td><td>'+fmt(r.availability)+'%</td><td>'+fmt(r.uoa)+'%</td><td>'+fmt(r.asset)+'%</td><td>'+dur(r.productive)+'</td><td>'+dur(r.planned)+'</td><td>'+dur(r.breakdown)+'</td></tr>').join('')+'</tbody></table></div>';
  status.innerHTML='<b>'+esc(day)+' · '+(shift==='өдөр'?'Өдрийн ээлж':'Шөнийн ээлж')+'</b> · '+rows.length+' техник · '+eventRows.length+' бүртгэл уншлаа. '+(asOf<hi?'Ээлжийн явцын тооцоо ('+new Date(asOf).toLocaleTimeString('mn-MN',{hour:'2-digit',minute:'2-digit'})+' хүртэл).':'Ээлж дууссан.')+(openCount?' Нээлттэй төлөв: '+openCount+'.':'')+(overlapCount?' <span class="err">Давхардсан интервал: '+overlapCount+' хэсэг ('+dur(overlapMs)+') — KPI-ээс хассан.</span>':'')+(gapMs?' Бүртгэлгүй завсар: '+dur(gapMs)+'.':'');
 }catch(e){status.innerHTML='<span class="err">Тайлан уншиж чадсангүй: '+esc(e.message)+'</span>';}
 finally{if(button)button.disabled=false;}
}
const style=document.createElement('style');style.textContent='#planUtilization{max-width:1800px;margin:0 auto;padding:12px 18px 30px}#planUtilization .plan-head{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}#planUtilization .plan-head h2{margin:0 0 4px}#planUtilization .plan-filters{display:flex;align-items:end;gap:8px;flex-wrap:wrap}#planUtilization .plan-filters label{min-width:145px}#planUtilization .stats{grid-template-columns:repeat(3,minmax(0,1fr));margin:12px 0}#planUtilization .stat b{font-size:22px}#planUtilization .pu-bars{display:grid;gap:9px}#planUtilization .pu-bar{display:grid;grid-template-columns:minmax(150px,1fr) minmax(100px,2fr) 90px;align-items:center;gap:10px}#planUtilization .pu-bar>div{height:10px;border-radius:10px;background:#3b414a;overflow:hidden}#planUtilization .pu-bar i{display:block;height:100%;background:#ff842e;border-radius:10px}#planUtilization .pu-bar b{text-align:right;font-variant-numeric:tabular-nums}#planUtilization .pu-scroll{overflow:auto}#planUtilization table{width:100%;min-width:850px;border-collapse:collapse}#planUtilization th,#planUtilization td{border-bottom:1px solid var(--ui-line);text-align:right;white-space:nowrap}#planUtilization th:first-child,#planUtilization td:first-child{text-align:left}#planUtilization td small{display:block;color:var(--ui-muted)}#planUtilization .err{padding:8px;border-radius:6px;color:#ffd0d4}@media(max-width:760px){#planUtilization{padding:10px 12px 28px}#planUtilization .stats{grid-template-columns:repeat(2,minmax(0,1fr))}#planUtilization .pu-bar{grid-template-columns:1fr 75px;gap:5px}#planUtilization .pu-bar>div{grid-column:1/-1;grid-row:2}#planUtilization .pu-bar b{grid-column:2;grid-row:1}}';document.head.append(style);
document.addEventListener('DOMContentLoaded',init);if(document.readyState!=='loading')init();
document.addEventListener('click',event=>{if(event.target.closest?.('nav button[data-page]')){setTimeout(()=>{const s=$(ID);if(s)s.style.display='none';const d=$('extraMenuD2');if(d)d.classList.remove('selected');},0);}});
window.PlanUtilization={open,load};
})();