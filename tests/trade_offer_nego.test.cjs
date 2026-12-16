// PASS6-NEGO: the Trade Builder's private Check shows the assistant GM's read (a band in words, the needle at the
// band's place) and never the other team's exact numbers; Make offer is real and its answer is drawn as a short talk
// (gui/trade-offer.js); your offers are "Your offer" talks in the Offers inbox (gui/trade-talks.js).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const app = require('./app_source.cjs')();
const offerSource = fs.readFileSync(path.join(gui, 'trade-offer.js'), 'utf8');
const talksSource = fs.readFileSync(path.join(gui, 'trade-talks.js'), 'utf8');

function extract(name) {
  const start = app.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} not found`);
  const next = app.indexOf('\nfunction ', start + 1);
  return app.slice(start, next);
}

const esc = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function readoutContext() {
  const ctx = {
    state: {home: {save: {user_team: {id: 'team_was'}}}},
    teamLabel: (team) => String(team || '').replace('team_', '').toUpperCase(),
    userTeam: () => 'WAS',
    textValue: (value) => String(value ?? ''),
    escapeHtml: esc, escapeAttr: esc,
    tradeLegalityBadge: () => '<span class="badge">legal</span>', tradeLegalityIssues: () => '',
    tradeKnownNumber: (v) => (v == null ? null : Number(v)), clampNumber: (v, a, b) => Math.max(a, Math.min(b, v)),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(`${offerSource}\n${extract('tradeReadout')}\n${extract('tradeReadMarkup')}\n${extract('tradeCounterOffer')}
