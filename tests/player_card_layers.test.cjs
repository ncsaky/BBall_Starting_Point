const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = require('./app_source.cjs')();
const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
function runtime() {
  const context = {
    escapeHtml: escape, escapeAttr: escape,
    clampNumber: (value, min, max) => Math.min(max, Math.max(min, value)),
    draftMetric: value => value == null ? '—' : Number(value).toFixed(1),
    performanceBarStyle: value => `--fill:${value}%`, playerRatingBarStyle: value => `--fill:${value}%`,
  };
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('const PC4_SEG'), source.indexOf('function approvedPlayerCardBody(')), context);
  vm.runInContext(source.slice(source.indexOf('function playerSummaryRatings('), source.indexOf('function tradeAssetContract(')), context);
  return context;
}

const grade = (id, name, value, evidence = 'player') => ({ id, name, kind: 'grade', evidence, value, interval: [value - 5, value + 5], pos_avg: 50, pct: 70 });
const profile = {
  position: 'SF',
  header: { ovr: 80.5, off: 72.3, def: 77.1, scale_note: 'Provisional note' },
  coach: { position: 'SF', primary_off_role: 'Shot Creator', secondary_off_role: null, primary_def_role: 'Hidden', rotation_priority: 'core_rotation', minutes_projection: 33.3, weight_lbs: 220 },
  layers: [
    { key: 'technique', title: 'Technique & Recognition', subtitle: 'sub', total: 3, from_player_data: 2, groups: [
      { name: 'Shooting', column: 0, entries: [grade('S01', 'Catch-and-shoot', 81), grade('S02', 'Pull-up', 60, 'prior')] },
      { name: 'Passing', column: 1, pairs: [{ id: 'F01', name: 'Drive and kick', read: grade('F01.recognition', 'Read', 70), delivery: grade('F01.execution', 'Delivery', 64) }] },
    ] },
    { key: 'physical', title: 'Physical Tools', subtitle: 'sub', total: 2, from_player_data: 1, groups: [{ name: 'Body', entries: [
      { id: 'P01', name: 'Height', kind: 'measure', evidence: 'player', value: 203, unit: 'cm', pct: 80, pos_avg_pct: 60, interval_pct: [78, 82] },
      grade('P02', 'Wingspan', 55, 'prior')] }] },
    { key: 'tendencies', title: 'Tendencies', subtitle: 'sub', total: 2, from_player_data: 1, groups: [
      { name: 'Choices and style', note: 'how often', entries: [{ id: 'T04', name: 'Shot hunting', kind: 'propensity', evidence: 'player', value: 0.4, pos_avg: 0.3, interval: [0.3, 0.5] }] },
      { name: 'Mixes', entries: [{ id: 'T01', name: 'Shot mix', kind: 'distribution', evidence: 'prior', value: { shoot: 0.6, drive: 0.4 }, outcomes: ['shoot', 'drive'], pos_avg: { shoot: 0.5, drive: 0.5 } }] },
    ] },
  ],
};

test('layered ratings page shows four layers with plain labels and definite ratings', () => {
  const html = runtime().inputsProfilePage(profile);
  for (const text of ['Technique &amp; Recognition', 'Physical Tools', 'Tendencies', 'Coach Usage', 'Catch-and-shoot', 'Drive and kick', 'Shot hunting', 'Shot mix', 'Middle half', 'Core rotation', '33.3 per game', 'Not yet revealed']) assert.ok(html.includes(text), text);
  assert.ok(html.includes('pc4-band'), 'likely range band drawn');
  // Round 6: ratings read as definite: no numbered layers, no "from player data" counts, no estimate marks.
  for (const text of ['1 · ', 'from player data', 'is-prior', 'similar players', 'pc4-fill prior']) assert.ok(!html.includes(text), text);
  assert.ok(!html.includes('S01 ·'), 'no internal ids, not even in tooltips');
  assert.ok(!/<span class="pc4-l">S01/.test(html));
});

test('summary OVR/OFF/DEF bars use the profile header when present, legacy values otherwise', () => {
  const c = runtime();
  const withProfile = c.playerSummaryRatings({ inputs_profile: profile, ratings: { overall: 61, offense: 60, defense: 59 } });
  for (const value of ['80.5', '72.3', '77.1']) assert.ok(withProfile.includes(value), value);
  assert.ok(!withProfile.includes('61.0'));
  const legacy = c.playerSummaryRatings({ ratings: { overall: 61, offense: 60, defense: 59 } });
  assert.ok(legacy.includes('61.0') && !legacy.includes('80.5'));
});

test('every rating with a league spread draws as a range bar (taste deck round 4)', () => {
  const row = {id: 'S01', name: 'Catch-and-shoot', kind: 'grade', evidence: 'player', value: 70, pct: 80, pos_avg: 45, interval: [60, 80], league: [10, 35, 45, 58, 92]};
  const html = runtime().pc4RangeTrack(row);
  for (const part of ['pc4-rg-whisker', 'pc4-rg-box', 'pc4-rg-median', 'pc4-rg-avg', 'pc4-rg-dot', 'pc4-rg-band']) assert.ok(html.includes(part), part);
  assert.equal(runtime().pc4RangeTrack({...row, league: undefined}), null, 'no spread, no range bar');
});

