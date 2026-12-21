'use strict';

const SHEETS = Object.freeze({
  HAULAGE: 'Бүтээл бүртгэл',
  DRILL_DAILY: 'Өрөм бүтээл бүртгэл',
  DRILL_HOURLY: 'Өрөм цагийн',
  EXCAVATOR_HOURLY: 'Экс Цагийн бүтээл'
});

function value(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}
function text(value) {
  return String(value == null ? '' : value).trim();
}
function sum(rows, selector) {
  return rows.reduce((total, row) => total + value(selector(row)), 0);
}
function uniqueCount(rows, key) {
  return new Set(rows.map(row => row[key]).filter(v => v != null && v !== '')).size;
}
function numberMetric(label, amount, unit) {
  return { label, value: Number(amount.toFixed(3)), unit };
}
function rangeOf(rows) {
  const dates = rows.map(row => text(row.production_date)).filter(Boolean).sort();
  return { from: dates[0] || null, to: dates[dates.length - 1] || null };
}
function hourOfSlot(slot, shift) {
  const n = Number(slot);
  if (!Number.isInteger(n) || n < 1 || n > 12) return null;
  const base = text(shift).toLocaleLowerCase() === 'шөнө' ? 19 : 7;
  return (base + n - 1) % 24;
}

function isValidArchiveDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const parts = value.split('-').map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return date.getUTCFullYear() === parts[0] &&
    date.getUTCMonth() === parts[1] - 1 &&
    date.getUTCDate() === parts[2];
}

function makeArchiveDate(year, month, day) {
  const value = String(year).padStart(4, '0') + '-' +
    String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  return isValidArchiveDate(value) ? value : null;
}

function lastDayOfMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function extractMongolianDateRange(question, today) {
  const q = text(question).normalize('NFKC').toLocaleLowerCase();
  const currentYear = Number(String(today).slice(0, 4));
  const isoMatches = Array.from(q.matchAll(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/gu));
  if (isoMatches.length) {
    const first = isoMatches[0];
    const last = isoMatches.length > 1 ? isoMatches[1] : first;
    const from = makeArchiveDate(Number(first[1]), Number(first[2]), Number(first[3]));
    const to = makeArchiveDate(Number(last[1]), Number(last[2]), Number(last[3]));
    return from && to && from <= to ? { date_from: from, date_to: to } : null;
  }

  const todayParts = String(today).split('-').map(Number);
  const todayUtc = Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2]);
  const offsetDate = function(days) {
    return new Date(todayUtc + days * 86400000).toISOString().slice(0, 10);
  };

  if (/өнөөдөр|өнөөдрийн|today/u.test(q)) {
    return { date_from: today, date_to: today };
  }
  if (/уржигдар|уржигдрын/u.test(q)) {
    const date = offsetDate(-2);
    return { date_from: date, date_to: date };
  }
  if (/өчигдөр|өчигдрийн|yesterday/u.test(q)) {
    const date = offsetDate(-1);
    return { date_from: date, date_to: date };
  }
  if (/сүүлийн\s*(?:7|долоо)\s*(?:хоног|өдөр)/u.test(q)) {
    return { date_from: offsetDate(-6), date_to: today };
  }
  if (/энэ\s*(?:долоо\s*хоног|7\s*хоног)/u.test(q)) {
    const weekday = new Date(todayUtc).getUTCDay();
    const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
    return { date_from: offsetDate(mondayOffset), date_to: today };
  }
  const previousMonthMatch = q.match(/(?:өмнөх|өнгөрсөн)\s*(?:сарын|сар)/u);
  if (previousMonthMatch) {
    const year = todayParts[1] === 1 ? todayParts[0] - 1 : todayParts[0];
    const month = todayParts[1] === 1 ? 12 : todayParts[1] - 1;
    const remainder = q.slice(previousMonthMatch.index + previousMonthMatch[0].length);
    const dayRange = remainder.match(/^\s*(\d{1,2})\s*(?:[-–—]\s*|-?\s*(?:нээс|наас|аас|ээс)\s*)(\d{1,2})/u);
    const singleDay = !dayRange && remainder.match(/^\s*(\d{1,2})(?=\s*(?:-ны|-р|ний|нд|ныг|нээс|наас|аас|ээс|хүртэл|\s|$))/u);
    const fromDay = dayRange ? Number(dayRange[1]) : (singleDay ? Number(singleDay[1]) : 1);
    const toDay = dayRange ? Number(dayRange[2]) : (singleDay ? Number(singleDay[1]) : lastDayOfMonth(year, month));
    const from = makeArchiveDate(year, month, fromDay);
    const to = makeArchiveDate(year, month, toDay);
    return from && to && from <= to ? { date_from: from, date_to: to } : null;
  }
  const currentMonthMatch = q.match(/энэ\s*(?:сарын|сар)/u);
  if (currentMonthMatch) {
    const remainder = q.slice(currentMonthMatch.index + currentMonthMatch[0].length);
    const dayRange = remainder.match(/^\s*(\d{1,2})\s*(?:[-–—]\s*|-?\s*(?:нээс|наас|аас|ээс)\s*)(\d{1,2})/u);
    const singleDay = !dayRange && remainder.match(/^\s*(\d{1,2})(?=\s*(?:-ны|-р|ний|нд|ныг|нээс|наас|аас|ээс|хүртэл|\s|$))/u);
    const fromDay = dayRange ? Number(dayRange[1]) : (singleDay ? Number(singleDay[1]) : 1);
    const toDay = dayRange ? Number(dayRange[2]) : (singleDay ? Number(singleDay[1]) : todayParts[2]);
    const from = makeArchiveDate(todayParts[0], todayParts[1], fromDay);
    const to = makeArchiveDate(todayParts[0], todayParts[1], toDay);
    return from && to && from <= to ? { date_from: from, date_to: to } : null;
  }

  // Full-month ranges: "9-11 сар", "9–11 сарын", "9-р сараас 11-р сар".
  // Compare the first match position so "9 сарын 1-11 сарын 30" is read as
  // a cross-month day range, not as the accidental month range "1-11 сар".
  const monthDash = q.match(/(?:(20\d{2})\s*оны?\s*)?(\d{1,2})\s*[-–—]\s*(\d{1,2})\s*[-–]?\s*р?\s*сар(?:ын)?/u);
  const monthWords = q.match(/(?:(20\d{2})\s*оны?\s*)?(\d{1,2})\s*[-–]?\s*р?\s*сараас\s*(\d{1,2})\s*[-–]?\s*р?\s*сар(?:ын)?/u);
  const monthDashIndex = monthDash ? monthDash.index : Infinity;
  const monthWordsIndex = monthWords ? monthWords.index : Infinity;
  const monthMatch = q.match(/(?:(20\d{2})\s*оны?\s*)?(\d{1,2})\s*[-–]?\s*р?\s*сар(?:ын)?\s*/u);
  const singleMonthIndex = monthMatch ? monthMatch.index : Infinity;
  const monthRange = monthDashIndex <= singleMonthIndex && monthDashIndex <= monthWordsIndex
    ? monthDash
    : (monthWordsIndex <= singleMonthIndex ? monthWords : null);
  if (monthRange) {
    const year = monthRange[1] ? Number(monthRange[1]) : currentYear;
    const fromMonth = Number(monthRange[2]);
    const toMonth = Number(monthRange[3]);
    if (fromMonth < 1 || fromMonth > 12 || toMonth < fromMonth || toMonth > 12) return null;
    const from = makeArchiveDate(year, fromMonth, 1);
    const to = makeArchiveDate(year, toMonth, lastDayOfMonth(year, toMonth));
    return from && to ? { date_from: from, date_to: to } : null;
  }

  // A single month, optionally with day endpoints.
  if (!monthMatch) return null;
  const year = monthMatch[1] ? Number(monthMatch[1]) : currentYear;
  const month = Number(monthMatch[2]);
  if (month < 1 || month > 12) return null;
  const rest = q.slice(monthMatch.index + monthMatch[0].length);

  // Cross-month day range: "9 сарын 1-нээс 11 сарын 30 хүртэл".
  const crossMonth = rest.match(/^(\d{1,2})\s*-?\s*(?:нээс|наас|аас|ээс)\s*(?:(20\d{2})\s*оны?\s*)?(\d{1,2})\s*[-–]?\s*р?\s*сар(?:ын)?\s*(\d{1,2})/u);
  if (crossMonth) {
    const from = makeArchiveDate(year, month, Number(crossMonth[1]));
    const toYear = crossMonth[2] ? Number(crossMonth[2]) : year;
    const toMonth = Number(crossMonth[3]);
    const to = makeArchiveDate(toYear, toMonth, Number(crossMonth[4]));
    return from && to && from <= to ? { date_from: from, date_to: to } : null;
  }

  // Also accept numeric separators across month boundaries: "9 сарын 1-11 сарын 30".
  const crossMonthDash = rest.match(/^(\d{1,2})\s*[-–—]\s*(?:(20\d{2})\s*оны?\s*)?(\d{1,2})\s*[-–]?\s*р?\s*сар(?:ын)?\s*(\d{1,2})/u);
  if (crossMonthDash) {
    const from = makeArchiveDate(year, month, Number(crossMonthDash[1]));
    const toYear = crossMonthDash[2] ? Number(crossMonthDash[2]) : year;
    const toMonth = Number(crossMonthDash[3]);
    const to = makeArchiveDate(toYear, toMonth, Number(crossMonthDash[4]));
    return from && to && from <= to ? { date_from: from, date_to: to } : null;
  }

  const firstDayMatch = rest.match(/^(\d{1,2})/u);
  if (!firstDayMatch) {
    const from = makeArchiveDate(year, month, 1);
    const to = makeArchiveDate(year, month, lastDayOfMonth(year, month));
    return from && to ? { date_from: from, date_to: to } : null;
  }

  const rangeMatch = rest.match(/^(\d{1,2})\s*(?:(?:-?\s*(?:нээс|наас|аас|ээс|хүртэл))|[-–—])\s*(\d{1,2})/u);
  const fromDay = Number(firstDayMatch[1]);
  const toDay = rangeMatch ? Number(rangeMatch[2]) : fromDay;
  const from = makeArchiveDate(year, month, fromDay);
  const to = makeArchiveDate(year, month, toDay);
  return from && to && from <= to ? { date_from: from, date_to: to } : null;
}

