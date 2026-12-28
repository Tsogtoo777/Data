'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SHEETS } = require('../production-archive-utils');
const {
  normalizeAssistantContext,
  buildFollowUpPlan,
  isContextResetQuestion
} = require('../assistant-conversation');

const TODAY = '2026-12-21';
const equipment = [
  { id: 1, name: 'PC4000-01', display_name: 'PC4000-01' },
  { id: 2, name: 'PC4000-02', display_name: 'PC4000-02' },
  { id: 3, name: 'DR410-03', display_name: 'DR410-03' }
];
const baseContext = {
  intent: 'drill_summary',
  block_code: 'BL49',
  level_name: '970',
  equipment_query: 'DR410-03',
  production_type: null,
  group_by: 'production_type',
  sort_direction: 'desc',
  status_scope: 'all',
  shift_scope: null,
  metric_focus: null,
  archive_sheet: SHEETS.DRILL_DAILY,
  date_from: '2026-12-01',
  date_to: TODAY
};

test('validates and canonicalizes a report context against registered equipment', () => {
  const context = normalizeAssistantContext(baseContext, equipment, TODAY);
  assert.ok(context);
  assert.equal(context.equipment_query, 'DR410-03');
  assert.equal(context.block_code, 'BL49');
  assert.equal(context.date_from, '2026-12-01');
});

test('retains previous report filters while changing only the shift', () => {
  const plan = buildFollowUpPlan('одоо шөнийн ээлжийг харуул', baseContext, equipment, TODAY);
  assert.ok(plan);
  assert.equal(plan.block_code, 'BL49');
  assert.equal(plan.level_name, '970');
  assert.equal(plan.equipment_query, 'DR410-03');
  assert.equal(plan.shift_scope, 'night');
  assert.equal(plan.date_from, '2026-12-01');
});

test('updates the date range without dropping the block or equipment', () => {
  const plan = buildFollowUpPlan('энэ сарын 1-10-ныг харуул', baseContext, equipment, TODAY);
  assert.ok(plan);
  assert.equal(plan.date_from, '2026-12-01');
  assert.equal(plan.date_to, '2026-12-10');
  assert.equal(plan.block_code, 'BL49');
  assert.equal(plan.equipment_query, 'DR410-03');
});

test('changes grouping to equipment and removes a single-equipment filter', () => {
  const plan = buildFollowUpPlan('техник тус бүрээр задал', baseContext, equipment, TODAY);
  assert.ok(plan);
  assert.equal(plan.group_by, 'equipment');
  assert.equal(plan.equipment_query, null);
  assert.equal(plan.block_code, 'BL49');
});

test('updates only the block when a new block is specified', () => {
  const plan = buildFollowUpPlan('BL65 дээрхийг харуул', baseContext, equipment, TODAY);
  assert.ok(plan);
  assert.equal(plan.block_code, 'BL65');
  assert.equal(plan.level_name, null);
  assert.equal(plan.equipment_query, 'DR410-03');
});

test('sets a new level when the new block and level are supplied together', () => {
  const plan = buildFollowUpPlan('BL65 1020 дээрхийг харуул', baseContext, equipment, TODAY);
  assert.ok(plan);
  assert.equal(plan.block_code, 'BL65');
  assert.equal(plan.level_name, '1020');
});

test('bare confirmation reuses the last validated filters', () => {
  const plan = buildFollowUpPlan('за харуул', baseContext, equipment, TODAY);
  assert.ok(plan);
  assert.deepEqual(plan, normalizeAssistantContext(baseContext, equipment, TODAY));
});

test('routes shift-carryover status questions to equipment status and keeps prior scope', () => {
  const statusContext = {
    ...baseContext,
    intent: 'equipment_status',
    block_code: null,
    level_name: null,
    equipment_query: null,
    archive_sheet: SHEETS.HAULAGE
  };
  const continuation = buildFollowUpPlan('ээлжнээс хойш үргэлжилсэн төлөвүүд байна', statusContext, equipment, TODAY);
  assert.ok(continuation);
  assert.equal(continuation.intent, 'equipment_status');
  assert.equal(continuation.date_from, statusContext.date_from);
  assert.equal(continuation.date_to, statusContext.date_to);

  const latest = buildFollowUpPlan('Сүүлд ямар техник дээр төлөв хийсэн байна', continuation, equipment, TODAY);
  assert.ok(latest);
  assert.equal(latest.intent, 'equipment_status');
  assert.equal(latest.equipment_query, null);
  assert.equal(latest.date_from, statusContext.date_from);
});

