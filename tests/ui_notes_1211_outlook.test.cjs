// UI notes, 2026-12-11 (notes 2, 16, 17): one reading of a player's forecast everywhere (the depth chart, his page, the
// trade and free-agent lists), Floor and Ceiling that bracket his Peak, the page's table showing what its chart does
// not, and the depth chart's two-way free agents taking the boxes ticked above, with the overall their card shows.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const gui = path.join(root, 'src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function tiles() {
  const escape = (value) => String(value ?? '');
  const context = {state: {}, escapeHtml: escape, escapeAttr: escape, console};
  vm.createContext(context);
  vm.runInContext(read('app-trade-tiles.js'), context);
  return context;
}

// Rows as the server sends them (extension_analysis.ability_projection): this season has no range.
const rising = [
  {season: '2027-28', age: 19, low: 75.1, overall: 75.1, high: 75.1},
  {season: '2028-29', age: 20, low: 76.5, overall: 77.5, high: 79.0},
  {season: '2029-30', age: 21, low: 76.7, overall: 80.0, high: 80.7},
  {season: '2030-31', age: 22, low: 77.9, overall: 82.0, high: 82.0},
  {season: '2031-32', age: 23, low: 78.7, overall: 83.5, high: 83.5},
  {season: '2032-33', age: 24, low: 78.0, overall: 84.4, high: 84.9},
];
const prime = [
  {season: '2027-28', age: 26, low: 80.7, overall: 80.7, high: 80.7},
  {season: '2028-29', age: 27, low: 78.1, overall: 80.7, high: 83.9},
  {season: '2029-30', age: 28, low: 78.0, overall: 80.6, high: 83.9},
  {season: '2030-31', age: 29, low: 78.8, overall: 80.4, high: 83.5},
];
const veteran = [
  {season: '2027-28', age: 34, low: 76.0, overall: 76.0, high: 76.0},
  {season: '2028-29', age: 35, low: 74.1, overall: 74.7, high: 75.0},
  {season: '2029-30', age: 36, low: 72.5, overall: 73.4, high: 73.9},
];

test('one reading of a forecast: Peak and its range over every season, so Now <= Floor <= Peak <= Ceiling at any age', () => {
  const context = tiles();
  const young = context.tradeOutlookSummary(rising);
  // The depth chart read Floor 76.7 and Ceiling 80.6 two seasons on, under a Peak of 83.5 (note 17).
  assert.deepEqual([young.now, young.peak, young.low, young.high, young.peakAge, young.peakSeason], [75.1, 84.4, 78.7, 84.9, 24, '2032-33']);
  const middle = context.tradeOutlookSummary(prime);
  assert.deepEqual([middle.peak, middle.low, middle.high, middle.past], [80.7, 80.7, 83.9, true], 'a tie keeps this season as his peak');
  const old = context.tradeOutlookSummary(veteran);
  assert.deepEqual([old.peak, old.low, old.high, old.past], [76.0, 76.0, 76.0, true], 'his best season is this one');
  for (const s of [young, middle, old]) assert.ok(s.now <= s.low && s.low <= s.peak && s.peak <= s.high);
  assert.equal(context.tradeOutlookSummary([]), null);
});

test('every outlook uses that reading and the same hover text; none reads a season two years on any more', () => {
  for (const name of ['app-trade-tiles.js', 'home-depth.js', 'player-career.js']) assert.doesNotMatch(read(name), /Two seasons from now, if things go/, name);
  const depth = read('home-depth.js');
  assert.match(depth, /tradeOutlookSummary\(path\)/);
  assert.match(depth, /\.map\(\(\[label, value, field\]\) => \[label, value, outlookFieldTitle\(field, ahead\)\]\)/);
  const context = tiles();
  assert.match(context.outlookFieldTitle('low'), /^Floor: his best season over the next five if things go badly/);
  assert.match(context.outlookFieldTitle('peak', {past: false, peakAge: 24}), /^Peak: age 24, his expected best season/);
});

