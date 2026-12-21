(function (root, factory) {
  'use strict';
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  root.DailyProductionImportCore = core;
  if (root.document) root.DailyProductionImport = createImporter(root, core);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SHEETS = [
    { name:'Бүтээл бүртгэл', headerRow:5, kind:'haulage' },
    { name:'Өрөм бүтээл бүртгэл', headerRow:4, kind:'drill-summary' },
    { name:'Өрөм цагийн', headerRow:2, kind:'drill-hourly' },
    { name:'Экс Цагийн бүтээл', headerRow:4, kind:'excavator-hourly' }
  ];
  const MATERIALS = [
    ['Хөрс','J','K','м³'],['Замын дэвсэлт','L','M','м³'],['Шимт хөрс хуулалт','N','O','м³'],
    ['Далан','P','Q','м³'],['Бутлуур','R','S','м³'],['Бусад','T','U','м³'],
    ['Сульфидын хүдэр','V','W','тн'],['Балансын бус сульфидын хүдэр','X','Y','тн'],
    ['Сульфидын хүдэр их','Z','AA','тн'],['Сульфидын хүдэр бага','AB','AC','тн'],
    ['Исэлдсэн хүдэр','AD','AE','тн'],['Балансын бус исэлдсэн хүдэр','AF','AG','тн']
  ];
  const txt = v => String(v == null ? '' : v).trim();
  const num = v => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
  const nk = v => txt(v).normalize('NFKC').toLocaleLowerCase('mn-MN').replace(/[^\p{L}\p{N}]+/gu,'');
  const cell = (s,c,r) => s && s[c+r] && Object.prototype.hasOwnProperty.call(s[c+r],'v') ? s[c+r].v : null;
  const ncell = (s,c,r) => num(cell(s,c,r)) ?? 0;
  function lastRow(s) {
    const ref=s && s['!ref']; if(!ref)return 0;
    const m=ref.split(':').pop().match(/\d+$/); return m?Number(m[0]):0;
  }
  function columnName(index) {
    let n=index,result='';
    while(n>0){
      const remainder=(n-1)%26;
      result=String.fromCharCode(65+remainder)+result;
      n=Math.floor((n-1)/26);
    }
    return result;
  }
  function excelDateToISO(v,date1904) {
    if(typeof v==='number'&&Number.isFinite(v)){
      const days=Math.floor(v)+(date1904?1462:0);
      return new Date(Date.UTC(1899,11,30)+days*86400000).toISOString().slice(0,10);
    }
    const s=txt(v); if(!s)return null;
    if(/^\d{4}-\d{2}-\d{2}$/.test(s)){
      const d=new Date(s+'T00:00:00.000Z');
      return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s?s:null;
    }
    const m=s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    return m?excelDateToISO(m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'),false):null;
  }
  const REQUIRED_HEADERS = {
    'Бүтээл бүртгэл': {C:'Огноо',D:'Ээлж',E:'Ээлжийн мастер',F:'Ачих техник',H:'Техник',J:'Хөрс'},
    'Өрөм бүтээл бүртгэл': {B:'Огноо',C:'Ээлж',D:'Операторын нэр',E:'Техник',I:'Цооногийн тоо',J:'Өрөмдлөг'},
    'Өрөм цагийн': {A:'Огноо',B:'Ээлж',C:'Ээлжийн мастер',D:'Техник',G:'Цооногийн төрөл',AF:'Нийт цооног',AG:'Нийт тууш метр'},
    'Экс Цагийн бүтээл': {A:'Огноо',B:'Ээлж',C:'Ээлжийн мастер',D:'Ачих техник',F:'Техник',H:'Чиглэл',U:'Нийт рейс',V:'Нийт эзлэхүүн'}
  };
  function validateHeaders(sheet,name,headerRow) {
    for(const [column,expected] of Object.entries(REQUIRED_HEADERS[name]||{})){
      const actual=nk(cell(sheet,column,headerRow));
      if(!actual.includes(nk(expected))) throw Error('«'+name+'» sheet-ийн '+column+headerRow+' баганын гарчиг буруу. «'+expected+'» байх ёстой.');
    }
  }
  function fleetCode(v) {
    const m=txt(v).match(/(?:^|[^0-9])(830|930|980)[^0-9]*([0-9]{3})(?:$|[^0-9])/i);
    return m?m[1]+m[2]:null;
  }
  function resolveEquipment(name,equipment,aliases) {
    const key=nk(name); if(!key)return null;
    const alias=(aliases||[]).find(a=>nk(a.alias_key||a.alias_name)===key||nk(a.alias_name)===key);
    if(alias){const byId=(equipment||[]).find(e=>String(e.id)===String(alias.equipment_id));if(byId)return byId;}
    const all=equipment||[];
    let found=all.filter(e=>nk(e.name)===key||nk(e.display_name)===key);
    if(found.length===1)return found[0];
    const fleet=fleetCode(name);
    if(fleet){found=all.filter(e=>nk(e.display_name)===fleet||fleetCode(e.name)===fleet||fleetCode(e.display_name)===fleet);if(found.length===1)return found[0];}
    const pc=key.match(/pc(3000|4000)/);
    if(pc){found=all.filter(e=>nk(e.name).includes('pc'+pc[1])||nk(e.display_name).includes('pc'+pc[1]));if(found.length===1)return found[0];}
    const drill=key.match(/410(?:ie)?0?([12])/);
    if(drill){const code='4100'+drill[1];found=all.filter(e=>nk(e.display_name)===code||nk(e.display_name).endsWith(code)||nk(e.name).endsWith(code));if(found.length===1)return found[0];}
    found=all.filter(e=>{const a=nk(e.name),b=nk(e.display_name);return (a&&key.length>=5&&a.includes(key))||(b&&key.length>=5&&b.includes(key));});
    return found.length===1?found[0]:null;
  }
  function pushRecord(records,unmatched,sheet,row,f) {
    const eq=resolveEquipment(f.equipment_name,f.equipment,f.aliases);
    const related=f.related_equipment_name?resolveEquipment(f.related_equipment_name,f.equipment,f.aliases):null;
    const flags=(f.quality_flags||[]).slice();
    if(f.equipment_name&&!eq){flags.push('unmatched_equipment');unmatched.add(f.equipment_name);}
    if(f.related_equipment_name&&!related){flags.push('unmatched_related_equipment');unmatched.add(f.related_equipment_name);}
    if(!f.production_date)flags.push('missing_date');
    records.push({
      source_sheet:sheet,source_row:row,production_date:f.production_date||null,shift_name:f.shift_name||null,
      equipment_name:f.equipment_name||null,equipment_id:eq?eq.id:null,operator_name:f.operator_name||null,
      related_equipment_name:f.related_equipment_name||null,related_equipment_id:related?related.id:null,
      activity_type:f.activity_type||null,material_type:f.material_type||null,block_code:f.block_code||null,
      shift_master:f.shift_master||null,raw_data:f.raw_data||{},quality_flags:[...new Set(flags)]
    });
  }
  function parseWorkbook(wb,equipment,aliases) {
    if(!wb||!wb.Sheets)throw Error('Excel workbook уншигдсангүй.');
    const date1904=!!(wb.Workbook&&wb.Workbook.WBProps&&wb.Workbook.WBProps.date1904);
    const records=[],unmatched=new Set(),sheets=[],dates=[],shiftMasters=new Set();let rowsWithShiftMaster=0;
    for(const cfg of SHEETS){
      const s=wb.Sheets[cfg.name];if(!s)throw Error('«'+cfg.name+'» sheet олдсонгүй.');validateHeaders(s,cfg.name,cfg.headerRow);
      let count=0,missingDate=0,skippedIncomplete=0;const sheetMasters=new Set();
      for(let r=cfg.headerRow+1;r<=lastRow(s);r++){
        let f=null;
        if(cfg.kind==='haulage'){
          const date=excelDateToISO(cell(s,'C',r),date1904),truck=txt(cell(s,'H',r));
          if(!date||!truck)continue;
          const mats=MATERIALS.map(m=>({name:m[0],trips:ncell(s,m[1],r),quantity:ncell(s,m[2],r),unit:m[3]})).filter(m=>m.trips!==0||m.quantity!==0);
          f={production_date:date,shift_name:txt(cell(s,'D',r)),equipment_name:truck,operator_name:txt(cell(s,'I',r)),
            related_equipment_name:txt(cell(s,'F',r)),equipment:equipment,aliases:aliases,
            shift_master:txt(cell(s,'E',r))||null,activity_type:'Уулын бүтээл',raw_data:{shift_master:txt(cell(s,'E',r)),related_operator_name:txt(cell(s,'G',r)),materials:mats,
              totals:{ore_trips:ncell(s,'AH',r),ore_tonnes:ncell(s,'AI',r),soil_trips:ncell(s,'AJ',r),soil_bcm:ncell(s,'AK',r),mining_volume_bcm:ncell(s,'AL',r)}}};
          f.quality_flags=[];
        } else if(cfg.kind==='drill-summary'){
          const date=excelDateToISO(cell(s,'B',r),date1904),drill=txt(cell(s,'E',r));if(!date||!drill)continue;
          f={production_date:date,shift_name:txt(cell(s,'C',r)),equipment_name:drill,operator_name:txt(cell(s,'D',r)),
            activity_type:'Өрмийн бүтээл',block_code:txt(cell(s,'K',r))||null,equipment:equipment,aliases:aliases,
            raw_data:{drilled_holes:ncell(s,'I',r),drilled_meters:ncell(s,'J',r),drilled_block:txt(cell(s,'K',r))||null,
              restored_holes:ncell(s,'L',r),restored_meters:ncell(s,'M',r),restored_block:txt(cell(s,'N',r))||null}};
        } else if(cfg.kind==='drill-hourly'){
          const drill=txt(cell(s,'D',r)),activity=txt(cell(s,'G',r));if(!drill||!activity){if(drill&&(ncell(s,'AF',r)>0||ncell(s,'AG',r)>0))skippedIncomplete++;continue;}
          const hourly=[];
          for(let slot=0;slot<12;slot++){
            const holes=ncell(s,columnName(8+slot*2),r),meters=ncell(s,columnName(9+slot*2),r);
            if(holes!==0||meters!==0)hourly.push({slot:slot+1,holes,meters});
          }
          const date=excelDateToISO(cell(s,'A',r),date1904);
          f={production_date:date,shift_name:txt(cell(s,'B',r)),equipment_name:drill,operator_name:txt(cell(s,'E',r)),
            shift_master:txt(cell(s,'C',r))||null,activity_type:activity,block_code:txt(cell(s,'F',r))||null,equipment:equipment,aliases:aliases,
            quality_flags:date?[]:['missing_date'],
            raw_data:{shift_master:txt(cell(s,'C',r)),location:txt(cell(s,'F',r))||null,hourly,
              total_holes:ncell(s,'AF',r),total_meters:ncell(s,'AG',r)}};
        } else if(cfg.kind==='excavator-hourly'){
          const date=excelDateToISO(cell(s,'A',r),date1904),truck=txt(cell(s,'F',r)),material=txt(cell(s,'H',r));
          if(!date||!truck||!material)continue;
          const hourlyTrips=[];
          for(let slot=0;slot<12;slot++){const trips=ncell(s,String.fromCharCode(73+slot),r);if(trips!==0)hourlyTrips.push({slot:slot+1,trips});}
          f={production_date:date,shift_name:txt(cell(s,'B',r)),equipment_name:truck,operator_name:txt(cell(s,'G',r)),
            related_equipment_name:txt(cell(s,'D',r)),shift_master:txt(cell(s,'C',r))||null,
            activity_type:'Экскаваторын цагийн бүтээл',material_type:material,
            equipment:equipment,aliases:aliases,
            raw_data:{shift_master:txt(cell(s,'C',r)),related_operator_name:txt(cell(s,'E',r)),route_material:material,
              hourly_trips:hourlyTrips,total_trips:ncell(s,'U',r),total_bcm:ncell(s,'V',r),category:txt(cell(s,'W',r))||null,
              soil_trips:ncell(s,'X',r),soil_bcm:ncell(s,'Y',r),ore_trips:ncell(s,'Z',r),ore_tonnes:ncell(s,'AA',r)}};
        }
        if(f){
          pushRecord(records,unmatched,cfg.name,r,f);count++;
          const saved=records[records.length-1];if(saved.production_date)dates.push(saved.production_date);
          if(saved.shift_master){sheetMasters.add(saved.shift_master);shiftMasters.add(saved.shift_master);rowsWithShiftMaster++;}
          if(saved.quality_flags.includes('missing_date'))missingDate++;
        }
      }
      sheets.push({name:cfg.name,rows:count,missingDate,skippedIncomplete,shiftMasters:[...sheetMasters].sort((a,b)=>a.localeCompare(b,'mn'))});
    }
    dates.sort();
    return {records,sheets,warnings:sheets.flatMap(x=>[(x.missingDate?x.name+': '+x.missingDate+' мөр огноогүй.':null),(x.skippedIncomplete?x.name+': '+x.skippedIncomplete+' мөрийн огноо, ээлж эсвэл бүтээлийн төрөл дутуу тул импортод оруулаагүй.':null)].filter(Boolean)),
      unmatchedEquipment:[...unmatched].sort((a,b)=>a.localeCompare(b,'mn')),
      shiftMasters:[...shiftMasters].sort((a,b)=>a.localeCompare(b,'mn')),rowsWithShiftMaster,
      dateRange:dates.length?{from:dates[0],to:dates[dates.length-1]}:{from:null,to:null}};
  }
  return {SHEETS,MATERIALS,normalizeKey:nk,excelDateToISO,resolveEquipment,parseWorkbook};
});

function createImporter(root,Core){
  'use strict';
  const ROLES=new Set(['event_editor','master','dispatcher','management','admin']);
  const $=id=>root.document.getElementById(id);
  const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let state={file:null,preview:null,fileHash:null,busy:false,equipment:[],aliases:[],message:''};
  function session(){return typeof activeSession!=='undefined'?activeSession:null;}
  function allowed(){const s=session();return !!s&&!!s.user&&ROLES.has(String(s.user.app_metadata&&s.user.app_metadata.role||'').toLowerCase());}
  async function digest(buffer){
    if(!root.crypto||!root.crypto.subtle)throw Error('SHA-256 дэмждэг HTTPS браузер ашиглана уу.');
    const bytes=new Uint8Array(await root.crypto.subtle.digest('SHA-256',buffer));
    return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  }
  function styles(){
    if($('dailyProductionImportStyles'))return;
    const css=[
      '#dailyProductionImport{max-width:1480px;margin:0 auto;padding:10px 0 34px;color:var(--ui-text,#edf0f4)}',
      '#dailyProductionImport .dpi-wrap{display:grid;gap:12px}',
      '#dailyProductionImport .dpi-head{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin:4px 0}',
      '#dailyProductionImport .dpi-kicker{font-size:10px;letter-spacing:1.2px;font-weight:850;color:#9dd8b1}',
      '#dailyProductionImport h2{font-size:23px;margin:4px 0}',
      '#dailyProductionImport p,#dailyProductionImport small{color:var(--ui-muted,#b1bac6);line-height:1.5}',
      '#dailyProductionImport .dpi-head p{font-size:12px;margin:4px 0}',
      '#dailyProductionImport .dpi-chip{border:1px solid #42634e;background:#203229;color:#b6e4c2;border-radius:99px;padding:7px 10px;font-size:11px}',
      '#dailyProductionImport .dpi-card{background:var(--ui-panel,#22262d);border:1px solid var(--ui-line,#414751);border-radius:13px;padding:16px}',
      '#dailyProductionImport .dpi-step{display:flex;align-items:center;gap:10px;margin-bottom:13px}',
      '#dailyProductionImport .dpi-step>b{display:grid;place-items:center;width:29px;height:29px;border-radius:50%;background:#294535;color:#d8f6df}',
      '#dailyProductionImport .dpi-step strong,#dailyProductionImport .dpi-step small{display:block}',
      '#dailyProductionImport .dpi-step strong{font-size:14px}#dailyProductionImport .dpi-step small{font-size:11px;margin-top:2px}',
      '#dailyProductionImport .dpi-file{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px;border:1px dashed #657466;border-radius:10px;cursor:pointer}',
      '#dailyProductionImport .dpi-file input{max-width:230px;color:var(--ui-muted,#b1bac6)}',
      '#dailyProductionImport .dpi-file span{border-radius:8px;background:#355a43;color:#e0f6e6;padding:8px 12px;font-size:12px;font-weight:700}',
      '#dailyProductionImport .dpi-file small{font-size:11px}',
      '#dailyProductionImport .dpi-includes{display:grid;gap:5px;margin:12px 0;font-size:11px}',
      '#dailyProductionImport .dpi-includes span:first-child{color:#a8ddb7}#dailyProductionImport .dpi-includes span:last-child{color:#e3bd91}',
      '#dailyProductionImport .dpi-actions,#dailyProductionImport .dpi-confirm{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}',
      '#dailyProductionImport .dpi-primary{border:0;border-radius:8px;background:#318453;color:white;padding:9px 15px;font-weight:750;cursor:pointer}',
      '#dailyProductionImport .dpi-primary:disabled{opacity:.45;cursor:not-allowed}',
      '#dailyProductionImport .dpi-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin:12px 0}',
      '#dailyProductionImport .dpi-kpis>div{background:var(--ui-raised,#2b3038);border:1px solid var(--ui-line,#414751);border-radius:9px;padding:10px}',
      '#dailyProductionImport .dpi-kpis small,#dailyProductionImport .dpi-kpis b{display:block}#dailyProductionImport .dpi-kpis small{font-size:10px}#dailyProductionImport .dpi-kpis b{font-size:16px;margin-top:4px}',
      '#dailyProductionImport .dpi-table{border-collapse:collapse;width:100%;font-size:12px;margin:12px 0}',
      '#dailyProductionImport .dpi-table th,#dailyProductionImport .dpi-table td{padding:9px 10px;text-align:left;border-bottom:1px solid var(--ui-line,#414751)}',
      '#dailyProductionImport .dpi-table th{color:var(--ui-muted,#b1bac6);font-size:10px}',
      '#dailyProductionImport .dpi-error,#dailyProductionImport .dpi-warning-box,#dailyProductionImport .dpi-ok{border-radius:9px;padding:11px 12px;margin:10px 0;font-size:12px}',
      '#dailyProductionImport .dpi-error{border:1px solid #8d4a4a;background:#3b2426;color:#ffc4c4}#dailyProductionImport .dpi-error p{color:#f4d0d0;overflow-wrap:anywhere}',
      '#dailyProductionImport .dpi-warning-box{border:1px solid #82613f;background:#352c20;color:#f1d2a9}#dailyProductionImport .dpi-ok{border:1px solid #416c50;background:#203329;color:#bce7c7}',
      '#dailyProductionImport .dpi-warning{color:#f0c18b}#dailyProductionImport .dpi-confirm{border-top:1px solid var(--ui-line,#414751);padding-top:13px;margin-top:13px;font-size:11px}',
      '#dailyProductionImport .dpi-status{min-height:20px;font-size:12px;color:#b9d8c2;padding:2px 3px}',
      '@media(max-width:600px){#dailyProductionImport .dpi-card{padding:12px}#dailyProductionImport .dpi-kpis{grid-template-columns:1fr}#dailyProductionImport .dpi-file{align-items:flex-start;flex-direction:column}}'
    ].join('\n');
    const node=root.document.createElement('style');node.id='dailyProductionImportStyles';node.textContent=css;root.document.head.appendChild(node);
  }
  function render(){
    const host=$('dailyProductionImport');if(!host)return;
    if(!allowed()){host.innerHTML='<div class="card"><h2>Excel бүтээл импорт</h2><p>Энэ хэсэгт импортлох эрх шаардлагатай.</p></div>';return;}
    const p=state.preview;
    const sheetRows=p?p.sheets.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+x.rows.toLocaleString('mn-MN')+'</td><td>'+esc(x.shiftMasters.length?x.shiftMasters.join(' · '):'—')+'</td><td>'+(x.missingDate?'<span class="dpi-warning">'+x.missingDate+' огноогүй</span>':(x.skippedIncomplete?'<span class="dpi-warning">'+x.skippedIncomplete+' бүрэн бус мөр алгассан</span>':'—'))+'</td></tr>').join(''):'';
    const unmatched=p?p.unmatchedEquipment:[];
    host.innerHTML=
      '<section class="dpi-wrap">'+
      '<div class="dpi-head"><div><div class="dpi-kicker">DATA EVENT · IMPORT</div><h2>Excel бүтээл импорт</h2><p>Зөвхөн бүтээлийн мэдээлэл хадгална. Мото цаг, түлш, засвар болон бусад sheet орохгүй.</p></div><span class="dpi-chip">4 sheet · үйлдвэрлэлийн өгөгдөл</span></div>'+
      '<div class="dpi-card"><div class="dpi-step"><b>1</b><div><strong>Excel файл сонгох</strong><small>Daily_Report_2026 · 40 MB хүртэл</small></div></div>'+
      '<label class="dpi-file"><input id="dpiFile" type="file" accept=".xlsx,.xlsm,.xls" '+(state.busy?'disabled':'')+'><span>Файл сонгох</span><small>'+(state.file?esc(state.file.name):'Excel файлаа сонгоно уу')+'</small></label>'+
      '<div class="dpi-includes"><span>Оруулах: рейс · м³ · тонн · өрөмдсөн метр · сэргээсэн метр · цооног · цагийн бүтээл</span><span>Алгасах: мот цаг · түлш · засвар · бусад sheet</span></div>'+
      '<div class="dpi-actions"><button id="dpiPreview" class="dpi-primary" type="button" '+(!state.file||state.busy?'disabled':'')+'>Урьдчилан шалгах</button></div></div>'+
      (p?'<div class="dpi-card"><div class="dpi-step"><b>2</b><div><strong>Импортын өмнөх шалгалт</strong><small>'+esc(state.file.name)+' · '+p.records.length.toLocaleString('mn-MN')+' бүтээлийн мөр</small></div></div>'+
        '<div class="dpi-kpis"><div><small>Нийт мөр</small><b>'+p.records.length.toLocaleString('mn-MN')+'</b></div><div><small>Техник</small><b>'+new Set(p.records.map(x=>x.equipment_id).filter(Boolean)).size+'</b></div><div><small>Ээлжийн мастер</small><b>'+p.shiftMasters.length+' нэр · '+p.rowsWithShiftMaster+' мөр</b></div><div><small>Хугацаа</small><b>'+esc(p.dateRange.from||'—')+' – '+esc(p.dateRange.to||'—')+'</b></div></div>'+
        '<table class="dpi-table"><thead><tr><th>Sheet</th><th>Мөр</th><th>Ээлжийн мастер</th><th>Шалгах зүйл</th></tr></thead><tbody>'+sheetRows+'</tbody></table>'+
        (unmatched.length?'<div class="dpi-error"><b>Техникийн нэр бүртгэлтэй таарсангүй ('+unmatched.length+')</b><p>'+unmatched.map(esc).join(' · ')+'</p><small>Техникийн бүртгэл эсвэл alias зассаны дараа дахин шалгана. Автоматаар техник үүсгэхгүй.</small></div>':'<div class="dpi-ok">Техникийн нэрс бүртгэлтэй таарлаа.</div>')+
        (p.warnings.length?'<div class="dpi-warning-box"><b>Анхаарах зүйл</b><p>'+p.warnings.map(esc).join('<br>')+'</p>Огноогүй мөрийг устгахгүй, тэмдэглэгээтэй хадгална.</div>':'')+
        '<div class="dpi-confirm"><label><input type="checkbox" id="dpiConfirm" '+(state.busy?'disabled':'')+'> Зөвхөн бүтээлийн мэдээлэл импортлохыг зөвшөөрч байна.</label><button id="dpiImport" class="dpi-primary" type="button" '+(state.busy||unmatched.length||!p.records.length?'disabled':'')+'>Supabase-д импортлох</button></div></div>':'')+
      '<div class="dpi-status" role="status" aria-live="polite">'+esc(state.message)+'</div></section>';
    $('dpiFile')?.addEventListener('change',onFile);
    $('dpiPreview')?.addEventListener('click',preview);
    $('dpiImport')?.addEventListener('click',upload);
  }
  async function lookups(){
    if(!session()?.access_token)throw Error('DATA-д нэвтэрнэ үү.');
    const pair=await Promise.all([
      apiAll('equipment?select=id,name,display_name,equipment_type&order=id.asc'),
      apiAll('equipment_name_aliases?select=alias_key,alias_name,equipment_id&order=alias_key.asc')
    ]);
    state.equipment=Array.isArray(pair[0])?pair[0]:[];
    state.aliases=Array.isArray(pair[1])?pair[1]:[];
    if(!state.equipment.length)throw Error('Техникийн бүртгэл ачаалсангүй.');
  }
  function onFile(e){
    const file=e.target.files&&e.target.files[0]||null;
    state.file=file;state.preview=null;state.fileHash=null;state.message='';
    if(file&&file.size>40*1024*1024){state.file=null;state.message='Excel файл 40 MB-аас том байна.';}
    render();
  }
  async function preview(){
    if(!state.file||state.busy)return;
    state.busy=true;state.message='Excel-ийн дөрвөн бүтээлийн sheet-ийг уншиж байна…';render();
    try{
      if(!allowed())throw Error('Импортлох эрх хүрэлцэхгүй.');
      await lookups();
      const buffer=await state.file.arrayBuffer();state.fileHash=await digest(buffer);
      const wb=root.XLSX.read(buffer,{type:'array',cellDates:false,cellFormula:false,cellNF:false});
      state.preview=Core.parseWorkbook(wb,state.equipment,state.aliases);
      state.message=state.preview.unmatchedEquipment.length?'Техникийн нэрийн зөрүү байна. Импорт эхлүүлэх боломжгүй.':'Урьдчилсан шалгалт дууслаа. Мөрийн тоог шалгана уу.';
    }catch(error){state.message='Excel шалгах алдаа: '+(error.message||String(error));state.preview=null;}
    finally{state.busy=false;render();}
  }
  async function upload(){
    if(state.busy||!state.preview||!state.file||!allowed())return;
    if(!$('dpiConfirm')?.checked){state.message='Импортын зөвшөөрөх тэмдэглэгээг хийнэ үү.';render();return;}
    if(state.preview.unmatchedEquipment.length){state.message='Бүртгэлгүй техникийг эхлээд тулгана уу.';render();return;}
    const uid=session()?.user?.id;state.busy=true;state.message='Supabase импорт эхлүүлж байна…';render();
    try{
      const p=state.preview;
      const metadata={sheets:p.sheets,date_range:p.dateRange,excluded_fields:['SMU/motor-hour readings','fuel quantities','repair/status data','unselected sheets'],mode:'production_only_source_archive_v1'};
      const started=await apiRpc('ets_begin_daily_report_import_v1',{
        p_source_filename:state.file.name,p_source_sha256:state.fileHash,p_source_sheet_count:p.sheets.length,
        p_source_rows:p.records.length,p_date_from:p.dateRange.from,p_date_to:p.dateRange.to,p_source_metadata:metadata
      });
      if(!started?.id)throw Error(started?.error||'Импортын бүртгэл үүссэнгүй.');
      if(started.status==='complete'){state.message='Энэ Excel өмнө нь бүрэн импортлогдсон байна. Давхар мөр нэмээгүй.';return;}
      for(let offset=0;offset<p.records.length;offset+=200){
        if(session()?.user?.id!==uid||!allowed())throw Error('Нэвтрэлт эсвэл эрх өөрчлөгдсөн. Импорт түр зогслоо.');
        const batch=p.records.slice(offset,offset+200);
        await apiRpc('ets_append_daily_report_rows_v1',{p_import_id:started.id,p_rows:batch});
        state.message='Supabase-д хадгалж байна… '+Math.min(offset+batch.length,p.records.length).toLocaleString('mn-MN')+' / '+p.records.length.toLocaleString('mn-MN')+' мөр';
        const progress=$('dailyProductionImport')?.querySelector('.dpi-status');if(progress)progress.textContent=state.message;
      }
      if(session()?.user?.id!==uid||!allowed())throw Error('Нэвтрэлт эсвэл эрх өөрчлөгдсөн. Эцсийн баталгаажуулалт хийгээгүй.');
      const done=await apiRpc('ets_finalize_daily_report_import_v1',{p_import_id:started.id});
      if(done?.status!=='complete'||Number(done.imported_rows)!==p.records.length)
        throw Error('Импорт дутуу байна: '+Number(done?.imported_rows||0)+' / '+p.records.length+' мөр. Ижил файлыг дахин оруулж үргэлжлүүлж болно.');
      state.message='Амжилттай хадгаллаа: '+Number(done.imported_rows).toLocaleString('mn-MN')+' бүтээлийн мөр. Ижил файл давхардахгүй.';
      if(typeof toast==='function')toast(state.message);
    }catch(error){
      state.message='Импорт бүрэн дуусаагүй: '+(error.message||String(error))+' Дахин оролдоход эх мөрийн дугаараар давхардлыг алгасна.';
    }finally{state.busy=false;render();}
  }
  function mount(){styles();render();}
  return {mount,preview,upload};
}
