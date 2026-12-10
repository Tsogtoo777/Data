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
  const palette=['#22c55e','#60a5fa','#f59e0b','#fb923c','#a78bfa','#ef4444','#94a3b8','#8b5cf6','#64748b'];
  const total=categories.reduce((a,x)=>a+x[1],0)||1;
  const productiveShare=pct(prod,plannedMs);
  const ringStops=[];let cursor=0;
  categories.forEach(([name,value],i)=>{const part=pct(value,total);ringStops.push(palette[i]+' '+cursor.toFixed(2)+'% '+(cursor+part).toFixed(2)+'%');cursor+=part;});
  $('puBreakdown').innerHTML='<div class="pu-chart-head"><div><h3>Ээлжийн цагийн бүтэц</h3><p>Бүртгэгдсэн төлөвүүдийн эзлэх хувь · нийт '+dur(total)+'</p></div><span class="pu-live"><i></i> Бодит бүртгэл</span></div><div class="pu-chart-layout"><div class="pu-donut" style="background:conic-gradient('+ringStops.join(',')+')"><div><b>'+fmt(productiveShare)+'%</b><small>Бүтээлтэй</small></div></div><div class="pu-legend">'+categories.map(([n,v],i)=>'<div class="pu-legend-row"><span class="pu-dot" style="--dot:'+palette[i]+'"></span><span>'+esc(n)+'</span><b>'+dur(v)+'</b><small>'+fmt(pct(v,total))+'%</small></div>').join('')+'</div></div><div class="pu-stacked">'+categories.map(([n,v],i)=>'<i title="'+esc(n)+' · '+dur(v)+'" style="width:'+pct(v,total)+'%;background:'+palette[i]+'"></i>').join('')+'</div>';
  $('puTable').innerHTML='<h3>Техник тус бүр</h3><div class="pu-scroll"><table><thead><tr><th>Техник</th><th>Бэлэн байдал</th><th>Бэлэн цагийн ашиглалт</th><th>Нийт ашиглалт</th><th>Бүтээлтэй</th><th>Төлөвлөгөөт засвар</th><th>Эвдрэл/засвар</th></tr></thead><tbody>'+rows.map(r=>'<tr><td><b>'+esc(r.equipment.name)+'</b><small>'+esc(r.equipment.equipment_type||'')+'</small></td><td>'+fmt(r.availability)+'%</td><td>'+fmt(r.uoa)+'%</td><td>'+fmt(r.asset)+'%</td><td>'+dur(r.productive)+'</td><td>'+dur(r.planned)+'</td><td>'+dur(r.breakdown)+'</td></tr>').join('')+'</tbody></table></div>';
  status.innerHTML='<b>'+esc(day)+' · '+(shift==='өдөр'?'Өдрийн ээлж':'Шөнийн ээлж')+'</b> · '+rows.length+' техник · '+eventRows.length+' бүртгэл уншлаа. '+(asOf<hi?'Ээлжийн явцын тооцоо ('+new Date(asOf).toLocaleTimeString('mn-MN',{hour:'2-digit',minute:'2-digit'})+' хүртэл).':'Ээлж дууссан.')+(openCount?' Нээлттэй төлөв: '+openCount+'.':'')+(overlapCount?' <span class="err">Давхардсан интервал: '+overlapCount+' хэсэг ('+dur(overlapMs)+') — KPI-ээс хассан.</span>':'')+(gapMs?' Бүртгэлгүй завсар: '+dur(gapMs)+'.':'');
 }catch(e){status.innerHTML='<span class="err">Тайлан уншиж чадсангүй: '+esc(e.message)+'</span>';}
 finally{if(button)button.disabled=false;}
}
const style=document.createElement('style');style.textContent="#planUtilization{--pu-bg:var(--ui-card,#151b27);--pu-line:var(--ui-line,#293244);--pu-muted:var(--ui-muted,#9aa7b8);max-width:1800px;margin:0 auto;padding:18px 20px 34px;color:var(--ui-text,inherit)}#planUtilization .card{border:1px solid var(--pu-line);border-radius:16px;padding:20px;background:var(--pu-bg);box-shadow:0 8px 28px rgba(0,0,0,.12);margin-bottom:14px}#planUtilization .plan-head{display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap;background:linear-gradient(125deg,rgba(37,99,235,.13),rgba(14,165,233,.04)),var(--pu-bg)}#planUtilization .plan-head h2{margin:0 0 5px;font-size:clamp(21px,2vw,28px);letter-spacing:-.5px}#planUtilization .plan-head small,#planUtilization .pu-chart-head p{color:var(--pu-muted)}#planUtilization .plan-filters{display:flex;align-items:end;gap:10px;flex-wrap:wrap}#planUtilization .plan-filters label{min-width:150px;font-size:12px;color:var(--pu-muted);font-weight:600}#planUtilization .plan-filters input,#planUtilization .plan-filters select{display:block;width:100%;margin-top:5px;min-height:40px;border:1px solid var(--pu-line);border-radius:10px;padding:8px 11px;background:var(--pu-bg);color:inherit}#planUtilization #puRefresh{min-height:40px;border-radius:10px;padding:0 17px;font-weight:700}#planUtilization #puStatus{font-size:13px;color:var(--pu-muted);line-height:1.65}#planUtilization .stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:14px 0}#planUtilization .stat{position:relative;overflow:hidden;border:1px solid var(--pu-line);border-radius:15px;padding:17px 18px;background:linear-gradient(145deg,rgba(59,130,246,.08),transparent 65%),var(--pu-bg);min-height:112px}#planUtilization .stat:before{content:\"\";position:absolute;inset:0 auto 0 0;width:3px;background:linear-gradient(#38bdf8,#6366f1)}#planUtilization .stat small{display:block;color:var(--pu-muted);font-size:12px;line-height:1.45}#planUtilization .stat b{display:block;font-size:clamp(22px,2vw,29px);letter-spacing:-.7px;margin:8px 0 5px;font-variant-numeric:tabular-nums}#planUtilization #puBreakdown h3,#planUtilization #puTable h3{font-size:17px;margin:0 0 5px}#planUtilization .pu-chart-head{display:flex;justify-content:space-between;align-items:start;gap:10px;margin-bottom:18px}#planUtilization .pu-chart-head p{font-size:12px;margin:4px 0 0}#planUtilization .pu-live{white-space:nowrap;font-size:11px;color:#22c55e;background:rgba(34,197,94,.1);padding:6px 9px;border-radius:20px}#planUtilization .pu-live i{display:inline-block;width:6px;height:6px;background:#22c55e;border-radius:50%;margin:0 5px 1px 0}#planUtilization .pu-chart-layout{display:grid;grid-template-columns:minmax(150px,220px) 1fr;gap:26px;align-items:center}#planUtilization .pu-donut{width:min(100%,205px);aspect-ratio:1;border-radius:50%;display:grid;place-items:center;margin:auto;position:relative}#planUtilization .pu-donut:after{content:\"\";position:absolute;inset:17%;border-radius:50%;background:var(--pu-bg);box-shadow:inset 0 0 0 1px var(--pu-line)}#planUtilization .pu-donut>div{z-index:1;text-align:center;display:grid;gap:3px}#planUtilization .pu-donut b{font-size:25px;letter-spacing:-.7px}#planUtilization .pu-donut small{font-size:11px;color:var(--pu-muted)}#planUtilization .pu-legend{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 22px}#planUtilization .pu-legend-row{display:grid;grid-template-columns:9px minmax(0,1fr) auto;gap:8px;align-items:center;font-size:12px;min-width:0}#planUtilization .pu-legend-row>span:nth-child(2){overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--pu-muted)}#planUtilization .pu-legend-row b{font-size:12px;font-variant-numeric:tabular-nums}#planUtilization .pu-legend-row small{grid-column:2/4;color:var(--pu-muted);font-size:10px;margin-top:-6px}#planUtilization .pu-dot{width:8px;height:8px;border-radius:3px;background:var(--dot)}#planUtilization .pu-stacked{height:11px;display:flex;overflow:hidden;border-radius:20px;background:var(--pu-line);margin-top:22px}#planUtilization .pu-stacked i{height:100%;min-width:0}#planUtilization .pu-scroll{overflow:auto;border:1px solid var(--pu-line);border-radius:12px}#planUtilization table{width:100%;min-width:850px;border-collapse:collapse}#planUtilization th,#planUtilization td{padding:12px 14px;border-bottom:1px solid var(--pu-line);text-align:right;white-space:nowrap;font-size:12px}#planUtilization th{font-size:11px;color:var(--pu-muted);font-weight:700;background:rgba(148,163,184,.06)}#planUtilization th:first-child,#planUtilization td:first-child{text-align:left}#planUtilization tbody tr:hover{background:rgba(59,130,246,.06)}#planUtilization td b{font-size:13px}#planUtilization td small{display:block;color:var(--pu-muted);margin-top:3px}#planUtilization .err{padding:8px 10px;border-radius:8px;color:#fca5a5;background:rgba(239,68,68,.1)}#planUtilization .card:last-child p{font-size:12px;color:var(--pu-muted);line-height:1.6;margin:7px 0}@media(max-width:900px){#planUtilization .stats{grid-template-columns:repeat(2,minmax(0,1fr))}#planUtilization .pu-legend{grid-template-columns:1fr}}@media(max-width:600px){#planUtilization{padding:10px 10px 24px}#planUtilization .card{padding:15px;border-radius:13px}#planUtilization .stats{grid-template-columns:1fr 1fr;gap:8px}#planUtilization .stat{padding:13px;min-height:100px}#planUtilization .stat b{font-size:20px}#planUtilization .pu-chart-layout{grid-template-columns:1fr;gap:18px}#planUtilization .pu-donut{width:165px}#planUtilization .pu-legend{grid-template-columns:1fr 1fr;gap:10px 12px}#planUtilization .plan-filters{width:100%}#planUtilization .plan-filters label{flex:1;min-width:125px}}";document.head.append(style);
document.addEventListener('DOMContentLoaded',init);if(document.readyState!=='loading')init();
document.addEventListener('click',event=>{if(event.target.closest?.('nav button[data-page]')){setTimeout(()=>{const s=$(ID);if(s)s.style.display='none';const d=$('extraMenuD2');if(d)d.classList.remove('selected');},0);}});
window.PlanUtilization={open,load};
})();