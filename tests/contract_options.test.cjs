// Option years (user, 2026-12-06): a rookie's two option years read as a signed three-year deal. Salary that is still
// someone's choice is marked everywhere: striped on the payroll chart (blue for a team option, pink for a player
// option, with legend keys), named after the signed seasons in contract text, and coloured in the contracts table.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const app = require('./app_source.cjs')();
const assets = fs.readFileSync(path.join(gui, 'assets-desktop.js'), 'utf8');
const slice = (source, from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));

function context() {
  const escape = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  const ctx = {
    state: {home: {save: {season: '2026-27'}}, data: {dashboard: {team: 'PHI'}}},
    escapeHtml: escape, escapeAttr: escape, html: (value) => value,
    money: (value) => `$${Number(value).toFixed(1)}M`,
    shortSeasonLabel: (season) => String(season).replace(/^\d{2}(\d{2})-(\d{2})$/, '$1-$2'),
    clampNumber: (value, min, max) => Math.min(max, Math.max(min, value)),
    teamLabel: (value) => value, userTeam: () => 'PHI',
  };
  vm.createContext(ctx);
  vm.runInContext(slice(app, 'function contractLabel(', 'function playerHeadshotMarkup('), ctx);
  vm.runInContext(slice(app, 'function salaryHorizonChart(', '// Dialog title-bar icon'), ctx);
  vm.runInContext(slice(assets, 'function assetContractCell(', '// The same few lines the preseason outlook'), ctx);
  return ctx;
}

// Edgecombe's rookie deal before the 27-28 decision: one signed season, then two team options.
const rookie = {id: 'vj', name: 'VJ Edgecombe', salary_by_year: {'2026-27': 11.7, '2027-28': 12.2, '2028-29': 15.4},
  option_by_year: {'2027-28': 'rookie_option', '2028-29': 'rookie_option'}};
const veteran = {id: 'jo', name: 'Joel Embiid', salary_by_year: {'2026-27': 58.1, '2027-28': 62.7, '2028-29': 67.4},
  option_by_year: {'2028-29': 'player_option'}};

test('contract text counts signed seasons and names the option years after them', () => {
  const ctx = context();
  assert.equal(ctx.contractSpan(rookie).text, '$11.7M × 1 + 2 team options');
  assert.equal(ctx.contractSpan(veteran).text, '$58.1M × 2 + player option');
  assert.equal(ctx.contractSpan({salary_by_year: {'2026-27': 9, '2027-28': 9.5}}).text, '$9.0M × 2');
  const markup = ctx.contractSpanMarkup(veteran);
  assert.match(markup, /\$58\.1M\u00a0×\u00a02<span class="contract-option-words is-player-option"> \+ player option<\/span>/);
  assert.match(markup, /28-29: player option\. He chooses to play this season at \$67\.4M or become a free agent; not guaranteed yet\./);
  assert.match(ctx.contractSpanMarkup(rookie, '2026-27', {stacked: true}), /<small class="contract-option-words is-team-option"> \+ 2 team options<\/small>/);
});

test('the payroll chart stripes option years by whose choice they are and keys them in the legend', () => {
  const ctx = context();
  const plain = {id: 'tm', name: 'Tyrese Maxey', salary_by_year: {'2026-27': 40.8, '2027-28': 43.6, '2028-29': 46.4}};
  const html = ctx.salaryHorizonChart({seasons: ['2026-27', '2027-28', '2028-29', '2029-30'], rows: [rookie, veteran, plain]});
  const segments = (id) => [...html.matchAll(new RegExp(`<i class="([^"]*)" data-player-id="${id}"`, 'g'))].map((m) => m[1]);
  assert.deepEqual(segments('vj').map((c) => c.includes('is-team-option')), [false, true, true]);
  assert.deepEqual(segments('jo').map((c) => c.includes('is-player-option')), [false, false, true]);
  assert.ok(segments('tm').every((c) => !c.includes('is-option')));
  assert.match(html, /<span>Tax<\/span><span>Hard cap<\/span><em class="salary-legend-option is-team-option">Team option<\/em><em class="salary-legend-option is-player-option">Player option<\/em>/);
  assert.match(html, /\$12\.2M · VJ Edgecombe\n27-28: team option \(rookie scale\)\. The team chooses to keep him at \$12\.2M or let him go/);
  const none = ctx.salaryHorizonChart({seasons: ['2026-27'], rows: [plain]});
  assert.doesNotMatch(none, /salary-legend-option/, 'no option keys when the chart shows no option');
});

test('the contracts table colours option years and a kept option is not a new deal', () => {
  const ctx = context();
  const seasons = ['2026-27', '2027-28', '2028-29'];
  assert.match(ctx.assetContractCell(rookie, '2028-29', seasons), /class="asset-contract-option is-team-option"[^>]*>\$15\.4M/);
  // After both options are kept, the rookie scale's fourth-year raise (about 26%) is still the same deal.
  const kept = {...rookie, option_by_year: {}, kept_option_by_year: {'2027-28': 'rookie_option', '2028-29': 'rookie_option'}};
  assert.doesNotMatch(ctx.assetContractCell(kept, '2028-29', seasons), /asset-contract-new-deal/);
  // A real new deal after it still takes the new-contract colour.
  const extended = {...kept, salary_by_year: {...kept.salary_by_year, '2029-30': 30}};
  assert.match(ctx.assetContractCell(extended, '2029-30', [...seasons, '2029-30']), /asset-contract-new-deal/);
});
