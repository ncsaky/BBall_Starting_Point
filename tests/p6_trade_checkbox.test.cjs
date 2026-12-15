// Pass 6 polish: a trade asset checkbox never shows a choice the deal doesn't hold.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/app-trade-tiles.js'), 'utf8');
const start = src.indexOf('function wireTradeAssetControls');
const end = src.indexOf('function tradeCapStrip');
const code = src.slice(start, end);

function box(side, id) {
  const handlers = {};
  return {dataset: {assetSide: side, assetKind: 'player', assetId: id}, checked: false, isConnected: true, handlers,
    addEventListener(type, fn) { handlers[type] = fn; },
    // a real click flips the box first, then runs the handler
    click() { this.checked = !this.checked; handlers.click && handlers.click({target: this}); }};
}
function setup({toggle, held}) {
  const input = box('from', 'p1');
  const root = {querySelectorAll: (sel) => sel === '[data-asset-side]' ? [input] : []};
  const ctx = {wireTradePickTerms() {}, toggleAsset: toggle, selectedList: () => held, state: {}, removeAsset() {}, renderTradeRoom() {}, tradeShownViews: () => [], TRADE_ASSET_ASCENDING: new Set()};
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  ctx.wireTradeAssetControls(root);
  return input;
}

test('a click the deal refuses puts the box back', () => {
  const held = [];
  const input = setup({toggle: () => {}, held});
  input.click();
  assert.equal(input.checked, false);
});
test('a click the deal accepts keeps the box ticked, and a second click clears it', () => {
  const held = [];
  const input = setup({toggle: () => { held.length ? held.pop() : held.push({id: 'p1'}); }, held});
  input.click();
  assert.equal(input.checked, true);
  input.click();
  assert.equal(input.checked, false);
});
test('a redrawn (disconnected) box is left alone', () => {
  const held = [];
  const input = setup({toggle: () => { input.isConnected = false; }, held});
  input.click();
  assert.equal(input.checked, true);
});
