// Pass 2 (Dec 13 night): the game should feel smooth. These guard the fixes the coordinator made to how Home redraws,
// how a sim starts and ends, and how the Trade Room opens.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const GUI = path.join(__dirname, "..", "src", "nba_gm_data", "gui");
const read = (file) => fs.readFileSync(path.join(GUI, file), "utf8");
const between = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

test("the page on screen, drawn again, does not fade in from nothing (the end of a sim blanked the whole board)", () => {
  const pages = read("card-pages.js");
  assert.match(pages, /const lastOnScreen = new Map\(\)/);
  assert.match(pages, /const onScreenBefore = lastOnScreen\.get\(saveKey\)/);
  assert.match(pages, /const redrawn = previous === null && onScreenBefore === pageId;/);
  assert.match(pages, /classList\.toggle\("is-still", redrawn\)/);
  assert.match(pages, /classList\.toggle\("is-still", !detailShown && onScreenBefore === DETAIL\)/);
  assert.match(read("card-pages.css"), /\.pages-page\.is-still:not\(\[hidden\]\) \{ animation: none; \}/);
});

test("the end of a sim and the clock's new day draw in place: lists keep their scroll, the focused control its focus", () => {
  const sim = read("app-sim.js");
  const end = between(sim, "syncDevelopmentAdvanceState(previousDevelopmentSignature);", "window.SimRecap?.afterStep(result, payload);");
  assert.match(end, /renderKeepingPlace\(\);/);
  assert.doesNotMatch(end, /\n    render\(\);/);
  assert.match(read("day-clock.js"), /globalThis\.renderKeepingPlace\(\);/);

  // Behaviour: a scrolled list and the focused control survive a redraw that builds new elements.
  const shell = read("app-shell.js");
  const code = between(shell, "function renderKeepingPlace()", "globalThis.renderKeepingPlace = renderKeepingPlace;");
  const make = (className, attrs = {}) => ({className, scrollTop: 0, scrollLeft: 0, id: "", attributes: Object.entries(attrs).map(([name, value]) => ({name, value})), tagName: "BUTTON", closest: () => true});
  let tree = [make("list"), make("row", {"data-player": "7"})];
  tree[0].scrollTop = 140;
  const doc = {activeElement: tree[1], body: {}, querySelectorAll: () => tree, querySelector: (key) => tree.find((el) => key.includes(el.attributes[0]?.value || "#none")) || null};
  let focused = null;
  const ctx = {document: doc, window: {scrollY: 0, scrollTo() {}}, CSS: {escape: (v) => v},
    render() { tree = [make("list"), make("row", {"data-player": "7"})]; tree[1].focus = () => { focused = tree[1]; }; }, globalThis: {}};
  vm.createContext(ctx);
  vm.runInContext(`${code}; this.run = renderKeepingPlace;`, ctx);
  ctx.run();
  assert.equal(tree[0].scrollTop, 140, "the new list is scrolled where the old one was");
  assert.equal(focused, tree[1], "the control with the same data attribute gets the focus back");
});

test("a sim starts at once: it never waits for the league's player list", () => {
  const sim = read("app-sim.js");
  assert.match(sim, /state\.simulationPlayerRatingsById = startSimulationPlayerRatings\(\);/);
  assert.doesNotMatch(sim, /await loadSimulationPlayerRatings\(\)/);
  // The list Today loads for its box score is kept for the next sim.
  assert.match(read("home-front.js"), /now\.latestPlayerFinder = \{saveId: st\.currentSave, payload: result\}/);

  const code = between(sim, "function simulationRatingsFrom(", "function mergeSimulationCalendar(");
  let asked = 0;
  const ctx = {state: {currentSave: "s", simulationRunning: true, simulationId: "x", latestPlayerFinder: {saveId: "s", payload: {rows: [{id: 5, display_ratings: {overall: 81}}]}}},
    action: async () => { asked += 1; return {rows: []}; }, savePayload: () => ({})};
  vm.createContext(ctx);
  vm.runInContext(`${code}; this.start = startSimulationPlayerRatings;`, ctx);
  assert.equal(ctx.start().get("5").overall, 81, "a list from an earlier day is used at once");
  assert.equal(asked, 0);
  ctx.state.latestPlayerFinder = null;
  assert.equal(ctx.start().size, 0, "with none loaded the sim starts with an empty map");
  assert.equal(asked, 1, "and the list is asked for alongside the sim, not before it");
});

