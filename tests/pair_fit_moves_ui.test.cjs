// Fit in the trade builder and free agency (2026-12-13): the move_fit answer drawn as chips for the user's own team,
// the one-line hint, the counter-offer differences, the free agent's block, and no request while a sim runs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const reason = (key, tone, text, extra = {}) => ({key, tone, text, why: `${text}.`, by: 'x', ...extra});
const mate = (id, name, offense = [], defense = [], friend = null) => ({player_id: id, name, offense, defense, friend});
const OWN = {
  incoming: [{player_id: 'okongwu', name: 'Onyeka Okongwu', teammates: [mate('luka', 'Luka Dončić', [reason('screens', 'plus', "Freed by Okongwu's screens")])]}],
  leaving: [{player_id: 'kessler', name: 'Walker Kessler', teammates: [mate('luka', 'Luka Dončić', [reason('screens', 'plus', "Freed by Kessler's screens")])]}],
};
const COUNTER = {
  incoming: OWN.incoming,
  leaving: [OWN.leaving[0], {player_id: 'looney', name: 'Kevon Looney', teammates: [mate('reaves', 'Austin Reaves', [], [reason('rim', 'plus', 'Covered at the rim by Looney')])]}],
};

function tradeScope(calls, answers = [OWN]) {
  const scope = {
    state: {currentSave: 's', home: {save: {current_date: '2027-01-31'}}, modal: {kind: 'tradeRoom'}, tradeTab: 'builder', simulationRunning: false,
      selectedFrom: [{kind: 'player', id: 'kessler', name: 'Walker Kessler'}], selectedTo: [{kind: 'player', id: 'okongwu', name: 'Onyeka Okongwu'}]},
    escapeHtml, JSON, Number, String, Map, Array, Promise, RegExp,
    userTeam: () => 'LAL', teamLabel: (id) => id,
    savePayload: () => ({save: 's'}),
    action: async (name, payload) => { calls.push([name, payload]); return answers[Math.min(calls.length - 1, answers.length - 1)]; },
    document: {querySelectorAll: () => [], addEventListener() {}},
  };
  scope.globalThis = scope;
  vm.createContext(scope);
  vm.runInContext(read('pair-fit.js'), scope);
  scope.tradeWorkspaceParticipants = () => [{team: 'LAL', selected: scope.state.selectedFrom}, {team: 'ATL', selected: scope.state.selectedTo}];
  scope.tradeReceivedAssets = (team, parts) => parts.filter((row) => row.team !== team).flatMap((row) => row.selected);
  const source = read('app-trades.js');
  const from = source.indexOf('const TRADE_FIT_SUFFIX');
  const to = source.indexOf('if (typeof document !== "undefined") {\n  document.addEventListener("click", (event) => {\n    if (event.target.closest?.("[data-trade-fit-retry]")');
  assert.ok(from > 0 && to > from, 'trade fit section found');
  vm.runInContext(source.slice(from, to), scope);
  return scope;
}

test('the trade asks for the user team\'s own leavers and arrivals and draws them as chips', async () => {
  const calls = [];
  const scope = tradeScope(calls);
  assert.match(scope.tradeFitSectionHtml(), /Working out the fit/);
  await scope.loadTradeFit();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'move_fit');
  assert.deepEqual([...calls[0][1].without], ['kessler']);
  assert.deepEqual([...calls[0][1].adding], ['okongwu']);
  const html = scope.tradeFitSectionHtml();
  assert.match(html, /Fit with your team/);
  assert.match(html, /<b>Onyeka Okongwu<\/b> joins/);
  assert.match(html, /What leaves/);
  assert.match(html, /<b>Walker Kessler<\/b> leaves/);
  assert.match(html, /class="pf-chip is-plus"[^>]*>.*Freed by Kessler&#39;?s screens|Freed by Kessler's screens/);
  assert.match(html, /Luka Dončić/);
  assert.doesNotMatch(html, /player_|kessler"|okongwu"/i, 'no internal ids on screen');
  // Asked again with the same package: cached, no second request.
  await scope.loadTradeFit();
  assert.equal(calls.length, 1);
  // A different package asks again.
  scope.state.selectedFrom = [];
  await scope.loadTradeFit();
  assert.equal(calls.length, 2);
});

test('the hint counts pluses and clashes: a joining plus is a plus, a leaving plus is lost', async () => {
  const scope = tradeScope([]);
  await scope.loadTradeFit();
  assert.match(scope.tradeFitHintHtml(), /Fit: 1 plus, 1 clash/);
  assert.match(scope.tradeFitHintHtml(), /data-trade-fit-open/);
  const leavingMinus = {incoming: [], leaving: [{player_id: 'k', name: 'K', teammates: [mate('luka', 'Luka', [reason('x', 'minus', 'Crowds him')])]}]};
  assert.deepEqual({...scope.tradeFitCounts(leavingMinus)}, {plus: 1, minus: 0, mixed: 0});
  assert.equal(scope.tradeFitCounts({incoming: [], leaving: []}).plus, 0);
  const calm = tradeScope([], [{incoming: [], leaving: []}]);
  await calm.loadTradeFit();
  assert.equal(calm.tradeFitHintHtml(), '', 'an ordinary fit shows no hint');
});

