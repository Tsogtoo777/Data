'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getAiProviderConfig, requestStructuredCompletion } = require('../ai-provider');

test('defaults to the existing Groq model and keeps the legacy API key variable', () => {
  const config = getAiProviderConfig({ GROQ_API_KEY: 'groq-test-key' });
  assert.equal(config.provider, 'groq');
  assert.equal(config.baseUrl, 'https://api.groq.com/openai/v1');
  assert.equal(config.model, 'openai/gpt-oss-20b');
  assert.equal(config.apiKey, 'groq-test-key');
});

test('supports switching to the OpenAI provider through environment configuration', () => {
  const config = getAiProviderConfig({
    DATA_AI_PROVIDER: 'openai',
    OPENAI_API_KEY: 'openai-test-key',
    DATA_AI_MODEL: 'gpt-6-luna',
    DATA_AI_REASONING_EFFORT: 'none'
  });
  assert.equal(config.provider, 'openai');
  assert.equal(config.baseUrl, 'https://api.openai.com/v1');
  assert.equal(config.model, 'gpt-6-luna');
  assert.equal(config.reasoningEffort, 'none');
  assert.equal(config.apiKey, 'openai-test-key');
});

test('requires an explicit model ID for OpenAI to avoid stale hard-coded defaults', () => {
  assert.throws(
    () => getAiProviderConfig({
      DATA_AI_PROVIDER: 'openai',
      OPENAI_API_KEY: 'openai-test-key'
    }),
    /DATA_AI_MODEL/
  );
});

test('supports a configurable OpenAI-compatible endpoint without changing assistant code', () => {
  const config = getAiProviderConfig({
    DATA_AI_PROVIDER: 'openai-compatible',
    DATA_AI_BASE_URL: 'https://ai.example.test/v1/',
    DATA_AI_API_KEY: 'compatible-test-key',
    DATA_AI_MODEL: 'mine-model',
    DATA_AI_TOKEN_PARAMETER: 'max_tokens'
  });
  assert.equal(config.baseUrl, 'https://ai.example.test/v1');
  assert.equal(config.model, 'mine-model');
  assert.equal(config.apiKey, 'compatible-test-key');
  assert.equal(config.tokenParameter, 'max_tokens');
});

test('rejects unknown providers and insecure provider endpoints', () => {
  assert.throws(
    () => getAiProviderConfig({ DATA_AI_PROVIDER: 'unknown' }),
    /DATA_AI_PROVIDER/
  );
  assert.throws(
    () => getAiProviderConfig({
      DATA_AI_PROVIDER: 'openai-compatible',
      DATA_AI_BASE_URL: 'http://ai.example.test/v1'
    }),
    /HTTPS/
  );
});

test('sends a structured query request to the selected provider', async () => {
  const config = getAiProviderConfig({
    DATA_AI_PROVIDER: 'openai-compatible',
    DATA_AI_BASE_URL: 'https://ai.example.test/v1',
    DATA_AI_API_KEY: 'secret-test-key',
    DATA_AI_MODEL: 'mine-model'
  });
  let captured;
  const fetchImpl = async (url, options) => {
    captured = { url, options };
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        choices: [{ message: { content: '{"intent":"drill_summary"}' } }]
      })
    };
  };
  const content = await requestStructuredCompletion({
    config,
    messages: [{ role: 'user', content: 'өрмийн бүтээл' }],
    schema: { type: 'object', properties: { intent: { type: 'string' } } },
    fetchImpl
  });
  assert.equal(content, '{"intent":"drill_summary"}');
  assert.equal(captured.url, 'https://ai.example.test/v1/chat/completions');
  assert.equal(captured.options.headers.Authorization, 'Bearer secret-test-key');
  const body = JSON.parse(captured.options.body);
  assert.equal(body.model, 'mine-model');
  assert.equal(body.max_completion_tokens, 512);
  assert.equal(body.response_format.json_schema.strict, true);
});

test('maps provider rate limits to HTTP 429', async () => {
  const config = getAiProviderConfig({ GROQ_API_KEY: 'groq-test-key' });
  await assert.rejects(
    () => requestStructuredCompletion({
      config,
      messages: [],
      schema: {},
      fetchImpl: async () => ({
        ok: false,
        status: 429,
        text: async () => '{"error":"rate limit"}'
      })
    }),
    error => error.status === 429 && /хязгаарт/.test(error.message)
  );
});
