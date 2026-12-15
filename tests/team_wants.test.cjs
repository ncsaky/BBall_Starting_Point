const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');
const source=fs.readFileSync('src/nba_gm_data/gui/team-wants.js','utf8');
const escape=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function fixture(){
  const payload={entries:[],roster:[{id:'old',name:'Incumbent',position:'SG'}],suggestions:[]};
  const s={state:{currentSave:'one',teams:[{id:'a',abbrev:'A'},{id:'b',abbrev:'B'}],wantsRead:{save:'one',team:'A',payload},data:{}},
    userTeam:()=> 'A',teamLabel:x=>typeof x==='string'?x:x?.abbrev||'',escapeHtml:escape,escapeAttr:escape,structuredClone,
    crypto:{randomUUID:()=> 'unique'},Date,console,setTimeout,clearTimeout};
  vm.createContext(s);vm.runInContext(source,s);return s;
}
test('empty human wants stay empty and invite explicit add',()=>{
  const s=fixture(), html=s.teamWantsMarkup({team:'A'});
  assert.match(html,/No published wants/);assert.match(html,/data-want-add/);assert.doesNotMatch(html,/data-want-edit/);
});
test('AI list is read-only and user list has accessible priority controls',()=>{
  const s=fixture();s.state.wantsRead.payload.entries=[{id:'w',kind:'player',positions:['SF'],conditions:[]}];
  let html=s.teamWantsMarkup({team:'A'});assert.match(html,/Move want 1 up/);assert.match(html,/Edit want 1/);assert.match(html,/Remove want 1/);
  s.state.wantsTeam='B';s.state.wantsRead.team='B';html=s.teamWantsMarkup({team:'B'});assert.doesNotMatch(html,/data-want-add|data-want-edit|data-want-remove/);
});
test('conditions and stale targets are escaped and show their real meaning',()=>{
  const s=fixture();const text=s.wantDescription({kind:'upgrade',target_name:'<Star>',active:false,conditions:[{field:'range',op:'>=',value:90}]});
  assert.match(text,/inactive/);assert.match(text,/Range >= 90/);
  s.state.wantsRead.payload.entries=[{id:'w',kind:'upgrade',target_name:'<Star>',active:false,conditions:[]}];
  assert.match(s.teamWantsMarkup({team:'A'}),/&lt;Star&gt;/);
});
test('editor supports conditions positions picks and suggestions without publishing',()=>{
  const s=fixture(),payload=s.state.wantsRead.payload;
  s.state.wantEditor={payload,index:null,draft:s.wantPreset('youth',payload)};
  let html=s.wantEditorMarkup();assert.match(html,/data-want-position="SF"/);assert.equal((html.match(/data-want-condition=/g)||[]).length,3);
  assert.match(html,/data-condition-add/);assert.match(html,/type="submit"/);
  s.state.wantEditor.draft=s.wantPreset('picks',payload);html=s.wantEditorMarkup();assert.match(html,/Unprotected only/);assert.match(html,/Next 7/);
  assert.equal(payload.entries.length,0);
});
test('backend match labels deduplicate duplicate wants and distinguish near matches',()=>{
  const s=fixture(),html=s.tradeWantsOfferSummary({wants_matches:[{team_id:'A',asset_id:'p',status:'exact'},{team_id:'A',asset_id:'p',status:'exact'},{team_id:'A',asset_id:'q',status:'near'}]});
  assert.match(html,/1 want match/);assert.match(html,/1 near match/);
});
test('an in-progress simulation cannot trigger acquisition reminders',async()=>{
  const s=fixture();s.state.simulationRunning=true;s.action=()=>{throw Error('must not read during playback');};await s.maybeShowWantReminder();
});
test('a late read cannot populate a different save',async()=>{
  const s=fixture();let finish;s.savePayload=()=>({save_path:s.state.currentSave});s.action=()=>new Promise(resolve=>finish=resolve);
  const request=s.readTeamWants('A');s.state.currentSave='two';finish({entries:[{id:'old'}]});
  assert.equal(await request,null);assert.equal(s.state.wantsRead.save,'one');
});
test('a completed edit for the old save cannot refresh or close the new save',async()=>{
  const s=fixture();let finish;s.savePayload=()=>({save_path:s.state.currentSave});s.action=()=>new Promise(resolve=>finish=resolve);
  const request=s.saveTeamWants([],1);await new Promise(r=>setTimeout(r,5));s.state.currentSave='two';finish({entries:[],revision:2});
  await assert.rejects(request,/active save has changed/);assert.equal(s.state.wantsTeam,undefined);
});

