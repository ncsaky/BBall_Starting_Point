// Looking at another team never changes Home's or the management screens' team (PASS6-WANTS, user 2026-12-15):
// every way in (a standings row, the Home team picker, the Trade Room's roster button) opens the team page, and the
// dashboard team stays yours. Only your own team resets the dashboard.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const between = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

function harness() {
  const calls = {opened: [], ensured: 0, rendered: 0};
  const state = {dashboardTeam: '', dashboardStandingsConference: '', rotationDraft: {}, rotationLockedPlayerIds: new Set(), busyDepth: 0, view: 'dashboard'};
  const scope = vm.createContext({
    state, calls, userTeam: () => 'WAS', teamLabel: (t) => (typeof t === 'string' ? t : t?.abbrev || ''),
    ensureViewData: async () => { calls.ensured += 1; }, setBusy() {}, renderDashboard: () => { calls.rendered += 1; },
    closeAllModals() {}, TeamPage: {open: (t) => calls.opened.push(t)},
  });
  vm.runInContext(between(read('app-dashboard-blocks.js'), 'function lookingAtAnotherTeam', 'function wireDevelopmentLegend'), scope);
  vm.runInContext(between(read('assets-desktop.js'), 'async function openTeamRosterCard', 'function assetContractCell'), scope);
  return {scope, state, calls};
}

test('a standings row for another team opens its page and leaves Home on your team', async () => {
  const {scope, state, calls} = harness();
  await scope.switchDashboardTeam('BOS');
  assert.deepStrictEqual(calls.opened, ['BOS']);
  assert.strictEqual(state.dashboardTeam, 'WAS');
  assert.strictEqual(calls.ensured, 0, 'no dashboard reload for a look');
  assert.strictEqual(calls.rendered, 0);
});

test('a team that was left set from before is put back on yours', async () => {
  const {scope, state} = harness();
  state.dashboardTeam = 'BOS';
  await scope.switchDashboardTeam('LAL');
  assert.strictEqual(state.dashboardTeam, 'WAS');
});

test('your own team still resets the dashboard', async () => {
  const {scope, state, calls} = harness();
  await scope.switchDashboardTeam('WAS');
  await scope.switchDashboardTeam('');
  assert.strictEqual(state.dashboardTeam, 'WAS');
  assert.strictEqual(calls.opened.length, 0);
  assert.strictEqual(calls.ensured, 2);
});

test("the Trade Room's roster button opens the team page, not Home pointed at them", async () => {
  const {scope, state, calls} = harness();
  await scope.openTeamRosterCard('DEN');
  assert.deepStrictEqual(calls.opened, ['DEN']);
  assert.strictEqual(state.view, 'dashboard');
  assert.strictEqual(state.dashboardTeam, '');
  assert.strictEqual(calls.ensured, 0);
});

test('nothing in the app sets the dashboard team to anything but yours', () => {
  const offenders = [];
  for (const file of fs.readdirSync(gui).filter((name) => name.endsWith('.js'))) {
    read(file).split('\n').forEach((line, index) => {
      const set = line.match(/state\.dashboardTeam\s*=\s*([^;=][^;]*);/);
      if (!set) return;
      const value = set[1].trim();
      if (['""', 'userTeam()'].includes(value) || /^team \|\| userTeam\(\)$/.test(value)) return;
      offenders.push(`${file}:${index + 1} ${line.trim()}`);
    });
  }
  assert.deepStrictEqual(offenders, []);
});
