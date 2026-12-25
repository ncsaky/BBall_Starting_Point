// This client owns interaction and presentation only. Basketball legality,
// simulation, and save mutations must remain behind the Python action API.
const state = {
  busy: false,
  busyDepth: 0,
  teams: [],
  saves: [],
  currentSave: "",
  home: null,
  view: "dashboard",
  dashboardTab: "overview",
  dashboardTeam: "",
  dashboardStandingsConference: "",
  dashboardOpponentSort: { key: "overall", direction: "desc" },
  tableSorts: {},
  calendarMonth: "",
  expandedContractSeason: "",
  rotationDraft: {},
  rotationDraftDate: null,
  rotationLockedPlayerIds: new Set(),
  sorts: {},
  leagueTab: "standings",
  leagueStat: "points",
  leagueTrait: "overall",
  playoffStatsSort: { key: "points_per_game", direction: "desc" },
  draftPresentationStage: "",
  draftPresentationKey: "",
  draftBoardFilter: "available",
  draftBoardSort: { key: "consensus", direction: "asc" },
  dashboardProspectSort: { key: "rank", direction: "asc" },
  selectedDraftProspect: "",
  draftSelectionPickKey: "",
  draftLedgerCenteredKey: "",
  draftPlaybackRunning: false,
  draftPlaybackReveal: null,
  tradeTab: "builder",
  tradePartner: "",
  tradeAssetFilters: { from: "all", to: "all" },
  selectedFrom: [],
  selectedTo: [],
  tradeCandidate: null,
  tradeResults: [],
  tradeSearchCompleted: false,
  selectedFreeAgent: null,
  freeAgentCompareIds: [],
  freeAgentCompareMode: false,
  freeAgentMarketSort: { key: "overall", direction: "desc" },
  freeAgentMarketScope: "market",
  freeAgentShortlistIds: [],
  freeAgentFiltersOpen: false,
  freeAgentMarketFilters: { search: "", position: "all", minOverall: "", maxAge: "", afford: false },
  freeAgentOfferDrafts: {},
  freeAgentOfferResults: {},
  freeAgencyWireFilter: "all",
  playerCardDetails: {},
  clipboardPlayerCards: [],
  clipboardPlayerCardSequence: 0,
  staffSlot: "",
  selectedStaff: null,
  modal: null,
  tutorial: null,
  tutorialReturnFocus: null,
  tutorialStartTimer: null,
  playerFinder: null,
  latestPlayerFinder: null,   // {saveId, payload}: the league list Today last loaded (home-front.js), reused by sims
  data: {},
  startingDraft: null,
  startingSavedSignature: "",
  startingPickerSlot: null,
  developmentPlayerIds: [],
  developmentSelectionTouched: false,
  developmentSeenSignature: "",
  developmentNewSignature: "",
  dashboardContractView: "table",
  dashboardLeaguePanel: "wire",
  dashboardFreeAgentMode: "upcoming",
  dashboardWorkspace: "roster",
  dashboardIntelPanel: "profile",
  frontOfficeOpen: false,
  selectedFantasyPlayer: "",
  simulationProcessedGames: new Set(),
  simulationRunning: false,
  simulationPlayerRatingsById: null,
  simulationId: "",
  simulationOfferIds: new Set(),
  simulationOfferCount: 0,
  simulationStopRequested: false,
  tradeDeadlineAcknowledgedSave: "",
  tradeDeadlineAcknowledgedDate: "",
  postseasonReviewedSave: "",
  postseasonReviewedDate: "",
  fantasySearch: "",
  fantasyPosition: "all",
  fantasyBoardScrollTop: 0,
  dashboardExperience: "unified",
  journeyChapter: "today",
  journeyObserver: null,
  hydrating: false,
  multiplayer: {
    session: null,
    league: null,
    manager: null,
    humanTradeOffers: [],
    lastSequence: 0,
    pollTimer: null,
    pollInFlight: false,
  },
};



const els = {};
const LAST_SAVE_KEY = "nbaGmLastSave";
const DASHBOARD_EXPERIENCE_KEY = "nbaGmDashboardExperience";
const MULTIPLAYER_SESSION_KEY = "nbaGmMultiplayerSession";
const BOARD_THEME_KEY = "nbaGmBoardTheme";
// Board background themes (Settings > Board). Slate is the default; the others are kept as choices.
const BOARD_THEMES = [["slate", "Slate blue"], ["charcoal", "Warm charcoal"], ["cream", "Cream paper"]];
function boardTheme() {
  let saved = "";
  try { saved = localStorage.getItem(BOARD_THEME_KEY) || ""; } catch {}
  return BOARD_THEMES.some(([key]) => key === saved) ? saved : "slate";
}
function applyBoardTheme(theme = boardTheme()) {
  document.documentElement.dataset.boardTheme = theme;
}
applyBoardTheme();
// Look choices in Settings (round 4): the glass style and the font. Each is a data attribute on <html>; the CSS in
// glass-clear.css and fonts.css reads it. Rating and role colours depend on the glass, so a change re-renders.
// Round 5: one glass look only (the light Frosted option is gone); the font default is Helvetica Neue.
const UI_LOOK_SETTINGS = {
  glass: { key: "nbaGmGlass", label: "Glass", fallback: "clear", options: [["clear", "Clear"]] },
  font: { key: "nbaGmFont", label: "Font", fallback: "helvetica", options: [["helvetica", "Helvetica Neue"], ["modern", "SF Pro"], ["rounded", "Rounded"], ["avenir", "Avenir Next"], ["classic", "Classic (Tahoma)"]] },
  // Round 6: the user couldn't pick one button style, so all four are offered.
  buttons: { key: "nbaGmButtons", label: "Buttons", fallback: "pill", options: [["pill", "Glass pill"], ["solid", "Solid pill"], ["square", "Rounded square"], ["segmented", "Segmented"]] },
  // The arena picture behind the glass drifts slowly and leans with the page (arena.js; user, 2026-11-26).
  motion: { key: "nbaGmBackgroundMotion", label: "Background movement", fallback: "on", options: [["off", "Off"], ["on", "On"]] },
};
const UI_LOOK_DATASET = { glass: "glass", font: "uiFont", buttons: "uiButtons", motion: "uiMotion" };
function uiLook(name) {
  const setting = UI_LOOK_SETTINGS[name];
  let saved = "";
  try { saved = localStorage.getItem(setting.key) || ""; } catch {}
  return setting.options.some(([key]) => key === saved) ? saved : setting.fallback;
}
function applyUiLooks() {
  for (const name of Object.keys(UI_LOOK_SETTINGS)) document.documentElement.dataset[UI_LOOK_DATASET[name]] = uiLook(name);
}
function clearGlass() { return document.documentElement.dataset.glass === "clear"; }
applyUiLooks();
// Settings > Card transparency (playtest 2026-11-24): how much of the board shows through windows, pop-ups and slides.
// 100 is the bare glass; lower values lay a darker fill under the content. jfresh.css reads --card-fill (0 to 0.86).
const CARD_CLEAR_KEY = "nbaGmCardClear", CARD_CLEAR_MIN = 10, CARD_CLEAR_DEFAULT = 60;
function cardTransparency() {
  let saved = null;
  try { saved = localStorage.getItem(CARD_CLEAR_KEY); } catch {}
  const value = saved === null || saved === "" ? NaN : Number(saved);
  return Number.isFinite(value) ? Math.max(CARD_CLEAR_MIN, Math.min(100, value)) : CARD_CLEAR_DEFAULT;
}
function applyCardTransparency(value = cardTransparency()) {
  document.documentElement.style?.setProperty("--card-fill", ((100 - value) * 0.0096).toFixed(3));
}
applyCardTransparency();
const MULTIPLAYER_MUTATIONS = new Set([
  "apply_contract",
  "submit_extension_offer",
  "apply_trade",
  "apply_trade_candidate",
  "draft_apply_current",
  "draft_accept_offer",
  "fantasy_draft_pick",
  "fantasy_draft_watchlist",
  "fire_staff",
  "hire_staff",
  "set_training_focus",
  "negotiate_staff",
  "respond_user_trade_offer",
  "resolve_staff_retention",
  "set_rotation_minutes",
  "coach_handover",
  "set_minutes_plan",
  "set_player_rest",
  "set_rest_override",
  "set_starting_five",
  "set_team_wants",
  "acknowledge_team_wants",
  "submit_free_agent_offer",
  "renounce_cap_hold",
  "decide_option",
  "qualifying_offer",
  "waive_player",
]);
const DEVELOPMENT_LINE_LIMIT = 9;
const MULTIPLAYER_LOCAL_ACTIONS = new Set(["teams", "list_saves", "create_save", "runtime_status", "diagnostic_runtime", "export_save", "restore_save", "recover_save", "problem_report"]);
const TEAM_BRAND_COLORS = {
  ATL: ["#E03A3E", "#C1D32F"], BKN: ["#FFFFFF", "#6B7075"], BOS: ["#007A33", "#BA9653"],
  CHA: ["#1D1160", "#00788C"], CHI: ["#CE1141", "#000000"], CLE: ["#860038", "#FDBB30"],
  DAL: ["#00538C", "#B8C4CA"], DEN: ["#0E2240", "#FEC524"], DET: ["#C8102E", "#1D42BA"],
  GSW: ["#1D428A", "#FFC72C"], HOU: ["#CE1141", "#C4CED4"], IND: ["#002D62", "#FDBB30"],
  LAC: ["#C8102E", "#1D428A"], LAL: ["#552583", "#FDB927"], MEM: ["#5D76A9", "#12173F"],
  MIA: ["#98002E", "#F9A01B"], MIL: ["#00471B", "#EEE1C6"], MIN: ["#0C2340", "#78BE20"],
  NOP: ["#0C2340", "#C8102E"], NYK: ["#006BB6", "#F58426"], OKC: ["#007AC1", "#EF3B24"],
  ORL: ["#0077C0", "#C4CED4"], PHI: ["#006BB6", "#ED174C"], PHX: ["#1D1160", "#E56020"],
  POR: ["#E03A3E", "#A7A9AC"], SAC: ["#5A2D81", "#63727A"], SAS: ["#C4CED4", "#8A8D8F"],
  TOR: ["#CE1141", "#B4975A"], UTA: ["#002B5C", "#F9A01B"], WAS: ["#002B5C", "#E31837"],
};



