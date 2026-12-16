// PASS1-1213 (worker C2): Noah Penda's June talks on screen. His ask and range are first-season salaries of a rising deal;
// the user's flat $15.5M x 3 matched "$15.5M x 3" on screen, landed "Strong" there and was worth $14.4M to him, and
// he walked. The window now values an offer on its own terms, says what his ask is on them, labels each side's exact
// terms and dates, keeps taking his counter apart from a new offer, and sends what it showed so the server can refuse a
// move from an out-of-date window.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const gui = path.join(__dirname, "..", "src", "nba_gm_data", "gui");
const source = fs.readFileSync(path.join(gui, "contract-talks.js"), "utf8");

// The server's talks object on June 28 2029 (a copy of the user's career, his June 17 record rebuilt), after
// "What does he want?", $15.8M x 2 flat (he countered $17.0M x 2 flat) and $15.0M x 3 flat (below his range: final warning).
const PENDA = {"id":"team_was|player_orl-noah-penda","stage":"open:2:8","status":"open","date":"2029-06-28","player":{"id":"player_orl-noah-penda","name":"Noah Penda","headshot":"","age":24.0,"salary":2.7,"years":0,"team":"WAS"},"agency":{"id":"apex","name":"Apex Sports Group","style":"Top dollar","mono":"A","accent":"#ff8a5c"},"relationship":"Good","also":[],"range":{"low":14.2,"high":15.5,"years":3},"ask":{"aav":15.5,"years":3,"salary_path":"rising","option":"none","promises":[],"salaries":[15.5,16.7,18.0]},"counter":{"aav":17.0,"years":2,"promises":[],"salary_path":"flat","option":"none","guaranteed":true,"salaries":[17.0,17.0],"until":"Jun 29","untilDate":"2029-06-29","since":"Jun 28","sinceDate":"2029-06-28"},"lastOffer":{"aav":15.0,"years":3,"promises":[],"salary_path":"flat","option":"none","guaranteed":true,"salaries":[15.0,15.0,15.0],"lands":"below","final":false,"on":"Jun 28","onDate":"2029-06-28"},"lapsed":null,"securityPct":13.0,"minutes":{"now":25.6,"coach":6.6,"min":10,"max":36,"step":2},"priorities":[{"key":"money","label":"Money","value":0.65},{"key":"role","label":"Role","value":null},{"key":"winning","label":"Winning","value":null},{"key":"security","label":"Security","value":0.72},{"key":"loyalty","label":"Loyalty","value":null},{"key":"market","label":"Market","value":null}],"leverage":0.65,"leverageNotes":[["ATL would be a strong landing spot",1],["Age 24: teams want him long term",1]],"interested":["ATL","BKN","BOS"],"mood":3,"moodAt":77.0,"headline":{"text":"Final warning","tone":"bad"},"thread":[{"kind":"day","label":"Jun 17"},{"kind":"you","tag":"ask","text":"What does he want?"},{"kind":"agent","moodChange":{"dir":"down","mood":1},"tag":"asked","text":"Security comes first for him, then the money. He wants three years."},{"kind":"day","label":"Jun 28"},{"kind":"you","offer":{"aav":15.8,"option":"none","promises":[],"salary_path":"flat","years":2},"tag":"offer","text":"Here is our offer."},{"kind":"agent","moodChange":{"dir":"down","mood":2},"offer":{"aav":17.0,"option":"none","promises":[],"salary_path":"flat","years":2},"tag":"counter","text":"We can do $17.0M \u00d7 2."},{"kind":"you","text":"Our offer.","offer":{"aav":15.0,"years":3,"promises":[],"salary_path":"flat","option":"none"},"tag":"offer"},{"kind":"agent","text":"That's not close. Another offer like that and we're done.","tag":"lowball","moodChange":{"dir":"down","mood":3}}],"waiting":null,"waitingCall":null,"hold":null,"outcome":null,"promises":["No-trade this season","Player option","Minutes"],"capRows":[],"comeBack":[],"brief":{"years":3,"now":2.7,"ask":{"aav":15.5,"years":3},"byYears":[{"years":1,"low":16.0,"high":17.4,"state":"open"},{"years":2,"low":15.2,"high":16.4,"state":"open"},{"years":3,"low":14.2,"high":15.5,"state":"preferred"},{"years":4,"low":14.7,"high":16.0,"state":"open"},{"years":5,"low":15.1,"high":16.5,"state":"open"}],"suitors":[{"team":"ATL","interest":3},{"team":"BKN","interest":3},{"team":"BOS","interest":3}],"comparables":[]},"calendar":[{"label":"Jun 28","at":84.6,"tone":"today"},{"label":"Jun 29 window closes","at":92.3,"tone":"due"},{"label":"Jun 30 market opens","at":100.0,"tone":"info"}],"replacement":null,"deal":null,"payroll":null,"assistant":"Another low offer will end the talks.","deadline":{"date":"2029-06-29","label":"Jun 29"},"moves":["offer","accept_counter","final_offer","step_away"],"termsFactors":{"rising":{"none":{"1":1.0,"2":1.0,"3":1.0,"4":1.0,"5":1.0},"player":{"1":1.0,"2":1.1005,"3":1.067,"4":1.0502,"5":1.0399}},"flat":{"none":{"1":1.0,"2":0.9628,"3":0.929,"4":0.8983,"5":0.8702},"player":{"1":1.0,"2":1.0558,"3":0.9868,"4":0.9387,"5":0.9004}},"declining":{"none":{"1":1.0,"2":0.9256,"3":0.8581,"4":0.7966,"5":0.7403},"player":{"1":1.0,"2":1.0112,"3":0.9066,"4":0.8273,"5":0.7609}}},"defaultPath":"rising","maxDeal":false,"maxAavByPath":{"rising":{"1":50.0,"2":50.0,"3":50.0,"4":50.0,"5":50.0},"flat":{"1":50.0,"2":50.0,"3":50.0,"4":50.0,"5":50.0},"declining":{"1":50.0,"2":50.0,"3":50.0,"4":50.0,"5":50.0}},"limitNote":null,"waitsForFreeAgency":false,"ending":null,"kind":"re_signing","kindLabel":"Re-signing","rivals":[],"notToday":null,"standingBid":null,"market":null,"signedWith":null};

