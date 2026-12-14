const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const modules = ['app-helpers', 'app-format', 'app-dashboard-blocks', 'home-depth'].map(name =>
  new vm.Script(fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui', name + '.js'), 'utf8'), {filename: name}));

// A youth rotation and an entirely different coach preference for the veterans.
function roster() {
  return [
    ['lead', 'PG', 33], ['guard', 'PG', 31], ['wing', 'SG', 30], ['forward', 'PF', 29], ['starter', 'C', 32],
    ['oboye', 'C', 22], ['big', 'PF', 19], ['backup', 'PG', 17], ['reserve', 'PG', 15], ['powell', 'SF', 12],
    ['sharpe', 'C', 0], ['vet', 'PF', 0], ['vet2', 'SF', 0],
  ].map(([id, position, plan_minutes], i) => ({
    id, name: id, position, plan_minutes, is_starting_five: i < 5, coach_plan_minutes: i > 10 ? 30 : 0,
  }));
}
function setup(rows = roster()) {
  const state = {data: {dashboard: {rotation: rows}}, rotationDraft: {}, rotationLockedPlayerIds: new Set()};
  const ctx = vm.createContext({state, setTimeout() {}, clearTimeout() {}});
  modules.forEach(script => script.runInContext(ctx));
  ctx.document = {querySelector: () => null, querySelectorAll: () => []};
  ctx.ensureRotationDraft(rows);
  function move(id, value) {
    const start = ctx.rotationDragStart(id);
    ctx.adjustRotationMinutes(id, value, start, rows);
    return ctx.HomeDepth.exchangeSides(rows, start, state.rotationDraft);
  }
  return {ctx, state, move};
}

test('the youth rotation survives a substitution and re-grabbing the same slider is reversible', () => {
  const {ctx, state, move} = setup();
  const original = {...state.rotationDraft};
  const [loss, gain] = move('sharpe', 14);
  assert.deepEqual({...state.rotationDraft}, {...original, sharpe: 14, oboye: 8});
  assert.equal(loss[0].row.id, 'oboye');
  assert.equal(loss[0].delta, -14);
  assert.equal(gain[0].delta, 14);
  ctx.HomeDepth.touched();
  assert.equal(ctx.HomeDepth.pending(), true);
  move('sharpe', 43);
  move('sharpe', 0);
  ctx.HomeDepth.touched();
  assert.deepEqual({...state.rotationDraft}, original);
  assert.equal(ctx.HomeDepth.pending(), false);
  assert.equal(state.rotationLockedPlayerIds.size, 0);
});

test('undo can take back either substitution without erasing the other', () => {
  for (const undo of ['sharpe', 'backup']) {
    const {ctx, state, move} = setup();
    const original = {...state.rotationDraft};
    move('sharpe', 14);
    move('backup', 21);
    ctx.HomeDepth.release(undo);
    const expected = undo === 'backup' ? {sharpe: 14, oboye: 8} : {backup: 21, reserve: 11};
    assert.deepEqual({...state.rotationDraft}, {...original, ...expected});
    ctx.HomeDepth.release(undo === 'backup' ? 'sharpe' : 'backup');
    assert.deepEqual({...state.rotationDraft}, original);
  }
});

test('a manual lock, an injured player and a contract-only player all keep their assignments', () => {
  const rows = roster();
  rows[5].rotation_user_set = true;
  rows[4].health = {status: 'out'};
  rows.push({id: 'out', position: 'C', plan_minutes: 0, out_reason: 'contract_only'});
  const {state, move} = setup(rows);
  move('sharpe', 12);
  assert.equal(state.rotationDraft.starter, 32);
  assert.equal(state.rotationDraft.oboye, 22);
  assert.equal(state.rotationDraft.big, 7);
  assert.equal(state.rotationDraft.out, 0);
  move('sharpe', 0);
  assert.deepEqual([...state.rotationLockedPlayerIds], ['oboye']);
});

test('a 222 minute roster accounts for all 18 unassigned minutes before cutting anyone', () => {
  const rows = roster();
  rows[5].plan_minutes -= 18;
  const {move, state} = setup(rows);
  const [loss, gain] = move('sharpe', 10);
  assert.equal(loss[0].label, 'Unassigned');
  assert.equal(loss[0].delta, -18);
  assert.equal(gain.length, 2);
  assert.equal(state.rotationDraft.oboye, 12);
  assert.equal(state.rotationDraft.sharpe, 10);
});

test('even a fully locked roster can give a reserve minutes and return every minute', () => {
  const rows = roster();
  rows.forEach(row => row.rotation_user_set = true);
  const {move, state} = setup(rows);
  const original = {...state.rotationDraft};
  const [loss, gain] = move('sharpe', 48);
  assert.match(loss[1].label, /others/);
  assert.equal(loss[0].delta + loss[1].delta, -48);
  assert.equal(gain[0].after, 48);
  move('sharpe', 0);
  assert.deepEqual({...state.rotationDraft}, original);
  assert.equal(state.rotationLockedPlayerIds.size, rows.length);
});

test('only the necessary minutes move, in whole minutes, across short and full rosters', () => {
  for (let n = 5; n <= 16; n++) {
    const rows = Array.from({length: n}, (_, i) => ({
      id: String(i), position: ['PG', 'SG-SF', 'F', 'PF', 'C'][i % 5], is_starting_five: i < 5,
      plan_minutes: Math.floor(240 / n) + Number(i < 240 % n), coach_plan_minutes: 33.5,
      rotation_user_set: i % 3 !== 0,
    }));
    const {ctx, state, move} = setup(rows);
    for (const row of rows) {
      const before = {...state.rotationDraft};
      for (const target of [0, 1, 17, 39, 48, before[row.id]]) {
        move(row.id, target);
        const draft = state.rotationDraft;
        assert.equal(Object.values(draft).reduce((a, b) => a + b, 0), 240);
        assert.equal(draft[row.id], n === 5 ? 48 : target);
        assert.ok(Object.values(draft).every(v => Number.isInteger(v) && v >= 0 && v <= 48));
        const displaced = rows.reduce((total, r) => total + Math.abs(draft[r.id] - before[r.id]), 0);
        assert.equal(displaced, 2 * Math.abs(draft[row.id] - before[row.id]));
      }
      ctx.HomeDepth.touched();
    }
  }
});

test('the Home slider previews a substitution, updates its totals in place and clears it on return', async () => {
  const {ctx, state} = setup();
  state.data.dashboard.minutes_rule = {youth: 80};
  const values = [{dataset: {}}, {dataset: {}}], totals = [{dataset: {}}, {dataset: {}}], moods = [{dataset: {}}, {dataset: {}}];
  let visible = false, reads = 0;
  const card = {
    style: {setProperty() {}}, setAttribute() {}, remove() { visible = false; },
    querySelectorAll: tag => tag === 'b' ? values : tag === 'em' ? moods : totals,
  };
  const rule = {classList: {toggle() {}}, querySelector: () => ({})};
  const auto = {checked: true, closest: () => rule};
  ctx.document = {
    createElement: () => card, body: {append() { visible = true; }},
    querySelectorAll: selector => selector.endsWith('[data-depth-rule-on]') ? [auto] : [],
  };
  ctx.window = {innerHeight: 800};
  ctx.wireCoachRestToggles = () => {};
  const panel = {querySelectorAll: selector => selector === '[data-minute-player]' ? inputs : []};
  const inputs = ['sharpe', 'oboye'].map(id => {
    const listeners = {}, attributes = {};
    const control = {dataset: {}, style: {setProperty() {}}, querySelector: () => null};
    return {
      dataset: {minutePlayer: id, minuteSaved: String(state.rotationDraft[id])},
      value: String(state.rotationDraft[id]), control, attributes,
      classList: {toggle() {}}, matches: () => true,
      closest: selector => selector.includes('.season-depth-panel') ? panel : selector === '.depth-minutes' ? control : null,
      getBoundingClientRect() { reads++; return {left: 200, top: 170, width: 80}; },
      setAttribute(key, val) { attributes[key] = val; }, removeAttribute(key) { delete attributes[key]; },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      fire(type) { return Promise.all(listeners[type].map(fn => fn())); },
    };
  });
  ctx.wireRotationMinuteInputs(panel);
  const [slider, other] = inputs;
  await slider.fire('pointerdown');
  for (const v of [3, 9, 14]) {
    slider.value = String(v);
    await slider.fire('input');
  }
  assert.equal(visible, true);
  assert.equal(reads, 1);
  assert.match(card.innerHTML, /oboye.*sharpe/s);
  assert.deepEqual(values.map(node => node.dataset.text), ['−14', '+14']);
  assert.deepEqual(totals.map(node => node.dataset.text), ['22 → 8 min', '0 → 14 min']);
  assert.equal(slider.control.dataset.change, '+14');
  assert.equal(other.control.dataset.change, '−14');
  assert.equal(other.attributes['aria-valuetext'], '8 minutes, 14 fewer than saved');
  await slider.fire('pointerup');
  await slider.fire('change');
  assert.equal(ctx.HomeDepth.pending(), true);
  assert.equal(auto.checked, true);   // PASS2-1213 (approved): Auto stays on; the player you move is pinned when you set it
  assert.equal(state.data.dashboard.minutes_rule.youth, 80);
  slider.value = '0';
  await slider.fire('input');
  await slider.fire('change');
  assert.equal(visible, false);
  assert.equal(other.control.dataset.change, undefined);
  assert.equal(other.attributes['aria-valuetext'], undefined);
  assert.equal(auto.checked, true);
  assert.equal(ctx.HomeDepth.pending(), false);
});
