'use strict';
const { SHEETS, summarizeArchiveRows, focusArchiveSummary, matchesShiftScope, matchesBlockCode } = require('../production-archive-utils');
const { buildQuestionPlan, buildDeterministicQuestionPlan } = require('../production-query-plan');
const { getAiProviderConfig, requestStructuredCompletion } = require('../ai-provider');
const { findMentionedEquipment } = require('../equipment-lookup');
const { buildFollowUpPlan, isContextResetQuestion, normalizeAssistantContext } = require('../assistant-conversation');
const { answerMiningKnowledgeQuestion } = require('../mining-knowledge');
const { searchSystemCatalog } = require('../panda-system-catalog');
const { buildMasterProductionPlan, matchMasterName, summarizeMasterProduction } = require('../master-production');
const { buildUniversalIntentSchema, buildUniversalIntentMessages, normalizeConversationHistory, normalizeUniversalIntent, toLegacyParsedIntent } = require('../assistant-intent');
const { findMentionedOperator, normalizeName, isEmployeeLookupQuestion, isOperatorProductionQuestion, isOperatorGroupingQuestion } = require('../operator-lookup');
const { createReportToolFlow } = require('../assistant-tool-flow');
const SUPABASE_URL = 'https://vchffwfkqcscyjwjrwge.supabase.co';
const SUPABASE_KEY = 'sb_publishable_sxW6qob3dT2O1vrCTBxZVw_6zs5HZTN';
const PAGE_SIZE = 1000;
const MAX_ROWS = 10000;
const ROLES = new Set(['viewer','event_editor','master','dispatcher','management','admin']);
const RATE_LIMIT = new Map();
const REPAIR_STOPPAGE_CATEGORY_LABELS = Object.freeze({
  planned: 'Төлөвлөгөөт засвар',
  repair: 'Эвдрэл гэмтэл, засвар',
  supply: 'Сэлбэг хангамж'
});
const REPAIR_STOPPAGE_STATUSES = new Map();
[
  ['planned', [
    'Экскаватор Төлөвлөгөөт засварт зогссон',
    'Механик төлөвлөгөөт үзлэг',
    'Техник үйлчилгээ (мот.цаг)',
    'Тосолгоо үйлчилгээ тос масло нэмэх',
    'Төлөвлөгөөт түргэн элэгдэх'
  ]],
  ['repair', [
    'IT Сүлжээний асуудал',
    'Түргэн элэгдэх гэнэтийн',
    'Механик хүлээлт',
    'Цахилгаанчин хүлээлт',
    'Механик гэнэтийн үзлэг',
    'Тосолгоо хүлээлт',
    'Станц харилцаа холбооны гэмтэл завсар',
    'Цахилгаан систем',
    'Гидрийн систем',
    'Гидрийн шланк',
    'Гидрийн цилиндр',
    'Засвар хүлээгдэж байгаа',
    'Засварчин хүрэлцээгүй',
    'Хөдөлгүүр засвар',
    'Тормозны систем',
    'Хүч дамжуулах анги',
    'Хөргөлт, халаалтын систем',
    'Гагнуурын ажил',
    'Явах анги',
    'Хийн систем Бусад',
    'Дугуй',
    'Түлшний систем',
    'Тосолгооны систем',
    'Гэрээт гэнэтийн үзлэг',
    'Засвар цаг хэтрэлт/ мото.цаг/',
    'Асаалтын систем',
    'Усны систем',
    'Агаарын систем',
    'Ажлын багаж',
    'Удирдлагын систем',
    'Кабин засвар',
    'Шат тавцан',
    'Дамарны гэмтэл, засвар',
    'Цамхагийн засвар',
    'Гэрээт компани засвар'
  ]],
  ['supply', [
    'Сэлбэг хүлээлт',
    'Сэлбэггүй зогссон',
    'Хангамжаас шалтгаалсан',
    'Түлш, тосгүй',
    'Үйлчилгээний машин дутагдалтай'
  ]]
].forEach(function(group) {
  group[1].forEach(function(name) {
    REPAIR_STOPPAGE_STATUSES.set(name.normalize('NFKC').trim().toLocaleLowerCase(), group[0]);
  });
});
function repairStoppageCategory(status) {
  const base = safeText(status, 200).split('|')[0].trim().replace(/\s+/g, ' ');
  const key = REPAIR_STOPPAGE_STATUSES.get(base.normalize('NFKC').toLocaleLowerCase());
  return key ? REPAIR_STOPPAGE_CATEGORY_LABELS[key] : null;
}


function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(payload));
}
function safeText(value, max) {
  return String(value == null ? '' : value).trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max || 300);
}
function localDate(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ulaanbaatar', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date || new Date());
  const map = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return map.year + '-' + map.month + '-' + map.day;
}
function shiftDate(date, days) {
  const p = date.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + days)).toISOString().slice(0, 10);
}
function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = value.split('-').map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return date.getUTCFullYear() === parts[0] &&
    date.getUTCMonth() === parts[1] - 1 &&
    date.getUTCDate() === parts[2];
}
function dateStart(date) { return new Date(date + 'T00:00:00+08:00').toISOString(); }
function dateEnd(date) { return dateStart(shiftDate(date, 1)); }

