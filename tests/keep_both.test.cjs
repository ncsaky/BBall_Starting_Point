// Pass 11 fixes: the sketch survives Talk and Back, and a refused deal keeps its player's name.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", "src", "nba_gm_data", "gui", file), "utf8");

const row = {player_id: "p1", name: "Najai Hines", age: 24, overall: 72, ends: "2026-27", start: "2027-28", years: 3,
  price_millions: 9, low_millions: 6.2, high_millions: 16.4, min_millions: 2, max_millions: 30};

function open(answers) {
  const calls = [], opened = [], handlers = {};
  const el = {innerHTML: "", classList: {add() {}, remove() {}}, contains: () => false,
    querySelector: () => null, querySelectorAll: () => [], addEventListener: (kind, fn) => { handlers[kind] = fn; }};
  const context = {state: {currentSave: "s"}, document: {activeElement: null}, CSS: {escape: String},
    setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {}, savePayload: () => ({}),
    closeModal() {}, dashboardPlayerCard: (id) => opened.push(id),
    action: (_name, payload) => { calls.push(payload.picks); const next = answers.shift(); return next instanceof Error ? Promise.reject(next) : Promise.resolve(next); }};
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read("keep-both.js"), context);
  const target = (name, data, extra = {}) => ({dataset: data, ...extra, closest: (sel) => sel === `[data-${name}]` ? {dataset: data, ...extra} : null});
  return {context, el, calls, opened, handlers, target};
}
const settle = () => new Promise((resolve) => setImmediate(resolve));
const answer = (stamp, deals = []) => ({stamp, players: [row], deals, seasons: [], shut: {}});

test("Talk then Back comes back to the same ticks; a new date drops them", async () => {
  const {context, el, handlers, target, opened} = open([answer("d1"), answer("d1"), answer("d1"), answer("d2"), answer("d2")]);
  context.KeepBoth.mount(el);
  await settle();
  handlers.change({target: target("kb-tick", {kbTick: "p1"}, {checked: true})});
  await settle();
  handlers.click({target: target("kb-talk", {kbTalk: "p1"})});
  assert.deepStrictEqual(opened, ["p1"]);
  assert.strictEqual(context.KeepBoth.takeReturn("dashboard:p1"), true);
  assert.strictEqual(context.KeepBoth.takeReturn("dashboard:p1"), false);
  context.KeepBoth.reset();
  context.KeepBoth.mount(el);
  await settle();
  assert.match(el.innerHTML, /data-kb-tick="p1" checked/);
  context.KeepBoth.reset();
  context.KeepBoth.mount(el);
  await settle();
  await settle();
  assert.doesNotMatch(el.innerHTML, /checked/);
  assert.match(read("app-player-card.js"), /KeepBoth\?\.takeReturn\(entry\?\.key\)\) setTimeout\(\(\) => globalThis\.HomeDepth\?\.openPayroll\(\)/);
});

test("a refused deal keeps the name, says why briefly and shows it is not counted", async () => {
  const refused = [{player_id: "p1", ok: false, reason: "He can't extend now. Long reason.", short_reason: "most you can pay $7.1M"}];
  const {context, el, handlers, target} = open([answer("d1"), answer("d1", refused)]);
  context.KeepBoth.mount(el);
  await settle();
  assert.match(el.innerHTML, /\$6\.2M to \$16M/);
  assert.doesNotMatch(el.innerHTML, /similar|exp\./);
  handlers.change({target: target("kb-tick", {kbTick: "p1"}, {checked: true})});
  await settle();
  assert.match(el.innerHTML, /<tr class="is-ticked is-refused">/);
  assert.match(el.innerHTML, /<b title="Najai Hines">Najai Hines<\/b>/);
  assert.match(el.innerHTML, />Not counted</);
  assert.match(el.innerHTML, /title="He can't extend now\. Long reason\.">most you can pay \$7\.1M</);
});

test("a failed first answer is asked again by itself, then offers Try again", async () => {
  const {context, el, calls} = open([new Error("loading"), new Error("loading")]);
  context.KeepBoth.mount(el);
  await settle();
  await settle();
  assert.strictEqual(calls.length, 2);
  assert.match(el.innerHTML, /data-kb-retry>Try again</);
});

test("a price the rules cap shows one figure and says it is his max", async () => {
  const capped = {...answer("d1"), players: [{...row, low_millions: 56, high_millions: 56, price_millions: 56, max_millions: 56, capped: true}]};
  const {context, el} = open([capped]);
  context.KeepBoth.mount(el);
  await settle();
  assert.match(el.innerHTML, /\$56M \(his max\)/);
  assert.doesNotMatch(el.innerHTML, /\$56M to/);
});
