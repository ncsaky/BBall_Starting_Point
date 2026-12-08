// Home's Trades screen (2026-12-08): "Your assets" beside the block, and the Recommended block and wants.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

const player = (id, name, value, more = {}) => ({id, name, position: 'SG', age: 27.4, ratings: {overall: 70}, trade_value: value, ...more});
const assets = (more = {}) => ({
  team: 'OKC',
  players: [player('p1', 'Low <Value>', 5), player('p2', 'Top Asset', 80, {age: 23.9}), player('p3', 'Middle Man', 30, {age: 31})],
  picks: [{id: 'k1', season: 2028, round: 1, original_team_abbrev: 'OKC', trade_value: 22, label: '2028 first'}],
  team_block_player_ids: ['p3'], team_block_pick_ids: [],
  block_recommendation: [{player_id: 'p3', name: 'Middle Man', score: 54, reasons: ['Older than the group you are building around']}, {player_id: 'gone', name: 'Traded Away', score: 40, reasons: ['x']}],
  ...more,
});

function load(data = assets(), more = {}) {
  const dashboard = {};
  const state = {data: {dashboard, assetsDesktop: data ? {payload: data, dashboard, key: 'k'} : null}, simulationRunning: false, ...more};
  const escape = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const context = {state, document: {addEventListener() {}, querySelector: () => null, querySelectorAll: () => []},
    escapeHtml: escape, escapeAttr: escape, teamLabel: (value) => value, userTeam: () => 'OKC', assetsContextKey: () => 'k',
    playerHeadshotMarkup: () => '<i class="face"></i>', playerNameWithInjuryMarkup: (row) => escape(row.name),
    compactRatingBar: (value) => `<u>${value}</u>`, blockValueBar: (value) => `<em data-value="${value}"></em>`,
    wantDescription: (row) => row.terms || ''};
  vm.createContext(context);
  vm.runInContext(read('home-desk.js'), context);
  return {desk: context.HomeDesk, state};
}
const names = (html) => [...html.matchAll(/class="desk-name" data-dashboard-player-card="(\w+)"/g)].map((match) => match[1]);

test('your assets: most valuable first, each with a button that puts it on the block or takes it off', () => {
  const {desk, state} = load();
  let html = desk.assetsMarkup();
  assert.deepEqual(names(html), ['p2', 'p3', 'p1'], 'by trade value');
  assert.match(html, /<h2><span>Your assets<\/span><small>1 of 6 on the block<\/small><\/h2>/);
  assert.match(html, /Low &lt;Value&gt;/, 'escaped');
  assert.match(html, /class="desk-row is-listed"[\s\S]*?data-desk-block="p3" data-desk-kind="player" data-desk-remove aria-pressed="true"[^>]*>On block</);
  assert.match(html, /data-desk-block="p2" data-desk-kind="player" aria-pressed="false" title="Put Top Asset on your block">Add</);
  assert.match(html, /data-desk-block="k1" data-desk-kind="pick" aria-pressed="false"[^>]*>Add</, 'picks too');
  assert.match(html, /aria-sort="descending"><button type="button" data-desk-sort="value">Value</, 'the sorted heading is marked');
  state.homeAssetsSort = {key: 'age', direction: 'asc'};
  html = desk.assetsMarkup();
  assert.deepEqual(names(html), ['p2', 'p1', 'p3'], 'every column sorts');
  assert.match(html, /<span>SG<\/span><span>23<\/span>/, 'ages are whole years');
});

test('a full block switches the Add buttons off; a sim or another team leaves no buttons', () => {
  const full = assets({team_block_player_ids: ['p1', 'p2', 'p3'], team_block_pick_ids: ['k1', 'k2', 'k3']});
  full.picks.push({id: 'k4', season: 2029, round: 2, trade_value: 3, label: '2029 second'});
  let html = load(full).desk.assetsMarkup();
  assert.match(html, /6 of 6 on the block/);
  assert.match(html, /data-desk-block="k4" data-desk-kind="pick" aria-pressed="false" disabled title="Your block holds 6">Add</);
  html = load(assets(), {simulationRunning: true}).desk.assetsMarkup();
  assert.doesNotMatch(html, /data-desk-block=/);
  assert.match(html, /<b class="desk-on">On block<\/b>/, 'what is listed still says so');
  html = load(assets({team: 'BOS'})).desk.assetsMarkup();
  assert.match(html, /<span>BOS assets<\/span>/);
  assert.doesNotMatch(html, /data-desk-block=/);
  assert.match(load(null).desk.assetsMarkup(), /Loading…/);
});

