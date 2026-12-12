// Every team logo or name that opens the team page goes through one helper (teamPageAttr) and one delegated click
// handler in team-page.js (data-team-page). This checks the helper, the handler and that each place is wired.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function helper() {
  const src = read('app-helpers.js');
  const body = src.slice(src.indexOf('function teamPageAttr'), src.indexOf('\n}\n', src.indexOf('function teamPageAttr')) + 3);
  const scope = vm.createContext({});
  vm.runInContext(body, scope);
  return scope.teamPageAttr;
}

test('teamPageAttr marks real teams only', () => {
  const attr = helper();
  assert.match(attr('BOS'), /data-team-page="BOS"/);
  assert.match(attr('bos'), /data-team-page="BOS"/);
  assert.match(attr({abbrev: 'LAL'}), /data-team-page="LAL"/);
  for (const bad of ['FA', '', null, undefined, 'Duke Blue Devils', 'team_12']) assert.strictEqual(attr(bad), '', String(bad));
});

function clickHarness() {
  const listeners = {click: []};
  const opened = [];
  const doc = {body: {append() {}, classList: {add() {}, remove() {}}}, addEventListener: (type, fn, capture) => listeners[type]?.push({fn, capture}), getElementById: () => null, querySelector: () => null};
  const scope = vm.createContext({document: doc, state: {currentSave: 'x', modal: null}, escapeHtml: String, setInterval, clearInterval, setTimeout, action: async (n, p) => { opened.push(p.team); return new Promise(() => {}); }, savePayload: () => ({}), HomeDepth: {}, HomeFront: {}});
  doc.createElement = () => ({setAttribute() {}, append() {}, querySelector: () => ({focus() {}}), id: '', className: '', hidden: false, remove() {}});
  vm.runInContext(read('team-page.js'), scope);
  return {scope, listeners, opened};
}

test('a marked logo opens that team first and stops the row action; nested buttons keep theirs', () => {
  const h = clickHarness();
  const link = {dataset: {teamPage: 'DEN'}, contains: (n) => n === inner};
  const inner = {};
  const make = (nestedInner) => ({closest: (sel) => (sel.includes('data-team-page') ? link : sel.includes('button') ? nestedInner : null)});
  const capture = h.listeners.click.find((l) => l.capture);
  assert.ok(capture, 'a capture-phase click listener exists');
  let stopped = false, prevented = false;
  capture.fn({target: make(null), stopPropagation() { stopped = true; }, preventDefault() { prevented = true; }});
  assert.ok(stopped && prevented);
  assert.deepStrictEqual(h.opened, ['DEN']);
  stopped = false;
  capture.fn({target: make(inner), stopPropagation() { stopped = true; }, preventDefault() {}});
  assert.strictEqual(stopped, false);
  assert.strictEqual(h.opened.length, 1);
});

test('the places named in the task are wired through the helper', () => {
  const need = {
    'app-season-cards.js': 5, 'app-dashboard-blocks.js': 3, 'app-free-agency.js': 2, 'app-draft-offseason.js': 1,
    'app-player-card.js': 1, 'app-trades.js': 2, 'record-book.js': 2, 'executives.js': 1, 'player-career.js': 1, 'home-desk.js': 1, 'team-wants.js': 1,
  };
  for (const [file, min] of Object.entries(need)) {
    const count = (read(file).match(/teamPageAttr/g) || []).length;
    assert.ok(count >= min, `${file} uses teamPageAttr ${count} times, expected at least ${min}`);
  }
});