document.addEventListener("DOMContentLoaded", () => {
  for (const id of [
    "startupSaveSelect",
    "startupRefreshSaves",
    "startupLoadSave",
    "startupSaveHealth",
    "startupSaveMessage",
    "startupExportSave",
    "startupRecoverSave",
    "startupVersions",
    "startupVersionSelect",
    "startupRestoreVersion",
    "startupRestoreSave",
    "startupRestoreName",
    "startupRestoreFile",
    "teamSelect",
    "startupTeamWheel",
    "startupTeamSelectedLogo",
    "startupTeamSelectedFallback",
    "startupTeamSelectedName",
    "gameModeSelect",
    "saveName",
    "gmName",
    "ownerJobSelect",
    "speakUpSelect",
    "createSave",
    "nav",
    "startupScreen",
    "content",
    "toast",
    "modalRoot",
    "gameTutorial",
    "multiplayerBar",
    "multiplayerLobby",
    "multiplayerName",
    "multiplayerLeagueName",
    "multiplayerCode",
    "multiplayerCreate",
    "multiplayerJoin",
  ]) {
    els[id] = document.getElementById(id);
  }
  wireEvents();
  GameInterface.init({
    commands: gameCommands,
    busy: () => state.busy || state.hydrating,
    modal: () => state.modal,
    closeModal,
    error: error => showToast(error.message || String(error), true),
  });
  init();
});

function gameCommands() {
  const ready = () => Boolean(state.currentSave && !state.hydrating);
  const navigate = (view) => async () => {
    closeAllModals();
    if (["staff", "calendar", "draft", "playoffs", "freeagents", "freeagency"].includes(view)) return openClipboardWindow(view);
    state.view = view;
    await ensureViewData();
    render();
  };
  const click = selector => () => GameInterface.findControl(selector, {includeHidden:true})?.click();
  const available = selector => () => ready() && Boolean(GameInterface.findControl(selector, {includeHidden:true}));
  const commands = [
    {label:"This season", keys:"g h", run:navigate("dashboard"), available:ready},
    {label:"Cards gallery", keys:"g c", run:click(".card-board-gallery-toggle"), available:available(".card-board-gallery-toggle")},
    {label:"Switch windows", keys:"g w", run:click("[data-window-switcher-open]"), available:available("[data-window-switcher-open]")},
    {label:"Snap cards", keys:"g r", run:click("[data-board-snap]"), available:available("[data-board-snap]")},
    {label:"Trade builder", keys:"g t", run:() => openTradeRoomModal("builder"), available:() => ready() && ["trades","draft_trades"].some(a => clipboardLegalActions().has(a))},
    {label:"Trade finder", keys:"g b", run:() => openTradeRoomModal("finder"), available:() => ready() && ["trades","draft_trades"].some(a => clipboardLegalActions().has(a))},
    {label:"Trade offers", keys:"g o", run:openTradeOffersModal, available:() => ready() && ["trades","draft_trades"].some(a => clipboardLegalActions().has(a))},
    {label:"Player finder", keys:"g f", run:openPlayerFinderModal, available:ready},
    {label:"Free agents", keys:"g a", run:navigate("freeagents"), available:() => ready() && dashboardPhaseKind() !== "fantasy_draft"},
    {label:"Standings", keys:"g l", run:openStandingsModal, available:() => ready() && Boolean(state.data.dashboardStandings)},
    {label:"Settings", keys:"g ,", run:openSettingsModal, available:ready},
    {label:"Welcome slideshow", run:() => openWelcome().catch(error => showToast(error.message || "Could not open the Welcome.", true)), available:ready},
    {label:"Quick tour", run:() => { closeAllModals(); startGameTutorial(true); }, available:ready},
    {label:"Year-end recap", run:() => openLatestSeasonSlideshow("recap"), available:() => ready() && seasonSlideshowsAvailable().some(row => row.kind === "recap")},
    {label:"Preseason outlook", run:() => openLatestSeasonSlideshow("outlook"), available:() => ready() && seasonSlideshowsAvailable().some(row => row.kind === "outlook")},
    {label:dashboardPhaseKind() === "playoffs" ? "One game per series" : "Next event / one pick", keys:"s e", run:click('[data-advance="next-event"], [data-advance="next-game"], #fantasySimOne, #draftSimCurrent, #faAdvanceDay, #reSignAdvanceDay'), available:available('[data-advance="next-event"], [data-advance="next-game"], #fantasySimOne, #draftSimCurrent, #faAdvanceDay, #reSignAdvanceDay')},
    {label:dashboardPhaseKind() === "playoffs" ? "One full series" : "Simulate week", keys:"s w", run:click('[data-advance="week"]'), available:available('[data-advance="week"]')},
    {label:dashboardPhaseKind() === "playoffs" ? "Finish playoffs" : "Simulate month", keys:"s m", run:click('[data-advance="month"]'), available:available('[data-advance="month"]')},
    {label:"Simulate to my pick", keys:"s p", run:click('#draftToUser, #fantasyToUser'), available:available('#draftToUser, #fantasyToUser')},
    {label:"Next phase", keys:"s n", run:click('#postseasonAdvance, #draftRevealLottery, #draftEnterNight, #draftAdvanceStage, #faAdvanceStage, [data-advance="next-season"]'), available:available('#postseasonAdvance, #draftRevealLottery, #draftEnterNight, #draftAdvanceStage, #faAdvanceStage, [data-advance="next-season"]')},
    {label:"Keyboard shortcuts", run:() => GameInterface.openPalette(true)},
    // Pages layout: every page in the sidebar is a command too.
    ...[...document.querySelectorAll(".pages-nav-item[data-pages-go]")].map(item => ({label:`Go to ${item.querySelector("span")?.textContent || item.textContent}`, run:() => { closeAllModals(); item.click(); }, available:ready})),
  ];
  return commands.map(c => ({group:c.keys?.startsWith('s ') ? 'Simulation' : 'Navigation', ...c}));
}