function extractShiftScope(question) {
  const q = text(question).normalize('NFKC').toLocaleLowerCase();
  if (/шөн|night\s*shift|night/u.test(q)) return 'night';
  if (/өдрийн\s*(?:ээлж|бүтээл|мэдээ)|өдөр\s*ээлж|day\s*shift/u.test(q)) return 'day';
  return null;
}

function matchesShiftScope(shiftName, scope) {
  if (!scope) return true;
  const value = text(shiftName).normalize('NFKC').toLocaleLowerCase();
  if (scope === 'night') return /шөн|night/u.test(value);
  if (scope === 'day') return /өдөр|өдр|day/u.test(value);
  return true;
}

function matchesBlockCode(actualValue, requestedValue) {
  const actual = text(actualValue).normalize('NFKC').toLocaleUpperCase().replace(/\s+/g, ' ');
  const requested = text(requestedValue).normalize('NFKC').toLocaleUpperCase().replace(/\s+/g, ' ');
  if (!requested) return true;
  if (!actual) return false;
  if (actual === requested) return true;
  return actual.startsWith(requested) && /[\s/-]/u.test(actual.charAt(requested.length));
}
function isRestorationQuestion(question) {
  const q = text(question).normalize('NFKC').toLocaleLowerCase();
  return /сэргээлт|сэргэлт|сэргээсэн|сэргээх|сэргээн|restor(?:ation|e|ed|ing)?/u.test(q);
}

