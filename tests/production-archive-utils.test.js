'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { SHEETS, hourOfSlot, summarizeArchiveRows, focusArchiveSummary, selectArchiveSheet, isDatedProductionRecordQuestion, isVolumeMaterialQuestion, isRestorationQuestion, extractMongolianDateRange, extractShiftScope, matchesShiftScope, matchesBlockCode } = require('../production-archive-utils');

test('haulage keeps рейс, м3 and тонн as separate units', () => {
  const report = summarizeArchiveRows([{
    production_date:'2026-01-01',shift_name:'өдөр',equipment_id:21,equipment_name:'830-320',
    raw_data:{materials:[
      {name:'Хөрс',trips:3,quantity:240,unit:'м³'},
      {name:'Сульфидын хүдэр',trips:2,quantity:50,unit:'тн'}
    ]}
  }],SHEETS.HAULAGE);
  assert.equal(report.rowCount,1);
  assert.equal(report.metrics.find(x=>x.label==='Excel · Рейс').value,5);
  assert.equal(report.metrics.find(x=>x.label==='Excel · Эзлэхүүн').value,240);
  assert.equal(report.metrics.find(x=>x.label==='Excel · Хүдэр').value,50);
  assert.equal(report.rows.length,2);
});

test('daily drill summary keeps drilling and restoration separate', () => {
  const report = summarizeArchiveRows([{
    production_date:'2026-02-01',equipment_id:23,equipment_name:'DR410-03',
    raw_data:{drilled_holes:44,drilled_meters:459,restored_holes:2,restored_meters:18}
  }],SHEETS.DRILL_DAILY);
  assert.equal(report.metrics.find(x=>x.label==='Excel · Өрөмдсөн метр').value,459);
  assert.equal(report.metrics.find(x=>x.label==='Excel · Сэргээсэн метр').value,18);
  assert.equal(report.rows[0]['Өрөмдсөн метр'],459);
});

test('drill hourly breakdown maps day and night slot labels without combining daily data', () => {
  assert.equal(hourOfSlot(1,'өдөр'),7);
  assert.equal(hourOfSlot(12,'өдөр'),18);
  assert.equal(hourOfSlot(1,'шөнө'),19);
  assert.equal(hourOfSlot(6,'шөнө'),0);
  assert.equal(hourOfSlot(12,'шөнө'),6);
  const report = summarizeArchiveRows([{
    production_date:'2026-10-01',shift_name:'шөнө',equipment_id:23,
    raw_data:{total_holes:4,total_meters:48,hourly:[{slot:1,holes:2,meters:24},{slot:2,holes:2,meters:24}]}
  }],SHEETS.DRILL_HOURLY);
  assert.equal(report.metrics.find(x=>x.label==='Excel · Цагийн метр').value,48);
  assert.equal(report.rows[0]['Цаг'],'19:00');
});

test('excavator hourly report keeps soil BCM and ore tonnes separate', () => {
  const report = summarizeArchiveRows([{
    production_date:'2026-10-02',shift_name:'өдөр',equipment_id:6,
    raw_data:{total_trips:10,total_bcm:840,soil_trips:8,soil_bcm:672,ore_trips:2,ore_tonnes:168,hourly_trips:[{slot:1,trips:3}]}
  }],SHEETS.EXCAVATOR_HOURLY);
  assert.equal(report.metrics.find(x=>x.label==='Excel · Цагийн рейс').value,10);
  assert.equal(report.metrics.find(x=>x.label==='Excel · Хөрсний BCM').value,672);
  assert.equal(report.metrics.find(x=>x.label==='Excel · Хүдрийн тонн').value,168);
  assert.equal(report.rows[0]['Рейс'],3);
});

test('empty sources return a clear zero-row summary', () => {
  const report = summarizeArchiveRows([],SHEETS.HAULAGE);
  assert.equal(report.rowCount,0);
  assert.equal(report.details.length,0);
  assert.match(report.summaryText,/мөр олдсонгүй/);
});

test('routes normal drilling questions to daily drill archive',()=>{
  assert.equal(selectArchiveSheet('drill_summary','Өрмийн нийт бүтээл'),SHEETS.DRILL_DAILY);
});
test('routes hourly drilling questions to hourly drill archive',()=>{
  assert.equal(selectArchiveSheet('drill_summary','Өрмийн цагийн метр, цооног'),SHEETS.DRILL_HOURLY);
});
test('routes excavator hourly trips to excavator hourly archive',()=>{
  assert.equal(selectArchiveSheet('production_summary','Экскаваторын цагийн рейс'),SHEETS.EXCAVATOR_HOURLY);
});
test('routes normal material and haulage questions to haulage archive',()=>{
  assert.equal(selectArchiveSheet('production_summary','Хөрсний рейс, хүдэр тонн'),SHEETS.HAULAGE);
});

test('routes explicit drill production questions to the drill archive even if intent is generic',()=>{
  assert.equal(selectArchiveSheet('production_summary','Өрөмдсөн метр, цооногийн бүтээл'),SHEETS.DRILL_DAILY);
});

test('routes a dated Mongolian news or records availability question into production lookup',()=>{
  assert.equal(isDatedProductionRecordQuestion('9 сарын 10ны мэдээ байна уу','unsupported',true),true);
  assert.equal(isDatedProductionRecordQuestion('2026 оны 9 сарын 10-ны бүртгэл байгаа юу','unsupported',true),true);
  assert.equal(isDatedProductionRecordQuestion('9 сарын 10ны мэдээ байна уу','unsupported',false),false);
  assert.equal(isDatedProductionRecordQuestion('мэдээ байна уу','unsupported',true),false);
  assert.equal(isDatedProductionRecordQuestion('9 сарын 10ны мэдээ байна уу','equipment_status',true),false);
});

