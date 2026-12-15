// UI-CARD-1202: the player card, the shared comparison, the option page and the exception words (user notes, 2026-12-01).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const app = require('./app_source.cjs')();

function load(files, extra = {}) {
  const context = {globalThis: null, document: {addEventListener() {}}, ...extra};
  context.globalThis = context;
  vm.createContext(context);
  for (const file of files) vm.runInContext(read(file), context, {filename: file});
  return context;
}

test('every exception and route has one plain sentence, and the trade matching rule carries the deal\'s numbers', () => {
  const {ExceptionHelp: help} = load(['exception-help.js']);
  for (const id of ['bird', 'cap_room', 'minimum', 'room_mle', 'non_taxpayer_mle', 'taxpayer_mle', 'bi_annual', 'rookie_scale', 'rookie_option', 'team_option', 'salary_match']) {
    const row = help.get(id);
    assert.ok(row && row.name && row.what.endsWith('.'), id);
  }
  assert.equal(help.get('nonsense'), null);
  assert.match(help.title('bi_annual'), /^Bi-annual exception: .*two years/);
  assert.match(help.title('non_taxpayer_mle'), /four years.*first apron/);
  assert.match(help.title('taxpayer_mle'), /two years.*second apron/);
  assert.match(help.salaryMatch({after: 180, tax: 190}), /no salary matching is needed/);
  assert.match(help.salaryMatch({after: 200, tax: 190, out: 10, limit: 17.5, incoming: 12}), /at most \$17\.5M: 125% of the \$10\.0M it sends, plus \$5M\. It takes back \$12\.0M/);
});

