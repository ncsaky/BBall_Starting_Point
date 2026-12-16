// PASS61-DESK (docs/agents/tasks/pass61-1215-desk.md): one trade negotiation in one place. Every talk (an incoming
// offer, a call, your own offer) opens in the Trade Room's Builder, its conversation in the right column beside the
// deal; the deal on the table is in the tiles to change, check privately and send as a counter; their first offer and
// your counter can both be pocketed; a player of theirs redirected to a third team makes a real three-team offer; a yes
// is accepted in place. Teams another person runs show their numbers again in a multiplayer league.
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

function extract(name) {
  const start = app.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} not found`);
  const next = app.indexOf('\nfunction ', start + 1);
  return app.slice(start, next);
}

// A Builder with WAS and its partner (and any extra teams with routes), the talks and the desk loaded.
function desk(answers = {}) {
  const calls = [];
  const ctx = {
    console, calls,
    state: {currentSave: 's1', tradePartner: 'ATL', tradeAdditionalTeams: [], tradeAssetRoutes: {}, tradeExtraSelections: {},
      tradeTab: 'builder', tradeView: 'deal', modal: {kind: 'tradeRoom'}, selectedFrom: [], selectedTo: [], data: {}, tradePickRules: []},
    document: {querySelectorAll: () => []},
    savePayload: () => ({save_name: 's1'}),
    action: async (name, payload) => {
      calls.push([name, plain(payload)]);
      const answer = answers[name] ?? answers[`${name}:${payload.move}`];
      return typeof answer === 'function' ? answer(payload) : answer;
    },
    escapeHtml: esc, escapeAttr: esc, userTeam: () => 'WAS',
    teamLabel: (team) => String(team || '').replace('team_', '').toUpperCase(),
    hydrateTradeSelection: (specs) => specs.map((spec) => ({...spec, label: spec.label || spec.id})),
    loadTradeRoomAssets: async () => true,
    tradePickRulesRequest: () => [],
    renderTradeRoom: () => { ctx.rendered = (ctx.rendered || 0) + 1; },
    showToast: (text, bad) => { ctx.toast = [text, Boolean(bad)]; },
    shortDate: (d) => d,
  };
  ctx.tradeWorkspaceParticipants = () => [
    {team: 'WAS', side: 'from', selected: ctx.state.selectedFrom},
    {team: ctx.state.tradePartner, side: 'to', selected: ctx.state.selectedTo},
    ...ctx.state.tradeAdditionalTeams.map((team) => ({team, side: team, selected: ctx.state.tradeExtraSelections[team] || []})),
  ];
  ctx.tradeAssetDestination = (team, asset, rows) => ctx.state.tradeAssetRoutes[`${team}:${asset.kind}:${asset.id}`]
    || (team === 'WAS' ? ctx.state.tradePartner : 'WAS');
  ctx.loadTradeLegs = async (legs, partner) => {
    const teams = [...new Set(legs.flatMap((leg) => [leg.from_team_id, leg.to_team_id]))].map(ctx.teamLabel);
    ctx.state.tradePartner = partner;
    ctx.state.tradeAdditionalTeams = teams.filter((team) => team !== 'WAS' && team !== partner);
    ctx.state.tradeExtraSelections = {};
    ctx.state.tradeAssetRoutes = {};
    const sent = (team) => legs.filter((leg) => ctx.teamLabel(leg.from_team_id) === team).flatMap((leg) => leg.assets.map((a) => ({kind: a.kind, id: a.id})));
    ctx.state.selectedFrom = sent('WAS');
    ctx.state.selectedTo = sent(partner);
    for (const team of ctx.state.tradeAdditionalTeams) ctx.state.tradeExtraSelections[team] = sent(team);
    for (const leg of legs) for (const a of leg.assets) ctx.state.tradeAssetRoutes[`${ctx.teamLabel(leg.from_team_id)}:${a.kind}:${a.id}`] = ctx.teamLabel(leg.to_team_id);
    return true;
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(`${read('trade-talks.js')}\n${read('trade-offer.js')}`, ctx);
  return ctx;
}

const their = {from_team_id: 'team_was', to_team_id: 'team_atl', from_assets: [{kind: 'pick', id: 'k37', label: '2037 R1 IND (owned by WAS)'}, {kind: 'pick', id: 'k35', label: '2035 R2 IND (owned by WAS)'}],
  to_assets: [{kind: 'player', id: 'deni', label: 'Deni Avdija'}]};
const priced = {proposal: {id: 'atl-1'}, talk: {kind: 'sell', stage: 'offer', table: null, partner_abbrev: 'ATL', subject_id: 'deni', chosen: 'deni',
  moves: ['accept', 'ask_more', 'anything_else', 'not_available', 'walk_away', 'make_offer'], table_deal: their, original: their,
  thread: [{who: 'them', text: 'ATL would listen on Deni Avdija. Interested?'}, {who: 'you', text: 'What would it take?'}, {who: 'them', text: 'Our lowest price for Deni Avdija: a 2037 first-round pick and a 2035 second-round pick.'}]}};

async function opened(answers = {}) {
  const ctx = desk(answers);
  ctx.state.data.offers = {offer_count: 1, offers: [priced]};
  assert.equal(await ctx.TradeOffer.open(priced), true);
  return ctx;
}

test('an incoming offer opens in the Builder: the thread, their offer in the tiles and every inbox move beside it', async () => {
  const ctx = await opened();
  assert.equal(ctx.state.tradeView, 'deal');
  assert.deepEqual([...ctx.state.selectedFrom.map((a) => a.id)], ['k37', 'k35']);
  assert.deepEqual([...ctx.state.selectedTo.map((a) => a.id)], ['deni']);
  assert.equal(ctx.TradeOffer.edited(), false);
  const html = ctx.TradeOffer.panel(ctx.state.tradeNego);
  assert.match(html, /class="tt-thread tn-thread"/);
  assert.match(html, /Our lowest price for Deni Avdija/);
  // Their offer as one line (a pick's owner goes without saying), with Pocket; no Load while it is in the tiles.
  assert.match(html, /<span class="tn-first-label">Their offer<\/span> You get <b>Deni Avdija<\/b> · You give <b>2037 R1 IND, 2035 R2 IND<\/b>/);
  assert.match(html, /data-nego-pocket="first"/);
  assert.doesNotMatch(html, /data-nego-load="first"/);
  for (const label of ['Accept trade', 'Ask for a lower price', 'Anything else\\?', 'Counter', 'Not interested', 'Price too high'])
    assert.match(html, new RegExp(`>${label}<`), label);
  assert.match(html, /data-nego-inbox[^>]*>All offers</, 'the way back to the inbox');
  assert.doesNotMatch(html, /id="evaluateTrade"/, 'nothing changed: nothing to check');
  // The player the talks are about stays in the deal.
  assert.deepEqual(plain(ctx.TradeOffer.subject()), {id: 'deni', side: 'to'});
});

test('a counter in place: change the tiles, Check privately, send by id; their answer comes back into the column', async () => {
  const counter = {...priced.talk, table: 'counter', moves: ['accept', 'walk_away', 'make_offer'],
    table_deal: {...their, from_assets: [their.from_assets[0], {kind: 'pick', id: 'w40', label: '2040 R2 WAS'}]},
    thread: [...priced.talk.thread, {who: 'you', text: 'How about a 2037 first-round pick and a 2041 second-round pick for Deni Avdija?'}, {who: 'them', text: 'Close. We would do it with a 2040 second-round pick instead.'}]};
  const ctx = await opened({'trade_talk:make_offer': () => ({status: 'open', talk: counter, offers: {offer_count: 1, offers: [{proposal: {id: 'atl-1'}, talk: counter}]}})});
  ctx.state.selectedFrom.splice(1, 1, {kind: 'pick', id: 'w41', label: '2041 R2 WAS'});
  assert.equal(ctx.TradeOffer.edited(), true);
  const changed = ctx.TradeOffer.panel(ctx.state.tradeNego);
  assert.match(changed, /data-nego-load="table"[^>]*>Undo changes</);
  assert.match(changed, /id="evaluateTrade"[^>]*>Check</);
  assert.match(changed, /data-nego-send[^>]*>Send counter</);
  assert.doesNotMatch(changed, /data-talk-move="accept"/, 'Accept takes only the deal on the table');
  assert.doesNotMatch(changed, /id="tradeFinalOffer"/, 'a counter in their talks is never marked final');
  // A Check that found the deal against the trade rules keeps it from being sent, as Make offer does.
  ctx.state.tradeCandidate = {private_read: {legal: false, band: 'blocked', word: 'Not possible'}, legality: {status: 'illegal'}};
  assert.match(ctx.TradeOffer.panel(ctx.state.tradeNego), /data-nego-send[^>]*disabled/);
  ctx.state.tradeCandidate = null;
  assert.deepEqual(plain(ctx.TradeOffer.talkPayload()), {send: [{kind: 'pick', id: 'k37'}, {kind: 'pick', id: 'w41'}], receive: [{kind: 'player', id: 'deni'}], pick_rules: []});
  await ctx.TradeOffer.sendCounter();
  const [name, payload] = ctx.calls.at(-1);
  assert.equal(name, 'trade_talk');
  assert.equal(payload.move, 'make_offer');
  assert.equal(payload.proposal_id, 'atl-1');
  assert.equal(payload.final_offer, undefined);
  // His counter is now what the tiles hold, to accept as it is, change, or end the talks.
  assert.deepEqual([...ctx.state.selectedFrom.map((a) => a.id)], ['k37', 'w40']);
  assert.equal(ctx.TradeOffer.edited(), false);
  const html = ctx.TradeOffer.panel(ctx.state.tradeNego);
  assert.match(html, /Close\. We would do it with a 2040 second-round pick instead\./);
  assert.match(html, /data-talk-move="accept"[^>]*>Accept trade</, 'their counter, accepted as it is');
  assert.match(html, /data-talk-build>Counter</, 'or changed again');
  assert.match(html, /data-talk-move="walk_away"[^>]*>Price too high</, 'or turned down');
  assert.match(html, /<span class="tn-first-label">Their first offer<\/span>/);
  assert.match(html, /data-nego-load="first"[^>]*>Load</, 'their first offer can be put back in the tiles');
});

test('a plain no keeps your offer in the tiles; "Load their offer" brings their price back', async () => {
  const no = {...priced.talk, thread: [...priced.talk.thread, {who: 'you', text: 'How about a 2041 second-round pick for Deni Avdija?'}, {who: 'them', text: "That doesn't work for us."}]};
  const ctx = await opened({'trade_talk:make_offer': () => ({status: 'open', talk: no, offers: {offer_count: 1, offers: [{proposal: {id: 'atl-1'}, talk: no}]}})});
  ctx.state.selectedFrom.splice(0, 2, {kind: 'pick', id: 'w41', label: '2041 R2 WAS'});
  await ctx.TradeOffer.sendCounter();
  assert.deepEqual([...ctx.state.selectedFrom.map((a) => a.id)], ['w41'], 'what you sent stays, to change and send again');
  const html = ctx.TradeOffer.panel(ctx.state.tradeNego);
  assert.match(html, /data-nego-load="table"[^>]*>Load their offer</);
});

test('Pocket both: their first offer from its line, your counter from the tiles, each under its own name', async () => {
  const ctx = await opened();
  // Their offer, in the form the Pocketed list keeps (teams by abbreviation, assets by id).
  assert.deepEqual(plain(ctx.TradeOffer.pocketDeal(their, 'ATL')), {
    transfers: [{from_team_id: 'WAS', to_team_id: 'ATL', assets: [{kind: 'pick', value: 'k37'}, {kind: 'pick', value: 'k35'}]},
      {from_team_id: 'ATL', to_team_id: 'WAS', assets: [{kind: 'player', value: 'deni'}]}],
    pick_rules: [], partner: 'ATL', extra_teams: []});
  const offer = read('trade-offer.js');
  assert.match(offer, /TradePocket\?\.ask\?\.\(body, \{deal: pocketDeal\(first\.deal, nego\.partner\), name: first\.mine \? `My offer to \$\{nego\.partner\}` : `\$\{nego\.partner\}'s offer`\}\)/);
  // The pocket question takes another deal and its name; the tiles' "Pocketed" line is only for the tiles' deal.
  const pocket = read('trade-pocket.js');
  assert.match(pocket, /write\("trade_pocket_save", \{\.\.\.\(options\.deal \|\| builderDeal\(\)\), name: name\.value \|\| options\.name \|\| ""/);
  assert.match(pocket, /if \(!options\.deal\) st\(\)\.tradePocketRestored = /);
  const ctxPocket = {state: {tradePartner: 'ATL', tradeAdditionalTeams: [], currentSave: 's1', home: {save: {}}}, console};
  ctxPocket.globalThis = ctxPocket;
  vm.createContext(ctxPocket);
  vm.runInContext(pocket, ctxPocket);
  assert.ok(ctxPocket.TradePocket.ask, 'ask is open to the conversation column');
  // The steps bar keeps its Pocket button in a conversation (the Pass 6 counter mode hid it).
  assert.doesNotMatch(pocket, /tradeTalkCounter/);
});

