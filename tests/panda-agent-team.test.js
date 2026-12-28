'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { AGENTS, buildPandaExecutionPlan, selectPandaAgent, buildAgentGuidance } = require('../panda-agent-team');

test('keeps ten distinct specialist profiles', () => {
  assert.equal(AGENTS.length, 10);
  assert.equal(new Set(AGENTS.map(agent => agent.id)).size, 10);
});

test('routes single-domain questions to the relevant specialist', () => {
  assert.equal(selectPandaAgent('Уурхайн ээлжийн бүтээл яаж тооцох вэ?').id, 'mining-expert');
  assert.equal(selectPandaAgent('DATA тайлангийн KPI шинжилгээ').id, 'data-analyst');
  assert.equal(selectPandaAgent('Supabase SQL index migration').id, 'database-engineer');
  assert.equal(selectPandaAgent('RLS auth JWT аюулгүй байдал').id, 'security-auditor');
});

test('coordinates cross-domain questions and selects bounded specialists', () => {
  const plan = buildPandaExecutionPlan('Supabase RLS болон API security тест шалга');
  assert.equal(plan.primary.id, 'chief-orchestrator');
  assert.ok(plan.specialists.length <= 3);
  assert.ok(plan.reviewers.some(agent => agent.id === 'reality-checker'));
  assert.ok(plan.reviewers.some(agent => agent.id === 'qa-engineer'));
  assert.ok(plan.reviewers.some(agent => agent.id === 'security-auditor'));
});

test('includes an independent review perspective for ordinary questions', () => {
  const plan = buildPandaExecutionPlan('Өрмийн бүтээлийг BL тус бүрээр харуул');
  assert.equal(plan.primary.id, 'mining-expert');
  assert.ok(plan.reviewers.some(agent => agent.id === 'reality-checker'));
});

test('guidance describes one coordinated completion and preserves existing contract', () => {
  const guidance = buildAgentGuidance('Supabase RLS болон API security тест шалга');
  assert.match(guidance, /Chief Orchestrator/);
  assert.match(guidance, /Security Auditor/);
  assert.match(guidance, /QA Engineer/);
  assert.match(guidance, /нэг model completion/);
  assert.match(guidance, /JSON schema/);
});