${extract('frontOfficeReadMarkup')}\n${extract('tradePartnerPanel')}
${app.slice(app.indexOf('function tradeEvaluationPanel('), app.indexOf('// Another team in a deal'))}
this.tradeReadout = tradeReadout; this.tradeEvaluationPanel = tradeEvaluationPanel;`, ctx);
  return ctx;
}

const visible = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ');

function privateCheck(read, extra = {}) {
  return {legality: {status: read.legal === false ? 'illegal' : 'legal', issues: read.legal === false ? ['WAS incoming salary exceeds practical matching tolerance.'] : []},
    evaluations: [
      {perspective_team_id: 'team_was', accepted: true, net_value: 12.5, acceptance_threshold: 2, team_abbrev: 'WAS'},
      {perspective_team_id: 'team_por', willingness_hidden: true, team_abbrev: 'POR', read: {band: read.band, word: read.word}, decision_reasons: []},
    ],
    private_read: read, ...extra};
}

const READ = {band: 'close', word: 'Close', line: 'Could go either way.', legal: true, precision: 'rough', precision_words: 'From your first dealings',
  teams: [{team_id: 'team_por', abbrev: 'POR', band: 'close', word: 'Close', line: 'Could go either way.', precision: 'rough', precision_words: 'From your first dealings'}]};

test('a private check reads in words: the band, one line, the needle at the band, no numbers and no Accept', () => {
  const ctx = readoutContext();
  const html = ctx.tradeReadout(privateCheck(READ));
  assert.match(html, /class="trade-evaluation-board tr-answer tr-read is-counter"/);
  assert.match(html, /<strong class="tr-answer-word">Close<\/strong>/);
  assert.match(html, /Could go either way\./);
  assert.match(html, /--tr-needle:0\.0deg/);            // on the price mark: it could go either way
  assert.doesNotMatch(visible(html), /\d/);             // no margin, price or score anywhere in the words
  assert.doesNotMatch(html, /applyBuiltTrade|Accept Trade|above their price|short of their price/);
  assert.match(html, /Your assistant's read<\/strong><span>POR: from your first dealings/);
  for (const [band, word, deg] of [['yes', 'Would likely accept', '50.4'], ['more', "They'd want more", '-25.2'], ['short', 'Well short', '-59.4'], ['no', 'Not interested', '-79.2']]) {
    const out = ctx.tradeReadout(privateCheck({...READ, band, word, teams: [{...READ.teams[0], band, word}]}));
    assert.match(out, new RegExp(`>${word.replace("'", "&#39;|'")}<|>${esc(word)}<`));
    assert.match(out, new RegExp(`--tr-needle:${deg}deg`));
  }
});

test('an illegal deal says the rule first, then how he would see it if it were legal', () => {
  const ctx = readoutContext();
  const html = ctx.tradeReadout(privateCheck({...READ, legal: false, band: 'blocked', word: 'Not possible', line: 'WAS incoming salary exceeds practical matching tolerance.', if_legal: 'Close', if_legal_band: 'close'}));
  assert.match(html, /tr-read is-blocked/);
  assert.match(html, />Not possible</);
  assert.match(html, /If it were legal: <b>Close<\/b>/);
  assert.doesNotMatch(html, /tr-dial-needle/);
});

test('three teams: each team read in words; remembered offers and rival bids are said, never priced', () => {
  const ctx = readoutContext();
  const read = {...READ, band: 'more', word: "They'd want more", line: 'Not enough for POR yet.',
    remembered: ['Last week you offered Kessler and a 2037 first for Clingan; he said yes, and you withdrew it.'],
    teams: [{team_id: 'team_por', abbrev: 'POR', band: 'more', word: "They'd want more", precision_words: 'From your first dealings', memory: 'He remembers a better offer you made.'},
      {team_id: 'team_bos', abbrev: 'BOS', band: 'yes', word: 'Would likely accept', precision_words: 'From its reputation', market: 'Other teams are bidding for Jayson Tatum.'}]};
  const html = ctx.tradeReadout(privateCheck(read));
  assert.match(html, /<li class="is-more"><b>POR<\/b><span>They'd want more<\/span><\/li>/);
  assert.match(html, /<li class="is-yes"><b>BOS<\/b><span>Would likely accept<\/span><\/li>/);
  assert.match(html, /He remembers a better offer you made\./);
  assert.match(html, /Other teams are bidding for Jayson Tatum\./);
  assert.match(html, /What they remember<\/strong><ul><li>Last week you offered Kessler/);
});

test('the other team never shows its numbers in a panel; your own team still does', () => {
  const ctx = readoutContext();
  const partner = ctx.tradeEvaluationPanel({perspective_team_id: 'team_por', team_abbrev: 'POR', willingness_hidden: true, read: {band: 'close', word: 'Close'}, window_phase: 'entering', decision_reasons: ['Net value 1.20 is below the required 3.40.']});
  assert.match(partner, /<span>Close<\/span>/);
  assert.match(partner, /Entering peak window/);
  assert.doesNotMatch(visible(partner), /\d/);
  assert.doesNotMatch(partner, /Net benefit|Required benefit|Value margin|Why this decision/);
  // A Trade Finder deal still carries the numbers; they are not drawn for the other team either.
  const finder = ctx.tradeEvaluationPanel({perspective_team_id: 'team_por', team_abbrev: 'POR', accepted: true, net_value: 9, acceptance_threshold: 2, incoming_asset_value: 40, outgoing_value: 30});
  assert.match(finder, /Would accept/);
  assert.doesNotMatch(visible(finder), /\d/);
  const own = ctx.tradeEvaluationPanel({perspective_team_id: 'team_was', team_abbrev: 'WAS', accepted: true, net_value: 12.5, acceptance_threshold: 2, notes: ''});
  assert.match(own, /Net benefit/); assert.match(own, /\+10\.5 above line/);
});

// PASS61-DESK: the answer to Make offer is a conversation open in the Builder's right column (trade-offer.js), the same
// place every talk opens; the Pass 6 panel (state.tradeOffer, TradeOffer.current) is gone.
function offerContext(answer) {
  const calls = [];
  const ctx = {
    console,
    state: {currentSave: 's1', tradePartner: 'POR', tradeFinalOffer: true, tradeTab: 'builder', tradeAdditionalTeams: [], modal: {kind: 'tradeRoom'},
      selectedFrom: [{kind: 'player', id: 'p1', label: 'Walker Kessler'}], selectedTo: [{kind: 'player', id: 'p2', label: 'Donovan Clingan'}], data: {}},
    calls,
    document: {querySelectorAll: () => []},
    savePayload: () => ({save_name: 's1'}),
    builtTradeRequest: () => ({from_team: 'WAS', to_team: 'POR', from_assets: [{kind: 'player', value: 'p1'}], to_assets: [{kind: 'player', value: 'p2'}], pick_rules: []}),
    action: async (name, payload) => { calls.push([name, payload]); return typeof answer === 'function' ? answer(name, payload) : answer; },
    escapeHtml: esc, escapeAttr: esc, userTeam: () => 'WAS',
    teamLabel: (team) => String(team || '').replace('team_', '').toUpperCase(),
    tradeWorkspaceParticipants: () => [{team: 'WAS', side: 'from', selected: ctx.state.selectedFrom}, {team: ctx.state.tradePartner, side: 'to', selected: ctx.state.selectedTo}],
    tradeAssetDestination: (team) => (team === 'WAS' ? ctx.state.tradePartner : 'WAS'),
    tradePickRulesRequest: () => [],
    hydrateTradeSelection: (specs) => specs.map((spec) => ({...spec, label: spec.id})),
    loadTradeRoomAssets: async () => true,
    renderTradeRoom: () => { ctx.rendered = (ctx.rendered || 0) + 1; },
    showToast: (text, bad) => { ctx.toast = [text, !!bad]; },
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(`${talksSource}\n${offerSource}`, ctx);
  return ctx;
}

const agreed = {kind: 'offer', stage: 'offer', table: 'agreed', partner_abbrev: 'POR', moves: ['accept', 'make_offer', 'walk_away'],
  table_deal: {from_team_id: 'team_was', to_team_id: 'team_por', from_assets: [{kind: 'player', id: 'p1', label: 'Walker Kessler'}], to_assets: [{kind: 'player', id: 'p2', label: 'Donovan Clingan'}]},
  offered: {from_team_id: 'team_was', to_team_id: 'team_por', from_assets: [{kind: 'player', id: 'p1', label: 'Walker Kessler'}], to_assets: [{kind: 'player', id: 'p2', label: 'Donovan Clingan'}]},
  thread: [{who: 'memo', text: 'Two weeks ago you offered Kessler for Clingan; he said no.'}, {who: 'you', text: 'How about Kessler and a 2037 first for Clingan?'}, {who: 'them', text: 'You have a deal.'}]};

test('Make offer sends the deal for real, with the final-offer box, and opens the talk beside the deal', async () => {
  const ctx = offerContext({status: 'open', proposal_id: 'offer-1', talk: agreed, offers: {offer_count: 1, offers: [{proposal: {id: 'offer-1'}, talk: agreed}]}});
  await ctx.TradeOffer.make();
  assert.equal(ctx.calls[0][0], 'make_trade_offer');
  assert.equal(ctx.calls[0][1].final_offer, true);
  assert.equal(ctx.calls[0][1].to_team, 'POR');
  const nego = ctx.state.tradeNego;
  assert.equal(nego.id, 'offer-1');
  assert.equal(ctx.TradeOffer.active(), nego);
  assert.equal(ctx.TradeOffer.edited(), false, 'his yes is the deal in the tiles');
  const html = ctx.TradeOffer.panel(nego);
  assert.match(html, />Deal agreed</);
  assert.match(html, /class="tt-memo">Two weeks ago you offered Kessler/);
  assert.match(html, /data-talk-move="walk_away"[^>]*>Withdraw</);
  assert.match(html, /data-talk-move="accept"[^>]*>Accept trade</);
  assert.match(html, /<span class="tn-first-label">Your offer<\/span> You get <b>Donovan Clingan<\/b> · You give <b>Walker Kessler<\/b>/);
  // A changed deal: Check (private) and a new offer in the same talks; his yes waits behind "Undo changes".
  ctx.state.selectedTo.push({kind: 'pick', id: 'k1', label: '2039 R2 POR'});
  assert.equal(ctx.TradeOffer.edited(), true);
  const changed = ctx.TradeOffer.panel(nego);
  assert.match(changed, /data-nego-load="table"[^>]*>Undo changes</);
  assert.match(changed, /id="evaluateTrade"[^>]*>Check</);
  assert.match(changed, /data-nego-send[^>]*>Send new offer</);
  assert.match(changed, /id="tradeFinalOffer"/, 'your own offer can be made final');
  assert.doesNotMatch(changed, /data-talk-move="accept"/, 'Accept takes only the deal that is on the table');
});

test('his counter: accept it, change it, or end the talks; a no keeps your offer to change; illegal: nothing sent', async () => {
  const ctx = offerContext({status: 'illegal', answer: "That one can't go through. The salaries don't match."});
  await ctx.TradeOffer.make();
  assert.equal(JSON.stringify(ctx.toast), JSON.stringify(["That one can't go through. The salaries don't match.", true]));
  assert.equal(ctx.state.tradeNego, undefined);
  const counter = {kind: 'offer', stage: 'offer', table: 'counter', partner_abbrev: 'POR', moves: ['accept', 'make_offer', 'walk_away'],
    thread: [{who: 'them', text: 'Close. We would do it as Kessler and a 2039 second for Clingan.'}],
    table_deal: {from_team_id: 'team_was', to_team_id: 'team_por', from_assets: [{kind: 'player', id: 'p1', label: 'Walker Kessler'}, {kind: 'pick', id: 'w2', label: '2039 R2 WAS'}], to_assets: [{kind: 'player', id: 'p2', label: 'Donovan Clingan'}]},
    current: {proposal: {from_team_id: 'team_was', to_team_id: 'team_por', from_assets: [{label: 'Walker Kessler'}], to_assets: [{label: 'Donovan Clingan'}]}}};
  const ctx2 = offerContext({status: 'open', proposal_id: 'offer-2', talk: counter, offers: {offer_count: 1, offers: [{proposal: {id: 'offer-2'}, talk: counter}]}});
  await ctx2.TradeOffer.make();
  assert.deepEqual(ctx2.state.selectedFrom.map((a) => a.id), ['p1', 'w2'], 'his counter is in the tiles');
  const html = ctx2.TradeOffer.panel(ctx2.state.tradeNego);
  assert.match(html, /data-talk-move="walk_away"[^>]*>End talks</);
  assert.match(html, /data-talk-build>Edit</);
  assert.match(html, /data-talk-move="accept"[^>]*>Accept counter</);
  const no = ctx2.TradeOffer.panel({id: 'offer-3', save: 's1', partner: 'POR', talk: {kind: 'offer', stage: 'build', partner_abbrev: 'POR', moves: ['make_offer', 'walk_away'], thread: [{who: 'them', text: "That doesn't work for us."}]}, tilesKey: ctx2.TradeOffer.tilesKey()});
  assert.match(no, /That doesn&#39;t work for us\.|That doesn't work for us\./);
  assert.doesNotMatch(no, /data-talk-move="accept"/);
  assert.match(no, /data-talk-build[^>]*>Change offer</);
});

test('accepting goes through the talks from the column; the room clears the same way as any trade', async () => {
  const ctx = offerContext({status: 'applied', result: {}, offers: {offer_count: 0, offers: []}});
  let done = 0;
  ctx.afterTradeDone = async () => { done += 1; };
  ctx.state.tradeNego = {id: 'offer-1', save: 's1', partner: 'POR', talk: agreed, tilesKey: '', tableKey: ''};
  await ctx.TradeOffer.move('accept');
  assert.equal(JSON.stringify(ctx.calls[0]), JSON.stringify(['trade_talk', {save_name: 's1', proposal_id: 'offer-1', move: 'accept'}]));
  assert.equal(done, 1);
  assert.equal(ctx.state.tradeNego, null);
});

test('your offers are talks in the Offers inbox: "Your offer", what he remembers, accept, change or withdraw', () => {
  const ctx = {
    console, state: {currentSave: 's1', data: {}, modal: {kind: 'tradeOffers', offers: []}, home: {save: {pending_counts: {}}}},
    els: {modalRoot: null}, document: {querySelectorAll: () => []}, savePayload: () => ({}), action: async () => ({}),
    escapeHtml: esc, teamLogoSrc: () => '', tradeDealTile: () => '', tradeReceipts: () => [], incomingOfferPackage: () => '',
    tradeCandidateInsights: () => '', shortDate: (d) => d,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(talksSource, ctx);
  const html = ctx.TradeTalks.cardMarkup({proposal: {id: 'offer-1'}, talk: {...agreed, table: 'agreed'}}, 0);
  assert.match(html, /class="tt-memo">Two weeks ago you offered Kessler/);
  assert.match(html, /Deal agreed/);
  assert.match(html, /data-talk-move="walk_away"[^>]*>Withdraw</);
  assert.match(html, /data-talk-build>Change offer</);
  assert.match(html, /data-talk-move="accept"[^>]*>Accept trade</);
  const open = ctx.TradeTalks.cardMarkup({proposal: {id: 'offer-2'}, talk: {kind: 'offer', stage: 'build', partner_abbrev: 'POR', moves: ['make_offer', 'walk_away'], thread: []}}, 0);
  assert.match(open, /tt-chip is-call">Your offer</);
  assert.match(open, /data-talk-move="walk_away"[^>]*>End talks</);
});

test('the Builder: Check is private (no counters, no final offer), Make offer is the real one', () => {
  const evaluate = extract('evaluateBuiltTrade');
  assert.match(evaluate, /action\("evaluate_trade", \{\.\.\.savePayload\(\), \.\.\.builtTradeRequest\(\), seed: 7\}\)/);
  assert.doesNotMatch(evaluate, /counter_chain|final_offer/);
  const builder = extract('renderTradeBuilder');
  assert.match(builder, /id="evaluateTrade"[^`]*>Check</);
  assert.match(builder, /data-make-offer[^`]*>Make offer</);
  assert.match(builder, /id="tradeFinalOffer"/);
  // PASS61-DESK: a conversation open in the Builder holds the right column in place of the read.
  assert.match(builder, /\$\{nego \? globalThis\.TradeOffer\.panel\(nego\) : `<div id="tradeRead">/);
  assert.doesNotMatch(builder, /tradeTalkCounter|data-talk-counter|Back to talks/);
  const index = fs.readFileSync(path.join(gui, 'index.html'), 'utf8');
  assert.match(index, /<script src="\/trade-offer\.js\?v=[^"]+" defer><\/script>/);
});