test('a counter-offer shows only what it changes against your own offer', async () => {
  const calls = [];
  const scope = tradeScope(calls, [OWN, COUNTER]);
  await scope.loadTradeFit();
  scope.state.tradeCandidate = {counter_offer: {proposal: {
    from_team_id: 'LAL', to_team_id: 'ATL',
    from_assets: [{kind: 'player', id: 'kessler'}, {kind: 'player', id: 'looney'}],
    to_assets: [{kind: 'player', id: 'okongwu'}],
  }}};
  assert.equal(scope.tradeCounterFitHtml(), '', 'nothing until both reads are in');
  await scope.loadCounterFit();
  assert.deepEqual([...calls[1][1].without], ['kessler', 'looney']);
  const html = scope.tradeCounterFitHtml();
  assert.match(html, /Their counter also takes Looney: Reaves loses “Covered at the rim by Looney”/);
  assert.doesNotMatch(html, /Kessler/, 'what your own offer already did is not repeated');
  assert.equal((html.match(/tr-fit-counter-line/g) || []).length, 1);
  // The same package as your own offer says nothing.
  const lines = scope.tradeFitDifferences(OWN, OWN);
  assert.equal(lines.length, 0);
  // A suffix is not the surname.
  assert.equal(scope.tradeFitShort('Jaren Jackson Jr.'), 'Jackson');
});

test('no fit request goes out while a simulation runs', async () => {
  const calls = [];
  const scope = tradeScope(calls);
  scope.state.simulationRunning = true;
  await scope.loadTradeFit();
  scope.state.tradeCandidate = {counter_offer: {proposal: {from_team_id: 'LAL', to_team_id: 'ATL', from_assets: [{kind: 'player', id: 'k'}], to_assets: []}}};
  await scope.loadCounterFit();
  assert.equal(await scope.PairFit.moveFit({adding: ['x']}), null);
  assert.equal(calls.length, 0);
  scope.state.simulationRunning = false;
  await scope.loadTradeFit();
  assert.equal(calls.length, 1, 'it asks once the sim has finished');
});

function faScope(calls, answer, nodes = []) {
  const scope = {
    state: {currentSave: 's', home: {save: {current_date: '2027-01-31'}}, simulationRunning: false},
    escapeHtml, escapeAttr: escapeHtml, JSON, String, Promise,
    savePayload: () => ({save: 's'}),
    action: async (name, payload) => { calls.push([name, payload]); return answer; },
    document: {querySelectorAll: () => nodes, addEventListener() {}},
  };
  scope.globalThis = scope;
  vm.createContext(scope);
  vm.runInContext(read('pair-fit.js'), scope);
  const source = read('app-free-agency.js');
  vm.runInContext(source.slice(source.indexOf('function freeAgencyFitKey')), scope);
  return scope;
}

test('a free agent shows chips for his notable teammates, filled in when the answer arrives', async () => {
  const calls = [];
  const node = {dataset: {faFit: 'fa1'}, innerHTML: ''};
  const answer = {incoming: [{player_id: 'fa1', name: 'Free Agent', teammates: [mate('luka', 'Luka Dončić', [reason('space', 'plus', 'Spaces the floor for Dončić')])]}], leaving: []};
  const scope = faScope(calls, answer, [node]);
  const slot = scope.freeAgencyFitSlot({id: 'fa1'});
  assert.match(slot, /data-fa-fit="fa1"/);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'move_fit');
  assert.deepEqual([...calls[0][1].adding], ['fa1']);
  assert.deepEqual([...calls[0][1].without], []);
  assert.match(node.innerHTML, /Fit with your team/);
  assert.match(node.innerHTML, /Luka Dončić/);
  assert.match(node.innerHTML, /pf-chip is-plus/);
  // The next draw of the offer page uses the stored answer: no second request.
  assert.match(scope.freeAgencyFitSlot({id: 'fa1'}), /Luka Dončić/);
  assert.equal(calls.length, 1);
});

test('a free agent with nothing notable gets one muted line, and no request while a sim runs', async () => {
  const calls = [];
  const node = {dataset: {faFit: 'fa2'}, innerHTML: ''};
  const scope = faScope(calls, {incoming: [{player_id: 'fa2', name: 'Plain', teammates: []}], leaving: []}, [node]);
  scope.freeAgencyFitSlot({id: 'fa2'});
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.match(node.innerHTML, /^<p class="fa-fit-quiet">Nothing stands out/);
  assert.doesNotMatch(node.innerHTML, /pf-chip/);
  const calls2 = [];
  const quiet = faScope(calls2, {incoming: []});
  quiet.state.simulationRunning = true;
  quiet.freeAgencyFitSlot({id: 'fa3'});
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(calls2.length, 0);
});
