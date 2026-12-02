const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/feedback.js'), 'utf8');
const app = require('./app_source.cjs')();

function harness() {
  const handlers = {};
  const video = {classList:{contains:()=>true}, paused:false, readyState:4, currentTime:12.5, error:null};
  const scope = {navigator:{userAgent:'Mozilla/5.0 Chrome/130.0.0 Secret-UA'}, document:{querySelector:()=>video, querySelectorAll:()=>[]}};
  scope.window = {innerWidth:1280, innerHeight:800, devicePixelRatio:2, matchMedia:()=>({matches:false}), addEventListener:(key,handler)=>{handlers[key]=handler;}};
  vm.createContext(scope);
  vm.runInContext(source, scope);
  return {feedback:scope.window.GameFeedback, handlers};
}

test('reports copy only allowlisted fields and never raw state or runtime secrets', () => {
  const {feedback} = harness();
  const report = feedback.snapshot({currentSave:'/Users/secret/friend-save.json', view:'home', home:{save:{name:'Private Name', phase:'regular_season', current_date:'2026-10-25', season:'2026-27', token:'secret-token'}}, multiplayer:{session:{session_token:'manager-secret'}}}, {version:'beta.8', root:'/Users/secret', save_dir:'/private/saves', token:'runtime-secret', packaged:true}, {summary:'Minutes slider'});
  const json = JSON.stringify(report);
  for (const secret of ['friend-save', 'Private Name', '/Users/', '/private/', 'secret-token', 'manager-secret', 'runtime-secret', 'Secret-UA']) assert.ok(!json.includes(secret), secret);
  assert.equal(report.context.date, '2026-10-25');
  assert.equal(report.context.screen, 'game');
  assert.equal(report.startup_video.time, 12.5);
  assert.equal(report.browser.major, '130');
  assert.equal(report.notes.summary, 'Minutes slider');
});

test('action history is bounded, excludes payloads/errors, and snapshots are detached', () => {
  const {feedback} = harness();
  for(let i=0;i<100;i++) feedback.recordAction('set_rotation_minutes', i, i%2);
  const before = feedback.snapshot({});
  assert.equal(before.recent_actions.length, 40);
  assert.equal(before.recent_actions[0].duration_ms, 60);
  assert.deepEqual(Object.keys(before.recent_actions[0]).sort(), ['action','duration_ms','succeeded']);
  feedback.recordAction('/Users/secret', 10, false);
  assert.equal(feedback.snapshot({}).recent_actions.at(-1).action, 'unknown');
  assert.equal(before.recent_actions.at(-1).duration_ms, 99);
});

test('error collection excludes messages, stacks, paths and rejection reasons', () => {
  const {feedback, handlers} = harness();
  for(let i=0;i<100;i++) handlers.error({message:'/Users/secret runtime-token', filename:'/Users/secret'});
  handlers.unhandledrejection({reason:'manager-token'});
  const report = feedback.snapshot({});
  assert.equal(report.browser_errors.length, 40);
  assert.equal(report.browser_errors.at(-1).type, 'unhandled_rejection');
  assert.ok(!JSON.stringify(report).includes('secret'));
  assert.ok(!JSON.stringify(report).includes('manager-token'));
});

test('offline report and malformed context remain bounded with notes included as written', () => {
  const {feedback} = harness();
  const report = feedback.snapshot({view:'/secret/path', home:{save:{current_date:'/secret', season:'name', phase:'/secret'}}}, null, {summary:'x'.repeat(4000), actual:'User-written personal note'});
  assert.equal(report.runtime_available, false);
  assert.equal(report.context.date, null);
  assert.equal(report.context.phase, 'unknown');
  assert.equal(report.notes.summary.length, 3000);
  assert.equal(report.notes.actual, 'User-written personal note');
});

