// The depth chart's rows (user notes, 2026-12-08): age and height under every name, ratings as a labelled row, offense and
// defense in the overall's colour, an injured player in his own group with a red injury line (2026-12-09), two-way players
// as rows in a drop-down, and the roster bar shown only when it is wanted.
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
  return ['rotationPlanMinutes', 'rotationOffPlan', 'playerShutDown', 'contractLabel', 'contractSeasonNow', 'contractDealStarts', 'contractSpan']
    .map((name) => src.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}\\n`))[0]).join('\n');
})();

const player = (id, extra = {}) => ({id, name: `Player ${id}`, position: 'SF', age: 27.4, height_inches: 80, is_starting_five: false,
  rotation_target_minutes: 20, overall: 75, offense: 79, defense: 70, health: {}, ...extra});

function chart({views, room, rows, data = {}}) {
  const roster = rows || [...'abcde'].map((id, i) => player(id, {is_starting_five: true, starting_slot: i + 1, rotation_target_minutes: 30}))
    .concat([player('f'), player('g', {health: {status: 'injured', games_remaining: 12, diagnosis: 'sprained ankle'}})]);
  const state = {depthViews: views, data: {dashboard: {}, cutdown: room || null, ...data}, home: {save: {pending_counts: {}}}, rotationDraft: {}};
  const scope = vm.createContext({
    state, escapeHtml: (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'),
    escapeAttr: (v) => String(v ?? '').replace(/"/g, '&quot;'),
    rosterRows: () => roster, rating: (row, key) => row[key], isPlayerInjured: (h) => h?.status === 'injured', playerIsResting: () => false,
    injuryGamesRemaining: (row) => row.health?.games_remaining || 0, playerInjuryStatusMarkup: () => '',
    playerHeadshotMarkup: () => '<img>', seasonMinuteOverall: (row) => `<span class="season-minute-ovr"><em>${row.overall}</em></span>`,
    overallTodayMarkup: ({today}) => `<span class="season-minute-ovr"><em>${today}</em></span>`,
    playerRatingBarStyle: (value) => `--rating-ink:ink${value}`, seasonMinuteRoleLine: () => '', seasonFatigueCell: () => '',
    playerRestButtonMarkup: () => '', shortSeasonLabel: (v) => String(v).slice(2), contractSeasons: () => ['2026-27'], contractOptionFor: () => null, money: (v) => `$${v}M`,
    compactPos: (v) => String(v).toUpperCase(), heightFromRow: (row) => (row.height_inches ? `${Math.floor(row.height_inches / 12)}'${row.height_inches % 12}"` : ''),
    userTeam: () => 'SAS', teamLabel: () => 'SAS', preseasonRosterViewOpen: () => true,
    cutdownChoicesFor: () => ({}), cutdownSelectionSummary: (r) => ({required: r.required || 0, releasing: 0, moving: 0}),
    cutdownFootMarkup: () => '<footer class="cutdown-foot"></footer>', cutdownGuaranteeText: () => 'Full', cutdownReleaseText: () => '$1M',
    cutdownDecisionCell: () => '<div class="cutdown-choice"></div>', setTimeout: () => 0, document: undefined,
  });
  vm.runInContext(planHelpers, scope);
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

test('an injured player keeps his place in his position group: same cell, his minutes "on return", a red injury line last', () => {
  const html = chart({views: ['minutes', 'ratings']});
  assert.doesNotMatch(html, /depth-hurt|<h3>Injured<\/h3>/, 'no separate Injured table (user, 2026-12-09)');
  const start = html.indexOf('data-depth-id="g"');
  const hurt = html.slice(start, html.indexOf('</li>', start));
  assert.match(hurt, /data-depth-show="minutes"[^>]*>[\s\S]*data-v="20"[\s\S]*<b class="depth-out" style="color:var\(--gm-bad\)" title="[^"]*">on return<\/b>/);
  assert.match(hurt, /data-depth-show="ratings"/);
  assert.match(hurt, /<\/span><span class="depth-line depth-injury depth-away is-injury" data-depth-label="Injury" style="color:var\(--gm-bad\) !important" title="Out for about 12 games \(sprained ankle\)\. When he is back: 20 minutes, the coach's plan\.">Out 12 games · Sprained ankle<\/span>$/);
  const healthy = html.slice(html.indexOf('data-depth-id="f"'), html.indexOf('</li>', html.indexOf('data-depth-id="f"')));
  assert.doesNotMatch(healthy, /depth-injury/);
});

test('two-way players sit in a closed, centred drop-down under the bench, with games, pay and an overall', () => {
  const two = {player_id: 'tw1', name: 'Two Way', overall: 52, active_games: 0, active_limit: 50, seasons: [{salary_millions: 0.7}], position: 'SG'};
  const html = chart({views: ['minutes'], room: {players: [], roster: {two_way_limit: 3, two_ways: [two]}}});
  assert.doesNotMatch(html, /<table/);
  const block = html.slice(html.indexOf('<details class="depth-two'));
  assert.match(block, /^<details class="depth-two"><summary><span class="depth-two-toggle">Two-way<b>1<\/b><svg/, 'closed until opened');
  assert.match(block, /0 of 50 NBA games · \$0\.7M/);
  assert.match(block, /<small>OVR<\/small><span class="season-minute-ovr"><em>52<\/em>/);
  const css = read('home-depth.css');
  assert.match(css, /\.depth \.depth-two \{ grid-column: 2;/, 'the drop-down sits in the middle column');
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

test('a contract line is plain text unless something can be done about it: then the text is one button that opens a card', () => {
  const rows = [
    player('a', {is_starting_five: true, starting_slot: 1, salary_by_year: {'2026-27': 12}}),
    player('b', {salary_by_year: {'2026-27': 5}, extension_eligible: true}),
    player('c', {salary_by_year: {'2026-27': 3}}),
  ];
  const html = chart({views: ['contracts'], rows, data: {dashboard: {extension_window_open: true}, setRoster: {option_decisions: {season: '2027-28',
    yours: [{player_id: 'c', kind: 'rookie_option', status: 'pending', season: '2027-28', salary_millions: 6.1, deadline: '2026-11-02'}]}}}});
  assert.deepEqual([...html.matchAll(/data-depth-deal="(\w)"/g)].map((match) => match[1]).sort(), ['b', 'c'], 'only a pending option or an extension makes the text a button');
  assert.match(html, /<button type="button" class="depth-deal is-waiting" data-depth-deal="c"/, 'a waiting option is marked');
  assert.match(html, /<b title="26-27 \$12M">\$12M<\/b><small>× 1<\/small><\/span>/, 'a deal with nothing to decide stays text');
  assert.doesNotMatch(html, /class="depth-extend"/, 'no pill button on a second line any more');
  const css = read('home-depth.css'), js = read('home-depth.js');
  assert.match(js, /data-depth-option="keep"[\s\S]*data-depth-option="decline"[\s\S]*data-depth-extend=/, 'the card holds Keep him, Decline and Extend');
  assert.match(js, /decideOffseasonOption\(option\.dataset\.playerId, option\.dataset\.depthOption === "keep"\)/, 'the same decision the old table made');
  assert.match(css, /\.depth-deal-pop \{ position: fixed;/);
});
