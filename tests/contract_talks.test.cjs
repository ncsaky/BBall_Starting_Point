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
  // OFFER-PROTO-1215 layout: what he has told you is one "Cares most about" line in words (no bars), and a rival's
  // interest is a line of the Conversation tab (its count shows on the tab).
  before: "data-ct-open=\"ask\"", asked: "Cares most about</span><b>Role, Security, Money</b>", waiting: "Answer by Oct 22", counter: "data-ct-act=\"accept\"",
  rival: "Conversation<em>3</em>", warning: "That&#39;s not serious", "signed-happy": "EXTENSION SIGNED",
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

// OFFER-PROTO-1215 layout: the status line carries the date ("Oct 31 deadline", "Answer by Oct 22") and the facts row
// the patience meter. Retired with the old layout on purpose (the overnight brief: no acceptance band, no hint of his
// private price): his range on the salary track, the Key dates table, and the Years marks for lengths he won't take or
// prefers. A length the rules forbid is still disabled and named (see the real-mode test below).
test("every open state shows its date in the status line and the patience meter; signed shows the deal and no date", () => {
  for (const state of Object.keys(hooks)) {
    const html = load(`?talksdemo=1&talks=${state}`).pageMarkup(detail);
    assert.ok(!/Starting role|30\+ minutes/.test(html), `${state} has no old promises`);
    if (/^signed/.test(state)) {
      // A signed deal has nothing left to wait for: no patience meter or date, the morale bars take their place.
      assert.ok(!/class="o3-when"/.test(html) && !/His patience/.test(html), `${state} has no dates or patience`);
      assert.match(html, /Morale/, `${state} morale`);
      continue;
    }
    assert.match(html, /class="o3-when"/, `${state} date`);
    if (state !== "over") assert.match(html, /class="o3-fact o3-fact--pat"[\s\S]*?aria-label="His patience: /, `${state} patience meter`);
    assert.match(html, /Relationship/);
  }
  const before = load("?talksdemo=1&talks=before").pageMarkup(detail);
  assert.ok(!/data-ct-range|Key dates|His preferred length|Not interested/.test(before), "nothing hints at his private range");
  const others = (before.split('class="cx-meter cx-others"')[1] || "").split("</div>")[0];
  assert.ok(others && !/\$\d/.test(others), "no dollar figure for other teams");
  assert.match(before, /Strong/);
  const signed = load("?talksdemo=1&talks=signed-happy").pageMarkup(detail);
  assert.match(signed, /ct-deal-row/);
  assert.ok(!/data-ct-tab=/.test(signed), "no Offer|Cap pill once ended");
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

// ---- Real mode: a talks object shaped like the server's contract_talks_room answer (Josh Hart, before talks).
const SERVER_BEFORE = {"agency":{"accent":"#86e0a2","id":"banner","mono":"B","name":"Banner Basketball","style":"Winning first"},"also":[{"headshot":"https://a.espncdn.com/i/headshots/nba/players/full/4065670.png","name":"Bruce Brown"},{"headshot":"https://a.espncdn.com/i/headshots/nba/players/full/2528426.png","name":"Jordan Clarkson"}],"ask":null,"assistant":"I would start by asking him what he wants.","brief":{"ask":null,"byYears":[{"high":20.4,"low":17.1,"state":"open","years":1},{"high":19.6,"low":16.3,"state":"open","years":2},{"high":19,"low":15.7,"state":"open","years":3},{"high":null,"low":null,"reason":"Longer than the rules allow","state":"no","years":4},{"high":null,"low":null,"reason":"Longer than the rules allow","state":"no","years":5}],"comparables":[],"now":20.9,"suitors":[{"interest":3,"team":"MIN"},{"interest":3,"team":"CLE"},{"interest":3,"team":"SAS"}],"years":null},"calendar":[{"at":0,"label":"Oct 20","tone":"today"},{"at":0,"label":"Oct 20 deadline","tone":"due"},{"at":100,"label":"Jun 30 free agent","tone":"info"}],"capRows":[{"payroll":222.44,"salary":20.92,"season":"26-27","taxRoom":-22.01},{"payroll":218.65,"salary":22.38,"season":"27-28","taxRoom":-11.21},{"payroll":141.97,"salary":null,"season":"28-29","taxRoom":72.74},{"payroll":48.16,"salary":null,"season":"29-30","taxRoom":174.06}],"comeBack":[],"counter":null,"date":"2026-10-20","deadline":{"date":"2026-10-20","label":"Oct 20"},"deal":null,"ending":null,"headline":null,"hold":null,"id":"team_nyk|player_nyk-josh-hart","interested":["MIN","CLE","SAS"],"lastOffer":null,"leverage":0.4,"maxAavByPath":{"declining":{"1":31.33,"2":31.33,"3":31.33},"flat":{"1":31.33,"2":31.33,"3":31.33},"rising":{"1":31.33,"2":31.33,"3":31.33}},"minutes":{"coach":27,"max":36,"min":10,"now":27,"step":2},"mood":1,"moves":["open","offer","final_offer"],"outcome":null,"payroll":null,"player":{"age":31,"headshot":"https://a.espncdn.com/i/headshots/nba/players/full/3062679.png","id":"player_nyk-josh-hart","name":"Josh Hart","salary":20.9,"team":"NYK","years":2},"priorities":[{"key":"money","label":"Money","value":null},{"key":"role","label":"Role","value":null},{"key":"winning","label":"Winning","value":null},{"key":"security","label":"Security","value":null},{"key":"loyalty","label":"Loyalty","value":null},{"key":"market","label":"Market","value":null}],"promises":["No-trade this season","Player option","Minutes"],"range":{"high":19,"low":15.7,"years":3},"relationship":"New","replacement":{"headshot":"https://a.espncdn.com/i/headshots/nba/players/full/3934719.png","name":"OG Anunoby"},"stage":"before:0:0","status":"before","termsFactors":{"declining":{"none":{"1":1,"2":0.9614,"3":0.9236,"4":0.8868,"5":0.8508},"player":{"1":1,"2":1.0502,"3":0.9759,"4":0.921,"5":0.8745},"team":{"1":1,"2":0.7836,"3":0.8191,"4":0.8183,"5":0.8035}},"flat":{"none":{"1":1,"2":1,"3":1,"4":1,"5":1},"player":{"1":1,"2":1.0966,"3":1.0622,"4":1.045,"5":1.0348},"team":{"1":1,"2":0.8068,"3":0.8756,"4":0.9099,"5":0.9304}},"rising":{"none":{"1":1,"2":1.0386,"3":1.0764,"4":1.1132,"5":1.1492},"player":{"1":1,"2":1.143,"3":1.1486,"4":1.1691,"5":1.1951},"team":{"1":1,"2":0.83,"3":0.9321,"4":1.0015,"5":1.0574}}},"thread":[],"waiting":null,"waitingCall":null,"waitsForFreeAgency":false};

function renderReal(patch) {
  const talks = Object.assign(JSON.parse(JSON.stringify(SERVER_BEFORE)), patch);
  const sandbox = {location: {search: ""}};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  const el = {innerHTML: "", querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, classList: {toggle() {}}};
  sandbox.document = {activeElement: null, querySelector: () => null};
  sandbox.requestAnimationFrame = (f) => f();
  sandbox.ContractTalks.mount(el, talks, {}, {real: true});
  return el.innerHTML;
}
const offerOf = (aav, years, extra = {}) => Object.assign({aav, years, promises: [], salary_path: "flat", option: "none"}, extra);

test("real mode: the server's before object renders (chart, reasons, no team dollars, no demo wording)", () => {
  const html = renderReal({});
  // Before talks: the three ways to begin; no range anywhere (OFFER-PROTO-1215: nothing hints at his private price).
  assert.match(html, /data-ct-open="wait"/);
  assert.match(html, /data-ct-open="ask"/);
  assert.match(html, /data-ct-first>/);
  assert.ok(!/data-ct-range|Starting role|30\+ minutes/.test(html));
  // Once the form is open, a length the rules forbid is disabled and says why.
  const open = renderReal({status: "open", headline: {text: "Your turn", tone: "accent"}, moves: ["offer", "final_offer", "step_away"]});
  assert.match(open, /data-ct-year="4" aria-checked="false" tabindex="-1" disabled title="The rules allow at most 3 seasons here"/);
});
test("real mode: waiting shows the answer date and no wait button", () => {
  const html = renderReal({status: "waiting", headline: {text: "Waiting for his answer", tone: "warn"}, waiting: {until: "Oct 22", untilDate: "2026-10-22"},
    lastOffer: offerOf(16.8, 3), moves: ["step_away"], thread: [{kind: "day", label: "Oct 20"}, {kind: "you", text: "Here is our offer.", offer: offerOf(16.8, 3)}]});
  assert.match(html, /Answer by Oct 22/);
  assert.match(html, /Waiting for his answer/);
  assert.ok(!/data-ct-act="nextDay"/.test(html), "no wait button in real mode");
  // Phase 2: the one main button stays in its place and rests while he decides.
  assert.match(html, /data-ct-act="send" data-ct-main disabled/);
});
test("real mode: a counter shows 'Good until' and the take button", () => {
  const html = renderReal({status: "open", headline: {text: "His counter is on the table", tone: "accent"}, lastOffer: offerOf(16.8, 3),
    counter: offerOf(18.5, 3, {until: "Oct 27", untilDate: "2026-10-27"}), moves: ["offer", "accept_counter", "final_offer", "step_away"],
    thread: [{kind: "day", label: "Oct 20"}, {kind: "you", text: "Here is our offer.", offer: offerOf(16.8, 3)}, {kind: "agent", text: "He would sign at $18.5M × 3.", offer: offerOf(18.5, 3), moodChange: {dir: "down", mood: 2}}]});
  assert.match(html, /Good until Oct 27/);
  assert.match(html, /data-ct-act="accept"/);
  assert.match(html, /\$0?\.?\d.*apart|apart/);
});
test("real mode: signed shows the banner and the deal", () => {
  const html = renderReal({status: "signed", headline: {text: "Signed", tone: "good"}, moves: [], lastOffer: offerOf(18.5, 3), ending: "happy",
    outcome: {kind: "happy", headline: "EXTENSION SIGNED", line: "$18.5M × 3", quote: "This is where I want to be.", morale: {player: 0.5, locker: 0}, fuse: false},
    deal: {rows: [{season: "28-29", salary: 18.5}], promises: []}});
  assert.match(html, /EXTENSION SIGNED/);
  assert.match(html, /ct-deal-row/);
  assert.ok(!/data-ct-tab=/.test(html));
});
test("real mode: over lists what would bring him back and a met row can reopen", () => {
  const html = renderReal({status: "over", ending: "over", headline: {text: "Talks are over", tone: "bad"}, moves: ["offer", "reopen"],
    comeBack: [{label: "A bigger role", now: "30 min since talks ended, wants 28", met: true, action: {label: "Reopen talks", call: "reopen", arg: null}},
      {label: "A clear overpay", now: "$25.0M or more", met: false, action: {label: "Make that offer", call: "offer", arg: {aav: 25, years: 3, promises: [], minutes: null}}}]});
  assert.match(html, /What would bring him back/);
  assert.match(html, /Reopen talks/);
});
test("real mode: over the limit names the rule and blocks opening", () => {
  const note = "The rules let an extension's first season pay at most $5.0M: 140% of the league's average salary.";
  const html = renderReal({maxAavByPath: {flat: {"1": 5, "2": 5, "3": 5}}, limitNote: note});
  assert.match(html, /He wants more than you can pay/);
  assert.match(html, /140% of the league&#39;s average salary/);
  // No way to open is offered (Ask and Wait are not drawn) and "Make the first offer" rests.
  assert.ok(!/data-ct-open=/.test(html));
  assert.match(html, /data-ct-first disabled/);
});
// UI note Dec 11 (Noah Penda, Oct 3 2027): his first season may pay at most $22.44M and the top of every range was above
// it, so the page said "You can't afford his number" and would not open, though he signs at $22.4M for two or three
// seasons (the engine's own answer). Only a length whose best legal offer is under the bottom of his range is out of reach.
const PENDA = {maxAavByPath: {flat: {"1": 22.44, "2": 22.44, "3": 22.44}, rising: {"1": 22.44, "2": 22.44, "3": 22.44}, declining: {"1": 22.44, "2": 22.44, "3": 22.44}},
  range: {low: 20.1, high: 22.9, years: 3}, brief: Object.assign(JSON.parse(JSON.stringify(SERVER_BEFORE.brief)), {byYears: [
    {years: 1, low: 22.6, high: 25.5, state: "open"}, {years: 2, low: 21.4, high: 24.2, state: "open"}, {years: 3, low: 20.1, high: 22.9, state: "open"},
    {years: 4, low: null, high: null, state: "no", reason: "Longer than the rules allow"}, {years: 5, low: null, high: null, state: "no", reason: "Longer than the rules allow"}]}),
  limitNote: "The rules let an extension's first season pay at most $22.4M: 140% of the league's average salary."};
test("real mode: a range that only reaches past the limit is still affordable (Noah Penda)", () => {
  const html = renderReal(PENDA);
  assert.ok(!/He wants more than you can pay|afford his number/.test(html), "he can be signed at the limit for two or three seasons");
  assert.match(html, /data-ct-open="ask">/);
});
// OFFER-PROTO-1215: no length is marked as past his range any more (the mark told you where his private range sat);
// every legal length takes an offer.
test("real mode: no length is marked against his range, and an offer can be sent at a legal length", () => {
  const html = renderReal(Object.assign({}, PENDA, {status: "open", headline: {text: "Your turn", tone: "accent"}, moves: ["offer", "final_offer", "step_away"], lastOffer: offerOf(21, 2)}));
  assert.ok(!/is-over/.test(html));
  assert.ok(!/data-ct-year="[123]"[^>]*disabled/.test(html), "one to three seasons are open");
  assert.ok(!/data-ct-act="send"[^>]*disabled/.test(html), "an offer can be sent");
});
test("real mode: terms go to the server in its own shape and the demo hooks are not called", () => {
  const sandbox = {location: {search: ""}};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  const ct = sandbox.ContractTalks;
  assert.deepEqual(JSON.parse(JSON.stringify(ct.termsPayload({aav: 18.5, years: 3, promises: ["Minutes", "Player option"], minutes: 28}))),
    {aav_millions: 18.5, years: 3, salary_path: "flat", option: "player", guaranteed: true, promises: {minutes: 28, no_trade: false}});
  assert.equal(ct.realFor({player_id: "x"}, {}), false, "no action helper, so no real mode");
  const markup = ct.pageMarkup({player_id: "p1", name: "P"}, {real: true});
  assert.match(markup, /data-ct-real/);
  assert.ok(!/data-ct-state/.test(markup), "real mode has no demo state");
});

// ---- Promises: the mark, the trade warning, the confirm line, the break message, and the gaps.
function freshModule() {
  const sandbox = {location: {search: ""}};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return sandbox;
}
test("promise mark: one small mark with a plain hover title, only for a promised player", () => {
  const sb = freshModule();
  sb.ContractTalks.setPromises({"player_nyk-josh-hart": {no_trade_until: "2027-06-30", minutes: 28}});
  const mark = sb.ContractTalks.promiseMark("player_nyk-josh-hart");
  assert.match(mark, /class="ct-promise-mark"/);
  assert.match(mark, /You promised not to trade him this season/);
  assert.match(mark, /You promised him 28 minutes a game/);
  assert.equal(sb.ContractTalks.promiseMark("someone-else"), "");
  assert.ok(!/<(img|svg)/.test(mark), "no drawn picture");
});
test("promise warning: the same sentence as the server, from local state, plus a level spacer on the other side", () => {
  const sb = freshModule();
  sb.ContractTalks.setPromises({p1: {no_trade_until: "2027-06-30", minutes: null}});
  const mine = sb.ContractTalks.promiseWarningMarkup([{kind: "player", id: "p1", name: "Josh Hart"}], []);
  assert.match(mine, /You promised Josh Hart you would not trade him this season\. Trading him breaks that promise\./);
  assert.ok(!/is-spacer/.test(mine));
  const other = sb.ContractTalks.promiseWarningMarkup([{kind: "player", id: "q9", name: "Other"}], [[{kind: "player", id: "p1", name: "Josh Hart"}]]);
  assert.match(other, /is-spacer/);
  assert.equal(sb.ContractTalks.promiseWarningMarkup([{kind: "player", id: "q9", name: "Other"}], []), "");
  const server = sb.ContractTalks.warningsMarkup([{player_id: "p1", name: "Josh Hart", text: "You promised Josh Hart you would not trade him this season. Trading him breaks that promise."}]);
  assert.match(server, /ct-promise-warning/);
  assert.equal(sb.ContractTalks.warningsMarkup([]), "");
});
test("promise confirm line and the message after a broken promise", async () => {
  const sb = freshModule();
  const line = sb.ContractTalks.breakLine([{player_id: "player_nyk-josh-hart", name: "Josh Hart"}]);
  assert.equal(line, `This breaks your promise to Josh Hart. The locker room and ${sb.ContractTalks.agencyFor("player_nyk-josh-hart").name} will take it badly.`);
  let said = "";
  sb.showToast = (m) => { said = m; };
  await sb.ContractTalks.afterTrade({promises_broken: [{player_id: "player_nyk-josh-hart", name: "Josh Hart", agency_name: "Banner Basketball"}]});
  assert.equal(said, "You broke your promise to Josh Hart. Banner Basketball has cut off talks with you.");
  said = "";
  await sb.ContractTalks.afterTrade({status: "applied"});
  assert.equal(said, "");
});
test("every open length over what the team can pay leaves no way to open and rests the main button; the legend hides without dots", () => {
  // Phase 2: the four opening buttons became one main button (Send offer, "Make it final" beside it) and Ask / Wait.
  const over = renderReal({maxAavByPath: {flat: {"1": 5, "2": 5, "3": 5}}});
  assert.ok(!/data-ct-open=/.test(over));
  assert.match(over, /data-ct-first disabled/);
  const fine = renderReal({});
  assert.match(fine, /data-ct-open="ask">/);
  assert.match(fine, /data-ct-first>/);
  assert.ok(!/ct-legend/.test(fine), "no comparable dots, no legend");
});
test("a Broken relationship reads in the bad tone", () => {
  const html = renderReal({relationship: "Broken"});
  assert.match(html, /o3-dot is-bad/);
  assert.match(html, />Broken</);
});

// ---- Cap and Analysis panels (real mode): drawn by the game's own extension functions from `panels`.
const PANELS = {candidate: {name: "Josh Hart", preferred_years: 3, safe_years: 3, start_season: "2028-29", cap_table: [], analysis: {}}, offer_rules: {max_years: 5}, deadline: "2026-10-20"};
function mountWithPanels(stubs) {
  const sandbox = {location: {search: ""}};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  const nodes = {};
  const wide = {hidden: true, innerHTML: "", querySelector: () => null};
  const el = {innerHTML: "", querySelectorAll: () => [], querySelector: (s) => (s === "[data-ct-wide]" ? wide : null), addEventListener() {}, classList: {toggle() {}}};
  sandbox.document = {activeElement: null, querySelector: () => null};
  sandbox.requestAnimationFrame = (f) => f();
  Object.assign(sandbox, stubs);
  const talks = JSON.parse(JSON.stringify(SERVER_BEFORE));
  const calls = [];
  sandbox.ContractTalks.mount(el, talks, {}, {real: true, panels: PANELS});
  return {el, wide, sandbox, calls};
}
test("an extension has no tabs and no wide panel: the payroll chart sits in Your move", () => {
  const {el} = mountWithPanels({});
  assert.ok(!/data-ct-tab=/.test(el.innerHTML), "no Offer, Cap or Analysis buttons");
  assert.ok(!/data-ct-wide/.test(el.innerHTML), "no wide holder for a cap or analysis page");
  assert.match(el.innerHTML, /data-ct-live-payroll/, "a holder for the four-year chart");
  assert.match(el.innerHTML, /data-ct-nosim/, "the page asks for the sim buttons to be put away");
  assert.ok(!/class="ct-pane" data-ct-pane="cap"/.test(el.innerHTML), "no sample cap table in real mode");
});
test("mounting with the game's cap and analysis functions present does not throw", () => {
  const seen = [];
  const {wide} = mountWithPanels({
    extensionOfferPreview: (cand, room, draft) => { seen.push(draft); return {seasons: [], years: draft.years, aav: draft.aav}; },
    extensionCapTableMarkup: () => "<table class=\"ext-cap-table\"></table>",
    extensionAnalysisPanel: () => "<section class=\"extension-analysis\"></section>",
    wireExtensionAnalysis: () => {},
  });
  assert.ok(wide.hidden, "hidden until a panel is chosen");
});
test("real mode never sends or reads the removed price fields", () => {
  const forbidden = ["flexibility", "ask_share", "security_premium_pct", "accept_line_millions", "accept_offer_millions"];
  const code = source.replace(/\/\*[\s\S]*?\*\//, "");
  for (const f of forbidden) assert.ok(!code.includes(f), `${f} must not appear`);
  assert.ok(!/extension_room/.test(code), "the talks tab does not call extension_room");
});

// ---- Free agents (re-signing and open market): real-shaped fixture from contract_talks_room (Luka Garza, June).
const FA_BEFORE = {"agency":{"accent":"#7cc0ff","id":"cornerstone","mono":"C","name":"Cornerstone Sports","style":"Security"},"also":[{"headshot":"https://a.espncdn.com/i/headshots/nba/players/full/4593841.png","name":"Baylor Scheierman"},{"headshot":"https://a.espncdn.com/i/headshots/nba/players/full/4397424.png","name":"Neemias Queta"}],"ask":null,"assistant":"I would start by asking him what he wants.","brief":{"ask":null,"byYears":[{"high":10.1,"low":8.6,"state":"open","years":1},{"high":9.7,"low":8.2,"state":"open","years":2},{"high":9.3,"low":7.8,"state":"open","years":3},{"high":9.3,"low":7.9,"state":"open","years":4},{"high":null,"low":null,"reason":"Longer than the rules allow","state":"no","years":5}],"comparables":[],"now":2.8,"suitors":[{"interest":1,"team":"NOP"},{"interest":1,"team":"GSW"},{"interest":1,"team":"LAL"}],"years":null},"calendar":[{"at":0,"label":"Jun 24","tone":"today"},{"at":83.3,"label":"Jun 29 window closes","tone":"due"},{"at":100,"label":"Jun 30 market opens","tone":"info"}],"capRows":[],"comeBack":[],"counter":null,"date":"2027-06-24","deadline":{"date":"2027-06-29","label":"Jun 29"},"deal":null,"ending":null,"headline":null,"hold":null,"id":"team_bos|player_bos-luka-garza","interested":[],"kind":"re_signing","kindLabel":"Re-signing","lastOffer":null,"leverage":0.44,"market":null,"maxAavByPath":{"declining":{"1":6.2,"2":14.3,"3":14.3,"4":14.3},"flat":{"1":6.2,"2":14.3,"3":14.3,"4":14.3},"rising":{"1":6.2,"2":14.3,"3":14.3,"4":14.3}},"minutes":{"coach":21.6,"max":36,"min":10,"now":16.6,"step":2},"mood":1,"moves":["open","offer","final_offer"],"notToday":null,"outcome":null,"payroll":null,"player":{"age":28,"headshot":"https://a.espncdn.com/i/headshots/nba/players/full/4277951.png","id":"player_bos-luka-garza","name":"Luka Garza","salary":2.8,"team":"BOS","years":0},"priorities":[{"key":"money","label":"Money","value":null},{"key":"role","label":"Role","value":null},{"key":"winning","label":"Winning","value":null},{"key":"security","label":"Security","value":null},{"key":"loyalty","label":"Loyalty","value":null},{"key":"market","label":"Market","value":null}],"promises":["No-trade this season","Player option","Minutes"],"range":{"high":9.3,"low":7.8,"years":3},"relationship":"New","replacement":{"headshot":"https://a.espncdn.com/i/headshots/nba/players/full/4351852.png","name":"Mitchell Robinson"},"rivals":[],"signedWith":null,"stage":"before:0:0","standingBid":null,"status":"before","termsFactors":{"declining":{"none":{"1":1,"2":0.9256,"3":0.8581,"4":0.7966,"5":0.7403},"player":{"1":1,"2":1.0112,"3":0.9066,"4":0.8273,"5":0.7609},"team":{"1":1,"2":0.7544,"3":0.761,"4":0.735,"5":0.6992}},"flat":{"none":{"1":1,"2":0.9628,"3":0.929,"4":0.8983,"5":0.8702},"player":{"1":1,"2":1.0558,"3":0.9868,"4":0.9387,"5":0.9004},"team":{"1":1,"2":0.7767,"3":0.8134,"4":0.8173,"5":0.8096}},"rising":{"none":{"1":1,"2":1,"3":1,"4":1,"5":1},"player":{"1":1,"2":1.1005,"3":1.067,"4":1.0502,"5":1.0399},"team":{"1":1,"2":0.7991,"3":0.8659,"4":0.8997,"5":0.9201}}},"thread":[],"waiting":null,"waitingCall":null,"waitsForFreeAgency":false};
function renderFA(patch, opts = {}) {
  const sandbox = {location: {search: ""}};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  const talks = Object.assign(JSON.parse(JSON.stringify(FA_BEFORE)), patch);
  const wide = {hidden: true, innerHTML: "", querySelector: () => null};
  const el = {innerHTML: "", querySelectorAll: () => [], querySelector: (q) => (q === "[data-ct-wide]" ? wide : null), addEventListener() {}, classList: {toggle() {}}};
  sandbox.document = {activeElement: null, querySelector: () => null};
  sandbox.requestAnimationFrame = (f) => f();
  sandbox.ContractTalks.mount(el, talks, {}, {real: true, panels: opts.panels === undefined ? {candidate: {id: "x"}, offer_rules: {}} : opts.panels, payment: {quote: {routes: [{route: "bird", short: "Bird rights", ok: true, reason: ""}, {route: "cap_room", short: "Cap room", ok: false, reason: "Not enough cap room."}]}}});
  return {html: el.innerHTML, sandbox};
}
// Phase 2: the kind line ("Re-signing · your window, to Jun 29") is gone (the header says "your rights to Jun 29");
// "Other teams" says when they may bid. Paid as is a row of the one form; Cap sheet and Other ways are two buttons.
test("re-signing: other teams wait for his window; Paid as is a row, Cap sheet and Other ways are buttons", () => {
  const {html: first} = renderFA({});
  assert.match(first, /data-ct-open="ask"/, "before talks Ask and Wait show");
  const {html} = renderFA({status: "open", headline: {text: "Your turn", tone: "accent"}, moves: ["offer", "final_offer", "step_away"]});
  assert.match(html, /Bid from|After your window/);
  for (const k of ["cap", "other"]) assert.match(html, new RegExp(`data-ct-tab="${k}"`));
  assert.ok(!/data-ct-tab="(analysis|paid|offer)"/.test(html));
  assert.match(html, /data-ct-route/);
  assert.match(html, /Not enough cap room/);
  assert.match(html, /data-ct-path="rising" aria-checked="true"/);
  assert.match(html, /data-ct-guarcheck/);
});
test("free agent: not today shows the dim rows and the status headline, and still lets him send an offer", () => {
  const byYears = [1, 2, 3, 4].map((y) => ({years: y, low: null, high: null, state: "not_today", reason: "Too early."})).concat([{years: 5, low: null, high: null, state: "no", reason: "Longer than the rules allow"}]);
  const {html} = renderFA({kind: "free_agent", kindLabel: "Free agent", status: "open", notToday: "It is too early.", brief: Object.assign({}, FA_BEFORE.brief, {byYears}), market: {day: 1, dayCount: 5, waveEnds: "Jul 4", waveEndsDate: "2027-07-04"}, moves: ["offer", "final_offer", "step_away", "leave_on_table"], lastOffer: {aav: 6.2, years: 1, promises: [], salary_path: "rising", option: "none"}});
  // OFFER-PROTO-1215: the headline says he won't choose today, with the reason under it (the per-length marks are gone).
  assert.match(html, /He won&#39;t choose today/);
  assert.match(html, /It is too early\./);
  assert.match(html, /Market day 1 of 5/);
  assert.match(html, /data-ct-act="leave"/);
  assert.ok(!/data-ct-act="send"[^>]*disabled/.test(html), "Send offer stays enabled");
});
test("free agent: a counter says today only, a standing bid dims the builder and offers Withdraw", () => {
  const counter = {aav: 9.1, years: 3, promises: [], salary_path: "rising", option: "none", until: "Jun 30", untilDate: "2027-06-30"};
  const c = renderFA({kind: "free_agent", kindLabel: "Free agent", status: "open", date: "2027-06-30", headline: {text: "His counter is on the table", tone: "accent"}, counter, moves: ["offer", "accept_counter", "final_offer", "step_away", "leave_on_table"]});
  assert.match(c.html, /Today only<\/span>/);
  const bid = {aav: 8.4, years: 3, promises: [], salary_path: "rising", option: "none", since: "Jun 30", sinceDate: "2027-06-30"};
  const b = renderFA({kind: "free_agent", kindLabel: "Free agent", status: "open", standingBid: bid, headline: {text: "Your offer is on the table", tone: "accent"}, moves: ["offer", "step_away", "withdraw"]});
  assert.match(b.html, /Your offer is on the table/);
  assert.match(b.html, /since Jun 30/);
  assert.match(b.html, /data-ct-act="withdraw"/);
  assert.match(b.html, /is-waiting/);
  assert.match(b.html, /data-ct-act="send" data-ct-main disabled/, "the main button rests while your offer stands");
});
test("free agent endings: signed elsewhere, tests the market, signed banner", () => {
  const gone = renderFA({kind: "free_agent", kindLabel: "Free agent", status: "over", ending: "signed_elsewhere", signedWith: {id: "team_mia", abbrev: "MIA", name: "Miami Heat"}, headline: {text: "He signed with Miami Heat", tone: "bad"}, moves: []});
  assert.match(gone.html, /ct-gone/);
  assert.match(gone.html, /Miami Heat/);
  assert.ok(!/What would bring him back/.test(gone.html));
  const tests = renderFA({status: "over", ending: "tests_market", moves: [], headline: {text: "He is testing the market", tone: "warn"}});
  assert.match(tests.html, /He will test the market/);
  assert.match(tests.html, /You keep his Bird rights and can bid when it opens\./);
  assert.ok(!/What would bring him back/.test(tests.html));
  const signed = renderFA({status: "signed", ending: "happy", moves: [], headline: {text: "Signed", tone: "good"}, outcome: {kind: "happy", headline: "RE-SIGNED", line: "$8.7M × 3", quote: "This is where I want to be.", morale: {player: 0.5, locker: 0}, fuse: false}, deal: {rows: [{season: "27-28", salary: 8.7}], promises: []}, lastOffer: {aav: 8.7, years: 3, promises: [], salary_path: "rising", option: "none"}});
  assert.match(signed.html, /RE-SIGNED/);
});
test("rivals show an interest level and never a salary or a score", () => {
  const rivals = [{team: "MIA", interest: 3}, {team: "CHI", interest: 1}];
  const {html} = renderFA({kind: "free_agent", kindLabel: "Free agent", rivals, brief: Object.assign({}, FA_BEFORE.brief, {suitors: []})});
  assert.match(html, /MIA/);
  assert.match(html, /Strong/);
  // A real offer far short of what he would take reads "Low", under "Other offers" (UI notes Dec 11: "Watching" read
  // as no offer at all). Phase 2: the meter shows the strongest offer and how many more; each one is in its hover.
  assert.match(html, /Other offers/);
  assert.match(html, /<b>MIA<\/b><span>Strong<\/span><span>\+1<\/span>/);
  assert.match(html, /title="MIA: Strong, CHI: Low"/);
  assert.ok(!/\$[0-9]+(\.[0-9])?M<\/(span|b)>\s*<\/span>\s*<\/span>\s*<\/span>.*MIA/.test(html));
  const sb = freshModule();
  const m = sb.ContractTalks.rivalMarkup("MIA", sb.ContractTalks.interestLevel(70, 60), () => "");
  assert.ok(!/\$|×|\d{2}/.test(m.replace(/<[^>]*>/g, "")), "no money or score in a rival");
  assert.equal(sb.ContractTalks.interestLevel(61, 60).word, "Strong");
  assert.equal(sb.ContractTalks.interestLevel(50, 60).word, "Some");
  assert.equal(sb.ContractTalks.interestLevel(20, 60).word, "Watching");
});
test("the signing page is the fallback when the room says use_signing_page; the page sends the free-agent terms", () => {
  assert.match(source, /use_signing_page/);
  assert.match(source, /swapToSigningPage/);
  const sb = freshModule();
  const payload = sb.ContractTalks.termsPayload({aav: 8, years: 3, promises: [], path: "declining", guaranteed: false, route: "cap_room"});
  assert.equal(payload.salary_path, "declining");
  assert.equal(payload.guaranteed, false);
  assert.equal(payload.route, "cap_room");
});

test('no agency logos: the agency is a plain text row, and the leverage meter carries no stray headshot (user, 2026-12-01)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/contract-talks.js'), 'utf8');
  assert.ok(!src.includes('ct-mono'), 'no monogram badge');
  assert.match(src, /<div class="ct-relrow ct-agencyrow"><span>Agency<\/span>/);
  assert.ok(!src.includes('ct-mine'), 'no unexplained headshot under the leverage meter');
});
