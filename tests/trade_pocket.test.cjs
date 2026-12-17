// Pocketed deals (PASS6-PLAN, Dec 15): the Trade Room's Pocketed list, a restored deal's line and gone assets, the
// Builder's deal as it is pocketed, Redirect on an incoming player, and Home's month browsing with its marks.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (iso) => (iso ? `${months[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}` : '');

function loadPocket(state, extra = {}) {
  const context = {state, console, formatDashboardShortDate: shortDate, teamLogoSrc: (team) => `/logos/${team}.svg`, userTeam: () => 'WAS', ...extra};
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read('trade-pocket.js'), context);
  return context;
}

const deal = (id, title, status, extra = {}) => ({id, title, name: title, saved_on: '2034-12-16', teams: ['WAS', 'BKN'], partner: 'BKN', multi: false,
  gives: [{kind: 'player', id: 'p1', label: 'Bogoljub Marković'}], gets: [{kind: 'player', id: 'p2', label: 'Julian Reese'}],
  remind: false, remind_date: null, reminded_on: null, rules: 0, status, ...extra});

const pocketData = () => ({revision: 3, today: '2034-12-16', limit: 30, deals: [
  deal('d1', 'Reese for Markovic', {state: 'waiting', words: 'Legal from Dec 30', because: 'Julian Reese signed recently: he can be traded from Dec 30.', legal_from: '2034-12-30'}, {remind: true, remind_date: '2034-12-30'}),
  deal('d2', 'Old friend', {state: 'retired', words: 'Player retired', because: 'CJ McCollum has retired.'}, {saved_on: '2034-12-10', gets: [{kind: 'player', id: 'p9', label: 'CJ McCollum', gone: true}]}),
  deal('d3', 'Deal with BKN and PHI', {state: 'legal', words: 'Legal now', because: ''}, {saved_on: '2034-12-01', teams: ['WAS', 'BKN', 'PHI'], multi: true, reminded_on: '2034-12-05'}),
]});

test('the Pocketed list: one row a deal, newest first, status as a mark and plain words, gone assets struck through', () => {
  const {TradePocket} = loadPocket({currentSave: 's1', home: {save: {current_date: '2034-12-16'}}});
  const html = TradePocket.listMarkup(pocketData());
  const rows = html.match(/data-tp-row="([^"]+)"/g).map((row) => row.split('"')[1]);
  assert.deepEqual(rows, ['d1', 'd2', 'd3'], 'newest pocketed first');
  assert.match(html, /<span class="tp-status is-waiting"><i aria-hidden="true">◷<\/i>Legal from Dec 30<\/span>/);
  assert.match(html, /<span class="tp-status is-retired"><i aria-hidden="true">✕<\/i>Player retired<\/span>/);
  assert.match(html, /<span class="tp-status is-legal"><i aria-hidden="true">✓<\/i>Legal now<\/span>/);
  assert.match(html, /Julian Reese signed recently: he can be traded from Dec 30\./, 'the reason is in words');
  assert.match(html, /<s class="tp-gone"[^>]*>CJ McCollum<\/s>/, 'a gone asset stays in the list, struck through');
  assert.doesNotMatch(html, /tr-chip|class="chip/, 'no coloured chips');
  // The reminder: a switch and its day for a deal waiting on a date; the day it was sent once it went out.
  assert.match(html, /<input type="checkbox" data-tp-remind="d1" checked \/><span>Dec 30<\/span>/);
  assert.match(html, /Sent Dec 5/);
  // Every row restores; every row can be removed; teams other than yours, each as logo and abbreviation.
  assert.equal((html.match(/data-tp-restore="d\d"/g) || []).length, 6, 'the name and the Restore button');
  assert.equal((html.match(/data-tp-remove="d\d"/g) || []).length, 3);
  assert.match(html, /<img class="tp-logo" src="\/logos\/PHI\.svg" alt="" \/><b>PHI<\/b>/);
  assert.doesNotMatch(html, /<b>WAS<\/b>/, 'your own team is not listed against itself');
  assert.match(html, /3 of 30/);
});

