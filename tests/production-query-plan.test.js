'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SHEETS } = require('../production-archive-utils');
const { buildQuestionPlan } = require('../production-query-plan');

test('9-11 month restoration request becomes one daily drill archive plan', () => {
  const plan = buildQuestionPlan(
    '9-11 сар хийсэн нийт сэргээлт',
    { intent: 'production_summary', group_by: 'production_type', production_type: null },
    '2026-12-21'
  );
  assert.equal(plan.intent, 'drill_summary');
  assert.equal(plan.date_from, '2026-09-01');
  assert.equal(plan.date_to, '2026-11-30');
  assert.equal(plan.archive_sheet, SHEETS.DRILL_DAILY);
  assert.equal(plan.production_type, 'Сэргээлт');
  assert.equal(plan.metric_focus, 'restoration');
});

test('single-month restoration request uses the entire month', () => {
  const plan = buildQuestionPlan(
    '11 сарын нийт сэргээсэн тууш метр хэд байна',
    { intent: 'unsupported' },
    '2026-12-21'
  );
  assert.equal(plan.intent, 'drill_summary');
  assert.equal(plan.date_from, '2026-11-01');
  assert.equal(plan.date_to, '2026-11-30');
  assert.equal(plan.archive_sheet, SHEETS.DRILL_DAILY);
  assert.equal(plan.metric_focus, 'restoration');
});

test('month-word and numeric cross-month date ranges are both inclusive', () => {
  const wordRange = buildQuestionPlan(
    '2026 оны 9 сарын 1-нээс 11 сарын 30 хүртэл нийт сэргээлт',
    { intent: 'production_summary' },
    '2026-12-21'
  );
  const numericRange = buildQuestionPlan(
    '9 сарын 1-11 сарын 30 хүртэл хийсэн сэргээлт',
    { intent: 'production_summary' },
    '2026-12-21'
  );
  for (const plan of [wordRange, numericRange]) {
    assert.equal(plan.date_from, '2026-09-01');
    assert.equal(plan.date_to, '2026-11-30');
    assert.equal(plan.archive_sheet, SHEETS.DRILL_DAILY);
  }
});

test('Mongolian month names with "сараас" are interpreted as a full-month range', () => {
  const plan = buildQuestionPlan(
    '9-р сараас 11-р сар хүртэл хийсэн нийт сэргээлт',
    { intent: 'unsupported' },
    '2026-12-21'
  );
  assert.equal(plan.date_from, '2026-09-01');
  assert.equal(plan.date_to, '2026-11-30');
  assert.equal(plan.metric_focus, 'restoration');
});

test('day and night shift remain a separate filter in a date-range drill plan', () => {
  const plan = buildQuestionPlan(
    '10 сарын 1ээс 10ны шөнийн өрмийн бүтээлүүдийг явуул',
    { intent: 'production_summary' },
    '2026-12-21'
  );
  assert.equal(plan.intent, 'drill_summary');
  assert.equal(plan.date_from, '2026-10-01');
  assert.equal(plan.date_to, '2026-10-10');
  assert.equal(plan.shift_scope, 'night');
  assert.equal(plan.archive_sheet, SHEETS.DRILL_DAILY);
  assert.equal(plan.metric_focus, undefined);
});

test('explicit volume/material request has priority over generic drill intent', () => {
  const plan = buildQuestionPlan(
    '09 сарын 9ны мэдээг м3-аар ялгаад явуул',
    { intent: 'drill_summary' },
    '2026-12-21'
  );
  assert.equal(plan.intent, 'production_summary');
  assert.equal(plan.archive_sheet, SHEETS.HAULAGE);
  assert.equal(plan.group_by, 'material');
});

test('block code and optional level are extracted without merging the values', () => {
  const plan = buildQuestionPlan(
    'BL59 970 дээр хэдэн цооног өрөмдсөн бэ',
    { intent: 'unsupported' },
    '2026-12-21'
  );
  assert.equal(plan.intent, 'drill_summary');
  assert.equal(plan.block_code, 'BL59');
  assert.equal(plan.level_name, '970');
  assert.equal(plan.archive_sheet, SHEETS.DRILL_DAILY);
});

test('dated generic availability questions remain haulage/archive lookups', () => {
  const plan = buildQuestionPlan(
    '9 сарын 9ны мэдээ байна уу',
    { intent: 'unsupported' },
    '2026-12-21'
  );
  assert.equal(plan.intent, 'production_summary');
  assert.equal(plan.date_from, '2026-09-09');
  assert.equal(plan.date_to, '2026-09-09');
  assert.equal(plan.archive_sheet, SHEETS.HAULAGE);
});

test('repair history wording keeps repair classification and is not routed to production', () => {
  const plan = buildQuestionPlan(
    'PC4000 9 сарын 9-нд ямар засвар хийсэн бэ',
    { intent: 'unsupported' },
    '2026-12-21'
  );
  assert.equal(plan.intent, 'equipment_time');
  assert.equal(plan.status_scope, 'repair_stoppage');
  assert.equal(plan.archive_sheet, SHEETS.HAULAGE);
});


test('recognizes a standalone monthly production report grouped by operator', () => {
  const { buildDeterministicQuestionPlan } = require('../production-query-plan');
  const plan = buildDeterministicQuestionPlan(
    '11 сарын нийт бүтээлийг оператор тус бүрээр харуул',
    '2026-12-21'
  );
  assert.ok(plan);
  assert.equal(plan.intent, 'production_summary');
  assert.equal(plan.group_by, 'operator');
  assert.equal(plan.block_code, null);
  assert.equal(plan.level_name, null);
  assert.equal(plan.equipment_query, null);
});
