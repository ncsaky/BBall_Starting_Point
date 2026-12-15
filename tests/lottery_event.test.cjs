// The draft lottery event (LOTTERY-EVENT, 2026-12-01): when a sim stops on the lottery's May date the window opens
// with the odds and two choices, watch the reveal or skip to the result; both record it; the last button carries on
// with the sim that was running.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const app = require('./app_source.cjs')();
const cut = (start, end) => app.slice(app.indexOf(start), app.indexOf(end, app.indexOf(start)));

const team = (id) => ({id, abbrev: id.toUpperCase()});
const odds = Array.from({length: 16}, (_, i) => ({seed: i + 1, team: team(`t${i + 1}`), odds: [0.054, 0.054, 0.054][i] ?? 0.04}));
const reveal = Array.from({length: 16}, (_, i) => ({pick: i + 1, original_team: team(`t${16 - i}`), owner_team: team(`t${16 - i}`),
  starting_seed: 16 - i, movement: (16 - i) - (i + 1), ownership_changed: false}));
const event = (revealed) => ({year: '2027', date: '2027-05-09', team: team('t3'), in_lottery: true, phase: 'playoffs',
  your_picks: revealed ? [14] : [], lottery: {format: '3-2-1', draw_count: 16, odds, reveal: revealed ? reveal : [], revealed}});

function page() {
  const listeners = {click: []};
  const element = {
    hidden: true, innerHTML: '',
    addEventListener: (name, fn) => (listeners[name] ||= []).push(fn),
    querySelector: () => null,
    querySelectorAll: () => [],
    contains: () => true,
  };
  const calls = [];
  const advanced = [];
  const storage = new Map();
  const context = {
    console, setTimeout,
    escapeHtml: (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c])),
    escapeAttr: (value) => String(value ?? '').replace(/"/g, '&quot;'),
    teamLabel: (t) => t?.abbrev || String(t || ''),
    draftTeamLogo: () => '',
    state: {currentSave: 'test', home: {save: {lottery_event: {year: '2027', date: '2027-05-09'}}}},
    savePayload: () => ({save_name: 'test'}),
    userTeam: () => 'T3',
    showToast: (message) => calls.push(['toast', message]),
    action: async (name, payload) => {
      calls.push([name, payload]);
      if (name === 'draft_lottery_event') return {status: 'pending', event: event(false)};
      if (name === 'draft_reveal_lottery') return {status: 'revealed', first_viewing: true, event: event(true)};
      return {};
    },
    advance: async (payload) => { advanced.push(payload); },
    waitForSimulationIdle: async () => true,
    refreshHome: async () => calls.push(['refreshHome']),
    localStorage: {getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k)},
    requestAnimationFrame: () => {},
    document: {
      readyState: 'complete',
      getElementById: (id) => (id === 'lotteryEvent' ? element : {setAttribute() {}, removeAttribute() {}}),
      addEventListener: () => {},
      querySelector: () => null,
      documentElement: {dataset: {}},
      body: {classList: {add() {}, remove() {}}},
      activeElement: null,
    },
    TextDecoder,
  };
  context.window = context;
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read('simulation-presentation.js'), context);
  vm.runInContext('const GameSimulation = window.GameSimulation;' + cut('function draftLotteryOddsWorkspace(', 'function lotteryRevealKey(')
    + cut('function lotteryRevealKey(', 'function forgetLotteryReveal('), context);
  vm.runInContext('globalThis.GameSimulation = GameSimulation;' + read('lottery-event.js'), context);
  const click = (name) => listeners.click.forEach((fn) => fn({target: {closest: () => ({dataset: {lotteryEvent: name}, disabled: false})}}));
  return {context, element, calls, advanced, click};
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test('a pending or open lottery keeps the delayed Quick tour from intercepting Watch and Skip', async () => {
  const {context, click} = page();
  const onboarding = read('app-onboarding.js');
  context.state.view = 'dashboard';
  context.document.querySelector = () => ({});
  context.guideRead = () => ({});
  context.welcomeDue = () => false;
  let starts = 0, pending;
  context.startGameTutorial = () => { starts++; };
  context.clearTimeout = () => { pending = null; };
  context.setTimeout = (fn) => { pending = fn; return 1; };
  vm.runInContext(onboarding.slice(onboarding.indexOf('let onboardingTimer'), onboarding.indexOf('function openWelcomeLocked')), context);

  context.queueOnboarding();
  assert.equal(pending, null, 'the save already has a waiting lottery');
  const checkpoint = context.state.home.save.lottery_event;
  context.state.home.save.lottery_event = null;
  context.queueOnboarding();
  assert.equal(typeof pending, 'function');
  context.state.home.save.lottery_event = checkpoint;
  await context.LotteryEvent.open();
  click('skip');
  await flush();
  assert.equal(context.state.home.save.lottery_event, null);
  pending(); // A timer scheduled before opening fires while the result is still visible.
  assert.equal(starts, 0);
  click('done');
  await flush();
  context.queueOnboarding();
  pending();
  assert.equal(starts, 1, 'the tour is available once the lottery closes');
});

