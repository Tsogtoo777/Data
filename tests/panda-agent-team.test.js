'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { AGENTS, selectPandaAgent, buildAgentGuidance } = require('../panda-agent-team');

test('registers exactly ten distinct PANDA specialist profiles', () => {
  assert.equal(AGENTS.length, 10);
  assert.equal(new Set(AGENTS.map(agent => agent.id)).size, 10);
  for (const agent of AGENTS) {
    assert.ok(agent.name);
    assert.ok(agent.instruction);
    assert.ok(agent.source);
  }
});

test('routes mining, data, backend, database, security, code, QA and research questions', () => {
  const cases = [
    ['Уурхайн ээлжийн бүтээл яаж тооцох вэ?', 'mining-expert'],
    ['DATA тайлангийн KPI шинжилгээ', 'data-analyst'],
    ['Vercel backend API timeout', 'backend-architect'],
    ['Supabase SQL index migration', 'database-engineer'],
    ['RLS auth JWT аюулгүй байдал', 'security-auditor'],
    ['TypeScript кодын алдаа засах', 'code-reviewer'],
    ['API regression test шалга', 'qa-engineer'],
    ['Энэ тооцоо үнэн эсэхийг баталгаажуул', 'reality-checker'],
    ['Сүүлийн үеийн эх сурвалж судал', 'research-synthesist']
  ];
  for (const [question, expected] of cases) assert.equal(selectPandaAgent(question).id, expected, question);
});

test('routes cross-domain work to the orchestrator', () => {
  assert.equal(selectPandaAgent('Supabase RLS болон API security тест шалга').id, 'chief-orchestrator');
});

test('agent guidance preserves the base JSON contract and does not claim execution', () => {
  const guidance = buildAgentGuidance('Supabase SQL query шалга');
  assert.match(guidance, /Database Engineer/);
  assert.match(guidance, /JSON schema/);
  assert.match(guidance, /бодитоор хийгдсэн үед хэл/);
});