test('the ratings page is four sub-pages: Offense, Defense, Physical, Tendencies; one shows at a time (user, 2026-12-01)', () => {
  const c = runtime();
  const html = c.inputsProfilePage(profile);
  for (const key of ['offense', 'defense', 'physical', 'tendencies']) {
    assert.ok(html.includes(`data-pc4-tab="${key}"`), `${key} tab`);
    assert.ok(html.includes(`data-pc4-page="${key}"`), `${key} page`);
  }
  assert.equal((html.match(/data-pc4-page="[a-z]+" role="tabpanel" hidden/g) || []).length, 3, 'only the chosen page shows');
  assert.ok(!/data-pc4-page="offense" role="tabpanel" hidden/.test(html), 'Offense is the first page');
  const tendencies = c.inputsProfilePage(profile, 'tendencies');
  assert.ok(!/data-pc4-page="tendencies" role="tabpanel" hidden/.test(tendencies), 'the remembered page shows');
  assert.ok(/data-pc4-page="offense" role="tabpanel" hidden/.test(tendencies));
  assert.ok(/aria-selected="true"[^>]*><span class="pages-tab-text" data-text="Tendencies"/.test(tendencies));
});

test('defense and rebounding each have their own column', () => {
  const groups = [...profile.layers[0].groups,
    {name: 'Defense', entries: [grade('D1', 'Containment', 50), grade('D2', 'Interception', 55)]},
    {name: 'Rebounding', entries: [grade('R1', 'Box out', 60)]}];
  const layers = [{...profile.layers[0], groups}, ...profile.layers.slice(1)];
  const html = runtime().inputsProfilePage({...profile, layers}, 'defense');
  assert.match(html, /pc4-sub-defense[\s\S]*?<div class="pc4-grid"><div><div class="pc4-group[\s\S]*?Containment[\s\S]*?Interception[\s\S]*?<\/div><\/div><div><div class="pc4-group[\s\S]*?Box out/);
});

test('every tab bar reserves the bold width so the bar never changes width when the chosen tab changes (user, 2026-12-01)', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/full-pages.css'), 'utf8');
  assert.match(css, /\.pages-tab-text::after \{[^}]*content: attr\(data-text\)[^}]*visibility: hidden[^}]*font-weight: var\(--gm-weight-bold\)/);
  const pages = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/card-pages.js'), 'utf8');
  assert.equal((pages.match(/class="pages-tab-text" data-text=/g) || []).length, 2, 'page tabs and player-page tabs both carry the twin');
});

test('the Health table lists every body part the figure draws, so quads are in both (user, 2026-12-01)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/app-player-card.js'), 'utf8');
  assert.match(src, /const drawn = new Set\(\[\.\.\.Object\.keys\(INJURY_BODY_SPOTS_REAL\.front\), \.\.\.Object\.keys\(INJURY_BODY_SPOTS_REAL\.back\)\]\)/);
  assert.ok(!/\.slice\(0, 8\);\n\s*const scale/.test(src), 'no top-eight cut');
});

// CARD-SMALL-1203: categories are dropdowns; the header shows the game's own rating of that name only.
test('rating categories fold: header button, game rating only where one exists, every rating still in the page', () => {
  const c = runtime();
  const ratings = { shooting: 49.6, passing: 82.5, defense: 82.1, rebounding: 71.2, creation: 67.7, rim_pressure: 76.7 };
  const html = c.inputsProfilePage(profile, undefined, ratings);
  assert.ok(/<h4 class="pc4-gh" role="button" tabindex="0" data-pc4-group="Shooting" aria-expanded="true">/.test(html));
  assert.ok(/data-pc4-group="Shooting"[^>]*>[\s\S]*?<strong class="pc4-gv"[^>]*>50<\/strong>/.test(html), 'Shooting shows the game rating, rounded');
  assert.ok(/data-pc4-group="Passing"[\s\S]*?<strong class="pc4-gv"[^>]*>83<\/strong>/.test(html));
  assert.ok(!/data-pc4-group="Choices and style"[^>]*>[^<]*<span class="pc4-gn">[^<]*<\/span><strong/.test(html), 'no number where the game has none');
  const noRating = c.inputsProfilePage(profile);
  assert.ok(!noRating.includes('pc4-gv'), 'no rating, no number: never an invented average');
  for (const text of ['Catch-and-shoot', 'Pull-up', 'Shot hunting', 'Shot mix']) assert.ok(html.includes(text), `${text} still reachable`);
});

test('folded categories keep their rows in the page, marked closed, and the choice is remembered', () => {
  const c = runtime();
  c.state = { pc4Closed: ['Shooting'] };
  const html = c.inputsProfilePage(profile);
  assert.ok(/class="pc4-group is-closed"><h4 class="pc4-gh"[^>]*data-pc4-group="Shooting" aria-expanded="false"/.test(html));
  assert.ok(html.includes('Catch-and-shoot'), 'rows stay in the markup');
  assert.ok(!/is-closed"><h4[^>]*data-pc4-group="Passing"/.test(html), 'other categories stay open');
  const css = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/player-card-layers.css'), 'utf8');
  assert.match(css, /\.pc4-group\.is-closed > :not\(h4\.pc4-gh\) \{ display: none !important; \}/);
  const card = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/app-player-card.js'), 'utf8');
  assert.match(card, /state\.pc4Closed=\[\.\.\.closed\]/);
});

test('header buttons (Back to Trade Builder, Call team) get their own line under the ratings, not row 1', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/player-page.css'), 'utf8');
  assert.match(css, /\.player-page-identity > \.player-page-return,\n[^{]*\.player-page-identity > \.tt-call-open \{ grid-column: 1 \/ -1 !important; grid-row: 3 !important;/);
});

test('the To do list has no Minutes row; Minutes is on Home only', () => {
  const progress = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/progress.js'), 'utf8');
  assert.ok(!/add\([^)]*"Minutes"/.test(progress));
  const pages = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/card-pages.js'), 'utf8');
  // The full table is Set Minutes, reached from Home's depth chart, not a tab (2026-12-07).
  assert.match(pages, /\{id: "players", group: "home", hiddenTab: true, label: "Set Minutes"/);
});
