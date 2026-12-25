// Home's pieces (2026-12-08): the Trade block and Trade wants tools with their Recommended lists, and the award races.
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

test('the Trade block tool: your assets, most valuable first, each with a button that puts it on the block or takes it off', () => {
  const {desk, state} = load();
  let html = desk.assetsMarkup();
  assert.deepEqual(names(html), ['p2', 'p3', 'p1'], 'by trade value');
  assert.match(html, /<span class="desk-count"><b>1<\/b> of 6 on your block<\/span>/);
  assert.match(html, /class="desk-button is-star" data-home-recommend="block">Recommended</, 'Recommended opens from the tool');
  assert.match(html, /data-block-find-trade="p3" data-block-kind="player" data-block-team="OKC"[^>]*>Find</, 'a listed asset can be shopped from here');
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
  assert.match(html, /<b>6<\/b> of 6 on your block/);
  assert.match(html, /data-desk-block="k4" data-desk-kind="pick" aria-pressed="false" disabled title="Your block holds 6">Add</);
  html = load(assets(), {simulationRunning: true}).desk.assetsMarkup();
  assert.doesNotMatch(html, /data-desk-block=/);
  assert.match(html, /<b class="desk-on">On block<\/b>/, 'what is listed still says so');
  html = load(assets({team: 'BOS'})).desk.assetsMarkup();
  assert.doesNotMatch(html, /data-desk-block=|data-home-recommend=/, 'another team\'s assets are read only');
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

test('the block and the wants are tools: the sidebar opens them, and Recommended is inside each', () => {
  const {desk} = load();
  assert.equal(typeof desk.openTool, 'function');
  assert.deepEqual({...desk.TOOLS}, {block: 'Trade block', wants: 'Trade wants'});
  assert.deepEqual({...desk.SCREENS}, {today: 'Today', team: 'Roster', bracket: 'Playoffs'}, 'Home is two screens, plus the bracket in the playoffs (the Office joined Roster on 2026-12-09; the storylines moved onto Today on 2026-12-10)');
  assert.match(desk.wantsMarkup(), /class="desk-button is-star" data-home-recommend="wants">Recommended</);
  const pages = read('card-pages.js');
  assert.doesNotMatch(pages, /pages-recommend/, 'no Recommended buttons in page headings');
  for (const tool of ['data-pages-trade="finder"', 'data-pages-trade="builder"', 'data-pages-tool="block"', 'data-pages-tool="wants"', 'data-pages-tool="rest"', 'data-pages-tool="hurt"']) assert.ok(pages.includes(tool), tool);
  for (const gone of ['data-pages-trade="market"', 'data-pages-tool="payroll"', 'data-pages-tool="ahead"', 'data-pages-tool="picks"', 'data-pages-tool="leaders"']) assert.ok(!pages.includes(gone), gone);
  assert.match(pages, /HomeDesk\?\.openTool\?\.\(/, 'the sidebar rows open the tools');
  const html = read('index.html');
  assert.match(html, /<script src="\/home-desk\.js\?v=[\w.-]+" defer><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\/home-pass\.css\?v=[\w.-]+"/);
});

test('the award races: every race as a small table, the coach and the executive, and the award teams', () => {
  const row = (id, name, more = {}) => ({player_id: id, player_name: name, team_abbrev: 'OKC', rank: 1, rank_change: null, previous_week_rank: null, stats: {overall: 90, defense: 88, points: 30.12, rebounds: 5, assists: 6.4, steals: 1.2, blocks: 0.8}, ...more});
  const staff = (name, more = {}) => ({player_id: null, player_name: name, name, team_abbrev: 'DET', stats: {wins: 38, losses: 12, wins_above_expected: 23.29}, ...more});
  const {desk, state} = load();
  assert.match(desk.awardsMarkup(), /Loading…/, 'before the data arrives');
  state.data.dashboardSummaryLeaders = {
    award_races: {
      MVP: [row('a', 'Shai Gilgeous-Alexander', {rank_change: 2, previous_week_rank: 3}), row('b', 'Nikola Jokić', {rank_change: -1, previous_week_rank: 1}), ...['c', 'd', 'e', 'f'].map((id) => row(id, `Player ${id}`))],
      DPOY: [row('w', 'Victor Wembanyama')], ROTY: [], SMOY: [row('s', 'Kel\'el Ware')], MIP: [row('m', 'Bones Hyland')],
      COTY: [staff('J.B. Bickerstaff'), staff('Mark Daigneault'), staff('Third Coach')],
      EOY: [staff('Trajan Langdon'), staff('User <GM>', {is_user: true, stats: {wins: 20, losses: 30, wins_above_expected: -4.6}})],
    },
    award_teams: {ALL_NBA: [[row('a', 'Shai Gilgeous-Alexander')], [row('b', 'Nikola Jokić')], []], ALL_DEF: [[row('w', 'Victor Wembanyama')], []], ALL_ROOKIE: [[], []]},
  };
  const html = desk.awardsMarkup();
  for (const race of ['MVP', 'DPOY', 'ROTY', 'SMOY', 'MIP', 'COTY', 'EOY', 'ALL_NBA', 'ALL_DEF', 'ALL_ROOKIE']) assert.ok(html.includes(`data-race="${race}"`), race);
  const mvp = html.split('data-race="MVP"')[1].split('</section>')[0];
  assert.equal((mvp.match(/class="desk-race-row/g) || []).length, 5, 'the top five');
  assert.match(mvp, /class="desk-race-row is-leader" data-dashboard-player-card="a" title="Shai Gilgeous-Alexander, OKC">/);
  assert.match(mvp, /<span class="desk-race-name">Gilgeous-Alexander<\/span>/, 'a surname in the narrow table, the full name as the tip');
  assert.match(mvp, /<span>PTS<\/span><span>REB<\/span><span>AST<\/span>/);
  assert.match(mvp, /title="PTS">30\.1</);
  assert.match(mvp, /class="desk-race-move is-up" title="Up 2 since last week">▲2</);
  assert.match(mvp, /class="desk-race-move is-down" title="Down 1 since last week">▼1</);
  const sixth = html.split('data-race="SMOY"')[0].split('<section').at(-1);
  assert.doesNotMatch(sixth, /has-moves/, 'no move column where the race keeps no weekly ranks');
  assert.match(html.split('data-race="ROTY"')[1].split('</section>')[0], /Starts with the season's first games\./);
  const coach = html.split('data-race="COTY"')[1].split('</section>')[0];
  assert.equal((coach.match(/class="desk-race-row/g) || []).length, 2, 'the top two');
  assert.match(coach, /<span class="desk-race-stat is-record">38–12<\/span><span class="desk-race-stat is-gap is-up" title="On pace for 23 more wins than expected">\+23</);
  assert.doesNotMatch(coach, /<button/, 'a coach has no player card');
  const executive = html.split('data-race="EOY"')[1].split('</section>')[0];
  assert.match(executive, /class="desk-race-row is-mine"[^>]*>[\s\S]*?User &lt;GM&gt;<em>You<\/em>/);
  assert.match(executive, /is-gap is-down" title="On pace for 5 fewer wins than expected">−5</);
  // A team: five names, and a pill for the second and third teams.
  const allNba = html.split('data-race="ALL_NBA"')[1].split('</section>')[0];
  assert.equal((allNba.match(/data-desk-team="ALL_NBA:\d"/g) || []).length, 3);
  assert.match(allNba, /data-desk-team="ALL_NBA:0" aria-pressed="true">1st</);
  assert.match(allNba, /<span class="desk-race-name">Shai Gilgeous-Alexander<\/span>/, 'full names here');
  state.homeAwardTeam = {ALL_NBA: 1};
  assert.match(desk.awardsMarkup().split('data-race="ALL_NBA"')[1].split('</section>')[0], /aria-pressed="true">2nd<[\s\S]*Nikola Jokić/);
  assert.match(html, /data-pages-leaders>League leaders</);
  // Older data (the three first races only) still draws.
  state.data.dashboardSummaryLeaders = {award_races: {MVP: [row('a', 'A B')], DPOY: [], ROTY: []}};
  const old = desk.awardsMarkup();
  assert.equal((old.match(/<section class="desk-race/g) || []).length, 3);
});

test('the Awards tab of the storylines: a line for each award, the next three bulleted under a drop-down, five for a team (user, 2026-12-09)', () => {
  const row = (id, name, more = {}) => ({player_id: id, player_name: name, team_abbrev: 'OKC', rank: 1, headshot_url: '', stats: {overall: 90, defense: 88, points: 30.12, rebounds: 8.4, assists: 5.1, steals: 1.2, blocks: 0.8}, ...more});
  const staff = (name, more = {}) => ({player_id: null, player_name: name, name, team_abbrev: 'DET', stats: {wins: 38, losses: 12, wins_above_expected: 23.29}, ...more});
  const {desk, state} = load();
  assert.match(desk.awardLinesMarkup(), /Loading…/, 'before the data arrives');
  state.data.dashboardSummaryLeaders = {
    award_races: {
      MVP: ['a', 'b', 'c', 'd', 'e', 'f'].map((id, index) => row(id, `Player ${id.toUpperCase()}`, {rank: index + 1})),
      DPOY: [row('w', 'Victor Wembanyama')], ROTY: [],
      COTY: [staff('J.B. Bickerstaff'), staff('Mark Daigneault'), staff('Third Coach'), staff('Fourth Coach'), staff('Fifth Coach')],
    },
    award_teams: {ALL_NBA: [['a', 'b', 'c', 'd', 'e'].map((id) => row(id, `Name ${id}`)), [row('f', 'Second Teamer')], []], ALL_DEF: [[row('w', 'Victor Wembanyama')]]},
  };
  const html = desk.awardLinesMarkup();
  const lines = (code) => html.split(`data-award="${code}"`)[1].split(/<\/details>|<\/div>/)[0];
  const mvp = lines('MVP');
  assert.match(html, /<details class="aw-race" data-award="MVP"/, 'a drop-down');
  assert.match(mvp, /<summary>[\s\S]*Player A/, 'the leader is on the line');
  assert.equal((mvp.match(/<li>/g) || []).length, 3, 'the next three, not the whole top five');
  assert.match(mvp, /Player B[\s\S]*Player C[\s\S]*Player D/);
  assert.doesNotMatch(mvp, /Player E/);
  assert.match(mvp, /<b>30\.1<\/b><small>pts<\/small>/, 'with the numbers the award is judged on');
  assert.match(lines('DPOY'), /Nobody else yet/, 'a race with one name still draws');
  assert.match(html.split('data-award="ROTY"')[1].split('</div>')[0], /Starts with the season's first games/);
  assert.equal((lines('COTY').match(/<li>/g) || []).length, 3, 'a coach race: the leader, then three');
  assert.match(lines('COTY'), /38–12/);
  const team = lines('ALL_NBA');
  assert.equal((team.match(/<li>/g) || []).length, 5, 'a team is five bullets');
  assert.equal((team.match(/data-desk-team="ALL_NBA:\d"/g) || []).length, 3, 'with the 1st, 2nd and 3rd teams to pick');
  assert.match(team, /1st team/);
  state.homeAwardTeam = {ALL_NBA: 1};
  assert.match(desk.awardLinesMarkup().split('data-award="ALL_NBA"')[1], /2nd team[\s\S]*Second Teamer/);
  assert.doesNotMatch(lines('ALL_DEF'), /data-desk-team/, 'one team needs no picker');
  assert.match(html, /data-pages-leaders>League leaders</, 'the League leaders button moved with the races');
  // Where a drop-down was left stays through redraws.
  state.homeAwardOpen = new Set(['MVP']);
  assert.match(desk.awardLinesMarkup().split('data-award="MVP"')[1].split('>')[0], /open/);
  const front = read('home-front.js');
  assert.match(front, /homeStories\.filter === "award" && globalThis\.HomeDesk\?\.awardLinesMarkup/, 'the Awards tab draws the races, not an empty list');
});

test('Home is one page that scrolls sideways: no screen buttons and no snapping (user, 2026-12-08, night)', () => {
  const desk = read('home-desk.js');
  assert.doesNotMatch(desk, /data-home-jump/, 'the Today / Roster / League / Office buttons are gone');
  assert.doesNotMatch(desk, /scroll-snap|\brest\(/, 'nothing pulls the strip to a screen while you scroll');
  // UI notes Dec 11 (note 31): clicking a list to scroll it brings that list's screen fully into view, on that click only.
  assert.match(desk, /function snapTo\(el\) \{/);
  assert.match(read('card-pages.js'), /globalThis\.HomeDesk\?\.snapTo\?\.\(list\)/);
});

test('Home\'s staff are a column of cells with the grade drawn as a range; Your job sits above Last game on Today', () => {
  const cards = read('app-season-cards.js');
  assert.match(cards, /<li><button type="button" class="hstaff-cell" data-dashboard-staff-card=/);
  assert.match(cards, /dash\.staff_grade_spreads/, 'the league range comes with the dashboard');
  assert.match(cards, /hstaff-box[\s\S]*hstaff-median[\s\S]*hstaff-dot/, 'middle half, middle one, and him');
  const sv = fs.readFileSync(path.join(gui, '../save.py'), 'utf8');
  assert.match(sv, /"staff_grade_spreads": league_grade_spreads\(save\.get\("staff_slots", \[\]\)\)/);
  assert.match(read('home-front.js'), /\[job \+ boxScore\(st, mine\), stories\(st, mine\), standings\(league, mine\)\]/);
  assert.match(read('executives.js'), /inline \? `<div class="ex ex-inline">/);
  assert.match(read('card-pages.js'), /card\("home-staff", \{bare: true, fill: true\}\)/);
  assert.ok(require('./app_source.cjs')().includes('sortedRows.slice(0, options.limit || 10)'), 'the board shows its best ten on Home');
});
