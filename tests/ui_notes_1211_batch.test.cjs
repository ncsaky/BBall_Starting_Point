// UI notes, 2026-12-11 afternoon batch (output/ui-notes/batch-20261211-151441): the Free agents tool as a pop-up, the
// compare picker's own-team list, the player page's map fade, and the other fixes of that batch.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const gui = path.join(root, 'src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

test('note 23: the Free agents tool opens a pop-up over the page you were on, closed by its ×, Escape or a click outside', () => {
  const pages = read('card-pages.js');
  assert.match(pages, /id: "free-agents", group: "home", hiddenTab: true, popup: true,/);
  assert.match(pages, /class="pages-popup-box" role="dialog"[^`]*data-pages-popup-close/);
  assert.match(pages, /event\.target\.closest\("\[data-pages-popup-close\]"\) \|\| \(event\.target\.matches\?\.\("\.pages-page\.is-popup"\)/);
  assert.match(pages, /event\.key === "Escape" && isPopupPage\(currentPage\)\) \{ event\.preventDefault\(\); closePopupPage\(\);/);
  // The page under it stays shown, and closing goes back to it.
  assert.match(pages, /el\.hidden = id !== pageId && !\(popup && id === shown\.id\)/);
  assert.match(pages, /return showPage\(pageEls\.has\(popupReturn\) \? popupReturn : "home"\)/);
  const css = read('card-pages.css');
  assert.match(css, /\.pages-page\.is-popup \{ position: absolute; inset: 0; z-index: 30;/);
  assert.match(css, /\.pages-popup-box \{[^}]*border-radius: 16px;/);
});

test('note 23: the payroll chart\'s five keys wrap onto a second line instead of squeezing', () => {
  const css = read('full-pages.css');
  assert.match(css, /\.set-roster-chart \.salary-horizon-legend \{ flex-wrap: wrap;/);
  assert.match(css, /\.salary-horizon-chart:has\(\.salary-legend-option\.is-player-option\):has\(\.salary-legend-option\.is-team-option\) \{ padding-bottom: 38px/);
});

function versus() {
  const context = {state: {}, document: undefined, console};
  vm.createContext(context);
  vm.runInContext(read('card-versus.js'), context);
  return context.CardVersus;
}

test('note 25: the compare picker lists your own players, best first, without the player himself', () => {
  const cv = versus();
  const list = [
    {id: 'a', name: 'A', team: 'MIL', ovr: 70}, {id: 'b', name: 'B', team: 'MIL', ovr: 79.9}, {id: 'me', name: 'Me', team: 'MIL', ovr: 75},
    {id: 'c', name: 'C', team: 'BOS', ovr: 80}, {id: 'd', name: 'D', team: 'MIL', ovr: 74.1},
  ];
  assert.deepEqual([...cv.teammates({id: 'me'}, list, 'MIL')].map((row) => row.id), ['b', 'd', 'a']);
  assert.deepEqual([...cv.teammates({id: 'me'}, list, '')], []);
  const src = read('card-versus.js');
  assert.match(src, /<h4>Compared before<\/h4>[\s\S]*<h4>Your team<\/h4><ul class="pcv-team">[\s\S]*Closest \$\{base\.position\}s by overall/);
  assert.match(src, /ours\.forEach\(\(row\) => seen\.add\(String\(row\.id\)\)\)/, 'a teammate is not listed twice');
  assert.match(read('player-compare.css'), /ul\.pcv-team \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important; \}/);
});

test('notes 26 and 27: only the maps fade, with a shorter hold and a slower crossing; the words never overlap', () => {
  const css = read('player-compare.css');
  assert.doesNotMatch(css, /\.pcv-fade\[data-fade="auto"\] > \.pcv-layer\.is-(him|other) \{ animation/, 'the whole layer no longer fades');
  assert.match(css, /\.pcv-layer\.is-other :is\(\.spatial-court-head, \.spatial-legends, \.spatial-court-caption, \.spatial-court-floor, \.injury-body-panel > header, \.injury-body-table > thead, \.injury-body-key, \.injury-body-view-label\),\n[^\n]*\.pcv-layer\.is-him :is\(\.spatial-court-markings, \.injury-body-lines\) \{ visibility: hidden; \}/);
  assert.match(css, /\.pcv-layer\.is-him :is\(\.spatial-court g\[clip-path\], \.spatial-heatmap-empty, \.injury-body-real, \.injury-spots\) \{ animation: pcv-show-him calc\(var\(--gm-motion-scene\) \* 10\)/);
  assert.match(css, /\.pcv-layer\.is-him :is\(\.spatial-region-labels, \.injury-body-summary, \.injury-body-table > tbody, \.injury-body-note\) \{ animation: pcv-text-him/);
  // 12 seconds a cycle: 2.5 s on each player, 3.5 s to cross; words go out before the other player's come in.
  assert.match(css, /@keyframes pcv-show-him \{ 0%, 20\.8% \{ opacity: 1; \} 50%, 70\.8% \{ opacity: 0; \} 100% \{ opacity: 1; \} \}/);
  assert.match(css, /@keyframes pcv-text-him \{ 0%, 20\.8% \{ opacity: 1; \} 35\.4%, 85\.4% \{ opacity: 0; \} 100% \{ opacity: 1; \} \}/);
  assert.match(css, /@keyframes pcv-text-other \{ 0%, 35\.4% \{ opacity: 0; \} 50%, 70\.8% \{ opacity: 1; \} 85\.4%, 100% \{ opacity: 0; \} \}/);
});

test('note 27: a chart button switches both players\' maps, so the fade compares the same chart', () => {
  const src = read('app-player-card.js');
  const body = src.slice(src.indexOf('function selectSpatialCourtView('), src.indexOf('if (typeof document !== "undefined") {', src.indexOf('function selectSpatialCourtView(')));
  const toggled = [];
  const svg = (layer, view) => ({dataset: {courtView: view}, toggleAttribute: (name, on) => toggled.push([layer, view, on])});
  const tab = (layer, view) => ({dataset: {courtTab: view}, setAttribute: (name, value) => toggled.push([layer, `tab:${view}`, value])});
  const heat = (layer) => ({dataset: {}, querySelectorAll: (sel) => (sel.startsWith('.spatial-court[') ? [svg(layer, 'defense'), svg(layer, 'onball')] : sel.startsWith('.spatial-court-tab') ? [tab(layer, 'defense'), tab(layer, 'onball')] : []), querySelector: () => null});
  const him = heat('him'), other = heat('other');
  him.closest = () => ({querySelectorAll: () => [him, other]});
  const context = {SPATIAL_COURT_VIEWS: {onball: {legend: 'x'}}, spatialCourtCaption: () => ''};
  vm.createContext(context);
  vm.runInContext(`${body}; globalThis.pick = selectSpatialCourtView;`, context);
  context.pick({closest: () => him, dataset: {courtGroup: 'defense', courtTab: 'onball'}});
  assert.deepEqual(toggled.filter(([layer, view]) => layer === 'other' && view === 'onball'), [['other', 'onball', false]]);
  assert.deepEqual(toggled.filter(([layer, view]) => layer === 'other' && view === 'tab:onball'), [['other', 'tab:onball', 'true']]);
});

function minutesDraft(draft, locked) {
  const src = read('app-dashboard-blocks.js');
  const body = src.slice(src.indexOf('function rotationEditedIds('), src.indexOf('function syncRotationInputs('));
  const context = {state: {rotationDraft: {...draft}, rotationLockedPlayerIds: new Set(locked)}, isPlayerInjured: (health) => Boolean(health?.out)};
  vm.createContext(context);
  vm.runInContext(src.match(/function rotationOffPlan\([\s\S]*?\n}\n/)[0], context);
  vm.runInContext(body, context);
  return context;
}

test('minutes: a slider pushed past 240 takes the extra from your other players in proportion, and gives it back', () => {
  // Seven of yours hold 226; Tre is at 0 and three coach fill-ins share the last 14 (the Washington save, March 2028).
  const mine = {a: 38, b: 39, c: 36, d: 35, e: 34, f: 26, g: 18};
  const rows = [...Object.keys(mine), 'tre', 'x', 'y', 'z'].map((id) => ({id, automatic_minutes_projection: {x: 5, y: 5, z: 4}[id] || 0}));
  const ctx = minutesDraft({...mine, tre: 0, x: 5, y: 5, z: 4}, Object.keys(mine));
  const start = {draft: {...ctx.state.rotationDraft}, locked: new Set(ctx.state.rotationLockedPlayerIds)};
  const drag = (value) => {
    ctx.makeRoomForMinutes('tre', value, start, rows);
    ctx.state.rotationDraft.tre = value;
    ctx.state.rotationLockedPlayerIds.add('tre');
    ctx.autofillRotationDraft(rows);
    return {...ctx.state.rotationDraft};
  };
  let now = drag(10);
  assert.equal(now.tre, 10, 'no cap: he gets what you drag him to');
  assert.deepEqual([now.a, now.g], [38, 18], 'the coach\'s fill-ins give first');
  assert.equal(now.x + now.y + now.z, 4);
  now = drag(30);
  assert.equal(now.tre, 30);
  assert.equal(now.x + now.y + now.z, 0);
  assert.equal(Object.values(now).reduce((sum, v) => sum + v, 0), 240);
  assert.ok(now.b < 39 && now.g < 18 && now.b - 39 <= now.g - 18 + 1, 'yours give 16 between them, the big minutes giving most');
  now = drag(5);
  assert.deepEqual([now.a, now.b, now.c, now.d, now.e, now.f, now.g], [38, 39, 36, 35, 34, 26, 18], 'dragging back gives it back');
  assert.equal(now.x + now.y + now.z, 9);
});

test('minutes: the × beside one slider keeps your other unsaved changes', () => {
  const src = read('home-depth.js');
  assert.match(src, /edited\.delete\(String\(playerId\)\);/);
  assert.match(src, /if \(!edited\.size && saved\.length === locks\.size && saved\.every\(\(id\) => locks\.has\(id\)\)\) \{ discard\(\); return; \}/);
  const ctx = minutesDraft({a: 30}, ['a']);
  ctx.rotationEditedIds().add('a');
  assert.equal(ctx.rotationEditedIds().has('a'), true);
  ctx.state.rotationDraft = {};
  assert.equal(ctx.rotationEditedIds().size, 0, 'a fresh draft starts a fresh list');
  assert.doesNotMatch(read('app-dashboard-blocks.js'), /240 - otherLockedTotal/, 'the slider no longer stops short');
});