function closeAllModals() {
  if (state.modal?.kind === "staffNegotiation" && state.modal.submitting) return;
  while (state.modal) closeModal();
}

function wireEvents() {
  els.gameTutorial.addEventListener("click", (event) => {
    const button = event.target.closest("[data-tutorial-action]");
    if (!button) return;
    if (button.dataset.tutorialAction === "previous") moveGameTutorial(-1);
    if (button.dataset.tutorialAction === "next") moveGameTutorial(1);
    if (button.dataset.tutorialAction === "skip") finishGameTutorial();
  });
  document.addEventListener("keydown", handleGameTutorialKeydown, true);
  // The offseason steps chip closes when you click anywhere else.
  document.addEventListener("click", (event) => {
    document.querySelectorAll("details[data-season-steps][open]").forEach((chip) => { if (!chip.contains(event.target)) chip.removeAttribute("open"); });
  });
  // Player Development graph: view tabs and player checkboxes (delegated; the graph re-renders in place).
  document.addEventListener("click", (event) => {
    const view = event.target.closest?.("[data-dev-view]");
    if (!view) return;
    (state.devGraph ||= {}).view = view.dataset.devView;
    rerenderDevelopmentGraph();
  });
  document.addEventListener("change", (event) => {
    const box = event.target.closest?.("[data-dev-pick]");
    if (!box) return;
    const graph = (state.devGraph ||= {view: "season", picked: []});
    const id = box.dataset.devPick;
    graph.picked = box.checked ? [...new Set([...(graph.picked || []), id])] : (graph.picked || []).filter((item) => item !== id);
    if (!graph.picked.length) graph.picked = [id];
    rerenderDevelopmentGraph();
  });
  // Settings > Sound: the switches apply at once; the slider plays a sample when let go.
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-sound-choice], [data-sound-clicks]");
    if (!button || !globalThis.GameSound) return;
    const clicks = button.hasAttribute("data-sound-clicks");
    const on = (clicks ? button.dataset.soundClicks : button.dataset.soundChoice) === "on";
    globalThis.GameSound.set(clicks ? {clicks: on} : {on});
    button.parentElement.querySelectorAll(clicks ? "[data-sound-clicks]" : "[data-sound-choice]").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
    if (on) globalThis.GameSound.play(clicks ? "click" : "continue", {force: true});
  });
  document.addEventListener("input", (event) => {
    const slider = event.target.closest?.("[data-sound-volume]");
    if (!slider || !globalThis.GameSound) return;
    globalThis.GameSound.set({volume: Number(slider.value)});
    if (slider.nextElementSibling) slider.nextElementSibling.textContent = `${slider.value}%`;
  });
  document.addEventListener("change", (event) => {
    if (event.target.closest?.("[data-sound-volume]")) globalThis.GameSound?.play("win", {force: true});
  });
  // Settings > Sound > Music: its switch, its volume, and the skip button; the track's name follows the player.
  document.addEventListener("click", (event) => {
    const music = globalThis.GameMusic;
    if (!music) return;
    const button = event.target.closest?.("[data-music-choice]");
    if (button) {
      music.set({on: button.dataset.musicChoice === "on"});
      button.parentElement.querySelectorAll("[data-music-choice]").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
      if (!music.settings().on) document.querySelectorAll("[data-music-track]").forEach(label => { label.textContent = ""; });
    } else if (event.target.closest?.("[data-music-skip]")) music.skip();
  });
  document.addEventListener("input", (event) => {
    const slider = event.target.closest?.("[data-music-volume]");
    if (!slider || !globalThis.GameMusic) return;
    globalThis.GameMusic.set({volume: Number(slider.value)});
    if (slider.nextElementSibling) slider.nextElementSibling.textContent = `${slider.value}%`;
  });
  globalThis.GameMusic?.onChange?.((track) => {
    document.querySelectorAll("[data-music-track]").forEach(label => { label.textContent = track ? track.title : ""; });
  });
  // Settings > Card transparency: applies while the slider moves.
  document.addEventListener("input", (event) => {
    const slider = event.target.closest?.("[data-card-transparency]");
    if (!slider) return;
    try { localStorage.setItem(CARD_CLEAR_KEY, slider.value); } catch {}
    applyCardTransparency(Number(slider.value));
    if (slider.nextElementSibling) slider.nextElementSibling.textContent = `${slider.value}%`;
  });
  // Settings > Glass and Font.
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-ui-look-choice]");
    if (!button) return;
    const name = button.dataset.uiLook, setting = UI_LOOK_SETTINGS[name];
    if (!setting) return;
    try { localStorage.setItem(setting.key, button.dataset.uiLookChoice); } catch {}
    applyUiLooks();
    button.parentElement.querySelectorAll("[data-ui-look-choice]").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
    if (name === "glass") {
      const modal = state.modal; render(); state.modal = modal; renderModal();
      document.querySelectorAll(`[data-ui-look="glass"]`).forEach(other => other.setAttribute("aria-pressed", String(other.dataset.uiLookChoice === uiLook("glass"))));
    }
  });
  // Season slideshows list (sidebar > Slideshows; delegated, so a re-rendered window keeps working).
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-season-slideshow]");
    if (!button) return;
    state.modal = null;
    renderModal();
    if (window.SeasonSlideshow?.isOpen()) window.SeasonSlideshow.close();   // opened from the sidebar over another slideshow
    if (button.dataset.seasonSlideshow === "welcome") { openWelcome().catch((error) => showToast(error.message || "Could not open the Welcome.", true)); return; }
    openSeasonSlideshow(button.dataset.seasonSlideshow, button.dataset.season).catch((error) => showToast(error.message || "Could not open the slideshow.", true));
  });
  document.addEventListener("click", blockGameTutorialBackgroundEvent, true);
  document.addEventListener("pointerdown", blockGameTutorialBackgroundEvent, true);
  document.addEventListener("submit", blockGameTutorialBackgroundEvent, true);
  document.addEventListener("wheel", handleGameTutorialWheel, { capture: true, passive: false });
  window.addEventListener("resize", repositionGameTutorial);
  window.addEventListener("scroll", repositionGameTutorial, true);
  els.startupRefreshSaves.addEventListener("click", () => loadSaves().catch(showStartupSaveError));
  els.startupExportSave.addEventListener("click", exportStartupSave);
  document.getElementById("startupReportIssue")?.addEventListener("click", openIssueReport);
  document.getElementById("startupPhotoCredits")?.addEventListener("click", () => openPhotoCreditsModal());
  els.startupRecoverSave.addEventListener("click", recoverStartupSave);
  els.startupRestoreVersion.addEventListener("click", restoreStartupVersion);
  els.startupVersionSelect.addEventListener("change", updateStartupSaveControls);
  els.startupRestoreSave.addEventListener("click", () => {
    if (!els.startupRestoreName.value.trim()) {
      setStartupSaveMessage("Enter a new save name for the restored backup.", true);
      els.startupRestoreName.focus();
      return;
    }
    els.startupRestoreFile.click();
  });
  els.startupRestoreFile.addEventListener("change", restoreStartupSave);
  els.startupTeamWheel.addEventListener("click", (event) => {
    const option = event.target.closest("[data-team-value]");
    if (option) selectStartupTeam(option.dataset.teamValue);
  });
  els.startupTeamWheel.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const options = [...els.startupTeamWheel.querySelectorAll("[data-team-value]")];
    const current = options.findIndex((option) => option.dataset.teamValue === els.teamSelect.value);
    const next = event.key === "Home" ? 0
      : event.key === "End" ? options.length - 1
        : (current + (event.key === "ArrowRight" ? 1 : -1) + options.length) % options.length;
    const option = options[next];
    if (option) {
      selectStartupTeam(option.dataset.teamValue, { focus: true });
    }
  });
  els.startupScreen.addEventListener("click", (event) => {
    const step = event.target.closest("[data-startup-wheel-step]");
    if (step) stepStartupTeam(Number(step.dataset.startupWheelStep));
  });
  els.startupSaveSelect.addEventListener("change", () => {
    setStartupSaveMessage("");
    updateStartupSaveControls();
  });
  els.startupLoadSave.addEventListener("click", loadStartupSave);
  els.createSave.addEventListener("click", () => createSave().catch(showStartupSaveError));
  els.multiplayerCreate.addEventListener("click", createMultiplayerLobby);
  els.multiplayerJoin.addEventListener("click", joinMultiplayerLobby);
  els.nav.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-view]");
    if (!button) return;
    if (dashboardPhaseKind() === "fantasy_draft" && button.dataset.view !== "dashboard") {
      showToast("Complete the fantasy draft before entering the front office.", true);
      return;
    }
    if (button.dataset.view === "trade") {
      await openTradeRoomModal();
      return;
    }
    if (["staff", "calendar", "draft", "playoffs", "freeagents", "freeagency"].includes(button.dataset.view)) return openClipboardWindow(button.dataset.view);
    state.view = button.dataset.view;
    if (state.view === "dashboard") {
      state.dashboardTeam = userTeam();
      state.dashboardTab = "overview";
    }
    for (const navButton of els.nav.querySelectorAll("button")) navButton.classList.toggle("active", navButton === button);
    await ensureViewData(true);
    render();
  });
  document.addEventListener("click", (event) => {
    const stopSimulation = event.target.closest("[data-simulation-stop]");
    if (stopSimulation) {
      event.preventDefault();
      requestSimulationStop();
      return;
    }
    const command = event.target.closest('[data-phase-command]');
    if (command && !command.disabled) {
      const handlers = {
        'postseason-exit':()=>advance({postseason_exit:true}),
        'lottery-reveal':()=>state.data.draft?.lottery?.revealed ? runLotteryReveal() : draftRevealLottery(),
        'lottery-skip':()=>finishLotteryReveal(), 'draft-enter':draftEnterNight,
        'draft-apply':draftApplyCurrent, 'draft-one':()=>draftSim('draft_sim_current'),
        'draft-user':()=>draftSim('draft_sim_to_user'), 'draft-all':()=>draftSim('draft_sim_all'), 'draft-trade':draftTradeForPick,
        'draft-next':draftAdvanceStage,
        'resign-day':()=>advanceReSigning('day'), 'resign-open':openFreeAgencyFromStopOne,
        'fa-day':()=>advanceFreeAgency('day'), 'fa-end':()=>advanceFreeAgency('end'), 'fa-next':()=>advanceFreeAgency('end'),
        'fantasy-pick':fantasyDraftPick, 'fantasy-one':()=>fantasyDraftSim('fantasy_draft_sim_one'),
        'fantasy-user':()=>fantasyDraftSim('fantasy_draft_sim_to_user'), 'fantasy-all':fantasyDraftFinish,
        'preseason-roster':()=>window.CardPages?.go?.('roster-moves'), 'preseason-start':()=>advance({ next_event: true }),
        'offseason-next':()=>advance({ next_event: true }),
      };
      const run = handlers[command.dataset.phaseCommand];
      if (!run) return;
      // One phase step at a time (PASS4-1214): "Leave the draft" takes seconds, and a second press while it worked
      // queued a second general advance that went from market day 1 straight to September (Washington, 2033).
      // Skipping the lottery reveal is the one command meant to act while another (the reveal) is running.
      const concurrent = command.dataset.phaseCommand === 'lottery-skip';
      if (!concurrent && state.phaseCommandBusy) return;
      if (!concurrent) { state.phaseCommandBusy = true; command.setAttribute('aria-busy', 'true'); }
      Promise.resolve().then(run).catch(error=>showToast(error.message || String(error),true)).finally(()=>{
        if (concurrent) return;
        state.phaseCommandBusy = false;
        document.querySelectorAll('[data-phase-command][aria-busy="true"]').forEach((node)=>node.removeAttribute('aria-busy'));
      });
      return;
    }
    if (event.target.closest("[data-trade-deadline-open]")) return showTradeDeadlinePrompt();
    if (event.target.closest("[data-interface-shortcuts]")) return GameInterface.openPalette(true);
    if (event.target.closest("[data-interface-home]")) {
      state.view = "dashboard";
      render();
      return;
    }
    const button = event.target.closest("[data-advance]");
    if (!button) return;

    const mode = button.dataset.advance;
    // Pages layout, deadline day: the footer's buttons say they close trading, so pressing one is the confirmation.
    if (firstRunLayout() && button.closest(".pages-dock") && state.home?.save?.current_date === tradeDeadlineDate()) acknowledgeTradeDeadline(tradeDeadlineDate());

    if (dashboardPhaseKind() === "playoffs" && ["next-event", "week", "month"].includes(mode)) {
      return advance({ next_event:true, postseason_sim:{"next-event":"game", week:"series", month:"all"}[mode] });
    }
    if (mode === "next-event") return advance({ next_event: true });
    if (mode === "next-game") return advance({ to_date: button.dataset.advanceDate, next_event: false });
    if (mode === "week") return advance({ days: 7, checkpoint_days: 7 });
    if (mode === "month") return advance({ days: 31, checkpoint_days: 31 });
    if (mode === "deadline") return advanceToMilestone("deadline");
    if (mode === "season-end") return advanceToMilestone("season_end");
    if (mode === "next-season") return advance({ next_event: true });
  });
  els.content.addEventListener("click", (event) => {
    const button = event.target.closest("[data-sort-table]");
    if (!button) return;
    const tableId = button.dataset.sortTable;
    const index = Number(button.dataset.sortIndex || 0);
    const existing = state.sorts[tableId] || {};
    state.sorts[tableId] = { index, direction: existing.index === index && existing.direction === "asc" ? "desc" : "asc" };
    if (refreshDashboardTable(button, tableId)) return;
    render();
  });
  els.modalRoot.addEventListener("click", (event) => {
    if (event.target === els.modalRoot || event.target.closest("[data-close-modal]")) closeModal();
  });
}

