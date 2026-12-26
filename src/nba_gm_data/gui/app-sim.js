/* app-sim.js: loading each view's data, the dashboard snapshot, simulating and its progress display, season slideshow triggers, deadline and postseason prompts. Split out of app.js (2026-11-30); loads after it, in index.html order. */
function clearViewCaches() {
  state.wantsRead = null;
  state.data = {};
  state.playerCardDetails = {};
  state.tradeCandidate = null;
  state.tradeResults = [];
  state.tradeSearchCompleted = false;
  state.startingDraft = null;
  state.startingSavedSignature = "";
  state.startingPickerSlot = null;
}

function syncDefaultPartner() {
  const user = userTeam();
  if (!state.tradePartner || state.tradePartner === user) {
    state.tradePartner = (state.teams.find((team) => team.abbrev !== user) || {}).abbrev || "BOS";
  }
}

async function ensureViewData(force = false) {
  if (!state.currentSave) return;
  if (dashboardPhaseKind() === "fantasy_draft" && state.view !== "dashboard") {
    if (force || !state.data.fantasyDraft) {
      state.data.fantasyDraft = await action("fantasy_draft_room", {
        ...savePayload(),
        team: userTeam(),
      });
    }
    return;
  }
  const key = state.view;
  if (key === "dashboard" && !dashboardPhaseKind()) {
    await loadDashboardSnapshot(state.dashboardTeam || userTeam());
    return;
  }
  if (force || !state.data.statusDashboard) {
    state.data.statusDashboard = await action("team_dashboard", { ...savePayload(), team: userTeam() }); globalThis.ContractTalks?.loadPromises?.();
  }
  if (!force && state.data[key]) return;
  if (key === "dashboard") {
    const team = state.dashboardTeam || userTeam();
    state.data.dashboard = team === userTeam()
      ? state.data.statusDashboard
      : await action("team_dashboard", { ...savePayload(), team });
    if (team === userTeam()) {
      state.data.staff = await action("staff_room", {
        ...savePayload(),
        team: userTeam(),
        slot: state.staffSlot || undefined,
        limit: 30,
      });
    }
    const phase = dashboardPhaseKind();
    if (phase === "fantasy_draft") {
      state.data.fantasyDraft = await action("fantasy_draft_room", {
        ...savePayload(),
        team: userTeam(),
      });
    }
    if (phase === "playoffs") {
      state.data.playoffs = await action("playoff_room", savePayload());
      state.data.playoffLeaders = await action("playoff_leaders", { ...savePayload(), stat: "points", limit: PLAYOFF_STATS_LIMIT });
      state.data.playoffInjuries = await loadPlayoffInjuries();
    }
    if (phase === "draft") {
      state.data.draft = await action("draft_room", { ...savePayload(), team: userTeam(), seed: 7 });
    }
    if (phase !== 'playoffs' && state.home?.save?.playoff_status === 'completed') {
      state.data.playoffs = await action('playoff_room',savePayload());
    }
    // The Free agents page (the sidebar tool) reads the room again after a sim, like the market does in free agency.
    if (phase === "free_agency" || globalThis.CardPages?.current?.() === "free-agents") {
      state.data.freeagency = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
    }
    if (phase === "staff_retention") {
      state.data.staffRetention = await action("staff_retention_room", savePayload());
    }
    if (phase === "cutdown" || preseasonRosterViewOpen()) {
      // FA-REAL slice 4: the opening-roster view (21 to 15, two-way places) is open all preseason, not only when a
      // cut is required.
      state.data.cutdown = await action("roster_cutdown", savePayload());
    }
    if (phase) return;
  }
  if (key === "league") {
    state.data.standings = await action("standings", savePayload());
    state.data.events = await action("league_events", { ...savePayload(), limit: 50, kind: "transactions" });
    state.data.leagueLeaders = await action("league_leaders", { ...savePayload(), stat: state.leagueStat, limit: 30 });
    state.data.leagueTraits = await action("league_traits", { ...savePayload(), trait: state.leagueTrait, limit: 40 });
  }
  if (key === "calendar") state.data.calendar = await action("calendar", savePayload());
  if (key === "trade") await loadTradeAssets();
  if (key === "offers") state.data.offers = await action("user_trade_offers", savePayload());
  if (key === "draft") state.data.draft = await action("draft_room", { ...savePayload(), team: userTeam(), seed: 7 });
  if (key === "playoffs") state.data.playoffs = await action("playoff_room", savePayload());
  if (key === "freeagents" || key === "freeagency") state.data.freeagency = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
  if (key === "staff") state.data.staff = await action("staff_room", { ...savePayload(), team: userTeam(), slot: state.staffSlot || undefined, limit: 30 });
  if (key === "social") state.data.social = await action("social_feed", { ...savePayload(), limit: 18 });
  if (key === "settings") state.data.settings = await action("narrative_settings", savePayload());
}

async function loadDashboardSnapshot(team) {
  const current = state.home?.save?.current_date || "";
  const month = state.calendarMonth || current.slice(0, 7);
  const from = month ? `${month}-01` : undefined;
  const snapshot = await action("dashboard_snapshot", {
    ...savePayload(),
    team,
    from_date: from,
    through_date: from ? monthEndDate(`${addMonths(month, 1)}-01`) : undefined,
    draft_year: state.home ? dashboardProspectYear() : undefined,
    leader_limit: 9,
    prospect_limit: 8,
  });
  applyDashboardSnapshot(snapshot, team);
  return snapshot;
}

function applyDashboardSnapshot(snapshot, team) {
  state.home = snapshot.home || state.home;
  state.dashboardRevision = snapshot.revision || "";
  // Your promises come with it, before anything is drawn (asked for afterwards, they drew Home a second time).
  const promised = Boolean(snapshot.contract_promises && globalThis.ContractTalks?.takePromises?.(snapshot.contract_promises));
  // The offseason snapshot carries the morale numbers alone (the depth chart's faces, 2026-12-09).
  if (snapshot.morale) state.data.dashboardMorale = snapshot.morale;
  if (snapshot.phase_only) return snapshot;
  state.data.dashboard = snapshot.dashboard;
  if (team === userTeam()) { state.data.statusDashboard = snapshot.dashboard; if (!promised) globalThis.ContractTalks?.loadPromises?.(); }
  if (team === userTeam()) state.data.setRoster = snapshot.set_roster || null;
  state.data.dashboardStandings = snapshot.standings;
  state.data.dashboardSummaryLeaders = snapshot.summary_leaders;
  state.data.dashboardTrends = snapshot.trends;
  state.data.dashboardMorale = snapshot.morale;
  state.data.dashboardCalendar = snapshot.calendar;
  state.data.dashboardOffers = snapshot.offers;
  window.CardBoard?.updateOfferCount(Number(snapshot.offers?.offers?.length || 0));
  state.data.dashboardOpponent = snapshot.opponent;
  state.data.dashboardProspects = snapshot.prospects;
  return snapshot;
}

async function loadDashboardCalendar(team) {
  const current = state.home?.save?.current_date || "";
  const month = state.calendarMonth || current.slice(0, 7);
  if (!month) return;
  const from = `${month}-01`;
  const through = monthEndDate(`${addMonths(month, 1)}-01`);
  state.data.dashboardCalendar = await action("calendar", { ...savePayload(), from_date: from, through_date: through });
}

// The overall ratings the sim's live box scores and opponent panel show. Any list already loaded for this save will do:
// a rating moves little in a few days, and the page after the sim shows today's. The sim no longer waits for a fresh
// league-wide list before its first day (pass 2, 2026-12-13: 1.2 to 4.5 s between the click and the first day, every
// sim, because the list is dated and the date had always moved since the last one).
function simulationRatingsFrom(payload) {
  return new Map((payload?.rows || []).map((row) => [
    String(row.id || row.player_id || ""),
    row.display_ratings || row.ratings || {},
  ]).filter(([id, ratings]) => id && Object.keys(ratings).length));
}
// The league list last loaded for this save: Today's box score asks for it once a game day (home-front.js), the
// Player Finder when it opens.
const loadedPlayerList = () => [state.latestPlayerFinder, state.playerFinder].find((entry) => entry?.saveId === state.currentSave && entry.payload?.rows)?.payload || null;
async function loadSimulationPlayerRatings() {
  return simulationRatingsFrom(loadedPlayerList() || await action("player_finder", savePayload()));
}
function startSimulationPlayerRatings() {
  const cached = loadedPlayerList();
  if (cached) return simulationRatingsFrom(cached);
  // None loaded yet: the sim starts anyway and the list fills in when it arrives (rows show the sim's own ratings).
  const simulationId = state.simulationId;
  loadSimulationPlayerRatings().then((ratings) => { if (state.simulationRunning && state.simulationId === simulationId) state.simulationPlayerRatingsById = ratings; }).catch(() => {});
  return new Map();
}

function mergeSimulationCalendar(current, incoming) {
  if (!incoming) return current || {};
  const games = new Map();
  for (const game of [...(current?.games || current?.calendar || []), ...(incoming.games || incoming.calendar || [])]) {
    const key = String(game.game_id || game.id || `${game.date || ""}:${game.home_team || game.home_team_id || ""}:${game.away_team || game.away_team_id || ""}`);
    games.set(key, game);
  }
  const ranges = [current?.from_date, incoming.from_date].filter(Boolean).sort();
  const ends = [current?.through_date, incoming.through_date].filter(Boolean).sort();
  return {
    ...current,
    ...incoming,
    from_date:ranges[0] || incoming.from_date,
    through_date:ends.at(-1) || incoming.through_date,
    games:[...games.values()],
    game_count:games.size,
  };
}

function dashboardWeekRange(dateText) {
  const date = new Date(`${String(dateText || "").slice(0, 10) || "2026-10-01"}T00:00:00Z`);
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return {
    from_date:monday.toISOString().slice(0, 10),
    through_date:sunday.toISOString().slice(0, 10),
  };
}

async function loadTradeAssets() {
  syncDefaultPartner();
  const user = userTeam();
  state.data.tradeUser = await action("team_assets", { ...savePayload(), team: user });
  state.data.tradePartner = await action("team_assets", { ...savePayload(), team: state.tradePartner });
}

