'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SHEETS } = require('../production-archive-utils');
const { buildDeterministicQuestionPlan } = require('../production-query-plan');

const TODAY = '2026-12-21';

test('plans a block and level drill question without a model request', () => {
  const plan = buildDeterministicQuestionPlan(
    'BL59 970 дээр хэдэн цооног өрөмдсөн бэ',
    TODAY
  );
  assert.ok(plan);
  assert.equal(plan.intent, 'drill_summary');
  assert.equal(plan.block_code, 'BL59');
  assert.equal(plan.level_name, '970');
  assert.equal(plan.archive_sheet, SHEETS.DRILL_DAILY);
});

test('plans restoration reports and keeps restored metres distinct', () => {
  const plan = buildDeterministicQuestionPlan(
    '9-11 сар хийсэн нийт сэргээлт',
    TODAY
  );
  assert.ok(plan);
  assert.equal(plan.intent, 'drill_summary');
  assert.equal(plan.metric_focus, 'restoration');
  assert.equal(plan.production_type, 'Сэргээлт');
  assert.equal(plan.date_from, '2026-09-01');
  assert.equal(plan.date_to, '2026-11-30');
  assert.equal(plan.archive_sheet, SHEETS.DRILL_DAILY);
});

test('plans repair history as a repair-stoppage time report', () => {
  const plan = buildDeterministicQuestionPlan(
    'PC4000 9 сарын 9-нд ямар засвар хийсэн бэ',
    TODAY
  );
  assert.ok(plan);
  assert.equal(plan.intent, 'equipment_time');
  assert.equal(plan.status_scope, 'repair_stoppage');
  assert.equal(plan.date_from, '2026-09-09');
  assert.equal(plan.date_to, '2026-09-09');
});

test('plans volume and material questions against the haulage archive', () => {
  const plan = buildDeterministicQuestionPlan(
    '09 сарын 9ны мэдээг м3-аар ялгаад явуул',
    TODAY
  );
  assert.ok(plan);
  assert.equal(plan.intent, 'production_summary');
  assert.equal(plan.group_by, 'material');
  assert.equal(plan.archive_sheet, SHEETS.HAULAGE);
});

test('leaves ambiguous questions for the language model', () => {
  assert.equal(
    buildDeterministicQuestionPlan('PC4000 одоо ямар төлөвтэй байна', TODAY),
    null
  );
});
