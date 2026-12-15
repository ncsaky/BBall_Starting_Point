// Fit in the trade builder and free agency (2026-12-13; the trade part rewritten for OFFER-PROTO-1215, Dec 15): what
// changes for the players who stay, the one-line hint, the counter-offer differences, the free agent's block, and no
// request while a sim runs.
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
// OFFER-PROTO-1215: the Trade Room reads roster_fit (what changes for the players who stay), not move_fit's chips.
const item = (key, status, text) => ({key, status, text, why: `Why ${key}.`, kind: 'game'});
const group = (id, name, items, quiet = false) => ({player_id: id, name, items, quiet});
const OWN = {teammates: [group('luka', 'Luka Dončić', [item('screens', 'covered', 'still gets his screens from Okongwu')], true)],
  jobs: [{key: 'rim_d', label: 'Rim protection', status: 'covered', text: 'Rim protection: Okongwu would take over from Kessler', why: 'x'}]};
const LOSS = {teammates: [group('luka', 'Luka Dončić', [item('screens', 'lost', 'loses his main screener (Kessler)')])], jobs: []};
const COUNTER = {teammates: [...OWN.teammates, group('reaves', 'Austin Reaves', [item('rim', 'lost', 'loses the rim protection behind him (Looney)')])], jobs: OWN.jobs};

function tradeScope(calls, answers = [OWN]) {
  const scope = {
    state: {currentSave: 's', home: {save: {current_date: '2027-01-31'}}, modal: {kind: 'tradeRoom'}, tradeTab: 'builder', simulationRunning: false,
      selectedFrom: [{kind: 'player', id: 'kessler', name: 'Walker Kessler'}], selectedTo: [{kind: 'player', id: 'okongwu', name: 'Onyeka Okongwu'}]},
    escapeHtml, escapeAttr: escapeHtml, JSON, Number, String, Map, Array, Promise, RegExp, Set, Object, setTimeout,
    userTeam: () => 'LAL', teamLabel: (id) => id,
    savePayload: () => ({save: 's'}),
    action: async (name, payload) => { calls.push([name, payload]); return answers[Math.min(calls.length - 1, answers.length - 1)]; },
    document: {querySelectorAll: () => [], addEventListener() {}},
  };
  scope.globalThis = scope;
  vm.createContext(scope);
  vm.runInContext(read('pair-fit.js'), scope);
  vm.runInContext(read('roster-fit.js'), scope);
  scope.tradeWorkspaceParticipants = () => [{team: 'LAL', selected: scope.state.selectedFrom}, {team: 'ATL', selected: scope.state.selectedTo}];
  scope.tradeReceivedAssets = (team, parts) => parts.filter((row) => row.team !== team).flatMap((row) => row.selected);
  const source = read('app-trades.js');
  const from = source.indexOf('const TRADE_FIT_SUFFIX');
  const to = source.indexOf('if (typeof document !== "undefined") {\n  document.addEventListener("click", (event) => {\n    if (event.target.closest?.("[data-trade-fit-retry]")');
  assert.ok(from > 0 && to > from, 'trade fit section found');
  vm.runInContext(source.slice(from, to), scope);
  return scope;
}

test('the trade asks what changes for the players who stay, and an undo answers at once', async () => {
  const calls = [];
  const scope = tradeScope(calls, [LOSS, OWN]);
  assert.match(scope.tradeFitSectionHtml(), /Working out the fit/);
  await scope.loadTradeFit();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'roster_fit');
  assert.deepEqual([...calls[0][1].without], ['kessler']);
  assert.deepEqual([...calls[0][1].adding], ['okongwu']);
  const html = scope.tradeFitSectionHtml();
  assert.match(html, /Fit with your team/);
  assert.match(html, /<b>Dončić<\/b> loses his main screener \(Kessler\)/);
  assert.match(html, /rf-row is-lost/);
  assert.doesNotMatch(html, /pluses|clashes|trade-offs|What leaves/, 'no tally and no old columns');
  assert.doesNotMatch(html, /player_|kessler"|okongwu"/i, 'no internal ids on screen');
  // Asked again with the same package: cached, no second request.
  await scope.loadTradeFit();
  assert.equal(calls.length, 1);
  // A different package asks again; going back to the first is answered at once, with no request.
  scope.state.selectedTo = [{kind: 'player', id: 'capela', name: 'Clint Capela'}];
  await scope.loadTradeFit();
  assert.equal(calls.length, 2);
  scope.state.selectedTo = [{kind: 'player', id: 'okongwu', name: 'Onyeka Okongwu'}];
  const undo = scope.loadTradeFit();
  assert.equal(scope.state.tradeFit.status, 'ready', 'the earlier answer is there before anything is awaited');
  await undo;
  assert.equal(calls.length, 2);
  assert.match(scope.tradeFitSectionHtml(), /loses his main screener/);
});

