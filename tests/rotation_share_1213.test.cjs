// PASS2-1213 (worker R): the Minutes chart shares what the GM's numbers leave exactly as the game does
// (rotation_plans.share_minutes / whole_minutes; tests/test_rotation_plans_1213.py checks the same cases in Python).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui', 'home-depth.js'), 'utf8');
const grab = (name) => src.match(new RegExp(`  function ${name}\\([\\s\\S]*?\\n  }\\n`))[0];
const scope = vm.createContext({});
vm.runInContext(`${grab('shareMinutes')}\n${grab('wholeMinutes')}\nthis.shareMinutes = shareMinutes; this.wholeMinutes = wholeMinutes;`, scope);

const BASE = {a: 36, b: 30, c: 31, d: 33, e: 31, f: 26, g: 13, h: 28, i: 12};
const CAPS = {d: 33, e: 31};

test('a pinned player keeps his number, the eased-in players hold their cap, and the total is 240', () => {
  const {minutes, over, short} = scope.shareMinutes(BASE, {a: 30, i: 9}, CAPS);
  assert.equal(over, 0);
  assert.equal(short, 0);
  const whole = scope.wholeMinutes(minutes, 240);
  assert.deepEqual({...whole}, {a: 30, b: 32, c: 33, d: 33, e: 31, f: 28, g: 14, h: 30, i: 9});
  assert.equal(Object.values(whole).reduce((s, v) => s + v, 0), 240);
});

test('numbers that cannot fit are reported, not forced', () => {
  const base = Object.fromEntries('abcdef'.split('').map((id) => [id, 40]));
  const pins = Object.fromEntries('abcdef'.split('').map((id) => [id, 45]));
  assert.equal(Math.round(scope.shareMinutes(base, pins, {}).over), 30);
  assert.equal(Math.round(scope.shareMinutes({a: 30, b: 30}, {a: 48}, {}).short), 144);
});

test('with no numbers of yours the chart shows the coach plan unchanged', () => {
  const {minutes} = scope.shareMinutes(BASE, {}, CAPS);
  assert.deepEqual({...scope.wholeMinutes(minutes, 240)}, BASE);
});
