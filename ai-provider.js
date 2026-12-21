'use strict';

const DEFAULTS = Object.freeze({
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-20b',
    keyName: 'GROQ_API_KEY'
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    keyName: 'OPENAI_API_KEY'
  }
});

function configError(message) {
  const error = new Error(message);
  error.status = 503;
  return error;
}

function getAiProviderConfig(env) {
  const source = env || process.env;
  const provider = String(source.DATA_AI_PROVIDER || 'groq').trim().toLowerCase();
  const known = DEFAULTS[provider];
  const compatible = provider === 'openai-compatible';

  if (!known && !compatible) {
    throw configError('DATA_AI_PROVIDER тохиргоо groq, openai эсвэл openai-compatible байх ёстой.');
  }

  const baseUrlValue = String(source.DATA_AI_BASE_URL || (known && known.baseUrl) || '').trim();
  if (!baseUrlValue) {
    throw configError('OpenAI-compatible үйлчилгээний DATA_AI_BASE_URL тохируулаагүй байна.');
  }

  let baseUrl;
  try {
    const parsed = new URL(baseUrlValue);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new Error('Invalid provider URL');
    }
    baseUrl = parsed.toString().replace(/\/+$/, '');
  } catch (_) {
    throw configError('DATA_AI_BASE_URL нь HTTPS хаяг байх ёстой.');
  }

  const keyName = known ? known.keyName : 'DATA_AI_API_KEY';
  const apiKey = String(source.DATA_AI_API_KEY || source[keyName] || '').trim();
  const model = String(source.DATA_AI_MODEL || (known && known.model) || '').trim();
  if (!model) throw configError('DATA_AI_MODEL тохируулаагүй байна. Сонгосон provider-ийн одоогийн model ID-г тохируулна уу.');
  const reasoningEffort = String(source.DATA_AI_REASONING_EFFORT || '').trim().toLowerCase();
  const allowedEfforts = ['none','low','medium','high','xhigh','max'];
  if (reasoningEffort && !allowedEfforts.includes(reasoningEffort)) {
    throw configError('DATA_AI_REASONING_EFFORT нь none, low, medium, high, xhigh эсвэл max байх ёстой.');
  }

  return Object.freeze({
    provider: provider,
    baseUrl: baseUrl,
    apiKey: apiKey,
    model: model,
    reasoningEffort: reasoningEffort || null,
    tokenParameter: source.DATA_AI_TOKEN_PARAMETER === 'max_tokens' ? 'max_tokens' : 'max_completion_tokens'
  });
}

async function requestStructuredCompletion(options) {
  const config = options && options.config;
  if (!config || !config.apiKey) {
    throw configError('AI API key тохируулаагүй байна. Vercel Environment Variables тохиргоог шалгана уу.');
  }

  const fetchImpl = options.fetchImpl || fetch;
  const endpoint = config.baseUrl + '/chat/completions';
  const body = {
    model: config.model,
    messages: options.messages,
    temperature: 0,
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'data_query',
        strict: true,
        schema: options.schema
      }
    }
  };
  body[config.tokenParameter || 'max_completion_tokens'] = 512;
  if (config.reasoningEffort || config.provider === 'groq') {
    body.reasoning_effort = config.reasoningEffort || 'low';
  }
  if (config.provider === 'groq') body.include_reasoning = false;

  const response = await fetchImpl(endpoint, {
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
    const error = new Error(message);
    error.status = status;
    throw error;
  }

  const content = data.choices && data.choices[0] &&
    data.choices[0].message && data.choices[0].message.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('AI туслахын бүтэцтэй хариу ирсэнгүй.');
  }
  return content;
}

module.exports = {
  getAiProviderConfig,
  requestStructuredCompletion
};
