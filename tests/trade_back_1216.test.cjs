// PASS62: Back into a trade window draws what is true now, and trade windows don't pile up in the history.
// From the playtest reproduction: offers window with one offer, Trade Room on top, the offer goes, Back.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = (name) => fs.readFileSync(path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui', name), 'utf8');
const modals = gui('app-league-modals.js');
const closing = modals.slice(modals.indexOf('function freshenRestoredModal'), modals.indexOf('function openSettingsModal'));

function load() {
  const context = {
    console,
    state: {currentSave: 's1', data: {}, modal: null, home: {}},
    els: {modalRoot: null},
    document: {getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, activeElement: null},
    requestAnimationFrame: () => {},
    showToast() {},
    maybeOpenSeasonSlideshow() {},
    tradeOffersModalBody: (offers) => `inbox:${offers.map((o) => o.proposal.id).join(',')}`,
    tradeRoomModalBody: () => `room:${context.state.deal || 'empty'}`,
    renderModal: () => context.GameInterface.modalWillRender(context.state.modal),
  };
  context.globalThis = context;
  context.window = context;
  vm.createContext(context);
  vm.runInContext(`${gui('interface.js')}\nglobalThis.GameInterface = GameInterface;`, context);
  vm.runInContext(gui('trade-talks.js'), context);
  vm.runInContext(`${closing}\nglobalThis.closeModal = closeModal;`, context);
  const open = (modal) => { context.state.modal = modal; context.renderModal(); };
  const back = () => { context.closeModal(); return context.state.modal; };
  const offers = (...ids) => ({offer_count: ids.length, offers: ids.map((id) => ({proposal: {id}}))});
  return {context, open, back, offers};
}

test('Back to the offers window shows the offers as they are now', () => {
  const {context, open, back, offers} = load();
  context.state.data.dashboardOffers = offers('o1');
  open({kind: 'tradeOffers', offers: offers('o1').offers, body: 'inbox:o1'});
  open({kind: 'tradeRoom', body: 'room:empty'});
  context.TradeTalks.showInbox(offers());
  const restored = back();
  assert.equal(restored.kind, 'tradeOffers');
  assert.equal(restored.offers.length, 0);
  assert.equal(restored.body, 'inbox:');
});

test('an unrelated offer is still there after Back', () => {
  const {context, open, back, offers} = load();
  context.state.data.dashboardOffers = offers('o1', 'o2');
  open({kind: 'tradeOffers', offers: offers('o1', 'o2').offers, body: 'inbox:o1,o2'});
  open({kind: 'tradeRoom', body: 'room:empty'});
  context.TradeTalks.showInbox(offers('o2'));
  assert.equal(back().body, 'inbox:o2');
});

test('Back to the Trade Room draws the deal as it is now', () => {
  const {context, open, back} = load();
  context.state.deal = 'old';
  open({kind: 'tradeRoom', body: 'room:old'});
  open({kind: 'dashboardPlayer', body: 'card'});
  context.state.deal = 'new';
  assert.equal(back().body, 'room:new');
});

test('going back and forth between offers and the Trade Room keeps one way back', () => {
  const {open, back} = load();
  for (let i = 0; i < 4; i++) {
    open({kind: 'tradeOffers', offers: []});
    open({kind: 'tradeRoom'});
  }
  assert.equal(back().kind, 'tradeOffers');
  assert.equal(back(), null);
});

test('a player card between two trade windows keeps its place in Back', () => {
  const {open, back} = load();
  open({kind: 'tradeRoom'});
  open({kind: 'dashboardPlayer'});
  open({kind: 'tradeRoom'});
  assert.equal(back().kind, 'dashboardPlayer');
  assert.equal(back().kind, 'tradeRoom');
  assert.equal(back(), null);
});

test('windows under the trade windows are untouched', () => {
  const {open, back} = load();
  open({kind: 'standings', leaving: true});
  open({kind: 'tradeOffers', offers: []});
  open({kind: 'tradeRoom'});
  open({kind: 'tradeOffers', offers: []});
  assert.equal(back().kind, 'tradeRoom');
  assert.equal(back().kind, 'standings');
});
