'use strict';
const test = require('node:test');
const assert=require('node:assert/strict');
const {findMentionedOperator,isEmployeeLookupQuestion,isOperatorProductionQuestion,isOperatorGroupingQuestion}=require('../operator-lookup');
const {buildDeterministicQuestionPlan}=require('../production-query-plan');
const people=[{full_name:'Цогтбаатар Бат'},{full_name:'Бат-Эрдэнэ Дорж'}];
assert.equal(findMentionedOperator(people,'Цогтбаатарын ETS code хэд вэ?').length,1);
assert.equal(findMentionedOperator(people,'Бат-Эрдэнийн бүтээл хэд вэ?').length,1);
assert.equal(isEmployeeLookupQuestion('Цогтбаатарын ETS code хэд вэ?'),true);
assert.equal(isOperatorProductionQuestion('Бат-Эрдэнийн бүтээлийг гарга'),true);
assert.equal(isOperatorGroupingQuestion('Операторын нэрээр бүтээл гарга'),true);
assert.equal(isOperatorGroupingQuestion('Оператор тус бүрийн бүтээлийг харуул'),true);

const groupPlan=buildDeterministicQuestionPlan('Операторын нэрээр бүтээл гарга','2026-12-24');
assert.equal(groupPlan.intent,'production_summary');
assert.equal(groupPlan.group_by,'operator');

test('operator grouping recognizes common Mongolian grouping phrasings', () => {
  for (const question of [
    'Операторын нэрээр бүтээл гарга',
    'Оператор тус бүрийн бүтээлийг харуул',
    'Оператор бүрээр тайлан гарга',
    'Оператороор ангилж харуул',
    'Операторуудаар нь бүтээлийг харуул',
    'Бүтээлийг оператор тус бүрээр задал'
  ]) {
    assert.equal(isOperatorGroupingQuestion(question), true, question);
    const plan = buildDeterministicQuestionPlan(question, '2026-12-24');
    assert.equal(plan.intent, 'production_summary', question);
    assert.equal(plan.group_by, 'operator', question);
  }
});

test('a named operator production question is not mistaken for operator grouping', () => {
  assert.equal(isOperatorGroupingQuestion('Бат-Эрдэнийн бүтээлийг гарга'), false);
  assert.equal(isOperatorProductionQuestion('Бат-Эрдэнийн бүтээлийг гарга'), true);
});

test('ambiguous shared operator name returns all candidates for clarification', () => {
  const shared = [
    { full_name: 'Бат-Эрдэнэ Дорж' },
    { full_name: 'Бат-Эрдэнэ Болд' }
  ];
  assert.equal(findMentionedOperator(shared, 'Бат-Эрдэнийн бүтээл').length, 2);
});
