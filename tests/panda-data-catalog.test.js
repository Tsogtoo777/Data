'use strict';

const assert = require('node:assert/strict');
const { DATA_CATALOG, findCatalogDomains, getCatalogDomain } = require('../panda-data-catalog');

assert.ok(DATA_CATALOG.production.tables.includes('production_logs'));
assert.ok(DATA_CATALOG.production.tables.includes('ets_daily_report_source_rows_v1'));
assert.ok(findCatalogDomains('PC4000-ийн 12 сарын үйлдвэрлэлийн бүтээл').includes('production'));
assert.ok(findCatalogDomains('операторын нэрээр бүтээл').includes('operators'));
assert.ok(findCatalogDomains('операторын нэрээр бүтээл').includes('production'));
assert.ok(findCatalogDomains('техникийн засварын зогсолт').includes('equipment_status'));
assert.ok(findCatalogDomains('BL64 блокийн түвшин').includes('locations'));
assert.equal(getCatalogDomain('unknown'), null);
assert.deepEqual(findCatalogDomains(''), []);
console.log('PANDA data catalog tests passed');
