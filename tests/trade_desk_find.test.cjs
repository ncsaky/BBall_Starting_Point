// The Finder in the Trade Room (trade-desk-find.js; Palate, Dec 23): what it reads from a found deal, what it keeps
// from the older Finder, and that it hands every decision to the game's own code.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const find = read('trade-desk-find.js');

function load(state) {
  const context = {state: {data: {}, ...state}, console, setTimeout, clearTimeout, setInterval, clearInterval, performance,
    matchMedia: () => ({matches: true}), fetch: () => Promise.reject(new Error('no server')), document: {querySelector: () => null, addEventListener() {}}};
  context.globalThis = context;
  vm.createContext(context);
  ['trade-desk.js', 'trade-desk-deals.js', 'trade-desk-offers.js', 'trade-desk-build.js', 'trade-desk-find.js'].forEach((name) => vm.runInContext(read(name), context));
  return context;
}

test('a pick’s conditions read as a sentence', () => {
  const {plainPick} = load({}).TradeDesk.kit;
  assert.equal(plainPick('Best of WAS, [worst of BKN, PHX], [worst of POR, MIL]'), 'The best of WAS, the worse of BKN and PHX, and the worse of POR and MIL');
  assert.equal(plainPick('Best of WAS, [worst of BKN, PHX]'), 'The better of WAS and the worse of BKN and PHX');
  assert.equal(plainPick('Third best of HOU, IND, MIA, OKC'), 'The third best of HOU, IND, MIA and OKC');
  assert.equal(plainPick('Top-4 protected'), 'Top-4 protected');
  assert.equal(plainPick(''), '');
});

test('the tab counts the deals found, kept while another tab is open', () => {
  const deals = [{proposal: {id: 'a'}}, {proposal: {id: 'b'}}];
  const open = load({currentSave: 's', tradeTab: 'finder', tradeResults: deals});
  assert.equal(open.TradeDesk.D.views.finder.count(), 2);
  const other = load({currentSave: 's', tradeTab: 'builder', tradeResults: [], tradeWorkspaceDrafts: {finder: {save: 's', results: deals}}});
  assert.equal(other.TradeDesk.D.views.finder.count(), 2);
  const stale = load({currentSave: 's', tradeTab: 'builder', tradeWorkspaceDrafts: {finder: {save: 'older', results: deals}}});
  assert.equal(stale.TradeDesk.D.views.finder.count(), 0, 'another save’s search is not counted');
});

test('the search, the deal and the answer stay with the game', () => {
  for (const name of ['runTradeSearch', 'askFinderElse', 'inspectFinderTrade', 'toggleAsset', 'setTradeFinderMode', 'setTradeWorkspaceTeam', 'stepTradeWorkspaceTeam', 'tradePickRuleErrors']) assert.ok(find.includes(`call("${name}"`), name);
  const trades = read('app-trades.js');
  for (const name of ['setTradeFinderMode', 'stepTradeWorkspaceTeam']) assert.match(trades, new RegExp(`async function ${name}\\(`), name);
  assert.doesNotMatch(find, /fetch\(|callTool|\bapi\(/);
});

test('nothing on the older Finder was dropped', () => {
  for (const words of ['Shopping', 'Getting', 'Any team', 'Find deals', 'Clear', 'Injury risk', 'Roles', 'Trade analysis', 'Anything else?', 'Send elsewhere', 'Change the deal', 'Make offer', 'Just get rid of it', 'Add conditions', 'We’d do these if you can make them legal', 'No takers', 'Can’t be traded yet']) assert.ok(find.includes(words), words);
  assert.match(find, /fresh_gone/);
  assert.match(find, /tradeFinderNoElse/);
});

test('a deal that is not legal yet has no offer button', () => {
  assert.match(find, /\.\.\.\(short \? \[\] : \[\{label: "Make offer"/);
});

test('no Finder style name is one the Builder’s table uses', () => {
  const css = read('trade-desk.css'), at = css.indexOf('/* finder: the shared list'), end = css.indexOf('/* pocketed */', at);
  assert.ok(at > 0 && end > at);
  const selectors = css.slice(at, end).replace(/\{[^}]*\}/g, ' ');
  for (const column of ['gp', 'gn', 'tb', 'gh', 'th2', 'tr2']) assert.doesNotMatch(selectors, new RegExp(`\\.${column}\\b`), column);
});
