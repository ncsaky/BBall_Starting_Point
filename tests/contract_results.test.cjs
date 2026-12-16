// PASS61-MONEY: a result in your contract talks while the days go by (a deal agreed on a later day, an answer without a
// counter, an offer lapsing, a withdrawn offer, a minutes promise) is one notice, worded by the game; only the ones you
// can act on count as the reason a sim stopped.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function watch(extra = {}) {
  const nodes = {};
  const root = {innerHTML: '', hidden: false, addEventListener() {}, setAttribute() {}};
  const state = {currentSave: 'save', simulationRunning: true, teams: [], home: {game_settings: {}}, data: {}};
  const context = vm.createContext({state, document: {getElementById: () => nodes.root || null, createElement: () => root, body: {append: (n) => { nodes.root = n; }}},
    window: {}, escapeHtml: String, escapeAttr: String, teamLabel: String, teamLogoSrc: (a) => `/logo/${a}.png`,
    requestSimulationStop() {}, formatDashboardShortDate: () => 'Dec 21', money: (v) => `$${Number(v).toFixed(1)}M`,
    settingsRow: (label, control) => `<div>${label}${control}</div>`, settingsPill: (label, buttons) => `<div>${buttons}</div>`, ...extra});
  vm.runInContext(read('app-sim-watch.js'), context);
  return {context, state, root};
}

// As contract_talks.contract_result sends them.
const signed = {id: 'w|signed|2034-12-21|9', player_id: 'p1', name: 'Kasparas Jakučionis', talks: 'extension', what: 'signed',
  result: true, stops: false, date: '2034-12-21', delivered: '2034-12-21', offer: {aav: 28, years: 2}, title: 'Kasparas Jakučionis signed',
  line: 'extension', text: 'Kasparas Jakučionis agreed to an extension: $28.0M × 2.', button: 'See the deal'};
const answered = {id: 'w|answered|2034-12-21|9', player_id: 'p2', name: 'Cason Wallace', talks: 'extension', what: 'answered',
  result: true, stops: true, date: '2034-12-21', delivered: '2034-12-21', offer: null, title: "Cason Wallace's agent answered",
  line: "That offer isn't serious.", text: "Cason Wallace's agent answered your offer without a counter. Talks are still open.", button: 'Open talks'};
const promise = {...signed, id: 'w|promise_broken|2035-01-01|0', player_id: 'p3', talks: 'promise', what: 'promise_broken',
  offer: null, title: 'Bilal Coulibaly: promise broken', line: 'He was promised 30 minutes.', button: 'See him'};
const call = {id: 'k|his_call|2034-09-07|3', player_id: 'p4', name: 'Kasparas', talks: 'extension', what: 'his_call',
  date: '2034-09-07', delivered: '2034-09-07', offer: {aav: 29.3, years: 2}, until: '2034-09-14', untilLabel: 'Sep 14'};

test('a result notice gives the game\'s title, the deal or his agent\'s words, and its button', () => {
  const {context, root} = watch({knownPlayerRow: () => ({headshot_url: 'face.png'})});
  context.showSimTalkNotices([signed, answered]);
  context.showSimTalkNotices([answered]);   // the progress update and the sim's result both carry it: shown once
  for (const word of ['Kasparas Jakučionis signed', '<strong>$28.0M × 2</strong> · extension', 'See the deal',
    "Cason Wallace's agent answered", "That offer isn't serious.", 'Open talks', 'face.png']) assert.ok(root.innerHTML.includes(word), word);
  assert.equal(root.innerHTML.split('data-sim-talk-open').length - 1, 2);
  assert.ok(root.innerHTML.includes('is-result'));
  assert.ok(!root.innerHTML.includes('agent called'), 'a result is never worded as a call');
});

test('only results you can act on are a reason the sim stopped', () => {
  const {context} = watch();
  assert.equal(context.simStopMessage([], '2034-12-21', [signed, answered]), "Stopped Dec 21: Cason Wallace's agent answered.");
  assert.equal(context.simStopMessage([{name: 'Hurt'}], '2034-12-21', [call, signed, answered]),
    "Stopped Dec 21: Hurt is hurt. Kasparas's agent called. Cason Wallace's agent answered.");
});

test('a result\'s button opens his talks, or his card for a promise', async () => {
  const opened = [];
  const {context, state, root} = watch({closeAllModals() {}, showToast() {},
    openExtensionNegotiation: async (id) => opened.push(['talks', id]), dashboardPlayerCard: (id) => opened.push(['card', id])});
  state.simulationRunning = false;
  context.showSimTalkNotices([signed, promise]);
  assert.ok(root.innerHTML.includes('See him'));
  const click = (index) => ({target: {closest: (s) => (s === '[data-sim-talk-open]' ? {dataset: {index: String(index)}} : null)}});
  await context.onSimNoticeClick(click(1));
  await context.onSimNoticeClick(click(0));
  assert.deepEqual(opened, [['card', 'p3'], ['talks', 'p1']]);
});

test('the market holds before late summer only for a call or a result to act on', () => {
  const source = fs.readFileSync(path.join(gui, 'app-player-card.js'), 'utf8');
  assert.match(source, /if \(done && calls\.some\(\(row\) => row\.stops !== false\) && result\.result\?\.status !== "late_summer"\)/);
  assert.match(read('index.html'), /app-sim-watch\.js\?v=p61-int3/);
});

// PASS61 integration: the sim's result carries the inbox as the sim left it, so its end needs no second read of the
// save (about 1-2 s on a big save); without it (a phase-only result, another save) the inbox is read as before.
test('a sim\'s end takes the inbox its result carried instead of asking for it again', async () => {
  const asked = [];
  const fresh = {offers: [{id: 'o1', proposal: {id: 'o1'}}], offer_count: 1};
  const {context, state} = watch({action: async (name) => { asked.push(name); return {offers: [], offer_count: 0}; },
    savePayload: () => ({}), showToast() {}, closeAllModals() {}});
  state.simulationRunning = false;
  vm.runInContext("simNotices.save = 'save'; simNotices.offers = [{id: 'o1', team_id: 't'}];", context);
  context.SimInboxFresh = {save: 'save', inbox: fresh};
  await context.simWatchEnded();
  assert.deepEqual(asked, [], 'no second read of the inbox');
  assert.equal(state.data.dashboardOffers, fresh);
  assert.equal(context.SimInboxFresh, null, 'taken once');
  vm.runInContext("simNotices.offers = [{id: 'o1', team_id: 't'}];", context);
  context.SimInboxFresh = {save: 'another save', inbox: fresh};
  await context.simWatchEnded();
  assert.deepEqual(asked, ['user_trade_offers'], 'a result from another save is not used');
});

test('the draft\'s and the market\'s "Next phase" show the contract results that came on the way', () => {
  for (const file of ['app-clipboard.js', 'app-player-card.js']) {
    assert.match(read(file), /if \(result\.contract_alerts\?\.length && typeof showSimTalkNotices === "function"\) showSimTalkNotices\(result\.contract_alerts\);/, file);
  }
});
