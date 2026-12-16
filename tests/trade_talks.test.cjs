// TRADE-TALKS: an AI team's offer drawn as a short conversation (gui/trade-talks.js), and the moves it sends.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui', 'trade-talks.js'), 'utf8');
const app = require('./app_source.cjs')();

function load(extra = {}) {
  const calls = [];
  const context = {
    console,
    calls,
    state: {currentSave: 's1', data: {}, modal: {kind: 'tradeOffers', offers: []}, home: {save: {pending_counts: {}}}},
    els: {modalRoot: null},
    document: {querySelectorAll: () => []},
    savePayload: () => ({save_name: 's1'}),
    action: async (name, payload) => { calls.push([name, payload]); return extra.answer || {status: 'open', offers: {offer_count: 1, offers: []}}; },
    escapeHtml: (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    teamLogoSrc: () => '',
    tradeDealTile: (tile) => `<li class="tr-tile" data-id="${tile.id}">${tile.name}</li>`,
    tradeReceipts: (proposal) => [{team: 'AIT', assets: proposal.to_assets || []}],
    incomingOfferPackage: (receipts) => `<div class="incoming-offer-package">${receipts.length}</div>`,
    tradeCandidateInsights: () => '<details class="incoming-offer-evaluation"></details>',
    tradeOffersModalBody: (offers) => `inbox:${offers.length}`,
    renderModal: () => { context.rendered = (context.rendered || 0) + 1; },
    showToast: (text, bad) => { context.toast = [text, !!bad]; },
    shortDate: (d) => `short(${d})`,
    ...extra.context,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source, context);
  return context;
}

const buyOpener = {proposal: {id: 'o1'}, talk: {
  kind: 'buy', stage: 'opener', partner_abbrev: 'NOP', want: 'a starting-level guard in his late 20s',
  options: [{id: 'u1', name: 'Jamal Murray'}, {id: 'u2', name: 'Tyus Jones'}],
  thread: [{who: 'them', text: 'NOP is looking for a starting-level guard in his late 20s. Would you move Jamal Murray or Tyus Jones?'}],
  moves: ['ask_about', 'not_available', 'best_offer', 'not_now']}};

test('a buying opener names the want, shows the players and one ask per player', () => {
  const ctx = load();
  const html = ctx.TradeTalks.cardMarkup(buyOpener, 0);
  assert.match(html, /class="incoming-offer trade-talk is-opener"/);
  assert.match(html, /Would you move Jamal Murray or Tyus Jones\?/);
  assert.match(html, /data-id="u1"/);
  assert.match(html, /data-talk-move="ask_about" data-talk-player="u1"[^>]*>Ask about Murray</);
  assert.match(html, /data-talk-move="ask_about" data-talk-player="u2"[^>]*>Ask about Jones</);
  assert.match(html, />Skip to their best offer</);
  // Saying no before a price: untouchable to everyone, or not right now to this team.
  assert.match(html, /data-talk-move="not_available" data-talk-all data-talk-scope="league"[^>]*>All untouchable</);
  assert.match(html, /data-talk-move="not_now"[^>]*>Not right now</);
  assert.doesNotMatch(html, /Offer too low/);
  assert.doesNotMatch(html, /incoming-offer-package/);   // no full deal before you answer
});

test('an offer on the table shows the package and its moves; after a final offer asking more is pressing', () => {
  const ctx = load();
  const talk = {...buyOpener.talk, stage: 'offer', final: false, asks_left: 1, moves: ['accept', 'ask_more', 'not_available', 'walk_away', 'not_now'],
    current: {proposal: {id: 'p', to_assets: [{id: 'a1'}]}, legality: {status: 'legal'}}};
  let html = ctx.TradeTalks.cardMarkup({proposal: {id: 'o1'}, talk}, 2);
  assert.match(html, /incoming-offer-package/);
  assert.match(html, /incoming-offer-evaluation/);
  assert.match(html, /data-talk-move="ask_more"[^>]*>Ask for more</);
  assert.match(html, /class="tr-button is-primary" data-talk-move="accept"[^>]*>Accept trade</);
  assert.match(html, /Near its best/);
  assert.match(html, />Untouchable<.*>Not right now<.*data-talk-move="walk_away"[^>]*>Offer too low</);
  assert.doesNotMatch(html, /\d+ asks?/);                // no exact count of its patience
  html = ctx.TradeTalks.cardMarkup({proposal: {id: 'o1'}, talk: {...talk, final: true, asks_left: 0, respond_by: '2027-01-27',
    moves: ['accept', 'ask_more', 'not_available', 'walk_away']}}, 2);
  assert.doesNotMatch(html, /Ask for more/);
  assert.match(html, /class="tr-button is-risky" data-talk-move="ask_more"[^>]*>Press for more</);
  assert.match(html, /Final offer · by short\(2027-01-27\)/);
});

test('three-team, shopping and premium talks', () => {
  const ctx = load();
  const multi = {proposal: {id: 'm1'}, talk: {kind: 'multi', stage: 'opener', partner_abbrev: 'IND', subject_id: 'x1', options: [{id: 'x1', name: 'Bones Hyland'}],
    thread: [{who: 'them', text: 'IND and MIN are putting together a three-team deal that needs you. Interested?'}], moves: ['ask_about', 'not_available', 'best_offer']}};
  let html = ctx.TradeTalks.cardMarkup(multi, 0);
  assert.match(html, /data-talk-player="x1"[^>]*>Hear the terms</);
  assert.match(html, /data-talk-move="not_available"[^>]*>Not interested</);
  assert.doesNotMatch(html, /tt-options/);               // no player tiles: the deal is three teams' legs
  assert.doesNotMatch(html, /tt-choice/);
  const shop = {proposal: {id: 's1'}, talk: {kind: 'sell', origin: 'shopping', decide_by: '2027-02-03', stage: 'opener', partner_abbrev: 'IND',
    options: [{id: 'p1', name: 'Pascal Siakam'}], thread: [{who: 'them', text: 'IND is taking offers on Pascal Siakam.'}], moves: ['ask_about', 'not_available', 'best_offer']}};
  html = ctx.TradeTalks.cardMarkup(shop, 1);
  assert.match(html, /Taking offers · decides short\(2027-02-03\)/);
  assert.match(html, />Hear the price</);
  const premium = {proposal: {id: 'p'}, talk: {kind: 'buy', origin: 'premium', stage: 'opener', partner_abbrev: 'NOP', subject_id: 'u1',
    options: [{id: 'u1', name: 'Jamal Murray'}], thread: [{who: 'them', text: "We know Jamal Murray is off the market."}], moves: ['ask_about', 'not_available', 'best_offer']}};
  html = ctx.TradeTalks.cardMarkup(premium, 2);
  assert.match(html, /Premium offer/);
  assert.match(html, /data-talk-player="u1"[^>]*>Hear the offer</);
  assert.doesNotMatch(html, /Skip to their best offer/);      // a premium offer is already its best
});

test('the off-the-market list sits above the cards with a Put back button', async () => {
  const ctx = load({answer: {status: 'back_on_market', offers: {offer_count: 0, offers: [], off_market: []}}});
  assert.equal(ctx.TradeTalks.offMarketMarkup([]), '');
  const html = ctx.TradeTalks.offMarketMarkup([{player_id: 'u1', name: 'Jamal Murray', until: '2027-07-01'}]);
  assert.match(html, /Off the market/);
  assert.match(html, /Jamal Murray<button type="button" class="tr-text-button" data-off-market-back="u1">Put back</);
});

test('selling talks use their own words', () => {
  const ctx = load();
  const opener = {proposal: {id: 'o2'}, talk: {kind: 'sell', stage: 'opener', partner_abbrev: 'BOS', options: [{id: 'b1', name: 'Jordan Walsh'}],
    thread: [{who: 'them', text: 'BOS would listen on Jordan Walsh. Interested?'}], moves: ['ask_about', 'not_available', 'best_offer']}};
  let html = ctx.TradeTalks.cardMarkup(opener, 0);
  assert.match(html, /data-talk-player="b1"[^>]*>Hear the price</);
  assert.match(html, />Not interested</);
  html = ctx.TradeTalks.cardMarkup({...opener, talk: {...opener.talk, stage: 'offer', moves: ['accept', 'ask_more', 'not_available', 'walk_away'],
    current: {proposal: {id: 'p'}}}}, 0);
  assert.match(html, />Ask for a lower price</);
  assert.match(html, /data-talk-move="walk_away"[^>]*>Price too high</);
});

test('older lines fold away behind Earlier', () => {
  const ctx = load();
  const thread = Array.from({length: 6}, (_, i) => ({who: i % 2 ? 'you' : 'them', text: `line ${i}`}));
  const html = ctx.TradeTalks.cardMarkup({proposal: {id: 'o1'}, talk: {...buyOpener.talk, thread}}, 0);
  assert.match(html, /<summary>Earlier \(2\)<\/summary>/);
  assert.match(html, /tt-line is-you/);
});

test('a move sends one trade_talk action and redraws the inbox from the answer', async () => {
  const ctx = load({answer: {status: 'over', talk: {thread: [{who: 'them', text: "Understood. We won't ask again for a while."}]},
    offers: {offer_count: 0, offers: []}}});
  await ctx.TradeTalks.send(buyOpener, 'not_available', {all: true, scope: 'league'});
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.calls)), [['trade_talk', {save_name: 's1', proposal_id: 'o1', move: 'not_available', all: true, scope: 'league'}]]);
  assert.equal(ctx.state.data.dashboardOffers.offer_count, 0);
  assert.equal(ctx.state.modal.body, 'inbox:0');
  assert.equal(ctx.rendered, 1);
  assert.deepEqual(ctx.toast, ["NOP: Understood. We won't ask again for a while.", false]);
});

