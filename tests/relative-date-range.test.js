'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { extractMongolianDateRange } = require('../production-archive-utils');

const TODAY = '2026-12-21';

test('recognizes today, yesterday and the day before yesterday', () => {
  assert.deepEqual(extractMongolianDateRange('өнөөдрийн өрмийн бүтээл', TODAY), {
    date_from: TODAY,
    date_to: TODAY
  });
  assert.deepEqual(extractMongolianDateRange('өчигдрийн засварын тайлан', TODAY), {
    date_from: '2026-12-20',
    date_to: '2026-12-20'
  });
  assert.deepEqual(extractMongolianDateRange('уржигдар болсон зогсолт', TODAY), {
    date_from: '2026-12-19',
    date_to: '2026-12-19'
  });
});

test('recognizes the current and previous calendar month', () => {
  assert.deepEqual(extractMongolianDateRange('энэ сарын бүтээл', TODAY), {
    date_from: '2026-12-01',
    date_to: TODAY
  });
  assert.deepEqual(extractMongolianDateRange('өмнөх сарын бүтээл', TODAY), {
    date_from: '2026-11-01',
    date_to: '2026-11-30'
  });
});

test('recognizes the current week and rolling seven days', () => {
  assert.deepEqual(extractMongolianDateRange('энэ долоо хоногийн мэдээлэл', '2026-12-23'), {
    date_from: '2026-12-21',
    date_to: '2026-12-23'
  });
  assert.deepEqual(extractMongolianDateRange('сүүлийн 7 хоногийн тайлан', TODAY), {
    date_from: '2026-12-15',
    date_to: TODAY
  });
});

test('keeps explicit day ranges and single dates inside relative months', () => {
  assert.deepEqual(extractMongolianDateRange('энэ сарын 1-10-ны бүтээл', TODAY), {
    date_from: '2026-12-01',
    date_to: '2026-12-10'
  });
  assert.deepEqual(extractMongolianDateRange('өмнөх сарын 10-ны засвар', TODAY), {
    date_from: '2026-11-10',
    date_to: '2026-11-10'
  });
  assert.deepEqual(extractMongolianDateRange('өмнөх сарын 1-нээс 10 хүртэл', TODAY), {
    date_from: '2026-11-01',
    date_to: '2026-11-10'
  });
});

test('extracts a month day when an equipment name comes first', () => {
  assert.deepEqual(
    extractMongolianDateRange('PC4000 9 сарын 9-нд ямар засвар хийсэн бэ', TODAY),
    { date_from: '2026-09-09', date_to: '2026-09-09' }
  );
});

test('handles previous month across a year boundary', () => {
  assert.deepEqual(extractMongolianDateRange('өмнөх сарын тайлан', '2027-01-10'), {
    date_from: '2026-12-01',
    date_to: '2026-12-31'
  });
});
