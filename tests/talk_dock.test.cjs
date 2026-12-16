// TALK-ACTIONS-1203: while a contract talk (or a rookie option decision) is the open page, its moves stand in the
// bottom-right action area in place of the sim buttons, and the sim buttons come back when the page goes.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const gui = path.join(__dirname, "..", "src", "nba_gm_data", "gui");
const read = (name) => fs.readFileSync(path.join(gui, name), "utf8");
const dockSource = read("talk-dock.js");

// A very small stand-in for the page: a talk host with its own copies of the moves, and the action area (bar) with
// the sim buttons in it.
function world({bar = true, visible = true} = {}) {
  const classes = new Set();
  const source = (label, kind, extra = {}) => ({dataset: {dock: kind, dockHint: extra.hint || "", dockSub: extra.sub || ""}, textContent: label, disabled: Boolean(extra.disabled), isConnected: true, clicks: 0, click() { this.clicks += 1; }});
  const sources = [source("Make an offer", "more", {hint: "He may counter"}), source("Ask what he wants", "main", {hint: "Learn priorities. Uses a little patience", sub: "Learn priorities"}), source("Final offer", "more", {hint: "No counter"})];
  const host = {isConnected: true, offsetParent: visible ? {} : null, closest: () => null, classList: {add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c)}, querySelectorAll: (sel) => (sel === "[data-dock]" ? sources : [])};
  const original = [{name: "week"}, {name: "month"}, {name: "next game"}];
  const barEl = {isConnected: true, childNodes: [...original], replaceChildren(...n) { this.childNodes = n; n.forEach((x) => { x.parentNode = this; }); }, append(...n) { n.forEach((x) => { x.parentNode = this; }); this.childNodes.push(...n); }};
  original.forEach((x) => { x.parentNode = barEl; });
  const attrs = new Set();
  const doc = {
    activeElement: null,
    querySelectorAll: (sel) => (sel.includes("data-ct-host") ? [host] : []),
    querySelector: (sel) => (sel === ".pages-dock" && bar ? barEl : null),
    createElement: () => {
      const buttons = [];
      const el = {className: "", parentNode: null, listeners: {}, _html: "",
        set innerHTML(v) { this._html = v; buttons.length = 0; for (const m of v.matchAll(/<button[^>]*data-dock-i="(\d+)"([^>]*)>.*?<b>(.*?)<\/b>/g)) buttons.push({dataset: {dockI: m[1]}, disabled: / disabled/.test(m[2]), querySelector: () => ({textContent: m[3]}), focus() {}}); },
        get innerHTML() { return this._html; },
        addEventListener(type, fn) { this.listeners[type] = fn; }, contains: () => false,
        querySelectorAll: () => buttons, remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((x) => x !== this); this.parentNode = null; }};
      return el;
    },
    documentElement: {setAttribute: (k) => attrs.add(k), removeAttribute: (k) => attrs.delete(k)},
  };
  const sandbox = {document: doc};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(dockSource, sandbox);
  return {dock: sandbox.TalkDock, host, bar: barEl, original, sources, classes, attrs};
}

test("a talk takes the action area: quieter moves first, the main one last, the sim buttons set aside", () => {
  const w = world();
  w.dock.sync();
  assert.equal(w.bar.childNodes.length, 1, "only the talk's set stands in the bar");
  const ours = w.bar.childNodes[0];
  assert.match(ours.className, /card-board-phase-actions talk-dock/);
  const labels = [...ours.innerHTML.matchAll(/<b>(.*?)<\/b>/g)].map((m) => m[1]);
  assert.deepEqual(labels, ["Make an offer", "Final offer", "Ask what he wants"]);
  assert.match(ours.innerHTML, /class="ui-command talk-main is-primary"[^>]*>.*?Ask what he wants.*?<small>Learn priorities<\/small>/);
  assert.match(ours.innerHTML, /title="He may counter"/, "the consequence hint is the hover title");
  assert.ok(w.classes.has("is-docked"), "the page hides its own copies");
  assert.ok(w.dock.active);
});

test("pressing a button in the action area presses the page's own button", () => {
  const w = world();
  w.dock.sync();
  const ours = w.bar.childNodes[0];
  ours.listeners.click({target: {closest: () => ({dataset: {dockI: "2"}, disabled: false})}});
  assert.equal(w.sources[1].clicks, 1, "the main button is the last one in the bar");
  ours.listeners.click({target: {closest: () => ({dataset: {dockI: "0"}, disabled: false})}});
  assert.equal(w.sources[0].clicks, 1);
  assert.equal(w.sources[2].clicks, 0);
});

