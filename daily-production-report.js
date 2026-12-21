(function (root) {
  'use strict';
  const SHEETS = ['Бүтээл бүртгэл','Өрөм бүтээл бүртгэл','Өрөм цагийн','Экс Цагийн бүтээл'];
  const state = {rows:[],from:'2026-01-01',to:'2026-12-20',sheet:'Бүгд',busy:false,error:'',loadedKey:''};
  const $ = id => root.document.getElementById(id);
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const n = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const fmt = (value,digits=1) => new Intl.NumberFormat('mn-MN',{maximumFractionDigits:digits}).format(value);
  const eqName = row => row.equipment_name || ('Техник #'+(row.equipment_id||'—'));
  const hourLabel = (slot,shift) => {
    const v=Number(slot);if(!Number.isInteger(v)||v<1||v>12)return '';
    const base=String(shift||'').toLowerCase()==='шөнө'?19:7;
    return String((base+v-1)%24).padStart(2,'0')+':00';
  };
  function ensureStyles(){
    if($('excelArchiveReportStyles'))return;
    const css=[
      '#excelArchiveReport{margin-top:14px;color:#f1f1f5}',
      '#excelArchiveReport .ear-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}',
      '#excelArchiveReport h3{font-size:17px;margin:0 0 5px;color:#f4f1fa}',
      '#excelArchiveReport p{color:#aeb5c1;font-size:11px;line-height:1.55;margin:5px 0}',
      '#excelArchiveReport .ear-kicker{font-size:10px;letter-spacing:1px;color:#a98be8;font-weight:800}',
      '#excelArchiveReport .ear-filters{display:grid;grid-template-columns:repeat(3,minmax(150px,1fr)) auto auto;gap:9px;align-items:end;margin:13px 0}',
      '#excelArchiveReport label{display:grid;gap:5px;color:#bbc1cb;font-size:11px;font-weight:700}',
      '#excelArchiveReport input,#excelArchiveReport select{min-height:37px;background:#171923;color:#f6f6fa;border:1px solid #444756;border-radius:8px;padding:7px 9px;min-width:0}',
      '#excelArchiveReport button{min-height:37px;border:1px solid #54476b;border-radius:8px;background:#322b42;color:#f7f3ff;padding:7px 12px;font-weight:700;cursor:pointer}',
      '#excelArchiveReport button.primary{background:#7a5baa;border-color:#9275c2}',
      '#excelArchiveReport button:disabled{opacity:.5;cursor:wait}',
      '#excelArchiveReport .ear-status{min-height:19px;color:#b8c3d0;font-size:11px;margin:6px 0}',
      '#excelArchiveReport .ear-error{padding:10px;border:1px solid #87524a;border-radius:9px;background:#321f21;color:#ffd0c5;font-size:12px}',
      '#excelArchiveReport .ear-note{padding:10px 12px;border:1px solid #80643e;border-radius:9px;background:#302719;color:#f0d0a0;font-size:11px;line-height:1.55;margin:10px 0}',
      '#excelArchiveReport .ear-source{border:1px solid #3c3b49;border-radius:11px;background:#1c1c25;margin:12px 0;padding:12px}',
      '#excelArchiveReport .ear-source-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:9px}',
      '#excelArchiveReport .ear-source-head strong{font-size:13px;color:#eeeaf5}',
      '#excelArchiveReport .ear-source-head small{font-size:10px;color:#9da6b4}',
      '#excelArchiveReport .ear-kpis{display:flex;gap:7px;flex-wrap:wrap;margin:7px 0 10px}',
      '#excelArchiveReport .ear-kpi{padding:7px 9px;background:#292638;border:1px solid #49445d;border-radius:7px;min-width:115px}',
      '#excelArchiveReport .ear-kpi small{display:block;color:#aaa3bb;font-size:9px}',
      '#excelArchiveReport .ear-kpi b{display:block;color:#e7d9ff;font-size:14px;margin-top:3px}',
      '#excelArchiveReport .ear-table-wrap{overflow:auto;max-height:460px;border:1px solid #3b3946;border-radius:8px}',
      '#excelArchiveReport table{border-collapse:collapse;width:100%;min-width:780px;font-size:10px}',
      '#excelArchiveReport th,#excelArchiveReport td{padding:7px 8px;border-bottom:1px solid #34333f;text-align:left;white-space:nowrap}',
      '#excelArchiveReport th{position:sticky;top:0;background:#302b3d;color:#d9d1e9;z-index:1}',
      '#excelArchiveReport td.num{text-align:right;font-variant-numeric:tabular-nums}',
      '#excelArchiveReport .ear-empty{padding:16px;color:#aeb5c1;text-align:center;border:1px dashed #484553;border-radius:8px;font-size:11px}',
      '#excelArchiveReport .ear-muted{color:#969ead;font-size:10px}',
      '#excelArchiveReport .ear-hour-bars{display:grid;grid-template-columns:repeat(12,minmax(25px,1fr));gap:4px;align-items:end;margin:10px 0}',
      '#excelArchiveReport .ear-hour{display:grid;gap:4px;text-align:center;min-width:0}',
      '#excelArchiveReport .ear-hour i{display:block;min-height:3px;border-radius:4px 4px 0 0;background:linear-gradient(#a58ae2,#6d58a2)}',
      '#excelArchiveReport .ear-hour small{font-size:8px;color:#9da4b1}',
      '@media(max-width:760px){#excelArchiveReport .ear-filters{grid-template-columns:1fr 1fr}}'
    ].join('\n');
    const style=root.document.createElement('style');style.id='excelArchiveReportStyles';style.textContent=css;root.document.head.appendChild(style);
  }
  function materialTotals(rows){
    const map=new Map();
    rows.forEach(row=>(Array.isArray(row.raw_data?.materials)?row.raw_data.materials:[]).forEach(item=>{
      const name=String(item.name||'Материалгүй'),unit=String(item.unit||'Нэгжгүй'),key=name+'\u0000'+unit;
      const cur=map.get(key)||{name,unit,trips:0,quantity:0,records:0};
      cur.trips+=n(item.trips);cur.quantity+=n(item.quantity);cur.records++;map.set(key,cur);
    }));
    return Array.from(map.values()).sort((a,b)=>a.name.localeCompare(b.name,'mn'));
  }
  function summarise(rows,sheet){
    if(sheet===SHEETS[0]){
      const materials=materialTotals(rows),trips=materials.reduce((s,x)=>s+x.trips,0);
      const bcm=materials.filter(x=>/м³|м3|bcm/i.test(x.unit)).reduce((s,x)=>s+x.quantity,0);
      const tonnes=materials.filter(x=>/тн|тонн|^т$/i.test(x.unit)).reduce((s,x)=>s+x.quantity,0);
      return {label:'Өдрийн үндсэн бүтээл',metrics:[['Рейс',fmt(trips,0),'рейс'],['Эзлэхүүн',fmt(bcm,2),'м³'],['Хүдэр',fmt(tonnes,2),'тн'],['Эх мөр',fmt(rows.length,0),'мөр']],
        rows:rows.map(row=>({date:row.production_date,shift:row.shift_name,equipment:eqName(row),operator:row.operator_name||'—',
          loader:row.related_equipment_name||'—',loaderOperator:row.raw_data?.related_operator_name||'—',
          materials:(Array.isArray(row.raw_data?.materials)?row.raw_data.materials:[]).map(x=>x.name+': '+fmt(n(x.trips),0)+' рейс / '+fmt(n(x.quantity),2)+' '+(x.unit||'')).join(' · ')})),
        headline:materials.map(x=>x.name+': '+fmt(x.trips,0)+' рейс; '+fmt(x.quantity,2)+' '+x.unit).join(' | ')};
    }
    if(sheet===SHEETS[1]){
      const dh=rows.reduce((s,x)=>s+n(x.raw_data?.drilled_holes),0),dm=rows.reduce((s,x)=>s+n(x.raw_data?.drilled_meters),0);
      const rh=rows.reduce((s,x)=>s+n(x.raw_data?.restored_holes),0),rm=rows.reduce((s,x)=>s+n(x.raw_data?.restored_meters),0);
      return {label:'Өрмийн өдөр тутмын нэгтгэл',metrics:[['Өрөмдсөн метр',fmt(dm,1),'м'],['Өрөмдсөн цооног',fmt(dh,0),'ш'],['Сэргээсэн метр',fmt(rm,1),'м'],['Сэргээсэн цооног',fmt(rh,0),'ш']],
        rows:rows.map(x=>({date:x.production_date,shift:x.shift_name,equipment:eqName(x),operator:x.operator_name||'—',
          drilledHoles:n(x.raw_data?.drilled_holes),drilledMeters:n(x.raw_data?.drilled_meters),drilledBlock:x.raw_data?.drilled_block||x.block_code||'—',
          restoredHoles:n(x.raw_data?.restored_holes),restoredMeters:n(x.raw_data?.restored_meters),restoredBlock:x.raw_data?.restored_block||'—'})),
        headline:'Өдөр тутмын өрөмдлөг ба сэргээлтийн нийт дүн. Цагийн задаргаатай нэмж тооцоогүй.'};
    }
    if(sheet===SHEETS[2]){
      const holes=rows.reduce((s,x)=>s+n(x.raw_data?.total_holes),0),meters=rows.reduce((s,x)=>s+n(x.raw_data?.total_meters),0),slotMap=new Map();
      rows.forEach(row=>(Array.isArray(row.raw_data?.hourly)?row.raw_data.hourly:[]).forEach(item=>{
        const hour=hourLabel(item.slot,row.shift_name);if(!hour)return;
        const cur=slotMap.get(hour)||{hour,holes:0,meters:0};cur.holes+=n(item.holes);cur.meters+=n(item.meters);slotMap.set(hour,cur);
      }));
      return {label:'Өрмийн цагийн задаргаа',metrics:[['Цагийн цооног',fmt(holes,0),'ш'],['Цагийн метр',fmt(meters,1),'м'],['Ээлжийн мөр',fmt(rows.length,0),'мөр'],['Өрөм',fmt(new Set(rows.map(x=>x.equipment_id)).size,0),'техник']],
        rows:rows.map(x=>({date:x.production_date,shift:x.shift_name,equipment:eqName(x),operator:x.operator_name||'—',activity:x.activity_type||'—',
          location:x.raw_data?.location||x.block_code||'—',holes:n(x.raw_data?.total_holes),meters:n(x.raw_data?.total_meters),
          hourly:(Array.isArray(x.raw_data?.hourly)?x.raw_data.hourly:[]).map(i=>hourLabel(i.slot,x.shift_name)+' '+fmt(n(i.holes),0)+'ш/'+fmt(n(i.meters),1)+'м').join(' · ')})),
        slots:Array.from(slotMap.values()).sort((a,b)=>a.hour.localeCompare(b.hour)),headline:'Цагийн мөрийн нийлбэр. Өдөр тутмын өрмийн нэгтгэлтэй нэмж тооцоогүй.'};
    }
    const trips=rows.reduce((s,x)=>s+n(x.raw_data?.total_trips),0),bcm=rows.reduce((s,x)=>s+n(x.raw_data?.total_bcm),0);
    const soilTrips=rows.reduce((s,x)=>s+n(x.raw_data?.soil_trips),0),soilBcm=rows.reduce((s,x)=>s+n(x.raw_data?.soil_bcm),0);
    const oreTrips=rows.reduce((s,x)=>s+n(x.raw_data?.ore_trips),0),oreTonnes=rows.reduce((s,x)=>s+n(x.raw_data?.ore_tonnes),0),slotMap=new Map();
    rows.forEach(row=>(Array.isArray(row.raw_data?.hourly_trips)?row.raw_data.hourly_trips:[]).forEach(item=>{
      const hour=hourLabel(item.slot,row.shift_name);if(hour)slotMap.set(hour,(slotMap.get(hour)||0)+n(item.trips));
    }));
    return {label:'Экс техникийн цагийн бүтээл',metrics:[['Цагийн рейс',fmt(trips,0),'рейс'],['Цагийн BCM',fmt(bcm,2),'м³'],
      ['Хөрсний рейс',fmt(soilTrips,0),'рейс'],['Хөрсний BCM',fmt(soilBcm,2),'м³'],['Хүдрийн рейс',fmt(oreTrips,0),'рейс'],['Хүдрийн тонн',fmt(oreTonnes,2),'тн']],
      rows:rows.map(x=>({date:x.production_date,shift:x.shift_name,equipment:eqName(x),operator:x.operator_name||'—',loader:x.related_equipment_name||'—',
        material:x.raw_data?.route_material||x.material_type||'—',trips:n(x.raw_data?.total_trips),bcm:n(x.raw_data?.total_bcm),
        soilTrips:n(x.raw_data?.soil_trips),soilBcm:n(x.raw_data?.soil_bcm),oreTrips:n(x.raw_data?.ore_trips),oreTonnes:n(x.raw_data?.ore_tonnes),
        hourly:(Array.isArray(x.raw_data?.hourly_trips)?x.raw_data.hourly_trips:[]).map(i=>hourLabel(i.slot,x.shift_name)+' '+fmt(n(i.trips),0)).join(' · ')})),
      slots:Array.from(slotMap.entries()).sort((a,b)=>a[0].localeCompare(b[0])).map(([hour,total])=>({hour,trips:total})),
      headline:'Экскаватор/самосвалын цагийн задаргаа. Үндсэн Бүтээл бүртгэлтэй нэмж тооцоогүй.'};
  }
  function tableFor(rows,columns){
    if(!rows.length)return '<div class="ear-empty">Энэ хугацаанд мөр алга.</div>';
    const head=columns.map(c=>'<th>'+esc(c[1])+'</th>').join('');
    const body=rows.slice(0,80).map(row=>'<tr>'+columns.map(c=>{
      const value=row[c[0]],numeric=typeof value==='number';
      return '<td'+(numeric?' class="num"':'')+'>'+esc(numeric?fmt(value,2):(value||'—'))+'</td>';
    }).join('')+'</tr>').join('');
    return '<div class="ear-table-wrap"><table><thead><tr>'+head+'</tr></thead><tbody>'+body+'</tbody></table></div>'+
      (rows.length>80?'<p class="ear-muted">Эхний 80 / '+fmt(rows.length,0)+' мөрийг харууллаа. Excel таталтад бүх мөр орно.</p>':'');
  }
  function detailRowsForSheet(rows,index){
    if(index===0){
      return rows.flatMap(row=>(Array.isArray(row.raw_data?.materials)?row.raw_data.materials:[]).map(item=>({
        date:row.production_date,shift:row.shift_name,equipment:eqName(row),operator:row.operator_name||'—',
        loader:row.related_equipment_name||'—',loaderOperator:row.raw_data?.related_operator_name||'—',
        materials:(item.name||'Материалгүй')+' · '+fmt(n(item.trips),0)+' рейс / '+fmt(n(item.quantity),2)+' '+(item.unit||'')
      })));
    }
    if(index===1){
      return rows.map(row=>({
        date:row.production_date,shift:row.shift_name,equipment:eqName(row),operator:row.operator_name||'—',
        drilledHoles:n(row.raw_data?.drilled_holes),drilledMeters:n(row.raw_data?.drilled_meters),
        drilledBlock:row.raw_data?.drilled_block||row.block_code||'—',
        restoredHoles:n(row.raw_data?.restored_holes),restoredMeters:n(row.raw_data?.restored_meters),
        restoredBlock:row.raw_data?.restored_block||'—'
      }));
    }
    if(index===2){
      return rows.map(row=>({
        date:row.production_date,shift:row.shift_name,equipment:eqName(row),operator:row.operator_name||'—',
        activity:row.activity_type||'—',location:row.raw_data?.location||row.block_code||'—',
        holes:n(row.raw_data?.total_holes),meters:n(row.raw_data?.total_meters),
        hourly:(Array.isArray(row.raw_data?.hourly)?row.raw_data.hourly:[])
          .map(item=>hourLabel(item.slot,row.shift_name)+' '+fmt(n(item.holes),0)+'ш/'+fmt(n(item.meters),1)+'м').join(' · ')
      }));
    }
    return rows.map(row=>({
      date:row.production_date,shift:row.shift_name,equipment:eqName(row),operator:row.operator_name||'—',
      loader:row.related_equipment_name||'—',material:row.raw_data?.route_material||row.material_type||'—',
      trips:n(row.raw_data?.total_trips),bcm:n(row.raw_data?.total_bcm),
      soilTrips:n(row.raw_data?.soil_trips),soilBcm:n(row.raw_data?.soil_bcm),
      oreTrips:n(row.raw_data?.ore_trips),oreTonnes:n(row.raw_data?.ore_tonnes),
      hourly:(Array.isArray(row.raw_data?.hourly_trips)?row.raw_data.hourly_trips:[])
        .map(item=>hourLabel(item.slot,row.shift_name)+' '+fmt(n(item.trips),0)).join(' · ')
    }));
  }
  function sourceHtml(rows,sheet,index){
    const summary=summarise(rows,sheet),metrics=summary.metrics.map(m=>'<div class="ear-kpi"><small>'+esc(m[0])+'</small><b>'+esc(m[1])+' '+esc(m[2])+'</b></div>').join('');
    const detailRows=detailRowsForSheet(rows,index);
    let columns=[];
    if(index===0)columns=[['date','Огноо'],['shift','Ээлж'],['equipment','Самосвал'],['operator','Оператор'],['loader','Ачих техник'],['loaderOperator','Ачилтын оператор'],['materials','Материалын бүтээл']];
    if(index===1)columns=[['date','Огноо'],['shift','Ээлж'],['equipment','Өрөм'],['operator','Оператор'],['drilledHoles','Өрөмдсөн цооног'],['drilledMeters','Өрөмдсөн метр'],['drilledBlock','Өрөмдсөн блок'],['restoredHoles','Сэргээсэн цооног'],['restoredMeters','Сэргээсэн метр'],['restoredBlock','Сэргээсэн блок']];
    if(index===2)columns=[['date','Огноо'],['shift','Ээлж'],['equipment','Өрөм'],['operator','Оператор'],['activity','Төрөл'],['location','Байршил'],['holes','Цооног'],['meters','Метр'],['hourly','Цагийн задаргаа']];
    if(index===3)columns=[['date','Огноо'],['shift','Ээлж'],['equipment','Самосвал'],['operator','Оператор'],['loader','Ачих техник'],['material','Материал'],['trips','Рейс'],['bcm','BCM'],['soilTrips','Хөрсний рейс'],['soilBcm','Хөрсний BCM'],['oreTrips','Хүдрийн рейс'],['oreTonnes','Хүдрийн тонн'],['hourly','Цагийн рейс']];
    let bars='';
    if(summary.slots?.length){
      const max=Math.max(1,...summary.slots.map(x=>Number(x.meters??x.trips)||0));
      bars='<div class="ear-hour-bars">'+summary.slots.map(x=>{
        const v=Number(x.meters??x.trips)||0,height=Math.max(3,Math.round(v/max*64));
        return '<div class="ear-hour"><i style="height:'+height+'px" title="'+esc(fmt(v,1))+'"></i><small>'+esc(x.hour)+'</small></div>';
      }).join('')+'</div>';
    }
    return '<section class="ear-source"><div class="ear-source-head"><strong>'+esc(summary.label||sheet)+'</strong><small>'+fmt(rows.length,0)+' эх мөр · '+esc(summary.headline||summary.summaryText||'Мэдээлэл алга')+'</small></div>'+
      '<div class="ear-kpis">'+metrics+'</div>'+bars+tableFor(detailRows,columns)+'</section>';
  }
  function render(){
    const host=$('excelArchiveReport');if(!host)return;
    const visibleSheets=state.sheet==='Бүгд'?SHEETS:SHEETS.filter(x=>x===state.sheet);
    const groups=visibleSheets.map(sheet=>sourceHtml(state.rows.filter(x=>x.source_sheet===sheet),sheet,SHEETS.indexOf(sheet))).join('');
    host.innerHTML=
      '<div class="ear-head"><div><span class="ear-kicker">EXCEL · ARCHIVE</span><h3>Түүхэн бүтээлийн нэгтгэл</h3><p>Excel-д хадгалсан 4 эх sheet-ийн түүх. Өөр эх сурвалжийн рейс, м³, тонн, өрмийн метрийг хооронд нь нэмж тооцохгүй.</p></div><button id="earExport" type="button">Excel татах</button></div>'+
      '<div class="ear-filters"><label>Эхлэх огноо<input id="earFrom" type="date" value="'+esc(state.from)+'"></label>'+
      '<label>Дуусах огноо<input id="earTo" type="date" value="'+esc(state.to)+'"></label>'+
      '<label>Эх sheet<select id="earSheet"><option value="Бүгд">Бүх эх сурвалж</option>'+SHEETS.map(x=>'<option value="'+esc(x)+'"'+(state.sheet===x?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label>'+
      '<button class="primary" id="earLoad" type="button" '+(state.busy?'disabled':'')+'>Шүүх</button><button id="earRefresh" type="button" '+(state.busy?'disabled':'')+'>Шинэчлэх</button></div>'+
      '<div class="ear-status" role="status" aria-live="polite">'+esc(state.busy?'Excel архивыг татаж байна…':(state.error||('Нийт '+fmt(state.rows.length,0)+' мөр · '+state.from+' – '+state.to)))+'</div>'+
      (state.error?'<div class="ear-error">'+esc(state.error)+'</div>':'')+
      '<div class="ear-note">Анхаарах нь: «Бүтээл бүртгэл» ба «Экс Цагийн бүтээл» рейсийн мэдээллээр давхцдаг. «Өрөм бүтээл бүртгэл» ба «Өрөм цагийн» ижил ээлжүүдийг хамардаг. Тэдгээрийг тусдаа эх сурвалжаар харуулж, давхар нэгтгэхгүй.</div>'+
      (state.rows.length?groups:'<div class="ear-empty">Excel архивын өгөгдөл хараахан татагдаагүй байна. «Шүүх» товч дарна уу.</div>');
    $('earLoad')?.addEventListener('click',()=>{state.from=$('earFrom').value;state.to=$('earTo').value;state.sheet=$('earSheet').value;void load(true);});
    $('earRefresh')?.addEventListener('click',()=>{state.from=$('earFrom').value;state.to=$('earTo').value;state.sheet=$('earSheet').value;state.loadedKey='';void load(true);});
    $('earSheet')?.addEventListener('change',e=>{state.sheet=e.target.value;render();});
    $('earExport')?.addEventListener('click',exportExcel);
  }
  async function load(force){
    if(state.busy)return;
    if(!state.from||!state.to||state.from>state.to){state.error='Эхлэх болон дуусах огноог зөв сонгоно уу.';render();return;}
    const key=state.from+'|'+state.to;
    if(!force&&state.loadedKey===key){render();return;}
    if(typeof root.apiAll!=='function'){state.error='DATA API дуудагдах боломжгүй байна. Нэвтэрч, интернэт холболтоо шалгана уу.';render();return;}
    state.busy=true;state.error='';render();
    try{
      const path='ets_daily_report_source_rows_v1?select=source_sheet,source_row,production_date,shift_name,equipment_name,equipment_id,operator_name,related_equipment_name,related_equipment_id,activity_type,material_type,block_code,raw_data,quality_flags'+
        '&production_date=gte.'+encodeURIComponent(state.from)+'&production_date=lte.'+encodeURIComponent(state.to)+
        '&order=production_date.desc,source_sheet.asc,source_row.asc';
      const rows=await root.apiAll(path,1000);
      state.rows=Array.isArray(rows)?rows:[];
      state.loadedKey=key;state.error='';
    }catch(error){state.error='Excel архивыг уншиж чадсангүй: '+String(error?.message||error);}
    finally{state.busy=false;render();}
  }
  function exportExcel(){
    if(!state.rows.length)return;
    if(!root.XLSX){state.error='Excel экспортын сан ачаалагдаагүй байна.';render();return;}
    try{
      const wb=root.XLSX.utils.book_new();
      const configs=[
        {sheet:SHEETS[0],title:'Бүтээл'},
        {sheet:SHEETS[1],title:'Өрөм нэгтгэл'},
        {sheet:SHEETS[2],title:'Өрөм цаг'},
        {sheet:SHEETS[3],title:'Экс цаг'}
      ];
      configs.forEach((config,index)=>{
        if(state.sheet!=='Бүгд'&&state.sheet!==config.sheet)return;
        const records=state.rows.filter(x=>x.source_sheet===config.sheet);let output=[];
        if(index===0){
          records.forEach(row=>(Array.isArray(row.raw_data?.materials)?row.raw_data.materials:[]).forEach(m=>output.push({
            'Огноо':row.production_date,'Ээлж':row.shift_name,'Техник':row.equipment_name,'Оператор':row.operator_name,
            'Ачилтын техник':row.related_equipment_name,'Ачилтын оператор':row.raw_data?.related_operator_name,
            'Материал':m.name,'Рейс':n(m.trips),'Хэмжээ':n(m.quantity),'Нэгж':m.unit
          })));
        }else if(index===1){
          output=records.map(row=>({'Огноо':row.production_date,'Ээлж':row.shift_name,'Техник':row.equipment_name,'Оператор':row.operator_name,
            'Өрөмдсөн цооног':n(row.raw_data?.drilled_holes),'Өрөмдсөн метр':n(row.raw_data?.drilled_meters),'Өрөмдсөн блок':row.raw_data?.drilled_block,
            'Сэргээсэн цооног':n(row.raw_data?.restored_holes),'Сэргээсэн метр':n(row.raw_data?.restored_meters),'Сэргээсэн блок':row.raw_data?.restored_block}));
        }else if(index===2){
          output=records.map(row=>({'Огноо':row.production_date,'Ээлж':row.shift_name,'Техник':row.equipment_name,'Оператор':row.operator_name,
            'Бүтээлийн төрөл':row.activity_type,'Байршил':row.raw_data?.location,
            'Цагийн задаргаа':(Array.isArray(row.raw_data?.hourly)?row.raw_data.hourly:[]).map(item=>hourLabel(item.slot,row.shift_name)+' '+n(item.holes)+'ш/'+n(item.meters)+'м').join(' · '),
            'Нийт цооног':n(row.raw_data?.total_holes),'Нийт метр':n(row.raw_data?.total_meters)}));
        }else{
          output=records.map(row=>({'Огноо':row.production_date,'Ээлж':row.shift_name,'Самосвал':row.equipment_name,'Оператор':row.operator_name,
            'Ачих техник':row.related_equipment_name,'Материал':row.raw_data?.route_material,
            'Нийт рейс':n(row.raw_data?.total_trips),'Нийт BCM':n(row.raw_data?.total_bcm),
            'Хөрсний рейс':n(row.raw_data?.soil_trips),'Хөрсний BCM':n(row.raw_data?.soil_bcm),
            'Хүдрийн рейс':n(row.raw_data?.ore_trips),'Хүдрийн тонн':n(row.raw_data?.ore_tonnes),
            'Цагийн рейс':(Array.isArray(row.raw_data?.hourly_trips)?row.raw_data.hourly_trips:[]).map(item=>hourLabel(item.slot,row.shift_name)+' '+n(item.trips)).join(' · ')}));
        }
        const ws=root.XLSX.utils.json_to_sheet(output.length?output:[{'Мэдээлэл':'Сонгосон хугацаанд мөр алга.'}]);
        root.XLSX.utils.book_append_sheet(wb,ws,config.title);
      });
      root.XLSX.writeFile(wb,'Excel_Archive_'+state.from+'_'+state.to+'.xlsx');
    }catch(error){state.error='Excel татах үед алдаа гарлаа: '+String(error?.message||error);render();}
  }
  function mount(){
    ensureStyles();
    if(!$('excelArchiveReport'))return;
    if(!state.loadedKey&&!state.busy)void load(false);else render();
  }
  root.mountExcelArchiveReport=mount;
})(window);