test('a backup who does the same thing says less: one quiet line, and no hint on the deal', async () => {
  const scope = tradeScope([], [OWN]);
  await scope.loadTradeFit();
  const html = scope.tradeFitSectionHtml();
  assert.match(html, /Still covered: ball screens for Dončić · rim protection/);
  assert.match(html, /rf-row is-quiet/);
  assert.equal(scope.tradeFitHintHtml(), '', 'nothing changes, nothing is shown beside the answer');
  const loss = tradeScope([], [LOSS]);
  await loss.loadTradeFit();
  assert.match(loss.tradeFitHintHtml(), /Dončić loses his main screener \(Kessler\)/);
  assert.match(loss.tradeFitHintHtml(), /data-trade-fit-open/);
  const none = tradeScope([], [{teammates: [], jobs: []}]);
  await none.loadTradeFit();
  assert.match(none.tradeFitSectionHtml(), /Nothing the game counts changes/);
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
  assert.match(html, /With their counter: Reaves loses the rim protection behind him \(Looney\)\./);
  assert.doesNotMatch(html, /Okongwu|Dončić/, 'what your own offer already did is not repeated');
  assert.equal((html.match(/tr-fit-counter-line/g) || []).length, 1);
  assert.equal(scope.tradeFitDifferences(OWN, OWN).length, 0, 'the same package says nothing');
  assert.equal(scope.tradeFitShort('Jaren Jackson Jr.'), 'Jackson');
  assert.equal(scope.RosterFit.short('Jaren Jackson Jr.'), 'Jackson');
});

