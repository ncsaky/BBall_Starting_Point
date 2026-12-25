// The contract talks in the look chosen with Palate: talks-page.css decides it alone, only inside .tk, and the payroll
// columns (payBars) show the numbers the dashboard gave, in an order that never changes while an offer is written.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const gui = path.join(__dirname, "..", "src", "nba_gm_data", "gui");
const read = (name) => fs.readFileSync(path.join(gui, name), "utf8");
const css = read("talks-page.css");

function talks() {
  const context = vm.createContext({console, setTimeout, clearTimeout});
  context.globalThis = context;
  vm.runInContext(read("contract-talks.js"), context);
  return context.ContractTalks;
}
const S = ["2026-27", "2027-28", "2028-29", "2029-30"];
const caps = Object.fromEntries(S.map((s, i) => [s, {tax_line_millions: 200 + 10 * i, hard_cap_millions: 210 + 10 * i}]));
const base = (him = {}) => {
  const rows = [
    {id: "big", name: "Big Deal", salary_by_year: {[S[0]]: 50, [S[1]]: 54}},
    {id: "him", name: "The Man", salary_by_year: {[S[0]]: 30, ...him}},
    {id: "small", name: "Small Deal", salary_by_year: {[S[0]]: 5, [S[1]]: 5.2}, option_by_year: {[S[1]]: "player_option"}},
  ];
  return {seasons: S, capByYear: caps, changedId: "him", rows, scaleMaximum: 250,
    payrollByYear: Object.fromEntries(S.map((s) => [s, rows.reduce((n, r) => n + (r.salary_by_year[s] || 0), 0)]))};
};
const order = (html, season) => [...html.split(`data-tk-season="${season}"`)[1].split('class="tk-col"')[0].matchAll(/data-tk-who="([^"]+)"/g)].map((m) => m[1]);

test("the page is one layer, held inside the talks, and loaded once", () => {
  assert.match(css, /@layer talks-page \{/);
  const index = read("index.html");
  assert.equal(index.match(/href="\/talks-page\.css/g).length, 1);
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@layer talks-page \{/, "");
  for (const m of body.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g)) {
    const selector = m[1].trim();
    if (/^(from|to|[\d.]+%)/.test(selector)) continue;
    assert.match(selector, /\.tk|\.ct-plot-tip/, `reaches past the talks: ${selector.slice(0, 90)}`);
  }
});

test("payroll columns carry the dashboard's own totals and each player's true height", () => {
  const html = talks().payBars(base());
  assert.match(html, /\$85\.0M/);
  assert.match(html, /\$59\.2M/);
  assert.match(html, /data-tk-who="big" style="--h:20\.00%"/);      // 50 of 250
  assert.match(html, /Small Deal: \$5\.2M in 27-28, player option/);
  assert.match(html, /tk-b is-him/);
  assert.doesNotMatch(html, /is-offer/);
});

test("an offer adds his seasons and says by how much, and nobody else moves", () => {
  const T = talks(), before = base(), after = base({[S[1]]: 40});
  const html = T.payBars(after, before);
  assert.match(html, /tk-b is-offer/);
  assert.match(html, /\+40\.0/);
  assert.match(html, /no change/);
  assert.deepEqual(order(html, S[0]), order(T.payBars(before), S[0]));
  assert.deepEqual(order(T.payBars(base({[S[1]]: 90}), before), S[0]), order(html, S[0]));
});

test("a total past the tax line and one past the hard cap are marked", () => {
  const p = base(); p.payrollByYear[S[0]] = 205; p.payrollByYear[S[1]] = 230;
  const html = talks().payBars(p);
  assert.match(html, /class="is-tax">\$205\.0M/);
  assert.match(html, /class="is-hard">\$230\.0M/);
});

test("no payroll in the save draws nothing", () => {
  assert.equal(talks().payBars(null), "");
  assert.equal(talks().payBars({seasons: []}), "");
});