test('Redirect in a counter: the third team joins the deal, the talks keep their team, the offer goes as three legs', async () => {
  const ctx = await opened();
  const legs = [{from_team_id: 'WAS', to_team_id: 'ATL', assets: [{kind: 'pick', id: 'k37'}, {kind: 'pick', id: 'w40'}]},
    {from_team_id: 'ATL', to_team_id: 'ORL', assets: [{kind: 'player', id: 'deni'}]},
    {from_team_id: 'ORL', to_team_id: 'WAS', assets: [{kind: 'pick', id: 'tor35'}]}];
  await ctx.loadTradeLegs(legs, ctx.TradeOffer.active().partner);
  assert.equal(ctx.state.tradePartner, 'ATL');
  assert.deepEqual([...ctx.state.tradeAdditionalTeams], ['ORL']);
  assert.equal(ctx.TradeOffer.active(), ctx.state.tradeNego, 'the conversation stays open with ATL');
  assert.equal(ctx.TradeOffer.edited(), true);
  assert.deepEqual(plain(ctx.TradeOffer.talkPayload()), {transfers: [
    {from_team_id: 'WAS', to_team_id: 'ATL', assets: [{kind: 'pick', id: 'k37'}, {kind: 'pick', id: 'w40'}]},
    {from_team_id: 'ATL', to_team_id: 'ORL', assets: [{kind: 'player', id: 'deni'}]},
    {from_team_id: 'ORL', to_team_id: 'WAS', assets: [{kind: 'pick', id: 'tor35'}]}], pick_rules: []});
  assert.match(ctx.TradeOffer.dealWords({transfers: legs}), /You get <b>tor35<\/b> · You give <b>k37, w40<\/b> · with ORL/);
  // The Builder's tools follow the talks: Redirect and pick conditions in a conversation, its team kept as the partner.
  const help = read('trade-help.js');
  assert.match(help, /g\("inspectFinderMultiTeam"\)\(null, legs, globalThis\.TradeOffer\?\.active\?\.\(\)\?\.partner \|\| ""\)/);
  const tiles = read('app-trade-tiles.js');
  assert.doesNotMatch(tiles, /tradeTalkCounter/);
});

