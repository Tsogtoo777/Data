'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getAiProviderConfig } = require('../ai-provider');
const { requestToolCompletion } = require('../ai-tool-calling');

const tools = [{
  type: 'function',
  function: {
    name: 'read_report',
    description: 'Read a report.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['from'],
      properties: { from: { type: 'string' } }
    }
  }
}];

function config() {
  return getAiProviderConfig({ GROQ_API_KEY: 'groq-test-key' });
}

function response(payload, status) {
  return {
    ok: status === undefined || status >= 200 && status < 300,
    status: status || 200,
    text: async () => typeof payload === 'string' ? payload : JSON.stringify(payload)
  };
}

test('sends a bounded local tool-calling request to Groq', async () => {
  let captured;
  const message = {
    role: 'assistant',
    content: null,
    tool_calls: [{
      id: 'call-1',
      type: 'function',
      function: { name: 'read_report', arguments: '{"from":"2026-12-01"}' }
    }]
  };
  const result = await requestToolCompletion({
    config: config(),
    messages: [{ role: 'user', content: '12 сарын тайлан' }],
    tools,
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return response({ choices: [{ message }] });
    }
  });

  assert.deepEqual(result, message);
  assert.equal(captured.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(captured.options.headers.Authorization, 'Bearer groq-test-key');
  const body = JSON.parse(captured.options.body);
  assert.equal(body.model, 'openai/gpt-oss-20b');
  assert.equal(body.tool_choice, 'auto');
  assert.equal(body.parallel_tool_calls, false);
  assert.equal(body.temperature, 0);
  assert.equal(body.max_completion_tokens, 1024);
  assert.deepEqual(body.tools, tools);
});

test('returns a normal assistant message when no tool call is requested', async () => {
  const result = await requestToolCompletion({
    config: config(),
    messages: [{ role: 'user', content: 'Сайн уу' }],
    tools,
    fetchImpl: async () => response({ choices: [{ message: { role: 'assistant', content: 'Сайн байна уу.' } }] })
  });
  assert.deepEqual(result, { role: 'assistant', content: 'Сайн байна уу.', tool_calls: [] });
});

test('requires an API key and a non-empty allowlist', async () => {
  await assert.rejects(() => requestToolCompletion({
    config: { baseUrl: 'https://api.groq.com/openai/v1', model: 'x' },
    messages: [], tools
  }), /API key/);
  await assert.rejects(() => requestToolCompletion({
    config: config(), messages: [], tools: []
  }), /non-empty tool allowlist/);
  await assert.rejects(() => requestToolCompletion({
    config: config(), messages: [], tools: new Array(33).fill(tools[0])
  }), /Too many tools/);
});

test('maps provider rate limits to HTTP 429', async () => {
  await assert.rejects(() => requestToolCompletion({
    config: config(),
    messages: [{ role: 'user', content: 'x' }],
    tools,
    fetchImpl: async () => response({ error: 'rate limit' }, 429)
  }), error => error.status === 429 && /хязгаарт/.test(error.message));
});

test('rejects malformed provider responses and malformed tool calls', async () => {
  for (const payload of [
    { choices: [] },
    { choices: [{ message: { content: null } }] },
    { choices: [{ message: { content: null, tool_calls: [{ id: 'x', function: { name: 'read_report' } }] } }] },
    { choices: [{ message: { content: 'ok', tool_calls: new Array(9).fill({}) } }] }
  ]) {
    await assert.rejects(() => requestToolCompletion({
      config: config(),
      messages: [{ role: 'user', content: 'x' }],
      tools,
      fetchImpl: async () => response(payload)
    }), /AI туслах/);
  }
});