test('the list sorts by its headings, with the sorted one marked by a small triangle', () => {
  const {TradePocket} = loadPocket({currentSave: 's1', home: {save: {current_date: '2034-12-16'}}});
  const html = TradePocket.listMarkup(pocketData());
  for (const key of ['title', 'teams', 'status', 'saved']) assert.match(html, new RegExp(`data-tp-sort="${key}"`));
  assert.match(html, /data-tp-sort="saved" tabindex="0" aria-sort="descending">Pocketed<span class="tp-arrow" aria-hidden="true">▼<\/span>/);
  assert.match(TradePocket.listMarkup({deals: [], limit: 30}), /No pocketed deals yet\./);
});

test('a restored deal: the legality line in the list\'s words, both reasons when it is not legal', () => {
  const {TradePocket} = loadPocket({currentSave: 's1', home: {save: {current_date: '2034-12-16'}}});
  assert.equal(TradePocket.legalityStatus({state: 'waiting', legal_from: '2035-02-03', reasons: [{kind: 'hold', text: 'He can be traded from Feb 3.'}]}).words, 'Legal from Feb 3');
  const no = TradePocket.legalityStatus({state: 'illegal', reasons: [{kind: 'hold', text: 'Reese can be traded from Dec 30.'}, {kind: 'salary', text: "Salaries don't match."}]});
  assert.equal(no.words, 'Not legal');
  assert.equal(no.because, "Salaries don't match. Reese can be traded from Dec 30.", 'what must change first, then the date');
  assert.equal(TradePocket.legalityStatus({state: 'legal', reasons: []}).words, 'Legal now');
});

test('what is gone since pocketing shows on its own team\'s side, only for the save it was restored in', () => {
  const state = {currentSave: 's1', tradeTab: 'builder', tradePocketRestored: {id: 'd1', save: 's1', gone: [
    {kind: 'player', id: 'p9', team: 'BKN', label: 'Christoph Tilly', words: 'Christoph Tilly is now with CHI.'}]}};
  const {TradePocket} = loadPocket(state);
  assert.match(TradePocket.goneTiles('BKN'), /<s class="tp-gone-name">Christoph Tilly<\/s><span class="tp-gone-words">Christoph Tilly is now with CHI\.<\/span>/);
  assert.equal(TradePocket.goneTiles('WAS'), '');
  state.currentSave = 's2';
  assert.equal(TradePocket.goneTiles('BKN'), '', 'another save: nothing');
});

test('Pocket keeps the whole deal: every transfer with where it goes, and the pick conditions', () => {
  const rows = [{team: 'WAS', selected: [{kind: 'player', id: 'p1'}, {kind: 'pick', id: 'k1'}]},
    {team: 'BKN', selected: [{kind: 'player', id: 'p2'}]}, {team: 'PHI', selected: [{kind: 'player', id: 'p3'}]}];
  const routes = {'WAS:player:p1': 'BKN', 'WAS:pick:k1': 'PHI', 'BKN:player:p2': 'PHI', 'PHI:player:p3': 'WAS'};
  const {TradePocket} = loadPocket({currentSave: 's1', tradePartner: 'BKN', tradeAdditionalTeams: ['PHI']}, {
    tradeWorkspaceParticipants: () => rows,
    tradeAssetDestination: (team, asset) => routes[`${team}:${asset.kind}:${asset.id}`],
    tradePickRulesRequest: () => [{pick_id: 'k1', type: 'protected_pick', from: 1, through: 4, fallback_pick_ids: []}],
  });
  const built = JSON.parse(JSON.stringify(TradePocket.builderDeal()));
  assert.deepEqual(built.transfers, [
    {from_team_id: 'WAS', to_team_id: 'BKN', assets: [{kind: 'player', value: 'p1'}]},
    {from_team_id: 'WAS', to_team_id: 'PHI', assets: [{kind: 'pick', value: 'k1'}]},
    {from_team_id: 'BKN', to_team_id: 'PHI', assets: [{kind: 'player', value: 'p2'}]},
    {from_team_id: 'PHI', to_team_id: 'WAS', assets: [{kind: 'player', value: 'p3'}]},
  ]);
  assert.equal(built.pick_rules[0].type, 'protected_pick');
  assert.deepEqual(built.extra_teams, ['PHI']);
});

