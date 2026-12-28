'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createToolRegistry, getToolDefinitions, executeToolCall } = require('../assistant-tool-registry');
const { createReadReportTool, validateReportArguments } = require('../assistant-report-tools');

const args = {
  report_intent: 'production_summary',
  date_from: '2026-12-01',
  date_to: '2026-12-28',
  equipment_query: '830-276',
  operator_query: 'Б.Бат',
  master_query: '',
  block_code: 'BL64', level_name: 'L2', production_type: 'Өрмийн бүтээл',
  shift_scope: 'night', group_by: 'operator', sort_direction: 'asc',
  status_scope: 'all', metric_focus: 'restoration'
};

function context(overrides) {
  return Object.assign({
    userId: 'user-123',
    accessToken: 'user-scoped-token',
    equipment: [{ id: 276, display_name: '830-276' }],
    archiveSheet: 'Бүтээл бүртгэл',
    today: '2026-12-28'
  }, overrides || {});
}

test('read_report exposes a strict schema and uses the trusted user-scoped report executor', async () => {
  let seen;
  const tool = createReadReportTool(async (plan, auth) => {
    seen = { plan, auth };
    return {
      kind: 'production_summary',
      title: 'Үйлдвэрлэлийн бүтээл',
      answer: 'Тайлан бэлэн.',
      metrics: [{ label: 'Нийт', value: 12, unit: 'м' }],
      rows: [{ Техник: '830-276', Бүтээл: 12 }],
      details: [{ raw: 'should not be passed to the model' }]
    };
  });
  const registry = createToolRegistry([tool]);
  const definitions = getToolDefinitions(registry);
  assert.equal(definitions.length, 1);
  assert.equal(definitions[0].function.name, 'read_report');
  assert.equal(definitions[0].function.strict, true);

  const result = await executeToolCall(registry, {
    id: 'call-read-1',
    function: { name: 'read_report', arguments: JSON.stringify(args) }
  }, context());

  assert.equal(result.role, 'tool');
  const payload = JSON.parse(result.content);
  assert.equal(payload.ok, true);
  assert.equal(payload.data.answer, 'Тайлан бэлэн.');
  assert.equal(payload.data.details, undefined);
  assert.deepEqual(seen.plan.range, { from: '2026-12-01', to: '2026-12-28' });
  assert.equal(seen.plan.archive_sheet, 'Бүтээл бүртгэл');
  assert.equal(seen.plan.equipment_query, '830-276');
  assert.equal(seen.plan.operator_query, 'Б.Бат');
  assert.equal(seen.plan.block_code, 'BL64');
  assert.equal(seen.plan.level_name, 'L2');
  assert.equal(seen.plan.shift_scope, 'night');
  assert.equal(seen.plan.group_by, 'operator');
  assert.equal(seen.auth.userId, 'user-123');
  assert.equal(seen.auth.accessToken, 'user-scoped-token');
  assert.equal(seen.auth.equipment[0].id, 276);
  assert.deepEqual(JSON.parse(result.content).data.applied_filter, {
    report_intent: 'production_summary', date_from: '2026-12-01', date_to: '2026-12-28',
    equipment_query: '830-276', operator_query: 'Б.Бат', master_query: '',
    block_code: 'BL64', level_name: 'L2', production_type: 'Өрмийн бүтээл',
    shift_scope: 'night', group_by: 'operator', sort_direction: 'asc',
    status_scope: 'all', metric_focus: 'restoration'
  });
});

test('read_report defaults to the current month when both dates are blank', async () => {
  let seenPlan;
  const tool = createReadReportTool(async plan => {
    seenPlan = plan;
    return { answer: 'ok' };
  });
  await tool.execute(Object.assign({}, args, { date_from: '', date_to: '' }), context());
  assert.deepEqual(seenPlan.range, { from: '2026-12-01', to: '2026-12-28' });
});

test('read_report rejects unsupported intents, invalid dates and oversized ranges', () => {
  assert.throws(() => validateReportArguments(Object.assign({}, args, { report_intent: 'delete_records' })));
  assert.throws(() => validateReportArguments(Object.assign({}, args, { date_from: '2026-02-30' })));
  assert.throws(() => validateReportArguments(Object.assign({}, args, { date_to: '' })));
  assert.throws(() => validateReportArguments(Object.assign({}, args, {
    date_from: '2025-01-01', date_to: '2026-12-31'
  })));
});

test('read_report requires authenticated user context and a trusted archive sheet', async () => {
  const tool = createReadReportTool(async () => ({ answer: 'must not run' }));
  await assert.rejects(() => tool.execute(args, {}), /Authenticated DATA user context/);
  await assert.rejects(() => tool.execute(args, context({ archiveSheet: '' })), /Authenticated DATA user context/);
});

test('read_report never accepts arbitrary extra arguments', async () => {
  const registry = createToolRegistry([createReadReportTool(async () => ({ answer: 'ok' }))]);
  const result = await executeToolCall(registry, {
    id: 'call-read-2',
    function: { name: 'read_report', arguments: JSON.stringify(Object.assign({}, args, { sql: 'drop table' })) }
  }, context());
  assert.equal(JSON.parse(result.content).ok, false);
});
