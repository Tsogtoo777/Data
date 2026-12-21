'use strict';

const { SHEETS, extractMongolianDateRange, extractShiftScope } = require('./production-archive-utils');

function normalizeQuestion(value) {
  return String(value == null ? '' : value)
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

const MASTER_QUERY_STOPWORDS = new Set([
  'бүтээл','бүтээлийг','тайлан','гүйцэтгэл','хэдэн','хармаар','харуул','үзүүл',
  'хэрэгтэй','байна','уу','энэ','өмнөх','дараах','сарын','сар','оны','онд',
  'нийт','уулын','уурхайн','мастер','мастерын','мастерийн','ээлжийн',
  'өрөм','өрмийн','өрөмдсөн','цооног','метр','тууш','тонн','хүдэр','хөрс',
  'оператор','операторын','операторынх','техник','техникийн','экскаватор','экскаваторын',
  'дамп','ачигч','кат','комацу','коматсу','блок','тээвэр','тээврийн','рейс',
  'өнөөдрийн','өнөөдөр','өчигдрийн','өчигдөр','уржигдар','сэргээсэн','сэргэсэн',
  'сэргээлт','ашиглалт','цагийн','хуваарь'
]);

function hasNamedPersonToken(question) {
  const raw = String(question == null ? '' : question).normalize('NFKC');
  const tokens = raw.match(/(?:^|[^\p{L}\p{N}])(?:[А-ЯЁӨҮ]\.)?[А-ЯЁӨҮ][а-яёөү]{2,}(?=$|[^\p{L}\p{N}])/gu) || [];
  return tokens.some(function(token) {
    const normalized = token.replace(/[^\p{L}\p{N}]/gu, '').toLocaleLowerCase();
    return normalized.length >= 3 && !MASTER_QUERY_STOPWORDS.has(normalized);
  });
}

function isMasterProductionQuestion(question) {
  const q = normalizeQuestion(question);
  const mentionsMiningMaster =
    /(?:уулын|уурхайн)\s*мастер\p{L}*/u.test(q) ||
    /мастер(?:ын|ийн)\s*бүтээл/u.test(q);
  const asksForProduction = /бүтээл|бүтээлийг|тайлан|гүйцэтгэл|хэдэн|хармаар|харуул|үзүүл|хэрэгтэй/u.test(q);
  // A named person + production request is a master-report candidate.
  // The API still resolves the person against actual archive master names.
  return asksForProduction && (mentionsMiningMaster || hasNamedPersonToken(question));
}

function buildMasterProductionPlan(question, today) {
  if (!isMasterProductionQuestion(question)) return null;
  const range = extractMongolianDateRange(question, today);
  return {
    intent: 'master_production',
    master_query: null,
    date_from: range ? range.date_from : null,
    date_to: range ? range.date_to : null,
    shift_scope: extractShiftScope(question),
    block_code: null,
    level_name: null,
    equipment_query: null,
    production_type: null,
    group_by: 'equipment',
    sort_direction: 'desc',
    status_scope: 'all',
    metric_focus: null,
    archive_sheet: SHEETS.HAULAGE
  };
}

function nameParts(value) {
  return String(value == null ? '' : value)
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[.·]/g, ' ')
    .match(/[\p{L}\p{N}]+/gu) || [];
}

function matchMasterName(question, candidates) {
  const queryParts = new Set(nameParts(question));
  const uniqueNames = Array.from(new Set((Array.isArray(candidates) ? candidates : [])
    .map(value => String(value == null ? '' : value).trim())
    .filter(Boolean)));
  const scored = [];

  for (const name of uniqueNames) {
    const parts = nameParts(name);
    const surnameParts = parts.filter(part => part.length >= 2);
    const matchedParts = surnameParts.filter(part => queryParts.has(part));
    if (!matchedParts.length) continue;
    const initialMatches = parts.filter(part => part.length === 1 && queryParts.has(part)).length;
    scored.push({
      name,
      score: matchedParts.reduce((sum, part) => sum + part.length, 0) + initialMatches * 2
    });
  }

  if (!scored.length) return { name: null, matches: [] };
  const best = Math.max(...scored.map(item => item.score));
  const matches = scored.filter(item => item.score === best)
    .map(item => item.name)
    .sort((a, b) => a.localeCompare(b, 'mn'));
  return { name: matches.length === 1 ? matches[0] : null, matches };
}

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round(value) {
  return Number(number(value).toFixed(3));
}

