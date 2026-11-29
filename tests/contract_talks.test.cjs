// Contract talks mock-up: the module loads in a bare vm, renders all ten states, and its CSS keeps to the shared rules.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const gui = path.join(__dirname, "..", "src", "nba_gm_data", "gui");
const source = fs.readFileSync(path.join(gui, "contract-talks.js"), "utf8");
const css = fs.readFileSync(path.join(gui, "contract-talks.css"), "utf8");

function load(search = "") {
  const sandbox = {location: {search}};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return sandbox.ContractTalks;
}
const detail = {player_id: "player_nyk-josh-hart", name: "Josh Hart", age: 31, headshot_url: "x.png", team: {abbrev: "NYK"}, salary_seasons: [{season: "2026-27", salary_millions: 20.9}]};

test("demo flag is off by default and on with the URL flag", () => {
  assert.equal(load("").demoEnabled(), false);
  assert.equal(load("?talksdemo=1").demoEnabled(), true);
});

const hooks = {
  before: "data-ct-open=\"ask\"", asked: "data-ct-prio=\"role\"", waiting: "Answer by Oct 22", counter: "data-ct-act=\"accept\"",
  rival: "Miami has asked about him", warning: "That&#39;s not serious", "signed-happy": "EXTENSION SIGNED",
  "signed-grudging": "Shorter fuse next time", "on-hold": "On hold until Jan 15", over: "Talks are over",
};
for (const [state, hook] of Object.entries(hooks)) {
  test(`pageMarkup renders the ${state} state`, () => {
    const talks = load(`?talksdemo=1&talks=${state}`);
    const html = talks.pageMarkup(detail);
    assert.match(html, /data-ct-host/);
    assert.match(html, new RegExp(`data-ct-state="${state}"`));
    assert.ok(html.includes(hook), `${state} should contain ${hook}`);
    assert.ok(!/undefined|NaN/.test(html), "no undefined or NaN in markup");
  });
}

test("every state has a calendar strip and a mood scale; before has the brief; signed has the deal", () => {
  for (const state of Object.keys(hooks)) {
    const html = load(`?talksdemo=1&talks=${state}`).pageMarkup(detail);
    assert.match(html, /class="ct-cal"/, `${state} calendar`);
    assert.match(html, /class="ct-mood/, `${state} mood`);
  }
  const before = load("?talksdemo=1&talks=before").pageMarkup(detail);
  assert.match(before, /What he'd sign for/);
  assert.match(before, /Not interested/);
  assert.match(before, /Prefers/);
  assert.ok(!/\$\d+M<\/span><\/span><\/span>/.test(before.split("Who else wants him")[1] || ""), "no dollar figure for other teams");
  assert.match(before, /Strong/);
  for (const state of Object.keys(hooks)) {
    const html = load(`?talksdemo=1&talks=${state}`).pageMarkup(detail);
    assert.ok(!/Starting role|30\+ minutes/.test(html), `${state} has no old promises`);
    assert.match(html, /His patience/);
    assert.match(html, /Relationship/);
  }
  assert.match(load("?talksdemo=1&talks=signed-happy").pageMarkup(detail), /ct-deal-row/);
  assert.ok(!/data-ct-tab=/.test(load("?talksdemo=1&talks=signed-happy").pageMarkup(detail)), "no Offer|Cap pill once ended");
});

test("an agency is stable for a player", () => {
  const talks = load();
  assert.equal(talks.agencyFor("player_nyk-josh-hart").id, talks.agencyFor("player_nyk-josh-hart").id);
});

test("css: no font-size under 11px, no italic, only token durations", () => {
  for (const m of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) assert.ok(Number(m[1]) >= 11, `font-size ${m[0]}`);
  for (const m of css.matchAll(/font:[^;]*?(\d+(?:\.\d+)?)px/g)) assert.ok(Number(m[1]) >= 11, `font ${m[0]}`);
  assert.ok(!/italic/.test(css));
  for (const m of css.matchAll(/(?:transition|animation)[^;{}]*?(\d*\.?\d+m?s)\b/g)) assert.fail(`raw duration ${m[0]}`);
  assert.ok(/prefers-reduced-motion/.test(css));
});
