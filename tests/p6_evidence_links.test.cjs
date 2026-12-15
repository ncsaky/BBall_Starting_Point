// Pass 6 polish: "Things to watch" lines that come from a chart or page link to it, and the click shows it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const read = (name) => fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui', name), 'utf8');

function load(state = {}, extra = {}) {
  const context = {window: {}, state, setTimeout: (fn, ms) => { if (!(ms >= 1000)) fn(); return 1; }, requestAnimationFrame: (fn) => fn(), ...extra};
  vm.createContext(context);
  vm.runInContext(read('player-career.js'), context);
  return context.window.PlayerCareer;
}

const detail = {player_id: 'p1', decline_watch: {per_year: -1.2}, salary_seasons: [{season: '2034-35', salary_millions: 20}],
  injury_body_map: {expected_games_total: 30, typical_games_total: 20}};

test('contract, aging and health lines are links to their evidence; an extension line is plain', () => {
  const page = load({home: {save: {}}, data: {statusDashboard: {rotation: [{id: 'p1', extension_eligible: true}]}}},
    {declineWatchApplies: () => true, shortSeasonLabel: (s) => s});
  const html = page.watch(detail);
  assert.match(html, /data-pp-evidence="payroll"[^>]*>In the last season of his contract/);
  assert.match(html, /data-pp-evidence="outlook"[^>]*>Ratings expected to slip/);
  assert.match(html, /data-pp-evidence="health"[^>]*>About 30 games/);
  assert.match(html, /<span>Can sign an extension now<\/span>/);
});

function fakeCard({current}) {
  const shown = [];
  const flash = new Set();
  const page = {hidden: false, dataset: {playerPage: '5'}, parentElement: {scrollLeft: 500, }, offsetLeft: 500, classList: {add: () => {}, remove: () => {}}};
  page.closest = () => page;
  const target = {closest: () => page, matches: () => false, offsetWidth: 1, scrollIntoView: () => shown.push('scrolled'),
    classList: {add: (c) => flash.add(c), remove: (c) => flash.delete(c), contains: () => false}};
  const pages = [{}, {}, {}, {}, {}, page];
  const root = {dataset: {page: String(current)}, querySelectorAll: (sel) => (sel === '[data-player-page]' ? pages : [])};
  const card = {querySelector: (sel) => (sel === '.player-card-page--health > *' ? target : null), querySelectorAll: () => [], _showPlayerCardPage: (i, o) => shown.push(`page ${i}${o?.smooth ? ' smooth' : ''}`)};
  const button = {dataset: {ppEvidence: 'health'}, ownerDocument: {}, closest: (sel) => (sel.includes('clipboard-player-card') ? card : sel.includes('data-player-pages') ? root : null)};
  return {button, shown, flash};
}

test('a link to another page slides there first, then marks the spot; on its own page it just scrolls and marks', () => {
  const page = load();
  const away = fakeCard({current: 1});
  assert.equal(page.showEvidence(away.button), true);
  assert.deepEqual(away.shown.slice(0, 1), ['page 5 smooth']);
  assert.ok(away.flash.has('pp-evidence-flash'));
  const here = fakeCard({current: 5});
  page.showEvidence(here.button);
  assert.deepEqual(Array.from(here.shown), ['scrolled']);
});
