(function(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DrillProductionBlockSegments = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';
  const HOUR_MS = 60 * 60 * 1000;
  const UB_OFFSET_MS = 8 * HOUR_MS;
  function hourRange(productionDate, hour) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(productionDate || '')) ||
        !Number.isInteger(Number(hour)) || Number(hour) < 0 || Number(hour) > 23) {
      throw new Error('Өрмийн бүтээлийн огноо, цаг буруу байна.');
    }
    const start = Date.parse(productionDate + 'T' + String(Number(hour)).padStart(2, '0') + ':00:00+08:00');
    if (!Number.isFinite(start)) throw new Error('Өрмийн бүтээлийн цагийг уншиж чадсангүй.');
    return { start_ms: start, end_ms: start + HOUR_MS };
  }
  function clockLabel(value) {
    const time = typeof value === 'number' ? value : Date.parse(value);
    if (!Number.isFinite(time)) return '—';
    const date = new Date(time + UB_OFFSET_MS);
    return String(date.getUTCHours()).padStart(2, '0') + ':' + String(date.getUTCMinutes()).padStart(2, '0');
  }
  function segmentsForHour(assignments, equipmentId, productionDate, hour) {
    const range = hourRange(productionDate, hour);
    const segments = (Array.isArray(assignments) ? assignments : [])
      .filter(row => String(row.equipment_id) === String(equipmentId))
      .map(assignment => {
        const assignmentStart = Date.parse(assignment.started_at);
        const assignmentEnd = assignment.ended_at ? Date.parse(assignment.ended_at) : Infinity;
        if (!Number.isFinite(assignmentStart) || !(assignmentEnd > assignmentStart)) return null;
        const start = Math.max(range.start_ms, assignmentStart);
        const end = Math.min(range.end_ms, assignmentEnd);
        if (!(end > start)) return null;
        return {
          assignment,
          assignment_id: String(assignment.id),
          start_at: new Date(start).toISOString(),
          end_at: new Date(end).toISOString(),
          start_label: clockLabel(start),
          end_label: clockLabel(end),
          minutes: (end - start) / 60000
        };
      })
      .filter(Boolean)
      .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at) ||
        Date.parse(a.end_at) - Date.parse(b.end_at));
    let furthestEnd = -Infinity;
    let hasOverlap = false;
    for (const segment of segments) {
      const start = Date.parse(segment.start_at), end = Date.parse(segment.end_at);
      if (start < furthestEnd) hasOverlap = true;
      furthestEnd = Math.max(furthestEnd, end);
    }
    return {
      hour_start_at: new Date(range.start_ms).toISOString(),
      hour_end_at: new Date(range.end_ms).toISOString(),
      segments,
      has_overlap: hasOverlap
    };
  }
  function segmentForAssignment(assignments, equipmentId, productionDate, hour, assignmentId) {
    if (assignmentId == null || assignmentId === '') return null;
    return segmentsForHour(assignments, equipmentId, productionDate, hour)
      .segments.find(segment => segment.assignment_id === String(assignmentId)) || null;
  }
  return { hourRange, clockLabel, segmentsForHour, segmentForAssignment };
});
