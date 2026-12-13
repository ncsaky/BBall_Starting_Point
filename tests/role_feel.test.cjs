// ROLE-FEEL: the minutes sliders' forecast (home-depth.js roleForecast) gives the same answers as the game's own rules
// (player_people.role_forecast, tests/test_role_feel.py), from the same cases.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CASES = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/role_feel_cases.json'), 'utf8'));
const modules = ['app-helpers', 'app-format', 'app-dashboard-blocks', 'home-depth'].map(name =>
  new vm.Script(fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui', name + '.js'), 'utf8'), {filename: name}));

function depth() {
  const state = {data: {dashboard: {rotation: []}}, rotationDraft: {}, rotationLockedPlayerIds: new Set()};
  const ctx = vm.createContext({state, setTimeout() {}, clearTimeout() {}});
  modules.forEach(script => script.runInContext(ctx));
  return ctx.HomeDepth;
}
const book = (today = CASES.today) => ({role_rules: CASES.rules, role_dates: CASES.dates, role_today: today, role_season_end: CASES.season_end});

test('the page forecasts what the game decides, case by case', () => {
  const {roleForecast} = depth();
  for (const item of CASES.cases) {
    const got = roleForecast(item.outlook, item.minutes, book(item.today));
    assert.deepEqual({...got}, item.expect, item.name);
  }
});

test('the forecast reads as a short line', () => {
  const {roleForecast, rolePhrase} = depth();
  const [cut, par, , settles, , deep] = CASES.cases;
  assert.equal(rolePhrase(roleForecast(cut.outlook, cut.minutes, book())), 'Agent calls in Dec');
  assert.equal(rolePhrase(roleForecast(par.outlook, par.minutes, book())), '');
  assert.equal(rolePhrase(roleForecast(settles.outlook, settles.minutes, book())), 'Settles in Dec');
  assert.equal(rolePhrase(roleForecast(deep.outlook, deep.minutes, book())), 'Goes public in Dec');
  const out = {...cut.outlook, stage: 'unhappy', about: 'role', months: 0, wait: 1};
  assert.equal(rolePhrase(roleForecast(out, 6, book())), 'Asks out in Dec');
});
