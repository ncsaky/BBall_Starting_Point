// PASS2-1213 (worker R, from the reviewer's check): with Auto minutes on, a player the GM pinned stays pinned while the
// Win now ↔ Youth slider moves more than once before Set. The first preview redraws the sliders; the second and Set
// must still send his number (they sent {} and the pin was lost without a word).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const planHelpers = (() => {
  const src = read('app-dashboard-blocks.js');
  return ['rotationPlanMinutes', 'rotationOffPlan', 'playerShutDown'].map((name) => src.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}\\n`))[0]).join('\n');
})();
const TODAY = '2029-11-25';
const player = (id, extra = {}) => ({id, name: `P ${id}`, position: 'SF', age: 25, is_starting_five: false, rotation_target_minutes: 20,
  plan_minutes: 20, overall: 72, health: {}, ...extra});

function setup() {
  const roster = [...'abcde'].map((id, i) => player(id, {is_starting_five: true, starting_slot: i + 1, plan_minutes: 32}))
    .concat([...'fgh'].map((id) => player(id, {plan_minutes: 26})));
  roster[0].rotation_user_set = true;
  roster[0].plan_minutes = 40;
  const dashboard = {current_date: TODAY, minutes_rule: {youth: 50, pins: {a: 40}}, starting_five: [], next_game_plan: null,
    rotation_plan_list: [], rotation: roster};
  const state = {depthViews: ['minutes'], data: {dashboard}, home: {save: {}}, rotationDraft: Object.fromEntries(roster.map((r) => [r.id, r.plan_minutes])),
    rotationLockedPlayerIds: new Set(['a']), currentSave: 's', rotationEdited: {last: null}};
  const handlers = {};
  const document = {addEventListener: (type, fn) => (handlers[type] ||= []).push(fn), querySelectorAll: () => [], querySelector: () => null, activeElement: null};
  const sent = [];
  const ctx = vm.createContext({state, document, window: {addEventListener() {}, innerWidth: 1000, innerHeight: 800}, globalThis: null,
    escapeHtml: (v) => String(v), escapeAttr: (v) => String(v), rosterRows: () => roster, rating: () => 70, isPlayerInjured: () => false,
    userTeam: () => 'WAS', teamLabel: () => 'WAS', savePayload: () => ({save: 's'}), showToast: () => {},
    ensureRotationDraft: () => {}, setTimeout: () => 0, clearTimeout: () => {}, requestAnimationFrame: () => 0,
    action: async (name, payload) => {
      sent.push([name, JSON.parse(JSON.stringify(payload))]);
      return {status: 'updated', plan_minutes: Object.fromEntries(roster.map((r) => [r.id, 30])), starting_five: {}, rotation: {rows: {}}};
    },
  });
  ctx.globalThis = ctx;
  vm.runInContext(planHelpers, ctx);
  vm.runInContext(read('home-depth.js'), ctx);
  const youth = (value) => handlers.change.forEach((fn) => fn({target: {value, matches: (s) => s === '[data-depth-rule]'}}));
  const set = () => handlers.click.forEach((fn) => fn({target: {closest: (s) => (s === '[data-depth-minutes]' ? {dataset: {depthMinutes: 'save'}} : null), matches: () => false}}));
  return {state, sent, youth, set};
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('Auto on: a pin survives two Win now / Youth moves and Set saves it', async () => {
  const {state, sent, youth, set} = setup();
  youth('60'); await tick(); await tick();
  assert.ok(state.rotationLockedPlayerIds.has('a'), 'still drawn as the GM\'s number after the first preview');
  assert.strictEqual(state.rotationDraft.a, 40);
  youth('70'); await tick(); await tick();
  set(); await tick(); await tick(); await tick();
  const previews = sent.filter(([name]) => name === 'preview_minutes_plan');
  assert.strictEqual(previews.length, 2);
  for (const [, payload] of previews) assert.deepStrictEqual(payload.pins, {a: 40});
  const saved = sent.find(([name]) => name === 'set_minutes_plan');
  assert.ok(saved, 'Set sends the plan');
  assert.strictEqual(saved[1].youth, 70);
  assert.deepStrictEqual(saved[1].pins, {a: 40});
});
