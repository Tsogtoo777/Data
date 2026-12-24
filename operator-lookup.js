'use strict';
function normalizeName(value) {
  return String(value == null ? '' : value).normalize('NFKC').toLocaleLowerCase()
    .replace(/[.。]/g, ' ').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}
function findMentionedOperator(operators, question) {
  const q = normalizeName(question), tokens = q.split(' ');
  if (!q) return [];
  return (operators || []).filter(function(operator) {
    const full = normalizeName(operator.full_name);
    if (!full) return false;
    if (q.includes(full)) return true;
    return full.split(' ').some(function(part) {
      return part.length >= 4 && tokens.some(function(token) { return token === part || token.startsWith(part) || part.startsWith(token) || (Math.min(part.length, token.length) >= 5 && part.slice(0, 5) === token.slice(0, 5)); });
    });
  });
}
function isEmployeeLookupQuestion(question) {
  return /(?:ets\s*(?:code|код)|ets\s*дугаар|ажилтны?\s*(?:код|мэдээлэл|лавлах)|албан тушаал|ямар ажилтай|ямар албан тушаалтай)/u.test(normalizeName(question));
}
function isOperatorProductionQuestion(question) {
  return /(?:бүтээл|бүтээлийг|бүтээлээ|үйлдвэрлэл|метр|тайлан)/u.test(normalizeName(question));
}
function isOperatorGroupingQuestion(question) {
  const q = normalizeName(question);
  return /оператор/u.test(q) && /(?:нэрээр|тус бүр|бүрээр|бүрийн|аар|оор|ангил|задал|эрэмбэл)/u.test(q) && /(?:бүтээл|тайлан|гарга|харуул|үзүүл)/u.test(q);
}
module.exports = { normalizeName, findMentionedOperator, isEmployeeLookupQuestion, isOperatorProductionQuestion, isOperatorGroupingQuestion };
