// PASS2-1213 (worker R): the Minutes chart during a sim and a plan's five. On a day the next game changes, the sim's
// live event carries each row's next-game fields plus the next game and the plans (save.simulation_next_game_progress);
// HomeDepth.live merges them so the Next game tab moves on to the new game. A plan's tab starts the five the server
// chose for that plan's absences, and the players it leaves out sit below the rotation.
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
const player = (id, extra = {}) => ({id, name: `First ${id.toUpperCase()}`, position: 'SF', age: 25, height_inches: 79,
  is_starting_five: false, rotation_target_minutes: 20, plan_minutes: 20, overall: 72, offense: 72, defense: 70, health: {}, ...extra});

function setup({nextPlan = null, plans = [], scope = 'healthy'} = {}) {
  const roster = [...'abcde'].map((id, i) => player(id, {is_starting_five: true, starting_slot: i + 1, plan_minutes: 32}))
    .concat([...'fgh'].map((id) => player(id, {plan_minutes: 26})));
  const dashboard = {current_date: TODAY, next_games: [{date: '2029-11-26'}], minutes_rule: null,
    starting_five: [...'abcde'].map((id, i) => ({slot: i + 1, player_id: id})), next_game_plan: nextPlan, rotation_plan_list: plans,
    rotation: roster};
  const state = {depthViews: ['minutes'], data: {dashboard, cutdown: null}, home: {save: {pending_counts: {}}}, rotationDraft: {},
    rotationScope: scope, rotationScopeKey: `|${TODAY}`, currentSave: ''};
  const ctx = vm.createContext({
    state, escapeHtml: (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'),
    escapeAttr: (v) => String(v ?? '').replace(/"/g, '&quot;'),
    rosterRows: () => roster, rating: (row, key) => row[key], isPlayerInjured: (h) => h?.status === 'injured',
    playerIsResting: () => false, injuryGamesRemaining: () => null, playerInjuryStatusMarkup: () => '',
    playerHeadshotMarkup: () => '<img>', seasonMinuteOverall: (row) => `<span class="season-minute-ovr"><em>${row.overall}</em></span>`,
    overallTodayMarkup: ({today}) => `<span class="season-minute-ovr"><em>${today}</em></span>`,
    playerRatingBarStyle: (value) => `--rating-ink:ink${value}`, seasonMinuteRoleLine: () => '', seasonFatigueCell: () => '<span class="season-fatigue"></span>',
    playerRestButtonMarkup: (row) => `<button class="season-minute-rest" data-minute-rest-player="${row.id}">zZ</button>`,
    shortSeasonLabel: (v) => String(v).slice(2), contractSeasons: () => ['2029-30'], contractOptionFor: () => null, money: (v) => `$${v}M`,
    compactPos: (v) => String(v).toUpperCase(), heightFromRow: () => '', userTeam: () => 'WAS', teamLabel: () => 'WAS', preseasonRosterViewOpen: () => false,
    cutdownChoicesFor: () => ({}), cutdownSelectionSummary: () => ({required: 0, releasing: 0, moving: 0}), cutdownFootMarkup: () => '',
    cutdownGuaranteeText: () => '', cutdownReleaseText: () => '', cutdownDecisionCell: () => '', setTimeout: () => 0, document: undefined,
  });
  vm.runInContext(planHelpers, ctx);
  vm.runInContext(read('home-depth.js'), ctx);
  const starters = (html) => [...html.matchAll(/class="depth-starter-tile[^"]*" data-depth-id="([^"]+)"/g)].map((m) => m[1]);
  const outGroup = (html) => { const at = html.indexOf('depth-missing'); return at < 0 ? [] : [...html.slice(at).matchAll(/data-depth-id="([^"]+)"/g)].map((m) => m[1]); };
  return {ctx, state, roster, dashboard, starters, outGroup};
}
const nextGame = (id, opponent, five, minutes) => ({game: {id, date: '2029-11-26', opponent, home: true, tonight: false}, five,
  limited: {}, rust: {}, pins: {}, plan: null, choices: [], picked: null, _minutes: minutes});

test('a day with no change carries no next-game fields and leaves the chart alone', () => {
  const {ctx, roster} = setup({nextPlan: nextGame('g1', 'ATL', [...'abcde'], {})});
  roster[0].next_minutes = 33;
  assert.strictEqual(ctx.HomeDepth.live({date: TODAY, rotation: [{id: 'a', games: 3}]}), false);
  assert.strictEqual(roster[0].next_minutes, 33);
});

test('after your game the Next game tab moves on to the new game, with its minutes and its five', () => {
  const {ctx, state, dashboard, roster, starters, outGroup} = setup({nextPlan: nextGame('g1', 'ATL', [...'abcde']), scope: 'next'});
  roster.forEach((row) => { row.next_minutes = row.plan_minutes; row.next_out = null; });
  assert.match(ctx.HomeDepth.markup(roster, true), /ATL/);
  const event = {date: TODAY, next_game_plan: nextGame('g2', 'BOS', ['f', 'b', 'c', 'd', 'e']), rotation_plan_list: [],
    rotation: roster.map((row) => ({id: row.id, next_minutes: row.id === 'a' ? 0 : row.id === 'f' ? 32 : row.plan_minutes,
      next_out: row.id === 'a' ? 'Ankle sprain' : null, next_parts: {}, next_base: row.plan_minutes, next_cap: null}))};
  assert.strictEqual(ctx.HomeDepth.live(event), true);
  assert.strictEqual(dashboard.next_game_plan.game.opponent, 'BOS');
  assert.strictEqual(roster.find((row) => row.id === 'f').next_minutes, 32);
  assert.strictEqual(state.rotationScope, 'next');
  const html = ctx.HomeDepth.markup(roster, false);
  assert.match(html, /BOS/);
  assert.doesNotMatch(html, /ATL/);
  assert.deepStrictEqual(starters(html), ['f', 'b', 'c', 'd', 'e']);
  assert.deepStrictEqual(outGroup(html), ['a']);
});

test("a plan's tab starts the server's five for its absences; the players it leaves out sit below the rotation", () => {
  const minutes = {a: 0, b: 0, c: 34, d: 34, e: 34, f: 46, g: 46, h: 46};
  const plan = {id: 'plan-1', name: 'Short-handed', minutes, without: [{id: 'a', name: 'First A', here: true}, {id: 'b', name: 'First B', here: true}],
    five: ['f', 'g', 'c', 'd', 'e']};
  const {ctx, roster, starters, outGroup} = setup({nextPlan: nextGame('g1', 'ATL', [...'abcde']), plans: [plan], scope: 'plan:plan-1'});
  const html = ctx.HomeDepth.markup(roster, true);
  assert.deepStrictEqual(starters(html), ['f', 'g', 'c', 'd', 'e']);
  for (const id of ['a', 'b']) assert.ok(!starters(html).includes(id), `${id} is out in this plan`);
  assert.deepStrictEqual(outGroup(html).sort(), ['a', 'b']);
  assert.match(html, /in for/);
});

test('"Tonight" follows the page date during a sim, not a flag from the morning before', () => {
  const {ctx, state, roster} = setup({nextPlan: nextGame('g1', 'ATL', [...'abcde']), scope: 'next'});
  const base = {a: 32, b: 32, c: 32, d: 32, e: 32, f: 30, g: 25, h: 25};   // 240
  roster.forEach((row) => { row.next_minutes = base[row.id]; row.next_base = base[row.id]; });
  assert.match(ctx.HomeDepth.markup(roster, true), /Set for next game/);
  assert.doesNotMatch(ctx.HomeDepth.markup(roster, true), /Tonight/);
  state.home.save.current_date = '2029-11-26';   // the sim moved on to the game's day
  assert.match(ctx.HomeDepth.markup(roster, true), /Set for tonight/);
  assert.match(ctx.HomeDepth.markup(roster, true), /Tonight/);
});

test('Next game: a player the game has no minutes for is shown but cannot be given a number', () => {
  const {ctx, roster} = setup({nextPlan: nextGame('g1', 'ATL', [...'abcde']), scope: 'next'});
  roster.forEach((row) => { row.next_minutes = row.plan_minutes; row.next_out = null; row.next_base = row.plan_minutes; });
  roster[7].next_base = null; roster[7].next_minutes = 0;   // h: not dressed for this game
  const html = ctx.HomeDepth.markup(roster, true);
  const slider = (id) => html.match(new RegExp(`<input[^>]*data-share-player="${id}"[^>]*>`))[0];
  assert.match(slider('h'), /disabled/);
  assert.match(html, /Not in this game's rotation/);
  assert.doesNotMatch(slider('g'), /disabled/);
});

test('Next game: numbers for a game that tipped off meanwhile are not saved and the chart moves on', async () => {
  const {ctx, state, dashboard, roster} = setup({nextPlan: nextGame('g1', 'ATL', [...'abcde']), scope: 'next'});
  roster.forEach((row) => { row.next_minutes = 30; row.next_out = null; row.next_base = 30; });
  const sent = [], toasts = [];
  ctx.document = {querySelectorAll: () => [], querySelector: () => null};
  ctx.clearTimeout = () => {};
  ctx.savePayload = () => ({save_path: 'x'});
  ctx.showToast = (message) => toasts.push(message);
  ctx.action = async (name, payload) => {
    sent.push(payload);
    return {status: 'blocked', stale_game: true, reason: 'That game has been played. The chart now shows the next one; nothing was saved.',
      rotation: {rows: {}, next_game_plan: nextGame('g2', 'BOS', [...'abcde'])}};
  };
  state.sharePins = {a: 36};
  assert.strictEqual(await ctx.HomeDepth.save(), false);
  assert.strictEqual(sent[0].op, 'next_minutes');
  assert.strictEqual(sent[0].game_id, 'g1');
  assert.strictEqual(dashboard.next_game_plan.game.id, 'g2');
  assert.strictEqual(state.sharePins, null);
  assert.match(toasts[0], /has been played/);
});

test('a plan naming a player who has left says so on its tab and above its tools; Delete plan stays', () => {
  const plan = {id: 'plan-2', name: 'Bigs out', minutes: {c: 40, d: 40, e: 40, f: 40, g: 40, h: 40},
    without: [{id: 'zz', name: 'Ryan Kalkbrenner', here: false}], left: 'Kalkbrenner has left: this plan no longer applies',
    five: ['f', 'g', 'c', 'd', 'e']};
  const {ctx, roster} = setup({nextPlan: nextGame('g1', 'ATL', [...'abcde']), plans: [plan], scope: 'plan:plan-2'});
  const html = ctx.HomeDepth.markup(roster, true);
  assert.match(html, /data-depth-scope="plan:plan-2" aria-selected="true" title="Kalkbrenner has left: this plan no longer applies" data-depth-plan-left/);
  assert.match(html, /<span class="depth-plan-left" role="note">Kalkbrenner has left: this plan no longer applies<\/span>/);
  assert.match(html, /data-depth-plan-delete/);
  // A plan whose players are all still here reads as before.
  const {ctx: ctx2, roster: roster2} = setup({nextPlan: nextGame('g1', 'ATL', [...'abcde']),
    plans: [{...plan, left: null, without: [{id: 'a', name: 'First A', here: true}]}], scope: 'plan:plan-2'});
  const plain = ctx2.HomeDepth.markup(roster2, true);
  assert.doesNotMatch(plain, /depth-plan-left/);
  assert.match(plain, /title="Used when First A is out"/);
});
