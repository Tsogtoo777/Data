'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getAiProviderConfig } = require('../ai-provider');
const { createReportToolFlow } = require('../assistant-tool-flow');

const args = {
  report_intent: 'production_summary',
  date_from: '2026-12-01',
  date_to: '2026-12-28',
  equipment_query: '830-276',
  operator_query: '',
  master_query: '',
  block_code: '',
  level_name: '',
  production_type: '',
  shift_scope: '',
  group_by: 'production_type',
  sort_direction: 'desc',
  status_scope: 'all',
  metric_focus: ''
};

function response(message) {
  return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message }] }) };
}

function options(fetchImpl, executeReport) {
  return {
    config: getAiProviderConfig({ GROQ_API_KEY: 'test-key' }),
    messages: [{ role: 'user', content: '830-276 бүтээл' }],
    context: {
      userId: 'user-1', accessToken: 'user-token',
      equipment: [{ id: 276, name: '830-276' }],
      archiveSheet: 'Бүтээл бүртгэл', today: '2026-12-28',
      basePlan: { intent: 'production_summary', block_code: null, level_name: null }
    },
    executeReport,
    fetchImpl
  };
}

test('runs exactly one allowlisted read_report call with user-scoped context', async () => {
  let execution;
  const flow = createReportToolFlow(options(
    async (_url, request) => {
      const body = JSON.parse(request.body);
      assert.equal(body.tools.length, 1);
      assert.equal(body.tools[0].function.name, 'read_report');
      return response({
        role: 'assistant', content: null,
        tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'read_report', arguments: JSON.stringify(args) } }]
      });
    },
    async (plan, auth) => {
      execution = { plan, auth };
      return { kind: 'production_summary', title: 'Бүтээл', answer: '12 м', metrics: [], rows: [] };
    }
  ));
  const result = await flow.run();
  assert.equal(result.answer, '12 м');
  assert.equal(execution.auth.userId, 'user-1');
  assert.equal(execution.auth.accessToken, 'user-token');
  assert.equal(execution.plan.archive_sheet, 'Бүтээл бүртгэл');
  assert.deepEqual(execution.plan.range, { from: '2026-12-01', to: '2026-12-28' });
});

test('returns null when the model does not request a tool so legacy flow can continue', async () => {
  const flow = createReportToolFlow(options(
    async () => response({ role: 'assistant', content: 'Энгийн хариу.' }),
    async () => { throw new Error('must not execute'); }
  ));
  assert.equal(await flow.run(), null);
});

test('rejects multiple tool calls instead of executing an ambiguous plan', async () => {
  const flow = createReportToolFlow(options(
    async () => response({
      role: 'assistant', content: null,
      tool_calls: [
        { id: 'a', function: { name: 'read_report', arguments: JSON.stringify(args) } },
        { id: 'b', function: { name: 'read_report', arguments: JSON.stringify(args) } }
      ]
    }),
    async () => ({ answer: 'must not execute' })
  ));
  await assert.rejects(() => flow.run(), /unsupported tool request/i);
});
