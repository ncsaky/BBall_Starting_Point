// Your team as chosen in Palate (user, 2026-12-23): the five starters as cards across the top, the bench as one table
// grouped Guards, Wings, Bigs, and every ticked box a sortable column. The same tick boxes drive both.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const planHelpers = (() => {
  const src = read('app-dashboard-blocks.js');
  return ['rotationPlanMinutes', 'rotationOffPlan', 'playerShutDown', 'contractLabel', 'contractSeasonNow', 'contractDealStarts', 'contractSpan']
    .map((name) => src.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}\\n`))[0]).join('\n');
})();
const player = (id, extra = {}) => ({id, name: `Player ${id}`, position: 'SF', age: 27.4, height_inches: 80, is_starting_five: false,
  rotation_target_minutes: 20, overall: 75, offense: 79, defense: 70, health: {}, ...extra});
const five = () => [...'abcde'].map((id, i) => player(id, {is_starting_five: true, starting_slot: i + 1, rotation_target_minutes: 30}));

function page({views = ['minutes'], room, rows, data = {}, sort, editable = false, foreign = false} = {}) {
  const roster = rows || five().concat([
    player('f', {position: 'PG', overall: 71, rotation_target_minutes: 24}), player('g', {position: 'C', overall: 78, rotation_target_minutes: 12}),
    player('h', {position: 'SG', overall: 74, rotation_target_minutes: 8})]);
  const state = {depthViews: views, teamSort: sort || null, data: {dashboard: {}, cutdown: room || null, ...data}, home: {save: {pending_counts: {}}}, rotationDraft: {}};
  const scope = vm.createContext({
    state, escapeHtml: (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'),
    escapeAttr: (v) => String(v ?? '').replace(/"/g, '&quot;'),
    rosterRows: () => roster, rating: (row, key) => row[key], isPlayerInjured: (h) => h?.status === 'injured', playerIsResting: () => false,
    injuryGamesRemaining: (row) => row.health?.games_remaining || 0, playerInjuryStatusMarkup: () => '',
    playerHeadshotMarkup: () => '<img>', seasonMinuteOverall: (row) => `<span class="season-minute-ovr"><em>${row.overall}</em></span>`,
    overallTodayMarkup: ({today}) => `<span class="season-minute-ovr"><em>${today}</em></span>`, ratingInkColor: () => '#fff',
    playerRatingBarStyle: (value) => `--rating-ink:ink${value}`, seasonMinuteRoleLine: () => '', seasonFatigueCell: () => '',
    playerRestButtonMarkup: () => '', shortSeasonLabel: (v) => String(v).slice(2), contractSeasons: () => ['2026-27'], contractOptionFor: () => null, money: (v) => `$${v}M`,
    compactPos: (v) => String(v).toUpperCase(), heightFromRow: (row) => (row.height_inches ? `${Math.floor(row.height_inches / 12)}'${row.height_inches % 12}"` : ''),
    userTeam: () => 'SAS', teamLabel: () => 'SAS', preseasonRosterViewOpen: () => true,
    cutdownChoicesFor: () => ({}), cutdownSelectionSummary: (r) => ({required: r.required || 0, releasing: 0, moving: 0}),
    cutdownFootMarkup: () => '<footer class="cutdown-foot"></footer>', cutdownGuaranteeText: () => 'Full', cutdownReleaseText: () => '$1M',
    cutdownDecisionCell: () => '<div class="cutdown-choice"></div>', setTimeout: () => 0, document: undefined,
  });
  vm.runInContext(planHelpers, scope);
  vm.runInContext(read('team-floor.js'), scope);
  vm.runInContext(read('home-depth.js'), scope);
  return {scope, state, html: scope.HomeDepth.markup(roster, editable)};
}
const cards = (html) => [...html.matchAll(/<li class="depth-starter-tile yt-pc[\s\S]*?<\/li>/g)].map((m) => m[0]);
const bench = (html) => [...html.matchAll(/<tr class="depth-row[\s\S]*?<\/tr>/g)].map((m) => m[0]);
const ids = (html) => bench(html).map((row) => row.match(/data-depth-id="([^"]+)"/)[1]);

test('five cards across the top, everyone else in one table by position', () => {
  const {html} = page();
  assert.deepEqual(cards(html).map((c) => c.match(/data-depth-id="([^"]+)"/)[1]), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(ids(html), ['f', 'h', 'g'], 'guards by minutes, then the big');
  assert.deepEqual(bench(html).map((row) => row.match(/<td class="yt-g">([^<]*)</)[1]), ['Guards', '', 'Bigs'], 'a group is named once, at its first row');
  assert.match(cards(html)[0], /<i>PG<\/i><i>27<\/i><i>6'8&quot;<\/i>|<i>PG<\/i><i>27<\/i><i>6'8"<\/i>/);
});

test('every tick box is a row on the cards and a column in the table', () => {
  const boxes = ['minutes', 'ratings', 'roles', 'contracts', 'stats', 'morale', 'outlook', 'injury'];
  const {html} = page({views: boxes});
  for (const box of boxes) {
    assert.ok(cards(html).every((card) => card.includes(`data-depth-show="${box}"`)), `${box} on every card`);
    assert.match(html, new RegExp(`<th [^>]*data-depth-show="${box}"[^>]*><button type="button" data-team-sort=`), `${box} is a sortable column`);
    assert.ok(bench(html).every((row) => row.includes(`data-depth-show="${box}"`)), `${box} for every bench player`);
    assert.match(read('team-floor.css'), new RegExp(`\\.yt\\.depth:not\\(\\[data-depth-views~="${box}"\\]\\) \\[data-depth-id\\] \\[data-depth-show="${box}"\\]`), `${box} hides when unticked`);
  }
  assert.match(html, /<button type="button" class="yt-tick" data-depth-view-go="ratings" aria-pressed="true">Ratings<\/button>/);
});

test('a heading sorts the bench highest first, then lowest first, then puts the groups back', () => {
  assert.deepEqual(ids(page({views: ['ratings'], sort: {key: 'ovr', dir: -1}}).html), ['g', 'h', 'f']);
  assert.deepEqual(ids(page({views: ['ratings'], sort: {key: 'ovr', dir: 1}}).html), ['f', 'h', 'g']);
  assert.match(page({views: ['ratings'], sort: {key: 'ovr', dir: -1}}).html, /aria-sort="descending"/);
  const {scope, state} = page({views: ['ratings']});
  const seen = [];
  for (let i = 0; i < 3; i += 1) { scope.TeamFloor.sortBy('ovr'); seen.push(state.teamSort && state.teamSort.dir); }
  assert.deepEqual(seen, [-1, 1, null]);
  scope.TeamFloor.sortBy('name');
  assert.equal(state.teamSort.dir, 1, 'names start at A');
});

test('a player with no value for the sorted column stays at the foot either way', () => {
  const rows = five().concat([player('f', {games: 3, points_per_game: 4}), player('g'), player('h', {games: 3, points_per_game: 9})]);
  assert.deepEqual(ids(page({rows, views: ['stats'], sort: {key: 'pts', dir: -1}}).html), ['h', 'f', 'g']);
  assert.deepEqual(ids(page({rows, views: ['stats'], sort: {key: 'pts', dir: 1}}).html), ['f', 'h', 'g']);
});

test('an injured bench player keeps his place, and why he is out is said in words', () => {
  const rows = five().concat([player('g', {health: {status: 'injured', games_remaining: 12, diagnosis: 'sprained ankle'}})]);
  const {html} = page({rows});
  assert.match(html, /data-why="all"/, 'the Status column shows');
  assert.match(bench(html)[0], /data-team-cell="why">[\s\S]*Out[\s\S]*sprained ankle/i);
  assert.match(bench(html)[0], /on return/);
});

test('two-way players are always listed with their games and pay; an open place lists who could take it', () => {
  const two = {player_id: 'tw1', name: 'Two Way', overall: 52, active_games: 4, active_limit: 50, seasons: [{salary_millions: 0.7}], position: 'SG'};
  const roster = {two_way_limit: 3, two_ways: [two]};
  const {html} = page({views: ['minutes', 'contracts'], data: {cutdown: {roster}}});
  const row = bench(html).find((r) => r.includes('tw1'));
  assert.match(row, /<td class="yt-g">Two-way<\/td>/);
  assert.match(row, /4 \/ 50 games/);
  assert.match(row, /<b>\$0\.7M<\/b>/);
  const js = read('home-depth.js');
  assert.match(js, /twoWayMove\(row, candidate = false\)[\s\S]*"sign", row\.player_id, "Sign two-way"[\s\S]*"convert", row\.player_id, "Make standard"[\s\S]*"release", row\.player_id, "Release"/);
  assert.match(js, /candidates: movesOpen\(\) && open \? \(room\(\)\?\.two_way_candidates/);
});

test('a waiting decision has its own column and a full-width row on a card, beside the usual Keep / Waive', () => {
  const js = read('team-floor.js');
  assert.match(js, /if \(decides\) list\.push\(\["dec", "moves", "Decision"/);
  assert.match(js, /line\("moves", "Decision", move\.decide, "is-decide is-wide"\)/);
  assert.match(read('home-depth.js'), /decisions: decisionRows\(\)/, 'your own free agents are listed with theirs');
});

test('the header keeps every way out of the page, and the minutes buttons', () => {
  const {html} = page({editable: true});
  for (const hook of ['data-depth-ahead', 'data-depth-scout', 'data-depth-payroll', 'data-depth-minutes="discard"', 'data-depth-minutes="save"']) assert.ok(html.includes(hook), hook);
  assert.match(html, /class="depth-pending" hidden/, 'only with a change waiting');
  assert.ok(html.indexOf('yt-tk') < html.indexOf('depth-body'), 'title, plans and boxes stay put above the part that scrolls');
});

test('team-floor.js draws the page when it is loaded, before the chart that hands it the pieces', () => {
  const js = read('home-depth.js');
  assert.match(js, /const floor = \(\) => globalThis\.TeamFloor \|\| null;/);
  const index = read('index.html');
  assert.ok(index.indexOf('/team-floor.js') < index.indexOf('/home-depth.js'));
  assert.match(index, /\/team-floor\.css\?v=/);
});

test('another team\'s page uses the same cards and table, with none of your tools', () => {
  const {scope} = page();
  const roster = scope.rosterRows();
  scope.HomeDepth.setForeign({rows: roster, title: 'Roster', team: 'MIA'});
  const html = scope.HomeDepth.markup(roster, false);
  assert.match(html, /class="depth yt"/);
  assert.match(html, /<h2>Roster<\/h2>/);
  for (const hook of ['data-depth-ahead', 'data-depth-scout', 'data-depth-payroll', 'data-depth-minutes="save"', 'data-coach-desk', 'data-fx-open', 'data-depth-view-go="fit"', 'data-depth-view-go="moves"', 'data-depth-view-go="coaching"']) assert.ok(!html.includes(hook), hook);
  assert.match(html, /data-team-sort="name"/);
  assert.doesNotMatch(html, /type="range"(?![^>]*disabled)/, 'their minutes cannot be moved');
});

test('the page never cuts a name with dots, and reduced motion is respected', () => {
  const css = read('team-floor.css');
  assert.doesNotMatch(css, /text-overflow:\s*ellipsis/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.yt \*/);
});
