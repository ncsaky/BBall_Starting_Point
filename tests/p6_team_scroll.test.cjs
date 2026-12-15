// Pass 6 polish: Your Team's rows go back to the top only when the reader swipes the sideways strip away from the chart.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const planHelpers = (() => {
  const src = read('app-dashboard-blocks.js');
  return ['rotationPlanMinutes', 'rotationOffPlan', 'playerShutDown'].map((name) => src.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}\\n`))[0]).join('\n');
})();

const rect = (left, right) => ({left, right, width: right - left});
function boot({panelRect, detail = false, top = 240}) {
  const listeners = {doc: [], win: []};
  const body = {scrollTop: top};
  const panel = {getClientRects: () => [1], getBoundingClientRect: () => panelRect, querySelector: (sel) => sel === '.depth-body' ? body : null};
  const holder = {getClientRects: () => [1], getBoundingClientRect: () => rect(0, 1000), querySelector: (sel) => sel === '.season-depth-panel' ? panel : null,
    closest: (sel) => sel.includes('is-strip') ? holder : null};
  const timers = [];
  const document = {
    addEventListener: (type, fn, cap) => listeners.doc.push({type, fn, cap}),
    querySelector: (sel) => sel === '.pages-shell.is-detail' && detail ? {} : null,
    querySelectorAll: () => [], body: {}, readyState: 'complete',
  };
  const window = {addEventListener: (type, fn) => listeners.win.push({type, fn}), matchMedia: () => ({matches: false})};
  const state = {rotationDraft: {}, depthMinutesPending: false, data: {dashboard: {}}};
  const scope = vm.createContext({state, document, window, rosterRows: () => [], isPlayerInjured: () => false, playerIsResting: () => false, escapeHtml: String,
    setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout: () => {}, performance: {now: () => 0}});
  vm.runInContext(planHelpers, scope);
  vm.runInContext(read('home-depth.js'), scope);
  const fire = () => {
    for (const l of listeners.doc.filter((x) => x.type === 'scroll' && x.cap)) l.fn({target: holder});
    timers.splice(0).forEach((fn) => fn());
  };
  return {scope, body, fire};
}

test('the chart counts as left only when it is wholly outside the strip window', () => {
  const {scope} = boot({panelRect: rect(0, 1000)});
  const holder = {getClientRects: () => [1], getBoundingClientRect: () => rect(0, 1000)};
  const at = (left, right) => ({getClientRects: () => [1], getBoundingClientRect: () => rect(left, right)});
  assert.equal(scope.HomeDepth.chartLeft(at(0, 1000), holder), false);
  assert.equal(scope.HomeDepth.chartLeft(at(-600, 400), holder), false);   // half there
  assert.equal(scope.HomeDepth.chartLeft(at(-1000, 0), holder), true);
  assert.equal(scope.HomeDepth.chartLeft(at(1000, 2000), holder), true);
  assert.equal(scope.HomeDepth.chartLeft({getClientRects: () => [], getBoundingClientRect: () => rect(0, 0)}, holder), false); // hidden page: not a deliberate swipe
});

test('swiping the strip away resets the rows; a strip that still shows the chart does not', () => {
  const away = boot({panelRect: rect(-1000, 0)});
  away.fire();
  assert.equal(away.body.scrollTop, 0);
  const here = boot({panelRect: rect(0, 1000)});
  here.fire();
  assert.equal(here.body.scrollTop, 240);
});

test('a player page open over the strip leaves the place in the rows alone', () => {
  const open = boot({panelRect: rect(-1000, 0), detail: true});
  open.fire();
  assert.equal(open.body.scrollTop, 240);
});
