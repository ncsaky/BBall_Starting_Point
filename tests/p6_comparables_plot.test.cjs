// Pass 6 polish: the comparables plot's uncertainty region and its draggable draft mark.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "..", "src", "nba_gm_data", "gui", "contract-talks.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "src", "nba_gm_data", "gui", "contract-talks.css"), "utf8");
const sandbox = {location: {search: ""}};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(source, sandbox);
const {compsMarkup} = sandbox.ContractTalks;

const rows = [60, 62, 64, 66, 70].map((overall, i) => ({player_id: `p${i}`, name: `Peer ${i}`, team: "BOS", age: 27, overall: 77 + (i - 2), minutes: 30, annual_salary: 10 + i * 5, years_left: 3, signed_season: "2033-34", close: Math.abs(i - 2) <= 1}));
const data = {position_group: "Guard", overall: 77, age: 27, start_season: "2035-36", comparables: rows, close_count: 3, close_median: 20, close_low: 15, close_high: 25, basis: ["x"]};
const talks = (extra = {}) => ({status: "open", stage: "open", player: {id: "p9", name: "Kas Jak", salary: 12}, maxAavByPath: {flat: {3: 33.1}}, limitNote: "", ...extra});
const ui = (extra = {}) => ({draft: {aav: 25, years: 3, path: "flat", promises: [], guaranteed: true}, chosen: true, panel: "compare", payment: {}, ...extra});

test("the middle half of the close deals is drawn as a region, with its words in the hover", () => {
  const html = compsMarkup(talks(), ui(), data, 440, 214);
  assert.match(html, /class="o3-band"/);
  assert.match(html, /Middle half of the 3 signed deals within 4 OVR of him: \$15\.0M to \$25\.0M/);
  assert.match(html, /Middle half within 4 OVR/);
});

test("with fewer than three close deals there is no region to draw", () => {
  const html = compsMarkup(talks(), ui(), {...data, close_count: 2, close_low: null, close_high: null}, 440, 214);
  assert.doesNotMatch(html, /o3-band/);
});

test("an open offer draft shows a draggable, keyboard-reachable mark that reports its range", () => {
  const html = compsMarkup(talks(), ui(), data, 440, 214);
  assert.match(html, /data-o3-drag tabindex="0" role="slider"[^>]*aria-valuenow="25\.0"/);
  assert.match(html, /aria-valuemax="33\.1"/, "the largest legal first year is the top of its range");
  assert.match(html, /data-ratio="1\.0000"/);
});

test("no draggable mark while an offer waits for his answer, before the first offer, or with no draft", () => {
  assert.doesNotMatch(compsMarkup(talks({status: "waiting"}), ui(), data, 440, 214), /data-o3-drag/);
  assert.doesNotMatch(compsMarkup(talks({status: "before"}), ui({chosen: false}), data, 440, 214), /data-o3-drag/);
  assert.doesNotMatch(compsMarkup(talks(), ui({draft: {aav: null, years: null, path: "flat", promises: []}}), data, 440, 214), /data-o3-drag/);
});

test("comparable dots open his card, and the styles for the region and the handle exist", () => {
  const html = compsMarkup(talks(), ui(), data, 440, 214);
  assert.match(html, /role="button" data-o3-pt="0"[^>]*Opens his card/);
  assert.match(css, /\.o3-band rect/);
  assert.match(css, /\.o3-q\.is-drag/);
});