test('Redirect on an incoming player: the search when it can run, the reason when it can\'t', () => {
  const context = {state: {tradeAdditionalTeams: [], selectedTo: []}, userTeam: () => 'WAS', shortDate, console};
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read('trade-help.js'), context);
  const help = context.TradeHelp;
  assert.match(help.redirectControl({kind: 'player', id: 'p2', name: 'Julian Reese'}), /<button type="button" class="tr-text-button th-redirect" data-th-redirect="p2"[^>]*>Send elsewhere<\/button>/);
  assert.equal(help.redirectControl({kind: 'pick', id: 'k1'}), '', 'players only');
  assert.equal(help.redirectBlocked({kind: 'player', id: 'p2', name: 'Julian Reese'}), '');
  assert.equal(help.redirectBlocked({kind: 'player', id: 'p2', name: 'Julian Reese', trade_hold: {until: '2034-12-30'}}),
    "Julian Reese can't be traded until Dec 30, so he can't be sent on to another team either.");
  context.state.tradeAdditionalTeams = ['PHI'];
  assert.match(help.redirectBlocked({kind: 'player', id: 'p2'}), /more teams/);
});

test('the pieces are wired in: scripts, the tab, the Builder hooks, the incoming row and the actions', () => {
  const index = read('index.html');
  assert.match(index, /<script src="\/trade-pocket\.js\?v=[^"]+" defer><\/script>/);
  assert.match(index, /href="\/trade-pocket\.css\?v=/);
  assert.ok(index.indexOf('/trade-help.js') < index.indexOf('/trade-pocket.js'));
  const trades = read('app-trades.js');
  assert.match(trades, /data-trade-pocket \$\{tab\(pocketed\)\}>Pocketed<\/button>/);
  assert.match(trades, /TradePocket\.render\(root\)/);
  assert.match(trades, /TradePocket\?\.afterBuilder\?\.\(body/);
  assert.match(trades, /TradePocket\?\.goneTiles\?\.\(team\)/);
  assert.match(read('app-trade-tiles.js'), /removeSide === "to" && !routeFrom[\s\S]{0,200}TradeHelp\?\.redirectControl\?\.\(asset\)/);
  const server = fs.readFileSync(path.join(gui, '../app_actions.py'), 'utf8');
  for (const name of ['trade_pocket', 'trade_pocket_restore', 'trade_pocket_calendar', 'trade_pocket_save', 'trade_pocket_update', 'trade_pocket_remove']) {
    assert.match(server, new RegExp(`"${name}"`));
  }
});

// ---------------------------------------------------------------- Home's month: ‹ › and Today, marks, stops

function monthCalendarCells(month) {
  const [year, mon] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, mon - 1, 1));
  const days = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  return [...Array(lead).fill({date: ''}), ...Array.from({length: days}, (_, i) => ({date: `${month}-${String(i + 1).padStart(2, '0')}`}))];
}

function loadFront(state) {
  const context = {window: {}, state, monthCalendarCells, formatDashboardShortDate: shortDate};
  vm.createContext(context);
  vm.runInContext(read('home-front.js'), context);
  return context.window.HomeFront;
}

