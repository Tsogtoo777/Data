'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  verifyWrittenShiftRows,
  rowRangeLabel
} = require('../daily-report-stoppage-core');

test('verifies every repair stoppage row written into the selected Excel shift', () => {
  const actualRows = Array.from({length:11},(_,i)=>2341+i);
  const fields = new Map(actualRows.map(row=>[row,{
    C:'PC4000',
    F:'Гидрийн шланк',
    H:'Гидрийн шланк | ЭЦС',
    I:'2026-12-21 13:00',
    J:'2026-12-21 14:00'
  }]));
  const result=verifyWrittenShiftRows({
    sheet:'Засварын зогсолт',
    actualRows,
    writtenRows:actualRows,
    expectedRows:11,
    readCell:(row,column)=>fields.get(row)?.[column]??''
  });
  assert.deepEqual(result,{count:11,firstRow:2341,lastRow:2351});
  assert.equal(rowRangeLabel(result,'K'),'A2341:K2351');
});

test('rejects a repair stoppage export when the actual workbook rows are missing', () => {
  assert.throws(()=>verifyWrittenShiftRows({
    sheet:'Засварын зогсолт',
    actualRows:[],
    writtenRows:[2341,2342],
    expectedRows:2,
    readCell:()=>''
  }),/2 мөр бичих ёстой ч Excel-д 0 мөр баталгаажлаа/);
});

test('rejects repair rows with a blank ERP reason or missing time', () => {
  const actualRows=[2341];
  const values={C:'PC4000',F:'Гидрийн шланк',H:'',I:'2026-12-21 13:00',J:'2026-12-21 14:00'};
  assert.throws(()=>verifyWrittenShiftRows({
    sheet:'Засварын зогсолт',
    actualRows,
    writtenRows:actualRows,
    expectedRows:1,
    readCell:(row,column)=>values[column]??''
  }),/H багана хоосон/);
});

test('rejects rows that exist in the workbook but were not written by this export', () => {
  assert.throws(()=>verifyWrittenShiftRows({
    sheet:'Засварын зогсолт',
    actualRows:[2341,2342],
    writtenRows:[2341],
    expectedRows:2,
    readCell:()=> 'OK'
  }),/2 мөр бичих ёстой ч экспорт 1 мөр бичсэн байна/);
});

test('verifies operating stoppage rows using the operating sheet columns', () => {
  const result=verifyWrittenShiftRows({
    sheet:'Ашиглалт зогсолт',
    actualRows:[2501],
    writtenRows:[2501],
    expectedRows:1,
    readCell:(row,column)=>({C:'CAT 16M-01',E:'Төлөвлөгөөний дагуу ажиллахгүй',F:'2026-12-21 07:00',G:'2026-12-21 08:00'})[column]??''
  });
  assert.deepEqual(result,{count:1,firstRow:2501,lastRow:2501});
  assert.equal(rowRangeLabel(result,'I'),'A2501:I2501');
});

test('labels an empty result safely', () => {
  assert.equal(rowRangeLabel({count:0,firstRow:null,lastRow:null},'K'),'мөргүй');
});
