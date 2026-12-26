// Trade room redo (2026-11-23): the deal tiles, the salary picture and the answer dial. The salary picture must say
// what the engine's salary check says (transactions.salary_matching_issue), so its numbers are pinned to the engine's.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const app = require('./app_source.cjs')();
const engine = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/transactions.py'), 'utf8');

function extract(name) {
  const start = app.search(new RegExp(`^function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `${name} not found`);
  const next = app.indexOf('\nfunction ', start + 1);
  return app.slice(start, next);
}

function context(extra = {}) {
  const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const ctx = {
    state: {home: {save: {user_team: {id: 'team_okc'}}}, teams: [], tradeAdditionalTeams: []},
    escapeHtml: escape, escapeAttr: escape, textValue: value => String(value ?? ''),
    money: value => `$${Number(value).toFixed(1)}M`, userTeam: () => 'OKC', teamLabel: value => String(value).replace('team_', '').toUpperCase(),
    tradeKnownNumber: value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null,
    tradeLegalityBadge: () => '', tradeLegalityIssues: () => '', frontOfficeReadMarkup: () => '<div class="front-office-read"></div>',
    playerHeadshotMarkup: asset => asset.headshot_url ? `<img src="${asset.headshot_url}">` : '',
    playerNameWithInjuryMarkup: (asset, name) => escape(name), shortSeasonLabel: value => value,
    playerRoleChip: role => `<span class="role-chip">${role}</span>`, performanceBarColor: () => '#3978d4', TRADE_VALUE_SCALE: 600, TRADE_VALUE_TOP: 900,
    ...extra,
  };
  vm.createContext(ctx);
  vm.runInContext(['combinesSalaries', 'tradeSalaryFlow', 'tradeReadout', 'tradePeopleRun', 'tradeMarginOf', 'tradeMarginMark', 'tradeCounterOffer', 'tradeAssetContract', 'tradePickViewWords', 'tradePickText', 'tradeRatingColor', 'tradeValueColor', 'tradeValueFraction', 'tradeValueBar', 'isTalkSubject', 'tradeHoldMark', 'tradeDealTile'].map(extract).join('\n'), ctx);
  // The shared contract helpers (app-dashboard-blocks.js) the tiles read contracts with.
  vm.runInContext(app.slice(app.indexOf('function contractLabel('), app.indexOf('function playerHeadshotMarkup(')), ctx);
  return ctx;
}

const cap = {season: '2026-27', salary_total_millions: 216.9, tax_line_millions: 200.43, hard_cap_millions: 221.69};
const player = (id, salary) => ({kind: 'player', id, salary_by_year: {'2026-27': salary}});

test('the salary picture uses the engine numbers: $7.5M floor, 125% of outgoing plus $5M, tax line, hard cap', () => {
  assert.match(engine, /"salary_floor": 7500000/);
  assert.match(engine, /"incoming_multiplier": 1\.25/);
  assert.match(engine, /plus = min\(float\(salary_config\.get\("incoming_plus", 7_500_000\)\), 5_000_000\)/);
  assert.match(engine, /incoming_salary > floor and incoming_salary > credit \* multiplier \+ plus and matching_applies\(after, active_season\)/);
  assert.match(engine, /return payroll_after > cap_lines_for_season\(season\)\["tax_line"\]/);
  assert.match(engine, /if adds_past_apron\(now, after, season\):/);
  assert.match(engine, /after > cap_lines_for_season\(season\)\["hard_cap"\] and after > current \+ 250_000/);
  assert.match(engine, /if after < minimum and after < current:/);
  assert.match(engine, /"minimum_roster": 12/);
  const ctx = context();
  const flow = (sends, receives, overrides = {}) => ctx.tradeSalaryFlow('OKC', {cap: {...cap, ...overrides}, players: Array(15).fill({})}, sends, receives);
  // 23.1 out can take back up to 23.1 * 1.25 + 5 = 33.875 above the tax line.
  assert.equal(flow([player('a', 23.1)], [player('b', 33.8)], {salary_total_millions: 200}).tone, 'good');
  const over = flow([player('a', 23.1)], [player('b', 34.5)]);
  assert.equal(over.tone, 'bad'); assert.match(over.status, /Takes back \$0\.7M too much/);
  // Under the tax after the deal: no matching needed, as in the engine.
  assert.match(flow([player('a', 5)], [player('b', 20)], {salary_total_millions: 150}).status, /Under the tax/);
  // Small incoming salary (at or under $7.5M) always fits the matching rule.
  assert.equal(flow([], [player('b', 7.5)], {salary_total_millions: 205}).tone, 'good');
  // Finishing above the hard cap from below is blocked; matching is checked first, like the engine.
  assert.match(flow([player('a', 10)], [player('b', 15)]).status, /over the hard cap/);
  // Roster minimum.
  assert.match(ctx.tradeSalaryFlow('OKC', {cap, players: Array(12).fill({})}, [player('a', 2)], []).status, /Roster drops to 11/);
  // Unknown salary is never shown as zero.
  assert.equal(flow([{kind: 'player', id: 'x', salary_by_year: {}}], []).status, 'Salary unknown');
});

test('the answer is one word, a dial and one short line; the numbers wait behind Details', () => {
  const ctx = context();
  const waiting = ctx.tradeReadout(null);
  assert.match(waiting, /Not asked yet/); assert.match(waiting, /class="tr-dial is-waiting"/); assert.doesNotMatch(waiting, /tr-dial-needle/);
  // PASS6-NEGO: the other team's exact margin is never drawn (it was "3.0 short of their price" with the needle at
  // 50 + margin x 4.5); a yes or no without a read puts the needle at a fixed place on its side of the price mark.
  const declined = ctx.tradeReadout({legality: {status: 'legal'}, partner_read: {lines: []},
    evaluations: [{perspective_team_id: 'team_atl', accepted: false, net_value: -1.5, acceptance_threshold: 1.5}]});
  assert.match(declined, /Declines/); assert.doesNotMatch(declined, /short of their price|3\.0/);
  assert.match(declined, /--tr-needle:-36\.0deg/);
  assert.match(declined, /<details class="tr-details"><summary>Details<\/summary>/);
  assert.doesNotMatch(declined, /id="applyBuiltTrade"/);
  const accepted = ctx.tradeReadout({legality: {status: 'legal'}, evaluations: [{perspective_team_id: 'team_atl', accepted: true, net_value: 4, acceptance_threshold: 1}]});
  assert.match(accepted, /Accepts/); assert.doesNotMatch(accepted, /above their price|3\.0/); assert.match(accepted, /id="applyBuiltTrade"[^>]*>Accept Trade/);
  const blocked = ctx.tradeReadout({legality: {status: 'illegal', issues: ['ATL incoming salary exceeds practical matching tolerance.']}, evaluations: []});
  assert.match(blocked, /Not possible/); assert.match(blocked, /ATL incoming salary exceeds/);
});

test('PASS61-DESK: a team another person runs keeps its numbers (as before Pass 6); a computer team does not', () => {
  const ctx = context();
  ctx.state.multiplayer = {league: {managers: [{team_id: 'team_okc'}, {team_id: 'team_atl'}]}};
  const person = {perspective_team_id: 'team_atl', accepted: false, net_value: -1.5, acceptance_threshold: 1.5, decision_reasons: ['net value -1.5 below threshold 1.5']};
  const declined = ctx.tradeReadout({legality: {status: 'legal'}, evaluations: [person]});
  assert.match(declined, /3\.0 short of their price/);
  assert.match(declined, /--tr-needle:-24\.3deg/, 'the needle at its margin: 50 - 3.0 x 4.5');
  const yes = ctx.tradeReadout({legality: {status: 'legal'}, evaluations: [{...person, accepted: true, net_value: 4, acceptance_threshold: 1}]});
  assert.match(yes, /3\.0 above their price/);
  // Two teams: each team's own margin beside its answer, a people-run one only.
  const both = ctx.tradeReadout({legality: {status: 'legal'}, evaluations: [person, {perspective_team_id: 'team_bos', accepted: false, net_value: -9, acceptance_threshold: 1}]});
  assert.match(both, /<b>ATL<\/b><span>No<\/span><em>−3\.0<\/em>/);
  assert.match(both, /<b>BOS<\/b><span>No<\/span><\/li>/);
  assert.doesNotMatch(both, /short of their price/, 'a computer team in the deal: no margin line');
  // A computer team (or one whose answer the server hid) keeps Pass 6's fixed places.
  ctx.state.multiplayer = null;
  assert.doesNotMatch(ctx.tradeReadout({legality: {status: 'legal'}, evaluations: [person]}), /short of their price/);
  ctx.state.multiplayer = {league: {managers: [{team_id: 'team_atl'}]}};
  assert.doesNotMatch(ctx.tradeReadout({legality: {status: 'legal'}, evaluations: [{...person, willingness_hidden: true}]}), /short of their price/);
});

test('a deal tile shows face, name, position and age, value as a bar, coloured OVR, $X × N, roles as a field', () => {
  const ctx = context();
  const html = ctx.tradeDealTile({kind: 'player', id: 'p1', name: 'Isaiah Hartenstein', headshot_url: '/h.png', position: 'C', age: 28,
    primary_off_role: 'Rollman', primary_def_role: 'Rim Protector', overall: 83.1, trade_value: 67.2,
    salary_by_year: {'2026-27': 23.1, '2027-28': 23.1, '2028-29': 23.1}}, {removeSide: 'from', fresh: true});
  // Taste deck round 3: value as its number with the bar beside it; roles as their own field; OVR as a whole number.
  for (const piece of ['/h.png', 'Isaiah Hartenstein', 'C · 28', 'class="tr-tile-roles"', '>Rollman<', '>Rim Protector<', '$23.1M\u00a0×\u00a03', '<strong>67.2</strong>', 'data-remove-side="from"', 'is-new'])
    assert.ok(html.includes(piece), piece);
  assert.match(html, /<b style="color:#[0-9a-f]{6}">83<\/b>/);
  assert.match(html, /class="tr-tile-value"[^>]*><strong>67\.2<\/strong><i><b style="width:31\.2%/);
  const pick = ctx.tradeDealTile({kind: 'pick', id: 'k', season: '2027', round: 1, original_team_abbrev: 'NOP', protection_summary: 'top-4 protected',
    label: '2027 R1 NOP (owned by ATL); top-4 protected; NOP keeps this pick if it lands in the protected range; ATL instead receives 2028 R1 NOP', trade_value: 92});
  // Round 6: the terms as a field and the full wording behind a Details drop-down (not a hover title).
  assert.match(pick, />2027 R1 NOP</); assert.match(pick, /class="tr-tile-note">top-4 protected</); assert.match(pick, /<details class="tr-tile-details"><summary>Details<\/summary><p>2027 R1 NOP \(owned by ATL\)/);
});

test('the builder keeps every tool: partner arrows, add team, final offer, ask, counters, four detail pages', () => {
  for (const marker of ['id="tradePartner"', 'data-trade-team-step="-1"', 'id="tradeAddTeam"', 'data-trade-add-team', 'id="tradeFinalOffer"',
    'id="evaluateTrade"', 'id="acceptCounterTrade"', 'id="editCounterTrade"', 'id="declineCounterTrade"', 'data-trade-remove-team',
    'data-trade-destination', '"Assets", "Value", "Payroll", "Team identity"', 'data-trade-sort=', 'data-asset-filter=', 'tradePickTermsMarkup()'])
    assert.ok(app.includes(marker), marker);
  assert.match(app, /state\.tradeVerdictFresh = true/);
  const css = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/trade-room.css'), 'utf8');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /box-shadow: inset 0 -3px var\(--tr-ink\) !important/); // one thick dark header line
});

test('over the second apron the Trade Room refuses two salaries for one bigger one', () => {
  const pay = (salary, minimum = false) => ({trade_pay: {salary, credit: salary, minimum, future: []}});
  const man = salary => ({kind: 'player', ...pay(salary)});
  const facts = {season: '2026-27', payroll: 230e6, tax: 200e6, hard: 221e6, second: 221e6, slack: 250000,
    floor: 7500000, multiplier: 1.25, plus: 5000000, future: []};
  const ctx = context();
  const flow = (sends, receives) => ctx.tradeSalaryFlow('GSW', {trade_payroll: facts, players: Array(15).fill({})}, sends, receives);
  const two = flow([man(12e6), man(12e6)], [man(23e6)]);
  assert.equal(two.status, 'Over the second apron');
  assert.match(two.fix, /can't add salaries together/);
  assert.match(two.fix, /at least .* or get .* under/);
  assert.equal(flow([man(12e6), man(12e6)], [man(12e6)]).tone, 'good');
  assert.equal(flow([man(24e6)], [man(12e6), man(11e6)]).tone, 'good');
});

test('the live check counts qualifying offers and cap charges, like the real one', () => {
  const facts = {season: '2026-27', payroll: 220.7e6, apron: 228.7e6, offers: 8e6, tax: 200e6, hard: 221.7e6, second: 221.7e6,
    cap: 165e6, slack: 250000, floor: 7500000, multiplier: 1.25, plus: 5000000, future: []};
  const ctx = context();
  const man = (salary, charge = salary) => ({kind: 'player', trade_pay: {salary, credit: salary, charge, minimum: false, future: []}});
  const flow = (extra, sends, receives) => ctx.tradeSalaryFlow('GSW', {trade_payroll: {...facts, ...extra}, players: Array(15).fill({})}, sends, receives);
  const blocked = flow({}, [man(12e6), man(12e6)], [man(24e6)]);
  assert.equal(blocked.status, 'Over the second apron');
  assert.match(blocked.fix, /its \$8\.0M in qualifying offers counts: withdrawing would fix this/);
  assert.equal(flow({apron: 220.7e6, offers: 0}, [man(12e6), man(12e6)], [man(24e6)]).tone, 'good');
  assert.ok(Math.abs(flow({}, [], []).apronAfter - 228.7) < 1e-6);   // what the room under the hard cap is counted from
});

test('the advice is rounded so that following it always works', () => {
  const facts = {season: '2026-27', payroll: 235e6, tax: 200e6, hard: 221e6, second: 221e6, slack: 250000,
    floor: 7500000, multiplier: 1.25, plus: 5000000, future: []};
  const ctx = context();
  const man = salary => ({kind: 'player', trade_pay: {salary, credit: salary, minimum: false, future: []}});
  const flow = (sends, receives) => ctx.tradeSalaryFlow('GSW', {trade_payroll: facts, players: Array(15).fill({})}, sends, receives);
  assert.match(flow([man(12e6), man(12e6)], [man(12.26e6)]).fix, /at least \$12\.1M, or get \$2\.3M under/);
  assert.equal(flow([man(12.1e6)], [man(12.26e6)]).tone, 'good');
  assert.match(flow([man(12e6)], [man(12.31e6)]).fix, /send \$0\.1M more, or finish \$14\.4M lower/);
});

test('a trade that would hard cap you says so before you offer it', () => {
  const facts = {season: '2026-27', payroll: 215e6, tax: 200e6, hard: 221.7e6, second: 221.7e6, cap: 165e6, slack: 250000,
    floor: 7500000, multiplier: 1.25, plus: 5000000, future: []};
  const ctx = context();
  const man = salary => ({kind: 'player', id: `p${salary}`, trade_pay: {salary, credit: salary, minimum: false, future: []}});
  const flow = (sends, receives) => ctx.tradeSalaryFlow('GSW', {trade_payroll: facts, players: Array(15).fill({})}, sends, receives);
  assert.match(flow([man(12e6), man(13e6)], [man(24e6)]).warn, /hard caps GSW at/);
  assert.equal(flow([man(24e6)], [man(12e6), man(11e6)]).warn, undefined);
});
