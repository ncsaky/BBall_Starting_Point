// The draft class on Home's Roster screen (user, 2026-12-09): the best six as cells beside the staff, sortable, with the
// Your draft picks button in the heading; and the other Home changes of the same batch (Today's month on top, Your job's
// plan over what moved it, heading rows centred).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function load(sort) {
  const escape = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const context = {
    state: {dashboardProspectSort: sort},
    escapeHtml: escape, escapeAttr: escape, clampNumber: (value, low, high) => Math.min(high, Math.max(low, value)),
    ratingInkColor: (value) => `ink${Math.round(value)}`, performanceBarColor: () => '#888', performanceBarStyle: () => '', playerRatingBarStyle: () => '',
    console, globalThis: {},
  };
  vm.createContext(context);
  vm.runInContext(read('app-season-cards.js'), context);
  return context;
}

const prospect = (id, name, consensusRank, ours, now, extra = {}) => ({
  id, name, position: 'PG', age: 20, sourceTeam: 'Kansas', consensusRank, rank: ours, consensusBest: 1, consensusWorst: 30, draftRangeLow: 3, draftRangeHigh: 12, rankChange: -2,
  scout: {now, potential: now + 5, ceiling: now + 9, floor: now + 1}, prospect: {headshot_url: `https://faces.test/${id}.png`}, ...extra,
});
const rows = [
  prospect('p1', 'Alpha One', 4, 2, 70), prospect('p2', 'Bravo Two', 1, 3, 75), prospect('p3', 'Charlie Three', 2, 1, 72), prospect('p4', 'Delta Four', 7, 9, 80),
  prospect('p5', 'Echo Five', 3, 4, 68), prospect('p6', 'Foxtrot Six', 5, 5, 66), prospect('p7', 'Golf Seven', 6, 7, 77, {scout: {}}), prospect('p8', 'Hotel Eight', 8, 6, 74),
];
const namesOf = (html) => [...html.matchAll(/<b class="hstaff-name">([^<]+)<\/b>/g)].map((match) => match[1]);

