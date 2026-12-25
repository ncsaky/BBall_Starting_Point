// Pass 9: the playoffs on Home. The bracket is Home's third screen while the playoffs are on, the next matchup sits
// under it, and your series keeps its mark through redraws.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const app = require('./app_source.cjs')();

function homeColumns(phase, available = () => true) {
  const context = {window: {}, structuredClone, state: {home: {save: {phase}}}, document: {documentElement: {dataset: {}}},
    localStorage: {getItem: () => null, setItem() {}}};
  vm.createContext(context);
  vm.runInContext(read('card-pages.js'), context);
  const pages = context.window.CardPages;
  const layout = pages.PAGES.find((page) => page.id === 'home').layout({available});
  return {pages, columns: Array.from(layout.items, (column) => column.screen), layout};
}
const ids = (node, out = []) => {
  if (node.type === 'card') out.push(node.id);
  for (const item of node.items || []) ids(item, out);
  return out;
};

test('before the playoffs Home has no bracket screen; in the play-in and playoffs it comes first', () => {
  for (const phase of ['preseason', 'regular_season', 'draft_lottery', 'free_agency']) assert.deepEqual(homeColumns(phase).columns, ['today', 'team'], phase);
  for (const phase of ['play_in', 'playoffs']) {
    const {columns, layout, pages} = homeColumns(phase);
    assert.deepEqual(columns, ['bracket', 'today', 'team'], phase);
    assert.deepEqual(ids(layout.items[0]), ['phase-playoffs-bracket', 'phase-playoffs-matchup']);
    assert.ok(pages.PAGE_CARD_IDS.has('phase-playoffs-matchup'));
  }
  // Knocked out, missed the playoffs, champion: no matchup card, the bracket stays.
  assert.deepEqual(ids(homeColumns('playoffs', (id) => id !== 'phase-playoffs-matchup').layout.items[0]), ['phase-playoffs-bracket']);
});

test('the playoffs tab is still there, and Home lands on itself', () => {
  const page = homeColumns('playoffs').pages.PAGES.find((item) => item.id === 'home-playoffs');
  assert.ok(page && !page.phaseHome);
  assert.match(read('home-desk.js'), /bracket: "Playoffs", today: "Today"/);
});

function matchupScope() {
  const scope = {state: {home: {save: {user_team: {id: 'team_det', abbrev: 'DET'}}}}, escapeHtml: String, escapeAttr: String,
    teamLabel: (team) => team?.abbrev || team, teamLogoSrc: (team) => `logo/${team}.png`, formatDashboardShortDate: () => 'May 11',
    playerHeadshotMarkup: () => '<i></i>'};
  vm.createContext(scope);
  vm.runInContext(app.slice(app.indexOf('const MATCHUP_SLOTS'), app.indexOf('// The playoff tables move while days are simmed')), scope);
  return scope;
}
const five = (team) => ['PG', 'SG', 'SF', 'PF', 'C'].map((slot) => ({id: `${team}-${slot}`, name: `${team} ${slot}`, points: 10, rebounds: 4, assists: 2.5, overall: 91}));

test('next matchup: both fives position by position, season averages, no ratings, no odds', () => {
  const html = matchupScope().playoffMatchupCard({opponent: 'NYK', home: true, date: '2027-05-11', mine: five('DET'), theirs: five('NYK')});
  assert.match(html, /Next vs NYK/);
  assert.equal([...html.matchAll(/data-dashboard-player-card/g)].length, 10);
  assert.ok(html.indexOf('DET PG') < html.indexOf('DET C') && html.indexOf('DET C') < html.indexOf('NYK PG'));
  assert.match(html, /10\.0 · 4\.0 · 2\.5/);
  assert.doesNotMatch(html, /91|OVR|%|chance|edge/i);
});

test('waiting for an opponent names who it can be; no matchup draws nothing', () => {
  const scope = matchupScope();
  assert.match(scope.playoffMatchupCard({waiting: ['BOS', 'NYK']}), /Waiting for .*BOS.*or.*NYK/s);
  assert.equal(scope.playoffMatchupCard(null), '');
});

test('your series carries its mark in the markup, by team id or abbreviation', () => {
  const scope = {state: {home: {save: {user_team: {id: 'team_det', abbrev: 'DET'}}}}};
  vm.createContext(scope);
  vm.runInContext(app.slice(app.indexOf('function seriesCard('), app.indexOf('function html(')), scope);
  assert.equal(scope.yourSeriesAttr([{id: 'team_det'}, null]), ' data-yours="true"');
  assert.equal(scope.yourSeriesAttr(['NYK', 'DET']), ' data-yours="true"');
  assert.equal(scope.yourSeriesAttr([{id: 'team_bos'}, 'NYK']), '');
});

