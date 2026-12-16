// PASS 6 (Dec 15): the fit map compares two fives (fit-map.js) and opens from every trade decision (trade-fit.js).
// More than five players on the map: the places where the two fives differ hold both players, the four who stay keep
// their places, each five is read on its own, the two alternatives are never linked, and the "Both" view says nothing
// about a whole five. Trade decisions: an offer's or a talk's proposal names what the GM sends and gets, and its card
// gets the Fit map button.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const KINDS = {screens: {title: 'Ball screens', category: 'Complement', cat: 0, side: 'off', why: 'Screens.'},
  cover: {title: 'Toughest matchup', category: 'Cover', cat: 1, side: 'def', why: 'Covers.'},
  share: {title: 'Shot demand', category: 'Competition', cat: 3, side: 'off', why: 'Shots.'}};
const plan = (starts, minutes) => ({starts, minutes, text: starts ? `Starts, about ${minutes} min` : `Bench, about ${minutes} min`});
const person = (id, name, minutes, starts = true, extra = {}) => ({name, short: name, position: 'G', minutes, plan: plan(starts, minutes), roles: [], ...extra});
const link = (a, b, kind, text) => ({a, b, kind, cat: KINDS[kind].cat, side: KINDS[kind].side, strength: 1, text, read_in: 'five', with: []});

// A trade: Wallace (w) leaves, Harper (h) arrives and takes his place; Haliburton, Dybantsa, Murray-Boyles and Kessler
// stay. Each five has its own links and its own notes.
function tradeRead() {
  const ids = ['hal', 'w', 'dyb', 'cmb', 'kes'], after = ['hal', 'h', 'dyb', 'cmb', 'kes'];
  return {kinds: KINDS, pairs: [], swaps: {}, adding: ['h'],
    players: {hal: person('hal', 'Haliburton', 25), w: person('w', 'Wallace', 24, true, {leaving: true, plan: {starts: true, minutes: 24, text: 'Leaves in the deal'}}),
      h: person('h', 'Harper', 36), dyb: person('dyb', 'Dybantsa', 25), cmb: person('cmb', 'Murray-Boyles', 24), kes: person('kes', 'Kessler', 24),
      bench: person('bench', 'Joksimovic', 25, false)},
    before: {hal: {name: 'Haliburton', plan: plan(true, 30)}, w: {name: 'Wallace', plan: plan(true, 24)}, dyb: {name: 'Dybantsa', plan: plan(true, 32)}},
    base_five: {ids, links: [link('cmb', 'w', 'cover', 'Wallace guards their top scorer.'), link('dyb', 'hal', 'share', 'Haliburton and Dybantsa both want the ball: together they take about 6 in 10 of this five\'s shots.')],
      notes: {off: [{key: 'create', text: 'More creation than most fives: Haliburton, Wallace and Dybantsa.'}], def: []}},
    five: {ids: after, links: [link('h', 'hal', 'screens', 'Haliburton sets about 3 in 10 of Harper\'s ball screens.'), link('h', 'kes', 'screens', 'Kessler sets about 5 in 10 of Harper\'s ball screens.'),
      link('dyb', 'hal', 'share', 'Haliburton and Dybantsa both want the ball: together they take about 5 in 10 of this five\'s shots.'), link('cmb', 'kes', 'cover', 'Kessler guards someone easier.')],
      notes: {off: [{key: 'create', text: 'More creation than most fives: Harper and Haliburton.'}], def: []}, change: [{text: 'Harper for Wallace: more creation.'}]},
    projection: {label: 'Projected after the move', why: 'The next game day.', move: true}};
}

function mapScope() {
  const els = {};
  const el = (sel) => (els[sel] ||= {innerHTML: '', classList: {toggle() {}}, disabled: false, dataset: {}, setAttribute() {}});
  let click = null;
  const root = {isConnected: true, dataset: {}, querySelector: el, querySelectorAll: () => [], addEventListener: (type, fn) => { if (type === 'click') click = fn; }};
  const scope = {state: {currentSave: 's', home: {save: {current_date: '2034-12-16'}}, modal: null, simulationRunning: false},
    renderModal() {}, savePayload: () => ({save: 's'}), action: async () => { throw new Error('no fetch expected'); },
    document: {addEventListener() {}, createElement: () => ({}), body: {append() {}}}, JSON, Number, String, Map, Set, Array, Object, Math, Promise, RegExp, setTimeout, clearTimeout};
  scope.globalThis = scope;
  vm.createContext(scope);
  vm.runInContext(read('fit-map.js'), scope);
  vm.runInContext(read('trade-fit.js'), scope);
  const open = (opts) => {
    scope.FitMap.open(opts);
    scope.FitMap.mount({querySelector: (sel) => (sel === '.fx-map' ? root : null)});
  };
  const target = (sel, data) => ({closest: (want) => (want === sel ? {dataset: data} : null)});
  const view = (id) => click({target: target('[data-fx-view]', {fxView: id})});
  const tap = (id) => click({target: target('[data-fx-node]', {fxNode: id})});
  const mount = () => scope.FitMap.mount({querySelector: (sel) => (sel === '.fx-map' ? root : null)});
  return {scope, els, open, mount, view, tap, sky: () => els['.fx-sky'].innerHTML, panel: () => els['.fx-insight'].innerHTML, views: () => els['.fx-views-slot'].innerHTML};
}

