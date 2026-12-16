// PASS61-TALKS: the contract talks' one view. The salary is set on the comparables plot (or typed) before any offer,
// asking his price again after his counter ran out is a move of its own with its patience cost on the button, his
// counter is taken with the one "Accept his counter" button, and the plot's names never print over one another.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const gui = path.join(__dirname, "..", "src", "nba_gm_data", "gui");
const source = fs.readFileSync(path.join(gui, "contract-talks.js"), "utf8");
// Noah Penda's June 2029 talks: a real server object, shared with talks_exact_terms.test.cjs (his counter of $17.0M x 2
// stands, your last offer was $15.0M x 3 flat, his ask $15.5M x 3 rising).
const PENDA = JSON.parse(/^const PENDA = (\{.*\});$/m.exec(fs.readFileSync(path.join(__dirname, "talks_exact_terms.test.cjs"), "utf8"))[1]);
const clone = (o) => JSON.parse(JSON.stringify(o));
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

function load() {
  const sandbox = {location: {search: ""}, setTimeout: (f) => f(), clearTimeout() {}};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return sandbox;
}
// A page just big enough for mount(): the markup, every listener, and the bar (the entry's buttons give way to the
// offer's bar in place once a salary is set).
function mount(talks, handlers = {}) {
  const sb = load();
  const listeners = {};
  const bar = {outerHTML: "", querySelector: () => null};
  const el = {innerHTML: "", querySelectorAll: () => [], querySelector: (sel) => (sel === "[data-ct-bar]" ? bar : null),
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); }, contains: () => true, classList: {toggle() {}}};
  sb.document = {activeElement: null, querySelector: () => null};
  sb.requestAnimationFrame = (f) => f();
  const live = sb.ContractTalks.mount(el, talks, handlers, {real: true, id: talks.player?.id});
  const fire = (type, ev) => (listeners[type] || []).forEach((fn) => fn(ev));
  const type = (value) => fire("input", {target: {matches: (s) => s === "[data-ct-aav]", value: String(value)}});
  const click = async (dataset) => { fire("click", {target: {closest: (s) => (s === "svg.o3-plot" || s === "[data-o3-pt]" ? null : {dataset, closest: () => null})}}); await settle(); };
  return {sb, el, bar, live, type, click};
}
// His counter of $17.0M x 2 ran out on Jun 29, with the agent's notice the last thing said; talks stay open.
function lapsed({ask = true, sides = true} = {}) {
  const t = clone(PENDA);
  t.counter = null; t.stage = "open:2:9";
  t.moves = ["offer", ...(ask ? ["ask"] : []), "final_offer", "step_away"];
  t.lapsed = {aav: 17.0, years: 2, until: "Jun 29", untilDate: "2029-06-29"};
  t.thread = t.thread.concat([{kind: "agent", text: "Our offer of $17.0M × 2 has lapsed.", tag: "counter_lapsed"}]);
  if (!sides) { t.lastOffer = null; t.ask = null; }
  return t;
}

test("before any offer, a salary typed (or set on the plot) leaves the opening buttons for the offer's own bar", () => {
  const t = clone(PENDA);
  Object.assign(t, {status: "before", stage: "before:0:0", counter: null, lastOffer: null, ask: null, lapsed: null, thread: [], moves: ["open"]});
  const {el, bar, type} = mount(t);
  assert.match(el.innerHTML, /Make the first offer/);
  assert.match(el.innerHTML, /data-ct-open="ask"/, "Ask his price is one of the opening buttons");
  assert.match(el.innerHTML, /data-o3-compare/, "the comparables stand in the offer, before any offer");
  assert.ok(!/value="\d/.test(/<input id="ctAav"[^>]*>/.exec(el.innerHTML)[0]), "the salary box starts empty: no figure is suggested");
  type(16.2);
  assert.match(bar.outerHTML, /data-ct-act="send"[^>]*>Send offer</, "the offer's bar replaces the opening buttons");
  assert.match(bar.outerHTML, /role="menuitem" class="cx-item" data-ct-open="ask" data-ct-cost title="Costs a little patience">Ask his price</);
  assert.match(bar.outerHTML, /data-ct-open="wait">Wait for his call</);
});

test("after his counter ran out: the line says when, with Ask his price again beside it and in More", () => {
  const {el} = mount(lapsed());
  const html = el.innerHTML;
  assert.match(html, /<p class="o3-sub o3-lapsed"><span>His counter of \$17\.0M × 2 ran out on Jun 29\.<\/span><button[^>]*data-ct-act="ask" data-ct-cost title="Costs a little patience"[^>]*>Ask his price again<\/button><\/p>/);
  assert.match(html, /role="menuitem" class="cx-item" data-ct-act="ask" data-ct-cost title="Costs a little patience">Ask his price again</);
  // Only when the server allows the move.
  const no = mount(lapsed({ask: false})).el.innerHTML;
  assert.match(no, /His counter of \$17\.0M × 2 ran out on Jun 29\./);
  assert.ok(!/data-ct-act="ask"/.test(no), "no ask button when the server does not offer the move");
  // His own call's figure that ran out before any offer of yours: nothing else on the table, the line still stands.
  const bare = mount(lapsed({sides: false})).el.innerHTML;
  assert.ok(!/class="o3-sides"/.test(bare));
  assert.match(bare, /ran out on Jun 29\.<\/span><button[^>]*data-ct-act="ask"/);
});

test("asking again sends what the page showed and keeps the draft being written", async () => {
  const calls = [];
  const next = lapsed();
  Object.assign(next, {stage: "open:2:10", lapsed: null, ask: {aav: 16.9, years: 2, salary_path: "flat", option: "none", promises: [], salaries: [16.9, 16.9]}});
  next.moves = ["offer", "ask", "final_offer", "step_away"];
  const {live, el, type, click} = mount(lapsed(), {ask: async (seen) => { calls.push(seen); return next; }});
  type(16.2);
  await click({ctAct: "ask"});
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{stage: "open:2:9", date: "2029-06-28"}]);
  assert.equal(live.talks.stage, "open:2:10");
  assert.match(el.innerHTML, /<span class="o3-who">His ask<\/span><b class="o3-fig">\$16\.9M × 2<\/b>/);
  assert.match(/<input id="ctAav"[^>]*>/.exec(el.innerHTML)[0], /value="16\.2"/, "the salary typed before asking is still there");
});

