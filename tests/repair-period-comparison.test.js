'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildQuestionPlan } = require('../production-query-plan');

test('repair comparison is enabled only when the question asks for a previous-period comparison', () => {
  const comparison = buildQuestionPlan(
    'PC4000-ийн засварын зогсолтыг өмнөх сартай харьцуул',
    { intent: 'unsupported' },
    '2026-12-21'
  );
  assert.equal(comparison.intent, 'equipment_time');
  assert.equal(comparison.status_scope, 'repair_stoppage');
  assert.equal(comparison.compare_previous, true);

  const ordinary = buildQuestionPlan(
    'PC4000-ийн засварын зогсолтыг харуул',
    { intent: 'unsupported' },
    '2026-12-21'
  );
  assert.equal(ordinary.intent, 'equipment_time');
  assert.equal(ordinary.compare_previous, false);
});

test('explicit repair date range is retained when comparison is requested', () => {
  const plan = buildQuestionPlan(
    'PC4000 11 сарын засварын цагийг өмнөх сартай харьцуул',
    { intent: 'unsupported' },
    '2026-12-21'
  );
  assert.equal(plan.date_from, '2026-11-01');
  assert.equal(plan.date_to, '2026-11-30');
  assert.equal(plan.compare_previous, true);
});
