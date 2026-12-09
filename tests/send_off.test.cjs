// HALL-OF-FAME (2026-12-01): the farewell card, Hall of Fame plaques, the record book's Hall of Fame view and the
// slideshow's two new slides draw only what the stored careers hold.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function load(files, extra = {}) {
  const context = {window: {}, teamLogoSrc: (abbrev) => `/logos/${abbrev}.svg`, ...extra};
  context.globalThis = context;
  context.window = context;   // as in a browser, window is the global
  vm.createContext(context);
  for (const file of files) vm.runInContext(read(file), context);
  return context;
}

const career = (over = {}) => ({
  player_id: 'p_star', name: 'Ada Star', position: 'PG', headshot_url: '/faces/ada.png', first: '2014-15', last: '2030-31',
  seasons: 17, games: 1200, totals: {points: 30123, rebounds: 6000, assists: 9000, steals: 1500, blocks: 300},
  per_game: {ppg: 25.1, rpg: 5, apg: 7.5}, teams: [{abbrev: 'BOS', seasons: 12, first: '2014-15', last: '2025-26'}, {abbrev: 'LAL', seasons: 5, first: '2026-27', last: '2030-31'}],
  best: {season: '2019-20', team: 'BOS', games: 80, ppg: 31.2, rpg: 6, apg: 8.1, awards: ['MVP', 'ALL_NBA_1']},
  awards: [{code: 'MVP', count: 2, label: 'MVPs'}, {code: 'ALL_NBA', count: 9, label: 'All-NBA teams'}],
  titles: ['2023-24', '2028-29'], all_nba: 9, score: 140, left: '2030-31', inducted: 2034, ballot: 1,
  season_values: [['2014-15', 2], ['2019-20', 16.5], ['2023-24', 12], ['2028-29', 9], ['2030-31', -1]],
  ...over,
});

test('the farewell card: years, teams with their seasons, career numbers, titles in gold, the arc and the best season', () => {
  const {window} = load(['send-off.js']);
  const html = window.SendOff.card(career());
  assert.match(html, /2014–2031<span>17 seasons<\/span>/);
  assert.match(html, /\/logos\/BOS\.svg[^]*<b>BOS<\/b><small>12<\/small>/);
  assert.match(html, /<b>30,123<\/b><span>Points<\/span>/);
  assert.match(html, /<li class="is-title"><b style="color:var\(--gm-warn\)">2<\/b><span>Titles<\/span>/, 'titles first, in gold');
  assert.match(html, /<b>2<\/b><span>MVP<\/span>[^]*<b>9<\/b><span>All-NBA<\/span>/);
  assert.equal((html.match(/class="so-arc-bar/g) || []).length, 5, 'one bar a season');
  assert.equal((html.match(/class="so-arc-title"/g) || []).length, 2, 'a gold cap on each title season');
  assert.match(html, /so-arc-bar is-best/);
  assert.match(html, /so-arc-years"><span>2014-15<\/span><span>2030-31<\/span>/);
  assert.match(html, /MVP · All-NBA First/);
  assert.match(html, /\/faces\/ada\.png/);
});

test('a career without honours or a picture still draws: no empty Won row, the team logo stands in', () => {
  const {window} = load(['send-off.js']);
  const html = window.SendOff.card(career({awards: [], titles: [], headshot_url: null}));
  assert.doesNotMatch(html, /so-won/);
  assert.match(html, /so-face so-face-xl is-logo/);
});

test('a plaque shows at most three honours and opens the farewell from the record book', () => {
  const {window} = load(['send-off.js']);
  const html = window.SendOff.plaque(career({awards: [{code: 'MVP', count: 1, label: 'MVP'}, {code: 'ALL_NBA', count: 3, label: 'All-NBA teams'}, {code: 'DPOY', count: 1, label: 'Defensive Player of the Year'}]}));
  assert.match(html, /data-so-open="p_star"/);
  assert.equal((html.match(/<li/g) || []).length, 3);
  assert.doesNotMatch(window.SendOff.plaque(career(), {button: false}), /data-so-open/);
});

test('the slideshow draws the Hall of Fame class and a farewell', () => {
  const source = read('season-slideshow.js');
  assert.match(source, /farewell: "FAREWELLS"/);
  const context = load(['send-off.js']);
  // The two renderers only hand the slide to SendOff; check them by running the RENDER table's functions.
  const render = new Function('window', `${source.match(/hall_of_fame\(slide\) \{[^]*?\n    \},\n    send_off\(slide\) \{[^]*?\n    \},/)[0].replace(/^/, 'return {').replace(/,$/, '};')}`)(context.window);
  assert.match(render.hall_of_fame({members: [career(), career({player_id: 'p_two'})]}), /--ss-hall-count:2[^]*so-plaque[^]*so-plaque/);
  assert.match(render.send_off(career()), /so-card/);
});
