'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('PANDA report inline script parses as valid JavaScript', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const scripts = Array.from(html.matchAll(/<script\\b[^>]*>([\\s\\S]*?)<\\/script>/gi));
  const pandaScript = scripts
    .map(match => match[1])
    .find(source => source.includes('const reportByCard=new WeakMap()'));

  assert.ok(pandaScript, 'PANDA report script should exist in index.html');
  assert.doesNotThrow(() => new vm.Script(pandaScript, { filename: 'index.html#panda-report' }));
});