function load() {
  const sandbox = {location: {search: ""}, setTimeout: (f) => f(), clearTimeout() {}};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return sandbox;
}
const clone = (o) => JSON.parse(JSON.stringify(o));

// A page just big enough for mount(): it keeps the markup and the click listener.
function mountPenda(talks, handlers = {}) {
  const sb = load();
  const listeners = {};
  const el = {innerHTML: "", querySelectorAll: () => [], querySelector: () => null, addEventListener(type, fn) { listeners[type] = fn; }, contains: () => true, classList: {toggle() {}}};
  sb.document = {activeElement: null, querySelector: () => null};
  sb.requestAnimationFrame = (f) => f();
  const live = sb.ContractTalks.mount(el, talks, handlers, {real: true});
  // A click, then the moves it started settle (the page does not wait for them).
  const click = async (dataset) => { listeners.click({target: {closest: () => ({dataset, closest: () => null})}}); for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
  return {sb, el, live, click};
}

test("a flat $15.5M x 3 lands low against his rising $15.5M x 3 ask; the same salary rising lands strong", () => {
  const ct = load().ContractTalks;
  const t = clone(PENDA);
  assert.equal(ct.landing(t, {aav: 15.5, years: 3, path: "flat", promises: []}).key, "low");
  assert.equal(ct.landing(t, {aav: 15.5, years: 3, path: "rising", promises: []}).key, "strong");
  assert.equal(ct.landing(t, {aav: 16.7, years: 3, path: "flat", promises: []}).key, "strong", "his ask on a flat deal");
  assert.ok(Math.abs(ct.worthOf(t, {aav: 15.5, years: 3, salary_path: "flat"}) - 14.3995) < 1e-6);
});

test("the window says what his ask is on the terms being drafted, and nothing when they are his own", () => {
  const ct = load().ContractTalks;
  const t = clone(PENDA);
  assert.equal(ct.termsNote(t, {aav: 15.5, years: 3, path: "flat", promises: []}), "Flat: his ask is $16.7M a season ($15.5M on a rising deal).");
  assert.equal(ct.termsNote(t, {aav: 15.8, years: 2, path: "flat", promises: []}), "Flat: his 3-year ask is \$16.7M a season (\$15.5M on a rising deal).");
  assert.equal(ct.termsShort(t, {aav: 15.8, years: 2, path: "flat", promises: []}), "Flat, his 3-year ask is \$16.7M");
  assert.equal(ct.termsNote(t, {aav: 15.5, years: 3, path: "rising", promises: []}), "");
  assert.match(ct.termsNote(t, {aav: 15.5, years: 3, path: "rising", promises: [], guaranteed: false}), /non-guaranteed: his ask is \$17\.6M a season/);
});

test("each side shows its exact terms: his counter with its salaries and date, your last offer and how it landed", () => {
  const {el} = mountPenda(clone(PENDA));
  const html = el.innerHTML;
  // OFFER-PROTO-1215 layout (o3-*). "Landed below his range" is gone with the range (no verdict on an offer); his
  // answer is in his words and the gap.
  assert.match(html, /<span class="o3-who">His counter<\/span><b class="o3-fig">\$17\.0M × 2<\/b><span class="o3-terms">Flat: \$17\.0M a season<\/span>/);
  assert.match(html, /Good until Jun 29/);
  assert.match(html, /<span class="o3-who">Your last offer<\/span><b class="o3-fig">\$15\.0M × 3<\/b><span class="o3-terms">Flat: \$15\.0M a season<\/span>/);
  assert.ok(!/his range|Landed/.test(html));
  assert.ok(!/undefined|NaN/.test(html));
});

test("with no counter, his side is his ask with its rising salaries; the gap is what each is worth to him", () => {
  const t = clone(PENDA);
  t.counter = null; t.moves = ["offer", "final_offer", "step_away"];
  t.lastOffer = Object.assign(clone(PENDA.lastOffer), {aav: 15.5, salaries: [15.5, 15.5, 15.5], lands: "low"});
  const {el, sb} = mountPenda(t);
  assert.match(el.innerHTML, /<span class="o3-who">His ask<\/span><b class="o3-fig">\$15\.5M × 3<\/b><span class="o3-terms">Rising: \$15\.5M, \$16\.7M, \$18\.0M<\/span>/);
  assert.equal(sb.ContractTalks.tableOf(t).gap, "$1.1M apart", "a flat $15.5M is not his rising $15.5M");
  assert.ok(!/>Agreed</.test(el.innerHTML));
});

test("on a flat draft his rising ask's hover gives the flat salary worth the same to him", () => {
  const t = clone(PENDA);
  t.counter = null;
  const sb = load(), ct = sb.ContractTalks;
  // The draft starts from the last offer: $15.0M x 3 flat. Pass 6.1: the marks are on his row of the comparables plot,
  // drawn at each contract's average a season (his rising $15.5M, $16.7M, $18.0M averages $16.7M); the hover gives his
  // exact terms and, on the draft's terms, the flat salary worth the same to him.
  const ui = {draft: {aav: 15.0, years: 3, path: "flat", promises: [], guaranteed: true}, chosen: true, panel: "offer", payment: {}};
  const data = {position_group: "Forward", overall: 72, age: 24, start_season: "2029-30", comparables: [], close_count: 0, basis: []};
  const m = ct.plotModel(t, ui, data, 440, 214);
  const ask = m.marks.find((k) => k.k === "ask"), last = m.marks.find((k) => k.k === "last");
  assert.ok(ask && last, "his ask and your last offer are on his row");
  assert.equal(ct.markTip(t, ui, ask, m.ratio), "<b>His ask</b><span>$15.5M × 3 rising</span><span>$16.7M a season on average</span><em>On your draft&#39;s terms that is $16.7M a season.</em>");
  assert.equal(ct.markTip(t, ui, last, m.ratio), "<b>Your last</b><span>$15.0M × 3 flat</span>", "your own flat offer needs no conversion on a flat draft");
  assert.ok(ask.x > last.x + 10, "the ask sits clearly right of your $15.0M");
  const {el} = mountPenda(t);
  assert.ok(!/data-ct-lands|data-ct-end/.test(el.innerHTML), "no verdict word and no range ends");
});

test("taking his counter and sending a new offer are two named moves", () => {
  const {el} = mountPenda(clone(PENDA));
  // Pass 6.1: taking his counter is one button beside his figure, labelled the same in every kind of talks; the bar's
  // button sends a new offer, judged afresh.
  assert.match(el.innerHTML, /data-ct-act="accept" title="Signs now on exactly his terms">Accept his counter</);
  assert.match(el.innerHTML, /data-ct-act="send"[^>]*title="Judged afresh, not his counter"[^>]*>Send new offer</);
  const t = clone(PENDA);
  t.counter = null; t.moves = ["offer", "final_offer", "step_away"];
  assert.match(mountPenda(t).el.innerHTML, /data-ct-act="send"[^>]*>Send offer</);
  // A draft that is exactly his counter is not sent as a new offer: accept it instead.
  const sb = load();
  const move = sb.ContractTalks.mainMove(clone(PENDA), {draft: {aav: 17.0, years: 2, path: "flat", promises: [], guaranteed: true, minutes: 28}, stance: "offer", quote: null});
  assert.equal(move.off, true);
  assert.equal(move.same, true);
});

test("taking his counter sends the exact counter shown and the window's stage and day; an offer sends the stage too", async () => {
  const calls = [];
  const handlers = {acceptCounter: async (...a) => { calls.push(["accept", ...a]); return null; }, offer: async (...a) => { calls.push(["offer", ...a]); return null; }};
  const {click, sb} = mountPenda(clone(PENDA), handlers);
  await click({ctAct: "accept"});
  await click({ctAct: "send"});
  const [accept, offer] = calls;
  assert.equal(accept[1].aav, 17.0);
  assert.deepEqual(JSON.parse(JSON.stringify(accept[2])), {stage: "open:2:8", date: "2029-06-28"});
  assert.deepEqual(JSON.parse(JSON.stringify(sb.ContractTalks.counterPayload(accept[1]))),
    {aav_millions: 17, years: 2, salary_path: "flat", option: "none", guaranteed: true, promises: {minutes: null, no_trade: false}});
  assert.deepEqual(JSON.parse(JSON.stringify(offer[2])), {stage: "open:2:8", date: "2029-06-28"});
});

test("a stale answer draws the talks as they are now and says why, without signing anything", async () => {
  const now = clone(PENDA);
  now.counter = null; now.stage = "open:2:9"; now.moves = ["offer", "final_offer", "step_away"];
  now.lapsed = {aav: 17.0, years: 2, until: "Jun 29", untilDate: "2029-06-29"};
  now.thread = now.thread.concat([{kind: "agent", text: "Our offer of $17.0M × 2 has lapsed.", tag: "counter_lapsed"}]);
  const handlers = {acceptCounter: async () => ({response: true, status: "stale", reason: "His counter of $17.0M × 2 is no longer on the table. Make a new offer.", talks: now})};
  const {click, el, live, sb} = mountPenda(clone(PENDA), handlers);
  const toasts = [];
  sb.showToast = (message) => toasts.push(message);
  await click({ctAct: "accept"});
  assert.equal(live.talks.stage, "open:2:9");
  assert.deepEqual(toasts, ["His counter of \$17.0M × 2 is no longer on the table. Make a new offer."], "the reason is said even with no line to hold it");
  assert.match(el.innerHTML, /His counter of \$17\.0M × 2 ran out on Jun 29\./);
  assert.ok(!/data-ct-act="accept"/.test(el.innerHTML), "no counter left to take");
  assert.ok(!/RE-SIGNED|EXTENSION SIGNED/.test(el.innerHTML));
});

test("taking his counter pays it the way the window shows (How you pay), not the automatic route", () => {
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../src/nba_gm_data/gui/contract-talks.js"), "utf8");
  assert.match(src, /handlers\.acceptCounter, inst\.talks\?\.counter, seen, terms\(\)\.route \|\| null\)/);
  assert.ok(src.includes('acceptCounter: (counter, seen, route) => act("accept_counter", {...(counter ? {expect: counterPayload(counter)} : {}), ...(route ? {terms: {route}} : {})'));
});
