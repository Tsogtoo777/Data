(function(root){
  'use strict';
  const ROLES=[
    {key:'mining_master',label:'Уулын мастер',hint:'Олборлолтын ээлжийн ажлыг хариуцсан'},
    {key:'maintenance_master',label:'Засварын мастер',hint:'Техникийн засвар үйлчилгээ хариуцсан'},
    {key:'drill_master',label:'Өрмийн мастер',hint:'Өрөмдлөгийн ажлыг хариуцсан'},
    {key:'safety_officer',label:'ХАБЭА хариуцагч',hint:'Аюулгүй ажиллагааны хяналт'},
    {key:'shift_master',label:'Ээлжийн мастер',hint:'Ээлжийн нэгдсэн хариуцагч'}
  ];
  const $=id=>root.document.getElementById(id);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const currentSession=()=>typeof activeSession!=='undefined'?activeSession:null;
  const roleCanManage=()=>{
    const role=String(currentSession()?.user?.app_metadata?.role||'').toLowerCase();
    return ['event_editor','master','dispatcher','management','admin'].includes(role);
  };
  const userId=()=>currentSession()?.user?.id||null;
  const roster=()=>typeof root.getOperatorRoster==='function'?root.getOperatorRoster():[];
  const fmtDate=value=>{
    if(!value)return '—';
    const d=new Date(value+'T00:00:00');
    return Number.isNaN(d.getTime())?value:d.toLocaleDateString('mn-MN',{year:'numeric',month:'2-digit',day:'2-digit'});
  };
  let rows=[],loading=false,saving=false,message='',selectedDate='',selectedShift='өдөр',bound=false;

  function defaultScope(){
    if(root.CurrentShiftD3?.current){
      const current=root.CurrentShiftD3.current();
      return {date:current.day,shift:current.shift};
    }
    const now=new Date();
    return {date:now.toISOString().slice(0,10),shift:'өдөр'};
  }
  function injectStyles(){
    if($('shiftRosterStyles'))return;
    const style=root.document.createElement('style');
    style.id='shiftRosterStyles';
    style.textContent=[
      '#shiftRoster{max-width:1480px;margin:0 auto;padding:12px 0 36px;color:var(--ui-text,#edf0f4)}',
      '#shiftRoster .sr-wrap{display:grid;gap:13px}',
      '#shiftRoster .sr-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap}',
      '#shiftRoster .sr-kicker{font-size:10px;letter-spacing:1.2px;font-weight:850;color:#9dd8b1}',
      '#shiftRoster h2{margin:4px 0;font-size:23px}',
      '#shiftRoster p,#shiftRoster small{color:var(--ui-muted,#b1bac6);line-height:1.5}',
      '#shiftRoster .sr-card{background:var(--ui-panel,#22262d);border:1px solid var(--ui-line,#414751);border-radius:13px;padding:15px}',
      '#shiftRoster .sr-toolbar{display:grid;grid-template-columns:repeat(2,minmax(170px,230px)) auto;gap:10px;align-items:end}',
      '#shiftRoster label{display:grid;gap:5px;color:#c7d0dc;font-size:11px;font-weight:650}',
      '#shiftRoster input,#shiftRoster select{width:100%;min-width:0;min-height:38px;padding:8px 10px;border:1px solid #505a68;border-radius:8px;background:#171d27;color:#f2f4f8;font:inherit}',
      '#shiftRoster .sr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(245px,1fr));gap:9px;margin-top:14px}',
      '#shiftRoster .sr-role{display:grid;gap:8px;padding:12px;border:1px solid #414b58;border-radius:10px;background:#202630}',
      '#shiftRoster .sr-role-head{display:flex;justify-content:space-between;gap:8px;align-items:center}',
      '#shiftRoster .sr-role-head strong{font-size:13px}',
      '#shiftRoster .sr-role-head small{font-size:10px}',
      '#shiftRoster .sr-tag{border:1px solid #466451;background:#24392d;color:#bde5c8;border-radius:99px;padding:4px 7px;font-size:9px;white-space:nowrap}',
      '#shiftRoster .sr-actions{display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap;margin-top:14px}',
      '#shiftRoster button{border:1px solid #535e6c;border-radius:8px;padding:9px 13px;background:#303845;color:#f0f3f7;font-weight:700;cursor:pointer}',
      '#shiftRoster button.primary{border:0;background:#318453;color:#fff}',
      '#shiftRoster button:disabled{opacity:.5;cursor:not-allowed}',
      '#shiftRoster .sr-message{min-height:20px;margin-top:9px;font-size:11px;color:#b8d8c0}',
      '#shiftRoster .sr-message.error{color:#ffc0ae}',
      '#shiftRoster .sr-table{width:100%;border-collapse:collapse;font-size:12px;margin-top:10px}',
      '#shiftRoster .sr-table th,#shiftRoster .sr-table td{padding:9px 10px;border-bottom:1px solid var(--ui-line,#414751);text-align:left}',
      '#shiftRoster .sr-table th{font-size:10px;color:#aeb9c7}',
      '#shiftRoster .sr-empty{padding:14px;border:1px dashed #586474;border-radius:9px;color:#aeb9c7;font-size:12px}',
      '@media(max-width:640px){#shiftRoster .sr-toolbar{grid-template-columns:1fr 1fr}#shiftRoster .sr-toolbar button{grid-column:1/-1}#shiftRoster .sr-card{padding:11px}}'
    ].join('\n');
    root.document.head.appendChild(style);
  }
  function listPeople(){
    return roster().filter(person=>person&&person.is_active!==false)
      .map(person=>String(person.full_name||person.name||'').trim())
      .filter(Boolean);
  }
  function render(){
    const host=$('shiftRoster');if(!host)return;
    if(!userId()){host.innerHTML='<div class="sr-card"><h2>Ээлжийн бүрэлдэхүүн</h2><p>Нэвтэрч орно уу.</p></div>';return;}
    const editable=roleCanManage();
    const datalist=listPeople().map(name=>'<option value="'+esc(name)+'"></option>').join('');
    const peopleList=Array.from(new Set(rows.map(x=>x.person_name))).filter(Boolean);
    const roleCards=ROLES.map(role=>{
      const row=rows.find(x=>x.role_key===role.key);
      const value=row?.person_name||'';
      return '<div class="sr-role"><div class="sr-role-head"><strong>'+esc(role.label)+'</strong><span class="sr-tag">'+(value?'Бүртгэлтэй':'Томилоогүй')+'</span></div>'+
        '<small>'+esc(role.hint)+'</small>'+
        '<label>Хариуцагчийн нэр<input type="text" maxlength="160" list="shiftRosterPeople" data-shift-role="'+esc(role.key)+'" value="'+esc(value)+'" placeholder="Нэр сонгох эсвэл бичих" '+(editable&&!saving&&!loading?'':'disabled')+'></label>'+
        '</div>';
    }).join('');
    const existing=rows.length?'<div class="sr-card"><strong>Сонгосон ээлжийн бүртгэл</strong><table class="sr-table"><thead><tr><th>Хариуцлага</th><th>Нэр</th><th>Тэмдэглэл</th></tr></thead><tbody>'+rows.map(row=>'<tr><td>'+esc(row.role_label)+'</td><td>'+esc(row.person_name)+'</td><td>'+esc(row.notes||'—')+'</td></tr>').join('')+'</tbody></table></div>':'';
    host.innerHTML='<section class="sr-wrap">'+
      '<div class="sr-head"><div><div class="sr-kicker">DATA EVENT · SHIFT ROSTER</div><h2>Ээлжийн бүрэлдэхүүн</h2><p>Өдөр, шөнийн ээлж бүрийн хариуцсан мастерууд болон ХАБЭА хариуцагчийг бүртгэнэ. Нэрсийг ажилтны лавлахаас санал болгох бөгөөд шаардлагатай бол гараар бичиж болно.</p></div><span class="sr-tag">Нэг ээлж · '+ROLES.length+' хариуцлага</span></div>'+
      '<div class="sr-card"><div class="sr-toolbar">'+
      '<label>Огноо<input id="srDate" type="date" value="'+esc(selectedDate)+'"></label>'+
      '<label>Ээлж<select id="srShift"><option value="өдөр"'+(selectedShift==='өдөр'?' selected':'')+'>Өдөр · 07:00–19:00</option><option value="шөнө"'+(selectedShift==='шөнө'?' selected':'')+'>Шөнө · 19:00–07:00</option></select></label>'+
      '<button type="button" id="srReload" '+(loading||saving?'disabled':'')+'>↻ Шинэчлэх</button></div>'+
      '<datalist id="shiftRosterPeople">'+datalist+'</datalist>'+
      '<div class="sr-grid">'+roleCards+'</div>'+
      '<div class="sr-actions"><span style="margin-right:auto;font-size:10px;color:#aeb9c7">'+(editable?'Нэрийг ажилтны лавлахаас сонгох эсвэл гараар бичнэ.':'Зөвхөн харах эрхтэй.')+'</span><button type="button" id="srSave" class="primary" '+(!editable||loading||saving?'disabled':'')+'>Хуваарь хадгалах</button></div>'+
      '<div class="sr-message '+(message.startsWith('Алдаа')?'error':'')+'" role="status" aria-live="polite">'+esc(message)+'</div></div>'+
      existing+
      '</section>';
    if(!bound){
      host.addEventListener('change',event=>{
        if(event.target?.id==='srDate'||event.target?.id==='srShift'){
          selectedDate=$('srDate')?.value||selectedDate;
          selectedShift=$('srShift')?.value||selectedShift;
          load();
        }
      });
      host.addEventListener('click',event=>{
        if(event.target.closest('#srReload'))load();
        if(event.target.closest('#srSave'))save();
      });
      bound=true;
    }
  }
  async function load(){
    if(loading||saving)return;
    selectedDate=$('srDate')?.value||selectedDate;
    selectedShift=$('srShift')?.value||selectedShift;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)){message='Алдаа: Огноогоо зөв сонгоно уу.';render();return;}
    loading=true;message='Ээлжийн бүрэлдэхүүн ачаалж байна…';render();
    try{
      const query='ets_shift_assignments_v1?select=id,shift_date,shift_name,role_key,role_label,person_name,notes,created_by,updated_by&shift_date=eq.'+
        encodeURIComponent(selectedDate)+'&shift_name=eq.'+encodeURIComponent(selectedShift)+'&order=role_key.asc';
      rows=await root.apiAll(query);
      message=rows.length?rows.length+' хариуцагч бүртгэлтэй.':'Энэ ээлжид бүрэлдэхүүн хараахан бүртгээгүй байна.';
    }catch(error){rows=[];message='Алдаа: Ээлжийн бүрэлдэхүүн уншиж чадсангүй. '+(error.message||String(error));}
    finally{loading=false;render();}
  }
  async function save(){
    if(saving||loading||!roleCanManage())return;
    const date=$('srDate')?.value||selectedDate;
    const shift=$('srShift')?.value||selectedShift;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!['өдөр','шөнө'].includes(shift)){message='Алдаа: Огноо эсвэл ээлж буруу байна.';render();return;}
    const formRows=ROLES.map(role=>{
      const name=String(hostInput(role.key)?.value||'').trim();
      if(name.length>160)throw Error(role.label+' нэр 160 тэмдэгтээс урт байна.');
      return {role,name,existing:rows.find(x=>x.role_key===role.key)};
    });
    const invalid=formRows.find(x=>x.name&&x.name.length<2);
    if(invalid){message='Алдаа: '+invalid.role.label+' нэрийг бүрэн бичнэ үү.';render();return;}
    const active=formRows.filter(x=>x.name);
    if(!active.length){message='Алдаа: Дор хаяж нэг хариуцагчийн нэр оруулна уу.';render();return;}
    saving=true;message='Ээлжийн бүрэлдэхүүн хадгалж байна…';render();
    try{
      const uid=userId();
      const payload=active.map(x=>({
        shift_date:date,shift_name:shift,role_key:x.role.key,role_label:x.role.label,
        person_name:x.name,updated_at:new Date().toISOString(),updated_by:uid
      }));
      if(payload.length){
        await root.api('ets_shift_assignments_v1?on_conflict=shift_date%2Cshift_name%2Crole_key',{
          method:'POST',
          headers:{Prefer:'resolution=merge-duplicates,return=minimal'},
          body:JSON.stringify(payload)
        });
      }
      const remove=formRows.filter(x=>!x.name&&x.existing);
      for(const item of remove){
        await root.api('ets_shift_assignments_v1?id=eq.'+encodeURIComponent(item.existing.id),{method:'DELETE',headers:{Prefer:'return=minimal'}});
      }
      const query='ets_shift_assignments_v1?select=id,shift_date,shift_name,role_key,role_label,person_name,notes,created_by,updated_by&shift_date=eq.'+
        encodeURIComponent(date)+'&shift_name=eq.'+encodeURIComponent(shift)+'&order=role_key.asc';
      rows=await root.apiAll(query);
      message='Ээлжийн бүрэлдэхүүнийг хадгаллаа.';
    }catch(error){message='Алдаа: Хадгалж чадсангүй. '+(error.message||String(error));}
    finally{saving=false;render();}
  }
  function hostInput(key){return $('shiftRoster')?.querySelector('[data-shift-role="'+key+'"]');}
  function mount(){
    injectStyles();
    if(!selectedDate){const scope=defaultScope();selectedDate=scope.date;selectedShift=scope.shift;}
    render();
    if(!rows.length&&!loading)load();
  }
  const api={mount,load,save,roles:ROLES};
  root.ShiftRoster=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
