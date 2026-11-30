// League › Trades (TRADE-REGRADES): what the page shows comes from the trade_history action.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const team = (abbrev, mine = false) => ({id: `team_${abbrev.toLowerCase()}`, abbrev, name: `${abbrev} team`, mine});

function load(tradeHistory) {
  const context = {window: {}, state: {currentSave: 's', home: {save: {current_date: '2027-10-01'}}, data: {tradeHistory}}};
  vm.createContext(context);
  vm.runInContext(read('house-table.js'), context);
  context.HouseTable = context.window.HouseTable;
  vm.runInContext(read('trade-history.js'), context);
  return context.window.TradeHistory;
}

const payload = {
  records: [
    {team: team('CHA'), trades: 5, good: 2, fair: 3, bad: 0, regraded: 5, wins_edge: 3.4, average_grade_then: 4.1},
    {team: team('BOS', true), trades: 1, good: 0, fair: 0, bad: 1, regraded: 1, wins_edge: -1.2, average_grade_then: 2.0},
  ],
  trades: [{id: 't1', date: '2026-12-13', season: '2026-27', regraded_after: '2026-27', final: false, mine: true, sides: [
    {team: team('BOS', true), grade_then: 'B', grade_now: 'C+', verdict: 'bad', wins: 0.9, reason: 'Saves about $48M in luxury tax.',
     assets: [{kind: 'pick', name: '2027 second-round pick (MEM)', status: 'drafted', became: 'Adam Atamna (pick 50)'}]},
    {team: team('CHA'), grade_then: 'A', grade_now: 'B+', verdict: 'good', wins: 1.7, reason: 'Gets <Josh Hart>, a starter.',
     assets: [{kind: 'player', name: 'Josh Hart', wins: 1.74}]}]}],
  classes: [{year: 2024, final: true, seasons: ['2025-26', '2026-27'], rows: [
    {id: 'a', name: 'Stephon Castle', pick: 4, redraft: 1, move: 3, wins: 8.9, team: null},
    {id: 'b', name: 'Cam Spencer', pick: 53, redraft: 7, move: 46, wins: 5.9, team: null},
    {id: 'c', name: 'Early Miss', pick: 5, redraft: 40, move: -35, wins: -1.0, team: null}]}],
};

test('front offices list each team with its good, fair and bad deals, best first, yours marked', () => {
  const page = load(payload);
  const html = page.markup();
  assert.match(html, /data-th-tab="offices" aria-selected="true"/);
  assert.ok(html.indexOf('CHA') < html.indexOf('BOS'));
  assert.match(html, /th-office-row is-mine/);
  assert.match(html, /\+3\.4/);
  assert.equal(page.gradeOf(4.1), 'A');
});

test('a trade shows each side\'s grade on the day and now, its reason (escaped) and what each piece became', () => {
  const page = load(payload);
  page.view.tab = 'trades';
  const html = page.markup();
  assert.match(html, /On the day/);
  assert.match(html, /became Adam Atamna \(pick 50\)/);
  assert.match(html, /&lt;Josh Hart&gt;/);
  assert.match(html, /th-grade is-good">A</);
});

test('a re-draft ranks the class, marks steals and busts', () => {
  const page = load(payload);
  page.view.tab = 'redrafts';
  const html = page.markup();
  assert.match(html, /Steal \+46/);
  assert.match(html, /Bust −35/);
  assert.match(html, /Seasons counted: 2025-26, 2026-27/);
});

test('the page waits for its data', () => {
  assert.match(load(null).markup(), /Loading the trade history/);
});
