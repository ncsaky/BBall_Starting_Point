const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const context = vm.createContext({});
context.globalThis = context;
vm.runInContext(read('rating-outlook.js'), context);
vm.runInContext(read('rating-spread.js'), context);
const O = context.RatingOutlook;
const R = context.RatingSpread;

const player = (id, overall) => ({id, name: id, overall, offense: overall, defense: overall});
const slide = {players: [player('a', 90), player('mine', 75)]};
const data = {seasons: ['2026-27', '2027-28', '2028-29'], paths: {a: [90, 89, 88], mine: [75, 77, 79]},
  team: {mine: [{low: 75, overall: 75, high: 75}, {low: 73, overall: 77, high: 80}, {low: 72, overall: 79, high: 84}]}};

test('every player gets a point in each season and only yours get a name and a range', () => {
  const base = R.layout(slide, 1300, 640);
  const plan = O.layout(base, slide, data, 1300, 640);
  assert.equal(plan.points.get('a').length, 3);
  assert.equal(plan.mine.map((m) => m.id).join(), 'mine');
  const [m] = plan.mine;
  assert.ok(m.high[2].y < m.dots[2].y && m.low[2].y > m.dots[2].y);
  assert.ok(plan.columnX[0] < plan.columnX[1] && plan.columnX[2] < plan.labelX);
});

test('this season stays exactly the spread\'s Overall column and later columns use the same dot size', () => {
  const base = R.layout(slide, 1300, 640);
  const plan = O.layout(base, slide, data, 1300, 640);
  for (const dot of base.columns[0].dots) {
    const [now] = plan.points.get(dot.player.id);
    assert.deepEqual([now.x, now.y], [dot.x, dot.y]);
  }
  assert.equal(plan.columnX[0], base.columns[0].x);
  assert.equal(plan.size, base.size);
  // One line length for every column, whatever each season's best and worst are.
  const added = O.markup(plan, data, 1300, 640, {color: () => '#fff'});
  for (const markup of [added, R.svg(slide, 1300, 640, () => '#fff')]) {
    const spines = [...markup.matchAll(/class="rs-spine"[^>]* y1="([\d.]+)" y2="([\d.]+)"/g)].map((m) => `${m[1]} ${m[2]}`);
    assert.ok(spines.length && spines.every((s) => s === base.spine.join(' ')), spines.join());
  }
  assert.deepEqual([...plan.leaves.keys()].join(), 'a');
});

test('a range opens from the line', () => {
  const [m] = O.layout(R.layout(slide, 1300, 640), slide, data, 1300, 640).mine;
  assert.notEqual(O.cone(m, 0), O.cone(m, 1));
  const closed = O.cone(m, 0).match(/-?[\d.]+ -?[\d.]+/g);
  assert.equal(closed.slice(0, 3).join(), closed.slice(3).reverse().join());
});

test('the Welcome asks the game for the projection and the slideshow steps through to it', () => {
  assert.match(read('app-onboarding.js'), /loadOutlook: \(\) => action\("league_outlook", savePayload\(\)\)/);
  assert.match(read('season-slideshow.js'), /isAhead\(steps\[within\]\)\) return showOutlook\(slide, true\)/);
  assert.equal(O.STAGES.join(), 'years,team,ranges');
  assert.ok(read('index.html').indexOf('rating-outlook.js') < read('index.html').indexOf('season-slideshow.js'));
});