test("a disabled move stays disabled in the bar and follows the page", () => {
  const w = world();
  w.sources[1].disabled = true;
  w.dock.sync();
  assert.match(w.bar.childNodes[0].innerHTML, /talk-main[^>]*disabled/);
  const ours = w.bar.childNodes[0];
  w.sources[1].disabled = false;
  w.dock.sync();
  assert.equal(w.bar.childNodes[0], ours, "same buttons, no redraw");
});

test("leaving the page gives the sim buttons back, and the page shows its own buttons again", () => {
  const w = world();
  w.dock.sync();
  w.host.offsetParent = null;
  w.dock.sync();
  assert.deepEqual(w.bar.childNodes, w.original, "week, month and next game are back");
  assert.ok(!w.classes.has("is-docked"));
  assert.ok(!w.dock.active);
  assert.ok(!w.attrs.has("data-talk-dock"));
});

test("a page with no moves left (signed, over) leaves the sim buttons alone", () => {
  const w = world();
  w.sources.length = 0;
  w.dock.sync();
  assert.deepEqual(w.bar.childNodes, w.original);
  assert.ok(!w.classes.has("is-docked"));
});

test("with no action area nothing is taken over and the page keeps its buttons", () => {
  const w = world({bar: false});
  w.dock.sync();
  assert.ok(!w.classes.has("is-docked"));
  assert.ok(!w.dock.active);
});

test("a talk that is not on screen takes nothing", () => {
  const w = world({visible: false});
  w.dock.sync();
  assert.deepEqual(w.bar.childNodes, w.original);
  assert.ok(!w.classes.has("is-docked"));
});

