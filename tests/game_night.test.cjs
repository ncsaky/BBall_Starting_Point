// Game night: the box score pop-up (gui/game-night.js and game-night.css).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const scope = {
  TEAM_BRAND_COLORS: { ATL: ['#E03A3E', '#C1D32F'], CHI: ['#CE1141', '#000000'], MIL: ['#00471B', '#EEE1C6'], BKN: ['#FFFFFF', '#6B7075'], SAS: ['#C4CED4', '#8A8D8F'] },
  teamLogoSrc: (abbrev) => `/logos/${abbrev}.svg`,
  dashboardTeamName: (abbrev) => ({ MIL: 'Milwaukee Bucks', ATL: 'Atlanta Hawks' })[abbrev] || abbrev,
};
scope.globalThis = scope;
vm.createContext(scope);
vm.runInContext(read('game-night.js'), scope);
const GN = scope.GameNight;

const player = (id, team, extra = {}) => ({
  player_id: id, player_name: `Player ${id}`, team_abbrev: team, team_id: `team_${team.toLowerCase()}`, minutes: 30, starter: false,
  points: 10, rebounds: 4, assists: 3, steals: 1, blocks: 0, turnovers: 2, fgm: 4, fga: 9, fg3m: 1, fg3a: 3, ftm: 1, fta: 2,
  offensive_rebounds: 1, defensive_rebounds: 3, personal_fouls: 2, plus_minus: 3, headshot_url: `/faces/${id}.png`, ...extra,
});
const teamLine = (team, extra = {}) => ({
  team_abbrev: team, team_id: `team_${team.toLowerCase()}`, points: 100, fga: 85, fgm: 38, fg3a: 33, fg3m: 12, fta: 20, ftm: 15,
  rebounds: 44, offensive_rebounds: 10, defensive_rebounds: 34, assists: 24, turnovers: 13, steals: 7, blocks: 5, personal_fouls: 19,
  off_rating: 105.3, rim_fga: 25, rim_fgm: 16, short_fga: 15, short_fgm: 6, mid_fga: 12, mid_fgm: 4, ...extra,
});
const box = (extra = {}) => ({
  game_id: 'g1', game_date: '2027-04-14', away_score: 94, home_score: 103, overtime_periods: 0, possessions: 96.2,
  away_team: { abbrev: 'MIL', id: 'team_mil' }, home_team: { abbrev: 'ATL', id: 'team_atl' },
  team_lines: [teamLine('ATL', { points: 103 }), teamLine('MIL', { points: 94 })],
  player_lines: [
    player('a1', 'MIL', { starter: true, points: 21 }), player('a2', 'MIL', { minutes: 0 }), player('a3', 'MIL', { plus_minus: null }),
    player('h1', 'ATL', { starter: true, points: 22 }), player('h2', 'ATL'),
  ],
  flow: { periods: [[27, 32], [19, 26], [26, 24], [22, 21]], points: [[0, 0, 0], [30, 0, 2], [60, 3, 2], [2880, 94, 103]], length: 2880, lead_changes: 2, times_tied: 1, largest_lead: { away: 1, home: 18 } },
  context: { kind: 'play_in', conference: 'East', stake: 'to stay alive' },
  factors: { away: { efg: 45.7, tov: 13.4, oreb: 37.0, ftr: 12.0 }, home: { efg: 49.4, tov: 7.7, oreb: 17.4, ftr: 21.6 },
    league: Object.fromEntries(['efg', 'tov', 'oreb', 'ftr'].map((k) => [k, { low: 5, q1: 10, median: 15, q3: 20, high: 60, min: 0, max: 80 }])), games: 2460 },
  ...extra,
});

test('the summary has the score, line score, lead tracker and the four cards', () => {
  const html = GN.body(box());
  assert.match(html, /Milwaukee Bucks/);
  assert.match(html, /gn-team is-home is-winner/);
  assert.match(html, /Apr 14 · East play-in · 9 vs 10/);
  assert.match(html, /<table class="gn-linescore">/);
  assert.match(html, /<td class="gn-total">103<\/td>/);
  assert.match(html, /Lead tracker/);
  assert.match(html, /Top performers/);
  assert.match(html, /Four factors/);
  assert.match(html, /Shots by area/);
  assert.match(html, /16-25<\/span><b>64%<\/b>/);       // rim makes and rate
  assert.match(html, /Team stats/);
  assert.match(html, /role="tablist"/);
});

