const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
function load(file) {
  const context = {console};
  context.window = context;
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read(file), context);
  return context;
}
const event = (id, kind, team, date) => ({id, kind: 'honor', date, details: {kind, team_id: team, player_id: 'p1', points: 31.5, wins: 3, losses: 1},
  activity_groups: [{subjects: [{id: 'p1', name: 'Jalen Brunson'}]}]});
const home = {save: {current_date: '2028-12-01', user_team: {id: 'team_was'}}, league_events: {events: [
  event('week', 'POTW', 'team_was', '2028-11-27'), event('month', 'POTM', 'team_was', '2028-12-01'),
  event('theirs', 'POTW', 'team_nyk', '2028-11-27'), event('old', 'POTW', 'team_was', '2028-11-06'),
]}};

test('only your recent winners not yet shown, the month first', () => {
  const {HonorMoment} = load('honor-moment.js');
  assert.deepStrictEqual(Array.from(HonorMoment.fresh(home, new Set()), (item) => item.id), ['month', 'week']);
  assert.deepStrictEqual(Array.from(HonorMoment.fresh(home, new Set(['month'])), (item) => item.id), ['week']);
});

test('the card names the award, the player and his line', () => {
  const {HonorMoment} = load('honor-moment.js');
  const html = HonorMoment.markup(Array.from(home.league_events.events.slice(0, 1)));
  assert.match(html, /Player of the Week/);
  assert.match(html, /Jalen Brunson/);
  assert.match(html, /31\.5 points · 3-1/);
});

test('the trophy case shows each in-season honor once, with its count', () => {
  const {PlayerBanner} = load('player-banner.js');
  const html = PlayerBanner.trophies({trophies: [{code: 'MVP', label: 'Most Valuable Player', season: '2027-28'},
    {code: 'POTM', label: 'Player of the Month', count: 3, when: ['December 2027', 'January 2028', 'February 2028']}]});
  assert.match(html, /Player of the Month ×3 · December 2027, January 2028, February 2028/);
  assert.match(html, /1 × Most Valuable Player, 3 × Player of the Month/);
});

test('the card and its style are on the page', () => {
  const index = read('index.html');
  assert.match(index, /honor-moment\.js\?v=/);
  assert.match(index, /honor-moment\.css\?v=/);
});
