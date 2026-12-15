// Pass 4 (C5, docs/agents/tasks/pass4-1214-T.md): a buyer asking about several of your players. A no about the player
// on the table says it leaves the others in the talk; "End talks" ends all of it, and the talk back at its question
// has a plain way out too. Engine: trade_talks.carry_on (tests/test_trade_talk_targets_pass4.py).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui', 'trade-talks.js'), 'utf8');

function load(answer) {
  const calls = [];
  const context = {
    console, calls,
    state: {currentSave: 's1', data: {}, modal: {kind: 'tradeOffers', offers: []}, home: {save: {pending_counts: {}}}},
    els: {modalRoot: null},
    document: {querySelectorAll: () => []},
    savePayload: () => ({save_name: 's1'}),
    action: async (name, payload) => { calls.push([name, payload]); return answer; },
    escapeHtml: (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    teamLogoSrc: () => '',
    tradeDealTile: (tile) => `<li class="tr-tile" data-id="${tile.id}">${tile.name}</li>`,
    tradeReceipts: () => [],
    incomingOfferPackage: () => '',
    tradeCandidateInsights: () => '',
    tradeOffersModalBody: () => '',
    renderModal: () => {},
    showToast: (text, bad) => { context.toast = [text, !!bad]; },
    shortDate: (d) => d,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source, context);
  return context;
}

const tiles = [{id: 'u1', name: 'Rocco VanDijk'}, {id: 'u2', name: 'Efe Fall II'}, {id: 'u3', name: 'Kasparas Jakučionis'}];
const priced = (others) => ({proposal: {id: 'b1'}, talk: {
  kind: 'buy', origin: 'market', stage: 'offer', partner_abbrev: 'MIL', subject_id: 'u1', chosen: 'u1', options: tiles,
  others, current: {proposal: {id: 'p1'}},
  thread: [{who: 'you', text: 'What would you give for Rocco VanDijk?'}, {who: 'them', text: 'For Rocco VanDijk: Marcel Hampton.'}],
  moves: ['accept', 'ask_more', 'anything_else', 'not_available', 'walk_away', 'not_now', 'make_offer']}});

test('a price for one of several: its no says the others stay, and End talks ends all of it', () => {
  const html = load().TradeTalks.cardMarkup(priced(['Efe Fall II', 'Kasparas Jakučionis']), 0);
  assert.match(html, /data-talk-move="walk_away" title="[^"]*They'll ask about Efe Fall II or Kasparas Jakučionis instead\."[^>]*>Offer too low</);
  assert.match(html, /data-talk-move="not_now" title="[^"]*They'll ask about Efe Fall II or Kasparas Jakučionis instead\."[^>]*>Not right now</);
  assert.match(html, /data-talk-move="walk_away" data-talk-all title="End these talks, about all of them\."[^>]*>End talks</);
  assert.match(html, />Untouchable<.*>Not right now<.*>Offer too low<.*>End talks</);
});

test('a price for the only player it asked about: as before, no End talks', () => {
  const html = load().TradeTalks.cardMarkup(priced([]), 0);
  assert.match(html, />Offer too low</);
  assert.doesNotMatch(html, /End talks|instead\./);
});

test('back at its question after one was ruled out: ask about the others, or end the talk', async () => {
  const opener = {proposal: {id: 'b1'}, talk: {
    kind: 'buy', origin: 'market', stage: 'opener', partner_abbrev: 'MIL', subject_id: 'u1', options: tiles.slice(1),
    thread: [{who: 'you', text: "That's not enough for him."},
             {who: 'them', text: "Understood. We'll call if we can do better on Rocco VanDijk. Would you move Efe Fall II or Kasparas Jakučionis?"}],
    moves: ['ask_about', 'not_available', 'best_offer', 'not_now', 'walk_away']}};
  const ctx = load({status: 'over', talk: {...opener.talk, stage: 'over', outcome: 'walked_away'}, offers: {offers: []}});
  const html = ctx.TradeTalks.cardMarkup(opener, 0);
  assert.match(html, /data-talk-player="u2"[^>]*>Ask about Fall II</);
  assert.match(html, /data-talk-player="u3"[^>]*>Ask about Jakučionis</);
  assert.match(html, /data-talk-move="walk_away" title="End these talks\. Nothing is remembered\."[^>]*>End talks</);
  assert.doesNotMatch(html, /data-talk-all title="End these talks, about/);
  assert.doesNotMatch(html, /Offer too low/);
  // A fresh opener has no End talks (its three remembered no's).
  const fresh = load().TradeTalks.cardMarkup({proposal: {id: 'b2'}, talk: {...opener.talk, moves: ['ask_about', 'not_available', 'best_offer', 'not_now']}}, 0);
  assert.doesNotMatch(fresh, /End talks/);
  await ctx.TradeTalks.send(opener, 'walk_away', {all: undefined});
  assert.equal(ctx.calls[0][1].move, 'walk_away');
});
