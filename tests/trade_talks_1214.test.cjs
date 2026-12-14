// PASS3-1214 (docs/agents/tasks/pass3-1214-T3.md): a talk with no price waits for your offer, a talk the other side
// ended stays in the open inbox until you close it, and a move that changed your standing says so under its answer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui', 'trade-talks.js'), 'utf8');

function load(answer) {
  const calls = [];
  const context = {
    console,
    calls,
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
    tradeOffersModalBody: (offers) => offers.map((o) => `${o.proposal?.id}:${o.talk?.stage}`).join(','),
    renderModal: () => { context.rendered = (context.rendered || 0) + 1; },
    showToast: (text, bad) => { context.toast = [text, !!bad]; },
    shortDate: (d) => `short(${d})`,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source, context);
  return context;
}

const shopping = {proposal: {id: 's1'}, talk: {
  kind: 'sell', origin: 'shopping', stage: 'build', partner_abbrev: 'DEN', subject_id: 'a1', chosen: 'a1', options: [{id: 'a1', name: 'Will Richard'}],
  thread: [{who: 'you', text: 'What would it take?'},
           {who: 'them', text: 'Nothing on your roster jumps out at us for Will Richard. Make us an offer.'}],
  moves: ['make_offer', 'not_available', 'walk_away']}};

const buying = {proposal: {id: 'b1'}, talk: {
  kind: 'buy', origin: 'market', stage: 'build', partner_abbrev: 'NOP', subject_id: 'u1', chosen: 'u3',
  options: [{id: 'u2', name: 'Tyus Jones'}],
  thread: [{who: 'them', text: "We can't find a package for Cy Guard that works for us. Tell us what you'd want for him. Or would you move Tyus Jones?"}],
  moves: ['make_offer', 'ask_about', 'not_available', 'not_now', 'walk_away']}};

test('a shopped player with no price: Make an offer first, then plain ways out (no "price too high" with no price)', () => {
  const html = load().TradeTalks.cardMarkup(shopping, 0);
  assert.match(html, /class="incoming-offer trade-talk is-build"/);
  assert.match(html, /Make us an offer\./);
  assert.match(html, /data-id="a1"/);                                         // his tile stays with the talk
  assert.match(html, /class="tr-button is-primary" data-talk-build>Make an offer</);
  assert.match(html, /data-talk-move="not_available"[^>]*>Not interested</);
  assert.match(html, /data-talk-move="walk_away"[^>]*>End talks</);
  assert.doesNotMatch(html, /Price too high|Hang up|Hear the price/);
});

test('buying with no package: the other player it named can still be asked about, and its ways out stay', () => {
  const html = load().TradeTalks.cardMarkup(buying, 0);
  assert.match(html, /data-id="u2"/);                                         // the tile of the other player
  assert.match(html, /data-talk-move="ask_about" data-talk-player="u2"[^>]*>Ask about Jones</);
  assert.match(html, /data-talk-build>Make an offer</);
  assert.match(html, />Untouchable<.*>Not right now<.*data-talk-move="walk_away"[^>]*>End talks</);
  assert.doesNotMatch(html, /Offer too low/);
});

test('a standing note sits under the answer it came with; none when there is none', () => {
  const ctx = load();
  const talk = {...shopping.talk, stage: 'offer', moves: ['accept'], current: {proposal: {id: 'p'}},
    thread: [{who: 'you', text: 'Can you do better?'},
             {who: 'them', text: "That's our best offer.", note: "That cost you with DEN's GM: you pressed after his final offer."}]};
  const html = ctx.TradeTalks.cardMarkup({proposal: {id: 's1'}, talk}, 0);
  assert.match(html, /<p class="tt-bubble">That's our best offer\.<\/p><\/div><p class="tt-note">That cost you with DEN's GM/);
  assert.doesNotMatch(ctx.TradeTalks.cardMarkup(shopping, 0), /tt-note/);
});

