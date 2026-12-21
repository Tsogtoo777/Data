'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../daily-production-import.js');

function sheet(values) { return Object.assign({ '!ref':'A1:AL40' }, Object.fromEntries(Object.entries(values).map(([k,v])=>[k,{v}]))); }
function workbook() {
  return {
    Workbook:{WBProps:{date1904:false}},
    Sheets:{
      'Бүтээл бүртгэл':sheet({
        C5:'Огноо',D5:'Ээлж',E5:'Ээлжийн мастер',F5:'Ачих техник',G5:'Операторын нэр',H5:'Техник',I5:'Операторын нэр',J5:'Хөрс /рейс тоо/',
        C6:46023,D6:'өдөр',E6:'Ц.Элбэгзаяа',F6:'PC 3000',G6:'Н.Дүүрэнбилэг',H6:'Komatsu 830E 303',I6:'С.Саранхүү',
        J6:8,K6:672,V6:4,W6:80,AH6:4,AI6:80,AJ6:8,AK6:672,AL6:752
      }),
      'Өрөм бүтээл бүртгэл':sheet({
        B4:'Огноо',C4:'Ээлж',D4:'Операторын нэр',E4:'Техник',F4:'Эхэлсэн мото цаг',G4:'Дууссан мото цаг',H4:'Ажилласан мото цаг',
        I4:'Цооногийн тоо',J4:'Өрөмдлөг /т.метр/',K4:'Блок',L4:'Сэргээсэн цооногийн тоо',M4:'Сэргээсэн тууш метр',N4:'Блок',O4:'Авсан түлш',
        B5:46023,C5:'өдөр',D5:'Н.Батбилэг',E5:'Sandvik DI650i',F5:3892,G5:3902,H5:10,I5:44,J5:459,K5:'01-RL-980',L5:2,M5:18,N5:'01-RL-980',O5:120
      }),
      'Өрөм цагийн':sheet({
        A2:'Огноо',B2:'Ээлж',C2:'Ээлжийн мастер',D2:'Техник',E2:'Өрмийн мастер',F2:'Байршил',G2:'Цооногийн төрөл',AF2:'Нийт цооног',AG2:'Нийт тууш метр',
        A3:46294,B3:'өдөр',C3:'Ц.Эрдэнэтулга',D3:'Sandvik 410iE-01 229',E3:'Г.Мөнх-Оргил',F3:'BL42',G3:'Өрөмдсөн цооног',H3:2,I3:24,J3:3,K3:36,AF3:5,AG3:60,
        A4:'',B4:'шөнө',C4:'Б.Батхилчин',D4:'Sandvik 410iE-01 229',E4:'О.Ганзориг',F4:'BL42',G4:'Сэргээсэн цооног',H4:1,I4:12,AF4:1,AG4:12,
        D5:'Sandvik 41IE-03 165мм',F5:'BL64',AF5:4,AG5:45
      }),
      'Экс Цагийн бүтээл':sheet({
        A4:'Огноо',B4:'Ээлж',C4:'Ээлжийн мастер',D4:'Ачих техник',E4:'Экскаваторын оператор',F4:'Техник',G4:'Оператор',H4:'Чиглэл',
        U4:'Нийт рейс',V4:'Нийт эзлэхүүн (BCM)',W4:'Ангилал',X4:'Нийт хөрс (рейс)',Y4:'Нийт хөрс (м3)',Z4:'Нийт хүдэр (рейс)',AA4:'Нийт хүдэр (тн)',
        A5:46244,B5:'шөнө',C5:'Ц.Эрдэнэтулга',D5:'PC3000-6D',E5:'Ц.Мөнх-Од',F5:'Komatsu 830E 303',G5:'Ж.Оюунболд',H5:'Хөрс',
        I5:0,J5:0,K5:1,U5:1,V5:84,W5:'хөрс',X5:1,Y5:84,Z5:0,AA5:0,AB5:1,AC5:1
      })
    }
  };
}
const equipment=[
  {id:12,name:'PC3000',display_name:'PC3000',equipment_type:'Экскаватор'},
  {id:21,name:'Komatsu 830E-5/320/',display_name:'830-320',equipment_type:'Автосамосвал'},
  {id:22,name:'Komatsu 830E-5/303/',display_name:'830-303',equipment_type:'Автосамосвал'},
  {id:19,name:'Sandvik DI650I',display_name:'DI650i',equipment_type:'Дрилл'},
  {id:23,name:'SANDVIK DR41IE-03 165мм',display_name:'DR410-03',equipment_type:'Дрилл'},
  {id:24,name:'SANDVIK DR410iE -01 229mm',display_name:'DR410-01',equipment_type:'Дрилл'}
];
const aliases=[
  {alias_key:'komatsu 830e-4',alias_name:'Komatsu 830E-4',equipment_id:21},
  {alias_key:'sany-1',alias_name:'Sany-1',equipment_id:26},
  {alias_key:'sany-2',alias_name:'Sany-2',equipment_id:27},
  {alias_key:'sandvik 41ie-03 165мм',alias_name:'Sandvik 41IE-03 165мм',equipment_id:23},
  {alias_key:'sandvik 41e-03 165мм',alias_name:'Sandvik 41E-03 165мм',equipment_id:23}
];

