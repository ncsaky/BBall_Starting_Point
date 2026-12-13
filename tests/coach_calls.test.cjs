// COACH-CALLS: the box score shows the coach's in-game calls (gui/game-night.js, gui/home-front.js): a mark and a line
// on the lead tracker for the big ones, and a dot on a player's minutes whose tip says why they moved.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const scope = { TEAM_BRAND_COLORS: { MIL: ['#00471B', '#EEE1C6'], MIA: ['#98002E', '#F9A01B'] }, teamLogoSrc: (a) => `/logos/${a}.svg` };
scope.globalThis = scope;
vm.createContext(scope);
vm.runInContext(read('game-night.js'), scope);
const GN = scope.GameNight;

const line = (name, team, calls, extra = {}) => ({
  player_id: name, player_name: name, team_abbrev: team, minutes: 24, starter: true, points: 10, rebounds: 4, assists: 3,
  steals: 1, blocks: 0, turnovers: 2, fgm: 4, fga: 9, fg3m: 1, fg3a: 3, ftm: 1, fta: 2, personal_fouls: 3, plus_minus: 3,
  coach_calls: calls, ...extra,
});
const box = (lines) => ({
  game_id: 'g1', game_date: '2026-11-03', away_score: 92, home_score: 120, overtime_periods: 0,
  away_team: { abbrev: 'MIL' }, home_team: { abbrev: 'MIA' },
  team_lines: [{ team_abbrev: 'MIL', points: 92 }, { team_abbrev: 'MIA', points: 120 }],
  player_lines: lines,
  flow: { periods: [[20, 30], [22, 30], [25, 30], [25, 30]], points: [[0, 0, 0], [1500, 40, 58], [2880, 92, 120]], length: 2880,
          lead_changes: 0, times_tied: 0, largest_lead: { away: 0, home: 28 } },
});

test("a player's minutes say why they moved, in plain words", () => {
  const row = line('Bam Adebayo', 'MIA', [['fouls', 1085, 3, 1440], ['rested', 2400, 24, null], ['cold', null, 3.4, null]]);
  assert.deepEqual([...GN.callNotes(row)], [
    'Sat 5:55 in foul trouble (3rd foul, 2nd quarter)',
    'Rested for good up 24 with 8:00 left',
    'Cold shooting night: about 3 minutes fewer',
  ]);
  const hurt = line('Tyler Herro', 'MIA', [['hurt', 1900, null, null], ['fouled_out', 2700, 6, null]], { in_game_injury: 'sprained ankle' });
  assert.deepEqual([...GN.callNotes(hurt)], ['Left hurt in the 3rd: sprained ankle', 'Fouled out with 3:00 left in the 4th']);
  // A rest in the last two minutes of a decided game is not worth a word; no calls, no dot.
  assert.deepEqual([...GN.callNotes(line('Kel', 'MIA', [['rested', 2800, 9, null]]))], []);
  // FIT-1213: a playoff coach's series adjustment shows on the player it targets, with its cost.
  assert.deepEqual([...GN.callNotes(line('Luka Doncic', 'LAL', [['trapped', null, 7, 3]]))],
    ['Trapped more since Game 3, the other coach\'s adjustment: 7 traps tonight, leaving his screener open on the roll']);
  assert.equal(GN.minutesMark(line('Kel', 'MIA', []), '24:00'), '24:00');
  assert.match(GN.minutesMark(row, '24:00'), /class="gn-min" title="Sat 5:55 in foul trouble[^"]*"[^>]*>24:00<i class="gn-call-dot"/);
});

test('the lead tracker marks the big calls and groups a blowout rest', () => {
  const lines = [
    line('Bam Adebayo', 'MIA', [['fouls', 1085, 3, 1440], ['rested', 2400, 24, null]]),
    line('Nikola Jović', 'MIA', [['rested', 2460, 25, null]]),
    line('Tim Hardaway Jr.', 'MIA', [['rested', 2500, 26, null]]),
    line('Pelle Larsson', 'MIA', [['fouls', 600, 2, 700]], { starter: false, minutes: 14 }),   // a short sit: no mark
    line('Giannis Antetokounmpo', 'MIL', [['fouled_out', 2600, 6, null]], { personal_fouls: 6 }),
  ];
  const calls = GN.bigCalls(box(lines), 'MIL');
  assert.deepEqual([...calls].map((c) => c.text), ['Adebayo · 3rd foul, sits 5:55', 'MIA rests Adebayo, Jović +1 · up 24', 'Antetokounmpo fouls out']);
  assert.deepEqual([...calls].map((c) => c.side), ['home', 'home', 'away']);
  const html = GN.body(box(lines));
  assert.equal((html.match(/class="gn-call" data-gn-call=/g) || []).length, 3);
  assert.match(html, /<ol class="gn-calls"[^>]*>.*Q2 5:55.*MIA rests Adebayo, Jović \+1 · up 24.*Q4 4:40.*Antetokounmpo fouls out/s);
  assert.equal((html.match(/gn-call-dot/g) || []).length, 5, 'every player with a call worth a word gets the dot in the box score tab');
});

test('a game without calls shows no list and no marks', () => {
  const html = GN.body(box([line('Bam Adebayo', 'MIA', undefined), line('Giannis Antetokounmpo', 'MIL', [])]));
  assert.doesNotMatch(html, /gn-calls|class="gn-call"|gn-call-dot/);
});

test("Today's last game carries the same dot", () => {
  const src = read('home-front.js');
  assert.match(src, /function minutesCell\(row\)[\s\S]*GameNight\?\.callNotes\?\.\(row\)/);
  assert.match(src, /\$\{overallCell\(row\)\}\$\{minutesCell\(row\)\}/);
  assert.match(read('home-front.css'), /\.front-box-min > i \{/);
});
