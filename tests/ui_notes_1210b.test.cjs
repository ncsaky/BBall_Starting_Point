// UI notes, 2026-12-10 (batch 19:26): Compare puts the other player's marks on the card, the card's buttons share one
// place, the free-agent market's "show for each player" lines and Waivers list, and the depth chart's hover under the
// "Click to scroll" veil.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const gui = path.join(root, 'src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const fn = (source, name) => {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is in the source`);
  return source.slice(start, source.indexOf('\n}\n', start) + 2);
};

test('the card\'s Compare opens the picker for marks on this card, and Talk to him sits beside it in the foot', () => {
  const card = read('app-player-card.js');
  assert.match(card, /class="ui-command player-talk-open" data-pt-open=/);
  assert.match(card, /const actions = `\$\{talk\}\$\{compare\}\$\{options\.actions \|\| ""\}`;/, 'one row, the same place on every tab');
  assert.doesNotMatch(card, /approved-profile-name[^`]*player-talk-open/, 'not beside the name any more');
  assert.match(card, /globalThis\.CardVersus\?\.apply\?\.\(card\);/);
  const versus = read('card-versus.js');
  for (const name of ['apply', 'choose', 'clear', 'openPicker']) assert.match(versus, new RegExp(`\\b${name}\\b`));
  assert.match(read('index.html'), /<script src="\/card-versus\.js\?v=[\w-]+" defer><\/script>/);
  const css = read('player-page.css');
  assert.match(css, /\[data-player-pages\] > \.player-page-foot \{ grid-row: 3 !important;/, 'the foot stays at the bottom when the top row is hidden');
});

test('the free-agent market has Minutes, Health and Outlook boxes and a line for each under every player', () => {
  const app = read('app-free-agency.js');
  const context = {
    state: {freeAgentViews: ['minutes', 'health']},
    escapeAttr: (v) => String(v), escapeHtml: (v) => String(v),
  };
  vm.createContext(context);
  const views = app.slice(app.indexOf('const FREE_AGENCY_VIEWS'), app.indexOf('function freeAgencyReadoutRow('));
  vm.runInContext(`${views.replace(/^const /gm, 'var ')}; globalThis.lines = freeAgencyReadoutLines; globalThis.bar = freeAgencyViewsBar;`, context);
  assert.match(context.bar(), /data-fa-view="minutes" aria-pressed="true"[\s\S]*data-fa-view="outlook" aria-pressed="false"/);
  const html = context.lines({id: 'p1', games: 70, mpg: 31.4, injury_body: {t: 30, y: 22.7}});
  assert.match(html, /<small class="tr-ro-label">Minutes<\/small><span class="tr-ro-body"><b>31<\/b><small>min a game last season<\/small>/);
  assert.match(html, /<b class="fa-ro-health is-warn">30<\/b><small>games a season lost to injury · typical 23<\/small>/);
  assert.match(fn(app, 'freeAgencyMarketTable'), /<\/tr>\$\{freeAgencyReadoutRow\(player, columns\.length\)\}/);
  assert.match(app, /freeAgencyOutlookQueue\.splice\(0, 20\)/, 'projections are asked for twenty at a time');
});

test('free agents are projected in the market\'s Outlook line, as on their own page', () => {
  const actions = fs.readFileSync(path.join(root, 'src/nba_gm_data/app_actions.py'), 'utf8');
  const body = actions.slice(actions.indexOf('def team_outlook_payload('), actions.indexOf('def owner_job_payload('));
  assert.match(body, /not player\.get\("_inactive_player"\) and player_id not in retired/);
  assert.doesNotMatch(body, /player\.get\("team_id"\) and/);
});

test('the Signing Wire shares its column with a Waivers list; the market tools lost My Roster and Waivers', () => {
  const app = read('app-free-agency.js');
  assert.match(app, /\$\{freeAgencyWaiversBlock\(\)\}/);
  assert.match(app, /Nobody is on waivers\./);
  assert.doesNotMatch(app, /data-fa-open-roster>My Roster/);
  assert.match(read('app-clipboard.js'), /setTimeout\(loadFreeAgencyWaivers, 0\)/);
  assert.match(read('progress.js'), /side\("Sim to end of free agency"/);
});

test('the depth chart\'s rows keep their resting look while "Click to scroll" covers them', () => {
  assert.match(read('card-pages.js'), /area\.classList\.add\("is-veiled"\);/);
  assert.match(read('card-pages.js'), /marks\[0\]\.classList\.remove\("is-veiled"\)/);   // pass 3: hide() clears every mark
  assert.match(read('home-depth.css'), /\.depth \.is-veiled \.depth-row:hover \{ background: transparent !important; \}/);
});

test('the outlook fields read Now, Peak, Floor, Ceiling everywhere', () => {
  // The player page's table under its chart shows what the chart does not (UI notes Dec 11): ui_notes_1211_outlook.test.cjs.
  const tiles = read('app-trade-tiles.js');
  const cell = fn(tiles, 'offerOutlookCell');
  assert.ok(cell.indexOf('"Peak"') < cell.indexOf('"Floor"') && cell.indexOf('"Floor"') < cell.indexOf('"Ceiling"'));
});

test('"Click to scroll" (Dec 7, restored Dec 13): a name or button in a waiting list only takes the wheel; sliders, boxes, menus and contract figures act at once', () => {
  const pages = read('card-pages.js');
  const direct = pages.match(/const DIRECT = "([^"]+)";/)[1];
  assert.equal(direct, 'input, select, label, summary, .season-minute-rest, .depth-release, .depth-deal, [data-fa-edge] button, [data-fa-renounce]');
  // The depth chart's press uses the same list: a press on a name lines the screen up (its click is held back).
  assert.ok(read('home-depth.js').includes(`const control = event.target.closest?.("${direct}");`));
});