async function waitForSimulationIdle(timeoutMs = 60000) {
  const started = Date.now();
  while (state.simulationRunning || state.busy || state.lotteryRevealRunning) {
    if (Date.now() - started > timeoutMs) return false;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  return true;
}

// opts.quiet: the real-time clock's own calls (day-clock.js). Same path, but nothing on screen is switched into
// simulation mode, no recap or toast, no page change; the answer says whether the clock must hold ({held: why}).
async function advance(payload, opts = {}) {
  // Minute changes still waiting on Home are saved or discarded before any day is played (home-depth.js).
  if (globalThis.HomeDepth?.pending?.()) {
    if (opts.quiet) { globalThis.HomeDepth.guard(); return {held: "minutes"}; }
    if (!await globalThis.HomeDepth.guard()) return;
  }
  if (opts.quiet) {
    if (state.simulationRunning || state.busy || state.lotteryRevealRunning) return {held: "busy"};
    const outcome = await advanceSave(payload, globalThis.crypto?.randomUUID?.() || `clock-${Date.now()}`, opts);
    maybeCelebrateChampion();
    maybeOpenSeasonSlideshow();
    return outcome;
  }
  if (globalThis.DayClock?.busy()) await globalThis.DayClock.whenIdle();
  if (state.simulationRunning || state.busy || state.lotteryRevealRunning) return;
  state.simulationRunning = true;
  state.playoffSimRun = (state.playoffSimRun || 0) + 1;
  state.simulationId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  state.simulationStopRequested = false;
  state.simulationFinishing = null;
  state.simulationProcessedGames = new Set();
  const recordBefore = {...(state.home?.save?.user_team_record || {})};
  clearSimNotices();
  window.SimRecap?.cancel();
  globalThis.DayClock?.simStart();
  try {
    return await advanceSave(payload, state.simulationId);
  } finally {
    globalThis.GameSound?.result(recordBefore, state.home?.save?.user_team_record);
    endSimulationLive();
    maybeCelebrateChampion();
    simWatchEnded().catch(error => showToast(error.message || "Could not open the offer.", true));
    window.SimRecap?.maybeOpen();
    maybeOpenSeasonSlideshow();
    globalThis.LotteryEvent?.maybeOpen();
    if(typeof maybeShowWantReminder==='function')maybeShowWantReminder();
  }
}

// The sim is over: the page goes back to the user. Called before the final redraw, so the page is drawn settled, and
// again when the sim function ends (a sim that failed or was held never reached the redraw); the second call finds
// nothing left to do.
function endSimulationLive() {
  if (!state.simulationRunning && !document.body.classList.contains("simulation-live")) return;
  window.AssistantGMPhone?.setSimulationPlaybackActive(false);
  state.simulationRunning = false;
  globalThis.DayClock?.simEnd();
  state.simulationId = "";
  state.simulationOfferIds = new Set();
  state.simulationOfferCount = 0;
  state.simulationStopRequested = false;
  state.simulationFinishing = null;
  state.simulationGameCache = null;
  state.simulationPlayerRatingsById = null;
  state.simulationOpponentResult = null;
  state.simulationPendingOpponent = null;
  state.simulationUpcomingGames = null;
  document.body.classList.remove("simulation-live");
  holdPageForSimulation(false);
  document.querySelector('[data-simulation-status]')?.remove();
  document.querySelectorAll('[data-minute-player]').forEach((input) => {
    input.disabled = Boolean(input.closest('.season-minute-row')?.classList.contains('injured'));
  });
  setBusy(state.busyDepth > 0 || state.hydrating);
}

async function advanceSave(payload, simulationId, opts = {}) {
  const quiet = Boolean(opts.quiet);
  if (!state.currentSave) return quiet ? {held: "nosave"} : showToast("Create or select a save first.", true);
  if (requiredClipboardDecision()) { revealRequiredClipboardDecision(); return quiet ? {held: "decision"} : undefined; }
  if (!(await ensureStartingFiveReadyForAdvance())) return quiet ? {held: "decision"} : undefined;
  const currentDate = String(state.home?.save?.current_date || "").slice(0, 10);
  const deadline = tradeDeadlineDate();
  if (currentDate === deadline && hasAcknowledgedTradeDeadline(deadline)
      && payload.trade_deadline_confirmed !== deadline) {
    payload = {...payload, trade_deadline_confirmed:deadline};
  }
  const postseasonBoundary = postseasonBoundaryDate();
  if (currentDate >= postseasonBoundary && hasReviewedPostseason(postseasonBoundary)) {
    payload = {...payload, postseason_confirmed:postseasonBoundary};
  }
  if (quiet && state.multiplayer.league?.status === "active") return {held: "multiplayer"};
  if (state.multiplayer.league?.status === "active") {
    if (state.home?.save?.current_date === tradeDeadlineDate() && payload.trade_deadline_confirmed !== tradeDeadlineDate()) {
      return showTradeDeadlinePrompt();
    }
    try {
      const result = await multiplayerRequest("set_ready", {
        ready: true,
        expected_revision: state.multiplayer.league.revision,
      });
      state.multiplayer.league = result.league || result;
      state.multiplayer.manager = state.multiplayer.league.managers.find(
        (row) => row.id === state.multiplayer.session.manager_id,
      );
      if (result.status === "advanced") {
        await refreshHome();
        if (result.result?.trade_deadline_checkpoint) showTradeDeadlinePrompt(result.result.trade_deadline_checkpoint, payload);
        else showToast("Every manager was ready. The league advanced.");
      } else {
        renderMultiplayerBar();
        showToast("Ready recorded. The league advances when everyone is ready or the clock expires.");
      }
      return;
    } catch (error) {
      showToast(error.message || String(error), true);
      return;
    }
  }
  if (!quiet) state.simulationPlayerRatingsById = startSimulationPlayerRatings();
  const previousDevelopmentSignature = developmentTrendSignature();
  const originalHome = structuredClone(state.home);
  state.simulationGameCache = new Map();
  state.simulationLastDate = state.home?.save?.current_date;
  state.simulationOpponentSignature = "";
  state.simulationCompletedGameIds = new Set();
  state.simulationPendingOpponent = null;
  state.simulationOpponentResult = null;
  state.simulationUpcomingGames = [...(state.data.dashboard?.next_games || [])];
  const initialOffers=state.data.dashboardOffers?.offers||[];
  state.simulationOfferIds=new Set(initialOffers.map(simulationOfferKey));
  state.simulationOfferCount=Math.max(initialOffers.length,Number(state.home?.save?.pending_counts?.user_trade_offers||0));
  for (const payload of Object.values(state.data.playoffs?.play_in || {})) {
    for (const game of payload.games || []) state.simulationGameCache.set(game.game_id, game);
  }
  let result;
  try {
    if (!quiet) {
      document.body.classList.add("simulation-live");
      holdPageForSimulation(true);
      window.AssistantGMPhone?.setSimulationPlaybackActive(true);
    }
    // interactive: the game stops for a required answer, such as a player's trade request (PLAYERS-AS-PEOPLE).
    // Quiet: the same stream, but only offers and the user's own final score are taken from it (day-clock.js).
    if (quiet) state.quietDayRunning = true;   // the clock's day: a notice's Open waits for it (app-sim-watch.js)
    try {
      result = await action("advance_save", { ...savePayload(), ...payload, interactive: true },
        quiet ? {progress: quietSimulationProgress, simulationId, quiet: true} : {progress:displaySimulationProgress, simulationId, paced: true});
    } finally {
      if (quiet) state.quietDayRunning = false;
    }
  } catch (error) {
    if (quiet) { showToast(error.message || "The clock could not play the day.", true); return {held: "error"}; }
    state.home = originalHome;
    // Never replay an uncertain mutation after a dropped connection.
    await refreshHome().catch(()=>{});
    showToast(error.message || "Simulation failed. Your save has been refreshed.", true);
    throw error;
  }
  // PASS61: the inbox as the sim left it (the final snapshot), for the offer notices' end-of-sim check (app-sim-watch.js).
  globalThis.SimInboxFresh = result?.dashboard_snapshot?.offers && !result.dashboard_snapshot.phase_only ? {save: state.currentSave, inbox: result.dashboard_snapshot.offers} : null;
  // A W/L banner still playing (sim finished or was stopped mid-animation)
  // finishes on the completed game; then the final snapshot shows the real next opponent.
  const resultHold = state.simulationOpponentResult;
  if (resultHold) {
    resultHold.final = true;
    if (state.simulationStopRequested) finishSimulationOpponentResult(resultHold);   // Stop ends what is still playing
    await resultHold.done;
  }
  if (quiet) {
    // Fresh numbers on screen without a redraw that would cost the user their place (DayClock.refresh).
    await globalThis.DayClock.refresh(result);
  } else {
    state.home = result.home;
    globalThis.HomeFront?.keepSimGames?.(state.data.dashboardCalendar);   // the month keeps the games just played
    clearViewCaches();
    applyPhaseRouting();
    if (result.dashboard_snapshot && !result.dashboard_snapshot.phase_only) {
      applyDashboardSnapshot(result.dashboard_snapshot, userTeam());
    } else {
      if (result.dashboard_snapshot?.morale) state.data.dashboardMorale = result.dashboard_snapshot.morale;
      await ensureViewData(true);
    }
    syncDevelopmentAdvanceState(previousDevelopmentSignature);
    globalThis.HomeFront?.takeAnswers?.(result);   // Today's storylines and market came with the result
    // The page drawn now is the settled one (pass 3, 2026-12-14): it used to be drawn while the sim still counted as
    // running, so Today came out in its during-the-sim form (no days ahead to click, the live box score) and changed
    // again with each answer that followed, seconds after the buttons had come back. Today's own questions go out
    // first, before the redraw, so the server answers them while the page draws.
    endSimulationLive();
    globalThis.HomeFront?.askEarly?.();
    // Drawn in place: lists keep their scroll and the page does not fade in again (pass 2, 2026-12-13).
    renderKeepingPlace();
    window.SimRecap?.afterStep(result, payload);
  }
  const hurt = result.injury_stops || [];
  showSimInjuryNotices(hurt);
  // PASS6-CALL: a player's agent called with an offer (or answered one with a counter) during the sim: it stopped at
  // the end of that day, and his notice opens the talks.
  const calls = result.talk_stops || [];
  showSimTalkNotices(calls);
  if (result.lottery_checkpoint || result.status === "draft_lottery") {
    // LOTTERY-EVENT: the sim stopped on the draft lottery's date (or was refused until it is opened). The event opens
    // over everything; its last button carries on with this sim.
    globalThis.LotteryEvent?.open(result.lottery_checkpoint, quiet ? null : payload, result);   // the clock carries on by itself
  } else if (result.trade_deadline_checkpoint) {
    showTradeDeadlinePrompt(result.trade_deadline_checkpoint, payload);
  } else if (result.postseason_checkpoint) {
    showPostseasonPrompt(result.postseason_checkpoint, payload);
  } else if (result.rookie_option_checkpoint) {
    // FA-REAL slice 2: the calendar stops on the rookie-option deadline while one of yours is undecided.
    const names = (result.rookie_option_checkpoint.pending || []).map((row) => row.name).join(", ");
    showToast(`Rookie-scale options are due today: ${names}. Decide them under Contracts on Home; advancing again lets them lapse.`, true);
    window.CardPages?.go?.("contracts");
  } else if ((hurt.length || calls.length) && quiet) {
    // showSimInjuryNotices and showSimTalkNotices above already say who is hurt and who called
  } else if (hurt.length || calls.length) {
    // A player you watch got hurt, or an agent called: the same place a stop of the game's own leaves you, with the reason.
    const message = simStopMessage(hurt, result.result?.through_date || state.home?.save?.current_date, calls);
    if (firstRunLayout()) landHomeForStop(message);
    else showToast(message);
    if (calls.some((row) => row.what === "owner")) showOwnerTalk();
  } else if (result.status === "stopped" || result.result?.status === "stopped") {
    const stoppedDate = result.result?.through_date || state.home?.save?.current_date;
    if (quiet) globalThis.maybeShowWantReminder?.();
    else showToast(`Simulation stopped at ${formatDashboardShortDate(stoppedDate) || "the current date"}.`);
  } else if (!quiet && !window.SimRecap?.waiting()) {
    // A recap on its way says where the sim got to; a message would only cover it.
    showToast(`Advanced to ${formatDashboardShortDate(state.home?.save?.current_date) || "the next date"}`);
  }
  if (!result.trade_deadline_checkpoint) setTimeout(maybeShowTradeDeadline, 0);
  if (quiet) {
    // An injury shows its notice but doesn't stop the clock: it pauses only for talks and decisions (user 2026-12-03).
    const held = result.lottery_checkpoint || result.status === "draft_lottery" ? "lottery" : result.trade_deadline_checkpoint ? "deadline"
      : result.rookie_option_checkpoint ? "options" : calls.length ? "talks" : requiredClipboardDecision() ? "decision"
      : state.home?.save?.postseason_exit_required ? "postseason" : "";
    return {held, result};
  }
}

// The clock's calls take two things from the stream: new trade offers (the same notices as a sim) and the user's score.
function quietSimulationProgress(event) {
  processSimulationTradeOffers(event);
  if (event.talk_offers?.length) showSimTalkNotices(event.talk_offers);
  globalThis.DayClock?.noteGame(event);
}

// While a sim the user started plays, the page holds still (user, 2026-12-10: "freeze scrolling and clicking while a sim is
// running (other than the stop simming button)"). Clicks and hover are switched off in CSS (body.simulation-live in
// styles.css); this stops the wheel, touch scrolling and keys. Stop, and the sim's own notices (whose button stops the sim
// to look at an offer), stay live. The listeners exist only during the sim: a wheel listener that can cancel scrolling
// makes the browser wait for the page on every scroll, so it is not left in place between sims.
function holdSimulationInput(event) {
  if (event.target?.closest?.("[data-simulation-stop], #simNotices")) return;
  if (event.type === "keydown" && (event.metaKey || event.ctrlKey)) return;   // the browser's own shortcuts
  event.preventDefault();
  event.stopPropagation();
}
function holdPageForSimulation(on) {
  for (const type of ["wheel", "touchmove", "keydown"]) {
    if (on) window.addEventListener(type, holdSimulationInput, {capture: true, passive: false});
    else window.removeEventListener(type, holdSimulationInput, {capture: true});
  }
  if (on && document.activeElement && !document.activeElement.closest?.("[data-simulation-stop]")) document.activeElement.blur?.();
}

async function requestSimulationStop() {
  if (!state.simulationRunning || !state.simulationId || state.simulationStopRequested) return;
  state.simulationStopRequested = true;
  const button = document.querySelector('[data-simulation-stop]');
  if (button) {
    button.disabled = true;
    button.textContent = "Stopping…";
    button.setAttribute("aria-label", "Stopping simulation");
  }
  try {
    const response = await fetch("/api/action", {
      method: "POST",
      mode: "same-origin",
      headers: await apiHeaders("cancel_simulation"),
      body: JSON.stringify({action:"cancel_simulation", payload:{simulation_id:state.simulationId}}),
    });
    const data = await response.json();
    if (!response.ok || data.ok === false) throw new Error(data.error || `${response.status} ${response.statusText}`);
  } catch (error) {
    state.simulationStopRequested = false;
    const currentStatus = document.querySelector('[data-simulation-status]');
    if (currentStatus) {
      currentStatus.disabled = false;
      simulationStopLabel(currentStatus, state.simulationLastDate);
      currentStatus.setAttribute("aria-label", "Stop simulation");
    }
    showToast(error.message || "Couldn't stop the simulation.", true);
  }
}

function playoffProgressFlightPlan(raw, event) {
  const game = event?.game;
  if (game) {
    const entry = Object.entries(raw?.play_in || {}).find(([, payload]) => (payload.games || []).includes(game.game_id));
    if (entry) {
      const [conference, payload] = entry;
      const stage = payload.games.indexOf(game.game_id);
      const homeScore = Number(game.home_score), awayScore = Number(game.away_score);
      if (homeScore === awayScore || !Number.isFinite(homeScore) || !Number.isFinite(awayScore)) return [];
      const winner = homeScore > awayScore ? game.home_team_id : game.away_team_id;
      const loser = homeScore > awayScore ? game.away_team_id : game.home_team_id;
      if (stage === 0) return [
        {teamId:winner, conference, sourceStage:stage, destination:"first_round", route:"qualifier", seed:"7"},
        {teamId:loser, conference, sourceStage:stage, destination:"play_in_final", route:"7-8-loser"},
      ];
      if (stage === 1) return [{teamId:winner, conference, sourceStage:stage, destination:"play_in_final", route:"9-10-winner"}];
      if (stage === 2) return [{teamId:winner, conference, sourceStage:stage, destination:"first_round", route:"qualifier", seed:"8"}];
      return [];
    }
  }
  if (event?.series_id) {
    const series = (raw?.series || []).find(item => item.id === event.series_id);
    const teamId = series?.winner_team_id;
    if (series?.status === "completed" && teamId) return [{teamId, conference:series.conference, sourceSeriesId:series.id, destination:"next_series", route:"series-advance"}];
  }
  return [];
}

// The series your team plays in carries a mark the page style picks out (card-pages.js sets it when the page is laid
// out). A playoff update redraws the bracket from scratch, so the mark is put back at once, in the same frame
// (pass 4, 2026-12-14: it vanished until the next layout and the path flickered off).
function markYourSeries(root) {
  const mine = typeof state !== "undefined" ? state.home?.save?.user_team : null;
  const mineId = String(mine?.id ?? mine?.team_id ?? mine ?? "");
  if (!root?.querySelectorAll) return;
  for (const card of root.querySelectorAll(".series-card")) {
    const yours = Boolean(mineId) && [...card.querySelectorAll(".series-team[data-team-id]")].some(row => row.dataset.teamId === mineId);
    if (yours) card.dataset.yours = "true"; else delete card.dataset.yours;
  }
}
globalThis.markYourSeries = markYourSeries;
// Which series your team is in and how they stand (finished or not): a change means the next matchup may have too.
function matchupSignature(series) {
  const mine = typeof state !== "undefined" ? state.home?.save?.user_team?.id : "";
  return (series || []).filter((item) => !String(item.id).startsWith("preview:") && (item.team_ids || []).includes(mine))
    .map((item) => `${item.id}:${item.status === "completed"}`).sort().join();
}
function bracketTeamRow(root, selector, teamId) {
  const scope = root.querySelector(selector);
  return scope && [...scope.querySelectorAll(".series-team[data-team-id]")].find(row => row.dataset.teamId === String(teamId));
}

function bracketPathScreenPoints(path) {
  if (!path?.ownerSVGElement || !path.getScreenCTM()) return [];
  const svg = path.ownerSVGElement;
  const matrix = path.getScreenCTM();
  const length = path.getTotalLength();
  if (!length) return [];
  return [0, 0.25, 0.5, 0.75, 1].map(fraction => {
    const point = svg.createSVGPoint();
    const local = path.getPointAtLength(length * fraction);
    point.x = local.x;
    point.y = local.y;
    return point.matrixTransform(matrix);
  });
}

function capturePlayoffFlights(shell, plan) {
  return plan.flatMap(item => {
    let source, path;
    if (item.sourceSeriesId) {
      source = bracketTeamRow(shell, `.bracket-node[data-bracket-series="${item.sourceSeriesId}"]`, item.teamId);
      path = [...shell.querySelectorAll(".bracket-round-links path[data-from-series]")].find(node => node.dataset.fromSeries === item.sourceSeriesId);
    } else {
      source = bracketTeamRow(shell, `.bracket-play-in [data-play-in-stage="${item.sourceStage}"]`, item.teamId);
      path = item.route === "qualifier"
        ? [...shell.querySelectorAll(".bracket-play-in .bracket-round-links path[data-qualifier-seed]")].find(node => node.dataset.qualifierSeed === item.seed)
        : [...shell.querySelectorAll(".play-in-feeder-links path[data-playin-flow]")].find(node => node.dataset.playinFlow === item.route);
    }
    const sourceLogo = source?.querySelector("img");
    if (!sourceLogo?.getClientRects().length) return [];
    const rect = sourceLogo.getBoundingClientRect();
    return [{...item, sourceLogoClone:sourceLogo.cloneNode(true), startRect:rect, routePoints:bracketPathScreenPoints(path), targetSeriesId:path?.dataset.toSeries || ""}];
  });
}

function animatePlayoffFlights(shell, flights) {
  if (!flights.length || GameSimulation.reducedMotion() || !Element.prototype.animate) return;
  for (const flight of flights) {
    let target;
    if (flight.destination === "first_round") target = bracketTeamRow(shell, ".bracket-first_round", flight.teamId);
    else if (flight.destination === "play_in_final") target = bracketTeamRow(shell, '.bracket-play-in [data-play-in-stage="2"]', flight.teamId);
    else if (flight.destination === "next_series") {
      const node = [...shell.querySelectorAll(".bracket-node[data-bracket-series]")].find(item => item.dataset.bracketSeries === flight.targetSeriesId);
      target = node && bracketTeamRow(node, ".series-card", flight.teamId);
    }
    const targetLogo = target?.querySelector("img");
    if (!targetLogo?.getClientRects().length) continue;
    const start = flight.startRect, end = targetLogo.getBoundingClientRect();
    const points = [{x:start.left + start.width / 2,y:start.top + start.height / 2}, ...flight.routePoints, {x:end.left + end.width / 2,y:end.top + end.height / 2}];
    const distances = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y));
    const total = distances.reduce((sum, distance) => sum + distance, 0) || 1;
    let traversed = 0;
    const startCenterX = start.left + start.width / 2, startCenterY = start.top + start.height / 2;
    const keyframes = points.map((point, index) => {
      if (index) traversed += distances[index - 1];
      const progress = traversed / total;
      return {offset:progress,transform:`translate(${point.x - startCenterX}px,${point.y - startCenterY}px)`};
    });
    const clone = flight.sourceLogoClone;
    clone.classList.add("bracket-team-flight");
    Object.assign(clone.style,{position:"fixed",left:`${start.left}px`,top:`${start.top}px`,width:`${start.width}px`,height:`${start.height}px`,maxWidth:`${start.width}px`,maxHeight:`${start.height}px`,objectFit:"contain",margin:"0",zIndex:"99999",pointerEvents:"none"});
    document.body.append(clone);
    const previousOpacity = targetLogo.style.opacity;
    targetLogo.style.opacity = "0";
    const animation = clone.animate(keyframes,{duration:440,easing:"ease-in-out",fill:"forwards"});
    const finish = () => { clone.remove(); targetLogo.style.opacity = previousOpacity; };
    animation.finished.then(finish,finish);
  }
}