const frontState = () => ({
  currentSave: 's1',
  home: {save: {current_date: '2026-12-25', user_team: {abbrev: 'OKC'}}, trade_deadline: {date: '2027-02-05'}},
  data: {statusDashboard: {last_games: []}, dashboardCalendar: {games: [{date: '2026-12-28', status: 'scheduled', away_team: 'PHI', home_team: 'OKC'}]}},
});
const calendarOf = (html) => html.slice(html.indexOf('front-block front-cal'));
const plan = {today: '2026-12-25',
  first_stop: {date: '2027-02-05', kind: 'trade_deadline', text: 'The sim stops at the trade deadline on Feb 5 first.'},
  stops: [{date: '2027-02-05', kind: 'trade_deadline'}, {date: '2027-04-13', kind: 'postseason'}],
  marks: [{date: '2027-01-10', kind: 'pocket', deal_id: 'd1', label: 'Your pocketed deal “Reese for Markovic” can be made from this day'},
    {date: '2027-02-05', kind: 'trade_deadline', label: 'Trade deadline'},
    {date: '2027-04-12', kind: 'season_end', label: 'Last day of the regular season'},
    {date: '2027-06-30', kind: 'free_agency', label: 'Free agency opens'}]};

test('Home\'s month pages ahead with ‹ ›, comes back with Today, and stops at the last marked month', () => {
  const state = frontState();
  const front = loadFront(state);
  let cal = calendarOf(front.markup());
  assert.match(cal, /<h2><span>December<\/span><span class="front-cal-nav">/);
  assert.match(cal, /data-cal-step="-1" aria-label="Previous month" disabled/, 'nothing before this month');
  assert.doesNotMatch(cal, /data-cal-step="0"/, 'no Today button on this month');
  front.calendarState.plan = plan;
  front.calendarState.planOf = 's1|2026-12-24';   // a plan read for another day is not used (review, Dec 15)
  front.stepMonth(1);
  assert.doesNotMatch(calendarOf(front.markup()), /front-cal-key is-pocket/);
  front.stepMonth(0);
  front.calendarState.planOf = 's1|2026-12-25';
  front.stepMonth(1);
  cal = calendarOf(front.markup());
  assert.match(cal, /<span>January<\/span>/);
  assert.match(cal, /class="front-cal-today" data-cal-step="0">Today<\/button>/);
  assert.match(cal, /data-cal-day="2027-01-10"[^>]*>[\s\S]*?<em class="front-cal-key is-pocket" title="Your pocketed deal “Reese for Markovic” can be made from this day">Deal<\/em>/);
  for (let i = 0; i < 12; i += 1) front.stepMonth(1);
  cal = calendarOf(front.markup());
  assert.match(cal, /<span>June<\/span>/, 'no further than the last marked month (free agency)');
  assert.match(cal, /data-cal-step="1" aria-label="Next month" disabled/);
  assert.match(cal, /<em class="front-cal-key" title="Free agency opens">Free agency<\/em>/);
  front.stepMonth(0);
  assert.match(calendarOf(front.markup()), /<span>December<\/span>/);
});

test('a day past the first stop is dimmed and says where the sim stops; a sim always shows its own month', () => {
  const state = frontState();
  const front = loadFront(state);
  front.calendarState.plan = plan;
  front.calendarState.planOf = 's1|2026-12-25';
  front.stepMonth(1);
  front.stepMonth(1);
  let cal = calendarOf(front.markup());
  assert.match(cal, /<span>February<\/span>/);
  assert.match(cal, /class="front-cal-day is-deadline" data-cal-day="2027-02-05" data-cal-ask="2027-02-05"/, 'the deadline itself can be simmed to');
  assert.match(cal, /class="front-cal-day is-beyond" data-cal-day="2027-02-06" data-cal-ask="2027-02-06" title="The sim stops on Feb 5 first"/);
  state.simulationRunning = true;
  cal = calendarOf(front.markup());
  assert.match(cal, /<span>December<\/span>/, 'a sim shows the month it is in');
  assert.doesNotMatch(cal, /front-cal-nav/, 'no paging while a sim runs');
  state.simulationRunning = false;
  assert.match(calendarOf(front.markup()), /<span>December<\/span>/, 'and it stays on today after the sim');
});