test("Today follows the sim day by day while it is on screen", () => {
  const sim = read("app-sim.js");
  assert.match(sim, /if \(dateChanged \|\| boxShown\) scheduleTodayRepaint\(\);/);
  const schedule = between(sim, "function scheduleTodayRepaint()", "async function displaySimulationProgress(");
  assert.match(schedule, /front\.closest\("\[hidden\]"\)/);
  assert.match(schedule, /box\.right <= 0 \|\| box\.left >= innerWidth/);
  assert.match(schedule, /HomeFront\?\.repaint/);
});

test("while a sim plays, the board keeps its look: the sim's own switch-off does not grey it", () => {
  assert.match(read("styles.css"), /\.simulation-live \.pages-viewport \[data-busy-disabled\]:disabled \{ opacity:1 !important; filter:none !important; \}/);
});

test("the Trade Room keeps each team's assets until the save changes, and hands out copies", async () => {
  const trades = read("app-trades.js");
  const code = between(trades, "const tradeAssetsKept = new Map();", "async function loadTradeRoomAssets()");
  const calls = [];
  const ctx = {state: {currentSave: "s", home: {save: {current_date: "2031-02-05"}}}, teamLabel: (t) => t, savePayload: () => ({save_path: "s"}),
    action: async (name, payload) => { calls.push(payload.team); return {assets: [{id: payload.team, value: calls.length}]}; }, globalThis: {Smooth: {changes: 3}}};
  ctx.structuredClone = structuredClone;
  vm.createContext(ctx);
  vm.runInContext(`${code}; this.get = tradeAssetsFor;`, ctx);
  const first = await ctx.get("WAS");
  first.assets[0].value = 99;
  const again = await ctx.get("WAS");
  assert.deepEqual(calls, ["WAS"], "the second open asks nothing");
  assert.equal(again.assets[0].value, 1, "a change to one copy never reaches the kept one");
  ctx.globalThis.Smooth.changes = 4;
  await ctx.get("WAS");
  assert.deepEqual(calls, ["WAS", "WAS"], "anything that changed the save asks again");
  ctx.state.home.save.current_date = "2031-02-06";
  await ctx.get("WAS");
  assert.equal(calls.length, 3, "a new day asks again");
  ctx.globalThis.Smooth = undefined;
  await ctx.get("WAS");
  await ctx.get("WAS");
  assert.equal(calls.length, 5, "without the save-change count nothing is kept");
});

test("drop-downs are measured together before any is changed, and closing a window gives focus back a frame later", () => {
  const menus = read("glass-select.js");
  const pass = between(menus, "function pass()", "let queued = false;");
  assert.ok(pass.indexOf("offsetWidth") < pass.indexOf("enhance("), "widths are read before any drop-down is changed");
  assert.match(menus, /function enhance\(select, width = select\.offsetWidth\)/);
  const ui = read("interface.js");
  assert.match(ui, /if \(typeof requestAnimationFrame === 'function'\) requestAnimationFrame\(giveBack\); else giveBack\(\);/);
  assert.match(ui, /if \(lastModal\) return;/);
});

test("during a sim, cards no page shows are not redrawn, and box-score names are measured only when new", () => {
  const sim = read("app-sim.js");
  assert.match(sim, /if \(!panel \|\| panel\.closest\("\[hidden\]"\)\) return false;/, "the old standings card");
  assert.match(sim, /if \(week && !week\.closest\('\[hidden\]'\)\) \{/, "the week card");
  assert.match(sim, /if \(!panel \|\| panel\.closest\?\.\("\[hidden\]"\)\) return;   \/\/ on no page now/, "the opponent card");
  const front = read("home-front.js");
  assert.match(front, /animateStandings\(\); fitNames\(true\); \}\); \}\);/);
  assert.match(front, /boxWatchFrame = requestAnimationFrame\(\(\) => fitNames\(\)\);/, "a resize refits in full (not with the frame's time as onlyNew)");

  // Behaviour: the after-change pass skips fitted and hidden boxes without measuring; a full pass measures.
  const code = between(front, "function fitNames(onlyNew = false) {", "function fitBox(");
  let measured = 0;
  const name = (fit) => ({dataset: fit ? {fit: "1"} : {}, get clientWidth() { measured += 1; return 120; }});
  const section = (names, hidden = false) => ({dataset: {frontBoxid: "g1"}, frontFitWatch: true, querySelectorAll: () => names, closest: () => hidden});
  let sections = [];
  const ctx = {document: {querySelectorAll: () => sections}, fitted: new Map(), watchBox() {}, fitBox() {}};
  vm.createContext(ctx);
  vm.runInContext(`${code}; this.fit = fitNames;`, ctx);
  sections = [section([name(true), name(true)]), section([name(false)], true)];
  ctx.fit(true);
  assert.equal(measured, 0, "nothing measured after a change elsewhere");
  ctx.fit();
  assert.equal(measured, 2, "a full pass measures every box");
});