function simulationOfferKey(offer) {
  const id=offer?.offer_id||offer?.id||offer?.proposal?.offer_id||offer?.proposal?.id;
  if(id!=null) return String(id);
  try { return JSON.stringify(offer); } catch { return String(offer); }
}
// Offers that arrive while days are played (sim_watch.py): the inbox count moves and a notice shows each one.
function processSimulationTradeOffers(event) {
  const ids=state.simulationOfferIds instanceof Set?state.simulationOfferIds:(state.simulationOfferIds=new Set());
  const fresh=(event.new_user_trade_offers||[]).filter(offer=>{
    const key=simulationOfferKey(offer);
    if(ids.has(key)) return false;
    ids.add(key); return true;
  });
  const reported=event.pending_user_trade_offer_count;
  if(!fresh.length&&!Number.isFinite(reported)) return;
  const previous=Number(state.simulationOfferCount||0);
  const next=Number.isFinite(reported)?Math.max(0,reported):previous+fresh.length;
  state.simulationOfferCount=next;
  if(state.home?.save) state.home.save.pending_counts={...(state.home.save.pending_counts||{}),user_trade_offers:next};
  window.CardBoard?.updateOfferCount(next,{animate:next>previous});
  if(!fresh.length) return;
  globalThis.GameSound?.play("news");
  showSimOfferNotices(fresh);
}

