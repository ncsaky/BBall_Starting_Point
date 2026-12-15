// The after-sim recap (sim-recap.js) and what a running sim tells you (app-sim-watch.js).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const app = require('./app_source.cjs')();

const team = (abbrev) => ({id: `team_${abbrev.toLowerCase()}`, abbrev, name: `${abbrev} Team`});
const game = {opponent: team('BOS'), home: true, result: 'W', points: 118, opponent_points: 109, date: '2026-11-05', game_id: 'g'};
const person = (name, user = false) => ({id: name, name, team: team(user ? 'PHI' : 'DEN'), user, headshot_url: 'face.png'});

const SLIDES = {
  stretch_team: {team: team('PHI'), wins: 2, losses: 1, season_wins: 9, season_losses: 4, place: 3, place_before: 5, conference: 'East',
    games: [game, {...game, result: 'L', points: 90, opponent_points: 120}],
    players: [{...person('Scorer', true), games: 3, minutes: 34, points: 28.3, points_before: 21, rebounds: 5, assists: 7},
              {...person('New', true), games: 2, minutes: 20, points: 8, points_before: null, rebounds: 2, assists: 1}]},
  stretch_stars: {rows: [{...person('Big Night'), points: 47, rebounds: 14, assists: 7, steals: 4, blocks: 3, game_score: 72.8, game}]},
  stretch_highs: {rows: [{...person('Kid'), kind: 'career', label: 'points', value: 38, previous: 28, history: [9, 28, 38], game},
                         {...person('Vet'), kind: 'season', label: 'rebounds', value: 21, previous: 15, history: [15, 21], game}]},
  stretch_streaks: {teams: [{team: team('OKC'), user: false, result: 'W', length: 12, games: [{result: 'W', opponent: team('SAS'), points: 100, opponent_points: 90}]}],
                    players: [{...person('Hot Hand'), threshold: 30, length: 3, values: [31, 35, 33]}]},
  stretch_milestones: {milestones: [{...person('Old Hand'), step: 10000, total: 10129, label: 'points', game}],
                       triple_doubles: [{...person('Maestro'), points: 32, rebounds: 13, assists: 10, steals: 5, blocks: 0, count: 2, season_count: 5, game}]},
};