// ---- Instant edits and one-click recommendations (PASS6-WANTS) ----
const tick=(ms=15)=>new Promise(r=>setTimeout(r,ms));
function editFixture(entries=[]){
  const s=fixture();
  s.state.wantsRead.payload={revision:3,entries,roster:[],recommended:[]};
  s.savePayload=()=>({save_path:'one'});
  s.calls=[];
  s.showToast=m=>{s.toast=m;};
  return s;
}
test('an edit changes the shown list at once, before the save comes back',async()=>{
  const s=editFixture([{id:'a',kind:'player',positions:[],conditions:[]},{id:'b',kind:'picks',round:1,from:1,through:3,protection:'any',quality:'any'}]);
  s.action=(name,p)=>{s.calls.push([name,p]);return new Promise(()=>{});};   // a save that never returns
  const saving=s.saveTeamWants([{id:'b',kind:'picks',round:1,from:1,through:3,protection:'any',quality:'any'}],3);
  assert.deepEqual(s.state.wantsRead.payload.entries.map(w=>w.id),['b']);
  assert.doesNotMatch(s.teamWantsMarkup({team:'A'}),/Move want 2/);
  void saving;
});
test('quick edits in a row are sent as one save of the final list',async()=>{
  const s=editFixture([{id:'a',kind:'player',positions:[],conditions:[]},{id:'b',kind:'player',positions:[],conditions:[]},{id:'c',kind:'player',positions:[],conditions:[]}]);
  s.action=async(name,p)=>{s.calls.push([name,p]);return {revision:4,entries:p.entries.map(w=>({...w,active:true})),recommended:[]};};
  const rows=ids=>ids.map(id=>({id,kind:'player',positions:[],conditions:[]}));
  const all=[s.saveTeamWants(rows(['b','c']),3,{delay:20}),s.saveTeamWants(rows(['c']),3,{delay:20}),s.saveTeamWants(rows(['c','a']),3,{delay:20})];
  await Promise.all(all);
  assert.equal(s.calls.length,1);
  assert.deepEqual(s.calls[0][1].entries.map(w=>w.id),['c','a']);
  assert.equal(s.calls[0][1].revision,3);
  assert.equal(s.state.wantsRead.payload.revision,4);
});
test('a save in flight does not block the next edit, which follows with the new revision',async()=>{
  const s=editFixture([{id:'a',kind:'player',positions:[],conditions:[]}]);
  let n=0;
  s.action=async(name,p)=>{s.calls.push([name,p]);await tick(10);n+=1;return {revision:3+n,entries:p.entries.map(w=>({...w,active:true})),recommended:[]};};
  const first=s.saveTeamWants([],3);
  await tick(3);
  const second=s.saveTeamWants([{id:'z',kind:'player',positions:[],conditions:[]}],3);
  await Promise.all([first,second]);
  assert.equal(s.calls.length,2);
  assert.equal(s.calls[1][1].revision,4);
  assert.deepEqual(s.state.wantsRead.payload.entries.map(w=>w.id),['z']);
});
test('a refused save puts the last saved list back and says why',async()=>{
  const s=editFixture([{id:'a',kind:'player',positions:[],conditions:[]}]);
  s.action=async()=>{throw new Error('You hold none of your own first-round picks');};
  await assert.rejects(s.saveTeamWants([],3),/first-round/);
  assert.deepEqual(s.state.wantsRead.payload.entries.map(w=>w.id),['a']);
});
test('the assets list is not thrown away and reloaded for every edit',()=>{
  assert.doesNotMatch(source,/assetsDesktop\s*=\s*null/);
  assert.doesNotMatch(source,/await loadAssetsDesktop/);
});
test('a recommendation is added with one click and stops being offered',async()=>{
  const s=editFixture([]);
  const rec={id:'ai_draft',kind:'picks',round:1,from:1,through:4,quality:'any',protection:'any',reason:'Add future foundations.'};
  s.state.wantsRead.payload.recommended=[rec];
  const html=s.teamWantsMarkup({team:'A'});
  assert.match(html,/data-want-accept="0"/);assert.match(html,/Add future foundations/);
  s.action=async(name,p)=>{s.calls.push([name,p]);return {revision:4,entries:p.entries.map(w=>({...w,active:true})),recommended:[]};};
  const button={dataset:{wantAccept:'0'}};
  const wired=[];const surface={matches:()=>true,_x:1,querySelector:sel=>sel==='[data-wants-team]'||sel==='[data-want-add]'?null:null,
    querySelectorAll:sel=>sel==='[data-want-accept]'?[button]:[]};
  s.wireTeamWants(surface,{team:'A'});
  button.onclick();
  assert.equal(s.state.wantsRead.payload.entries.length,1);
  assert.equal(s.state.wantsRead.payload.recommended.length,0);
  await tick(20);
  assert.equal(s.calls.length,1);
  assert.equal(s.calls[0][1].entries[0].kind,'picks');
  assert.notEqual(s.calls[0][1].entries[0].id,'ai_draft');
});
test('a first-round swap reads as one and has its own editor without pick terms',()=>{
  const s=fixture();
  assert.equal(s.wantDescription({kind:'picks',swap:true,round:1,from:1,through:3}),'R1 pick swaps · next 1–3 drafts');
  const payload=s.state.wantsRead.payload;
  s.state.wantEditor={payload,index:null,draft:s.wantPreset('swap',payload)};
  const html=s.wantEditorMarkup();
  assert.match(html,/First-round pick swap/);assert.doesNotMatch(html,/Protection/);assert.doesNotMatch(html,/Quality/);
  assert.equal(s.state.wantEditor.draft.swap,true);
});

