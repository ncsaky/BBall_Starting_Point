// PASS 6.1 (user, Dec 15): a free fit map (fit-map.js). Several relationships between two players share one line, one
// icon per kind; a relationship in both fives at another strength shows both strengths in the Now, Both and hypothetical
// views; where the GM moves a player is kept per save, team and map; players go on and off the map by drag, button or
// key, and more (or fewer) than five on the map is a group read pair by pair (never six on the floor, never one five
// for the group); another team's map, from its page, names their five and changes nothing of the GM's.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const KINDS = {screens: {title: 'Ball screens', category: 'Complement', cat: 0, side: 'off', why: 'Screens.'},
  roll: {title: 'Pick and roll', category: 'Complement', cat: 0, side: 'off', why: 'Rolls.'},
  cover: {title: 'Toughest matchup', category: 'Cover', cat: 1, side: 'def', why: 'Covers.'},
  rim_overlap: {title: 'Two rim protectors', category: 'Overlap', cat: 2, side: 'def', why: 'Rims.'},
  share: {title: 'Shot demand', category: 'Competition', cat: 3, side: 'off', why: 'Shots.'}};
const plan = (starts, minutes) => ({starts, minutes, text: starts ? `Starts, about ${minutes} min` : `Bench, about ${minutes} min`});
const person = (name, minutes, starts = true, extra = {}) => ({name, short: name, position: 'G', minutes, plan: plan(starts, minutes), roles: [], ...extra});
const tenths = (n) => `about ${Math.round(n * 10)} in 10`;
const link = (a, b, kind, extra = {}) => ({a, b, kind, cat: KINDS[kind].cat, side: KINDS[kind].side, strength: 1, read_in: 'five', ...extra});
const screens = (screener, handler, n, names) => link(screener, handler, 'screens', {n, tone: 'neutral', text: `${names[screener]} sets ${tenths(n)} of ${names[handler]}'s ball screens.`});
const share = (a, b, n, names) => link(a, b, 'share', {n, tone: 'neutral', text: `${names[a]} and ${names[b]} both want the ball: together they take ${tenths(n)} of this five's shots.`});
// The size's sentence says exactly what the number is (review, Dec 15): the pair's interaction in this five, said from
// the side of the better rim protector (or of the teammate the stopper covers for), as fit_map.amount writes it.
const rims = (a, b, size, names, hi = b, group = 'big') => link(a, b, 'rim_overlap', {tone: 'costs', text: `${names[a]} and ${names[b]} both protect the rim: beside each other, the second one adds less.`,
  amount: `Beside ${names[hi]}, ${names[hi === a ? b : a]}'s rim protection is worth ${size} per 100 possessions less than beside an average ${group}.`});
const cover = (s, n, size, names, group = 'guard') => link(s, n, 'cover', {tone: 'helps', text: `${names[s]} guards their top scorer, so ${names[n]} guards someone less dangerous.`,
  amount: `Beside ${names[n]}, ${names[s]} guarding their top scorer is worth ${size} per 100 possessions more than beside an average ${group}.`});

// Washington's five now (Murray-Boyles) and a five with Jakucionis in his place: Kessler sets more of both handlers'
// ball screens without the other big, the two rim protectors are gone, and Haliburton and Dybantsa's shot demand stays
// as it was. Joksimovic and VanDijk are on the bench.
const NAMES = {hal: 'Haliburton', w: 'Wallace', dyb: 'Dybantsa', cmb: 'Murray-Boyles', kes: 'Kessler', jak: 'Jakucionis', jok: 'Joksimovic', van: 'VanDijk'};
const BASE = ['hal', 'w', 'dyb', 'cmb', 'kes'];
function washington() {
  return {kinds: KINDS, pairs: [], swaps: {}, team_id: 'team_was',
    players: {hal: person('Haliburton', 32), w: person('Wallace', 30), dyb: person('Dybantsa', 39), cmb: person('Murray-Boyles', 29), kes: person('Kessler', 29),
      jak: person('Jakucionis', 22, false), jok: person('Joksimovic', 23, false), van: person('VanDijk', 21, false, {position: 'C'})},
    five: {ids: BASE, links: [screens('kes', 'dyb', .5, NAMES), screens('kes', 'hal', .4, NAMES), rims('cmb', 'kes', 'about 2 points', NAMES), share('dyb', 'hal', .6, NAMES)],
      notes: {off: [{key: 'create', text: 'More creation than most fives: Haliburton, Wallace and Dybantsa.'}], def: []}},
    projection: {label: 'Your minutes as set', source: 'shown'}};
}
const PREVIEW = {ids: ['hal', 'w', 'dyb', 'jak', 'kes'], links: [screens('kes', 'dyb', .6, NAMES), screens('kes', 'hal', .6, NAMES), share('dyb', 'hal', .6, NAMES)],
  notes: {off: [], def: []}, change: [{text: 'Jakucionis for Murray-Boyles: more three-point threat.'}]};

