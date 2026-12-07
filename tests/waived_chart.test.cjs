const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

test('the payroll chart names whose waived salary each block is', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/app-dashboard-blocks.js'), 'utf8');
  const start = source.indexOf('function waivedSegments(');
  const end = source.indexOf('// Dialog title-bar icon');
  const context = {shortSeasonLabel: (s) => s};
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  const cap = {waived_items: [{player_id: 'p1', name: 'Damian Lillard', kind: 'Waived and stretched', amount_millions: 22.52, last_season: '2029-30'}]};
  const parts = context.waivedSegments(cap, 22.52);
  assert.equal(parts.length, 1);
  assert.match(parts[0].name, /Damian Lillard: waived and stretched salary, through 2029-30/);
  const withExtra = context.waivedSegments(cap, 27.52);
  assert.equal(withExtra.length, 2);
  assert.match(withExtra[1].name, /Other waived salary/);
  assert.equal(context.waivedSegments(cap, 0).length, 0);
});
