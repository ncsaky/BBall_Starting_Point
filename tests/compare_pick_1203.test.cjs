// COMPARE-PICK-1203: the user chooses who is compared (user note, 2026-12-03).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function fakeDom() {
  const made = new Map();
  const el = (key) => {
    if (!made.has(key)) made.set(key, {innerHTML: '', hidden: false, value: '', dataset: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, focus() {}, addEventListener() {}, classList: {toggle() {}}});
    return made.get(key);
  };
  const root = {className: '', set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html; }, remove() {}, addEventListener() {}, querySelector: (sel) => el(sel), querySelectorAll: () => []};
  const document = {activeElement: null, body: {append() {}}, createElement: () => root, addEventListener() {}, removeEventListener() {}};
  return {document, el};
}

const detail = (id) => ({
  player_id: id, name: `Player ${id}`, position: 'PG', age: 27, team: {abbrev: 'DEN'}, trade_value: 60, health_risk: 2,
  ratings: {overall: 70, offense: 72, defense: 65},
  inputs_profile: {header: {ovr: 75, off: 76, def: 70}, coach: {}},
  salary_seasons: [{season: '2026-27', salary_millions: 20}],
});

function openContext() {
  const dom = fakeDom();
  const asked = [];
  const context = {
    document: dom.document,
    escapeHtml: (v) => String(v ?? ''), shortSeasonLabel: String, ratingInkColor: () => '#fff',
    loadPlayerCardDetail: async (id) => { asked.push(id); return id === 'bad' ? null : detail(id); },
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read('player-compare.js'), context, {filename: 'player-compare.js'});
  return {ctx: context, dom, asked};
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

test('search matches names without accents, skips players already shown, and ranks name starts first', () => {
  const {ctx} = openContext();
  const list = [{id: '1', name: 'Nikola Jokić', ovr: 90}, {id: '2', name: 'Nikola Vučević', ovr: 70}, {id: '3', name: 'Dario Šarić', ovr: 60}, {id: '4', name: 'Anika Nikolic', ovr: 95}];
  const names = (rows) => [...rows].map((row) => row.name);
  assert.deepEqual(names(ctx.PlayerCompare.search('jokic', list)), ['Nikola Jokić']);
  assert.deepEqual(names(ctx.PlayerCompare.search('nik', list)), ['Anika Nikolic', 'Nikola Jokić', 'Nikola Vučević']);
  assert.deepEqual(names(ctx.PlayerCompare.search('nikola', list, ['1'])), ['Nikola Vučević']);
  assert.deepEqual([...ctx.PlayerCompare.search('  ', list)], []);
  assert.deepEqual([...ctx.PlayerCompare.search('zzz', list)], []);
});

test('the user can add and remove compared players, up to the limit', async () => {
  const {ctx, dom, asked} = openContext();
  const pc = ctx.PlayerCompare;
  pc.open(['a', 'b']);
  await settle();
  assert.deepEqual([...pc.ids()], ['a', 'b']);
  assert.equal(pc.addPlayer('c'), true);
  assert.equal(pc.addPlayer('d'), false, 'the limit holds');
  assert.equal(pc.addPlayer('c'), false, 'no duplicates');
  assert.equal(pc.ids().length, pc.MAX);
  assert.match(dom.el('.pcmp-body').innerHTML, /pcmp-wait/, 'a player still loading shows a light placeholder column');
  await settle();
  assert.ok(asked.includes('c'), 'a player the caller never had is fetched the way the card does');
  assert.doesNotMatch(dom.el('.pcmp-body').innerHTML, /pcmp-wait/);
  assert.equal(pc.removeAt(0), true);
  assert.deepEqual([...pc.ids()], ['b', 'c']);
  assert.equal(pc.addPlayer('bad'), true);
  await settle();
  assert.ok(!pc.ids().includes('bad'), 'a player that will not load is dropped, not left as a broken column');
  assert.match(dom.el('.pcmp-body').innerHTML, /pcmp-table/);
  pc.close();
});

test('the player whose card opened it stays pinned first', async () => {
  const {ctx, dom} = openContext();
  const pc = ctx.PlayerCompare;
  pc.open('a');
  await settle();
  assert.equal(pc.ids()[0], 'a');
  assert.equal(pc.removeAt(0), false);
  assert.equal(pc.addPlayer('b'), true);
  await settle();
  assert.equal(pc.removeAt(0), false, 'the pinned first player cannot be removed');
  assert.match(dom.el('.pcmp-body').innerHTML, /data-pcmp-remove="1"/);
  assert.doesNotMatch(dom.el('.pcmp-body').innerHTML, /data-pcmp-remove="0"/);
  pc.close();
});

test('the window has a search box, a keyboard path and loads from the Player Finder list', () => {
  const src = read('player-compare.js');
  assert.match(src, /data-pcmp-search/);
  assert.match(src, /player_finder/);
  assert.match(src, /if \(hitsOpen\(\)\) \{ closeHits\(\); return; \}/, 'Escape closes the list before the window');
  assert.match(src, /event\.key === "Enter"/);
  const index = read('index.html');
  assert.match(index, /player-compare\.css\?v=compare-pick-1203/);
  assert.match(index, /player-compare\.js\?v=compare-pick-1203/);
});
