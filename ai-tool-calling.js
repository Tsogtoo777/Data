'use strict';

function providerError(message, status) {
  const error = new Error(message);
  error.status = status || 503;
  return error;
}

async function requestToolCompletion(options) {
  const config = options && options.config;
  if (!config || !config.apiKey) {
    throw providerError('AI API key тохируулаагүй байна.', 503);
  }
  if (!Array.isArray(options.messages) || !Array.isArray(options.tools) || !options.tools.length) {
    throw new TypeError('Tool completion requires messages and a non-empty tool allowlist.');
  }
  if (options.tools.length > 32) {
    throw new TypeError('Too many tools were supplied.');
  }

  const fetchImpl = options.fetchImpl || fetch;
  const body = {
    model: config.model,
    messages: options.messages,
    tools: options.tools,
    tool_choice: 'auto',
    parallel_tool_calls: false,
    temperature: 0
  };
  body[config.tokenParameter || 'max_completion_tokens'] = 1024;
  if (config.reasoningEffort || config.provider === 'groq') {
    body.reasoning_effort = config.reasoningEffort || 'low';
  }
  if (config.provider === 'groq') body.include_reasoning = false;

  const response = await fetchImpl(config.baseUrl + '/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + config.apiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(18000)
  });

  const raw = await response.text();
  let data = {};
  if (raw) {
    try { data = JSON.parse(raw); } catch (_) { data = {}; }
  }
  if (!response.ok) {
    let message = 'AI үйлчилгээ түр хугацаанд ажиллахгүй байна. Дахин оролдоно уу.';
    let status = 503;
    if (response.status === 429) {
      message = 'AI үйлчилгээний хүсэлтийн хязгаарт хүрлээ. Түр хүлээгээд дахин оролдоно уу.';
      status = 429;
    } else if (response.status === 401 || response.status === 403) {
      message = 'AI API түлхүүр эсвэл үйлчилгээний эрхийн тохиргоог шалгана уу.';
    } else if (response.status === 404) {
      message = 'Сонгосон AI загвар одоогоор боломжгүй байна.';
    }
    throw providerError(message, status);
  }

  const message = data.choices && data.choices[0] && data.choices[0].message;
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    throw providerError('AI туслахын хариуны бүтэц буруу байна.');
  }
  const toolCalls = message.tool_calls === undefined ? [] : message.tool_calls;
  if (!Array.isArray(toolCalls) || toolCalls.length > 8) {
    throw providerError('AI туслахын tool call бүтэц буруу байна.');
  }
  if (toolCalls.some(call => !call || typeof call.id !== 'string' ||
      !call.function || typeof call.function.name !== 'string' ||
      typeof call.function.arguments !== 'string')) {
    throw providerError('AI туслахын tool call бүтэц буруу байна.');
  }
  if (message.content !== null && message.content !== undefined &&
      typeof message.content !== 'string') {
    throw providerError('AI туслахын хариуны бүтэц буруу байна.');
  }
  if (!toolCalls.length && !(typeof message.content === 'string' && message.content.trim())) {
    throw providerError('AI туслах хоосон хариу буцаалаа.');
  }

  return {
    role: 'assistant',
    content: typeof message.content === 'string' ? message.content : null,
    tool_calls: toolCalls
  };
}

module.exports = { requestToolCompletion };