test('signing, talks, the cap sheet and the trade room all read the shared exception words', () => {
  const fa = read('app-free-agency.js');
  // Pass 4, phase 2: the signing page's "By year" line names the way he is paid; what it allows is its hover text.
  assert.match(fa, /const what = globalThis\.ExceptionHelp\?\.get\(quote\.route\)\?\.what \|\| "";\s*const about = \[`Paid with \$\{quote\.label \|\| "the best legal way"\}\$\{what \? `: \$\{what\}` : ""\}`/, 'the way he is paid, and what it allows');
  assert.match(fa, /freeAgencyRouteHelp\(draft\.route, preview\.quote\)/, 'the route picker explains the chosen way');
  assert.match(fa, /<th scope="row" title="\$\{escapeAttr\(globalThis\.ExceptionHelp\?\.title\(key\)/, 'exception rows on the cap sheet');
  assert.match(read('contract-talks.js'), /data-ct-routehelp/, 'contract talks: one line under How you pay');
  assert.ok(read('app-trades.js').includes('title="${escapeAttr(globalThis.ExceptionHelp?.salaryMatch(flow) || "")}"'), 'the trade salary status explains the matching rule');
  const index = read('index.html');
  for (const file of ['exception-help.js', 'exception-help.css', 'player-compare.js', 'player-compare.css', 'option-page.js', 'option-page.css']) assert.ok(index.includes(`/${file}?v=`), file);
});

function compareContext() {
  return load(['player-compare.js'], {
    escapeHtml: (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;'),
    shortSeasonLabel: (s) => String(s).replace(/^\d{2}(\d{2})-(\d{2})$/, '$1-$2'),
    ratingInkColor: () => '#7cc0ff',
    PLAYER_ROLE_CHIPS: {primary_handler: ['Primary handler', 'good']},
    PC4_TIER: {core_rotation: 'Core rotation'},
  });
}
const detail = (id, over = {}) => ({
  player_id: id, name: `Player ${id}`, position: 'PG', age: 27, team: {abbrev: 'DEN'}, trade_value: 60, health_risk: 2, upside_remaining: 1, decline_watch: {per_year: -0.5},
  ratings: {overall: 70, offense: 72, defense: 65, shooting: 60, creation: 55, handle: 70, passing: 66, rim_pressure: 50, defense_x: 1, rim_deterrence: 40, rebounding: 30, athleticism: 60, iq: 70},
  inputs_profile: {header: {ovr: 75, off: 76, def: 70}, coach: {primary_off_role: 'primary_handler', primary_def_role: 'Hidden', minutes_projection: 28, rotation_priority: 'core_rotation'}},
  salary_seasons: [{season: '2026-27', salary_millions: 20}, {season: '2027-28', salary_millions: 21}, {season: '2028-29', salary_millions: null}],
  ...over,
});

test('the shared comparison reads the engine header values, marks the best of each row, and never invents a missing number', () => {
  const c = compareContext();
  const a = c.PlayerCompare.facts(detail('a'));
  const b = c.PlayerCompare.facts(detail('b', {inputs_profile: {header: {ovr: 80, off: 70, def: 70}, coach: {}}, health_risk: 1, salary_seasons: [], trade_value: null}));
  assert.equal(a.ovr, 75, 'the header OVR, not the legacy rating');
  assert.equal(a.salary, '$20.0M × 2');
  assert.equal(a.through, '27-28');
  assert.equal(a.offRole, 'Primary handler');
  assert.equal(a.defRole, 'Not yet seen');
  assert.equal(b.minutes, null);
  assert.equal(b.salary, 'None');
  const bestOf = (row) => [...c.PlayerCompare.bestIndexes(row)];
  const rows = c.PlayerCompare.rows([a, b]);
  const byLabel = Object.fromEntries(rows.map((row) => [row.label, row]));
  assert.deepEqual(bestOf(byLabel.Overall), [1], 'higher overall is best');
  assert.deepEqual(bestOf(byLabel.Offense), [0]);
  assert.deepEqual(bestOf(byLabel['Injury risk']), [1], 'lower risk is best');
  assert.deepEqual(bestOf(byLabel['Trade value']), [], 'one unknown value means no best');
  assert.deepEqual(bestOf(byLabel.Salary), [], 'salary has no best');
  assert.deepEqual(bestOf(byLabel.Age), [], 'age has no best');
  assert.ok(!rows.some((row) => row.label === 'Handle' && row.section !== 'Key skills'));
  const html = c.PlayerCompare.tableMarkup([a, b]);
  assert.ok(html.includes('class="is-best"') && html.includes('Key skills') && html.includes('Role and minutes') && html.includes('Age and trend'));
});

test('the comparison is reachable from the card, the trade room and free agency', () => {
  // UI notes Dec 10: the card's own Compare puts the other player's marks on this card (card-versus.js).
  assert.match(read('app-player-card.js'), /data-card-versus="\$\{escapeAttr\(detail\.player_id \?\? detail\.id\)\}"[^>]*>Compare</);
  const offseason = read('app-draft-offseason.js');
  assert.doesNotMatch(offseason, /data-compare-open=/, 'not on the decision rows (user, 2026-12-04)');
  assert.match(read('app-trades.js'), /tr-side-compare" data-compare-open=/);
  assert.match(read('app-player-card.js'), /globalThis\.PlayerCompare\.open\(ids, \{extra:/, 'free agents use the same comparison');
  assert.ok(!/<h3>Compare Free Agents|title: "Compare Free Agents"/.test(app), 'the old free-agent-only table is gone');
});

test('a pending rookie or team option gets a first tab drawn like the contract talks (user, 2026-12-01)', () => {
  const card = read('app-player-card.js');
  assert.match(card, /globalThis\.OptionPage\?\.itemFor\?\.\(detail\)/);
  assert.match(card, /player-card-page--talks player-card-page--option/);
  const state = {
    data: {setRoster: {items: [{kind: 'rookie_option', status: 'pending', player_id: 'p1', name: 'A', season: '2027-28', salary_millions: 15.6, deadline: '2026-11-02', text: 'Your decision.'}, {kind: 'rookie_option', status: 'exercised', player_id: 'p2'}]}},
    home: {save: {current_date: '2026-10-20'}}, playerCardDetails: {},
  };
  const c = load(['option-page.js', 'exception-help.js'], {state, escapeHtml: (v) => String(v ?? ''), shortSeasonLabel: (s) => s, shortDate: (s) => s});
  assert.ok(c.OptionPage.itemFor({player_id: 'p1'}));
  assert.equal(c.OptionPage.itemFor({player_id: 'p2'}), null, 'a decided option has no decision page');
  assert.equal(c.OptionPage.itemFor({player_id: 'p3'}), null);
  const markup = c.OptionPage.pageMarkup({player_id: 'p1'}, c.OptionPage.itemFor({player_id: 'p1'}));
  assert.ok(markup.includes('data-op-host') && markup.includes('data-op-player="p1"'));
  const page = read('option-page.js');
  for (const text of ['The read', 'The decision', 'Your move', 'data-op-act="keep"', 'data-op-act="decline"', 'ct-open-row', 'ct-fxs']) assert.ok(page.includes(text), text);
  assert.match(page, /decideOffseasonOption\(id, exercise\)/, 'the same decision the Set The Roster table makes');
});
