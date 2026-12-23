// PASS81-COACH-PLAN review 5: on keep-or-replace a name opens the card and only a confirmed Hire hires, once; the
// Coaching view is offered on the Healthy tab only and comes back by itself.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const gui = path.join(__dirname, "..", "src", "nba_gm_data", "gui");
const read = (name) => fs.readFileSync(path.join(gui, name), "utf8");

function retention({confirm = true, accepted = true} = {}) {
  const sent = [], asked = [], toasts = [], cards = [], listeners = {};
  const button = (key) => ({dataset: {retentionCandidate: "c1", retentionHire: "c1"}, addEventListener: (_, fn) => { listeners[key] = fn; }});
  const root = {
    querySelector: () => null,
    querySelectorAll: (selector) => selector === "[data-retention-candidate]" ? [button("name")]
      : selector === "[data-retention-hire]" ? [button("hire")] : [],
  };
  const candidate = {id: "c1", name: "Jake Davis", asking_salary_millions: 11.1, asking_years: 3};
  const scope = vm.createContext({
    state: {data: {staffRetention: {window: {slot: "head_coach"}, staff: {name: "Brian Keefe"}, market: {candidates: [candidate]}}}},
    savePayload: () => ({}), userTeam: () => "WAS", money: (value) => `$${value}M`, rowLabel: String,
    staffRoleLabel: () => "Head Coach", staffName: (staff) => staff.name, staffIdentity: (staff) => staff.id,
    coachPortraitAssignments: () => new Map(), coachProfileCardMarkup: (staff) => JSON.stringify(staff),
    openPlayerCardOnClipboard: async (card) => cards.push(card),
    askConfirm: async (message) => { asked.push(message); return confirm; },
    action: async (name) => {
      sent.push(name);
      if (name === "coach_card") return {staff: {...candidate, personality_traits: {star_workload: 70, rotation_depth: 40}, record: ["In close calls"]}};
      if (name === "negotiate_staff") return {negotiation: {id: "n1", accepted, decision: accepted ? "accept" : "reject_budget"}};
      return {status: "applied"};
    },
    showToast: (message) => toasts.push(message), refreshHome: async () => {},
  });
  const source = read("app-phase-actions.js");
  const from = (start, end) => source.slice(source.indexOf(start), source.indexOf(end));
  vm.runInContext(from("function wireDashboardPhaseWorkspace(", "async function fantasyDraftPick("), scope);
  vm.runInContext(from("async function retentionCandidateCard(", "const DASHBOARD_ROTATOR_MS"), scope);
  scope.wireDashboardPhaseWorkspace("staff_retention", root);
  const press = async (key) => { listeners[key](); await new Promise((done) => setImmediate(done)); };
  return {sent, asked, toasts, cards, listeners, press};
}
const hires = (sent) => sent.filter((name) => name === "hire_staff").length;

test("clicking a replacement's name opens his card and hires nobody", async () => {
  const room = retention();
  await room.press("name");
  assert.equal(room.cards.length, 1);
  // The card shows the habits behind his plan, and still what he asks for.
  const shown = JSON.parse(room.cards[0].body);
  assert.deepEqual(shown.personality_traits, {star_workload: 70, rotation_depth: 40});
  assert.deepEqual(shown.record, ["In close calls"]);
  assert.equal(shown.asking_salary_millions, 11.1);
  assert.deepEqual(room.sent, ["coach_card"]);
  assert.equal(room.asked.length, 0);
});

test("Hire asks who, the job, the terms and who goes; cancelling sends nothing", async () => {
  const room = retention({confirm: false});
  await room.press("hire");
  assert.equal(room.asked[0], "Hire Jake Davis as Head Coach at $11.1M a year for 3 years, replacing Brian Keefe?");
  assert.deepEqual(room.sent, []);
});

test("confirming hires once, even when Hire is clicked twice", async () => {
  const room = retention();
  room.listeners.hire();
  await room.press("hire");
  assert.equal(room.asked.length, 1);
  assert.equal(hires(room.sent), 1);
});

test("a refused offer says why and hires nobody", async () => {
  const room = retention({accepted: false});
  await room.press("hire");
  assert.equal(hires(room.sent), 0);
  assert.deepEqual(room.toasts, ["Jake Davis's salary is over your staff budget."]);
});

test("Coaching is offered on the Healthy tab only, and stays ticked for the way back", () => {
  const rows = [{id: "a", rotation_target_minutes: 30}];
  const state = {depthViews: ["minutes", "coaching"], currentSave: "s", rotationScope: "next",
    data: {dashboard: {coach_note: {}, next_game_plan: {game: {}}, team: "WAS"}}};
  const scope = vm.createContext({state, rosterRows: () => rows, escapeHtml: String, CoachDesk: {},
    userTeam: () => "WAS", teamLabel: String, isPlayerInjured: () => false, playerIsResting: () => false});
  const dashboard = read("app-dashboard-blocks.js");
  vm.runInContext(["rotationPlanMinutes", "rotationOffPlan", "playerShutDown"]
    .map((name) => dashboard.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}\\n`))[0]).join("\n"), scope);
  vm.runInContext(read("home-depth.js"), scope);
  const shown = () => [...scope.HomeDepth.current()];
  scope.HomeDepth.scope();                  // the day's opening tab is chosen once
  state.rotationScope = "next";
  assert.deepEqual(shown(), ["minutes"]);
  state.rotationScope = "healthy";
  assert.deepEqual(shown(), ["minutes", "coaching"]);
});

test("the coach card window is tall enough for the close-call lines under the habits", () => {
  const scope = vm.createContext({});
  const source = read("app-player-card.js");
  vm.runInContext(source.slice(source.indexOf("function coachCardHeight("), source.indexOf("function clipboardPlayerCardWindows(")), scope);
  const panel = (rows, lines) => ({querySelector: () => ({children: {length: rows}}), querySelectorAll: () => ({length: lines})});
  const card = (...panels) => ({querySelectorAll: () => panels});
  assert.equal(scope.coachCardHeight(card(panel(3, 0), panel(3, 0))), 282);
  assert.equal(scope.coachCardHeight(card(panel(3, 0), panel(5, 2))), 282 + 52 + 60);
});