// ---- The Trade Room's highlights ----
function builderFixture(){
  const s=fixture();
  s.savePayload=()=>({save_path:'one'});
  s.state.tradePartner='B';
  s.state.home={save:{current_date:'2034-12-16'}};
  s.state.data={tradeUser:{team:'A',wants:{revision:1,entries:[]},assets:[{kind:'player',id:'mine1'},{kind:'pick',id:'mypick'}]},
    tradePartner:{team:'B',wants:{revision:2,entries:[]},assets:[{kind:'player',id:'theirs1'},{kind:'player',id:'theirs2'}]}};
  s.calls=[];
  s.action=async(name,p)=>{
    s.calls.push([name,p.team,p.assets.map(a=>a.id)]);
    const entries=[{id:'w1',kind:'player',positions:['SF'],conditions:[],active:true}];
    return {entries,roster:[],matches:p.team==='B'?{mine1:[{want_id:'w1',status:'exact',score:1}]}:{theirs2:[{want_id:'w1',status:'near',score:.5}],theirs1:[]}};
  };
  return s;
}
test('their wants mark our pieces (filled dot) and our wants mark theirs (ring), nothing else',async()=>{
  const s=builderFixture();
  await s.refreshTradeWantHighlights();
  assert.deepEqual(s.calls.map(c=>c.slice(1,2)[0]).sort(),['A','B']);
  assert.deepEqual(s.calls.find(c=>c[1]==='B')[2],['mine1','mypick']);   // their wants read against our assets
  assert.deepEqual(s.calls.find(c=>c[1]==='A')[2],['theirs1','theirs2']); // ours against theirs
  const ours=s.tradeWantMark('from',{kind:'player',id:'mine1'});
  assert.equal(ours.cls,'is-wanted-by-them');assert.match(ours.html,/is-theirs/);assert.match(ours.title,/B wants this/);
  const theirs=s.tradeWantMark('to',{kind:'player',id:'theirs2'});
  assert.equal(theirs.cls,'meets-our-wants');assert.match(theirs.html,/is-ours/);assert.match(theirs.title,/Close to one of your wants/);
  assert.equal(s.tradeWantMark('from',{kind:'pick',id:'mypick'}),null);
  assert.equal(s.tradeWantMark('to',{kind:'player',id:'theirs1'}),null);
  assert.notEqual(ours.cls,theirs.cls);
});
test('the marks are read once for a partner and again when the partner or the wants change',async()=>{
  const s=builderFixture();
  await s.refreshTradeWantHighlights();await s.refreshTradeWantHighlights();
  assert.equal(s.calls.length,2);
  s.state.data.tradePartner.wants.revision=3;
  await s.refreshTradeWantHighlights();
  assert.equal(s.calls.length,4);
});
test('a failed read leaves the lists unmarked and tries again at the next draw',async()=>{
  const s=builderFixture();let fail=true;const ok=s.action;
  s.action=(...a)=>fail?Promise.reject(new Error('down')):ok(...a);
  await s.refreshTradeWantHighlights();
  assert.equal(s.tradeWantMark('from',{kind:'player',id:'mine1'}),null);
  fail=false;await s.refreshTradeWantHighlights();
  assert.ok(s.tradeWantMark('from',{kind:'player',id:'mine1'}));
});
test('marks are put on the rows in place and removed again when they no longer apply',async()=>{
  const s=builderFixture();await s.refreshTradeWantHighlights();
  const mk=(side,id)=>{const classes=new Set();let dot=null;const name={insertAdjacentHTML:(_,h)=>{dot=h;}};
    return {classes,get dot(){return dot;},classList:{add:c=>classes.add(c),remove:(...c)=>c.forEach(x=>classes.delete(x))},
      querySelector:sel=>sel==='input[data-asset-id]'?{dataset:{assetSide:side,assetKind:'player',assetId:id}}:sel==='.tr-want-dot'?{remove:()=>{dot=null;}}:name};};
  const rows=[mk('from','mine1'),mk('to','theirs2'),mk('to','theirs1')];
  s.applyTradeWantMarks({querySelectorAll:()=>rows});
  assert.ok(rows[0].classes.has('is-wanted-by-them'));assert.match(rows[0].dot,/is-theirs/);
  assert.ok(rows[1].classes.has('meets-our-wants'));
  assert.equal(rows[2].classes.size,0);assert.equal(rows[2].dot,null);
});
test('the row builder asks for the mark and prints it',()=>{
  const tiles=fs.readFileSync('src/nba_gm_data/gui/app-trade-tiles.js','utf8');
  assert.match(tiles,/tradeWantMark\(side, asset\)/);
  assert.match(tiles,/\$\{wantClass\}"\$\{rowAttrs\}/);
  assert.equal((tiles.match(/\$\{wantDot\}/g)||[]).length,2);
});
