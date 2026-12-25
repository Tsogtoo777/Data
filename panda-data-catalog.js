'use strict';

// Canonical, read-only map of DATA sources available to PANDA.
// Keep table and column identifiers here; values from user/model input must never
// be interpolated as SQL identifiers.
const DATA_CATALOG = Object.freeze({
  equipment: {
    label: 'Техникийн бүртгэл',
    tables: ['equipment'],
    fields: ['id', 'name', 'display_name', 'equipment_type', 'current_status', 'updated_at'],
    aliases: ['техник', 'машин', 'экскаватор', 'дамп', 'ачигч', 'өрөм']
  },
  operators: {
    label: 'Ажилтны бүртгэл',
    tables: ['ets_operator_registry_v1', 'equipment_operator_names'],
    fields: ['id', 'employee_code', 'full_name', 'position_title', 'equipment_families', 'is_active'],
    aliases: ['оператор', 'жолооч', 'ажилтан', 'механик', 'овог', 'нэр']
  },
  production: {
    label: 'Үйлдвэрлэлийн бүтээл',
    tables: ['production_logs', 'ets_daily_report_source_rows_v1'],
    fields: ['production_date', 'hour_slot', 'equipment_id', 'equipment_name', 'operator_name', 'dump_equipment_id', 'amount', 'measure_type', 'production_type', 'material_type', 'block_code', 'level_name', 'shift_name'],
    aliases: ['бүтээл', 'үйлдвэрлэл', 'тууш метр', 'тонн', 'bcm', 'рейс', 'материал', 'өрөмдлөг', 'сэргээлт']
  },
  equipment_status: {
    label: 'Техникийн төлөв ба зогсолт',
    tables: ['equipment_events', 'status_types', 'equipment'],
    fields: ['equipment_id', 'status', 'start_time', 'end_time', 'operator_name', 'comment', 'category_key'],
    aliases: ['төлөв', 'зогсолт', 'засвар', 'эвдрэл', 'ажилласан цаг', 'сул зогсолт']
  },
  locations: {
    label: 'Блок, түвшин, байршил',
    tables: ['work_locations', 'equipment_block_assignments', 'equipment_block_history', 'equipment_block_locations'],
    fields: ['location_name', 'block_code', 'level_name', 'material_type', 'effective_date', 'started_at', 'ended_at'],
    aliases: ['блок', 'түвшин', 'байршил', 'материал']
  },
  shifts: {
    label: 'Ээлж ба хүлээлцэх бүртгэл',
    tables: ['ets_shift_assignments_v1', 'ets_shift_handovers_v1'],
    fields: ['shift_date', 'shift_name', 'role_key', 'role_label', 'person_name', 'equipment_id', 'state', 'responsible'],
    aliases: ['ээлж', 'өдрийн ээлж', 'шөнийн ээлж', 'хүлээлцэх']
  },
  maintenance: {
    label: 'Засвар үйлчилгээ ба төлөвлөгөө',
    tables: ['ets_maintenance_imports_v1', 'ets_maintenance_plan_items_v1'],
    fields: ['equipment_name', 'status_note', 'total_stop_hours', 'meter_hours', 'planned_stop_hours_by_date', 'shift_details'],
    aliases: ['засварын төлөвлөгөө', 'үйлчилгээ', 'мот цаг', 'зогсолтын төлөвлөгөө']
  },
  plans: {
    label: 'Үйлдвэрлэлийн төлөвлөгөө',
    tables: ['ets_plan_imports_v1', 'ets_production_plan_daily_v1'],
    fields: ['plan_date', 'metric_code', 'metric_name', 'unit', 'equipment_name', 'planned_value'],
    aliases: ['төлөвлөгөө', 'гүйцэтгэл', 'төлөвлөгөөний биелэлт']
  },
  imports: {
    label: 'Импортын эх үүсвэр ба чанар',
    tables: ['ets_actual_imports_v1', 'ets_daily_report_imports_v1', 'ets_daily_report_payload_parts_v1'],
    fields: ['source_filename', 'source_sheet', 'date_from', 'date_to', 'source_rows', 'imported_rows', 'import_status', 'quality_flags'],
    aliases: ['импорт', 'excel', 'эх файл', 'алдаатай мөр', 'өгөгдлийн чанар']
  }
});

function normalizeCatalogText(value) {
  return String(value == null ? '' : value)
    .normalize('NFKC')
    .toLocaleLowerCase('mn')
    .replace(/[\\s\\p{P}]+/gu, ' ')
    .trim();
}

function findCatalogDomains(question) {
  const text = normalizeCatalogText(question);
  if (!text) return [];
  return Object.keys(DATA_CATALOG).filter(function(key) {
    return DATA_CATALOG[key].aliases.some(function(alias) {
      return text.includes(normalizeCatalogText(alias));
    });
  });
}

function getCatalogDomain(key) {
  return Object.prototype.hasOwnProperty.call(DATA_CATALOG, key)
    ? DATA_CATALOG[key]
    : null;
}

module.exports = { DATA_CATALOG, findCatalogDomains, getCatalogDomain, normalizeCatalogText };
