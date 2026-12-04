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
  assert.match(src, /const working = !options\.quiet && Boolean\(globalThis\.Smooth\?\.changesSave\(name\)\);/);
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
  assert.match(src, /heldKey/);
  assert.match(src, /focus\(\{preventScroll: true\}\)/);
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
