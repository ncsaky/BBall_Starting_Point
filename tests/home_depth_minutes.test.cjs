// Minute changes on Home's depth chart wait for "Set minutes", and nothing sims past them (user, 2026-12-07).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
// The minutes-plan helpers the chart shares with the rest of the page (app-dashboard-blocks.js).
const planHelpers = (() => {
  const src = read('app-dashboard-blocks.js');
  return ['rotationPlanMinutes', 'rotationOffPlan', 'playerShutDown'].map((name) => src.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}\\n`))[0]).join('\n');
})();

function advanceWith(depth) {
  const app = read('app-sim.js');
  const played = [];
  const scope = vm.createContext({
    HomeDepth: depth, state: {home: {save: {}}}, crypto: {randomUUID: () => 'id'},
    advanceSave: async () => { played.push(true); return {}; },
    maybeCelebrateChampion() {}, maybeOpenSeasonSlideshow() {},
  });
  vm.runInContext(app.slice(app.indexOf('async function advance('), app.indexOf('async function advanceSave(')), scope);
  return {scope, played};
}

test('a sim does not start while the choice about minute changes is not made', async () => {
  const {scope, played} = advanceWith({pending: () => true, guard: async () => false});
  await scope.advance({days: 7});
  assert.equal(played.length, 0);
});

test('the day clock holds rather than playing a day over unsaved minutes', async () => {
  const {scope, played} = advanceWith({pending: () => true, guard: async () => false});
  const outcome = await scope.advance({days: 1}, {quiet: true});
  assert.equal(outcome.held, 'minutes');
  assert.equal(played.length, 0);
});

test('with nothing waiting the day clock plays as before', async () => {
  const {scope, played} = advanceWith({pending: () => false});
  await scope.advance({days: 1}, {quiet: true});
  assert.equal(played.length, 1);
});

test('changes are waiting only when a slider really differs from what is saved', () => {
  const rows = [{id: 'a', rotation_target_minutes: 30}, {id: 'b', rotation_target_minutes: 18}];
  const state = {rotationDraft: {a: 30, b: 18}, depthMinutesPending: true, data: {dashboard: {}}};
  const scope = vm.createContext({state, rosterRows: () => rows, isPlayerInjured: () => false, playerIsResting: () => false, escapeHtml: String});
  vm.runInContext(planHelpers, scope);
  vm.runInContext(read('home-depth.js'), scope);
  assert.equal(scope.HomeDepth.pending(), false);
  state.rotationDraft = {a: 22, b: 26};
  assert.equal(scope.HomeDepth.pending(), true);
  state.depthMinutesPending = false;
  assert.equal(scope.HomeDepth.pending(), false);
});

test('only the depth chart waits: its sliders do not save on release, and Set also moves the starters', () => {
  const blocks = read('app-dashboard-blocks.js');
  assert.match(blocks, /closest\("\.season-depth-panel, \[data-depth-mini\]"\) && globalThis\.HomeDepth\?\.touched\) \{ globalThis\.HomeDepth\.touched\(\); return; \}/);
  assert.match(blocks, /update_starters: options\.starters === true/);
  assert.match(read('home-depth.js'), /saveRotationMinutes\(\{quiet: true, light: true, starters: true\}\)/);
});

test('a previewed minutes rule waits to be set, and a new day drops it', () => {
  const state = {rotationDraft: {}, data: {dashboard: {current_date: '2027-01-31'}}, depthPlan: {mode: 'rule', youth: 60, date: '2027-01-31'}};
  const scope = vm.createContext({state, rosterRows: () => [], escapeHtml: String});
  vm.runInContext(planHelpers, scope);
  vm.runInContext(read('home-depth.js'), scope);
  assert.equal(scope.HomeDepth.pending(), true);
  state.data.dashboard.current_date = '2027-02-01';
  assert.equal(scope.HomeDepth.pending(), false);
});

test('the rule is only previewed until it is set, and setting it counts as changing the save', () => {
  const depth = read('home-depth.js');
  assert.match(depth, /action\("preview_minutes_plan"/);
  assert.match(depth, /action\("set_minutes_plan"/);
  // A game server from before the rule sends no minutes_rule: the controls stay hidden.
  assert.match(depth, /minutes_rule === undefined\) return ""/);
  for (const file of ['app.js', 'smooth.js']) assert.match(read(file), /"set_minutes_plan"/);
  assert.doesNotMatch(read('smooth.js'), /"preview_minutes_plan"/);
});

test('the chart draws with starters, bench and the rule controls', () => {
  const rows = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, index) => ({id, name: id, position: 'PG', is_starting_five: index < 5, starting_slot: index + 1, rotation_target_minutes: 30}));
  const state = {rotationDraft: {}, rotationLockedPlayerIds: new Set(), data: {dashboard: {current_date: '2027-01-31', minutes_rule: null}}};
  const blank = () => '';
  const scope = vm.createContext({
    state, rosterRows: () => rows, escapeHtml: String, escapeAttr: String, contractSeasons: () => ['2026-27'], rating: () => 70,
    isPlayerInjured: () => false, playerIsResting: () => false, playerHeadshotMarkup: blank, playerInjuryStatusMarkup: blank,
    seasonMinuteOverall: blank, seasonMinuteRoleLine: blank, playerRestButtonMarkup: blank, seasonFatigueCell: blank,
    contractOptionFor: () => null, playerRatingBarStyle: blank,
  });
  vm.runInContext(planHelpers, scope);
  vm.runInContext(read('home-depth.js'), scope);
  const html = scope.HomeDepth.markup(rows, true);
  assert.equal(html.match(/class="depth-starter-tile"/g).length, 5);
  assert.equal(html.match(/class="depth-row"/g).length, 1);
  assert.match(html, /data-depth-rule-on>/);
  assert.match(html, /data-depth-rule [^>]*disabled/);
  delete state.data.dashboard.minutes_rule;
  assert.doesNotMatch(scope.HomeDepth.markup(rows, true), /data-depth-rule/);
});