function selectArchiveSheet(intent, question) {
  const q = text(question).normalize('NFKC').toLocaleLowerCase();
  if (isVolumeMaterialQuestion(question)) return SHEETS.HAULAGE;
  if (isRestorationQuestion(question)) return SHEETS.DRILL_DAILY;
  const hourly = /цагийн|цаг\s*тутмын|цаг\s*бүрийн|цагийн\s*задаргаа/u.test(q);
  const drillQuestion = /өрөм|өрмийн|өрөмд|тууш\s*метр|цооног|drill/u.test(q);
  if (intent === 'drill_summary' || drillQuestion) return hourly ? SHEETS.DRILL_HOURLY : SHEETS.DRILL_DAILY;
  if (/экс|экскаватор|ачилтын\s*цаг/u.test(q) && (hourly || /рейс|бүтээл|цаг/u.test(q))) {
    return SHEETS.EXCAVATOR_HOURLY;
  }
  return SHEETS.HAULAGE;
}
function equipmentName(row) {
  return text(row.equipment_name) || (row.equipment_id == null ? 'Техник бүртгэлгүй' : 'Техник #' + row.equipment_id);
}
function archiveDetails(rows, sheet) {
  if (sheet === SHEETS.HAULAGE) {
    return rows.flatMap(row => (Array.isArray(row.raw_data?.materials) ? row.raw_data.materials : []).map(material => ({
      'Эх сурвалж': sheet,
      'Огноо': row.production_date || '',
      'Ээлж': row.shift_name || '',
      'Техник': equipmentName(row),
      'Оператор': row.operator_name || '',
      'Ачилтын техник': row.related_equipment_name || '',
      'Ачилтын оператор': row.raw_data?.related_operator_name || '',
      'Материал': text(material.name),
      'Рейс': value(material.trips),
      'Хэмжээ': value(material.quantity),
      'Нэгж': text(material.unit)
    })));
  }
  if (sheet === SHEETS.DRILL_DAILY) {
    return rows.map(row => ({
      'Эх сурвалж': sheet,
      'Огноо': row.production_date || '',
      'Ээлж': row.shift_name || '',
      'Техник': equipmentName(row),
      'Оператор': row.operator_name || '',
      'Өрөмдсөн цооног': value(row.raw_data?.drilled_holes),
      'Өрөмдсөн метр': value(row.raw_data?.drilled_meters),
      'Өрөмдсөн блок': row.raw_data?.drilled_block || row.block_code || '',
      'Сэргээсэн цооног': value(row.raw_data?.restored_holes),
      'Сэргээсэн метр': value(row.raw_data?.restored_meters),
      'Сэргээсэн блок': row.raw_data?.restored_block || ''
    }));
  }
  if (sheet === SHEETS.DRILL_HOURLY) {
    return rows.map(row => {
      const hourly = Array.isArray(row.raw_data?.hourly) ? row.raw_data.hourly : [];
      return {
        'Эх сурвалж': sheet,
        'Огноо': row.production_date || '',
        'Ээлж': row.shift_name || '',
        'Техник': equipmentName(row),
        'Оператор': row.operator_name || '',
        'Бүтээлийн төрөл': row.activity_type || '',
        'Байршил / блок': row.raw_data?.location || row.block_code || '',
        'Цооног': value(row.raw_data?.total_holes),
        'Метр': value(row.raw_data?.total_meters),
        'Цагийн задаргаа': hourly.map(item => {
          const hour = hourOfSlot(item.slot, row.shift_name);
          return hour == null ? '' : String(hour).padStart(2, '0') + ':00 ' +
            value(item.holes) + 'ш/' + value(item.meters) + 'м';
        }).filter(Boolean).join(' · ')
      };
    });
  }
  if (sheet === SHEETS.EXCAVATOR_HOURLY) {
    return rows.map(row => {
      const hourly = Array.isArray(row.raw_data?.hourly_trips) ? row.raw_data.hourly_trips : [];
      return {
        'Эх сурвалж': sheet,
        'Огноо': row.production_date || '',
        'Ээлж': row.shift_name || '',
        'Самосвал': equipmentName(row),
        'Оператор': row.operator_name || '',
        'Ачих техник': row.related_equipment_name || '',
        'Материал / чиглэл': row.raw_data?.route_material || row.material_type || '',
        'Нийт рейс': value(row.raw_data?.total_trips),
        'Нийт BCM': value(row.raw_data?.total_bcm),
        'Хөрсний рейс': value(row.raw_data?.soil_trips),
        'Хөрсний BCM': value(row.raw_data?.soil_bcm),
        'Хүдрийн рейс': value(row.raw_data?.ore_trips),
        'Хүдрийн тонн': value(row.raw_data?.ore_tonnes),
        'Цагийн рейс': hourly.map(item => {
          const hour = hourOfSlot(item.slot, row.shift_name);
          return hour == null ? '' : String(hour).padStart(2, '0') + ':00 ' + value(item.trips);
        }).filter(Boolean).join(' · ')
      };
    });
  }
  return [];
}

