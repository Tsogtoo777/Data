'use strict';

const assert = require('node:assert/strict');
const { DATA_CATALOG, findCatalogDomains, getCatalogDomain, getCatalogSelect } = require('../panda-data-catalog');

assert.ok(DATA_CATALOG.production.tables.includes('production_logs'));
assert.ok(DATA_CATALOG.production.tables.includes('ets_daily_report_source_rows_v1'));
assert.ok(DATA_CATALOG.production.sources.production_logs.includes('amount'));
assert.ok(!DATA_CATALOG.production.sources.production_logs.includes('shift_name'));
assert.ok(DATA_CATALOG.production.sources.ets_daily_report_source_rows_v1.includes('activity_type'));
assert.ok(!DATA_CATALOG.production.sources.ets_daily_report_source_rows_v1.includes('amount'));
assert.ok(DATA_CATALOG.equipment_status.sources.status_types.includes('category_key'));
assert.ok(!DATA_CATALOG.equipment_status.sources.equipment_events.includes('category_key'));
assert.ok(DATA_CATALOG.shifts.sources.ets_shift_handovers_v1.includes('equipment_id'));
assert.ok(!DATA_CATALOG.shifts.sources.ets_shift_assignments_v1.includes('equipment_id'));
assert.ok(findCatalogDomains('PC4000-ийн 12 сарын үйлдвэрлэлийн бүтээл').includes('production'));
assert.ok(findCatalogDomains('операторын нэрээр бүтээл').includes('operators'));
assert.ok(findCatalogDomains('операторын нэрээр бүтээл').includes('production'));
assert.ok(findCatalogDomains('техникийн засварын зогсолт').includes('equipment_status'));
assert.ok(findCatalogDomains('BL64 блокийн түвшин').includes('locations'));
assert.equal(getCatalogDomain('unknown'), null);
assert.equal(getCatalogSelect('production', 'production_logs', ['id','amount']), 'id,amount');
assert.throws(() => getCatalogSelect('production', 'production_logs', ['id','shift_name']), /rejected unknown columns/);
assert.throws(() => getCatalogSelect('production', 'unknown_table', ['id']), /source is not registered/);
assert.deepEqual(findCatalogDomains(''), []);
console.log('PANDA data catalog tests passed');