// While a sim runs its stop button takes the place of the main button, as large and in red (user, 2026-12-07): what it
// does in large type, the day the sim has reached under it.
function simulationStopLabel(button, date) {
  const stopping = Boolean(state.simulationStopRequested);
  // The two lines are written only when they change and never replaced: a line swapped out between the press and the
  // release of the mouse swallows the click.
  if (!button.firstElementChild) button.innerHTML = "<b></b><small></small>";
  const [title, detail] = button.children;
  // After the last day the server writes the save, then builds Home's numbers (pass 3, 2026-12-14): the button says
  // which, with the day the save now ends on, instead of "Stopping…" for all of it.
  const finishing = state.simulationFinishing;
  const words = finishing?.kind === "saving" ? ["Saving…", `Through ${formatWrittenDate(finishing.date)}`]
    : finishing?.kind === "saved" ? ["Updating Home…", `Saved through ${formatWrittenDate(finishing.date)}`]
    : [stopping ? "Stopping…" : "Stop sim", date ? `Simulating · ${formatWrittenDate(date)}` : "Starting…"];
  if (title.textContent !== words[0]) title.textContent = words[0];
  if (detail.textContent !== words[1]) detail.textContent = words[1];
}

// Tells the server which day is on screen, so it computes no further than the next one (Stop then stops there).
async function reportSimulationDayShown(date) {
  try {
    await fetch("/api/action", {method: "POST", mode: "same-origin", headers: await apiHeaders("simulation_day_shown"),
      body: JSON.stringify({action: "simulation_day_shown", payload: {simulation_id: state.simulationId, date}})});
  } catch { /* the server carries on by itself after a few seconds */ }
}

// One redraw of Today a frame at most, and only while Today is on screen (Roster, a player's page or a hidden card
// skip it: the end of the sim draws everything).
let todayRepaintFrame = 0;
function scheduleTodayRepaint() {
  if (todayRepaintFrame || typeof requestAnimationFrame !== "function") return;
  todayRepaintFrame = requestAnimationFrame(() => {
    todayRepaintFrame = 0;
    const front = document.querySelector(".season-front-panel");
    if (!front || front.closest("[hidden]")) return;
    const box = front.getBoundingClientRect();
    if (box.width < 1 || box.right <= 0 || box.left >= innerWidth) return;
    globalThis.HomeFront?.repaint?.();
  });
}

async function displaySimulationProgress(event) {
  let status = document.querySelector('[data-simulation-status]');
  if (!status) {
    status = document.createElement('button');
    status.type = "button";
    status.dataset.simulationStatus = '';
    status.dataset.simulationStop = '';
    status.className = "ui-command simulation-stop-control";
    status.setAttribute('role','status');
    status.setAttribute('aria-live','polite');
    document.querySelector('[data-card-board-tools]')?.append(status);
  }
  if (event.kind === "saving" || event.kind === "saved") {
    // The days are done: nothing is left to stop.
    state.simulationFinishing = {kind: event.kind, date: event.date || state.simulationLastDate || ""};
    simulationStopLabel(status, event.date);
    status.disabled = true;
    status.setAttribute("aria-label", event.kind === "saving" ? "Saving the game" : "Updating Home");
    return;
  }
  simulationStopLabel(status, event.date);
  status.disabled = Boolean(state.simulationStopRequested);
  status.setAttribute("aria-label", state.simulationStopRequested ? "Stopping simulation" : "Stop simulation");
  // Live event contract: dashboard_stats contains a cumulative user-roster
  // snapshot; new_user_trade_offers contains arriving offers; and
  // pending_user_trade_offer_count is the current inbox count. Accept the
  // equivalent aliases below while the simulation stream is being aligned.
  // Stats rows may be display-ready or carry nested season totals.
  const statsSnapshot=event.dashboard_stats||event.player_stats_snapshot||event.player_stats||event.user_player_stats||event.user_stats||event.user_stats_snapshot||event.dashboard?.players||event.dashboard_snapshot?.dashboard||event.live_stats||event.stats_snapshot||null;
  if(statsSnapshot) window.updateDashboardStatsDuringSimulation?.(statsSnapshot);
  processSimulationTradeOffers(event);
  if (event.talk_offers?.length) { globalThis.GameSound?.play("news"); showSimTalkNotices(event.talk_offers); }
  if (!event.date || !state.home?.save) return;
  const previousDate = state.simulationLastDate;
  const dateChanged = event.date !== previousDate;
  state.simulationLastDate = event.date;
  state.home.save.current_date = event.date;
  if (dateChanged && state.simulationId) reportSimulationDayShown(event.date);
  if (dateChanged) state.calendarMonth = event.date.slice(0,7);
  globalThis.DayClock?.simDay(event);
  if (dateChanged) globalThis.GameProgress?.moveYear?.(event.date);
  if (event.calendar) state.data.dashboardCalendar = mergeSimulationCalendar(state.data.dashboardCalendar, event.calendar);
  // On a month's first day the sim sends the whole month: Today's calendar keeps it (home-front.js).
  if (event.calendar && /-01$/.test(event.date)) globalThis.HomeFront?.takeMonth?.(event.date.slice(0, 7), event.calendar);
  // The new week's games are asked for, not waited on: the server holds a page's look-up while it sims (up to 20 s,
  // request_lanes.py), and waiting froze the whole sim display at each new week (19.6 s on Feb 9; pass 2, 2026-12-13).
  // An answer that lands after this sim has ended is dropped: the page has reloaded the calendar by then.
  if (dateChanged && previousDate && dashboardWeekRange(previousDate).from_date !== dashboardWeekRange(event.date).from_date) {
    const simulationId = state.simulationId;
    action("calendar", {...savePayload(), ...dashboardWeekRange(event.date)}).then((calendar) => {
      if (state.simulationRunning && state.simulationId === simulationId) state.data.dashboardCalendar = mergeSimulationCalendar(state.data.dashboardCalendar, calendar);
    }).catch(() => {});
  }
  const time = document.querySelector('.season-command-date time');
  if (time) { time.dateTime = event.date; time.textContent = `${formatDashboardShortDate(event.date)}, ${event.date.slice(0,4)}`; }
  const teamRef = id => state.teams.find(team=>team.id===id) || {id,abbrev:String(id || '').replace('team_','').toUpperCase()};
  let standingsMoved = false;
  globalThis.HomeDepth?.live?.(event);   // PASS2-1213 R: the next game's minutes on the days they change (before the redraw below)
  if (event.rotation) updateRotationDuringSimulation(event.rotation);
  if (event.team_signals) updateTeamSignalsDuringSimulation(event.team_signals);
  if (event.opponent) updateOpponentDuringSimulation(event.opponent);
  let boxShown = false;
  if (event.game) {
    standingsMoved = applyStandingsGameProgress(event);
    const game = {...event.game, date:event.date, home_team:teamRef(event.game.home_team_id), away_team:teamRef(event.game.away_team_id)};
    state.simulationGameCache.set(game.game_id, game);
    state.data.dashboardCalendar ||= {games:[]};
    state.data.dashboardCalendar.games = [...(state.data.dashboardCalendar.games || []).filter(g=>g.game_id!==game.game_id), {...game,status:'simulated'}];
    showSimulationOpponentResult(event);
    boxShown = Boolean(globalThis.HomeFront?.liveGame?.(event));
  }
  // Today moves with the sim, day by day: the calendar's ring steps to the new day, results come in, the table
  // reorders (home-front.js animates each change). It used to wait for the storylines' next answer, 10 to 20 s apart,
  // so the box score showed a result the calendar and the table had not caught up with (pass 2, 2026-12-13).
  // Your own game too, so its result reaches the calendar and the table with its box score, not a day later (its slide
  // carries on over the redraw: home-motion.js puts running effects back on the new elements).
  if (dateChanged || boxShown) scheduleTodayRepaint();
  // The week card is on no page now (the month on Today took its place): held out of sight, it is not redrawn for each
  // game (pass 2, 2026-12-13). The end of the sim draws it again.
  const week = document.querySelector('[data-board-window="week"] .season-week-panel');
  if (week && !week.closest('[hidden]')) {
    const oldBubble = week.closest('[hidden]') ? null : week.querySelector('.season-week-day.today .season-week-node')?.getBoundingClientRect();
    if (week.classList.contains('is-expanded')) renderCalendar(week, {team:userTeam(),dataKey:'dashboardCalendar'});
    else {
      week.innerHTML = seasonWeekCard(state.data.dashboard || {}, userTeam());
      wireWeekCardBoxScores(week);
      const bubble = week.querySelector('.season-week-day.today .season-week-node');
      if (dateChanged && bubble && oldBubble && !GameSimulation.reducedMotion()) {
        const rect = bubble.getBoundingClientRect(), parent = week.getBoundingClientRect();
        const scale = week.offsetWidth ? parent.width / week.offsetWidth : 1;
        const cursor = document.createElement('span');
        cursor.className = 'simulation-week-cursor';
        Object.assign(cursor.style,{left:`${(rect.left-parent.left)/scale}px`,top:`${(rect.top-parent.top)/scale}px`,width:`${rect.width/scale}px`,height:`${rect.height/scale}px`});
        week.append(cursor);
        cursor.animate([{transform:`translate(${(oldBubble.left-rect.left)/scale}px,${(oldBubble.top-rect.top)/scale}px)`},{transform:'translate(0,0)'}],{duration:220,easing:'ease-in-out'}).finished.then(()=>cursor.remove(),()=>cursor.remove());
      }
    }
  }
  if (event.playoffs) {
    const raw = event.playoffs;
    const shell = document.querySelector('[data-board-window="phase-playoffs-bracket"] .phase-bracket-shell');
    const flights = shell ? capturePlayoffFlights(shell, playoffProgressFlightPlan(raw,event)) : [];
    let series = [...(raw.series || [])];
    if (raw.round === 'play_in') for (const [conference, locked] of Object.entries(raw.locked_seeds || {})) {
      const pi = raw.play_in?.[conference] || {};
      const seeds = {...locked,7:pi.seed_7_team_id,8:pi.seed_8_team_id};
      for (const [high,low] of [[1,8],[4,5],[3,6],[2,7]]) series.push({id:`preview:${conference}:${high}`,conference,round:'first_round',team_ids:[seeds[high],seeds[low]],pending_seed:seeds[low]?null:String(low),wins:{}});
    }
    // PASS15: a series keeps its line until another of its games is played; the sim's end asks for the new one.
    const said = new Map((state.data.playoffs?.series || []).map(s => [s.id, s]));
    series = series.map(s => { const old = said.get(s.id); return old?.surprise && (old.game_ids || []).length === (s.game_ids || []).length ? {...s, surprise: old.surprise} : s; });
    const room = {...state.data.playoffs, playoff_state:raw, status:raw.status, round:raw.round,
      champion:raw.champion_team_id ? teamRef(raw.champion_team_id) : null,
      series:series.map(s=>({...s,teams:s.team_ids.map(id=>id?teamRef(id):null),score:s.team_ids.map(id=>s.wins?.[id] || 0),winner:s.winner_team_id?teamRef(s.winner_team_id):null})),
      play_in:Object.fromEntries(Object.entries(raw.play_in || {}).map(([conf, pi])=>[conf,{...pi,teams:Object.fromEntries(Object.entries(pi.teams || {}).map(([seed,id])=>[seed,teamRef(id)])),games:(pi.games || []).map(id=>state.simulationGameCache.get(id)).filter(Boolean)}]))};
    // The matchup under Home's bracket is asked for again once the sim ends (no requests during it). Once your series
    // is over or your next one is set, one line from this event takes its place; scores of possible opponents move.
    const stale = matchupSignature(state.data.playoffs?.series) !== matchupSignature(room.series)
      || (raw.round === 'play_in' && [event.game?.home_team_id, event.game?.away_team_id].includes(state.home?.save?.user_team?.id));
    state.data.playoffs = room;
    if (stale) {
      const line = playoffMatchupLine(room);
      if (line) {
        state.playoffMatchup = {...state.playoffMatchup, save:state.currentSave, line};
        drawPlayoffMatchup();
      }
    }
    for (const score of document.querySelectorAll('[data-matchup-score]')) score.textContent = matchupSeriesScore(room, score.dataset.matchupScore);
    if (shell) {
      const left = shell.scrollLeft;
      // In place (morph.js): thrown away and rebuilt, a hovered series lost its highlight and every logo blinked.
      const markup = playoffBracket(room.series,room.champion,room.play_in);
      if (globalThis.Morph) globalThis.Morph.update(shell, markup); else shell.innerHTML = markup;
      shell.scrollLeft = left;
      markYourSeries(shell);
      const piConference = event.game ? Object.entries(raw.play_in || {}).find(([,pi])=>(pi.games || []).includes(event.game.game_id)) : null;
      const changed = event.series_id ? [...shell.querySelectorAll('[data-bracket-series]')].find(node=>node.dataset.bracketSeries===event.series_id) : piConference ? shell.querySelector(`.bracket-conference.${piConference[0].toLowerCase()} [data-play-in-stage="${piConference[1].games.indexOf(event.game.game_id)}"]`) : null;
      changed?.classList.add('simulation-score-update');
      animatePlayoffFlights(shell,flights);
    }
    if (event.playoff_tables) updatePlayoffTablesDuringSimulation(event.playoff_tables);
  }
  setBusy(true);
  const isUserGame = [event.game?.home_team_id,event.game?.away_team_id].includes(state.home.save.user_team?.id);
  const opponentFrame = document.querySelector('[data-board-window="opponent"]');
  const resultVisible = event.kind === "game" && isUserGame && opponentFrame && !opponentFrame.closest("[hidden]")
    && !opponentFrame.classList.contains("is-minimized") && opponentFrame.getClientRects().length > 0;
  if (state.simulationStopRequested) return;   // what is already computed plays out at once
  if (boxShown && !GameSimulation.reducedMotion()) await GameSimulation.wait(1200);
  else if (event.kind==='game' && (event.playoffs || isUserGame)) await GameSimulation.wait(GameSimulation.reducedMotion()?25:resultVisible?480:180);
  else if (event.kind==='game' && standingsMoved && !GameSimulation.reducedMotion()) await GameSimulation.wait(28);
  else if (dateChanged) await GameSimulation.wait(GameSimulation.reducedMotion()?0:70);
}

