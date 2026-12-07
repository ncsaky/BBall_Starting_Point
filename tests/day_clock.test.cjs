// Real-time clock: time of day, the next event, and when the clock must hold (day-clock.js pure half).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const DC = require("../src/nba_gm_data/gui/day-clock.js");

const games = [
  {game_id: "a", tip_off: 19 * 60, played: false},
  {game_id: "b", tip_off: 19 * 60, played: false},
  {game_id: "c", tip_off: 22 * 60, played: false},
];
const day = {date: "2026-12-04", games};
const base = {enabled: true, save: "s.json", dayClock: day, phase: "regular_season", multiplayer: false, userPaused: false, heldByGame: false,
  hidden: false, tutorial: false, slideshow: false, welcome: false, talk: false, callActive: false, busy: false, simRunning: false};

test("times and dates read the way the page shows them", () => {
  assert.equal(DC.formatTime(8 * 60), "8:00 AM");
  assert.equal(DC.formatTime(19 * 60 + 42), "7:42 PM");
  assert.equal(DC.formatTime(12 * 60), "12:00 PM");
  assert.equal(DC.formatTime(24 * 60), "12:00 AM");
  assert.equal(DC.formatDay("2026-12-04"), "Fri, Dec 4");
});

test("a day runs 8 AM to midnight over the day length", () => {
  assert.equal(DC.minutesPerSecond(120), 8);
  assert.equal(DC.minutesPerSecond(60), 16);
  assert.equal(DC.minutesPerSecond(480), 2);
  const events = DC.upcomingEvents(day, "regular_season", -1);
  let minute = DC.DAY_START, seconds = 0, due = null;
  while (!due && seconds < 1000) { ({minute, due} = DC.step(minute, 1, 120, events)); seconds += 1; }
  assert.equal(due.type, "tipoff");
  assert.equal(minute, 19 * 60);
  assert.equal(seconds, Math.ceil((19 * 60 - 8 * 60) / 8));
});

test("events are each tip-off once, then midnight; played games and called tip-offs are skipped", () => {
  assert.deepEqual(DC.upcomingEvents(day, "regular_season", -1).map((e) => [e.type, e.at]), [["tipoff", 1140], ["tipoff", 1320], ["midnight", 1440]]);
  assert.deepEqual(DC.upcomingEvents(day, "regular_season", 1140).map((e) => e.at), [1320, 1440]);
  const played = {games: games.map((g) => ({...g, played: g.tip_off === 1140}))};
  assert.deepEqual(DC.upcomingEvents(played, "regular_season", -1).map((e) => e.at), [1320, 1440]);
  assert.deepEqual(DC.upcomingEvents({games: []}, "preseason", -1).map((e) => e.type), ["midnight"]);
});

test("the clock stops at an event and never runs past it in one step", () => {
  const events = DC.upcomingEvents(day, "regular_season", -1);
  const r = DC.step(1100, 30, 120, events);
  assert.equal(r.minute, 1140);
  assert.equal(r.due.through, 1140);
  const idle = DC.step(500, 1, 120, events);
  assert.equal(idle.due, null);
  assert.equal(idle.minute, 508);
  assert.equal(DC.step(1430, 10, 120, [{type: "midnight", at: 1440}]).due.type, "midnight");
});

test("the playoffs play one round at 8 PM and nothing else", () => {
  assert.deepEqual(DC.upcomingEvents(day, "playoffs", -1), [{type: "round", at: 1200}]);
  assert.deepEqual(DC.upcomingEvents(day, "play_in", -1), [{type: "round", at: 1200}]);
  assert.equal(DC.upcomingEvents(day, "playoffs", 1200)[0].type, "midnight");
});

test("a resumed time of day belongs to its own day only", () => {
  assert.equal(DC.startMinute({date: "2026-12-04", minute: 700}, "2026-12-04"), 700);
  assert.equal(DC.startMinute({date: "2026-12-03", minute: 700}, "2026-12-04"), 480);
  assert.equal(DC.startMinute(null, "2026-12-04"), 480);
});

test("only the regular season, play-in and playoffs run the clock: not before Start the season", () => {
  assert.equal(DC.holdReason({...base, phase: "preseason"}), "phase");
  for (const phase of ["regular_season", "play_in", "playoffs"]) assert.equal(DC.holdReason({...base, phase}), "");
  for (const phase of ["draft", "re_signing", "free_agency", "offseason", "cutdown", "fantasy_draft"]) assert.equal(DC.holdReason({...base, phase}), "phase");
});

test("it holds for talks, intros, a hidden page, multiplayer, a game stop, a pause and a running sim", () => {
  assert.equal(DC.holdReason(base), "");
  assert.equal(DC.holdReason({...base, enabled: false}), "off");
  assert.equal(DC.holdReason({...base, talk: true}), "talk");
  assert.equal(DC.holdReason({...base, decision: true}), "decision");
  assert.equal(DC.holdReason({...base, tutorial: true}), "intro");
  assert.equal(DC.holdReason({...base, slideshow: true}), "intro");
  assert.equal(DC.holdReason({...base, welcome: true}), "intro");
  assert.equal(DC.holdReason({...base, hidden: true}), "hidden");
  assert.equal(DC.holdReason({...base, multiplayer: true}), "multiplayer");
  assert.equal(DC.holdReason({...base, heldByGame: true}), "stop");
  assert.equal(DC.holdReason({...base, userPaused: true}), "paused");
  assert.equal(DC.holdReason({...base, simRunning: true}), "busy");
  assert.equal(DC.holdReason({...base, busy: true}), "busy");
  assert.equal(DC.holdReason({...base, callActive: true}), "busy");
  assert.equal(DC.holdReason({...base, save: ""}), "nosave");
});

test("other windows and pages do not hold it (only the listed facts do)", () => {
  assert.equal(DC.holdReason({...base, modalOpen: true, page: "league"}), "");
});

test("the hooks are in place: quiet advance, quiet action, settings rows, redraw mount", () => {
  const gui = path.join(__dirname, "..", "src", "nba_gm_data", "gui");
  const read = (f) => fs.readFileSync(path.join(gui, f), "utf8");
  assert.match(read("app-sim.js"), /opts\.quiet/);
  assert.match(read("app.js"), /options\.quiet/);
  assert.match(read("app-shell.js"), /DayClock\?\.mount/);
  assert.match(read("app-league-modals.js"), /DayClock\.settingsRows/);
  assert.match(read("app-modal.js"), /DayClock\?\.wireSettings/);
  assert.match(read("index.html"), /day-clock\.js\?v=/);
  assert.match(read("index.html"), /day-clock\.css\?v=/);
});
