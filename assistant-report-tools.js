'use strict';

const SUPPORTED_INTENTS = Object.freeze([
  'drill_summary', 'production_summary', 'equipment_status',
  'equipment_time', 'master_production'
]);

const PARAMETERS = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['report_intent', 'date_from', 'date_to', 'equipment_query', 'operator_query', 'master_query', 'block_code', 'level_name', 'production_type', 'shift_scope', 'group_by', 'sort_direction', 'status_scope', 'metric_focus'],
  properties: {
    report_intent: { type: 'string', enum: SUPPORTED_INTENTS },
    date_from: { type: 'string', maxLength: 10 },
    date_to: { type: 'string', maxLength: 10 },
    equipment_query: { type: 'string', maxLength: 100 },
    operator_query: { type: 'string', maxLength: 120 },
    master_query: { type: 'string', maxLength: 160 },
    block_code: { type: 'string', maxLength: 24 },
    level_name: { type: 'string', maxLength: 40 },
    production_type: { type: 'string', maxLength: 60 },
    shift_scope: { type: 'string', enum: ['', 'day', 'night'] },
    group_by: { type: 'string', enum: ['production_type', 'equipment', 'operator', 'material'] },
    sort_direction: { type: 'string', enum: ['asc', 'desc'] },
    status_scope: { type: 'string', enum: ['all', 'repair_stoppage'] },
    metric_focus: { type: 'string', enum: ['', 'restoration'] }
  }
});

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = value.split('-').map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return date.getUTCFullYear() === parts[0] &&
    date.getUTCMonth() === parts[1] - 1 &&
    date.getUTCDate() === parts[2];
}

function validateReportArguments(args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new TypeError('Report arguments must be an object.');
  if (!SUPPORTED_INTENTS.includes(args.report_intent)) throw new TypeError('Unsupported report intent.');
  const from = args.date_from, to = args.date_to;
  if ((from && !validDate(from)) || (to && !validDate(to))) throw new TypeError('Report dates must use valid YYYY-MM-DD values.');
  if (!!from !== !!to) throw new TypeError('Both report dates are required together.');
  if (from && to) {
    if (from > to) throw new TypeError('Report start date must not be after end date.');
    const days = (Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000;
    if (days > 366) throw new TypeError('Report date range exceeds 12 months.');
  }
  for (const key of ['equipment_query', 'operator_query', 'master_query', 'block_code', 'level_name', 'production_type']) {
    if (typeof args[key] !== 'string' || args[key].length > (key === 'equipment_query' ? 100 : key === 'operator_query' ? 120 : 160)) {
      throw new TypeError('Invalid report filter: ' + key + '.');
    }
  }
}

function compactReport(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) throw new Error('Report executor returned an invalid result.');
  return {
    kind: String(report.kind || 'report').slice(0, 60),
    title: String(report.title || 'DATA тайлан').slice(0, 160),
    answer: String(report.answer || '').slice(0, 1200),
    metrics: Array.isArray(report.metrics) ? report.metrics.slice(0, 30) : [],
    rows: Array.isArray(report.rows) ? report.rows.slice(0, 100) : [],
    truncated: Boolean(report.truncated || (Array.isArray(report.rows) && report.rows.length > 100))
  };
}

function createReadReportTool(executeReport) {
  if (typeof executeReport !== 'function') throw new TypeError('A trusted report executor is required.');
  return Object.freeze({
    name: 'read_report',
    description: 'DATA-ийн зөвшөөрөгдсөн тайланг зөвхөн уншина. Огноо болон техник/операторын шүүлтүүрийг тодорхой дамжуул.',
    parameters: PARAMETERS,
    async execute(args, context) {
      validateReportArguments(args);
      if (!context || typeof context.userId !== 'string' || !context.userId ||
          typeof context.accessToken !== 'string' || !context.accessToken ||
          !Array.isArray(context.equipment) || typeof context.archiveSheet !== 'string' || !context.archiveSheet) throw new Error('Authenticated DATA user context is required.');
      const today = typeof context.today === 'string' && validDate(context.today)
        ? context.today : new Date().toISOString().slice(0, 10);
      const range = args.date_from
        ? { from: args.date_from, to: args.date_to }
        : { from: today.slice(0, 7) + '-01', to: today };
      const plan = Object.assign({}, context.basePlan || {}, {
        intent: args.report_intent, range,
        equipment_query: args.equipment_query.trim() || null,
        operator_query: args.operator_query.trim() || null,
        master_query: args.master_query.trim() || null,
        block_code: args.block_code.trim() || null,
        level_name: args.level_name.trim() || null,
        production_type: args.production_type.trim() || null,
        group_by: args.group_by, sort_direction: args.sort_direction,
        status_scope: args.status_scope, shift_scope: args.shift_scope || null,
        metric_focus: args.metric_focus || null,
        archive_sheet: context.archiveSheet
      });
      const report = await executeReport(plan, {
        userId: context.userId,
        accessToken: context.accessToken,
        equipment: context.equipment
      });
      return Object.assign({}, compactReport(report), {\n        applied_filter: {\n          report_intent: plan.intent, date_from: plan.range.from, date_to: plan.range.to,\n          equipment_query: plan.equipment_query || '', operator_query: plan.operator_query || '',\n          master_query: plan.master_query || '', block_code: plan.block_code || '',\n          level_name: plan.level_name || '', production_type: plan.production_type || '',\n          shift_scope: plan.shift_scope || '', group_by: plan.group_by,\n          sort_direction: plan.sort_direction, status_scope: plan.status_scope, metric_focus: plan.metric_focus || ''\n        }\n      });
    }
  });
}

module.exports = { SUPPORTED_INTENTS, validateReportArguments, compactReport, createReadReportTool };
