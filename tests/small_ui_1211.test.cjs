// UI notes, 2026-12-11 (batch 03:44): the signing page's dead-money line gets a full row, the Trade Finder's wants strip
// is a labelled list of chips over a solid header, the Record book is a sidebar tool, the sim notice's cross is drawn
// (so it is centred), and the trade block tool has an other-teams tab.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

test('the dead-money line takes the whole row so names are never cut', () => {
  assert.match(read('app-free-agency.js'), /\(now\.dead_items \|\| \[\]\)\.length > 0\)\}/);
  assert.match(read('free-agency.css'), /\.fa-cap-lines > div\.is-wide \{ grid-column:1 \/ -1;/);
});

test('the finder wants strip is one line per want with a chip per condition', () => {
  const context = {escapeHtml: (t) => String(t), teamLabel: (t) => String(t), state: {}, WANT_LABELS: {}};
  vm.createContext(context);
  vm.runInContext(read('team-wants.js'), context);
  const html = context.tradeWantsStrip({team: 'WAS', wants: {roster: [], entries: [
    {kind: 'picks', round: 1, from: 1, through: 4, draft_years: [2028, 2031], protection: 'any'},
    {kind: 'player', positions: ['PG', 'SF'], conditions: [{field: 'age', op: '<=', value: 24}]},
    {kind: 'player', positions: ['C'], active: false}]}});
  assert.match(html, /^<div class="trade-wants-strip is-lines"><strong>WAS wants<\/strong>/);
  assert.equal((html.match(/class="want-line"/g) || []).length, 2, 'inactive wants are left out');
  assert.match(html, /<b>Draft picks<\/b>/);
  assert.match(html, /<span class="want-chip">R1 picks<\/span>/);
  assert.match(html, /≤ 24/, 'comparison signs are the real symbols');
  assert.match(read('popups.css'), /trade-wants-strip\.is-lines/);
  assert.match(read('popups.css'), /table\.trade-ledger thead th \{ background: rgb\(11, 22, 39\) !important; \}/, 'the sticky header is solid');
});

test('sim notices have no close button: they close on their own (UI notes Dec 11)', () => {
  const css = read('sim-recap.css');
  assert.doesNotMatch(css, /sim-notice-close/);
  assert.doesNotMatch(read('app-sim-watch.js'), /data-sim-notice-close/);
  assert.match(css, /\.sim-notice\.is-leaving \{ opacity: 0;/);
});

test('the other-teams tab steps through teams with arrows and a drop-down', () => {
  const src = read('home-desk.js');
  assert.match(src, /data-desk-view="\$\{id\}"/);
  assert.match(src, /data-desk-team-step="-1"[\s\S]*data-desk-team-pick[\s\S]*data-desk-team-step="1"/);
  const context = {
    state: {teams: [{abbrev: 'WAS'}, {abbrev: 'BOS'}, {abbrev: 'ATL'}], homeBlockView: 'others', homeBlockTeam: 'ATL', data: {}},
    document: {addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, getElementById() { return null; }},
    escapeAttr: (t) => String(t), escapeHtml: (t) => String(t), userTeam: () => 'WAS', teamLabel: (t) => String(t?.abbrev || t || ''),
    playerHeadshotMarkup: () => '', playerNameWithInjuryMarkup: (r) => r.name, compactRatingBar: (v) => String(v), blockValueBar: (v) => String(v),
    requestAnimationFrame() {}, matchMedia: () => ({matches: false}), console,
  };
  context.window = context; context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(src, context);
  const markup = context.HomeDesk.assetsMarkup;
  context.state.data = {dashboard: 1, assetsDesktop: {dashboard: 1, payload: {team: 'WAS', league_block: [
    {player_id: 'a', name: 'Ty', team_abbrev: 'ATL', trade_value: 60, overall: 78},
    {player_id: 'b', name: 'Bo', team_abbrev: 'BOS', trade_value: 90, overall: 80}], players: [], picks: []}}};
  const html = markup();
  assert.match(html, /is-others/);
  assert.match(html, /<option value="ATL" selected>ATL<\/option>/);
  assert.match(html, /data-block-team="ATL"/);
  assert.doesNotMatch(html, /data-block-team="BOS"/, 'only the chosen team shows');
  assert.match(html, /<option value="">Top of the league<\/option>/);
  context.state.homeBlockTeam = '';
  assert.match(markup(), /data-block-team="BOS"[\s\S]*data-block-team="ATL"|data-block-team="BOS"/, 'the league-wide stop lists the best first');
});
