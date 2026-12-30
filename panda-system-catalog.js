'use strict';

// Small, source-backed system catalog for PANDA.
// Keep this metadata concise; do not place secrets, row data, or credentials here.

const CATALOG = Object.freeze([
  {
    id: 'ai-provider',
    title: 'AI provider configuration',
    file: 'ai-provider.js',
    keywords: ['groq', 'model', 'provider', 'api key', 'temperature', 'reasoning', 'llm'],
    summary: 'AI provider configuration uses an OpenAI-compatible chat completions interface. The default provider is Groq; environment variables control provider, base URL, API key, model, reasoning effort, and token parameter.'
  },
  {
    id: 'tool-calling',
    title: 'PANDA tool calling',
    file: 'ai-tool-calling.js',
    keywords: ['tool calling', 'function calling', 'tool', 'tools', 'agent'],
    summary: 'Tool calling uses an OpenAI-compatible API with tool_choice auto, parallel tool calls disabled, and bounded tool-call handling.'
  },
  {
    id: 'tool-registry',
    title: 'PANDA tool registry and execution flow',
    file: 'assistant-tool-flow.js; assistant-tool-registry.js; assistant-report-tools.js',
    keywords: ['read_report', 'report tool', 'registry', 'allowlist', 'execute tool'],
    summary: 'The current report tool flow allowlists read_report and validates tool arguments and results. Unsupported tools are rejected; this is not unrestricted SQL execution.'
  },
  {
    id: 'intent-routing',
    title: 'PANDA intent classification',
    file: 'assistant-intent.js',
    keywords: ['intent', 'mode', 'conversation', 'mining knowledge', 'data report', 'classification'],
    summary: 'Intent modes are conversation, mining_knowledge, data_report, action_request, clarification, and unsupported_data. Implemented report intents include drill_summary, production_summary, equipment_status, equipment_time, and master_production.'
  },
  {
    id: 'mining-knowledge',
    title: 'Curated mining knowledge',
    file: 'mining-knowledge.js',
    keywords: ['mining', 'knowledge', 'open pit', 'haulage', 'shift', 'kpi', 'method'],
    summary: 'Mining explanations are served from a curated local knowledge base through answerMiningKnowledgeQuestion; free-form model output is not treated as a sourced mining-method answer.'
  },
  {
    id: 'agent-guidance',
    title: 'PANDA specialist guidance',
    file: 'panda-agent-team.js',
    keywords: ['agent', 'specialist', 'orchestrator', 'analyst', 'architect', 'reviewer', 'qa'],
    summary: 'Specialist profiles provide prompt guidance through a text-based execution plan. They are not independent parallel agents.'
  },
  {
    id: 'learning',
    title: 'Verified learning examples',
    file: 'api/assistant.js',
    keywords: ['learning', 'few shot', 'verified', 'ai_learning_logs', 'feedback'],
    summary: 'The assistant can load verified learning examples and include bounded examples in intent classification. These examples guide interpretation; old absolute dates are cleared.'
  },
  {
    id: 'conversation-context',
    title: 'Bounded conversation context',
    file: 'assistant-intent.js; api/assistant.js; index.html',
    keywords: ['conversation history', 'context', 'follow up', 'previous question', 'reset'],
    summary: 'Recent conversational history is normalized server-side to the last 8 user/assistant messages, with each message capped at 600 characters. Report rows and report result payloads are excluded.'
  }
]);

function normalizeQuery(value) {
  return String(value == null ? '' : value)
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 500);
}

function searchSystemCatalog(query, limit) {
  const normalized = normalizeQuery(query);
  if (!normalized) return [];
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const maxResults = Number.isInteger(limit) ? Math.max(1, Math.min(limit, 5)) : 3;

  return CATALOG.map(function(entry) {
    const haystack = normalizeQuery([entry.title, entry.file, entry.summary].concat(entry.keywords).join(' '));
    let score = 0;
    tokens.forEach(function(token) {
      if (haystack.includes(token)) score += token.length >= 5 ? 2 : 1;
    });
    return { entry: entry, score: score };
  })
    .filter(function(item) { return item.score > 0; })
    .sort(function(a, b) { return b.score - a.score || a.entry.id.localeCompare(b.entry.id); })
    .slice(0, maxResults)
    .map(function(item) {
      return {
        id: item.entry.id,
        title: item.entry.title,
        file: item.entry.file,
        summary: item.entry.summary
      };
    });
}

module.exports = {
  searchSystemCatalog: searchSystemCatalog
};