function summarizeArchiveRows(inputRows, sheet) {
  const rows = Array.isArray(inputRows) ? inputRows : [];
  const metrics = [];
  const summaryRows = [];
  const details = archiveDetails(rows, sheet);
  const common = {
    sourceSheet: sheet,
    rowCount: rows.length,
    equipmentCount: uniqueCount(rows, 'equipment_id'),
    range: rangeOf(rows),
    metrics,
    rows: summaryRows,
    details
  };
  if (!rows.length) {
    common.summaryText = 'Сонгосон хугацаанд Excel архивын мөр олдсонгүй.';
    return common;
  }
  metrics.push({ label: 'Excel · Эх мөр', value: rows.length, unit: 'мөр' });
  metrics.push({ label: 'Excel · Техник', value: common.equipmentCount, unit: 'техник' });

  if (sheet === SHEETS.HAULAGE) {
    const materials = new Map();
    rows.forEach(row => {
      (Array.isArray(row.raw_data?.materials) ? row.raw_data.materials : []).forEach(item => {
        const name = text(item.name) || 'Материалгүй';
        const unit = text(item.unit) || 'Нэгжгүй';
        const key = name + '\u0000' + unit;
        const current = materials.get(key) || { material: name, unit, trips: 0, quantity: 0, records: 0 };
        current.trips += value(item.trips);
        current.quantity += value(item.quantity);
        current.records += 1;
        materials.set(key, current);
      });
    });
    const groups = Array.from(materials.values()).sort((a, b) => a.material.localeCompare(b.material, 'mn'));
    const trips = sum(groups, x => x.trips);
    const volume = sum(groups.filter(x => /м³|м3|bcm/i.test(x.unit)), x => x.quantity);
    const tonnes = sum(groups.filter(x => /тн|тонн|^т$/i.test(x.unit)), x => x.quantity);
    metrics.push({ label: 'Excel · Рейс', value: Number(trips.toFixed(3)), unit: 'рейс' });
    if (volume) metrics.push({ label: 'Excel · Эзлэхүүн', value: Number(volume.toFixed(3)), unit: 'м³' });
    if (tonnes) metrics.push({ label: 'Excel · Хүдэр', value: Number(tonnes.toFixed(3)), unit: 'тн' });
    summaryRows.push(...groups.map(x => ({
      'Материал': x.material,
      'Хэмжих нэгж': x.unit,
      'Нийт рейс': Number(x.trips.toFixed(3)),
      'Нийт хэмжээ': Number(x.quantity.toFixed(3)),
      'Эх мөр': x.records
    })));
    summaryRows.sort((a,b)=>String(a['Материал']).localeCompare(String(b['Материал']),'mn'));
    return Object.assign(common, {
      metrics, rows: summaryRows, details,
      summaryText: rows.length + ' эх мөр; ' + trips.toFixed(0) + ' рейс' +
        (volume ? '; ' + volume.toFixed(2) + ' м³' : '') +
        (tonnes ? '; ' + tonnes.toFixed(2) + ' тн' : '')
    });
  }

  if (sheet === SHEETS.DRILL_DAILY) {
    const drilledHoles = sum(rows, x => x.raw_data?.drilled_holes);
    const drilledMeters = sum(rows, x => x.raw_data?.drilled_meters);
    const restoredHoles = sum(rows, x => x.raw_data?.restored_holes);
    const restoredMeters = sum(rows, x => x.raw_data?.restored_meters);
    metrics.push({ label: 'Excel · Өрөмдсөн метр', value: Number(drilledMeters.toFixed(3)), unit: 'м' });
    metrics.push({ label: 'Excel · Өрөмдсөн цооног', value: Number(drilledHoles.toFixed(3)), unit: 'ш' });
    metrics.push({ label: 'Excel · Сэргээсэн метр', value: Number(restoredMeters.toFixed(3)), unit: 'м' });
    metrics.push({ label: 'Excel · Сэргээсэн цооног', value: Number(restoredHoles.toFixed(3)), unit: 'ш' });
    const equipment = new Map();
    rows.forEach(row => {
      const key = String(row.equipment_id || row.equipment_name || 'unknown');
      const current = equipment.get(key) || { 'Техник': equipmentName(row), 'Өрөмдсөн цооног': 0, 'Өрөмдсөн метр': 0, 'Сэргээсэн цооног': 0, 'Сэргээсэн метр': 0, 'Мөр': 0 };
      current['Өрөмдсөн цооног'] += value(row.raw_data?.drilled_holes);
      current['Өрөмдсөн метр'] += value(row.raw_data?.drilled_meters);
      current['Сэргээсэн цооног'] += value(row.raw_data?.restored_holes);
      current['Сэргээсэн метр'] += value(row.raw_data?.restored_meters);
      current['Мөр'] += 1;
      equipment.set(key, current);
    });
    summaryRows.push(...Array.from(equipment.values()).map(row => Object.fromEntries(
      Object.entries(row).map(([key, val]) => [key, typeof val === 'number' ? Number(val.toFixed(3)) : val])
    )));
    return Object.assign(common, {
      metrics, rows: summaryRows, details,
      summaryText: rows.length + ' өдөр/ээлжийн мөр; өрөмдсөн ' + drilledMeters.toFixed(1) + ' м (' + drilledHoles.toFixed(0) +
        ' цооног); сэргээсэн ' + restoredMeters.toFixed(1) + ' м (' + restoredHoles.toFixed(0) + ' цооног)'
    });
  }

  if (sheet === SHEETS.DRILL_HOURLY) {
    const holes = sum(rows, x => x.raw_data?.total_holes);
    const meters = sum(rows, x => x.raw_data?.total_meters);
    metrics.push({ label: 'Excel · Цагийн цооног', value: Number(holes.toFixed(3)), unit: 'ш' });
    metrics.push({ label: 'Excel · Цагийн метр', value: Number(meters.toFixed(3)), unit: 'м' });
    metrics.push({ label: 'Excel · Цагийн мөр', value: rows.length, unit: 'мөр' });
    const slots = new Map();
    rows.forEach(row => {
      (Array.isArray(row.raw_data?.hourly) ? row.raw_data.hourly : []).forEach(item => {
        const hour = hourOfSlot(item.slot, row.shift_name);
        if (hour == null) return;
        const current = slots.get(hour) || { hour, holes: 0, meters: 0, records: 0 };
        current.holes += value(item.holes);
        current.meters += value(item.meters);
        current.records += 1;
        slots.set(hour, current);
      });
    });
    summaryRows.push(...Array.from(slots.values()).sort((a,b)=>a.hour-b.hour).map(x=>({
      'Цаг': String(x.hour).padStart(2,'0')+':00',
      'Цооног': Number(x.holes.toFixed(3)),
      'Метр': Number(x.meters.toFixed(3)),
      'Бичлэгийн тоо': x.records
    })));
    return Object.assign(common, {
      metrics, rows: summaryRows, details,
      summaryText: rows.length + ' цагийн бүтээлийн мөр; ' + holes.toFixed(0) + ' цооног; ' + meters.toFixed(1) + ' м'
    });
  }

  if (sheet === SHEETS.EXCAVATOR_HOURLY) {
    const trips = sum(rows, x => x.raw_data?.total_trips);
    const bcm = sum(rows, x => x.raw_data?.total_bcm);
    const soilTrips = sum(rows, x => x.raw_data?.soil_trips);
    const soilBcm = sum(rows, x => x.raw_data?.soil_bcm);
    const oreTrips = sum(rows, x => x.raw_data?.ore_trips);
    const oreTonnes = sum(rows, x => x.raw_data?.ore_tonnes);
    [
      ['Excel · Цагийн рейс', trips, 'рейс'],
      ['Excel · Цагийн BCM', bcm, 'м³'],
      ['Excel · Хөрсний рейс', soilTrips, 'рейс'],
      ['Excel · Хөрсний BCM', soilBcm, 'м³'],
      ['Excel · Хүдрийн рейс', oreTrips, 'рейс'],
      ['Excel · Хүдрийн тонн', oreTonnes, 'тн']
    ].forEach(([label, amount, unit]) => metrics.push({label,value:Number(amount.toFixed(3)),unit}));
    const slots = new Map();
    rows.forEach(row => {
      (Array.isArray(row.raw_data?.hourly_trips) ? row.raw_data.hourly_trips : []).forEach(item => {
        const hour = hourOfSlot(item.slot, row.shift_name);
        if (hour == null) return;
        slots.set(hour, (slots.get(hour) || 0) + value(item.trips));
      });
    });
    summaryRows.push(...Array.from(slots.entries()).sort((a,b)=>a[0]-b[0]).map(([hour,total])=>({
      'Цаг': String(hour).padStart(2,'0')+':00',
      'Рейс': Number(total.toFixed(3))
    })));
    return Object.assign(common, {
      metrics, rows: summaryRows, details,
      summaryText: rows.length + ' цагийн мөр; ' + trips.toFixed(0) + ' рейс; ' + bcm.toFixed(2) + ' BCM' +
        '; хөрс ' + soilBcm.toFixed(2) + ' м³; хүдэр ' + oreTonnes.toFixed(2) + ' тн'
    });
  }

  return Object.assign(common, { summaryText: 'Танигдаагүй Excel эх үүсвэр.' });
}