test('what carries on after the lottery: the date asked for, the same playoff button, or nothing', () => {
  const {context} = page();
  const resume = context.LotteryEvent.resumeFor;
  const week = resume({date: '2027-05-09', requested_to_date: '2027-05-14'}, {days: 7, checkpoint_days: 31}, {});
  assert.deepEqual({...week}, {checkpoint_days: 31, to_date: '2027-05-14', next_event: false});
  assert.equal(resume({date: '2027-05-09', requested_to_date: '2027-05-09'}, {days: 1}, {}), null);
  const all = resume({date: '2027-05-09'}, {next_event: true, postseason_sim: 'all'}, {result: {games_simulated: 9}});
  assert.equal(all.postseason_sim, 'all');
  assert.equal(resume({date: '2027-05-09'}, {postseason_sim: 'game'}, {result: {games_simulated: 2}}), null);
  assert.equal(resume({date: '2027-05-09'}, {postseason_sim: 'game'}, {result: {games_simulated: 0}}).postseason_sim, 'game');
  assert.equal(resume(null, null, null), null);
});

test('the event opens on the odds with both choices and your chance at the first pick', async () => {
  const {context, element, calls} = page();
  assert.equal(await context.LotteryEvent.open({date: '2027-05-09', year: '2027'}, {postseason_sim: 'all'}, {result: {}}), true);
  assert.equal(element.hidden, false);
  assert.match(element.innerHTML, /2027 Draft Lottery/);
  assert.match(element.innerHTML, /Sunday, May 9/);
  assert.match(element.innerHTML, /data-lottery-event="watch"[^>]*>Watch the reveal</);
  assert.match(element.innerHTML, /data-lottery-event="skip"[^>]*>Skip to the result</);
  assert.match(element.innerHTML, /You go in at No\. 3, with a 5\.4% chance at the first pick\./);
  assert.equal((element.innerHTML.match(/class="draft-odds-row"/g) || []).length, 16);
  assert.deepEqual(calls.map(([name]) => name), ['draft_lottery_event']);
  assert.equal(context.LotteryEvent.isOpen(), true);
});

test('a team the repeat-winner limit bars from the first pick says why, on its row and on your line', () => {
  const {context} = page();
  const rows = [{seed: 1, team: team('t1'), odds: 0.08, highest_pick: 1},
    {seed: 2, team: team('t2'), odds: 0, highest_pick: 2},
    {seed: 3, team: team('t3'), odds: 0, highest_pick: 6}];
  const html = context.draftLotteryOddsWorkspace({year: '2028', lottery: {format: '3-2-1', odds: rows}});
  const marks = [...html.matchAll(/data-draft-asset-tooltip="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(marks, ['Barred from the top pick by the repeat-winner limit: picked first last year.',
    'Barred from the top pick by the repeat-winner limit: top five two years running, so No. 6 at best.']);
  assert.equal(context.lotteryBarredMark(rows[0]), '');
  assert.equal(context.lotteryBarredMark({odds: 0.04}), '');   // the weighted lottery before 2027 has no limits
  assert.match(read('lottery-event.js'), /chance at the first pick\.\$\{lotteryBarredMark\(row\)\}/);
});

test('skipping records the lottery, shows the whole order and carries on with the sim', async () => {
  const {context, element, calls, advanced, click} = page();
  await context.LotteryEvent.open({date: '2027-05-09', year: '2027'}, {next_event: true, postseason_sim: 'all'}, {result: {}});
  click('skip');
  await flush(); await flush();
  const opened = calls.find(([name]) => name === 'draft_reveal_lottery');
  assert.equal(opened[1].event, true);
  assert.equal((element.innerHTML.match(/data-revealed="true"/g) || []).length, 16);
  assert.match(element.innerHTML, /You pick No\. 14\./);
  assert.match(element.innerHTML, /data-lottery-event="done"[^>]*>Continue the sim</);
  assert.equal(context.state.home.save.lottery_event, null);
  click('done');
  await flush(); await flush();
  assert.equal(context.LotteryEvent.isOpen(), false);
  assert.equal(advanced.length, 1);
  assert.equal(advanced[0].postseason_sim, 'all');
});

test('watching opens the envelopes one by one, can be cut short, and goes back to the playoffs', async () => {
  const {context, element, click, calls, advanced} = page();
  await context.LotteryEvent.open({date: '2027-05-09', year: '2027', requested_to_date: '2027-05-09'}, {days: 1}, {result: {}});
  click('watch');
  await flush(); await flush();
  assert.equal(context.state.lotteryRevealRunning, true);      // the sim buttons wait while it plays
  assert.match(element.innerHTML, /data-lottery-event="finish"[^>]*>Skip to the result</);
  assert.match(element.innerHTML, /is-unrevealed/);
  click('finish');
  assert.equal(context.state.lotteryRevealRunning, false);
  assert.equal((element.innerHTML.match(/data-revealed="true"/g) || []).length, 16);
  assert.match(element.innerHTML, /data-lottery-event="done"[^>]*>Back to the playoffs</);
  click('done');
  await flush(); await flush();
  assert.equal(advanced.length, 0);
  assert.ok(calls.some(([name]) => name === 'refreshHome'));
});

test('the page loads the window and its styles, after the draft room cards it reuses', () => {
  const html = read('index.html');
  assert.match(html, /<div id="lotteryEvent" class="season-slideshow lottery-event" hidden><\/div>/);
  assert.ok(html.indexOf('/app-draft-offseason.js') < html.indexOf('/lottery-event.js'));
  assert.match(html, /href="\/lottery-event\.css\?v=/);
  assert.match(read('app-sim.js'), /result\.lottery_checkpoint \|\| result\.status === "draft_lottery"/);
});
