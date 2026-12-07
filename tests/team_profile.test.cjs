// Team > Profile (TEAM-PROFILE-1203): one page, read top to bottom, drawn only from what the game computes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const profileSource = read('team-profile.js');
const slideshowSource = read('season-slideshow.js');

const RANKS = {spacing: 4, creation: 22, playmaking: 25, ball_handling: 18, rim_pressure: 26, athleticism: 25, offensive_rebounding: 30, basketball_iq: 24,
  rim_protection: 15, shot_blocking: 20, defensive_disruption: 18, steal_pressure: 22, on_ball_defense: 23, switchability: 20, team_defense: 23, defensive_rebounding: 30,
  overall: 25, offense: 25, defense: 19, depth: 19, age_timeline: 16};

function slideshow() {
  const window = {matchMedia: () => ({matches: false}), addEventListener() {}, dispatchEvent() {}};
  const document = {readyState: 'complete', getElementById: () => null, addEventListener() {}, body: {classList: {add() {}, remove() {}}}};
  vm.runInContext(slideshowSource, vm.createContext({window, document, requestAnimationFrame: (fn) => fn(), CustomEvent: class {}}));
  return window.SeasonSlideshow;
}

function load(extra = {}) {
  const context = {globalThis: null, ratingInkColor: () => '#8ecbff', performanceBarColor: () => '#69a6d8', ...extra};
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(profileSource, context);
  return context.TeamProfile;
}

const player = (id, name, overall, extra = {}) => ({id, name, overall, offense: overall - 2, defense: overall + 1, minutes: 30, face: '', ...extra});
function model(extra = {}) {
  return {
    name: 'Milwaukee Bucks', logo: '/logos/MIL.svg', record: '5-1', place: '3rd in the East',
    metrics: {overall: 54.6, offense: 56.4, defense: 53.9, depth: 53.8}, ranks: {...RANKS}, count: 30,
    format: (value) => String(Math.round(value - 5.6)), coach: {name: 'Taylor Jenkins', grade: 72.4},
    factorsHtml: '<div class="season-signal-row">eFG%</div>', efficiencyHtml: '<div class="season-efficiency-plot"></div>',
    players: [player('a', 'Ada Star', 79), player('b', 'Bo Wing', 75), player('c', 'Cy Big', 77, {minutes: 22})],
    ...extra,
  };
}

test('the preseason card exports the radar drawing the profile page reuses', () => {
  assert.equal(typeof slideshow().curvedRadar, 'function');
});

test('the radars are the preseason radar, fed the same eight parts per side with their league ranks', () => {
  const calls = [];
  const page = load({SeasonSlideshow: {curvedRadar: (axes, teams) => { calls.push({axes, teams}); return `<figure class="ss-radar" data-side="${axes[0].side}"></figure>`; }}});
  const html = page.render(model());
  assert.equal(calls.length, 2);
  const [offense, defense] = calls;
  assert.deepEqual(Array.from(offense.axes, (a) => a.label), ['Shooting', 'Shot creation', 'Playmaking', 'Ball handling', 'Rim pressure', 'Athleticism', 'Off. rebounding', 'Basketball IQ']);
  assert.deepEqual(Array.from(defense.axes, (a) => a.label), ['Rim protection', 'Shot blocking', 'Disruption', 'Steals', 'On-ball defense', 'Switchability', 'Team defense', 'Def. rebounding']);
  assert.equal(offense.axes[0].rank, 4);
  assert.equal(defense.axes[7].rank, 30);
  assert.equal(offense.teams, 30);
  // No two parts of one radar share a made-up rank: every part is its own league rank.
  assert.ok(html.includes('data-tp-radar="offense"') && html.includes('data-tp-radar="defense"'));
});

test('the real preseason radar draws every part with its rank and a league-middle ring', () => {
  const real = slideshow().curvedRadar;
  const page = load({SeasonSlideshow: {curvedRadar: real}});
  const html = page.render(model());
  assert.equal((html.match(/class="ss-radar-label"/g) || []).length, 16);
  assert.match(html, /<tspan class="ss-radar-rank" dx="4">4th<\/tspan>/);
  assert.equal((html.match(/class="ss-radar-ring"/g) || []).length, 8, 'four rings per radar');
  assert.match(html, /class="ss-radar-offense"/);
  assert.match(html, /class="ss-radar-defense"/);
});

