'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { hourRange, segmentsForHour, segmentForAssignment } = require('../drill-production-block-segments');
const assignments = [
  { id:49, equipment_id:410, block_code:'BL65', level_name:'980', started_at:'2026-12-21T23:00:00.000Z', ended_at:'2026-12-22T02:30:00.000Z' },
  { id:50, equipment_id:410, block_code:'BL66', level_name:'980', started_at:'2026-12-22T02:30:00.000Z', ended_at:null }
];
test('splits 10:00–11:00 into BL65 and BL66 at 10:30',()=>{
 const result=segmentsForHour(assignments,410,'2026-12-22',10);
 assert.equal(result.has_overlap,false);
 assert.deepEqual(result.segments.map(x=>[x.assignment.block_code,x.start_label,x.end_label,x.minutes]),
  [['BL65','10:00','10:30',30],['BL66','10:30','11:00',30]]);
 assert.equal(segmentForAssignment(assignments,410,'2026-12-22',10,50).start_label,'10:30');
});
test('keeps a complete hour in one block when there is no transfer',()=>{
 const result=segmentsForHour(assignments,410,'2026-12-22',11);
 assert.equal(result.segments.length,1);
 assert.equal(result.segments[0].assignment.block_code,'BL66');
 assert.equal(result.segments[0].minutes,60);
});
test('returns no segment when the equipment has no active block',()=>{
 assert.equal(segmentsForHour(assignments,410,'2026-12-22',6).segments.length,0);
});
test('detects overlapping assignment history and prevents ambiguous allocation',()=>{
 const overlapping=[
  {id:1,equipment_id:410,block_code:'BL65',level_name:'980',started_at:'2026-12-22T01:00:00Z',ended_at:'2026-12-22T03:00:00Z'},
  {id:2,equipment_id:410,block_code:'BL66',level_name:'980',started_at:'2026-12-22T02:00:00Z',ended_at:null}
 ];
 assert.equal(segmentsForHour(overlapping,410,'2026-12-22',10).has_overlap,true);
});
test('interprets production slots in Ulaanbaatar time, including midnight',()=>{
 const range=hourRange('2026-12-22',0);
 assert.equal(new Date(range.start_ms).toISOString(),'2026-12-21T16:00:00.000Z');
 assert.equal(new Date(range.end_ms).toISOString(),'2026-12-21T17:00:00.000Z');
});
