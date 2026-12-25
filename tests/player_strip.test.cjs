// The player card chosen with Palate (Dec 2026): a bar over one sideways strip (player-strip.js, player-strip.css).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const css = read('player-strip.css');
const app = require('./app_source.cjs')();
const escape = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

function runtime() {
  const context = {
    console, escapeHtml: escape, escapeAttr: escape, setTimeout, clearTimeout,
    clampNumber: (value, min, max) => Math.min(max, Math.max(min, value)),
    draftMetric: (value) => value == null ? '—' : Number(value).toFixed(1),
    performanceBarStyle: () => '', playerRatingBarStyle: () => '',
    CardPages: {enabled: () => true},
    PlayerCareer: {careerBlock: () => '<section class="pp-career"></section>', watch: () => ''},
  };
  vm.createContext(context);
  vm.runInContext(app.slice(app.indexOf('const PC4_SEG'), app.indexOf('function playerStripBody(')), context);
  vm.runInContext(read('player-strip.js'), context);
  return context;
}
const grade = (id, name, value) => ({id, name, kind: 'grade', evidence: 'player', value, interval: [value - 5, value + 5], pos_avg: 50, pct: 70, league: [10, 35, 45, 58, 92]});
const detail = (over = {}) => ({
  player_id: 'p1', name: 'Test Player', position: 'SF', age: 24, team: {abbrev: 'MIN'}, salary_seasons: [], career_seasons: [], ratings: {},
  inputs_profile: {
    position: 'SF', header: {ovr: 80.5, off: 72.3, def: 77.1}, coach: {position: 'SF'},
    layers: [
      {key: 'technique', title: 'Technique', groups: [{name: 'Shooting', column: 0, entries: [grade('S01', 'Catch-and-shoot', 81), grade('S02', 'Pull-up', 60)]}, {name: 'Defense', column: 0, entries: [grade('D01', 'Contest', 55)]}]},
      {key: 'physical', title: 'Physical Tools', groups: [{name: 'Body', entries: [grade('P02', 'Speed', 58)]}]},
      {key: 'tendencies', title: 'Tendencies', groups: [{name: 'Choices and style', entries: [{id: 'T04', name: 'Shot hunting', kind: 'propensity', evidence: 'player', value: 0.4, pos_avg: 0.3, interval: [0.3, 0.5]}]}]},
    ],
  },
  ...over,
});

test('the sections sit on one strip in the chosen order, one name each at the top', () => {
  const c = runtime();
  assert.ok(c.PlayerStrip.on(detail()));
  const html = c.PlayerStrip.body(detail());
  const titles = [...html.matchAll(/data-page-title="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(titles, ['Career', 'Offense', 'Defense', 'Physical', 'Tendencies', 'Hotspots', 'Health']);
  assert.equal((html.match(/data-px-go=/g) || []).length, titles.length);
});

test('ratings are range charts with the number, never plain bars; the bar on top has the three grades', () => {
  const html = runtime().PlayerStrip.body(detail());
  for (const part of ['pc4-rg-whisker', 'pc4-rg-box', 'pc4-rg-median', 'pc4-rg-avg', 'pc4-rg-dot']) assert.ok(html.includes(part), part);
  assert.ok(!html.includes('pc4-fill'));
  for (const value of ['80.5', '72.3', '77.1']) assert.ok(html.includes(value), value);
});

test('contract talks come first when he can talk; a prospect has no Health, Compare or payroll', () => {
  const c = runtime();
  const talks = c.PlayerStrip.body(detail(), {first: {kind: 'talks', title: 'Contract talks', markup: '<div class="ct-host"></div>'}});
  assert.match(talks, /data-player-page="0" data-page-title="Contract talks"/);
  const prospect = c.PlayerStrip.body(detail({is_prospect: true}), {college: '<section>season</section>'});
  assert.match(prospect, /data-page-title="College"/);
  assert.ok(!prospect.includes('data-page-title="Health"') && !prospect.includes('player-compare-open'));
});

test('a player without the full ratings keeps the older card', () => {
  assert.ok(!runtime().PlayerStrip.on({player_id: 'x', ratings: {}}));
});

test('the styles stay inside the card and win over the older sheets', () => {
  assert.match(css, /@layer player-strip \{/);
  // The layer only wins with !important on every line; custom properties are values, not looks.
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const loose = [...body.matchAll(/\{([^{}]*)\}/g)].flatMap((match) => match[1].split(/;(?![^(]*\))/)).map((line) => line.trim()).filter((line) => line && !line.startsWith('--') && !line.endsWith('!important'));
  assert.deepEqual(loose, []);
  assert.match(css, /:where\(button\)::after \{ content: none !important; \}/, 'no invisible click area over the strip');
  assert.ok(!/text-overflow:\s*ellipsis/.test(css), 'names are never cut with dots');
  const index = read('index.html');
  assert.ok(index.indexOf('/player-strip.css') > index.indexOf('/player-page.css'));
});

test('the card\'s font ships with the game, with its license, and is not fetched from the web', () => {
  const fs = require('node:fs'), path = require('node:path');
  const gui = path.join(__dirname, '../src/nba_gm_data/gui');
  const face = fs.readFileSync(path.join(gui, 'tokens.css'), 'utf8').match(/@font-face \{[^}]*"Inter Tight"[^}]*\}/)[0];
  const file = face.match(/url\("\/([^"]+)"\)/)[1];
  assert.ok(fs.statSync(path.join(gui, file)).size > 100000);
  assert.match(fs.readFileSync(path.join(gui, 'assets/fonts/InterTight-OFL.txt'), 'utf8'), /SIL Open Font License, Version 1\.1/);
  assert.match(fs.readFileSync(path.join(__dirname, '../pyproject.toml'), 'utf8'), /"gui\/assets\/fonts\/\*"/);
});

test('the training project and the scouting call sit in the news row, the reason on hover', () => {
  const context = runtime();
  vm.runInContext(app.slice(app.indexOf('function scoutCallLine('), app.indexOf('function playerHeaderFacts(')), context);
  const out = context.PlayerStrip.bar(detail({
    training: {player_id: 'p1', focus: 'shot', lead_name: 'Dana Fox', focuses: [{key: 'shot', label: 'Shooting'}]},
    scout_call: {lead_name: 'Rodney Klein', league_rank: 23, made_on: '2027-04-01', reason: 'He can shoot.'},
  }));
  const news = out.slice(out.indexOf('<div class="px-news">'));
  assert.match(news, /Working on shooting with Dana Fox/);
  assert.match(news, /data-training-focus/);
  assert.match(news, /title="He can shoot\."/);
  assert.match(news, /Rodney Klein's call · league #23 in April/);
  assert.doesNotMatch(context.PlayerStrip.bar(detail()), /px-news/);
});
