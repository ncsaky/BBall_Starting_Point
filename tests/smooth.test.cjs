// Round 5: buttons no longer turn off (smooth.js, setBusy, contract talks cache).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const gui = path.join(__dirname, "../src/nba_gm_data/gui");
const read = (name) => fs.readFileSync(path.join(gui, name), "utf8");

function loadSmooth() {
  const listeners = {};
  const button = () => { const attrs = {}; return {dataset: {}, isConnected: true, setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; }, attrs, closest: () => null, matches: () => true}; };
  const document = {addEventListener: (type, fn) => { listeners[type] = fn; }, activeElement: null};
  const sandbox = {document, performance: {now: () => Date.now()}, globalThis: null};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read("smooth.js"), sandbox);
  return {Smooth: sandbox.Smooth, document, listeners, button};
}

test("only requests that change the save count as work; looking things up does not", async () => {
  const {Smooth} = loadSmooth();
  for (const name of ["apply_trade", "contract_talks_act", "advance_save", "set_rotation_minutes", "create_save"]) assert.equal(Smooth.changesSave(name), true, name);
  for (const name of ["player_card", "contract_talks_room", "contract_talks_quote", "team_dashboard", "calendar", "free_agency_room"]) assert.equal(Smooth.changesSave(name), false, name);
  assert.equal(await Smooth.enter("player_card"), null, "a read is never gated");
  assert.equal(await Smooth.enter("advance_save", {quiet: true}), null, "the clock's own quiet calls are never gated");
});

test("save-changing requests run one at a time, in the order asked, and none is refused", async () => {
  const {Smooth} = loadSmooth();
  const log = [];
  const run = async (name, ms) => { const release = await Smooth.enter(name); log.push(`start ${name}`); await new Promise((r) => setTimeout(r, ms)); log.push(`end ${name}`); release(); };
  await Promise.all([run("apply_trade", 30), run("set_rotation_minutes", 5), run("waive_player", 1)]);
  assert.deepEqual(log, ["start apply_trade", "end apply_trade", "start set_rotation_minutes", "end set_rotation_minutes", "start waive_player", "end waive_player"]);
});

test("the pressed button shows its own mark while waiting and working, and ignores a second press", async () => {
  const {Smooth, document, listeners, button} = loadSmooth();
  const b = button();
  document.activeElement = b;
  const release = await Smooth.enter("apply_trade");
  assert.equal(b.dataset.working, "true");
  assert.equal(b.attrs["aria-busy"], "true");
  let stopped = false;
  listeners.click({target: {closest: () => b}, preventDefault() {}, stopPropagation() { stopped = true; }, stopImmediatePropagation() {}});
  assert.equal(stopped, true, "a second press on a working button is swallowed");
  release();
  assert.equal(b.dataset.working, undefined);
  assert.equal(b.attrs["aria-busy"], undefined);
});

test("the save-change count moves for league changes (the clock's too) but not for settings", () => {
  const {Smooth} = loadSmooth();
  assert.equal(Smooth.tick, 0);
  Smooth.finished("advance_save");
  Smooth.finished("apply_trade");
  Smooth.finished("player_card");
  Smooth.finished("update_game_settings");
  assert.equal(Smooth.tick, 2);
});

test("a save-changing request is checked against the revision it was built on, not the one it waited for", () => {
  const src = read("app.js");
  assert.match(src, /const askedRevision = state\.multiplayer\.league\?\.revision;/);
  assert.match(src, /expected_revision: mutation \? askedRevision : undefined/);
  assert.match(src, /const changing = !options\.quiet && Boolean\(globalThis\.Smooth\?\.changesSave\(name\)\);/);
  assert.match(src, /const working = changing;/);
  assert.match(src, /release\?\.\(\);/);
});