function mapScope({answer} = {}) {
  const els = {};
  const el = (sel) => (els[sel] ||= {innerHTML: '', classList: {toggle() {}, add() {}, remove() {}}, disabled: false, dataset: {}, setAttribute() {}});
  const on = {};
  const root = {isConnected: true, dataset: {}, classList: {toggle() {}, add() {}, remove() {}}, querySelector: el, querySelectorAll: () => [],
    addEventListener: (type, fn) => { on[type] = fn; }};
  const stored = new Map(), asked = [];
  const scope = {state: {currentSave: 'was.json', home: {save: {current_date: '2034-12-19'}}, modal: null, simulationRunning: false},
    renderModal() {}, savePayload: () => ({save: 'was.json'}),
    action: async (name, payload) => { asked.push(payload); if (!answer) throw new Error('no fetch expected'); return answer(payload); },
    localStorage: {getItem: (k) => (stored.has(k) ? stored.get(k) : null), setItem: (k, v) => stored.set(k, String(v)), removeItem: (k) => stored.delete(k)},
    document: {addEventListener() {}, createElement: () => ({}), body: {append() {}}}, JSON, Number, String, Map, Set, Array, Object, Math, Promise, RegExp, setTimeout, clearTimeout};
  scope.globalThis = scope;
  vm.createContext(scope);
  vm.runInContext(read('fit-map.js'), scope);
  const mount = () => scope.FitMap.mount({querySelector: (sel) => (sel === '.fx-map' ? root : null)});
  const open = (opts) => { scope.FitMap.open(opts); mount(); };
  const target = (sel, data) => ({closest: (want) => (want === sel ? {dataset: data} : null)});
  const click = (sel, data) => on.click({target: target(sel, data)});
  const key = (id, k, shiftKey = false) => on.keydown({key: k, shiftKey, preventDefault() {}, stopPropagation() {},
    target: {closest: (want) => (want.includes('[data-fx-node]') ? {dataset: {fxNode: id}, dispatchEvent() {}} : null)}});
  const out = (id) => on.change({target: {matches: (sel) => sel === '[data-fx-out]', value: id}});
  const at = (id) => { const m = new RegExp(`translate\\(([\\d.]+) ([\\d.]+)\\)" class="fx-node[^"]*"[^>]*data-fx-node="${id}"`).exec(els['.fx-sky'].innerHTML); return m ? [Number(m[1]), Number(m[2])] : null; };
  const wire = (id) => els['.fx-sky'].innerHTML.split('<g class="fx-wire"').find((part) => part.includes(`data-fx-wire="${id}"`)) || '';
  return {scope, els, stored, asked, open, mount, click, key, out, at, wire, view: (id) => click('[data-fx-view]', {fxView: id}),
    sky: () => els['.fx-sky'].innerHTML, panel: () => els['.fx-insight'].innerHTML, views: () => els['.fx-views-slot'].innerHTML, bench: () => els['.fx-bench-wrap'].innerHTML};
}
const homeMap = (m, extra = {}) => m.open({read: washington(), five: BASE, ids: Object.keys(NAMES), team: 'team_was', layout: 'home',
  request: {ids: Object.keys(NAMES), minutes: {}, five: BASE, base: BASE},
  fetch: async (five) => (five.includes('jak') ? {five: PREVIEW, players: {}} : {five: washington().five, players: {}}), ...extra});

