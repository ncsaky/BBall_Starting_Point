// UI notes, 2026-12-10 (batch 21:05): a "Sim N days" control from late summer to the roster deadline, a Free agents
// tool for the players still unsigned after the market days, the depth chart's pieces sliding when it changes shape,
// a contract line that updates (and flashes) after a rookie option, no stop on a signing-day recap, and a player
// card whose pages sit side by side instead of behind tabs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const gui = path.join(root, 'src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function loadProgress(save, extra = {}) {
  const context = {
    document: {addEventListener() {}},
    state: {home: {save}, data: extra.data || {}, hydrating: false, draftPresentationStage: '', ...(extra.state || {})},
    dashboardPhaseKind: () => extra.kind || '', requiredClipboardDecision: () => '',
    offseasonCalendar: () => extra.dates || {}, tradeDeadlineDate: () => '2028-02-05',
    teamLabel: (team) => String(team?.abbrev || team || ''), userTeam: () => 'WAS', rosterRows: () => [],
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read('progress.js'), context);
  return context.window.GameProgress;
}
const camp = (date, more = {}) => ({phase: 'training_camp', current_date: date, roster_deadline: '2027-10-20', legal_actions: [], pending_counts: {}, ...more});

test('late summer and camp have a Sim N days control: one day to start, up to the roster deadline', () => {
  const progress = loadProgress(camp('2027-09-01'));
  const dock = progress.dock(progress.context());
  assert.equal(dock.main.label, 'Go to the preseason');
  const html = dock.more[0].html;
  assert.match(html, /class="progress-days" data-sim-days-max="49"/, 'Sep 1 to Oct 20');
  assert.match(html, /Sim <b data-sim-days-label>1 day<\/b>/);
  assert.match(html, /data-sim-days-step="-1" aria-label="One day fewer" disabled/, 'never fewer than one day');
  assert.match(html, /min="1" max="49" step="1" value="1"/);
  assert.match(progress.dockMarkup(), /progress-days/);
});

test('the count is kept between sims, never past the deadline, and the control leaves on the deadline day', () => {
  const kept = loadProgress(camp('2027-10-17'), {state: {simDaysCount: 9}});
  const html = kept.dock(kept.context()).more[0].html;
  assert.match(html, /data-sim-days-max="3"/);
  assert.match(html, /value="3"/, 'nine days asked, three left');
  assert.match(html, /data-sim-days-step="1" aria-label="One day more" disabled/);
  const last = loadProgress({...camp('2027-10-20'), phase: 'preseason'}, {data: {setRoster: {items: []}}});
  assert.equal(last.dock(last.context()).more.length, 0);
  const preseason = loadProgress({...camp('2027-10-02'), phase: 'preseason'}, {data: {setRoster: {items: [], calendar: {opening_night: '2027-10-21'}}}});
  const dock = preseason.dock(preseason.context());
  assert.equal(dock.main.label, 'Start the season');
  assert.match(dock.more[0].html, /data-sim-days-max="18"/);
});

test('Sim plays the chosen number of days, one at a time, and the save carries the deadline', () => {
  const progress = read('progress.js');
  assert.match(progress, /advance\(\{days: count, checkpoint_days: count\}\)/);
  assert.match(progress, /c\.dates\.roster_deadline \|\| c\.save\.roster_deadline \|\| c\.dates\.opening_night/);
  assert.match(fs.readFileSync(path.join(root, 'src/nba_gm_data/save.py'), 'utf8'), /"roster_deadline": status_roster_deadline\(save\),/);
  assert.match(read('progress.css'), /\.progress-days-step/);
});

test('a Free agents tool opens the players still unsigned once the market days are over', () => {
  const pages = read('card-pages.js');
  assert.match(pages, /\['data-pages-tool="freeagents"', [^\n]*"Free agents"\]/);
  assert.match(pages, /id === "freeagents" && typeof openFreeAgentsTool === "function"/);
  assert.match(pages, /id: "free-agents", group: "home", hiddenTab: true, popup: true, label: "Free Agents", when: \(\) => !freeAgencyOn\(\)/);
  const fa = read('app-free-agency.js');
  assert.match(fa, /async function openFreeAgentsTool\(/);
  assert.match(fa, /pages\?\.go\?\.\("free-agents"\)/);
  assert.match(read('app-clipboard.js'), /signingsOpen/);
  // After a signing there, the page stays open with the room read again (it went back to Home).
  assert.match(fa, /const onTool = pages\?\.current\?\.\(\) === "free-agents";/);
  assert.match(read('app-player-card.js'), /await refreshFreeAgencyAfterOffer\(nextRoom\);\n\}/);
});

test('outside the market days the table drops the bidding columns: he answers your offer himself', () => {
  const fa = read('app-free-agency.js');
  const start = fa.indexOf('function freeAgencyBidding(');
  const context = {state: {data: {}}};
  vm.createContext(context);
  vm.runInContext(fa.slice(start, fa.indexOf('\n}\n', start) + 3), context);
  for (const phase of ['re_signing', 'free_agency']) assert.equal(context.freeAgencyBidding({phase}), true, phase);
  assert.equal(context.freeAgencyBidding({}), true, 'no phase: the market as before');
  for (const phase of ['late_summer', 'training_camp', 'preseason', 'regular_season']) assert.equal(context.freeAgencyBidding({phase}), false, phase);
  assert.match(fa, /\.\.\.\(freeAgencyBidding\(room\) \? \[\["bids", "Has bids"/);
});

test('the depth chart slides each piece of a cell when its shape changes, and stays still with reduced motion', () => {
  const depth = read('home-depth.js');
  assert.match(depth, /const PIECES = "\.depth-slot, \.depth-photo, \.depth-starter > \.depth-name, \.depth-player > \.player-headshot-frame, \.depth-who, \.depth-line";/);
  assert.match(depth, /prefers-reduced-motion: reduce/);
  assert.match(depth, /globalThis\.HomeDepth = Object\.freeze\(\{[^}]*snapshot: contractTexts, flashChanged/);
});

test('after a rookie option the roster is read again and the changed contract line flashes', () => {
  const offseason = read('app-draft-offseason.js');
  assert.match(offseason, /const before = globalThis\.HomeDepth\?\.snapshot\?\.\(\);/);
  assert.match(offseason, /globalThis\.HomeDepth\?\.flashChanged\?\.\(before\);/);
  const css = read('home-pass.css');
  assert.match(css, /@keyframes depth-contract-updated/);
  assert.match(css, /\.depth-line\[data-depth-show="contracts"\]\.is-updated/);
});

test('when the market days end the game goes straight on to late summer, with no recap stop', () => {
  const card = read('app-player-card.js');
  assert.match(card, /if \(done && result\.result\?\.status !== "late_summer"\) \{\n\s*const finish = await action\("advance_free_agency", \{ \.\.\.savePayload\(\), team: userTeam\(\), mode: "end", seed: 7, interactive: true \}\);/);
  assert.match(card, /"Free agency is over: on to late summer\."/);
});

test('on a page the player card has no tabs: its pages sit side by side and scroll sideways', () => {
  const card = read('app-player-card.js');
  assert.match(card, /pageStrip\.className = 'player-page-strip';/);
  assert.match(card, /globalThis\.CardPages\?\.wireStrip\?\.\(pageStrip\);/);
  assert.match(read('card-pages.js'), /wireStrip/);
  assert.match(read('player-page.css'), /\.is-page-strip > \.player-page-strip/);
});
