// UI notes, 2026-12-10 (batch 15:01): the checklist's lines one to a row in the depth chart's lettering with its morale
// face and no figure the tables already show, the payroll chart's room under the tax and the hard cap, notes on the
// free-agent market's cap figures, and a button that says where "Finish first wave" was going.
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
const money = (value) => `$${Number(value).toFixed(1)}M`;

function chart(options) {
  const context = {
    escapeAttr: (v) => String(v ?? '').replace(/"/g, '&quot;'), escapeHtml: (v) => String(v ?? ''), money,
    shortSeasonLabel: (s) => String(s).slice(2), clampNumber: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
    contractOptionFor: () => null, contractOptionMeaning: () => '', waivedSegments: () => [],
  };
  vm.createContext(context);
  vm.runInContext(`${fn(read('app-dashboard-blocks.js'), 'salaryHorizonChart')}; globalThis.draw = salaryHorizonChart;`, context);
  return context.draw(options);
}

test('the team payroll chart outlines the room under the tax inside the room under the hard cap, with each amount', () => {
  const capByYear = {'2027-28': {tax_line_millions: 207.5, hard_cap_millions: 229.5}, '2028-29': {tax_line_millions: 215, hard_cap_millions: 238}};
  const rows = [{id: 'a', salary_by_year: {'2027-28': 157.5, '2028-29': 240}}];
  const html = chart({seasons: ['2027-28', '2028-29'], rows, capByYear, room: true});
  const [, first, second] = html.split('<div class="salary-horizon-year">');
  assert.match(first, /<i class="salary-room is-hard" style="bottom:[\d.]+%;height:[\d.]+%" title="\$72\.0M under the hard cap \(\$229\.5M\)"><span>\$72\.0M<\/span><\/i>/);
  assert.match(first, /<i class="salary-room is-tax" style="[^"]+" title="\$50\.0M under the tax line \(\$207\.5M\)"><span>\$50\.0M<\/span><\/i>/);
  assert.ok(first.indexOf('is-hard') < first.indexOf('is-tax'), 'the hard-cap outline is drawn first, under the tax one');
  // Over the hard cap there is no room to draw.
  assert.doesNotMatch(second.slice(0, second.indexOf('salary-horizon-legend')), /salary-room/);
  assert.match(html, /<em class="salary-legend-room">Room under each<\/em>/);
  // The trade and player charts leave it off.
  assert.doesNotMatch(chart({seasons: ['2027-28'], rows, capByYear}), /salary-room/);
  assert.doesNotMatch(chart({seasons: ['2027-28'], rows, capByYear, room: true, highlightPlayerId: 'a'}), /salary-room/);
  assert.match(read('app-dashboard-blocks.js'), /return salaryHorizonChart\(\{seasons, rows, capByYear, room: true\}\);/);
  const css = read('interface.css');
  assert.match(css, /\.salary-room\.is-tax \{[^}]*border:1\.5px solid [^}]*border-bottom:0;/);
  assert.match(css, /\.salary-room\.is-hard \{[^}]*border:1px dashed [^}]*border-bottom:0;/);
});

