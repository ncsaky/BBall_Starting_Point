// The depth chart's rows (user notes, 2026-12-08): age and height under every name, ratings as a labelled row, offense and
// defense in the overall's colour, an injured player without a Minutes row, two-way players as rows, and the roster bar
// shown only when it is wanted.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

const player = (id, extra = {}) => ({id, name: `Player ${id}`, position: 'SF', age: 27.4, height_inches: 80, is_starting_five: false,
  rotation_target_minutes: 20, overall: 75, offense: 79, defense: 70, health: {}, ...extra});

function chart({views, room, rows}) {
  const roster = rows || [...'abcde'].map((id, i) => player(id, {is_starting_five: true, starting_slot: i + 1, rotation_target_minutes: 30}))
    .concat([player('f'), player('g', {health: {status: 'injured', games_remaining: 12, diagnosis: 'sprained ankle'}})]);
  const state = {depthViews: views, data: {dashboard: {}, cutdown: room || null}, home: {save: {pending_counts: {}}}, rotationDraft: {}};
  const scope = vm.createContext({
    state, escapeHtml: (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'),
    escapeAttr: (v) => String(v ?? '').replace(/"/g, '&quot;'),
    rosterRows: () => roster, rating: (row, key) => row[key], isPlayerInjured: (h) => h?.status === 'injured', playerIsResting: () => false,
    injuryGamesRemaining: (row) => row.health?.games_remaining || 0, playerInjuryStatusMarkup: () => '',
    playerHeadshotMarkup: () => '<img>', seasonMinuteOverall: (row) => `<span class="season-minute-ovr"><em>${row.overall}</em></span>`,
    overallTodayMarkup: ({today}) => `<span class="season-minute-ovr"><em>${today}</em></span>`,
    playerRatingBarStyle: (value) => `--rating-ink:ink${value}`, seasonMinuteRoleLine: () => '', seasonFatigueCell: () => '',
    playerRestButtonMarkup: () => '', contractSeasons: () => ['2026-27'], contractOptionFor: () => null, money: (v) => `$${v}M`,
    compactPos: (v) => String(v).toUpperCase(), heightFromRow: (row) => (row.height_inches ? `${Math.floor(row.height_inches / 12)}'${row.height_inches % 12}"` : ''),
    userTeam: () => 'SAS', teamLabel: () => 'SAS', preseasonRosterViewOpen: () => true,
    cutdownChoicesFor: () => ({}), cutdownSelectionSummary: (r) => ({required: r.required || 0, releasing: 0, moving: 0}),
    cutdownFootMarkup: () => '<footer class="cutdown-foot"></footer>', cutdownGuaranteeText: () => 'Full', cutdownReleaseText: () => '$1M',
    cutdownDecisionCell: () => '<div class="cutdown-choice"></div>', setTimeout: () => 0, document: undefined,
  });
  vm.runInContext(read('home-depth.js'), scope);
  return scope.HomeDepth.markup(roster, false);
}

test('every name carries position, whole age and height; starter tiles say the same after the slot', () => {
  const html = chart({views: ['minutes']});
  assert.match(html, /<small class="depth-sub">SF · 27 · 6&#39;8&quot;|<small class="depth-sub">SF · 27 · 6'8&quot;/);
  assert.match(html, /<span class="depth-slot">PG<small> · 27 · 6'8&quot;<\/small>/);
  assert.doesNotMatch(html, /Age 27/);
});

test('offense and defense take the overall\'s colour variable', () => {
  const html = chart({views: ['ratings']});
  assert.match(html, /<small>OFF<\/small><b style="--rating-ink:ink79">79<\/b>/);
  assert.match(html, /<small>DEF<\/small><b style="--rating-ink:ink70">70<\/b>/);
});

test('an injured player has no Minutes row and says Out once', () => {
  const html = chart({views: ['minutes', 'ratings']});
  const hurt = html.slice(html.indexOf('depth-row is-hurt'), html.indexOf('</section>', html.indexOf('depth-row is-hurt')));
  assert.doesNotMatch(hurt, /data-depth-show="minutes"/);
  assert.match(hurt, /data-depth-show="ratings"/);
  assert.equal((hurt.match(/>Out · /g) || []).length, 1);
  assert.match(html, /<div class="depth-band is-hurt-only">/);
});

test('two-way players are rows beside the injured, with games, pay and an overall', () => {
  const two = {player_id: 'tw1', name: 'Two Way', overall: 52, active_games: 0, active_limit: 50, seasons: [{salary_millions: 0.7}], position: 'SG'};
  const html = chart({views: ['minutes'], room: {players: [], roster: {two_way_limit: 3, two_ways: [two]}}});
  assert.doesNotMatch(html, /<table/);
  const block = html.slice(html.indexOf('<section class="depth-two'));
  assert.match(block, /<h3>Two-way<\/h3>/);
  assert.match(block, /0 of 50 NBA games · \$0\.7M/);
  assert.match(block, /<small>OVR<\/small><span class="season-minute-ovr"><em>52<\/em>/);
  assert.match(html, /<div class="depth-band">/);
});

test('the roster bar shows with the Roster moves box or when the roster needs attention', () => {
  const css = read('home-depth.css');
  assert.match(css, /\.depth \.depth-cuts \{[^}]*display: none !important/);
  assert.match(css, /\.depth \.depth-cuts\[data-attention\] \{ display: flex !important/);
  const quiet = chart({views: ['minutes'], room: {players: [], roster: {in_season_limits: true}, status: 'ok'}});
  assert.doesNotMatch(quiet, /data-attention/);
  const over = chart({views: ['minutes'], room: {players: [], roster: {in_season_limits: true}, status: 'ok', required: 2}});
  assert.match(over, /depth-cuts" data-attention/);
});
