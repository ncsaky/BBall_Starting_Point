const {test} = require("node:test");
const assert = require("node:assert/strict");
require("../src/nba_gm_data/gui/scout-upgrades.js");
const {initial, search, axis} = globalThis.ScoutUpgrades;
const season = "2028-29";
const player = (name, shooting, defense, salary, extras = {}) => ({
  id:name, name, team_abbrev:"BOS", team_id:"team_bos", age:24, position:"SG",
  ratings:{shooting, defense, overall:75}, salary_by_year:{[season]:salary}, ...extras
});
const base = player("Home",62,74,10,{team_abbrev:"MIA",team_id:"team_mia",age:26});
const q = initial([base], new Set(), season);
const league = [
  base, player("Teammate",87,88,2,{team_abbrev:"MIA"}), player("Tie",62,80,8),
  player("Scores",84,67,5), player("Two way",63,76,10), player("Big",80,87,9,{position:"PF"}),
  player("Unsigned",82,81,1,{team_id:null,team_abbrev:"FA"}),
  player("No salary",74,88,null), player("No grade",null,84,4),
  player("Expensive",92,85,28), player("Veteran",73,89,7,{age:31})
];
const find = (options, market) => search(league,base,season,{...q,...options},market).rows.map(r=>r.name);

test("starts at the lowest overall starter even with cheaper bench options", () => {
  const bench = player("Bench",80,75,1,{ratings:{overall:68}});
  const starter = player("Other",88,87,12,{ratings:{overall:87}});
  assert.equal(initial([starter,bench,base],new Set(["Other","Home"]),season).base,base.id);
});

test("same position, no teammates, salary ceiling inclusive, both skills strictly better", () => {
  assert.deepEqual(find({}),["Two way","Veteran","Scores","Tie"]);
  assert.deepEqual(find({both:true,younger:true}),["Two way"]);
  assert.deepEqual(find({position:"",both:true,sort:"cost",desc:false}),["Veteran","Big","Two way"]);
  assert.deepEqual(find({budget:false,both:true,sort:"cost",desc:true}),["Expensive","Two way","Veteran","No salary"]);
});

test("trade block only includes listed players, with no fallback when empty", () => {
  assert.deepEqual(find({market:"block"},new Map([["Tie",{}],["Teammate",{}]])),["Tie"]);
  assert.deepEqual(find({market:"block"},new Map()),[]);
});

test("free agency uses the current bid market, not leftover scheduled money", () => {
  const market = new Map([["Unsigned",{ask:11,fits:false}]]);
  assert.deepEqual(find({market:"fa"},market),[]);
  assert.deepEqual(find({market:"fa",budget:false},market),["Unsigned"]);
  assert.deepEqual(find({market:"fa",budget:false,fits:true},market),[]);
  market.set("Unsigned",{ask:8,fits:true});
  assert.deepEqual(find({market:"fa",fits:true},market),["Unsigned"]);
});

test("the plot distinguishes ratings above 100 and handles one point", () => {
  const x = axis([55,100,112]);
  assert.ok(x.pct(55)>0 && x.pct(112)<100 && x.pct(100)<x.pct(112));
  assert.equal(axis([70]).pct(70),50);
});

test("next year includes option money, sorts separately and leaves missing costs last", () => {
  const option = player("Option",80,80,7,{salary_by_year:{[season]:7,"2029-30":4},option_by_year:{"2029-30":"player_option"}});
  const raise = player("Raise",80,82,3,{salary_by_year:{[season]:3,"2029-30":34}});
  const {rows} = search([option,league[3],raise],base,season,{...q,sort:"next",desc:true});
  assert.deepEqual(rows.map(r=>r.next),[34,4,null]);
  assert.equal(rows[1].p.option_by_year["2029-30"],"player_option");
});
