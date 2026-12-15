// PASS4-1214: one phase step at a time. In the Washington career's 2033 summer a second press of "Leave the draft"
// (a general advance that takes seconds) queued another general advance that went from market day 1 to September, so
// the free-agent market never ran. The bottom-right button's commands now ignore a press while one is still working,
// except skipping the lottery reveal, which must act while the reveal runs.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const app = fs.readFileSync(path.join(__dirname, "../src/nba_gm_data/gui/app.js"), "utf8");
const start = app.indexOf("const run = handlers[command.dataset.phaseCommand];");
const block = app.slice(start, app.indexOf("return;\n    }", start) + 7);

function dispatcher() {
  // The guarded block, run as a function of (command, handlers, state) with a fake document.
  return new Function("command", "handlers", "state", "showToast", "document", block);
}

function command(name) {
  const attrs = {};
  return {dataset: {phaseCommand: name}, setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; }, attrs};
}

const doc = {querySelectorAll: () => []};
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a second press while a phase step is still working does not start another", async () => {
  const run = dispatcher();
  const state = {};
  let calls = 0, release;
  const handlers = {"draft-next": () => { calls += 1; return new Promise((resolve) => { release = resolve; }); }};
  run(command("draft-next"), handlers, state, () => {}, doc);
  await flush();
  run(command("draft-next"), handlers, state, () => {}, doc);
  await flush();
  assert.equal(calls, 1, "the queued second general advance is what skipped the 2033 market");
  release();
  await flush(); await flush();
  run(command("draft-next"), handlers, state, () => {}, doc);
  await flush();
  assert.equal(calls, 2, "a press after the first step finished works");
});

test("skipping the lottery reveal still acts while the reveal is running", async () => {
  const run = dispatcher();
  const state = {};
  let skips = 0;
  const handlers = {"lottery-reveal": () => new Promise(() => {}), "lottery-skip": () => { skips += 1; }};
  run(command("lottery-reveal"), handlers, state, () => {}, doc);
  await flush();
  run(command("lottery-skip"), handlers, state, () => {}, doc);
  await flush();
  assert.equal(skips, 1);
});

test("a failed step frees the button", async () => {
  const run = dispatcher();
  const state = {};
  let calls = 0;
  const toasts = [];
  const handlers = {"fa-day": () => { calls += 1; return Promise.reject(new Error("blocked")); }};
  run(command("fa-day"), handlers, state, (m) => toasts.push(m), doc);
  await flush(); await flush();
  run(command("fa-day"), handlers, state, (m) => toasts.push(m), doc);
  await flush(); await flush();
  assert.equal(calls, 2);
  assert.deepEqual(toasts, ["blocked", "blocked"]);
});
