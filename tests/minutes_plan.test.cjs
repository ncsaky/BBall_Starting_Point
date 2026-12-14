// The minutes plan on screen (UI notes Dec 11): the sliders hold each player's minutes with everyone available, so a
// player who is out keeps his (and they can be changed for when he is back); a player the coach shut down for the season
// says so and is brought back from his zZ menu; out players' sliders line up with everyone's.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const app = require('./app_source.cjs')();

function extract(name) {
  const start = app.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `${name} not found`);
  const next = app.indexOf('\nfunction ', start + 1);
  return app.slice(start, next);
}

const injured = {status: 'out', label: 'Ankle'};
const isPlayerInjured = (health) => health?.status === 'out';

function draftScope(rows, extra = {}) {
  const ctx = {state: {rotationDraft: {}, rotationLockedPlayerIds: new Set(), data: {dashboard: {current_date: '2028-03-08'}}},
    isPlayerInjured, clampNumber: (v, lo, hi) => Math.min(hi, Math.max(lo, v)), rating: () => 60, ...extra};
  vm.createContext(ctx);
  for (const name of ['ensureRotationDraft', 'rotationPlanMinutes', 'rotationOffPlan', 'playerShutDown', 'rebalanceInjuredRotationDraft',
    'autofillRotationDraft']) vm.runInContext(extract(name), ctx);
  ctx.ensureRotationDraft(rows);
  return ctx;
}

test('the sliders start from the plan: an injured player keeps his minutes, one out for good gives his up', () => {
  const plan = {a: 36, hurt: 30, b: 34, c: 34, d: 32, e: 30, f: 24, g: 20};
  const rows = Object.entries(plan).map(([id, minutes]) => ({id, plan_minutes: minutes, rotation_target_minutes: id === 'hurt' ? 0 : minutes + 4,
    rotation_user_set: true, ...(id === 'hurt' ? {out_reason: 'injury', health: injured} : {})}));
  const ctx = draftScope(rows);
  assert.deepEqual({...ctx.state.rotationDraft}, plan, 'the plan, not tonight');
  assert.ok(ctx.state.rotationLockedPlayerIds.has('hurt'), 'his minutes stay yours while he is out');
  // A player out for good (a contract only) is never in the plan: his minutes go to the others.
  const gone = draftScope([...rows, {id: 'gone', plan_minutes: 12, out_reason: 'contract_only', health: injured}]);
  assert.equal(gone.state.rotationDraft.gone, 0);
  assert.equal(gone.state.rotationDraft.hurt, 30);
});

test('handing players back to the coach fills them from his full-strength minutes, the injured included', () => {
  const coach = {hurt: 30, c: 34, d: 34, e: 32, f: 30, g: 24, h: 16};
  const rows = [{id: 'a', plan_minutes: 40, rotation_user_set: true}].concat(Object.entries(coach).map(([id, minutes]) => ({id, plan_minutes: 0,
    coach_plan_minutes: minutes, automatic_minutes_projection: id === 'hurt' ? 0 : minutes + 5, ...(id === 'hurt' ? {out_reason: 'injury', health: injured} : {})})));
  const ctx = draftScope(rows);
  ctx.state.rotationDraft = Object.fromEntries(rows.map((row) => [row.id, row.id === 'a' ? 40 : 0]));
  ctx.state.rotationLockedPlayerIds = new Set(['a']);
  ctx.autofillRotationDraft(rows);
  const draft = ctx.state.rotationDraft;
  assert.equal(Object.values(draft).reduce((sum, value) => sum + value, 0), 240);
  assert.ok(Math.abs(draft.hurt - 30) <= 2, `the coach gives the injured player his full-strength share (${draft.hurt})`);
});

function chart(rows) {
  const state = {depthViews: ['minutes'], data: {dashboard: {current_date: '2028-03-08', minutes_rule: null}}, home: {save: {pending_counts: {}}},
    rotationDraft: {}, rotationLockedPlayerIds: new Set()};
  const blank = () => '';
  const scope = vm.createContext({
    state, rosterRows: () => rows, escapeHtml: String, escapeAttr: String, contractSeasons: () => ['2027-28'], rating: () => 70,
    isPlayerInjured, playerIsResting: (row) => Boolean(row.health?.user_rest), playerHeadshotMarkup: blank, playerInjuryStatusMarkup: blank,
    injuryGamesRemaining: () => 4, seasonMinuteOverall: blank, seasonMinuteRoleLine: blank, seasonFatigueCell: () => '<span class="season-fatigue"></span>',
    playerRestButtonMarkup: (row) => `<button class="season-minute-rest" data-minute-rest-player="${row.id}">zZ</button>`,
    contractOptionFor: () => null, playerRatingBarStyle: blank, setTimeout: () => 0,
  });
  for (const name of ['rotationPlanMinutes', 'rotationOffPlan', 'playerShutDown']) vm.runInContext(extract(name), scope);
  vm.runInContext(read('home-depth.js'), scope);
  return scope.HomeDepth.markup(rows, true);
}