test('reading order: header, how it plays, factors, best and worst, core players, weekly form', () => {
  const page = load({SeasonSlideshow: {curvedRadar: () => '<figure class="ss-radar"></figure>'}});
  const html = page.render(model());
  const marks = ['tp-head', 'data-tp-radar="offense"', 'data-tp-radar="defense"', 'tp-factors', 'tp-extremes', 'tp-core', 'tp-weekly'].map((mark) => html.indexOf(mark));
  assert.ok(marks.every((at) => at >= 0), 'every section is drawn');
  assert.deepEqual([...marks].sort((a, b) => a - b), marks);
});

test('the header shows the team, record, standing, coach and the four ratings on the team scale with league rank', () => {
  const page = load({SeasonSlideshow: {curvedRadar: () => ''}});
  const html = page.render(model());
  assert.match(html, /<h2>Milwaukee Bucks<\/h2>/);
  assert.match(html, /5-1/);
  assert.match(html, /3rd in the East/);
  assert.match(html, /data-tp-go="staff"[^>]*>Taylor Jenkins <b>72<\/b>/);
  for (const [key, shown, rank] of [['overall', '49', '25th'], ['offense', '51', '25th'], ['defense', '48', '19th'], ['depth', '48', '19th']]) {
    const tile = html.match(new RegExp(`data-tp-tile="${key}"[\\s\\S]*?</div>`))[0];
    assert.ok(tile.includes(`<strong>${shown}</strong>`), `${key} shows ${shown}`);
    assert.ok(tile.includes(`${rank} <small>of 30</small>`), `${key} shows rank ${rank}`);
    assert.match(tile, /class="tp-meter"/);
  }
});

test('best and worst are the three highest and three lowest league ranks', () => {
  const page = load();
  const {best, worst} = page.extremes(model());
  assert.deepEqual(Array.from(best, (row) => [row.label, row.rank]), [['Shooting', 4], ['Rim protection', 15], ['Age outlook', 16]]);
  assert.deepEqual(Array.from(worst, (row) => [row.label, row.rank]), [['Def. rebounding', 30], ['Off. rebounding', 30], ['Rim pressure', 26]]);
});

test('core players sort by overall first and every heading re-sorts', () => {
  const page = load({SeasonSlideshow: {curvedRadar: () => ''}});
  const names = (html) => [...html.matchAll(/class="rb-name">([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(names(page.render(model())), ['Ada Star', 'Cy Big', 'Bo Wing']);
  assert.match(page.render(model()), /aria-sort="descending"><button type="button" data-tp-sort="overall">OVR<i aria-hidden="true">▼/);
  page.ui.sort = {key: 'minutes', direction: 'asc'};
  assert.equal(names(page.render(model()))[0], 'Cy Big');
  page.ui.sort = {key: 'name', direction: 'asc'};
  assert.deepEqual(names(page.render(model())), ['Ada Star', 'Bo Wing', 'Cy Big']);
});

test('a save with no league ranks says so instead of drawing an empty radar', () => {
  const page = load({SeasonSlideshow: {curvedRadar: () => '<figure class="ss-radar"></figure>'}});
  const html = page.render(model({ranks: {}, factorsHtml: '', efficiencyHtml: '', players: []}));
  assert.match(html, /No league ranks yet\./);
  assert.match(html, /No players on the roster\./);
  assert.match(html, /No games played yet\./);
});

test('Profile opens the one team-profile card, wired into the page, the board and the stylesheet list', () => {
  const pages = read('card-pages.js');
  assert.match(pages, /id: "profile"[^\n]*card\("team-profile"/);
  assert.match(read('card-board.js'), /\["team-profile", "\.season-profile-panel", "Team Profile"\]/);
  assert.match(read('app-season-cards.js'), /season-profile-panel">\$\{globalThis\.CardPages\?\.enabled\?\.\(\) \? globalThis\.TeamProfile\?\.markup\?\.\(\)/);
  const html = read('index.html');
  assert.match(html, /\/team-profile\.js\?v=/);
  assert.match(html, /\/team-profile\.css\?v=/);
  const css = read('team-profile.css');
  assert.match(css, /\.tp \.ss-radar figcaption \{ display: none; \}/, 'the radar key repeats the heading, so it is hidden');
});