test('several relationships between two players: one line, one icon per kind, every one listed when the line is read', () => {
  const names = {cas: 'Castle', wem: 'Wembanyama', fox: 'Fox', har: 'Harper', bio: 'Biyombo'};
  const r = {kinds: KINDS, pairs: [], swaps: {}, players: Object.fromEntries(Object.entries(names).map(([id, name]) => [id, person(name, 30)])),
    five: {ids: ['cas', 'fox', 'har', 'wem', 'bio'], notes: {off: [], def: []},
      links: [screens('wem', 'cas', .5, names), screens('cas', 'wem', .5, names), share('cas', 'wem', .5, names), rims('bio', 'wem', 'under 1 point', names, 'wem'), share('bio', 'wem', .4, names)]}};
  const m = mapScope();
  m.open({read: r, team: 'SAS', layout: 'team', foreign: true});
  assert.equal((m.sky().match(/data-fx-wire="/g) || []).length, 2, 'two pairs, one line each');
  const pair = m.wire('cas~wem');
  assert.equal((pair.match(/fx-badge-wrap/g) || []).length, 2, 'ball screens (both ways) and shot demand: one icon per kind');
  assert.match(pair, /aria-label="(Castle &amp; Wembanyama|Wembanyama &amp; Castle): Ball screens, Shot demand"/);
  assert.equal((m.wire('bio~wem').match(/fx-badge-wrap/g) || []).length, 2, 'a cost and a competition on one line');
  m.click('[data-fx-wire]', {fxWire: 'cas~wem'});
  assert.match(m.panel(), /Wembanyama sets about 5 in 10 of Castle's ball screens\.[^]*Castle sets about 5 in 10 of Wembanyama's ball screens\.[^]*together they take about 5 in 10 of this five's shots/);
  m.click('[data-fx-wire]', {fxWire: 'bio~wem'});
  assert.match(m.panel(), /Overlap · Two rim protectors[^]*Beside Wembanyama, Biyombo's rim protection is worth under 1 point per 100 possessions less than beside an average big\.[^]*Competition · Shot demand/);
});

test('a relationship in both fives at another strength shows both strengths in Now, Both and the hypothetical five', async () => {
  const m = mapScope();
  homeMap(m);
  assert.match(m.panel(), /<div class="fx-caps">Now · Overall<\/div><h3>Now: your current five<\/h3>/, 'the current five is named plainly');
  assert.equal(m.views(), '', 'one five on the map: nothing to compare');
  m.out('cmb');
  m.click('[data-fx-in]', {fxIn: 'jak'});
  await tick();
  // The hypothetical five (read by default): named as one, its swap spelled out; the changed relationships both ways.
  assert.match(m.views(), /data-fx-view="a" aria-pressed="false">Now<[^]*>Both<[^]*data-fx-view="b" aria-pressed="true">Hypothetical</);
  let panel = m.panel();
  assert.match(panel, /<div class="fx-caps">Hypothetical · Overall<\/div><h3>Hypothetical: Jakucionis for Murray-Boyles<\/h3>/);
  assert.match(panel, /Compared with your current five/);
  assert.match(panel, /Another strength than now[^]*Kessler sets about 6 in 10 of Dybantsa's ball screens\.[^]*Now:<\/span> sets about 5 in 10 of Dybantsa's ball screens[^]*Hypothetical:<\/span> about 6 in 10/);
  assert.match(panel, /Now:<\/span> sets about 4 in 10 of Haliburton's ball screens[^]*Hypothetical:<\/span> about 6 in 10/);
  assert.match(panel, /Lost[^]*Two rim protectors/);
  assert.doesNotMatch(panel, /Another strength than now[^]*Shot demand/, 'the same strength in both fives is not a change');
  assert.match(m.wire('dyb~kes'), /fx-flag is-changed/, 'its icon carries the changed mark');
  assert.doesNotMatch(m.wire('dyb~hal'), /fx-flag/);
  // The pair read on its own: the sentence of the five on show, then both strengths.
  m.click('[data-fx-wire]', {fxWire: 'dyb~kes'});
  assert.match(m.panel(), /Kessler sets about 6 in 10 of Dybantsa's ball screens\.[^]*Now:<\/span> sets about 5 in 10[^]*Hypothetical:<\/span> about 6 in 10/);
  m.click('[data-fx-wire]', {fxWire: 'dyb~kes'});
  // Now: your five's own sentence, and the hypothetical strength beside it.
  m.view('a');
  panel = m.panel();
  assert.match(panel, /<h3>Now: your current five<\/h3>/);
  assert.match(panel, /Another strength in the other five[^]*Kessler sets about 5 in 10 of Dybantsa's ball screens\.[^]*Now:<\/span> sets about 5 in 10 of Dybantsa's ball screens[^]*Hypothetical:<\/span> about 6 in 10/);
  m.click('[data-fx-wire]', {fxWire: 'dyb~kes'});
  assert.match(m.panel(), /Kessler sets about 5 in 10 of Dybantsa's ball screens\.[^]*Now:<\/span> sets about 5 in 10[^]*Hypothetical:<\/span> about 6 in 10/);
  m.click('[data-fx-wire]', {fxWire: 'dyb~kes'});
  // Both: each alternative in his own five, and the relationships both fives hold at another strength, both named.
  m.view('both');
  panel = m.panel();
  assert.match(panel, /<h3>Murray-Boyles or Jakucionis<\/h3>/);
  assert.match(panel, /In both fives, at another strength[^]*Kessler &amp; Dybantsa · Ball screens[^]*Now:<\/span> sets about 5 in 10 of Dybantsa's ball screens[^]*Hypothetical:<\/span> about 6 in 10[^]*Kessler &amp; Haliburton · Ball screens[^]*Now:<\/span> sets about 4 in 10[^]*Hypothetical:<\/span> about 6 in 10/);
  assert.doesNotMatch(panel, /More creation than most fives/, 'nothing said about a whole five while both are shown');
  m.click('[data-fx-wire]', {fxWire: 'dyb~kes'});
  assert.match(m.panel(), /Now:<\/span> sets about 5 in 10[^]*Hypothetical:<\/span> about 6 in 10[^]*In both fives/);
});

test("a share is shown in the game's own words, never re-rounded in the browser (0.45 is about 4 in 10 there)", async () => {
  const r = washington();
  r.five.links[0] = {...screens('kes', 'dyb', .45, NAMES), share: 'about 4 in 10', text: "Kessler sets about 4 in 10 of Dybantsa's ball screens."};
  const preview = {...PREVIEW, links: [{...screens('kes', 'dyb', .55, NAMES), share: 'about 6 in 10', text: "Kessler sets about 6 in 10 of Dybantsa's ball screens."}, ...PREVIEW.links.slice(1)]};
  const m = mapScope();
  m.open({read: r, five: BASE, ids: Object.keys(NAMES), team: 'team_was', layout: 'home', request: {ids: Object.keys(NAMES), five: BASE, base: BASE},
    fetch: async (five) => (five.includes('jak') ? {five: preview, players: {}} : {five: r.five, players: {}})});
  m.out('cmb');
  m.click('[data-fx-in]', {fxIn: 'jak'});
  await tick();
  const panel = m.panel();
  assert.match(panel, /Now:<\/span> sets about 4 in 10 of Dybantsa's ball screens[^]*Hypothetical:<\/span> about 6 in 10/);
  assert.doesNotMatch(panel, /about 5 in 10/, "the browser's own rounding of 0.45 (or 0.55) never shows");
  assert.equal(r.five.links[0].share, 'about 4 in 10');
  assert.equal(m.scope.FitMap.strengthText({kind: 'share', n: .45, share: 'about 4 in 10'}), 'Together about 4 in 10 of the shots');
});

test('a priced relationship in both fives shows its sentence once and the other number on its own, whatever the names hold', async () => {
  // Two rim protectors cost less with a third beside them; the cover is worth more beside a weaker guard. "Wallace"
  // holds the letters of "all", which must not be read as the number.
  const r = washington();
  r.five.links = [rims('cmb', 'kes', 'about 2 points', NAMES), cover('cmb', 'w', 'under 1 point', NAMES)];
  const other = {ids: ['hal', 'w', 'dyb', 'cmb', 'van'], notes: {off: [], def: []},
    links: [rims('cmb', 'van', 'about 1.5 points', NAMES, 'cmb', 'wing'), cover('cmb', 'w', 'about 1 point', NAMES)]};
  const m = mapScope();
  m.open({read: r, five: BASE, ids: Object.keys(NAMES), team: 'team_was', layout: 'home', request: {ids: Object.keys(NAMES), five: BASE, base: BASE},
    fetch: async (five) => (five.includes('van') ? {five: other, players: {}} : {five: r.five, players: {}})});
  m.out('kes');
  m.click('[data-fx-in]', {fxIn: 'van'});
  await tick();
  const panel = m.panel();
  assert.match(panel, /Another strength than now[^]*Murray-Boyles guards their top scorer, so Wallace guards someone less dangerous\.<\/p><p class="fx-amount is-changed"><span class="fx-amount-label">Now:<\/span> beside Wallace, Murray-Boyles guarding their top scorer is worth under 1 point per 100 possessions more than beside an average guard\.<span class="fx-amount-sep" aria-hidden="true"> · <\/span><span class="fx-amount-label">Hypothetical:<\/span> about 1 point<\/p>/,
    'the sentence once, then the other five\'s number alone');
  assert.match(panel, /Lost[^]*Beside Kessler, Murray-Boyles's rim protection is worth about 2 points per 100 possessions less than beside an average big\./);
  assert.match(panel, /Gained[^]*Beside Murray-Boyles, VanDijk's rim protection is worth about 1\.5 points per 100 possessions less than beside an average wing\./);
});

test('the five after a deal keeps its own name; a five the GM makes from it names its swap', async () => {
  const r = washington();
  r.adding = ['jak'];
  r.without = ['cmb'];
  r.base_five = r.five;
  r.five = PREVIEW;
  const m = mapScope();
  m.open({read: r, ids: ['hal', 'w', 'dyb', 'jak', 'kes', 'jok', 'van'], labels: {a: 'Now', b: 'After the deal', plain: 'After the deal'}, fetch: async () => ({five: {...PREVIEW, ids: ['hal', 'w', 'dyb', 'jak', 'van'], links: []}})});
  assert.match(m.panel(), /<h3>After the deal \(hypothetical\)<\/h3>/);
  assert.match(m.panel(), /Now:<\/span> sets about 5 in 10 of Dybantsa's ball screens[^]*After the deal:<\/span> about 6 in 10/);
  m.out('kes');
  m.click('[data-fx-in]', {fxIn: 'van'});
  await tick();
  assert.match(m.panel(), /<h3>Hypothetical: Jakucionis and VanDijk for Murray-Boyles and Kessler<\/h3>/);
});

test('a moved player stays put: positions are kept per save, team and map, and Reset layout puts everyone back', () => {
  const m = mapScope();
  homeMap(m);
  assert.deepEqual(m.at('hal'), [360, 78]);
  m.key('hal', 'ArrowLeft');
  m.key('hal', 'ArrowDown', true);
  assert.deepEqual(m.at('hal'), [348, 126], 'arrow keys move him (Shift: further)');
  assert.deepEqual(JSON.parse(m.stored.get('nbaGmFitMap:was.json:team_was:home')), {hal: [348, 126]});
  homeMap(m);
  assert.deepEqual(m.at('hal'), [348, 126], 'opened again: where he was put');
  assert.deepEqual(m.at('w'), [112, 185], 'everyone else in his own place');
  // Another team's map, and another of your maps, keep their own layouts.
  homeMap(m, {layout: 'move'});
  assert.deepEqual(m.at('hal'), [360, 78]);
  homeMap(m, {team: 'OKC', layout: 'team'});
  assert.deepEqual(m.at('hal'), [360, 78]);
  homeMap(m);
  assert.match(m.bench(), /data-fx-layout(?! disabled)/);
  m.click('[data-fx-layout]', {});
  assert.deepEqual(m.at('hal'), [360, 78]);
  assert.equal(m.stored.has('nbaGmFitMap:was.json:team_was:home'), false);
  assert.match(m.bench(), /data-fx-layout disabled/);
});

test('more than five on the map is a group: each pair read in its own five, never six on the floor, no five-wide notes', async () => {
  const pairs = [{...screens('kes', 'dyb', .5, NAMES), with: ['hal', 'w', 'cmb']},
    {...rims('kes', 'van', 'about 1.5 points', NAMES, 'kes'), read_in: 'likely', with: ['dyb', 'hal', 'w']}];
  const m = mapScope({answer: (payload) => ({players: {}, group: {ids: payload.group, pairs}})});
  homeMap(m);
  assert.match(m.bench(), /data-fx-add="van" aria-label="Add VanDijk to the map"/, 'a button for every drag onto the map');
  m.click('[data-fx-add]', {fxAdd: 'van'});
  await tick();
  assert.equal(m.asked.length, 1);
  assert.deepEqual([...m.asked[0].group], [...BASE, 'van']);
  assert.equal(m.asked[0].swaps, false);
  assert.deepEqual([...m.asked[0].five], BASE, "the request the map was opened with: your minutes, your five");
  assert.equal(m.views(), '', 'no Now / Both / hypothetical for a group');
  let panel = m.panel();
  assert.match(panel, /<div class="fx-caps">Group · Overall<\/div><h3>Six players on the map<\/h3>/);
  assert.match(panel, /More than five: no five is read as a whole/);
  assert.match(panel, /In your current five<\/div>[^]*Kessler sets about 5 in 10 of Dybantsa's ball screens\./, 'the pairs your five holds, under one heading');
  assert.match(panel, /Each in its own five<\/div>[^]*Kessler and VanDijk both protect the rim[^]*In a five with Dybantsa, Haliburton and Wallace/);
  assert.equal((panel.match(/In your current five/g) || []).length, 1, 'said once, not under every pair');
  assert.doesNotMatch(panel, /More creation than most fives/);
  assert.equal((m.sky().match(/data-fx-node="/g) || []).length, 6);
  // A seventh by tapping his chip (a group's roster adds), then one off by Delete.
  m.click('[data-fx-in]', {fxIn: 'jok'});
  await tick();
  assert.match(m.panel(), /<h3>Seven players on the map<\/h3>/);
  assert.deepEqual([...m.asked.at(-1).group], [...BASE, 'van', 'jok']);
  m.key('jok', 'Delete');
  await tick();
  assert.match(m.panel(), /<h3>Six players on the map<\/h3>/);
  // Off the map from his own panel's button; back to five, the five read again as one (your own five).
  m.click('[data-fx-node]', {fxNode: 'van'});
  assert.match(m.panel(), /data-fx-remove="van"[^>]*>Take off the map</);
  m.click('[data-fx-remove]', {fxRemove: 'van'});
  await tick();
  panel = m.panel();
  assert.match(panel, /<h3>Now: your current five<\/h3>/);
  assert.match(panel, /More creation than most fives/);
  // Fewer than five is a group too.
  m.key('w', 'Backspace');
  await tick();
  assert.match(m.panel(), /<h3>Four players on the map<\/h3>[^]*Fewer than five/);
  m.click('[data-fx-undo]', {});
  await tick();
  assert.match(m.panel(), /<h3>Now: your current five<\/h3>/, 'Undo puts him back');
});

test("another team's map names their five, keeps its own layout and changes nothing of yours", async () => {
  const r = washington();
  r.foreign = true;
  r.team = {id: 'team_okc', abbrev: 'OKC', name: 'Oklahoma City Thunder'};
  r.projection = {label: "Their coach's minutes", source: 'theirs'};
  const m = mapScope();
  m.open({read: r, ids: Object.keys(r.players), five: BASE, team: 'OKC', layout: 'team', foreign: true, request: {team: 'OKC'},
    fetch: async (five) => (five.includes('jak') ? {five: PREVIEW, players: {}} : {five: r.five, players: {}})});
  assert.match(m.panel(), /<h3>Now: their current five<\/h3>/);
  assert.match(m.bench(), /Their team as their coach plans it: nothing of yours changes\./);
  assert.match(m.bench(), /Minutes: their coach's minutes/);
  m.out('cmb');
  m.click('[data-fx-in]', {fxIn: 'jak'});
  await tick();
  assert.match(m.panel(), /Compared with their current five/);
  m.key('hal', 'ArrowRight');
  assert.ok(m.stored.has('nbaGmFitMap:was.json:OKC:team'));
  assert.equal(m.scope.state.currentSave, 'was.json');
  assert.equal(m.asked.length, 0, 'a preview of their five asks nothing that could change yours');
});

// The team page's Core and roles tab: the Fit map button opens their map without touching Home or the managed team.
function teamPage() {
  const listeners = {click: [], keydown: []};
  const asked = [], calls = [];
  let root = null;
  const parts = {};
  const stub = () => ({querySelector: (sel) => (parts[sel] ||= {innerHTML: '', focus() {}, textContent: ''}), querySelectorAll: () => [], innerHTML: '', focus() {}});
  const document = {
    body: {classList: {add() {}, remove() {}}},
    addEventListener: (type, fn) => listeners[type]?.push(fn),
    getElementById: (id) => (id === 'teamPageRoot' ? root : {append(node) { root = Object.assign(node, {remove() { root = null; }}); }}),
    createElement: () => Object.assign(stub(), {setAttribute() {}, append() {}, id: '', className: '', hidden: false}),
    querySelector: () => null,
  };
  const state = {currentSave: 'x.json', modal: null, data: {}, home: {team: 'WAS'}};
  const FitMap = {load: async (payload) => { calls.push(['load', payload]); return {foreign: true, team: {abbrev: 'BOS', name: 'Boston Celtics'}, five: {ids: ['a', 'b', 'c', 'd', 'e']}, players: {a: {}, b: {}, c: {}, d: {}, e: {}, f: {}}}; },
    open: (opts) => { calls.push(['open', opts]); state.modal = {kind: 'fitMap'}; }};
  const scope = vm.createContext({
    document, state, escapeHtml: (v) => String(v), savePayload: () => ({save_path: 'x.json'}), FitMap,
    action: async (name, payload) => { asked.push([name, payload]); return {team: {name: 'Boston Celtics'}, dashboard: {rotation: []}, tiers: [{tier: 'core', label: 'Core', players: []}], block: {}, wants: {}}; },
    rosterRows: () => [], wireDashboardPlayerCards() {}, wireDashboardStaffCards() {}, staffRows: () => [], staffRoleLabel: String,
    coachPortraitAssignments: () => new Map(), HomeDepth: {setForeign() {}, markup: () => ''},
    HomeFront: {table: () => [], standings: () => ''}, clearInterval, setInterval: () => 0, setTimeout,
  });
  scope.globalThis = scope;
  vm.runInContext(read('team-page.js'), scope);
  const click = (target) => listeners.click.forEach((fn) => fn({target, preventDefault() {}, stopPropagation() {}}));
  const on = (want) => ({closest: (sel) => (sel.includes(want) ? {dataset: {tpTab: 'core', frontTeam: 'BOS'}} : null)});
  return {scope, state, asked, calls, parts, click, on, root: () => root};
}

test("the team page's Core and roles tab opens their fit map; Home and your team stay yours", async () => {
  const h = teamPage();
  h.scope.TeamPage.open('BOS');
  await tick();
  await tick();
  h.click(h.on('[data-tp-tab]'));
  assert.match(h.parts['.tp-right'].innerHTML, /data-tp-fit[^>]*>Fit map/);
  h.click(h.on('[data-tp-fit]'));
  await tick();
  await tick();
  const plain = (value) => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(h.calls[0]), ['load', {team: 'BOS'}]);
  const [, opts] = h.calls[1];
  assert.equal(opts.team, 'BOS');
  assert.equal(opts.foreign, true);
  assert.equal(opts.layout, 'team');
  assert.deepEqual(plain(opts.request), {team: 'BOS'});
  assert.equal(opts.title, 'Boston Celtics: fit map');
  await opts.fetch(['a', 'b', 'c', 'd', 'f'], ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(plain(h.calls[2]), ['load', {team: 'BOS', five: ['a', 'b', 'c', 'd', 'f'], base: ['a', 'b', 'c', 'd', 'e']}]);
  assert.ok(h.root().hidden, 'the page steps aside while their map is open');
  assert.deepEqual(h.asked.map(([name]) => name), ['team_page'], 'nothing else asked of the game');
  assert.deepEqual(plain(h.state.home), {team: 'WAS'});
});