test('a yes is accepted in place, after which the room clears like any trade; Withdraw ends your own offer', async () => {
  const agreed = {...priced.talk, table: 'agreed', moves: ['accept', 'not_available', 'walk_away', 'make_offer'],
    thread: [...priced.talk.thread, {who: 'them', text: 'You have a deal.'}]};
  const ctx = await opened({'trade_talk:accept': () => ({status: 'applied', result: {}, standing_note: null, offers: {offer_count: 0, offers: []}})});
  ctx.state.tradeNego.talk = agreed;
  let done = 0;
  ctx.afterTradeDone = async () => { done += 1; };
  const html = ctx.TradeOffer.panel(ctx.state.tradeNego);
  assert.match(html, />Deal agreed</);
  assert.match(html, /data-talk-move="accept"[^>]*>Accept trade</, 'an explicit final acceptance: nothing completes by itself');
  await ctx.TradeOffer.move('accept');
  assert.deepEqual(ctx.calls.at(-1), ['trade_talk', {save_name: 's1', proposal_id: 'atl-1', move: 'accept'}]);
  assert.equal(done, 1);
  assert.equal(ctx.state.tradeNego, null);
});

test('an ended talk stays over the deal it ended on, then gives way to Check and Make offer when the deal changes', async () => {
  const ctx = await opened({'trade_talk:walk_away': () => ({status: 'over', talk: {...priced.talk, stage: 'over', thread: [...priced.talk.thread, {who: 'them', text: 'Understood.'}]}, offers: {offer_count: 0, offers: []}})});
  await ctx.TradeOffer.move('walk_away');
  const nego = ctx.state.tradeNego;
  assert.equal(nego.talk.stage, 'over');
  assert.equal(ctx.TradeOffer.active(), nego);
  assert.match(ctx.TradeOffer.panel(nego), /data-nego-close[^>]*>Close</);
  assert.match(ctx.TradeOffer.panel(nego), /<span class="tn-first-label">Their offer<\/span>/, 'their offer stays to load or pocket');
  ctx.state.selectedTo.push({kind: 'player', id: 'other'});
  assert.equal(ctx.TradeOffer.active(), null, 'a new deal is yours to check and offer');
  // The Builder drops a conversation that is no longer open there.
  assert.match(extract('renderTradeBuilder'), /if \(!nego && state\.tradeNego\?\.save === state\.currentSave && state\.tradeTab === "builder"\) state\.tradeNego = null;/);
});