test("a new week during a sim never waits on the calendar the server holds back until the sim ends", () => {
  const sim = read("app-sim.js");
  const progress = between(sim, "async function displaySimulationProgress(", "function standingsAfterProgressGame(");
  assert.doesNotMatch(progress, /await loadSimulationWeekCalendar|await action\("calendar"/);
  assert.match(progress, /action\("calendar", \{\.\.\.savePayload\(\), \.\.\.dashboardWeekRange\(event\.date\)\}\)\.then\(/);
  assert.match(progress, /if \(state\.simulationRunning && state\.simulationId === simulationId\)/);
});

test("the prospect board is asked for when its card comes into view, not after every sim while scrolled away", () => {
  const clip = read("app-clipboard.js");
  const expand = between(clip, "async function setProspectsCardExpanded(", "function renderDraft(");
  const watch = expand.indexOf("new IntersectionObserver"), ask = expand.indexOf('action("draft_room"');
  assert.ok(watch > 0 && ask > watch, "the card waits to be seen before asking");
  assert.match(expand, /if \(typeof IntersectionObserver === "function" && !card\.dataset\.boardSeen\)/);
  assert.match(expand, /card\.dataset\.boardSeen = "1";/);
});

test("a prospect board already loaded stands in while today's is on its way, and a sort uses it too", () => {
  const clip = read("app-clipboard.js");
  const expand = between(clip, "async function setProspectsCardExpanded(", "function renderDraft(");
  assert.match(expand, /const last = state\.lastProspectBoard\?\.save === state\.currentSave \? state\.lastProspectBoard\.draft : null;/);
  assert.match(expand, /if \(last && !card\.querySelector\("\.hpros-cell"\)\) renderProspectBoard\(card, \{clipboard:true, draft:last\}\);/);
  assert.match(expand, /else if \(!last\) card\.innerHTML = `<div class="season-prospects-expanded-loading">Loading prospect board\.\.\.<\/div>`;/);
  assert.match(expand, /state\.lastProspectBoard = \{save:currentSave, draft:state\.data\.draft\}/);
  const render = between(clip, "function renderProspectBoard(", "async function setProspectsCardExpanded(");
  assert.match(render, /const draft = options\.draft \|\| state\.data\.draft \|\| \(state\.lastProspectBoard\?\.save === state\.currentSave \? state\.lastProspectBoard\.draft : null\) \|\| \{\};/);
});

test("the roster room answer is kept when Home's data was reloaded meanwhile, so it is not asked for twice", () => {
  const table = read("players-table.js");
  const load = between(table, "function load() {", "function redraw() {");
  assert.doesNotMatch(load, /state\.data !== data/);
  assert.match(load, /if \(!room \|\| state\.currentSave !== save \|\| \(room\.date && room\.date !== state\.home\?\.save\?\.current_date\)\) return;/);
  // ...but never over a same-day change to the save made meanwhile, or a fresher room another request put in.
  assert.match(load, /asked\.date === state\.home\?\.save\?\.current_date && globalThis\.Smooth\?\.changes !== asked\.changes\) return;/);
  assert.match(load, /state\.data\.cutdown && state\.data\.cutdown !== asked\.room\) return;/);
});

test("a player's closest players and outlook are asked for with his card, not after it arrives", () => {
  const card = read("app-player-card.js");
  const ask = card.indexOf("globalThis.PlayerBanner?.prefetch?.(playerId); globalThis.PlayerCareer?.prefetch?.(playerId);");
  const detail = card.indexOf("detail = await loadPlayerCardDetail(playerId);", ask);
  assert.ok(ask > 0 && detail > ask, "asked before the card is awaited");
  assert.match(card, /if \(!state\.playerCardDetails\?\.\[playerId\]\) \{ globalThis\.PlayerBanner/);
  assert.match(read("player-banner.js"), /prefetch: \(id\) => fetchClosest\(id\)\.catch\(\(\) => \{\}\)/);
  assert.match(read("player-career.js"), /prefetch: \(id\) => fetchOutlook\(id\)\.catch\(\(\) => \{\}\)/);
});
