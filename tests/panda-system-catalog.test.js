'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { searchSystemCatalog } = require('../panda-system-catalog');

test('finds PANDA tool calling architecture from Mongolian and English terms', () => {
  const results = searchSystemCatalog('PANDA tool calling allowlist', 3);
  assert.ok(results.length > 0);
  assert.ok(results.some(item => item.id === 'tool-calling' || item.id === 'tool-registry'));
});

test('finds intent modes and report routing', () => {
  const results = searchSystemCatalog('intent mode тайлан ангилал', 3);
  assert.ok(results.some(item => item.id === 'intent-routing'));
});

test('returns no result for an unrelated empty query', () => {
  assert.deepEqual(searchSystemCatalog('   ', 3), []);
});

test('bounds result count and excludes internal keyword scoring', () => {
  const results = searchSystemCatalog('PANDA DATA AI tool model report', 99);
  assert.ok(results.length <= 5);
  assert.ok(results.every(item => !Object.prototype.hasOwnProperty.call(item, 'score')));
});
