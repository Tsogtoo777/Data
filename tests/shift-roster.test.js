'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const ShiftRoster = require('../shift-roster.js');

test('defines the shift responsibilities without duplicating role keys', () => {
  assert.equal(ShiftRoster.roles.length, 3);
  const keys = ShiftRoster.roles.map(role => role.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(keys, [
    'mining_master',
    'maintenance_master',
    'safety_officer'
  ]);
});

test('each shift responsibility has a Mongolian label and help text', () => {
  for (const role of ShiftRoster.roles) {
    assert.ok(role.label.length >= 3);
    assert.ok(role.hint.length >= 5);
  }
});

test('assigns drilling responsibility to the mining master instead of a separate drill role', () => {
  const miningMaster = ShiftRoster.roles.find(role => role.key === 'mining_master');
  assert.ok(miningMaster);
  assert.match(miningMaster.hint, /өрөмдлөг/);
  assert.match(miningMaster.hint, /бусад бүх ажлыг/);
  assert.match(miningMaster.hint, /засвар, ХАБЭА-аас бусад/);
  assert.equal(ShiftRoster.roles.some(role => role.key === 'drill_master'), false);
  assert.equal(ShiftRoster.roles.some(role => role.key === 'shift_master'), false);
});
