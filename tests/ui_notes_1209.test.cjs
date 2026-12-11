// UI notes, 2026-12-09 (batch 10:46): the projection for free agents, the contract screen's route text, the depth
// chart's morale faces in the offseason, no Trade Room button in free agency, and the market's cap position as a table.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const gui = path.join(root, 'src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

test('a free agent gets a projection: only an unknown or retired player has none', () => {
  const actions = fs.readFileSync(path.join(root, 'src/nba_gm_data/app_actions.py'), 'utf8');
  const body = actions.slice(actions.indexOf('def player_outlook_payload('), actions.indexOf('def team_outlook_payload('));
  assert.match(body, /if player is None or player\.get\("_inactive_player"\) or player_id in set\(save\.get\("retired_player_ids"\) or \[\]\):/);
  assert.doesNotMatch(body, /not player\.get\("team_id"\)/);
});

test('the signing route text wraps instead of ending in dots, and its explanation sits under the drop-down', () => {
  const css = read('contract-talks.css');
  assert.doesNotMatch(css, /\.ct-form\.is-fa \.ct-locks \{ white-space: nowrap; overflow: hidden; text-overflow: ellipsis; \}/);
  assert.match(css, /\.ct-form\.is-fa \.ct-locks \{ white-space: normal; overflow: visible; \}/);
  assert.match(css, /\.ct-form\.is-fa \.ct-inline > \.xh-what \{ grid-column: 2; margin: 0 !important; \}/);
});

test('the offseason snapshot carries the morale numbers, and every path that applies a snapshot keeps them', () => {
  const actions = fs.readFileSync(path.join(root, 'src/nba_gm_data/app_actions.py'), 'utf8');
  assert.match(actions, /"phase_only": True,\s*"morale": morale_report\(canonical, save_path, team_query, prepared_save=save, prepared_active=active\)\}/);
  const sim = read('app-sim.js');
  assert.match(sim, /if \(snapshot\.morale\) state\.data\.dashboardMorale = snapshot\.morale;\s*if \(snapshot\.phase_only\) return snapshot;/);
  assert.match(sim, /if \(result\.dashboard_snapshot\?\.morale\) state\.data\.dashboardMorale = result\.dashboard_snapshot\.morale;\s*await ensureViewData\(true\);/);
  assert.match(read('day-clock.js'), /if \(result\.dashboard_snapshot\?\.morale\) st\.data\.dashboardMorale = result\.dashboard_snapshot\.morale;/);
});

test('the market\'s cap position is a one-row table: a heading over each figure, the over-the-line ones in red', () => {
  const app = require('./app_source.cjs')();
  const start = app.indexOf('function freeAgencyBooksTable(');
  const source = app.slice(start, app.indexOf('\n}\n', start) + 2);
  const context = {
    escapeHtml: (v) => String(v), escapeAttr: (v) => String(v),
    money: (v) => (v == null ? '' : `$${Number(v).toFixed(1)}M`),
    signedMoney: (v) => (v == null ? '' : `${v < 0 ? '-' : '+'}$${Math.abs(Number(v)).toFixed(1)}M`),
    teamPlaceTone: () => '', teamPlaceTitle: () => 'How players see the team', teamPlaceMeter: () => '<i class="place-meter"></i>',
    freeAgencyRosterMaximum: () => 15, freeAgencyMaxOffer: () => 15.5, shortSeasonLabel: (s) => s,
    pageInfoMark: () => '<i class="g-info">i</i>',
  };
  vm.createContext(context);
  vm.runInContext(`${source}; globalThis.books = freeAgencyBooksTable;`, context);
  const html = context.books(
    {team_place: {word: 'Neutral'}, roster_count: 12, signing_season: '2027-28'},
    {salary_total_millions: 157.5, tax_space_millions: 50},
    {cap_room_millions: -2, room_under_first_apron_millions: 58.9},
  );
  assert.match(html, /^<table class="fa-books-table" data-no-sort aria-label="2027-28 cap position"/);
  const heads = [...html.matchAll(/<th scope="col">([^<]+)(?:<i class="g-info">i<\/i>)?<\/th>/g)].map((m) => m[1]);
  assert.deepEqual(heads, ['Place to play', 'Roster', 'Payroll', 'Cap room', 'Under tax', 'Under 1st apron', 'Largest offer']);
  assert.equal((html.match(/<tr>/g) || []).length, 2, 'one heading row and one row of figures');
  assert.match(html, /<td class="is-over">-\$2\.0M<\/td>/);
  // UI notes Dec 10: the word has a small meter beside it, so the row has some colour.
  assert.match(html, /<td title="How players see the team"><i class="place-meter"><\/i>Neutral<\/td>/);
  assert.doesNotMatch(app, /class="fa-cap-chips"/, 'no tiles left in the market head');
  const css = read('full-pages.css');
  assert.match(css, /\.fa-market-head \.fa-books-table thead th \{[^}]*border-bottom: 1\.5px solid var\(--gm-line-strong\) !important;[^}]*font: var\(--gm-weight-bold\) var\(--gm-size-small\)\/1\.2 var\(--gm-font\) !important; \}/);
  assert.match(css, /\.fa-market-head \.fa-books-table tbody tr:hover td \{ background: var\(--gm-glass-tile\) !important; \}/);
});
