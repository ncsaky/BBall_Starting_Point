// The record book (RECORD-BOOK, 2026-11-30; a pop-up from the Storylines heading since 2026-12-10): it draws only what
// the record_book action returns.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const source = fs.readFileSync(path.join(gui, 'record-book.js'), 'utf8');

const state = () => ({currentSave: 'save_1', home: {save: {season: '2028-29', phase: 'regular_season'}}});
function load(st = state()) {
  const context = {window: {}, state: st, teamLogoSrc: (abbrev) => `/logos/${abbrev}.svg`};
  vm.createContext(context);
  vm.runInContext(source, context);
  return {page: context.window.RecordBook, st};
}
const ref = (abbrev, id = `team_${abbrev.toLowerCase()}`) => ({id, abbrev, name: abbrev});
const season = (label, wins, losses, rank, result, seed = 1, team = ref('BOS')) => ({season: label, team, wins, losses, win_pct: wins / (wins + losses), seed, rank, result});

function book() {
  const bos = ref('BOS');
  const lal = ref('LAL');
  return {
    season: '2028-29', seasons: ['2026-27', '2027-28'], user_team_id: 'team_bos',
    champions: [
      {season: '2027-28', champion: lal, wins: 66, losses: 16, seed: 1, runner_up: ref('NYK'), series: '4–3', finals_mvp: {kind: 'player', id: 'p_big', name: 'Bo Big', team: lal}},
      {season: '2026-27', champion: bos, wins: 60, losses: 22, seed: 1, runner_up: lal, series: '4–2', finals_mvp: {kind: 'player', id: 'p_star', name: 'Ada Star', team: bos}},
    ],
    titles: [{team: bos, titles: 1, seasons: ['2026-27']}, {team: lal, titles: 1, seasons: ['2027-28']}],
    award_types: [
      {code: 'MVP', label: 'Most Valuable Player', short: 'MVP', team_award: false, kind: 'player'},
      {code: 'COY', label: 'Coach of the Year', short: 'Coach', team_award: false, kind: 'coach'},
      {code: 'ALL_NBA', label: 'All-NBA', short: 'All-NBA', team_award: true, kind: 'player'},
    ],
    awards: [
      {season: '2027-28', code: 'MVP', group: 'MVP', label: 'Most Valuable Player', kind: 'player', id: 'p_big', name: 'Bo Big', team: lal, line: {pts: 31, reb: 12.4, ast: 3.1}},
      {season: '2026-27', code: 'MVP', group: 'MVP', label: 'Most Valuable Player', kind: 'player', id: 'p_star', name: 'Ada Star', team: bos, line: {pts: 30.1, reb: 8, ast: 6.2}},
      {season: '2027-28', code: 'COY', group: 'COY', label: 'Coach of the Year', kind: 'coach', id: 'coach_1', name: 'Cal Coach', team: bos, line: {}},
      {season: '2026-27', code: 'ALL_NBA_1', group: 'ALL_NBA', label: 'All-NBA First Team', team_rank: 'First', kind: 'player', id: 'p_star', name: 'Ada Star', team: bos, line: {pts: 30.1}},
    ],
    franchises: [
      {team: bos, seasons: [season('2027-28', 30, 52, 4, 'Lost in conference finals', 2), season('2026-27', 60, 22, 6, 'Won title')], titles: 1, finals: 1, playoffs: 2, title_seasons: ['2026-27'],
        best: season('2026-27', 60, 22, 6, 'Won title'), worst: season('2027-28', 30, 52, 4, 'Lost in conference finals', 2),
        career_leaders: [{player_id: 'p_star', name: 'Ada Star', seasons: 2, games: 150, points: 4400, rebounds: 950, assists: 1100}, {player_id: 'p_two', name: 'Two Guard', seasons: 2, games: 160, points: 2000, rebounds: 300, assists: 2000}],
        season_leaders: [{player_id: 'p_star', name: 'Ada Star', season: '2026-27', games: 80, points: 2400, rebounds: 500, assists: 600}]},
      {team: lal, seasons: [season('2027-28', 66, 16, 6, 'Won title', 1, lal)], titles: 1, finals: 2, playoffs: 2, title_seasons: ['2027-28'], best: null, worst: null, career_leaders: [], season_leaders: []},
    ],
    league: {
      player_seasons: [
        {player_id: 'p_big', name: 'Bo Big', season: '2027-28', team: lal, games: 82, points: 31.7, rebounds: 13.4, assists: 3, steals: 1, blocks: 2.5, fg3m: 0},
        {player_id: 'p_star', name: 'Ada Star', season: '2026-27', team: bos, games: 80, points: 30, rebounds: 6.3, assists: 7.5, steals: 1.2, blocks: 0.4, fg3m: 3.1},
      ],
      best_teams: [season('2027-28', 66, 16, 6, 'Won title', 1, lal)],
      worst_teams: [season('2026-27', 20, 62, 0, 'Missed playoffs', null, ref('DEN'))],
    },
    resume: {team: bos, seasons: [season('2027-28', 30, 52, 4, 'Lost in conference finals', 2), season('2026-27', 60, 22, 6, 'Won title')],
      totals: {seasons: 2, wins: 90, losses: 74, win_pct: 0.549, playoffs: 2, finals: 1, titles: 1},
      awards: [{season: '2027-28', code: 'COY', group: 'COY', label: 'Coach of the Year', kind: 'coach', id: 'coach_1', name: 'Cal Coach', team: bos, line: {}}]},
    faces: {p_star: '/faces/ada.png'},
  };
}
function ready(value = book()) {
  const loaded = load();
  loaded.page.set(value, loaded.page.keyOf(loaded.st));
  return loaded.page;
}
const rowsOf = (html, id) => (html.split(`data-rb-table="${id}"`)[1] || '').split('</tbody>')[0].split('<tr').slice(2);

