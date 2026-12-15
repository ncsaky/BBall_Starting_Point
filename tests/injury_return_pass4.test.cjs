// Pass 4 (item 3): "back next game" only when the schedule says so. On June 17 2033 (no games left on the schedule)
// Home > Today read "Cason Wallace … Injury: Back next game · ACL tear" (he is out until Feb 2 2034) and Rocco
// VanDijk "Back next game · Toe surgery recovery". With no games to count, the line now says when he is expected
// back; with a schedule it still counts games, and "back next game" is kept for a player the schedule has back.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const blocks = read('app-dashboard-blocks.js');
const fn = (name) => { const start = blocks.search(new RegExp(`^function ${name}\\(`, 'm')); return blocks.slice(start, blocks.indexOf('\nfunction ', start + 1)); };
const helpers = ['rotationPlanMinutes', 'rotationOffPlan', 'playerShutDown', 'injuryGamesRemaining', 'injuryReturnWords', 'playerInjuryStatusMarkup'].map(fn).join('\n');
const contractHelpers = blocks.slice(blocks.indexOf('function contractLabel('), blocks.indexOf('function playerHeadshotMarkup('));

const JUNE = '2033-06-17';
const hurt = (label, extra = {}) => ({status: 'out', label, diagnosis: label.replace(/ ~\d+g$/, ''), ...extra});
// The health rows the server sends on June 17 2033 (save.player_health_label with no games left on the schedule).
const WALLACE = {status: 'out', label: 'ACL tear', diagnosis: 'ACL tear', return_date: '2034-02-02', days_left: 230, games_left: null, schedule: 'unknown'};
const VANDIJK = {status: 'out', label: 'Toe surgery recovery', diagnosis: 'toe surgery recovery', return_date: '2034-10-21', days_left: 491, games_left: null, schedule: 'unknown'};

function scope({today = JUNE, nextGames = [], season = '2033-34', phase = 're_signing'} = {}) {
  const escape = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const ctx = {
    state: {depthViews: ['minutes', 'contracts'], data: {dashboard: {current_date: today, next_games: nextGames, starting_five: [], contract_season: season}, cutdown: null},
      home: {save: {current_date: today, phase, season: '2032-33', contract_season: season, pending_counts: {}}}, rotationDraft: {}},
    escapeHtml: escape, escapeAttr: escape, isPlayerInjured: (h) => Boolean(h && h.status && !['ok', 'healthy', 'active'].includes(h.status)),
    playerIsResting: () => false, rating: (row, key) => row[key], money: (v) => `$${Number(v).toFixed(1)}M`,
    shortSeasonLabel: (v) => String(v).replace(/^\d{2}(\d{2})-(\d{2})$/, '$1-$2'), contractOptionFor: () => null, contractSeasons: () => ['2033-34', '2034-35'],
    playerHeadshotMarkup: () => '<img>', seasonMinuteOverall: (row) => `<em>${row.overall}</em>`, overallTodayMarkup: () => '',
    playerRatingBarStyle: () => '', seasonMinuteRoleLine: () => '', seasonFatigueCell: () => '<span class="season-fatigue"></span>',
    playerRestButtonMarkup: () => '', compactPos: (v) => String(v), heightFromRow: () => '', userTeam: () => 'WAS', teamLabel: () => 'WAS',
    preseasonRosterViewOpen: () => false, cutdownChoicesFor: () => ({}), cutdownSelectionSummary: () => ({required: 0, releasing: 0, moving: 0}),
    cutdownFootMarkup: () => '', cutdownGuaranteeText: () => '', cutdownReleaseText: () => '', cutdownDecisionCell: () => '',
    setTimeout: () => 0, document: undefined,
  };
  vm.createContext(ctx);
  vm.runInContext(helpers, ctx);
  vm.runInContext(contractHelpers, ctx);
  return ctx;
}

test('no games to count (the summer): no games number, and when he is expected back instead', () => {
  const ctx = scope();
  assert.equal(ctx.injuryGamesRemaining({health: WALLACE}), null);
  assert.equal(ctx.injuryReturnWords({health: WALLACE}), 'back around Feb 2');
  // More than ten months away: the year too (VanDijk misses all of next season).
  assert.equal(ctx.injuryReturnWords({health: VANDIJK}), 'back around Oct 21, 2034');
  assert.match(ctx.playerInjuryStatusMarkup({health: WALLACE}), /title="Injured, back around Feb 2"/);
  assert.doesNotMatch(ctx.playerInjuryStatusMarkup({health: WALLACE}), /<span>\d+<\/span>/);
});