test('the offers inbox draws a talk card for an offer that carries a talk', () => {
  const start = app.indexOf('function offerCard(');
  const body = app.slice(start, app.indexOf('\nfunction ', start + 1));
  const context = {TradeTalks: {cardMarkup: () => 'TALK'}};
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(`${body}; this.offerCard = offerCard;`, context);
  assert.equal(context.offerCard({talk: {kind: 'buy'}}, 0), 'TALK');
});

// TALKS-YOU-CALL: your calls, your own package, the call buttons.
const call = {proposal: {id: 'call-a1', from_team_id: 'team_ait', to_team_id: 'team_usr'}, talk: {
  kind: 'sell', origin: 'call', stage: 'build', partner_id: 'team_ait', partner_abbrev: 'AIT', subject_id: 'a1', chosen: null,
  thread: [{who: 'you', text: 'Would you move Dee Wing?'}, {who: 'them', text: "We'd want a wing for our top six in return. What are you offering?"}],
  moves: ['make_offer', 'ask_about', 'walk_away'], can_counter: true}};

test('a call you made: chip, hear the price, make an offer, hang up', () => {
  const ctx = load();
  const html = ctx.TradeTalks.cardMarkup(call, 0);
  assert.match(html, /trade-talk is-build is-call" data-talk-index="0" data-talk-id="call-a1"/);
  assert.match(html, /<span class="tt-chip is-call">Your call</);
  assert.match(html, /data-talk-move="ask_about" data-talk-player="a1">Hear the price</);
  assert.match(html, /class="tr-button is-primary" data-talk-build>Make an offer</);
  assert.match(html, /data-talk-move="walk_away">Hang up</);
  // Once it has said nothing stands out, no second "Hear the price" (the engine stops offering the move).
  const heard = ctx.TradeTalks.cardMarkup({...call, talk: {...call.talk, chosen: 'a1', moves: ['make_offer', 'walk_away']}}, 0);
  assert.doesNotMatch(heard, /Hear the price/);
});

test('countering inside a talk, and a deal you made waiting for your yes', () => {
  const ctx = load();
  const offerTalk = {...call, talk: {...call.talk, stage: 'offer', chosen: 'a1', moves: ['accept', 'ask_more', 'not_available', 'walk_away', 'make_offer'],
    current: {proposal: {id: 'p', from_team_id: 'team_ait', to_team_id: 'team_usr', from_assets: [{id: 'a1'}], to_assets: [{id: 'u2'}]}}}};
  assert.match(ctx.TradeTalks.cardMarkup(offerTalk, 0), /data-talk-build>Counter</);
  const agreed = {...offerTalk, talk: {...offerTalk.talk, table: 'agreed', final: true, moves: ['accept', 'not_available', 'walk_away', 'make_offer']}};
  const html = ctx.TradeTalks.cardMarkup(agreed, 0);
  assert.match(html, /<span class="tt-chip is-agreed">Deal agreed</);
  assert.match(html, /data-talk-build>Change offer</);
  assert.match(html, /data-talk-move="accept"[^>]*>Accept trade</);
  assert.doesNotMatch(html, /Ask for/);
});

test('call buttons only for computer teams', () => {
  const ctx = load({context: {userTeam: () => 'USR'}});
  assert.match(ctx.TradeTalks.callButton({id: 'a1', name: 'Dee Wing', team: {abbrev: 'AIT'}}), /data-trade-call="a1" data-trade-call-team="AIT"[^>]*>Call AIT</);
  assert.equal(ctx.TradeTalks.callButton({id: 'u1', team: {abbrev: 'USR'}}), '');
  assert.equal(ctx.TradeTalks.callButton({id: 'p1', team: {abbrev: 'AIT'}, is_prospect: true}), '');
  assert.equal(ctx.TradeTalks.callButton({id: 'f1', team: null}), '');
  assert.match(ctx.TradeTalks.teamCallButton('AIT'), /data-trade-call-menu="AIT"[^>]*>Call</);
  assert.equal(ctx.TradeTalks.teamCallButton('USR'), '');
});

test('placing a call sends trade_call; "not available" only shows a note', async () => {
  const ctx = load({answer: {status: 'over', talk: {partner_abbrev: 'AIT', thread: [{who: 'them', text: "Dee Wing is part of what we're building. He's not available."}]}, offers: {offer_count: 0, offers: []}}});
  ctx.CSS = {escape: (v) => v};
  await ctx.TradeTalks.placeCall('a1', 'AIT');
  assert.equal(JSON.stringify(ctx.calls[0]), JSON.stringify(['trade_call', {save_name: 's1', player_id: 'a1', team: 'AIT'}]));
  assert.equal(JSON.stringify(ctx.toast), JSON.stringify(["AIT: Dee Wing is part of what we're building. He's not available.", true]));
});

// TALKS-CALLBACK: talks that carry across days.
test('a call back and a talk it is thinking over carry a chip', () => {
  const ctx = load();
  const called = ctx.TradeTalks.cardMarkup({...call, talk: {...call.talk, stage: 'offer', called_back: '2027-01-28', final: true, moves: ['accept', 'walk_away', 'make_offer']}}, 0);
  assert.match(called, /<span class="tt-chip is-callback">Called back · short\(2027-01-28\)</);
  const thinking = ctx.TradeTalks.cardMarkup({...call, talk: {...call.talk, thinking: true}}, 0);
  assert.match(thinking, /<span class="tt-chip">Thinking it over</);
  const agreed = ctx.TradeTalks.cardMarkup({...call, talk: {...call.talk, stage: 'offer', table: 'agreed', called_back: '2027-01-28', moves: ['accept']}}, 0);
  assert.match(agreed, /Deal agreed/);   // its yes after thinking it over reads as a deal
});

test('updating the offer count also redraws the sidebar to-do list (the "offers waiting" line)', () => {
  const pages = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/card-pages.js'), 'utf8');
  const start = pages.indexOf('updateOfferCount() {');
  assert.ok(start > 0);
  const body = pages.slice(start, pages.indexOf('},', start));
  assert.match(body, /renderProgress\(\)/);
  assert.match(body, /renderNav\(\)/);
});

test("the team page's Call menu lists the team's players from the Trade Room's read (PASS61 review: it never opened)", async () => {
  const handlers = {};
  const appended = [];
  const asked = [];
  const ctx = load({context: {
    document: {
      addEventListener: (type, fn) => { handlers[type] = fn; },
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => ({dataset: {}, style: {}, setAttribute() {}, innerHTML: ''}),
      body: {appendChild: (el) => appended.push(el)},
    },
    window: {innerWidth: 1280},
    CSS: {escape: (v) => v},
    tradeAssetsFor: async (team) => { asked.push(team); return {players: [{id: 'p1', name: 'Trae Young', position: 'PG', age: 36, contract: '$40.0M × 1'}, {id: 'p2', name: 'Gone Guy', _inactive: true}]}; },
    playerHeadshotMarkup: () => '<img alt="">',
  }});
  const button = {dataset: {tradeCallMenu: 'ATL'}, getBoundingClientRect: () => ({bottom: 100, left: 40})};
  handlers.click({target: {closest: (selector) => (selector === '[data-trade-call-menu]' ? button : null)}, preventDefault() {}});
  for (let i = 0; i < 3; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(asked, ['ATL']);
  assert.equal(ctx.toast, undefined, 'no "Could not load the roster."');
  assert.equal(appended.length, 1);
  const html = appended[0].innerHTML;
  assert.match(html, /Call ATL about/);
  assert.match(html, /data-trade-call="p1" data-trade-call-team="ATL"/);
  assert.match(html, /<strong>Trae Young<\/strong><small>PG · 36 · \$40\.0M<\/small>/);
  assert.doesNotMatch(html, /Gone Guy/, 'a player no longer active is left out');
});
