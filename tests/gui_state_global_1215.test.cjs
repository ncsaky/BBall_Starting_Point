// GSTATE-1215: app.js keeps the game's state in `const state = {...}`. A top-level const is a shared global name for
// every classic script on the page, but it is NOT a property of the global object, so `globalThis.state` (or
// `window.state`) is always undefined in the game. Four spots read it that way and silently saw nothing: the fit
// look-up's sim guard, the player card's remembered folds and ratings page, the "Stop when hurt" label, and the
// tutorial check for pop-ups. Read `state` directly, guarded for bare-vm tests:
//   (typeof state !== "undefined" ? state : globalThis.state)
// The fallback after that guard is the only allowed `globalThis.state`.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const gui = path.join(__dirname, "../src/nba_gm_data/gui");
const scripts = fs.readdirSync(gui).filter((name) => name.endsWith(".js"));
const GUARD = /typeof\s+state\s*!==?\s*["']undefined["']\s*\?\s*state\s*:\s*$/;

test("no GUI script reads the game state off the global object", () => {
  const bad = [];
  for (const name of scripts) {
    const source = fs.readFileSync(path.join(gui, name), "utf8");
    for (const match of source.matchAll(/\b(?:globalThis|window|self)\??\.state(?![\w$])/g)) {
      if (GUARD.test(source.slice(Math.max(0, match.index - 80), match.index))) continue;
      const line = source.slice(0, match.index).split("\n").length;
      bad.push(`${name}:${line}: ${match[0]}`);
    }
  }
  assert.deepEqual(bad, [], `read \`state\` directly (typeof-guarded), not off the global object:\n${bad.join("\n")}`);
});

test("a page-style top-level const is invisible on globalThis but seen by the guarded read", () => {
  // Two classic scripts sharing one realm, as on the page: app.js declares the const, another script reads it.
  const context = vm.createContext({});
  vm.runInContext('const state = {simulationRunning: true};', context);
  const read = (expr) => vm.runInContext(expr, context);
  assert.equal(read("typeof globalThis.state"), "undefined");
  assert.equal(read('(typeof state !== "undefined" ? state : globalThis.state)?.simulationRunning'), true);
});

test("the player card opens on the remembered ratings page with remembered folds", () => {
  const source = require("./app_source.cjs")();
  const escape = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
  const context = vm.createContext({escapeHtml: escape, escapeAttr: escape, clampNumber: (v, lo, hi) => Math.min(hi, Math.max(lo, v))});
  // Declared the way app.js does it: a top-level const, not a property of the context's global object.
  vm.runInContext('const state = {pc4Page: "defense", pc4Closed: ["Shooting"]};', context);
  vm.runInContext(source.slice(source.indexOf("const PC4_SEG"), source.indexOf("function approvedPlayerCardBody(")), context);
  const grade = (id, name) => ({id, name, kind: "grade", evidence: "player", value: 60, interval: [55, 65], pos_avg: 50, pct: 60});
  const profile = {position: "SF", coach: {}, layers: [
    {title: "Technique", groups: [{name: "Shooting", entries: [grade("S01", "Catch-and-shoot")]}, {name: "Defense", entries: [grade("D01", "On-ball")]}]},
    {title: "Physical", groups: [{name: "Body", entries: [grade("P02", "Wingspan")]}]},
    {title: "Tendencies", groups: [{name: "Style", entries: [grade("T09", "Shot hunting")]}]},
  ]};
  const html = vm.runInContext("inputsProfilePage", context)(profile);
  assert.match(html, /data-pc4-tab="defense" aria-selected="true"/);
  assert.match(html, /data-pc4-page="defense" role="tabpanel">/);
  assert.match(html, /<div class="pc4-group is-closed"><h4 class="pc4-gh"[^>]*data-pc4-group="Shooting" aria-expanded="false"/);
  assert.match(html, /<div class="pc4-group"><h4 class="pc4-gh"[^>]*data-pc4-group="Defense" aria-expanded="true"/);
});

test("the Stop when hurt label shows the saved choice", () => {
  const source = fs.readFileSync(path.join(gui, "card-pages.js"), "utf8");
  const start = source.indexOf("const toolState = (id) => {");
  const block = source.slice(start, source.indexOf("};", start) + 2);
  const make = (state) => new Function("state", "coachRestsPlayers", `const appState = () => state;\n${block}\nreturn toolState;`)(state, () => false);
  assert.equal(make({home: {game_settings: {injury_stop: "starters"}}})("hurt"), "Starters");
  assert.equal(make({home: {game_settings: {injury_stop: "chosen"}}})("hurt"), "My list");
  assert.equal(make({home: {game_settings: {injury_stop: "off"}}})("hurt"), "Off");
  assert.equal(make(null)("hurt"), "Off");
});
