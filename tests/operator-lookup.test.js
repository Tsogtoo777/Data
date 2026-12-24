'use strict';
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