test('a talk the team ended stays in the open inbox, closed, until you close it', async () => {
  const ended = {status: 'over', talk: {outcome: 'they_walked', thread: [
    {who: 'you', text: 'Can you do better?'},
    {who: 'them', text: "We've told you that's our best. DEN is moving on.", note: "That cost you with DEN's GM: he ended the talks over it."}]},
    offers: {offer_count: 1, offers: [{proposal: {id: 'x2'}, talk: {stage: 'opener'}}]}};
  const ctx = load(ended);
  ctx.state.modal.offers = [shopping, {proposal: {id: 'x2'}, talk: {stage: 'opener'}}];
  await ctx.TradeTalks.send(shopping, 'ask_more');
  assert.equal(ctx.toast, undefined);                                  // read in the card, not a toast
  assert.equal(ctx.state.modal.body, 's1:over,x2:opener');             // in its old place
  assert.equal(ctx.state.data.dashboardOffers.offer_count, 1);          // the count is the real one
  const card = ctx.state.modal.offers[0];
  const html = ctx.TradeTalks.cardMarkup(card, 0);
  assert.match(html, /class="incoming-offer trade-talk is-ended"/);       // not "is-over": that class is red in pop-ups
  assert.match(html, /Talks over/);
  assert.match(html, /DEN is moving on\./);
  assert.match(html, /tt-note">That cost you with DEN's GM: he ended the talks over it\./);
  assert.match(html, /data-talk-dismiss>Close</);
  assert.doesNotMatch(html, /data-talk-move=/);
  // A new window starts clean.
  ctx.state.modal = {kind: 'tradeOffers', offers: []};
  ctx.TradeTalks.showInbox(ended.offers);
  assert.equal(ctx.state.modal.body, 'x2:opener');
});

test('talks you end yourself still leave at once, with their words and any note in the toast', async () => {
  const mine = {status: 'over', talk: {outcome: 'walked_away', thread: [
    {who: 'you', text: "We'll pass."},
    {who: 'them', text: 'Understood. Call us if that changes.', note: "That cost you with DEN's GM: you walked away after making him work."}]},
    offers: {offer_count: 0, offers: []}};
  const ctx = load(mine);
  ctx.state.modal.offers = [shopping];
  await ctx.TradeTalks.send(shopping, 'walk_away');
  assert.equal(ctx.state.modal.body, '');
  assert.deepEqual(ctx.toast, ["DEN: Understood. Call us if that changes. That cost you with DEN's GM: you walked away after making him work.", false]);
});

test('a trade made says how it left that GM', async () => {
  const ctx = load({status: 'applied', standing_note: "DEN's GM feels he got the worse of it (D for his side).", offers: {offer_count: 0, offers: []}});
  await ctx.TradeTalks.send({proposal: {id: 's1'}, talk: {...shopping.talk, stage: 'offer'}}, 'accept');
  assert.deepEqual(ctx.toast, ["Trade completed. DEN's GM feels he got the worse of it (D for his side).", false]);
});

test('Make an offer opens the builder as your first offer when no price is on the table', async () => {
  const ctx = load();
  let opened = null;
  ctx.openTradeRoomModal = async (view, options) => { opened = options; ctx.state.modal = {kind: 'other'}; };
  await ctx.TradeTalks.openInBuilder(shopping);
  assert.equal(opened.targetTeam, 'DEN');
  assert.deepEqual(JSON.parse(JSON.stringify(opened.talkCounter)), {proposalId: 's1', partner: 'DEN', subject: 'a1', subjectSide: 'to', opening: true});
  await ctx.TradeTalks.openInBuilder({proposal: {id: 's1'}, talk: {...shopping.talk, stage: 'offer', current: {proposal: {from_team_id: 'den', to_team_id: 'was', from_assets: [{id: 'a1', kind: 'player'}], to_assets: []}}}});
  assert.equal(opened.talkCounter.opening, false);
});
