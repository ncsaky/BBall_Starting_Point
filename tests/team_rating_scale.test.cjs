const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const context = vm.createContext({globalThis: {}});
context.globalThis = context;
vm.runInContext(read('team-rating.js'), context);
const T = context.TeamRating;

test('the best opening team reads in the mid 90s, the average team in the high 70s, order kept and uncapped', () => {
  assert.equal(T.format(66.2), '95');
  assert.equal(T.format(57), '78');
  assert.equal(T.format(null), '—');
  assert.equal(T.format(undefined), '—');
  const raw = [51.6, 53.6, 57, 61.4, 66.2, 72];
  const shown = raw.map((value) => T.display(value));
  assert.deepEqual([...shown].sort((a, b) => a - b), shown, 'a better engine rating is always a higher shown rating');
  assert.ok(shown[0] > 65);
  assert.ok(T.display(72) > 99, 'a better team than the scale was set on is not clipped');
  assert.ok(T.display(0) >= 1);
});

test('every screen that prints a team headline rating goes through the shared mapping', () => {
  assert.match(read('index.html'), /team-rating\.js\?v=/);
  assert.match(read('season-slideshow.js'), /teamOverall\(r\.overall\)/);
  assert.match(read('app-dashboard-blocks.js'), /<em>\$\{TeamRating\.format\(value\)\}<\/em>/);
  assert.match(read('app-phase-pages.js'), /TeamRating\.format\(metrics\.overall\)/);
  assert.match(read('app-phase-pages.js'), /TeamRating\.format\(value\)/);
  assert.match(read('app-trades.js'), /TeamRating\.display\(value\)/);
  assert.match(read('app-season-cards.js'), /TeamRating\.format\(value\) \} team rating|TeamRating\.format\(value\)\}\s*team rating/);
});
