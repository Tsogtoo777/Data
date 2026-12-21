'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  answerMiningKnowledgeQuestion,
  looksLikeLiveDataRequest
} = require('../mining-knowledge');

test('answers a broad open-pit mining system question with several grounded topics', () => {
  const result = answerMiningKnowledgeQuestion('Уул уурхайн систем яаж ажилладаг, бүртгэл яаж хөтөлдөг вэ?');
  assert.ok(result);
  assert.deepEqual(result.topics, ['openPitCycle','shiftRecords','haulageCycle','timeUsage']);
  assert.match(result.answer, /өрөмдлөг/);
  assert.match(result.answer, /ээлж/);
  assert.match(result.answer, /Mechanical Availability/);
  assert.ok(result.sources.some(source => source.publisher === 'Global Mining Guidelines Group'));
});

test('answers shift recording questions with traceable record fields', () => {
  const result = answerMiningKnowledgeQuestion('Ээлжийн бүртгэлийг яаж зөв хөтлөх вэ?');
  assert.ok(result);
  assert.deepEqual(result.topics, ['shiftRecords']);
  assert.match(result.answer, /техник болон операторын бүртгэлийн ID/);
  assert.match(result.answer, /саатлын шалтгаан/);
});

test('answers haulage cycle questions with time segments and source references', () => {
  const result = answerMiningKnowledgeQuestion('Автосамосвалын тээврийн цикл гэж юу вэ?');
  assert.ok(result);
  assert.deepEqual(result.topics, ['haulageCycle']);
  assert.match(result.answer, /ачаатай явах/);
  assert.ok(result.sources.some(source => source.publisher === 'Caterpillar'));
});

test('answers time classification questions with formulas and maintenance boundary', () => {
  const result = answerMiningKnowledgeQuestion('Техникийн цаг ашиглалт, бэлэн байдлыг яаж тооцдог вэ?');
  assert.ok(result);
  assert.deepEqual(result.topics, ['timeUsage']);
  assert.match(result.answer, /Physical Availability = AT \/ ST/);
  assert.match(result.answer, /CMMS/);
});

test('does not intercept live operational report requests', () => {
  assert.equal(
    answerMiningKnowledgeQuestion('Өчигдөр PC4000-ийн бүтээлийг харуул'),
    null
  );
  assert.equal(looksLikeLiveDataRequest('2026-12-20 PC4000 бодит бүтээлийн тайлан'), true);
});

test('does not fabricate answers for unrelated unsupported questions', () => {
  assert.equal(answerMiningKnowledgeQuestion('Миний цалинг хэд гэж бодох вэ?'), null);
  assert.equal(answerMiningKnowledgeQuestion('Сайн байна уу?'), null);
});