test('normalizes only the four production sheets and resolves loader/dump IDs',()=>{
  const p=Core.parseWorkbook(workbook(),equipment,aliases);
  assert.equal(p.records.length,5);
  assert.deepEqual(p.sheets.map(x=>[x.name,x.rows]),[
    ['Бүтээл бүртгэл',1],['Өрөм бүтээл бүртгэл',1],['Өрөм цагийн',2],['Экс Цагийн бүтээл',1]
  ]);
  const haul=p.records.find(x=>x.source_sheet==='Бүтээл бүртгэл');
  assert.equal(haul.equipment_id,22);assert.equal(haul.related_equipment_id,12);
  assert.equal(haul.shift_master,'Ц.Элбэгзаяа');
  const exc=p.records.find(x=>x.source_sheet==='Экс Цагийн бүтээл');
  assert.equal(exc.equipment_id,22);assert.equal(exc.related_equipment_id,12);
  assert.equal(exc.shift_master,'Ц.Эрдэнэтулга');
});

test('excludes SMU and fuel fields while retaining drill production and blocks',()=>{
  const row=Core.parseWorkbook(workbook(),equipment,aliases).records.find(x=>x.source_sheet==='Өрөм бүтээл бүртгэл');
  assert.equal(row.raw_data.drilled_holes,44);assert.equal(row.raw_data.drilled_meters,459);
  assert.equal(row.raw_data.restored_holes,2);assert.equal(row.raw_data.restored_meters,18);
  assert.equal(row.raw_data.drilled_block,'01-RL-980');
  const raw=JSON.stringify(row.raw_data).toLowerCase();
  for(const forbidden of ['smu','motor','мот','fuel','түлш','3892','3902','120'])assert.equal(raw.includes(forbidden),false,forbidden);
});

test('retains hourly drill metres as production and flags missing date rows',()=>{
  const p=Core.parseWorkbook(workbook(),equipment,aliases);
  const dated=p.records.find(x=>x.source_sheet==='Өрөм цагийн');
  assert.equal(dated.production_date,'2026-09-29');assert.equal(dated.raw_data.hourly[0].meters,24);
  assert.equal(dated.shift_master,'Ц.Эрдэнэтулга');
  const undated=p.records.find(x=>x.source_sheet==='Өрөм цагийн'&&x.source_row===4);
  assert.equal(undated.production_date,null);assert.ok(undated.quality_flags.includes('missing_date'));
  assert.equal(undated.raw_data.total_meters,12);
  assert.equal(undated.shift_master,'Б.Батхилчин');
});

test('maps Komatsu 830E-4 only to the explicit 830-320 alias',()=>{
  assert.equal(Core.resolveEquipment('Komatsu 830E-4',equipment,aliases).id,21);
});

test('does not guess an unknown equipment name',()=>{
  assert.equal(Core.resolveEquipment('Unknown truck 999',equipment,aliases),null);
});

test('handles Excel 1900 and 1904 date systems',()=>{
  assert.equal(Core.excelDateToISO(46023,false),'2026-01-01');
  assert.equal(Core.excelDateToISO(44561,true),'2026-01-01');
});

test('rejects a changed sheet layout instead of silently reading wrong columns',()=>{
  const wb=workbook();
  wb.Sheets['Экс Цагийн бүтээл'].U4.v='Эхэлсэн мото цаг';
  assert.throws(()=>Core.parseWorkbook(wb,equipment,aliases),/баганын гарчиг буруу/);
});

test('returns unknown production equipment for correction instead of guessing',()=>{
  const wb=workbook();
  wb.Sheets['Бүтээл бүртгэл'].H6.v='Unknown truck 999';
  const p=Core.parseWorkbook(wb,equipment,aliases);
  assert.deepEqual(p.unmatchedEquipment,['Unknown truck 999']);
  const record=p.records.find(x=>x.source_sheet==='Бүтээл бүртгэл');
  assert.equal(record.equipment_id,null);
  assert.ok(record.quality_flags.includes('unmatched_equipment'));
});

test('reads the final drilling hour from AD and AE columns beyond Z',()=>{
  const wb=workbook();
  wb.Sheets['Өрөм цагийн'].AD3={v:7};
  wb.Sheets['Өрөм цагийн'].AE3={v:84};
  const row=Core.parseWorkbook(wb,equipment,aliases).records.find(x=>x.source_sheet==='Өрөм цагийн'&&x.source_row===3);
  assert.deepEqual(row.raw_data.hourly.find(x=>x.slot===12),{slot:12,holes:7,meters:84});
});

test('maps workbook Sandvik 41IE-03 165mm spelling to registered DR410-03',()=>{
  const match=Core.resolveEquipment('Sandvik 41IE-03 165мм',equipment,aliases);
  assert.equal(match.id,23);
  assert.equal(match.display_name,'DR410-03');
});

test('reports undated drill rows with production totals but no shift or activity',()=>{
  const parsed=Core.parseWorkbook(workbook(),equipment,aliases);
  const drillSheet=parsed.sheets.find(x=>x.name==='Өрөм цагийн');
  assert.equal(drillSheet.rows,2);
  assert.equal(drillSheet.skippedIncomplete,1);
  assert.ok(parsed.warnings.some(x=>x.includes('1 мөрийн огноо, ээлж эсвэл бүтээлийн төрөл дутуу')));
  assert.ok(!parsed.records.some(x=>x.source_sheet==='Өрөм цагийн'&&x.source_row===5));
});


test('collects distinct shift master names and count for import preview',()=>{
  const parsed=Core.parseWorkbook(workbook(),equipment,aliases);
  assert.deepEqual(parsed.shiftMasters,['Б.Батхилчин','Ц.Элбэгзаяа','Ц.Эрдэнэтулга']);
  assert.equal(parsed.rowsWithShiftMaster,4);
  const haul=parsed.sheets.find(x=>x.name==='Бүтээл бүртгэл');
  assert.deepEqual(haul.shiftMasters,['Ц.Элбэгзаяа']);
});
