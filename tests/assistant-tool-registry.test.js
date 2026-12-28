'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createToolRegistry,
  getToolDefinitions,
  executeToolCall,
  validateValue,
  formatToolResult
} = require('../assistant-tool-registry');

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['from', 'limit', 'include_archive'],
  properties: {
    from: { type: 'string', minLength: 10, maxLength: 10 },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    include_archive: { type: 'boolean' }
  }
};

test('registry rejects malformed and duplicate tool definitions', () => {
  assert.throws(() => createToolRegistry({}), /array/);
  assert.throws(() => createToolRegistry([{ name: 'bad name', description: 'x', parameters: schema, execute() {} }]));
  assert.throws(() => createToolRegistry([
    { name: 'read_report', description: 'Read report', parameters: schema, execute() {} },
    { name: 'read_report', description: 'Duplicate', parameters: schema, execute() {} }
  ]), /Duplicate/);
});

test('requires strict schemas and snapshots them against later mutation', () => {
  const mutable = JSON.parse(JSON.stringify(schema));
  const registry = createToolRegistry([
    { name: 'read_report', description: 'Read report', parameters: mutable, execute: async () => ({}) }
  ]);
  mutable.properties.limit.maximum = 1000000;
  assert.equal(registry.get('read_report').parameters.properties.limit.maximum, 100);
  assert.equal(Object.isFrozen(registry.get('read_report').parameters.properties.limit), true);
  assert.throws(() => createToolRegistry([
    { name: 'read_report', description: 'Read report', parameters: {
      type: 'object', properties: { from: { type: 'string' } }, required: [], additionalProperties: true
    }, execute() {} }
  ]), /Invalid assistant tool definition/);
});

test('exports only explicitly registered tools with strict function schemas', () => {
  const registry = createToolRegistry([
    { name: 'read_report', description: 'Read a bounded report.', parameters: schema, execute: async () => ({ rows: 2 }) }
  ]);
  assert.deepEqual(registry.names(), ['read_report']);
  const tools = getToolDefinitions(registry);
  assert.equal(tools.length, 1);
  assert.equal(tools[0].type, 'function');
  assert.equal(tools[0].function.name, 'read_report');
  assert.equal(tools[0].function.strict, true);
  assert.equal(tools[0].function.parameters.additionalProperties, false);
});

test('validates required fields, types, enums, bounds and unknown properties', () => {
  assert.doesNotThrow(() => validateValue({ from: '2026-12-01', limit: 10, include_archive: false }, schema));
  assert.throws(() => validateValue({ from: '2026-12-01' }, schema), /Missing required/);
  assert.throws(() => validateValue({ from: '2026-12-01', limit: 0, include_archive: false }, schema), /below minimum/);
  assert.throws(() => validateValue({ from: '2026-12-01', limit: 2, include_archive: false, admin: true }, schema), /Unknown argument/);
  assert.throws(() => validateValue({ from: 'x', limit: 2, include_archive: false }, schema), /too short/);
});

test('rejects malformed JSON, primitive arguments and oversized input before execution', async () => {
  let calls = 0;
  const registry = createToolRegistry([
    { name: 'read_report', description: 'Read report', parameters: schema, execute: async () => { calls++; return {}; } }
  ]);
  for (const args of ['{bad', '[]', JSON.stringify({ from: '2026-12-01', limit: 10, note: 'x'.repeat(9000) })]) {
    const result = await executeToolCall(registry, { id: '1', function: { name: 'read_report', arguments: args } });
    assert.match(result.content, /"ok":false/);
  }
  assert.equal(calls, 0);
});

test('unknown tool names are denied without invoking a handler', async () => {
  let calls = 0;
  const registry = createToolRegistry([
    { name: 'read_report', description: 'Read report', parameters: schema, execute: async () => { calls++; } }
  ]);
  const result = await executeToolCall(registry, { id: 'tool-1', function: { name: 'delete_all', arguments: '{}' } });
  assert.deepEqual(JSON.parse(result.content), { ok: false, error: 'Tool is not allowed.' });
  assert.equal(calls, 0);
});

test('executes an allowed tool with validated args and bounded JSON output', async () => {
  let seen;
  const registry = createToolRegistry([
    { name: 'read_report', description: 'Read report', parameters: schema, execute: async (args, context) => {
      seen = { args, context };
      return { count: 4 };
    } }
  ]);
  const context = { userId: 'user-1', accessToken: 'token' };
  const result = await executeToolCall(registry, {
    id: 'call-1',
    type: 'function',
    function: { name: 'read_report', arguments: JSON.stringify({ from: '2026-12-01', limit: 20, include_archive: false }) }
  }, context);
  assert.deepEqual(seen.args, { from: '2026-12-01', limit: 20, include_archive: false });
  assert.equal(seen.context, context);
  assert.deepEqual(JSON.parse(result.content), { ok: true, data: { count: 4 } });
  assert.equal(result.role, 'tool');
  assert.equal(result.tool_call_id, 'call-1');
});

test('handler failures are returned as bounded tool errors without stack traces', async () => {
  const registry = createToolRegistry([
    { name: 'read_report', description: 'Read report', parameters: schema, execute: async () => { throw new Error('Access denied'); } }
  ]);
  const result = await executeToolCall(registry, {
    id: 'call-2', function: { name: 'read_report', arguments: '{"from":"2026-12-01","limit":20,"include_archive":false}' }
  });
  assert.deepEqual(JSON.parse(result.content), { ok: false, error: 'Tool execution failed.' });
  assert.equal(result.content.includes('stack'), false);
});

test('oversized tool results are replaced by a safe size-limit error', () => {
  const result = formatToolResult('read_report', { value: 'x'.repeat(100) }, 20);
  assert.match(result, /response size limit/);
});
