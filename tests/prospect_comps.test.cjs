// Draft prospects' playstyle labels and "Plays like" (prospect-comps.js; 2026-12-11).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function load() {
  const context = {window: {}, state: {currentSave: 'a.json', home: {save: {current_date: '2027-12-03'}}}};
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read('player-banner.js'), context);
  context.PlayerBanner = context.window.PlayerBanner;
  vm.runInContext(read('prospect-comps.js'), context);
  context.ProspectComps = context.window.ProspectComps;
  return context;
}

const henry = {
  is_prospect: true, player_id: 'prospect_2028_demarcus_henry',
  archetype: {label: 'Slasher', words: [{word: 'Slasher', meaning: 'attacks the rim off the dribble'}]},
  archetype_peak: {label: '2-Way 3-Level Post Scorer', age: 26, words: [{word: '2-Way', meaning: 'a real defender on the perimeter too'}]},
  plays_like: [
    {player_id: 'player_bos-jaylen-brown', name: 'Jaylen Brown', label: '2-Way Post-Scoring Mid-Range Menace', likeness: 80},
    {player_id: 'player_cha-brandon-miller', name: 'Brandon Miller', label: '3-Level Off-Screen Shooter', likeness: 80},
  ],
};

test('the banner shows his game now, then his likely label at his peak', () => {
  const {PlayerBanner} = load();
  const html = PlayerBanner.headline(henry);
  assert.match(html, /<span class="pb-archetype"[^>]*>Slasher<\/span><span class="pc-peak"[^>]*><i aria-hidden="true">→<\/i><span class="pc-peak-label">2-Way 3-Level Post Scorer<\/span><small>at 26<\/small><\/span>/);
});

test('no arrow when his peak label is the same, and none for an NBA player', () => {
  const {ProspectComps} = load();
  assert.equal(ProspectComps.peak({...henry, archetype_peak: {...henry.archetype_peak, label: 'Slasher'}}), '');
  assert.equal(ProspectComps.peak({...henry, is_prospect: false}), '');
  assert.equal(ProspectComps.peak({is_prospect: true}), '');
});

test('"Plays like" draws the closest-players strip, each player a button to his card', () => {
  const {ProspectComps} = load();
  const html = ProspectComps.playsLike(henry);
  assert.match(html, /^<section class="pb-closest pc-plays-like"><h4 title="[^"]*at 26[^"]*">Plays like<\/h4>/);
  assert.equal((html.match(/data-closest-player="/g) || []).length, 2);
  assert.match(html, /data-closest-player="player_bos-jaylen-brown"/);
  assert.match(html, /<small>3-Level Off-Screen Shooter<\/small>/);
  assert.equal(ProspectComps.playsLike({...henry, plays_like: []}), '');
  assert.equal(ProspectComps.playsLike({...henry, is_prospect: false}), '');
});

test('lists show the peak label, with both on hover; draft night finds it by id', () => {
  const {ProspectComps} = load();
  const row = {id: 'p1', style: {now: 'Slasher', peak: 'Shot-Erasing 3PT Slasher', peak_age: 26}};
  const cell = ProspectComps.styleCell(row);
  assert.match(cell, />Shot-Erasing 3PT Slasher<\/span>$/);
  assert.match(cell, /title="Today: Slasher\nAt 26: Shot-Erasing 3PT Slasher/);
  assert.equal(ProspectComps.styleCell({id: 'p2'}), '—');
  assert.match(ProspectComps.cellLine(row), /^<small class="pc-cell-style"/);
  assert.equal(ProspectComps.cellLine({}), '');
  assert.equal(ProspectComps.pickLabel({id: 'p1'}, [row]), 'Shot-Erasing 3PT Slasher');
  assert.equal(ProspectComps.pickLabel({id: 'p9'}, [row]), '');
});

test('the boards, the Home cells, the card and the pick announcement use it', () => {
  assert.match(read('app-season-cards.js'), /SEASON_PROSPECT_STYLE_COLUMN/);
  assert.match(read('app-season-cards.js'), /ProspectComps\?\.cellLine\?\.\(row\)/);
  assert.match(read('app-draft-offseason.js'), /\["style", "Style", 140, "style"\]/);
  assert.match(read('app-draft-offseason.js'), /ProspectComps\?\.pickLabel/);
  assert.match(read('app-player-card.js'), /ProspectComps\?\.playsLike\?\.\(detail\)/);
  assert.match(read('app-helpers.js'), /style: entry\.style \|\| prospect\.style/);
  assert.match(read('index.html'), /prospect-comps\.js\?v=/);
  assert.match(read('index.html'), /prospect-comps\.css\?v=/);
});
