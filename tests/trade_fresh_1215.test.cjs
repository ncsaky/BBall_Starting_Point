// PASS61-STALE (docs/agents/tasks/pass61-1215-stale.md): trade screens that keep up with the league. Every answer
// carries the league's change counter; when a newer one arrives the page asks what moved since and puts it to each open
// trade screen whose pieces moved, in a few plain words (gui/trade-fresh.js). Screens nothing touched stay as they are.
// Late answers (computed before a move that touched their pieces) are never drawn as current.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const app = require('./app_source.cjs')();
const esc = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (value) => JSON.parse(JSON.stringify(value));
const tick = () => new Promise((resolve) => setImmediate(resolve));

function extract(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} not found`);
  const next = source.indexOf('\nfunction ', start + 1);
  const asyncNext = source.indexOf('\nasync function ', start + 1);
  const end = [next, asyncNext].filter((at) => at > 0).sort((a, b) => a - b)[0] ?? source.length;
  return source.slice(source.lastIndexOf('\n', start) + 1, end);
}

// The changes the server's "league_changes" read returns, as league_changes.changes_since words them.
const FALL = {seq: 6, kind: 'player', id: 'efe', name: 'Efe Fall II', from: 'WAS', to: 'TOR', teams: ['WAS', 'TOR'], why: 'trade', words: 'Efe Fall II was traded to TOR'};
const PICK = {seq: 6, kind: 'pick', id: 'k37', name: '2037 R1 IND', from: 'WAS', to: 'DEN', teams: ['WAS', 'DEN'], why: 'trade', words: '2037 R1 IND went to DEN in a trade'};
const OKONGWU = {seq: 6, kind: 'player', id: 'okongwu', name: 'Onyeka Okongwu', from: 'ATL', to: 'DEN', teams: ['ATL', 'DEN'], why: 'trade', words: 'Onyeka Okongwu was traded to DEN'};
const FAR = {seq: 6, kind: 'player', id: 'far', name: 'Somebody Else', from: 'MIA', to: 'BOS', teams: ['MIA', 'BOS'], why: 'trade', words: 'Somebody Else was traded to BOS'};

// The module in a page with the Trade Room's Builder (WAS and ATL), fake timers and a fake game.
function page({changes = [FALL], seq = 6, answers = {}} = {}) {
  const calls = [];
  const timers = [];
  const ctx = {
    console, calls, timers,
    state: {currentSave: 's1', tradePartner: 'ATL', tradeAdditionalTeams: [], tradeExtraSelections: {}, tradeTab: 'builder',
      tradeView: 'deal', modal: {kind: 'tradeRoom'}, selectedFrom: [], selectedTo: [], data: {}, clipboardPlayerCards: []},
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: (id) => { if (id) timers[id - 1] = null; },
    savePayload: () => ({save_name: 's1'}),
    action: async (name, payload) => {
      calls.push([name, plain(payload)]);
      if (name === 'league_changes') return {seq, reset: false, changes: changes.filter((change) => change.seq > Number(payload.since))};
      const answer = answers[name];
      return typeof answer === 'function' ? answer(payload) : answer;
    },
    escapeHtml: esc, escapeAttr: esc, userTeam: () => 'WAS',
    teamLabel: (team) => String(team || '').replace('team_', '').toUpperCase(),
    renderTradeRoom: () => { ctx.rendered = (ctx.rendered || 0) + 1; },
    loadTradeRoomAssets: async () => { ctx.reloaded = (ctx.reloaded || 0) + 1; return true; },
    evaluateBuiltTrade: async () => { ctx.checked = (ctx.checked || 0) + 1; },
    tradePickRuleErrors: () => [],
    showToast: (text, bad) => { ctx.toast = [text, Boolean(bad)]; },
  };
  ctx.tradeWorkspaceParticipants = () => [
    {team: 'WAS', side: 'from', selected: ctx.state.selectedFrom},
    {team: ctx.state.tradePartner, side: 'to', selected: ctx.state.selectedTo},
  ];
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('trade-fresh.js'), ctx);
  // Runs the timers (and whatever they start) until nothing is left.
  ctx.flush = async () => {
    for (let round = 0; round < 30; round++) {
      await tick();
      const due = timers.splice(0).filter(Boolean);
      if (!due.length) { await tick(); if (!timers.filter(Boolean).length) return; continue; }
      for (const fn of due) fn();
      await tick();
    }
  };
  return ctx;
}

// The line over the deal as drawn: what moved, then what became of the read.
const TAILS = {again: 'This deal was checked again.', rest: 'The rest of the deal was checked again.', check: 'Check again for a fresh read.'};
const said = (ctx) => [ctx.state.tradeGone.note, TAILS[ctx.state.tradeGone.tail] || ''].filter(Boolean).join(' ');

const deal = (ctx) => {
  ctx.state.selectedFrom = [{kind: 'player', id: 'efe', name: 'Efe Fall II'}, {kind: 'pick', id: 'k37', label: '2037 R1 IND (owned by WAS)'}];
  ctx.state.selectedTo = [{kind: 'player', id: 'deni', name: 'Deni Avdija'}];
};

test('every answer keeps the counter it was computed at, and a newer counter asks what moved since the last one', async () => {
  const ctx = page();
  const first = {home: true};
  ctx.TradeFresh.saw(5, 'home', first);
  assert.equal(first.league_seq, 5);
  assert.equal(ctx.TradeFresh.known, 5);
  ctx.TradeFresh.saw(5, 'team_page', {});
  await ctx.flush();
  assert.equal(ctx.calls.length, 0, 'nothing moved: nothing is asked');
  ctx.TradeFresh.saw(6, 'respond_user_trade_offer', {status: 'applied'});
  await ctx.flush();
  assert.deepEqual(ctx.calls.filter(([name]) => name === 'league_changes').map(([, payload]) => payload.since), [5]);
  assert.equal(ctx.TradeFresh._state.fetched, 6);
});

test('a piece a trade took leaves the deal struck through with what happened, the read is checked again, and the line says why', async () => {
  const ctx = page({changes: [PICK]});
  deal(ctx);
  ctx.state.tradeCandidate = {league_seq: 5, legality: {status: 'legal'}};
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'respond_user_trade_offer', {});
  await ctx.flush();
  assert.deepEqual(ctx.state.selectedFrom.map((asset) => asset.id), ['efe'], 'the pick is out of the deal');
  assert.equal(ctx.state.tradeCandidate, null, 'the read from before the move is not shown');
  assert.equal(ctx.checked, 1, 'the deal is checked again (privately)');
  assert.equal(said(ctx), '2037 R1 IND went to DEN in a trade: it is out of this deal. The rest of the deal was checked again.');
  const tiles = ctx.TradeFresh.goneTiles('WAS');
  assert.match(tiles, /tp-gone-tile/);
  assert.match(tiles, /<s class="tp-gone-name">2037 R1 IND<\/s>/, 'its name without the owner it had');
  assert.match(tiles, /<span class="tp-gone-words">Traded to DEN<\/span>/, 'a few words on the tile');
  assert.match(tiles, /title="2037 R1 IND went to DEN in a trade\."/, 'the sentence on hover');
  assert.equal(ctx.TradeFresh.goneTiles('ATL'), '');
  assert.ok(ctx.reloaded >= 1, "WAS's list is read again");
});

test('the line over the deal sits under the steps bar on The deal, closes, and is not drawn with a conversation open', async () => {
  const ctx = page({changes: [FALL]});
  deal(ctx);
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'trade_talk', {});
  await ctx.flush();
  assert.equal(said(ctx), 'Efe Fall II was traded to TOR: he is out of this deal.');
  const inserted = [];
  let dismiss = null;
  const body = {
    querySelector: (selector) => {
      if (selector === '.tr-steps') return {insertAdjacentHTML: (where, html) => inserted.push(html)};
      if (selector === '[data-tf-dismiss]') return {addEventListener: (type, fn) => { dismiss = fn; }};
      return null;
    },
  };
  ctx.TradeFresh.afterBuilder(body, {view: 'deal'});
  assert.equal(inserted.length, 1);
  assert.match(inserted[0], /class="tp-restored tf-note"/);
  assert.match(inserted[0], /Efe Fall II was traded to TOR: he is out of this deal\./);
  dismiss();
  assert.equal(ctx.state.tradeGone, null);
  ctx.TradeFresh.afterBuilder(body, {view: 'deal'});
  assert.equal(inserted.length, 1, 'closed: gone');
  // With a conversation open, the talk's own column says it.
  ctx.state.tradeGone = {save: 's1', items: [], note: 'x', teams: 'WAS|ATL'};
  ctx.TradeOffer = {active: () => ({id: 'p1'})};
  ctx.TradeFresh.afterBuilder(body, {view: 'deal'});
  assert.equal(inserted.length, 1);
});

test('a deal nothing touched stays exactly as it was', async () => {
  const ctx = page({changes: [FAR]});
  deal(ctx);
  const read = {league_seq: 5};
  ctx.state.tradeCandidate = read;
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'home', {});
  await ctx.flush();
  assert.equal(ctx.state.selectedFrom.length, 2);
  assert.equal(ctx.state.tradeCandidate, read);
  assert.equal(ctx.rendered, undefined);
  assert.equal(ctx.checked, undefined);
  assert.equal(ctx.state.tradeGone, undefined);
});

test("a move by the other team checks an older read again, from that team's side; a read made after it stands", async () => {
  const ctx = page({changes: [OKONGWU]});
  deal(ctx);
  ctx.state.tradeCandidate = {league_seq: 5};
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'home', {});
  await ctx.flush();
  assert.equal(ctx.state.tradeCandidate, null);
  assert.equal(ctx.checked, 1);
  assert.equal(said(ctx), 'ATL traded Onyeka Okongwu to DEN. This deal was checked again.');
  assert.equal(ctx.state.selectedFrom.length + ctx.state.selectedTo.length, 3, 'no piece of the deal moved');

  const later = page({changes: [OKONGWU]});
  deal(later);
  const read = {league_seq: 6};
  later.state.tradeCandidate = read;
  later.TradeFresh.saw(5, 'home', {});
  later.TradeFresh.saw(6, 'evaluate_trade', read);
  await later.flush();
  assert.equal(later.state.tradeCandidate, read, 'checked after the move: it stands');
  assert.equal(later.checked, undefined);
});

test("a team's moves in one line, led by a player's, from the team's side", () => {
  const ctx = page();
  const {moveWords} = ctx.TradeFresh._words;
  const pick = {seq: 6, kind: 'pick', id: 'k', name: '2038 R2 POR', from: 'POR', to: 'IND', teams: ['POR', 'IND'], why: 'trade', words: '2038 R2 POR went to IND in a trade'};
  const boswell = {seq: 6, kind: 'player', id: 'b', name: 'Kylan Boswell', from: 'POR', to: 'IND', teams: ['POR', 'IND'], why: 'trade', words: 'Kylan Boswell was traded to IND'};
  assert.equal(moveWords([boswell, pick]), 'POR traded Kylan Boswell to IND (and 1 more move).');
  assert.equal(moveWords([pick]), '2038 R2 POR went to IND in a trade.');
  assert.equal(moveWords([pick, boswell, pick]), 'POR traded Kylan Boswell to IND (and 2 more moves).');
});

test('the conversation open in the Trade Room ends with the reason when a piece of its deal moved; an untouched one is not read again', async () => {
  const talk = {table_deal: {from_team_id: 'team_was', to_team_id: 'team_atl', from_assets: [{kind: 'player', id: 'efe'}], to_assets: [{kind: 'player', id: 'deni'}]}};
  const ctx = page({changes: [FALL], answers: {user_trade_offers: {offers: [{id: 'p2', proposal: {id: 'p2'}}]}}});
  const refreshed = [];
  ctx.TradeOffer = {refresh: async (result) => { refreshed.push(plain(result)); }, active: () => null};
  ctx.state.tradeNego = {id: 'p1', save: 's1', partner: 'ATL', talk};
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'apply_trade_candidate', {});
  await ctx.flush();
  assert.equal(refreshed.length, 1);
  assert.equal(refreshed[0].status, 'unavailable');
  assert.equal(refreshed[0].reason, 'This talk has ended. Efe Fall II was traded to TOR.');

  const other = page({changes: [OKONGWU]});
  const again = [];
  other.TradeOffer = {refresh: async (result) => { again.push(result); }, active: () => null};
  other.state.tradeNego = {id: 'p1', save: 's1', partner: 'ATL', talk};
  other.TradeFresh.saw(5, 'home', {});
  other.TradeFresh.saw(6, 'home', {});
  await other.flush();
  assert.equal(again.length, 0, 'none of its pieces moved: it stays as it is');
  assert.equal(other.calls.filter(([name]) => name === 'user_trade_offers').length, 0);
});

test('in the open offers list a talk the move ended stays in place, closed, with the reason; the others are untouched', async () => {
  const touched = {id: 'p1', proposal: {id: 'p1', from_team_id: 'team_atl', to_team_id: 'team_was', from_assets: [{kind: 'player', id: 'deni'}], to_assets: [{kind: 'player', id: 'efe'}]}, talk: {thread: []}};
  const untouched = {id: 'p2', proposal: {id: 'p2', from_team_id: 'team_mia', to_team_id: 'team_was', from_assets: [{kind: 'player', id: 'x'}], to_assets: [{kind: 'player', id: 'y'}]}, talk: {thread: []}};
  const remaining = {offer_count: 1, offers: [untouched]};
  const ctx = page({changes: [FALL], answers: {user_trade_offers: remaining}});
  const closed = [], shown = [];
  ctx.TradeTalks = {closeInPlace: (offer, reason) => closed.push([offer.id, reason]), showInbox: (list) => shown.push(list)};
  ctx.state.modal = {kind: 'tradeOffers', offers: [touched, untouched]};
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'home', {});
  await ctx.flush();
  assert.deepEqual(closed, [['p1', 'This talk has ended. Efe Fall II was traded to TOR.']]);
  assert.equal(shown.length, 1);
  assert.equal(shown[0], remaining);
});

test("Finder results: one with a piece that moved is marked gone (buttons off), one whose other team moved is marked, others and later ones are left", async () => {
  const proposal = (to, toAssets) => ({proposal: {from_team_id: 'team_was', to_team_id: to, from_assets: [{kind: 'player', id: 'z'}], to_assets: toAssets}});
  const gone = {...proposal('team_tor', [{kind: 'player', id: 'efe2'}]), league_seq: 5};
  gone.proposal.from_assets = [{kind: 'player', id: 'efe'}];
  const changed = {...proposal('team_atl', [{kind: 'player', id: 'deni'}]), league_seq: 5};
  const left = {...proposal('team_mia', [{kind: 'player', id: 'm'}]), league_seq: 5};
  const later = {...proposal('team_atl', [{kind: 'player', id: 'deni'}]), league_seq: 6};
  const ctx = page({changes: [FALL, {...OKONGWU, seq: 6}]});
  ctx.state.tradeTab = 'finder';
  ctx.state.tradeResults = [gone, changed, left, later];
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'home', {});
  await ctx.flush();
  assert.equal(gone.fresh_gone, 'Efe Fall II was traded to TOR: he is out of this deal.');
  assert.equal(ctx.TradeFresh.cardGone(gone), true);
  assert.match(ctx.TradeFresh.cardNote(gone), /tf-card-note is-gone/);
  assert.equal(changed.fresh_changed, true);
  assert.match(ctx.TradeFresh.cardNote(changed), /ATL traded Onyeka Okongwu to DEN\. Opening it checks it again\./);
  assert.equal(ctx.TradeFresh.cardGone(changed), false);
  assert.equal(ctx.TradeFresh.cardNote(left), '');
  assert.equal(ctx.TradeFresh.cardNote(later), '', 'found after the move: it stands');
  assert.ok(ctx.rendered >= 1);
});

test('a found deal a move touched opens in the builder without its old yes, and is checked there', async () => {
  const ctx = page();
  deal(ctx);
  const candidate = {fresh_changed: true, fresh_changed_words: 'ATL traded Onyeka Okongwu to DEN.'};
  assert.equal(ctx.TradeFresh.opened(candidate), null);
  await ctx.flush();
  assert.equal(ctx.checked, 1);
  assert.equal(said(ctx), 'ATL traded Onyeka Okongwu to DEN. This deal was checked again.');
  const fine = {proposal: {}};
  assert.equal(ctx.TradeFresh.opened(fine), fine);
});

test('a Finder list that arrives late is marked with the moves since it was computed', async () => {
  const ctx = page({changes: [FALL]});
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'home', {});
  await ctx.flush();
  const list = [{proposal: {from_team_id: 'team_was', to_team_id: 'team_tor', from_assets: [{kind: 'player', id: 'efe'}], to_assets: []}}];
  const marked = await ctx.TradeFresh.markResults(list, 5);
  assert.equal(marked, true);
  assert.equal(list[0].league_seq, 5);
  assert.match(list[0].fresh_gone, /Efe Fall II was traded to TOR/);
});

test("a late Check is not taken as the deal's read: the deal is checked again and the line says why", async () => {
  const ctx = page({changes: [PICK]});
  deal(ctx);
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'home', {});
  await ctx.flush();
  ctx.checked = 0;
  const late = {league_seq: 5};
  const pieces = [{asset: {kind: 'pick', id: 'k37', label: '2037 R1 IND'}, team: 'WAS'}];
  assert.equal(await ctx.TradeFresh.current(late, pieces, ['WAS', 'ATL']), false);
  await ctx.flush();
  assert.equal(ctx.checked, 1);
  assert.match(said(ctx), /^2037 R1 IND went to DEN in a trade: it is out of this deal\./);
  assert.equal(await ctx.TradeFresh.current({league_seq: 6}), true, 'computed after the move: it stands');
  assert.equal(await ctx.TradeFresh.current({}), true, 'no counter (a multiplayer answer): drawn as before');
});

test('an answer that arrives behind the newest counter has the moves since it put to the screens once drawn', async () => {
  const talk = {table_deal: {from_team_id: 'team_was', to_team_id: 'team_atl', from_assets: [{kind: 'player', id: 'efe'}], to_assets: []}};
  const ctx = page({changes: [FALL], answers: {user_trade_offers: {offers: []}}});
  const refreshed = [];
  ctx.TradeOffer = {refresh: async (result) => { refreshed.push(plain(result)); }, active: () => null};
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'home', {});
  await ctx.flush();
  assert.equal(refreshed.length, 0, 'no talk open yet');
  // A talk move computed before the trade comes back now and draws the talk with Efe in it.
  ctx.TradeFresh.asking(1, 'home');
  assert.equal(ctx.TradeFresh._state.asking, 0, "Home's own refreshes are not waited for");
  ctx.TradeFresh.asking(1, 'trade_talk');
  ctx.TradeFresh.saw(5, 'trade_talk', {status: 'open'});
  ctx.state.tradeNego = {id: 'p1', save: 's1', partner: 'ATL', talk};
  await ctx.flush();
  assert.equal(refreshed.length, 0, 'waits while the page is still drawing it');
  ctx.TradeFresh.asking(-1, 'trade_talk');
  await ctx.flush();
  assert.equal(refreshed.length, 1);
  assert.equal(refreshed[0].reason, 'This talk has ended. Efe Fall II was traded to TOR.');
});

test('a talk answer computed before a move that took a piece of its deal is drawn as ended, and its offers list leaves out the talks the move ended', async () => {
  const ctx = page({changes: [PICK]});
  deal(ctx);
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'trade_talk', {});
  await ctx.flush();
  const atl = {id: 'p9', proposal: {id: 'p9', from_team_id: 'team_atl', to_team_id: 'team_was', from_assets: [{kind: 'player', id: 'deni'}], to_assets: [{kind: 'pick', id: 'k37'}]}, talk: {thread: []}};
  const mia = {id: 'p2', proposal: {id: 'p2', from_team_id: 'team_mia', to_team_id: 'team_was', from_assets: [{kind: 'player', id: 'x'}], to_assets: [{kind: 'player', id: 'y'}]}, talk: {thread: []}};
  const made = {status: 'open', proposal_id: 'p9', talk: {thread: [{who: 'them', text: "That doesn't work for us."}],
    last_package: {from_team_id: 'team_was', to_team_id: 'team_atl', from_assets: [{kind: 'pick', id: 'k37'}], to_assets: [{kind: 'player', id: 'deni'}]}},
    offers: {offer_count: 2, offers: [atl, mia]}};
  ctx.TradeFresh.saw(5, 'make_trade_offer', made);
  assert.equal(made.status, 'over');
  assert.equal(made.talk.closed, true);
  assert.deepEqual(plain(made.talk.thread.map((line) => line.text)), ["That doesn't work for us.", 'This talk has ended. 2037 R1 IND went to DEN in a trade.']);
  assert.deepEqual(plain(made.offers.offers.map((offer) => offer.id)), ['p2'], 'the talk the move ended is left out of the list');
  assert.equal(made.offers.offer_count, 1);

  const moved = {status: 'open', talk: {thread: [], table_deal: atl.proposal}, offers: {offers: [mia]}};
  ctx.TradeFresh.saw(5, 'trade_talk', moved);
  assert.equal(moved.status, 'unavailable');
  assert.equal(moved.reason, 'This talk has ended. 2037 R1 IND went to DEN in a trade.');

  const list = {offers: [atl, mia], offer_count: 2};
  ctx.TradeFresh.saw(5, 'user_trade_offers', list);
  assert.deepEqual(plain(list.offers.map((offer) => offer.id)), ['p2']);

  const untouched = {status: 'open', talk: {thread: [], table_deal: mia.proposal}, offers: {offers: [mia]}};
  ctx.TradeFresh.saw(5, 'trade_talk', untouched);
  assert.equal(untouched.status, 'open', 'nothing in it moved: drawn as it is');
  assert.equal(untouched.talk.closed, undefined);
  const now = {status: 'open', talk: {thread: [], table_deal: atl.proposal}};
  ctx.TradeFresh.saw(6, 'trade_talk', now);
  assert.equal(now.status, 'open', 'computed after the move: current');
});

test('the screens wait for a sim to end before asking', async () => {
  const ctx = page();
  ctx.state.simulationRunning = true;
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'advance_save', {});
  await ctx.flush();
  // flush gives up after its rounds while the sim keeps rescheduling; nothing was asked.
  assert.equal(ctx.calls.length, 0);
  ctx.state.simulationRunning = false;
  await ctx.flush();
  assert.equal(ctx.calls.filter(([name]) => name === 'league_changes').length, 1);
});

test('a league that went back (a restore) reads every open trade screen again', async () => {
  const ctx = page();
  ctx.action = async (name, payload) => {
    ctx.calls.push([name, plain(payload)]);
    return name === 'league_changes' ? {seq: 2, reset: true, changes: []} : {offers: []};
  };
  deal(ctx);
  ctx.state.tradeCandidate = {league_seq: 5};
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(7, 'home', {});
  await ctx.flush();
  assert.equal(ctx.state.tradeCandidate, null);
  assert.ok(ctx.reloaded >= 1 && ctx.rendered >= 1);
  assert.equal(ctx.TradeFresh.known, 2);
});

test('a Check still on its way when a move takes a piece of the deal is asked again once the deal is redrawn', async () => {
  const ctx = page({changes: [PICK]});
  deal(ctx);
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.asking(1, 'evaluate_trade');
  ctx.TradeFresh.saw(6, 'trade_talk', {});
  await ctx.flush();
  assert.deepEqual(ctx.state.selectedFrom.map((asset) => asset.id), ['efe']);
  assert.equal(ctx.checked, 1, 'checked again on what is left');
  assert.equal(said(ctx), '2037 R1 IND went to DEN in a trade: it is out of this deal. The rest of the deal was checked again.');
});

test('a read cleared while the Trade Room was out of sight is checked again when it shows', async () => {
  const ctx = page({changes: [PICK]});
  deal(ctx);
  ctx.state.modal = {kind: 'tradeOffers'};
  ctx.state.tradeCandidate = {league_seq: 5};
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'trade_talk', {});
  await ctx.flush();
  assert.equal(ctx.state.tradeCandidate, null);
  assert.equal(ctx.checked, undefined, 'not checked behind the offers list');
  assert.equal(said(ctx), '2037 R1 IND went to DEN in a trade: it is out of this deal. Check again for a fresh read.');
  assert.equal(ctx.state.tradeAssetsStale, true);
  ctx.state.modal = {kind: 'tradeRoom'};
  await ctx.TradeFresh.reopened();
  await ctx.flush();
  assert.equal(ctx.checked, 1);
  assert.equal(ctx.reloaded, 1, "the teams' lists are read again");
  assert.equal(said(ctx), '2037 R1 IND went to DEN in a trade: it is out of this deal. The rest of the deal was checked again.');
});

test('a selected piece missing from its list is said when a known move took it, and not when the partner changed', async () => {
  const ctx = page({changes: [FALL]});
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'home', {});
  await ctx.flush();
  ctx.state.selectedFrom = [];
  ctx.state.tradeCandidate = {league_seq: 5};
  ctx.TradeFresh.dropped('WAS', {kind: 'player', id: 'efe', name: 'Efe Fall II'});
  assert.equal(said(ctx), 'Efe Fall II was traded to TOR: he is out of this deal. Check again for a fresh read.');
  assert.equal(ctx.state.tradeCandidate, null);
  ctx.state.tradeGone = null;
  ctx.TradeFresh.dropped('ATL', {kind: 'player', id: 'deni', name: 'Deni Avdija'});
  assert.equal(ctx.state.tradeGone, null, 'no move took him: nothing is said');
});

test('the open offers list keeps a talk a move ended in place, closed, with the reason as its last line', () => {
  const ctx = {console, state: {modal: {kind: 'tradeOffers', offers: []}, data: {}}, escapeHtml: esc, escapeAttr: esc,
    document: {addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null}};
  ctx.globalThis = ctx;
  ctx.els = {modalRoot: null};
  ctx.tradeOffersModalBody = (offers) => offers.map((offer) => offer.talk?.closed ? `closed:${offer.id}:${offer.talk.thread.at(-1)?.text}` : `open:${offer.id}`).join('|');
  ctx.renderModal = () => {};
  vm.createContext(ctx);
  vm.runInContext(read('trade-talks.js'), ctx);
  const a = {id: 'p1', proposal: {id: 'p1'}, talk: {thread: [{who: 'them', text: 'Deal?'}]}};
  const b = {id: 'p2', proposal: {id: 'p2'}, talk: {thread: []}};
  ctx.state.modal.offers = [a, b];
  assert.equal(ctx.TradeTalks.closeInPlace(a, 'This talk has ended. Efe Fall II was traded to TOR.'), true);
  ctx.TradeTalks.showInbox({offer_count: 1, offers: [b]});
  assert.equal(ctx.state.modal.body, 'closed:p1:This talk has ended. Efe Fall II was traded to TOR.|open:p2');
});

test('accepting a talk in the offers list: the list as it is now goes up before Home refreshes, the talks it closed stay in place, closed, with why', async () => {
  const order = [];
  const ctx = {console, state: {currentSave: 's1', modal: {kind: 'tradeOffers', offers: []}, data: {}}, escapeHtml: esc, escapeAttr: esc,
    document: {addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null},
    savePayload: () => ({}), showToast: (text) => { ctx.toast = text; },
    refreshHome: async () => { order.push(['home', ctx.state.modal.body]); }};
  ctx.globalThis = ctx;
  ctx.els = {modalRoot: null};
  ctx.tradeOffersModalBody = (offers) => offers.map((offer) => offer.talk?.closed ? `closed:${offer.id}:${offer.talk.thread.at(-1)?.text}` : `open:${offer.id}`).join('|');
  ctx.renderModal = () => {};
  const den = {id: 'p1', proposal: {id: 'p1'}, talk: {partner_abbrev: 'DEN', thread: []}};
  const atl = {id: 'p2', proposal: {id: 'p2'}, talk: {partner_abbrev: 'ATL', thread: [{who: 'them', text: 'Deal.'}]}};
  const mia = {id: 'p3', proposal: {id: 'p3'}, talk: {partner_abbrev: 'MIA', thread: []}};
  ctx.action = async () => ({status: 'applied', offers: {offer_count: 1, offers: [mia]}, closed_offers: ['ATL talks closed: their deal used 2037 R1 IND.']});
  vm.createContext(ctx);
  vm.runInContext(read('trade-talks.js'), ctx);
  ctx.state.modal.offers = [den, atl, mia];
  await ctx.TradeTalks.send(den, 'accept');
  assert.equal(ctx.toast, 'Trade completed. ATL talks closed: their deal used 2037 R1 IND.');
  assert.deepEqual(order, [['home', 'closed:p2:ATL talks closed: their deal used 2037 R1 IND.|open:p3']], 'drawn before Home refreshed');
  assert.equal(ctx.state.modal.body, 'closed:p2:ATL talks closed: their deal used 2037 R1 IND.|open:p3');
});

test('wiring: the counter on every answer, requests counted, lists and reads checked, tiles and lines drawn', () => {
  assert.match(app, /globalThis\.TradeFresh\?\.saw\?\.\(data\.league_seq, name, data\.result, askedSave\)/);
  assert.match(app, /const askedSave = state\.currentSave \|\| null;/, 'the save open when the request was sent');
  assert.match(app, /globalThis\.TradeFresh\?\.asking\?\.\(1, name\);\s*asked = true;/);
  assert.match(app, /if \(asked\) globalThis\.TradeFresh\?\.asking\?\.\(-1, name\);/);
  assert.match(app, /if \(!found\) globalThis\.TradeFresh\?\.dropped\?\.\(team, item\);/);
  assert.match(app, /globalThis\.TradeFresh\?\.known \?\? ""/, "a team's list is kept per change counter");
  assert.match(app, /!globalThis\.TradeFresh\?\.behind\?\.\(payload\)/, 'a list from before a move is not kept');
  assert.match(app, /globalThis\.TradeFresh\?\.goneTiles\?\.\(team\)/);
  assert.match(app, /globalThis\.TradeFresh\?\.afterBuilder\?\.\(body, \{view, empty\}\)/);
  assert.match(extract(app, 'evaluateBuiltTrade'), /await globalThis\.TradeFresh\.current\(result\)/);
  assert.match(extract(app, 'runTradeSearch'), /globalThis\.TradeFresh\?\.markResults\?\./);
  assert.match(extract(app, 'inspectFinderTrade'), /globalThis\.TradeFresh\.opened\(candidate\)/);
  assert.match(extract(app, 'inspectFinderMultiTeam'), /globalThis\.TradeFresh\.opened\(candidate\)/);
  assert.match(extract(app, 'returnToPlayerTradeContext'), /globalThis\.TradeFresh\?\.reopened\?\.\(\)/);
  assert.match(extract(app, 'respondOffer'), /\.\.\.\(result\.closed_offers \|\| \[\]\)/, 'the talks a trade closed are said');
  assert.match(read('trade-talks.js'), /\.\.\.\(result\.closed_offers \|\| \[\]\)\]\.filter\(Boolean\)\.join\(" "\)/);
  assert.match(read('app-trade-tiles.js'), /mode === "finder" \? globalThis\.TradeFresh\?\.cardNote\?\.\(candidate\)/);
  assert.match(read('app-trade-tiles.js'), /data-inspect-finder="\$\{index\}" class="tr-button is-primary trade-accept-button" \$\{globalThis\.TradeFresh\?\.cardGone\?\.\(candidate\) \? "disabled" : ""\}/);
  assert.match(read('team-page.js'), /Object\.freeze\(\{open, close, isOpen, marked, team, refresh\}\)/);
  assert.match(app, /async function refreshOpenPlayerCard\(playerId\)/);
  const index = read('index.html');
  assert.match(index, /<script src="\/trade-fresh\.js\?v=[^"]+" defer><\/script>/);
  assert.match(index, /<link rel="stylesheet" href="\/trade-fresh\.css\?v=[^"]+">/);
  assert.ok(index.indexOf('/trade-fresh.js') > index.indexOf('/trade-pocket.js'));
});

test('evaluateBuiltTrade: a late read is not stored; a current one is', async () => {
  const ctx = {
    console, state: {currentSave: 's1', tradePartner: 'ATL', selectedFrom: [{kind: 'player', id: 'efe'}], selectedTo: []},
    tradeWorkspaceParticipants: () => [{team: 'WAS', selected: ctx.state.selectedFrom}],
    tradePickRuleErrors: () => [], savePayload: () => ({}), builtTradeRequest: () => ({from_assets: ctx.state.selectedFrom}),
    tradeHeadline: () => 'h', renderTradeRoom: () => { ctx.rendered = (ctx.rendered || 0) + 1; }, showToast: () => {},
    action: async () => ({league_seq: ctx.seq}),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(extract(app, 'evaluateBuiltTrade'), ctx);
  ctx.TradeFresh = {current: async (result) => result.league_seq >= 6};
  ctx.state.tradeCandidate = null;
  ctx.seq = 5;
  await ctx.evaluateBuiltTrade();
  assert.equal(ctx.state.tradeCandidate, null);
  ctx.seq = 6;
  await ctx.evaluateBuiltTrade();
  assert.equal(ctx.state.tradeCandidate.league_seq, 6);
});

// PASS61 review (output/p61/review/gui.md, findings 1 and 2).
test("an answer that lands after a switch to another save is kept on the answer but not taken as that save's counter", async () => {
  const ctx = page();
  ctx.TradeFresh.saw(5, 'home', {}, 's1');
  assert.equal(ctx.TradeFresh.known, 5);
  ctx.state.currentSave = 's2';
  const late = {};
  ctx.TradeFresh.saw(40, 'team_assets', late, 's1');   // asked on s1, landed after the switch to s2
  assert.equal(late.league_seq, 40, 'the answer keeps the counter it was computed at');
  assert.equal(ctx.TradeFresh._state.save, 's1', "s2 does not take s1's counter");
  ctx.TradeFresh.saw(3, 'home', {}, 's2');
  assert.equal(ctx.TradeFresh._state.save, 's2');
  assert.equal(ctx.TradeFresh.known, 3, "s2's own counter");
  ctx.TradeFresh.saw(4, 'trade_talk', {}, 's2');
  await ctx.flush();
  assert.deepEqual(ctx.calls.filter(([name]) => name === 'league_changes').map(([, payload]) => payload.since), [3], "s2's moves are caught up");
  assert.equal(ctx.TradeFresh._state.fetched, 6);
});

test('a move that empties the deal keeps its note over the lists until it is closed or the teams change', async () => {
  const ctx = page({changes: [OKONGWU]});
  ctx.state.selectedTo = [{kind: 'player', id: 'okongwu', name: 'Onyeka Okongwu'}];
  ctx.TradeFresh.saw(5, 'home', {});
  ctx.TradeFresh.saw(6, 'trade_talk', {});
  await ctx.flush();
  assert.deepEqual([...ctx.state.selectedTo], [], 'the only piece is out of the deal');
  const inserted = [];
  const body = {querySelector: (selector) => (selector === '.tr-steps' ? {insertAdjacentHTML: (where, html) => inserted.push(html)} : null)};
  ctx.TradeFresh.afterBuilder(body, {view: 'pick', empty: true});
  assert.equal(inserted.length, 1, 'said over the lists, not dropped without a word');
  assert.match(inserted[0], /Onyeka Okongwu was traded to DEN: he is out of this deal\./);
  assert.doesNotMatch(inserted[0], /check/i, 'no deal is left to check');
  ctx.TradeFresh.afterBuilder(body, {view: 'pick', empty: true});
  assert.equal(inserted.length, 2, 'still there on the next redraw');
  ctx.TradeFresh.afterBuilder(body, {view: 'pick', empty: false});
  assert.equal(inserted.length, 2, 'a deal being built on the lists shows it on The deal instead');
  ctx.state.tradePartner = 'BOS';
  assert.equal(ctx.TradeFresh.goneTiles('ATL'), '');
  assert.equal(ctx.state.tradeGone, null, 'another partner: the note has served');
});