function formatLocalDateTime(timestamp) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ulaanbaatar',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map(function(part) { return [part.type, part.value]; }));
  return values.year + '-' + values.month + '-' + values.day + ' ' + values.hour + ':' + values.minute;
}
function resolveRange(plan, today) {
  const from = isDate(plan.date_from) ? plan.date_from : today.slice(0, 7) + '-01';
  let to = isDate(plan.date_to) ? plan.date_to : today;

  // Current-month actual reports must never include future calendar days.
  if (to > today && to.slice(0, 7) === today.slice(0, 7)) {
    to = today;
  }
  if (from > to) throw new Error('Эхлэх огноо дуусах огнооноос хойш байна.');
  const days = (Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000;
  if (days > 366) throw new Error('Нэг тайлангаар 12 сараас урт хугацаа асуух боломжгүй.');
  return { from: from, to: to };
}
function makeAssistantContext(plan) {
  return {
    intent: plan.intent,
    block_code: plan.block_code || null,
    level_name: plan.level_name || null,
    equipment_query: plan.equipment_query || null,
    master_query: plan.master_query || null,
    production_type: plan.production_type || null,
    group_by: plan.group_by || 'production_type',
    sort_direction: plan.sort_direction || 'desc',
    status_scope: plan.status_scope || 'all',
    shift_scope: plan.shift_scope || null,
    metric_focus: plan.metric_focus || null,
    archive_sheet: plan.archive_sheet || SHEETS.HAULAGE,
    date_from: plan.range.from,
    date_to: plan.range.to
  };
}

function formatNumber(value, digits) {
  return new Intl.NumberFormat('mn-MN', { maximumFractionDigits: digits == null ? 2 : digits }).format(value);
}
function getBearer(req) {
  const match = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}
function getBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return {};
}
async function supabaseRequest(path, token) {
  const response = await fetch(SUPABASE_URL + '/rest/v1/' + path, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: 'Bearer ' + token,
      Accept: 'application/json',
      Range: '0-' + String(PAGE_SIZE - 1),
      'Range-Unit': 'items'
    },
    signal: AbortSignal.timeout(15000)
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch (_) { data = text; }
  }
  if (!response.ok) {
    const error = new Error(safeText(data && (data.message || data.hint || data.details), 300) || ('Supabase HTTP ' + response.status));
    error.status = response.status;
    throw error;
  }
  return { data: data, headers: response.headers };
}
async function supabaseRows(table, params, token, maxRows) {
  const rows = [];
  const limit = maxRows || MAX_ROWS;
  for (let start = 0; start < limit; start += PAGE_SIZE) {
    const query = new URLSearchParams(params);
    const response = await fetch(SUPABASE_URL + '/rest/v1/' + table + '?' + query.toString(), {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + token,
        Accept: 'application/json',
        Range: start + '-' + Math.min(start + PAGE_SIZE - 1, limit - 1),
        'Range-Unit': 'items'
      },
      signal: AbortSignal.timeout(15000)
    });
    const text = await response.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch (_) { data = text; }
    }
    if (!response.ok) {
      const error = new Error(safeText(data && (data.message || data.hint || data.details), 300) || ('Supabase HTTP ' + response.status));
      error.status = response.status;
      throw error;
    }
    if (!Array.isArray(data)) throw new Error('Өгөгдлийн хариу массив биш байна.');
    rows.push.apply(rows, data);
    const contentRange = response.headers.get('content-range') || '';
    const totalMatch = contentRange.match(/\/(\d+|\*)$/);
    const total = totalMatch && totalMatch[1] !== '*' ? Number(totalMatch[1]) : null;
    if (data.length < PAGE_SIZE || (total !== null && rows.length >= total)) {
      return { rows: rows, truncated: false };
    }
  }
  return { rows: rows, truncated: true };
}
async function loadEquipment(token) {
  const result = await supabaseRows('equipment', { select: 'id,name,display_name,equipment_type' }, token, 5000);
  return result.rows;
}
async function loadOperators(token) {
  const result = await supabaseRows('ets_operator_registry_v1', { select: 'id,employee_code,full_name,position_title,is_active', is_active: 'eq.true', order: 'full_name.asc' }, token, 1000);
  return result.rows;
}
function matchesOperatorName(value, fullName) {
  const rowName = normalizeName(value);
  const parts = normalizeName(fullName).split(' ').filter(function(part) { return part.length >= 4; });
  return !!rowName && parts.some(function(part) { return rowName.includes(part); });
}
function employeeLookupResult(operators, question) {
  const matches = findMentionedOperator(operators, question);
  if (!matches.length) return { kind: 'clarification', answer: 'Ажилтны нэрийг бүтнээр эсвэл овог/нэрээр нь тодруулна уу.' };
  if (matches.length > 1) return { kind: 'clarification', answer: 'Ижил төстэй хэд хэдэн ажилтан олдлоо: ' + matches.map(function(item) { return item.full_name; }).join(', ') + '. Аль хүнийг хэлж байна вэ?' };
  const person = matches[0];
  return { kind: 'employee_lookup', answer: person.full_name + ' — ETS code: ' + (person.employee_code || 'бүртгэлгүй') + (person.position_title ? ', албан тушаал: ' + person.position_title : '') + '.', employee: { full_name: person.full_name, employee_code: person.employee_code || null, position_title: person.position_title || null } };
}
function findEquipment(equipment, query) {
  const q = safeText(query, 80).toLocaleLowerCase();
  if (!q) return [];
  return equipment.filter(function(item) {
    return [item.name, item.display_name, item.equipment_type, String(item.id)]
      .some(function(value) { return String(value || '').toLocaleLowerCase().includes(q); });
  });
}
function equipmentLabel(item) { return item && (item.display_name || item.name) || 'Техник'; }
function isLoadingEquipmentItem(item) {
  return !!item && /pc\s*3000|pc\s*4000|(?:^|[^0-9])994(?:h)?(?:[^0-9]|$)|экскаватор|excavator|wa\s*-?\s*(470|900)|wheel\s*loader|ачигч|ковшит/i
    .test(String(item.name || '') + ' ' + String(item.equipment_type || ''));
}
function locationLabel(plan) { return [plan.block_code, plan.level_name].filter(Boolean).join(' · '); }
function groupRows(rows, keys) {
  const grouped = new Map();
  rows.forEach(function(row) {
    const name = keys.map(function(key) { return safeText(row[key] || 'Бүртгэлгүй', 100); }).join(' · ');
    const item = grouped.get(name) || { name: name, count: 0, amount: 0 };
    item.count += 1;
    item.amount += Number(row.amount) || 0;
    grouped.set(name, item);
  });
  return Array.from(grouped.values()).sort(function(a, b) { return b.amount - a.amount || b.count - a.count; });
}
function groupEquipmentByUnit(rows, direction) {
  const grouped = new Map();
  rows.forEach(function(row) {
    const equipmentName = safeText(row.equipment_name || 'Техник бүртгэлгүй', 100);
    const equipmentKey = row.equipment_id == null
      ? 'name:' + equipmentName.toLocaleLowerCase()
      : 'id:' + String(row.equipment_id);
    const measureType = safeText(row.measure_type || 'Нэгжгүй', 60);
    const key = equipmentKey + '\u0000' + measureType;
    const item = grouped.get(key) || {
      equipmentId: row.equipment_id == null ? null : String(row.equipment_id),
      equipment: equipmentName, measureType: measureType, count: 0, amount: 0
    };
    item.count += 1;
    item.amount += Number(row.amount) || 0;
    grouped.set(key, item);
  });

  const items = Array.from(grouped.values());
  const units = Array.from(new Set(items.map(function(item) { return item.measureType; })))
    .sort(function(a, b) { return a.localeCompare(b, 'mn'); });
  const result = [];
  units.forEach(function(unit) {
    const unitRows = items.filter(function(item) { return item.measureType === unit; });
    unitRows.sort(function(a, b) {
      const difference = direction === 'asc' ? a.amount - b.amount : b.amount - a.amount;
      return difference || a.equipment.localeCompare(b.equipment, 'mn');
    });
    unitRows.forEach(function(item, index) {
      result.push({
        'Эрэмбэ': index + 1,
        'Техник': item.equipment,
        'Хэмжих нэгж': item.measureType,
        'Бүртгэлийн мөр': item.count,
        'Нийт бүтээл': Number(item.amount.toFixed(3))
      });
    });
  });
  return result;
}
function noResult(title, answer, range) {
  return { kind: 'empty', title: title, answer: answer, range: range, metrics: [], rows: [], details: [] };
}

