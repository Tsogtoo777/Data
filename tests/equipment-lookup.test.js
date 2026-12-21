'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { compactEquipmentCode, findMentionedEquipment } = require('../equipment-lookup');

const equipment = [
  { id: 1, name: 'PC4000-01', display_name: 'PC4000-01' },
  { id: 2, name: 'PC4000-02', display_name: 'PC4000-02' },
  { id: 3, name: 'CAT16M-01', display_name: 'CAT 16M-01' },
  { id: 4, name: '830-276', display_name: '830-276' }
];

test('normalizes spaces, hyphens and punctuation in equipment codes', () => {
  assert.equal(compactEquipmentCode('PC 4000-01'), 'pc400001');
  assert.equal(compactEquipmentCode('CAT 16M - 01'), 'cat16m01');
});

test('matches a registered equipment label when the user inserts spaces', () => {
  const found = findMentionedEquipment(equipment, 'PC 4000-01 дээрх бүтээл');
  assert.deepEqual(found.map(item => item.id), [1]);
});

test('matches all equipment in a numbered model series when only the series is named', () => {
  const found = findMentionedEquipment(equipment, 'PC4000-ийн бүтээлийг харуул');
  assert.deepEqual(found.map(item => item.id), [1, 2]);
});

test('matches CAT model variants and numeric equipment codes with separators', () => {
  assert.deepEqual(
    findMentionedEquipment(equipment, 'CAT16M 01 цагийн мэдээлэл').map(item => item.id),
    [3]
  );
  assert.deepEqual(
    findMentionedEquipment(equipment, '830 276 бүтээл').map(item => item.id),
    [4]
  );
});

test('does not match short ambiguous words or unrelated equipment', () => {
  assert.deepEqual(findMentionedEquipment(equipment, 'PC ажилласан цаг'), []);
  assert.deepEqual(findMentionedEquipment(equipment, 'WA900 бүтээл'), []);
});