test('six cells in staff-cell form, best league rank first by default; the other two are cut', () => {
  const html = load().homeProspectsPanel(rows);
  assert.deepEqual(namesOf(html), ['Bravo Two', 'Charlie Three', 'Echo Five', 'Alpha One', 'Foxtrot Six', 'Golf Seven']);
  assert.equal((html.match(/<button type="button" class="hstaff-cell hpros-cell" data-draft-prospect-card="/g) || []).length, 6, 'each cell opens the scouting report');
  assert.match(html, /<div class="front is-solo hstaff hpros">/, 'the staff panel\'s own shell, so the two columns share their styles');
  assert.match(html, /<span class="hstaff-photo"><span class="hstaff-face"><img src="https:\/\/faces\.test\/p2\.png"/);
  assert.match(html, /<span class="hpros-pos">PG<\/span><span class="hpros-age">20<\/span><span class="hpros-school">Kansas<\/span>/);
  assert.match(html, /<em class="">#1<\/em><em class="is-ours">#3<\/em>/, 'the league rank and your scouts\' rank each have a column');
});

test('every cell carries the boards\' spread and your scouts\' four numbers, "—" where the fog hides them', () => {
  const html = load().homeProspectsPanel(rows);
  const first = html.split('<li>')[1];
  for (const part of ['hstaff-whisker', 'hstaff-box', 'hstaff-median', 'hstaff-dot']) assert.ok(first.includes(part), part);
  assert.match(first, /<small>Today<\/small><b style="color:#[0-9a-f]{6}">75\.0<\/b>[\s\S]*<small>Peak<\/small>[\s\S]*<small>Floor<\/small>[\s\S]*<small>Ceiling<\/small>/);
  assert.match(first, /title="League consensus: #1\nMost teams \(the middle half\): #3 to #12\nEvery team: #1 to #30\nYour scouts: #3 \(down 2 since last month\)"/);
  assert.match(html, /<small>Today<\/small><b>—<\/b>/, 'a prospect with no scouting read shows dashes');
});

test('every column heading shares the table\'s sort wiring; the active one carries the arrow, a click on a rating starts high-to-low', () => {
  const html = load({key: 'now', direction: 'desc'}).homeProspectsPanel(rows);
  assert.deepEqual([...html.matchAll(/data-season-prospect-sort="(\w+)" aria-pressed="(\w+)"/g)].map((match) => `${match[1]}:${match[2]}`),
    ['rank:false', 'yours:false', 'name:false', 'position:false', 'age:false', 'from:false', 'style:false', 'now:true', 'potential:false', 'floor:false', 'ceiling:false', 'range:false', 'scouted:false']);
  assert.match(html, /Today<i class="season-prospect-sort-arrow" aria-hidden="true">▼<\/i>/);
  assert.deepEqual(namesOf(html), ['Delta Four', 'Bravo Two', 'Hotel Eight', 'Charlie Three', 'Alpha One', 'Echo Five'], 'highest Today first; the one with no scouting read would be last');
  assert.match(html, /<span class="is-sorted"><small>Today<\/small>/, 'the sorted number is marked in every cell');
});

test('Yours sorts by your scouts\' board and shows their rank as the figure, in the accent colour', () => {
  const html = load({key: 'yours', direction: 'asc'}).homeProspectsPanel(rows);
  assert.deepEqual(namesOf(html).slice(0, 3), ['Charlie Three', 'Alpha One', 'Bravo Two']);
  assert.match(html, /<em class="is-ours">#1<\/em>/);
});

test('an unknown stored sort (a column it no longer has) falls back to the league board', () => {
  const html = load({key: 'bogus', direction: 'desc'}).homeProspectsPanel(rows);
  assert.match(html, /data-season-prospect-sort="rank" aria-pressed="true"/);
});

test('the heading keeps Your draft picks, and the key is the staff key\'s one line of symbols (no colour scale)', () => {
  const html = load().homeProspectsPanel(rows);
  assert.match(html, /<h2><span>Upcoming Prospects<\/span><button type="button" class="desk-button hpros-picks" data-hpros-picks>Your draft picks<\/button><\/h2>/);
  assert.match(html, /<div class="hstaff-key-marks">[\s\S]*Every team[\s\S]*Middle half[\s\S]*Consensus[\s\S]*Your scouts/);
  assert.doesNotMatch(html, /hstaff-key-scale|hstaff-key-ramp/);
  assert.match(load().homeProspectsPanel([]), /Prospect board unavailable\./);
});

test('Roster draws the cells where the table was; the picks button opens its pop-up from itself', () => {
  assert.match(read('app-clipboard.js'), /const home = Boolean\(options\.clipboard && globalThis\.CardPages\?\.enabled\?\.\(\)\);\s*target\.innerHTML = home \? homeProspectsPanel\(rows\)/);
  assert.match(read('app-clipboard.js'), /root\.querySelectorAll\("\[data-hpros-picks\]"\)[\s\S]*openDraftPicksModal\(\)/);
  assert.match(read('app-dashboard-blocks.js'), /flyFrom: "\.pages-draft-picks, \[data-hpros-picks\]"/);
  assert.match(read('card-pages.js'), /side\(\.9, card\("prospects", \{bare: true, expanded: true, fill: true\}\)\)/);
  assert.doesNotMatch(read('card-pages.js'), /screen\("office"/, 'there is no Office screen');
});

test('Today: the month leads the rotation and the table; Your job stacks the plan over what moved it; heading rows centre on the title', () => {
  const pass = read('home-pass.css');
  assert.match(pass, /\.front\.is-today:not\(\.is-summer\) \.front-cols\.has-box \{ grid-template-rows: auto minmax\(0, 1fr\); \}/);
  assert.match(pass, /> \.front-col-cal \{ grid-column: 2 \/ 4; grid-row: 1; \}/);
  assert.match(pass, /> \.front-col:not\(:first-child\):not\(\.front-col-cal\) \{ grid-row: 2; \}/);
  assert.match(pass, /\.front-block > h2 \{ align-items: center; padding-bottom: 8px; box-sizing: border-box; \}/);
  const css = read('executives.css');
  assert.match(css, /\.ex-inline \.ex-job \.ex-body \{ grid-template-columns: minmax\(0, 1fr\); row-gap: var\(--gm-space-3\); \}/);
  assert.match(css, /\.ex-inline \.ex-job \.ex-body > \.ex-moved \{ contain: none; \}/);
});

test('after the draft the Upcoming Prospects panel asks for the next year\'s class', () => {
  const context = load();
  const year = (save) => { context.state.home = {save}; return context.dashboardProspectYear(); };
  assert.equal(year({active_season: '2026-27', phase: 'regular_season', current_date: '2027-01-10'}), '2027');
  assert.equal(year({active_season: '2026-27', phase: 'draft', current_date: '2027-06-24'}), '2027');
  assert.equal(year({active_season: '2026-27', phase: 'free_agency', current_date: '2027-07-02'}), '2028');
  assert.equal(year({active_season: '2026-27', phase: 'camp', current_date: '2027-09-20'}), '2028');
  assert.equal(year({active_season: '2027-28', phase: 'regular_season', current_date: '2027-11-01'}), '2028');
});
