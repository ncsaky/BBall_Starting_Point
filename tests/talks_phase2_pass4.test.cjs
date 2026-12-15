// Pass 4, phase 2 (negotiation design): the page a free agent opens is decided before it is drawn; the verdict beside
// the main button is a word with no number in it, on the talks and on the signing page; the depth chart marks talks.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const gui = path.join(__dirname, "..", "src", "nba_gm_data", "gui");
const read = (name) => fs.readFileSync(path.join(gui, name), "utf8");

function talks() {
  const sandbox = {location: {search: ""}};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read("contract-talks.js"), sandbox);
  sandbox.action = async () => ({});
  return sandbox;
}

test("a free agent's page is chosen before it is drawn: talks, or the signing page straight away", () => {
  const ct = talks().ContractTalks;
  const detail = {player_id: "p"};
  const open = {phase: "free_agency", state: {status: "active"}, user_talk_ids: []};
  const fa = (extra = {}) => ({id: "p", ask_millions: 31.3, legal: {min_millions: 5.5}, ...extra});
  const route = (player, room = open) => ct.realFor(detail, {signing: {player, room}});
  assert.equal(route(fa()), true, "an open-market free agent: talks");
  // OFFER-PROTO-1215: a player who asks for about his minimum keeps the talks layout; it draws the fixed-price page
  // (fixedPage) with the same one-press signing the signing page had.
  assert.equal(route(fa({ask_millions: 5.6, legal: {min_millions: 5.521}})), true, "he asks for about his minimum: the fixed-price page in the talks layout");
  assert.match(read("contract-talks.js"), /function fixedPage\(/);
  assert.equal(route(fa({ask_millions: 5.6, legal: {min_millions: 5.521}}), {...open, user_talk_ids: ["p"]}), true, "unless talks are already under way");
  assert.equal(route(fa({offer_sheet: {min_years: 2}})), false, "another team's restricted free agent: an offer sheet");
  assert.equal(route(fa({restricted: {yours: true}})), false, "your own restricted free agent: his signing page");
  assert.equal(route(fa(), {phase: "free_agency", state: {status: "completed"}}), false, "the market days are over");
  assert.equal(route(fa(), {phase: "regular_season", state: {}}), false, "a late signing");
  assert.match(read("contract-talks.js"), /use_signing_page/, "anything these facts cannot see still swaps when the server says so");
});

test("the talks verdict is a word: no dollar figure, digit or percentage, whatever the draft", () => {
  const sb = talks();
  const ct = sb.ContractTalks;
  const ctx = ct.context({player_id: "p", name: "Josh Hart", age: 31, headshot_url: "", team: {abbrev: "NYK"}, salary_seasons: [{season: "2026-27", salary_millions: 20.9}]});
  for (const state of ct.states) {
    const t = JSON.parse(JSON.stringify(ct.sample(state, ctx)));
    if (t.status === "signed") continue;
    for (const aav of [1, 8, 15, 19.9, 22, 24.7, 30, 60]) for (const years of [1, 2, 3, 4, 5]) {
      for (const path of ["rising", "flat", "declining"]) {
        const v = ct.verdictOf(t, {draft: {aav, years, path, promises: [], guaranteed: true}, stance: "offer"});
        assert.ok(v && v.label, `${state}: a verdict`);
        assert.doesNotMatch(v.label, /[\d$%]/, `${state} ${aav} x ${years} ${path}: "${v.label}"`);
      }
    }
  }
});

test("the signing page's verdict is a word too: below what signs him it says so, without the number", () => {
  const src = read("app-free-agency.js");
  const start = src.indexOf("function freeAgencyVerdictWord(");
  const end = src.indexOf("\n}\n", src.indexOf("function freeAgencyVerdictMarkup(")) + 3;
  assert.ok(start > 0 && end > start);
  const sandbox = {escapeHtml: (v) => String(v), escapeAttr: (v) => String(v)};
  vm.createContext(sandbox);
  vm.runInContext(src.slice(start, end).replace(/^function (\w+)/gm, "globalThis.$1 = function $1"), sandbox);
  const preview = (verdict, extra = {}) => ({verdict, aav: 5.0, years: 2, floor: 6.9, ask: 5.6, accepts: false, canSubmit: true, ...extra});
  const word = (p) => sandbox.freeAgencyVerdictWord(p);
  assert.equal(word(preview({tone: "no", headline: "Below his ask", detail: "He wants more from you on these terms."})), "Below his ask");
  assert.equal(word(preview({tone: "no", headline: "Holding out"}, {aav: 5.8})), "Holding out", "at his ask, early in the market");
  assert.equal(word(preview({tone: "no", headline: "Another bid leads"}, {aav: 5.8})), "Another bid leads");
  assert.equal(word(preview({tone: "yes", headline: "He signs"}, {aav: 7.0, accepts: true})), "He signs");
  for (const p of [preview({tone: "no", headline: "Below his ask", detail: "He wants more from you on these terms."}),
    preview({tone: "yes", headline: "He signs", detail: "He signs on these terms."}, {aav: 7.0, accepts: true})]) {
    const shown = sandbox.freeAgencyVerdictMarkup(p).replace(/title="[^"]*"/g, "").replace(/<[^>]+>/g, "");
    assert.doesNotMatch(shown, /[\d$%]/, shown);
  }
});

test("an offer at his ask that falls short says why, in the engine's terms, with no figure (pass 4, phase 3)", () => {
  const src = read("app-free-agency.js");
  const start = src.indexOf("function freeAgencyShortfall(");
  const end = src.indexOf("\n}\n", start) + 3;
  assert.ok(start > 0 && end > start);
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(src.slice(start, end).replace(/^function (\w+)/gm, "globalThis.$1 = function $1"), sandbox);
  const player = (mode, rival = null) => ({ask_millions: 5.6, offer_rule: {mode, best_rival: rival}});
  const room = {state: {day: 1, day_count: 5}};
  const cases = [
    [sandbox.freeAgencyShortfall(player("market"), room, 5.6, {verdict: "below_todays_bar"}, true, ""), "Holding out", /holds out for his best offer/],
    [sandbox.freeAgencyShortfall(player("market"), {state: {day: 5, day_count: 5}}, 5.6, {verdict: "below_todays_bar"}, true, ""), "Holding out", /last market day/],
    [sandbox.freeAgencyShortfall(player("market", {team_abbrev: "CHI", aav_millions: 6.0}), room, 5.6, {verdict: "prefers_rival_bid"}, true, ""), "Another bid leads", /CHI's bid interests him more/],
    [sandbox.freeAgencyShortfall({ask_millions: 5.6, offer_rule: {mode: "market", bar: 80, best_rival: {team_abbrev: "CHI", interest: 82}}}, room, 5.6, null, true, ""), "Another bid leads", /CHI's bid/],
    [sandbox.freeAgencyShortfall({ask_millions: 5.6, offer_rule: {mode: "market", bar: 80, best_rival: {team_abbrev: "CHI", interest: 78}}}, room, 5.6, null, true, ""), "Holding out", /holds out/],
    [sandbox.freeAgencyShortfall(player("market"), room, 5.0, {verdict: "below_todays_bar"}, true, ""), "Below his ask", /wants more from you/],
    [sandbox.freeAgencyShortfall(player("re_signing"), room, 5.6, {verdict: "below_todays_bar"}, true, ""), "Not enough", /At his ask he still wants more/],
  ];
  for (const [v, headline, detail] of cases) {
    assert.equal(v.headline, headline);
    assert.match(v.detail, detail);
    assert.doesNotMatch(v.detail, /\$|%|\d\.\d/, `no figure: ${v.detail}`);
  }
});

test("the depth chart's contract line marks talks: a dot while under way, a small word when he won't talk now", () => {
  const src = read("home-depth.js");
  assert.match(src, /talks\?\.state === "talks" \? `<i class="depth-talks-dot" aria-hidden="true"><\/i>`/);
  assert.match(src, /talks\?\.state === "closed" \? `<small class="depth-talks-word">\$\{esc\(talks\.word \|\| ""\)\}<\/small>`/);
  assert.match(src, /const talks = extend && mine\(\) \? row\.talks : null;/, "only on your own eligible players' extension mark");
  const css = read("contract-talks.css");
  assert.match(css, /\.depth-deal > \.depth-talks-dot \{/);
  assert.match(css, /\.depth-deal > \.depth-talks-word \{[^}]*color: var\(--gm-warn\)/);
});

test("before talks the card shows his market ask; the signing page uses the talks controls (pass 4, phase 3)", () => {
  const py = fs.readFileSync(path.join(__dirname, "..", "src", "nba_gm_data", "contract_talks.py"), "utf8");
  assert.match(py, /"marketAsk": \(\{"aav": round\(float\(facts\["ask"\]\), 1\)/, "free agents' talks carry the free-agent table's ask");
  const ct = read("contract-talks.js");
  assert.match(ct, /const him = t\.counter \|\| \(t\.status === "signed" \? t\.lastOffer : t\.ask \|\| t\.marketAsk \|\| null\);/);
  assert.match(ct, /"Market ask"/);
  const fa = read("app-free-agency.js");
  for (const kind of ["path", "option", "guarantee"]) assert.match(fa, new RegExp(`data-fa-proxy="${kind}"`), kind);
  assert.match(fa, /<div class="cx-proxies" hidden>/, "the radio buttons the wiring listens to stay, hidden");
  assert.match(fa, /function wireFreeAgencyProxies\(/);
  assert.doesNotMatch(fa, /<span class="cx-label">Terms<\/span>/, "no pill rows for the terms");
  assert.match(fa, /ContractTalks\?\.infoMark\?\.\(\[\[null, about\]\], "fa-pay-info"\)/, "how he is paid is an i, not a clipped line");
});

test("talks and direct signings pass sideways gestures through to the player strip, even over tall payroll", () => {
  const {columnWheel} = talks().ContractTalks;
  const root = {};
  const column = {parentElement: root, matches: () => true, scrollHeight: 610, clientHeight: 400, scrollTop: 75};
  const target = {parentElement: column, matches: () => false};
  function wheel(dx, dy, ctrlKey = false) {
    let stopped = false, cancelled = false;
    const handled = columnWheel({target, deltaX: dx, deltaY: dy, ctrlKey,
      stopPropagation() { stopped = true; }, preventDefault() { cancelled = true; }}, root);
    return [handled, stopped, cancelled, column.scrollTop];
  }
  for (const dx of [110, -110]) assert.deepEqual(wheel(dx, 3), [false, false, false, 75]);
  assert.deepEqual(wheel(0, 12, true), [false, false, false, 75]);
  assert.deepEqual(wheel(2, 25), [true, true, true, 100]);
  column.scrollHeight = column.clientHeight;
  column.scrollTop = 0;
  assert.deepEqual(wheel(0, 60), [false, false, false, 0]);
  assert.match(read("contract-talks.css"), /\.ct2 \.ct-payroll \{[^}]*height: 380px !important;[^}]*flex: none;/);
  assert.doesNotMatch(read("contract-talks.css"), /\.cx-payrow \.ct-payroll \{[^}]*max-height: 210px/);
});