function focusArchiveSummary(summary, metricFocus) {
  if (metricFocus !== 'restoration' || !summary || !summary.rowCount || summary.sourceSheet !== SHEETS.DRILL_DAILY) return summary;
  const metric = function(label) {
    const item = summary.metrics.find(function(row) { return row.label === label; });
    return item ? Number(item.value) || 0 : 0;
  };
  const meters = metric('Excel · Сэргээсэн метр');
  const holes = metric('Excel · Сэргээсэн цооног');
  const keepMetrics = new Set(['Excel · Эх мөр','Excel · Техник','Excel · Сэргээсэн метр','Excel · Сэргээсэн цооног']);
  const detailColumns = ['Эх сурвалж','Огноо','Ээлж','Техник','Оператор','Сэргээсэн цооног','Сэргээсэн метр','Сэргээсэн блок'];
  return Object.assign({}, summary, {
    metrics: summary.metrics.filter(function(row) { return keepMetrics.has(row.label); }),
    rows: summary.rows.map(function(row) {
      return {
        'Техник': row['Техник'],
        'Сэргээсэн цооног': row['Сэргээсэн цооног'],
        'Сэргээсэн метр': row['Сэргээсэн метр'],
        'Мөр': row['Мөр']
      };
    }),
    details: summary.details.map(function(row) {
      const item = {};
      detailColumns.forEach(function(key) {
        if (Object.prototype.hasOwnProperty.call(row, key)) item[key] = row[key];
      });
      return item;
    }),
    summaryText: summary.rowCount + ' ээлжийн мөр; сэргээсэн ' + meters.toFixed(1) + ' м (' + holes.toFixed(0) + ' цооног)'
  });
}

