'use strict';

const { isOperatorGroupingQuestion } = require('./operator-lookup');
const {
  selectArchiveSheet,
  isDatedProductionRecordQuestion,
  isVolumeMaterialQuestion,
  isRestorationQuestion,
  extractMongolianDateRange,
  extractShiftScope
} = require('./production-archive-utils');

function normalizeQuestion(value) {
  return String(value == null ? '' : value)
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function extractBlockCode(question) {
  const q = String(question == null ? '' : question).normalize('NFKC');
  const match = q.match(/\b(BL\s*-?\s*[A-Z0-9]+(?:-[A-Z0-9]+)?)\b/iu);
  return match ? match[1].replace(/\s+/g, '').replace(/-/g, '').toLocaleUpperCase() : null;
}

function extractLevelName(question) {
  const q = String(question == null ? '' : question).normalize('NFKC');
  const match = q.match(/\bBL\s*-?\s*[A-Z0-9]+(?:-[A-Z0-9]+)?\s+(\d{2,4})\b/iu);
  return match ? match[1] : null;
}

function isExplicitDrillQuestion(question) {
  const q = normalizeQuestion(question);
  const mentionsDrill = /өрөм|өрмийн|өрөмд|тууш\s*метр|цооног|drill/u.test(q);
  const asksForProduction = /бүтээл|метр|цооног|тайлан|нийт|харуул|явуул|байна|хэд/u.test(q);
  return mentionsDrill && asksForProduction;
}

function isRepairQuestion(question) {
  const q = normalizeQuestion(question);
  const mentionsRepair = /(?:засвар|эвдрэл)\p{L}*/u.test(q);
  const asksForHistory = /(?:юу\s+(?:байна|болсон|хийсэн)|харуул|үзүүл|жагсаа|тайлан|хийсэн|хийгдсэн|хийгддэг|зогсолт|цаг|хугацаа)/u.test(q);
  return mentionsRepair && asksForHistory;
}

function isEquipmentProductionQuestion(question) {
  const q = normalizeQuestion(question);
  return (
    /техник(?:үүдийн|уудын|ийн)\s*(?:бүтээл|бүтээлийг)/u.test(q) ||
    /техник\s*(?:тус\s*бүр(?:ийн|ээр)?|бүрээр)\s*(?:ийн\s*)?бүтээл/u.test(q) ||
    /техникээр\s*(?:харьцуул|задал|ангил|эрэмбэл)/u.test(q)
  ) && /бүтээл/u.test(q);
}

function buildQuestionPlan(question, parsedIntent, today) {
  const result = Object.assign({}, parsedIntent || {});
  const q = normalizeQuestion(question);
  const repairQuestion = isRepairQuestion(question);
  const dateRange = extractMongolianDateRange(question, today);

  if (dateRange) {
    result.date_from = dateRange.date_from;
    result.date_to = dateRange.date_to;
  }

  // Repair comparisons use the immediately preceding period of equal length.
  result.compare_previous = repairQuestion &&
    /харьцуул|харьцуулалт|өмнөх\s*(?:сар|хугацаа|үе)|өссөн|буурсан|өөрчлөлт/u.test(q);

  const shiftScope = extractShiftScope(question);
  if (shiftScope) result.shift_scope = shiftScope;

  // Explicit user wording outranks a probabilistic intent label.
  if (!repairQuestion && isVolumeMaterialQuestion(question)) {
    result.intent = 'production_summary';
    result.group_by = 'material';
    result.production_type = null;
    result.metric_focus = null;
    result.clarifying_question = null;
  } else if (!repairQuestion && isRestorationQuestion(question)) {
    result.intent = 'drill_summary';
    result.group_by = 'production_type';
    result.production_type = 'Сэргээлт';
    result.metric_focus = 'restoration';
    result.clarifying_question = null;
  } else if (repairQuestion) {
    result.intent = 'equipment_time';
    result.status_scope = 'repair_stoppage';
    result.clarifying_question = null;
  } else if (
    ['unsupported','production_summary'].includes(result.intent) &&
    isExplicitDrillQuestion(question)
  ) {
    result.intent = 'drill_summary';
    result.group_by = 'production_type';
    result.clarifying_question = null;
  } else if (isDatedProductionRecordQuestion(question, result.intent, !!dateRange)) {
    result.intent = 'production_summary';
    result.group_by = 'production_type';
    result.clarifying_question = null;
  }

  if (!repairQuestion && !result.metric_focus && isOperatorGroupingQuestion(question)) {
    result.intent = 'production_summary'; result.group_by = 'operator'; result.clarifying_question = null;
  }

  if (!repairQuestion && !result.metric_focus && isEquipmentProductionQuestion(question)) {
    result.intent = 'production_summary';
    result.group_by = 'equipment';
    result.clarifying_question = null;
  }

  if (!result.block_code) result.block_code = extractBlockCode(question);
  if (!result.level_name) result.level_name = extractLevelName(question);

  if (/багаас\s*(?:их|ихэд)/u.test(q)) result.sort_direction = 'asc';
  if (/ихээс\s*(?:бага|багад)/u.test(q)) result.sort_direction = 'desc';

  result.archive_sheet = selectArchiveSheet(result.intent, question);
  return result;
}


function buildDeterministicQuestionPlan(question, today) {
  const seed = {
    intent: 'unsupported',
    block_code: null,
    level_name: null,
    equipment_query: null,
    date_from: null,
    date_to: null,
    production_type: null,
    group_by: 'production_type',
    sort_direction: 'desc',
    status_scope: 'all',
    clarifying_question: null
  };
  const plan = buildQuestionPlan(question, seed, today);
  return plan.intent === 'unsupported' ? null : plan;
}

module.exports = {
  buildQuestionPlan,
  buildDeterministicQuestionPlan,
  extractBlockCode,
  extractLevelName,
  isExplicitDrillQuestion,
  isEquipmentProductionQuestion,
  isRepairQuestion
};