test('routes explicit m3 material breakdown requests away from drill reports',()=>{
  const question='09 сарын 9ны мэдээг м3-аар ялгаад явуул';
  assert.equal(isVolumeMaterialQuestion(question),true);
  assert.equal(selectArchiveSheet('drill_summary',question),SHEETS.HAULAGE);
  assert.equal(isVolumeMaterialQuestion('Өрмийн тууш метр, цооногийн тайлан'),false);
  assert.equal(selectArchiveSheet('drill_summary','Өрмийн цагийн метр, цооног'),SHEETS.DRILL_HOURLY);
});

test('extracts Mongolian inclusive date ranges with omitted and explicit year',()=>{
  assert.deepEqual(
    extractMongolianDateRange('10 сарын 1ээс 10ны шөнийн өрмийн бүтээлүүдийг явуул','2026-12-21'),
    {date_from:'2026-10-01',date_to:'2026-10-10'}
  );
  assert.deepEqual(
    extractMongolianDateRange('2025 оны 10-р сарын 1-нээс 10-ныг хүртэл','2026-12-21'),
    {date_from:'2025-10-01',date_to:'2025-10-10'}
  );
  assert.deepEqual(
    extractMongolianDateRange('10 сарын 1-10','2026-12-21'),
    {date_from:'2026-10-01',date_to:'2026-10-10'}
  );
  assert.deepEqual(
    extractMongolianDateRange('2026-10-01 – 2026-10-10','2026-12-21'),
    {date_from:'2026-10-01',date_to:'2026-10-10'}
  );
  assert.deepEqual(
    extractMongolianDateRange('9 сарын 9ны мэдээ байна уу','2026-12-21'),
    {date_from:'2026-09-09',date_to:'2026-09-09'}
  );
  assert.equal(extractMongolianDateRange('2026 оны 2 сарын 30','2026-12-21'),null);
});

test('extracts and applies day or night shift labels',()=>{
  assert.equal(extractShiftScope('10 сарын 1ээс 10ны шөнийн өрмийн бүтээлүүдийг явуул'),'night');
  assert.equal(extractShiftScope('10 сарын 1-10 өдрийн ээлжийн өрмийн бүтээл'),'day');
  assert.equal(extractShiftScope('10 сарын 1-10 өрмийн бүтээл'),null);
  assert.equal(matchesShiftScope('шөнө','night'),true);
  assert.equal(matchesShiftScope('Шөнийн ээлж','night'),true);
  assert.equal(matchesShiftScope('өдөр','night'),false);
  assert.equal(matchesShiftScope('Өдрийн ээлж','day'),true);
  assert.equal(matchesShiftScope('шөнө','day'),false);
  assert.equal(matchesShiftScope('өдөр',null),true);
});

test('matches a block code prefix with separate level while rejecting partial numeric matches',()=>{
  assert.equal(matchesBlockCode('BL59 970','BL59'),true);
  assert.equal(matchesBlockCode('BL59-970','BL59'),true);
  assert.equal(matchesBlockCode('bl59/970','BL59'),true);
  assert.equal(matchesBlockCode('BL59','BL59'),true);
  assert.equal(matchesBlockCode('BL590 970','BL59'),false);
  assert.equal(matchesBlockCode('BL58 970','BL59'),false);
  assert.equal(matchesBlockCode(null,'BL59'),false);
  assert.equal(matchesBlockCode('BL59 970',null),true);
});

test('extracts full month and month-to-month date ranges',()=>{
  assert.deepEqual(extractMongolianDateRange('9-11 сар хийсэн нийт сэргээлт','2026-12-21'),{
    date_from:'2026-09-01',date_to:'2026-11-30'
  });
  assert.deepEqual(extractMongolianDateRange('9-р сараас 11-р сар хүртэл','2026-12-21'),{
    date_from:'2026-09-01',date_to:'2026-11-30'
  });
  assert.deepEqual(extractMongolianDateRange('11 сарын нийт сэргээлт','2026-12-21'),{
    date_from:'2026-11-01',date_to:'2026-11-30'
  });
  assert.deepEqual(extractMongolianDateRange('9 сарын 1-нээс 11 сарын 30 хүртэл','2026-12-21'),{
    date_from:'2026-09-01',date_to:'2026-11-30'
  });
  assert.deepEqual(extractMongolianDateRange('9 сарын 1-11 сарын 30 хүртэл','2026-12-21'),{
    date_from:'2026-09-01',date_to:'2026-11-30'
  });
});

test('restoration archive view does not expose or add drilled metres',()=>{
  const full=summarizeArchiveRows([{
    production_date:'2026-09-01',shift_name:'шөнө',equipment_id:23,equipment_name:'DR410-03',
    raw_data:{drilled_holes:12,drilled_meters:140,restored_holes:3,restored_meters:45}
  }],SHEETS.DRILL_DAILY);
  assert.equal(isRestorationQuestion('9-11 сар хийсэн нийт сэргээлт'),true);
  const focused=focusArchiveSummary(full,'restoration');
  assert.equal(focused.metrics.some(x=>x.label==='Excel · Өрөмдсөн метр'),false);
  assert.equal(focused.metrics.find(x=>x.label==='Excel · Сэргээсэн метр').value,45);
  assert.equal(focused.rows[0]['Сэргээсэн метр'],45);
  assert.equal(focused.rows[0]['Өрөмдсөн метр'],undefined);
  assert.equal(focused.details[0]['Өрөмдсөн метр'],undefined);
  assert.equal(focused.summaryText,'1 ээлжийн мөр; сэргээсэн 45.0 м (3 цооног)');
});
