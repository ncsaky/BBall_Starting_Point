const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const gui = path.join(__dirname, "..", "src", "nba_gm_data", "gui");
const read = (name) => fs.readFileSync(path.join(gui, name), "utf8");
const context = {};
context.globalThis = context;
vm.runInNewContext(read("payroll-reveal.js"), context);
const reveal = context.PayrollReveal;

test("each bar fills one contract after another at one speed", () => {
  const [tall, short] = reveal.fillTimes([[100, 50, 50], [100]]);
  assert.equal(tall[1].delay, tall[0].delay + tall[0].duration);
  assert.equal(tall[2].delay, tall[1].delay + tall[1].duration);
  assert.equal(short[0].duration, tall[0].duration);
});

test("the biggest contracts are named; other payroll is not a person", () => {
  const blocks = [["other", 90], ["a", 10], ["b", 40], ["waived:c", 30], ["d", 20], ["e", 5], ["f", 15]].map(([id, height]) => ({id, height}));
  assert.equal(reveal.biggest(blocks).map((b) => b.id).join(), "b,waived:c,d,f,a");
});

test("labels stay apart and inside the chart", () => {
  const labels = reveal.spread([{y: 295}, {y: 296}, {y: 297}], 31, 15, 300);
  assert.equal(labels.map((l) => l.y).join(), "238,269,300");
});

test("a waived contract keeps the player's name", () => {
  const horizon = {rows: [], cap_by_year: {"2026-27": {waived_items: [{player_id: "p1", name: "Damian Lillard"}]}}};
  const who = reveal.whoIs("waived:p1", horizon);
  assert.equal(`${who.id} ${who.name}`, "p1 Damian Lillard");
});

test("the slideshow mounts it, and prospect ratings are coloured like every rating", () => {
  const show = read("season-slideshow.js");
  assert.match(show, /PayrollReveal\.mount\(payroll/);
  for (const key of ["scout_now", "scout_ceiling", "scout_floor", "scout_peak"]) assert.match(show, new RegExp(`ratingNumber\\(p\\.${key}\\)`));
  assert.ok(read("index.html").indexOf("payroll-reveal.js") < read("index.html").indexOf("season-slideshow.js"));
});
