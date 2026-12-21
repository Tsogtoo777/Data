'use strict';

function compactEquipmentCode(value) {
  return String(value == null ? '' : value)
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function codeCandidates(question) {
  const tokens = String(question == null ? '' : question)
    .normalize('NFKC')
    .toLocaleLowerCase()
    .match(/[\p{L}\p{N}]+/gu) || [];
  const candidates = new Set();

  for (let start = 0; start < tokens.length; start += 1) {
    let value = '';
    for (let length = 1; length <= 3 && start + length <= tokens.length; length += 1) {
      value += tokens[start + length - 1];
      if (value.length >= 4 && /\d/u.test(value)) candidates.add(value);
    }
  }
  return candidates;
}

function findMentionedEquipment(equipment, question) {
  const normalizedQuestion = compactEquipmentCode(question);
  if (!normalizedQuestion) return [];

  const candidates = codeCandidates(question);
  const found = new Map();

  (equipment || []).forEach(function(item) {
    const labels = [item && item.display_name, item && item.name]
      .map(compactEquipmentCode)
      .filter(function(label) { return label.length >= 3; });
    const matched = labels.some(function(label) {
      if (normalizedQuestion.includes(label)) return true;
      return Array.from(candidates).some(function(candidate) {
        return candidate.length >= 4 &&
          /^[\p{L}]{1,6}\d/u.test(candidate) &&
          label.startsWith(candidate);
      });
    });
    if (matched) found.set(String(item.id), item);
  });

  return Array.from(found.values());
}

module.exports = {
  compactEquipmentCode,
  findMentionedEquipment
};
