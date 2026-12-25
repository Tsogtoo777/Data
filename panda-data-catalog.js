'use strict';

// Canonical, read-only map of DATA sources available to PANDA.
// Source columns are table-specific and were checked against the live public schema.
// Never interpolate user/model values as SQL identifiers.
const DATA_CATALOG = Object.freeze({
  equipment: {
    label: 'Техникийн бүртгэл',
    tables: ['equipment'],
    sources: {
      equipment: ['id', 'name', 'equipment_type', 'current_status', 'updated_at', 'display_name']
    },
    aliases: ['техник', 'машин', 'экскаватор', 'дамп', 'ачигч', 'өрөм']
  },
  operators: {
    label: 'Ажилтны бүртгэл',
    tables: ['ets_operator_registry_v1', 'equipment_operator_names'],
    sources: {
      ets_operator_registry_v1: ['id', 'employee_code', 'full_name', 'position_title', 'equipment_families', 'all_equipment', 'is_active'],
      equipment_operator_names: ['equipment_id', 'operator_name', 'updated_at']
    },
    aliases: ['оператор', 'жолооч', 'ажилтан', 'механик', 'овог', 'нэр']
  },
  production: {
    label: 'Үйлдвэрлэлийн бүтээл',
    tables: ['production_logs', 'ets_daily_report_source_rows_v1'],
    sources: {
      production_logs: ['id', 'equipment_id', 'equipment_name', 'operator_name', 'status', 'start_time', 'end_time', 'amount', 'dump_equipment_id', 'production_date', 'hour_slot', 'measure_type', 'material_type', 'hole_count', 'production_type', 'block_code', 'level_name', 'dump_operator_name', 'location_id', 'location_label', 'block_assignment_id', 'segment_start_at', 'segment_end_at'],
      ets_daily_report_source_rows_v1: ['id', 'import_id', 'source_sheet', 'source_row', 'production_date', 'shift_name', 'equipment_name', 'operator_name', 'activity_type', 'material_type', 'block_code', 'raw_data', 'quality_flags', 'equipment_id', 'related_equipment_id', 'related_equipment_name', 'shift_master']
    },
    aliases: ['бүтээл', 'үйлдвэрлэл', 'тууш метр', 'тонн', 'bcm', 'рейс', 'материал', 'өрөмдлөг', 'сэргээлт']
  },
  equipment_status: {
    label: 'Техникийн төлөв ба зогсолт',
    tables: ['equipment_events', 'status_types', 'equipment'],
    sources: {
      equipment_events: ['id', 'equipment_id', 'status', 'start_time', 'end_time', 'operator_name', 'created_at', 'smu', 'km', 'comment'],
      status_types: ['id', 'name', 'category_key'],
      equipment: ['id', 'name', 'equipment_type', 'current_status', 'updated_at', 'display_name']
    },
    aliases: ['төлөв', 'зогсолт', 'засвар', 'эвдрэл', 'ажилласан цаг', 'сул зогсолт']
  },
  locations: {
    label: 'Блок, түвшин, байршил',
    tables: ['work_locations', 'equipment_block_assignments', 'equipment_block_history', 'equipment_block_locations'],
    sources: {
      work_locations: ['id', 'location_name', 'block_code', 'level_name', 'effective_date', 'is_active'],
      equipment_block_assignments: ['id', 'equipment_id', 'block_code', 'level_name', 'started_at', 'ended_at', 'created_at', 'created_by', 'location_id'],
      equipment_block_history: ['id', 'equipment_id', 'old_block', 'old_level', 'new_block', 'new_level', 'created_at'],
      equipment_block_locations: ['equipment_id', 'block_code', 'level_name', 'updated_at', 'material_type', 'location_id']
    },
    aliases: ['блок', 'түвшин', 'байршил', 'материал']
  },
  shifts: {
    label: 'Ээлж ба хүлээлцэх бүртгэл',
    tables: ['ets_shift_assignments_v1', 'ets_shift_handovers_v1'],
    sources: {
      ets_shift_assignments_v1: ['id', 'shift_date', 'shift_name', 'role_key', 'role_label', 'person_name', 'notes'],
      ets_shift_handovers_v1: ['id', 'shift_date', 'shift_name', 'equipment_id', 'note', 'responsible', 'state', 'author_id', 'author_name', 'created_at', 'updated_at', 'submitted_at', 'receiver_id', 'receiver_name', 'received_at', 'version']
    },
    aliases: ['ээлж', 'өдрийн ээлж', 'шөнийн ээлж', 'хүлээлцэх']
  },
  maintenance: {
    label: 'Засвар үйлчилгээ ба төлөвлөгөө',
    tables: ['ets_maintenance_imports_v1', 'ets_maintenance_plan_items_v1'],
    sources: {
      ets_maintenance_imports_v1: ['id', 'week_start_date', 'week_end_date', 'source_filename', 'source_sha256', 'source_sheet', 'approved_by_name', 'imported_by', 'imported_at', 'source_metadata'],
      ets_maintenance_plan_items_v1: ['id', 'import_id', 'equipment_group', 'equipment_name', 'status_note', 'total_stop_hours', 'meter_hours', 'planned_stop_hours_by_date', 'shift_details', 'raw_data', 'source_row', 'created_at']
    },
    aliases: ['засварын төлөвлөгөө', 'үйлчилгээ', 'мот цаг', 'зогсолтын төлөвлөгөө']
  },
  plans: {
    label: 'Үйлдвэрлэлийн төлөвлөгөө',
    tables: ['ets_plan_imports_v1', 'ets_production_plan_daily_v1'],
    sources: {
      ets_plan_imports_v1: ['id', 'plan_year', 'source_filename', 'source_sha256', 'source_sheet', 'imported_by', 'imported_at', 'annual_totals', 'source_metadata'],
      ets_production_plan_daily_v1: ['id', 'import_id', 'plan_date', 'week_no', 'month_no', 'metric_code', 'metric_name', 'unit', 'equipment_name', 'planned_value', 'source_row', 'created_at']
    },
    aliases: ['төлөвлөгөө', 'гүйцэтгэл', 'төлөвлөгөөний биелэлт']
  },
  imports: {
    label: 'Импортын эх үүсвэр ба чанар',
    tables: ['ets_actual_imports_v1', 'ets_daily_report_imports_v1', 'ets_daily_report_payload_parts_v1'],
    sources: {
      ets_actual_imports_v1: ['id', 'source_filename', 'source_sheet', 'source_sha256', 'date_from', 'date_to', 'source_rows', 'imported_rows', 'total_trips', 'total_bcm', 'ore_trips', 'ore_tonnes', 'import_status', 'source_metadata', 'created_at'],
      ets_daily_report_imports_v1: ['id', 'source_filename', 'source_sha256', 'date_from', 'date_to', 'source_sheet_count', 'source_rows', 'imported_rows', 'import_status', 'source_metadata', 'created_at', 'created_by'],
      ets_daily_report_payload_parts_v1: ['import_id', 'part_no', 'part_data', 'created_at']
    },
    aliases: ['импорт', 'excel', 'эх файл', 'алдаатай мөр', 'өгөгдлийн чанар']
  }
});

function normalizeCatalogText(value) {
  return String(value == null ? '' : value)
    .normalize('NFKC')
    .toLocaleLowerCase('mn')
    .replace(/[\s\p{P}]+/gu, ' ')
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

function getCatalogSelect(domainKey, tableName, requestedColumns) {
  const domain = getCatalogDomain(domainKey);
  const allowed = domain && domain.sources && domain.sources[tableName];
  if (!Array.isArray(allowed) || !Array.isArray(requestedColumns) || !requestedColumns.length) {
    throw new Error('PANDA catalog source is not registered: ' + String(domainKey) + '/' + String(tableName));
  }
  const invalid = requestedColumns.filter(function(column) {
    return typeof column !== 'string' || !allowed.includes(column);
  });
  if (invalid.length) {
    throw new Error('PANDA catalog rejected unknown columns for ' + tableName + ': ' + invalid.join(', '));
  }
  return requestedColumns.join(',');
}

function getCatalogDomain(key) {
  return Object.prototype.hasOwnProperty.call(DATA_CATALOG, key)
    ? DATA_CATALOG[key]
    : null;
}

module.exports = { DATA_CATALOG, findCatalogDomains, getCatalogDomain, getCatalogSelect, normalizeCatalogText };
