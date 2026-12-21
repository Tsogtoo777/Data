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
  const items = Array.isArray(equipment) ? equipment : [];
  const exact = new Map();

  items.forEach(function(item) {
    const labels = [item && item.display_name, item && item.name]
      .map(compactEquipmentCode)
      .filter(function(label) { return label.length >= 3; });
    const isExact = labels.some(function(label) {
      return normalizedQuestion.includes(label) || candidates.has(label);
    });
    if (isExact) exact.set(String(item.id), item);
  });

  // A full equipment code in the question wins over a shorter series prefix.
  // Example: "PC4000-01" must not also select "PC4000-02".
  if (exact.size) return Array.from(exact.values());

  const prefixMatches = new Map();
  items.forEach(function(item) {
    const labels = [item && item.display_name, item && item.name]
      .map(compactEquipmentCode)
      .filter(function(label) { return label.length >= 3; });
    const isSeriesMatch = labels.some(function(label) {
      return Array.from(candidates).some(function(candidate) {
        return candidate.length >= 4 &&
          /^[\\p{L}]{1,6}\\d/u.test(candidate) &&
          label.startsWith(candidate);
      });
    });
    if (isSeriesMatch) prefixMatches.set(String(item.id), item);
  });

  return Array.from(prefixMatches.values());
}

module.exports = {
  compactEquipmentCode,
  findMentionedEquipment
};
