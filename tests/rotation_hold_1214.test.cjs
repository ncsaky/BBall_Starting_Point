// Pass 3 (Dec 14), worker R3: the rotation chart holds still while it has the wheel, and "Click to scroll" means only that.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const {wheelPlan, veilFor, GESTURE_GAP} = require(path.join(gui, 'rotation-hold.js'));

// A trackpad swipe as the browser delivers it: events every ~16 ms, then a tail of shrinking pushes after the finger lifts.
function swipe({dx, dy, steps = 12, tail = 40, fits, overBody = true, start = 1000}) {
  let lock = null, now = start;
  const results = [];
  for (let i = 0; i < steps + tail; i++) {
    const f = i < steps ? 1 : Math.pow(0.9, i - steps + 1);
    const plan = wheelPlan({held: true, overBody, fits, dx: dx * f, dy: dy * f, lock, now});
    lock = plan.lock;
    results.push(plan);
    now += 16;
  }
  return results;
}

test('while the chart holds the wheel, a sideways swipe never reaches the strip, even when the chart has nothing to scroll', () => {
  for (const fits of [true, false]) {
    for (const plan of swipe({dx: 50, dy: 0, fits})) {
      assert.equal(plan.handle, true);
      assert.equal(plan.prevent, true);
      assert.equal(plan.scrollBy, 0);
    }
  }
});

test('a diagonal swipe and its long tail follow the first direction and never nudge the other way', () => {
  const sideways = swipe({dx: 40, dy: 12, fits: false});
  assert.ok(sideways.every((plan) => plan.handle && plan.prevent && plan.scrollBy === 0));
  const down = swipe({dx: 12, dy: 40, fits: false});
  assert.ok(down.every((plan) => plan.handle && plan.prevent && plan.scrollBy > 0), 'a mostly-down swipe scrolls the chart by hand and cancels the sideways part');
});

test('a tail that drifts across the other axis keeps the direction the swipe began with', () => {
  let lock = null;
  const first = wheelPlan({held: true, overBody: true, fits: false, dx: 0, dy: 30, lock, now: 100});
  lock = first.lock;
  const drift = wheelPlan({held: true, overBody: true, fits: false, dx: 9, dy: 2, lock, now: 116});
  assert.equal(drift.scrollBy, 2, 'still an up-and-down gesture: only its vertical part moves the chart');
  assert.equal(drift.prevent, true);
});

test('straight up and down over the chart is left to the browser, and nothing else moves the strip', () => {
  const plans = swipe({dx: 0, dy: 40, fits: false, overBody: true});
  assert.ok(plans.every((plan) => plan.handle && !plan.prevent && plan.scrollBy === 0));
  const away = swipe({dx: 0, dy: 40, fits: false, overBody: false});
  assert.ok(away.every((plan) => plan.handle && plan.prevent && plan.scrollBy > 0), 'pointer off the chart: the chart still scrolls by hand');
  const nothing = swipe({dx: 0, dy: 40, fits: true});
  assert.ok(nothing.every((plan) => plan.handle && plan.prevent && plan.scrollBy === 0), 'nothing to scroll: the wheel is still the chart\'s, not the strip\'s');
});

test('a gesture ends after a pause: the next one picks its own direction', () => {
  let plan = wheelPlan({held: true, overBody: true, fits: true, dx: 30, dy: 0, lock: null, now: 0});
  assert.equal(plan.lock.axis, 'x');
  plan = wheelPlan({held: true, overBody: true, fits: false, dx: 0, dy: 30, lock: plan.lock, now: GESTURE_GAP + 50});
  assert.equal(plan.lock.axis, 'y');
});

test('not holding the wheel, or pinch-zooming, the chart takes nothing', () => {
  assert.equal(wheelPlan({held: false, overBody: true, fits: false, dx: 50, dy: 0}).handle, false);
  assert.equal(wheelPlan({held: true, overBody: true, fits: false, dx: 0, dy: 5, zoom: true}).handle, false);
});

test('the veil covers its own area, keeps it while the pointer is inside, and gives way to what acts at once', () => {
  const body = {name: 'chart'};
  assert.equal(veilFor({area: body}), body);
  assert.equal(veilFor({area: null, over: body, inside: true}), body, 'the veiled area ignores the pointer: its parent is under it, the veil stays');
  assert.equal(veilFor({area: null, over: body, inside: false}), null, 'the pointer left');
  assert.equal(veilFor({area: body, direct: true}), null, 'a slider, box, menu or contract figure acts on its first press');
  assert.equal(veilFor({area: null, over: body, inside: true, direct: true}), null);
});

test('card-pages and the chart share one list of what acts on its first press', () => {
  const cards = read('card-pages.js');
  const depth = read('home-depth.js');
  const direct = cards.match(/const DIRECT = "([^"]+)"/)[1];
  assert.ok(depth.includes(`closest?.("${direct}")`), 'home-depth.js must use the same list as card-pages.js DIRECT');
  assert.ok(read('card-pages.css').includes(':is(input, select, label, summary, .season-minute-rest, .depth-release, .depth-deal, [data-fa-edge] button, [data-fa-renounce]) { pointer-events: auto; }'));
});

test('the veiled area ignores the pointer, so the veil is the only hover effect', () => {
  const css = read('card-pages.css');
  assert.match(css, /\.is-veiled \{ pointer-events: none; \}/);
  const veil = css.match(/\.scroll-veil \{[^}]*\}/)[0];
  assert.match(veil, /pointer-events: none/);
});

test('the tabs sit above the scrolling part of the chart, and the chart keeps its screen lined up while it holds the wheel', () => {
  const depth = read('home-depth.js');
  assert.ok(depth.indexOf('${scopeBar(editable)}') < depth.indexOf('<div class="depth-body">'), 'the tab row is not inside the scrolling body');
  assert.match(depth, /function keepLined/);
  assert.match(depth, /RotationHold\.wheelPlan/);
  assert.ok(read('index.html').indexOf('rotation-hold.js') < read('index.html').indexOf('card-pages.js'), 'the helper loads before its users');
});
