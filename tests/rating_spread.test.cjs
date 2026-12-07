const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const context = vm.createContext({});
context.globalThis = context;
vm.runInContext(read('rating-spread.js'), context);
const R = context.RatingSpread;

const player = (id, overall) => ({id, name: id, overall, offense: overall, defense: overall});
const slide = {players: [player('a', 95.4), player('b', 77.1), player('c', 77.2), player('d', 62.9)], mine: ['b', 'c']};

test('equal ratings sit side by side on one line, better ratings higher, and your players get labels', () => {
  const plan = R.layout(slide, 1300, 640);
  assert.deepEqual([plan.low, plan.high], [60, 100]);
  assert.equal(plan.columns.length, 3);
  const dots = new Map(plan.columns[0].dots.map((d) => [d.player.id, d]));
  assert.equal(dots.get('b').y, dots.get('c').y);
  assert.notEqual(dots.get('b').x, dots.get('c').x);
  assert.ok(dots.get('a').y < dots.get('b').y && dots.get('b').y < dots.get('d').y);
  const [first, second] = plan.columns[0].labels;
  assert.ok(second.y - first.y >= 30, 'two labels never cover each other');
});

test('before your team, each band names one player on every column: the very top one, then the best-paid, never yours', () => {
  const field = {players: [['p1', 95, 50], ['p2', 94, 60], ['p3', 93, 10], ['p4', 78, 5], ['mine', 78, 99]]
    .map(([id, overall, salary]) => ({...player(id, overall), salary})), mine: ['mine']};
  const plan = R.layout(field, 1300, 640);
  for (const column of plan.columns) {
    assert.equal(column.examples.map((l) => l.dot.player.id).sort().join(), 'p1,p4');
  }
  assert.match(read('rating-spread.css'), /\.is-revealed \.rs-example \{ visibility: hidden/);
});

test('the bands name what an overall means', () => {
  assert.equal(R.tierOf(95), 'Superstar');
  assert.equal(R.tierOf(77), 'Starter');
  assert.equal(R.tierOf(64), 'Deep bench');
});

test('the Welcome puts the spread before the starting five and holds the sidebar on a new save', () => {
  assert.match(read('app-onboarding.js'), /slides\.push\(spread\);\s*if \(board\) slides\.push\(board\);/);
  assert.match(read('app-onboarding.js'), /present\(data, \{lock: auto\}\)/);
  assert.match(read('season-slideshow.js'), /setLock\(false\)/);
  assert.match(read('rating-spread.css'), /body\.welcome-locked \.pages-sidebar \{ pointer-events: none; \}/);
  assert.match(read('card-pages.js'), /keepSlideshow: document\.body\.classList\.contains\("welcome-locked"\)/);
  assert.match(read('index.html'), /rating-spread\.js\?v=[\s\S]*season-slideshow\.js\?v=/);
});
