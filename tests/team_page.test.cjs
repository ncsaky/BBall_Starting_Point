// Another team's page (team-page.js): opens from a Today standings row, closes on Escape or the Close button, and is
// wired into the page (user note, 2026-12-11).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function harness() {
  const listeners = {click: [], keydown: []};
  const asked = [];
  let root = null;
  const stub = () => ({querySelector: () => ({focus() {}, textContent: ''}), querySelectorAll: () => [], innerHTML: '', focus() {}});
  const document = {
    body: {classList: {add() {}, remove() {}}},
    addEventListener: (type, fn) => listeners[type]?.push(fn),
    getElementById: (id) => (id === 'teamPageRoot' ? root : {append(node) { root = Object.assign(node, {remove() { root = null; }}); }}),
    createElement: () => Object.assign(stub(), {setAttribute() {}, append() {}, id: '', className: '', hidden: false}),
    querySelector: () => null,
  };
  const foreign = [];
  const scope = vm.createContext({
    document, state: {currentSave: 'x.json', modal: null, data: {}}, escapeHtml: (v) => String(v), savePayload: () => ({save_path: 'x.json'}),
    action: async (name, payload) => { asked.push([name, payload]); return {team: {name: 'Boston Celtics'}, dashboard: {rotation: []}, tiers: [], block: {}, wants: {}}; },
    rosterRows: () => [], wireDashboardPlayerCards() {}, wireDashboardStaffCards() {}, staffRows: () => [], staffRoleLabel: String,
    coachPortraitAssignments: () => new Map(), HomeDepth: {setForeign: (v) => foreign.push(v), markup: () => ''},
    HomeFront: {table: () => [], standings: () => ''}, clearInterval, setInterval, setTimeout,
  });
  vm.runInContext(read('team-page.js'), scope);
  const row = (team) => ({closest: (sel) => (sel.includes('front-standing') ? {dataset: {frontTeam: team}} : null)});
  const click = (target) => listeners.click.forEach((fn) => fn({target}));
  return {scope, asked, foreign, click, row, listeners, isOpen: () => Boolean(root)};
}

test('clicking a standings row asks for that team and opens the page', async () => {
  const h = harness();
  h.click(h.row('BOS'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(h.asked.map(([name, payload]) => [name, payload.team]), [['team_page', 'BOS']]);
  assert.ok(h.isOpen());
});

test('Escape and the Close button shut it, and the depth chart goes back to your team', async () => {
  const h = harness();
  h.click(h.row('NYK'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  h.listeners.keydown.forEach((fn) => fn({key: 'Escape', stopPropagation() {}}));
  assert.ok(!h.isOpen());
  assert.equal(h.foreign.at(-1), null);
  h.click(h.row('MIA'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  h.click({closest: (sel) => (sel === '[data-tp-close]' ? {} : null)});
  assert.ok(!h.isOpen());
});

test('the page is wired in: script, styles, tappable standings rows, read-only depth chart', () => {
  const index = read('index.html');
  assert.match(index, /team-page\.js/);
  assert.match(index, /team-page\.css/);
  assert.match(read('home-front.js'), /role="button" tabindex="0"[^`]*class="front-standing/);
  assert.match(read('home-front.js'), /Object\.freeze\(\{standings,/);
  assert.match(read('home-depth.js'), /const setForeign/);
  assert.match(read('app-dashboard-blocks.js'), /async function openDraftPicksModal\(viewed\)/);
});
