/* day-clock.js: the real-time clock (REAL-TIME-CLOCK, user 2026-12-03). The page shows the running day's date and time
   and a pause/play button. A day runs 8:00 AM to midnight over game_settings.day_seconds real seconds. When the time
   passes a tip-off in home.day_clock the games due are played (advance_save {days:1, tipoff_through}); at midnight the
   day is finished (advance_save {days:1}) and the next morning starts. The calls are quiet (advance(..., {quiet:true}) in
   app-sim.js): they never switch the page into simulation mode, change the page or close a window.

   The top half of this file is pure (time of day, next event, whether to hold) so tests/day_clock.test.cjs runs it bare. */
(function () {
  "use strict";
  const DAY_START = 8 * 60;
  const DAY_END = 24 * 60;
  const PLAYOFF_TIP = 20 * 60;
  // The preseason (a new career before "Start the season") shows only the date: nothing runs until the user starts it.
  const GAME_PHASES = ["regular_season", "play_in", "playoffs"];
  const POSTSEASON = ["play_in", "playoffs"];
  const DAY_CHOICES = [[60, "1"], [120, "2"], [240, "4"], [480, "8"]];

  // ---- Pure.
  function formatTime(minute) {
    const whole = Math.max(0, Math.min(DAY_END, Math.floor(Number(minute) || 0)));
    const h = Math.floor(whole / 60) % 24, m = whole % 60;
    return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  }
  function formatDay(date) {
    const d = new Date(`${String(date || "").slice(0, 10)}T12:00:00Z`);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric", timeZone: "UTC"});
  }
  const runsClock = (phase) => GAME_PHASES.includes(String(phase || ""));
  const isPostseason = (phase) => POSTSEASON.includes(String(phase || ""));
  const minutesPerSecond = (daySeconds) => (DAY_END - DAY_START) / Math.max(10, Number(daySeconds) || 120);

  // The events still ahead today, in order. `fired` is the latest tip-off already called for (a game that did not play
  // is not asked for again, so a failing call cannot loop). In the postseason one round plays at 8:00 PM and that call
  // ends the day; otherwise each distinct tip-off, then midnight.
  function upcomingEvents(dayClock, phase, fired) {
    const done = Number.isFinite(fired) ? fired : -1;
    if (isPostseason(phase)) return PLAYOFF_TIP > done ? [{type: "round", at: PLAYOFF_TIP}] : [{type: "midnight", at: DAY_END}];
    const tips = [...new Set((dayClock?.games || []).filter((g) => !g.played && g.tip_off > done).map((g) => g.tip_off))].sort((a, b) => a - b);
    return [...tips.map((at) => ({type: "tipoff", at, through: at})), {type: "midnight", at: DAY_END}];
  }

  // Move the clock forward. It stops at the first event it reaches and reports it as `due`.
  function step(minute, dtSeconds, daySeconds, events) {
    const target = Math.min(DAY_END, (Number(minute) || DAY_START) + Math.max(0, dtSeconds) * minutesPerSecond(daySeconds));
    const next = events[0];
    if (next && target >= next.at) return {minute: Math.max(minute, next.at), due: next};
    return {minute: target, due: null};
  }

  // Why the clock should stand still right now ("" means run). `c` is a plain object of facts about the page.
  function holdReason(c) {
    if (!c.enabled) return "off";
    if (!c.save || !c.dayClock) return "nosave";
    if (c.multiplayer) return "multiplayer";
    if (!runsClock(c.phase)) return "phase";
    if (c.userPaused) return "paused";
    if (c.heldByGame) return "stop";
    if (c.hidden) return "hidden";
    if (c.tutorial || c.slideshow || c.welcome) return "intro";
    if (c.talk) return "talk";
    if (c.decision) return "decision";   // the same list that takes over the main sim button
    if (c.callActive || c.busy || c.simRunning) return "busy";
    return "";
  }

  // The time of day to start from: the saved one for the same day, otherwise the morning.
  function startMinute(saved, date) {
    if (saved && saved.date === date && Number.isFinite(saved.minute)) return Math.max(DAY_START, Math.min(DAY_END, saved.minute));
    return DAY_START;
  }

  const pure = {DAY_START, DAY_END, PLAYOFF_TIP, DAY_CHOICES, formatTime, formatDay, runsClock, isPostseason, minutesPerSecond, upcomingEvents, step, holdReason, startMinute};
  if (typeof module !== "undefined" && module.exports) module.exports = pure;
  if (typeof document === "undefined") return;

  // ---- In the page.
  const KEY = "nbaGmDayClock";
  const TALK_MODALS = new Set(["tradeRoom", "tradeOffers", "contractExtension", "extension", "playerTalk", "signing", "freeAgent", "accepted", "declined"]);
  const TALK_HOSTS = "[data-ct-host], [data-op-host], .tt-thread, .tt-moves, .trade-room, .trade-workspace";
  const dc = {minute: DAY_START, date: "", save: "", fired: -1, lastTs: 0, call: null, userPaused: false, held: "", heldDate: "",
              pendingRender: false, results: {}, timer: null, el: null, shown: "", sim: null};
  const S = () => (typeof state !== "undefined" ? state : null);
  const settings = () => S()?.home?.game_settings || {};
  // In the postseason the running day is the next one with games (the save's date doesn't move one day at a time there).
  const clockData = () => {
    const home = S()?.home, data = home?.day_clock;
    if (!data) return null;
    return isPostseason(home.save?.phase) && home.save.next_event_date ? {...data, date: home.save.next_event_date, games: []} : data;
  };
  // After the Finals nothing is left to play: the clock shows only the date, as in the offseason.
  const clockPhase = () => { const s = S()?.home?.save; return isPostseason(s?.phase) && s.playoff_status === "completed" ? "season_over" : s?.phase; };
  const isOn = () => Boolean(settings().real_time_clock);

  const readStore = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
  const writeStore = () => {
    try {
      const all = readStore();
      all[dc.save] = {date: dc.date, minute: Math.round(dc.minute * 10) / 10, paused: dc.userPaused, results: dc.results};
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch { /* the time of day is a convenience */ }
  };

  function talkOpen() {
    const st = S();
    if (st?.modal && TALK_MODALS.has(st.modal.kind)) return true;
    if (st?.tradeCandidate && document.querySelector(".trade-room, .trade-workspace")) return true;
    for (const host of document.querySelectorAll(TALK_HOSTS)) {
      if (host.isConnected && host.offsetParent !== null && !host.closest("[inert], [hidden]")) return true;
    }
    return false;
  }

  function facts() {
    const st = S();
    return {
      enabled: isOn(), save: st?.currentSave, dayClock: clockData(), multiplayer: Boolean(st?.multiplayer?.session), phase: clockPhase(),
      userPaused: dc.userPaused, heldByGame: Boolean(dc.held), hidden: document.hidden,
      tutorial: Boolean(st?.tutorial), slideshow: Boolean(globalThis.SeasonSlideshow?.isOpen?.() || globalThis.LotteryEvent?.isOpen?.() || st?.slideshowOpening),
      welcome: Boolean(document.querySelector("#welcome:not([hidden]), .welcome-open")),
      talk: talkOpen(), decision: Boolean(globalThis.GameProgress?.blockingKey?.()), callActive: Boolean(dc.call),
      busy: Boolean(st?.busy || st?.hydrating || st?.draftPlaybackRunning || st?.lotteryRevealRunning),
      simRunning: Boolean(st?.simulationRunning),
    };
  }

  // A new day (the date moved): start the morning. Also loads what was saved for this save.
  function syncDay() {
    const st = S(), data = clockData();
    if (!st?.currentSave || !data) return;
    const date = String(data.date || "").slice(0, 10);
    const post = isPostseason(st.home.save?.phase);
    // The last day of the season and the first play-in day can carry the same date: that is a new day too.
    if (dc.save === st.currentSave && dc.date === date && post && !dc.post) dc.date = "";
    dc.post = post;
    if (dc.save !== st.currentSave) {
      const saved = readStore()[st.currentSave] || null;
      Object.assign(dc, {save: st.currentSave, date: "", fired: -1, held: "", userPaused: Boolean(saved?.paused), results: saved?.results || {}, pendingRender: false});
      dc.saved = saved;
    }
    if (dc.date !== date) {
      dc.minute = startMinute(dc.saved, date);
      dc.saved = null;
      dc.date = date;
      dc.fired = -1;
      dc.held = "";
      // Tip-offs already behind a resumed time of day are called for at once; what was played stays played.
      writeStore();
    }
  }

  // ---- The element: date, time and a pause/play button, then tonight's game.
  function userGame() {
    const data = clockData(), team = S()?.home?.save?.user_team;
    const id = team?.id || team;
    return (data?.games || []).find((g) => g.home_team_id === id || g.away_team_id === id) || null;
  }
  const abbrev = (id) => (S()?.teams || []).find((t) => t.id === id || t.team_id === id)?.abbrev || String(id || "").replace("team_", "").toUpperCase();
  function gameMarkup(game = userGame(), result = game && dc.results[game.game_id]) {
    if (!game) return "";
    const user = S()?.home?.save?.user_team?.id || S()?.home?.save?.user_team;
    const home = game.home_team_id === user, other = abbrev(home ? game.away_team_id : game.home_team_id);
    const logo = typeof globalThis.teamLogoSrc === "function" ? globalThis.teamLogoSrc(other) : "";
    const tail = result ? `<b class="${result.won ? "is-win" : "is-loss"}">${result.won ? "W" : "L"} ${result.text}</b>` : `<b>${formatTime(game.tip_off)}</b>`;
    return `<span class="dc-game">${logo ? `<img src="${logo}" alt="" />` : ""}<span>${home ? "vs" : "at"} ${other}</span>${tail}</span>`;
  }
  const playIcon = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.8 10 6 3 10.2Z" fill="currentColor"/></svg>`;
  const pauseIcon = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.8 1.8h2.4v8.4H2.8ZM6.8 1.8h2.4v8.4H6.8Z" fill="currentColor"/></svg>`;

  function ensureEl() {
    const host = document.querySelector(".pages-sheet");
    if (!dc.el) {
      dc.el = document.createElement("div");
      dc.el.className = "day-clock";
      dc.el.setAttribute("role", "timer");
      // Built once and then only updated: a rebuilt button would lose its hover and swallow a click between repaints.
      dc.el.innerHTML = `<span class="dc-day"></span><span class="dc-time"></span><button type="button" class="dc-toggle" data-dc-toggle></button><span class="dc-game-slot"></span><i class="dc-bar"><u></u></i>`;
      dc.el.addEventListener("click", (event) => { if (event.target.closest("[data-dc-toggle]")) toggle(); });
    }
    if (host) {
      if (dc.el.parentNode !== host || host.firstElementChild !== dc.el) host.prepend(dc.el);
      dc.el.classList.remove("is-floating");
    } else if (dc.el.parentNode !== document.body) {
      document.body.append(dc.el);
      dc.el.classList.add("is-floating");
    }
    return dc.el;
  }

  // A sim (app-sim.js) drives the same row: the date rolls forward and your latest score takes the game's place.
  // The day bar stands where it was until the sim ends; the time of day and the button step out.
  const reducedMotion = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  function roll(node) {
    if (!reducedMotion()) node.animate?.([{opacity: 0, transform: "translateY(7px)"}, {opacity: 1, transform: "none"}], {duration: 220, easing: "ease-out"});
  }
  function simStart() {
    const save = S()?.home?.save;
    if (!save) return;
    const game = userGame();
    // From the day the clock was showing: the save's own date is the last finished day, and the date must not step back.
    dc.sim = {date: String(clockData()?.date || save.current_date || "").slice(0, 10), game: game ? gameMarkup(game) : ""};
    dc.shown = "";
    paint();
  }
  function simDay(event) {
    if (!dc.sim || !event?.date) return;
    const day = String(event.date).slice(0, 10);
    if (day > dc.sim.date) dc.sim.date = day;
    const game = event.game, user = S()?.home?.save?.user_team?.id || S()?.home?.save?.user_team;
    if (game && [game.home_team_id, game.away_team_id].includes(user)) {
      noteGame(event);
      dc.sim.game = gameMarkup(game, dc.results[game.game_id]);
    }
    paint();
  }
  function simEnd() {
    if (!dc.sim) return;
    dc.sim = null;
    dc.shown = "";
    dc.game = null;
    paint();
  }
  function paintSim() {
    const date = formatDay(dc.sim.date);
    const key = ["sim", date, dc.sim.game].join("|");
    if (key === dc.shown && dc.el?.isConnected) return;
    dc.shown = key;
    const el = ensureEl();
    el.dataset.state = "sim";
    const day = el.querySelector(".dc-day"), slot = el.querySelector(".dc-game-slot");
    if (day.textContent !== date) { day.textContent = date; roll(day); }
    if (dc.game !== dc.sim.game) {
      dc.game = dc.sim.game;
      slot.innerHTML = dc.sim.game;
      if (slot.firstElementChild) roll(slot.firstElementChild);
    }
  }

  // The day the page is on, for the schedule's "Today": the running day while the clock is on (the save's own date is
  // the last finished day).
  function today() {
    const saved = String(S()?.home?.save?.current_date || "").slice(0, 10);
    if (!isOn() || !runsClock(clockPhase()) || ["deadline", "options"].includes(dc.held)) return saved;
    return String(clockData()?.date || saved).slice(0, 10);
  }

  function paint() {
    const st = S();
    if (!st?.currentSave || !isOn() || !clockData() || document.body.dataset.view === "startup") { dc.el?.remove(); dc.el = null; dc.shown = ""; return; }
    if (dc.sim) return paintSim();
    const running = runsClock(clockPhase());
    const reason = holdReason(facts());
    // Stopped for a deadline, the day being decided is still the deadline's own.
    const lastMinute = running && ["deadline", "options"].includes(dc.held);
    const date = formatDay(lastMinute ? st.home.save.current_date : clockData().date);
    const minute = lastMinute ? DAY_END - 1 : dc.minute;
    const state = running ? (reason === "" || reason === "busy" ? "running" : reason === "paused" || reason === "stop" ? "paused" : "held") : "static";
    const key = [date, running ? formatTime(minute) : "", state, running && !lastMinute ? gameMarkup() : "", reason].join("|");
    if (key === dc.shown && dc.el?.isConnected) return;
    dc.shown = key;
    const el = ensureEl();
    el.dataset.state = state;
    const label = state === "paused" ? "Play" : state === "held" ? "Paused" : "Pause";
    const part = (selector) => el.querySelector(selector);
    const write = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    write(part(".dc-day"), date);
    const time = part(".dc-time"), button = part(".dc-toggle"), slot = part(".dc-game-slot"), bar = part(".dc-bar");
    time.hidden = button.hidden = bar.hidden = !running;
    write(time, running ? formatTime(minute) : "");
    if (button.title !== label) {
      button.title = label;
      button.setAttribute("aria-label", label === "Paused" ? "The clock is paused for now" : `${label} the clock`);
    }
    button.toggleAttribute("data-auto", state === "held");
    const icon = state === "running" ? "pause" : "play";
    if (button.dataset.icon !== icon) { button.dataset.icon = icon; button.innerHTML = icon === "pause" ? pauseIcon : playIcon; }
    const game = running && !lastMinute ? gameMarkup() : "";
    if (dc.game !== game || (game && !slot.firstElementChild)) { dc.game = game; slot.innerHTML = game; }
    paintBar();
  }
  // The bar glides between ticks; going back to the morning it jumps.
  function paintBar() {
    const fill = dc.el?.querySelector(".dc-bar u");
    if (!fill) return;
    const running = runsClock(clockPhase());
    const minute = running && ["deadline", "options"].includes(dc.held) ? DAY_END - 1 : dc.minute;
    const width = Math.max(0, Math.min(100, ((minute - DAY_START) / (DAY_END - DAY_START)) * 100));
    fill.style.transition = width < parseFloat(fill.style.width || "0") ? "none" : "";
    fill.style.width = `${width.toFixed(2)}%`;
  }

  function toggle() {
    if (["talk", "intro", "hidden", "decision"].includes(holdReason(facts()))) return;   // these end by themselves
    // Play on deadline day says the same as "Sim past the deadline": without it the game stops again at midnight.
    if (dc.held === "deadline") globalThis.acknowledgeTradeDeadline?.(globalThis.tradeDeadlineDate());
    if (dc.held || dc.userPaused) { dc.held = ""; dc.userPaused = false; } else dc.userPaused = true;
    dc.lastTs = performance.now();
    writeStore();
    paint();
  }

  // ---- Calls.
  async function fire(due) {
    const payload = due.type === "round" ? {next_event: true, postseason_sim: "game"} : due.type === "tipoff" ? {days: 1, tipoff_through: due.through} : {days: 1};
    const dateBefore = dc.date, firedBefore = dc.fired;
    const mark = () => { const s = S()?.home?.save || {}; return [s.current_date, s.next_event_date, s.phase, s.playoff_round, s.playoff_status].join("|"); };
    const before = mark();
    if (due.type === "tipoff") dc.fired = Math.max(dc.fired, due.through);
    if (due.type === "round") dc.fired = PLAYOFF_TIP;
    dc.call = (async () => {
      let outcome;
      try { outcome = await globalThis.advance(payload, {quiet: true}); } catch { outcome = {held: "error"}; }
      syncDay();   // first: a new day clears the old hold, and this call's own hold belongs to the day it ended on
      // The lottery window holds the clock while it is open (facts); a round it got in the way of is asked for again.
      if (outcome?.held === "lottery") { if (dc.date === dateBefore) dc.fired = -1; }
      else if (outcome?.held === "busy") dc.fired = firedBefore;   // the page was loading: ask again in a moment
      else if (outcome?.held) { dc.held = outcome.held; dc.heldDate = dc.date; }
      else if (due.type !== "tipoff" && mark() === before) { dc.held = "stop"; dc.heldDate = dc.date; }
      writeStore();
    })();
    try { await dc.call; } finally { dc.call = null; dc.lastTs = performance.now(); paint(); }
  }

  function tick() {
    const st = S();
    const now = performance.now();
    const dt = Math.min(1, Math.max(0, (now - (dc.lastTs || now)) / 1000));
    dc.lastTs = now;
    if (!st?.currentSave || !st.home) return paint();
    syncDay();
    if (dc.held) {
      const dateMoved = dc.heldDate && dc.heldDate !== dc.date;
      const deadline = dc.held === "deadline" && globalThis.hasAcknowledgedTradeDeadline?.(globalThis.tradeDeadlineDate());
      const cleared = deadline || typeof globalThis.requiredClipboardDecision === "function" && dc.held === "decision" && !globalThis.requiredClipboardDecision();
      if (dateMoved || cleared) dc.held = "";
    }
    if (dc.pendingRender && safeToRedraw()) redraw();
    // The title is decided while a window is open: the celebration waits for it to close (it shows once).
    if (isOn() && clockPhase() === "season_over" && safeToRedraw() && !globalThis.SeasonSlideshow?.isOpen?.()) globalThis.maybeCelebrateChampion?.();
    const reason = holdReason(facts());
    if (reason === "") {
      const result = step(dc.minute, dt, settings().day_seconds, upcomingEvents(clockData(), st.home?.save?.phase, dc.fired));
      dc.minute = result.minute;
      if (result.due) { paint(); fire(result.due); return; }
      if (Math.floor(dc.minute) % 5 === 0) writeStore();
    } else if (reason === "busy" && dc.call && !st.simulationRunning) {
      // The time keeps moving while the clock's own games play, but not past the next event: that waits for the call.
      dc.minute = step(dc.minute, dt, settings().day_seconds, upcomingEvents(clockData(), st.home?.save?.phase, dc.fired)).minute;
    }
    paint();
  }

  // ---- Quiet refresh: new numbers on screen without a redraw that would cost the user their place.
  // A press in progress (button down, not yet up, or just let go) is never redrawn away: the click would be lost.
  let pointerDown = false, lastPress = 0;
  document.addEventListener("pointerdown", () => { pointerDown = true; lastPress = performance.now(); }, true);
  document.addEventListener("pointerup", () => { pointerDown = false; lastPress = performance.now(); }, true);
  document.addEventListener("pointercancel", () => { pointerDown = false; }, true);
  function safeToRedraw() {
    const st = S(), active = document.activeElement;
    if (st?.modal) return false;
    if (pointerDown || performance.now() - lastPress < 400) return false;
    if (active && (/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) || active.isContentEditable)) return false;
    if (talkOpen()) return false;
    // A Starting 5 being edited (the draft no longer matches what it started from) is never redrawn away.
    try { if (st.startingDraft && st.startingSavedSignature && globalThis.startingMapSignature(st.startingDraft) !== st.startingSavedSignature) return false; } catch { /* no draft */ }
    if (document.querySelector("[data-minute-player]:focus, .is-editing, [data-editing]")) return false;
    return true;
  }
  const scrollKey = (el, index) => `${el.className}#${index}`;
  function redraw() {
    dc.pendingRender = false;
    const marks = new Map(), seen = new Map();
    for (const el of document.querySelectorAll("#app *, .pages-shell *")) {
      if (!el.scrollTop && !el.scrollLeft) continue;
      const n = seen.get(el.className) || 0; seen.set(el.className, n + 1);
      marks.set(scrollKey(el, n), [el.scrollTop, el.scrollLeft]);
    }
    const y = window.scrollY;
    // The focused control keeps its focus: found again after the redraw by its id or its first data- attribute.
    const held = document.activeElement;
    let heldKey = "";
    if (held && held !== document.body && held.closest?.("#app, .pages-shell")) {
      const attr = held.id ? "" : [...held.attributes].find((a) => a.name.startsWith("data-"));
      heldKey = held.id ? `#${CSS.escape(held.id)}` : attr ? `${held.tagName.toLowerCase()}[${attr.name}="${CSS.escape(attr.value)}"]` : "";
    }
    globalThis.render();
    if (heldKey) { try { document.querySelector(heldKey)?.focus({preventScroll: true}); } catch { /* the control is gone */ } }
    const again = new Map();
    for (const el of document.querySelectorAll("#app *, .pages-shell *")) {
      const n = again.get(el.className) || 0; again.set(el.className, n + 1);
      const at = marks.get(scrollKey(el, n));
      if (at) { el.scrollTop = at[0]; el.scrollLeft = at[1]; }
    }
    window.scrollTo(0, y);
    ensureEl();
    dc.shown = "";
    paint();
  }
  async function refresh(result) {
    const st = S();
    st.home = result.home || st.home;
    st.playerCardDetails = {};
    if (result.dashboard_snapshot && !result.dashboard_snapshot.phase_only) globalThis.applyDashboardSnapshot(result.dashboard_snapshot, globalThis.userTeam());
    else {
      if (result.dashboard_snapshot?.morale) st.data.dashboardMorale = result.dashboard_snapshot.morale;   // the depth chart's faces
      await globalThis.ensureViewData(true);   // the playoffs and opening-roster pages load their own data
    }
    globalThis.applyPhaseRouting?.();
    if (safeToRedraw()) redraw(); else { dc.pendingRender = true; dc.shown = ""; paint(); }
  }
  function noteGame(event) {
    const game = event?.game, user = S()?.home?.save?.user_team?.id || S()?.home?.save?.user_team;
    if (!game || ![game.home_team_id, game.away_team_id].includes(user)) return;
    const mine = game.home_team_id === user ? [game.home_score, game.away_score] : [game.away_score, game.home_score];
    dc.results[game.game_id] = {won: mine[0] > mine[1], text: `${mine[0]}-${mine[1]}`};
    writeStore();
  }

  // ---- Settings > Game.
  function settingsRows(onOff) {
    const game = settings();
    const secs = Number(game.day_seconds) || 120;
    const buttons = DAY_CHOICES.map(([s, label]) => `<button type="button" data-day-seconds="${s}" aria-pressed="${s === secs}">${label}</button>`).join("");
    return `${globalThis.settingsRow("Real-time clock", onOff("data-day-clock-choice", game.real_time_clock))}
        ${globalThis.settingsRow("Day length", `${globalThis.settingsPill("Day length in minutes", buttons)}`, "Minutes one game day lasts, 8 AM to midnight.")}`;
  }
  function wireSettings(root) {
    const press = (button, selector) => button.parentElement.querySelectorAll(selector).forEach((o) => o.setAttribute("aria-pressed", String(o === button)));
    const save = async (patch) => {
      const result = await globalThis.action("update_game_settings", {...globalThis.savePayload(), settings: patch});
      if (S().home) S().home.game_settings = result.game_settings || {...settings(), ...patch};
      dc.lastTs = performance.now(); dc.shown = ""; mount();
    };
    root.querySelectorAll("[data-day-clock-choice]").forEach((b) => b.addEventListener("click", () => {
      press(b, "[data-day-clock-choice]");
      save({real_time_clock: b.dataset.dayClockChoice === "on"}).catch((e) => globalThis.showToast(`Setting not saved. ${e.message || e}`, true));
    }));
    root.querySelectorAll("[data-day-seconds]").forEach((b) => b.addEventListener("click", () => {
      press(b, "[data-day-seconds]");
      save({day_seconds: Number(b.dataset.daySeconds)}).catch((e) => globalThis.showToast(`Setting not saved. ${e.message || e}`, true));
    }));
  }

  function mount() {
    if (!dc.timer) { dc.lastTs = performance.now(); dc.timer = setInterval(() => { try { tick(); } catch { /* the clock never breaks the game */ } }, 250); }
    syncDay();
    dc.shown = "";
    paint();
  }
  document.addEventListener("visibilitychange", () => { dc.lastTs = performance.now(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, {once: true}); else mount();

  globalThis.DayClock = Object.freeze({...pure, mount, refresh, noteGame, simStart, simDay, simEnd, settingsRows, wireSettings, toggle,
    today, busy: () => Boolean(dc.call), whenIdle: async () => { while (dc.call) await dc.call.catch(() => {}); },
    hold: (reason) => { dc.held = reason || "stop"; dc.heldDate = dc.date; paint(); }, _state: dc});
})();
