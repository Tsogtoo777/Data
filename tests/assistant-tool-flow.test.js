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

function toolCall(id, values) {
  return {
    id: id,
    type: 'function',
    function: { name: 'read_report', arguments: JSON.stringify(values || args) }
  };
}

function options(fetchImpl, executeReport, overrides) {
  return Object.assign({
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
  }, overrides || {});
}

test('runs one allowlisted read_report call with user-scoped context by default', async () => {
  let execution;
  let requests = 0;
  const flow = createReportToolFlow(options(
    async (_url, request) => {
      requests += 1;
      const body = JSON.parse(request.body);
      assert.equal(body.tools.length, 1);
      assert.equal(body.tools[0].function.name, 'read_report');
      return response({ role: 'assistant', content: null, tool_calls: [toolCall('call-1')] });
    },
    async (plan, auth) => {
      execution = { plan, auth };
      return { kind: 'production_summary', title: 'Бүтээл', answer: '12 м', metrics: [], rows: [] };
    }
  ));
  const result = await flow.run();
  assert.equal(result.answer, '12 м');
  assert.equal(requests, 1);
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
      tool_calls: [toolCall('a'), toolCall('b')]
    }),
    async () => ({ answer: 'must not execute' })
  ));
  await assert.rejects(() => flow.run(), /unsupported tool request/i);
});

test('agent loop can inspect a first result and request a corrected report once', async () => {
  const secondArgs = Object.assign({}, args, {
    date_from: '2026-11-01',
    date_to: '2026-11-30'
  });
  const seen = [];
  let requestCount = 0;
  const flow = createReportToolFlow(options(
    async (_url, request) => {
      const body = JSON.parse(request.body);
      requestCount += 1;
      if (requestCount === 1) {
        assert.equal(body.messages.some(message => message.role === 'tool'), false);
        return response({ role: 'assistant', content: null, tool_calls: [toolCall('first', args)] });
      }
      assert.equal(body.messages.some(message => message.role === 'tool'), true);
      return response({ role: 'assistant', content: null, tool_calls: [toolCall('second', secondArgs)] });
    },
    async plan => {
      seen.push(plan.range);
      return {
        kind: 'production_summary', title: 'Бүтээл',
        answer: plan.range.from + ' – ' + plan.range.to,
        metrics: [], rows: []
      };
    },
    { maxToolCalls: 2 }
  ));

  const result = await flow.run();
  assert.equal(requestCount, 2);
  assert.deepEqual(seen, [
    { from: '2026-12-01', to: '2026-12-28' },
    { from: '2026-11-01', to: '2026-11-30' }
  ]);
  assert.equal(result.answer, '2026-11-01 – 2026-11-30');
});

test('agent loop stops after the first tool result when the model is done', async () => {
  let requestCount = 0;
  const flow = createReportToolFlow(options(
    async () => {
      requestCount += 1;
      return requestCount === 1
        ? response({ role: 'assistant', content: null, tool_calls: [toolCall('first')] })
        : response({ role: 'assistant', content: 'Тайлан бэлэн.' });
    },
    async () => ({ kind: 'production_summary', answer: '12 м', metrics: [], rows: [] }),
    { maxToolCalls: 2 }
  ));
  const result = await flow.run();
  assert.equal(requestCount, 2);
  assert.equal(result.answer, '12 м');
});

test('agent loop rejects a repeated identical report request', async () => {
  let requestCount = 0;
  const flow = createReportToolFlow(options(
    async () => {
      requestCount += 1;
      return response({ role: 'assistant', content: null, tool_calls: [toolCall('same-' + requestCount)] });
    },
    async () => ({ kind: 'production_summary', answer: '12 м', metrics: [], rows: [] }),
    { maxToolCalls: 2 }
  ));
  await assert.rejects(() => flow.run(), /repeated the same report request/i);
  assert.equal(requestCount, 2);
});

test('agent loop clamps the configured maximum to two tool calls', async () => {
  let requestCount = 0;
  const flow = createReportToolFlow(options(
    async () => {
      requestCount += 1;
      const ranges = [
        ['2026-12-01', '2026-12-28'],
        ['2026-11-01', '2026-11-30'],
        ['2026-10-01', '2026-10-31']
      ];
      const range = ranges[Math.min(requestCount - 1, ranges.length - 1)];
      return response({
        role: 'assistant',
        content: null,
        tool_calls: [toolCall('call-' + requestCount, Object.assign({}, args, { date_from: range[0], date_to: range[1] }))]
      });
    },
    async () => ({ kind: 'production_summary', answer: '12 м', metrics: [], rows: [] }),
    { maxToolCalls: 99 }
  ));
  const result = await flow.run();
  assert.equal(result.answer, '12 м');
  assert.equal(requestCount, 2);
});
