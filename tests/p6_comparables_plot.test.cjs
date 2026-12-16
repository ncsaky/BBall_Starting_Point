// Pass 6.1 (one view): the comparables plot is where the salary is set. Salary runs across, OVR up; his own row holds
// his figure, your last offer, what he is paid now, the largest legal salary and your draft. Clicking or dragging moves
// only the salary (his OVR stays), the typed box and the plot are one value, and nothing on it comes from his private
// numbers (no band, no suggested salary, an axis that ignores his range).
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
const {compsMarkup, plotModel, markTip} = sandbox.ContractTalks;

const rows = [60, 62, 64, 66, 70].map((overall, i) => ({player_id: `p${i}`, name: `Peer ${i}`, team: "BOS", age: 27, overall: 77 + (i - 2), minutes: 30, annual_salary: 10 + i * 5, years_left: 3, signed_season: "2033-34", close: Math.abs(i - 2) <= 1}));
const data = {position_group: "Guard", overall: 77, age: 27, start_season: "2035-36", comparables: rows, close_count: 3, close_median: 20, close_low: 15, close_high: 25, basis: ["x"]};
const talks = (extra = {}) => ({status: "open", stage: "open", kind: "extension", player: {id: "p9", name: "Kas Jak", salary: 12}, maxAavByPath: {flat: {3: 33.1}}, limitNote: "", maxRaise: 0.08, ...extra});
const ui = (extra = {}) => ({draft: {aav: 25, years: 3, path: "flat", promises: [], guaranteed: true}, chosen: true, panel: "offer", payment: {}, ...extra});
const handleOf = (html) => (html.match(/<g class="o3-q is-draft is-drag"[^>]*>/) || [""])[0];
const attr = (tag, name) => Number((new RegExp(`${name}="([-\\d.]+)"`).exec(tag) || [])[1]);

test("salary runs across and OVR up: a deal's dot sits at its salary and its OVR", () => {
  const m = plotModel(talks(), ui(), data, 440, 214);
  const [cheap, dear] = [m.pts[0], m.pts[4]];
  assert.ok(dear.x > cheap.x, "a bigger salary is further right");
  assert.ok(dear.y < cheap.y, "a higher OVR is higher up");
  assert.equal(Math.round(m.Y(77) * 10), Math.round(m.rowY * 10), "his row is at his OVR");
  const html = compsMarkup(talks(), ui(), data, 440, 214);
  assert.match(html, /role="button" data-o3-pt="0"[^>]*Opens his card/);
  assert.match(html, /tabindex="0" role="button" data-o3-pt="0"/, "the deals are one stop in the tab order");
  assert.match(html, /tabindex="-1" role="button" data-o3-pt="1"/);
});

test("your draft is a horizontal slider on his row, in first-year salary, up to the largest legal first year", () => {
  const html = compsMarkup(talks(), ui(), data, 440, 214);
  const h = handleOf(html);
  assert.match(h, /role="slider" aria-orientation="horizontal"/);
  assert.equal(attr(h, "aria-valuenow"), 25);
  assert.equal(attr(h, "aria-valuemax"), 33.1, "the largest legal first year is the top of its range");
  const m = plotModel(talks(), ui(), data, 440, 214);
  const grip = html.match(/<circle class="o3-grip" cx="([\d.]+)" cy="([\d.]+)"/);
  assert.equal(Number(grip[2]).toFixed(1), m.rowY.toFixed(1), "the mark is on his row");
  assert.equal(Number(grip[1]).toFixed(1), m.X(25).toFixed(1), "a flat draft sits at its own salary");
  assert.match(html, /data-ratio="1\.0000"/);
});

test("moving the draft moves only the salary: the mark stays on his row and its x follows the box", () => {
  const a = plotModel(talks(), ui(), data, 440, 214), b = plotModel(talks(), ui({draft: {aav: 30, years: 3, path: "flat", promises: [], guaranteed: true}}), data, 440, 214);
  assert.equal(a.rowY, b.rowY);
  assert.ok(b.draft.x > a.draft.x);
  assert.equal(a.draft.label.y, b.draft.label.y, "its label stays in its lane");
  // A rising draft is drawn at its average a season (the plot's unit), the box keeps the first-year salary.
  const r = plotModel(talks({maxAavByPath: {flat: {3: 33.1}, rising: {3: 31}}}), ui({draft: {aav: 25, years: 3, path: "rising", promises: [], guaranteed: true}}), data, 440, 214);
  assert.ok(Math.abs(r.draft.v - 27) < 1e-9, "$25.0M rising 8% over three seasons averages $27.0M");
  assert.ok(Math.abs(r.ratio - 25 / 27) < 1e-9);
});

