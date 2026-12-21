'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isMasterProductionQuestion,
  buildMasterProductionPlan,
  matchMasterName,
  summarizeMasterProduction
} = require('../master-production');

test('recognizes a named mining master production request without treating the master as equipment', () => {
  const question = 'од уулын мастерийн 10 сарын бүтээл хармаар байна';
  assert.equal(isMasterProductionQuestion(question), true);
  const plan = buildMasterProductionPlan(question, '2026-12-21');
  assert.equal(plan.intent, 'master_production');
  assert.equal(plan.date_from, '2026-10-01');
  assert.equal(plan.date_to, '2026-10-31');
  assert.equal(plan.equipment_query, null);
});

test('resolves a shortened master name against the names present in the selected archive period', () => {
  const result = matchMasterName(
    'од уулын мастерийн 10 сарын бүтээл',
    ['Б.Батхилчин','Д.Од','Ц.Элбэгзаяа','Ц.Эрдэнэтулга']
  );
  assert.equal(result.name, 'Д.Од');
  assert.deepEqual(result.matches, ['Д.Од']);
});

test('asks for clarification when a short name matches more than one master', () => {
  const result = matchMasterName('од уулын мастерын бүтээл', ['Д.Од','Ц.Од','Б.Батхилчин']);
  assert.equal(result.name, null);
  assert.deepEqual(result.matches, ['Д.Од','Ц.Од']);
});

test('does not infer a master from a generic mining master report request', () => {
  const result = matchMasterName('уулын мастерын 10 сарын бүтээл', ['Д.Од','Б.Батхилчин']);
  assert.equal(result.name, null);
  assert.deepEqual(result.matches, []);
});

test('summarizes haulage and drilling separately without mixing units', () => {
  const result = summarizeMasterProduction([
    {
      equipment_name:'Komatsu 830E 303',
      raw_data:{materials:[
        {name:'Исэлдсэн хүдэр',unit:'тн',trips:2,quantity:120},
        {name:'Хөрс',unit:'м³',trips:1,quantity:84}
      ]}
    }
  ], [
    {
      equipment_name:'Sandvik 410iE-01',
      activity_type:'Өрөмдсөн цооног',
      raw_data:{total_holes:3,total_meters:36}
    },
    {
      equipment_name:'Sandvik 410iE-01',
      activity_type:'Сэргээсэн цооног',
      raw_data:{total_holes:1,total_meters:12}
    }
  ]);
  assert.equal(result.haulageRowCount, 1);
  assert.equal(result.drillRowCount, 2);
  assert.equal(result.equipmentCount, 2);
  assert.equal(result.trips, 3);
  assert.equal(result.tonnes, 120);
  assert.equal(result.volume, 84);
  assert.equal(result.drilledMeters, 36);
  assert.equal(result.restoredMeters, 12);
  assert.equal(result.drilledHoles, 3);
  assert.equal(result.restoredHoles, 1);
  assert.ok(result.rows.some(row => row['Хэмжих нэгж']==='тн'));
  assert.ok(result.rows.some(row => row['Хэмжих нэгж']==='м³'));
  assert.ok(result.rows.some(row => row['Бүтээлийн чиглэл']==='Сэргээсэн' && row['Нийт хэмжээ']===12));
});

test('recognizes a monthly mining master question even when the name includes punctuation', () => {
  assert.equal(isMasterProductionQuestion('Д.Од уулын мастер 10-р сарын тайлан гарга'), true);
  assert.equal(isMasterProductionQuestion('PC4000 10 сарын бүтээл'), false);
});

test('uses the archived mining_volume_bcm total when material rows are recorded in tonnes', () => {
  const result = summarizeMasterProduction([
    {
      equipment_name:'Komatsu 830E 303',
      raw_data:{
        totals:{mining_volume_bcm:148344},
        materials:[{name:'Исэлдсэн хүдэр',unit:'тн',trips:10,quantity:2400}]
      }
    }
  ], []);
  assert.equal(result.tonnes, 2400);
  assert.equal(result.volume, 148344);
  assert.ok(result.rows.some(row => row['Материал / төрөл']==='Уулын эзлэхүүн' && row['Нийт хэмжээ']===148344 && row['Хэмжих нэгж']==='м³'));
});

test('recognizes a person-name follow-up as a fresh mining master report', () => {
  const question = 'Батхилчин 11 сарын бүтээл хэрэгтэй байна';
  assert.equal(isMasterProductionQuestion(question), true);
  const plan = buildMasterProductionPlan(question, '2026-12-21');
  assert.ok(plan);
  assert.equal(plan.intent, 'master_production');
  assert.equal(plan.date_from, '2026-11-01');
  assert.equal(plan.date_to, '2026-11-30');
  assert.equal(plan.master_query, null);
  assert.equal(plan.block_code, null);
  assert.equal(plan.level_name, null);
  assert.equal(plan.equipment_query, null);
});

test('resolves a surname-only request to a registered shift master', () => {
  const result = matchMasterName(
    'Батхилчин 11 сарын бүтээл хэрэгтэй байна',
    ['Б.Батхилчин','Д.Од','Ц.Элбэгзаяа','Ц.Эрдэнэтулга']
  );
  assert.equal(result.name, 'Б.Батхилчин');
  assert.deepEqual(result.matches, ['Б.Батхилчин']);
});

test('does not route an anonymous or equipment-only production request to a master report', () => {
  assert.equal(isMasterProductionQuestion('11 сарын бүтээл харуул'), false);
  assert.equal(isMasterProductionQuestion('PC4000 11 сарын бүтээл'), false);
  assert.equal(isMasterProductionQuestion('Операторын 11 сарын бүтээл'), false);
  assert.equal(isMasterProductionQuestion('Өнөөдрийн бүтээл харуул'), false);
});