function standingsAfterProgressGame(snapshot, game) {
  const field = Array.isArray(snapshot) ? null
    : ["standings", "rows", "teams"].find((key) => Array.isArray(snapshot?.[key]));
  const sourceRows = Array.isArray(snapshot) ? snapshot : field ? snapshot[field] : [];
  const homeScore = Number(game?.home_score), awayScore = Number(game?.away_score);
  if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore) || homeScore === awayScore) return null;
  const homeId = String(game.home_team_id || ""), awayId = String(game.away_team_id || "");
  const rows = sourceRows.map((row) => ({...row, team: row.team && typeof row.team === "object" ? {...row.team} : row.team}));
  const keyOf = (row) => String(row.team?.id || row.team_id || row.id || "");
  const home = rows.find((row) => keyOf(row) === homeId);
  const away = rows.find((row) => keyOf(row) === awayId);
  if (!home || !away) return null;
  const conferenceOf = (row) => String(row.team?.conference || row.conference || "");
  const abbrevOf = (row) => String(row.team?.abbrev || row.team_abbrev || row.team?.name || "");
  const compare = (left, right) => conferenceOf(left).localeCompare(conferenceOf(right))
    || Number(right.win_pct || 0) - Number(left.win_pct || 0)
    || Number(right.point_diff || 0) - Number(left.point_diff || 0)
    || abbrevOf(left).localeCompare(abbrevOf(right));
  const rankMap = (items) => {
    const ranks = new Map();
    let conference = null, rank = 0;
    for (const row of [...items].sort(compare)) {
      const current = conferenceOf(row);
      if (current !== conference) { conference = current; rank = 0; }
      ranks.set(keyOf(row), ++rank);
    }
    return ranks;
  };
  const previousRanks = rankMap(rows);
  const homeWon = homeScore > awayScore;
  for (const [row, points, pointsAgainst, won] of [[home, homeScore, awayScore, homeWon], [away, awayScore, homeScore, !homeWon]]) {
    row.wins = Number(row.wins || 0) + Number(won);
    row.losses = Number(row.losses || 0) + Number(!won);
    row.games = Number(row.games || 0) + 1;
    row.points_for = Number(row.points_for ?? 0) + points;
    row.points_against = Number(row.points_against ?? 0) + pointsAgainst;
    row.point_diff = Math.round((Number(row.points_for) - Number(row.points_against)) * 100) / 100;
    row.win_pct = Math.round((row.wins / row.games) * 1000) / 1000;
  }
  rows.sort(compare);
  return {
    snapshot: Array.isArray(snapshot) ? rows : {...snapshot, [field]: rows},
    previousRanks,
    nextRanks: rankMap(rows),
  };
}

function applyStandingsGameProgress(event) {
  if (event.phase !== "regular_season" || !event.game?.game_id || !state.data.dashboardStandings) return false;
  const gameId = String(event.game.game_id);
  if (state.simulationProcessedGames.has(gameId)) return false;
  const update = standingsAfterProgressGame(state.data.dashboardStandings, event.game);
  if (!update) return false;
  state.simulationProcessedGames.add(gameId);
  const panel = document.querySelector('[data-board-window="standings"] .season-standings-panel');
  const displayedRows = [...(panel?.querySelectorAll(".season-standing-row") || [])];
  const displayedIds = displayedRows.map((row) => row.querySelector("[data-standing-team-id]")?.dataset.standingTeamId).filter(Boolean);
  const rankChanged = displayedIds.some((id) => update.previousRanks.get(id) !== update.nextRanks.get(id));
  const expanded = panel?.classList.contains("is-expanded") || false;
  state.data.dashboardStandings = update.snapshot;
  // Held off the page (the pages layout keeps cards no page shows in a hidden holder; the standings are on Today now,
  // home-front.js): nothing to draw, and no pause for a slide nobody sees. The end of the sim draws every card again.
  // (It used to be redrawn on every rank change of every game simmed; pass 2, 2026-12-13.)
  if (!panel || panel.closest("[hidden]")) return false;
  if (rankChanged) {
    const oldPositions = new Map(displayedRows.map((row) => [
      row.querySelector("[data-standing-team-id]")?.dataset.standingTeamId,
      row.getBoundingClientRect().top,
    ]));
    setStandingsCardExpanded(expanded, panel);
    panel.querySelectorAll(".season-standing-row").forEach((row) => {
      const id = row.querySelector("[data-standing-team-id]")?.dataset.standingTeamId;
      if (!id) return;
      const movement = update.previousRanks.get(id) - update.nextRanks.get(id);
      if (movement) showRowMovement(row, movement > 0 ? "up" : "down", Math.abs(movement));
      const previousTop = oldPositions.get(id);
      if (previousTop !== undefined) animateRowFromPreviousPosition(row, previousTop);
    });
    return true;
  }
  const rowsById = new Map(standingsRows(update.snapshot).map((row) => [String(row.team?.id || row.team_id || row.id || ""), row]));
  for (const rowNode of displayedRows) {
    const id = rowNode.querySelector("[data-standing-team-id]")?.dataset.standingTeamId;
    const row = rowsById.get(id);
    if (!row) continue;
    const conference = String(row.team?.conference || row.conference || "");
    const leader = standingsRows(update.snapshot).find((candidate) => String(candidate.team?.conference || candidate.conference || "") === conference);
    const gamesBack = leader ? ((Number(leader.wins || 0) - Number(row.wins || 0)) + (Number(row.losses || 0) - Number(leader.losses || 0))) / 2 : 0;
    const cells = rowNode.querySelectorAll(":scope > span");
    if (cells[0]) cells[0].textContent = String(update.nextRanks.get(id) || "");
    if (cells[2]) cells[2].textContent = `${Number(row.wins || 0)}-${Number(row.losses || 0)}`;
    if (cells[3]) cells[3].textContent = winPct(row.win_pct);
    if (cells[4]) cells[4].textContent = gamesBack <= 0 ? "—" : Number.isInteger(gamesBack) ? String(gamesBack) : gamesBack.toFixed(1).replace(/^0/, "");
  }
  // A sort other than seed (e.g. Win%) follows the updated numbers.
  if (typeof applyHouseSort === "function") panel.querySelectorAll("[data-house-table]").forEach(applyHouseSort);
  return false;
}