// ---- The pages mark their moves, per stage.
const talksSource = read("contract-talks.js");
function realMarkup(patch) {
  const sandbox = {location: {search: ""}};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(talksSource, sandbox);
  const base = {agency: {accent: "#86e0a2", id: "banner", mono: "B", name: "Banner", style: "Winning first"}, also: [], ask: null, assistant: "Ask him.", brief: {ask: null, byYears: [{high: 20, low: 17, state: "open", years: 3}], comparables: [], now: 20.9, suitors: [], years: null}, calendar: [{at: 0, label: "Oct 20", tone: "today"}], capRows: [], comeBack: [], counter: null, date: "2026-10-20", deadline: null, deal: null, ending: null, headline: null, hold: null, id: "x", interested: [], lastOffer: null, leverage: 0.4, maxAavByPath: {flat: {"3": 31}, rising: {"3": 31}, declining: {"3": 31}}, minutes: {coach: 27, max: 36, min: 10, now: 27, step: 2}, mood: 1, moves: ["open", "offer", "final_offer"], outcome: null, payroll: null, player: {age: 25, headshot: "", id: "p", name: "Test Player", salary: 5.9, team: "MIL", years: 1}, priorities: [], promises: [], range: {high: 19, low: 15.7, years: 3}, relationship: "New", replacement: null, stage: "before:0:0", status: "before", termsFactors: {}, thread: [], waiting: null, waitingCall: null, waitsForFreeAgency: false};
  const talks = Object.assign(base, patch);
  const el = {innerHTML: "", querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, classList: {toggle() {}}};
  sandbox.document = {activeElement: null, querySelector: () => null};
  sandbox.requestAnimationFrame = (f) => f();
  sandbox.ContractTalks.mount(el, talks, {}, {real: true});
  return el.innerHTML;
}
// Phase 2 (pass 4): the talks' moves stand in their own pinned bar at the foot of the offer column (one main button,
// "Make it final" beside it, the quieter moves under More), not in the app's action area: the talks page marks no
// moves for the dock, so the sim buttons stay (an extension talk still hides them through data-ct-nosim).
const pinned = (html) => {
  const bar = html.slice(html.indexOf('data-ct-bar'));
  // The bar's main move is its data-ct-main button (a quieter chip while his counter stands: Pass 6.1).
  const main = bar.match(/<button[^>]*class="(?:ct-main cx-main|ui-command cx-chip o3-send)"[^>]*data-ct-act="([a-zA-Z]+)"[^>]*data-ct-main( disabled)?[^>]*>([^<]*)</);
  return {main: main ? `${main[1]}:${main[3]}${main[2] ? " (off)" : ""}` : null,
    more: [...bar.matchAll(/role="menuitem" class="cx-item" [^>]*>([^<]*)</g)].map((m) => m[1]),
    final: /data-ct-final/.test(bar), docked: /data-dock="/.test(html)};
};
const offerOf = (aav, years) => ({aav, years, promises: [], salary_path: "flat", option: "none"});

// OFFER-PROTO-1215 layout: before talks the pinned bar holds the three ways to begin, each with its cost: wait for his
// call, ask his price, or make the first offer (which opens the form). No More menu and no dock yet.
test("before talks: the bar offers wait, ask his price and make the first offer; no dock", () => {
  const html = realMarkup({});
  const bar = html.slice(html.indexOf("data-ct-bar"));
  assert.deepEqual([...bar.matchAll(/data-ct-(open="wait"|open="ask"|first)/g)].map((m) => m[1]), ['open="wait"', 'open="ask"', "first"]);
  assert.match(bar, /data-ct-open="ask"><span>Ask his price<\/span><em>Costs a little patience<\/em>/);
  assert.match(bar, /data-ct-first><span>Make the first offer<\/span>/);
  assert.deepEqual(pinned(html), {main: null, more: [], final: false, docked: false});
});
test("an open talk with his counter: Accept his counter is the primary move beside his figure; a new offer is the quieter one", () => {
  const html = realMarkup({status: "open", stage: "open:1", headline: {text: "His counter is on the table", tone: "accent"}, lastOffer: offerOf(16.8, 3), counter: Object.assign(offerOf(18.5, 3), {until: "Oct 27", untilDate: "2026-10-27"}), moves: ["offer", "accept_counter", "final_offer", "step_away"], thread: [{kind: "you", text: "Here.", offer: offerOf(16.8, 3)}]});
  const bar = pinned(html);
  // With his counter standing, sending is a new offer judged afresh, not his counter (PASS1-1213 C2), and it is a chip.
  assert.equal(bar.main, "send:Send new offer");
  assert.match(html, /class="ui-command cx-chip o3-send" data-ct-act="send" data-ct-main/);
  // Pass 6.1: one way to take his counter, the same label in every kind of talks, beside his counter's figure and terms.
  const sides = html.slice(html.indexOf('class="o3-sides"'), html.indexOf('class="o3-side is-him"'));
  assert.match(sides, /<button type="button" class="ct-main cx-main o3-accept" data-ct-act="accept" title="Signs now on exactly his terms">Accept his counter<\/button>/);
  assert.equal((html.match(/data-ct-act="accept"/g) || []).length, 1, "taking his counter is not repeated under More");
  assert.ok(!bar.more.some((x) => /^Take his|Accept/.test(x)));
  assert.doesNotMatch(html, /data-ct-useterms|Use his terms/);
  assert.ok(bar.final, "Make it final beside the main button");
  assert.ok(bar.more.includes("Step away"));
  assert.ok(bar.more.length <= 4);
  assert.match(html, /data-ct-aav/, "the salary box stays in the page");
  assert.match(html, /data-o3-compare/, "the comparables are in the same view as the offer");
  assert.doesNotMatch(html, /data-ct-panel="compare"/, "no separate comparables tab");
  // While an offer of yours waits for his answer there is nothing to accept.
  const waiting = realMarkup({status: "waiting", stage: "waiting", waiting: {until: "Oct 22", untilDate: "2026-10-22"}, lastOffer: offerOf(16.8, 3), counter: Object.assign(offerOf(18.5, 3), {until: "Oct 27"}), moves: ["step_away"], thread: [{kind: "you", text: "Here.", offer: offerOf(16.8, 3)}]});
  assert.doesNotMatch(waiting, /data-ct-act="accept"/);
});
test("waiting: the main move rests and only step away is left; on hold: reopen; signed and over: none", () => {
  const waiting = realMarkup({status: "waiting", stage: "waiting", waiting: {until: "Oct 22", untilDate: "2026-10-22"}, lastOffer: offerOf(16.8, 3), moves: ["step_away"], thread: [{kind: "you", text: "Here.", offer: offerOf(16.8, 3)}]});
  assert.deepEqual(pinned(waiting), {main: "send:Send offer (off)", more: ["Step away"], final: false, docked: false});
  const hold = realMarkup({status: "on-hold", stage: "on-hold", hold: {until: "Jan 15", untilDate: "2027-01-15"}, moves: ["reopen"], thread: [{kind: "you", text: "Later.", offer: offerOf(16.8, 3)}]});
  assert.equal(pinned(hold).main, "reopen:Reopen talks");
  // One plain line and the comparables (read-only), no form (Pass 6.1 keeps the comparables in view).
  assert.match(hold, /o3-panel--offer" data-ct-scroll><p class="o3-plain">He has stepped back from talks for now\.<\/p><div class="o3-compare" data-o3-compare>/, "one plain line above the comparables, no form");
  assert.doesNotMatch(hold, /data-ct-form|data-ct-aav/);
  // The stored reason is a key: it is said in words, never printed as is.
  const away = realMarkup({status: "on-hold", stage: "on-hold", hold: {until: "Sep 2", untilDate: "2034-09-02", reason: "stepped_away"}, moves: ["reopen"]});
  assert.match(away, /<p class="o3-plain">You stepped away\. You can reopen talks any day\.<\/p>/);
  const tired = realMarkup({status: "on-hold", stage: "on-hold", hold: {until: "Jan 15", untilDate: "2027-01-15", reason: "patience"}, moves: ["reopen"]});
  assert.match(tired, /<p class="o3-plain">He has stepped back from talks until Jan 15\.<\/p>/);
  assert.ok(!/stepped_away|>patience</.test(away + tired));
  const over = realMarkup({status: "over", ending: "over", moves: [], comeBack: []});
  assert.equal(pinned(over).main, null);
  const signed = realMarkup({status: "signed", moves: [], lastOffer: offerOf(18.5, 3), ending: "happy", outcome: {kind: "happy", headline: "EXTENSION SIGNED", line: "x", quote: "y", morale: {player: 0, locker: 0}, fuse: false}, deal: {rows: [{season: "28-29", salary: 18.5}], promises: []}});
  assert.equal(pinned(signed).main, null);
});

test("the offer form keeps Enter: the salary box sends through the same send button", () => {
  assert.match(talksSource, /ev\.key !== "Enter"[^;]*data-ct-aav[\s\S]*?\[data-ct-act="send"\][\s\S]*?send\.click\(\)/);
});

test("the rookie option page marks Keep him as the main move, Decline and Compare beside it", () => {
  const src = read("option-page.js");
  assert.match(src, /data-op-act="keep" \$\{dock\("main"/);
  assert.match(src, /data-op-act="decline" \$\{dock\("more"/);
  assert.match(src, /data-compare-open="\$\{esc\(item\.player_id\)\}" \$\{dock\("more"/);
});

test("wiring: the script is loaded after the pages it serves, the pages' own copies hide, the sound skips the hidden copy", () => {
  const html = read("index.html");
  assert.ok(html.indexOf("/talk-dock.js") > html.indexOf("/contract-talks.js"));
  assert.ok(html.indexOf("/talk-dock.js") > html.indexOf("/option-page.js"));
  const css = read("contract-talks.css");
  assert.match(css, /#app#app#app :is\(\.is-docked, \.is-docked\.ct\) :is\(\[data-dock\], \.ct-open, \.ct-secondary\) \{ display: none !important; \}/);
  assert.match(css, /\.talk-dock > button\.talk-main/);
  assert.match(read("sound.js"), /closest\("\.is-docked"\) && button\.dataset\.dock != null\) return;/);
  assert.ok(!/window\./.test(dockSource.replace(/\/\*[\s\S]*?\*\//, "")), "bare-vm safe: globalThis, not window");
});

test("an extension talk marks the page so the sim buttons are hidden, and the mark goes with the page", () => {
  const w = world();
  w.host.querySelector = (sel) => (sel === "[data-ct-nosim]" ? {} : null);
  w.dock.sync();
  assert.ok(w.attrs.has("data-talk-nosim"), "marked while the extension talk is open");
  w.host.offsetParent = null;
  w.dock.sync();
  assert.ok(!w.attrs.has("data-talk-nosim"), "the buttons come back when the page goes");
  const free = world();
  free.dock.sync();
  assert.ok(!free.attrs.has("data-talk-nosim"), "a talk without the mark (a free agent) keeps the sim buttons");
});
