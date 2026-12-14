// Trade help (PASS2-1213): "Send <player> elsewhere" routes and "Find pick years" options, drawn from the server's
// answer. Salary relief first, the offer as it stands listed above the routes, money tinted by direction, and every
// "Use this" tied to its own route.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');

function load() {
  const context = {state: {home: {save: {user_team: {id: 'team_was'}}}}, userTeam: () => 'WAS', teamLabel: (team) => String(team).replace('team_', '').toUpperCase(), console};
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(gui, 'trade-help.js'), 'utf8'), context);
  return context.TradeHelp;
}

const route = (group, team, extra = {}) => ({group, kind: 'requires_compensation', team, returns: [], cost: [], cost_picks: [], return_picks: [],
  net_salary: -8.7e6, net_salary_next: -9e6, salary_text: '−$8.7M', salary_next_text: '−$9.0M', roster_after: 15, legs: [], ...extra});

test('routes: the offer as it stands first, then no player back, then a player back', () => {
  const help = load();
  const html = help.redirectMarkup({status: 'found', original: {net_salary: 3.8e6, net_salary_next: -0.2e6, salary_text: '+$3.8M', salary_next_text: '−$0.2M', roster_after: 16},
    routes: [route('player_back', 'NYK', {kind: 'takes_cheaply', net_salary: -2.7e6, salary_text: '−$2.7M'}),
      route('salary_relief', 'UTA', {cost: [{label: '2033 R1 WAS', league_value: 38.5}], cost_picks: [{label: '2033 R1 WAS', range_text: 'likely #18-29'}]})],
    no_suitor: [{reason: 'Over the tax', teams: ['ATL', 'CHA']}]});
  const order = ['As offered', 'No player back', 'UTA', 'A player back', 'NYK'].map((text) => html.indexOf(text));
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'salary relief is listed before a player back');
  assert.match(html, /2033 R1 WAS <span class="th-range">likely #18-29<\/span>/);
  assert.match(html, /th-money g-accent is-up">\+\$3\.8M/);
  assert.match(html, /th-money g-accent is-down">−\$8\.7M/);
  assert.equal((html.match(/data-th-use="(\d+)"/g) || []).length, 2);
  assert.ok(html.indexOf('data-th-use="1"') < html.indexOf('data-th-use="0"'), "UTA keeps its own index though it is drawn first");
  assert.match(html, /Over the tax:<\/span> ATL, CHA/);
});

test('no route: the reason, and no table', () => {
  const help = load();
  const html = help.redirectMarkup({status: 'partner_refuses', text: "NOP doesn't take this deal as it stands, so no reroute can work.", routes: [], no_suitor: []});
  assert.match(html, /doesn(?:'|&#39;)t take this deal/);
  assert.doesNotMatch(html, /<table/);
});

test('pick years: each change, every team\'s answer, the cost change, one Use this per option', () => {
  const help = load();
  const html = help.yearsMarkup({status: 'found', original: {refusals: [{team: 'NOP'}]}, proposals: [{
    changes: [{team: 'MIL', out: '2037 R1 WAS', in: '2034 R1 WAS'}, {team: 'NOP', out: '2034 R1 WAS', in: '2036 R1 WAS'}],
    picks: [{label: '2034 R1 WAS', range_text: 'likely #15-29'}, {label: '2036 R1 WAS', range_text: 'likely #7-29'}],
    teams: [{team: 'MIL', accepted: true}, {team: 'NOP', accepted: true}], cost_change: 1.9, legs: []}]});
  assert.match(html, /2034 R1 WAS/);
  assert.match(html, /likely #7-29/);
  assert.match(html, /Costs 1\.9 more/);
  assert.equal((html.match(/data-th-use=/g) || []).length, 1);
});

test('incoming players: only the ones coming to the GM', () => {
  const help = load();
  const two = help.incomingPlayers({proposal: {from_team_id: 'team_was', to_team_id: 'team_min',
    from_assets: [{kind: 'player', id: 'p-out', name: 'Vince Williams Jr.'}], to_assets: [{kind: 'player', id: 'p-in', name: 'Donte DiVincenzo'}, {kind: 'pick', id: 'k'}]}});
  assert.deepEqual(two.map((p) => p.id), ['p-in']);
  const multi = help.incomingPlayers({proposal: {transfers: [{from_team_id: 'team_min', to_team_id: 'team_was', assets: [{kind: 'player', value: 'p-a'}]},
    {from_team_id: 'team_min', to_team_id: 'team_uta', assets: [{kind: 'player', value: 'p-b'}]}]}});
  assert.deepEqual(multi.map((p) => p.id), ['p-a']);
});
