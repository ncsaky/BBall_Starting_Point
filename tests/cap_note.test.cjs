// PASS16: the block beside the button that commits a signing or a trade.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../src/nba_gm_data/gui/app-free-agency.js"), "utf8");
const start = source.indexOf("function capNoteMarkup");
const context = {escapeHtml: (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;"), escapeAttr: (t) => String(t).replace(/"/g, "&quot;")};
vm.runInNewContext(source.slice(start, source.indexOf("\n}\n", start) + 3), context);

test("nothing changes, nothing is shown", () => {
  assert.strictEqual(context.capNoteMarkup(null), "");
  assert.strictEqual(context.capNoteMarkup({lines: []}), "");
});

test("the lines are shown, with the rest of the limits behind the hover", () => {
  const html = context.capNoteMarkup({lines: ["Hard cap at the first apron ($209.0M) until June 30. $6.2M left under it after this.", "You can no longer: add salary in a trade (more than $0.25M)."], more: ["use the bi-annual"]});
  assert.match(html, /\$6\.2M left under it/);
  assert.match(html, /title="Also: use the bi-annual">and 1 more/);
});