test('your own offer that ended keeps the offer you sent last in its line', async () => {
  const ctx = desk({make_trade_offer: () => ({status: 'over', proposal_id: 'o-9', talk: {kind: 'offer', stage: 'over', partner_abbrev: 'ATL',
    last_package: {from_team_id: 'team_was', to_team_id: 'team_atl', from_assets: [{kind: 'pick', id: 'tor35', label: '2035 R1 TOR'}], to_assets: [{kind: 'player', id: 'wells', label: 'Jaylen Wells'}]},
    thread: [{who: 'them', text: "We're not getting anywhere. ATL is moving on."}]}, offers: {offer_count: 0, offers: []}})});
  ctx.builtTradeRequest = () => ({from_team: 'WAS', to_team: 'ATL', from_assets: [{kind: 'pick', value: 'tor35'}], to_assets: [{kind: 'player', value: 'wells'}]});
  ctx.state.selectedFrom = [{kind: 'pick', id: 'tor35'}];
  ctx.state.selectedTo = [{kind: 'player', id: 'wells'}];
  await ctx.TradeOffer.make();
  const html = ctx.TradeOffer.panel(ctx.state.tradeNego);
  assert.match(html, /<span class="tn-first-label">Your offer<\/span> You get <b>Jaylen Wells<\/b> · You give <b>2035 R1 TOR<\/b>/);
  assert.match(html, /moving on/);
});

