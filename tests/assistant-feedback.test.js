'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/assistant-feedback');

function makeResponse() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[name] = value; },
    end(value) { this.body = value || ''; }
  };
}

function makeRequest(method, body, authorization) {
  return {
    method,
    body,
    headers: {
      host: 'data.example.com',
      origin: 'https://data.example.com',
      authorization: authorization || ''
    }
  };
}

test('rejects methods other than POST', async () => {
  const res = makeResponse();
  await handler(makeRequest('GET', {}), res);
  assert.equal(res.statusCode, 405);
});

test('rejects requests without an authenticated session', async () => {
  const res = makeResponse();
  await handler(makeRequest('POST', {}), res);
  assert.equal(res.statusCode, 401);
});

test('stores valid correction as unverified and ignores client verification attempts', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    if (String(url).includes('/auth/v1/user')) {
      return { ok: true, status: 200, json: async () => ({ id: 'user-1', app_metadata: { role: 'admin' } }) };
    }
    return { ok: true, status: 201, text: async () => '' };
  };

  try {
    const corrected = {
      mode: 'data_report',
      report_intent: 'production_summary',
      question_summary: 'Операторын бүтээл',
      response_text: null,
      equipment_query: null,
      operator_query: 'Д.Од',
      master_query: null,
      block_code: null,
      level_name: null,
      date_from: null,
      date_to: null,
      shift_scope: null,
      production_type: null,
      group_by: 'production_type',
      sort_direction: 'desc',
      status_scope: 'all',
      metric_focus: null,
      clarifying_question: null,
      confidence: 0.95
    };
    const res = makeResponse();
    await handler(makeRequest('POST', {
      user_query: 'Операторын бүтээлийг харуул',
      final_corrected_filter: corrected,
      is_verified: true
    }, 'Bearer test-token'), res);

    assert.equal(res.statusCode, 201);
    assert.equal(JSON.parse(res.body).verified, false);
    assert.equal(calls.length, 2);
    const insert = JSON.parse(calls[1].options.body);
    assert.equal(insert.is_verified, false);
    assert.equal(insert.user_query, 'Операторын бүтээлийг харуул');
    assert.equal(insert.final_corrected_filter.report_intent, 'production_summary');
    assert.equal(insert.final_corrected_filter.operator_query, 'Д.Од');
    assert.equal(calls[1].options.headers.Authorization, 'Bearer test-token');
  } finally {
    global.fetch = originalFetch;
  }
});

test('rejects invalid corrected filter before database insert', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ id: 'user-1', app_metadata: { role: 'admin' } })
  });
  try {
    const res = makeResponse();
    await handler(makeRequest('POST', {
      user_query: 'Асуулт',
      final_corrected_filter: { mode: 'unknown' }
    }, 'Bearer test-token'), res);
    assert.equal(res.statusCode, 400);
  } finally {
    global.fetch = originalFetch;
  }
});