test('the server projects the same seasons for every outlook', () => {
  const actions = fs.readFileSync(path.join(root, 'src/nba_gm_data/app_actions.py'), 'utf8');
  const page = actions.slice(actions.indexOf('def player_outlook_payload('), actions.indexOf('def team_outlook_payload('));
  const lists = actions.slice(actions.indexOf('def team_outlook_payload('), actions.indexOf('def owner_job_payload('));
  // Both read the outlook kept for the quarter (UI notes Dec 11, third batch), made over the same seasons.
  for (const body of [page, lists]) assert.match(body, /kept_outlooks\(active, save, save_path, (\[player\]|chosen), start\)/);
  const kept = actions.slice(actions.indexOf('def kept_outlooks('), actions.indexOf('def development_projection_view('));
  assert.match(kept, /ability_projection\(active, player, start, start \+ OUTLOOK_SEASONS_AHEAD\)/);
  assert.match(fs.readFileSync(path.join(root, 'src/nba_gm_data/extension_analysis.py'), 'utf8'), /^OUTLOOK_SEASONS_AHEAD = 5$/m);
});

test('his page\'s table under the chart: Now, Peak, Floor and Ceiling, in the order every outlook uses (UI notes Dec 11, second batch)', () => {
  const shared = tiles();
  const context = {window: {}, state: {}, tradeOutlookSummary: shared.tradeOutlookSummary, outlookFieldTitle: shared.outlookFieldTitle,
    shortSeasonLabel: (value) => String(value).slice(2), ratingInkColor: () => '#336699'};
  vm.createContext(context);
  vm.runInContext(read('player-career.js'), context);
  const page = context.window.PlayerCareer;
  const html = page.outlookChart(rising, null);
  assert.match(html, /<th[^>]*>Now<\/th><th[^>]*>Peak<\/th><th[^>]*>Floor<\/th><th[^>]*>Ceiling<\/th><\/tr>/);
  assert.doesNotMatch(html, /Peak season|Pay then|Not signed/, 'no season or pay columns');
  const summary = shared.tradeOutlookSummary(rising);
  const figure = (value) => `<b style="color:#336699">${Number(value).toFixed(1)}</b>`;
  for (const value of [summary.now, summary.peak, summary.low, summary.high]) assert.ok(html.includes(figure(value)), String(value));
  assert.match(html, /title="Peak: age 24, his expected best season/, 'the peak age is on hover');
  assert.doesNotMatch(read('player-career.js'), /data-pp-pay/, 'the pay it no longer shows is not carried');
});

test('two-way free agents take every box a two-way player does, with the overall their card shows', () => {
  const depth = read('home-depth.js');
  assert.match(depth, /<li class="depth-row is-two-way is-candidate" data-depth-id="\$\{escapeAttr\(row\.player_id\)\}" data-depth-out="0">\$\{head\}\$\{overallOf\(Number\(row\.overall\)\)\}\$\{body\}<\/li>/);
  assert.doesNotMatch(depth, /A free agent who could fill the place only shows his roles/);
  assert.match(depth, /\.\.\.\(movesOpen\(\) \? room\(\)\?\.two_way_candidates \|\| \[\] : \[\]\)/, 'their outlook is asked for too');
  assert.match(depth, /\.filter\(\(id\) => !\(id in mine\.players\)\)/, 'only whoever is missing is asked for');
  assert.match(read('home-depth.css'), /\.depth\[data-depth-views~="ratings"\] \.depth-row\.is-two-way\.is-candidate > \.depth-rate \{ display: none; \}/);
  const actions = fs.readFileSync(path.join(root, 'src/nba_gm_data/app_actions.py'), 'utf8');
  const view = actions.slice(actions.indexOf('def two_way_candidates_view('), actions.indexOf('def development_projection_view('));
  assert.match(view, /"overall": round\(float\(display\.get\("overall"\) or 0\.0\), 1\), "display_ratings": display/);
  assert.doesNotMatch(view, /two_way\.overall\(/);
});