test('every way in uses the one door: the inbox card, a call, a sim notice, Make offer, a Finder deal from an offer', () => {
  const talks = read('trade-talks.js');
  assert.match(talks, /data-talk-open title="[^"]*">Open in Trade Room<\/button>/);
  assert.match(talks, /\.trade-talk \[data-talk-build\], \.trade-talk \[data-talk-open\]/);
  assert.match(talks, /const opened = await globalThis\.TradeOffer\?\.open\?\.\(offer\);/);
  assert.match(talks, /if \(result\.proposal_id && await globalThis\.TradeOffer\?\.open\?\.\(String\(result\.proposal_id\)\)\) return result;/);
  assert.match(read('app-sim-watch.js'), /if \(!gone && notice\?\.talk && await globalThis\.TradeOffer\?\.open\?\.\(String\(notice\.id\)\)\) return;/);
  assert.match(read('trade-help.js'), /if \(offer\?\.talk && globalThis\.TradeOffer\?\.open && await globalThis\.TradeOffer\.open\(offer\)\)/);
  // One state object for the conversation; the room keeps it when it is opened again and reads it afresh.
  const room = extract('openTradeRoomModal');
  assert.match(room, /state\.tradeNego = options\.nego \|\| keptNego;/);
  assert.match(room, /globalThis\.TradeOffer\?\.refresh\?\.\(\)/);
  assert.doesNotMatch(app, /tradeTalkCounter/, 'the Pass 6 counter mode is gone');
});

