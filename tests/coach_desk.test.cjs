const test = require("node:test");
const assert = require("node:assert/strict");
require("../src/nba_gm_data/gui/coach-desk.js");
const note = {season:"2027",games:31,ids:["a","b"],suggest:true,mode:"auto"};
const prefs = {season:"2027",last:28};
test("contact intervals count team games and survive repeated checks",()=>{
  const due = globalThis.CoachDesk.due;
  assert.equal(due(note,{}),true);
  assert.equal(due(note,{level:"off"}),false);
  assert.equal(due(note,prefs),false);
  assert.equal(due(note,{...prefs,level:"often"}),true);
  assert.equal(due(note,{...prefs,level:"rare",last:18}),false);
  assert.equal(due(note,{...prefs,level:"rare",last:16}),true);
  assert.equal(due(note,{...prefs,level:"often",declined:"a|b"}),false);
  assert.equal(due({...note,season:"2028"},prefs),true);
});
test("respect the user's pair plan and require evidence",()=>{
  for (const mode of ["stagger","together"]) assert.equal(CoachDesk.due({...note,mode},{}),false);
  assert.equal(CoachDesk.due({...note,suggest:false},{}),false);
});