function load({settings = {sim_recap: true}, recap = null, modal = null} = {}) {
  const calls = {actions: [], presented: [], toasts: []};
  const window = {SeasonSlideshow: {RENDER: {}, isOpen: () => false, present: (data) => { calls.presented.push(data); return true; }}};
  const state = {currentSave: 'save', home: {game_settings: settings}, modal, multiplayer: {}};
  const popups = [];
  const element = () => ({className: '', innerHTML: '', classList: {add() {}, remove() {}}, querySelector: () => null, addEventListener() {}, remove() {}});
  const document = {readyState: 'complete', addEventListener() {}, createElement: () => element(), body: {append: (el) => popups.push(el)}};
  const context = vm.createContext({window, state, document, requestAnimationFrame: () => 0,
    escapeHtml: (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;'), escapeAttr: (v) => String(v).replace(/"/g, '&quot;'),
    teamLogoSrc: (abbrev) => `/logo/${abbrev}.png`, savePayload: () => ({save_id: 'save'}),
    action: async (name, payload) => { calls.actions.push([name, payload]); return {recap}; },
    showToast: (message) => calls.toasts.push(message), maybeOpenSeasonSlideshow() {}});
  vm.runInContext(read('sim-recap.js'), context);
  return {recap: window.SimRecap, slideshow: window.SeasonSlideshow, state, calls, popups};
}

const step = (extra = {}) => ({status: 'advanced', result: {from_date: '2026-11-01', through_date: '2026-11-08', games_simulated: 50}, ...extra});

test('every recap slide renders its data, with players that open their pages', () => {
  const {recap, slideshow} = load();
  const expected = {stretch_team: ['2-1', '9-4 on the season', '5th', '3rd', '+9', '-30', '28.3', '+7.3', 'Before these games'],
    stretch_stars: ['Big Night', '47', 'Game score', '72.8', 'STL'], stretch_highs: ['Career high', 'Season high', '38', 'rebounds'],
    stretch_streaks: ['Teams', 'Scorers', '12', 'straight 30+'], stretch_milestones: ['10,000', 'career points', 'Triple-doubles', '2 in these games, 5 this season']};
  assert.deepEqual(Object.keys(slideshow.RENDER).sort(), Object.keys(expected).sort());
  for (const [key, words] of Object.entries(expected)) {
    const html = recap.RENDER[key](SLIDES[key]);
    for (const word of words) assert.ok(html.includes(word), `${key} shows ${word}: ${html.slice(0, 400)}`);
    assert.doesNotMatch(html, /undefined|NaN|\[object/, key);
    if (key !== 'stretch_streaks') assert.match(html, /data-ss-player="/, key);
  }
  assert.match(recap.RENDER.stretch_team(SLIDES.stretch_team), /class="ss-table sr-players"[\s\S]*data-ss-sort/);
});

test('names are escaped', () => {
  const {recap} = load();
  const html = recap.RENDER.stretch_stars({rows: [{...SLIDES.stretch_stars.rows[0], name: '<img>'}]});
  assert.ok(html.includes('&lt;img>'));
});

test('only a finished sim of several days asks for a recap', () => {
  const {recap} = load();
  assert.equal(recap.afterStep(step(), {days: 7}), true);
  const day = {from_date: '2026-11-01', through_date: '2026-11-02', games_simulated: 8};
  for (const [response, payload] of [
    [step({result: day}), {days: 1}],
    [step({result: {...step().result, games_simulated: 0}}), {days: 7}],
    [step(), {next_event: true}],
    [step(), {postseason_sim: 'all'}],
    [step({status: 'stopped'}), {days: 30}],
    [step({injury_stops: [{name: 'Hurt'}]}), {days: 30}],
    [{status: 'trade_deadline', result: {through_date: '2027-02-05'}}, {}],
  ]) assert.equal(recap.afterStep(response, payload), false, JSON.stringify([response, payload]));
  assert.equal(recap.afterStep(step({status: 'trade_deadline'}), {}), true);   // the sim ran to the deadline
  assert.equal(load({settings: {sim_recap: false}}).recap.afterStep(step(), {days: 7}), false);
  assert.equal(load({settings: {}}).recap.afterStep(step(), {days: 7}), false, 'off when never switched on');
});

test('the recap is asked for once, and waits while a window is open', async () => {
  const data = {kind: 'stretch', first_game_date: '2026-11-02', last_game_date: '2026-11-08', slides: [{key: 'stretch_stars', title: 'Best games', rows: []}]};
  const {recap, state, calls, popups} = load({recap: data, modal: {kind: 'wants'}});
  recap.afterStep(step(), {days: 7});
  assert.equal(await recap.maybeOpen(), false);
  assert.equal(calls.actions.length, 0);
  state.modal = null;
  assert.equal(await recap.maybeOpen(), true);
  assert.equal(await recap.maybeOpen(), false);
  assert.equal(calls.actions.length, 1);
  assert.equal(calls.actions[0][0], 'sim_recap');
  assert.deepEqual([calls.actions[0][1].from_date, calls.actions[0][1].through_date], ['2026-11-01', '2026-11-08']);
  // The recap is a small popup of its own now, not slides (user, 2026-12-07).
  assert.equal(popups.length, 1);
  assert.equal(popups[0].className, 'sr-pop');
  assert.match(popups[0].innerHTML, /Nov 2 to Nov 8/);
  assert.match(popups[0].innerHTML, /data-sr-close/);
  assert.ok(recap.isOpen());
});

test('the slideshow card takes the recap\'s own heading and skip button', () => {
  const source = read('season-slideshow.js');
  assert.match(source, /data\.label\?\.toUpperCase\(\) \|\| KIND_LABEL/);
  assert.match(source, /data\.period \|\| data\.season/);
  assert.match(source, /data\.skip_label \|\| SKIP_LABEL/);
});

function watch(extra = {}) {
  const nodes = {};
  const root = {innerHTML: '', hidden: false, addEventListener() {}, setAttribute() {}};
  const state = {currentSave: 'save', simulationRunning: true, teams: [{id: 'team_bos', abbrev: 'BOS'}], home: {game_settings: {}}, data: {}};
  const stops = [];
  const context = vm.createContext({state, document: {getElementById: () => nodes.root || null, createElement: () => root, body: {append: (n) => { nodes.root = n; }}},
    window: {}, escapeHtml: String, escapeAttr: String, teamLabel: String, teamLogoSrc: (a) => `/logo/${a}.png`,
    requestSimulationStop: () => stops.push(true), formatDashboardShortDate: () => 'Nov 5',
    settingsRow: (label, control) => `<div>${label}${control}</div>`, settingsPill: (label, buttons) => `<div>${buttons}</div>`, ...extra});
  vm.runInContext(read('app-sim-watch.js'), context);
  return {context, state, root, stops};
}

test('an offer notice names the team and both sides, and its button stops the sim', () => {
  const {context, root, stops} = watch();
  context.showSimOfferNotices([{id: 'o1', team_id: 'team_bos', gets: ['Their Guard', '2027 1st'], gives: ['Your Wing']}]);
  for (const word of ['BOS sent an offer', 'Their Guard, 2027 1st', 'Your Wing', 'Stop and look']) assert.ok(root.innerHTML.includes(word), word);
  context.onSimNoticeClick({target: {closest: (selector) => (selector === '[data-sim-offer-look]' ? {} : null)}});
  assert.equal(stops.length, 1);
  assert.match(root.innerHTML, /disabled>Stopping/);
});

test('only three offer notices show at once, and ones that lapsed go when the sim ends', async () => {
  const {context, state, root} = watch();
  context.showSimOfferNotices([1, 2, 3, 4].map((n) => ({id: `o${n}`, team_id: 'team_bos', gets: [], gives: []})));
  assert.equal(root.innerHTML.split('sent an offer').length - 1, 3);
  assert.ok(root.innerHTML.includes('+1 more in your inbox'));
  state.simulationRunning = false;
  state.data.dashboardOffers = {offers: [{proposal: {id: 'o4'}}]};
  await context.simWatchEnded();
  assert.equal(root.innerHTML.split('sent an offer').length - 1, 1);
  assert.ok(root.innerHTML.includes('View offer'));
});

test('an injury notice and the stop message say who is hurt', () => {
  const {context, root} = watch();
  context.showSimInjuryNotices([{name: 'Tyrese', games: 1, diagnosis: 'ankle sprain', headshot_url: 'x.png'}]);
  for (const word of ['Tyrese is hurt', '1 game out', 'Ankle sprain', 'Set minutes']) assert.ok(root.innerHTML.includes(word), word);
  assert.equal(context.simStopMessage([{name: 'A'}, {name: 'B'}], '2026-11-05'), 'Stopped Nov 5: A and B are hurt.');
});

// PASS6-CALL: a player's agent calling with an offer during a sim (or a market day) is shown like a watched injury: his
// terms and last day, and a button that opens his talks once the sim has stopped.
const call = {id: 'k|his_call|2034-09-07|3', player_id: 'p1', name: 'Kasparas', talks: 'extension', what: 'his_call',
  date: '2034-09-07', delivered: '2034-09-07', offer: {aav: 29.3, years: 2}, until: '2034-09-14', untilLabel: 'Sep 14'};

test('a call notice gives his terms and last day, and the stop message says who called', () => {
  const opened = [], toasts = [];
  const {context, state, root} = watch({money: (v) => `$${Number(v).toFixed(1)}M`, closeAllModals() {}, showToast: (t) => toasts.push(t),
    openExtensionNegotiation: async (id) => opened.push(['extension', id]), knownPlayerRow: () => ({headshot_url: 'k.png'})});
  context.showSimTalkNotices([call]);
  context.showSimTalkNotices([call]);   // the progress update and the sim's result both carry it: shown once
  for (const word of ["Kasparas's agent called", '$29.3M × 2', 'open through Sep 14', 'Open talks', 'k.png']) assert.ok(root.innerHTML.includes(word), word);
  assert.equal(root.innerHTML.split('data-sim-talk-open').length - 1, 1);
  const click = {target: {closest: (s) => (s === '[data-sim-talk-open]' ? {dataset: {index: '0'}} : null)}};
  context.onSimNoticeClick(click);
  assert.deepEqual([opened.length, toasts.length], [0, 1], 'not while the sim runs');
  state.simulationRunning = false;
  context.onSimNoticeClick(click);
  assert.deepEqual(opened, [['extension', 'p1']]);
  assert.equal(context.simStopMessage([], '2034-09-07', [call]), "Stopped Nov 5: Kasparas's agent called.");
  assert.equal(context.simStopMessage([{name: 'Hurt'}], '2034-09-07', [call]), "Stopped Nov 5: Hurt is hurt. Kasparas's agent called.");
  context.showSimTalkNotices([{...call, id: 'x', what: 'counter', delivered: '2034-09-07', until: '2034-09-07'}]);
  assert.ok(root.innerHTML.includes("Kasparas's agent answered") && root.innerHTML.includes('good today only'));
});

test('a free agent\'s call opens his signing talks; the sim and the market days pass calls on', () => {
  const opened = [];
  const {context, state} = watch({money: String, closeAllModals() {}, showToast() {}, freeAgencyCandidate: () => ({}),
    openFreeAgentNegotiation: async (id) => opened.push(id)});
  state.simulationRunning = false;
  context.showSimTalkNotices([{...call, talks: 'free_agent', player_id: 'fa1'}]);
  context.onSimNoticeClick({target: {closest: (s) => (s === '[data-sim-talk-open]' ? {dataset: {index: '0'}} : null)}});
  assert.deepEqual(opened, ['fa1']);
  assert.match(app, /const calls = result\.talk_stops \|\| \[\];\s*showSimTalkNotices\(calls\)/);
  assert.match(app, /event\.talk_offers\?\.length\) showSimTalkNotices\(event\.talk_offers\)/);
  assert.match(app, /"advance_free_agency", \{ \.\.\.savePayload\(\), team: userTeam\(\), mode, seed: 7, interactive: true \}/);
  assert.match(app, /result\.status === "talk_call"/);
});

test('settings offer the recap switch (off by default); the stop choices are the Stop when hurt tool', () => {
  const {context, state} = watch({coachRestsPlayers: () => false, renderModal() {}});
  const onOff = (attr, on) => `<span ${attr}="${on ? 'on' : 'off'}"></span>`;
  let html = context.simWatchSettingsRows(onOff);
  assert.match(html, /data-sim-recap-choice="off"/);
  assert.doesNotMatch(html, /data-injury-stop-choice/);
  context.openGameTool('hurt');
  html = state.modal.body;
  assert.equal(state.modal.kind, 'gameTool');
  assert.match(html, /data-injury-stop-choice="off" aria-pressed="true"/);
  assert.match(html, /data-injury-stop-pick hidden/);
  assert.match(html, /class="game-tool-note"/);
  state.home.game_settings = {injury_stop: 'chosen', injury_stop_player_ids: ['a', 'b']};
  context.openGameTool('hurt');
  assert.match(state.modal.body, /data-injury-stop-pick>2 players/);
  context.openGameTool('rest');
  assert.match(state.modal.body, /data-coach-rest-choice="off"/);
});

test('progress updates move the offer count and show each new offer once', () => {
  const shown = [], counts = [];
  const state = {simulationOfferCount: 1, home: {save: {}}};
  const context = vm.createContext({state, window: {CardBoard: {updateOfferCount: (n) => counts.push(n)}}, showSimOfferNotices: (rows) => shown.push(...rows)});
  vm.runInContext(app.slice(app.indexOf('function simulationOfferKey('), app.indexOf('async function displaySimulationProgress(')), context);
  vm.runInContext('state.simulationOfferIds = new Set(["old"])', context);   // a Set of the page's own realm
  context.processSimulationTradeOffers({kind: 'date'});
  assert.deepEqual([counts.length, shown.length], [0, 0]);
  const event = {kind: 'offers', new_user_trade_offers: [{id: 'new'}, {id: 'old'}], pending_user_trade_offer_count: 2};
  context.processSimulationTradeOffers(event);
  context.processSimulationTradeOffers(event);
  assert.deepEqual(shown.map((row) => row.id), ['new']);
  assert.equal(state.home.save.pending_counts.user_trade_offers, 2);
});

test('sim notices and the recap stay clickable while a sim holds the other controls', () => {
  assert.match(app, /control\.closest\("#seasonSlideshow, #simNotices, \.day-clock"\)/);
  assert.match(read('index.html'), /sim-recap\.css[\s\S]*sim-recap\.js[\s\S]*app-sim-watch\.js/);
  const css = read('sim-recap.css');
  assert.match(css, /body\.season-slideshow-open \.sim-notices \{ display: none/);
  assert.doesNotMatch(css, /font-style:\s*italic/);
});

// CARD-LEVERAGE-1202: "Stop and look" on a "would move" talk notice used to open the inbox from its pre-sim copy, which
// was empty. It now reads the inbox fresh, opens on the talk's own card, and never opens an empty window.
function lookSetup(inbox) {
  const calls = {opened: 0, toasts: [], fetched: 0, closed: 0};
  const extra = {
    action: async () => { calls.fetched += 1; return inbox; }, savePayload: () => ({}),
    openTradeOffersModal: async () => { calls.opened += 1; }, closeAllModals: () => { calls.closed += 1; },
    showToast: (text) => calls.toasts.push(text),
  };
  const w = watch(extra);
  w.state.simulationRunning = false;
  w.state.data.dashboardOffers = {offers: [], offer_count: 0};   // the stale copy from before the sim
  return {...w, calls};
}
const talkNotice = {id: 'talk1', team_id: 'team_bos', talk: 'sell', player: 'Gui Santos'};

test('a "would move" talk opens the inbox, read fresh, even though the pre-sim copy was empty', async () => {
  const {context, state, calls} = lookSetup({offer_count: 1, offers: [{proposal: {id: 'talk1'}, talk: {stage: 'opener'}}]});
  context.showSimOfferNotices([talkNotice]);
  await context.openSimOffers(talkNotice);
  assert.equal(calls.fetched, 1);
  assert.equal(calls.opened, 1);
  assert.deepEqual(calls.toasts, []);
  assert.equal(state.data.dashboardOffers.offers.length, 1);
});

test('a talk or offer that is gone says so and opens no empty window', async () => {
  const {context, calls} = lookSetup({offer_count: 0, offers: []});
  context.showSimOfferNotices([talkNotice, {id: 'o9', team_id: 'team_bos', gets: [], gives: []}]);
  await context.openSimOffers(talkNotice);
  assert.equal(calls.opened, 0);
  assert.match(calls.toasts[0], /BOS has closed that conversation/);
  await context.openSimOffers({id: 'o9', team_id: 'team_bos'});
  assert.equal(calls.opened, 0);
  assert.match(calls.toasts[1], /BOS withdrew that offer/);
});

test('stopping the sim from a talk notice opens that talk once the sim ends', async () => {
  const {context, state, calls} = lookSetup({offer_count: 2, offers: [{proposal: {id: 'o1'}}, {proposal: {id: 'talk1'}, talk: {}}]});
  state.simulationRunning = true;
  context.showSimOfferNotices([talkNotice]);
  context.onSimNoticeClick({target: {closest: (s) => (s === '[data-sim-offer-look]' ? {dataset: {index: '0'}} : null)}});
  state.simulationRunning = false;
  await context.simWatchEnded();
  assert.equal(calls.opened, 1);
  assert.deepEqual(calls.toasts, []);
});

// UI notes Dec 11: "Stop making these need to be X'd out. Let them just show up temporarily and close on their own."
function clockWatch() {
  let now = 0, tick = null;
  const shown = {visible: true};
  const root = {innerHTML: '', hidden: false, listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; }, setAttribute() {},
    getClientRects: () => (shown.visible ? [{}] : []), querySelector: () => ({classList: {add() {}, remove() {}}})};
  const nodes = {};
  const state = {currentSave: 'save', simulationRunning: true, teams: [{id: 'team_bos', abbrev: 'BOS'}], home: {game_settings: {}}, data: {}};
  const context = vm.createContext({state, document: {getElementById: () => nodes.root || null, createElement: () => root, body: {append: (n) => { nodes.root = n; }}},
    window: {}, escapeHtml: String, escapeAttr: String, teamLabel: String, teamLogoSrc: () => '', requestSimulationStop() {},
    Date: {now: () => now}, setInterval: (fn) => { tick = fn; return 1; }, clearInterval: () => { tick = null; }});
  vm.runInContext(read('app-sim-watch.js'), context);
  const pass = (ms) => { for (let t = 0; t < ms; t += 200) { now += 200; tick?.(); } };
  return {context, root, state, shown, pass};
}

test('an offer notice has no close button and leaves by itself after its time on screen', () => {
  const {context, root, pass} = clockWatch();
  context.showSimOfferNotices([{id: 'o1', team_id: 'team_bos', gets: [], gives: []}]);
  assert.doesNotMatch(root.innerHTML, /sim-notice-close|×/);
  assert.match(root.innerHTML, /class="sim-notice is-offer is-new"/);
  pass(8000);
  assert.match(root.innerHTML, /sent an offer/, 'still up after eight seconds');
  pass(2000);
  assert.equal(root.innerHTML, '', 'gone after its time and the fade');
  assert.equal(root.hidden, true);
});

test('a notice waits while it is hidden or the mouse is on it, and the one you chose to look at stays', () => {
  const {context, root, shown, pass} = clockWatch();
  context.showSimOfferNotices([{id: 'o1', team_id: 'team_bos', gets: [], gives: []}, {id: 'o2', team_id: 'team_bos', gets: [], gives: []}]);
  shown.visible = false;   // a pop-up is up
  pass(20000);
  assert.equal(root.innerHTML.split('sent an offer').length - 1, 2);
  shown.visible = true;
  root.listeners.pointerenter();
  pass(20000);
  assert.equal(root.innerHTML.split('sent an offer').length - 1, 2, 'held while the mouse is on them');
  root.listeners.pointerleave();
  context.onSimNoticeClick({target: {closest: (s) => (s === '[data-sim-offer-look]' ? {dataset: {index: '1'}} : null)}});
  pass(12000);
  assert.equal(root.innerHTML.split('sent an offer').length - 1, 1, 'the other one left');
  assert.match(root.innerHTML, /Stopping/);
  assert.doesNotMatch(root.innerHTML, /is-new/, 'redrawing does not slide it in again');
});


test('an agent\'s call stays up while the sim runs, then leaves by itself after a longer time', () => {
  const {context, root, state, pass} = clockWatch();
  context.showSimTalkNotices([{id: 't1', player_id: 'p1', name: 'Kasparas', talks: 'extension', what: 'he_called', date: '2034-09-07'}]);
  pass(20000);
  assert.match(root.innerHTML, /Kasparas's agent called/, 'held while days are played');
  state.simulationRunning = false;
  pass(19000);
  assert.match(root.innerHTML, /He is ready to talk again/, 'the sim stopped for it: it stays twenty seconds');
  pass(2000);
  assert.equal(root.innerHTML, '');
});