test('a newcomer takes the place of the starter he replaces; the four who stay keep theirs', () => {
  const {scope} = mapScope();
  assert.deepEqual([...scope.FitMap.align(['a', 'b', 'c', 'd', 'e'], ['n', 'a', 'b', 'c', 'd'])], ['a', 'b', 'c', 'd', 'n']);
  assert.deepEqual([...scope.FitMap.align(['a', 'b', 'c', 'd', 'e'], ['a', 'x', 'c', 'y', 'e'])], ['a', 'x', 'c', 'y', 'e']);
});

test('two fives on one map: the five after the deal is read by default, gains marked and losses faint', () => {
  const m = mapScope();
  m.open({read: tradeRead(), labels: {a: 'Now', b: 'After the deal'}, fetch: async () => { throw new Error('both fives are in the read'); }});
  assert.match(m.views(), /role="group"/, 'a pill group inside the window, not tabs (style guide)');
  assert.match(m.views(), />Now<[^]*>Both<[^]*>After the deal</);
  assert.match(m.views(), /data-fx-view="b" aria-pressed="true"/);
  const sky = m.sky();
  assert.match(sky, /class="fx-place"/, 'the shared place is drawn as one place');
  assert.match(sky, /class="fx-node is-alt is-a is-ghost"[^>]*data-fx-node="w"/, 'the player who leaves stays, faint, in his place');
  assert.match(sky, /class="fx-node is-alt is-b"[^>]*data-fx-node="h"/);
  assert.match(sky, /data-fx-wire="h~hal"[^]*?fx-flag"/, 'a link the five gains is marked');
  assert.match(sky, /data-fx-wire="cmb~w"[^]*?fx-stroke is-lost/, 'a link it loses is drawn faint');
  assert.doesNotMatch(sky, /data-fx-wire="(h~w|w~h)"/, 'the two players of one place are never linked');
  const panel = m.panel();
  assert.match(panel, /After the deal/);
  assert.match(panel, /Compared with your current five/);
  assert.match(panel, /Hypothetical · Overall<\/div><h3>After the deal \(hypothetical\)/, 'the five after the deal is named as hypothetical');
  assert.match(panel, /Harper for Wallace: more creation\./);
  assert.match(panel, /about 3 in 10 of Harper's ball screens/, 'numbers inside the five the panel names');
});

test('"Both" reads each alternative in his own five and says nothing about a whole five', () => {
  const m = mapScope();
  m.open({read: tradeRead(), labels: {a: 'Now', b: 'After the deal'}});
  m.view('both');
  const panel = m.panel();
  assert.match(panel, /Wallace or Harper/);
  assert.match(panel, /With Haliburton, Dybantsa, Murray-Boyles and Kessler\. Each five read on its own\./);
  assert.doesNotMatch(panel, /More creation than most fives/, 'no five-wide notes while two fives are shown');
  assert.doesNotMatch(panel, /Harper for Wallace/, 'no comparison verdict either');
  assert.match(panel, /<b>Wallace<\/b><small>Starts, about 24 min<\/small>/, 'the player who leaves keeps his role in the five now');
  assert.match(panel, /<b>Harper<\/b><small>Starts, about 36 min<\/small>/, 'the newcomer starts with the coach\'s projected minutes, never zero');
  assert.match(panel, /Between the others, in one five only/);
  assert.doesNotMatch(m.sky(), /data-fx-wire="(h~w|w~h)"/);
});

test('"Now" reads your five with its own minutes; picking an alternative switches to his five', () => {
  const m = mapScope();
  m.open({read: tradeRead(), labels: {a: 'Now', b: 'After the deal'}});
  m.view('a');
  assert.match(m.panel(), /More creation than most fives: Haliburton, Wallace and Dybantsa\./);
  assert.doesNotMatch(m.sky(), /fx-flag"|fx-flag is-lost/, 'nothing is marked gained or lost on your own five');
  assert.match(m.sky(), /Haliburton<\/text><text class="fx-pos"[^>]*>G · 30 min/, 'minutes as they are now');
  m.tap('h');
  assert.match(m.views(), /data-fx-view="b" aria-pressed="true"/);
  m.tap('h');
  assert.match(m.views(), /data-fx-view="both" aria-pressed="true"/);
});

test('an offer or a talk names what your team sends and gets', () => {
  const {scope} = mapScope();
  scope.userTeam = () => 'WAS';
  scope.teamLabel = (id) => ({t_was: 'WAS', t_gsw: 'GSW', t_mia: 'MIA'}[id] || id);
  const two = {from_team_id: 't_gsw', to_team_id: 't_was', from_assets: [{kind: 'player', id: 'harper'}, {kind: 'pick', id: 'p1'}], to_assets: [{kind: 'player', id: 'wallace'}]};
  assert.deepEqual(JSON.parse(JSON.stringify(scope.TradeFit.offerRequest(two))), {without: ['wallace'], adding: ['harper']});
  const three = {transfers: [{from_team_id: 't_was', to_team_id: 't_mia', assets: [{kind: 'player', id: 'wallace'}]}, {from_team_id: 't_gsw', to_team_id: 't_was', assets: [{kind: 'player', id: 'harper'}]},
    {from_team_id: 't_mia', to_team_id: 't_gsw', assets: [{kind: 'player', id: 'x'}]}]};
  assert.deepEqual(JSON.parse(JSON.stringify(scope.TradeFit.offerRequest(three))), {without: ['wallace'], adding: ['harper']});
  assert.equal(scope.TradeFit.offerButton({from_team_id: 't_gsw', to_team_id: 't_mia', from_assets: [], to_assets: []}), '', 'not ours: no button');
  assert.match(scope.TradeFit.offerButton(two), /fx-offer-fit[^]*data-fx-trade="[^"]*wallace[^"]*harper/);
});

test('the offer desk puts the Fit map beside a talk\'s package and an offer\'s answer', () => {
  const {scope} = mapScope();
  scope.userTeam = () => 'WAS';
  scope.teamLabel = (id) => id;
  const source = read('app-trades.js');
  const from = source.indexOf('function tradeFitOfferCard(');
  vm.runInContext(source.slice(from, source.indexOf('\n}\n', from) + 3), scope);
  const proposal = {from_team_id: 'GSW', to_team_id: 'WAS', from_assets: [{kind: 'player', id: 'harper'}], to_assets: [{kind: 'player', id: 'wallace'}]};
  const talk = scope.tradeFitOfferCard('<article>pkg<div class="tt-insights">i</div><div class="tt-moves">m</div></article>', {talk: {stage: 'offer', current: {proposal}}});
  assert.ok(talk.indexOf('fx-offer-fit') < talk.indexOf('tt-insights') && talk.indexOf('fx-offer-fit') > talk.indexOf('pkg'));
  const opener = '<article>x<div class="tt-moves">m</div></article>';
  assert.equal(scope.tradeFitOfferCard(opener, {talk: {stage: 'opener', current: {proposal}}}), opener, 'no deal on the table yet: no button');
  const offer = scope.tradeFitOfferCard('<article>p<div class="incoming-offer-analysis-row">a</div></article>', {proposal});
  assert.ok(offer.indexOf('fx-offer-fit') < offer.indexOf('incoming-offer-analysis-row'));
});

test('one player added and nobody leaving opens on him in the place of the starter he would push', async () => {
  const m = mapScope();
  const data = tradeRead();
  data.five = {ids: ['hal', 'w', 'dyb', 'cmb', 'kes'], links: [], notes: {off: [], def: []}};
  delete data.base_five;
  data.players.w = person('w', 'Wallace', 22);
  data.players.h = person('h', 'Harper', 32, false);
  data.players.hal = person('hal', 'Haliburton', 21);
  let asked = null;
  m.scope.action = async (name, payload) => { asked = [name, payload]; return name === 'lineup_fit' && payload.five ? {...data, five: {ids: payload.five, links: [], notes: {off: [], def: []}}} : data; };
  await m.scope.TradeFit.open({adding: ['h']});
  assert.deepEqual(JSON.parse(JSON.stringify(asked[1].adding)), ['h']);
  assert.equal(m.scope.state.modal.kind, 'fitMap');
  m.mount();
  await new Promise((resolve) => setTimeout(resolve, 5));
  // Haliburton (21 min) is the guard with the fewest minutes: Harper takes his place in the preview, against your five.
  assert.match(m.views(), />Now<[^]*>With Harper</);
  assert.match(m.sky(), /class="fx-node is-alt is-a is-ghost"[^>]*data-fx-node="hal"/);
  assert.match(m.sky(), /class="fx-node is-alt is-b"[^>]*data-fx-node="h"/);
  assert.deepEqual(JSON.parse(JSON.stringify(asked[1].five)), ['h', 'w', 'dyb', 'cmb', 'kes'], 'the preview five is read on its own');
});
