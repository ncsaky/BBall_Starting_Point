// UI notes of 2026-12-11: the playoffs page, the year-end recap slides, the draft night board and order, the finished
// draft (results table with how far each pick went from the league's consensus, draft-night trade cards, your picks)
// and the prospect card's outlook.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const app = require('./app_source.cjs')();

function functionSource(source, name, next) {
  const start = source.indexOf(`function ${name}(`);
  const end = source.indexOf(next, start + 1);
  assert.ok(start >= 0 && end > start, `${name} is in the source`);
  return source.slice(start, end);
}

const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (value) => escapeHtml(value).replace(/"/g, '&quot;');

function draftScope(extra = {}) {
  const draft = read('app-draft-offseason.js');
  const scope = vm.createContext({
    escapeHtml, escapeAttr,
    teamLabel: (team) => (team && typeof team === 'object' ? team.abbrev : team) || '',
    draftTeamLogo: (team) => `<logo ${(team && team.abbrev) || team}>`,
    heightFromRow: (row) => row.height || '',
    heightToInches: (text) => { const m = /^(\d+)'(\d+)"$/.exec(text || ''); return m ? Number(m[1]) * 12 + Number(m[2]) : NaN; },
    textValue: (row) => row.headline || '',
    state: {data: {draft: {draft_board: {}}}},
    draftBoardRows: () => [{id: 'p10', consensusRank: 26}, {id: 'p11', consensusRank: 7}, {id: 'p12', consensusRank: 12}],
    ...extra,
  });
  vm.runInContext(functionSource(draft, 'draftSummaryRows', '// Draft-night trades, readable'), scope);
  vm.runInContext(`const DRAFT_SUMMARY_COLUMNS = ${draft.match(/const DRAFT_SUMMARY_COLUMNS = (\[[\s\S]*?\n\]);/)[1]};`, scope);
  vm.runInContext(functionSource(draft, 'completedDraftTradeRecap', 'function draftTeamLogo('), scope);
  return scope;
}

const pickRow = (pick, id, team, name, extra = {}) => ({selection: {overall_pick: pick, round: pick > 30 ? 2 : 1}, team: {abbrev: team}, prospect: {id, name, position: 'C', age: 20, height: `6'${pick % 12}"`}, explanation: `${team}: the best player left on their board.`, ...extra});

test('playoffs: the injuries tabs sit on the title line, so both tables start level', () => {
  const css = read('full-pages.css');
  assert.match(css, /\[data-pages-slot="phase-playoffs-injuries"\] \.playoff-injuries-toolbar \{ position: absolute; top: -34px; right: 0;/);
  assert.match(css, /\[data-pages-slot="phase-playoffs-injuries"\] \.playoff-injuries-panel \{[^}]*position: static !important/);
});

test('the finished draft shows each pick against the league consensus and sorts by it', () => {
  const scope = draftScope();
  const rows = [pickRow(10, 'p10', 'DEN', 'Malachi Moreno'), pickRow(11, 'p11', 'GSW', 'Colben Landrew'), pickRow(12, 'p12', 'HOU', 'Adan Diggs')];
  let html = scope.completedDraftSummary(rows);
  for (const heading of ['League rank', 'Vs. league']) assert.ok(html.includes(heading), `a ${heading} column`);
  assert.match(html, /class="draft-summary-move is-up" title="Taken 16 picks before the league had him">▲16</);
  assert.match(html, /class="draft-summary-move is-down" title="Went 4 picks after the league had him">▼4</);
  assert.match(html, /<span class="draft-summary-move">Even<\/span>/);
  assert.equal((html.match(/data-draft-summary-sort="/g) || []).length, 9, 'every heading is a sort button');
  assert.match(html, /title="DEN: the best player left on their board\.">the best player left on their board\.<\/td>/, 'the Why column drops the team prefix; the hover keeps it');

  scope.state.draftSummarySort = {key: 'move', direction: 'asc'};
  html = scope.completedDraftSummary(rows);
  const order = [...html.matchAll(/<strong>#(\d+)<\/strong>/g)].map((m) => m[1]);
  assert.deepEqual(order, ['11', '12', '10'], 'biggest reach last when sorted low to high');
  assert.match(html, /aria-sort="ascending"><button type="button" data-draft-summary-sort="move">Vs\. league<i class="sort-tri"/);
});

test('the results table sort buttons are wired and keep the scroll place', () => {
  const actions = read('app-phase-actions.js');
  assert.match(actions, /root\.querySelectorAll\("\[data-draft-summary-sort\]"\)\.forEach/);
  assert.match(actions, /const highFirst = \["move", "age", "height"\]\.includes\(key\);/);
  assert.match(actions, /state\.draftSummaryView = \{ top: summaryScroll\?\.scrollTop \|\| 0/);
  assert.match(actions, /requestAnimationFrame\(alignDraftOrder\)/);
});

test('draft-night trades are cards: each team and what it got, one line a piece', () => {
  const scope = draftScope();
  const html = scope.completedDraftTradeRecap([
    {overall_pick: 7, reason: 'SAC moved up for a guard', sides: [
      {team: {abbrev: 'SAC'}, assets: [{label: 'No. 7', player: 'Beckham Black'}]},
      {team: {abbrev: 'GSW'}, assets: [{label: 'No. 11', player: 'Colben Landrew'}, {label: '2035 2nd (GSW)'}]},
    ]},
    {headline: 'Pick #40 (owned by BOS) for cash'},
  ]);
  assert.match(html, /<article class="draft-trade-card" title="SAC moved up for a guard"><header><span>Pick #7<\/span><\/header>/);
  assert.match(html, /<strong>SAC gets<\/strong><ul><li title="No\. 7"><b>No\. 7<\/b><span>Beckham Black<\/span><\/li><\/ul>/);
  assert.match(html, /<li title="2035 2nd \(GSW\)"><b>2035 2nd \(GSW\)<\/b><\/li>/);
  assert.match(html, /<p class="draft-trade-headline">Pick #40 \(owned by BOS\) for cash<\/p>/, 'a trade without sides falls back to its headline');
  assert.equal(scope.draftTradeCount([{}, {}]), '2 trades');
  assert.equal(scope.draftTradeCount([]), 'No trades');
});

test('your picks list the team\'s own picks with where each came from', () => {
  const scope = draftScope();
  const html = scope.draftYourPicks({team: 'WAS', draft_timeline: [
    {...pickRow(9, 'a', 'WAS', 'Darius Wabbington'), draft_status: 'current', via: {abbrev: 'POR'}},
    {...pickRow(10, 'b', 'LAC', 'Somebody Else'), draft_status: 'upcoming'},
    {...pickRow(59, 'c', 'WAS', 'Late Pick'), draft_status: 'selected', via: {abbrev: 'LAL'}},
  ]});
  assert.equal((html.match(/draft-your-pick /g) || []).length, 2);
  assert.match(html, /is-current"><span class="draft-pick-number">9<\/span><logo POR><div><strong>On the clock<\/strong><small>Round 1 · via POR<\/small>/);
  assert.match(html, /is-complete"><span class="draft-pick-number">59<\/span><logo LAL><div><strong>Late Pick<\/strong><small>C · Round 2 · via LAL<\/small>/);
  assert.match(scope.draftYourPicks({team: 'WAS', draft_timeline: []}), /No picks this year\./);
});

test('draft night: the order lines up with the board and its rows take the board\'s row height', () => {
  const draft = read('app-draft-offseason.js');
  const css = read('full-pages.css');
  assert.match(draft, /<div class="draft-ledger-labels" aria-hidden="true"><span>Pick<\/span><span>Team<\/span><\/div>/);
  assert.match(draft, /data-draft-order-spacer aria-hidden="true" style="height:\$\{Number\(state\.draftOrderGap\) \|\| 0\}px"/);
  assert.match(functionSource(draft, 'alignDraftOrder', '\n}\n'), /head\.getBoundingClientRect\(\)\.top - labels\.getBoundingClientRect\(\)\.top \+ spacer\.offsetHeight/);
  assert.match(draft, /spacer\.parentElement\.style\.setProperty\("--draft-row-h"/);
  assert.match(css, /\.draft-order-ledger-panel \.draft-ledger-scroll \{ flex: 0 0 auto !important; height: calc\(var\(--draft-row-h, var\(--prospect-row, var\(--gm-row-h\)\)\) \* 8\) !important;/);
  assert.match(draft, /\$\{draftYourPicks\(draft\)\}/, 'your picks fill the space under the order');
  assert.match(draft, /\[row\.position, row\.age === "" \|\| row\.age == null \? "" : row\.age, row\.height\]/, 'the name line carries his height');
});

test('the prospect card shows his outlook: today, peak, floor, ceiling, your scouts, scouted and the league boards', () => {
  const card = read('app-player-card.js');
  const scope = vm.createContext({escapeHtml, escapeAttr});
  vm.runInContext(functionSource(card, 'prospectOutlookStrip', 'function collegeProfileStrip('), scope);
  const html = scope.prospectOutlookStrip({rank: 14, consensusRank: 16, consensusBest: 14, consensusWorst: 35, draftRangeLow: 15, draftRangeHigh: 20, scoutedPct: 87, scout: {now: 70.5, potential: 73.8, floor: 71.1, ceiling: 78.3}});
  for (const label of ['Today', 'Expected peak', 'Floor', 'Ceiling', 'Your scouts', 'Scouted', 'League boards']) assert.ok(html.includes(`<small>${label}</small>`), label);
  assert.match(html, /#14<em class="is-up">▲2<\/em>/);
  assert.match(html, /No\. 14–35 · consensus No\. 16/);
  assert.match(html, /class="is-dot"/);
  assert.equal(scope.prospectOutlookStrip(null), '');
  assert.match(card, /\$\{detail\.is_prospect \? prospectOutlookStrip\(detail\.board_outlook\) : ""\}/);
  assert.match(read('app-phase-pages.js'), /board_outlook:row/);
});

test('generated prospects get their scouting notes beside the season line, not in place of it', () => {
  const card = read('app-player-card.js');
  assert.match(card, /detail\.scouting_profile && !detail\.college_profile && !detail\.scouting_profile\.generated \? scoutingProfileStrip/);
  assert.match(card, /detail\.scouting_profile\?\.generated \? scoutingProfileStrip\(detail\.scouting_profile\) : ""/);
});

test('the year-end look-ahead slide: pick of the field, payroll bar and the league boards for each prospect', () => {
  const source = read('season-slideshow.js');
  const window = {matchMedia: () => ({matches: false}), addEventListener() {}, dispatchEvent() {}};
  const document = {readyState: 'complete', getElementById: () => null, addEventListener() {}, body: {classList: {add() {}, remove() {}}}};
  const context = vm.createContext({window, document, requestAnimationFrame: (fn) => fn(), CustomEvent: class {}});
  vm.runInContext(source, context);
  const html = window.SeasonSlideshow.RENDER.look_ahead({key: 'look_ahead',
    draft: {status: 'lottery', lottery_position: 5, lottery_teams: 16, odds_first_pick: 9},
    cap: {season: '2028-29', payroll_millions: 160, tax_line_millions: 170, hard_cap_millions: 190, tax_space_millions: 10, hard_cap_space_millions: -2},
    prospects: [{consensus_rank: 1, name: 'Top Guy', your_rank: 3, consensus_best: 1, consensus_worst: 4, consensus_middle: [1, 2], school: 'Duke'}]});
  assert.match(html, /No\. 5<small> of 16<\/small>/);
  assert.match(html, /Under the tax/);
  assert.match(html, /Over the hard cap/);
  assert.match(html, /League boards: No\. 1–4/);
  assert.match(html, /class="is-dot"/);
});

test('index.html bumps the cache tag for every file this batch changed', () => {
  const index = read('index.html');
  for (const tag of [/app-draft-offseason\.js\?v=[\w-]+"/, /app-phase-actions\.js\?v=(?:notes1211|cards1)/, /app-phase-pages\.js\?v=(?:notes1211|pass9)/]) assert.match(index, tag);
  assert.ok(app.includes('function prospectOutlookStrip('), 'the app source has the outlook strip');
});
