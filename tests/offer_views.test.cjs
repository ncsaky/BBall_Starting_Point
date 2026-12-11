// The offers pop-up's tick boxes (user, 2026-12-09): the same lines as Home's depth chart under every player in an offer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function load(state = {}) {
  const escape = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const calls = [];
  const context = {
    state: {currentSave: 's1', data: {dashboard: {current_date: '2026-12-16'}}, modal: {kind: 'tradeOffers'}, ...state},
    escapeHtml: escape, escapeAttr: escape, money: (value) => `$${Number(value).toFixed(1)}M`, shortSeasonLabel: (value) => String(value).slice(2),
    ratingInkColor: () => '#336699', PLAYER_ROLE_CHIPS: {Rollman: ['Roll man', 'big']}, savePayload: () => ({save: 's1'}),
    contractOptionFor: (asset, season) => (asset.option_by_year?.[season] ? {who: 'player', kind: 'player_option', season} : null),
    contractOptionMeaning: () => 'He picks', CSS: {escape: (value) => value}, setTimeout: (fn) => fn(),
    action: async (name, payload) => { calls.push([name, payload]); return {players: {}}; },
    document: {querySelectorAll: () => []},
    console,
  };
  vm.createContext(context);
  vm.runInContext(read('app-trade-tiles.js'), context);
  return {context, calls};
}

const asset = {kind: 'player', id: 'p1', name: 'Trae', overall: 80, ratings: {overall: 80, offense: 87, defense: 65}, primary_off_role: 'Rollman', primary_def_role: '',
  games: 20, points_per_game: 14.62, rebounds_per_game: 1.4, assists_per_game: 6.9, minutes_projection: 28,
  salary_by_year: {'2026-27': 49.5, '2027-28': 50.5}, option_by_year: {'2027-28': 'player_option'}};

test('the bar offers the depth chart\'s boxes (morale is left out: other teams keep it private)', () => {
  const {context} = load();
  const bar = vm.runInContext('offerViewsBar()', context);
  for (const view of ['minutes', 'ratings', 'roles', 'contracts', 'stats', 'outlook']) assert.ok(bar.includes(`data-offer-view="${view}"`), view);
  assert.ok(!bar.includes('morale') && !bar.includes('moves'));
  assert.match(bar, /data-offer-view="ratings" aria-pressed="true"/, 'ratings and stats start ticked');
  assert.match(bar, /data-offer-view="stats" aria-pressed="true"/);
  assert.match(bar, /data-offer-view="contracts" aria-pressed="false"/);
});

test('a ticked box adds its line under the player: ratings, stats, roles, minutes, contract by year with its option', () => {
  const {context} = load({offerViews: ['minutes', 'ratings', 'roles', 'contracts', 'stats']});
  context.asset = asset;
  const html = vm.runInContext('offerReadout(asset)', context);
  assert.match(html, /^<span class="tr-tile-readout" data-offer-asset="p1">/);
  assert.match(html, /data-offer-show="minutes"[\s\S]*<b>28<\/b><small>min a game<\/small>/);
  assert.match(html, /<small>OVR<\/small><b style="color:#336699">80<\/b>[\s\S]*<small>OFF<\/small><b[^>]*>87<\/b>[\s\S]*<small>DEF<\/small><b[^>]*>65<\/b>/);
  assert.match(html, /role-big">Roll man</);
  assert.match(html, /<small>26-27<\/small><b>\$49\.5M<\/b>[\s\S]*<small>27-28<\/small><b>\$50\.5M<\/b><em class="contract-option-words is-player-option"[^>]*>PO<\/em>/);
  assert.match(html, /<b>14\.6<\/b><small>pts<\/small><b>1\.4<\/b><small>reb<\/small><b>6\.9<\/b><small>ast<\/small>/);
  assert.ok(!html.includes('data-offer-show="outlook"'), 'unticked boxes draw nothing');
});

test('nothing ticked leaves the box empty (it is still there, so a tick can fill it in place); a player with no games says so', () => {
  const none = load({offerViews: []});
  none.context.asset = asset;
  assert.equal(vm.runInContext('offerReadout(asset)', none.context), '<span class="tr-tile-readout" data-offer-asset="p1"></span>');
  const fresh = load({offerViews: ['stats']});
  fresh.context.asset = {...asset, games: 0};
  assert.match(vm.runInContext('offerReadout(asset)', fresh.context), /No games yet/);
});

test('Outlook asks for each player once and shows the forecast when it arrives', async () => {
  const {context, calls} = load({offerViews: ['outlook']});
  context.asset = asset;
  assert.match(vm.runInContext('offerReadout(asset)', context), /<small>…<\/small>/, 'waiting');
  vm.runInContext('offerReadout(asset)', context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.filter(([name]) => name === 'team_outlook').length, 1, 'asked once, not once per draw');
  assert.deepEqual(Array.from(calls[0][1].player_ids), ['p1']);
});

test('the tile carries the box only inside the offers pop-up, and the server sends the facts it shows', () => {
  const tiles = read('app-trade-tiles.js');
  assert.match(tiles, /state\.modal\?\.kind === "tradeOffers" \|\| \(state\.modal\?\.kind === "tradeRoom" && \(state\.tradeTab === "finder" \? state\.tradeFinderView === "results" && !removeSide : state\.tradeView === "deal"\)\) \? offerReadout\(asset\) : ""/,
    'offers, the Trade Room\'s deal page (UI notes Dec 9, night) and the finder\'s results (UI notes Dec 10)');
  const trades = fs.readFileSync(path.join(gui, 'app-trades.js'), 'utf8');
  assert.match(trades, /view === "deal" && typeof offerViewsBar === "function" \? offerViewsBar\(\)/, 'the toggles sit in the deal page\'s steps row');
  assert.match(read('app-trades.js'), /return `<div class="trade-offers-list">\$\{offers\.length \? offerViewsBar\(\) : ""\}/);
  const py = fs.readFileSync(path.join(gui, '../app_actions.py'), 'utf8');
  for (const key of ['"primary_off_role": player.get("primary_off_role")', '"points_per_game": per_game_stat(save.get("player_season_stats", {}).get(asset_id, {}), "points")', '"minutes_projection": display_minutes_projection(player)'])
    assert.ok(py.includes(key), key);
});

test('stats keep moving while days are simmed: the per-day event carries the season line and the page copies it', () => {
  const py = fs.readFileSync(path.join(gui, '../save.py'), 'utf8');
  assert.match(py, /def simulation_rotation_progress[\s\S]*"points_per_game": per_game_stat\(season_stats\.get\(player\["id"\], \{\}\), "points"\)/);
  assert.match(read('app-sim.js'), /\["games", "points_per_game", "rebounds_per_game", "assists_per_game"\]/);
});