test('a game without its scoring record closes up: no line score, no lead tracker', () => {
  const html = GN.body(box({ flow: null }));
  assert.doesNotMatch(html, /gn-linescore/);
  assert.doesNotMatch(html, /Lead tracker/);
  assert.match(html, /gn-summary"/);
});

test('a game without shot areas has no shots card, never an estimate', () => {
  const lines = [teamLine('ATL', { rim_fga: undefined }), teamLine('MIL', { rim_fga: undefined })];
  assert.doesNotMatch(GN.body(box({ team_lines: lines })), /Shots by area/);
});

test('box score tab: starters, bench, did-not-play, totals; untracked plus-minus is a dash', () => {
  const html = GN.body(box());
  assert.match(html, /Starters<\/th>/);
  assert.match(html, /Bench<\/th>/);
  assert.match(html, /Did not play/);
  assert.match(html, /<tr class="gn-totals"><th scope="row">Team<\/th><td>240<\/td>/);
  assert.match(html, /<td class="gn-pm">—<\/td>/);
  assert.doesNotMatch(html, />\+0<\/td>/);
});

test('playoff header carries the series', () => {
  const html = GN.body(box({ context: { kind: 'playoffs', round: 'First round', conference: 'East', game_number: 3, wins: { team_mil: 1, team_atl: 2 } } }));
  assert.match(html, /East first round · Game 3/);
  assert.match(html, /ATL leads 2–1/);
});

test('the biggest run is a lopsided stretch, not the whole game', () => {
  const run = GN.biggestRun({ points: [[0, 0, 0], [30, 0, 2], [60, 0, 4], [90, 2, 4], [120, 5, 4], [150, 7, 4], [180, 10, 4], [200, 10, 7]] });
  assert.equal(`${run.side} ${run.for}-${run.against}`, 'away 10-0');
  // A slow drift to a lead is no run.
  const drift = [[0, 0, 0]];
  for (let i = 1; i <= 40; i += 1) drift.push([i * 60, i * 2 + (i % 2), i * 2 + (i % 3 === 0 ? 2 : 0)]);
  const slow = GN.biggestRun({ points: drift });
  assert.ok(!slow || slow.against * 4 <= slow.for);
});

test('two teams in the same colour are pulled apart', () => {
  const { away, home } = GN.teamColors('ATL', 'CHI');
  assert.notEqual(away, home);
});

test('the box score routes to game night, with the old pages as a fallback', () => {
  const modals = read('app-league-modals.js');
  assert.match(modals, /const night = globalThis\.GameNight;/);
  assert.match(modals, /body: night \? night\.body\(box\) : boxScoreModalBody\(box\)/);
  const modal = read('app-modal.js');
  assert.match(modal, /" modal-box-score modal-game-night"/);
  assert.match(modal, /globalThis\.GameNight \? globalThis\.GameNight\.wire : wireBoxScorePages/);
  const index = read('index.html');
  assert.match(index, /game-night\.js\?v=/);
  assert.match(index, /game-night\.css\?v=/);
});

test('game-night.css is scoped to the pop-up and uses the shared sizes', () => {
  const css = read('game-night.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{[^{}]*\}/g;
  let match, count = 0;
  while ((match = re.exec(css))) {
    const prelude = match[1].trim();
    if (prelude.startsWith('@')) continue;
    let depth = 0, current = '';
    const selectors = [];
    for (const ch of prelude) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { selectors.push(current.trim()); current = ''; } else current += ch;
    }
    selectors.push(current.trim());
    for (const selector of selectors) { count += 1; assert.ok(selector.includes('#modalRoot') && selector.includes('.modal-game-night'), `not scoped: ${selector}`); }
  }
  assert.ok(count > 50);
  assert.doesNotMatch(css, /font-style\s*:\s*italic/);
  assert.doesNotMatch(css, /font:\s*[^;]*\b\d+px/);
  assert.doesNotMatch(css, /font-weight\s*:\s*\d/);
});
