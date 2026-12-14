// PASS2-1213 (worker R): with Auto minutes on, what the chart shows before Set is what Set saves. A slider let go (a pin)
// and a × (a release) ask the server's preview (preview_minutes_plan, mode rule, the saved Win now ↔ Youth and the
// players you set), about 250 ms after the last change; the chart then draws exactly its plan_minutes, the pinned
// player keeps your number, a late answer is dropped, and Set sends the same pins.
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
const player = (id, plan_minutes, extra = {}) => ({id, name: `First ${id.toUpperCase()}`, position: 'SF', age: 25, height_inches: 79,
  is_starting_five: false, plan_minutes, rotation_target_minutes: plan_minutes, overall: 72, offense: 72, defense: 70, health: {}, ...extra});
// The saved Auto rule: Williams (w) at 0, one pin already saved (h at 30).
const SAVED = {a: 34, b: 33, c: 33, d: 32, h: 30, e: 28, f: 17, g: 16, w: 0, x: 17};

// The server's rule worked out around the pins (a stand-in with the real rule's shape: pins kept, the rest shared).
function rulePreview(pins) {
  const free = Object.keys(SAVED).filter((id) => !(id in pins));
  const left = 240 - Object.values(pins).reduce((a, b) => a + b, 0);
  const base = free.reduce((sum, id) => sum + SAVED[id] + 1, 0);
  const out = {...pins};
  let given = 0;
  free.forEach((id, i) => { out[id] = i === free.length - 1 ? left - given : Math.floor((SAVED[id] + 1) / base * left); given += out[id]; });
  return out;
}