function updateRotationDuringSimulation(rotation) {
  const updates = Array.isArray(rotation) ? rotation : [];
  // Home's depth chart reads the roster rows: give them today's health and minutes, then let it redraw.
  if (teamLabel(state.data.dashboard?.team || state.dashboardTeam || userTeam()) === userTeam()) {
    const byId = new Map(rosterRows(state.data.dashboard || {}).map((row) => [String(row.id), row]));
    for (const update of updates) {
      const row = byId.get(String(update.id || ""));
      if (!row) continue;
      row.health = update.health;
      row.minutes_projection = update.minutes_projection;
      row.rotation_target_minutes = update.rotation_target_minutes;
      row.rotation_user_set = update.rotation_user_set;
      if (update.plan_minutes !== undefined) row.plan_minutes = update.plan_minutes;
      if (update.out_reason !== undefined) row.out_reason = update.out_reason;
      // The season line (points, rebounds, assists) moves with every day simmed.
      for (const key of ["games", "points_per_game", "rebounds_per_game", "assists_per_game"]) {
        if (update[key] !== undefined && update[key] !== null) row[key] = update[key];
      }
    }
  }
  const table = document.querySelector('[data-board-window="minutes"] .season-minutes-table');
  const cardRows = table ? [...table.querySelectorAll(":scope > .season-minute-row")] : [];
  for (const update of updates) {
    const id = String(update.id || "");
    if (!id) continue;
    const minutes = rotationOffPlan(update) ? 0 : rotationPlanMinutes(update);
    state.rotationDraft[id] = clampNumber(Number.isFinite(minutes) ? minutes : 0, 0, 48);
    if (update.rotation_user_set) state.rotationLockedPlayerIds.add(id);
    else state.rotationLockedPlayerIds.delete(id);
    const row = cardRows.find((item) => item.dataset.minuteRow === id);
    if (!row) continue;
    const injured = isPlayerInjured(update.health);
    const resting = playerIsResting({health:update.health}) || playerShutDown({health:update.health});
    row.classList.toggle("injured", injured);
    row.classList.toggle("resting", resting);
    const input = row.querySelector("[data-minute-player]");
    if (input) input.disabled = rotationOffPlan(update) || state.simulationRunning;
    const button = row.querySelector("button[data-dashboard-player-card]");
    if (button) {
      button.querySelectorAll(".season-injury-status").forEach((node) => node.remove());
      const markerRow = {id, name:button.dataset.playerName || "Player", health:update.health};
      const statusMarkup = playerInjuryStatusMarkup(markerRow) + playerRustMarkup(markerRow) + playerRestMarkup(markerRow);
      if (statusMarkup) {
        const template = document.createElement("template");
        template.innerHTML = statusMarkup;
        const motion = button.querySelector(".season-row-motion");
        for (const node of [...template.content.children]) button.insertBefore(node, motion || null);
      }
    }
    const fatigue = row.querySelector(".season-fatigue");
    if (fatigue) {
      const template = document.createElement("template");
      template.innerHTML = seasonFatigueCell({health:update.health});
      fatigue.replaceWith(template.content.firstElementChild);
    }
  }
  if (table) {
    syncRotationInputs(table);
    normalizeMinutesDomOrder(table);
  }
  globalThis.HomeDepth?.refresh?.();
}

function updateTeamSignalsDuringSimulation(identity) {
  if (teamLabel(state.data.dashboard?.team || state.dashboardTeam || userTeam()) !== userTeam()) return;
  const panel = document.querySelector('[data-board-window="signals"] .season-identity-signals');
  if (!panel) return;
  const metrics = identity?.metrics || {};
  const ranks = identity?.ranks || {};
  const count = Number(identity?.league_team_count || identity?.team_count || 30);
  for (const row of panel.querySelectorAll(".season-signal-row[data-team-signal-key]")) {
    const key = row.dataset.teamSignalKey;
    const rank = Number(ranks[key] || count);
    const width = clampNumber(((count - rank + 1) / Math.max(1, count)) * 100, 3, 100);
    const bar = row.querySelector("i > b");
    const rankLabel = row.querySelector("[data-team-signal-rank]");
    if (bar) {
      const color = performanceBarColor(width);
      bar.style.setProperty("--fill", `${width}%`);
      bar.style.setProperty("--bar-color", color);
      bar.style.setProperty("background-color", color, "important");
    }
    if (rankLabel) rankLabel.textContent = `#${rank}/${count}`;
    row.title = `${TeamRating.format(metrics[key])} team rating · ranked ${rank} of ${count}`;
  }
  state.data.dashboard ||= {};
  state.data.dashboard.team_identity = identity;
}

function updateOpponentDuringSimulation(opponent) {
  if (teamLabel(state.data.dashboard?.team || state.dashboardTeam || userTeam()) !== userTeam()) return;
  const game = opponent?.next_game;
  if (!opponent?.team || !game) return;
  // Never move the card back to a game this sim already finished.
  if (state.simulationCompletedGameIds?.has(String(game.game_id))) return;
  // While a W/L banner plays, the card stays on the finished game; the newest
  // opponent is applied when the banner ends.
  if (state.simulationOpponentResult) { state.simulationPendingOpponent = opponent; return; }
  opponent = simulationOpponentForDisplay(opponent);
  const signature = JSON.stringify([
    game.game_id, opponent.team?.id, opponent.record?.wins, opponent.record?.losses,
    (opponent.rotation || []).map((row) => [row.id, row.minutes_projection, row.health?.status, row.health?.days_left, row.display_ratings]),
    opponent.last_games?.[0]?.date,
  ]);
  if (signature === state.simulationOpponentSignature) return;
  state.simulationOpponentSignature = signature;
  state.data.dashboardOpponent = opponent;
  state.data.dashboard ||= {};
  state.data.dashboard.next_games = [game];
  renderSimulationOpponentPanel();
}

function renderSimulationOpponentPanel() {
  const panel = document.querySelector('[data-board-window="opponent"] .season-opponent-panel');
  if (!panel || panel.closest?.("[hidden]")) return;   // on no page now: held out of sight, drawn again at the sim's end
  panel.innerHTML = seasonOpponentCard(state.data.dashboard, userTeam());
  wireDashboardPlayerCards(panel);
  wireSeasonOpponentSorting(panel);
  wireSeasonOpponentInjuryTicker(panel);
}

// Earliest unplayed game for a team, skipping games finished during this sim.
function nextScheduledTeamGame(games, {completedIds = new Set(), afterDate = "", involvesTeam = () => true} = {}) {
  return [...(games || [])]
    .filter((game) => {
      const date = String(game?.date || "").slice(0, 10);
      if (!date || date < String(afterDate || "").slice(0, 10)) return false;
      if (completedIds.has(String(game.game_id || ""))) return false;
      if (game.status === "simulated" || game.result || (game.home_score != null && game.away_score != null)) return false;
      return involvesTeam(game);
    })
    .sort((left, right) => String(left.date).localeCompare(String(right.date)))[0] || null;
}

// Called when a W/L banner ends and the sim has not yet streamed the next
// opponent's full card: show the next scheduled game from the schedule data
// already loaded, or a waiting state. The next live update fills in the rest.
function showSimulationNextOpponentPreview(afterDate) {
  const viewed = userTeam();
  if (teamLabel(state.data.dashboard?.team || state.dashboardTeam || viewed) !== viewed) return;
  const calendar = state.data.dashboardCalendar || {};
  const next = nextScheduledTeamGame([...(state.simulationUpcomingGames || []), ...(calendar.games || calendar.calendar || [])], {
    completedIds: state.simulationCompletedGameIds || new Set(),
    afterDate,
    involvesTeam: (game) => [seasonGameTeamLabel(game, "home"), seasonGameTeamLabel(game, "away")].includes(viewed),
  });
  const opponentLabel = next ? seasonGameOpponent(next, viewed) : "";
  const standing = opponentLabel ? standingsRows(state.data.dashboardStandings).find((row) => teamLabel(row.team) === opponentLabel) : null;
  state.simulationOpponentSignature = "";
  state.data.dashboard ||= {};
  state.data.dashboard.next_games = next ? [{...next, is_home: next.is_home ?? seasonGameTeamLabel(next, "home") === viewed}] : [];
  state.data.dashboardOpponent = {
    pending: true,
    team: opponentLabel ? (standing?.team || state.teams.find((team) => teamLabel(team) === opponentLabel) || opponentLabel) : null,
    record: standing ? {wins: standing.wins, losses: standing.losses} : {},
    rotation: [],
    last_games: [],
  };
  renderSimulationOpponentPanel();
}

function finishSimulationOpponentResult(hold) {
  hold.banner?.remove();
  if (state.simulationOpponentResult === hold) {
    state.simulationOpponentResult = null;
    const pending = state.simulationPendingOpponent;
    state.simulationPendingOpponent = null;
    // After the sim ends, the final dashboard snapshot is the authority.
    if (state.simulationRunning && !hold.final) {
      if (pending) updateOpponentDuringSimulation(pending);
      else showSimulationNextOpponentPreview(hold.date);
    }
  }
  hold.resolve?.();
}

const DISPLAY_RATING_ANCHORS = [
  [1, 25], [20, 36], [30, 48], [40, 60], [50, 70],
  [60, 80], [70, 88], [80, 95], [90, 98], [99, 99],
];

function displayRatingValue(value) {
  if (value === null || value === undefined || value === "") return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  const raw = clampNumber(numeric, 1, 99);
  for (let index = 1; index < DISPLAY_RATING_ANCHORS.length; index += 1) {
    const [highRaw, highDisplay] = DISPLAY_RATING_ANCHORS[index];
    const [lowRaw, lowDisplay] = DISPLAY_RATING_ANCHORS[index - 1];
    if (raw <= highRaw) {
      const share = (raw - lowRaw) / Math.max(0.001, highRaw - lowRaw);
      return Math.round(clampNumber(lowDisplay + share * (highDisplay - lowDisplay), 1, 99) * 10) / 10;
    }
  }
  return 99;
}

