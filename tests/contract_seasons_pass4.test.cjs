// Pass 4 (item 1): every contract line reads from the season it is about. Darius Acuff Jr. in 2033-34 read
// "$8.0M × 10 + player option" on a trade tile: the tile counted from his 2026-27 rookie salary. The same contract now
// reads the same on the trade tile, the trade lists' Details, the opening-roster table and Home's depth chart.
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');

const app = require('./app_source.cjs')();
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));
const fn = (name) => { const start = app.search(new RegExp(`^function ${name}\\(`, 'm')); return app.slice(start, app.indexOf('\nfunction ', start + 1)); };

function context(save = {season: '2033-34'}) {
  const escape = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  const ctx = {
    state: {home: {save}, data: {}},
    escapeHtml: escape, escapeAttr: escape, money: (value) => `$${Number(value).toFixed(1)}M`,
    shortSeasonLabel: (season) => String(season).replace(/^\d{2}(\d{2})-(\d{2})$/, '$1-$2'),
  };
  vm.createContext(ctx);
  vm.runInContext(slice('function contractLabel(', 'function playerHeadshotMarkup('), ctx);
  vm.runInContext(['tradeAssetContract', 'tradeKnownNumber', 'tradeAssetSeasons', 'cutdownContractText', 'cutdownContractCell'].map(fn).join('\n'), ctx);
  return ctx;
}

// The stored seasons (salary_by_year lists every season of the record, paid ones included), as the trade lists send them.
const acuff = {
  id: 'acuff', name: 'Darius Acuff Jr.',
  salary_by_year: {'2026-27': 8.0, '2027-28': 8.4, '2028-29': 8.8, '2029-30': 11.2, '2030-31': 35.3, '2031-32': 38.1,
    '2032-33': 40.9, '2033-34': 43.7, '2034-35': 56.4, '2035-36': 56.4, '2036-37': 56.4},
  option_by_year: {'2036-37': 'player_option'},
  contract_terms: [{salary: 43732143, years: 1, start_season: '2033-34'}, {salary: 56350915, years: 2, start_season: '2034-35'}],
};

test('Acuff on a trade tile in 2033-34: this season, then the new deal, then his option (not $8.0M × 10)', () => {
  const ctx = context();
  const tile = ctx.tradeAssetContract(acuff);
  assert.match(tile, /\$43\.7M × 1, \$56\.4M × 2<small class="contract-option-words is-player-option"> \+ player option<\/small>/);
  assert.doesNotMatch(tile, /\$8\.0M|× 10/);
  // The raises and where the extension begins stay in the details (hover), and only seasons still to pay.
  assert.match(tile, /title="33-34 \$43\.7M · 34-35 \$56\.4M \(extension begins\) · 35-36 \$56\.4M · 36-37 \$56\.4M \(player option\)/);
  assert.doesNotMatch(tile, /26-27|32-33/);
  assert.equal(JSON.stringify(ctx.tradeAssetSeasons(acuff).map(({season, note}) => [season, note])),
    JSON.stringify([['2033-34', ''], ['2034-35', 'extension begins'], ['2035-36', ''], ['2036-37', 'player option']]));
});

test('no option, an exercised option and a rookie deal read from this season too', () => {
  const ctx = context();
  const plain = {salary_by_year: {'2031-32': 25.4, '2032-33': 26.7, '2033-34': 27.9, '2034-35': 29.2}};
  assert.match(ctx.tradeAssetContract(plain), />\$27\.9M × 2</);
  // Exercised options are signed money (option_by_year lists only options still to decide).
  const kept = {salary_by_year: {'2032-33': 8.8, '2033-34': 11.2}, option_by_year: {}};
  assert.match(ctx.tradeAssetContract(kept), />\$11\.2M × 1</);
  const rookie = {salary_by_year: {'2033-34': 11.7, '2034-35': 12.2, '2035-36': 15.4}, option_by_year: {'2034-35': 'rookie_option', '2035-36': 'rookie_option'}};
  assert.match(ctx.tradeAssetContract(rookie), /\$11\.7M × 1<small class="contract-option-words is-team-option"> \+ 2 team options/);
});

test('without the server deal starts the same contract still reads per deal from its terms, and the other screens agree', () => {
  const ctx = context();
  const card = {...acuff, contract_terms: undefined, deal_starts: ['2030-31', '2034-35']};
  assert.equal(ctx.contractSpan(card).text, '$43.7M × 1, $56.4M × 2 + player option');
  assert.equal(ctx.contractSpan(acuff).text, '$43.7M × 1, $56.4M × 2 + player option');
  assert.match(ctx.cutdownContractText(card), /\$43\.7M × 1, \$56\.4M × 2/);
  assert.match(ctx.cutdownContractCell(card), /<strong>\$43\.7M<\/strong><small>3 seasons left/);
});

test('the contract season leads the save season label: from June 17 a finished season is not part of a deal', () => {
  // June 2033: the save's label is still 2032-33 until October, the contract season is 2033-34.
  const june = context({season: '2032-33', contract_season: '2033-34'});
  assert.equal(june.contractSeasonNow(), '2033-34');
  assert.equal(june.contractSpan(acuff).text, '$43.7M × 1, $56.4M × 2 + player option');
  const older = context({season: '2032-33'});
  assert.equal(older.contractSeasonNow(), '2032-33', 'falls back to the save season when the server has not said');
});

test('the free-agency payroll chart starts at the contract season on the market stop too (June 30, not 32-33)', () => {
  const seen = [];
  const ctx = {
    state: {home: {save: {season: '2032-33', contract_season: '2033-34'}}, data: {dashboard: {}}},
    rosterRows: () => [{id: 'a'}], userTeam: () => 'WAS', escapeHtml: (v) => String(v),
    summaryContractChart: (rows, seasons) => { seen.push(seasons); return ''; },
  };
  vm.createContext(ctx);
  vm.runInContext(fn('offseasonPayrollMarkup'), ctx);
  ctx.offseasonPayrollMarkup('free_agency');
  ctx.offseasonPayrollMarkup('decide_who_to_keep');
  ctx.state.home.save = {season: '2033-34', contract_season: '2033-34'};
  ctx.offseasonPayrollMarkup('camp');
  assert.equal(JSON.stringify(seen), JSON.stringify([
    ['2033-34', '2034-35', '2035-36', '2036-37'], ['2033-34', '2034-35', '2035-36', '2036-37'], ['2033-34', '2034-35', '2035-36', '2036-37']]));
});