function setup() {
  const roster = Object.entries(SAVED).map(([id, m], i) => player(id, m, {is_starting_five: i < 5, starting_slot: i < 5 ? i + 1 : null, rotation_user_set: id === 'h'}));
  const dashboard = {current_date: TODAY, next_games: [{date: '2029-11-26'}], minutes_rule: {youth: 50, pins: {h: 30}},
    starting_five: roster.slice(0, 5).map((row, i) => ({slot: i + 1, player_id: row.id})), next_game_plan: null, rotation_plan_list: [], rotation: roster};
  const state = {depthViews: ['minutes'], data: {dashboard, cutdown: null}, home: {save: {pending_counts: {}}}, rotationDraft: {},
    rotationLockedPlayerIds: new Set(['h']), rotationScope: 'healthy', currentSave: ''};
  const calls = [], timers = [];
  const ctx = vm.createContext({
    state, escapeHtml: (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'),
    escapeAttr: (v) => String(v ?? '').replace(/"/g, '&quot;'),
    rosterRows: () => roster, rating: (row, key) => row[key], isPlayerInjured: () => false,
    playerIsResting: () => false, injuryGamesRemaining: () => null, playerInjuryStatusMarkup: () => '',
    playerHeadshotMarkup: () => '<img>', seasonMinuteOverall: (row) => `<span class="season-minute-ovr"><em>${row.overall}</em></span>`,
    overallTodayMarkup: ({today}) => `<span class="season-minute-ovr"><em>${today}</em></span>`,
    playerRatingBarStyle: (value) => `--rating-ink:ink${value}`, seasonMinuteRoleLine: () => '', seasonFatigueCell: () => '<span class="season-fatigue"></span>',
    playerRestButtonMarkup: (row) => `<button class="season-minute-rest" data-minute-rest-player="${row.id}">zZ</button>`,
    shortSeasonLabel: (v) => String(v).slice(2), contractSeasons: () => ['2029-30'], contractOptionFor: () => null, money: (v) => `$${v}M`,
    compactPos: (v) => String(v).toUpperCase(), heightFromRow: () => '', userTeam: () => 'WAS', teamLabel: () => 'WAS', preseasonRosterViewOpen: () => false,
    cutdownChoicesFor: () => ({}), cutdownSelectionSummary: () => ({required: 0, releasing: 0, moving: 0}), cutdownFootMarkup: () => '',
    cutdownGuaranteeText: () => '', cutdownReleaseText: () => '', cutdownDecisionCell: () => '',
    setTimeout: (fn, ms) => { timers.push({fn, ms}); return timers.length; }, clearTimeout: () => {},
    document: undefined,
    savePayload: () => ({save_path: 'x'}), showToast: () => {},
    ensureRotationDraft: (rows) => { for (const row of rows) if (state.rotationDraft[row.id] === undefined) state.rotationDraft[row.id] = row.plan_minutes; },
    action: async (name, payload) => {
      calls.push({name, payload: JSON.parse(JSON.stringify(payload))});
      if (name === 'preview_minutes_plan') return {status: 'preview', plan_minutes: rulePreview(payload.pins || {}), minutes: {}};
      if (name === 'set_minutes_plan') return {status: 'updated'};
      throw new Error(name);
    },
  });
  vm.runInContext(planHelpers, ctx);
  vm.runInContext(read('home-depth.js'), ctx);
  ctx.document = {querySelectorAll: () => [], querySelector: () => null};   // after loading: no page wiring
  ctx.ensureRotationDraft(roster);
  const drawn = () => Object.fromEntries([...ctx.HomeDepth.markup(roster, true).matchAll(/data-minute-output="([^"]+)" data-v="(\d+)"/g)].map((m) => [m[1], Number(m[2])]));
  const flush = async () => { while (timers.length) { const {fn, ms} = timers.shift(); if (ms === 250) await fn(); } };
  return {ctx, state, roster, calls, timers, drawn, flush};
}

test('Auto on: a pin shows the rule worked out around it, exactly as the preview gives it', async () => {
  const {ctx, state, calls, drawn, flush, timers} = setup();
  state.rotationDraft.w = 10;               // the GM raises Williams 0 -> 10 (a local swap took it from someone)
  state.rotationDraft.f = 7;
  state.rotationLockedPlayerIds.add('w');
  ctx.HomeDepth.touched();
  assert.ok(timers.some((t) => t.ms === 250), 'asks the server after the last change, not at once');
  assert.strictEqual(calls.length, 0);
  await flush();
  const preview = calls.find((c) => c.name === 'preview_minutes_plan');
  assert.deepStrictEqual(preview.payload.pins, {h: 30, w: 10});
  assert.strictEqual(preview.payload.mode, 'rule');
  assert.strictEqual(preview.payload.youth, 50);
  const expected = rulePreview({h: 30, w: 10});
  assert.deepStrictEqual(drawn(), expected);
  assert.strictEqual(drawn().w, 10);
  assert.strictEqual(Object.values(drawn()).reduce((a, b) => a + b, 0), 240);
  await ctx.HomeDepth.save();
  const set = calls.find((c) => c.name === 'set_minutes_plan');
  assert.deepStrictEqual(set.payload.pins, preview.payload.pins);
  assert.strictEqual(set.payload.mode, 'rule');
});

test('Auto on: a release shows the rule without him, as Set will save it (not the coach\'s own split)', async () => {
  const {ctx, state, calls, drawn, flush} = setup();
  ctx.HomeDepth.release('h');               // the saved pin goes back to the rule
  await flush();
  const preview = calls.find((c) => c.name === 'preview_minutes_plan');
  assert.deepStrictEqual(preview.payload.pins, {});
  assert.deepStrictEqual(drawn(), rulePreview({}));
  assert.strictEqual(ctx.HomeDepth.pending(), true);
  await ctx.HomeDepth.save();
  assert.deepStrictEqual(calls.find((c) => c.name === 'set_minutes_plan').payload.pins, {});
});

test('Auto on: only the latest answer is drawn', async () => {
  const {ctx, state, calls, drawn, timers} = setup();
  state.rotationDraft.w = 10; state.rotationLockedPlayerIds.add('w');
  ctx.HomeDepth.touched();
  const first = timers.shift();
  state.rotationDraft.w = 20;
  ctx.HomeDepth.touched();
  const second = timers.find((t) => t.ms === 250);
  await second.fn();
  await first.fn();                         // the older request fires late: dropped
  assert.strictEqual(calls.filter((c) => c.name === 'preview_minutes_plan').length, 1);
  assert.deepStrictEqual(drawn(), rulePreview({h: 30, w: 20}));
});