async function init() {
  let loadingStartedAt = null;
  try {
    loadingStartedAt = await showAppLoading();
    state.currentSave = localStorage.getItem(LAST_SAVE_KEY) || "";
    state.hydrating = Boolean(state.currentSave);
    render();
    await apiGet("/api/status");
    await loadTeams();
    await restoreMultiplayerSession();
    await loadSaves();
  } catch (error) {
    state.hydrating = false;
    render();
    showToast(error.message || String(error), true);
  } finally {
    await hideAppLoading(loadingStartedAt);
  }
}

let apiSessionPromise = null;

async function apiHeaders(actionName = "") {
  if (!apiSessionPromise) {
    apiSessionPromise = (async () => {
      const response = await fetch("/api/session", { cache: "no-store", mode: "same-origin", credentials: "same-origin" });
      if (!response.ok) {
        const message = response.status === 403
          ? "The local game session was rejected. Refresh this page to reconnect."
          : `The local game server is not responding (HTTP ${response.status}). Start the game server and try again.`;
        throw new Error(message);
      }
      const session = await response.json();
      if (typeof session.token !== "string" || !session.token) throw new Error("The local game session could not be established. Refresh this page to reconnect.");
      return session.token;
    })().catch(error => {
      apiSessionPromise = null;
      throw error;
    });
  }
  const headers = { "Content-Type": "application/json", "X-NBA-GM-Token": await apiSessionPromise };
  if (actionName.replaceAll("-", "_") === "restore_save") headers["X-NBA-GM-Backup-Upload"] = "1";
  return headers;
}