test('a sim redraws the bracket in place and puts a result line where the matchup was', () => {
  const sim = read('app-sim.js');
  assert.match(sim, /globalThis\.Morph\.update\(shell, markup\)/);
  assert.doesNotMatch(sim, /playoff-matchup[^;]*visibility/, 'never blanked');
  assert.match(sim, /const line = playoffMatchupLine\(room\);/);
});

const side = (abbrev) => ({abbrev});
const series = (round, a, b, score, winner) => ({id: `${round}-${a}-${b}`, round, teams: [side(a), side(b)], score, winner: winner ? side(winner) : null, status: winner ? 'completed' : 'active'});

test('the line that stands in mid-sim: series won, season over, next series set, play-in games', () => {
  const scope = matchupScope();
  const line = (room) => scope.playoffMatchupLine(room);
  assert.equal(line({series: [series('first_round', 'DET', 'ATL', [4, 0], 'DET')]}), 'DET beat ATL 4–0');
  assert.equal(line({series: [series('first_round', 'NYK', 'DET', [4, 2], 'NYK')]}), 'Season over: NYK won 4–2');
  assert.equal(line({series: [series('first_round', 'DET', 'ATL', [4, 0], 'DET'), series('conference_semifinals', 'DET', 'BOS', [0, 0])]}), 'Next series: DET vs BOS');
  const game = (home, away, h, a) => ({home_team: side(home), away_team: side(away), home_score: h, away_score: a});
  assert.equal(line({series: [], play_in: {East: {games: [game('MIL', 'DET', 110, 100)]}}}), 'MIL beat DET 110–100');
  assert.equal(line({series: [], play_in: {East: {games: [game('CHA', 'ATL', 90, 80), game('MIL', 'DET', 110, 100)]}}}), 'Season over: MIL won 110–100');
  assert.equal(line({series: []}), '');
});

test('two possible opponents: your five over both, each with its series score; more than two, names only', () => {
  const scope = matchupScope();
  const room = {round: 'first_round', series: [series('first_round', 'BOS', 'NYK', [1, 0])]};
  const html = scope.playoffMatchupCard({waiting: ['BOS', 'NYK'], mine: five('DET'), rivals: [{team: 'BOS', five: five('BOS')}, {team: 'NYK', five: five('NYK')}]}, room);
  assert.equal([...html.matchAll(/data-dashboard-player-card/g)].length, 15);
  assert.match(html, /data-matchup-score="BOS">1–0</);
  assert.match(html, /data-matchup-score="NYK">0–1</);
  assert.ok(html.indexOf('DET PG') < html.indexOf('BOS PG') && html.indexOf('BOS PG') < html.indexOf('NYK PG'));
  assert.equal([...scope.playoffMatchupCard({waiting: ['BOS', 'NYK', 'MIA']}).matchAll(/data-dashboard-player-card/g)].length, 0);
});

test('the space is held for a team in the postseason and not for one that missed it', () => {
  const scope = matchupScope();
  assert.match(scope.playoffMatchupSlot({series: [series('first_round', 'DET', 'ATL', [0, 0])]}), /^<section class="playoff-matchup"/);
  assert.equal(scope.playoffMatchupSlot({series: [series('first_round', 'BOS', 'ATL', [0, 0])]}), '');
});

test('an answer overtaken by another sim is dropped', async () => {
  const scope = matchupScope();
  const room = {round: 'first_round', series: [series('first_round', 'DET', 'ATL', [0, 0])]};
  Object.assign(scope.state, {currentSave: 's', data: {playoffs: room}});
  let answer;
  Object.assign(scope, {savePayload: () => ({}), document: {querySelectorAll: () => [], createElement: () => ({content: {firstElementChild: {}}})},
    action: (name, payload, options) => { assert.equal(name, 'playoff_matchup'); assert.equal(options.lane, 'background'); return new Promise((resolve) => { answer = resolve; }); }});
  const first = scope.loadPlayoffMatchup();
  scope.state.playoffSimRun = 1;
  answer({matchup: {opponent: 'ATL'}});
  await first;
  assert.equal(scope.state.playoffMatchup.data, undefined);
  scope.state.simulationRunning = true;
  await scope.loadPlayoffMatchup();
});

test('when the bracket screen comes or goes, Home opens afresh, not on the screen that moved under it', () => {
  const pages = read('card-pages.js');
  assert.match(pages, /if \(screens && stripScreens\.has\(stripId\) && screens !== stripScreens\.get\(stripId\)\) stripLeft\.delete\(stripId\);/);
  assert.match(pages, /const opening = !stripLeft\.has\(stripId\) && !holder\.querySelector\?\.\('\[data-home-screen="bracket"\]'\)/);
});

test('a playoff Home opens on the bracket and its tabs follow the sideways scroll', () => {
  assert.match(read('card-pages.js'), /!holder\.querySelector\?\.\('\[data-home-screen="bracket"\]'\)/);
  assert.match(read('home-desk.js'), /=== "bracket" \? "home-playoffs" : "home"/);
});