function simulationOpponentForDisplay(opponent) {
  return {
    ...opponent,
    rotation: (opponent.rotation || []).map((row) => {
      const cachedRatings = state.simulationPlayerRatingsById?.get(String(row.id || row.player_id || ""));
      if (cachedRatings) return {...row, display_ratings:cachedRatings};
      if (row.display_ratings || !row.attributes) return row;
      const attributes = row.attributes || {};
      const displayRatings = Object.fromEntries(Object.entries(attributes)
        .map(([key, value]) => [key, displayRatingValue(value)])
        .filter(([, value]) => value !== null));
      return Object.keys(displayRatings).length ? {...row, display_ratings:displayRatings} : row;
    }),
  };
}

function simulationOpponentResult(event, userTeamId) {
  const game = event?.game;
  const home = Number(game?.home_score);
  const away = Number(game?.away_score);
  if (!game?.game_id || !userTeamId || !Number.isFinite(home) || !Number.isFinite(away) || home === away) return null;
  const userIsHome = String(game.home_team_id) === String(userTeamId);
  if (!userIsHome && String(game.away_team_id) !== String(userTeamId)) return null;
  const score = userIsHome ? home : away;
  const opponentScore = userIsHome ? away : home;
  return {
    result: score > opponentScore ? "W" : "L",
    score,
    opponentScore,
    opponentId: userIsHome ? game.away_team_id : game.home_team_id,
  };
}

function showSimulationOpponentResult(event) {
  const outcome = simulationOpponentResult(event, state.home?.save?.user_team?.id);
  if (!outcome) return false;
  // A banner still playing for an earlier game ends now, so this result lands
  // on its own opponent rather than the previous one.
  if (state.simulationOpponentResult && state.simulationOpponentResult.gameId !== String(event.game.game_id)) {
    finishSimulationOpponentResult(state.simulationOpponentResult);
  }
  state.simulationCompletedGameIds?.add(String(event.game.game_id));
  const frame = document.querySelector('[data-board-window="opponent"]');
  const panel = frame?.querySelector(".season-opponent-panel");
  const table = panel?.querySelector(".season-opponent-table");
  if (!table || frame.dataset.resultGameId === String(event.game.game_id)) return false;
  // Only a card on screen shows the banner and holds the end of the sim for it. The opponent card is on no page now,
  // and its unseen banner held every sim whose last day had your game for up to 1.5 s (pass 3, 2026-12-14).
  if (frame.closest?.("[hidden]") || (frame.getClientRects && !frame.getClientRects().length)) return false;
  frame.dataset.resultGameId = String(event.game.game_id);
  const userLabel = teamLabel(state.home?.save?.user_team || userTeam());
  const opponent = teamLabel(state.teams.find((team) => team.id === outcome.opponentId) || outcome.opponentId);
  panel.querySelector(".season-simulation-result-banner")?.remove();
  const banner = document.createElement("div");
  banner.className = `season-simulation-result-banner ${outcome.result === "W" ? "is-win" : "is-loss"}`;
  banner.setAttribute("role", "status");
  banner.setAttribute("aria-live", "polite");
  banner.innerHTML = `<strong>${outcome.result}</strong><span>${escapeHtml(userLabel)} ${outcome.score} <i>·</i> ${escapeHtml(opponent)} ${outcome.opponentScore}</span><small>FINAL</small>`;
  table.append(banner);
  const hold = {gameId:String(event.game.game_id), date:String(event.date || ""), banner, final:false};
  hold.done = new Promise((resolve) => { hold.resolve = resolve; });
  state.simulationOpponentResult = hold;
  // Matches the 1500ms banner animation in card-board.css.
  window.setTimeout(() => finishSimulationOpponentResult(hold), 1500);
  return true;
}

function captureTeamSignalBars() {
  const panel = document.querySelector('[data-board-window="signals"] .season-identity-signals');
  if (!panel) return null;
  return Object.fromEntries([...panel.querySelectorAll(".season-signal-row[data-team-signal-key]")].map((row) => {
    const bar = row.querySelector("i > b");
    return [row.dataset.teamSignalKey, {
      fill: bar ? getComputedStyle(bar).width : "0px",
      color: bar ? getComputedStyle(bar).backgroundColor : "#73838b",
    }];
  }));
}

function animateTeamSignalsFrom(previous) {
  if (!previous || GameSimulation.reducedMotion()) return;
  const panel = document.querySelector('[data-board-window="signals"] .season-identity-signals');
  if (!panel) return;
  for (const row of panel.querySelectorAll(".season-signal-row[data-team-signal-key]")) {
    const prior = previous[row.dataset.teamSignalKey];
    const bar = row.querySelector("i > b");
    if (!prior || !bar) continue;
    const parentWidth = bar.parentElement?.clientWidth || 1;
    const priorPercent = clampNumber((parseFloat(prior.fill) / parentWidth) * 100, 0, 100);
    bar.style.transition = "none";
    bar.style.setProperty("--fill", `${priorPercent}%`);
    bar.style.setProperty("--bar-color", prior.color);
    bar.style.setProperty("background-color", prior.color, "important");
    void bar.offsetWidth;
  }
  requestAnimationFrame(() => {
    panel.querySelectorAll(".season-signal-row[data-team-signal-key] > i > b").forEach((bar) => bar.style.removeProperty("transition"));
    updateTeamSignalsDuringSimulation(state.data.dashboard?.team_identity || {});
  });
}

// Minutes rows follow the table's sort (minutes by default) through the shared house-table comparator. While a
// slider is being dragged, rows stay put (no row moves under the pointer); they settle when it is released.
function minutesRowsInSortOrder(table, rows) {
  const minutesRows = rows.filter((row) => row.matches?.("[data-house-row]") ?? true);
  if (typeof HouseTable !== "object") return minutesRows;
  return houseOrderedRows("minutes", minutesRows);
}

function reorderMinutesTable(table) {
  const rows = table ? [...table.querySelectorAll(":scope > .season-minute-row")] : [];
  if (rows.length < 2 || table.dataset.houseDragging) return;
  const previousTops = new Map(rows.map((row) => [row, row.getBoundingClientRect().top]));
  const previousOrder = new Map([...rows].sort((left, right) => previousTops.get(left) - previousTops.get(right)).map((row, index) => [row, index]));
  const ordered = minutesRowsInSortOrder(table, rows);
  ordered.forEach((row, index) => { row.style.gridRow = String(index + 2); });
  ordered.forEach((row, index) => {
    const previousIndex = previousOrder.get(row);
    if (previousIndex !== index) showRowMovement(row, index < previousIndex ? "up" : "down", Math.abs(previousIndex - index));
    animateRowFromPreviousPosition(row, previousTops.get(row));
  });
  if (typeof HouseTable === "object") {
    HouseTable.stripe(ordered);
    houseMarkTable(table);
  }
}

function normalizeMinutesDomOrder(table) {
  if (!table) return;
  const rows = minutesRowsInSortOrder(table, [...table.querySelectorAll(":scope > .season-minute-row")]);
  if (typeof HouseTable === "object") {
    HouseTable.placeRows(table, rows);
    houseMarkTable(table);
  } else rows.forEach((row) => { row.style.gridRow = ""; table.append(row); });
  // The two-way places (players-table.js) stay under the standard players.
  table.querySelectorAll(":scope > .players-section, :scope > .players-extra-row").forEach((row) => table.append(row));
}

function showRowMovement(row, direction, places = 1) {
  const indicator = row.querySelector(".season-row-motion");
  if (!indicator) return;
  window.clearTimeout(indicator._movementTimer);
  indicator.className = `season-row-motion ${direction}`;
  indicator.textContent = `${direction === "up" ? "↑" : "↓"}${places > 1 ? places : ""}`;
  indicator.title = `Moved ${direction} ${places} ${places === 1 ? "place" : "places"}`;
  indicator.hidden = false;
  indicator._movementTimer = window.setTimeout(() => { indicator.hidden = true; }, 1200);
}

function animateRowFromPreviousPosition(row, previousTop) {
  if (previousTop === undefined || GameSimulation.reducedMotion() || typeof row.animate !== "function") return;
  const delta = previousTop - row.getBoundingClientRect().top;
  if (Math.abs(delta) < 1) return;
  row.getAnimations().forEach((animation) => animation.cancel());
  row.animate([{transform:`translateY(${delta}px)`},{transform:"translateY(0)"}], {duration:320, easing:"cubic-bezier(.2,.75,.25,1)"});
}

// Season slideshows (season-slideshow.js draws them; season_slides.py builds them). Each opens by itself once:
// the year-end recap after the champion screen, the preseason outlook at the start of a season. Settings and the
// command palette reopen them.
function seasonSlideshowsAvailable() {
  return state.home?.save?.season_slideshow?.available || [];
}

async function openSeasonSlideshow(kind, season, {auto = false} = {}) {
  if (!state.currentSave || !window.SeasonSlideshow || window.SeasonSlideshow.isOpen()) return false;
  state.slideshowOpening = true;
  const savePath = state.currentSave;
  try {
    const response = await action("season_slideshow", {...savePayload(), kind, season});
    if (state.home?.save) state.home.save.season_slideshow = {pending: response.pending, available: response.available};
    if (state.tutorial || window.SeasonSlideshow.isOpen()) return false;
    if (state.modal) {
      // Opening by itself waits for the open window (it will try again when that closes); a requested one replaces it.
      if (auto) { state.seasonSlideshowAutoKeys?.delete(`${state.currentSave}:${kind}:${season}`); return false; }
      closeAllModals();
    }
    // The first slide is up as soon as the slideshow's own answer is: today's scouting read for the prospects slide
    // (a second look-up, about 0.9 s) fills that slide in place when it arrives (pass 4, 2026-12-14: the whole
    // slideshow waited for it before showing anything).
    const slides = kind === "outlook" ? outlookSlidesFor(response.slideshow?.slides) : null;
    if (state.currentSave !== savePath) return false;  // left for save selection while it loaded
    const shown = window.SeasonSlideshow.present(kind === "outlook" ? {...response.slideshow, slides} : response.slideshow);
    if (shown && kind === "outlook") {
      addProspectWatchScouting(slides, response.slideshow?.season).then((scouted) => {
        const was = (slides || []).find((row) => row.key === "prospects"), now = (scouted || []).find((row) => row.key === "prospects");
        if (!was || !now || was === now || state.currentSave !== savePath) return;
        Object.assign(was, now);
        window.SeasonSlideshow.redrawIfOn?.("prospects");
      }).catch(() => {});
    }
    if (shown && auto) {
      // Opens once: recorded as soon as it is on screen, so a reload or a later sim does not bring it back.
      const seen = await action("season_slideshow_seen", {...savePayload(), kind, season: response.slideshow?.season || season});
      if (state.home?.save) state.home.save.season_slideshow = {pending: seen.pending, available: seen.available};
    }
    return shown;
  } finally {
    state.slideshowOpening = false;
  }
}