function isDatedProductionRecordQuestion(question, intent, hasDate) {
  if (!hasDate || intent !== 'unsupported') return false;
  const q = text(question).normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  const containsDate = /\b20\d{2}-\d{1,2}-\d{1,2}\b|\b\d{1,2}\s*[-–]?\s*р?\s*сар|өнөөдөр|өнөөдрийн|өчигдөр|өчигдрийн|уржигдар|уржигдрын|(?:өмнөх|өнгөрсөн)\s*(?:сарын|сар)|энэ\s*(?:сарын|сар)|сүүлийн\s*(?:7|долоо)\s*(?:хоног|өдөр)|энэ\s*(?:долоо\s*хоног|7\s*хоног)/u.test(q);
  if (!containsDate) return false;
  const mentionsRecord = /мэдээ|мэдээлэл|бүртгэл|бүтээл|тайлан/u.test(q);
  const asksForRecord = /байна\s*уу|байгаа\s*юу|байсан\s*уу|харуул|үзүүл|олдох|олдсон|өг/u.test(q);
  return mentionsRecord && asksForRecord;
}

function isVolumeMaterialQuestion(question) {
  const q = text(question).normalize('NFKC').toLocaleLowerCase();
  const hasVolumeUnit = /м\s*[³3]|куб|bcm/iu.test(q);
  const asksBreakdown = /ялга|задал|ангил|материал|хөрс|хүдэр|мэдээ|тайлан/u.test(q);
  return hasVolumeUnit && asksBreakdown;
}

module.exports = { SHEETS, hourOfSlot, summarizeArchiveRows, selectArchiveSheet, isDatedProductionRecordQuestion, isVolumeMaterialQuestion, isRestorationQuestion, focusArchiveSummary, extractMongolianDateRange, extractShiftScope, matchesShiftScope, matchesBlockCode };
