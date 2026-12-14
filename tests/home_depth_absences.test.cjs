// Home > Your team > Minutes, for a player who misses games (Pass 1, Dec 13, minutes and injury substitutions): the
// slider keeps what was saved, a word beside it says when those minutes apply, and one line under him says what happens
// tonight and whose call it is. One colour means one thing: red injured and out, blue resting (your call or the coach's),
// amber playing but held back after an injury, grey back for the next game.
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
const starters = () => [...'abcde'].map((id, i) => player(id, {is_starting_five: true, starting_slot: i + 1, plan_minutes: 32, rotation_target_minutes: 32}));

function chart(extraRows, {gameToday = false, rule = null, five = null} = {}) {
  const roster = starters().concat(extraRows);
  const dashboard = {current_date: TODAY, next_games: [{date: gameToday ? TODAY : '2029-11-28'}], minutes_rule: rule,
    starting_five: five || [...'abcde'].map((id, i) => ({slot: i + 1, player_id: id}))};
  const state = {depthViews: ['minutes'], data: {dashboard, cutdown: null}, home: {save: {pending_counts: {}}}, rotationDraft: {}};
  const scope = vm.createContext({
    state, escapeHtml: (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'),
    escapeAttr: (v) => String(v ?? '').replace(/"/g, '&quot;'),
    rosterRows: () => roster, rating: (row, key) => row[key], isPlayerInjured: (h) => h?.status === 'injured',
    playerIsResting: (row) => Boolean(row.health?.user_rest),
    injuryGamesRemaining: (row) => (row.health?.status === 'injured' ? row.health.games_remaining ?? null : null), playerInjuryStatusMarkup: () => '',
    playerHeadshotMarkup: () => '<img>', seasonMinuteOverall: (row) => `<span class="season-minute-ovr"><em>${row.overall}</em></span>`,
    overallTodayMarkup: ({today}) => `<span class="season-minute-ovr"><em>${today}</em></span>`,
    playerRatingBarStyle: (value) => `--rating-ink:ink${value}`, seasonMinuteRoleLine: () => '', seasonFatigueCell: () => '<span class="season-fatigue"></span>',
    playerRestButtonMarkup: (row) => `<button class="season-minute-rest" data-minute-rest-player="${row.id}">zZ</button>`,
    shortSeasonLabel: (v) => String(v).slice(2), contractSeasons: () => ['2029-30'], contractOptionFor: () => null, money: (v) => `$${v}M`,
    compactPos: (v) => String(v).toUpperCase(), heightFromRow: () => '', userTeam: () => 'WAS', teamLabel: () => 'WAS', preseasonRosterViewOpen: () => false,
    cutdownChoicesFor: () => ({}), cutdownSelectionSummary: () => ({required: 0, releasing: 0, moving: 0}), cutdownFootMarkup: () => '',
    cutdownGuaranteeText: () => '', cutdownReleaseText: () => '', cutdownDecisionCell: () => '', setTimeout: () => 0, document: undefined,
  });
  vm.runInContext(planHelpers, scope);
  vm.runInContext(read('home-depth.js'), scope);
  const html = scope.HomeDepth.markup(roster, true);
  const cell = (id) => { const start = html.indexOf(`data-depth-id="${id}"`); return html.slice(start, html.indexOf('</li>', start)); };
  const mini = scope.HomeDepth.mini(roster, false);
  const miniRow = (id) => { const start = mini.indexOf(`data-rot-id="${id}"`); return mini.slice(start, mini.indexOf('data-rot-id=', start + 12)); };
  return {html, cell, miniRow};
}
const word = (cell) => (cell.match(/<b class="depth-out" style="color:([^"]+)" title="([^"]*)">([^<]+)<\/b>/) || []).slice(1);
const line = (cell) => (cell.match(/<span class="depth-line depth-injury depth-away is-(\w+)"[^>]*style="color:([^ ]+) !important" title="([^"]*)">([^<]+)<\/span>/) || []).slice(1);

test('injured and out: his saved minutes stay on the slider, "on return" beside them, a red line says for how long', () => {
  const {cell} = chart([player('h', {plan_minutes: 22, rotation_target_minutes: 0, rotation_user_set: true, out_reason: 'injury',
    health: {status: 'injured', games_remaining: 2, diagnosis: 'illness'}})]);
  assert.match(cell('h'), /data-minute-player="h"[^>]*>[\s\S]*data-v="22"/, 'the slider keeps the 22 you saved');
  const [ink, title, text] = word(cell('h'));
  assert.equal(text, 'on return');
  assert.equal(ink, 'var(--gm-bad)');
  assert.match(title, /22 minutes, your plan/);
  assert.deepEqual(line(cell('h')).slice(0, 2), ['injury', 'var(--gm-bad)']);
  assert.equal(line(cell('h'))[3], 'Out 2 games · Illness');
});

test('one game out: "tonight" when his team plays today, "next game" when it does not', () => {
  const hurt = player('h', {rotation_target_minutes: 0, out_reason: 'injury', health: {status: 'injured', games_remaining: 1, diagnosis: 'groin injury'}});
  assert.equal(line(chart([hurt], {gameToday: true}).cell('h'))[3], 'Out tonight · Groin injury');
  assert.equal(line(chart([hurt]).cell('h'))[3], 'Out next game · Groin injury');
});

test('injured today but back for the next game is grey, not red, on the chart and in Today\'s rotation', () => {
  const {cell, miniRow} = chart([player('h', {out_reason: 'injury', health: {status: 'injured', games_remaining: 0, diagnosis: 'knee injury'}}),
    player('o', {out_reason: 'injury', health: {status: 'injured', games_remaining: 3, diagnosis: 'ankle sprain'}})]);
  assert.match(miniRow('h'), /<b class="depth-out" style="color:var\(--gm-ink-2\) !important" title="[^"]*">Back<\/b>/);
  assert.match(miniRow('o'), /<b class="depth-out" title="[^"]*">Out<\/b>/);
  const [ink, , text] = word(cell('h'));
  assert.deepEqual([ink, text], ['var(--gm-ink-2)', 'next game']);
  assert.deepEqual([line(cell('h'))[0], line(cell('h'))[3]], ['back', 'Back next game · Knee injury']);
});

test('who controls the plan: yours, the coach\'s, or the Auto minutes rule\'s', () => {
  const hurt = (extra) => player('h', {plan_minutes: 18, rotation_target_minutes: 0, out_reason: 'injury', health: {status: 'injured', games_remaining: 3}, ...extra});
  assert.match(word(chart([hurt({rotation_user_set: true})]).cell('h'))[1], /18 minutes, your plan/);
  assert.match(word(chart([hurt({rotation_user_set: false})]).cell('h'))[1], /18 minutes, the coach's plan/);
  assert.match(word(chart([hurt({rotation_user_set: false})], {rule: {youth: 50}}).cell('h'))[1], /18 minutes, the Auto minutes rule's plan/);
});

test('resting (your call), the coach resting him tonight and a coach shutdown are blue, never red', () => {
  const mine = player('r', {plan_minutes: 26, rotation_target_minutes: 0, out_reason: 'gm_rest', rotation_user_set: true, health: {status: 'ok', user_rest: {games_left: 2, games: 2}}});
  const coach = player('k', {plan_minutes: 24, rotation_target_minutes: 0, out_reason: 'rest', health: {status: 'ok'}});
  const shut = player('s', {plan_minutes: 12, rotation_target_minutes: 0, out_reason: 'shutdown', health: {status: 'ok', shutdown: {since: '2029-11-01'}}});
  const {cell} = chart([mine, coach, shut], {gameToday: true});
  assert.deepEqual([word(cell('r'))[0], word(cell('r'))[2], line(cell('r'))[3]], ['var(--gm-accent)', 'after rest', 'Resting 2 games · your call']);
  assert.deepEqual([word(cell('k'))[0], word(cell('k'))[2], line(cell('k'))[3]], ['var(--gm-accent)', 'after rest', "Rested tonight · coach's call"]);
  assert.deepEqual([word(cell('s'))[0], word(cell('s'))[2], line(cell('s'))[3]], ['var(--gm-accent)', 'if recalled', "Shut down for the season · coach's call"]);
  assert.match(cell('r'), /data-minute-rest-player="r">zZ/, 'a rested player keeps his zZ to bring him back');
});

test('a coach\'s rest from a game already played is over: nothing is shown once today\'s game is done', () => {
  const coach = player('k', {plan_minutes: 24, rotation_target_minutes: 0, out_reason: 'rest', health: {status: 'ok'}});
  const {cell} = chart([coach], {gameToday: false});
  assert.equal(word(cell('k')).length, 0);
  assert.equal(line(cell('k')).length, 0);
  assert.match(cell('k'), /season-fatigue/);
});

test('back from injury: amber, with his eased minutes for the next game; rust alone says how many games it lasts', () => {
  const easing = player('q', {plan_minutes: 20, rotation_target_minutes: 20, health: {status: 'ok', minutes_limit_pct: 70, minutes_limit_games: 2, rust_penalty: 1.4, rust_games: 3}});
  const rusty = player('u', {plan_minutes: 20, rotation_target_minutes: 20, health: {status: 'ok', rust_penalty: 0.8, rust_games: 3}});
  const {cell} = chart([easing, rusty]);
  assert.deepEqual(line(cell('q')).slice(0, 2), ['limited', 'var(--gm-warn)']);
  assert.equal(line(cell('q'))[3], 'Easing back · about 14 min next game');
  assert.match(line(cell('q'))[2], /70% of his minutes for 2 more games, then 20 minutes/);
  assert.match(line(cell('q'))[2], /Rust: 1\.4 rating points lower for 3 games/);
  assert.equal(word(cell('q')).length, 0, 'he plays: his fatigue meter stays beside the slider');
  assert.equal(line(cell('u'))[3], 'Back from injury · rusty for 3 games');
});

test('a stand-in starter says whom he is in for, and the injured starter starts again when he is back', () => {
  const hurt = player('h', {name: 'Bilal Coulibaly', plan_minutes: 22, rotation_target_minutes: 0, rotation_user_set: true, out_reason: 'injury',
    health: {status: 'injured', games_remaining: 2, diagnosis: 'illness'}});
  const five = [...'abcde'].map((id, i) => ({slot: i + 1, player_id: id, ...(id === 'd' ? {in_for: 'h'} : {})}));
  const {cell} = chart([hurt], {five});
  assert.match(cell('d'), /<span class="depth-slot">PF<small title="Starting tonight for Bilal Coulibaly, who is out; he starts again when he is back"> · in for Coulibaly<\/small><\/span>/);
  assert.match(word(cell('h'))[1], /He starts again when he is back\./);
  assert.doesNotMatch(cell('a'), /in for/);
});

test('a healthy player given fewer minutes tonight is not said to be covering for anyone', () => {
  const {cell} = chart([player('l', {plan_minutes: 20, rotation_target_minutes: 14}), player('m', {plan_minutes: 20, rotation_target_minutes: 26})]);
  assert.match(cell('l'), /title="Tonight: 14 minutes"/);
  assert.match(cell('m'), /title="Tonight: 26 minutes, covering for players who are out"/);
});

test('a player out of the rotation for good keeps the plain Out with no slider', () => {
  const {cell} = chart([player('g', {plan_minutes: 0, out_reason: 'contract_only', health: {status: 'out'}})]);
  assert.doesNotMatch(cell('g'), /data-minute-player/);
  assert.match(cell('g'), /<b class="depth-out">Out<\/b>/);
  assert.doesNotMatch(cell('g'), /depth-away/);
});