test('the recommended block: the players the server scored, each with its reason, accepted in one click', () => {
  const {desk} = load();
  let html = desk.blockBody(assets({team_block_player_ids: []}));
  assert.equal((html.match(/class="desk-rec-row"/g) || []).length, 1, 'a player no longer on the roster is left out');
  assert.match(html, /data-desk-rec-id="p3" checked/);
  assert.match(html, /<b>Middle Man<\/b><small>SG · 31<\/small>/);
  assert.match(html, /Older than the group you are building around/);
  assert.match(html, /data-desk-rec-apply="block">Use this block</);
  assert.match(html, /<span class="desk-rec-note"><\/span>/, 'nothing to replace on an empty block');
  assert.match(desk.blockBody(assets()), /This is your block now\./);
  assert.match(desk.blockBody(assets({team_block_player_ids: ['p1']})), /Replaces what is on your block now\./);
  html = desk.blockBody(assets({block_recommendation: []}));
  assert.match(html, /Nobody on your roster stands out as a player to shop right now\./);
  assert.doesNotMatch(html, /data-desk-rec-apply/);
  // The list is the engine's own (the score computer teams use for their blocks), sent with the team's assets.
  const server = fs.readFileSync(path.join(gui, '../app_actions.py'), 'utf8');
  assert.match(server, /"block_recommendation": team_block_recommendation\(active, team\["id"\]\) if team\["id"\] == user_team_id else \[\]/);
});

test('the recommended wants: a plain headline over the exact terms', () => {
  const {desk} = load();
  const html = desk.wantsBody({entries: [{id: 'old'}], roster: [], suggestions: [
    {id: 'ai_injury', terms: 'A guard, OVR >= 70'}, {id: 'ai_draft', quality: 'premium', terms: 'Firsts'}, {id: 'ai_draft', terms: 'Firsts'},
    {id: 'ai_youth', terms: 'Age <= 23'}, {id: 'ai_upgrade', terms: 'Starter'}, {id: 'ai_skill_range', terms: 'Range'}, {id: 'ai_skill_rim_deterrence', terms: 'Rim'},
  ]});
  for (const words of ['Cover for an injured player', 'Top first-round picks', 'First-round picks', 'A young player with room to grow', 'An upgrade in the rotation', 'More shooting', 'More rim protection']) assert.ok(html.includes(`<b>${words}</b>`), words);
  assert.match(html, /<small>A guard, OVR ≥ 70<\/small>/);
  assert.match(html, /<small>Age ≤ 23<\/small>/);
  assert.match(html, /Replaces the wants you have published\./);
  assert.match(html, /data-desk-rec-apply="wants">Use these wants</);
  assert.match(desk.wantsBody({suggestions: []}), /No wants to suggest right now\./);
});

test('the Recommended buttons and the Tools list are drawn by the pages module', () => {
  const pages = read('card-pages.js');
  assert.match(pages, /if \(\(item\.id === "team-block" \|\| item\.id === "team-wants"\) && page\.id === "home"\) \{[\s\S]*?recommend\.dataset\.homeRecommend = item\.id === "team-block" \? "block" : "wants";/);
  for (const tool of ['data-pages-trade="finder"', 'data-pages-trade="builder"', 'data-pages-trade="market"', 'data-pages-tool="payroll"', 'data-pages-tool="ahead"', 'data-pages-tool="picks"', 'data-pages-tool="leaders"']) assert.ok(pages.includes(tool), tool);
  const html = read('index.html');
  assert.match(html, /<script src="\/home-desk\.js\?v=[\w.-]+" defer><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\/home-pass\.css\?v=[\w.-]+"/);
});