test("the draft can be set before talks open (no mark yet, a hint), never while an offer waits or once talks ended", () => {
  const empty = ui({chosen: false, draft: {aav: null, years: null, path: "flat", promises: []}});
  const before = compsMarkup(talks({status: "before"}), empty, data, 440, 214);
  assert.match(before, /class="o3-plot is-edit"/, "before talks the plot sets the salary");
  assert.doesNotMatch(before, /data-o3-drag/, "no mark until a salary is chosen: nothing prefilled");
  assert.match(before, /Click to set a salary/);
  for (const t of [talks({status: "waiting"}), talks({standingBid: {aav: 20, years: 3}}), talks({status: "on-hold"}), talks({status: "over"})]) {
    const html = compsMarkup(t, ui(), data, 440, 214);
    assert.doesNotMatch(html, /data-o3-drag|is-edit|o3-ghost/);
  }
});

test("no leaks: no band, no middle-half words, and the axis ignores his private range", () => {
  const html = compsMarkup(talks(), ui(), data, 440, 214);
  assert.doesNotMatch(html, /o3-band|Middle half|middle half/);
  const plain = plotModel(talks(), ui(), data, 440, 214);
  const secret = talks({range: {low: 60, high: 95, years: 3}, brief: {byYears: [{years: 3, low: 60, high: 95, state: "preferred"}]}});
  const withRange = plotModel(secret, ui(), data, 440, 214);
  assert.equal(withRange.xMax, plain.xMax, "his range does not stretch the salary axis");
  assert.equal(compsMarkup(secret, ui(), data, 440, 214), html, "the plot is the same with or without his private numbers");
  assert.doesNotMatch(css, /\.o3-band/);
});

test("his row marks what he is paid now, his figure, your last offer and the largest legal salary, with words on hover", () => {
  const t = talks({ask: {aav: 28, years: 3, salary_path: "flat", salaries: [28, 28, 28]}, lastOffer: {aav: 22, years: 3, salary_path: "flat", salaries: [22, 22, 22]}});
  const html = compsMarkup(t, ui(), data, 440, 214);
  for (const k of ["now", "ask", "last"]) assert.match(html, new RegExp(`class="o3-q is-${k}" data-o3-mark="${k}"`));
  assert.match(html, /<text class="o3-lab is-now"[^>]*>Now</);
  assert.match(html, /<text class="o3-lab is-ask"[^>]*>His ask</);
  assert.match(html, /class="o3-ceil"[^>]*\/><text class="o3-ceil-lab[^"]*"[^>]*>Largest legal</);
  const m = plotModel(t, ui(), data, 440, 214);
  // No two labels on his row overlap.
  const labs = [m.nameLab, m.draft.label, ...m.marks.map((k) => k.label)].filter(Boolean);   // a crowded mark goes unlabelled
  for (let i = 0; i < labs.length; i++) for (let j = i + 1; j < labs.length; j++) {
    const [a, b] = [labs[i], labs[j]];
    if (a.lane === b.lane) assert.ok(a.left + a.w <= b.left || b.left + b.w <= a.left, `labels ${i} and ${j} overlap`);
  }
  assert.equal(markTip(t, ui(), m.marks.find((k) => k.k === "now"), m.ratio), "<b>Now</b><span>$12.0M this season</span>");
  assert.match(markTip(t, ui(), {k: "legal"}, m.ratio), /<b>Largest legal<\/b><span>\$33\.1M in the first year<\/span>/);
});

test("the plot's tip floats over the page: styles for it, the handle and the hover ghost exist", () => {
  assert.match(css, /\.ct-plot-tip \{ position: fixed;/);
  assert.match(css, /\.o3-q\.is-drag \{ cursor: ew-resize;/);
  assert.match(css, /\.o3-ghost\.is-on/);
  assert.match(source, /function showPlotTip\(html, at\)/);
  assert.match(source, /Math\.min\(vw - w - pad/, "kept inside the window");
});
