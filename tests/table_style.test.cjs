// One table look across the game (user playtest 2026-11-22): no hover bar, flush two-tone header line,
// bold headers, and a small triangle (no column shading) on the sorted field (2026-11-24).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = name => fs.readFileSync(path.join(gui, name), 'utf8');

test('table style sheet loads after every other style sheet', () => {
  const html = read('index.html');
  const links = [...html.matchAll(/href="\/([^"?]+\.css)/g)].map(m => m[1]);
  // The glass look loads last (round 3): the light glass, then the clear glass (round 4) and the font choice; the
  // table style sheet just before them. The pages layout (branch sidebar-pages) loads after everything.
  // The progress screen's own sheet (UI polish pass) sits just before the pages layout; the shared style values load first.
  // The full-size pages' sheet (UI polish pass, Stage C) sits with it.
  // Home's own sheet (the six screens, 2026-12-08) comes after the pages layout it builds on.
  assert.deepEqual(links.slice(-9), ['table-style.css', 'glass.css', 'glass-clear.css', 'fonts.css', 'jfresh.css', 'progress.css', 'full-pages.css', 'card-pages.css', 'home-pass.css']);
  assert.equal(links[0], 'tokens.css');
});

test('rows have no left bar on hover', () => {
  assert.doesNotMatch(read('styles.css'), /tbody tr:hover \{[^}]*border-left-color/);
  assert.match(read('table-style.css'), /table tbody tr \{ border-left: 0 !important; \}/);
});

test('header line is one thick dark bar, headers are bold, the sorted field gets a triangle and no shading', () => {
  const css = read('table-style.css');
  // Taste deck 2026-11-23: one dark 3px line, not two tones.
  assert.match(css, /box-shadow: inset 0 -3px var\(--table-head-bar\) !important/);
  assert.doesNotMatch(css, /inset 0 -1px var\(--table-row-bar\), inset 0 -3px/);
  assert.match(css, /font-weight: var\(--gm-weight-bold\) !important/);
  for (const name of ['table-style.css', 'house-table.css', 'season-slideshow.css', 'glass-clear.css']) {
    assert.doesNotMatch(read(name), /linear-gradient\(var\(--(table-sorted|house-sorted|g-sorted)/, name);
  }
  assert.match(read('jfresh.css'), /th\[aria-sort="descending"\] > \.sort-label::after/);
});

test('every slideshow table header sorts on click, and paged power rankings sort as one list', () => {
  const js = read('season-slideshow.js');
  assert.match(js, /<th scope="col"[^`]*data-ss-sort tabindex="0"/);
  assert.match(js, /closest\("\.ss-table th\[data-ss-sort\]"\)/);
  // Power rankings are one table paged in place (UI-PLAYTEST-1201), so a sort orders all 30 teams, not one half.
  assert.match(js, /ss-power-rankings\$\{rowsIn\(\)\}">\$\{table\(columns, slide\.rows \|\| \[\], options\)\}/);
  assert.match(js, /const rows = \[\.\.\.table\.tBodies\[0\]\.rows\];/);
});

test('tables without their own sorting get click-to-sort; year-by-year ledgers do not', () => {
  const js = read('interface.js');
  assert.match(js, /function enhanceAutoSort\(scope\)/);
  assert.match(js, /enhance\(scope = document\) \{\n    enhanceAutoSort\(scope\);/);
  assert.match(js, /AUTO_SORT_SKIP = '\.ss-table, \.fa-cap-table, \[data-no-sort\]/);
  assert.doesNotMatch(js, /AUTO_SORT_SKIP = [^;]*trade-ledger/, 'the trade asset list sorts too');
  assert.match(js, /\^\(year\|season\)\$/);
});

test('sorting the opening roster keeps the two-way heading above separately sorted two-way players', () => {
  const js = read('interface.js');
  const code = js.slice(js.indexOf('const AUTO_SORT_ASCENDING'), js.indexOf('function enhanceAutoSort'));
  const context = {syncSortedTable: () => {}};
  vm.createContext(context);
  vm.runInContext(code, context);
  const row = (name, value, kind = '') => ({name, cells: [{textContent: name}, {textContent: String(value)}], classList: {contains: value => value === kind}});
  const standardA = row('Standard A', 90), standardB = row('Standard B', 60);
  const twoA = row('Two A', 40, 'cutdown-tw-row'), twoB = row('Two B', 80, 'cutdown-tw-row');
  const heading = {name: 'Two-way heading', cells: [{}], classList: {contains: value => value === 'cutdown-section-row'}};
  const body = {rows: [standardA, standardB, heading, twoA, twoB], append(...rows) { this.rows = rows; }};
  const table = {tBodies: [body], matches: selector => selector === '.cutdown-table'};
  const makeHead = textContent => ({textContent, attrs: {}, getAttribute(name) { return this.attrs[name]; }, setAttribute(name, value) { this.attrs[name] = value; }, removeAttribute(name) { delete this.attrs[name]; }, closest: () => table});
  const heads = [makeHead('Player'), makeHead('OVR')];
  heads.forEach(head => head.parentElement = {children: heads});
  context.sortAutoTable(heads[1]);
  assert.deepEqual(body.rows.map(item => item.name), ['Standard A', 'Standard B', 'Two-way heading', 'Two B', 'Two A']);
  context.sortAutoTable(heads[1]);
  assert.deepEqual(body.rows.map(item => item.name), ['Standard B', 'Standard A', 'Two-way heading', 'Two A', 'Two B']);
});
