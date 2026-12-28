'use strict';

const DEFAULT_MAX_ARGUMENT_BYTES = 8192;
const DEFAULT_MAX_RESULT_BYTES = 16000;

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.keys(value).forEach(key => deepFreeze(value[key]));
  }
  return value;
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function createToolRegistry(definitions) {
  if (!Array.isArray(definitions)) throw new TypeError('Tool definitions must be an array.');
  const tools = new Map();
  for (const definition of definitions) {
    if (!isPlainObject(definition) ||
        typeof definition.name !== 'string' ||
        !/^[a-z][a-z0-9_]{1,63}$/.test(definition.name) ||
        typeof definition.description !== 'string' ||
        !definition.description.trim() ||
        !isPlainObject(definition.parameters) ||
        definition.parameters.type !== 'object' ||
        definition.parameters.additionalProperties !== false ||
        !isPlainObject(definition.parameters.properties) ||
        !Array.isArray(definition.parameters.required) ||
        Object.keys(definition.parameters.properties).some(key => !definition.parameters.required.includes(key)) ||
        definition.parameters.required.some(key => !Object.prototype.hasOwnProperty.call(definition.parameters.properties, key)) ||
        typeof definition.execute !== 'function') {
      throw new TypeError('Invalid assistant tool definition.');
    }
    if (tools.has(definition.name)) throw new TypeError('Duplicate assistant tool: ' + definition.name);
    tools.set(definition.name, Object.freeze({
      name: definition.name,
      description: definition.description.trim().slice(0, 500),
      parameters: deepFreeze(cloneJson(definition.parameters)),
      execute: definition.execute
    }));
  }
  return Object.freeze({
    has: name => tools.has(name),
    get: name => tools.get(name) || null,
    names: () => Array.from(tools.keys())
  });
}

function getToolDefinitions(registry) {
  if (!registry || typeof registry.names !== 'function' || typeof registry.get !== 'function') {
    throw new TypeError('A valid assistant tool registry is required.');
  }
  return registry.names().map(name => {
    const tool = registry.get(name);
    return {
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
        strict: true
      }
    };
  });
}

function parseArguments(raw, maxBytes) {
  let value = raw;
  if (typeof raw === 'string') {
    if (Buffer.byteLength(raw, 'utf8') > maxBytes) throw new Error('Tool arguments are too large.');
    try { value = JSON.parse(raw); } catch (_) { throw new Error('Tool arguments are not valid JSON.'); }
  }
  if (!isPlainObject(value)) throw new Error('Tool arguments must be a JSON object.');
  if (Buffer.byteLength(JSON.stringify(value), 'utf8') > maxBytes) throw new Error('Tool arguments are too large.');
  return value;
}

function validateValue(value, schema, path) {
  const where = path || 'arguments';
  if (!isPlainObject(schema)) throw new Error('Invalid schema for ' + where + '.');
  if (schema.enum && !schema.enum.some(item => Object.is(item, value))) {
    throw new Error('Invalid value for ' + where + '.');
  }
  if (schema.type === 'object') {
    if (!isPlainObject(value)) throw new Error(where + ' must be an object.');
    const properties = schema.properties || {};
    const allowed = new Set(Object.keys(properties));
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) if (!allowed.has(key)) throw new Error('Unknown argument: ' + key + '.');
    }
    for (const key of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) throw new Error('Missing required argument: ' + key + '.');
    }
    for (const key of Object.keys(value)) {
      if (allowed.has(key)) validateValue(value[key], properties[key], where + '.' + key);
    }
    if (Number.isInteger(schema.maxProperties) && Object.keys(value).length > schema.maxProperties) {
      throw new Error(where + ' has too many properties.');
    }
    return;
  }
  const validType = schema.type === 'string' ? typeof value === 'string'
    : schema.type === 'integer' ? Number.isSafeInteger(value)
    : schema.type === 'number' ? typeof value === 'number' && Number.isFinite(value)
    : schema.type === 'boolean' ? typeof value === 'boolean'
    : schema.type === 'array' ? Array.isArray(value)
    : schema.type === 'null' ? value === null
    : schema.type === 'string_or_null' ? value === null || typeof value === 'string'
    : false;
  if (!validType) throw new Error(where + ' has an invalid type.');
  if (typeof value === 'string') {
    if (Number.isInteger(schema.minLength) && value.length < schema.minLength) throw new Error(where + ' is too short.');
    if (Number.isInteger(schema.maxLength) && value.length > schema.maxLength) throw new Error(where + ' is too long.');
  }
  if (typeof value === 'number') {
    if (Number.isFinite(schema.minimum) && value < schema.minimum) throw new Error(where + ' is below minimum.');
    if (Number.isFinite(schema.maximum) && value > schema.maximum) throw new Error(where + ' is above maximum.');
  }
  if (Array.isArray(value)) {
    if (Number.isInteger(schema.maxItems) && value.length > schema.maxItems) throw new Error(where + ' has too many items.');
    if (schema.items) value.forEach((item, index) => validateValue(item, schema.items, where + '[' + index + ']'));
  }
}

function formatToolResult(name, payload, maxBytes) {
  let content;
  try { content = JSON.stringify(payload === undefined ? null : payload); }
  catch (_) { throw new Error('Tool result is not JSON serializable.'); }
  const limit = Number.isInteger(maxBytes) && maxBytes > 0 ? maxBytes : DEFAULT_MAX_RESULT_BYTES;
  if (typeof content !== 'string' || Buffer.byteLength(content, 'utf8') > limit) {
    return JSON.stringify({ ok: false, error: 'Tool result exceeded the response size limit.', tool: name });
  }
  return content;
}

async function executeToolCall(registry, toolCall, context, options) {
  const maxArgumentBytes = options && options.maxArgumentBytes || DEFAULT_MAX_ARGUMENT_BYTES;
  const maxResultBytes = options && options.maxResultBytes || DEFAULT_MAX_RESULT_BYTES;
  const id = toolCall && typeof toolCall.id === 'string' ? toolCall.id.slice(0, 128) : '';
  const fn = toolCall && toolCall.function;
  const name = fn && typeof fn.name === 'string' ? fn.name : '';
  const tool = registry && typeof registry.get === 'function' ? registry.get(name) : null;
  if (!tool) {
    return { tool_call_id: id, role: 'tool', name: name || 'unknown_tool',
      content: JSON.stringify({ ok: false, error: 'Tool is not allowed.' }) };
  }
  try {
    const args = parseArguments(fn.arguments, maxArgumentBytes);
    validateValue(args, tool.parameters, 'arguments');
    const result = await tool.execute(args, context);
    return { tool_call_id: id, role: 'tool', name: tool.name,
      content: formatToolResult(tool.name, { ok: true, data: result }, maxResultBytes) };
  } catch (_) {
    return { tool_call_id: id, role: 'tool', name: tool.name,
      content: JSON.stringify({ ok: false, error: 'Tool execution failed.' }) };
  }
}

module.exports = {
  createToolRegistry,
  getToolDefinitions,
  executeToolCall,
  validateValue,
  formatToolResult
};