function openLatestSeasonSlideshow(kind) {
  const row = seasonSlideshowsAvailable().find(item => item.kind === kind);
  openSeasonSlideshow(kind, row?.season || state.home?.save?.season).catch(error => showToast(error.message || "Could not open the slideshow.", true));
}

function maybeOpenSeasonSlideshow() {
  const pending = state.home?.save?.season_slideshow?.pending;
  if (!pending || !state.currentSave || state.slideshowOpening || window.SeasonSlideshow?.isOpen()) return;
  // During a fantasy draft the game refuses the slideshow (a red message after the welcome); it opens afterwards.
  if (String(state.home?.save?.phase || "") === "fantasy_draft") return;
  if (state.modal || state.tutorial || state.simulationRunning || state.hydrating || state.multiplayer?.session) return;
  if (welcomeDue()) return;   // the Welcome first; the outlook opens when it ends
  state.seasonSlideshowAutoKeys ||= new Set();
  const key = `${state.currentSave}:${pending.kind}:${pending.season}`;
  if (state.seasonSlideshowAutoKeys.has(key)) return;
  state.seasonSlideshowAutoKeys.add(key);
  openSeasonSlideshow(pending.kind, pending.season, {auto:true}).catch(error => showToast(error.message || "Could not open the slideshow.", true));
}

window.addEventListener("season-slideshow-closed", () => {
  queueOnboarding();
});

function maybeCelebrateChampion() {
  if (!state.home?.save?.postseason_exit_required || state.simulationRunning || state.hydrating || state.modal || state.tutorial) return;
  const key = `nbaGmChampionCelebrated:${state.currentSave}:${state.home.save.season}`;
  state.championCelebratedKeys ||= new Set();
  if (state.championCelebratedKeys.has(key)) return;
  try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key,'1'); } catch {}
  state.championCelebratedKeys.add(key);
  window.CardBoard?.open('phase-playoffs-bracket');
  const champion = teamLabel(state.data.playoffs?.champion || state.home.save.playoff_champion_team_id);
  const confettiColors = ['#bd922e','#e2c66c','#a74a51','#607f99','#f0e6ca'];
  const confetti = Array.from({length:30},(_,index)=>{
    const x=(index*37+11)%100;
    const drift=(index*19)%65-32;
    const spin=(index*53)%500-250;
    return `<i class="champion-confetti-piece" style="--x:${x}%;--delay:${(index%9)*42}ms;--drift:${drift}px;--spin:${spin}deg;--confetti-color:${confettiColors[index%confettiColors.length]}"></i>`;
  }).join('');
  globalThis.GameSound?.play("champion");
  state.modal = {kind:'champion',title:'NBA Champions',body:`<section class="champion-celebration"><div class="champion-confetti" aria-hidden="true">${confetti}</div><img class="champion-trophy" src="/assets/header-art/exports/trophy-press-ink.png" alt="Championship trophy"/><h2>${escapeHtml(dashboardTeamName(champion) || champion)}</h2><p>${escapeHtml(state.home.save.season)} NBA Champions</p></section>`};
  renderModal();
}

function tradeDeadlineDate() {
  const current = String(state.home?.save?.current_date || "");
  const startYear = Number(current.slice(0, 4)) - (Number(current.slice(5, 7)) < 7 ? 1 : 0);
  return state.home?.trade_deadline?.date || `${startYear + 1}-02-05`;
}

function tradeDeadlineAcknowledgmentKey(deadline) {
  const save = String(state.currentSave || "active-save");
  return `nbaGmTradeDeadlineAcknowledged:${encodeURIComponent(save)}:${deadline}`;
}

function hasAcknowledgedTradeDeadline(deadline) {
  if (state.tradeDeadlineAcknowledgedSave === state.currentSave
      && state.tradeDeadlineAcknowledgedDate === deadline) return true;
  try { return localStorage.getItem(tradeDeadlineAcknowledgmentKey(deadline)) === "1"; }
  catch { return false; }
}

function acknowledgeTradeDeadline(deadline) {
  if (!deadline) return;
  state.tradeDeadlineAcknowledgedSave = state.currentSave;
  state.tradeDeadlineAcknowledgedDate = deadline;
  try { localStorage.setItem(tradeDeadlineAcknowledgmentKey(deadline), "1"); }
  catch { /* Keep this session's confirmation if browser storage is unavailable. */ }
}

function tradeDeadlineCalendarNotice(month) {
  const deadline = tradeDeadlineDate();
  if (deadline.slice(0, 7) !== month) return "";
  const today = state.home?.save?.current_date === deadline;
  return `<div class="trade-deadline-calendar-notice"${today ? ' role="status"' : ""}><strong>Trade deadline${today ? " · Today" : ""}</strong><span>${escapeHtml(formatWrittenDate(deadline))}</span></div>`;
}

function showTradeDeadlinePrompt(checkpoint = {}, payload = {}) {
  if (!checkpoint.date && state.modal?.kind === "tradeDeadline") return;
  const deadline = checkpoint.date || tradeDeadlineDate();
  if (hasAcknowledgedTradeDeadline(deadline)) return;
  // Home first, then the window (user, 2026-12-07: it should ask, not just stop).
  if (firstRunLayout()) { globalThis.CardPages?.landHome?.(); globalThis.GameSound?.play("must"); }
  state.tradeDeadlineAsked = `${state.currentSave}|${deadline}`;
  const followingDay = new Date(`${deadline}T00:00:00Z`);
  followingDay.setUTCDate(followingDay.getUTCDate() + 1);
  const target = checkpoint.requested_to_date > deadline ? checkpoint.requested_to_date : followingDay.toISOString().slice(0, 10);
  const resume = {...payload, to_date:target, next_event:false, checkpoint_days:payload.checkpoint_days || 31, trade_deadline_confirmed:deadline};
  delete resume.days;
  state.modal = {
    kind:"tradeDeadline", title:"Trade Deadline", subtitle:"", deadlineResume:resume,
    body:`<section class="trade-deadline-prompt"><strong class="trade-deadline-prompt-date">${escapeHtml(formatWrittenDate(deadline))}</strong><h3>Today is the trade deadline</h3><p>Last chance to deal this season.</p><div class="trade-deadline-prompt-actions"><button type="button" class="ui-command" data-enter-trade-deadline>Pause and trade</button><button type="button" class="ui-command" data-sim-through-deadline>Sim through</button></div></section>`,
  };
  renderModal();
}

// A sim that ends on deadline day (or a save opened on it) has no stop to report, so the question is asked here, once.
function maybeShowTradeDeadline() {
  const deadline = tradeDeadlineDate();
  const save = state.home?.save;
  if (state.modal || state.simulationRunning || save?.phase !== "regular_season" || save.current_date !== deadline) return;
  if (state.tradeDeadlineAsked === `${state.currentSave}|${deadline}` || state.multiplayer?.league?.status === "active") return;
  showTradeDeadlinePrompt();
}

function postseasonBoundaryDate() {
  const season = String(state.home?.save?.season || "");
  const current = String(state.home?.save?.current_date || "");
  const start = Number(season.slice(0, 4)) || (Number(current.slice(0, 4)) - (Number(current.slice(5, 7)) < 7 ? 1 : 0));
  return `${start + 1}-04-13`;
}

function postseasonReviewKey(date) {
  return `nbaGmPostseasonReviewed:${encodeURIComponent(state.currentSave || "active-save")}:${date}`;
}

function hasReviewedPostseason(date) {
  if (state.postseasonReviewedSave === state.currentSave && state.postseasonReviewedDate === date) return true;
  try { return localStorage.getItem(postseasonReviewKey(date)) === "1"; } catch { return false; }
}

// A stop the game makes by itself (pages layout): back to Home, one line saying why.
function landHomeForStop(message) {
  globalThis.CardPages?.landHome?.();
  globalThis.GameSound?.play("must");
  showToast(message);
}

function showPostseasonPrompt(checkpoint) {
  if (firstRunLayout()) {
    // Pages layout: Home shows the postseason and its button; the bracket has its own page.
    state.postseasonReviewedSave = state.currentSave;
    state.postseasonReviewedDate = checkpoint.date;
    try { localStorage.setItem(postseasonReviewKey(checkpoint.date), "1"); } catch {}
    return landHomeForStop("The regular season is over. The postseason is next.");
  }
  state.modal = {
    kind:"postseason", title:"Regular Season Complete", subtitle:"", postseasonBoundary:checkpoint.date,
    body:`<section class="trade-deadline-prompt"><strong class="trade-deadline-prompt-date">${escapeHtml(formatWrittenDate(state.home?.save?.current_date || checkpoint.date))}</strong><p>The regular season is over. The sim is paused before postseason games begin.</p><p>Review the bracket, including the play-in, then choose a sim command to continue.</p><div class="trade-deadline-prompt-actions"><button type="button" class="ui-command" data-review-postseason>Review Bracket</button></div></section>`,
  };
  renderModal();
}

async function ensureStartingFiveReadyForAdvance() {
  const user = userTeam();
  if (!user) return true;
  let dash = state.data.statusDashboard;
  if (!dash) {
    dash = await action("team_dashboard", { ...savePayload(), team: user });
    state.data.statusDashboard = dash;
    if (state.view === "dashboard" && (!state.dashboardTeam || state.dashboardTeam === user)) {
      state.data.dashboard = dash;
    }
  }

  const rows = rosterRows(dash);
  const saved = savedStartingFiveMap(rows, dash);
  const savedComplete = startingMapComplete(saved);
  const isUserDashboard =
    state.view === "dashboard" &&
    teamLabel((state.data.dashboard || dash || {}).team || state.dashboardTeam || user) === user;

  if (isUserDashboard) {
    ensureStartingDraft(rows);
    if (!startingMapComplete(state.startingDraft)) {
      await showStartingFiveAdvanceBlock("Set a complete Starting 5 before simming.");
      return false;
    }
    if (startingDraftChanged(rows)) {
      await showStartingFiveAdvanceBlock("Press Set to save your Starting 5 before simming.");
      return false;
    }
  }

  if (!savedComplete) {
    await showStartingFiveAdvanceBlock("Set a complete Starting 5 before simming.");
    return false;
  }
  return true;
}

async function showStartingFiveAdvanceBlock(message) {
  state.view = "dashboard";
  state.dashboardTeam = userTeam();
  syncNavActive();
  await ensureViewData(true);
  render();
  showToast(message, true);
}

function advanceToMilestone(kind) {
  if (!state.currentSave) return showToast("Create or select a save first.", true);
  const season = state.home?.save?.season || "";
  const startYear = Number(String(season).slice(0, 4)) || Number(String(state.home?.save?.current_date || "").slice(0, 4)) || 2025;
  const target = kind === "deadline" ? `${startYear + 1}-02-05` : `${startYear + 1}-04-15`;
  return advance({ to_date: target, checkpoint_days: 31 });
}

