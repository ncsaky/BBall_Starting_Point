const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "nba_gm_data", "gui", "app-dashboard-blocks.js"), "utf8");
const body = source.slice(source.indexOf("function bracketStories("));
const stories = new Function("yourSeriesAttr", "teamLogoSrc", "escapeAttr", "escapeHtml",
  `${body.slice(0, body.indexOf("\n}\n") + 3)}; return bracketStories;`)(
  (teams) => (teams.includes("ME") ? " data-yours" : ""), () => "", String, String);

test("the lines sit under the bracket, yours first, four at most, and the room is there when there are none", () => {
  const row = (id, round, teams = []) => ({id, round, teams, surprise: {text: `line ${id}`, abbrev: "A"}});
  const html = stories([row("a", "first_round"), row("b", "first_round", ["ME"]), {id: "quiet"},
    row("c", "conference_semifinals"), row("d", "first_round"), row("e", "first_round")]);
  assert.deepEqual([...html.matchAll(/data-story="(\w)"/g)].map((m) => m[1]), ["b", "c", "a", "d"]);
  assert.equal(stories([{id: "quiet"}]), '<div class="bracket-stories"></div>');
});
