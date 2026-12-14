// PASS2-1213 (worker R, reviewer's finding): Home's chart is changed in place, so the same slider and buttons are wired
// again at each redraw. Each control gets its listeners once, and a minutes slider kept as a next-game share slider
// no longer runs the minutes code (it threw in showExchange with no starting point).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui', 'app-dashboard-blocks.js'), 'utf8');
const wireSource = src.match(/function wireRotationMinuteInputs\([\s\S]*?\n}\n/)[0];

function element(dataset) {
  const listeners = {};
  return {
    dataset, listeners, disabled: false, value: '20',
    addEventListener: (type, fn) => (listeners[type] ||= []).push(fn),
    closest: (selector) => (selector.includes('season-depth-panel') ? {} : null),
    fire(type) { for (const fn of listeners[type] || []) fn({stopPropagation() {}}); },
  };
}

function setup() {
  const slider = element({minutePlayer: 'a'});
  const reset = element({minuteResetPlayer: 'a'});
  const rest = element({minuteRestPlayer: 'a'});
  const root = {querySelectorAll: (selector) => ({'[data-minute-player]': [slider], '[data-minute-reset-player]': [reset], '[data-minute-rest-player]': [rest]}[selector] || [])};
  const calls = {adjust: 0, exchange: 0, release: 0, rest: 0, touched: 0};
  const ctx = vm.createContext({
    els: {content: root}, state: {data: {dashboard: {}}}, rosterRows: () => [],
    rotationDragStart: () => null, adjustRotationMinutes: () => { calls.adjust += 1; }, syncRotationInputs: () => {},
    reorderMinutesTable: () => {}, saveRotationMinutes: async () => {}, normalizeMinutesDomOrder: () => {}, resetRotationMinutes: () => {},
    openRestMenu: () => { calls.rest += 1; }, wireCoachRestToggles: () => {}, showToast: () => {}, renderDashboard: () => {}, document: {querySelectorAll: () => []},
    globalThis: {HomeDepth: {
      markMinutes: () => {}, endExchange: () => {}, touched: () => { calls.touched += 1; }, release: () => { calls.release += 1; },
      showExchange: (input, start) => { calls.exchange += 1; if (start === null && input.dataset.minutePlayer === undefined) throw new Error('not a minutes slider'); },
    }},
  });
  vm.runInContext(wireSource, ctx);
  return {ctx, root, slider, reset, rest, calls};
}

test('wiring the same chart again adds no second listener to kept sliders and buttons', () => {
  const {ctx, root, slider, reset, rest, calls} = setup();
  ctx.wireRotationMinuteInputs(root);
  ctx.wireRotationMinuteInputs(root);
  ctx.wireRotationMinuteInputs(root);
  assert.strictEqual(slider.listeners.input.length, 1);
  assert.strictEqual(reset.listeners.click.length, 1);
  assert.strictEqual(rest.listeners.click.length, 1);
  reset.fire('click');
  rest.fire('click');
  assert.strictEqual(calls.release, 1, 'one release per click, not one per redraw');
  assert.strictEqual(calls.rest, 1);
});

test('a minutes slider kept as a share slider does not run the minutes code', () => {
  const {ctx, root, slider, calls} = setup();
  ctx.wireRotationMinuteInputs(root);
  slider.fire('input');
  assert.strictEqual(calls.adjust, 1);
  delete slider.dataset.minutePlayer;          // Morph turned it into the Next game tab's slider
  slider.dataset.sharePlayer = 'a';
  assert.doesNotThrow(() => { slider.fire('input'); slider.fire('change'); slider.fire('pointerup'); });
  assert.strictEqual(calls.adjust, 1);
  assert.strictEqual(calls.exchange, 1);
  assert.strictEqual(calls.touched, 0);
});