test('does not reuse missing, malformed or oversized contexts', () => {
  assert.equal(buildFollowUpPlan('шөнийн ээлжийг харуул', null, equipment, TODAY), null);
  assert.equal(normalizeAssistantContext({ ...baseContext, block_code: 'BL49;drop' }, equipment, TODAY), null);
  assert.equal(normalizeAssistantContext({ ...baseContext, date_to: '2028-01-01' }, equipment, TODAY), null);
  assert.equal(normalizeAssistantContext({ ...baseContext, date_to: '2026-12-22' }, equipment, TODAY), null);
  assert.equal(normalizeAssistantContext({ ...baseContext, equipment_query: 'PC4000' }, equipment, TODAY), null);
});

test('recognizes explicit commands to reset the previous report context', () => {
  for (const question of ['шинээр эхэлье','өмнөх шүүлтийг цэвэрлэ','шинэ асуулт']) {
    assert.equal(isContextResetQuestion(question), true);
  }
  assert.equal(isContextResetQuestion('шөнийн ээлжийг харуул'), false);
});

test('does not let client context select an unapproved archive source or intent', () => {
  const context = normalizeAssistantContext({
    ...baseContext,
    archive_sheet: 'users',
    intent: 'admin_query'
  }, equipment, TODAY);
  assert.equal(context, null);
});

const masterContext = {
  ...baseContext,
  intent: 'master_production',
  equipment_query: null,
  master_query: 'Д.Од',
  group_by: 'equipment',
  archive_sheet: SHEETS.HAULAGE
};

test('validates mining master report context without treating the master name as equipment', () => {
  const context = normalizeAssistantContext(masterContext, equipment, TODAY);
  assert.ok(context);
  assert.equal(context.intent, 'master_production');
  assert.equal(context.master_query, 'Д.Од');
  assert.equal(context.equipment_query, null);
});

test('retains the selected mining master while changing the report month', () => {
  const plan = buildFollowUpPlan('11 сарын бүтээлийг харуул', masterContext, equipment, TODAY);
  assert.ok(plan);
  assert.equal(plan.intent, 'master_production');
  assert.equal(plan.master_query, 'Д.Од');
  assert.equal(plan.date_from, '2026-11-01');
  assert.equal(plan.date_to, '2026-11-30');
  assert.equal(plan.equipment_query, null);
});

test('rejects malformed mining master context names', () => {
  assert.equal(normalizeAssistantContext({
    ...masterContext,
    master_query: 'Д.Од;drop table'
  }, equipment, TODAY), null);
});


test('recognizes natural context reset wording without requiring one exact phrase', () => {
  for (const question of ['шүүлтийг цэвэрлэ', 'өмнөх шүүлтээ арилга', 'хуучин шүүлтийг устга', 'контекст цэвэрлэ', 'за өмнөх шүүлтийг цэвэрлэ']) {
    assert.equal(isContextResetQuestion(question), true, question);
  }
});


test('preserves a pending master report through clarification and subsequent follow-ups', () => {
  const pendingMasterContext = {
    ...baseContext,
    intent: 'master_production',
    equipment_query: null,
    master_query: null,
    block_code: null,
    level_name: null,
    archive_sheet: SHEETS.HAULAGE,
    date_from: '2026-09-01',
    date_to: '2026-09-30'
  };
  const validated = normalizeAssistantContext(pendingMasterContext, equipment, TODAY);
  assert.ok(validated);
  assert.equal(validated.intent, 'master_production');
  assert.equal(validated.master_query, null);

  const statusFollowUp = buildFollowUpPlan(
    'Ээлжнээс хойш үргэлжилсэн төлөвүүдийг харуул',
    validated,
    equipment,
    TODAY
  );
  assert.ok(statusFollowUp);
  assert.equal(statusFollowUp.intent, 'equipment_status');
  assert.equal(statusFollowUp.date_from, '2026-09-01');
  assert.equal(statusFollowUp.date_to, '2026-09-30');
});

test('keeps a resolved master name when the user only changes the month', () => {
  const resolvedMasterContext = {
    ...baseContext,
    intent: 'master_production',
    equipment_query: null,
    master_query: 'Д.Од',
    archive_sheet: SHEETS.HAULAGE,
    date_from: '2026-09-01',
    date_to: '2026-09-30'
  };
  const plan = buildFollowUpPlan('10 сарын бүтээлийг харуул', resolvedMasterContext, equipment, TODAY);
  assert.ok(plan);
  assert.equal(plan.intent, 'master_production');
  assert.equal(plan.master_query, 'Д.Од');
  assert.equal(plan.date_from, '2026-10-01');
  assert.equal(plan.date_to, '2026-10-31');
});