async function apiGet(path) {
  const response = await fetch(path, { cache: "no-store", mode: "same-origin", headers: await apiHeaders() });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return response.json();
}

// Sounds that follow what the game reports back: a deal that went through, a pick that is in (sound.js).
function soundForAction(name, result) {
  const sound = globalThis.GameSound;
  if (!sound) return;
  const status = String(result?.status || result?.result?.status || result?.decision || "");
  if (["draft_apply_current", "draft_sim_current"].includes(name)) sound.play("pick");
  else if (["apply_trade_candidate", "sign_and_trade_submit"].includes(name)) { if (status && !/not_|unavailable|reject|invalid|illegal|block|fail|error/i.test(status)) sound.play("deal"); }
  else if (["submit_extension_offer", "respond_user_trade_offer", "submit_free_agent_offer", "offer_sheet_decision"].includes(name)) { if (/accept|agree|signed|complet|execut|match/i.test(status)) sound.play("deal"); }
}

// Opening a save draws Today first (LOAD-SPEED). The game's server does one thing at a time at full speed, so the
// rooms on Home's other screens (the draft board, trade wants, the roster room, the executives), asked for in the same
// moment, pushed Today's own look-ups back by a second or more. While a save opens they wait until what Today asked
// for has answered, and never more than a few seconds.
// The hold lives on action() itself (as the in-flight list does), so action() stands on its own.
function holdRoomsForToday() {
  const gate = (action.todayFirst ||= {
    later: new Set(["draft_room", "team_wants", "roster_cutdown", "general_managers", "owner_job"]),
    held: false, open: 0, waiting: [], cap: null,
    release() {
      gate.held = false;
      clearTimeout(gate.cap);
      gate.waiting.splice(0).forEach((resume) => resume());
    },
  });
  gate.held = true;
  gate.open = 0;
  clearTimeout(gate.cap);
  gate.cap = setTimeout(gate.release, 4000);
}

async function action(name, payload = {}, options = {}) {
  if (state.tutorial) throw new Error("Finish the tutorial before using game actions.");
  if (state.draftPlaybackRunning && !["home", "team_dashboard"].includes(name)) throw new Error("Wait for the draft simulation to finish.");
  if (state.simulationRunning && (name === 'advance_save' ? !options.progress : MULTIPLAYER_MUTATIONS.has(name))) throw new Error('Wait for the simulation to finish.');
  if (state.lotteryRevealRunning && MULTIPLAYER_MUTATIONS.has(name)) throw new Error('Finish or skip the lottery reveal first.');
  if (requiredClipboardDecision() && /^(advance_|simulate_playoff_|draft_sim_|fantasy_draft_sim_|draft_apply_current$|draft_reveal_lottery$|fantasy_draft_pick$)/.test(name)) {
    revealRequiredClipboardDecision();
    throw new Error("Resolve the required clipboard decision before advancing.");
  }
  // The same look-up asked again while the first is still on its way gets a copy of the first one's answer instead of
  // a second trip: three cards asking for the draft board at once had the game build it three times while the save was
  // loading (the speed pass, 2026-12-10). Only for requests that change nothing (the server's own list, smooth.js).
  // Clicks first (smooth.js): chosen at once, while the press that asked is still the current event.
  const changing = !options.quiet && Boolean(globalThis.Smooth?.changesSave(name));
  const lane = changing || options.progress ? "user" : (globalThis.Smooth?.lane?.(name, options) || "user");
  const readsInFlight = (action.readsInFlight ||= new Map());
  const shareKey = !options.unshared && !options.progress && !options.simulationId && !options.paced
    && !["create_save", "export_save", "problem_report", "issue_report"].includes(name)
    && !globalThis.Smooth?.changesSave(name) ? `${name}\n${JSON.stringify(payload)}` : "";
  if (shareKey) {
    const first = readsInFlight.get(shareKey);
    // A press never rides on a refresh still queued in the background: it asks again, at the front (pass 1 review).
    if (first && !(lane === "user" && first.lane === "background")) { const result = await first.asking; return typeof structuredClone === "function" && result && typeof result === "object" ? structuredClone(result) : result; }
    const entry = {lane, asking: action(name, payload, {...options, unshared: true, lane})};
    readsInFlight.set(shareKey, entry);
    try { return await entry.asking; } finally { if (readsInFlight.get(shareKey) === entry) readsInFlight.delete(shareKey); }
  }
  const gate = action.todayFirst;
  if (gate?.held && gate.later.has(name)) await new Promise((resume) => gate.waiting.push(resume));
  // Today's look-ups: everything else asked once Home's data has arrived (the hold starts then).
  const forToday = Boolean(gate?.held && !gate.later.has(name));
  if (forToday) gate.open += 1;
  // quiet: the real-time clock's own calls leave the page as it is (nothing greyed out, so a field keeps its focus).
  // Only a request that changes the save counts as work (smooth.js): looking things up leaves every button alone, and
  // save-changing requests run one at a time, the pressed button showing its own mark while it waits or works.
  const working = changing;
  if (working) { state.busyDepth += 1; setBusy(true); }
  // Clicks first (smooth.js): a widget's own refresh nobody just asked for waits for a background place and tells the
  // server it can wait; a look-up a press just asked for makes that button pulse until its answer is back.
  const lookDone = !working && !options.quiet && lane === "user" ? globalThis.Smooth?.looking?.() : null;
  const backgroundDone = lane === "background" ? await globalThis.Smooth.backgroundTurn() : null;
  const feedbackStarted = Date.now();
  let feedbackSucceeded = false;
  let release = null;
  let asked = false;   // PASS61-STALE: counted among the requests on their way (trade-fresh.js waits for them to be drawn)
  // The revision this request was built against: one that waited behind another is checked against the OLD revision.
  const askedRevision = state.multiplayer.league?.revision;
  const askedSave = state.currentSave || null;   // PASS61: an answer landing after a save switch is not the new save's
  try {
    if (working) release = await globalThis.Smooth.enter(name, options);
    if (
      state.multiplayer.session &&
      state.multiplayer.league?.status === "active" &&
      !MULTIPLAYER_LOCAL_ACTIONS.has(name)
    ) {
      const mutation = MULTIPLAYER_MUTATIONS.has(name);
      const response = await multiplayerRequest("game_action", {
        game_action: name,
        action_payload: payload,
        expected_revision: mutation ? askedRevision : undefined,
        idempotency_key: mutation ? newIdempotencyKey(name) : undefined,
      });
      if (mutation && Number.isFinite(Number(response.revision))) {
        state.multiplayer.league.revision = Number(response.revision);
      }
      feedbackSucceeded = true;
      return response.result ?? response;
    }
    globalThis.TradeFresh?.asking?.(1, name);
    asked = true;
    const response = await fetch(options.progress ? "/api/action/stream" : "/api/action", {
      method: "POST",
      mode: "same-origin",
      headers: lane === "background" ? {...await apiHeaders(name), "X-NBA-GM-Lane": "background"} : await apiHeaders(name),
      body: JSON.stringify({ action: name, payload, ...(options.simulationId ? {simulation_id:options.simulationId} : {}), ...(options.paced ? {paced:true} : {}) }),
    });
    if (options.progress) {
      const result = await GameSimulation.readStream(response, options.progress);
      feedbackSucceeded = true;
      return result;
    }
    const data = await response.json();
    if (!response.ok || data.ok === false) throw new Error(data.error || `${response.status} ${response.statusText}`);
    feedbackSucceeded = true;
    // PASS61-STALE: the league's change counter this answer was computed at (trade-fresh.js keeps the trade screens up).
    globalThis.TradeFresh?.saw?.(data.league_seq, name, data.result, askedSave);
    globalThis.soundForAction?.(name, data.result);
    return data.result;
  } finally {
    if (forToday) { gate.open -= 1; if (gate.held && !gate.open) gate.release(); }
    globalThis.GameFeedback?.recordAction(name, Date.now() - feedbackStarted, feedbackSucceeded);
    release?.();
    lookDone?.();
    backgroundDone?.();
    globalThis.Smooth?.finished(name);
    if (asked) globalThis.TradeFresh?.asking?.(-1, name);
    if (working) { state.busyDepth = Math.max(0, state.busyDepth - 1); setBusy(state.busyDepth > 0 || state.hydrating); }
  }
}

