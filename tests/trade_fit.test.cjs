const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function picker(overrides = {}) {
  const ctx = vm.createContext({...overrides});
  for (const file of ['app-helpers', 'app-trade-tiles', 'app-dashboard-blocks', 'app-trades']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui', file + '.js'), 'utf8'), ctx);
  }
  return ctx;
}

const player = (id, salary, credit = salary) => ({
  id, name: id, kind: 'player', trade_pay: {salary, credit, future: [0, 0, 0]},
  salary_by_year: {'2026-27': Math.round(salary / 1e5) / 10},
});
function roster(team, payroll, players, selected = []) {
  const bench = Array.from({length: 15 - players.length}, (_, i) => ({...player(team + i, 2000000), trade_hold: {}}));
  return {team, selected, payload: {players: [...players, ...bench], trade_payroll: {
    season: '2026-27', payroll, tax: 200428000, hard: 221686000, minimum: 12, maximum: 24,
    multiplier: 1.25, plus: 5000000, floor: 7500000, triggered: null, future: [],
  }}};
}

test('a rounding edge in the builder stays blocked on the deal page', () => {
  const ctx = picker();
  const ware = player('Ware', 4654920), hauser = player('Hauser', 10848215);
  const a = roster('MIL', 197043714, [ware], [ware]), b = roster('BOS', 180600857, [hauser], [hauser]);
  const {base} = ctx.tradeSalaryOptions([a, b]);
  assert.equal(base.fits, false);
  assert.match(base.text, /MIL must send \$24K more/);
  assert.match(base.why, /MIL.*\$30K too much/);
  assert.equal(ctx.tradeSalaryFlow(a.team, a.payload, a.selected, b.selected).status, base.issue.status);
});

test('matches must clear both teams, exclude held players, and leave the offer untouched', () => {
  const ctx = picker();
  const small = player('Small', 17000000), big = player('Big', 50000000);
  const held = {...player('Held', 16000000), trade_hold: {until: '2027-01-15'}};
  const target = player('Target', 23000000);
  const teams = [roster('MIL', 210000000, [small, big, held]), roster('BOS', 210000000, [target], [target])];
  const before = JSON.stringify(teams);
  const fit = ctx.tradeSalaryOptions(teams);
  assert.equal(fit.singles, 1);
  assert.ok(fit.entries.get('Small').preview.fits);
  assert.equal(fit.entries.get('Big').preview.issue.team, 'BOS');
  assert.equal(fit.entries.has('Held'), false);
  assert.equal(JSON.stringify(teams), before);
  assert.match(ctx.tradeFitSummary(fit, teams), /1 player fits/);
  assert.match(ctx.tradeFitPreview(fit.entries.get('Small')), /✓ Salaries fit/);
  assert.match(ctx.tradeFitPreview(fit.entries.get('Target')), /No players left/);
  teams[0].selected = [held];
  assert.equal(ctx.tradeSalaryOptions(teams).singles, 0);
});

test('a pair turns into live one-player choices as soon as the first contract is selected', () => {
  const ctx = picker();
  const herro = player('Herro', 33000000), green = player('Green', 10044644), levert = player('LeVert', 14809200);
  const tatum = player('Tatum', 58456566);
  const teams = [roster('MIL', 197043714, [herro, green, levert]), roster('BOS', 180600857, [tatum], [tatum])];
  const options = ctx.tradeSalaryOptions(teams);
  assert.equal(options.pairs, 2);
  assert.equal(options.singles, 0);
  assert.match(ctx.tradeFitPreview(options.entries.get('Herro')), /Pair with one of.*Green.*LeVert/s);
  assert.equal(options.pairMarks, true);
  assert.match(ctx.tradeFitSummary(options, teams), /2 pairs fit/);
  assert.match(options.base.text, /MIL must send \$42\.8M more/);
  teams[0].selected.push(herro);
  assert.equal(ctx.tradeSalaryOptions(teams).singles, 2);
  teams[0].selected.push(green);
  const complete = ctx.tradeSalaryOptions(teams);
  assert.equal(complete.base.fits, true);
  assert.equal(complete.singles, 0);
  assert.equal(complete.entries.get('Herro').preview.fits, false);
});

