// The speed pass and the sim freeze (user, 2026-12-10: "freeze scrolling and clicking while a sim is running (other than
// the stop simming button)" and "take a pass to try to improve performance in the UX").
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const app = require('./app_source.cjs')();

test('a sim the user started holds the page still: nothing but Stop and the sim notices takes the pointer, the wheel or keys', () => {
  const css = read('styles.css');
  assert.match(css, /body\.simulation-live \* \{ pointer-events: none !important; \}/);
  assert.match(css, /body\.simulation-live :is\(\[data-simulation-stop\], \[data-simulation-stop\] \*, #simNotices, #simNotices \*\) \{ pointer-events: auto !important; \}/);
  const sim = read('app-sim.js');
  assert.match(sim, /document\.body\.classList\.add\("simulation-live"\);\n\s+holdPageForSimulation\(true\);/);
  assert.match(sim, /document\.body\.classList\.remove\("simulation-live"\);\n\s+holdPageForSimulation\(false\);/);
  // The hold itself: Stop and the notices pass, the browser's own shortcuts pass, everything else is stopped.
  const scope = {window: {addEventListener() {}, removeEventListener() {}}, document: {activeElement: null}};
  vm.createContext(scope);
  vm.runInContext(sim.slice(sim.indexOf('function holdSimulationInput('), sim.indexOf('async function requestSimulationStop(')), scope);
  const event = (type, extra = {}, inside = '') => ({type, prevented: false, stopped: false, target: {closest: (selector) => (inside && selector.includes(inside) ? {} : null)}, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...extra});
  for (const blocked of [event('wheel'), event('touchmove'), event('keydown', {key: 'ArrowRight'}), event('keydown', {key: 'Tab'})]) {
    scope.holdSimulationInput(blocked);
    assert.ok(blocked.prevented && blocked.stopped, `${blocked.type} ${blocked.key || ''} is held`);
  }
  for (const passed of [event('keydown', {key: 'Enter'}, '[data-simulation-stop]'), event('wheel', {}, '#simNotices'), event('keydown', {key: 'r', metaKey: true})]) {
    scope.holdSimulationInput(passed);
    assert.ok(!passed.prevented, 'Stop, the notices and the browser shortcuts still work');
  }
  // The wheel listener exists only during the sim (one that can cancel scrolling slows every scroll).
  const added = [], removed = [];
  scope.window = {addEventListener: (type, fn, options) => added.push([type, options.passive]), removeEventListener: (type) => removed.push(type)};
  scope.holdPageForSimulation(true);
  scope.holdPageForSimulation(false);
  assert.deepEqual(added, [['wheel', false], ['touchmove', false], ['keydown', false]]);
  assert.deepEqual(removed, ['wheel', 'touchmove', 'keydown']);
  // Home's motion treats itself as uncovered during a sim: the pointer test would only ever find the page.
  assert.match(read('home-motion.js'), /function covered\(el\) \{[\s\S]*?if \(document\.body\.classList\.contains\("simulation-live"\)\) return false;/);
});

test('a switched-off drop-down does not keep the page busy: its button is only written when it differs', () => {
  const source = read('glass-select.js');
  assert.match(source, /if \(button\.disabled !== select\.disabled\) button\.disabled = select\.disabled;/);
  assert.doesNotMatch(source, /^\s+button\.disabled = select\.disabled;$/m);
});

test('the same look-up asked twice while the first is on its way is sent once; each asker gets its own copy', async () => {
  let calls = 0;
  const waiting = [];
  const answer = () => waiting.splice(0).forEach((resolve) => resolve());
  const scope = {
    state: {busyDepth: 0, hydrating: false, multiplayer: {}},
    requiredClipboardDecision: () => '',
    setBusy: () => {},
    structuredClone,
    apiHeaders: async () => ({}),
    globalThis: {Smooth: {changesSave: (name) => name === 'set_team_wants', enter: async () => () => {}, finished() {}}},
    fetch: async () => { calls += 1; await new Promise((resolve) => waiting.push(resolve)); return {ok: true, json: async () => ({result: {rows: [1, 2]}})}; },
  };
  vm.createContext(scope);
  vm.runInContext(app.slice(app.indexOf('async function action('), app.indexOf('async function multiplayerRequest(')), scope);
  const first = scope.action('draft_room', {team: 'WAS'});
  const second = scope.action('draft_room', {team: 'WAS'});
  const other = scope.action('draft_room', {team: 'BOS'});
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls, 2, 'the same question once, a different one on its own');
  answer();
  const [a, b] = await Promise.all([first, second, other]);
  assert.deepEqual(a, b);
  assert.notEqual(a, b, 'a copy, so one asker cannot change what the other holds');
  // A request that changes the save is never shared.
  calls = 0;
  scope.fetch = async () => { calls += 1; return {ok: true, json: async () => ({result: {}})}; };
  await Promise.all([scope.action('set_team_wants', {team: 'WAS'}), scope.action('set_team_wants', {team: 'WAS'})]);
  assert.equal(calls, 2);
});

test('during a sim Home does not ask for the storylines and the market; it asks once at the end', () => {
  // Pass 2 (2026-12-13): the answers asked during a sim came back after its date had moved on and were thrown away.
  const source = read('home-front.js');
  const market = source.slice(source.indexOf('function refreshMarket('), source.indexOf('function refreshBox('));
  assert.match(market, /if \(st\.simulationRunning\) return;/);
  assert.doesNotMatch(source, /SIM_ASK_GAP/);
});

test('nothing measures the page over and over: hidden cards, the scores bar, the calendar, the old sort fill', () => {
  // The sorted-column fill is gone (playtest notes, 2026-11-24), so tables are not measured for it.
  assert.match(read('house-table.js'), /function measureSortColumn\(\) \{\}/);
  assert.doesNotMatch(read('house-table.js'), /new ResizeObserver/);
  // The scores bar follows the clock; it is not asked for its animation every frame.
  const front = read('home-front.js');
  assert.doesNotMatch(front, /followWire/);
  assert.match(front, /document\.addEventListener\("animationstart", \(event\) => \{ if \(event\.target\.matches\?\.\(TRACK\)\) placeWire\(\); \}\);/);
  // The calendar and the table are measured when they are drawn, not on every change to the page.
  // Pass 3: the calendar is updated in place, so it is measured only when the day moves (the highlight's slide).
  assert.match(front, /const from = before\.today && before\.today !== now\.today && grid\.querySelector/);
  assert.match(front, /if \(!ring \|\| !from\) return;\n    const to = \{x: ring\.offsetLeft/);
  assert.match(front, /if \(before && before\.list === list && before\.sig === sig\) return;/);   // pass 3: the same rows and records
  // Cards held off the page are not measured during a sim.
  const sim = read('app-sim.js');
  // Pass 2 (2026-12-13): a held standings card is not redrawn at all during a sim.
  assert.match(sim, /if \(!panel \|\| panel\.closest\("\[hidden\]"\)\) return false;/);
  assert.match(sim, /const oldBubble = week\.closest\('\[hidden\]'\) \? null :/);
  // Home's motion knows what is in view from an IntersectionObserver, not a measurement each frame.
  const motion = read('home-motion.js');
  assert.match(motion, /new IntersectionObserver/);
  assert.match(motion, /if \(!node \|\| !shown\(node, s\)\) continue;/);
  assert.match(motion, /if \(real\.some\(redraws\)\) check\(true\);/);
  // A full page is laid out at most once a second during a sim.
  // Draft-night playback waits the same way (pass 2, 2026-12-13).
  assert.match(read('card-pages.js'), /if \(appState\(\)\?\.simulationRunning \|\| appState\(\)\?\.draftPlaybackRunning\) \{\n\s+if \(!fullTimer\) fullTimer = setTimeout\(/);
});