async function multiplayerRequest(name, payload = {}) {
  const session = state.multiplayer.session || {};
  const response = await fetch("/api/multiplayer", {
    method: "POST",
    mode: "same-origin",
    headers: await apiHeaders(),
    body: JSON.stringify({
      action: name,
      payload: {
        ...payload,
        league_id: payload.league_id || session.league_id,
        manager_id: payload.manager_id || session.manager_id,
        session_token: payload.session_token || session.session_token,
      },
    }),
  });
  const data = await response.json();
  if (!response.ok || data.ok === false) {
    if (response.status === 409 && Number.isFinite(Number(data.current_revision)) && state.multiplayer.league) {
      state.multiplayer.league.revision = Number(data.current_revision);
      await refreshMultiplayerState(false);
    }
    throw new Error(data.error || `${response.status} ${response.statusText}`);
  }
  return data.result;
}

function newIdempotencyKey(actionName) {
  if (globalThis.crypto?.randomUUID) return `${actionName}:${crypto.randomUUID()}`;
  return `${actionName}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

async function loadTeams() {
  const data = await action("teams");
  state.teams = data.teams || [];
  els.teamSelect.innerHTML = '<option value="random">Random team</option>' + state.teams.map((team) => {
    const label = `${escapeHtml(team.abbrev)} ${escapeHtml(team.name || "")}`.trim();
    return `<option value="${escapeAttr(team.abbrev)}">${label}</option>`;
  }).join("");
  renderStartupTeamWheel();
}

function renderStartupTeamWheel() {
  const teams = [
    { abbrev: "random", name: "Random team" },
    ...state.teams,
  ];
  els.startupTeamWheel.innerHTML = teams.map((team) => {
    const value = team.abbrev || "random";
    const label = value === "random" ? "Random team" : `${team.name || value} (${value})`;
    const mark = value === "random"
      ? '<span class="startup-wheel-random-mark" aria-hidden="true">?</span>'
      : `<img src="/assets/team_logos/${escapeAttr(value)}.png" alt="" loading="lazy" />`;
    return `<button type="button" class="startup-team-option" data-team-value="${escapeAttr(value)}" role="radio" aria-checked="false" tabindex="-1" title="${escapeAttr(label)}"><span class="startup-team-logo">${mark}</span><span class="startup-wheel-sr-label">${escapeHtml(label)}</span></button>`;
  }).join("");
  selectStartupTeam(els.teamSelect.value || "random", { behavior: "auto" });
}

function selectStartupTeam(value, { behavior = "smooth", focus = false } = {}) {
  const valid = value === "random" || state.teams.some((team) => team.abbrev === value);
  const selected = valid ? value : "random";
  els.teamSelect.value = selected;
  window.StartupBackdrop?.selectTeam(selected);
  window.TeamPreview?.show(selected);
  const team = state.teams.find((row) => row.abbrev === selected);
  const label = team ? `${team.abbrev} · ${team.name || team.abbrev}` : "Random team";
  els.startupTeamSelectedName.textContent = label;
  els.startupTeamSelectedLogo.hidden = !team;
  els.startupTeamSelectedFallback.hidden = Boolean(team);
  if (team) {
    els.startupTeamSelectedLogo.src = `/assets/team_logos/${encodeURIComponent(team.abbrev)}.png`;
    els.startupTeamSelectedLogo.alt = "";
  }
  for (const option of els.startupTeamWheel.querySelectorAll("[data-team-value]")) {
    const isSelected = option.dataset.teamValue === selected;
    option.setAttribute("aria-checked", String(isSelected));
    option.tabIndex = isSelected ? 0 : -1;
    option.classList.toggle("is-locked", isSelected);
    if (isSelected) {
      option.scrollIntoView({ behavior, block: "nearest", inline: "center" });
      if (focus) option.focus({ preventScroll: true });
    }
  }
}

function stepStartupTeam(direction) {
  const options = [...els.startupTeamWheel.querySelectorAll("[data-team-value]")];
  if (!options.length) return;
  const current = options.findIndex((option) => option.dataset.teamValue === els.teamSelect.value);
  const next = (current + direction + options.length) % options.length;
  selectStartupTeam(options[next].dataset.teamValue, { focus: true });
}

async function loadSaves() {
  const data = await action("list_saves");
  const previousSelection = els.startupSaveSelect.value || state.currentSave;
  state.saves = (data.saves || []).filter((save) => save.path);
  els.startupSaveSelect.innerHTML = state.saves.length
    ? state.saves.map((save) => `<option value="${escapeAttr(save.path)}">${escapeHtml(save.name || "Unnamed save")} · ${save.status === "ok" ? `${escapeHtml(save.team || "?")} · ${escapeHtml(formatWrittenDate(save.current_date) || save.current_date || "")}` : "Needs recovery"}</option>`).join("")
    : '<option value="">No saves yet</option>';
  if (!state.saves.some((save) => save.status === "ok" && save.path === state.currentSave)) {
    state.currentSave = "";
    localStorage.removeItem(LAST_SAVE_KEY);
  }
  const selectedPath = state.currentSave || previousSelection;
  if (state.saves.some((save) => save.path === selectedPath)) els.startupSaveSelect.value = selectedPath;
  updateStartupSaveControls();
  try {
    await refreshHome();
    globalThis.maybeShowTradeDeadline?.();
  } catch (error) {
    // A component can disappear after listing, including during automatic resume.
    const failedSave = state.saves.find((save) => save.path === state.currentSave);
    if (failedSave) {
      failedSave.status = "unreadable";
      failedSave.error = `${error.message || String(error)} Use Refresh to check this save again.`;
    }
    state.currentSave = "";
    state.home = null;
    state.hydrating = false;
    localStorage.removeItem(LAST_SAVE_KEY);
    render();
    showStartupSaveError(error);
    throw error;
  }
}

function selectedStartupSave() {
  return state.saves.find((save) => save.path === els.startupSaveSelect.value);
}

function updateStartupSaveControls() {
  const save = selectedStartupSave();
  const healthy = save?.status === "ok";
  const busy = state.busy || state.hydrating;
  els.startupLoadSave.disabled = busy || !healthy;
  els.startupExportSave.disabled = busy || !healthy;
  els.startupRecoverSave.disabled = busy || !save?.recovery_available;
  renderStartupVersions(save, busy);
  els.startupSaveHealth.textContent = save && !healthy
    ? `${save.error || "This save could not be read."} ${save.recovery_available ? "Use Recover Previous to restore its last complete backup, or restore an exported backup below." : "Restore an exported backup below. Keep the existing save files for troubleshooting."}`
    : save?.recovery_available ? "Previous complete backup available." : "";
  els.startupSaveHealth.classList.toggle("is-error", Boolean(save && !healthy));
  els.startupSaveHealth.hidden = !els.startupSaveHealth.textContent;
}

function setStartupSaveMessage(message, isError = false) {
  els.startupSaveMessage.textContent = message;
  els.startupSaveMessage.classList.toggle("is-error", isError);
  els.startupSaveMessage.hidden = !message;
}

function showStartupSaveError(error) {
  const message = error.message || String(error);
  setStartupSaveMessage(message, true);
  showToast(message, true);
}

async function loadStartupSave() {
  const save = selectedStartupSave();
  if (save?.status !== "ok") return;
  state.currentSave = save.path;
  localStorage.setItem(LAST_SAVE_KEY, state.currentSave);
  state.view = "dashboard";
  state.dashboardTeam = "";
  try {
    await refreshHome();
    globalThis.maybeShowTradeDeadline?.();
  } catch (error) {
    state.currentSave = "";
    state.home = null;
    localStorage.removeItem(LAST_SAVE_KEY);
    await loadSaves().catch(() => render());
    showStartupSaveError(error);
  }
}

async function exportStartupSave() {
  const save = selectedStartupSave();
  if (save?.status !== "ok") return;
  try {
    setStartupSaveMessage("Preparing complete backup…");
    const result = await action("export_save", { save_path: save.path });
    const bytes = Uint8Array.from(atob(result.archive_base64), (char) => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = result.filename || "nba-gm-backup.zip";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStartupSaveMessage("Complete backup prepared for download. Keep the ZIP file to restore this save on another computer.");
  } catch (error) {
    showStartupSaveError(error);
  }
}

function readStartupBackup(file) {
  if (file.size > 128 * 1024 * 1024) return Promise.reject(new Error("Backup is too large. The maximum ZIP size is 128 MB."));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The backup file could not be read. Choose the file again."));
    reader.onabort = () => reject(new Error("Reading the backup was interrupted. Choose the file again."));
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1]);
    reader.readAsDataURL(file);
  });
}

async function restoreStartupSave() {
  const file = els.startupRestoreFile.files?.[0];
  if (!file) return;
  const saveName = els.startupRestoreName.value.trim();
  if (!saveName) {
    els.startupRestoreFile.value = "";
    setStartupSaveMessage("Enter a new save name for the restored backup.", true);
    return;
  }
  state.busyDepth += 1;
  setBusy(true);
  try {
    setStartupSaveMessage("Validating and restoring backup…");
    const archive = await readStartupBackup(file);
    const result = await action("restore_save", { save_name: saveName, archive_base64: archive });
    await loadSaves();
    els.startupSaveSelect.value = result.save_path;
    els.startupRestoreName.value = "";
    setStartupSaveMessage(`Restored as ${saveName}. Select Enter Save to continue.`);
  } catch (error) {
    showStartupSaveError(error);
  } finally {
    els.startupRestoreFile.value = "";
    state.busyDepth = Math.max(0, state.busyDepth - 1);
    setBusy(state.busyDepth > 0 || state.hydrating);
    updateStartupSaveControls();
  }
}

function versionLabel(version) {
  const when = new Date(version.saved_at);
  const stamp = Number.isNaN(when.getTime()) ? version.saved_at : when.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return `${version.game_date ? `Game date ${version.game_date}` : "Earlier version"} · kept ${stamp}`;
}

// "Restore an earlier version": the last few automatic backups of the selected save, newest first.
function renderStartupVersions(save, busy) {
  const versions = save?.versions || [];
  const select = els.startupVersionSelect;
  const keepValue = select.value;
  els.startupVersions.hidden = !versions.length;
  select.replaceChildren(...versions.map(version => {
    const option = document.createElement("option");
    option.value = version.id;
    option.textContent = versionLabel(version);
    return option;
  }));
  if (versions.some(version => version.id === keepValue)) select.value = keepValue;
  els.startupRestoreVersion.disabled = busy || !versions.length;
}

async function restoreStartupVersion() {
  const save = selectedStartupSave();
  const versionId = els.startupVersionSelect.value;
  const version = save?.versions?.find(item => item.id === versionId);
  if (!version) return;
  if (!await askConfirm(`Go back to ${versionLabel(version)}? Progress after that point is rolled back. Your current progress is kept as the "previous" backup, so you can undo this with Recover Previous.`)) return;
  try {
    setStartupSaveMessage("Restoring that version…");
    const result = await action("recover_save", { save_path: save.path, version: versionId });
    await loadSaves();
    els.startupSaveSelect.value = result.save_path;
    updateStartupSaveControls();
    setStartupSaveMessage("Earlier version restored. Select Enter Save to continue.");
  } catch (error) {
    showStartupSaveError(error);
  }
}

async function recoverStartupSave() {
  const save = selectedStartupSave();
  if (!save?.recovery_available) return;
  if (!await askConfirm(`Recover ${save.name || "this save"} from its previous complete backup? Progress after that backup will be rolled back. The current valid save, if readable, will be preserved as a backup.`)) return;
  try {
    setStartupSaveMessage("Restoring previous complete backup…");
    const result = await action("recover_save", { save_path: save.path });
    await loadSaves();
    els.startupSaveSelect.value = result.save_path;
    updateStartupSaveControls();
    setStartupSaveMessage("Previous complete backup restored. Select Enter Save to continue.");
  } catch (error) {
    showStartupSaveError(error);
  }
}

async function createSave() {
  const team = els.teamSelect.value || "random";
  const gameMode = els.gameModeSelect.value || "standard";
  const saveName = els.saveName.value.trim();
  // Building a league takes a little while; say so on the button instead of leaving a dimmed screen.
  const button = els.createSave;
  const idleLabel = button.textContent;
  button.textContent = "Building your league…";
  button.setAttribute("aria-busy", "true");
  let result;
  try {
    result = await action("create_save", {
      team,
      game_mode: gameMode,
      save_name: saveName || undefined,
      gm_name: els.gmName?.value.trim() || undefined,
      owner_job: (els.ownerJobSelect?.value || "on") !== "off",
      players_speak_up: (els.speakUpSelect?.value || "on") !== "off",
    });
  } finally {
    button.textContent = idleLabel;
    button.removeAttribute("aria-busy");
  }
  state.currentSave = result.save_path;
  localStorage.setItem(LAST_SAVE_KEY, state.currentSave);
  guideMarkNewSave(state.currentSave);   // its Welcome opens by itself, once
  state.view = "dashboard";
  state.dashboardTeam = "";
  els.saveName.value = "";
  showToast(`Created ${teamLabel(result.save?.user_team || result.save?.team || "save")}`);
  await loadSaves();
}

async function createMultiplayerLobby() {
  const displayName = els.multiplayerName.value.trim();
  const leagueName = els.multiplayerLeagueName.value.trim();
  if (!displayName) return showToast("Enter your GM name first.", true);
  try {
    const result = await multiplayerRequest("create_lobby", {
      display_name: displayName,
      name: leagueName || `${displayName}'s League`,
    });
    adoptMultiplayerSession(result);
    renderStartup();
    startMultiplayerPolling();
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

