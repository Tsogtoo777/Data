'use strict';

const { requestToolCompletion } = require('./ai-tool-calling');
const { createToolRegistry, getToolDefinitions, executeToolCall } = require('./assistant-tool-registry');
const { createReadReportTool } = require('./assistant-report-tools');

function createReportToolFlow(options) {
  if (!options || !options.config || !Array.isArray(options.messages) ||
      !options.context || typeof options.executeReport !== 'function') {
    throw new TypeError('Invalid report tool flow options.');
  }
  const registry = createToolRegistry([
    createReadReportTool(options.executeReport)
  ]);
  return Object.freeze({
    async run() {
      const assistantMessage = await requestToolCompletion({
        config: options.config,
        messages: options.messages,
        tools: getToolDefinitions(registry),
        fetchImpl: options.fetchImpl
      });
      if (!assistantMessage.tool_calls.length) return null;
      if (assistantMessage.tool_calls.length !== 1 ||
          assistantMessage.tool_calls[0].function.name !== 'read_report') {
        throw new Error('PANDA returned an unsupported tool request.');
      }
      const result = await executeToolCall(registry, assistantMessage.tool_calls[0], options.context);
      let payload;
      try { payload = JSON.parse(result.content); }
      catch (_) { throw new Error('PANDA tool result was invalid.'); }
      if (!payload || payload.ok !== true || !payload.data) {
        throw new Error('PANDA could not safely execute the requested report.');
      }
      return payload.data;
    }
  });
}

module.exports = { createReportToolFlow };