test("buttons are only switched off during a simulation the user started", () => {
  const src = read("app-helpers.js");
  assert.match(src, /const lockScreen = isBusy && Boolean\(state\.simulationRunning \|\| state\.draftPlaybackRunning\);/);
  assert.match(src, /if \(!lockScreen && !state\.screenLocked\) return;/);
  assert.match(src, /if \(lockScreen\) \{\s*if \(!control\.disabled\)/);
});

test("the clock never redraws under a press in progress, and keeps the focused control", () => {
  const src = read("day-clock.js");
  assert.match(src, /if \(pointerDown \|\| performance\.now\(\) - lastPress < 400\) return false;/);
  // The redraw keeps scroll and focus through the shared helper the end of a sim uses too (app-shell.js, pass 2).
  assert.match(src, /globalThis\.renderKeepingPlace\(\)/);
  const shell = read("app-shell.js");
  const keeping = shell.slice(shell.indexOf("function renderKeepingPlace()"), shell.indexOf("function render()"));
  assert.match(keeping, /heldKey/);
  assert.match(keeping, /focus\(\{preventScroll: true\}\)/);
  assert.match(keeping, /el\.scrollTop = at\[0\]/);
});

test("contract talks: a room already read is drawn at once, read again only when the save changed, and no move leaves from a stale one", () => {
  const src = read("contract-talks.js");
  assert.match(src, /const isStale = \(id\) =>/);
  assert.match(src, /if \(options\.isStale\?\.\(\)\) \{ say\(/);
  assert.match(src, /live = mountRoom\(el, id, cached\);/);
  assert.doesNotMatch(src, /pending = !cached\.signedFinal/, "no read on every return");
  assert.match(src, /shown\(root\)/);
  assert.match(read("app-player-card.js"), /ContractTalks\?\.shown\?\.\(pages\[entry\.page\]\)/);
  const html = read("index.html");
  assert.ok(html.indexOf("/smooth.js") < html.indexOf("/app.js"), "smooth.js loads before app.js");
  assert.match(html, /smooth\.css/);
});

test("every save-changing action the server lists is on the page's list too", () => {
  const read = (file) => require("node:fs").readFileSync(require("node:path").join(__dirname, "../src/nba_gm_data", file), "utf8");
  const server = read("app_actions.py").match(/^MUTATING_ACTIONS\b[^{]*\{([^}]*)\}/m)[1].match(/"([a-z_-]+)"/g);
  const page = read("gui/smooth.js").split("const SAVE_CHANGING")[1].split("]);")[0];
  const missing = server.map((name) => name.replace(/-/g, "_")).filter((name) => !page.includes(name));
  require("node:assert").deepEqual(missing, []);
});

// Pass 1 (2026-12-13): clicks first. Home's own refreshes wait in the background lane; a press's look-up pulses its button.
function loadSmoothAt(clock) {
  const listeners = {};
  const document = {addEventListener: (type, fn) => { listeners[type] = fn; }, activeElement: null};
  const sandbox = {document, performance: {now: () => clock.now}, globalThis: null};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read("smooth.js"), sandbox);
  return {Smooth: sandbox.Smooth, listeners};
}

test("a widget's own refresh goes in the background lane, unless a press just asked for it", () => {
  const clock = {now: 10000};
  const {Smooth, listeners} = loadSmoothAt(clock);
  assert.equal(Smooth.lane("team_wants"), "background");
  assert.equal(Smooth.lane("draft_room"), "background");
  assert.equal(Smooth.lane("player_card"), "user", "a player's card is always the user's");
  assert.equal(Smooth.lane("advance_save"), "user");
  listeners.pointerdown({});
  clock.now += 200;
  assert.equal(Smooth.lane("draft_room"), "user", "opening the draft room is a click");
  clock.now += 2000;
  assert.equal(Smooth.lane("draft_room"), "background");
  assert.equal(Smooth.lane("draft_room", {lane: "user"}), "user", "a caller can say so itself");
});

test("just after a save change, Home's refreshes are background even if a click landed in the same moment", () => {
  const clock = {now: 50000};
  const {Smooth, listeners} = loadSmoothAt(clock);
  Smooth.finished("advance_save");
  listeners.pointerdown({});
  clock.now += 100;
  assert.equal(Smooth.lane("team_wants"), "background", "the click did not ask for the refresh");
  assert.equal(Smooth.lane("player_card"), "user");
  clock.now += 3000;
  listeners.pointerdown({});
  assert.equal(Smooth.lane("team_wants"), "user", "outside the refresh moment a press still counts");
});

test("a press made after the save change counts as the user's even inside the refresh moment", () => {
  const clock = {now: 70000};
  const {Smooth, listeners} = loadSmoothAt(clock);
  clock.now += 10;
  Smooth.finished("advance_save");
  clock.now += 300;
  listeners.pointerdown({});
  clock.now += 150;   // asked after an await in the click's handler: no current event
  assert.equal(Smooth.lane("box_score"), "user", "the box score the user clicked right after the sim");
  const before = Smooth.tick;
  Smooth.finished("trade_talk");
  assert.equal(Smooth.tick, before, "a talk move changes no contract room");
  Smooth.leagueChanged();
  assert.equal(Smooth.tick, before + 1, "a trade made in talks says so itself");
});

test("no more than two background requests leave the page at once; the rest wait their turn", async () => {
  const {Smooth} = loadSmoothAt({now: 0});
  const a = await Smooth.backgroundTurn();
  const b = await Smooth.backgroundTurn();
  let third = null;
  const waiting = Smooth.backgroundTurn().then((give) => { third = give; });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(third, null, "the third waits");
  a();
  a();  // giving the same place back twice frees one place, not two
  await waiting;
  assert.equal(typeof third, "function");
  b(); third();
});

test("a look-up a press just asked for marks that button until every answer it waits for is back", () => {
  const clock = {now: 5000};
  const {Smooth, listeners} = loadSmoothAt(clock);
  const attrs = {};
  const button = {dataset: {}, isConnected: true, closest: () => null, setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; }};
  listeners.click({target: {closest: () => button}});
  const one = Smooth.looking();
  const two = Smooth.looking();
  assert.equal(button.dataset.looking, "true");
  one();
  assert.equal(button.dataset.looking, "true", "still waiting for the second answer");
  two();
  assert.equal(button.dataset.looking, undefined);
  clock.now += 2000;
  assert.equal(Smooth.looking(), null, "a look-up long after the press marks nothing");
});

test("the page sends background refreshes with the lane header and releases every mark", () => {
  const src = read("app.js");
  assert.match(src, /const lane = changing \|\| options\.progress \? "user" : \(globalThis\.Smooth\?\.lane\?\.\(name, options\) \|\| "user"\);/);
  // Chosen before the first await (the press is still the current event), and a press never shares a queued refresh.
  assert.ok(src.indexOf("const lane = changing") < src.indexOf("const readsInFlight"), "the lane is chosen before the sharing check");
  assert.match(src, /if \(first && !\(lane === "user" && first\.lane === "background"\)\)/);
  assert.match(src, /"X-NBA-GM-Lane": "background"/);
  assert.match(src, /lookDone\?\.\(\);\s*backgroundDone\?\.\(\);/);
});

test("a player's page opens before his card has arrived, and is not pushed back to the front after the user left it", () => {
  const src = read("app-player-card.js");
  assert.match(src, /body:playerCardShellBody\(player\)/);
  assert.match(src, /if \(!stillWanted\(\)\) return fillPlayerCardQuietly\(shellId, card\);/);
  assert.match(src, /playerCardShellBody\(player, true\)/, "a card that failed to load says so on its page");
});

test("Extend opens his page at once, asks for the room and his card together, and never pops back after he left", async () => {
  const src = read("app-extensions.js");
  const code = src.slice(src.indexOf("async function openExtensionNegotiation("), src.indexOf("function extensionNegotiationBody("));
  const make = ({fail = false} = {}) => {
    const log = [];
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const open = new Set();
    const c = {
      log, open, release, Promise, setTimeout,
      state: {currentSave: "s1", tutorial: null, modal: null, data: {dashboard: {}}, clipboardPlayerCards: []},
      window: {CardBoard: {isOpen: (id) => open.has(id)}},
      focusOpenExtensionCard: async () => false,
      rosterRows: () => [{id: "p1", name: "Vince Williams Jr."}],
      knownPlayerRow: () => null,
      savePayload: () => ({save_name: "s1"}),
      userTeam: () => "WAS",
      teamLabel: (team) => team,
      playerCardShellBody: (player, failed, note) => `shell:${player?.name}:${failed ? "failed" : "busy"}:${note}`,
      extensionNegotiationBody: () => "talks-body",
      action: async (name) => { log.push(`ask ${name}`); await gate; if (fail) throw new Error("no room"); return {team: "WAS", date: "Nov 22", candidates: [{player_id: "p1", eligible: true}]}; },
      loadPlayerCardDetail: async (id) => { log.push(`card ${id}`); await gate; return {name: "Vince Williams Jr."}; },
      openPlayerCardOnClipboard: async ({key, body}) => {
        log.push(`open ${key} ${body}`);
        let entry = c.state.clipboardPlayerCards.find((item) => item.key === key || item.key === key.replace("extension:", "dashboard:"));
        if (!entry) { entry = {id: `card-${c.state.clipboardPlayerCards.length + 1}`, saveId: "s1", key}; c.state.clipboardPlayerCards.push(entry); }
        entry.key = key;
        open.add(entry.id);
      },
      fillPlayerCardQuietly: (id, {body}) => log.push(`quiet ${id} ${body}`),
      showToast: (text, bad) => log.push(`toast ${bad ? "bad " : ""}${text}`),
    };
    vm.createContext(c);
    vm.runInContext(code, c);
    return c;
  };

  const c = make();
  const done = c.openExtensionNegotiation("p1");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual([...c.log], ["open dashboard:p1 shell:Vince Williams Jr.:busy:Opening talks…", "ask extension_room", "card p1"], "the page opens first, then both answers are asked for together");
  c.release();
  await done;
  assert.equal(c.log.at(-1), "open extension:p1 talks-body", "the talks take over the same page");

  const left = make();
  const leaving = left.openExtensionNegotiation("p1");
  await new Promise((resolve) => setTimeout(resolve, 0));
  left.open.clear();
  left.release();
  await leaving;
  assert.ok(!left.log.some((line) => line.startsWith("open extension:")), "a page he closed is not pushed back open");
  assert.match(left.log.at(-1), /^quiet card-1 shell:Vince Williams Jr\.:failed:Press Extend… on his contract to open the talks\.$/);

  const broken = make({fail: true});
  const failing = broken.openExtensionNegotiation("p1");
  broken.release();
  await failing;
  assert.ok(broken.log.some((line) => line === "quiet card-1 shell:Vince Williams Jr.:failed:The talks didn't open. Close this page and try again."));
  assert.equal(broken.log.at(-1), "toast bad no room");
});