test('multiplayer: a team another person runs shows its numbers in its panel; a computer team still does not', () => {
  const ctx = {
    state: {home: {save: {user_team: {id: 'team_was'}}}, multiplayer: {league: {managers: [{team_id: 'team_was'}, {team_id: 'team_bos'}]}}},
    teamLabel: (team) => String(team || '').replace('team_', '').toUpperCase(), userTeam: () => 'WAS', textValue: (v) => String(v ?? ''),
    escapeHtml: esc, escapeAttr: esc, tradeLegalityBadge: () => '', tradeLegalityIssues: () => '',
    tradeKnownNumber: (v) => (v == null ? null : Number(v)), clampNumber: (v, a, b) => Math.max(a, Math.min(b, v)),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(`${extract('tradePeopleRun')}\n${extract('frontOfficeReadMarkup')}\n${extract('tradePartnerPanel')}
${app.slice(app.indexOf('function tradeEvaluationPanel('), app.indexOf('// Another team in a deal'))}
this.tradeEvaluationPanel = tradeEvaluationPanel;`, ctx);
  const person = ctx.tradeEvaluationPanel({perspective_team_id: 'team_bos', team_abbrev: 'BOS', accepted: false, net_value: 1.2, acceptance_threshold: 3.4, decision_reasons: []});
  assert.match(person, /Net benefit/);
  const computer = ctx.tradeEvaluationPanel({perspective_team_id: 'team_por', team_abbrev: 'POR', accepted: true, net_value: 9, acceptance_threshold: 2});
  assert.doesNotMatch(computer, /Net benefit|above line/);
});

test('a final offer with changed tiles: Accept waits until the deal on the table is back in the tiles (PASS61 review)', async () => {
  const final = {...priced.talk, final: true, moves: ['accept', 'ask_more', 'walk_away']};
  const ctx = desk();
  ctx.state.data.offers = {offer_count: 1, offers: [{proposal: {id: 'atl-1'}, talk: final}]};
  assert.equal(await ctx.TradeOffer.open({proposal: {id: 'atl-1'}, talk: final}), true);
  assert.match(ctx.TradeOffer.panel(ctx.state.tradeNego), /data-talk-move="accept"(?![^>]*disabled)[^>]*>Accept trade</, 'as offered: Accept');
  ctx.state.selectedFrom.splice(1, 1);
  assert.equal(ctx.TradeOffer.edited(), true);
  const html = ctx.TradeOffer.panel(ctx.state.tradeNego);
  assert.match(html, /<button title="Your tiles differ from the deal on the table\. Put it back in the tiles to accept it\." disabled type="button"[^>]*data-talk-move="accept"/);
  assert.match(html, /data-nego-load="table"[^>]*>(Undo changes|Load their offer)</, 'the way back to the deal on the table');
  assert.match(html, /id="evaluateTrade"[^>]*>Check</);
});
