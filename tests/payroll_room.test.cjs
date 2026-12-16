// PASS61-MONEY: the payroll room (payroll-room.js): what a contract for one player leaves for the others. Every number
// is the server's (action "payroll_room"); the screen only places them. Numbers below are Washington's, Dec 19 2034,
// with a $28M x 2 draft for Kasparas Jakučionis: Cason Wallace's 2035-36.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

// The tax a next deal adds, every $0.5M of first-year salary (the server's tax table): flat zero below the tax line,
// then rising; $202.87M at $70M (index 140).
const table = Array.from({length: 208}, (_, k) => (k * 0.5 <= 1.04 ? 0 : k === 140 ? 202.87 : Math.round((k * 0.5 - 1.04) * 2.9 * 100) / 100));
const wallace = {
  player_id: 'okc-cason-wallace', name: 'Cason Wallace', season: '2035-36', kind: 'extension', ends: '2034-35', salary_millions: 29.21,
  lines: {salary_cap: 295.69, tax_line: 359.29, first_apron: 374.68, second_apron: 397.4},
  payroll_millions: 358.25, payroll_before_millions: 330.25, apron_payroll_millions: 358.25, roster_count: 11,
  crossings: {tax_line: 1.04, first_apron: 16.43, second_apron: 39.15},
  extension: {eligible: true, most_millions: 39.15, rule_limit_millions: 40.89, rule: '140% of his salary', apron_bound: true, waits: true},
  bird: {level: 'full', label: 'full Bird rights', seasons: 4, limit_millions: 103.5, most_millions: 103.5, max_years: 5, raise_pct: 8},
  other_way: null, hard_cap: null, tax_table: table, tax_step_millions: 0.5, payout_millions: 11.48, payout_from_millions: 1.04,
};
const data = {date: '2034-12-19', team: 'team_was', players: [wallace],
  draft: {ok: true, player_id: 'mil-kasparas-jakucionis', name: 'Kasparas Jakučionis', route_text: 'Extension now'},
  effects: {'2035-36': [{line: 'second_apron', label: 'Second apron', text: 'No mid-level or bi-annual exception.'}]}};

function load(extra = {}) {
  const asked = [];
  const context = vm.createContext({console, setTimeout, clearTimeout, Map, Set, Promise, ...extra});
  context.globalThis = context;
  context.state = {currentSave: 'was.json', home: {save: {current_date: '2034-12-19'}}, simulationRunning: false};
  context.savePayload = () => ({save_path: 'was.json'});
  context.action = (name, payload) => { asked.push([name, payload]); return Promise.resolve(data); };
  vm.runInContext(read('payroll-room.js'), context);
  return {room: context.PayrollRoom, context, asked};
}

function element() {
  const classes = new Set();
  return {innerHTML: '', isConnected: true, firstElementChild: null, dataset: {},
    classList: {add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c)},
    addEventListener() {}, querySelector: () => null, querySelectorAll: () => []};
}

test('where each line falls along his first-year salary, and where his rights end', () => {
  const {room} = load();
  assert.deepEqual({...room.zonesFor(wallace)}, {end: 103.5, tax_line: 1.04, first_apron: 16.43, second_apron: 39.15});
  const capped = {...wallace, bird: {...wallace.bird, most_millions: 69.88}, other_way: {most_millions: 12.8, label: 'the taxpayer mid-level'}};
  assert.equal(room.zonesFor(capped).end, 69.88, 'a triggered hard cap ends his bar early');
});

test('the readout: the tax a salary adds, the line it is past, and the payout given up', () => {
  const {room} = load();
  assert.equal(room.readout(wallace, 70),
    '<b>Wallace at $70.0M</b>: over the second apron in 35-36, adds $202.9M in tax ($11.5M of it the tax payout you give up).');
  assert.equal(room.readout(wallace, 0.5), '<b>Wallace at $0.5M</b>: under the tax line in 35-36, no tax.');
  assert.equal(room.readout(wallace, 103), '<b>Wallace at $103.0M</b>: over the second apron in 35-36, adds $295.7M in tax ($11.5M of it the tax payout you give up).');
  assert.match(room.readout({...wallace, bird: {...wallace.bird, most_millions: 60}}, 80), /more than his rights allow \(\$60\.0M\)/);
});

test('the talks hook asks once for a draft, waits for a running sim, and draws what is left', async () => {
  const {room, context, asked} = load();
  const el = element();
  context.state.simulationRunning = true;
  room.follow(el, {playerId: 'mil-kasparas-jakucionis', draft: {aav: 28, years: 2, salary_path: 'flat', option: 'none'}});
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(asked.length, 0, 'no request while a sim runs');
  context.state.simulationRunning = false;
  await new Promise((resolve) => setTimeout(resolve, 1600));
  assert.equal(asked.length, 1);
  const [name, payload] = asked[0];
  assert.equal(name, 'payroll_room');
  assert.deepEqual({...payload.draft}, {aav: 28, years: 2, salary_path: 'flat', option: 'none'});
  assert.equal(payload.kind, undefined, 'talks send the talks\' own kind (the server reads it from the save)');
  for (const words of ['What it leaves', 'Ext now', 'Bird', 'Wallace', '$358.3M signed', '+$28.0M', '11 players', '$39.1M', '$103.5M'])
    assert.ok(el.innerHTML.includes(words), words);
  for (const secret of ['ask', 'accept', 'valuation', 'worth']) assert.ok(!new RegExp(`\\b${secret}`, 'i').test(el.innerHTML), secret);
  room.follow(el, {playerId: 'mil-kasparas-jakucionis', draft: {aav: 28, years: 2, salary_path: 'flat', option: 'none'}});
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(asked.length, 1, 'the same draft is not asked again');
});

test('the planner sends its plan as a plan; the module is loaded before the talks page', () => {
  const html = read('index.html');
  assert.ok(html.indexOf('/payroll-room.js') < html.indexOf('/contract-talks.js'));
  assert.match(html, /payroll-room\.css\?v=p61m\d/);
  const source = read('payroll-room.js');
  assert.match(source, /\.\.\.\(inst\.opts\.planner \? \{kind: "plan"\} : \{\}\)/);
  assert.match(read('contract-talks.js'), /globalThis\.PayrollRoom\?\.follow\(el\.querySelector\("\[data-payroll-room\]"\)/);
  assert.match(read('app-modal.js'), /globalThis\.PayrollRoom\?\.mount\(/);
});