test('the checklist lines leave out the overall (an OVR column is right there) and keep everything else', () => {
  const context = {
    state: {offerViews: ['ratings', 'outlook']}, escapeAttr: (v) => String(v), escapeHtml: (v) => String(v),
    tradeRatingColor: () => '#fff', offerOutlookCell: (id, options = {}) => `outlook:${options.now === false ? 'no-now' : 'now'}`,
    OFFER_VIEWS: [['minutes', 'Minutes'], ['ratings', 'Ratings'], ['roles', 'Roles'], ['contracts', 'Contracts'], ['stats', 'Stats'], ['outlook', 'Outlook']],
  };
  vm.createContext(context);
  const tiles = read('app-trade-tiles.js');
  vm.runInContext(`const OFFER_VIEWS = this.OFFER_VIEWS; const offerShownViews = () => OFFER_VIEWS.map(([id]) => id).filter(id => state.offerViews.includes(id));
    ${fn(tiles, 'offerReadoutLines')}; globalThis.lines = offerReadoutLines;`, context);
  const asset = {id: 'a', overall: 76, ratings: {offense: 77, defense: 78}};
  assert.match(context.lines(asset), /<small>OVR<\/small>/);
  assert.match(context.lines(asset), /outlook:now/);
  const trimmed = context.lines(asset, {overall: true});
  assert.doesNotMatch(trimmed, /OVR/);
  assert.match(trimmed, /<small>OFF<\/small>[^]*<small>DEF<\/small>/);
  assert.match(trimmed, /outlook:no-now/);
  assert.match(tiles, /function offerOutlookCell\(id, \{now = true\} = \{\}\) \{[^]*?\.\.\.\(now \? \[\["Now", ahead\.now, outlookFieldTitle\("now", ahead\)\]\] : \[\]\)/);
});

test('the checklist lines read like the depth chart: one to a row, the name in its own column, the same morale face', () => {
  const css = read('full-pages.css');
  assert.match(css, /\.offseason-checklist\.has-payroll \.ck-readout \{ display: grid; grid-template-columns: 64px minmax\(0, 1fr\);/);
  assert.match(css, /\.offseason-checklist\.has-payroll \.ck-readout \.tr-ro-line \{ display: contents; \}/);
  assert.match(css, /\.offseason-checklist\.has-payroll \.ck-readout \.tr-ro-label \{[^}]*text-transform: none;/);
  assert.doesNotMatch(css, /\.ck-readout \.tr-ro-label \{[^}]*uppercase/);
  assert.match(read('home-depth.css'), /\.pages-stage\.is-full :is\(\.depth, \.ck-readout\) \.depth-face \{ display: inline-block; width: 20px; height: 20px;/);
  assert.match(read('home-depth.js'), /globalThis\.HomeDepth = Object\.freeze\(\{[^}]*moraleMarkup: moraleLine\}\);/);
});

test('the market\'s money headings carry a note on what each figure means and what it lets you do', () => {
  const context = {
    escapeHtml: (v) => String(v), escapeAttr: (v) => String(v), money, signedMoney: (v) => `${v < 0 ? '-' : '+'}${money(Math.abs(v))}`,
    teamPlaceTone: () => '', teamPlaceTitle: () => '', freeAgencyRosterMaximum: () => 15, freeAgencyMaxOffer: () => 15.5,
    shortSeasonLabel: (s) => s, pageInfoMark: (text) => `<info>${text}</info>`,
  };
  vm.createContext(context);
  vm.runInContext(`${fn(require('./app_source.cjs')(), 'freeAgencyBooksTable')}; globalThis.books = freeAgencyBooksTable;`, context);
  const html = context.books({roster_count: 12, signing_season: '2027-28'},
    {salary_total_millions: 157.5, tax_space_millions: 50, tax_line_millions: 207.5},
    {cap_room_millions: 13.3, room_under_first_apron_millions: 58.9, salary_cap_millions: 170.6, first_apron_millions: 216.4});
  const note = (label) => (html.match(new RegExp(`<th scope="col">${label}<info>([^<]+)</info></th>`)) || [])[1] || '';
  assert.match(note('Cap room'), /salary cap \(\$170\.6M\)/);
  assert.match(note('Under tax'), /luxury tax line \(\$207\.5M\)\. It is not money you can spend on outside free agents[^]*largest offer today is \$15\.5M/);
  assert.match(note('Under 1st apron'), /first apron \(\$216\.4M\)[^]*hard-caps you here/);
  assert.match(note('Largest offer'), /cap room or your biggest unused exception/);
  assert.doesNotMatch(html, /<th scope="col">(Roster|Payroll)<info>/, 'only the money rules get a note');
  assert.doesNotMatch(html, /<table[^>]* title=/, 'the notes replace the table-wide hover');
  const css = read('full-pages.css');
  assert.match(css, /\.fa-market-head \.fa-books-table thead th \{ overflow: visible !important; \}/);
  assert.match(css, /\.fa-market-head \{ position: relative; z-index: 6; \}/);
});

test('the market button says the day it sims to, explains itself on hover, and "first wave" is gone from the screen', () => {
  const progress = read('progress.js');
  // UI notes Dec 10 (evening): a bare date meant nothing, so the button names where it stops.
  assert.match(progress, /side\("Sim to end of free agency", `id="faAdvanceEnd" data-phase-command="fa-end" title="\$\{esc\(rest\)\}"`\)/);
  assert.match(progress, /Plays every market day left/);
  const strings = (source) => source.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
  for (const name of ['progress.js', 'app-draft-offseason.js', 'app-free-agency.js', 'app-player-card.js']) {
    assert.doesNotMatch(strings(read(name)), /["'`][^"'`\n]*first wave[^"'`\n]*["'`]/i, `${name} still shows "first wave"`);
  }
  const talks = fs.readFileSync(path.join(root, 'src/nba_gm_data/contract_talks.py'), 'utf8');
  assert.match(talks, /f"\{day_label\(end\)\} last market day"/);
  assert.doesNotMatch(talks, /"The first wave/);
});
