'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const ShiftRoster = require('../shift-roster.js');

test('defines the shift responsibilities without duplicating role keys', () => {
  assert.equal(ShiftRoster.roles.length, 5);
  const keys = ShiftRoster.roles.map(role => role.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(keys, [
    'mining_master',
    'maintenance_master',
    'drill_master',
    'safety_officer',
    'shift_master'
  ]);
});

test('each shift responsibility has a Mongolian label and help text', () => {
  for (const role of ShiftRoster.roles) {
    assert.ok(role.label.length >= 3);
    assert.ok(role.hint.length >= 5);
  }
});
