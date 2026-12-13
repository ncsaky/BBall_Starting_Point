const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../src/nba_gm_data/trade_trees_ui/trees.js"), "utf8");
function model() {
  const context = vm.createContext({window:{}, console});
  vm.runInContext(source.slice(0,source.indexOf('$("query").oninput=')) + `
    data={teams:{A:"Alpha Assembly",B:"Beta Bears"},date:"2030-12-10"};
    side="A";
  `,context);
  return context;
}
const player = (name,next) => ({name,kind:"player",key:name,used:name,next});
const trade = (date,sent,got) => ({date,sides:{A:{sent,got,grades:[]},B:{sent:got,got:sent,grades:[]}}});
const rookie={kind:"pick_swap",name:"Swap",fromSlot:8,draft:{date:"2028-06-28",name:"Rookie",number:3},
  status:"On roster",honors:["All-Rookie First Team"]};
const deals={
  a:trade("2027-01-01",[player("X")],[player("Y","b"),player("Z","c"),rookie]),
  b:trade("2027-07-01",[player("Y")],[player("L","c")]),
  c:trade("2028-07-04",[player("L"),player("Z"),player("M")],[player("End")]),
};
test("two paths converge on one deal and identify only outside costs",()=>{
  const m=model(), g=m.graph(deals,"a","A");
  assert.equal(g.length,3);
  assert.equal(g[2].parents.length,2);
  assert.equal(g[2].extra.length,1);
  assert.equal(g[2].extra[0].name,"M");
  assert.equal(g[2].depth,2);
  assert.equal(m.graph(deals,"b","A")[1].extra.length,2);
  assert.equal(m.graph(deals,"a","B").length,1);
});
test("a pick becomes a player on draft day, independently of later trades",()=>{
  const m=model(), g=m.graph(deals,"a","A");
  const scenes=m.timeline(g);
  assert.equal(scenes.length,5);
  assert.equal(scenes[2].date,"2028-06-28");
  assert.match(scenes[2].text,/No. 8 to No. 3/);
  assert.equal(m.asShown(rookie,scenes[0]).draft,undefined);
  assert.equal(m.asShown(rookie,scenes[2]).draft.name,"Rookie");
  assert.equal(m.asShown(rookie,scenes.at(-1)).status,"On roster");
});
test("grade caveat applies to the actual deal that landed the swap",()=>{
  const m=model(), d=structuredClone(deals);
  d.a.sides.A.grades=[{grade:"B"},{grade:"C-"}];
  const g=m.graph(d,"a","A");
  assert.match(m.story(g,"A"),/C- regrade gives no credit/);
  assert.match(m.story(g,"A"),/Rookie/);
  assert.doesNotMatch(m.story(m.graph(d,"b","A"),"A"),/swap/);
});
