'use strict';

const {
  SHEETS,
  extractMongolianDateRange,
  extractShiftScope,
  isRestorationQuestion,
  isVolumeMaterialQuestion,
  selectArchiveSheet
} = require('./production-archive-utils');
const {
  extractBlockCode,
  extractLevelName,
  isExplicitDrillQuestion,
  isRepairQuestion
} = require('./production-query-plan');
const { findMentionedEquipment } = require('./equipment-lookup');
const { normalizeName } = require('./operator-lookup');

const INTENTS = new Set([
  'drill_summary',
  'production_summary',
  'equipment_status',
  'equipment_time',
  'master_production'
]);
const GROUPS = new Set(['production_type','equipment','operator','material']);
const PRODUCTION_TYPES = new Set([
  'Өрмийн бүтээл',
  'Сэргээлт',
  'Өрөмдсөн цооног',
  'Сэргээлсэн цооног'
]);
const ARCHIVE_SHEETS = new Set(Object.values(SHEETS));

function cleanText(value, maxLength) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, maxLength || 100);
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = value.split('-').map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return date.getUTCFullYear() === parts[0] &&
    date.getUTCMonth() === parts[1] - 1 &&
    date.getUTCDate() === parts[2];
}

function normalizeAssistantContext(raw, equipment, today, operators) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!INTENTS.has(raw.intent)) return null;

  const from = raw.date_from;
  const to = raw.date_to;
  if (!validDate(from) || !validDate(to) || from > to) return null;
  const days = (Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000;
  if (days > 366 || from > today || to > today) return null;

  const blockCode = cleanText(raw.block_code, 24).toUpperCase();
  const levelName = cleanText(raw.level_name, 4);
  if (blockCode && !/^BL[0-9A-Z-]{1,20}$/.test(blockCode)) return null;
  if (levelName && !/^\d{2,4}$/.test(levelName)) return null;

  let equipmentQuery = null;
  const requestedEquipment = cleanText(raw.equipment_query, 100);
  if (requestedEquipment) {
    const matches = findMentionedEquipment(equipment, requestedEquipment);
    if (matches.length !== 1) return null;
    equipmentQuery = cleanText(matches[0].display_name || matches[0].name, 100);
  }

  let operatorQuery = null;
  const requestedOperator = cleanText(raw.operator_query, 120);
  if (requestedOperator) {
    const normalizedOperator = normalizeName(requestedOperator);
    const matches = (Array.isArray(operators) ? operators : []).filter(function(item) {
      return normalizeName(item && item.full_name) === normalizedOperator;
    });
    if (matches.length !== 1) return null;
    operatorQuery = cleanText(matches[0].full_name, 120);
  }

  const productionType = PRODUCTION_TYPES.has(raw.production_type) ? raw.production_type : null;
  const masterQuery = raw.intent === 'master_production' ? cleanText(raw.master_query, 160) : null;
  if (raw.intent === 'master_production' &&
      (!masterQuery || !/^[\p{L}\p{M} .'-]{2,160}$/u.test(masterQuery))) return null;
  const groupBy = GROUPS.has(raw.group_by) ? raw.group_by : 'production_type';
  const archiveSheet = ARCHIVE_SHEETS.has(raw.archive_sheet)
    ? raw.archive_sheet
    : (raw.intent === 'drill_summary' ? SHEETS.DRILL_DAILY : SHEETS.HAULAGE);

  return {
    intent: raw.intent,
    block_code: blockCode || null,
    level_name: levelName || null,
    equipment_query: equipmentQuery,
    operator_query: operatorQuery,
    master_query: masterQuery,
    production_type: productionType,
    group_by: groupBy,
    sort_direction: raw.sort_direction === 'asc' ? 'asc' : 'desc',
    status_scope: raw.status_scope === 'repair_stoppage' ? 'repair_stoppage' : 'all',
    shift_scope: ['day','night'].includes(raw.shift_scope) ? raw.shift_scope : null,
    metric_focus: raw.metric_focus === 'restoration' ? 'restoration' : null,
    archive_sheet: archiveSheet,
    date_from: from,
    date_to: to
  };
}

function isContextResetQuestion(question) {
  const q = cleanText(question, 200).normalize('NFKC').toLocaleLowerCase();
  return /^(?:шинээр эхэлье|шинэ асуулт|шинэ яриа|өмнөх шүүлтийг цэвэрлэ|өмнөх шүүлтээ цэвэрлэ|шүүлт цэвэрлэ|яриагаа эхнээс нь эхэлье)[!.? ]*$/u.test(q);
}

function buildFollowUpPlan(question, rawContext, equipment, today, operators) {
  const previous = normalizeAssistantContext(rawContext, equipment, today, operators);
  if (!previous) return null;

  const q = cleanText(question, 600).normalize('NFKC').toLocaleLowerCase();
  if (!q) return null;

  const next = Object.assign({}, previous);
  let changed = false;

  const dateRange = extractMongolianDateRange(question, today);
  if (dateRange && (
    dateRange.date_from !== next.date_from ||
    dateRange.date_to !== next.date_to
  )) {
    next.date_from = dateRange.date_from;
    next.date_to = dateRange.date_to;
    changed = true;
  }

  const blockCode = extractBlockCode(question);
  if (blockCode && blockCode !== next.block_code) {
    next.block_code = blockCode;
    // A level selected under the previous block must not silently carry over.
    next.level_name = null;
    changed = true;
  }
  const levelName = extractLevelName(question);
  if (levelName && levelName !== next.level_name) {
    next.level_name = levelName;
    changed = true;
  }

  const shiftScope = extractShiftScope(question);
  if (shiftScope && shiftScope !== next.shift_scope) {
    next.shift_scope = shiftScope;
    changed = true;
  }

  if (/техник\s*(?:тус\s*бүр|бүрээр|үүд(?:ээр|ээр)?|ууд(?:аар|ээр|ын)?)/u.test(q) ||
      /техникээр\s*(?:харьцуул|задал|ангил|эрэмбэл)/u.test(q)) {
    if (next.group_by !== 'equipment' || next.equipment_query) changed = true;
    next.group_by = 'equipment';
    next.equipment_query = null;
  } else if (/оператор\s*(?:тус\s*бүр|бүрээр|бүрийн|аар|оор)|операторуудын/u.test(q)) {
    if (next.group_by !== 'operator' || next.operator_query) changed = true;
    next.group_by = 'operator';
    next.operator_query = null;
  } else if (/материал\s*(?:тус\s*бүр|бүрээр|бүрийн|аар|аар нь)|материалаар/u.test(q)) {
    if (next.group_by !== 'material') changed = true;
    next.group_by = 'material';
  }

  if (/багаас\s*(?:их|ихэд)/u.test(q) && next.sort_direction !== 'asc') {
    next.sort_direction = 'asc';
    changed = true;
  } else if (/ихээс\s*(?:бага|багад)/u.test(q) && next.sort_direction !== 'desc') {
    next.sort_direction = 'desc';
    changed = true;
  }

  if (/засвар|эвдрэл/u.test(q) && isRepairQuestion(question)) {
    if (next.intent !== 'equipment_time' || next.status_scope !== 'repair_stoppage') changed = true;
    next.intent = 'equipment_time';
    next.status_scope = 'repair_stoppage';
  } else if (isRestorationQuestion(question)) {
    if (next.intent !== 'drill_summary' || next.metric_focus !== 'restoration') changed = true;
    next.intent = 'drill_summary';
    next.metric_focus = 'restoration';
    next.production_type = 'Сэргээлт';
    next.archive_sheet = SHEETS.DRILL_DAILY;
  } else if (isVolumeMaterialQuestion(question)) {
    if (next.intent !== 'production_summary' || next.group_by !== 'material') changed = true;
    next.intent = 'production_summary';
    next.group_by = 'material';
    next.production_type = null;
    next.metric_focus = null;
    next.archive_sheet = SHEETS.HAULAGE;
  } else if (isExplicitDrillQuestion(question)) {
    if (next.intent !== 'drill_summary') changed = true;
    next.intent = 'drill_summary';
    next.archive_sheet = selectArchiveSheet('drill_summary', question);
  }

  const mentioned = findMentionedEquipment(equipment, question);
  if (mentioned.length === 1) {
    const label = cleanText(mentioned[0].display_name || mentioned[0].name, 100);
    if (label !== next.equipment_query) {
      next.equipment_query = label;
      changed = true;
    }
  }

  if (/бүх\s*техник|нийт\s*техник/u.test(q) && next.equipment_query) {
    next.equipment_query = null;
    changed = true;
  }

  // A bare confirmation should rerun the last validated report without
  // adding a new model request or changing any filter.
  const confirmation = /^(?:(?:за|тийм|болно)\s+)?(?:харуул|үзүүл|явуул|гарга|гаргаад өг|болъё)(?:\s+(?:дээ|л|өө))?[!.? ]*$/u.test(q) || /^(?:за|тийм|болно|тийм ээ)[!.? ]*$/u.test(q);
  if (!changed && !confirmation) return null;

  return next;
}

module.exports = {
  normalizeAssistantContext,
  buildFollowUpPlan,
  isContextResetQuestion
};