test('no fit request goes out while a simulation runs', async () => {
  const calls = [];
  const scope = tradeScope(calls);
  scope.state.simulationRunning = true;
  await scope.loadTradeFit();
  scope.state.tradeCandidate = {counter_offer: {proposal: {from_team_id: 'LAL', to_team_id: 'ATL', from_assets: [{kind: 'player', id: 'k'}], to_assets: []}}};
  await scope.loadCounterFit();
  assert.equal(await scope.RosterFit.load({adding: ['x']}), null);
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
  vm.runInContext(read('fit-map.js'), scope);
  const source = read('app-free-agency.js');
  vm.runInContext(source.slice(source.indexOf('function freeAgencyFitKey')), scope);
  return scope;
}

// PASS 5: the free agent's block is Your Team's Fit read (lineup_fit): his role, then each named teammate with the
// four-colour icons, read in the five the two would most likely share. He gets no minutes of his own.
const KINDS = {screens: {title: 'Ball screens', category: 'Complement', cat: 0, side: 'off', why: 'Screens.'},
  rim_overlap: {title: 'Two rim protectors', category: 'Overlap', cat: 2, side: 'def', why: 'Rim.'}};
const fitAnswer = (pairs, roles = []) => ({players: {fa1: {name: 'Free Agent', short: 'Agent', roles}, luka: {name: 'Luka Dončić', short: 'Dončić'}, ivey: {name: 'Jaden Ivey', short: 'Ivey'}},
  kinds: KINDS, pairs, five: {links: [], notes: {off: [], def: []}}});

test('a free agent shows his role and icons for named teammates, filled in when the answer arrives', async () => {
  const calls = [];
  const node = {dataset: {faFit: 'fa1'}, innerHTML: ''};
  const answer = fitAnswer([{a: 'fa1', b: 'luka', kind: 'screens', cat: 0, side: 'off', strength: .4, text: 'Agent sets about 4 in 10 of Dončić\'s ball screens.', read_in: 'likely', with: ['ivey']}],
    [{key: 'screen_q', text: 'Sets a lot of ball screens'}]);
  const scope = faScope(calls, answer, [node]);
  const slot = scope.freeAgencyFitSlot({id: 'fa1'});
  assert.match(slot, /data-fa-fit="fa1"/);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'lineup_fit');
  assert.deepEqual([...calls[0][1].adding], ['fa1']);
  assert.deepEqual([...calls[0][1].focus], ['fa1']);
  assert.equal(calls[0][1].swaps, false);
  assert.equal(calls[0][1].minutes, undefined, 'the newcomer is given no minutes');
  assert.match(node.innerHTML, /Fit with your team/);
  assert.match(node.innerHTML, /Sets a lot of ball screens/);
  assert.match(node.innerHTML, /fx-move-mate">Dončić/);
  assert.match(node.innerHTML, /fx-mark/);
  assert.doesNotMatch(node.innerHTML, /pf-chip/, 'no old chips');
  assert.doesNotMatch(node.innerHTML.replace(/<[^>]*>/g, ' '), /\b\d+\.\d\b|\/100/, 'no score in the words shown');
  // The next draw of the offer page uses the stored answer: no second request.
  assert.match(scope.freeAgencyFitSlot({id: 'fa1'}), /Dončić/);
  assert.equal(calls.length, 1);
});

test('a free agent with no named link gets one muted line, and no request while a sim runs', async () => {
  const calls = [];
  const node = {dataset: {faFit: 'fa1'}, innerHTML: ''};
  const scope = faScope(calls, fitAnswer([]), [node]);
  scope.freeAgencyFitSlot({id: 'fa1'});
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.match(node.innerHTML, /fx-quiet">Nothing the game's rules name with your players/);
  assert.doesNotMatch(node.innerHTML, /fx-mark/);
  const calls2 = [];
  const quiet = faScope(calls2, fitAnswer([]));
  quiet.state.simulationRunning = true;
  quiet.freeAgencyFitSlot({id: 'fa3'});
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(calls2.length, 0);
});

// PASS 6 (Dec 15): the Trade Room's "Fit with your team" shows the five now and the five after the deal (trade-fit.js),
// place by place, with the projected role of each player who moves and the Fit map one click away.
test('the Trade Room shows the five now and after the deal, from the map\'s own read', async () => {
  const calls = [];
  const plan = (starts, minutes, text) => ({starts, minutes, text});
  const answer = {kinds: KINDS, pairs: [],
    players: {okongwu: {name: 'Onyeka Okongwu', short: 'Okongwu', minutes: 28, plan: plan(true, 28, 'Starts, about 28 min')},
      kessler: {name: 'Walker Kessler', short: 'Kessler', leaving: true, minutes: 30, plan: plan(true, 30, 'Leaves in the deal')},
      luka: {name: 'Luka Dončić', short: 'Dončić', minutes: 34, plan: plan(true, 34, 'Starts, about 34 min')}},
    five: {ids: ['luka', 'okongwu'], links: [{a: 'okongwu', b: 'luka', kind: 'screens', cat: 0, side: 'off', text: 'Okongwu sets about 5 in 10 of Dončić\'s ball screens.'}], change: [{text: 'Okongwu for Kessler: more spacing.'}]},
    base_five: {ids: ['luka', 'kessler'], links: []},
    before: {luka: {name: 'Luka Dončić', plan: plan(true, 37, 'Starts, about 37 min')}, kessler: {name: 'Walker Kessler', plan: plan(true, 30, 'Starts, about 30 min')}},
    projection: {label: 'Projected after the move', why: 'The next game day.', move: true}};
  const scope = tradeScope(calls, [OWN, answer]);
  vm.runInContext(read('fit-map.js'), scope);
  vm.runInContext(read('trade-fit.js'), scope);
  await scope.loadTradeFit();
  const request = scope.tradeFitRequest();
  assert.equal(scope.tradeFitMapHtml(request), '', 'nothing until the answer is in');
  await new Promise((resolve) => setTimeout(resolve, 5));
  const fit = calls.find((call) => call[0] === 'lineup_fit');
  assert.ok(fit, 'asks the map\'s read of the move');
  assert.deepEqual([...fit[1].without], ['kessler']);
  assert.deepEqual([...fit[1].adding], ['okongwu']);
  const html = scope.tradeFitMapHtml(request);
  assert.doesNotMatch(html, /On the floor after the deal/);
  assert.match(html, /Five on the floor/);
  assert.match(html, /fx-trade-place is-changed[^]*Kessler[^]*→[^]*Okongwu[^]*Starts, about 28 min/, 'the newcomer takes the place of the starter who leaves, with his projected role');
  assert.match(html, /Dončić<\/b><\/span><small>Starts, about 34 min<em>was 37<\/em>/, 'a starter who stays shows the minutes he had');
  assert.match(html, /Projected after the move, everyone available/);
  assert.match(html, /Okongwu for Kessler: more spacing\./);
  assert.match(html, /Links gained/);
  assert.match(html, /data-fx-trade="[^"]*okongwu/, 'the Fit map button carries the deal');
});

// Codex's input audit (Dec 15): a bench preview says first what it changes against your own five (three-point threat
// against creation, who carries more of the shots), and a second swap is still compared with your five.
test('the fit map shows a preview\'s changes against your own five, only in a preview', () => {
  const map = read('fit-map.js');
  const panel = map.slice(map.indexOf('function fivePanel('), map.indexOf('function bothPanel('));
  assert.match(panel, /Compared with \$\{/);
  assert.ok(panel.indexOf('${changes}') < panel.indexOf('${list.map('), 'the changes come before the five\'s own notes');
  assert.match(read('home-depth.js'), /fetch: \(five\) => globalThis\.FitMap\.load\(\{five, ids: shown\.ids, minutes: shown\.minutes, base: shown\.five\}\)/);
});
