'use strict';

const { requestToolCompletion } = require('./ai-tool-calling');
const { createToolRegistry, getToolDefinitions, executeToolCall } = require('./assistant-tool-registry');
const { createReadReportTool } = require('./assistant-report-tools');

const MAX_AGENT_TOOL_CALLS = 2;

function resolveMaxToolCalls(options) {
  const requested = Number.isInteger(options.maxToolCalls)
    ? options.maxToolCalls
    : (process.env.DATA_AI_AGENT_LOOP_ENABLED === 'true' ? MAX_AGENT_TOOL_CALLS : 1);
  return Math.max(1, Math.min(MAX_AGENT_TOOL_CALLS, requested));
}

function parseSuccessfulToolResult(result) {
  let payload;
  try { payload = JSON.parse(result.content); }
  catch (_) { throw new Error('PANDA tool result was invalid.'); }
  if (!payload || payload.ok !== true || !payload.data) {
    throw new Error('PANDA could not safely execute the requested report.');
  }
  return payload.data;
}

function createReportToolFlow(options) {
  if (!options || !options.config || !Array.isArray(options.messages) ||
      !options.context || typeof options.executeReport !== 'function') {
    throw new TypeError('Invalid report tool flow options.');
  }
  const registry = createToolRegistry([
    createReadReportTool(options.executeReport)
  ]);
  const maxToolCalls = resolveMaxToolCalls(options);

  return Object.freeze({
    async run() {
      // Keep a private message copy: a run must not mutate caller-owned history.
      const messages = options.messages.slice();
      const toolDefinitions = getToolDefinitions(registry);
      const seenCalls = new Set();
      let lastReport = null;

      for (let step = 0; step < maxToolCalls; step += 1) {
        const assistantMessage = await requestToolCompletion({
          config: options.config,
          messages: messages,
          tools: toolDefinitions,
          fetchImpl: options.fetchImpl
        });

        if (!assistantMessage.tool_calls.length) return lastReport;
        if (assistantMessage.tool_calls.length !== 1 ||
            assistantMessage.tool_calls[0].function.name !== 'read_report') {
          throw new Error('PANDA returned an unsupported tool request.');
        }

        const toolCall = assistantMessage.tool_calls[0];
        let signature;
        try {
          signature = JSON.stringify(JSON.parse(toolCall.function.arguments));
        } catch (_) {
          // The registry remains the authority for malformed argument errors.
          signature = toolCall.function.arguments;
        }
        if (seenCalls.has(signature)) {
          throw new Error('PANDA repeated the same report request; stopping the agent loop.');
        }
        seenCalls.add(signature);

        const result = await executeToolCall(registry, toolCall, options.context);
        lastReport = parseSuccessfulToolResult(result);

        // A follow-up model turn may inspect the bounded tool result and either
        // finish or request one more allowlisted report. No parallel tools.
        if (step + 1 < maxToolCalls) {
          messages.push({
            role: 'assistant',
            content: assistantMessage.content,
            tool_calls: assistantMessage.tool_calls
          });
          messages.push(result);
        }
      }

      return lastReport;
    }
  });
}

module.exports = { createReportToolFlow, MAX_AGENT_TOOL_CALLS };