test('a new save says the book is empty and shows nothing invented', () => {
  const page = ready({...book(), seasons: [], champions: [], titles: [], awards: [], award_types: []});
  const html = page.markup();
  assert.match(html, /No finished seasons yet/);
  assert.doesNotMatch(html, /rb-table/);
});

test('nothing is drawn from an answer for another save or phase', () => {
  const {page} = load();
  page.set(book(), 'save_1|2027-28|regular_season');
  assert.doesNotMatch(page.markup(), /rb-table/);
});

test('champions: newest first, a banner for each team with titles, your titles marked', () => {
  const page = ready();
  const html = page.markup();
  assert.match(html, /data-rb-view="champions" aria-pressed="true"/);
  const rows = rowsOf(html, 'champions');
  assert.equal(rows.length, 2);
  assert.match(rows[0], /LAL/);
  assert.match(rows[1], /class="is-mine"/);
  assert.equal((html.match(/class="rb-banner[ "]/g) || []).length, 2);
  assert.match(html, /\/faces\/ada\.png/, 'a player with a picture shows it');
  assert.match(html, /rb-face is-logo/, 'a player without one shows his team logo, never a blank');
});

test('every table sorts: a heading click flips the order, a new column starts high to low', () => {
  const page = ready();
  page.markup();
  page.resort('champions', 'season');
  let rows = rowsOf(page.markup(), 'champions');
  assert.match(rows[0], /2026-27/, 'the active column flips');
  page.resort('champions', 'record');
  rows = rowsOf(page.markup(), 'champions');
  assert.match(rows[0], /66–16/, 'a number column starts high to low');
  assert.match(page.markup(), /data-rb-sort="champions:record">Record<i aria-hidden="true">▼<\/i>/);
});

test('awards: one award at a time; a coach award names the coach; team awards show which team', () => {
  const page = ready();
  page.ui.view = 'awards';
  let html = page.markup();
  assert.equal(rowsOf(html, 'awards').length, 2);
  assert.match(html, />31\.0</, 'per-game numbers keep one decimal');
  page.ui.award = 'COY';
  html = page.markup();
  assert.match(html, />Coach<i/);
  assert.match(html, /Cal Coach/);
  assert.doesNotMatch(html, />PTS</);
  page.ui.award = 'ALL_NBA';
  html = page.markup();
  assert.match(html, />All-NBA<i/, 'the award team is headed by the award, not taken for the club');
  assert.match(html, />First</);
});