test('report dialog saves one ZIP on this computer through the game, with the save only when ticked', async () => {
  const calls=[];
  const scope = {state:{tutorial:false,busy:false,modal:null,currentSave:'/saves/mine.json'}, apiHeaders(){}, GameFeedback:{runtime:async()=>({version:'beta.8'}), snapshot:()=>({schema:'nba_gm_issue_v1',created_at:'2026-10-04T01:02:03.000Z'})}, renderModal(){}, escapeHtml:String, els:{modalRoot:{querySelector:()=>({focus(){}})}},
    action:async(name,payload)=>{calls.push([name,payload]);return {status:'saved',filename:'nba-gm-problem-1.zip',folder:'/data/reports',included_save:Boolean(payload.include_save)};}};
  vm.createContext(scope);
  vm.runInContext(app.slice(app.indexOf('function reportSavePath()'), app.indexOf('async function openExtensionNegotiation(')),scope);
  await scope.openIssueReport();
  assert.equal(scope.state.modal.kind,'issueReport');
  assert.match(scope.state.modal.body,/Nothing is sent anywhere/);
  assert.match(scope.state.modal.body,/Include my save/);
  const submit=(checked)=>{
    const status={textContent:'',classList:{add(){},remove(){}}}, button={disabled:false,textContent:''};
    const form={elements:{namedItem:key=>key==='include_save'?{checked}:{value:key}},querySelector:sel=>sel.includes('status')?status:button};
    return scope.saveIssueReport({preventDefault(){},currentTarget:form}).then(()=>({status,button}));
  };
  let done=await submit(true);
  assert.deepEqual(calls[0][0],'problem_report');
  assert.equal(calls[0][1].save_path,'/saves/mine.json');
  assert.equal(calls[0][1].include_save,true);
  assert.equal(calls[0][1].notes.steps,'steps');
  assert.match(done.status.textContent,/nba-gm-problem-1\.zip in \/data\/reports/);
  done=await submit(false);
  assert.equal(calls[1][1].include_save,false);
});

test('without a save the dialog offers no save checkbox and sends no save path', async () => {
  const calls=[];
  const scope = {state:{tutorial:false,busy:false,modal:null,currentSave:''}, apiHeaders(){}, GameFeedback:{runtime:async()=>null, snapshot:()=>({created_at:'x'})}, renderModal(){}, escapeHtml:String, els:{modalRoot:{querySelector:()=>({focus(){}})}}, selectedStartupSave:()=>null,
    action:async(name,payload)=>{calls.push(payload);return {filename:'f.zip',folder:'/r',included_save:false};}};
  vm.createContext(scope);
  vm.runInContext(app.slice(app.indexOf('function reportSavePath()'), app.indexOf('async function openExtensionNegotiation(')),scope);
  await scope.openIssueReport();
  assert.doesNotMatch(scope.state.modal.body,/include_save/);
  const status={textContent:'',classList:{add(){},remove(){}}};
  await scope.saveIssueReport({preventDefault(){},currentTarget:{elements:{namedItem:key=>({value:key})},querySelector:sel=>sel.includes('status')?status:{}}});
  assert.equal(calls[0].save_path,undefined);
  assert.equal(calls[0].include_save,false);
});

test('late metadata response cannot reopen a closed dialog', async () => {
  let resolve;
  const origin={kind:'dashboardSettings'};
  const scope={state:{modal:origin},apiHeaders(){},renderModal(){},escapeHtml:String,els:{modalRoot:{querySelector:()=>({focus(){}})}},GameFeedback:{runtime:()=>new Promise(r=>{resolve=r;}),snapshot:()=>({})}};
  vm.createContext(scope);
  vm.runInContext(app.slice(app.indexOf('function reportSavePath()'),app.indexOf('async function saveIssueReport(')),scope);
  const pending=scope.openIssueReport();
  scope.state.modal=null;
  resolve({});
  await pending;
  assert.equal(scope.state.modal,null);
});

test('runtime request uses empty authenticated payload and can time out during session acquisition', async () => {
  const scope={window:{addEventListener(){}},AbortController,setTimeout,clearTimeout,fetch:async(url,options)=>{
    assert.equal(url,'/api/action');
    assert.deepEqual(JSON.parse(options.body),{action:'diagnostic_runtime',payload:{}});
    assert.equal(options.headers.token,'auth');
    return {ok:true,json:async()=>({result:{version:'beta.8'}})};
  }};
  vm.createContext(scope);
  vm.runInContext(source,scope);
  assert.equal((await scope.window.GameFeedback.runtime(async()=>({token:'auth'}))).version,'beta.8');
  scope.setTimeout=callback=>setTimeout(callback,1);
  assert.equal(await scope.window.GameFeedback.runtime(()=>new Promise(()=>{})),null);
});