async function productionReport(plan, token, equipment) {
  const params = {
    select: 'id,equipment_id,equipment_name,operator_name,production_date,hour_slot,amount,measure_type,production_type,material_type,block_code,level_name',
    and: '(production_date.gte.' + plan.range.from + ',production_date.lte.' + plan.range.to + ')',
    order: 'production_date.asc,hour_slot.asc,id.asc'
  };
  if (plan.block_code) params.block_code = 'ilike.' + plan.block_code + '*';
  if (plan.level_name) params.level_name = 'eq.' + plan.level_name;
  if (plan.operator_query) {
    const operatorPart = normalizeName(plan.operator_query).split(' ').sort(function(a,b) { return b.length-a.length; })[0];
    params.operator_name = 'ilike.*' + operatorPart + '*';
  }
  if (plan.intent === 'drill_summary') params.measure_type = 'eq.тууш метр';
  if (plan.shift_scope) {
    const hours = plan.shift_scope === 'night'
      ? [19,20,21,22,23,0,1,2,3,4,5,6]
      : [7,8,9,10,11,12,13,14,15,16,17,18];
    params.hour_slot = 'in.(' + hours.join(',') + ')';
  }
  if (plan.production_type) params.production_type = 'eq.' + plan.production_type;

  let matched = [];
  if (plan.equipment_query) {
    matched = findEquipment(equipment, plan.equipment_query);
    if (!matched.length) return noResult('Техник олдсонгүй', '"' + plan.equipment_query + '" нэртэй техник бүртгэлээс олдсонгүй.', plan.range);
    const ids = matched.map(function(item) { return Number(item.id); }).filter(Number.isSafeInteger);
    if (matched.length === 1 && isLoadingEquipmentItem(matched[0])) {
      params.dump_equipment_id = 'in.(' + ids.join(',') + ')';
    } else {
      params.equipment_id = 'in.(' + ids.join(',') + ')';
    }
  }

  const archiveParams = {
    select: 'source_sheet,source_row,production_date,shift_name,equipment_name,equipment_id,operator_name,related_equipment_name,related_equipment_id,activity_type,material_type,block_code,raw_data,quality_flags',
    source_sheet: 'eq.' + plan.archive_sheet,
    and: '(production_date.gte.' + plan.range.from + ',production_date.lte.' + plan.range.to + ')',
    order: 'production_date.asc,source_row.asc'
  };
  if (plan.block_code) archiveParams.block_code = 'ilike.' + plan.block_code + '*';
  if (plan.operator_query) {
    const operatorPart = normalizeName(plan.operator_query).split(' ').sort(function(a,b) { return b.length-a.length; })[0];
    archiveParams.operator_name = 'ilike.*' + operatorPart + '*';
  }
  if (matched.length) {
    const ids = matched.map(function(item) { return Number(item.id); }).filter(Number.isSafeInteger);
    if (matched.length === 1 && isLoadingEquipmentItem(matched[0]) &&
        (plan.archive_sheet === SHEETS.HAULAGE || plan.archive_sheet === SHEETS.EXCAVATOR_HOURLY)) {
      archiveParams.related_equipment_id = 'in.(' + ids.join(',') + ')';
    } else {
      archiveParams.equipment_id = 'in.(' + ids.join(',') + ')';
    }
  }

  const results = await Promise.all([
    supabaseRows('production_logs', params, token, MAX_ROWS),
    supabaseRows('ets_daily_report_source_rows_v1', archiveParams, token, MAX_ROWS)
  ]);
  const result = results[0];
  const archiveResult = results[1];
  const archiveRows = archiveResult.rows.filter(function(row) {
    if (plan.operator_query && !matchesOperatorName(row.operator_name, plan.operator_query)) return false;
    if (!matchesBlockCode(row.block_code, plan.block_code)) return false;
    if (!matchesShiftScope(row.shift_name, plan.shift_scope)) return false;
    if (plan.level_name) {
      const location = safeText(row.raw_data && row.raw_data.location || '', 80).toLocaleUpperCase();
      if (!location.includes(String(plan.level_name).toLocaleUpperCase())) return false;
    }
    return true;
  });
  const archiveSummary = focusArchiveSummary(summarizeArchiveRows(archiveRows, plan.archive_sheet), plan.metric_focus);
  const equipmentNames = new Map((equipment || []).map(function(item) {
    return [String(item.id), equipmentLabel(item)];
  }));
  const rows = result.rows.filter(function(row) {
    if (plan.operator_query && !matchesOperatorName(row.operator_name, plan.operator_query)) return false;
    return matchesBlockCode(row.block_code, plan.block_code);
  }).map(function(row) {
    // The equipment registry is canonical: production_logs.equipment_name may
    // contain older aliases or inconsistent spelling for the same equipment_id.
    return Object.assign({}, row, {
      equipment_name: safeText(equipmentNames.get(String(row.equipment_id)) || row.equipment_name || 'Техник бүртгэлгүй', 100)
    });
  });
  const amount = rows.reduce(function(sum, row) { return sum + (Number(row.amount) || 0); }, 0);
  const unit = plan.intent === 'drill_summary' ? 'м' : (rows[0] && rows[0].measure_type || 'нэгж');
  const byType = groupRows(rows, ['production_type']);
  const byTypeUnit = groupRows(rows, ['production_type','measure_type']);
  const byMeasure = groupRows(rows, ['measure_type']);
  const byEquipment = groupRows(rows, ['equipment_name']);
  const byOperator = groupRows(rows, ['operator_name']);
  const byMaterial = groupRows(rows, ['material_type']);
  const place = locationLabel(plan);
  const rangeText = plan.range.from + ' – ' + plan.range.to;
  const shiftText = plan.shift_scope === 'night' ? 'шөнийн ээлжийн ' :
    (plan.shift_scope === 'day' ? 'өдрийн ээлжийн ' : '');
  const periodText = plan.shift_scope ? ' хугацааны ' + shiftText : ' хугацаанд ';
  const archiveAnswer = archiveSummary.rowCount
    ? ' Excel архивын «' + plan.archive_sheet + '» эх сурвалжид ' + archiveSummary.summaryText + ' байна. Энэ дүнг DATA цагийн бүртгэлтэй нэмж тооцоогүй.'
    : '';
  let answer;
  if (plan.intent === 'drill_summary') {
    answer = (place ? place + ' байршилд ' : '') + rangeText + periodText +
      formatNumber(amount, 2) + (plan.metric_focus === 'restoration'
        ? ' м сэргээсэн тууш метр бүртгэгдсэн байна.'
        : ' м өрөмдсөн тууш метр бүртгэгдсэн байна.');
  } else {
    const measureText = byMeasure.map(function(row) { return row.name + ': ' + formatNumber(row.amount, 2); }).join('; ');
    answer = (plan.operator_query ? plan.operator_query + ' операторын ' : '') + (place ? place + ' байршилд ' : '') + rangeText + periodText + rows.length + ' мөр бүтээлийн бүртгэл байна.' +
      (measureText ? ' Нэгжээр: ' + measureText + '.' : '');
  }
  let tableRows;
  if (plan.group_by === 'equipment') {
    tableRows = groupEquipmentByUnit(rows, plan.sort_direction);
    const unitSummaries = [];
    const units = Array.from(new Set(tableRows.map(function(row) { return row['Хэмжих нэгж']; })));
    units.forEach(function(unit) {
      const total = tableRows.filter(function(row) { return row['Хэмжих нэгж'] === unit; })
        .reduce(function(sum, row) { return sum + Number(row['Нийт бүтээл'] || 0); }, 0);
      unitSummaries.push(unit + ': ' + formatNumber(total, 2));
    });
    answer = (place ? place + ' байршилд ' : '') + rangeText + periodText + 'техник тус бүрийн бүтээлийг хэмжих нэгжээр салгаж ' +
      (plan.sort_direction === 'asc' ? 'багаас их рүү' : 'ихээс бага руу') + ' эрэмбэллээ. ' + unitSummaries.join('; ') +
      '. Өөр өөр хэмжих нэгжийг хооронд нь нэмээгүй.';
  } else {
    const groupedForTable = plan.group_by === 'operator'
      ? groupRows(rows, ['operator_name','measure_type'])
      : plan.group_by === 'material'
        ? groupRows(rows, ['material_type','measure_type'])
        : (plan.intent === 'drill_summary' ? byType : byTypeUnit);
    tableRows = groupedForTable.map(function(row) {
      return {
        'Бүтээлийн төрөл / нэгж': row.name,
        'Мөрийн тоо': row.count,
        'Нийт хэмжээ': Number(row.amount.toFixed(3))
      };
    });
  }
  answer += archiveAnswer;
  // Excel archive breakdown is returned separately; do not duplicate it in DATA rows.
  const liveDetails = rows.slice(0, 5000).map(function(row) {
    return {
      'Эх сурвалж': 'DATA · production_logs',
      'Огноо': row.production_date || '',
      'Цаг': row.hour_slot == null ? '' : row.hour_slot,
      'Техник': row.equipment_name || '',
      'Оператор': row.operator_name || '',
      'BL': row.block_code || '',
      'Түвшин': row.level_name || '',
      'Бүтээлийн төрөл': row.production_type || '',
      'Хэмжих нэгж': row.measure_type || '',
      'Материал': row.material_type || '',
      'Хэмжээ': Number(row.amount) || 0
    };
  });
  const details = archiveSummary.details.slice(0, 5000).concat(liveDetails).slice(0, 5000);
  const metrics = plan.intent === 'drill_summary' ? [
    { label: plan.metric_focus === 'restoration' ? 'DATA · Сэргээсэн метр' : 'DATA · Тууш метр', value: Number(amount.toFixed(3)), unit: 'м' },
    { label: 'DATA · Бүртгэлийн мөр', value: rows.length, unit: 'мөр' },
    { label: 'DATA · Техник', value: new Set(rows.map(function(row) { return row.equipment_id; })).size, unit: 'техник' }
  ] : [
    { label: 'DATA · Бүртгэлийн мөр', value: rows.length, unit: 'мөр' },
    { label: 'DATA · Техник', value: new Set(rows.map(function(row) { return row.equipment_id; })).size, unit: 'техник' },
    { label: 'DATA · Хэмжих нэгж', value: byMeasure.length, unit: 'төрөл' }
  ];
  metrics.push.apply(metrics, archiveSummary.metrics);
  return {
    kind: plan.intent,
    title: plan.metric_focus === 'restoration' ? 'Сэргээлтийн тайлан' : (plan.intent === 'drill_summary' ? 'Өрмийн тууш метрийн тайлан' : 'Бүтээлийн нэгтгэл'),
    answer: answer,
    range: plan.range,
    shift_scope: plan.shift_scope || 'all',
    location: place || 'Бүх байршил',
    metrics: metrics,
    archive: {
      source_sheet: archiveSummary.sourceSheet,
      row_count: archiveSummary.rowCount,
      summary: archiveSummary.summaryText,
      rows: archiveSummary.rows,
      details_count: archiveSummary.details.length
    },
    rows: tableRows,
    details: details,
    breakdowns: { productionType: byType, equipment: byEquipment.slice(0, 25), operator: byOperator.slice(0, 25), material: byMaterial.slice(0, 25) },
    truncated: result.truncated || archiveResult.truncated || rows.length + archiveSummary.details.length > 5000,
    source: 'DATA production_logs + Excel archive (source totals kept separate)'
  };
}
async function masterProductionReport(plan, token, question) {
  let masterName = plan.master_query || null;
  let candidateResult = null;
  if (!masterName) {
    candidateResult = await supabaseRows('ets_daily_report_source_rows_v1', {
      select: 'shift_master',
      shift_master: 'not.is.null',
      and: '(production_date.gte.' + plan.range.from + ',production_date.lte.' + plan.range.to + ')',
      order: 'shift_master.asc'
    }, token, MAX_ROWS);
    const names = Array.from(new Set(candidateResult.rows
      .map(function(row) { return safeText(row.shift_master, 160); })
      .filter(Boolean)));
    const match = matchMasterName(question, names);
    if (!match.name) {
      const answer = match.matches.length
        ? 'Нэрийг тодруулна уу. "' + match.matches.join('", "') + '" гэсэн хэд хэдэн мастер таарч байна. Овог, нэрийн эхний үсгийг бүтнээр бичээрэй.'
        : (names.length
          ? 'Энэ хугацаанд дараах мастерын нэрс бүртгэлтэй байна: ' + names.join(', ') + '. Аль мастерын бүтээлийг харах вэ?'
          : 'Сонгосон хугацаанд мастерын нэртэй бүтээлийн архив олдсонгүй.');
      return { kind: 'clarification', answer: answer, report: null, assistant_context: null };
    }
    masterName = match.name;
  }

  const select = 'source_sheet,source_row,production_date,shift_name,shift_master,equipment_name,equipment_id,operator_name,related_equipment_name,related_equipment_id,activity_type,material_type,block_code,raw_data,quality_flags';
  const common = {
    select: select,
    shift_master: 'eq.' + masterName,
    and: '(production_date.gte.' + plan.range.from + ',production_date.lte.' + plan.range.to + ')',
    order: 'production_date.asc,source_row.asc'
  };
  const haulageParams = Object.assign({}, common, { source_sheet: 'eq.' + SHEETS.HAULAGE });
  const drillParams = Object.assign({}, common, { source_sheet: 'eq.' + SHEETS.DRILL_HOURLY });
  if (plan.block_code) {
    haulageParams.block_code = 'ilike.' + plan.block_code + '*';
    drillParams.block_code = 'ilike.' + plan.block_code + '*';
  }

  const results = await Promise.all([
    supabaseRows('ets_daily_report_source_rows_v1', haulageParams, token, MAX_ROWS),
    supabaseRows('ets_daily_report_source_rows_v1', drillParams, token, MAX_ROWS)
  ]);
  function filterRows(rows) {
    return rows.filter(function(row) {
      if (!matchesBlockCode(row.block_code, plan.block_code)) return false;
      if (!matchesShiftScope(row.shift_name, plan.shift_scope)) return false;
      if (plan.level_name) {
        const location = safeText(row.raw_data && row.raw_data.location || '', 80).toLocaleUpperCase();
        if (!location.includes(String(plan.level_name).toLocaleUpperCase())) return false;
      }
      return true;
    });
  }
  const haulageRows = filterRows(results[0].rows);
  const drillRows = filterRows(results[1].rows);
  if (!haulageRows.length && !drillRows.length) {
    return Object.assign(noResult(
      'Мастерын бүтээл олдсонгүй',
      masterName + ' мастерын ' + plan.range.from + ' – ' + plan.range.to +
        ' хугацаанд бүтээлийн мөр олдсонгүй.',
      plan.range
    ), { assistant_context: Object.assign({}, makeAssistantContext(plan), { master_query: masterName }) });
  }

  plan.master_query = masterName;
  const summary = summarizeMasterProduction(haulageRows, drillRows);
  const haulageSummary = summarizeArchiveRows(haulageRows, SHEETS.HAULAGE);
  const drillSummary = summarizeArchiveRows(drillRows, SHEETS.DRILL_HOURLY);
  const details = haulageSummary.details.map(function(row) {
    return Object.assign({ 'Уулын мастер': masterName }, row);
  }).concat(drillSummary.details.map(function(row) {
    return Object.assign({ 'Уулын мастер': masterName }, row);
  })).slice(0, 5000);
  const rangeText = plan.range.from + ' – ' + plan.range.to;
  const metrics = [
    { label: 'Уулын мастер · Бүртгэлийн мөр', value: summary.haulageRowCount, unit: 'мөр' },
    { label: 'Уулын мастер · Техник', value: summary.equipmentCount, unit: 'техник' },
    { label: 'Уулын бүтээл · Рейс', value: summary.trips, unit: 'рейс' },
    { label: 'Уулын бүтээл · Хүдэр', value: summary.tonnes, unit: 'тн' },
    { label: 'Уулын бүтээл · Эзлэхүүн', value: summary.volume, unit: 'м³' },
    { label: 'Өрмийн бүртгэл · Мөр', value: summary.drillRowCount, unit: 'мөр' },
    { label: 'Өрмийн бүтээл · Өрөмдсөн', value: summary.drilledMeters, unit: 'м' },
    { label: 'Өрмийн бүтээл · Сэргээсэн', value: summary.restoredMeters, unit: 'м' },
    { label: 'Өрөмдсөн цооног', value: summary.drilledHoles, unit: 'ш' },
    { label: 'Сэргээсэн цооног', value: summary.restoredHoles, unit: 'ш' }
  ];
  const answer = masterName + ' уулын мастер ' + rangeText + ' хугацаанд ' +
    summary.haulageRowCount + ' уулын бүтээлийн мөр, ' + summary.drillRowCount +
    ' өрмийн цагийн мөрт хариуцагчаар бүртгэгдсэн байна. ' +
    'Уулын бүтээл: ' + formatNumber(summary.trips, 0) + ' рейс, ' +
    formatNumber(summary.tonnes, 2) + ' тн хүдэр, ' +
    formatNumber(summary.volume, 2) + ' м³. ' +
    'Өрөмдлөг: ' + formatNumber(summary.drilledMeters, 2) + ' м өрөмдсөн, ' +
    formatNumber(summary.restoredMeters, 2) + ' м сэргээсэн байна. ' +
    'Цагийн экскаваторын sheet-ийг уулын бүтээлийн өдөр тутмын sheet-тэй давхар тоолохоос сэргийлж нийлбэрт оруулаагүй. DATA-ийн live цагийн бүртгэлийг Excel архивтай нийлүүлээгүй.';

  return {
    kind: 'master_production',
    title: masterName + ' мастерын бүтээлийн тайлан',
    answer: answer,
    range: plan.range,
    shift_scope: plan.shift_scope || 'all',
    location: locationLabel(plan) || 'Бүх байршил',
    metrics: metrics,
    archive: {
      source_sheet: SHEETS.HAULAGE + ' + ' + SHEETS.DRILL_HOURLY,
      row_count: haulageRows.length + drillRows.length,
      summary: haulageSummary.summaryText + '; ' + drillSummary.summaryText,
      rows: summary.rows,
      details_count: haulageSummary.details.length + drillSummary.details.length
    },
    rows: summary.rows,
    details: details,
    breakdowns: {
      equipment: summary.rows,
      haulage: haulageSummary.rows,
      drilling: drillSummary.rows
    },
    truncated: results[0].truncated || results[1].truncated || details.length >= 5000,
    source: 'Excel archive · master-filtered production (daily haulage + hourly drilling; no live DATA merge)'
  };
}