test('franchises: the chosen team, its figures, seasons and leaders (career or single season)', () => {
  const page = ready();
  page.ui.view = 'franchises';
  let html = page.markup();
  assert.match(html, /<h3>BOS<\/h3>/);
  assert.equal(rowsOf(html, 'franchise-seasons').length, 2);
  assert.match(rowsOf(html, 'franchise-leaders')[0], /Ada Star/);
  page.resort('franchise-leaders', 'assists');
  assert.match(rowsOf(page.markup(), 'franchise-leaders')[0], /Two Guard/);
  page.ui.leaders = 'season';
  html = page.markup();
  assert.equal(rowsOf(html, 'franchise-leaders').length, 1);
  page.ui.team = 'team_lal';
  assert.match(page.markup(), /<h3>LAL<\/h3>/);
});

test('league records and your résumé', () => {
  const page = ready();
  page.ui.view = 'league';
  let html = page.markup();
  assert.match(rowsOf(html, 'league-players')[0], /Bo Big/);
  assert.match(rowsOf(html, 'league-players')[0], />0\.0</);
  assert.match(rowsOf(html, 'league-worst')[0], /DEN/);
  page.ui.view = 'resume';
  html = page.markup();
  assert.match(html, /90–74/);
  assert.match(html, />\.549</);
  assert.match(rowsOf(html, 'resume-awards')[0], /Cal Coach/);
});

test('it opens as a pop-up from the Storylines heading and asks the save once', async () => {
  const st = state();
  const asked = [];
  const context = {window: {}, state: st, teamLogoSrc: (abbrev) => `/logos/${abbrev}.svg`, renderModal: () => {}, savePayload: () => ({save: 'save_1'}),
    action: async (name) => { asked.push(name); return book(); }};
  vm.createContext(context);
  vm.runInContext(source, context);
  const page = context.window.RecordBook;
  page.open();
  assert.equal(st.modal.kind, 'teamWants');
  assert.equal(st.modal.title, 'Record book');
  assert.ok(st.modal.recordBook);
  assert.match(st.modal.body, /Opening the record book/);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.match(st.modal.body, /data-rb-table="champions"/, 'the answer fills the open pop-up');
  page.open();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(asked, ['record_book'], 'the same save, season and phase is not asked twice');
  const front = fs.readFileSync(path.join(gui, 'home-front.js'), 'utf8');
  assert.doesNotMatch(front, /front-book/, 'the record book is a sidebar tool now, not a button on Today (user, 2026-12-11)');
  const pagesSource = fs.readFileSync(path.join(gui, 'card-pages.js'), 'utf8');
  assert.match(pagesSource, /data-pages-tool="recordbook"[^\n]*"Record book"\]/, 'the sidebar lists the Record book tool');
  assert.match(pagesSource, /id === "recordbook"\) globalThis\.RecordBook\?\.open\?\.\(\)/, 'and the tool opens the pop-up');
  assert.match(fs.readFileSync(path.join(gui, 'index.html'), 'utf8'), /<script src="\/record-book\.js\?v=[^"]+" defer><\/script>/);
});

test('nothing in the pop-up ends in dots: names and results wrap, and cells clip instead of adding an ellipsis', () => {
  const css = fs.readFileSync(path.join(gui, 'record-book.css'), 'utf8');
  const popup = css.slice(css.indexOf('The record book pop-up'));
  assert.doesNotMatch(popup, /text-overflow: ellipsis/);
  assert.match(popup, /\.rb-book \.rb-name \{[^}]*white-space: normal/);
  assert.match(popup, /\.rb-book \.rb-table tbody td\.is-wrap \{ white-space: normal;/);
});
