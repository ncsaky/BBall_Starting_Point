// UI notes, 2026-12-10 (batch 19:55): finished jobs leave the to-do, "i" notes instead of paragraphs on the signing
// page, "Automatic" says which way it pays, the free-agency page loses its repeated headings and gains the payroll
// chart, the market day moves to the sidebar and the sim button, and a pop-up when a free agent you were in on signs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const gui = path.join(root, 'src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

test('a finished job leaves the to-do list', () => {
  assert.match(read('progress.js'), /const rows = jobs\(c\)\.filter\(\(job\) => job\.kind !== "done"\)\.map\(/);
});

test('the market day is under the sidebar date and on the sim button', () => {
  const progress = read('progress.js');
  assert.match(progress, /today >= days \? "Sim final market day" : `Sim to market day \$\{today \+ 1\}\/\$\{days\}`/);
  assert.match(progress, /`Market day \$\{Number\(fa\.day\)\} of \$\{Number\(fa\.day_count\)\}`/);
  assert.match(progress, /dateNote, yearMarkup/);
  assert.match(read('card-pages.js'), /line\.className = "season-command-day"/);
  assert.match(read('card-pages.css'), /span\.season-command-day \{ color: #e6eef5 !important; font-size: 12px !important;/);
});

test('the free-agency page has no repeated headings, the payroll chart sits over the wire, and Mood reads Interest', () => {
  const pages = read('card-pages.js');
  assert.match(pages, /card\("phase-free_agency-market", \{fill: true, bare: true\}\)/);
  assert.match(pages, /card\("phase-free_agency-wire", \{fill: true, bare: true\}\)/);
  const app = read('app-free-agency.js');
  assert.match(app, /const heading = phase === "free_agency" \|\| !exclusive \? "" :/);
  assert.doesNotMatch(app, /of \$\{escapeHtml\(total\)\} players/, 'no "110 of 110 players"');
  assert.match(app, /<div class="fa-wire-payroll">\$\{payroll\}<\/div>/);
  assert.match(app, /<h4>Signing Wire<\/h4>/);
  assert.match(app, /\{ key: "interest", label: "Interest",/);
  assert.doesNotMatch(app, /label: "Mood"/);
});

test('the signing page explains the way of paying, what it uses up and leverage behind "i" notes', () => {
  const talks = read('contract-talks.js');
  assert.doesNotMatch(talks, /class="xh-what"/, 'no paragraph under How you pay');
  assert.doesNotMatch(talks, /<span class="ct-locks">/, 'no paragraph under the salaries');
  assert.doesNotMatch(talks, /<option value="">Best legal way/);
  assert.match(talks, /`Automatic: \$\{picked\}` : "Automatic"/);
  assert.match(talks, /<\/select>\$\{routeHelp\(ui\)\}<\/span>/, "the i follows the drop-down");
  assert.match(talks, /infoMark\(\[\["What it uses up", q\.locks\], \.\.\.termsIn\(q\.locks, \[q\.route\]\)\], "ct-locks-info"\)/);
  // Phase 2 (pass 4): one Leverage note says what it is and how the bar reads, then what is moving it (the bar's own
  // hover box is gone).
  assert.match(talks, /Leverage\$\{infoMark\(\[\["Leverage", about\], \.\.\.notes\], "ct-tug-info"\)\}/);

  const context = {globalThis: {}};
  vm.createContext(context);
  vm.runInContext(read('exception-help.js'), context);
  const named = (text, skip) => Array.from(context.globalThis.ExceptionHelp.named(text, skip), (row) => row.name);
  assert.deepEqual(named('Using cap room gives up the full and taxpayer mid-level and the bi-annual for 2027-28; the smaller room mid-level ($9.7M) becomes available.'),
    ['Full mid-level', 'Taxpayer mid-level', 'Room mid-level', 'Bi-annual exception']);
  assert.deepEqual(named('Using it gives up the full mid-level and the bi-annual for the season.', ['non_taxpayer_mle']), ['Bi-annual exception']);
});

test('a free agent you bid on or were talking to who signs gets a pop-up, with you or elsewhere', () => {
  const app = read('app-free-agency.js');
  const start = app.indexOf('const freeAgencyMoveKey');
  const source = app.slice(start, app.indexOf('function showFreeAgencySignedModal('));
  const context = {state: {data: {}}, freeAgencyMyOfferIds: (room) => new Set((room.user_offers || []).map((o) => o.player_id))};
  vm.createContext(context);
  vm.runInContext(`${source.replace(/^const /gm, 'var ')}; globalThis.watchList = freeAgencyWatchList; globalThis.since = freeAgencySignedSince;`, context);
  const before = {team: {id: 'team_was'}, user_offers: [{player_id: 'p1'}], user_talk_ids: ['p2'], candidates: [{id: 'p1', name: 'One'}],
    league_moves: [{date: '2027-07-01', player_id: 'p9', kind: 'free_agent_signing'}]};
  const watch = context.watchList(before);
  const after = {league_moves: [
    {date: '2027-07-02', player_id: 'p1', kind: 'free_agent_signing', team_ids: ['team_mil']},
    {date: '2027-07-02', player_id: 'p2', kind: 'free_agent_signing', team_ids: ['team_was']},
    {date: '2027-07-02', player_id: 'p3', kind: 'free_agent_signing', team_ids: ['team_bos']},
    ...before.league_moves,
  ]};
  assert.deepEqual(context.since(watch, after).map((move) => move.player_id), ['p1', 'p2'], 'only the players you were in on, only new moves');
  assert.match(read('app-player-card.js'), /if \(watch && typeof showFreeAgencySignedModal === "function"\) showFreeAgencySignedModal\(watch, lastDay\);/);
  const actions = fs.readFileSync(path.join(root, 'src/nba_gm_data/app_actions.py'), 'utf8');
  assert.match(actions, /"user_talk_ids": sorted\(\{/);
});