async function equipmentStatusReport(plan, token, equipment) {
  let matched = plan.equipment_query ? findEquipment(equipment, plan.equipment_query) : equipment;
  if (plan.equipment_query && !matched.length) return noResult('Техник олдсонгүй', '"' + plan.equipment_query + '" нэртэй техник олдсонгүй.', null);
  const params = {
    select: 'id,equipment_id,status,start_time,end_time,operator_name,smu,km,comment',
    end_time: 'is.null',
    order: 'start_time.desc,id.desc'
  };
  const ids = matched.map(function(item) { return Number(item.id); }).filter(Number.isSafeInteger);
  if (ids.length && ids.length < equipment.length) params.equipment_id = 'in.(' + ids.join(',') + ')';
  const events = (await supabaseRows('equipment_events', params, token, 5000)).rows;
  const latest = new Map();
  events.forEach(function(event) {
    const id = String(event.equipment_id);
    if (!latest.has(id)) latest.set(id, event);
  });
  const rows = matched.map(function(item) {
    const event = latest.get(String(item.id));
    if (!event) return null;
    return {
      _sortTime: event.start_time || '',
      'Техник': equipmentLabel(item), 'Төлөв': event.status || '',
      'Эхэлсэн цаг (УБ)': event.start_time && Number.isFinite(Date.parse(event.start_time))
        ? formatLocalDateTime(Date.parse(event.start_time))
        : '',
      'Оператор': event.operator_name || '',
      'SMU': event.smu == null ? '' : event.smu, 'KM': event.km == null ? '' : event.km,
      'Тайлбар': event.comment || ''
    };
  }).filter(Boolean).sort(function(a, b) {
    return (Date.parse(b._sortTime) || 0) - (Date.parse(a._sortTime) || 0);
  }).map(function(row) {
    const result = Object.assign({}, row);
    delete result._sortTime;
    return result;
  });
  return {
    kind: 'equipment_status', title: 'Техникийн одоогийн төлөв',
    answer: plan.equipment_query
      ? equipmentLabel(matched[0]) + '-ийн нээлттэй төлөв ' + (rows.length ? 'олдлоо.' : 'олдсонгүй.')
      : 'Одоогоор ' + rows.length + ' техникийн нээлттэй төлөв байна.',
    metrics: [{ label: 'Нээлттэй төлөв', value: rows.length, unit: 'техник' }],
    rows: rows, details: rows, source: 'equipment_events'
  };
}
async function equipmentTimeReport(plan, token, equipment) {
  let matched = plan.equipment_query ? findEquipment(equipment, plan.equipment_query) : equipment;
  if (plan.equipment_query && !matched.length) return noResult('Техник олдсонгүй', '"' + plan.equipment_query + '" нэртэй техник олдсонгүй.', plan.range);
  const from = dateStart(plan.range.from);
  const to = dateEnd(plan.range.to);
  let assignments = [];
  if (plan.block_code || plan.level_name) {
    const filters = {
      select: 'equipment_id,block_code,level_name,started_at,ended_at',
      started_at: 'lt.' + to,
      or: '(ended_at.is.null,ended_at.gt.' + from + ')',
      order: 'started_at.asc'
    };
    if (plan.block_code) filters.block_code = 'eq.' + plan.block_code;
    if (plan.level_name) filters.level_name = 'eq.' + plan.level_name;
    assignments = (await supabaseRows('equipment_block_assignments', filters, token, MAX_ROWS)).rows;
    if (!assignments.length) return noResult('Байршлын түүх олдсонгүй', locationLabel(plan) + ' байршилд энэ хугацаанд хүчинтэй блокийн түүх олдсонгүй.', plan.range);
    const allowed = new Set(assignments.map(function(row) { return String(row.equipment_id); }));
    matched = matched.filter(function(item) { return allowed.has(String(item.id)); });
  }
  const ids = matched.map(function(item) { return Number(item.id); }).filter(Number.isSafeInteger);
  if (!ids.length) return noResult('Тохирох техник олдсонгүй', 'Сонгосон нөхцөлөөр тохирох техник олдсонгүй.', plan.range);

  const eventParams = {
    select: 'id,equipment_id,status,start_time,end_time,operator_name',
    equipment_id: 'in.(' + ids.join(',') + ')',
    start_time: 'lt.' + to,
    or: '(end_time.is.null,end_time.gt.' + from + ')',
    order: 'start_time.asc'
  };
  const eventResult = await supabaseRows('equipment_events', eventParams, token, MAX_ROWS);
  const events = eventResult.rows;
  const fromMs = Date.parse(from), toMs = Date.parse(to), now = Date.now();
  const equipmentById = new Map(matched.map(function(item) { return [String(item.id), equipmentLabel(item)]; }));
  const buckets = new Map();
  const detailRows = [];
  let detailCount = 0;
  let totalMilliseconds = 0;

  events.forEach(function(event) {
    const eventStart = Date.parse(event.start_time);
    const recordedEnd = event.end_time ? Date.parse(event.end_time) : now;
    if (!Number.isFinite(eventStart) || !Number.isFinite(recordedEnd)) return;
    // Actual-to-date reports must not count future time, even if a malformed
    // or future end_time exists in an otherwise valid source event.
    const eventEnd = Math.min(recordedEnd, now, toMs);
    if (eventEnd <= eventStart) return;

    const slices = (plan.block_code || plan.level_name)
      ? assignments.filter(function(row) { return String(row.equipment_id) === String(event.equipment_id); })
      : [null];
    slices.forEach(function(assignment) {
      const locationStart = assignment ? Date.parse(assignment.started_at) : -Infinity;
      const locationEnd = assignment
        ? (assignment.ended_at ? Date.parse(assignment.ended_at) : Infinity)
        : Infinity;
      const start = Math.max(eventStart, fromMs, locationStart);
      const end = Math.min(eventEnd, toMs, locationEnd);
      if (!(end > start)) return;

      const status = event.status || 'Төлөвгүй';
      const repairCategory = repairStoppageCategory(status);
      if (plan.status_scope === 'repair_stoppage' && !repairCategory) return;

      const operator = event.operator_name || 'Операторгүй';
      const equipmentName = equipmentById.get(String(event.equipment_id)) || ('Техник #' + event.equipment_id);
      const key = String(event.equipment_id) + '|' + status + '|' + operator;
      const duration = end - start;
      const bucket = buckets.get(key) || {
        equipment: equipmentName,
        status: status,
        operator: operator,
        category: repairCategory || 'Бусад төлөв',
        milliseconds: 0,
        count: 0
      };
      bucket.milliseconds += duration;
      bucket.count += 1;
      totalMilliseconds += duration;
      buckets.set(key, bucket);

      if (plan.status_scope === 'repair_stoppage') {
        detailCount += 1;
      }
      if (plan.status_scope === 'repair_stoppage' && detailRows.length < 5001) {
        detailRows.push({
          'Техник': equipmentName,
          'Ангилал': repairCategory,
          'Төлөв': status,
          'Оператор': operator,
          'Бодит эхэлсэн цаг (УБ)': formatLocalDateTime(eventStart),
          'Бодит дууссан цаг (УБ)': event.end_time
            ? formatLocalDateTime(Date.parse(event.end_time))
            : 'Одоогоор нээлттэй',
          'Тайлангийн өдөрт ногдох цаг': Number((duration / 3600000).toFixed(3))
        });
      }
    });
  });

  const rows = Array.from(buckets.values())
    .sort(function(a,b) { return b.milliseconds - a.milliseconds; })
    .map(function(row) {
      return {
        'Техник': row.equipment,
        'Ангилал': row.category,
        'Төлөв': row.status,
        'Оператор': row.operator,
        'Нийт цаг': Number((row.milliseconds / 3600000).toFixed(2)),
        'Хугацааны мөр': row.count
      };
    });
  const hours = totalMilliseconds / 3600000;
  const isRepair = plan.status_scope === 'repair_stoppage';
  if (isRepair && !rows.length) {
    return noResult('Засварын зогсолт олдсонгүй',
      (plan.equipment_query || 'Сонгосон техник') + ' дээр сонгосон хугацаанд засварын зогсолтын бүртгэл олдсонгүй.', plan.range);
  }

  detailRows.sort(function(a,b) {
    return String(a['Эхэлсэн']).localeCompare(String(b['Эхэлсэн']));
  });
  return {
    kind: isRepair ? 'repair_stoppage' : 'equipment_time',
    title: isRepair ? 'Засварын зогсолтын тайлан' : 'Техникийн төлөвийн хугацааны нэгтгэл',
    answer: (locationLabel(plan) ? locationLabel(plan) + ' байршилд ' : '') + (plan.equipment_query || 'Сонгосон техник') + ' ' +
      plan.range.from + ' – ' + plan.range.to + ' хугацаанд ' +
      (isRepair ? 'засварын зогсолтоор ' : 'нийт төлөвөөр ') + formatNumber(hours, 2) + ' цаг бүртгэгдсэн байна.' +
      (isRepair ? ' Төлөвлөгөөт засвар, эвдрэл гэмтэл/засвар, сэлбэг хангамжийн ангиллыг хамруулсан.' : ''),
    range: plan.range,
    metrics: [
      { label: isRepair ? 'Засварын зогсолт' : 'Нийт хугацаа', value: Number(hours.toFixed(2)), unit: 'цаг' },
      { label: 'Төлөвийн мөр', value: isRepair ? detailCount : rows.length, unit: 'мөр' }
    ],
    rows: rows,
    details: isRepair ? detailRows.slice(0, 5000) : rows,
    truncated: eventResult.truncated || (isRepair && detailCount > 5000),
    source: 'equipment_events + equipment_block_assignments'
  };
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^$()|[\]\\]/g, '\\$&');
}
function redactForFreeModel(question, equipment) {
  let text = safeText(question, 600);
  const masks = Object.create(null);
  let sequence = 0;
  function mask(value, prefix) {
    const marker = prefix + (++sequence);
    masks[marker] = value;
    return marker;
  }
  const labels = [];
  (equipment || []).forEach(function(item) {
    [item.name, item.display_name].forEach(function(value) {
      const label = safeText(value, 80);
      if (label.length >= 3 && !labels.includes(label)) labels.push(label);
    });
  });
  labels.sort(function(a, b) { return b.length - a.length; }).forEach(function(label) {
    const pattern = new RegExp('(^|[^\\p{L}\\p{N}])' + escapeRegExp(label) + '(?=$|[^\\p{L}\\p{N}])', 'giu');
    text = text.replace(pattern, function(full, prefix) {
      return prefix + mask(full.slice(prefix.length), 'EQUIPX');
    });
  });
  text = text.replace(/\b(?:CAT\s*\d{1,3}[A-Z]?\s*-?\s*\d{1,3}|PC\s*-?\s*\d{3,5}|DR\s*-?\s*\d{2,5}(?:-\d{1,3})?|WA\s*-?\s*\d{2,4}|D\s*-?\s*\d{1,3}(?:-\d{1,3})?|830\s*-?\s*\d{2,4}|410\s*-?\s*\d{1,3}|39\s*-?\s*\d{1,3}|K\s*-?\s*\d{2,4}[A-Z]?)(?=\b)/giu, function(value) {
    return mask(value, 'EQUIPX');
  });
  text = text.replace(/\bBL\s*-?\s*[A-Z0-9]+(?:-[A-Z0-9]+)?\b/giu, function(value) {
    return mask(value, 'BLXX');
  });
  text = text.replace(/(\bBLXX\d+\s+)(\d{2,4})\b/giu, function(full, prefix, value) {
    return prefix + mask(value, 'LEVELX');
  });
  text = text.replace(/(^|[^\p{L}\p{N}])(түвшин(?:ий|д)?\s+)(\d{2,4})(?=$|[^\p{L}\p{N}])/giu, function(full, prefix, label, value) {
    return prefix + label + mask(value, 'LEVELX');
  });
  text = text.replace(/(^|[^\p{L}\p{N}])(\d{2,4})(\s*түвшин(?:ий|д)?)(?=$|[^\p{L}\p{N}])/giu, function(full, prefix, value, suffix) {
    return prefix + mask(value, 'LEVELX') + suffix;
  });
  text = text.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/giu, function(value) {
    return mask(value, 'EMAILX');
  });
  text = text.replace(/\b\+?\d[\d ()-]{7,}\d\b/g, function(value) {
    return mask(value, 'PHONEX');
  });
  text = text.replace(/(^|[^\p{L}\p{N}])([Оо]ператор|[Жж]олооч|[Мм]еханик|[Аа]жилтан|[Аа]жилтны|[Мм]астер)\s+((?:[А-ЯЁӨҮ]\.)?[А-ЯЁӨҮ][а-яёөү]+(?:\s+(?:[А-ЯЁӨҮ]\.)?[А-ЯЁӨҮ][а-яёөү]+){0,2})(?=$|[^\p{L}\p{N}])/gu, function(full, prefix, role, name) {
    return prefix + role + ' ' + mask(name, 'PERSONX');
  });
  return { text: text, masks: masks };
}
function restoreMaskedValue(value, masks) {
  const clean = safeText(value, 100);
  if (!clean) return null;
  const key = Object.keys(masks || {}).find(function(marker) {
    return marker.toUpperCase() === clean.toUpperCase();
  });
  return key ? masks[key] : clean;
}
function restoreMaskedText(value, masks) {
  let text = safeText(value, 300);
  Object.keys(masks || {}).forEach(function(marker) {
    text = text.replace(new RegExp(escapeRegExp(marker), 'gi'), masks[marker]);
  });
  return text;
}

