// PASS16-FIXES: the owner block, the play-style strip and the record book ask again after a failed request, and say so
// with a button after a second failure (it used to leave an empty block until the date changed).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const gui = path.join(__dirname, "../src/nba_gm_data/gui");
const settle = () => new Promise((resolve) => setImmediate(resolve));

// One block's script, with a game whose requests fail ``failures`` times before answering.
function load(file, answer, failures) {
  const timers = [], clicks = [], asked = [];
  const slot = {innerHTML: "", hidden: false, closest: () => null, firstElementChild: null};
  const panel = {innerHTML: "", closest: () => ({hidden: false})};
  const document = {
    querySelector: (selector) => (selector === ".ex-home" ? panel : selector === ".ti-home" ? slot : null),
    querySelectorAll: (selector) => (selector === ".ex-home" ? [panel] : selector === ".ti-home" ? [slot] : []),
    addEventListener: (kind, fn) => { if (kind === "click") clicks.push(fn); },
  };
  let left = failures;
  const context = vm.createContext({
    document, window: {addEventListener() {}}, requestAnimationFrame: (fn) => fn(), MutationObserver: class { observe() {} },
    setTimeout: (fn, ms) => timers.push({fn, ms}),
    state: {currentSave: "s", home: {save: {season: "2026-27", phase: "regular_season", current_date: "2026-11-01"}}},
    savePayload: () => ({}),
    action: (name) => { asked.push(name); if (left > 0) { left -= 1; return Promise.reject(new Error("busy")); } return Promise.resolve(answer(name)); },
  });
  vm.runInContext(fs.readFileSync(path.join(gui, file), "utf8"), context);
  const run = async (ms) => { for (const timer of timers.splice(0)) if (timer.ms === ms) timer.fn(); else timers.push(timer); await settle(); };
  const click = async (name) => { clicks.forEach((fn) => fn({target: {closest: (s) => (s.includes(`[${name}]`) ? {dataset: {}} : null)}})); await settle(); };
  return {context, slot, panel, run, click, asked, timers};
}

const BLOCKS = [
  {name: "the owner block", file: "executives.js", retry: "data-ex-retry", failures: 1,
    answer: (name) => (name === "owner_job" ? {enabled: false} : {enabled: false}),
    start: async (b) => { b.context.window.Executives.refresh(); await settle(); },
    shown: (b) => b.context.window.Executives.markup(), filled: /Owner and job security is off/, calls: 2},
  {name: "the play-style strip", file: "team-identity.js", retry: "data-ti-retry", failures: 1,
    answer: () => ({identity: {offense: "Motion offense", defense: "Switching", games: 3, built_around: [], chart: []}}),
    start: async (b) => { b.context.TeamIdentity.homeStrip(); await b.run(0); },
    shown: (b) => b.slot.innerHTML, filled: /Motion offense/, calls: 1},
  {name: "the record book", file: "record-book.js", retry: "data-rb-retry", failures: 1,
    answer: () => ({seasons: [], awards: [], user_team_id: "t"}),
    start: async (b) => { b.context.window.RecordBook.ask(); await settle(); },
    shown: (b) => b.context.window.RecordBook.markup(), filled: /No finished seasons yet/, calls: 1},
];

for (const block of BLOCKS) {
  const calls = block.calls;   // requests one try makes
  test(`${block.name}: the first answer fails, the second fills it`, async () => {
    const b = load(block.file, block.answer, block.failures);
    await block.start(b);
    assert.doesNotMatch(block.shown(b), /could not be loaded/);
    await b.run(2000);
    assert.match(block.shown(b), block.filled);
    assert.strictEqual(b.asked.length, 2 * calls);
  });

  test(`${block.name}: two failures show Try again, and it works`, async () => {
    const b = load(block.file, block.answer, 2 * calls);
    await block.start(b);
    await b.run(2000);
    assert.match(block.shown(b), new RegExp(`This could not be loaded\\.[^]*${block.retry}>Try again`));
    assert.strictEqual(b.timers.filter((t) => t.ms === 2000).length, 0, "it does not keep asking by itself");
    await b.click(block.retry);
    assert.match(block.shown(b), block.filled);
  });
}

// The first visit in a new browser: the welcome window refuses every request, so the blocks wait for it to close.
test("the owner block and the play-style strip ask nothing under the welcome window, then fill", async () => {
  for (const block of BLOCKS.slice(0, 2)) {
    const b = load(block.file, block.answer, 0);
    b.context.state.tutorial = {index: -1};
    await block.start(b);
    await b.run(1000);
    await b.run(2000);
    assert.deepStrictEqual(b.asked, [], block.name);
    assert.doesNotMatch(block.shown(b), /could not be loaded/, block.name);
    b.context.state.tutorial = null;
    if (block.file === "executives.js") await block.start(b);   // the page watcher asks as the window closes
    else await b.run(1000);
    assert.match(block.shown(b), block.filled, block.name);
  }
});