test('guarantees, triggered hard caps, roster fill, future overages and unresolved money', () => {
  const ctx = picker();
  const a = roster('MIL', 208000000, []), facts = a.payload.trade_payroll;
  const out = player('out', 20000000, 4000000), back = player('back', 18000000);
  const flow = () => ctx.tradeSalaryFlow(a.team, a.payload, [out], [back]);
  assert.equal(flow().after, 206);
  assert.equal(flow().limit, 10);
  assert.equal(flow().tone, 'bad');
  out.trade_pay.credit = 20000000;
  assert.equal(flow().tone, 'good');
  facts.triggered = 208000000;
  back.trade_pay.salary = 20100000;
  assert.match(flow().status, /hard cap/);
  facts.triggered = 210000000;
  facts.reserve = {active: 12, places: 14, salary: 1500000};
  assert.match(flow().status, /fill roster/);
  facts.reserve = null;
  facts.future = [{season: '2027-28', payroll: 218000000, hard: 220000000}];
  back.trade_pay.future[0] = 4500001;
  assert.match(flow().status, /2027-28/);
  back.trade_pay.future[0] = 4500000;
  assert.equal(flow().tone, 'good');
  facts.unresolved = true;
  assert.equal(flow().tone, 'unknown');
  facts.unresolved = false;
  back.trade_pay.salary = null;
  assert.equal(flow().tone, 'unknown');
});

test('quiet on picks alone, multi-team offers and incomplete loads', () => {
  const ctx = picker();
  const a = roster('MIA', 150000000, [], [{kind: 'pick', id: 'first'}]), b = roster('MEM', 170000000, []);
  assert.equal(ctx.tradeSalaryOptions([a, b]), null);
  assert.equal(ctx.tradeSalaryOptions([a, b, b]), null);
  assert.equal(ctx.tradeSalaryOptions([a, {payload: {}}]), null);
});

test('row marker, keyboard preview and pointer preview use the same choice without selecting it', () => {
  const handlers = {};
  const make = name => ({addEventListener(type, fn) { handlers[name + type] = fn; }});
  const row = {...make('row'), isConnected: true, dataset: {}, getBoundingClientRect: () => ({left: 0, right: 440, top: 166, height: 34})};
  const input = {...make('box'), dataset: {assetId: 'Sender'}, closest: () => row, setAttribute() {}, matches: () => true};
  const page = {...make('page'), append() {}, querySelectorAll: () => [input], getBoundingClientRect: () => ({top: 0, left: 0, width: 900, height: 400})};
  const card = {style: {}, offsetWidth: 312, offsetHeight: 100, setAttribute() {}};
  const ctx = picker({clearTimeout() {}, setTimeout: fn => fn()});
  ctx.document = {createElement: () => card};
  const target = player('Target', 23000000);
  const teams = [roster('MIL', 210000000, [player('Sender', 17000000)]), roster('BOS', 210000000, [target], [target])];
  ctx.wireTradeSalaryOptions({querySelector: () => page}, ctx.tradeSalaryOptions(teams));
  assert.equal(row.dataset.salaryFit, '$');
  handlers.boxfocus();
  assert.equal(card.hidden, false);
  assert.match(card.innerHTML, /Sender.*Salaries fit/s);
  assert.equal(card.style.left, '456px');
  handlers.boxblur();
  assert.equal(card.hidden, true);
  handlers.rowpointermove({pointerType: 'mouse'});
  assert.equal(card.hidden, false);
  handlers.pagescroll();
  assert.equal(card.hidden, true);
  assert.equal(teams[0].selected.length, 0);
});

test('pair markers stay off when nearly every contract could be half of a pair', () => {
  const ctx = picker();
  const herro = player('Herro', 33000000), tatum = player('Tatum', 58456566);
  const mids = Array.from({length: 5}, (_, i) => player('Mid' + i, 10000000));
  const teams = [roster('MIL', 197043714, [herro, ...mids]), roster('BOS', 180600857, [tatum], [tatum])];
  const options = ctx.tradeSalaryOptions(teams);
  assert.equal(options.pairs, 5);
  assert.equal(options.pairMarks, false);
  assert.match(ctx.tradeFitSummary(options, teams), /Takes two players/);
  assert.match(ctx.tradeFitSummary(options, teams), /MIL<\/strong><small>nothing yet/);
});