test('a schedule that reaches his return counts games; "~0g" from the schedule is back next game', () => {
  const ctx = scope({today: '2033-12-01'});
  assert.equal(ctx.injuryGamesRemaining({health: hurt('Ankle sprain ~3g', {return_date: '2033-12-08', games_left: 3})}), 3);
  assert.equal(ctx.injuryGamesRemaining({health: hurt('Ankle sprain ~0g', {return_date: '2033-12-02', games_left: 0})}), 0);
  // A partial schedule (back after its last game): every game left, as before.
  assert.equal(ctx.injuryGamesRemaining({health: hurt('ACL tear ~12g', {return_date: '2034-11-01', games_left: 12, beyond_schedule: true})}), 12);
  // In season with no schedule sent (other screens): the days estimate, never zero.
  assert.equal(ctx.injuryGamesRemaining({health: hurt('Ankle sprain', {days_left: 1})}), 1);
});

function chart(rows, options) {
  const ctx = scope(options);
  ctx.rosterRows = () => rows;
  vm.runInContext(read('home-depth.js'), ctx);
  const html = ctx.HomeDepth.markup(rows, true);
  const cell = (id) => { const start = html.indexOf(`data-depth-id="${id}"`); return html.slice(start, html.indexOf('</li>', start)); };
  const mini = ctx.HomeDepth.mini(rows, false);
  const miniRow = (id) => { const start = mini.indexOf(`data-rot-id="${id}"`); return mini.slice(start, mini.indexOf('</div>', start)); };
  return {cell, miniRow};
}
const player = (id, extra = {}) => ({id, name: `First ${id}`, position: 'SF', age: 25, is_starting_five: false, rotation_target_minutes: 20,
  plan_minutes: 20, overall: 72, health: {}, salary_by_year: {'2032-33': 25e6, '2033-34': 27.9, '2034-35': 27.9}, contract_terms: [], ...extra});
const line = (cell) => (cell.match(/<span class="depth-line depth-injury depth-away is-(\w+)"[^>]*title="([^"]*)">([^<]+)<\/span>/) || []).slice(1);
const starters = () => [...'abcde'].map((id, i) => player(id, {is_starting_five: true, starting_slot: i + 1, plan_minutes: 32}));

test('Home on June 17: Wallace and VanDijk are out with their return dates, not back next game', () => {
  const rows = starters().concat([player('wallace', {name: 'Cason Wallace', out_reason: 'injury', health: WALLACE}),
    player('vandijk', {name: 'Rocco VanDijk', out_reason: 'injury', health: VANDIJK})]);
  const {cell, miniRow} = chart(rows);
  const [kind, title, text] = line(cell('wallace'));
  assert.equal(kind, 'injury');
  assert.equal(text, 'Out · ACL tear · back around Feb 2');
  assert.match(title, /back around Feb 2\. When he is back: 20 minutes/);
  assert.equal(line(cell('vandijk'))[2], 'Out · Toe surgery recovery · back around Oct 21, 2034');
  assert.doesNotMatch(cell('wallace') + cell('vandijk'), /next game/i);
  // Today's small rotation: Out, and the hover says when (not "day to day").
  assert.match(miniRow('wallace'), /title="ACL tear: back around Feb 2"/);
  assert.match(miniRow('wallace'), />Out<\/b>/);
  // His contract line is still there while minutes say nothing for him (Contracts ticked): this season on.
  assert.match(cell('wallace'), /data-depth-show="contracts"[^>]*><b title="[^"]*">\$27\.9M<\/b><small>× 2<\/small>/);
});

test('back from injury in the summer: his eased minutes are for next season\'s first game', () => {
  const rows = starters().concat([player('tyrese', {health: {status: 'ok', minutes_limit_pct: 70, minutes_limit_games: 3}, rotation_target_minutes: 30})]);
  assert.equal(line(chart(rows).cell('tyrese'))[2], 'Easing back · about 21 min in next season\'s first game');
  assert.equal(line(chart(rows, {today: '2033-11-02', phase: 'regular_season', nextGames: [{date: '2033-11-04'}]}).cell('tyrese'))[2], 'Easing back · about 21 min next game');
  // Pass 4 review: the schedule list holds regular-season games only, so it is empty in the playoffs too; his team
  // still plays, so his eased minutes are for the next game, not next season's.
  assert.equal(line(chart(rows, {today: '2034-04-25', phase: 'playoffs', nextGames: []}).cell('tyrese'))[2], 'Easing back · about 21 min next game');
});

test('in season the schedule still says back next game', () => {
  const rows = starters().concat([player('h', {out_reason: 'injury', health: hurt('Knee injury ~0g', {return_date: '2033-11-04', games_left: 0})})]);
  assert.equal(line(chart(rows, {today: '2033-11-02', nextGames: [{date: '2033-11-04'}]}).cell('h'))[2], 'Back next game · Knee injury');
});
