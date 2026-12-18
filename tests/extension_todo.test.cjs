// PASS1-1213 (worker C2): the sidebar's "Extensions: N eligible" and "Rookie extension" rows opened Home's depth chart
// (its Contracts line ticked) and left you to find the players. Each row now carries the players it is about; once
// the page is open the first one is scrolled into view and each one's tile and contract line glow for a moment.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "nba_gm_data", "gui", "progress.js"), "utf8");

function loadProgress(save, {data = {}, rows = [], document = null} = {}) {
  const listeners = [];
  const context = {
    document: document || {addEventListener(type, fn) { listeners.push([type, fn]); }},
    state: {home: {save}, data, hydrating: false, draftPresentationStage: ""},
    dashboardPhaseKind: () => "", requiredClipboardDecision: () => "", offseasonCalendar: () => ({}), tradeDeadlineDate: () => "2030-02-05",
    teamLabel: (team) => String(team?.abbrev || team || ""), userTeam: () => "WAS", rosterRows: () => rows,
    setTimeout: (fn) => fn(), getComputedStyle: () => ({getPropertyValue: () => "#7cc4ff"}),
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(source, context);
  return {progress: context.window.GameProgress, listeners, context};
}
const preseason = {phase: "preseason", current_date: "2029-10-11", legal_actions: ["trades", "extensions"], pending_counts: {}};
const roster = [{id: "player_a", name: "A", extension_eligible: true}, {id: "player_b", name: "B", extension_eligible: false}, {id: "player_c", name: "C", extension_eligible: true}];

test("Extensions: N eligible carries the eligible players and the row says so in its markup", () => {
  const {progress} = loadProgress(preseason, {data: {dashboard: {extension_window_open: true}}, rows: roster});
  const job = progress.jobs(progress.context()).find((row) => row.label === "Extensions");
  assert.equal(job.detail, "2 eligible");
  assert.deepEqual([...job.go.find], ["player_a", "player_c"]);
  assert.match(progress.listMarkup(), /data-pages-go="contracts" data-progress-find="player_a player_c"/);
});

test("a rookie extension row points at its players; a rookie option row does not", () => {
  const items = [
    {kind: "rookie_extension", player_id: "player_r", status: "open", deadline: "2029-10-20"},
    {kind: "rookie_option", player_id: "player_o", status: "pending", deadline: "2029-11-02"},
  ];
  const {progress} = loadProgress(preseason, {data: {dashboard: {extension_window_open: true}, setRoster: {items}}, rows: []});
  const jobs = progress.jobs(progress.context());
  assert.deepEqual([...jobs.find((row) => row.label === "Rookie extension: 1").go.find], ["player_r"]);
  assert.equal(jobs.find((row) => row.label === "Rookie option: 1").go.find, null);
  const html = progress.listMarkup();
  assert.match(html, /Rookie extension: 1<\/b>[^]*?<\/button>/);
  assert.match(html, /data-pages-go="contracts" data-progress-find="player_r"/);
  assert.equal((html.match(/data-progress-find=/g) || []).length, 1, "no eligible veterans, no rookie options: one row points");
});

test("with the window shut the row is closed and points at no one", () => {
  const {progress} = loadProgress({...preseason, phase: "regular_season", current_date: "2029-11-22", legal_actions: ["trades"]}, {data: {dashboard: {extension_window_open: false}}, rows: roster});
  const job = progress.jobs(progress.context()).find((row) => row.label === "Extensions");
  assert.equal(job.kind, "shut");
  assert.ok(!/data-progress-find/.test(progress.listMarkup()));
});

test("clicking the row scrolls to the first eligible player on the chart and makes each one glow", () => {
  const made = [];
  const node = (id) => {
    const deal = {animate: (frames) => made.push(["deal", id, frames.length])};
    return {id, getClientRects: () => [1], scrollIntoView: (opts) => made.push(["scroll", id, opts.block]), animate: () => made.push(["row", id]),
      querySelector: (sel) => (/depth-deal/.test(sel) ? deal : null)};
  };
  const nodes = {player_a: node("player_a"), player_c: node("player_c")};
  const listeners = [];
  const document = {
    addEventListener(type, fn) { listeners.push([type, fn]); },
    querySelector: () => null,   // the chart is not sliding
    querySelectorAll: (sel) => { const id = /data-depth-id="([^"]+)"/.exec(sel)?.[1]; return id && nodes[id] ? [nodes[id]] : []; },
    documentElement: {},
  };
  loadProgress(preseason, {data: {dashboard: {extension_window_open: true}}, rows: roster, document});
  const row = {dataset: {progressFind: "player_a player_c"}};
  const target = {closest: (sel) => (sel === "[data-progress-find]" ? row : null)};
  for (const [type, fn] of listeners) if (type === "click") fn({target});
  assert.deepEqual(made[0], ["scroll", "player_a", "center"]);
  assert.deepEqual(made.filter((m) => m[0] === "row").map((m) => m[1]), ["player_a", "player_c"]);
  assert.deepEqual(made.filter((m) => m[0] === "deal").map((m) => m[1]), ["player_a", "player_c"]);
});

test("a teammate dispute you have answered is one quiet line, not a job; one you have not answered is one unhappy player", () => {
  const dispute = (answered) => ({a: "p1", b: "p2", a_name: "Kasparas Jakučionis", b_name: "Remy Wallace-Rhodes", stage: "tension", answered});
  const open = loadProgress(preseason, {data: {dashboard: {locker_room_open: 1, locker_room_disputes: [dispute(false)]}}, rows: []}).progress.jobs;
  const answered = loadProgress(preseason, {data: {dashboard: {locker_room_open: 0, locker_room_disputes: [dispute(true)]}}, rows: []});
  const jobs = answered.progress.jobs(answered.progress.context());
  assert.equal(jobs.find((row) => row.label === "Locker room"), undefined);
  const line = jobs.find((row) => row.label === "Teammate dispute");
  assert.equal(line.kind, "done");
  assert.equal(line.detail, "Jakučionis and Wallace-Rhodes still at odds");
  const unanswered = loadProgress(preseason, {data: {dashboard: {locker_room_open: 1, locker_room_disputes: [dispute(false)]}}, rows: []});
  const list = unanswered.progress.jobs(unanswered.progress.context());
  assert.equal(list.find((row) => row.label === "Locker room").detail, "1 player unhappy");
  assert.equal(list.find((row) => row.label === "Teammate dispute"), undefined);
  assert.equal(typeof open, "function");
});