async function loadVerifiedLearningExamples(token) {
  try {
    const params = new URLSearchParams({
      select: 'user_query,final_corrected_filter',
      is_verified: 'eq.true',
      order: 'usage_count.desc,created_at.desc',
      limit: '10'
    });
    const response = await fetch(SUPABASE_URL + '/rest/v1/ai_learning_logs?' + params.toString(), {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + token,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(2500)
    });
    // Learning is optional: a missing table or temporary DB issue must not
    // interrupt the existing classifier or report workflow.
    if (!response.ok) return [];
    const rows = await response.json();
    return Array.isArray(rows) ? rows.slice(0, 10) : [];
  } catch (_) {
    return [];
  }
}

async function parseUniversalIntent(question, providerConfig, today, context, learningExamples, conversationHistory) {
  const content = await requestStructuredCompletion({
    config: providerConfig,
    messages: buildUniversalIntentMessages(question, today, context, learningExamples, conversationHistory),
    schema: buildUniversalIntentSchema()
  });
  let parsed;
  try { parsed = JSON.parse(content); }
  catch (_) { throw new Error('PANDA-ийн ангиллын JSON хариуг уншиж чадсангүй.'); }
  return normalizeUniversalIntent(parsed);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Зөвхөн POST хүсэлт зөвшөөрнө.' });
  }
  try {
    const origin = req.headers.origin;
    if (origin && origin !== 'https://' + String(req.headers.host || '')) {
      return send(res, 403, { error: 'Гаднын эх үүсвэрээс хүсэлт зөвшөөрөхгүй.' });
    }
    const token = getBearer(req);
    if (!token) return send(res, 401, { error: 'DATA-д нэвтэрсний дараа ашиглана уу.' });
    const body = getBody(req);
    const question = safeText(body.question, 600);
    if (!question) return send(res, 400, { error: 'Асуултаа бичнэ үү.' });

    const userResponse = await fetch(SUPABASE_URL + '/auth/v1/user', {
      headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(10000)
    });
    if (!userResponse.ok) return send(res, 401, { error: 'Нэвтрэлтийн хугацаа дууссан байна. DATA-д дахин нэвтэрнэ үү.' });
    const user = await userResponse.json();
    const role = String(user && user.app_metadata && user.app_metadata.role || '').toLowerCase();
    if (!user || !user.id || !ROLES.has(role)) return send(res, 403, { error: 'Энэ хэрэглэгч AI туслах ашиглах эрхгүй байна.' });

    const now = Date.now();
    const recent = (RATE_LIMIT.get(user.id) || []).filter(function(stamp) { return now - stamp < 60000; });
    if (recent.length >= 3) return send(res, 429, { error: 'Нэг минутанд 3 хүртэл асуулт илгээх боломжтой.' });
    recent.push(now);
    RATE_LIMIT.set(user.id, recent);

    const today = localDate(new Date());
    if (isContextResetQuestion(question)) {
      return send(res, 200, {
        ok: true,
        kind: 'context_reset',
        answer: 'Өмнөх тайлангийн шүүлтийг цэвэрлэлээ. Шинэ асуултаа бичээрэй.',
        report: null,
        assistant_context: null
      });
    }

    // Answer curated mining-method and recordkeeping questions locally.
    // These answers carry their source links and never use live production data.
    const knowledge = answerMiningKnowledgeQuestion(question);
    if (knowledge) {
      return send(res, 200, {
        ok: true,
        kind: 'knowledge',
        answer: knowledge.answer,
        report: null,
        assistant_context: null,
        sources: knowledge.sources,
        knowledge_version: knowledge.knowledge_version
      });
    }

    const equipment = await loadEquipment(token);
    const operators = await loadOperators(token);
    if (isEmployeeLookupQuestion(question)) {
      const lookup = employeeLookupResult(operators, question);
      return send(res, 200, { ok: true, kind: lookup.kind, answer: lookup.answer, employee: lookup.employee || null, report: null, assistant_context: null });
    }
    const mentionedOperators = findMentionedOperator(operators, question);
    const operatorProductionQuestion = isOperatorProductionQuestion(question) && mentionedOperators.length > 0;
    const redacted = redactForFreeModel(question, equipment);

    // Resolve high-confidence Mongolian report questions locally first.
    // This reduces provider usage and keeps common reports available during
    // temporary model outages or free-tier throttling.
    const directMasterIntent = buildMasterProductionPlan(question, today);
    const directQuestionIntent = directMasterIntent ? null : buildDeterministicQuestionPlan(question, today);
    // A named-operator production request is a complete subject selection.
    // Resolve it before follow-up reuse so an older equipment/block filter
    // cannot hide the operator the user explicitly asked for.
    const directOperatorIntent = !directMasterIntent && !directQuestionIntent &&
      operatorProductionQuestion && mentionedOperators.length === 1 ? {
        intent: 'production_summary', operator_query: mentionedOperators[0].full_name,
        block_code: null, level_name: null, equipment_query: null, date_from: null, date_to: null,
        production_type: null, group_by: 'production_type', sort_direction: 'desc',
        status_scope: 'all', shift_scope: null, metric_focus: null, clarifying_question: null,
        archive_sheet: SHEETS.HAULAGE
      } : null;
    // A complete standalone report or named-operator request starts a fresh plan.
    // Reuse prior filters only for a genuine partial follow-up.
    const followUpIntent = directMasterIntent || directQuestionIntent || directOperatorIntent
      ? null
      : buildFollowUpPlan(question, body.context, equipment, today);
    const deterministicIntent = directMasterIntent || directQuestionIntent || directOperatorIntent || followUpIntent;
    let intent = deterministicIntent;
    let toolCallingEligible = false;
    if (!intent) {
      if (process.env.DATA_AI_ENABLED !== 'true' && process.env.DATA_AI_FREE_MODEL_ENABLED !== 'true') {
        return send(res, 503, {
          error: 'Энэ асуултыг тайлбарлах AI model одоогоор идэвхгүй байна. Дүрмээр шууд тайлагнах боломжтой асуултаа илүү тодорхой бичнэ үү.'
        });
      }
      const providerConfig = getAiProviderConfig(process.env);
      if (!providerConfig.apiKey) {
        return send(res, 503, {
          error: 'AI API key тохируулаагүй байна. Vercel Environment Variables тохиргоог шалгана уу.'
        });
      }
      const validatedContext = normalizeAssistantContext(body.context, equipment, today);
      const learningExamples = await loadVerifiedLearningExamples(token);
      const conversationHistory = normalizeConversationHistory(body.conversation_history);
      const universalIntent = await parseUniversalIntent(redacted.text, providerConfig, today, validatedContext, learningExamples, conversationHistory);
      if (!universalIntent) return send(res, 502, { error: 'PANDA асуултын төрлийг найдвартай ангилж чадсангүй. Асуултаа арай тодорхой бичнэ үү.' });
      if (universalIntent.mode === 'system_knowledge') {
        const matches = searchSystemCatalog(question, 3);
        if (!matches.length) {
          return send(res, 200, {
            ok: true,
            kind: 'unsupported',
            answer: 'Энэ системийн талаар каталогт баталгаажсан мэдээлэл олдсонгүй. Яг ямар модуль, API эсвэл хүснэгтийн талаар асууж байгаагаа тодруулна уу.',
            report: null,
            assistant_context: null
          });
        }
        const answer = matches.map(function(item) {
          return item.title + ' (' + item.file + '): ' + item.summary;
        }).join('\\n\\n');
        return send(res, 200, {
          ok: true,
          kind: 'knowledge',
          answer: answer,
          report: null,
          assistant_context: null,
          sources: matches.map(function(item) { return item.file; }),
          knowledge_version: 'system-catalog-v1'
        });
      }
      if (universalIntent.mode === 'mining_knowledge') {
        // Never treat free-form model text as a sourced mining-method answer.
        // Reuse the curated local knowledge base and its traceable references.
        const directKnowledge = answerMiningKnowledgeQuestion(question);
        const priorUserTurns = conversationHistory.filter(function(item) { return item.role === 'user'; });
        const previousQuestion = priorUserTurns.length ? priorUserTurns[priorUserTurns.length - 1].content : '';
        const knowledge = directKnowledge || (previousQuestion
          ? answerMiningKnowledgeQuestion(previousQuestion + ' ' + question)
          : null);
        if (!knowledge) {
          return send(res, 200, {
            ok: true,
            kind: 'unsupported',
            answer: 'Энэ уурхайн сэдвээр баталгаажсан тайлбарын эх сурвалж одоогоор олдсонгүй. Асуултаа арай тодорхой болгож өгнө үү.',
            report: null,
            assistant_context: null
          });
        }
        return send(res, 200, {
          ok: true,
          kind: 'knowledge',
          answer: knowledge.answer,
          report: null,
          assistant_context: null,
          sources: knowledge.sources,
          knowledge_version: knowledge.knowledge_version
        });
      }
      if (universalIntent.mode === 'conversation') {
        return send(res, 200, {
          ok: true,
          kind: 'conversation',
          answer: universalIntent.response_text || 'Таны асуултыг ойлголоо. Юуг тодруулах вэ?',
          report: null,
          assistant_context: null
        });
      }
      if (universalIntent.mode === 'clarification') {
        return send(res, 200, { ok: true, kind: 'clarification', answer: universalIntent.clarifying_question || universalIntent.response_text || 'Ямар мэдээллийг тодруулах вэ?', report: null });
      }
      if (universalIntent.mode === 'action_request') {
        return send(res, 200, {
          ok: true, kind: 'action_request',
          answer: universalIntent.response_text || 'Энэ хүсэлт системийн мэдээлэл өөрчлөх үйлдэл байна. Одоогоор PANDA өөрөө бүртгэл өөрчлөхгүй; эрх болон баталгаажуулалт шаардлагатай.',
          report: null
        });
      }
      if (universalIntent.mode === 'unsupported_data') {
        return send(res, 200, {
          ok: true, kind: 'unsupported',
          answer: universalIntent.response_text || 'Энэ төрлийн тайлангийн өгөгдлийн эх сурвалж одоогоор холбогдоогүй байна.',
          report: null, assistant_context: null
        });
      }
      toolCallingEligible = process.env.DATA_AI_TOOL_CALLING_ENABLED === 'true' && universalIntent.mode === 'data_report';
      const parsedIntent = toLegacyParsedIntent(universalIntent);
      if (!parsedIntent) return send(res, 200, { ok: true, kind: 'unsupported', answer: 'Энэ төрлийн тайлан одоогоор холбогдоогүй байна.', report: null, assistant_context: null });
      intent = buildQuestionPlan(question, parsedIntent, today);
    }
    if (operatorProductionQuestion && mentionedOperators.length === 1) {
      intent.intent = 'production_summary'; intent.operator_query = mentionedOperators[0].full_name; intent.clarifying_question = null;
    } else if (isOperatorGroupingQuestion(question)) {
      intent.intent = 'production_summary'; intent.group_by = 'operator'; intent.operator_query = null; intent.clarifying_question = null;
    } else if (operatorProductionQuestion && mentionedOperators.length > 1) {
      return send(res, 200, { ok: true, kind: 'clarification', answer: 'Хэд хэдэн операторын нэр илэрлээ. Нэг операторын нэрээр асуух эсвэл “оператор тус бүрээр” гэж тодруулна уу.', report: null, assistant_context: null });
    }
    const mentionedEquipment = intent.intent === 'master_production' ? [] : findMentionedEquipment(equipment, question);
    if (mentionedEquipment.length > 1) {
      return send(res, 200, {
        ok: true,
        kind: 'clarification',
        answer: 'Нэг асуултад хэд хэдэн техник нэрлэгдсэн байна. Нэг техник сонгох эсвэл “техник тус бүрээр” гэж нийтээр нь асуугаарай.',
        report: null
      });
    }
    if (mentionedEquipment.length === 1) {
      intent.equipment_query = equipmentLabel(mentionedEquipment[0]);
    }
    if (intent.clarifying_question) return send(res, 200, { ok: true, kind: 'clarification', answer: restoreMaskedText(intent.clarifying_question, redacted.masks), report: null });
    if (intent.intent === 'unsupported') {
      return send(res, 200, { ok: true, kind: 'unsupported', answer: 'Эхний хувилбарт өрмийн тууш метр, үйлдвэрлэлийн бүтээл, техникийн одоогийн төлөв, төлөвийн хугацаа холбогдсон. Түлш, цалин зэрэг хэсэг дараагийн шатанд холбогдоно.', report: null, assistant_context: null });
    }

    const plan = {
      intent: intent.intent,
      block_code: intent.block_code ? restoreMaskedValue(intent.block_code, redacted.masks).toUpperCase() : null,
      level_name: intent.level_name ? restoreMaskedValue(intent.level_name, redacted.masks) : null,
      equipment_query: intent.equipment_query ? restoreMaskedValue(intent.equipment_query, redacted.masks) : null,
      operator_query: intent.operator_query || (operatorProductionQuestion && mentionedOperators.length === 1 ? mentionedOperators[0].full_name : null),
      master_query: intent.master_query ? restoreMaskedValue(intent.master_query, redacted.masks) : null,
      production_type: intent.production_type ? safeText(intent.production_type, 60) : null,
      group_by: ['production_type','equipment','operator','material'].includes(intent.group_by) ? intent.group_by : 'production_type',
      sort_direction: intent.sort_direction === 'asc' ? 'asc' : 'desc',
      status_scope: intent.status_scope === 'repair_stoppage' ? 'repair_stoppage' : 'all',
      shift_scope: ['night','day'].includes(intent.shift_scope) ? intent.shift_scope : null,
      metric_focus: intent.metric_focus === 'restoration' ? 'restoration' : null,
      archive_sheet: Object.values(SHEETS).includes(intent.archive_sheet) ? intent.archive_sheet : SHEETS.HAULAGE,
      range: resolveRange(intent, today)
    };
    if (plan.intent === 'master_production' && (!intent.date_from || !intent.date_to)) {
      return send(res, 200, { ok: true, kind: 'clarification', answer: 'Уулын мастерын бүтээлийг харах хугацаагаа заана уу. Жишээ нь: “Д.Од уулын мастерын 10 сарын бүтээл”.', report: null, assistant_context: null });
    }
    if (plan.block_code && !/^BL[0-9A-Z-]{1,20}$/.test(plan.block_code)) {
      return send(res, 200, { ok: true, kind: 'clarification', answer: 'BL дугаарыг жишээ нь BL64 хэлбэрээр оруулна уу.', report: null });
    }
    if (plan.production_type && !['Өрмийн бүтээл','Сэргээлт','Өрөмдсөн цооног','Сэргээлсэн цооног'].includes(plan.production_type)) {
      plan.production_type = null;
    }
    if (toolCallingEligible) {
      try {
        const providerConfig = getAiProviderConfig(process.env);
        const toolContext = {
          userId: user.id,
          accessToken: token,
          equipment: equipment,
          archiveSheet: plan.archive_sheet,
          today: today,
          basePlan: plan
        };
        const flow = createReportToolFlow({
          config: providerConfig,
          messages: [
            {
              role: 'system',
              content: 'Та PANDA-ийн DATA тайлангийн хэрэгсэл төлөвлөгч. Зөвхөн read_report хэрэгслийг яг нэг удаа дууд. Хэрэглэгчийн асуулт болон одоогийн шүүлтүүрийг ашигла. Тодорхойгүй утгыг хоосон мөрөөр өг. Тайлангийн өгөгдөл зохиож бичихгүй.'
            },
            {
              role: 'user',
              content: JSON.stringify({
                question: redacted.text,
                current_filter: {
                  report_intent: plan.intent,
                  date_from: plan.range.from,
                  date_to: plan.range.to,
                  equipment_query: plan.equipment_query || '',
                  operator_query: plan.operator_query || '',
                  master_query: plan.master_query || '',
                  block_code: plan.block_code || '',
                  level_name: plan.level_name || '',
                  production_type: plan.production_type || '',
                  shift_scope: plan.shift_scope || '',
                  group_by: plan.group_by,
                  sort_direction: plan.sort_direction,
                  status_scope: plan.status_scope,
                  metric_focus: plan.metric_focus || ''
                }
              })
            }
          ],
          context: toolContext,
          executeReport: async function(toolPlan, auth) {
            if (toolPlan.intent === 'master_production') return masterProductionReport(toolPlan, auth.accessToken, question);
            if (toolPlan.intent === 'drill_summary' || toolPlan.intent === 'production_summary') return productionReport(toolPlan, auth.accessToken, auth.equipment);
            if (toolPlan.intent === 'equipment_status') return equipmentStatusReport(toolPlan, auth.accessToken, auth.equipment);
            if (toolPlan.intent === 'equipment_time') return equipmentTimeReport(toolPlan, auth.accessToken, auth.equipment);
            throw new Error('Unsupported report intent.');
          }
        });
        const toolReport = await flow.run();
        if (toolReport) {
          const applied = toolReport.applied_filter || {};
          const effectivePlan = Object.assign({}, plan, {
            intent: applied.report_intent || plan.intent,
            range: applied.date_from && applied.date_to ? { from: applied.date_from, to: applied.date_to } : plan.range,
            equipment_query: applied.equipment_query || null,
            operator_query: applied.operator_query || null,
            master_query: applied.master_query || null,
            block_code: applied.block_code || null,
            level_name: applied.level_name || null,
            production_type: applied.production_type || null,
            shift_scope: applied.shift_scope || null,
            group_by: applied.group_by || plan.group_by,
            sort_direction: applied.sort_direction || plan.sort_direction,
            status_scope: applied.status_scope || plan.status_scope,
            metric_focus: applied.metric_focus || null
          });
          const toolParsedFilter = Object.assign({}, makeAssistantContext(effectivePlan), {
            mode: 'data_report',
            report_intent: effectivePlan.intent,
            question_summary: question,
            response_text: null,
            confidence: 1,
            clarifying_question: null
          });
          const toolResponseReport = Object.assign({}, toolReport, {
            range: effectivePlan.range,
            source: 'DATA',
            details: []
          });
          return send(res, 200, {
            ok: true,
            kind: toolResponseReport.kind,
            answer: toolResponseReport.answer,
            report: toolResponseReport,
            parsed_filter: toolParsedFilter,
            assistant_context: makeAssistantContext(effectivePlan),
            tool_calling: true
          });
        }
      } catch (toolError) {
        // Tool calling is an optional enhancement. Keep the proven report path available.
        console.warn('[data-ai-tool-calling]', safeText(toolError && toolError.message, 240));
      }
    }
    let report;
    if (plan.intent === 'master_production') report = await masterProductionReport(plan, token, question);
    else if (plan.intent === 'drill_summary' || plan.intent === 'production_summary') report = await productionReport(plan, token, equipment);
    else if (plan.intent === 'equipment_status') report = await equipmentStatusReport(plan, token, equipment);
    else if (plan.intent === 'equipment_time') report = await equipmentTimeReport(plan, token, equipment);
    else return send(res, 200, { ok: true, kind: 'unsupported', answer: 'Энэ төрлийн тайлан эхний хувилбарт холбогдоогүй байна.', report: null });
    const parsedFilter = {
      mode: 'data_report',
      report_intent: plan.intent,
      question_summary: question,
      response_text: null,
      equipment_query: plan.equipment_query,
      operator_query: plan.operator_query,
      master_query: plan.master_query,
      block_code: plan.block_code,
      level_name: plan.level_name,
      date_from: plan.range && plan.range.from ? plan.range.from : null,
      date_to: plan.range && plan.range.to ? plan.range.to : null,
      shift_scope: plan.shift_scope,
      production_type: plan.production_type,
      group_by: plan.group_by,
      sort_direction: plan.sort_direction,
      status_scope: plan.status_scope,
      metric_focus: plan.metric_focus,
      clarifying_question: null,
      confidence: 1
    };
    return send(res, 200, { ok: true, kind: report.kind, answer: report.answer, report: report, parsed_filter: parsedFilter, assistant_context: Object.prototype.hasOwnProperty.call(report, 'assistant_context') ? report.assistant_context : makeAssistantContext(plan) });
  } catch (error) {
    const timedOut = error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    const status = timedOut ? 504 :
      ([400,401,403,429,503,504].includes(error.status) ? error.status : 500);
    const message = timedOut
      ? 'AI үйлчилгээний хариу удааширлаа. Дахин оролдоно уу.'
      : (status === 500
        ? 'Тайлан бэлтгэх үед алдаа гарлаа. Хугацаа, техник, байршлыг шалгаад дахин оролдоно уу.'
        : safeText(error.message, 300));
    console.error('[data-ai-assistant]', status, safeText(error.message, 300));
    return send(res, status, { error: message });
  }
};