function summarizeMasterProduction(haulageRows, drillRows) {
  const haulage = Array.isArray(haulageRows) ? haulageRows : [];
  const drilling = Array.isArray(drillRows) ? drillRows : [];
  const materialGroups = new Map();

  for (const row of haulage) {
    const equipment = String(row.equipment_name || 'Техник бүртгэлгүй');
    const materials = Array.isArray(row.raw_data && row.raw_data.materials)
      ? row.raw_data.materials
      : [];
    for (const material of materials) {
      const materialName = String(material.name || 'Материалгүй');
      const unit = String(material.unit || 'Нэгжгүй');
      const key = [equipment, materialName, unit].join('\u0000');
      const current = materialGroups.get(key) || {
        type: 'Уулын бүтээл',
        equipment,
        material: materialName,
        unit,
        records: 0,
        trips: 0,
        amount: 0
      };
      current.records += 1;
      current.trips += number(material.trips);
      current.amount += number(material.quantity);
      materialGroups.set(key, current);
    }
  }

  const volumeGroups = new Map();
  for (const row of haulage) {
    const equipment = String(row.equipment_name || 'Техник бүртгэлгүй');
    const totals = row.raw_data && row.raw_data.totals && typeof row.raw_data.totals === 'object'
      ? row.raw_data.totals
      : null;
    const materials = Array.isArray(row.raw_data && row.raw_data.materials)
      ? row.raw_data.materials
      : [];
    const hasRecordedBcm = totals && Object.prototype.hasOwnProperty.call(totals, 'mining_volume_bcm');
    const volume = hasRecordedBcm
      ? number(totals.mining_volume_bcm)
      : materials.filter(item => /м[³3]|bcm/iu.test(String(item.unit || '')))
        .reduce((sum, item) => sum + number(item.quantity), 0);
    const current = volumeGroups.get(equipment) || { equipment, records: 0, amount: 0 };
    current.records += 1;
    current.amount += volume;
    volumeGroups.set(equipment, current);
  }

  const drillGroups = new Map();
  for (const row of drilling) {
    const equipment = String(row.equipment_name || 'Техник бүртгэлгүй');
    const activity = /сэргээ/iu.test(String(row.activity_type || ''))
      ? 'Сэргээсэн'
      : 'Өрөмдсөн';
    const key = [equipment, activity].join('\u0000');
    const current = drillGroups.get(key) || {
      type: activity,
      equipment,
      material: activity === 'Сэргээсэн' ? 'Сэргээсэн метр' : 'Өрөмдсөн метр',
      unit: 'м',
      records: 0,
      holes: 0,
      amount: 0
    };
    current.records += 1;
    current.holes += number(row.raw_data && row.raw_data.total_holes);
    current.amount += number(row.raw_data && row.raw_data.total_meters);
    drillGroups.set(key, current);
  }

  const haulageRowsOut = Array.from(materialGroups.values())
    .sort((a, b) => a.equipment.localeCompare(b.equipment, 'mn') ||
      a.material.localeCompare(b.material, 'mn'))
    .map(item => ({
      'Бүтээлийн чиглэл': item.type,
      'Техник': item.equipment,
      'Материал / төрөл': item.material,
      'Эх мөр': item.records,
      'Рейс': round(item.trips),
      'Цооног': '',
      'Нийт хэмжээ': round(item.amount),
      'Хэмжих нэгж': item.unit
    }));

  const drillRowsOut = Array.from(drillGroups.values())
    .sort((a, b) => a.equipment.localeCompare(b.equipment, 'mn') ||
      a.type.localeCompare(b.type, 'mn'))
    .map(item => ({
      'Бүтээлийн чиглэл': item.type,
      'Техник': item.equipment,
      'Материал / төрөл': item.material,
      'Эх мөр': item.records,
      'Рейс': '',
      'Цооног': round(item.holes),
      'Нийт хэмжээ': round(item.amount),
      'Хэмжих нэгж': 'м'
    }));

  const volumeRowsOut = Array.from(volumeGroups.values())
    .filter(item => item.amount !== 0)
    .sort((a, b) => a.equipment.localeCompare(b.equipment, 'mn'))
    .map(item => ({
      'Бүтээлийн чиглэл': 'Уулын бүтээл',
      'Техник': item.equipment,
      'Материал / төрөл': 'Уулын эзлэхүүн',
      'Эх мөр': item.records,
      'Рейс': '',
      'Цооног': '',
      'Нийт хэмжээ': round(item.amount),
      'Хэмжих нэгж': 'м³'
    }));

  const trips = Array.from(materialGroups.values()).reduce((sum, item) => sum + item.trips, 0);
  const tonnes = Array.from(materialGroups.values())
    .filter(item => /тн|тонн|^т$/iu.test(item.unit))
    .reduce((sum, item) => sum + item.amount, 0);
  const volume = Array.from(volumeGroups.values())
    .reduce((sum, item) => sum + item.amount, 0);
  const drilledMeters = drilling.filter(row => !/сэргээ/iu.test(String(row.activity_type || '')))
    .reduce((sum, row) => sum + number(row.raw_data && row.raw_data.total_meters), 0);
  const restoredMeters = drilling.filter(row => /сэргээ/iu.test(String(row.activity_type || '')))
    .reduce((sum, row) => sum + number(row.raw_data && row.raw_data.total_meters), 0);
  const drilledHoles = drilling.filter(row => !/сэргээ/iu.test(String(row.activity_type || '')))
    .reduce((sum, row) => sum + number(row.raw_data && row.raw_data.total_holes), 0);
  const restoredHoles = drilling.filter(row => /сэргээ/iu.test(String(row.activity_type || '')))
    .reduce((sum, row) => sum + number(row.raw_data && row.raw_data.total_holes), 0);
  const equipmentNames = new Set([
    ...haulage.map(row => row.equipment_name).filter(Boolean),
    ...drilling.map(row => row.equipment_name).filter(Boolean)
  ]);

  return {
    haulageRowCount: haulage.length,
    drillRowCount: drilling.length,
    equipmentCount: equipmentNames.size,
    trips: round(trips),
    tonnes: round(tonnes),
    volume: round(volume),
    drilledMeters: round(drilledMeters),
    restoredMeters: round(restoredMeters),
    drilledHoles: round(drilledHoles),
    restoredHoles: round(restoredHoles),
    rows: haulageRowsOut.concat(volumeRowsOut, drillRowsOut)
  };
}

module.exports = {
  isMasterProductionQuestion,
  buildMasterProductionPlan,
  matchMasterName,
  summarizeMasterProduction
};
