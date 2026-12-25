// The Trade Room as one page (trade-desk.js and its trade-desk-*.js views; Palate, Dec 23): where it
// plugs into the older files, what falls back, and the house rules for its two style sheets.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const PAGE = ['trade-desk.js', 'trade-desk-deals.js', 'trade-desk-offers.js', 'trade-desk-build.js', 'trade-desk-find.js'];
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function load(files, extra = {}) {
  const context = {state: {data: {}}, console, setTimeout, clearTimeout, setInterval, clearInterval, performance,
    matchMedia: () => ({matches: true}), fetch: () => Promise.reject(new Error('no server')),
    document: {querySelector: () => null, addEventListener() {}}, ...extra};
  context.globalThis = context;
  vm.createContext(context);
  files.forEach((name) => vm.runInContext(read(name), context));
  return context;
}

test('the page and its views load, and stay off until their styles are in', () => {
  const {TradeDesk} = load(PAGE);
  assert.equal(TradeDesk.on(), false, 'the older window is drawn without the style sheet');
  for (const name of ['builder', 'finder', 'offers', 'pocket']) assert.equal(typeof TradeDesk.D.views[name]?.draw, 'function', name);
});

test('every name the older files share with the page exists', () => {
  const talks = load(['trade-talks.js']).TradeTalks;
  for (const name of ['putBack', 'dismiss', 'showInbox', 'freshenInbox']) assert.equal(typeof talks[name], 'function', name);
  const pocket = load(['trade-pocket.js']).TradePocket;
  for (const name of ['ask', 'remove', 'setRemind', 'restore', 'open']) assert.equal(typeof pocket[name], 'function', name);
  const offer = load(['trade-offer.js']).TradeOffer;
  for (const name of ['firstOf', 'tableOf', 'sendLabel', 'loadBack', 'pocketDeal']) assert.equal(typeof offer[name], 'function', name);
});

test('closing an ended talk takes it out of the open list only', () => {
  const context = load(['trade-talks.js'], {state: {data: {}, modal: {kind: 'tradeRoom', offers: [{proposal: {id: 'a'}}, {proposal: {id: 'b'}}]}}});
  context.TradeTalks.dismiss('a');
  assert.deepEqual(context.state.modal.offers.map((o) => o.proposal.id), ['b']);
});

test('places that ask whether the offers are open also ask the page', () => {
  for (const name of ['trade-fresh.js', 'app-player-card.js', 'app-trades.js', 'trade-talks.js']) assert.match(read(name), /TradeDesk\?\.inbox\?\.\(\)/, name);
  assert.match(read('app-sim-watch.js'), /TradeDesk\?\.showOffer\?\.\(notice\.id\)/);
  assert.match(read('sound.js'), /composedPath\?\.\(\)\[0\]/);
});

test('a pop-up from another file is shown over the page', () => {
  const desk = read('trade-desk.js');
  assert.match(desk, /<slot name="pop"><\/slot>/);
  assert.match(desk, /box\.slot = "pop"/);
});

test('the styles use the shared weights, no italics, and load before the shared sheets', () => {
  for (const name of ['trade-desk.css', 'trade-desk-frame.css']) {
    assert.doesNotMatch(read(name), /font-weight:\s*\d/, name);
    assert.doesNotMatch(read(name), /font-style:\s*italic/, name);
  }
  const html = read('index.html');
  assert.ok(html.indexOf('/trade-desk-frame.css') > 0 && html.indexOf('/trade-desk-frame.css') < html.indexOf('/table-style.css'));
  const order = PAGE.map((name) => html.indexOf(`/${name}?`));
  assert.ok(order[0] > 0 && order.every((at, i) => !i || at > order[i - 1]), 'the page, the shared list, then the views');
});

test('no name on the page is cut with dots', () => {
  assert.doesNotMatch(read('trade-desk.css'), /text-overflow:\s*ellipsis/);
});

test('the salary rules stand beside the button: the fix for a refusal, or the hard cap a deal brings', () => {
  const build = read('trade-desk-build.js');
  assert.match(build, /f\.fix \? \[\{bad: true, text: f\.fix, i\}\] : f\.warn \? \[\{text: f\.warn, i\}\]/);
  assert.match(build, /class="lim \$\{rule\.bad \? "bad" : ""\}" role="status"/);
  assert.match(build, /capNote\(c\.cap_note\)/);
  assert.match(read('trade-desk-deals.js'), /capNote\(forecast\(m\.legs\)\?\.data\?\.cap_note\)/);
});

test('a frozen pick is shown and cannot be ticked', () => {
  const build = read('trade-desk-build.js');
  assert.match(build, /draft_assets \|\| \[\]\)\.filter\(\(a\) => a\.frozen/);
  const tile = build.split('\n').find((row) => row.includes('class="pc2 ice"'));
  assert.ok(tile && !/data-act|bx2/.test(tile));
});

test('promises and the owner\'s favourite are named before the deal is sent or accepted', () => {
  assert.match(read('trade-desk-build.js'), /promiseWarningMarkup\?\.\(mine, \[mine\]\), CT\?\.favouriteWarningMarkup/);
  assert.match(read('trade-desk-deals.js'), /m\.owner\.map/);
});