async function joinMultiplayerLobby() {
  const displayName = els.multiplayerName.value.trim();
  const code = els.multiplayerCode.value.trim().toUpperCase();
  if (!displayName) return showToast("Enter your GM name first.", true);
  if (code.length !== 6) return showToast("Enter the six-character lobby code.", true);
  try {
    const result = await multiplayerRequest("join_lobby", { display_name: displayName, code });
    adoptMultiplayerSession(result);
    renderStartup();
    startMultiplayerPolling();
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

function adoptMultiplayerSession(result) {
  const league = result.league || result;
  const session = {
    league_id: league.id,
    manager_id: result.manager_id || state.multiplayer.session?.manager_id,
    session_token: result.session_token || state.multiplayer.session?.session_token,
  };
  state.multiplayer.session = session;
  state.multiplayer.league = league;
  state.multiplayer.manager = (league.managers || []).find((manager) => manager.id === session.manager_id) || null;
  localStorage.setItem(MULTIPLAYER_SESSION_KEY, JSON.stringify(session));
}

async function restoreMultiplayerSession() {
  const raw = localStorage.getItem(MULTIPLAYER_SESSION_KEY);
  if (!raw) return;
  try {
    const session = JSON.parse(raw);
    if (!session.league_id || !session.manager_id || !session.session_token) throw new Error("Incomplete session");
    state.multiplayer.session = session;
    const league = await multiplayerRequest("lobby_state");
    state.multiplayer.league = league;
    state.multiplayer.manager = (league.managers || []).find((manager) => manager.id === session.manager_id) || null;
    if (league.status === "active" && league.save_path) {
      state.currentSave = league.save_path;
      localStorage.setItem(LAST_SAVE_KEY, league.save_path);
    }
    startMultiplayerPolling();
  } catch {
    leaveMultiplayerSession(false);
  }
}

async function refreshMultiplayerState(renderAfter = true) {
  if (!state.multiplayer.session) return;
  try {
    const previousRevision = Number(state.multiplayer.league?.revision ?? -1);
    const league = await multiplayerRequest("lobby_state");
    const wasActive = state.multiplayer.league?.status === "active";
    const changed = Number(league.revision ?? -1) !== previousRevision || league.status !== state.multiplayer.league?.status;
    state.multiplayer.league = league;
    state.multiplayer.manager = (league.managers || []).find(
      (manager) => manager.id === state.multiplayer.session.manager_id,
    ) || null;
    if (league.status === "active" && league.save_path && (!wasActive || state.currentSave !== league.save_path)) {
      state.currentSave = league.save_path;
      localStorage.setItem(LAST_SAVE_KEY, league.save_path);
      await refreshHome();
      return;
    }
    if (renderAfter && changed) {
      if (state.currentSave) renderMultiplayerBar();
      else renderStartup();
    }
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

function startMultiplayerPolling() {
  if (state.multiplayer.pollTimer) clearInterval(state.multiplayer.pollTimer);
  if (!state.multiplayer.session) return;
  state.multiplayer.pollTimer = setInterval(async () => {
    if (state.multiplayer.pollInFlight) return;
    state.multiplayer.pollInFlight = true;
    try {
      await refreshMultiplayerState(false);
      await pollMultiplayerEvents();
      if (state.currentSave) renderMultiplayerBar();
      else renderStartup();
    } finally {
      state.multiplayer.pollInFlight = false;
    }
  }, 2000);
}

async function pollMultiplayerEvents() {
  if (!state.multiplayer.session) return;
  try {
    const result = await multiplayerRequest("events", {
      after_sequence: state.multiplayer.lastSequence,
      limit: 50,
    });
    const events = result.events || [];
    state.multiplayer.lastSequence = Number(result.last_sequence || state.multiplayer.lastSequence);
    if (state.multiplayer.league && Number.isFinite(Number(result.revision))) {
      state.multiplayer.league.revision = Number(result.revision);
    }
    const advanced = events.some((event) => event.kind === "league_advanced");
    const humanEvent = [...events].reverse().find((event) => event.important && event.actor_manager_id !== state.multiplayer.session.manager_id);
    if (humanEvent) showToast(multiplayerEventText(humanEvent));
    if (advanced && state.currentSave) await refreshHome();
    if (state.multiplayer.league?.status === "active") {
      const tradeInbox = await multiplayerRequest("human_trade_offers");
      state.multiplayer.humanTradeOffers = tradeInbox.offers || [];
    }
  } catch {
    // Reconnect polling is intentionally quiet; the next successful pass
    // catches up from the last durable event sequence.
  }
}

function multiplayerEventText(event) {
  const payload = event.payload || {};
  if (payload.summary) return payload.summary;
  if (event.kind === "team_claimed") return `${payload.display_name || "A GM"} claimed a team.`;
  if (event.kind === "manager_joined") return `${payload.display_name || "A GM"} joined the league.`;
  if (event.kind === "league_advanced") return `League advanced to ${payload.phase_after || "the next window"}.`;
  return String(event.kind || "League update").replaceAll("_", " ");
}

function leaveMultiplayerSession(renderAfter = true) {
  if (state.multiplayer.pollTimer) clearInterval(state.multiplayer.pollTimer);
  state.multiplayer = {
    session: null,
    league: null,
    manager: null,
    humanTradeOffers: [],
    lastSequence: 0,
    pollTimer: null,
    pollInFlight: false,
  };
  localStorage.removeItem(MULTIPLAYER_SESSION_KEY);
  if (renderAfter) render();
}

async function refreshHome() {
  clearViewCaches();
  if (!state.currentSave) {
    state.hydrating = false;
    state.home = null;
    setBusy(state.busyDepth > 0);
    render();
    return;
  }
  const opening = !state.home;
  state.hydrating = true;
  setBusy(true);
  try {
    const listedTeam = state.saves.find((save) => save.path === state.currentSave)?.team || "";
    if (state.view === "dashboard") {
      const snapshot = await loadDashboardSnapshot(state.dashboardTeam || listedTeam || userTeam());
      if (!state.dashboardTeam) state.dashboardTeam = userTeam();
      syncDefaultPartner();
      applyPhaseRouting();
      if (snapshot.phase_only) await ensureViewData(true);
      else if (opening) {
        holdRoomsForToday();
        globalThis.HomeFront?.askEarly?.();
        // A request leaves only once the page is free; let these go before it spends half a second drawing Home.
        await new Promise((resume) => setTimeout(resume, 0));
      }
      return;
    }
    state.home = await action("home", savePayload());
    if (!state.dashboardTeam) state.dashboardTeam = userTeam();
    syncDefaultPartner();
    applyPhaseRouting();
    await ensureViewData(true);
  } finally {
    state.hydrating = false;
    setBusy(state.busyDepth > 0);
    render();
    maybeCelebrateChampion();
    maybeOpenSeasonSlideshow();
    queueOnboarding();
    globalThis.LotteryEvent?.maybeOpen();   // LOTTERY-EVENT: a lottery still waiting opens when the save loads
    if(typeof maybeShowWantReminder==='function')maybeShowWantReminder();
  }
}