test('out players keep a slider with their minutes; why they are out sits where the fatigue meter does', () => {
  const rows = ['a', 'b', 'c', 'd', 'e'].map((id, index) => ({id, name: id, position: 'PG', is_starting_five: true, starting_slot: index + 1, plan_minutes: 34}))
    .concat([
      {id: 'hurt', name: 'Hurt', position: 'SF', plan_minutes: 28, rotation_target_minutes: 0, out_reason: 'injury', health: injured},
      {id: 'shut', name: 'Shut', position: 'SG', plan_minutes: 16, rotation_target_minutes: 0, out_reason: 'shutdown', health: {status: 'ok', shutdown: {since: '2028-03-01'}}},
      {id: 'gone', name: 'Gone', position: 'C', plan_minutes: 0, out_reason: 'contract_only', health: injured},
    ]);
  const html = chart(rows);
  const cell = (id) => { const start = html.indexOf(`data-depth-id="${id}"`); return html.slice(start, html.indexOf('</li>', start)); };
  assert.match(cell('hurt'), /data-minute-player="hurt"[^>]*>[\s\S]*data-v="28"[\s\S]*<b class="depth-out" style="color:var\(--gm-bad\)" title="[^"]*28 minutes[^"]*">on return<\/b><button type="button" class="season-minute-rest depth-rest-slot" tabindex="-1" aria-hidden="true" disabled>zZ<\/button>/);
  assert.match(cell('shut'), /data-v="16"[\s\S]*<b class="depth-out" style="color:var\(--gm-accent\)" title="[^"]*">if recalled<\/b><button class="season-minute-rest" data-minute-rest-player="shut">zZ/);
  assert.match(cell('shut'), /Shut down for the season · coach's call/);
  assert.doesNotMatch(cell('gone'), /data-minute-player/, 'out for good: no slider');
  const css = read('home-depth.css');
  assert.match(css, /> \.season-fatigue,\n[^\n]*> \.depth-minutes \+ b\.depth-out \{ flex: none; min-width: 64px; \}/, 'the reason takes the fatigue meter\'s width');
  assert.match(css, /\.depth-rest-slot \{ visibility: hidden; pointer-events: none; \}/);
});

test('a shut-down player\'s zZ menu brings him back, and one brought back can be handed to the coach again', () => {
  const menus = [];
  const make = () => ({className: '', innerHTML: '', style: {}, offsetWidth: 100, offsetHeight: 80, setAttribute() {},
    querySelectorAll: () => [], querySelector: () => null, contains: () => false});
  const rows = [{id: 'tre', name: 'Tre', health: {status: 'ok', shutdown: {since: '2028-03-01'}}},
    {id: 'kept', name: 'Kept', health: {status: 'ok', shutdown_lifted: true}}];
  const ctx = {state: {data: {dashboard: {}}}, rosterRows: () => rows, isPlayerInjured, escapeHtml: String, escapeAttr: String,
    coachRestsPlayers: () => false, restGamesLabel: (n) => `${n} games`, closeRestMenu() {}, setTimeout() {}, window: {innerWidth: 999, innerHeight: 999},
    document: {createElement: () => { const node = make(); menus.push(node); return node; }, body: {append() {}}, addEventListener() {}}};
  vm.createContext(ctx);
  for (const name of ['playerShutDown', 'openRestMenu']) vm.runInContext(extract(name), ctx);
  const button = (id) => ({dataset: {minuteRestPlayer: id}, getBoundingClientRect: () => ({right: 200, bottom: 100})});
  ctx.openRestMenu(button('tre'));
  assert.match(menus[0].innerHTML, /^<strong>Shut down for the season<\/strong><button type="button" role="menuitem" data-rest-keep="1"[^>]*>Bring him back<\/button>$/);
  ctx.openRestMenu(button('kept'));
  assert.match(menus[1].innerHTML, /<strong>You brought him back<\/strong><button type="button" role="menuitem" data-rest-undo="1"[^>]*>Let the coach decide<\/button>/);
  assert.match(menus[1].innerHTML, /data-rest-games="1"/, 'and he can still be rested by you');
});