test("his counter is taken with one button beside his figure; your new offer is a quieter button", () => {
  const {el} = mount(clone(PENDA));
  const html = el.innerHTML;
  assert.equal((html.match(/data-ct-act="accept"/g) || []).length, 1, "one way to take it");
  assert.match(html, /<div class="o3-gap">[^]*<button[^>]*class="ct-main cx-main o3-accept"[^>]*data-ct-act="accept"[^>]*>Accept his counter<\/button><\/div><div class="o3-side is-him"><span class="o3-who">His counter<\/span><b class="o3-fig">\$17\.0M × 2<\/b>/);
  assert.match(html, /class="ui-command cx-chip o3-send" data-ct-act="send"/);
  assert.ok(!/Use his terms|Take his/.test(html));
});

test("the market's words stand under the market ask only, never under your own offer", () => {
  const t = clone(PENDA);
  Object.assign(t, {kind: "free_agent", counter: null, ask: null, marketAsk: {aav: 11.9, years: 2, salary_path: "rising", option: "none", promises: [], salaries: [11.9, 12.5]}});
  t.moves = ["offer", "ask", "final_offer", "step_away"];
  const html = mount(t).el.innerHTML;
  assert.match(html, /<span class="o3-who">Your last offer<\/span><b class="o3-fig">\$15\.0M × 3<\/b><span class="o3-terms">Flat: \$15\.0M a season<\/span>/);
  assert.equal((html.match(/What teams bid against, league-wide/g) || []).length, 1);
});

test("names on his row never print over one another: a crowded mark goes unlabelled, your last offer under your draft too", () => {
  const ct = load().ContractTalks;
  const data = {position_group: "Forward", overall: 72, age: 24, start_season: "2029-30", close_count: 3, basis: [],
    comparables: [5, 9, 14, 16, 22, 30, 48].map((v, i) => ({name: `P${i}`, annual_salary: v, overall: 70 + i, close: i < 3, minutes: 20, years_left: 2, age: 25, signed_season: 2028}))};
  const crowd = clone(PENDA);
  // His counter, his ask and your last offer all within a hair of one another, his last salary near them, a narrow plot.
  crowd.player.salary = 14.6;
  crowd.counter = Object.assign(clone(PENDA.counter), {aav: 15.4, years: 3, salary_path: "flat", salaries: [15.4, 15.4, 15.4]});
  const ui = {draft: {aav: 15.0, years: 3, path: "flat", promises: [], guaranteed: true}, chosen: true, panel: "offer", payment: {}};
  for (const width of [280, 360, 440]) {
    const m = ct.plotModel(crowd, ui, data, width, 110);
    const labs = [m.nameLab, m.draft?.label, ...m.marks.map((k) => k.label)].filter(Boolean);
    for (let i = 0; i < labs.length; i++) for (let j = i + 1; j < labs.length; j++) {
      const a = labs[i], b = labs[j];
      if (a.lane === b.lane) assert.ok(a.left + a.w <= b.left || b.left + b.w <= a.left, `width ${width}: labels ${i} and ${j} overlap`);
    }
    const last = m.marks.find((k) => k.k === "last");
    assert.equal(last.label, null, "your last offer sits under your draft: the draft's label stands for both");
    assert.ok(m.marks.find((k) => k.k === "counter").label, "his counter is always named");
    // The largest-legal line is named in the strip above the deals, clear of every lane on his row.
    if (m.ceilLab) assert.ok(m.ceilLab.y < m.T && m.rowY - 22 - 9 > m.ceilLab.y + 3);
  }
});
