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
const TUTORIAL_COMPLETED_KEY = "nbaGmFirstRunTutorialCompleted";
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
  "fantasy_draft_pick",
  "fantasy_draft_watchlist",
  "fire_staff",
  "hire_staff",
  "negotiate_staff",
  "respond_user_trade_offer",
  "resolve_staff_retention",
  "set_rotation_minutes",
  "set_player_rest",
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
const MULTIPLAYER_LOCAL_ACTIONS = new Set(["teams", "list_saves", "create_save", "runtime_status", "diagnostic_runtime", "export_save", "restore_save", "recover_save"]);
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
  // Settings > Board background (delegated, like the slideshow buttons below).
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-board-theme-choice]");
    if (!button) return;
    const theme = button.dataset.boardThemeChoice;
    try { localStorage.setItem(BOARD_THEME_KEY, theme); } catch {}
    applyBoardTheme(theme);
    button.parentElement.querySelectorAll("[data-board-theme-choice]").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
  });
  // Settings > Layout: pages or the board (re-renders behind the open Settings window).
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-layout-mode-choice]");
    if (!button || !globalThis.CardPages) return;
    globalThis.CardPages.setMode(button.dataset.layoutModeChoice);
    button.parentElement.querySelectorAll("[data-layout-mode-choice]").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
    const modal = state.modal; render(); state.modal = modal; renderModal();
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
  // Settings > Season slideshows (delegated, so a re-rendered Settings window keeps working).
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-season-slideshow]");
    if (!button) return;
    state.modal = null;
    renderModal();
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
  els.startupRecoverSave.addEventListener("click", recoverStartupSave);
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
        'draft-user':()=>draftSim('draft_sim_to_user'), 'draft-all':()=>draftSim('draft_sim_all'),
        'draft-next':draftAdvanceStage,
        'resign-day':()=>advanceReSigning('day'), 'resign-open':openFreeAgencyFromStopOne,
        'fa-day':()=>advanceFreeAgency('day'), 'fa-end':()=>advanceFreeAgency('end'), 'fa-next':()=>advanceFreeAgency('end'),
        'fantasy-pick':fantasyDraftPick, 'fantasy-one':()=>fantasyDraftSim('fantasy_draft_sim_one'),
        'fantasy-user':()=>fantasyDraftSim('fantasy_draft_sim_to_user'), 'fantasy-all':fantasyDraftFinish,
        'preseason-roster':()=>window.CardBoard?.open('phase-set_roster-checklist'), 'preseason-start':()=>advance({ next_event: true }),
        'offseason-next':()=>advance({ next_event: true }),
      };
      const run = handlers[command.dataset.phaseCommand];
      if (run) Promise.resolve().then(run).catch(error=>showToast(error.message || String(error),true));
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
  else if (["apply_trade_candidate", "sign_and_trade_submit"].includes(name)) { if (!/reject|invalid|illegal|block|fail|error/i.test(status)) sound.play("deal"); }
  else if (["submit_extension_offer", "respond_user_trade_offer", "submit_free_agent_offer", "offer_sheet_decision"].includes(name)) { if (/accept|agree|signed|complet|execut|match/i.test(status)) sound.play("deal"); }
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
  state.busyDepth += 1;
  setBusy(true);
  const feedbackStarted = Date.now();
  let feedbackSucceeded = false;
  try {
    if (
      state.multiplayer.session &&
      state.multiplayer.league?.status === "active" &&
      !MULTIPLAYER_LOCAL_ACTIONS.has(name)
    ) {
      const mutation = MULTIPLAYER_MUTATIONS.has(name);
      const response = await multiplayerRequest("game_action", {
        game_action: name,
        action_payload: payload,
        expected_revision: mutation ? state.multiplayer.league.revision : undefined,
        idempotency_key: mutation ? newIdempotencyKey(name) : undefined,
      });
      if (mutation && Number.isFinite(Number(response.revision))) {
        state.multiplayer.league.revision = Number(response.revision);
      }
      feedbackSucceeded = true;
      return response.result ?? response;
    }
    const response = await fetch(options.progress ? "/api/action/stream" : "/api/action", {
      method: "POST",
      mode: "same-origin",
      headers: await apiHeaders(name),
      body: JSON.stringify({ action: name, payload, ...(options.simulationId ? {simulation_id:options.simulationId} : {}) }),
    });
    if (options.progress) {
      const result = await GameSimulation.readStream(response, options.progress);
      feedbackSucceeded = true;
      return result;
    }
    const data = await response.json();
    if (!response.ok || data.ok === false) throw new Error(data.error || `${response.status} ${response.statusText}`);
    feedbackSucceeded = true;
    globalThis.soundForAction?.(name, data.result);
    return data.result;
  } finally {
    globalThis.GameFeedback?.recordAction(name, Date.now() - feedbackStarted, feedbackSucceeded);
    state.busyDepth = Math.max(0, state.busyDepth - 1);
    setBusy(state.busyDepth > 0 || state.hydrating);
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
  window.StartupVideoBackdrop?.selectTeam(selected);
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
    });
  } finally {
    button.textContent = idleLabel;
    button.removeAttribute("aria-busy");
  }
  state.currentSave = result.save_path;
  localStorage.setItem(LAST_SAVE_KEY, state.currentSave);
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
    queueFirstRunTutorial();
    if(typeof maybeShowWantReminder==='function')maybeShowWantReminder();
  }
}

const GAME_TUTORIAL_STEPS = [
  {
    title: "Welcome to your front office",
    target: ['[data-view="dashboard"]', "#nav"],
    body: "This is your franchise workspace. Your cards bring together the roster, rotation, team trends, schedule, staff and league information. The tour introduces the main decisions and how they show up in game results.",
  },
  {
    title: "Arrange your workspace",
    target: ["[data-card-board-tools]", ".season-command-actions"],
    body: "Cards opens the gallery, where you can add or restore windows. Drag a title bar to move a card; Snap packs the visible cards together without restoring minimized ones. Windows switches among open cards.",
  },
  {
    title: "Window controls",
    card: "minutes",
    target: ['[data-board-window="minutes"] .card-board-titlebar', ".card-board-titlebar", "[data-card-board-tools]"],
    body: "Use the title bar to move a window; the corner grips resize it proportionally. M minimizes or restores, P pins, Space toggles expanded/default, Esc closes, and Shift+Esc minimizes or restores. Option+Tab cycles windows forward; Option+` goes backward (Alt on Windows).",
  },
  {
    title: "Set the rotation",
    card: "minutes",
    target: ['[data-board-window="minutes"] .card-board-titlebar', ".season-minutes-panel", "[data-card-board-tools]"],
    body: "Minutes are one of your most direct coaching decisions. Slider changes save immediately and rebalance unlocked players to 240 team minutes. Blue sliders are your fixed targets; actual game minutes can vary with health and overtime. Use player cards for ratings and context.",
  },
  {
    title: "How team performance is made",
    card: "signals",
    target: ['[data-board-window="signals"] .card-board-titlebar', ".season-signals-panel", ".season-identity-panel"],
    body: "Game results and box scores come from the players on the floor and the minutes they get, shaped by lineup fit, morale, fatigue, injuries and coaching. Overall rating is only one input: role fit and deployment matter too. The box score reflects those interactions rather than simply repeating player ratings.",
  },
  {
    title: "Health and development",
    card: "development",
    target: ['[data-board-window="development"] .card-board-titlebar', ".season-development-panel", '[data-board-window="minutes"] .card-board-titlebar'],
    body: "Fatigue and injuries affect who is ready to play, so balance workload with recovery. Player Development separates season growth/regression from the latest month. Treat those trends as a trajectory to manage, not a guaranteed outcome.",
  },
  {
    title: "Your coaching staff",
    card: "staff",
    target: ['[data-board-window="staff"] .card-board-titlebar', ".season-staff-panel", "[data-card-board-tools]"],
    body: "The staff window is where you review coaches, roles, grades and payroll, and expand into staff management. Coaching is part of your team context, alongside the players and their deployment.",
  },
  {
    title: "Read the season",
    card: "week",
    target: ['[data-board-window="week"] .card-board-titlebar', ".season-week-panel", "[data-card-board-tools]"],
    body: "The calendar keeps played games and upcoming dates together; open a game for its result and box score. The opponent window adds form, ratings and availability so you can put each matchup in context.",
  },
  {
    title: "Compare efficiency",
    card: "efficiency",
    target: ['[data-board-window="efficiency"] .card-board-titlebar', ".season-efficiency-panel", "[data-card-board-tools]"],
    body: "Weekly Efficiency compares your offense and defense with the league average, then shows the net difference. Use it to diagnose where the team is gaining or giving up ground beyond the win-loss record.",
  },
  {
    title: "Explore a trade",
    target: ["[data-trade-menu-trigger]", "[data-card-board-tools]"],
    body: "Trades opens the trade finder, builder and incoming offers. The finder suggests packages to evaluate; it does not execute them. Review players, contracts and picks, then choose whether to submit or accept a deal.",
  },
  {
    title: "Advance the league",
    target: ["[data-sim-menu-trigger]", "[data-card-board-tools]"],
    body: "Sim to… advances to the next event, week or month. Advancing changes the save: games resolve, schedules move, and league events may occur. Your rotation, player condition, lineup fit and coaching all feed the results you review afterward.",
  },
  {
    title: "Shortcuts when you need them",
    target: ["[data-window-switcher-open]", "#nav"],
    body: "Press ? for the shortcut reference or Cmd/Ctrl+K to search commands. G then C opens Cards, G then W switches windows, S then E advances to the next event, and S then W/M advances a week or month. You can replay this tour from Settings.",
  },
];

// The welcome for the pages layout (UI polish pass, Stage B; user decision 3): four short screens in the slideshow
// style, drawn from the save itself, then the Preseason Outlook, then Home. The page tips the old eleven-card tour
// carried sit behind the small "i" beside each section title (PAGE_SECTION_TIPS).
const FIRST_RUN_STEPS = [
  {title: "Team", next: "Next", body: firstRunTeamSlide},
  {title: "The year", next: "Next", body: firstRunYearSlide},
  {title: "To do", next: "Next", body: firstRunButtonSlide},
  {title: "Pages", next: "", body: firstRunPagesSlide},
];
const PAGE_SECTION_TIPS = {
  minutes: "Minutes are one of your most direct coaching decisions. Slider changes save immediately and rebalance unlocked players to 240 team minutes. Blue sliders are your fixed targets; actual game minutes can vary with health and overtime. Use player cards for ratings and context.",
  signals: "Game results and box scores come from the players on the floor and the minutes they get, shaped by lineup fit, morale, fatigue, injuries and coaching. Overall rating is only one input: role fit and deployment matter too. The box score reflects those interactions rather than simply repeating player ratings.",
  development: "Fatigue and injuries affect who is ready to play, so balance workload with recovery. Player Development separates season growth/regression from the latest month. Treat those trends as a trajectory to manage, not a guaranteed outcome.",
  staff: "Coaching Staff sits beside Player Development: review coaches, roles, grades and payroll, and hire from the available staff below. Coaching is part of your team context, alongside the players and their deployment.",
  week: "The calendar keeps played games and upcoming dates together; open a game for its result and box score. Next Opponent adds form, ratings and availability so you can put each matchup in context. Schedule shows the whole month.",
  efficiency: "Weekly Efficiency compares your offense and defense with the league average, then shows the net difference. Use it to diagnose where the team is gaining or giving up ground beyond the win-loss record.",
  "league-block": "The Trades page holds the league's trading block, your own block and what teams want; its buttons open the trade finder, builder, incoming offers and the market. The finder suggests packages to evaluate; it does not execute them.",
};

function firstRunTeamSlide() {
  const team = userTeam();
  const dash = state.data.statusDashboard || state.data.dashboard || {};
  const identity = dash.team_identity || {};
  const rank = Number(identity.ranks?.overall || 0);
  const count = Number(identity.league_team_count || identity.team_count || 30);
  // The same overall the Minutes table shows (healthy rating; the injury drop is shown there, not here).
  const overall = (row) => Number(playerOverallToday(row)?.healthy ?? NaN);
  const stars = [...rosterRows(dash)].filter((row) => Number.isFinite(overall(row))).sort((a, b) => overall(b) - overall(a)).slice(0, 3);
  const logo = teamLogoSrc(team);
  // A fantasy league redrafts everyone: the stars and the projection of today's roster would not be yours.
  if (String(state.home?.save?.phase || "") === "fantasy_draft") return `${logo ? `<img class="first-run-logo" src="${escapeAttr(logo)}" alt="" />` : ""}
    <h2 id="gameTutorialTitle">${escapeHtml(String(dashboardTeamName(team) || team))}</h2>
    <p id="gameTutorialCopy">You build this roster in the fantasy draft.</p>`;
  return `${logo ? `<img class="first-run-logo" src="${escapeAttr(logo)}" alt="" />` : ""}
    <h2 id="gameTutorialTitle">${escapeHtml(String(dashboardTeamName(team) || team))}</h2>
    ${rank ? `<p id="gameTutorialCopy">Projected ${rank}${["th", "st", "nd", "rd"][rank % 100 > 10 && rank % 100 < 14 ? 0 : rank % 10] || "th"} of ${count}</p>` : `<p id="gameTutorialCopy"></p>`}
    <div class="first-run-stars">${stars.map((row) => `<div>${playerHeadshotMarkup(row, "first-run-face")}<b>${escapeHtml(overall(row).toFixed(0))}</b><span>${escapeHtml(row.name || "")}</span></div>`).join("")}</div>`;
}

function firstRunYearSlide() {
  const progress = globalThis.GameProgress, c = progress?.context();
  const head = c ? progress.heading(c) : {step: 0, sub: ""};
  return `<h2 id="gameTutorialTitle">The year</h2>
    ${progress?.yearMarkup?.("first-run-year") || ""}
    <p id="gameTutorialCopy">${escapeHtml(head.sub || "")}</p>`;
}

function firstRunButtonSlide() {
  const progress = globalThis.GameProgress;
  return `<h2 id="gameTutorialTitle">To do</h2>
    <div class="first-run-demo"><div class="progress-rail" inert>${(progress?.listMarkup(() => false) || "").replace(/<h3>.*?<\/h3>/, "").replace(/<button type="button" class="progress-job([^"]*)"[^>]*>/g, '<div class="progress-job$1">').replaceAll("</button>", "</div>")}</div><div class="first-run-dock pages-dock" inert><div class="card-board-phase-actions">${(progress?.dockMarkup() || "").replace(/ id="[^"]*"/g, "").replace(/ data-(?:phase-command|advance|pages-go)="[^"]*"/g, "")}</div></div></div>
    <p id="gameTutorialCopy">Red rows have to be done before you can sim.</p>`;
}

function firstRunPagesSlide() {
  // The sidebar's pages, each with its tabs (the playoff tabs appear with the playoffs).
  const pages = globalThis.CardPages;
  const groups = (pages?.GROUPS || []).map(([id, name]) => [name, (pages.PAGES || []).filter((page) => page.group === id && !/^playoff/.test(page.id)).map((page) => String(page.label))]);
  return `<h2 id="gameTutorialTitle">Pages</h2>
    <div class="first-run-pages">${groups.map(([name, items]) => `<div><b>${escapeHtml(name)}</b>${items.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>`).join("")}</div>
    <p id="gameTutorialCopy"></p>`;
}

function renderFirstRun() {
  const index = state.tutorial.index, steps = FIRST_RUN_STEPS, step = steps[index], last = index === steps.length - 1;
  const outlook = Boolean(state.home?.save?.season_slideshow?.pending);
  els.gameTutorial.hidden = false;
  els.gameTutorial.classList.add("is-first-run");
  els.gameTutorial.innerHTML = `
    <article class="first-run" role="dialog" aria-modal="true" aria-labelledby="gameTutorialTitle" aria-describedby="gameTutorialCopy" tabindex="-1">
      <div class="first-run-sheet">
        <header class="first-run-head"><span>Welcome</span><span>${String(index + 1).padStart(2, "0")} / ${String(steps.length).padStart(2, "0")}</span></header>
        <div class="first-run-body" aria-live="polite">${step.body()}</div>
      </div>
      <footer class="first-run-foot">
        <button type="button" class="first-run-skip" data-tutorial-action="skip">Skip</button>
        <div class="first-run-dots" aria-hidden="true">${steps.map((_, n) => `<i class="${n === index ? "is-now" : ""}"></i>`).join("")}</div>
        <button type="button" class="first-run-back" data-tutorial-action="previous" ${index === 0 ? "disabled" : ""}>Back</button>
        <button type="button" class="first-run-next" data-tutorial-action="next">${last ? (outlook ? "See the league" : "Go to Home") : "Next"}</button>
      </footer>
    </article>`;
  requestAnimationFrame(() => state.tutorial && els.gameTutorial.querySelector('[data-tutorial-action="next"]')?.focus({ preventScroll: true }));
}
function firstRunLayout() { return Boolean(globalThis.CardPages?.enabled?.() && globalThis.GameProgress); }
// A save's first run is still to come: the welcome goes first, the Preseason Outlook after it.
function firstRunDue() {
  if (!firstRunLayout() || state.tutorial || state.view !== "dashboard" || !state.currentSave || state.home?.save?.postseason_exit_required) return false;
  try { return !localStorage.getItem(TUTORIAL_COMPLETED_KEY); } catch { return false; }
}
const tutorialSteps = () => (firstRunLayout() ? FIRST_RUN_STEPS : GAME_TUTORIAL_STEPS);

function queueFirstRunTutorial() {
  if (state.home?.save?.postseason_exit_required) return;
  if (state.slideshowOpening || window.SeasonSlideshow?.isOpen()) return;
  if (state.tutorial || state.view !== "dashboard" || !state.currentSave || !document.querySelector("[data-card-board-tools]") || localStorage.getItem(TUTORIAL_COMPLETED_KEY)) return;
  clearTimeout(state.tutorialStartTimer);
  state.tutorialStartTimer = window.setTimeout(() => {
    if (!state.tutorial && state.view === "dashboard" && state.currentSave && !state.hydrating) startGameTutorial();
  }, 450);
}

function startGameTutorial(force = false) {
  if (!state.currentSave || state.view !== "dashboard" || (!force && localStorage.getItem(TUTORIAL_COMPLETED_KEY))) return;
  clearTimeout(state.tutorialStartTimer);
  state.tutorialReturnFocus = document.activeElement;
  state.tutorial = { index: 0 };
  document.getElementById("app").inert = true;
  renderGameTutorial();
}

function finishGameTutorial() {
  if (!state.tutorial) return;
  window.CardBoard?.endTutorialPreview();
  state.tutorial = null;
  localStorage.setItem(TUTORIAL_COMPLETED_KEY, "1");
  document.getElementById("app").inert = false;
  els.gameTutorial.hidden = true;
  els.gameTutorial.innerHTML = "";
  if (els.gameTutorial.classList.contains("is-first-run")) {
    // The welcome leads into the Preseason Outlook when one is waiting, then Home.
    els.gameTutorial.classList.remove("is-first-run");
    document.querySelector('.pages-nav-item[data-pages-go="home"]')?.click();
    maybeOpenSeasonSlideshow();
  }
  const returnFocus = state.tutorialReturnFocus;
  state.tutorialReturnFocus = null;
  if (returnFocus?.isConnected && !returnFocus.disabled) returnFocus.focus({ preventScroll: true });
  else document.querySelector("[data-window-switcher-open]")?.focus({ preventScroll: true });
}

function moveGameTutorial(direction) {
  if (!state.tutorial) return;
  const nextIndex = state.tutorial.index + direction;
  if (nextIndex < 0) return;
  if (nextIndex >= tutorialSteps().length) return finishGameTutorial();
  state.tutorial.index = nextIndex;
  renderGameTutorial();
}

function handleGameTutorialKeydown(event) {
  if (!state.tutorial) return;
  const root = els.gameTutorial;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopImmediatePropagation();
    finishGameTutorial();
    return;
  }
  if (event.key === "ArrowRight") {
    event.preventDefault();
    event.stopImmediatePropagation();
    moveGameTutorial(1);
    return;
  }
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    event.stopImmediatePropagation();
    moveGameTutorial(-1);
    return;
  }
  if (event.key === "Tab") {
    const focusable = [...root.querySelectorAll("button:not(:disabled)")];
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) {
      event.preventDefault();
      first?.focus();
    }
    event.stopImmediatePropagation();
    return;
  }
  if (!root.contains(event.target)) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

function handleGameTutorialWheel(event) {
  if (state.tutorial && !els.gameTutorial.contains(event.target)) event.preventDefault();
}

function blockGameTutorialBackgroundEvent(event) {
  if (!state.tutorial || els.gameTutorial.contains(event.target)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}

function resolveGameTutorialTarget(step) {
  for (const selector of step.target) {
    const target = document.querySelector(selector);
    if (!target || !target.getClientRects().length) continue;
    const style = getComputedStyle(target);
    if (style.visibility === "hidden" || style.display === "none") continue;
    const rect = target.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return target;
  }
  return document.querySelector("#nav") || document.querySelector("#content");
}

function renderGameTutorial() {
  if (!state.tutorial) return;
  if (firstRunLayout()) return renderFirstRun();
  const index = state.tutorial.index;
  const step = tutorialSteps()[index];
  const last = index === tutorialSteps().length - 1;
  window.CardBoard?.previewTutorialWindow(step.card);
  els.gameTutorial.hidden = false;
  els.gameTutorial.innerHTML = `
    <div class="game-tutorial-shade game-tutorial-shade--top" aria-hidden="true"></div>
    <div class="game-tutorial-shade game-tutorial-shade--left" aria-hidden="true"></div>
    <div class="game-tutorial-shade game-tutorial-shade--right" aria-hidden="true"></div>
    <div class="game-tutorial-shade game-tutorial-shade--bottom" aria-hidden="true"></div>
    <div class="game-tutorial-spotlight" aria-hidden="true"></div>
    <article class="game-tutorial-card" role="dialog" aria-modal="true" aria-labelledby="gameTutorialTitle" aria-describedby="gameTutorialCopy" tabindex="-1">
      <header class="game-tutorial-titlebar"><span>FRANCHISE FIELD GUIDE</span><span>${String(index + 1).padStart(2, "0")} / ${String(tutorialSteps().length).padStart(2, "0")}</span></header>
      <div class="game-tutorial-content" aria-live="polite">
        <p class="game-tutorial-kicker">${String(index + 1).padStart(2, "0")} · ${escapeHtml(step.kicker || "THE FRONT OFFICE")}</p>
        <h2 id="gameTutorialTitle">${escapeHtml(step.title)}</h2>
        <p id="gameTutorialCopy">${escapeHtml(step.body)}</p>
      </div>
      <footer class="game-tutorial-actions">
        <button type="button" class="game-tutorial-skip" data-tutorial-action="skip">Skip tutorial</button>
        <div class="game-tutorial-arrows">
          <button type="button" class="game-tutorial-arrow" data-tutorial-action="previous" aria-label="Previous step" title="Previous step" ${index === 0 ? "disabled" : ""}>←</button>
          <button type="button" class="game-tutorial-arrow" data-tutorial-action="next" aria-label="${last ? "Finish tutorial" : "Next step"}" title="${last ? "Finish tutorial" : "Next step"}">${last ? "✓" : "→"}</button>
        </div>
      </footer>
    </article>`;
  const target = resolveGameTutorialTarget(step);
  target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  requestAnimationFrame(() => {
    if (!state.tutorial) return;
    positionGameTutorial(target);
    els.gameTutorial.querySelector('[data-tutorial-action="next"]')?.focus({ preventScroll: true });
  });
}

function positionGameTutorial(target) {
  if (!target || !state.tutorial) return;
  const root = els.gameTutorial;
  const rect = target.getBoundingClientRect();
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const padding = 7;
  const left = Math.max(0, rect.left - padding);
  const top = Math.max(0, rect.top - padding);
  const right = Math.min(viewportWidth, rect.right + padding);
  const bottom = Math.min(viewportHeight, rect.bottom + padding);
  const panes = {
    top: [0, 0, viewportWidth, top],
    left: [0, top, left, Math.max(0, bottom - top)],
    right: [right, top, Math.max(0, viewportWidth - right), Math.max(0, bottom - top)],
    bottom: [0, bottom, viewportWidth, Math.max(0, viewportHeight - bottom)],
  };
  for (const [name, [x, y, width, height]] of Object.entries(panes)) {
    const pane = root.querySelector(`.game-tutorial-shade--${name}`);
    Object.assign(pane.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
  }
  const spotlight = root.querySelector(".game-tutorial-spotlight");
  Object.assign(spotlight.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });

  const card = root.querySelector(".game-tutorial-card");
  const cardRect = card.getBoundingClientRect();
  const gap = 18;
  const choices = [
    { side: "right", room: viewportWidth - rect.right, left: rect.right + gap, top: rect.top + rect.height / 2 - cardRect.height / 2 },
    { side: "left", room: rect.left, left: rect.left - cardRect.width - gap, top: rect.top + rect.height / 2 - cardRect.height / 2 },
    { side: "bottom", room: viewportHeight - rect.bottom, left: rect.left + rect.width / 2 - cardRect.width / 2, top: rect.bottom + gap },
    { side: "top", room: rect.top, left: rect.left + rect.width / 2 - cardRect.width / 2, top: rect.top - cardRect.height - gap },
  ].sort((a, b) => b.room - a.room);
  const placement = choices.find((choice) => choice.room >= (choice.side === "left" || choice.side === "right" ? cardRect.width + gap : cardRect.height + gap)) || choices[0];
  const cardLeft = Math.max(12, Math.min(placement.left, viewportWidth - cardRect.width - 12));
  const cardTop = Math.max(12, Math.min(placement.top, viewportHeight - cardRect.height - 12));
  card.dataset.side = placement.side;
  Object.assign(card.style, { left: `${cardLeft}px`, top: `${cardTop}px` });
}

function repositionGameTutorial() {
  if (!state.tutorial || firstRunLayout()) return;
  const target = resolveGameTutorialTarget(tutorialSteps()[state.tutorial.index]);
  positionGameTutorial(target);
}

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
    if (phase === "free_agency") {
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
  if (snapshot.phase_only) return snapshot;
  state.data.dashboard = snapshot.dashboard;
  if (team === userTeam()) { state.data.statusDashboard = snapshot.dashboard; globalThis.ContractTalks?.loadPromises?.(); }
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

async function loadSimulationPlayerRatings() {
  const currentDate = String(state.home?.save?.current_date || "").slice(0, 10);
  const cached = state.playerFinder?.saveId === state.currentSave
    && state.playerFinder.payload?.as_of_date === currentDate
    ? state.playerFinder.payload
    : null;
  const payload = cached || await action("player_finder", savePayload());
  return new Map((payload.rows || []).map((row) => [
    String(row.id || row.player_id || ""),
    row.display_ratings || row.ratings || {},
  ]).filter(([id, ratings]) => id && Object.keys(ratings).length));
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

async function loadSimulationWeekCalendar(dateText) {
  const calendar = await action("calendar", { ...savePayload(), ...dashboardWeekRange(dateText) });
  state.data.dashboardCalendar = mergeSimulationCalendar(state.data.dashboardCalendar, calendar);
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

async function advance(payload) {
  if (state.simulationRunning || state.busy || state.lotteryRevealRunning) return;
  state.simulationRunning = true;
  state.simulationId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  state.simulationStopRequested = false;
  state.simulationProcessedGames = new Set();
  const recordBefore = {...(state.home?.save?.user_team_record || {})};
  try {
    return await advanceSave(payload, state.simulationId);
  } finally {
    globalThis.GameSound?.result(recordBefore, state.home?.save?.user_team_record);
    window.AssistantGMPhone?.setSimulationPlaybackActive(false);
    state.simulationRunning = false;
    state.simulationId = "";
    state.simulationOfferIds = new Set();
    state.simulationOfferCount = 0;
    state.simulationStopRequested = false;
    state.simulationGameCache = null;
    state.simulationPlayerRatingsById = null;
    state.simulationOpponentResult = null;
    state.simulationPendingOpponent = null;
    state.simulationUpcomingGames = null;
    document.body.classList.remove("simulation-live");
    document.querySelector('[data-simulation-status]')?.remove();
    document.querySelectorAll('[data-minute-player]').forEach((input) => {
      input.disabled = Boolean(input.closest('.season-minute-row')?.classList.contains('injured'));
    });
    setBusy(state.busyDepth > 0 || state.hydrating);
    maybeCelebrateChampion();
    maybeOpenSeasonSlideshow();
    if(typeof maybeShowWantReminder==='function')maybeShowWantReminder();
  }
}

async function advanceSave(payload, simulationId) {
  if (!state.currentSave) return showToast("Create or select a save first.", true);
  if (requiredClipboardDecision()) return revealRequiredClipboardDecision();
  if (!(await ensureStartingFiveReadyForAdvance())) return;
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
  state.simulationPlayerRatingsById = await loadSimulationPlayerRatings().catch(() => new Map());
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
    document.body.classList.add("simulation-live");
    window.AssistantGMPhone?.setSimulationPlaybackActive(true);
    result = await action("advance_save", { ...savePayload(), ...payload }, {progress:displaySimulationProgress, simulationId});
  } catch (error) {
    state.home = originalHome;
    // Never replay an uncertain mutation after a dropped connection.
    await refreshHome().catch(()=>{});
    showToast(error.message || "Simulation failed. Your save has been refreshed.", true);
    throw error;
  }
  // A W/L banner still playing (sim finished or was stopped mid-animation)
  // finishes on the completed game; then the final snapshot shows the real next opponent.
  const resultHold = state.simulationOpponentResult;
  if (resultHold) { resultHold.final = true; await resultHold.done; }
  state.home = result.home;
  clearViewCaches();
  applyPhaseRouting();
  if (result.dashboard_snapshot && !result.dashboard_snapshot.phase_only) {
    applyDashboardSnapshot(result.dashboard_snapshot, userTeam());
  } else {
    await ensureViewData(true);
  }
  syncDevelopmentAdvanceState(previousDevelopmentSignature);
  render();
  if (result.trade_deadline_checkpoint) {
    showTradeDeadlinePrompt(result.trade_deadline_checkpoint, payload);
  } else if (result.postseason_checkpoint) {
    showPostseasonPrompt(result.postseason_checkpoint, payload);
  } else if (result.rookie_option_checkpoint) {
    // FA-REAL slice 2: the calendar stops on the rookie-option deadline while one of yours is undecided.
    const names = (result.rookie_option_checkpoint.pending || []).map((row) => row.name).join(", ");
    showToast(`Rookie-scale options are due today: ${names}. Decide them in Set The Roster; advancing again lets them lapse.`, true);
    window.CardBoard?.open("phase-set_roster-checklist");
  } else if (result.status === "stopped" || result.result?.status === "stopped") {
    const stoppedDate = result.result?.through_date || state.home?.save?.current_date;
    showToast(`Simulation stopped at ${formatDashboardShortDate(stoppedDate) || "the current date"}.`);
  } else {
    showToast(`Advanced to ${formatDashboardShortDate(state.home?.save?.current_date) || "the next date"}`);
  }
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
      currentStatus.textContent = state.simulationLastDate ? `Simulating · ${formatWrittenDate(state.simulationLastDate)}` : "Starting simulation…";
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

function simulationOfferRows(value) {
  if(Array.isArray(value)) return value;
  if(Array.isArray(value?.offers)) return value.offers;
  if(Array.isArray(value?.incoming_offers)) return value.incoming_offers;
  if(value?.offer&&typeof value.offer==='object') return simulationOfferRows(value.offer);
  return value&&typeof value==='object'?[value]:[];
}
function simulationOfferKey(offer) {
  const id=offer?.offer_id||offer?.id||offer?.proposal?.offer_id||offer?.proposal?.id;
  if(id!=null) return String(id);
  try { return JSON.stringify(offer); } catch { return String(offer); }
}
function simulationOfferTeamAbbrev(offer) {
  const proposal=offer?.proposal||offer?.trade_proposal||offer||{};
  const userId=String(state.home?.save?.user_team?.id||state.home?.save?.team?.id||'');
  const fromId=proposal.from_team_id||(typeof proposal.from_team==='object'?proposal.from_team?.id:proposal.from_team)||offer?.sender_team_id||offer?.proposing_team_id||'';
  const toId=proposal.to_team_id||(typeof proposal.to_team==='object'?proposal.to_team?.id:proposal.to_team)||'';
  const userAbbrev=userTeam();
  const isUser=id=>String(id)===userId||Boolean(id&&teamLabel(id)===userAbbrev);
  const otherId=isUser(fromId)?toId:isUser(toId)?fromId:'';
  const direct=otherId||offer?.sender_team_abbrev||offer?.proposing_team_abbrev||offer?.counterparty_team_abbrev||offer?.partner_team_abbrev||offer?.team_abbrev||'';
  if(direct) {
    const team=state.teams.find(row=>String(row.id||row.team_id||'')===String(direct));
    return team?.abbrev||teamLabel(direct);
  }
  const candidate=state.teams.find(row=>String(row.id||row.team_id||'')===String(fromId||toId));
  return candidate?.abbrev||teamLabel(fromId||toId)||'an NBA team';
}
function simulationOfferCountFromEvent(event) {
  const candidates=[event.pending_user_trade_offer_count,event.user_trade_offer_count,event.pending_offer_count,event.offer_count,event.pending_counts?.user_trade_offers,event.pending_counts?.trade_offers];
  const count=candidates.find(value=>value!==undefined&&value!==null&&Number.isFinite(Number(value)));
  return count===undefined?null:Math.max(0,Math.floor(Number(count)));
}
async function processSimulationTradeOffers(event) {
  const deltaKeys=['new_user_trade_offers','trade_offers_added','new_trade_offers','incoming_offers_added','trade_offer_arrivals'];
  let added=deltaKeys.flatMap(key=>simulationOfferRows(event[key]));
  const singular=event.trade_offer_arrived||event.new_trade_offer||event.new_offer||((/trade[_ -]?offer/i.test(String(event.kind||event.type||'')))?event.offer:null);
  if(singular) added.push(...simulationOfferRows(singular));
  const cumulativeValue=event.pending_user_trade_offers??event.user_trade_offers??event.pending_offers_snapshot??event.trade_offers??event.offers;
  const hasCumulative=cumulativeValue!==undefined&&cumulativeValue!==null;
  const cumulative=hasCumulative?simulationOfferRows(cumulativeValue):[];
  const previousCount=Number(state.simulationOfferCount||0);
  const ids=state.simulationOfferIds instanceof Set?state.simulationOfferIds:(state.simulationOfferIds=new Set());
  let fresh=[];
  if(added.length) {
    const batchKeys=new Set();
    fresh=added.filter(offer=>{
      const key=simulationOfferKey(offer);
      if(ids.has(key)||batchKeys.has(key)) return false;
      batchKeys.add(key); return true;
    });
  }
  if(cumulative.length) {
    const unseen=cumulative.filter(offer=>!ids.has(simulationOfferKey(offer)));
    if(!added.length&&!ids.size&&previousCount>0&&cumulative.length>previousCount) fresh=unseen.slice(-(cumulative.length-previousCount));
    else if(!added.length) fresh=unseen;
    for(const offer of cumulative) ids.add(simulationOfferKey(offer));
  }
  for(const offer of fresh) ids.add(simulationOfferKey(offer));
  const reportedCount=simulationOfferCountFromEvent(event);
  const nextCount=reportedCount??(hasCumulative?cumulative.length:previousCount+fresh.length);
  state.simulationOfferCount=nextCount;
  let phoneAlerts=fresh;
  const senderAbbrev=event.new_trade_offer_from_team_abbrev||event.trade_offer_from_team_abbrev||event.offer_sender_abbrev;
  const senderId=event.new_trade_offer_from_team_id||event.trade_offer_from_team_id||event.offer_sender_team_id;
  if(!phoneAlerts.length&&nextCount>previousCount&&(senderAbbrev||senderId)) {
    phoneAlerts=Array.from({length:nextCount-previousCount},(_,index)=>({id:`progress-offer:${event.date||'today'}:${nextCount-index}`,sender_team_abbrev:senderAbbrev,sender_team_id:senderId}));
  }
  if(state.home?.save) {
    state.home.save.pending_counts={...(state.home.save.pending_counts||{}),user_trade_offers:nextCount};
  }
  if(fresh.length||reportedCount!==null||hasCumulative) {
    const prior=state.data.dashboardOffers||{};
    const current=prior.offers||[];
    const merged=new Map(current.map(offer=>[simulationOfferKey(offer),offer]));
    for(const offer of hasCumulative?cumulative:fresh) merged.set(simulationOfferKey(offer),offer);
    if(hasCumulative) state.data.dashboardOffers={...prior,offers:cumulative};
    else if(fresh.length) state.data.dashboardOffers={...prior,offers:[...merged.values()]};
  }
  let displayedCount=previousCount;
  for(const offer of phoneAlerts) {
    if(nextCount>displayedCount) {
      displayedCount=Math.min(nextCount,displayedCount+1);
      window.CardBoard?.updateOfferCount(displayedCount,{animate:true});
    }
    globalThis.GameSound?.play("news");
    await window.AssistantGMPhone?.presentSimulationTradeOffer({
      teamAbbrev:simulationOfferTeamAbbrev(offer),
      date:event.date?formatWrittenDate(event.date):'Today',
    });
  }
  if(displayedCount!==nextCount||(!phoneAlerts.length&&(fresh.length||reportedCount!==null||hasCumulative))) {
    window.CardBoard?.updateOfferCount(nextCount,{animate:nextCount>previousCount&&!phoneAlerts.length});
  }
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
  status.textContent = state.simulationStopRequested ? "Stopping…" : event.date ? `Simulating · ${formatWrittenDate(event.date)}` : 'Starting simulation…';
  status.disabled = Boolean(state.simulationStopRequested);
  status.setAttribute("aria-label", state.simulationStopRequested ? "Stopping simulation" : "Stop simulation");
  // Live event contract: dashboard_stats contains a cumulative user-roster
  // snapshot; new_user_trade_offers contains arriving offers; and
  // pending_user_trade_offer_count is the current inbox count. Accept the
  // equivalent aliases below while the simulation stream is being aligned.
  // Stats rows may be display-ready or carry nested season totals.
  const statsSnapshot=event.dashboard_stats||event.player_stats_snapshot||event.player_stats||event.user_player_stats||event.user_stats||event.user_stats_snapshot||event.dashboard?.players||event.dashboard_snapshot?.dashboard||event.live_stats||event.stats_snapshot||null;
  if(statsSnapshot) window.updateDashboardStatsDuringSimulation?.(statsSnapshot);
  await processSimulationTradeOffers(event);
  if (!event.date || !state.home?.save) return;
  const previousDate = state.simulationLastDate;
  const dateChanged = event.date !== previousDate;
  state.simulationLastDate = event.date;
  state.home.save.current_date = event.date;
  if (dateChanged) state.calendarMonth = event.date.slice(0,7);
  if (event.calendar) state.data.dashboardCalendar = mergeSimulationCalendar(state.data.dashboardCalendar, event.calendar);
  if (dateChanged && previousDate && dashboardWeekRange(previousDate).from_date !== dashboardWeekRange(event.date).from_date) {
    await loadSimulationWeekCalendar(event.date).catch(() => {});
  }
  const time = document.querySelector('.season-command-date time');
  if (time) { time.dateTime = event.date; time.textContent = `${formatDashboardShortDate(event.date)}, ${event.date.slice(0,4)}`; }
  const teamRef = id => state.teams.find(team=>team.id===id) || {id,abbrev:String(id || '').replace('team_','').toUpperCase()};
  let standingsMoved = false;
  if (event.rotation) updateRotationDuringSimulation(event.rotation);
  if (event.team_signals) updateTeamSignalsDuringSimulation(event.team_signals);
  if (event.opponent) updateOpponentDuringSimulation(event.opponent);
  if (event.game) {
    standingsMoved = applyStandingsGameProgress(event);
    const game = {...event.game, date:event.date, home_team:teamRef(event.game.home_team_id), away_team:teamRef(event.game.away_team_id)};
    state.simulationGameCache.set(game.game_id, game);
    state.data.dashboardCalendar ||= {games:[]};
    state.data.dashboardCalendar.games = [...(state.data.dashboardCalendar.games || []).filter(g=>g.game_id!==game.game_id), {...game,status:'simulated'}];
    showSimulationOpponentResult(event);
  }
  const week = document.querySelector('[data-board-window="week"] .season-week-panel');
  if (week) {
    const oldBubble = week.querySelector('.season-week-day.today .season-week-node')?.getBoundingClientRect();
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
    const room = {...state.data.playoffs, playoff_state:raw, status:raw.status, round:raw.round,
      champion:raw.champion_team_id ? teamRef(raw.champion_team_id) : null,
      series:series.map(s=>({...s,teams:s.team_ids.map(id=>id?teamRef(id):null),score:s.team_ids.map(id=>s.wins?.[id] || 0),winner:s.winner_team_id?teamRef(s.winner_team_id):null})),
      play_in:Object.fromEntries(Object.entries(raw.play_in || {}).map(([conf, pi])=>[conf,{...pi,teams:Object.fromEntries(Object.entries(pi.teams || {}).map(([seed,id])=>[seed,teamRef(id)])),games:(pi.games || []).map(id=>state.simulationGameCache.get(id)).filter(Boolean)}]))};
    state.data.playoffs = room;
    if (shell) {
      const left = shell.scrollLeft;
      shell.innerHTML = playoffBracket(room.series,room.champion,room.play_in);
      shell.scrollLeft = left;
      const piConference = event.game ? Object.entries(raw.play_in || {}).find(([,pi])=>(pi.games || []).includes(event.game.game_id)) : null;
      const changed = event.series_id ? [...shell.querySelectorAll('[data-bracket-series]')].find(node=>node.dataset.bracketSeries===event.series_id) : piConference ? shell.querySelector(`.bracket-conference.${piConference[0].toLowerCase()} [data-play-in-stage="${piConference[1].games.indexOf(event.game.game_id)}"]`) : null;
      changed?.classList.add('simulation-score-update');
      animatePlayoffFlights(shell,flights);
    }
  }
  setBusy(true);
  const isUserGame = [event.game?.home_team_id,event.game?.away_team_id].includes(state.home.save.user_team?.id);
  const opponentFrame = document.querySelector('[data-board-window="opponent"]');
  const resultVisible = event.kind === "game" && isUserGame && opponentFrame
    && !opponentFrame.classList.contains("is-minimized") && opponentFrame.getClientRects().length > 0;
  if (event.kind==='game' && (event.playoffs || isUserGame)) await GameSimulation.wait(GameSimulation.reducedMotion()?25:resultVisible?480:180);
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
  if (!panel) return false;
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
  const table = document.querySelector('[data-board-window="minutes"] .season-minutes-table');
  const cardRows = table ? [...table.querySelectorAll(":scope > .season-minute-row")] : [];
  for (const update of updates) {
    const id = String(update.id || "");
    if (!id) continue;
    const minutes = Number(update.rotation_target_minutes ?? update.minutes_projection ?? 0);
    state.rotationDraft[id] = clampNumber(Number.isFinite(minutes) ? minutes : 0, 0, 48);
    if (update.rotation_user_set) state.rotationLockedPlayerIds.add(id);
    else state.rotationLockedPlayerIds.delete(id);
    const row = cardRows.find((item) => item.dataset.minuteRow === id);
    if (!row) continue;
    const injured = isPlayerInjured(update.health);
    const resting = playerIsResting({health:update.health});
    row.classList.toggle("injured", injured);
    row.classList.toggle("resting", resting);
    const input = row.querySelector("[data-minute-player]");
    if (input) input.disabled = injured || resting || state.simulationRunning;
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
    row.title = `${Number(metrics[key] || 0).toFixed(1)} team rating · ranked ${rank} of ${count}`;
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
  if (!panel) return;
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
  try {
    const response = await action("season_slideshow", {...savePayload(), kind, season});
    if (state.home?.save) state.home.save.season_slideshow = {pending: response.pending, available: response.available};
    if (state.tutorial || window.SeasonSlideshow.isOpen()) return false;
    if (state.modal) {
      // Opening by itself waits for the open window (it will try again when that closes); a requested one replaces it.
      if (auto) { state.seasonSlideshowAutoKeys?.delete(`${state.currentSave}:${kind}:${season}`); return false; }
      closeAllModals();
    }
    const shown = window.SeasonSlideshow.present(response.slideshow);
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
  if (firstRunDue()) return;   // the welcome first; it opens this when it ends
  state.seasonSlideshowAutoKeys ||= new Set();
  const key = `${state.currentSave}:${pending.kind}:${pending.season}`;
  if (state.seasonSlideshowAutoKeys.has(key)) return;
  state.seasonSlideshowAutoKeys.add(key);
  openSeasonSlideshow(pending.kind, pending.season, {auto:true}).catch(error => showToast(error.message || "Could not open the slideshow.", true));
}

window.addEventListener("season-slideshow-closed", () => {
  queueFirstRunTutorial();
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
  state.modal = {kind:'champion',title:'NBA Champions',body:`<section class="champion-celebration"><div class="champion-confetti" aria-hidden="true">${confetti}</div><img class="champion-trophy" src="/assets/header-art/exports/trophy-press-ink.png" alt="Championship trophy"/><h2>${escapeHtml(dashboardTeamName(champion) || champion)}</h2><p>${escapeHtml(state.home.save.season)} NBA Champions</p><button type="button" class="ui-command" data-champion-bracket data-close-modal>View Bracket</button></section>`};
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
  // Pages layout: no pause window. The sim has stopped on Home, whose list carries the deadline and whose button
  // reads "Sim past the deadline".
  if (firstRunLayout()) return landHomeForStop("The sim stopped: today is the trade deadline.");
  const followingDay = new Date(`${deadline}T00:00:00Z`);
  followingDay.setUTCDate(followingDay.getUTCDate() + 1);
  const target = checkpoint.requested_to_date > deadline ? checkpoint.requested_to_date : followingDay.toISOString().slice(0, 10);
  const resume = {...payload, to_date:target, next_event:false, checkpoint_days:payload.checkpoint_days || 31, trade_deadline_confirmed:deadline};
  delete resume.days;
  state.modal = {
    kind:"tradeDeadline", title:"Trade Deadline", subtitle:"", deadlineResume:resume,
    body:`<section class="trade-deadline-prompt"><strong class="trade-deadline-prompt-date">${escapeHtml(formatWrittenDate(deadline))}</strong><p>The sim is paused. This is the last day to trade before the deadline closes.</p><p>Enter the deadline to make deals, or continue simming to ${escapeHtml(formatWrittenDate(target))}.</p><div class="trade-deadline-prompt-actions"><button type="button" class="ui-command" data-enter-trade-deadline>Enter Trade Deadline</button><button type="button" class="ui-command" data-sim-through-deadline>Sim Through Deadline</button></div></section>`,
  };
  renderModal();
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

function savePayload() {
  return { save_path: state.currentSave };
}

function returnToSaveSelection() {
  state.lotteryRunId = (state.lotteryRunId || 0) + 1;
  state.lotteryRevealRunning = false;
  if (state.multiplayer.session) leaveMultiplayerSession(false);
  localStorage.removeItem(LAST_SAVE_KEY);
  state.currentSave = "";
  state.home = null;
  state.view = "dashboard";
  state.dashboardTeam = "";
  clearViewCaches();
  closeAllModals();
  render();
}

function render() {
  const save = state.home?.save;
  applyPhaseRouting();
  if (state.view !== "dashboard" || !state.currentSave) window.CardBoard?.unmount();
  document.body.dataset.view = state.currentSave ? state.view : "startup";
  els.startupScreen.hidden = Boolean(state.currentSave);
  if (!state.currentSave) {
    window.AssistantGMPhone?.hide();
    renderStartup();
    window.StartupVideoBackdrop?.sync();
    return;
  }
  els.startupScreen.hidden = true;
  window.StartupVideoBackdrop?.sync();
  document.getElementById("roomNavigation")?.remove();
  if (state.view !== "dashboard") {
    const navigation = document.createElement("nav");
    navigation.id = "roomNavigation";
    navigation.setAttribute("aria-label", "Room navigation");
    navigation.innerHTML = `<button type="button" data-interface-home aria-label="Back to this season">← This season</button><span>${escapeHtml(rowLabel(state.view === "freeagents" ? "free_agents" : state.view))}</span><button type="button" onclick="GameInterface.openPalette()" aria-label="Open commands">Commands <kbd>⌘K</kbd></button>`;
    els.content.before(navigation);
  }
  renderMultiplayerBar();
  syncNavActive();
  if (state.view !== "dashboard") stopDashboardRotatorClock();
  if (state.view === "dashboard") renderDashboard();
  // Trade Room is an overlay so the user never loses the dashboard context.
  if (state.view === "trade") {
    state.view = "dashboard";
    syncNavActive();
    renderDashboard();
  }
  if (state.view === "offers") renderOffers();
  if (state.view === "draft") renderDraft();
  if (state.view === "playoffs") renderPlayoffs();
  if (state.view === "freeagents" || state.view === "freeagency") renderFreeAgency();
  if (state.view === "staff") renderStaff();
  if (state.view === "league") renderLeague();
  if (state.view === "calendar") renderCalendar();
  if (state.view === "social") renderSocial();
  if (state.view === "settings") renderSettings();
  renderModal();
  syncAssistantGMPhone();
}

function renderStartup() {
  document.getElementById("roomNavigation")?.remove();
  els.content.innerHTML = "";
  els.startupScreen.hidden = false;
  updateStartupSaveControls();
  const grid = els.startupScreen.querySelector(".startup-grid");
  const league = state.multiplayer.league;
  if (!league) {
    grid.hidden = false;
    els.multiplayerLobby.hidden = true;
    els.multiplayerLobby.innerHTML = "";
    els.multiplayerLobby.lobbyMarkup = "";
    return;
  }
  grid.hidden = true;
  els.multiplayerLobby.hidden = false;
  const manager = state.multiplayer.manager || {};
  const isHost = league.host_manager_id === manager.id;
  const claimedByTeam = new Map((league.managers || []).filter((row) => row.team_id).map((row) => [row.team_id, row]));
  const allReady = Boolean(league.managers?.length) && league.managers.every((row) => row.ready);
  const markup = `
    <header class="multiplayer-lobby-head">
      <div>
        <h2>${escapeHtml(league.name || "Shared League")}</h2>
        <p>${league.managers?.length || 0} human GM${league.managers?.length === 1 ? "" : "s"} · AI controls every open team</p>
      </div>
      <button class="lobby-code" data-copy-lobby-code title="Copy join code">
        <span>Join code</span><strong>${escapeHtml(league.code || "")}</strong>
      </button>
    </header>
    <div class="multiplayer-lobby-layout">
      <section class="lobby-team-board">
        <div class="section-head">
          <h3>Claim Your Team</h3>
          <span>${claimedByTeam.size}/30 claimed</span>
        </div>
        <div class="lobby-team-grid">
          ${(league.teams || []).map((team) => {
            const owner = claimedByTeam.get(team.id);
            const mine = owner?.id === manager.id;
            return `<button
              class="lobby-team ${owner ? "claimed" : ""} ${mine ? "mine" : ""}"
              data-claim-team="${escapeAttr(team.id)}"
              ${owner && !mine ? "disabled" : ""}
              title="${escapeAttr(owner ? `${owner.display_name} controls ${team.name}` : `Claim ${team.name}`)}">
                <img src="/assets/team_logos/${escapeAttr(team.abbrev)}.png" alt="" />
                <span>${escapeHtml(team.abbrev)}</span>
                <small>${escapeHtml(owner?.display_name || "Open")}</small>
              </button>`;
          }).join("")}
        </div>
      </section>
      <aside class="lobby-control-rail">
        <section class="lobby-managers">
          <p class="eyebrow">Managers</p>
          ${(league.managers || []).map((row) => {
            const team = (league.teams || []).find((item) => item.id === row.team_id);
            return `<div class="lobby-manager-row ${row.id === manager.id ? "mine" : ""}">
              <span class="ready-light ${row.ready ? "ready" : ""}"></span>
              <strong>${escapeHtml(row.display_name)}</strong>
              <span>${escapeHtml(team?.abbrev || "Choosing")}${row.is_host ? " · Host" : ""}</span>
            </div>`;
          }).join("")}
        </section>
        <section class="lobby-rules">
          <p class="eyebrow">League Clock</p>
          <label>Opening rosters
            <select id="lobbyGameMode" ${isHost ? "" : "disabled"}>
              <option value="standard" ${league.settings?.game_mode !== "fantasy_draft" ? "selected" : ""}>Standard rosters</option>
              <option value="fantasy_draft" ${league.settings?.game_mode === "fantasy_draft" ? "selected" : ""}>Fantasy draft</option>
            </select>
          </label>
          <label>Advance
            <select id="lobbyAdvanceStep" ${isHost ? "" : "disabled"}>
              <option value="week" ${league.settings?.advance_step === "week" ? "selected" : ""}>One week per window</option>
              <option value="month" ${league.settings?.advance_step === "month" ? "selected" : ""}>One month per window</option>
            </select>
          </label>
          <label>Window length
            <input id="lobbyWindowSeconds" type="number" min="30" max="86400" value="${Number(league.settings?.action_window_seconds || 300)}" ${isHost ? "" : "disabled"} />
          </label>
          <label>Dynasty length
            <input id="lobbySeasonCount" type="number" min="1" max="20" value="${Number(league.settings?.season_count || 3)}" ${isHost ? "" : "disabled"} />
          </label>
          <label>Fantasy pick clock
            <input id="lobbyFantasyPickSeconds" type="number" min="15" max="600" value="${Number(league.settings?.fantasy_pick_seconds || 90)}" ${isHost ? "" : "disabled"} />
          </label>
          ${isHost ? '<button data-save-lobby-rules>Save League Rules</button>' : ""}
        </section>
        <div class="lobby-actions">
          <button data-lobby-ready class="${manager.ready ? "ready" : ""}" ${manager.team_id ? "" : "disabled"}>
            ${manager.ready ? "Ready ✓" : "Mark Ready"}
          </button>
          ${isHost ? `<button data-start-multiplayer class="primary-action" ${league.managers?.length >= 2 && allReady ? "" : "disabled"}>Start League</button>` : ""}
          <button data-leave-multiplayer>Leave Lobby</button>
        </div>
      </aside>
    </div>`;
  // The lobby is checked every two seconds. Redraw it only when something on it changed, so an open menu stays open
  // and a number being typed is not wiped.
  if (els.multiplayerLobby.lobbyMarkup === markup) return;
  els.multiplayerLobby.lobbyMarkup = markup;
  els.multiplayerLobby.innerHTML = markup;
  wireMultiplayerLobby();
}

function wireMultiplayerLobby() {
  const league = state.multiplayer.league;
  if (!league) return;
  els.multiplayerLobby.querySelector("[data-copy-lobby-code]")?.addEventListener("click", async () => {
    await navigator.clipboard?.writeText(league.code || "");
    showToast("Lobby code copied.");
  });
  els.multiplayerLobby.querySelectorAll("[data-claim-team]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        const next = await multiplayerRequest("claim_team", {
          team_id: button.dataset.claimTeam,
          expected_revision: state.multiplayer.league.revision,
        });
        state.multiplayer.league = next;
        state.multiplayer.manager = next.managers.find((row) => row.id === state.multiplayer.session.manager_id);
        renderStartup();
      } catch (error) {
        showToast(error.message || String(error), true);
      }
    });
  });
  els.multiplayerLobby.querySelector("[data-save-lobby-rules]")?.addEventListener("click", async () => {
    try {
      const next = await multiplayerRequest("update_settings", {
        expected_revision: state.multiplayer.league.revision,
        settings: {
          game_mode: document.getElementById("lobbyGameMode")?.value,
          advance_step: document.getElementById("lobbyAdvanceStep")?.value,
          action_window_seconds: Number(document.getElementById("lobbyWindowSeconds")?.value || 300),
          season_count: Number(document.getElementById("lobbySeasonCount")?.value || 3),
          fantasy_pick_seconds: Number(document.getElementById("lobbyFantasyPickSeconds")?.value || 90),
        },
      });
      state.multiplayer.league = next;
      renderStartup();
      showToast("League rules updated.");
    } catch (error) {
      showToast(error.message || String(error), true);
    }
  });
  els.multiplayerLobby.querySelector("[data-lobby-ready]")?.addEventListener("click", async () => {
    try {
      const next = await multiplayerRequest("set_ready", {
        ready: !state.multiplayer.manager?.ready,
        expected_revision: state.multiplayer.league.revision,
      });
      state.multiplayer.league = next.league || next;
      state.multiplayer.manager = state.multiplayer.league.managers.find(
        (row) => row.id === state.multiplayer.session.manager_id,
      );
      renderStartup();
    } catch (error) {
      showToast(error.message || String(error), true);
    }
  });
  els.multiplayerLobby.querySelector("[data-start-multiplayer]")?.addEventListener("click", async () => {
    try {
      const next = await multiplayerRequest("start_league", {
        expected_revision: state.multiplayer.league.revision,
      });
      state.multiplayer.league = next;
      state.multiplayer.manager = next.managers.find((row) => row.id === state.multiplayer.session.manager_id);
      state.currentSave = next.save_path;
      localStorage.setItem(LAST_SAVE_KEY, next.save_path);
      await refreshHome();
      startMultiplayerPolling();
    } catch (error) {
      showToast(error.message || String(error), true);
    }
  });
  els.multiplayerLobby.querySelector("[data-leave-multiplayer]")?.addEventListener("click", () => {
    leaveMultiplayerSession();
  });
}

function renderMultiplayerBar() {
  if (!els.multiplayerBar) return;
  const league = state.multiplayer.league;
  const manager = state.multiplayer.manager;
  if (!league || league.status !== "active") {
    els.multiplayerBar.hidden = true;
    els.multiplayerBar.innerHTML = "";
    return;
  }
  els.multiplayerBar.hidden = false;
  const deadline = Date.parse(league.clock?.deadline_at || "");
  const seconds = Number.isFinite(deadline) ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : 0;
  els.multiplayerBar.innerHTML = `
    <span class="multiplayer-live"><i></i>${escapeHtml(league.code)}</span>
    <span>${escapeHtml(manager?.display_name || "GM")} · ${escapeHtml(multiplayerTeamAbbrev() || "")}</span>
    <strong>${league.clock?.pause_reason === "trade_deadline" ? "Trade deadline · Paused" : formatClock(seconds)}</strong>
    <button data-human-trade-inbox>GM Offers ${state.multiplayer.humanTradeOffers.filter((offer) => offer.direction === "incoming").length}</button>
    <button data-multiplayer-ready>${manager?.ready ? "Ready ✓" : "Ready Up"}</button>`;
  els.multiplayerBar.querySelector("[data-human-trade-inbox]")?.addEventListener("click", openHumanTradeInbox);
  els.multiplayerBar.querySelector("[data-multiplayer-ready]")?.addEventListener("click", async () => {
    if (!state.multiplayer.manager?.ready && state.home?.save?.current_date === tradeDeadlineDate()
        && !hasAcknowledgedTradeDeadline(tradeDeadlineDate())) return showTradeDeadlinePrompt();
    try {
      const result = await multiplayerRequest("set_ready", {
        ready: !state.multiplayer.manager?.ready,
        expected_revision: state.multiplayer.league.revision,
      });
      state.multiplayer.league = result.league || result;
      state.multiplayer.manager = state.multiplayer.league.managers.find(
        (row) => row.id === state.multiplayer.session.manager_id,
      );
      if (result.status === "advanced") {
        await refreshHome();
        if (result.result?.trade_deadline_checkpoint) showTradeDeadlinePrompt(result.result.trade_deadline_checkpoint);
      }
      renderMultiplayerBar();
    } catch (error) {
      showToast(error.message || String(error), true);
    }
  });
}

function openHumanTradeInbox() {
  const offers = state.multiplayer.humanTradeOffers || [];
  state.modal = {
    kind: "humanTradeOffers",
    title: "Human GM Trade Desk",
    subtitle: `${offers.filter((offer) => offer.direction === "incoming").length} incoming · ${offers.filter((offer) => offer.direction === "outgoing").length} awaiting response`,
    body: `<div class="trade-offers-list">
      ${offers.map((offer) => `
        <article class="trade-candidate-card ${offer.direction}">
          <header class="trade-candidate-head">
            <div><span>${offer.direction === "incoming" ? "Incoming from another GM" : "Awaiting another GM"}</span><strong>${escapeHtml(offer.headline || tradeHeadline(offer.candidate))}</strong></div>
            <span class="trade-legal-badge legal">PENDING</span>
          </header>
          <div class="trade-candidate-evals">${(offer.candidate?.evaluations || []).map(tradeEvaluationPanel).join("")}</div>
          ${offer.direction === "incoming"
            ? `<footer><p>The engine will revalidate every asset at acceptance.</p><div><button data-human-trade-reject="${escapeAttr(offer.id)}" class="trade-reject-button">Reject</button><button data-human-trade-accept="${escapeAttr(offer.id)}" class="trade-accept-button">Accept Trade</button></div></footer>`
            : `<footer><p>The other manager has not answered yet.</p></footer>`}
        </article>`).join("") || `<div class="trade-offers-empty"><strong>Your shared desk is clear.</strong><span>No human-manager proposals are waiting.</span></div>`}
    </div>`,
  };
  renderModal();
}

async function respondHumanTrade(offerId, decision) {
  try {
    const result = await multiplayerRequest("respond_human_trade", {
      offer_id: offerId,
      decision,
      expected_revision: state.multiplayer.league.revision,
      idempotency_key: newIdempotencyKey(`human-trade-${decision}`),
    });
    state.multiplayer.league.revision = Number(result.revision);
    const inbox = await multiplayerRequest("human_trade_offers");
    state.multiplayer.humanTradeOffers = inbox.offers || [];
    showToast(decision === "accept" ? "Human trade completed." : "Human trade rejected.");
    await refreshHome();
    openHumanTradeInbox();
    renderMultiplayerBar();
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

function multiplayerTeamAbbrev() {
  const id = state.multiplayer.manager?.team_id;
  return (state.teams || []).find((team) => team.id === id)?.abbrev || "";
}

function formatClock(totalSeconds) {
  const minutes = Math.floor(Math.max(0, totalSeconds) / 60);
  const seconds = Math.max(0, totalSeconds) % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function applyPhaseRouting() {
  if (!state.currentSave || !state.home?.save) return;
  // Seasonal command rooms now live inside the dashboard. Keep the legacy
  // routes callable, but never strand a save on a separate full-page screen.
  const phase = dashboardPhaseKind();
  if ((!phase || isClipboardPhase(phase)) && ["draft", "playoffs", "freeagents", "freeagency", "staff", "calendar"].includes(state.view)) {
    state.clipboardRequestedView = state.view;
    state.view = "dashboard";
    return;
  }
  if ((state.view === "draft" && phase === "draft") ||
      (state.view === "playoffs" && phase === "playoffs") ||
      (["freeagents", "freeagency"].includes(state.view) && phase === "free_agency")) state.view = "dashboard";
}

function requiredClipboardDecision() {
  if (Number(state.home?.save?.pending_counts?.staff || 0) > 0) return "staff_retention";
  if (Number(state.home?.save?.pending_counts?.cutdowns || 0) > 0) return "cutdown";
  // FA-REAL slice 4: the user's roster below the minimum (the game no longer fills it): games wait for a signing.
  if (Number(state.home?.save?.pending_counts?.roster_minimum || 0) > 0) return "cutdown";
  return "";
}

// FA-REAL slice 4: the roster window (standard spots and two-way places) is available in preseason (stop 4, the
// opening roster) and through the regular season (two-way call-ups and conversions), even when no cut is required.
function preseasonRosterViewOpen() {
  return ["preseason", "regular_season"].includes(String(state.home?.save?.phase || ""));
}

function revealRequiredClipboardDecision() {
  const kind = requiredClipboardDecision();
  window.CardBoard?.open(`phase-${kind}-decision`);
  showToast(kind === "staff_retention" ? "Resolve staff retention before advancing." : "Complete the roster cutdown before advancing.", true);
}

function dashboardPhaseKind() {
  const required = requiredClipboardDecision();
  if (required) return required;
  if (state.home?.save?.postseason_exit_required) return "playoffs";
  const phase = String(state.home?.save?.phase || "");
  if (phase === "fantasy_draft") return "fantasy_draft";
  if (phase === "play_in" || phase === "playoffs") return "playoffs";
  if (phase === "draft_lottery" || phase === "draft") return "draft";
  if (phase === "re_signing" || phase === "free_agency") return "free_agency";
  return "";
}

function syncNavActive() {
  for (const button of els.nav.querySelectorAll("button[data-view]")) {
    button.classList.toggle("active", button.dataset.view === state.view || (button.dataset.view === "freeagents" && state.view === "freeagency"));
  }
}

function renderDashboard() {
  window.CardBoard?.unmount();
  const dash = state.data.dashboard || {};
  const rows = rosterRows(dash);
  const viewedTeam = teamLabel(dash.team || state.dashboardTeam || userTeam());
  const editable = !state.hydrating && viewedTeam === userTeam();

  state.dashboardTab = "overview";

  els.content.innerHTML = `
    <section class="section dashboard-shell">
      <div id="dashboardTab"></div>
    </section>`;

  renderDashboardTab(rows, dash, editable);
}

function rememberFantasyBoardScroll() {
  const board = document.querySelector(".fantasy-player-table");
  if (board) state.fantasyBoardScrollTop = board.scrollTop;
}

function restoreFantasyBoardScroll() {
  const board = document.querySelector(".fantasy-player-table");
  if (!board) return;
  const savedTop = Number(state.fantasyBoardScrollTop || 0);
  board.scrollTop = savedTop;
  requestAnimationFrame(() => {
    const currentBoard = document.querySelector(".fantasy-player-table");
    if (currentBoard) currentBoard.scrollTop = savedTop;
  });
}

// Glass look: the board's light and the title-bar tint come from the user's team colours. A colour too light to tint
// dark glass (Brooklyn's white, San Antonio's silver) falls back to a deep slate blue.
function applyTeamGlass(team = userTeam()) {
  const [first, second] = TEAM_BRAND_COLORS[team] || [];
  const usable = (hex) => {
    const value = String(hex || "").replace("#", "");
    if (value.length !== 6) return false;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) < 200;
  };
  const a = usable(first) ? first : usable(second) ? second : "#2f6fb7";
  const b = usable(second) && second !== a ? second : "#c8563a";
  document.documentElement.style.setProperty("--team-a", a);
  document.documentElement.style.setProperty("--team-b", b);
  // The board behind the glass is the team's arena (the user picked each picture, 2026-11-24).
  const root = document.documentElement;
  if (TEAM_BRAND_COLORS[team]) {
    // The picture follows the phase of the year where the team has more than one photo, and lives on one moving
    // layer behind the game (arena.js). The variable stays as the still picture for anything that reads it.
    const phase = state.home?.save?.phase || "";
    root.style.setProperty("--arena-image", `url("${globalThis.ArenaBackdrop?.urlFor?.(team, phase) || `/assets/arenas/${team}.jpg`}")`);
    root.dataset.arena = team;
    globalThis.ArenaBackdrop?.show?.(team, phase);
  } else {
    root.style.removeProperty("--arena-image");
    delete root.dataset.arena;
    globalThis.ArenaBackdrop?.hide?.();
  }
}

// The list of phase pictures arrives a moment after the page: show the right one then.
globalThis.addEventListener?.("arena-phases-ready", () => { try { if (state.home) applyTeamGlass(); } catch { /* no save open yet */ } });

function renderDashboardTab(rows) {
  applyTeamGlass();
  // Development projections are per day: drop them when the date or save changes.
  const devKey = `${state.currentSave}:${state.home?.save?.current_date || ""}`;
  if (state.devProjectionKey !== devKey) { state.devProjectionKey = devKey; state.data.devProjection = null; }
  const target = document.getElementById("dashboardTab");
  const dash = state.data.dashboard || {};
  const editable = !state.hydrating && teamLabel(dash.team || state.dashboardTeam) === userTeam();
  const readonlyClass = editable ? "" : " readonly-card";
  const phaseKind = dashboardPhaseKind();
  if (state.dashboardTab === "overview") {
    const viewedTeam = teamLabel(dash.team || state.dashboardTeam || userTeam());
    document.body.dataset.dashboardExperience = "unified";
    target.innerHTML = unifiedDashboardMarkup(rows, dash, editable, readonlyClass, phaseKind, viewedTeam);
    wireDashboardOverview(editable);
    if ((!phaseKind || isClipboardPhase(phaseKind)) && typeof mountDashboardCardBoard === "function") {
      mountDashboardCardBoard(target);
      setTimeout(() => window.CardBoard?.fitContent?.("development"), 0);
      wireRotationResetAllControl(target);
    }
    wireSeasonOpponentSorting(target);
    wireHouseTables(target);
    wireSeasonOpponentInjuryTicker(target);
    if (phaseKind) {
      wireDashboardPhaseWorkspace(phaseKind, target);
    }
    // The opening-roster window is open all preseason, outside the cut-down phase: its Keep / Waive / Buy out
    // choices and two-way buttons need wiring then too (round 6 testing: they did nothing in preseason).
    if (phaseKind !== "cutdown" && typeof preseasonRosterViewOpen === "function" && preseasonRosterViewOpen()) wireCutdownWorkspace(target);
    if (!phaseKind && state.data.freeagency) wireFreeAgencyMarket(target);
    if (!phaseKind && state.data.setRoster) {
      target.querySelectorAll("[data-set-roster-checklist]").forEach(wireOffseasonChecklist);
      maybeOpenSetRosterWindow();
    }
    if (phaseKind === "fantasy_draft") restoreFantasyBoardScroll();
    if (state.clipboardRequestedView) {
      const view = state.clipboardRequestedView;
      state.clipboardRequestedView = null;
      openClipboardWindow(view).catch(error => showToast(error.message || String(error), true));
    }
    if (!phaseKind) {
      startLeagueEventRotator();
      startSummaryLeaderRotator();
      startDashboardMarketRotators();
    }
    return;
  }
  target.innerHTML = contractsBlock(rows, dash);
  wireContractsBlock();
}

function unifiedDashboardMarkup(rows, dash, editable, readonlyClass, phaseKind, viewedTeam) {
  if (phaseKind && !isClipboardPhase(phaseKind)) {
    return `<div class="unified-phase-dashboard" data-phase="${escapeAttr(phaseKind)}" ${teamBrandStyle(viewedTeam)}>
      ${dashboardPhaseWorkspace(phaseKind)}
      ${phaseKind === 'staff_retention' ? '' : '<button type="button" class="unified-phase-settings" data-dashboard-settings aria-label="Settings" title="Settings">⚙</button>'}
    </div>`;
  }
  return seasonCommandDashboardMarkup(rows, dash, editable, viewedTeam);
}

function seasonCommandDashboardMarkup(rows, dash, editable, viewedTeam) {
  const save = state.home?.save || {};
  const logo = teamLogoSrc(viewedTeam);
  const shortDate = formatDashboardShortDate(save.current_date);
  const dateLabel = shortDate
    ? `${shortDate}, ${String(save.current_date).slice(0, 4)}`
    : formatWrittenDate(save.current_date) || save.current_date || "";
  const disabled = editable ? "" : "disabled";
  return `<div class="season-command-dashboard" ${teamBrandStyle(viewedTeam)}>
    <header class="season-command-header">
      <div class="season-command-club">
        ${logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(viewedTeam)} logo" />` : ""}
        <span>${escapeHtml(dashboardTeamName(viewedTeam))}</span>
        <div class="season-command-date">
          <time datetime="${escapeAttr(save.current_date || "")}">${escapeHtml(dateLabel)}</time>
          ${globalThis.CardPages?.enabled?.() && globalThis.GameProgress ? "" : offseasonStepsChip(save.phase) || `<span>${escapeHtml(seasonPhaseLabel(save.phase || "season"))}</span>`}
        </div>
        ${viewedTeam !== userTeam() ? `<button type="button" data-dashboard-team-reset>My Team</button>` : ""}
        ${viewedTeam !== userTeam() && dash.front_office_read ? teamFrontOfficeButton(dash.front_office_read) : ""}
      </div>
      <div class="season-command-actions">
        ${save.current_date === tradeDeadlineDate() ? '<button type="button" class="trade-deadline-today ui-command" data-trade-deadline-open>Trade deadline · Today</button>' : ""}
        <button type="button" data-dashboard-player-finder ${disabled}>Player Finder</button>
        <button type="button" data-dashboard-settings>Settings</button>
      </div>
    </header>
    <main class="season-command-grid">
      <section class="season-command-panel season-front-panel">${globalThis.CardPages?.enabled?.() ? globalThis.HomeFront?.markup?.() || "" : ""}</section>
      <section class="season-command-panel season-stories-panel">${globalThis.CardPages?.enabled?.() ? globalThis.HomeFront?.storiesPage?.() || "" : ""}</section>
      <div class="season-diagnostics-row">
        <section class="season-command-panel season-identity-panel">${seasonIdentityCard(rows, dash)}</section>
        <div class="season-signals-panel">${seasonTeamSignalsCard(dash)}</div>
        <div class="season-radars-panel">${seasonTeamRadarsCard(dash)}</div>
        <section class="season-command-panel season-standings-panel standings-card">${seasonStandingsCard(viewedTeam)}</section>
        <div class="season-matchup-stack">
          <section class="season-command-panel season-week-panel">${seasonWeekCard(dash, viewedTeam)}</section>
          <section class="season-command-panel season-opponent-panel">${seasonOpponentCard(dash, viewedTeam)}</section>
        </div>
      </div>
      <div class="season-operations-row">
        <section class="season-command-panel season-minutes-panel">${seasonMinutesCard(rows, editable)}</section>
        <section class="season-command-panel season-development-panel">${seasonDevelopmentCard(rows)}</section>
        <div class="season-intelligence-grid">
          <section class="season-command-panel season-efficiency-panel">${seasonEfficiencyCard(dash)}</section>
          <section class="season-command-panel season-prospects-panel">${seasonProspectsCard()}</section>
          <div class="season-intelligence-lower">
            <div class="season-awards-panel">${seasonAwardsCard(editable)}</div>
            <section class="season-command-panel season-staff-panel">${seasonStaffCard(dash)}</section>
          </div>
        </div>
      </div>
    </main>
    ${seasonLeagueWire()}
  </div>`;
}

function seasonPanelHeader(title, action = "", artwork = "") {
  return `<header class="season-panel-header"><h2>${artwork ? gameArtworkTitle(title, artwork) : escapeHtml(title)}</h2>${action}</header>`;
}

function seasonIdentityCard(rows, dash) {
  return `${seasonPanelHeader("Team Identity")}
    <div class="season-identity-body">${spatialHeatmapMarkup(dash.spatial_profile, { compact: true })}</div>`;
}

function seasonTeamSignalsCard(dash) {
  const identity = dash.team_identity || {};
  const metrics = identity.metrics || {};
  const ranks = identity.ranks || {};
  const count = Number(identity.league_team_count || identity.team_count || 30);
  const broad = [
    ["Overall", "overall", metrics.overall, ranks.overall],
    ["Offense", "offense", metrics.offense, ranks.offense],
    ["Defense", "defense", metrics.defense, ranks.defense],
  ];
  const morale = state.data.dashboardMorale || {};
  const moraleRows = [
    ["Locker Room", averageNumber((morale.players || []).map((item) => item.morale?.overall ?? item.morale), 50)],
    ["Coach Trust", morale.team_morale?.overall ?? morale.team_morale ?? 50],
    ["Owner", morale.owner_confidence?.overall ?? morale.owner_confidence ?? 50],
    ["Fans", morale.fan_confidence?.overall ?? morale.fan_confidence ?? 50],
  ];
  const factors = state.data.dashboardTrends?.four_factors || [];
  return [
    ["Team Signals", broad.map(([label, key, value, rank]) => seasonIdentityBar(label, key, value, rank, count)).join("")],
    ["Morale", moraleRows.map(([label, value]) => seasonMoraleBar(label, value)).join("")],
    ["Four Factors", factors.map((factor) => seasonFactorBar(factor)).join("") + (factors.length ? seasonFactorLegend() : "")],
  ].map(([title, body]) => `<section class="season-command-panel season-signal-card">${seasonPanelHeader(title)}<div class="season-identity-signals">${body}</div></section>`).join("");
}

function seasonTeamRadarsCard(dash) {
  const identity = dash.team_identity || {};
  const ranks = identity.ranks || {};
  const count = Number(identity.league_team_count || identity.team_count || 30);
  const offenseAxes = [
    ["Shooting", "spacing"],
    ["Range", "spacing"],
    ["Creation", "creation"],
    ["Passing", "creation"],
    ["Rim pressure", "offense"],
    ["Off. rebounding", "depth"],
  ];
  const defenseAxes = [
    ["Defense", "defense"],
    ["Effort", "defense"],
    ["Screen nav", "defense"],
    ["Rim deterrence", "rim_protection"],
    ["Rebounding", "depth"],
    ["Athleticism", "defense"],
  ];
  return `<div class="season-radars-stack">
      ${seasonIdentityRadar("Offense", offenseAxes, ranks, count)}
      ${seasonIdentityRadar("Defense", defenseAxes, ranks, count)}
    </div>`;
}

function seasonIdentityBar(label, key, value, rank, count) {
  const numericRank = Number(rank || count);
  const width = clampNumber(((count - numericRank + 1) / Math.max(1, count)) * 100, 3, 100);
  return `<div class="season-signal-row" data-team-signal-key="${escapeAttr(key)}" title="${Number(value || 0).toFixed(1)} team rating · ranked ${numericRank} of ${count}">
    <span>${escapeHtml(label)}</span><i><b style="${performanceBarStyle(width)};background-color:${performanceBarColor(width)} !important"></b></i><strong data-team-signal-rank>#${numericRank}/${count}</strong>
  </div>`;
}

function seasonMoraleBar(label, value) {
  const score = clampNumber(Number(value || 0), 0, 100);
  return `<div class="season-signal-row"><span>${escapeHtml(label)}</span><i><b style="${performanceBarStyle(score)}"></b></i><strong>${score.toFixed(0)}</strong></div>`;
}

// Plain-language meaning of each of the four factors, shown on hover (the labels are the standard short names).
const FOUR_FACTOR_MEANINGS = {
  efg: "Effective field-goal %: shooting accuracy, counting a made three as one and a half makes. Higher is better.",
  tov: "Turnover %: share of possessions that end in a turnover. Lower is better.",
  oreb: "Offensive rebound %: share of your own misses you grab back. Higher is better.",
  ftr: "Free-throw rate: free-throw attempts per shot attempt, a sign of getting to the line. Higher is better.",
};

// Four Factors (taste pass 2026-11-23): a league box plot per factor (lowest to highest team as the whisker, the
// middle half as the box, the median as a tick) with this team as a coloured dot. The dot and the number share one
// colour, red to blue by league rank (rank already accounts for turnovers being better low).
// One small key under the Four Factors range charts (taste deck round 2): what the line, box, tick and dot mean.
function seasonFactorLegend() {
  return `<div class="season-factor-legend" aria-hidden="true"><span><i class="whisker"></i>League range</span><span><i class="iqr"></i>Middle half</span><span><i class="median"></i>Median</span><span><i class="dot"></i>Us</span><span class="season-factor-legend-better">right is better</span></div>`;
}

function seasonFactorBar(factor) {
  const score = clampNumber(Number(factor.score || 0), 0, 100);
  const value = Number(factor.value || 0);
  const average = Number(factor.league_average || 0);
  const spread = factor.league_spread || {};
  const known = ["min", "q1", "median", "q3", "max"].every(key => Number.isFinite(Number(spread[key])));
  // Round 3: every row's league range spans the same width (lowest team at 8%, highest at 92%), and right is always
  // better: turnovers, where lower is better, are drawn mirrored.
  const low = known ? Number(spread.min) : Math.min(value, average) - 1;
  const high = known ? Number(spread.max) : Math.max(value, average) + 1;
  const lowerIsBetter = factor.key === "tov";
  const at = number => {
    const share = clampNumber(8 + (Number(number) - low) / Math.max(0.001, high - low) * 84, 1, 99);
    return `${(lowerIsBetter ? 100 - share : share).toFixed(1)}%`;
  };
  const between = (a, b) => { const [x1, x2] = [parseFloat(at(a)), parseFloat(at(b))].sort((m, n) => m - n); return `left:${x1.toFixed(1)}%;right:${(100 - x2).toFixed(1)}%`; };
  const color = performanceBarColor(score);
  const meaning = FOUR_FACTOR_MEANINGS[factor.key] ? `${FOUR_FACTOR_MEANINGS[factor.key]} ` : "";
  const rank = factor.rank && factor.team_count ? ` Rank #${factor.rank} of ${factor.team_count}.` : "";
  const league = known
    ? `League: lowest ${Number(spread.min).toFixed(1)}, middle half ${Number(spread.q1).toFixed(1)}–${Number(spread.q3).toFixed(1)}, median ${Number(spread.median).toFixed(1)}, highest ${Number(spread.max).toFixed(1)}.`
    : `League average ${average.toFixed(1)}.`;
  const box = known
    ? `<span class="season-factor-whisker" style="${between(spread.min, spread.max)}"></span><span class="season-factor-iqr" style="${between(spread.q1, spread.q3)}"></span><span class="season-factor-median" style="left:${at(spread.median)}"></span>`
    : `<span class="season-factor-median" style="left:${at(average)}"></span>`;
  return `<div class="season-signal-row season-factor-row" title="${escapeAttr(`${meaning}${league}${rank}`)}" style="--factor-color:${color}">
    <span>${escapeHtml(factor.label || "Factor")}</span><span class="season-factor-box" role="img" aria-label="${escapeAttr(`${factor.label || "Factor"} ${value.toFixed(1)}. ${league}`)}">${box}<span class="season-factor-dot" style="left:${at(value)}"></span></span><strong class="season-factor-value">${value.toFixed(1)}</strong>
  </div>`;
}

function performanceBarColor(value) {
  const amount = clampNumber(Number(value || 0) / 100, 0, 1);
  const stops = [
    [0, [216, 75, 87]],
    [0.34, [229, 128, 82]],
    [0.52, [216, 190, 108]],
    [0.74, [105, 166, 216]],
    [1, [57, 120, 212]],
  ];
  const upperIndex = Math.max(1, stops.findIndex(([stop]) => amount <= stop));
  const [lowerStop, lowerColor] = stops[upperIndex - 1];
  const [upperStop, upperColor] = stops[upperIndex];
  const progress = upperStop === lowerStop ? 0 : (amount - lowerStop) / (upperStop - lowerStop);
  const channel = (index) => Math.round(lowerColor[index] + (upperColor[index] - lowerColor[index]) * progress).toString(16).padStart(2, "0");
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

// Player rating bars (OVR/OFF/DEF), everywhere in the game: the fill and colour spread across the range players
// actually occupy on the display scale (about 65-95 in the 2026-27 league), so a 77 and a 94 differ at a glance. Only
// the drawing changes; the number beside the bar is the rating itself (playtest 2026-11-22).
const PLAYER_BAR_FLOOR = 60;
const PLAYER_BAR_CEILING = 98;
function playerRatingBarStyle(value) {
  const number = Number(value);
  const fill = Number.isFinite(number)
    ? clampNumber((number - PLAYER_BAR_FLOOR) / (PLAYER_BAR_CEILING - PLAYER_BAR_FLOOR) * 100, 3, 100)
    : 0;
  return `--fill:${fill.toFixed(1)}%;--bar-color:${performanceBarColor(fill)};--rating-ink:${ratingInkColor(fill)}`;
}

// Text-safe version of the rating colour scale (taste deck 2026-11-23: ratings in tables are coloured numbers,
// red low to blue high). Same stops as performanceBarColor, darkened so the number reads on light rows.
function ratingInkColor(value) {
  const amount = clampNumber(Number(value || 0) / 100, 0, 1);
  // Darkened mid stops (round 3 contrast check): every rating colour is at least 5:1 on the light rows.
  // On clear (dark) glass the same scale runs in light tints, each at least 5:1 on the darkest glass.
  const stops = typeof clearGlass === "function" && clearGlass()
    ? [[0, [255, 128, 128]], [0.34, [255, 180, 118]], [0.52, [244, 216, 118]], [0.74, [150, 208, 255]], [1, [182, 198, 255]]]
    : [[0, [158, 32, 46]], [0.34, [152, 66, 20]], [0.52, [112, 86, 8]], [0.74, [30, 94, 150]], [1, [20, 64, 158]]];
  const upperIndex = Math.max(1, stops.findIndex(([stop]) => amount <= stop));
  const [lowerStop, lowerColor] = stops[upperIndex - 1];
  const [upperStop, upperColor] = stops[upperIndex];
  const progress = upperStop === lowerStop ? 0 : (amount - lowerStop) / (upperStop - lowerStop);
  const channel = (index) => Math.round(lowerColor[index] + (upperColor[index] - lowerColor[index]) * progress).toString(16).padStart(2, "0");
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

function performanceBarStyle(value) {
  const score = clampNumber(Number(value || 0), 0, 100);
  return `--fill:${score}%;--bar-color:${performanceBarColor(score)}`;
}

// Court heat maps (Team Identity, player Court Influence, trade comparisons). Taste pass 2026-11-23: each court
// region is filled as a whole with its colour, and a sparse set of large hexes marks only the spots with real volume.
// Colour is league-relative: each region is compared with the league's typical team (or player) in that same
// region and view, and divided by how far the league spreads around it, so the strongest regions reach full colour
// and an ordinary region stays neutral. Display only; the values themselves are the engine's.
//
// Red (worse than the league) through neutral grey to blue (better), on the relative score.
function spatialEfficiencyColor(score, strength = 1) {
  const value = Number.isFinite(Number(score)) ? Math.max(-1, Math.min(1, Number(score))) : 0;
  // Round 5 (dark courts on the clear glass): seven steps a side from a calm slate middle, milder results darker and
  // muted, stronger ones brighter, so the middle isn't washed out and the extremes stand out.
  const clear = typeof clearGlass === "function" && clearGlass();
  const stops = clear
    ? [[-1, [255, 96, 104]], [-0.66, [226, 72, 84]], [-0.33, [150, 66, 84]], [0, [70, 82, 98]], [0.33, [58, 104, 162]], [0.66, [72, 146, 236]], [1, [128, 196, 255]]]
    : [[-1, [176, 42, 58]], [-0.45, [222, 120, 128]], [0, [182, 191, 199]], [0.45, [108, 160, 214]], [1, [28, 92, 184]]];
  const floor = clear ? [24, 34, 46] : SPATIAL_COURT_FLOOR;
  const index = Math.max(1, stops.findIndex(([point]) => value <= point));
  const [low, a] = stops[index - 1], [high, b] = stops[index];
  const fraction = (value - low) / (high - low);
  return `#${a.map((channel, i) => {
    const color = channel + (b[i] - channel) * fraction;
    return Math.round(floor[i] + (color - floor[i]) * strength).toString(16).padStart(2, "0");
  }).join("")}`;
}

// League reference, measured on the 2026-27 league (30 team rotations; 230 players projected 15+ minutes):
// `mid` is the league median for regions 1-15, `spread` the 95th percentile distance from it across all regions.
const SPATIAL_LEAGUE_REFERENCE = {
  team: {
    offense_total: { spread: 2.58, mid: [4.3, 0.9, -0.77, 2.85, 0.71, 0.07, 1.03, -0.02, -0.32, 0.23, -0.7, -1.3, -0.59, 0.78, -1.42] },
    offense: { spread: 1.87, mid: [4.36, 0.78, -0.96, 2.61, 0.91, 0.32, 0.85, 0.03, -0.33, -0.15, -0.6, -1.13, -0.78, 0.29, -1.24] },
    playmaking: { spread: 1.4, mid: [-0.04, 0.06, -0.04, 0.06, 0.06, 0.06, 0.06, 0.06, 0.06, 0.2, 0.05, 0.05, 0.05, 0.2, 0.05] },
    defense: { spread: 2.31, mid: [1.67, 1.32, 1.63, 1.31, 1.37, 1.37, 1.32, 1.28, 1.28, 1.72, 1.84, 1.82, 1.86, 1.77, 1.82] },
    onball: { spread: 1.41, mid: [1.89, 1.2, 1.81, 1.23, 1.23, 1.23, 1.24, 1.19, 1.19, 1.76, 1.8, 1.85, 1.88, 1.78, 1.85] },
    help: { spread: 1.18, mid: [-0.19, 0.07, -0.19, 0.07, 0.07, 0.07, 0.07, 0.07, 0.07, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04] },
  },
  player: {
    offense: { spread: 5.92, mid: [2.91, 0.52, -1.87, 2.19, 0.5, -0.05, -0.32, -0.26, -0.46, -0.04, -1.05, -2.46, -1.06, -0.29, -1.28] },
    playmaking: { spread: 1.62, mid: [0.1, 0.14, 0.1, 0.14, 0.14, 0.14, 0.14, 0.14, 0.14, 0.21, 0.08, 0.08, 0.08, 0.21, 0.08] },
    defense: { spread: 6.97, mid: [1.26, 1.47, 1.25, 1.51, 1.49, 1.49, 1.51, 1.45, 1.45, 1.72, 1.81, 1.87, 1.87, 1.94, 1.87] },
    onball: { spread: 3.98, mid: [1.75, 1.3, 1.65, 1.28, 1.32, 1.32, 1.31, 1.27, 1.27, 1.81, 1.84, 1.83, 1.85, 1.9, 1.83] },
    help: { spread: 3.81, mid: [-0.43, 0.1, -0.43, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.06, 0.06, 0.06, 0.06, 0.06, 0.06] },
  },
};
// Round 9: players get the Overall offense view too (his own shooting plus the lift he gives teammates, per zone);
// its league reference is the two layers' references added together.
{
  const offense = SPATIAL_LEAGUE_REFERENCE.player.offense, playmaking = SPATIAL_LEAGUE_REFERENCE.player.playmaking;
  SPATIAL_LEAGUE_REFERENCE.player.offense_total ||= { spread: Math.hypot(offense.spread, playmaking.spread), mid: offense.mid.map((value, index) => value + (playmaking.mid[index] || 0)) };
}
const SPATIAL_COURT_FLOOR = [237, 240, 242];

// Relative score in [-1, 1] (null when the comparison is unknown): 0 is the league's typical value in this region.
function spatialRelativeScore(delta, regionId, view, entity) {
  if (delta == null || !Number.isFinite(Number(delta))) return null;
  const reference = SPATIAL_LEAGUE_REFERENCE[entity === "team" ? "team" : "player"]?.[view];
  const typical = Number(reference?.mid?.[Number(regionId) - 1] ?? 0);
  const spread = Number(reference?.spread) > 0 ? Number(reference.spread) : 8;
  return Math.max(-1, Math.min(1, (Number(delta) - typical) / spread));
}

function spatialHexPoints(centerX, centerY, radius) {
  return Array.from({ length: 6 }, (_unused, index) => {
    const angle = Math.PI / 6 + (Math.PI / 3) * index;
    return `${(centerX + Math.cos(angle) * radius).toFixed(1)},${(centerY + Math.sin(angle) * radius).toFixed(1)}`;
  }).join(" ");
}

// Display hexes: the fine shot grid (12.5-unit hexes) pooled into a coarse grid of 31-unit hexes anchored on the rim.
// A coarse hex is drawn only where its volume reaches the league's average hex; its area grows with volume up to 4x.
const SPATIAL_COARSE_RADIUS = 31;
const SPATIAL_HEX_MIN_RATIO = 1;
const SPATIAL_HEX_FULL_RATIO = 4;
function spatialHexRadius(volume, leagueMeanVolume) {
  const ratio = Math.max(0, Number(volume) || 0) / Math.max(Number(leagueMeanVolume) || 0, 0.000025);
  // Largest hex about half its cell (taste deck round 2: big hexes dominated the court by size alone).
  return SPATIAL_COARSE_RADIUS * 0.55 * Math.sqrt(Math.min(ratio, SPATIAL_HEX_FULL_RATIO) / SPATIAL_HEX_FULL_RATIO);
}

function spatialCoarseCells(cells, densityIndex) {
  const radius = SPATIAL_COARSE_RADIUS, stepX = radius * Math.sqrt(3), stepY = radius * 1.5;
  const bins = new Map();
  cells.forEach(cell => {
    const x = Number(cell[0]), y = Number(cell[1]);
    let best = null;
    const nearRow = Math.round((y - 250) / stepY);
    for (let row = nearRow - 1; row <= nearRow + 1; row += 1) {
      const offset = Math.abs(row) % 2 ? stepX / 2 : 0;
      const column = Math.round((x - 52.5 - offset) / stepX);
      const centerX = 52.5 + offset + column * stepX, centerY = 250 + row * stepY;
      const distance = (x - centerX) ** 2 + (y - centerY) ** 2;
      if (!best || distance < best.distance) best = { distance, key: `${row}:${column}`, x: centerX, y: centerY };
    }
    let bin = bins.get(best.key);
    if (!bin) bins.set(best.key, bin = { x: best.x, y: best.y, volume: 0, league: 0, regions: new Map() });
    const volume = Math.max(0, Number(cell[densityIndex]) || 0);
    bin.volume += volume;
    bin.league += Math.max(0, Number(cell[5]) || 0);
    bin.regions.set(Number(cell[2]), (bin.regions.get(Number(cell[2])) || 0) + volume + Math.max(0, Number(cell[5]) || 0) * 1e-6);
  });
  return [...bins.values()].map(bin => ({ ...bin, region: [...bin.regions.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] }));
}

const SPATIAL_COURT_VIEWS = {
  offense_total: { density: 3, delta: "delta_pp", plus: "playmaking_delta_pp", tab: "Overall", legend: "Shooting with playmaking", measure: "FG vs league, with playmaking", shots: "shots", caption: "His whole offensive impact by zone: his own shooting against league average plus how much his passing, driving and gravity lift his teammates' shooting there." },
  offense: { density: 3, delta: "delta_pp", tab: "Scoring", legend: "Shooting vs league", measure: "FG vs league", shots: "shots", caption: "His own shots: where he shoots, and his projected FG% against league average." },
  playmaking: { density: 6, delta: "playmaking_delta_pp", tab: "Playmaking", legend: "Playmaking lift", measure: "Teammates' FG change", shots: "teammates' shots", caption: "His teammates' shots while he plays (his own shots left out): where they shoot, and how much better or worse they shoot because of his passing, driving and gravity." },
  defense: { density: 4, delta: "suppression_delta_pp", tab: "Overall", legend: "Overall defense", measure: "Opponent FG held down", shots: "opponent shots", caption: "All of his defense: how much he lowers opponents' FG% by zone. Blue is better defense." },
  onball: { density: 7, delta: "onball_delta_pp", tab: "On-ball", legend: "On-ball defense", measure: "Men guarded, FG held down", shots: "shots by men guarded", caption: "The man he guards: where players his size shoot, and how much he holds them below league FG%." },
  help: { density: 8, delta: "help_delta_pp", tab: "Off-ball", legend: "Off-ball defense", measure: "Everyone else, FG held down", shots: "other opponent shots", caption: "Off the ball: everyone else while he plays (his own man left out): how much his rim protection and rotations lower their FG%." },
};
const SPATIAL_TEAM_CAPTIONS = {
  offense_total: "The team's shots: where its rotation shoots, and projected FG% with its passing, driving and gravity included.",
  offense: "The team's own shot-making: where its rotation shoots, and projected FG% against league average.",
  playmaking: "How much the team's passing, driving and gravity raise its shooting by zone, as the sim applies it.",
  defense: "The team's defense: how much its rotation lowers opponents' FG% by zone. Blue is better defense.",
  onball: "On-ball defense: how much the rotation holds the men it guards below league FG%.",
  help: "Off-ball defense: how much rim protection and rotations lower everyone else's FG%.",
};
function spatialCourtCaption(view, team) {
  return team ? SPATIAL_TEAM_CAPTIONS[view] : SPATIAL_COURT_VIEWS[view].caption;
}

function spatialViewDelta(region, view) {
  const raw = region[view.delta];
  if (raw == null || !Number.isFinite(Number(raw))) return null;
  if (!view.plus) return Number(raw);
  const extra = region[view.plus];
  return extra == null || !Number.isFinite(Number(extra)) ? null : Number(raw) + Number(extra);
}

function spatialHeatmapRegions(profile, side) {
  const chart = profile?.shot_chart;
  if (!chart?.cells?.length || !chart.regions?.length || chart.basis === "unavailable") return "";
  const view = SPATIAL_COURT_VIEWS[side] || SPATIAL_COURT_VIEWS.defense;
  const entity = profile.entity_type === "team" ? "team" : "player";
  const densityIndex = view.density;
  const coarse = spatialCoarseCells(chart.cells, densityIndex);
  const leagueTotal = coarse.reduce((total, bin) => total + bin.league, 0);
  const leagueMeanVolume = leagueTotal / Math.max(1, coarse.filter(bin => bin.league > 0).length);
  const viewTotal = chart.cells.reduce((total, cell) => total + Math.max(0, Number(cell[densityIndex]) || 0), 0) || 1;
  const regionVolume = new Map(), regionLeague = new Map();
  chart.cells.forEach(cell => {
    const id = Number(cell[2]);
    regionVolume.set(id, (regionVolume.get(id) || 0) + Math.max(0, Number(cell[densityIndex]) || 0));
    regionLeague.set(id, (regionLeague.get(id) || 0) + Math.max(0, Number(cell[5]) || 0));
  });
  const shown = chart.regions.filter(region => SPATIAL_REGION_SHAPES[Number(region.id)] && regionLeague.has(Number(region.id)));
  // Corners paint last so they sit over the wide midrange and three-point sectors they cut into.
  shown.sort((a, b) => Number(SPATIAL_REGION_SHAPES[Number(a.id)].corner || 0) - Number(SPATIAL_REGION_SHAPES[Number(b.id)].corner || 0));
  const scores = new Map(shown.map(region => [Number(region.id), spatialRelativeScore(spatialViewDelta(region, view), region.id, side, entity)]));
  const fills = shown.map(region => {
    const id = Number(region.id);
    const score = scores.get(id);
    // The wash fades where this team or player hardly shoots, so a strong colour on a spot nobody uses doesn't dominate.
    const use = ((regionVolume.get(id) || 0) / viewTotal) / Math.max((regionLeague.get(id) || 0) / (leagueTotal || 1), 1e-6);
    const clear = typeof clearGlass === "function" && clearGlass();
    const fill = score == null ? (clear ? "#263342" : "#dde3e8") : spatialEfficiencyColor(score, clear ? 0.45 + 0.45 * Math.min(1, use) : 0.12 + 0.33 * Math.min(1, use));
    return `<path class="spatial-region-fill" data-region="${Number(region.id)}" d="${spatialRegionGeometry(region.id)}" fill="${fill}" pointer-events="none"/>`;
  }).join("");
  const groups = shown.map(region => {
    const id = Number(region.id);
    const score = scores.get(id);
    const color = score == null ? "#aab4bd" : spatialEfficiencyColor(score);
    const hexes = coarse.filter(bin => bin.region === id).map(bin => {
      const ratio = bin.volume / Math.max(leagueMeanVolume, 0.000025);
      if (ratio < SPATIAL_HEX_MIN_RATIO) return "";
      return `<polygon class="spatial-court-hex" data-side="${side}" data-region="${id}" data-density-ratio="${ratio.toFixed(3)}" points="${spatialHexPoints(bin.x, bin.y, spatialHexRadius(bin.volume, leagueMeanVolume))}" fill="${color}" pointer-events="none"/>`;
    }).join("");
    const delta = spatialViewDelta(region, view);
    const share = (regionVolume.get(id) || 0) / viewTotal * 100;
    const leagueShare = (regionLeague.get(id) || 0) / (leagueTotal || 1) * 100;
    const shots = entity === "team" && side === "playmaking" ? "shots" : view.shots;
    const fg = side === "offense" && region.fg_pct != null ? ` · Projected FG ${Number(region.fg_pct).toFixed(1)}%, league ${Number(region.league_fg_pct).toFixed(1)}%` : "";
    const typical = Number(SPATIAL_LEAGUE_REFERENCE[entity]?.[side]?.mid?.[id - 1] ?? 0);
    const signed = value => `${value >= 0 ? "+" : ""}${value.toFixed(1)}`;
    const comparison = delta == null ? "Comparison unavailable" : `${view.measure}: ${signed(delta)} pts (typical ${entity} ${signed(typical)})`;
    const title = `${region.label}: ${share.toFixed(1)}% of ${shots} (league ${leagueShare.toFixed(1)}%)${fg} · ${comparison}`;
    return `<g class="spatial-court-hex-region" data-region="${id}">
      ${hexes}
      <path class="spatial-region-hit" d="${spatialRegionGeometry(id)}" fill="transparent" pointer-events="all" tabindex="0" role="img" aria-label="${escapeAttr(title)}"><title>${escapeHtml(title)}</title></path>
    </g>`;
  }).join("");
  // Round 5: a tiny two-line label in each region: how much better or worse than the league (points of FG) and the
  // share of the shots taken there. Drawn upright outside the rotated court group (screen point = (y, 470 − x)).
  const labels = shown.map(region => {
    const id = Number(region.id), shape = SPATIAL_REGION_SHAPES[id];
    const delta = spatialViewDelta(region, view);
    const share = (regionVolume.get(id) || 0) / viewTotal * 100;
    if (delta == null && !share) return "";
    let x, y;
    if (shape.corner) { x = 76; y = shape.y < 250 ? 16 : 484; }
    else if (id === 1) { x = 52.5 + 34; y = 250; }
    else {
      const from = Math.max(shape.from, -90), to = Math.min(shape.to, 90), angle = (from + to) / 2 * Math.PI / 180;
      const radius = shape.outer > 400 ? (id === 12 ? 300 : 278) : (shape.inner + shape.outer) / 2;
      x = 52.5 + Math.cos(angle) * radius; y = 250 + Math.sin(angle) * radius;
    }
    let sx = y, sy = 470 - x, anchor = "middle";
    if (shape.corner) { sx = shape.y < 250 ? 7 : 493; anchor = shape.y < 250 ? "start" : "end"; }
    const top = delta == null ? "—" : `${delta >= 0 ? "+" : "−"}${Math.abs(delta).toFixed(1)}`;
    return `<text class="spatial-region-label" x="${sx.toFixed(1)}" y="${sy.toFixed(1)}" text-anchor="${anchor}"><tspan x="${sx.toFixed(1)}" dy="-2">${top}</tspan><tspan class="is-share" x="${sx.toFixed(1)}" dy="15">${share.toFixed(0)}%</tspan></text>`;
  }).join("");
  return `<g class="spatial-region-fills">${fills}</g>${groups}<g class="spatial-region-labels" data-labels>${labels}</g>`;
}

// Court regions as drawn shapes (inner court units: rim at 52.5,250, ten units a foot), matching shot_chart.region_at:
// rim-centred rings split by angle (behind the rim belongs to the side sectors), and the corner threes as strips.
const SPATIAL_REGION_SHAPES = {
  1: { inner: 0, outer: 80, from: -180, to: 180 },
  2: { inner: 80, outer: 160, from: -180, to: -30 },
  3: { inner: 80, outer: 160, from: -30, to: 30 },
  4: { inner: 80, outer: 160, from: 30, to: 180 },
  5: { inner: 160, outer: 237.5, from: -180, to: -54 },
  6: { inner: 160, outer: 237.5, from: -54, to: -18 },
  7: { inner: 160, outer: 237.5, from: -18, to: 18 },
  8: { inner: 160, outer: 237.5, from: 18, to: 54 },
  9: { inner: 160, outer: 237.5, from: 54, to: 180 },
  10: { corner: true, x: -10, y: -10, width: 152, height: 40 },
  11: { inner: 237.5, outer: 900, from: -180, to: -18 },
  12: { inner: 237.5, outer: 900, from: -18, to: 18 },
  13: { inner: 237.5, outer: 900, from: 18, to: 180 },
  14: { corner: true, x: -10, y: 470, width: 152, height: 40 },
};
function spatialRegionGeometry(regionId) {
  const shape = SPATIAL_REGION_SHAPES[Number(regionId)];
  if (!shape) return "";
  if (shape.corner) return `M${shape.x} ${shape.y}H${shape.x + shape.width}V${shape.y + shape.height}H${shape.x}Z`;
  const point = (radius, degrees) => {
    const angle = degrees * Math.PI / 180;
    return `${(52.5 + Math.cos(angle) * radius).toFixed(1)} ${(250 + Math.sin(angle) * radius).toFixed(1)}`;
  };
  const { inner, outer, from, to } = shape;
  if (to - from >= 360) {
    return `M${point(outer, 0)}A${outer} ${outer} 0 1 1 ${point(outer, 180)}A${outer} ${outer} 0 1 1 ${point(outer, 360)}Z`;
  }
  const large = to - from > 180 ? 1 : 0;
  const innerEdge = inner > 0 ? `L${point(inner, to)}A${inner} ${inner} 0 ${large} 0 ${point(inner, from)}` : "L52.5 250";
  return `M${point(outer, from)}A${outer} ${outer} 0 ${large} 1 ${point(outer, to)}${innerEdge}Z`;
}

function spatialHeatmapLegend(label, side, entity = "player") {
  const detail = `Each region is coloured against the league's typical ${entity === "team" ? "team" : "player"} in that same region: blue is better, red is worse, grey is ordinary, and the strongest few reach full colour. ${side === "offense" ? "" : "On defense, blue means opponents shoot worse. "}Hexes mark where the volume is: only spots with at least the league's average volume are drawn, and bigger means more. In each region, the top number is how many points of FG% better (+) or worse (−) than the league, the bottom one the share of the shots taken there.`;
  // Round 6: thirteen steps in the key (six a side and the middle), not five.
  const stops = Array.from({length: 13}, (_, index) => (index - 6) / 6).map(score => `<b style="background:${spatialEfficiencyColor(score)}"></b>`).join("");
  return `<div class="spatial-legend" title="${escapeAttr(detail)}"><span>${escapeHtml(label)}</span><i class="spatial-discrete-key spatial-relative-key" role="img" aria-label="${escapeAttr(detail)}"><em>Worse</em>${stops}<em>Better</em></i></div>`;
}

function spatialCourtSvg(seed, side, regions, hidden) {
  // Region labels are drawn upright, outside the rotated court group (see spatialHeatmapRegions).
  const labelStart = String(regions).indexOf('<g class="spatial-region-labels"');
  const regionLabels = labelStart >= 0 ? regions.slice(labelStart) : "";
  if (labelStart >= 0) regions = regions.slice(0, labelStart);
  const label = { offense_total: "Shooting with playmaking", offense: "Projected shooting efficiency", playmaking: "Teammates' shooting change with him on court", defense: "Modeled defensive suppression", onball: "On-ball defense", help: "Off-ball defense" }[side];
  const group = ["offense_total", "offense", "playmaking"].includes(side) ? "offense" : "defense";
  return `<svg class="spatial-court" viewBox="0 0 500 470" role="img" aria-label="${label} versus the league" data-court-view="${side}" data-court-group="${group}"${hidden ? " hidden" : ""}>
      <defs><clipPath id="spatial-court-clip-${seed}-${side}"><rect x="2" y="2" width="468" height="496"/></clipPath></defs>
      <g transform="matrix(0 -1 1 0 0 470)">
      <rect class="spatial-court-floor" x="2" y="2" width="468" height="496"/>
      <g clip-path="url(#spatial-court-clip-${seed}-${side})">${regions}</g>
      <g class="spatial-court-markings">
        <rect class="spatial-court-line" x="2" y="2" width="468" height="496"/>
        <path class="spatial-court-line" d="M470 190 A60 60 0 0 0 470 310"/>
        <rect class="spatial-court-line" x="2" y="170" width="188" height="160"/>
        <path class="spatial-court-line" d="M190 190 A60 60 0 0 1 190 310"/><path class="spatial-court-line dashed" d="M190 190 A60 60 0 0 0 190 310"/>
        <line class="spatial-court-line" x1="40" y1="220" x2="40" y2="280"/><circle class="spatial-court-rim" cx="52.5" cy="250" r="7.5"/>
        <path class="spatial-court-line" d="M52.5 210 A40 40 0 0 1 52.5 290"/>
        <path class="spatial-court-line three-point" d="M2 30 H142 A237.5 237.5 0 0 1 142 470 H2"/>
      </g>
      </g>
      ${regionLabels}
    </svg>`;
}

function spatialHeatmapMarkup(profile, options = {}) {
  if (!profile?.zones?.length) return `<div class="spatial-heatmap-empty">Spatial profile unavailable</div>`;
  if (!profile.shot_chart?.cells?.length || profile.shot_chart.basis === "unavailable") return `<div class="spatial-heatmap-empty" role="status">Shot reference unavailable</div>`;
  const seed = String(profile.seed || profile.entity_id || "spatial").replace(/[^a-zA-Z0-9_-]/g, "");
  const team = profile.entity_type === "team";
  const extended = (profile.shot_chart.views || []).includes("playmaking") && (profile.shot_chart.cells[0] || []).length >= 9;
  // Teams get an overall offense view (own shot-making plus the playmaking lift, both on the team's shots). A player's
  // Round 9: players get the Overall view too (the user asked for overall offensive impact).
  const groups = extended
    ? { offense: ["offense_total", "offense", "playmaking"], defense: ["defense", "onball", "help"] }
    : { offense: ["offense"], defense: ["defense"] };
  const entity = team ? "team" : "player";
  const legends = `<div class="spatial-legends">${spatialHeatmapLegend(SPATIAL_COURT_VIEWS[groups.offense[0]].legend, "offense", entity)}${spatialHeatmapLegend(SPATIAL_COURT_VIEWS[groups.defense[0]].legend, "defense", entity)}</div>`;
  const head = group => {
    const title = group === "offense" ? "Offense" : "Defense";
    if (groups[group].length === 1) return `<h4>${title}</h4>`;
    // Round 4: the label sits above its three options, centred, so it never reads as one of them.
    return `<div class="spatial-court-tab-group"><span class="spatial-court-group-label">${title}</span><h4 class="spatial-court-tabs" role="group" aria-label="${title} chart">${groups[group].map((view, index) => `<button type="button" class="spatial-court-tab" data-court-tab="${view}" data-court-group="${group}" aria-pressed="${index === 0}" title="${escapeAttr(spatialCourtCaption(view, team))}">${escapeHtml(SPATIAL_COURT_VIEWS[view].tab)}</button>`).join("")}</h4></div>`;
  };
  const courts = ["offense", "defense"].flatMap(group => groups[group].map((view, index) => spatialCourtSvg(seed, view, spatialHeatmapRegions(profile, view), index > 0))).join("");
  const captions = extended ? `<p class="spatial-court-caption" data-court-caption="offense">${escapeHtml(spatialCourtCaption(groups.offense[0], team))}</p><p class="spatial-court-caption" data-court-caption="defense">${escapeHtml(spatialCourtCaption("defense", team))}</p>` : "";
  return `<div class="spatial-heatmap${options.compact ? " compact" : ""}${extended ? " has-court-views" : ""}"${team ? ' data-court-entity="team"' : ""}>
    <div class="spatial-court-head">${head("offense")}${head("defense")}</div>
    <div class="spatial-half-courts">${courts}</div>
    ${legends}${captions}
  </div>`;
}

function seasonIdentityRadar(title, axes, ranks, count) {
  const current = axes.map(([_label, rankKey]) => seasonRadarRankScore(ranks[rankKey], count));
  const width = 360;
  const height = 280;
  const cx = 180;
  const cy = 140;
  const radius = 74;
  const point = (index, value, extra = 0) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / axes.length;
    const distance = radius * clampNumber(Number(value || 0) / 100, 0, 1) + extra;
    return [cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance];
  };
  const polygon = (values) => values.map((value, index) => point(index, value).map((part) => part.toFixed(1)).join(",")).join(" ");
  const ring = (level) => axes.map((_axis, index) => point(index, 100 * level).map((part) => part.toFixed(1)).join(",")).join(" ");
  return `<div class="season-command-panel season-radar-card">
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeAttr(title)} league rank profile">
      ${[0.25, 0.5, 0.75, 1].map((level) => `<polygon class="season-radar-grid" points="${ring(level)}"></polygon>`).join("")}
      ${axes.map((_axis, index) => { const [x, y] = point(index, 99); return `<line class="season-radar-axis" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"></line>`; }).join("")}
      <polygon class="season-radar-rank" points="${polygon(current)}"></polygon>
      ${axes.map(([label, rankKey], index) => {
        const [px, y] = point(index, 100, 34);
        const x = Math.abs(px - cx) < 5 ? cx : px < cx ? 66 : width - 66;
        const rank = Number(ranks[rankKey] || count);
        return `<text x="${x.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle"><tspan x="${x.toFixed(1)}">${escapeHtml(label)}</tspan><tspan x="${x.toFixed(1)}" dy="16">#${rank}/${count}</tspan></text>`;
      }).join("")}
    </svg>
  </div>`;
}

function seasonRadarRankScore(rank, count) {
  const leagueSize = Math.max(1, Number(count) || 30);
  const position = clampNumber(Number(rank) || leagueSize, 1, leagueSize);
  return ((leagueSize - position + 0.5) / leagueSize) * 100;
}

function seasonStandingsCard(viewedTeam, expanded = false) {
  const standings = standingsRows(state.data.dashboardStandings);
  const viewedRow = standings.find((row) => teamLabel(row.team) === viewedTeam);
  const conference = viewedRow?.team?.conference || "East";
  const conferences = expanded ? ["West", "East"] : [conference];
  const tableMarkup = (rows, isExpanded) => {
    const leader = rows[0] || {};
    const items = rows.map((row, index) => {
      const team = teamLabel(row.team);
      const logo = teamLogoSrc(team);
      const gamesBack = ((Number(leader.wins || 0) - Number(row.wins || 0)) + (Number(row.losses || 0) - Number(leader.losses || 0))) / 2;
      const gamesBackLabel = gamesBack <= 0 ? "—" : Number.isInteger(gamesBack) ? String(gamesBack) : gamesBack.toFixed(1).replace(/^0/, "");
      return `<button type="button" class="season-standing-row${team === viewedTeam ? " active" : ""}${index === 5 ? " playoff-line" : ""}${index === 9 ? " play-in-line" : ""}" data-dashboard-team-jump="${escapeAttr(team)}" data-house-row data-house-order="${index}"${index % 2 ? " data-house-alt" : ""}>
        <span>${index + 1}</span><span class="season-standing-team-cell" data-standing-team-id="${escapeAttr(row.team?.id || row.team_id || "")}">${logo ? `<img src="${escapeAttr(logo)}" alt="" />` : ""}<span class="season-standing-team-name">${escapeHtml(team)}</span><i class="season-row-motion" aria-hidden="true" hidden></i></span><span>${Number(row.wins || 0)}-${Number(row.losses || 0)}</span><span>${escapeHtml(winPct(row.win_pct))}</span><span>${escapeHtml(gamesBackLabel)}</span>
      </button>`;
    }).join("");
    // Sorting reorders rows only: # stays each team's real seed, and the playoff / play-in lines show in seed order.
    return `<div class="season-standings-table${isExpanded ? " season-standings-table-expanded" : ""}"${isExpanded ? ` style="--standings-count:${Math.max(1, rows.length)}"` : ""} data-house-table="standings">
      <div class="season-standings-head" data-house-head>${houseHeader("standings", "seed", "#", {title:"Seed (the real standings order)"})}${houseHeader("standings", "team", "Team")}${houseHeader("standings", "record", "W-L", {title:"Sort by wins"})}${houseHeader("standings", "pct", "Win%")}${houseHeader("standings", "gb", "GB", {title:"Games behind the conference leader"})}</div>
      ${items || `<div class="empty">No standings yet.</div>`}
    </div>`;
  };
  if (!expanded) return tableMarkup(standings.filter((row) => row.team?.conference === conference).slice(0, 10), false);
  return `<div class="season-standings-expanded">${conferences.map((name) => {
    const rows = standings.filter((row) => row.team?.conference === name).slice(0, 15);
    return `<section class="season-standings-conference"><h3>${name === "East" ? "Eastern" : "Western"} Conference</h3>${tableMarkup(rows, true)}</section>`;
  }).join("")}</div>`;
}

function setStandingsCardExpanded(expanded, card) {
  const panel = card || els.content.querySelector(".season-standings-panel");
  if (!panel) return false;
  const viewedTeam = teamLabel(state.data.dashboard?.team || state.dashboardTeam || userTeam());
  panel.classList.toggle("is-expanded", Boolean(expanded));
  panel.innerHTML = seasonStandingsCard(viewedTeam, Boolean(expanded));
  wireDashboardTeamJumps(panel);
  wireHouseTables(panel);
  return true;
}

function seasonWeekCard(dash, viewedTeam) {
  const currentText = String(state.home?.save?.current_date || "").slice(0, 10);
  const {from_date} = dashboardWeekRange(currentText);
  const monday = new Date(`${from_date}T00:00:00Z`);
  const calendarGames = (state.data.dashboardCalendar?.games || state.data.dashboardCalendar?.calendar || []).filter((game) => {
    const home = seasonGameTeamLabel(game, "home");
    const away = seasonGameTeamLabel(game, "away");
    return home === viewedTeam || away === viewedTeam;
  });
  const games = [...(dash.last_games || []), ...(dash.next_games || []), ...calendarGames];
  const byDate = new Map();
  for (const game of games) {
    const date = String(game.date || "").slice(0, 10);
    if (!date) continue;
    const completed = Boolean(game.result || game.status === "simulated" || (game.points != null && game.opponent_points != null && Number.isFinite(Number(game.points)) && Number.isFinite(Number(game.opponent_points))) || (game.home_score != null && game.away_score != null));
    if (!byDate.has(date) || (completed && !byDate.get(date).__completed)) byDate.set(date, { ...game, __completed: completed });
  }
  const days = Array.from({ length: 7 }, (_unused, index) => {
    const date = new Date(monday);
    date.setUTCDate(monday.getUTCDate() + index);
    const iso = date.toISOString().slice(0, 10);
    const game = byDate.get(iso);
    const opponent = game ? seasonGameOpponent(game, viewedTeam) : "";
    const logo = opponent ? teamLogoSrc(opponent) : "";
    const score = game ? seasonGameScore(game, viewedTeam) : "";
    return `<div class="season-week-day${iso === currentText ? " today" : ""}${iso === tradeDeadlineDate() ? " trade-deadline-day" : ""}">
      <span>${date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })} ${date.getUTCDate()}</span>
      ${game?.__completed && (game.game_id || game.id) ? `<button type="button" class="season-week-node" data-box-score="${escapeAttr(game.game_id || game.id)}" aria-label="Box score: ${escapeAttr(opponent)} ${escapeAttr(iso)}"><img src="${escapeAttr(logo)}" alt="${escapeAttr(opponent)}" /></button>` : `<div class="season-week-node">${logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(opponent)}" />` : "<i></i>"}</div>`}
      ${score ? `<em>${escapeHtml(score)}</em>` : `<em aria-hidden="true"></em>`}
      ${iso === tradeDeadlineDate() ? `<small class="trade-deadline-day-label">Trade deadline${iso === currentText ? " · Today" : ""}</small>` : iso === currentText ? `<small>Today</small>` : `<small aria-hidden="true"></small>`}
    </div>`;
  }).join("");
  return `<div class="season-week-days" aria-label="This week">${days}</div>`;
}

function wireWeekCardBoxScores(panel) {
  panel?.querySelectorAll("[data-box-score]").forEach((button) => {
    if (button.dataset.weekBoxScoreWired) return;
    button.dataset.weekBoxScoreWired = "true";
    button.addEventListener("click", () => openBoxScore(button.dataset.boxScore));
  });
}

async function setWeekCardExpanded(expanded, card) {
  const panel = card || els.content.querySelector(".season-week-panel");
  if (!panel) return false;
  const dash = state.data.dashboard || {};
  const viewedTeam = teamLabel(dash.team || state.dashboardTeam || userTeam());
  panel.classList.toggle("is-expanded", Boolean(expanded));
  if (expanded) {
    const month = state.calendarMonth || String(state.home?.save?.current_date || "").slice(0, 7);
    const monthStart = `${month}-01`;
    const monthEnd = monthEndDate(monthStart);
    const calendar = state.data.dashboardCalendar || {};
    if (month && (!calendar.from_date || !calendar.through_date || calendar.from_date > monthStart || calendar.through_date < monthEnd)) {
      try {
        await loadDashboardCalendar(viewedTeam);
      } catch (error) {
        showToast(error.message || String(error), true);
      }
    }
    if (!panel.isConnected || !panel.classList.contains("is-expanded")) return false;
    renderCalendar(panel, {team:viewedTeam,dataKey:"dashboardCalendar"});
    GameInterface.enhance(panel);
  } else {
    panel.innerHTML = seasonWeekCard(dash, viewedTeam);
    wireWeekCardBoxScores(panel);
  }
  return true;
}

function seasonGameOpponent(game, team) {
  if (game.opponent_team_id) {
    const opponent = state.teams.find((row) => String(row.id || row.team_id || "") === String(game.opponent_team_id));
    return teamLabel(opponent || game.opponent_team_id);
  }
  const home = seasonGameTeamLabel(game, "home");
  const away = seasonGameTeamLabel(game, "away");
  return home === team ? away : home;
}

function seasonGameTeamLabel(game, side) {
  const candidate = game?.[`${side}_team`] ?? game?.[side] ?? game?.[`${side}_team_id`];
  if (!candidate) return "";
  const id = typeof candidate === "object" ? candidate.id || candidate.team_id : candidate;
  const resolved = state.teams.find((team) => String(team.id || team.team_id || "") === String(id || ""));
  return teamLabel(resolved || candidate);
}

function seasonGameScore(game, team) {
  const result = String(game.result || resultForTeam(game, team) || "").toUpperCase();
  const teamPoints = Number(game.points ?? game.team_points);
  const opponentPoints = Number(game.opponent_points);
  if (Number.isFinite(teamPoints) && Number.isFinite(opponentPoints)) return `${result || (teamPoints > opponentPoints ? "W" : "L")} ${teamPoints}–${opponentPoints}`;
  const home = seasonGameTeamLabel(game, "home");
  const homeScore = Number(game.home_score ?? game.home_points);
  const awayScore = Number(game.away_score ?? game.away_points);
  if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) return "";
  const own = home === team ? homeScore : awayScore;
  const other = home === team ? awayScore : homeScore;
  return `${result || (own > other ? "W" : "L")} ${own}–${other}`;
}

function dashboardProspectYear() {
  const save = state.home?.save || {};
  const season = String(save.active_season || save.season || "");
  const match = season.match(/^(\d{4})-(\d{2,4})$/);
  if (match) return String(Number(match[1]) + 1);
  const year = Number(String(save.current_date || "").slice(0, 4));
  const month = Number(String(save.current_date || "").slice(5, 7));
  return String((Number.isFinite(year) ? year : 2026) + (month >= 7 ? 1 : 0));
}

function seasonOpponentCard(dash, viewedTeam) {
  const game = (dash.next_games || [])[0] || {};
  const opponent = state.data.dashboardOpponent || {};
  if (!game.game_id && !game.opponent_team_id && !opponent.team) {
    // No next game: season over, eliminated, or (mid-sim) not yet known.
    const message = opponent.pending ? "Waiting for the next game on the schedule." : "No upcoming game on the schedule.";
    return `<header class="season-panel-header season-opponent-header"><div class="season-opponent-title"><span>Next Opponent</span></div></header>
    <div class="season-opponent-table" role="table" aria-label="Next Opponent rotation"><div class="empty">${message}</div></div>`;
  }
  const opponentTeam = teamLabel(opponent.team || game.opponent_team_id || seasonGameOpponent(game, viewedTeam));
  const record = opponent.record || {};
  const games = Number(record.wins || 0) + Number(record.losses || 0);
  const lastTen = (opponent.last_games || []).slice(0, 10);
  const lastTenWins = lastTen.filter((item) => String(item.result || "").toUpperCase() === "W").length;
  const identity = opponent.team_identity || {};
  const rankings = identity.ranks || {};
  const selectedLeaders = [...(opponent.rotation || [])]
    .sort((left, right) => Number(right.minutes_projection || 0) - Number(left.minutes_projection || 0))
    .slice(0, 6);
  const leaders = seasonOpponentOrderedRows(selectedLeaders, state.dashboardOpponentSort);
  const logo = teamLogoSrc(opponentTeam);
  const homeAway = game.is_home === true ? "Home" : game.is_home === false ? "Away" : "";
  // Players resting for this game are listed too, marked as resting rather than injured.
  const resting = (opponent.rotation || [])
    .filter((row) => !isPlayerInjured(row.health) && typeof playerIsResting === "function" && playerIsResting(row))
    .map((row) => `${row.name || "Unknown"} — resting`);
  const injuries = (opponent.rotation || [])
    .filter((row) => isPlayerInjured(row.health))
    .map((row) => {
      const remaining = injuryGamesRemaining(row);
      const fallback = String(row.health?.label || row.health?.status || "out")
        .replace(/\binjured\b/ig, "")
        .replace(/~\s*(\d+)\s*g\b/ig, "$1 G")
        .replace(/^\s*[—–·-]+|[—–·-]+\s*$/g, "")
        .trim();
      return [row.name || "Unknown", remaining === null ? fallback : `${remaining} G`].filter(Boolean).join(" — ");
    }).concat(resting);
  const headerRatings = [
    ["OVR", rankings.overall], ["OFF", rankings.offense], ["DEF", rankings.defense],
  ];
  return `<header class="season-panel-header season-opponent-header">
      <div class="season-opponent-title">${logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(opponentTeam)} logo" />` : ""}<span class="season-opponent-abbrev">${escapeHtml(opponentTeam || "—")}</span><span class="season-opponent-record" title="Record">${Number(record.wins || 0)}-${Number(record.losses || 0)}</span>${opponent.pending ? "" : `<span>L10 ${lastTenWins}-${Math.max(0, lastTen.length - lastTenWins)}</span>${headerRatings.map(([label, rank]) => {
        const score = clampNumber(((30 - Number(rank || 30) + 1) / 30) * 100, 3, 100);
        // League rank as a coloured number (red near 30th, blue near 1st), no bar (taste deck 2026-11-23).
        return `<span class="season-opponent-header-rating"><b style="color:${ratingInkColor(score)}">#${Number(rank || 30)}</b><small>${label}</small></span>`;
      }).join("")}`}</div>
      <span class="season-opponent-date">${escapeHtml(formatDashboardShortDate(game.date) || game.date || "")}${homeAway ? ` · ${homeAway}` : ""}</span>
    </header>
    <div class="season-opponent-table" role="table" aria-label="Next Opponent rotation" data-house-table="opponent">
      <div class="season-opponent-head" role="row" data-house-head>${[
        ["player", "Player"], ["overall", "OVR"], ["offense", "OFF"], ["defense", "DEF"],
        ["points", "PTS"], ["rebounds", "REB"], ["assists", "AST"],
      ].map(([key, label]) => seasonOpponentSortHeader(key, label)).join("")}</div>
      ${leaders.map(({ row, originalIndex }, displayIndex) => {
        const playerName = row.name || "Unknown";
        // Headshot where the rank number was (taste deck 2026-11-23).
        const playerMarkup = (playerHeadshotMarkup(row, "roster-player-headshot") || "") + playerNameWithInjuryMarkup(row, playerName)
          .replace('class="player-name-text"', 'class="player-name-text" data-opponent-player-text');
        return `<div class="season-opponent-row${isPlayerInjured(row.health) ? " injured" : ""}" role="row" data-opponent-index="${originalIndex}" data-house-row data-house-order="${originalIndex}"${displayIndex % 2 ? " data-house-alt" : ""}${seasonOpponentSortData(row)}><span class="season-opponent-player-cell" role="rowheader" data-opponent-column="player"><button type="button" class="season-opponent-player-link" data-dashboard-player-card="${escapeAttr(row.id || row.player_id || "")}" aria-label="Open ${escapeAttr(playerName)} player card">${playerMarkup}</button></span>${seasonOpponentRatingCell(rating(row, "overall"), "overall", playerRatingDrop(row).out ? 0 : playerRatingDrop(row).drop)}${seasonOpponentRatingCell(rating(row, "offense"), "offense")}${seasonOpponentRatingCell(rating(row, "defense"), "defense")}${["points", "rebounds", "assists"].map((key) => `<span role="cell" data-opponent-column="${key}">${escapeHtml(statNumber(row, key))}</span>`).join("")}</div>`;
      }).join("") || `<div class="empty">${opponent.pending ? "Rotation updates as the sim reaches this game." : "Opponent rotation unavailable."}</div>`}
    </div>
    <div class="season-opponent-injuries"><span>Current injuries:</span><div class="season-opponent-injury-ticker" data-injury-ticker title="${escapeAttr(injuries.join(" · ") || (opponent.pending ? "—" : "No active injuries"))}"><div class="season-opponent-injury-track"><span data-injury-ticker-text>${escapeHtml(injuries.join(" · ") || (opponent.pending ? "—" : "No active injuries"))}</span><span data-injury-ticker-copy aria-hidden="true"></span></div></div></div>`;
}

const SEASON_OPPONENT_SORT_KEYS = new Set(["player", "overall", "offense", "defense", "points", "rebounds", "assists"]);

// House tables (house-table.js / house-table.css): the sortable columns of the five season card tables.
// type: "text" sorts A-Z (accents and case ignored), otherwise numbers. first: the first click's direction (numbers
// start high-to-low; text, ranks, ages and positions start low-to-high). col: the 1-based column that is shaded.
// Missing values always sort last; ties keep the table's own order. Sorting only moves rows, never values.
const HOUSE_TABLE_COLUMNS = {
  minutes: {
    player: {type: "text", col: 1},
    ovr: {col: 2}, role: {type: "text", first: "asc", col: 3}, position: {first: "asc", col: 4}, height: {col: 5},
    minutes: {col: 6}, fatigue: {col: 7},
  },
  development: {
    player: {type: "text", col: 1}, age: {first: "asc", col: 2},
    movement: {col: 3}, season: {col: 3}, month: {col: 3},
  },
  staff: {role: {first: "asc", col: 1}, grade: {col: 2}, contract: {col: 3}},
  standings: {seed: {first: "asc", col: 1}, team: {type: "text", col: 2}, record: {col: 3}, pct: {col: 4}, gb: {first: "asc", col: 5}},
  opponent: {
    player: {type: "text", col: 1}, overall: {col: 2}, offense: {col: 3}, defense: {col: 4},
    points: {col: 5}, rebounds: {col: 6}, assists: {col: 7},
  },
};
const HOUSE_TABLE_DEFAULT_SORTS = {
  minutes: {key: "minutes", direction: "desc"},
  development: {key: "movement", direction: "desc"},
  staff: {key: "role", direction: "asc"},
  "staff-market": {key: "grade", direction: "desc"},
  standings: {key: "seed", direction: "asc"},
  opponent: {key: "overall", direction: "desc"},
};
const HOUSE_POSITION_ORDER = {PG: 1, G: 1.5, SG: 2, GF: 2.5, SF: 3, F: 3.5, PF: 4, FC: 4.5, C: 5};

function houseColumns(id) {
  return HOUSE_TABLE_COLUMNS[id === "staff-market" ? "staff" : id] || {};
}

function houseSort(id) {
  const columns = houseColumns(id);
  const valid = (sort) => Boolean(sort && columns[sort.key] && ["asc", "desc"].includes(sort.direction));
  if (id === "opponent") {
    if (!valid(state.dashboardOpponentSort)) state.dashboardOpponentSort = {...HOUSE_TABLE_DEFAULT_SORTS.opponent};
    return state.dashboardOpponentSort;
  }
  state.tableSorts ||= {};
  if (!valid(state.tableSorts[id])) state.tableSorts[id] = {...HOUSE_TABLE_DEFAULT_SORTS[id]};
  return state.tableSorts[id];
}

function setHouseSort(id, sort) {
  if (id === "opponent") state.dashboardOpponentSort = sort;
  else (state.tableSorts ||= {})[id] = sort;
}

function houseHeader(id, key, label, options = {}) {
  return HouseTable.headerCell({key, label, sort: houseSort(id), ...options});
}

// Position as a number from point guard (1) to center (5); combos ("G-F") sit between their parts.
function housePositionRank(position) {
  const ranks = String(position || "").toUpperCase().split(/[^A-Z]+/).map((token) => HOUSE_POSITION_ORDER[token]).filter(Number.isFinite);
  return ranks.length ? ranks.reduce((sum, value) => sum + value, 0) / ranks.length : "";
}

function houseHeightInches(label) {
  const match = String(label || "").match(/(\d+)\s*'\s*(\d+)/);
  return match ? Number(match[1]) * 12 + Number(match[2]) : "";
}

// The value a row shows in a column. Minutes come from the live rotation draft (what the slider shows), standings
// from the cells the live sim updates in place; everything else from the row's data-sort-* attributes.
function houseRowValue(id, row, key) {
  if (id === "minutes") {
    if (key === "minutes") {
      return row.classList.contains("injured") || row.classList.contains("resting") ? 0 : Number(state.rotationDraft[row.dataset.minuteRow] || 0);
    }
    if (key === "fatigue") return row.querySelector(".season-fatigue")?.dataset.fatigueValue ?? "";
  }
  if (id === "standings") {
    const cells = row.querySelectorAll(":scope > span");
    if (key === "seed") return cells[0]?.textContent ?? "";
    if (key === "team") return row.querySelector(".season-standing-team-name")?.textContent ?? "";
    if (key === "record") return String(cells[2]?.textContent || "").split("-")[0];
    if (key === "pct") return cells[3]?.textContent ?? "";
    if (key === "gb") {
      const text = String(cells[4]?.textContent || "").trim();
      return text === "—" ? 0 : text;
    }
  }
  return row.dataset[`sort${key[0].toUpperCase()}${key.slice(1)}`] ?? "";
}

function houseOrderedRows(id, rows, sort = houseSort(id)) {
  const column = houseColumns(id)[sort.key] || {};
  return HouseTable.order(rows, {
    direction: sort.direction,
    type: column.type || "number",
    valueOf: (row) => houseRowValue(id, row, sort.key),
    orderOf: (row, index) => (Number.isFinite(Number(row.dataset.houseOrder)) ? Number(row.dataset.houseOrder) : index),
  });
}

function houseMarkTable(table) {
  const id = table?.dataset.houseTable;
  if (!id) return;
  HouseTable.markSort(table, houseSort(id), (key) => houseColumns(id)[key]?.col || 0);
}

// Put a table's rows in the active sort order (rows move; their values do not change).
function applyHouseSort(table) {
  const id = table?.dataset.houseTable;
  if (!id) return;
  if (id === "minutes") {
    normalizeMinutesDomOrder(table);
    return;
  }
  const rows = [...table.querySelectorAll(":scope > [data-house-row]")];
  HouseTable.placeRows(table, houseOrderedRows(id, rows));
  houseMarkTable(table);
}

function wireHouseTables(root = document) {
  if (!root?.querySelectorAll) return;
  if (root.matches?.("[data-house-table]")) applyHouseSort(root);
  root.querySelectorAll("[data-house-table]").forEach(applyHouseSort);
}

// One delegated handler for every house-table header button (Enter and Space activate the native button).
function handleHouseSortClick(event) {
  const button = event.target?.closest?.("[data-house-sort]");
  const table = button?.closest("[data-house-table]");
  if (!button || !table) return;
  event.preventDefault();
  event.stopPropagation();
  const id = table.dataset.houseTable;
  setHouseSort(id, HouseTable.nextSort(houseSort(id), button.dataset.houseSort, houseColumns(id)));
  // Expanded standings shows one table per conference: both follow the same sort.
  document.querySelectorAll(`[data-house-table="${id}"]`).forEach(applyHouseSort);
}

if (typeof document === "object" && typeof document?.addEventListener === "function") {
  document.addEventListener("click", handleHouseSortClick);
}

function seasonOpponentSortHeader(key, label) {
  return houseHeader("opponent", key, label, {attributes: `data-opponent-column="${key}"`});
}

function seasonOpponentRatingCell(value, key, drop = 0) {
  const score = clampNumber(Number(value || 0) - drop, 0, 99);
  const dropMark = drop ? `<small class="rating-drop" title="Rusty after injury: −${drop.toFixed(1)} today">−${drop.toFixed(1)}</small>` : "";
  return `<span class="season-mini-rating player-rating-bar${drop ? " has-rating-drop" : ""}" role="cell" data-opponent-column="${key}" style="${playerRatingBarStyle(score)}"><em>${score.toFixed(0)}${dropMark}</em><i><b style="${playerRatingBarStyle(score)}"></b></i></span>`;
}

function seasonOpponentSortData(row) {
  const displayedRating = (key) => {
    const score = clampNumber(Number(rating(row, key) || 0), 0, 99);
    return score.toFixed(0);
  };
  const attributes = {
    player: row.name || "Unknown",
    overall: displayedRating("overall"),
    offense: displayedRating("offense"),
    defense: displayedRating("defense"),
    points: statNumber(row, "points"),
    rebounds: statNumber(row, "rebounds"),
    assists: statNumber(row, "assists"),
  };
  return Object.entries(attributes).map(([key, value]) => ` data-sort-${key}="${escapeAttr(value)}"`).join("");
}

// The opponent's six rotation players in the active sort, through the shared comparator.
function seasonOpponentOrderedRows(rows, sortState) {
  const sort = SEASON_OPPONENT_SORT_KEYS.has(sortState?.key) && ["asc", "desc"].includes(sortState?.direction)
    ? sortState
    : {...HOUSE_TABLE_DEFAULT_SORTS.opponent};
  const column = HOUSE_TABLE_COLUMNS.opponent[sort.key];
  return HouseTable.order(rows.map((row, originalIndex) => ({row, originalIndex})), {
    direction: sort.direction,
    type: column.type || "number",
    valueOf: ({row}) => seasonOpponentSortValue(row, sort.key),
    orderOf: ({originalIndex}) => originalIndex,
  });
}

function seasonOpponentSortValue(row, key) {
  if (key === "player") return row.name || "";
  if (key === "overall" || key === "offense" || key === "defense") {
    return Number(clampNumber(Number(rating(row, key) || 0), 0, 99).toFixed(0));
  }
  return statNumber(row, key);
}

function wireSeasonOpponentSorting(root = document) {
  root.querySelectorAll?.(".season-opponent-panel [data-house-table]").forEach(applyHouseSort);
}

const seasonOpponentInjuryTickerObservers = new WeakMap();

function wireSeasonOpponentInjuryTicker(root = document) {
  root.querySelectorAll("[data-injury-ticker]").forEach((ticker) => {
    const text = ticker.querySelector("[data-injury-ticker-text]");
    const copy = ticker.querySelector("[data-injury-ticker-copy]");
    const track = ticker.querySelector(".season-opponent-injury-track");
    if (!text || !copy || !track) return;
    const measure = () => {
      if (!ticker.isConnected || ticker.clientWidth < 1) return;
      ticker.classList.remove("is-overflowing");
      copy.textContent = "";
      const padding = Number.parseFloat(getComputedStyle(text).paddingRight) || 0;
      const textWidth = Math.max(0, text.getBoundingClientRect().width - padding);
      if (textWidth <= ticker.clientWidth + 1) {
        track.style.removeProperty("--season-injury-ticker-duration");
        return;
      }
      copy.textContent = text.textContent;
      const loopWidth = Math.max(1, text.getBoundingClientRect().width);
      track.style.setProperty("--season-injury-ticker-duration", `${Math.max(12, loopWidth / 24)}s`);
      ticker.classList.add("is-overflowing");
    };
    let observer = seasonOpponentInjuryTickerObservers.get(ticker);
    if (!observer && typeof ResizeObserver === "function") {
      observer = new ResizeObserver(measure);
      observer.observe(ticker);
      seasonOpponentInjuryTickerObservers.set(ticker, observer);
    }
    measure();
  });
}

function seasonPreviousGamesCard(dash, viewedTeam) {
  const games = (dash.last_games || []).slice(0, 5);
  return `${seasonPanelHeader("Previous 5")}
    <div class="season-previous-games">
      ${games.map((game) => {
        const opponent = seasonGameOpponent(game, viewedTeam);
        const logo = teamLogoSrc(opponent);
        const score = seasonGameScore(game, viewedTeam);
        const gameId = game.game_id || game.id;
        const result = String(game.result || resultForTeam(game, viewedTeam) || "").toUpperCase();
        return `<button type="button" class="season-previous-game" ${gameId ? `data-box-score="${escapeAttr(gameId)}"` : "disabled"}>
          <span>${logo ? `<img src="${escapeAttr(logo)}" alt="" />` : ""}${escapeHtml(opponent || "—")}</span>
          <strong class="${result === "W" ? "positive" : result === "L" ? "negative" : ""}">${escapeHtml(score || "—")}</strong>
          <time>${escapeHtml(formatDashboardShortDate(game.date))}</time>
        </button>`;
      }).join("") || `<div class="empty">No completed games.</div>`}
    </div>`;
}

function seasonEfficiencyCard(dash, chartWidth = 420, chartHeight = 220, chartOnly = false) {
  const points = state.data.dashboardTrends?.efficiency?.points || [];
  const fallback = [...(dash.last_games || [])].reverse().map((game, index) => ({
    label: `W${index + 1}`,
    offense: Number(game.points || 0),
    defense: Number(game.opponent_points || 0),
  }));
  const source = points.length ? points : fallback;
  const offense = source.map((point) => Number(point.offense || 100));
  const defense = source.map((point) => Number(point.defense || 100));
  const leagueAverage = Number(state.data.dashboardTrends?.efficiency?.league_average || 112);
  const offenseDiff = offense.map((value) => value - leagueAverage);
  const defenseDiff = defense.map((value) => leagueAverage - value);
  const net = offense.map((value, index) => value - Number(defense[index] || value));
  // Taste pass 2026-11-23: one row of "Week N" labels under the grid (no rotated dates, so no tall grey footer), and
  // small y labels only at round values (every 10, 20, 50 or 100 points, whichever fits).
  const left = 24, right = chartWidth - 7, top = 7, bottom = chartHeight - 16;
  const plotWidth = right - left, plotHeight = bottom - top;
  const largest = Math.max(0, ...[...offenseDiff, ...defenseDiff, ...net].map((value) => Math.abs(value)));
  const yLabelStep = [10, 20, 50, 100].find((step) => plotHeight / (2 * Math.max(40, Math.ceil(largest / step) * step) / step) >= 30) || 100;
  const maximum = Math.max(40, Math.ceil(largest / yLabelStep) * yLabelStep);
  const zeroY = top + plotHeight / 2;
  const firstDate = Date.parse(`${source[0]?.date || ""}T00:00:00Z`);
  const weekMs = 7 * 86400000;
  const lastDate = Date.parse(`${source.at(-1)?.date || ""}T00:00:00Z`);
  const seasonSlots = Math.max(26, source.length, Number.isFinite(lastDate - firstDate) ? (lastDate - firstDate) / weekMs + 1 : 0);
  const xFor = (index) => {
    const day = Date.parse(`${source[index]?.date || ""}T00:00:00Z`);
    const slot = Number.isFinite(firstDate) && Number.isFinite(day) ? (day - firstDate) / weekMs : index;
    return left + slot / (seasonSlots - 1) * plotWidth;
  };
  const events = state.data.dashboardTrends?.efficiency?.events || [];
  const eventMarks = events.map((event, index) => {
    const day = Date.parse(`${event.date}T00:00:00Z`);
    const x = left + (day - firstDate) / weekMs / (seasonSlots - 1) * plotWidth;
    if (!Number.isFinite(x) || x < left || x > right) return "";
    return `<g class="efficiency-event ${escapeAttr(event.color)}" data-efficiency-event="${index}" tabindex="0" role="button" aria-label="${escapeAttr(`${event.date}: ${event.title}`)}"><title>${escapeHtml(`${event.date}: ${event.title}`)}</title><line class="efficiency-event-line" x1="${x}" x2="${x}" y1="${top}" y2="${bottom}"/><line class="efficiency-event-hit" x1="${x}" x2="${x}" y1="${top}" y2="${bottom}"/><circle cx="${x}" cy="${top + 3}" r="3"/></g>`;
  }).join("");
  const yFor = (value) => clampNumber(zeroY - value / maximum * plotHeight / 2, top, bottom);
  const chartPoints = (series) => series.map((value, index) => {
    return `${xFor(index).toFixed(1)},${yFor(value).toFixed(1)}`;
  }).join(" ");
  const areaPath = (series) => {
    if (!series.length) return "";
    const line = series.map((value, index) => {
      return `${index ? "L" : "M"}${xFor(index).toFixed(1)} ${yFor(value).toFixed(1)}`;
    }).join(" ");
    return `${line} L${xFor(series.length - 1).toFixed(1)} ${zeroY.toFixed(1)} L${left} ${zeroY.toFixed(1)} Z`;
  };
  const latestOffense = offense.at(-1) || 0;
  const latestDefense = defense.at(-1) || 0;
  const latestNet = net.at(-1) || 0;
  const tone = (value) => value > 0.05 ? "positive" : value < -0.05 ? "negative" : "neutral";
  const seasonMean = (series) => {
    const weights = source.map(point => Number(point.possessions || point.games || 1));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    return total ? series.reduce((sum, value, index) => sum + value * weights[index], 0) / total : 0;
  };
  const offenseTone = tone(seasonMean(offenseDiff));
  const defenseTone = tone(seasonMean(defenseDiff));
  const netTone = tone(seasonMean(net));
  // Dense near-square grid, with every horizontal line on a round value that divides the label step.
  const slotWidth = plotWidth / (seasonSlots - 1);
  const gridStep = [5, 10, 20, 25, 50].filter((step) => yLabelStep % step === 0)
    .reduce((best, step) => Math.abs(plotHeight / (2 * maximum / step) - slotWidth) < Math.abs(plotHeight / (2 * maximum / best) - slotWidth) ? step : best, yLabelStep);
  const gridRows = 2 * maximum / gridStep;
  const slotX = (slot) => left + slot / (seasonSlots - 1) * plotWidth;
  const weekOf = (index) => {
    const day = Date.parse(`${source[index]?.date || ""}T00:00:00Z`);
    return Number.isFinite(firstDate) && Number.isFinite(day) ? Math.round((day - firstDate) / weekMs) + 1 : index + 1;
  };
  const weekStep = [1, 2, 5, 10].find((step) => slotWidth * step >= 34) || 10;
  let labelRight = -Infinity;
  const weekLabels = Array.from({length: seasonSlots}, (_unused, slot) => slot + 1)
    .filter((week) => week === 1 || (weekStep === 2 ? week % 2 === 1 : week % weekStep === 0))
    .map((week) => {
      const x = slotX(week - 1), width = 4.2 * `Week ${week}`.length, end = x + width / 2 > chartWidth - 1;
      const from = end ? x - width : x - width / 2;
      if (from < labelRight + 4) return "";
      labelRight = end ? x : x + width / 2;
      return `<text class="axis-label x-label week-label${end ? " end" : ""}" x="${x}" y="${bottom + 8}" text-anchor="${end ? "end" : "middle"}">Week ${week}</text>`;
    }).join("");
  const chart = `
    <svg class="season-efficiency-chart" viewBox="0 0 ${chartWidth} ${chartHeight}" preserveAspectRatio="none" aria-label="Weekly offensive and defensive rating">
      ${Array.from({length: seasonSlots}, (_unused, slot) => `<line class="grid vertical" x1="${slotX(slot)}" y1="${top}" x2="${slotX(slot)}" y2="${bottom}"></line><line class="axis-notch" x1="${slotX(slot)}" y1="${bottom}" x2="${slotX(slot)}" y2="${bottom + 2}"></line>`).join("")}
      ${weekLabels}
      ${Array.from({length: gridRows + 1}, (_unused, index) => { const y = top + index / gridRows * plotHeight; const value = Math.round(maximum - index * gridStep); const labeled = value % yLabelStep === 0; return `<line class="grid horizontal" x1="${left}" y1="${y}" x2="${right}" y2="${y}"></line>${labeled ? `<line class="axis-notch" x1="${left - 3}" y1="${y}" x2="${left}" y2="${y}"></line><text class="axis-label y-label" x="${left - 5}" y="${y}">${value}</text>` : ""}`; }).join("")}
      <line class="zero" x1="${left}" y1="${zeroY}" x2="${right}" y2="${zeroY}"></line>
      <path class="net-area ${netTone}" d="${areaPath(net)}"></path>
      <polyline class="offense secondary ${offenseTone}" points="${chartPoints(offenseDiff)}"></polyline>
      <polyline class="defense secondary ${defenseTone}" points="${chartPoints(defenseDiff)}"></polyline>
      <polyline class="net ${netTone}" points="${chartPoints(net)}"></polyline>
      ${[offenseDiff, defenseDiff, net].map((series, seriesIndex) => series.map((value, index) => `<circle class="chart-node ${[offenseTone, defenseTone, netTone][seriesIndex]}" cx="${xFor(index)}" cy="${yFor(value)}" r="1.8"><title>Week ${weekOf(index)} ${["OFF vs league", "DEF vs league", "NET"][seriesIndex]}: ${signedNumber(value)}</title></circle>`).join("")).join("")}
      ${eventMarks}
    </svg>`;
  return chartOnly ? chart : `${seasonPanelHeader("Weekly Efficiency")}<div class="season-efficiency-plot">${chart}</div><div class="season-efficiency-legend" role="group" aria-label="Latest weekly efficiency"><span class="${offenseTone}"><i class="offense" aria-hidden="true"></i><span class="legend-label">OFF</span><strong>${latestOffense.toFixed(1)}</strong></span><span class="${defenseTone}"><i class="defense" aria-hidden="true"></i><span class="legend-label">DEF</span><strong>${latestDefense.toFixed(1)}</strong></span><span class="${netTone}"><i class="net" aria-hidden="true"></i><span class="legend-label">NET</span><strong>${latestNet.toFixed(1)}</strong></span></div>`;
}

function efficiencyEventDetail(event) {
  const heading = `<strong>${escapeHtml(event.title)}</strong><small>${escapeHtml(event.date)}</small>`;
  if (event.coaches) return heading + event.coaches.map(coach => `<div class="efficiency-event-coach"><span>${escapeHtml(coach.label)} · ${escapeHtml(coach.role)}</span><b>${escapeHtml(coach.name)}</b>${effectRatingBar(coach.grade)}</div>`).join("");
  const risk = event.injury_body ? `<div class="injury-event-body">${injuryRiskBody(event.health_risk, event.injury_body, event.risk_label || "Health risk")}<small>${escapeHtml(event.risk_label || "Health risk")}</small></div>`
    : event.health_risk == null ? '<p>Health risk unavailable</p>' : playerEvidenceRing(event.risk_label || "Health risk", Number(event.health_risk), 10, "#b34d49", "/10");
  return heading + `<p>${escapeHtml(event.body_area)} · Expected absence: ${event.expected_games_missed == null ? "unknown" : escapeHtml(event.expected_games_missed) + (Number(event.expected_games_missed) === 1 ? " game" : " games")}</p>${risk}<p>${Number(event.minutes_lost || 0).toFixed(1)} minutes per night lost</p><small>${escapeHtml(event.distribution_note)}</small>${(event.distribution || []).map(row => `<div class="efficiency-event-minute"><span>${escapeHtml(row.name)}</span><b>+${Number(row.minutes).toFixed(1)} min</b></div>`).join("")}`;
}

let seasonEfficiencyResizeObserver;
function wireSeasonEfficiencyChart() {
  seasonEfficiencyResizeObserver?.disconnect();
  const plot = els.content.querySelector(".season-efficiency-plot");
  if (!plot) return;
  let popup = document.getElementById("efficiencyEventDetail");
  if (!popup) {
    popup = document.createElement("div");
    popup.id = "efficiencyEventDetail";
    popup.className = "efficiency-event-detail";
    popup.setAttribute("role", "tooltip");
    document.body.append(popup);
    document.addEventListener("pointerdown", (event) => { if (!event.target.closest("[data-efficiency-event]")) popup.hidden = true; });
  }
  popup.hidden = true;
  let pinnedEvent = false;
  const show = (target) => {
    const event = state.data.dashboardTrends?.efficiency?.events?.[Number(target.dataset.efficiencyEvent)];
    if (!event) return;
    popup.innerHTML = efficiencyEventDetail(event);
    popup.hidden = false;
    const bounds = target.getBoundingClientRect();
    popup.style.left = `${Math.max(8, Math.min(window.innerWidth - popup.offsetWidth - 8, bounds.right + 10))}px`;
    popup.style.top = `${Math.max(8, Math.min(window.innerHeight - popup.offsetHeight - 8, bounds.top + 8))}px`;
  };
  plot.onpointerover = (event) => { const target = event.target.closest("[data-efficiency-event]"); if (target && !pinnedEvent) show(target); };
  plot.onpointerout = (event) => { if (!pinnedEvent && event.target.closest("[data-efficiency-event]") && !event.relatedTarget?.closest?.("[data-efficiency-event]")) popup.hidden = true; };
  plot.onfocusin = (event) => { const target = event.target.closest("[data-efficiency-event]"); if (target) show(target); };
  plot.onfocusout = () => { popup.hidden = true; pinnedEvent = false; };
  plot.onclick = (event) => { const target = event.target.closest("[data-efficiency-event]"); if (target) { show(target); pinnedEvent = true; } };
  plot.onkeydown = (event) => { if (event.key === "Escape") { popup.hidden = true; pinnedEvent = false; } if (["Enter", " "].includes(event.key)) { const target = event.target.closest("[data-efficiency-event]"); if (target) { event.preventDefault(); show(target); } } };
  let lastSize = "";
  const redraw = () => {
    const width = plot.clientWidth, height = plot.clientHeight;
    const size = `${width},${height}`;
    if (width <= 40 || height <= 40 || size === lastSize) return;
    lastSize = size;
    popup.hidden = true;
    pinnedEvent = false;
    plot.innerHTML = seasonEfficiencyCard(state.data.dashboard || {}, width, height, true);
  };
  seasonEfficiencyResizeObserver = new ResizeObserver(redraw);
  seasonEfficiencyResizeObserver.observe(plot);
  redraw();
}

const PROSPECT_COLLEGE_LOGOS = Object.freeze({
  alabama:"alabama", arizona:"arizona", arkansas:"arkansas", auburn:"auburn", baylor:"baylor", byu:"byu",
  cincinnati:"cincinnati", creighton:"creighton", duke:"duke", florida:"florida", "florida-state":"florida-state",
  gonzaga:"gonzaga", houston:"houston", illinois:"illinois", indiana:"indiana", iowa:"iowa", "iowa-state":"iowa-state",
  kansas:"kansas", kentucky:"kentucky", louisville:"louisville", marquette:"marquette", memphis:"memphis", michigan:"michigan",
  "michigan-state":"michigan-state", "north-carolina":"north-carolina", northwestern:"northwestern", "ohio-state":"ohio-state",
  oregon:"oregon", purdue:"purdue", "san-diego-state":"san-diego-state", "santa-clara":"santa-clara", "south-florida":"south-florida",
  "st-johns":"st-johns", stanford:"stanford", tennessee:"tennessee", texas:"texas", "texas-tech":"texas-tech", uconn:"uconn",
  usc:"usc", ucla:"ucla", vanderbilt:"vanderbilt", villanova:"villanova", virginia:"virginia", washington:"washington",
  // 2026-11-23: 81 more programs from the same ESPN logo source (see colleges/CREDITS.md).
  "arizona-state":"arizona-state", belmont:"belmont", "boise-state":"boise-state", "boston-college":"boston-college",
  butler:"butler", california:"california", charlotte:"charlotte", clemson:"clemson",
  "colorado-state":"colorado-state", davidson:"davidson", dayton:"dayton", depaul:"depaul",
  "florida-atlantic":"florida-atlantic", georgetown:"georgetown", georgia:"georgia", "georgia-tech":"georgia-tech",
  "grand-canyon":"grand-canyon", harvard:"harvard", "high-point":"high-point", "illinois-chicago":"illinois-chicago",
  "illinois-state":"illinois-state", "kansas-state":"kansas-state", lsu:"lsu", maryland:"maryland",
  "mcneese-state":"mcneese-state", "miami-fl":"miami-fl", "miami-oh":"miami-oh", minnesota:"minnesota",
  mississippi:"mississippi", "mississippi-state":"mississippi-state", missouri:"missouri",
  "murray-state":"murray-state", "n-c-state":"n-c-state", nebraska:"nebraska", nevada:"nevada",
  "new-mexico":"new-mexico", "north-texas":"north-texas", "northern-iowa":"northern-iowa", "notre-dame":"notre-dame",
  oklahoma:"oklahoma", "oklahoma-state":"oklahoma-state", "oregon-state":"oregon-state", penn:"penn",
  "penn-state":"penn-state", pittsburgh:"pittsburgh", providence:"providence", "rhode-island":"rhode-island",
  richmond:"richmond", rutgers:"rutgers", "saint-josephs":"saint-josephs", "saint-louis":"saint-louis",
  "saint-marys":"saint-marys", seattle:"seattle", "seton-hall":"seton-hall", smu:"smu",
  "south-carolina":"south-carolina", syracuse:"syracuse", tcu:"tcu", temple:"temple", "texas-a-m":"texas-a-m",
  "texas-state":"texas-state", tulsa:"tulsa", "uc-irvine":"uc-irvine", "uc-santa-barbara":"uc-santa-barbara",
  ucf:"ucf", "unc-wilmington":"unc-wilmington", unlv:"unlv", utah:"utah", "utah-state":"utah-state",
  "utah-valley":"utah-valley", valparaiso:"valparaiso", vcu:"vcu", vermont:"vermont", "virginia-tech":"virginia-tech",
  "wake-forest":"wake-forest", "west-virginia":"west-virginia", "western-kentucky":"western-kentucky",
  wisconsin:"wisconsin", "wright-state":"wright-state", wyoming:"wyoming", xavier:"xavier",
});
const PROSPECT_COUNTRY_FLAGS = Object.freeze({
  australia:"AU", brazil:"BR", canada:"CA", china:"CN", croatia:"HR", france:"FR", germany:"DE", greece:"GR",
  italy:"IT", japan:"JP", latvia:"LV", lithuania:"LT", nigeria:"NG", "new-zealand":"NZ", "south-sudan":"SS",
  serbia:"RS", slovenia:"SI", spain:"ES", turkey:"TR", "united-states":"US", usa:"US", "g-league":"US", "overtime-elite":"US",
});
const PROSPECT_CLUB_COUNTRIES = Object.freeze({
  "kk-mega-basket":"RS", valencia:"ES", "real-madrid":"ES", barcelona:"ES", "fc-barcelona":"ES", "ratiopharm-ulm":"DE",
  "partizan-belgrade":"RS", "crvena-zvezda":"RS", "red-star-belgrade":"RS", "olympiacos":"GR", "panathinaikos":"GR",
  baskonia:"ES", joventut:"ES", "nanterre-92":"FR", "elan-chalon":"FR", "paris-basketball":"FR", asvel:"FR",
  "south-east-melbourne":"AU", "cedevita-olimpija":"SI", zalgiris:"LT", trento:"IT", "mega-basket-okk-beograd":"RS",
  "le-mans":"FR",
});
// Source names written differently from the logo file names ("Ohio St.", "Connecticut").
const PROSPECT_ORIGIN_ALIASES = Object.freeze({connecticut:"uconn"});

function prospectOriginKey(value) {
  // A school's "(City, ST)" or a note in brackets is not part of its name.
  const key = prospectOriginSlug(String(value || "").replace(/\s*\([^)]*\)/g, ""));
  const named = PROSPECT_ORIGIN_ALIASES[key] || key;
  return named.endsWith("-st") && !PROSPECT_COLLEGE_LOGOS[named] ? named.replace(/-st$/, "-state") : named;
}

function prospectOriginSlug(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function prospectFlagEmoji(countryCode) {
  return String.fromCodePoint(...Array.from(countryCode.toUpperCase(), (letter) => letter.charCodeAt(0) + 127397));
}

function prospectOriginMarkup(origin) {
  const label = String(origin || "").trim() || "Source unavailable";
  const key = prospectOriginKey(label);
  const countryCode = PROSPECT_COUNTRY_FLAGS[key] || PROSPECT_CLUB_COUNTRIES[key];
  if (countryCode) {
    return `<span class="season-prospect-origin season-prospect-flag" role="img" aria-label="${escapeAttr(`${label} flag`)}" title="${escapeAttr(label)}">${escapeHtml(prospectFlagEmoji(countryCode))}</span>`;
  }
  const collegeLogo = PROSPECT_COLLEGE_LOGOS[key];
  if (collegeLogo) {
    return `<img class="season-prospect-origin season-prospect-college-logo" src="/assets/team_logos/colleges/${escapeAttr(collegeLogo)}.png" alt="${escapeAttr(`${label} logo`)}" title="${escapeAttr(label)}" loading="lazy" decoding="async" />`;
  }
  const initials = label.split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "?";
  return `<span class="season-prospect-origin season-prospect-source-fallback" role="img" aria-label="${escapeAttr(label)}" title="${escapeAttr(label)}">${escapeHtml(initials)}</span>`;
}

// Upcoming Prospects table. Columns: [column, [[sort key, header label, header tip], ...]]. The draft-range column holds two sorts
// (league consensus, your scouts). Numbers start high-to-low on the first click; ranks, names and ages low-to-high.
// Round 14: the same columns and look as the preseason Prospect watch slide; each column its own sortable header.
const SEASON_PROSPECT_COLUMNS = [
  ["rank", [["rank", "#", "League consensus rank: the middle of all 30 teams' boards"]]],
  ["name", [["name", "Prospect"]]],
  ["from", [["from", "From", "School or club"]]],
  ["range", [["range", "League boards", "Where the 30 teams' boards put him: box the middle half, whiskers every team, white tick the consensus, gold dot your scouts"]]],
  ["yours", [["yours", "Your scouts", "Your scouts' board rank (talent only); the arrow is how far they differ from the league"]]],
  ["scouted", [["scouted", "Scouted", "How much of him your scouts have seen"]]],
];
const SEASON_PROSPECT_DESC_FIRST = new Set(["now", "potential", "scouted"]);

function seasonProspectSortValue(row, key) {
  const number = (value) => (value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value));
  if (key === "name") return String(row.name || "") || null;
  if (key === "position") return typeof housePositionRank === "function" ? number(housePositionRank(row.position)) : String(row.position || "") || null;
  if (key === "height") { const inches = heightToInches(row.height); return Number.isFinite(inches) ? inches : null; }
  if (key === "rank") return number(row.consensusRank);
  if (key === "from") return String(row.sourceTeam || "") || null;
  if (key === "range") return number(row.draftRangeLow ?? row.consensusRank);
  if (key === "yours") return number(row.rank);
  if (key === "scouted") return number(row.scoutedPct ?? (row.confidence == null ? null : Number(row.confidence) * 100));
  return number(row[key]);
}

function sortSeasonProspectRows(rows, sort) {
  const direction = sort.direction === "desc" ? -1 : 1;
  const tieBreak = (row) => Number(row.consensusRank ?? row.rank) || Infinity;
  return [...rows].sort((a, b) => {
    const av = seasonProspectSortValue(a, sort.key), bv = seasonProspectSortValue(b, sort.key);
    if ((av == null) !== (bv == null)) return av == null ? 1 : -1;  // missing values always last
    const compared = av == null ? 0 : typeof av === "string" ? av.localeCompare(String(bv), undefined, {sensitivity:"base"}) : av - bv;
    return compared * direction || tieBreak(a) - tieBreak(b);
  });
}

function nextSeasonProspectSort(key) {
  const prior = state.dashboardProspectSort || {};
  if (prior.key === key) return {key, direction: prior.direction === "asc" ? "desc" : "asc"};
  return {key, direction: SEASON_PROSPECT_DESC_FIRST.has(key) ? "desc" : "asc"};
}

// Prospect ratings as coloured numbers on the game-wide rating colours (red low, blue high).
function seasonProspectRating(value) {
  const number = Number(value);
  if (value == null || value === "" || !Number.isFinite(number)) return "—";
  return `<strong class="season-prospect-rating" style="${playerRatingBarStyle(number)}">${number.toFixed(0)}</strong>`;
}

// Same-size greyscale face, bottom-aligned in the row; an empty frame keeps names lined up when there is no photo.
function seasonProspectFace(row) {
  const source = String(row?.prospect?.headshot_url || row?.headshot_url || "").trim();
  return `<span class="season-prospect-face" aria-hidden="true">${source ? `<img src="${escapeAttr(source)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />` : ""}</span>`;
}

// One mini box plot per prospect on a shared rank scale (#1 at the left): the whiskers reach every team's best and
// worst rank for him, the box is where the middle half of teams rank him, the dark tick is the league consensus and
// the blue dot is your scouts' rank. Faint guide lines every 5 (or 10) ranks give the scale.
function seasonProspectRankRange(row, maxRank, sortKey) {
  const rank = (value) => (value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value));
  const place = (value) => clampNumber((value - 1) / Math.max(1, maxRank - 1) * 100, 0, 100).toFixed(1);
  const consensus = rank(row.consensusRank), ours = rank(row.rank);
  const low = rank(row.draftRangeLow), high = rank(row.draftRangeHigh);
  const best = rank(row.consensusBest) ?? low, worst = rank(row.consensusWorst) ?? high;
  if (consensus == null && ours == null) return "—";
  const step = maxRank > 30 ? 10 : 5;
  const guides = Array.from({length: Math.floor((maxRank - 1) / step)}, (_unused, index) => `<i class="season-prospect-range-guide" style="left:${place((index + 1) * step)}%"></i>`).join("");
  const move = Number(row.rankChange);
  const title = [
    consensus != null ? `League consensus: #${consensus}` : "",
    low != null && high != null ? `Most teams (the middle half): #${low} to #${high}` : "",
    best != null && worst != null ? `Every team: #${best} to #${worst}` : "",
    ours != null ? `Your scouts: #${ours}${Number.isFinite(move) && move ? ` (${move > 0 ? "up" : "down"} ${Math.abs(move)} since last month)` : ""}` : "",
  ].filter(Boolean).join("\n");
  const shown = sortKey === "yours" ? ours : consensus ?? ours;
  return `<span class="season-prospect-range" title="${escapeAttr(title)}" aria-label="${escapeAttr(title.replace(/\n/g, ". "))}">
      <b class="season-prospect-range-number${sortKey === "yours" ? " is-ours" : ""}">${shown == null ? "—" : shown}</b>
      <span class="season-prospect-range-plot" aria-hidden="true">${guides}${best != null && worst != null ? `<i class="season-prospect-range-whisker" style="left:${place(best)}%;width:${(place(worst) - place(best)).toFixed(1)}%"></i>` : ""}${low != null && high != null ? `<i class="season-prospect-range-box" style="left:${place(low)}%;width:${(place(high) - place(low)).toFixed(1)}%"></i>` : ""}${consensus != null ? `<i class="season-prospect-range-median" style="left:${place(consensus)}%"></i>` : ""}${ours != null ? `<i class="season-prospect-range-ours" style="left:${place(ours)}%"></i>` : ""}</span>
    </span>`;
}

function seasonProspectsCard(options = {}) {
  const stored = state.dashboardProspectSort || {};
  const known = SEASON_PROSPECT_COLUMNS.some(([, keys]) => keys.some(([key]) => key === stored.key));
  const sort = known ? stored : {key:"rank", direction:"asc"};
  const sourceRows = options.rows || draftBoardRows(state.data.dashboardProspects || {});
  const sortedRows = sortSeasonProspectRows(sourceRows, sort);
  const rows = options.expanded ? sortedRows : sortedRows.slice(0, 6);
  const ranks = rows.flatMap((row) => [row.consensusWorst, row.draftRangeHigh, row.consensusRank, row.rank]).map(Number).filter(Number.isFinite);
  const maxRank = Math.max(10, Math.ceil(Math.max(1, ...ranks) / 5) * 5);
  const arrow = (key) => (sort.key === key ? `<i class="season-prospect-sort-arrow" aria-hidden="true">${sort.direction === "desc" ? "▼" : "▲"}</i>` : "");
  const head = SEASON_PROSPECT_COLUMNS.map(([column, keys]) => {
    const active = keys.some(([key]) => key === sort.key);
    const buttons = keys.map(([key, label, tip]) => `<button type="button" data-season-prospect-sort="${key}" aria-pressed="${sort.key === key}" title="${escapeAttr(`${tip || `Sort by ${label}`}${column === "range" ? `. Bar: whiskers every team, box the middle half, dark tick the league, blue dot your scouts (scale #1 to #${maxRank})` : ""}`)}">${key === "yours" ? `<i class="season-prospect-ours-key" aria-hidden="true"></i>` : ""}${escapeHtml(label)}${arrow(key)}</button>`).join(`<i class="season-prospect-sort-divider" aria-hidden="true">·</i>`);
    return `<th scope="col" class="season-prospect-col-${column}${active ? " is-sorted" : ""}" aria-sort="${active ? (sort.direction === "desc" ? "descending" : "ascending") : "none"}">${buttons}</th>`;
  }).join("");
  const sortedColumn = SEASON_PROSPECT_COLUMNS.find(([, keys]) => keys.some(([key]) => key === sort.key))?.[0];
  const cell = (column, content) => `<td class="season-prospect-col-${column}${column === sortedColumn ? " is-sorted" : ""}">${content}</td>`;
  return `<div class="season-prospect-list${options.expanded ? " season-prospect-list-expanded" : ""}">
      <table class="season-prospect-table" data-local-sort aria-label="Upcoming prospects">
        <thead><tr>${head}</tr></thead>
        <tbody>${rows.map((row) => {
          const confidence = clampNumber(Number(row.scoutedPct ?? Number(row.confidence || 0) * 100), 0, 100);
          return `<tr data-draft-prospect-card="${escapeAttr(row.id)}" title="Open scouting report for ${escapeAttr(row.name)}">
            ${cell("rank", escapeHtml(row.consensusRank ?? "—"))}
            ${cell("name", `<span class="season-prospect-name">${seasonProspectFace(row)}<span class="season-prospect-id"><b class="season-prospect-open">${escapeHtml(row.name || "Unknown")}</b><small>${escapeHtml([row.position, row.age === "" || row.age == null ? "" : row.age].filter(Boolean).join(" · "))}</small></span>${prospectInjuryMarkup(row.injuryReport, { compact: true })}</span>`)}
            ${cell("from", `<span class="ss-school">${prospectOriginMarkup(row.sourceTeam)}<span>${escapeHtml(row.sourceTeam || "—")}</span></span>`)}
            ${cell("range", seasonProspectRankRange(row, maxRank, "rank"))}
            ${cell("yours", (() => {
              if (row.rank == null || row.rank === "") return "—";
              const diff = Number(row.consensusRank) - Number(row.rank);
              const tag = Number.isFinite(diff) && diff ? `<small class="ss-rank-diff ${diff > 0 ? "is-up" : "is-down"}">${diff > 0 ? "▲" : "▼"}${Math.abs(diff)}</small>` : "";
              return `<span class="ss-your-rank"><b>#${escapeHtml(row.rank)}</b>${tag}</span>`;
            })())}
            ${cell("scouted", `<span class="ss-scouted" aria-label="Scouted ${confidence.toFixed(0)} percent"><i><b style="width:${confidence.toFixed(0)}%"></b></i><strong>${confidence.toFixed(0)}%</strong></span>`)}
          </tr>`;
        }).join("") || `<tr><td colspan="${SEASON_PROSPECT_COLUMNS.length}" class="empty">Prospect board unavailable.</td></tr>`}</tbody>
      </table>
      <div class="season-prospect-legend" aria-label="How to read League rank"><span><i class="is-box"></i>Middle half of teams</span><span><i class="is-whisker"></i>Every team</span><span><i class="is-median"></i>League consensus</span><span><i class="season-prospect-ours-key"></i>Your scouts</span></div>
    </div>`;
}

function regularSeasonProgressSlot(totalSlots = 26) {
  const currentText = String(state.home?.save?.current_date || "").slice(0, 10);
  const current = new Date(`${currentText || "2026-10-01"}T00:00:00Z`);
  if (Number.isNaN(current.getTime())) return 0;
  const year = current.getUTCFullYear();
  const month = current.getUTCMonth() + 1;
  const startYear = month >= 7 ? year : year - 1;
  const start = new Date(`${startYear}-10-01T00:00:00Z`);
  const elapsedWeeks = Math.floor(Math.max(0, current.getTime() - start.getTime()) / (7 * 24 * 60 * 60 * 1000));
  return clampNumber(elapsedWeeks, 0, Math.max(0, totalSlots - 1));
}

function seasonAwardsCard(editable) {
  const fields = Object.fromEntries((state.data.dashboardSummaryLeaders?.fields || []).map((field) => [field.key, field.leaders || []]));
  const races = [
    ["MVP", state.data.dashboardSummaryLeaders?.award_races?.MVP || (fields.points?.length ? fields.points : fields.overall || [])],
    ["DPOY", state.data.dashboardSummaryLeaders?.award_races?.DPOY || (fields.defense?.length ? fields.defense : fields.rim_deterrence || [])],
    ["ROTY", state.data.dashboardSummaryLeaders?.award_races?.ROTY || state.data.dashboardSummaryLeaders?.rookies || []],
  ];
  return `<div class="season-awards-grid">${races.map(([label, leaders]) => {
    const award = label.toLowerCase();
    const stats = SEASON_AWARD_STATS[label] || SEASON_AWARD_STATS.MVP;
    // A board window has room for the leader and three chasers; a page lists all ten candidates (user, 2026-11-26).
    const [leader, ...chasers] = leaders.slice(0, globalThis.CardPages?.enabled?.() ? 10 : 4);
    return `<section class="season-command-panel season-award-card" data-award="${award}" style="--award-stat-count:${stats.length}">
      <header class="season-award-head"><h3>${label}</h3></header>
      ${leader ? `<div class="season-award-race">
        ${seasonAwardLeader(leader, label, stats)}
        ${globalThis.CardPages?.enabled?.() ? seasonAwardColumns(stats) : ""}
        ${chasers.map((row, index) => seasonAwardChaser(row, index + 2, stats)).join("")}
      </div>` : `<div class="empty">No candidates yet.</div>`}
    </section>`;
  }).join("")}</div>`;
}

// Award race columns: [stat key, label, rating?]. Ratings show as coloured numbers; per-game stats need games played
// (an em dash before then). Stats come from the race rows (dashboard_metrics.award_watch_payload "stats").
const SEASON_AWARD_STATS = Object.freeze({
  MVP: [["overall", "OVR", true], ["points", "PTS"], ["rebounds", "REB"], ["assists", "AST"]],
  DPOY: [["defense", "DEF", true], ["steals", "STL"], ["blocks", "BLK"]],
  ROTY: [["overall", "OVR", true], ["points", "PTS"], ["rebounds", "REB"], ["assists", "AST"]],
});
// Real-world trophy pictures by award (data-trophy slot in the leader block). Empty until the files are added, e.g.
// mvp: "assets/trophies/mvp.png"; an award with no file listed shows no picture.
// The real trophies (NBA.com's 2022 trophy photos; see assets/trophies/CREDITS.md): Michael Jordan Trophy (MVP),
// Hakeem Olajuwon Trophy (DPOY), Wilt Chamberlain Trophy (Rookie of the Year).
const SEASON_AWARD_TROPHIES = Object.freeze({mvp: "/assets/trophies/mvp.png", dpoy: "/assets/trophies/dpoy.png", roty: "/assets/trophies/roty.png"});

function seasonAwardStatCells(row, stats, firstColumn) {
  const values = row.stats || {};
  return stats.map(([key, label, rating], index) => {
    const number = Number(values[key]);
    const known = values[key] != null && Number.isFinite(number);
    const text = known ? (rating ? number.toFixed(0) : number.toFixed(1)) : "—";
    return `<span class="season-award-stat" data-stat="${key}" title="${escapeAttr(label)}" style="grid-column:${firstColumn + index}"><b${known && rating ? ` class="season-award-rating" style="${playerRatingBarStyle(number)}"` : ""}>${text}</b></span>`;
  }).join("");
}

// Team as logo plus abbreviation; the rows below the leader use the logo alone (the card is narrow).
function seasonAwardTeam(row, {logoOnly = false} = {}) {
  const team = row.team_abbrev || teamLabel(row.team_id);
  const logo = teamLogoSrc(team);
  const label = logo && logoOnly ? "" : escapeHtml(team || "—");
  return `<span class="season-award-team" title="${escapeAttr(team || "")}">${logo ? `<img src="${escapeAttr(logo)}" alt="${logoOnly ? escapeAttr(team || "") : ""}" loading="lazy" decoding="async" />` : ""}${label}</span>`;
}

function seasonAwardFace(row, className) {
  const team = row.team_abbrev || teamLabel(row.team_id);
  const portrait = row.headshot_url || teamLogoSrc(team);
  return `<span class="${className}" aria-hidden="true">${portrait ? `<img class="${row.headshot_url ? "award-player-headshot" : "award-team-fallback"}" src="${escapeAttr(portrait)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />` : ""}</span>`;
}

// The race leader: large face, name, team, the stat line (its labels head the rows below) and the weekly move.
function seasonAwardLeader(row, label, stats) {
  const award = label.toLowerCase();
  const trophy = SEASON_AWARD_TROPHIES[award];
  // Round 3: one centred composition: the trophy and the leader's headshot side by side, his name and team under
  // them, and his stat line centred under the name (its own small grid, not the chasers' columns).
  return `<button type="button" class="season-award-leader is-centred" data-dashboard-player-card="${escapeAttr(row.player_id)}">
      <span class="season-award-hero">${trophy ? `<span class="season-award-trophy" data-trophy="${award}" aria-hidden="true"><img src="${escapeAttr(trophy)}" alt="" loading="lazy" decoding="async" /></span>` : ""}${seasonAwardFace(row, "season-award-leader-face")}</span>
      <span class="season-award-leader-name"><b class="season-award-rank">${row.rank || 1}</b><strong>${escapeHtml(row.player_name)}</strong></span>
      ${seasonAwardTeam(row)}
      <span class="season-award-leader-stats" style="--leader-stats:${stats.length + 1}">
        ${stats.map(([key, statLabel]) => `<small class="season-award-stat-label" data-stat="${key}">${statLabel}</small>`).join("")}
        <small class="season-award-stat-label season-award-move-label">Change</small>
        ${seasonAwardStatCells(row, stats, 3)}
        ${seasonRankChange(row.rank_change, row.previous_week_rank ?? row.season_start_rank)}
      </span>
    </button>`;
}

// Second to fourth: one table-style row each (rank, small face, name, team, the same stats, the weekly move).
// The chasers' column headings, on a page (user, 2026-11-26: "it should have field headers"). The same cells as a
// chaser's row, in the same order: rank, face, name, team, the award's stats, the change in rank.
function seasonAwardColumns(stats) {
  return `<div class="season-award-columns" role="row">
      <span>#</span><span></span><span class="is-name">Player</span><span>Team</span>
      ${stats.map(([key, statLabel]) => `<span data-stat="${key}">${statLabel}</span>`).join("")}
      <span>Change</span>
    </div>`;
}

function seasonAwardChaser(row, rank, stats) {
  return `<button type="button" class="season-award-chaser" data-dashboard-player-card="${escapeAttr(row.player_id)}">
      <b class="season-award-rank">${row.rank || rank}</b>
      ${seasonAwardFace(row, "season-award-chaser-face")}
      <strong>${escapeHtml(row.player_name)}</strong>
      ${seasonAwardTeam(row, {logoOnly:true})}
      ${seasonAwardStatCells(row, stats, 5)}
      ${seasonRankChange(row.rank_change, row.previous_week_rank ?? row.season_start_rank)}
    </button>`;
}

function seasonRankChange(change, previousRank) {
  if (change == null || !Number.isFinite(Number(change))) return `<span class="season-rank-change neutral" title="Previous week's rank unavailable">—</span>`;
  const delta = Number(change);
  const label = delta > 0 ? `Up ${delta}` : delta < 0 ? `Down ${Math.abs(delta)}` : "Unchanged";
  return `<span class="season-rank-change ${delta > 0 ? "positive" : delta < 0 ? "negative" : "neutral"}" title="${label} from previous week's rank ${previousRank}" aria-label="${label} places since the previous week">${delta > 0 ? "↑" : delta < 0 ? "↓" : ""} ${Math.abs(delta)}</span>`;
}

const COACH_PORTRAIT_IDS = Array.from({length:6}, (_, index) => `coach-${String(index + 1).padStart(2, "0")}`);

function staffIdentity(row, index = 0) {
  return String(row.id || row.slot || row.role || index);
}

function coachPortraitAssignments(rows) {
  const roles = ["Head Coach", "Offensive Coordinator", "Defensive Coordinator", "Performance Lead", "Development Lead", "Scouting Lead"];
  const ordered = [...rows].sort((a, b) => {
    const order = (row) => { const index = roles.indexOf(staffRoleLabel(row.slot || row.role)); return index < 0 ? roles.length : index; };
    return order(a) - order(b);
  });
  const used = new Set();
  return new Map(ordered.map((row, index) => {
    const identity = staffIdentity(row, index);
    const start = [...identity].reduce((hash, character) => ((hash * 31) + character.charCodeAt(0)) >>> 0, 7) % COACH_PORTRAIT_IDS.length;
    let portraitIndex = start;
    if (used.size === COACH_PORTRAIT_IDS.length) used.clear();
    while (used.has(portraitIndex)) portraitIndex = (portraitIndex + 1) % COACH_PORTRAIT_IDS.length;
    used.add(portraitIndex);
    return [identity, COACH_PORTRAIT_IDS[portraitIndex]];
  }));
}

function coachPortraitMarkup(portraitId, extraClass = "") {
  if (!COACH_PORTRAIT_IDS.includes(portraitId)) return "";
  const path = `/assets/game-art/coaches/${portraitId}`;
  return `<span class="coach-portrait-art ${escapeAttr(extraClass)}" aria-hidden="true"><img class="coach-portrait-silver" src="${path}-silver.webp" alt="" decoding="async" draggable="false"><img class="coach-portrait-ink" src="${path}-ink.webp" alt="" decoding="async" draggable="false"></span>`;
}

// A staff member's own face: the real photo for a real head coach, otherwise a generated face of a fictional person
// or a stock photo (same gender as the name, the image for his or her age; faces.py). Saves made before faces existed fall back to the old shared coach art.
function staffPortraitMarkup(row, portraitId, extraClass = "") {
  const source = String(row?.headshot_url || "").trim();
  if (!source) return coachPortraitMarkup(portraitId, extraClass);
  const photo = row.headshot_source === "real_photo" || source.includes("/headshots/real/");
  return `<span class="coach-portrait-art staff-face-art${photo ? " is-photo" : ""} ${escapeAttr(extraClass)}" aria-hidden="true"><img class="coach-portrait-face" src="${escapeAttr(source)}" alt="" loading="lazy" decoding="async" draggable="false"></span>`;
}

function staffActionPermission(slot, permissions =state.data.staff?.team_report?.staff_action_permissions || state.data.dashboard?.staff_action_permissions || {}) {
  return permissions[slot] || {};
}

function staffActionAttributes(slot, action, permissions) {
  const permission = staffActionPermission(slot, permissions);
  return permission[`can_${action}`] === false ? `disabled title="${escapeAttr(permission[`${action}_reason`] || "Available next season.")}"` : "";
}

function seasonStaffRowMarkup(row, portraitId, {actions = false, candidate = false, permissions, order = 0} = {}) {
  const name = staffName(row);
  const role = staffRoleLabel(row.slot || row.role);
  const grade = Number(staffGrade(row) || 0);
  const salary = staffAav(row);
  const years = candidate ? row.asking_years || 2 : staffYears(row);
  const contract = `${salary ? money(salary) : "—"} × ${years || "—"}`;
  const personAction = candidate ? `data-staff-id="${escapeAttr(row.id)}"` : `data-dashboard-staff-card="${escapeAttr(staffIdentity(row))}"`;
  const actionAttributes = staffActionAttributes(row.slot || row.role, candidate ? "negotiate" : "fire", permissions);
  const roleRank = ["Head Coach", "Offensive Coordinator", "Defensive Coordinator", "Performance Lead", "Development Lead", "Scouting Lead"].indexOf(role);
  const sortData = `data-house-row data-house-order="${order}"${order % 2 ? " data-house-alt" : ""} data-sort-role="${roleRank < 0 ? 6 : roleRank}" data-sort-grade="${grade.toFixed(2)}" data-sort-contract="${salary ? Number(salary).toFixed(3) : ""}"`;
  return `<div class="season-staff-row${candidate ? " season-staff-candidate-row" : ""}" ${sortData}>
    <button type="button" class="season-staff-person" ${personAction} ${candidate && actionAttributes ? actionAttributes : `title="${escapeAttr(name)}"`} aria-label="${candidate ? "Negotiate with" : "Open coach card for"} ${escapeAttr(name)}">${staffPortraitMarkup(row, portraitId, "season-staff-portrait")}<span><strong title="${escapeAttr(name)}">${escapeHtml(name)}</strong><small title="${escapeAttr(role)}">${escapeHtml(role)}</small></span></button>
    <span class="season-staff-grade" aria-label="Grade ${grade.toFixed(0)}"><em>${grade.toFixed(0)}</em><i><b style="${performanceBarStyle(grade)}"></b></i></span>
    <span class="season-staff-contract"><strong>${escapeHtml(contract)}</strong></span>
    ${actions ? `<button type="button" class="season-staff-action" ${actionAttributes} ${candidate ? `data-staff-id="${escapeAttr(row.id)}"` : `data-fire-slot="${escapeAttr(row.slot || row.role)}"`}>${candidate ? "Negotiate" : "Fire"}</button>` : ""}
  </div>`;
}

function seasonStaffCard(dash, includeHeader = true, {actions = false, available = null} = {}) {
  const roles = ["Head Coach", "Offensive Coordinator", "Defensive Coordinator", "Performance Lead", "Development Lead", "Scouting Lead"];
  const rows = [...staffRows(dash)].sort((a, b) => {
    const order = (row) => { const index = roles.indexOf(staffRoleLabel(row.slot || row.role)); return index < 0 ? roles.length : index; };
    return order(a) - order(b);
  });
  const portraits = coachPortraitAssignments(rows);
  const payroll = staffBudgetSummary(rows, dash);
  const payrollLabel = payroll.max > 0 ? `${money(payroll.used)}/${money(payroll.max)}` : money(payroll.used);
  return `${includeHeader ? seasonPanelHeader("Coaching Staff") : ""}
    <div class="season-staff-summary" aria-label="Coaching staff overview">
      <span><strong>STAFF PAYROLL: ${escapeHtml(payrollLabel)}${available === null ? "" : ` · ${signedMoney(available)} available`}</strong></span>
    </div>
    <div class="season-staff-table" data-house-table="staff">
      <div class="season-staff-head" data-house-head>${houseHeader("staff", "role", "Staff Member", {title:"Sort by role, head coach first"})}${houseHeader("staff", "grade", "Grade")}${houseHeader("staff", "contract", "Contract", {title:"Sort by salary per season"})}${actions ? '<span aria-hidden="true"></span>' : ""}</div>
      ${rows.map((row, order) => seasonStaffRowMarkup(row, portraits.get(staffIdentity(row)), {actions, permissions:dash.staff_action_permissions, order})).join("") || `<div class="empty">No staff loaded.</div>`}
    </div>`;
}

function coachRatingRow(label, value, key, info = {}) {
  const average = info.averages?.[key];
  const display = value == null ? "—" : draftMetric(value);
  const description = info.descriptions?.[key] || "Impacts overall staff grade.";
  const difference = value == null || average == null ? null : Math.round((Number(value) - Number(average)) * 10) / 10;
  const comparison = difference == null ? "League average unavailable." : difference === 0
    ? "Equal to the league average for this role."
    : `${Math.abs(difference).toFixed(1)} rating points ${difference > 0 ? "above" : "below"} the league average for this role.`;
  const tooltip = `${label} — ${display} / 100\n${description}\n${comparison}${average == null ? "" : `\nLeague average: ${draftMetric(average)} · ${info.peer_count} active staff in this role.`}`;
  return `<div class="coach-trait-row" tabindex="0" data-draft-asset-tooltip="${escapeAttr(tooltip)}" aria-label="${escapeAttr(`${label}: ${display}`)}"><span>${escapeHtml(label)}</span><i aria-hidden="true"><b style="${performanceBarStyle(Number(value))}"></b>${average == null ? "" : `<em class="coach-league-average" style="left:${clampNumber(Number(average),0,100)}%"></em>`}</i><strong>${value == null ? "—" : draftMetric(value)}</strong></div>`;
}

function coachTraitRows(traits = {}, info = {}) {
  const entries = Object.entries(traits).filter(([, value]) => value != null && Number.isFinite(Number(value)));
  if (!entries.length) return `<div class="empty">No trait data.</div>`;
  return entries.map(([key, value]) => coachRatingRow(rowLabel(key), value, key, info)).join("");
}

function coachProfileCardMarkup(staff, portraitId, info = {}, options = {}) {
  const role = staffRoleLabel(staff.slot || staff.role);
  const salary = options.candidate ? Number(staff.asking_salary_millions || staffAav(staff)) : staffAav(staff);
  const years = options.candidate ? Number(staff.asking_years || staffYears(staff)) : staffYears(staff);
  return `<div class="coach-profile-card">
    <section class="coach-profile-identity">
      ${staffPortraitMarkup(staff, portraitId, "coach-profile-portrait")}
      <div class="coach-profile-bio">${options.context ? `<p class="coach-profile-context">${escapeHtml(options.context)}</p>` : ""}<h2>${escapeHtml(staffName(staff))}</h2><p>${escapeHtml(role)}</p></div>
      <dl class="coach-profile-contract" aria-label="${options.candidate ? "Candidate asking contract" : "Coach contract"}"><dt>${options.candidate ? "Asking contract" : "Contract"}</dt><dd>${salary ? `${money(salary)} × ${years || "—"}` : "—"}</dd></dl>
      <div class="coach-profile-overview" aria-label="Coach overview ratings">${coachRatingRow("Grade", staffGrade(staff), "grade", info)}${options.candidate ? (options.gradeChange == null ? "" : `<p class="coach-profile-grade-change"><strong>${options.gradeChange > 0 ? "+" : ""}${options.gradeChange.toFixed(1)}</strong> rating points vs current coach</p>`) : `${coachRatingRow("Morale", staff.morale, "morale", info)}${coachRatingRow("Job security", staff.job_security, "job_security", info)}`}</div>
    </section>
    <div class="coach-profile-panels">
      <section class="coach-profile-traits"><header>Coaching Traits</header><div>${coachTraitRows(staff.skill_traits || {}, info)}</div></section>
      <section class="coach-profile-traits"><header>Working Style</header><div>${coachTraitRows(staff.personality_traits || {}, info)}</div></section>
    </div>
  </div>`;
}

async function dashboardCoachCard(staffId) {
  const rows = staffRows(state.data.dashboard || {});
  const staff = rows.find((row, index) => staffIdentity(row, index) === String(staffId || ""));
  if (!staff) return showToast("That coach is no longer available.", true);
  const info = await action("coach_card", {...savePayload(), staff_id:staff.id});
  if (!info) return;
  const portraitId = coachPortraitAssignments(rows).get(staffIdentity(staff));
  await openPlayerCardOnClipboard({key:`coach:${staff.id}`, title:`${staffName(info.staff)} · Coach Card`, kind:"coach", body:coachProfileCardMarkup(info.staff, portraitId, info)});
}

function staffRoleLabel(role) {
  return ({
    head_coach: "Head Coach",
    offensive_coordinator: "Offensive Coordinator",
    defensive_coordinator: "Defensive Coordinator",
    development_lead: "Development Lead",
    performance_lead: "Performance Lead",
    scouting_lead: "Scouting Lead",
  })[String(role || "").toLowerCase()] || rowLabel(role || "Staff");
}

function seasonMinutesCard(rows, editable) {
  if (editable) ensureRotationDraft(rows);
  const assigned = (row) => isPlayerInjured(row.health) || playerIsResting(row)
    ? 0
    : Number(state.rotationDraft[row.id] ?? row.rotation_target_minutes ?? row.minutes_projection ?? 0);
  const sortedRows = [...rows].sort((left, right) => assigned(right) - assigned(left));
  const tools = editable ? `<div class="season-minutes-tools">${coachRestToggleMarkup("minutes-coach-rest")}<button type="button" class="season-minutes-reset-all" data-minute-reset-all aria-label="Reset all player minutes to automatic allocation" title="Every player back to the coach's automatic minutes">Reset all minutes</button></div>` : "";
  return `${seasonPanelHeader("Minutes + Availability", "", "availability")}${tools}
    <div class="season-minutes-table" style="--roster-count:${Math.max(1, rows.length)}" data-house-table="minutes">
      <div class="season-minutes-head" data-house-head>${houseHeader("minutes", "player", "Player", {className:"season-minutes-player-head"})}${houseHeader("minutes", "ovr", "OVR", {title:"Sort by overall rating (today's, for a player still rusty after an injury)"})}${houseHeader("minutes", "role", "Roles", {title:"Sort by offensive role"})}${houseHeader("minutes", "position", "Pos", {title:"Sort by position, point guard to center"})}${houseHeader("minutes", "height", "Height")}${houseHeader("minutes", "minutes", "Minutes", {title:"Sort by minutes. Sorting only reorders the list; it never changes anyone's minutes."})}${houseHeader("minutes", "fatigue", "Fatigue")}</div>
      ${sortedRows.map((row, index) => {
        const injured = isPlayerInjured(row.health);
        const resting = playerIsResting(row);
        const out = injured || resting;
        const injuryStatus = playerInjuryStatusMarkup(row) + playerRestMarkup(row);
        const overall = playerOverallToday(row);
        const roles = [row.primary_off_role, row.primary_def_role].map(role => role ? (PLAYER_ROLE_CHIPS[role] || [role])[0] : "");
        const minuteValue = out ? 0 : clampNumber(assigned(row), 0, 48);
        const rotationLocked = !out && (state.rotationLockedPlayerIds.has(row.id) || row.rotation_user_set);
        const position = String(row.position || "—").trim() || "—";
        const height = heightFromRow(row) || "—";
        return `<div class="season-minute-row${injured ? " injured" : ""}${resting ? " resting" : ""}" data-minute-row="${escapeAttr(row.id)}" data-house-row data-house-order="${index}"${index % 2 ? " data-house-alt" : ""} data-sort-player="${escapeAttr(row.name || "")}" data-sort-ovr="${overall ? overall.today.toFixed(1) : ""}" data-sort-role="${escapeAttr(roles[0] || roles[1] || "")}" data-sort-position="${housePositionRank(row.position)}" data-sort-height="${houseHeightInches(height)}">
          <button type="button" data-dashboard-player-card="${escapeAttr(row.id)}">${playerHeadshotMarkup(row, "roster-player-headshot")}<span class="season-minute-identity"><span class="season-minute-name-line"><span class="season-minute-player-name">${escapeHtml(row.name || "Unknown")}</span>${injuryStatus}</span></span><i class="season-row-motion" aria-hidden="true" hidden></i></button>
          <span class="season-minute-ovr-cell">${seasonMinuteOverall(row)}</span>
          <span class="season-minute-role-cell">${seasonMinuteRoleLine(row)}</span>
          <span class="season-minute-position" title="${escapeAttr(row.position || "Position unavailable")}">${escapeHtml(position)}</span>
          <span class="season-minute-height">${escapeHtml(height)}</span>
          <div class="season-minute-control"><label class="season-minute-slider${rotationLocked ? " user-locked" : ""}"><i><b class="season-minute-fill" style="width:${(minuteValue / 48 * 100).toFixed(2)}%"></b></i><input type="range" min="0" max="48" step="1" value="${minuteValue}" data-minute-player="${escapeAttr(row.id)}" aria-label="Minutes for ${escapeAttr(row.name || "player")}" ${editable && !out ? "" : "disabled"} /></label><span class="season-minute-number"><output data-minute-output="${escapeAttr(row.id)}">${minuteValue}</output>${playerRestButtonMarkup(row, editable)}</span><button type="button" class="season-minute-reset" data-minute-reset-player="${escapeAttr(row.id)}" aria-label="Reset ${escapeAttr(row.name || "player")} to automatic minutes" title="Reset to automatic minutes" ${rotationLocked && editable && !out ? "" : "hidden"} ${editable && !out ? "" : "disabled"}>×</button></div>
          ${seasonFatigueCell(row)}
        </div>`;
      }).join("") || `<div class="empty">No roster loaded.</div>`}
    </div>`;
}

// Minutes + Availability: who the player is at a glance, so minutes can be set without another window open (taste
// deck 2026-11-23): his overall as a coloured number and his offense / defense roles as one coloured pair.
function seasonMinuteOverall(row) {
  const overall = playerOverallToday(row);
  if (!overall) return "";
  return overallTodayMarkup(overall, "season-minute-ovr");
}

// A player's overall as the engine uses it today. Back from an injury he is rusty: the engine lowers his in-game
// ratings by `rust_penalty` for his first games back, so tables show today's number with the drop in small red
// beside it (taste deck round 2). A player who is out shows his healthy number: he doesn't play, so nothing is lowered.
// The engine's injury drop for one player, in rating points (the same for every rating): back from an injury and
// still rusty, today's `rust_penalty`; out injured, the rust he will carry when he returns (`return_penalty`: he
// doesn't play while out, so nothing is lowered until then).
function playerRatingDrop(row) {
  const health = row?.health;
  if (playerHasRust(health)) return {drop: Number(health.rust_penalty), out: false};
  if (health && isPlayerInjured(health) && Number(health.return_penalty) >= 0.1) return {drop: Number(health.return_penalty), out: true};
  return {drop: 0, out: false};
}

function ratingDropMarkup(row, label = "his ratings") {
  const {drop, out} = playerRatingDrop(row);
  if (!drop) return "";
  const title = out ? `Out injured: ${label} will be ${drop.toFixed(1)} lower for his first games back, while he shakes off the rust` : `${label[0].toUpperCase()}${label.slice(1)} ${drop.toFixed(1)} lower today, while he shakes off the rust from his injury`;
  return `<small class="rating-drop${out ? " is-on-return" : ""}" title="${escapeAttr(title)}">−${drop.toFixed(1)}</small>`;
}

function playerOverallToday(row) {
  const healthy = Number(rating(row, "overall"));
  if (!Number.isFinite(healthy)) return null;
  const {drop, out} = playerRatingDrop(row);
  return {healthy, drop, out, today: out ? healthy : healthy - drop};
}

function overallTodayMarkup({healthy, drop, out, today}, className = "") {
  if (!drop) return `<span class="${className} player-rating-bar" style="${playerRatingBarStyle(today)}" title="Overall ${today.toFixed(0)}"><em>${today.toFixed(0)}</em></span>`;
  if (out) return `<span class="${className} player-rating-bar has-rating-drop" style="${playerRatingBarStyle(today)}" title="${escapeAttr(`Overall ${today.toFixed(0)} healthy. Out injured; ${drop.toFixed(1)} lower for his first games back`)}"><em>${today.toFixed(0)}</em><small class="rating-drop is-on-return">−${drop.toFixed(1)}</small></span>`;
  const title = `Overall ${today.toFixed(0)} today: ${healthy.toFixed(0)} healthy, −${drop.toFixed(1)} while he shakes off the rust from his injury`;
  return `<span class="${className} player-rating-bar has-rating-drop" style="${playerRatingBarStyle(today)}" title="${escapeAttr(title)}"><em>${today.toFixed(0)}</em><small class="rating-drop">−${drop.toFixed(1)}</small></span>`;
}

function seasonMinuteRoleLine(row) {
  const pair = [row.primary_off_role, row.primary_def_role].filter(Boolean);
  if (!pair.length) return "";
  return `<span class="season-minute-roles">${pair.map((role) => {
    const [label, tone] = PLAYER_ROLE_CHIPS[role] || [role, "unknown"];
    return `<span class="role-text role-${escapeAttr(tone)}">${escapeHtml(label)}</span>`;
  }).join("")}</span>`;
}

function seasonMiniRating(value) {
  const score = clampNumber(Number(value || 0), 0, 99);
  return `<span class="season-mini-rating"><em>${score.toFixed(0)}</em><i><b style="${performanceBarStyle(score)}"></b></i></span>`;
}

// The engine's fatigue (0-100) as of today, straight from the health state; the tooltip adds the value his next game
// will use (fatigue at that tip-off, after the days off in between).
const FATIGUE_TIRED = 40;
const FATIGUE_VERY_TIRED = 60;

function seasonFatigueTone(fatigue) {
  return fatigue >= FATIGUE_VERY_TIRED ? "high" : fatigue >= FATIGUE_TIRED ? "medium" : "low";
}

function seasonFatigueTooltip(health = {}) {
  const fatigue = clampNumber(Number(health.fatigue || 0), 0, 100);
  const next = Number(health.fatigue_next);
  const nextText = Number.isFinite(next) && health.fatigue_next_date
    ? ` About ${next.toFixed(0)} at his next tip-off (${health.fatigue_next_date}): the value that game uses.`
    : "";
  return `Fatigue ${fatigue.toFixed(0)} / 100 today.${nextText}\n`
    + "Each game adds fatigue in proportion to his minutes (more for older players, poor stamina and road games); every day without a game clears about 40% of it.\n"
    + "A 36-minute starter on a normal schedule is near 50 right after a game and near 20 at the next tip-off; the second night of a back-to-back starts near 30.\n"
    + "Above the normal level at tip-off, his team tires a little and his injury risk rises a little; above 50 his own ratings drop too. Resting him for a game clears it fastest.";
}

function seasonFatigueCell(row) {
  const fatigue = clampNumber(Number(row.health?.fatigue || 0), 0, 100);
  const tone = seasonFatigueTone(fatigue);
  return `<span class="season-fatigue ${tone}" data-fatigue-value="${fatigue.toFixed(1)}" title="${escapeAttr(seasonFatigueTooltip(row.health || {}))}"><i><b style="width:${Math.max(fatigue > 0 ? 3 : 0, fatigue).toFixed(1)}%;background:${fatigue >= FATIGUE_VERY_TIRED ? "#c8434c" : fatigue >= FATIGUE_TIRED ? "#d09a2c" : "#4e9a6a"}"></b></i><em>${fatigue.toFixed(0)}</em></span>`;
}

const AWARD_MIN_GAMES = 65;

function closeRestMenu() {
  document.querySelectorAll(".season-rest-menu").forEach((menu) => menu.remove());
}

function openRestMenu(button) {
  const playerId = button.dataset.minuteRestPlayer;
  const row = rosterRows(state.data.dashboard || {}).find((item) => item.id === playerId);
  closeRestMenu();
  if (!row) return;
  const rest = row.health?.user_rest;
  const restingLeft = Number(rest?.games_left || 0);
  const reachable = row.award_games_max == null ? null : Number(row.award_games_max) + restingLeft;
  const option = (games) => {
    const after = reachable == null ? null : reachable - games;
    const underAward = after != null && after < AWARD_MIN_GAMES && reachable >= AWARD_MIN_GAMES;
    const note = underAward ? ` · under ${AWARD_MIN_GAMES} games` : "";
    const title = underAward ? `He could then play at most ${after} games this season: below the ${AWARD_MIN_GAMES} needed for season awards.` : `Sits his team's next ${restGamesLabel(games)}, then returns to his minutes.`;
    return `<button type="button" role="menuitem" data-rest-games="${games}" class="${underAward ? "award-warning" : ""}" title="${escapeAttr(title)}">${restGamesLabel(games)}${escapeHtml(note)}</button>`;
  };
  const awardNote = reachable == null ? "" : reachable >= AWARD_MIN_GAMES
    ? `Can still reach ${reachable} games (awards need ${AWARD_MIN_GAMES}).`
    : `Can reach at most ${reachable} games: already under the ${AWARD_MIN_GAMES} needed for awards.`;
  const menu = document.createElement("div");
  menu.className = "season-rest-menu";
  menu.setAttribute("role", "menu");
  menu.innerHTML = `<strong>${escapeHtml(rest ? `Resting: back in ${restGamesLabel(restingLeft)}` : `Rest ${row.name || "player"} for his team's next`)}</strong>
    ${[1, 2, 3, 4, 5].map(option).join("")}
    ${rest ? `<button type="button" role="menuitem" data-rest-games="0" class="cancel">Cancel rest</button>` : ""}
    <small>${escapeHtml(`His minutes target is kept; while he sits, the coach spreads his minutes.${awardNote ? ` ${awardNote}` : ""}`)}</small>`;
  document.body.append(menu);
  const box = button.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(window.innerWidth - menu.offsetWidth - 4, box.right - menu.offsetWidth))}px`;
  menu.style.top = `${Math.min(window.innerHeight - menu.offsetHeight - 4, box.bottom + 2)}px`;
  menu.querySelectorAll("[data-rest-games]").forEach((item) => {
    item.addEventListener("click", async () => {
      closeRestMenu();
      await setPlayerRest(playerId, Number(item.dataset.restGames));
    });
  });
  setTimeout(() => document.addEventListener("click", function outside(event) {
    if (!menu.contains(event.target)) {
      closeRestMenu();
      document.removeEventListener("click", outside);
    }
  }), 0);
  menu.querySelector("[data-rest-games]")?.focus();
}

async function setPlayerRest(playerId, games) {
  if (state.simulationRunning || state.busy) return;
  try {
    const result = await action("set_player_rest", { ...savePayload(), player_id: playerId, games });
    if (result.status === "blocked") return showToast(result.reason || "Rest not set.", true);
    state.data.dashboard = result.dashboard;
    state.data.statusDashboard = result.dashboard;
    state.rotationDraft = {};
    state.rotationLockedPlayerIds.clear();
    if (state.view === "dashboard") renderDashboard();
    if (result.warning) showToast(result.warning, true);
    else showToast(games ? `Resting for ${restGamesLabel(games)}` : "Rest cancelled");
  } catch (error) {
    showToast(`Rest not set. ${error.message || String(error)}`, true);
  }
}

async function setCoachRestsPlayers(on) {
  try {
    const result = await action("update_game_settings", { ...savePayload(), settings: { coach_rests_players: Boolean(on) } });
    if (state.home) state.home.game_settings = result.game_settings;
    document.querySelectorAll("[data-coach-rest-toggle]").forEach((input) => { input.checked = Boolean(on); });
    showToast(on ? "Your coach will rest players by the AI coaches' rules" : "Your coach will only suggest rest (zZ)");
    if (state.view === "dashboard") renderDashboard();
  } catch (error) {
    showToast(`Setting not saved. ${error.message || String(error)}`, true);
  }
}

function wireCoachRestToggles(root = document) {
  root.querySelectorAll("[data-coach-rest-toggle]").forEach((input) => {
    if (input.dataset.coachRestWired) return;
    input.dataset.coachRestWired = "true";
    input.addEventListener("click", (event) => event.stopPropagation());
    input.addEventListener("change", () => setCoachRestsPlayers(input.checked));
  });
}

function seasonDevelopmentCard(rows) {
  const rosterIds = new Set(rows.map((row) => String(row.id || "")));
  const candidates = developmentPlayerCandidates(rows)
    .filter((candidate) => rosterIds.has(String(candidate.player_id)))
    .sort((left, right) => developmentMovementScore(right) - developmentMovementScore(left));
  const monthLabel = seasonDevelopmentMonthLabel(
    state.data?.dashboardTrends?.development?.latest_month || candidates[0]?.points?.at(-1)?.label,
  );
  state.devGraphCandidates = candidates;
  // Round 5: the Season and Month bars share one scale (the biggest change on the card), so their lengths compare.
  const deltaScale = Math.max(0.5, ...candidates.map((player) => {
    const values = (player.points || []).map((point) => Number(point.value)).filter(Number.isFinite);
    return values.length > 1 ? Math.max(Math.abs(values.at(-1) - values[0]), Math.abs(values.at(-1) - values.at(-2))) : 0;
  }));
  return `${seasonDevelopmentGraph(candidates)}<div class="season-development-list" style="--development-count:${Math.max(1, Math.min(9, candidates.length))};--development-total:${Math.max(1, candidates.length)}" data-house-table="development">
      <div class="season-development-head" data-house-head>${houseHeader("development", "player", "Player")}${houseHeader("development", "age", "Age")}${houseHeader("development", "movement", "Change", {title:"Change in overall rating this season (October to June, top bar) and in the latest month (bottom bar), from the game's actual rating changes. Sorts the biggest movers first, up or down."})}</div>
      ${candidates.map((player, index) => {
        const points = player.points || [];
        const values = points.map((point) => Number(point.value)).filter(Number.isFinite);
        const seasonDelta = values.length > 1 ? values.at(-1) - values[0] : 0;
        const monthDelta = values.length > 1 ? values.at(-1) - values.at(-2) : 0;
        const upside = clampNumber(Number(player.upside_remaining || 0), 0, 5);
        const age = Number.isFinite(Number(player.age)) ? Number(player.age).toFixed(0) : "—";
        const summary = `${player.name}, age ${age}: growth runway ${upside.toFixed(1)} of 5, rating change this season ${signedNumber(seasonDelta)}, ${monthLabel} ${signedNumber(monthDelta)}`;
        const runway = declineWatchApplies(player) ? Number(player.decline_watch.per_year) : upside;
        return `<button type="button" class="season-development-row" data-dashboard-player-card="${escapeAttr(player.player_id)}" aria-label="${escapeAttr(summary)}" data-house-row data-house-order="${index}"${index % 2 ? " data-house-alt" : ""} data-sort-player="${escapeAttr(player.name || "")}" data-sort-age="${escapeAttr(age === "—" ? "" : age)}" data-sort-runway="${Number.isFinite(runway) ? runway.toFixed(2) : ""}" data-sort-movement="${Math.abs(seasonDelta).toFixed(3)}" data-sort-season="${seasonDelta.toFixed(3)}" data-sort-month="${monthDelta.toFixed(3)}">
          <span class="season-development-player">${playerHeadshotMarkup(player, "roster-player-headshot")}<span class="season-development-name">${escapeHtml(player.name)}</span></span>
          <span class="season-development-age">${escapeHtml(age)}</span>
          <span class="season-development-metrics">
            ${seasonDevelopmentMetric("Season", seasonDelta, deltaScale)}
            ${seasonDevelopmentMetric(monthLabel, monthDelta, deltaScale)}
          </span>
        </button>`;
      }).join("") || `<div class="empty">Development history will appear after the first monthly update.</div>`}
    </div>`;
}

function setDevelopmentCardExpanded(expanded, card) {
  const panel = card?.matches?.('.season-development-panel') ? card : card?.querySelector?.('.season-development-panel');
  if (!panel) return;
  if (expanded && !panel.classList.contains('is-expanded')) {
    const row = panel.querySelector('.season-development-row');
    panel.style.setProperty('--development-row-height', `${row?.offsetHeight || 48}px`);
  }
  panel.classList.toggle('is-expanded', Boolean(expanded));
  if (!expanded) panel.querySelector('.season-development-list')?.scrollTo(0, 0);
}

// Player Development graph (taste deck round 3: a graph instead of a table). "This season": each picked player's
// overall month by month (the game's own monthly rating changes). "Next 3 seasons": the projection the extension page
// uses (extension_analysis.ability_projection: median line, faint scenario range). Each line ends in the player's
// headshot and name; a checkbox row picks who is drawn (the five with the most minutes to start).
const DEV_GRAPH_COLORS = ["#2563b0", "#c8563a", "#2f8a57", "#7a3fa8", "#b7791f", "#0f7c8c", "#a8434b", "#4b5b68"];
// The same hues lightened for the clear glass (each line and its name label at least 4.5:1 on the dark glass).
const DEV_GRAPH_COLORS_CLEAR = ["#86bfff", "#ffa585", "#7fdca2", "#cfa8f7", "#f2c46d", "#6fd6e0", "#ff9ea7", "#d3dde6"];
function seasonDevelopmentGraph(candidates) {
  const graph = (state.devGraph ||= {view: "season", picked: null});
  const minutesOf = (id) => Number(rosterRows(state.data.dashboard || {}).find((row) => String(row.id) === String(id))?.minutes_projection || 0);
  if (!graph.picked || !graph.picked.length || !graph.picked.every((id) => candidates.some((c) => String(c.player_id) === id))) {
    graph.picked = [...candidates].sort((a, b) => minutesOf(b.player_id) - minutesOf(a.player_id)).slice(0, 5).map((c) => String(c.player_id));
  }
  const future = graph.view === "future";
  const projections = state.data.devProjection?.projections || null;
  if (future && !projections && !state.devProjectionLoading) loadDevelopmentProjection();
  const picked = candidates.filter((c) => graph.picked.includes(String(c.player_id)));
  const palette = typeof clearGlass === "function" && clearGlass() ? DEV_GRAPH_COLORS_CLEAR : DEV_GRAPH_COLORS;
  const color = (id) => palette[graph.picked.indexOf(String(id)) % palette.length];
  const series = picked.map((c) => {
    const pts = future
      ? (projections?.[c.player_id] || []).map((p) => ({label: shortSeasonLabel(p.season), value: Number(p.overall), low: Number(p.low), high: Number(p.high)}))
      : (c.points || []).map((p) => ({label: seasonDevelopmentMonthLabel(p.label) || String(p.label || ""), value: Number(p.value)}));
    return {c, pts: pts.filter((p) => Number.isFinite(p.value))};
  }).filter((s) => s.pts.length);
  const W = 660, H = 210, left = 34, right = 178, top = 14, bottom = 26;
  // Short names: last name, with the first initial when two players share it (J. Williams, J. Williams → Jalen/Jaylin).
  const lastName = (c) => String(c.name || "").split(" ").slice(-1)[0];
  const shortName = (c) => candidates.filter((o) => lastName(o) === lastName(c)).length > 1 ? `${String(c.name || "").split(" ")[0]} ${lastName(c)}` : lastName(c);
  const labels = series.reduce((longest, s) => s.pts.length > longest.length ? s.pts.map((p) => p.label) : longest, []);
  const all = series.flatMap((s) => s.pts.flatMap((p) => [p.value, p.low ?? p.value, p.high ?? p.value]));
  // Round 4: the floor reaches at least 60 (lower for lower-rated players), so the scale doesn't jump as players are
  // picked and the band's low end is never clipped.
  const lo = Math.min(60, Math.floor((Math.min(...all, 100) - 2) / 5) * 5), hi = Math.ceil((Math.max(...all, 0) + 2) / 5) * 5;
  const x = (i) => left + (labels.length <= 1 ? 0 : i * (W - left - right) / (labels.length - 1));
  const y = (v) => top + (hi - v) / Math.max(1, hi - lo) * (H - top - bottom);
  const grid = [];
  for (let v = lo; v <= hi; v += 5) grid.push(`<line class="dev-grid" x1="${left}" x2="${W - right}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="dev-axis" x="${left - 6}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end">${v}</text>`);
  // A light grid behind the lines: one rule every 5 points and one per month or season.
  labels.forEach((_, i) => grid.push(`<line class="dev-grid is-vertical" x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${top}" y2="${(H - bottom).toFixed(1)}"/>`));
  const xLabels = labels.map((label, i) => `<text class="dev-axis" x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${escapeHtml(label)}</text>`).join("");
  // End labels: spread so names never overlap.
  const ends = series.map((s) => ({s, y: y(s.pts.at(-1).value)})).sort((a, b) => a.y - b.y);
  for (let k = 1; k < ends.length; k += 1) ends[k].y = Math.max(ends[k].y, ends[k - 1].y + 22);
  const lines = series.map((s) => {
    const id = s.c.player_id, col = color(id);
    const path = s.pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
    const band = future && s.pts.every((p) => Number.isFinite(p.low)) ? `<path class="dev-band" style="fill:${col}" d="${s.pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.high).toFixed(1)}`).join("")}${[...s.pts].reverse().map((p, k) => `L${x(s.pts.length - 1 - k).toFixed(1)},${y(p.low).toFixed(1)}`).join("")}Z"/>` : "";
    return `${band}<path class="dev-line${future ? " is-future" : ""}" style="stroke:${col}" d="${path}"/>${s.pts.map((p, i) => `<circle class="dev-dot" style="fill:${col}" cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="2.6"><title>${escapeHtml(`${s.c.name}: ${p.label} ${p.value.toFixed(1)}`)}</title></circle>`).join("")}`;
  }).join("");
  const endLabels = ends.map(({s, y: ly}) => {
    const id = s.c.player_id, col = color(id), last = s.pts.at(-1);
    const shot = s.c.headshot_url ? `<image href="${escapeAttr(s.c.headshot_url)}" x="${W - right + 10}" y="${(ly - 11).toFixed(1)}" width="20" height="22" preserveAspectRatio="xMidYMax slice"/>` : "";
    return `<line class="dev-leader" style="stroke:${col}" x1="${(x(s.pts.length - 1) + 3).toFixed(1)}" y1="${y(last.value).toFixed(1)}" x2="${W - right + 8}" y2="${ly.toFixed(1)}"/>${shot}<text class="dev-name" x="${W - right + 34}" y="${(ly + 4).toFixed(1)}" style="fill:${col}">${escapeHtml(shortName(s.c))} ${last.value.toFixed(1)}</text>`;
  }).join("");
  const plot = series.length
    ? `<svg class="dev-plot" viewBox="0 0 ${W} ${H}" role="img" aria-label="${future ? "Projected overall, next three seasons" : "Overall this season, month by month"}">${grid.join("")}${xLabels}${lines}${endLabels}</svg>`
    : `<div class="dev-empty">${future && !projections ? "Loading projections…" : future ? "No projection available." : "The first monthly update will draw this season's lines."}</div>`;
  const picks = candidates.map((c) => {
    const on = graph.picked.includes(String(c.player_id));
    return `<label class="dev-pick${on ? " is-on" : ""}"${on ? ` style="--dev-color:${color(c.player_id)}"` : ""}><input type="checkbox" data-dev-pick="${escapeAttr(c.player_id)}" ${on ? "checked" : ""}/>${escapeHtml(shortName(c))}</label>`;
  }).join("");
  return `<section class="dev-graph" data-dev-graph>
      <div class="dev-graph-bar"><div class="dev-views" role="tablist"><button type="button" role="tab" data-dev-view="season" aria-selected="${!future}">This season</button><button type="button" role="tab" data-dev-view="future" aria-selected="${future}">Next 3 seasons</button></div><i class="g-info" tabindex="0" title="${future ? "Projected overall for the next three seasons: the line is the middle case, the shaded band the range of scenarios." : "Overall rating at each monthly update this season."}">i</i></div>
      ${plot}
      <div class="dev-picks">${picks}</div>
    </section>`;
}

async function loadDevelopmentProjection() {
  state.devProjectionLoading = true;
  try {
    state.data.devProjection = await action("development_projection", savePayload());
  } catch (error) {
    showToast(error.message || "Could not load projections.", true);
  } finally {
    state.devProjectionLoading = false;
    rerenderDevelopmentGraph();
  }
}

function rerenderDevelopmentGraph() {
  const node = document.querySelector("[data-dev-graph]");
  if (node && state.devGraphCandidates) node.outerHTML = seasonDevelopmentGraph(state.devGraphCandidates);
  window.CardBoard?.fitContent?.("development");
}

function seasonDevelopmentUpside(value) {
  const upside = clampNumber(Number(value || 0), 0, 5);
  const label = `Growth runway ${upside.toFixed(1)} of 5. Room this player has left to improve, from age, role and current level, on a 0-5 scale. Not a prediction of a future rating; 0 for most players 27 and older.`;
  return seasonDevelopmentOutlook(upside / 5, upside.toFixed(1), label, "up");
}

// Outlook (taste deck round 2, replacing the ring gauge): one short bar from a centre line. Room to grow fills to
// the right in green (share of the 0-5 runway scale); a veteran's expected decline fills to the left in red (share of
// a steep 2.5-a-year drop). The number beside it is the value itself.
function seasonDevelopmentOutlook(share, text, label, direction) {
  const width = (clampNumber(share, 0, 1) * 50).toFixed(1);
  return `<span class="season-development-upside season-development-outlook ${direction}" role="img" aria-label="${escapeAttr(label)}" title="${escapeAttr(label)}"><i><b style="width:${width}%"></b></i><strong>${text}</strong></span>`;
}

// Decline watch: veterans with no growth runway left show the engine's expected change in overall over the
// next 12 months if healthy (same monthly development model as the season, without its random noise).
const DECLINE_WATCH_TIP = "Decline watch: how much his hidden ratings are expected to drop over the next 12 months if he stays healthy, from the game's aging and development model (average per rating). An average, not a guarantee.";

function declineWatchApplies(row) {
  const value = Number(row?.decline_watch?.per_year);
  return Number.isFinite(value) && value <= -0.1 && Number(row?.upside_remaining || 0) <= 0;
}

function declineWatchDetail(decline) {
  return `${DECLINE_WATCH_TIP} Next year: ${Number(decline.per_year).toFixed(1)} per rating (athletic ${Number(decline.athletic).toFixed(1)}, skills ${Number(decline.skill).toFixed(1)}).`;
}

function seasonDevelopmentDecline(decline) {
  const amount = Number(decline.per_year);
  const label = declineWatchDetail(decline);
  return seasonDevelopmentOutlook(Math.abs(amount) / 2.5, `−${Math.abs(amount).toFixed(1)}`, label, "down");
}

function seasonDevelopmentMonthLabel(value) {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const match = String(value || "").trim().match(/(?:^|[-/])(\d{1,2})$/);
  const month = Number(match?.[1]);
  return month >= 1 && month <= 12 ? months[month - 1] : "Month";
}

// scale: the OVR change that fills half the bar (real season changes are ~0-2 points, months ~0-0.5).
function seasonDevelopmentMetric(label, delta, scale = 2) {
  const amount = Number.isFinite(Number(delta)) ? Number(delta) : 0;
  const rounded = Number(amount.toFixed(1));
  const tone = rounded > 0 ? "positive" : rounded < 0 ? "negative" : "neutral";
  const width = clampNumber((Math.abs(amount) / Math.max(0.1, scale)) * 50, 0, 50);
  const direction = amount < 0 ? `right:50%` : `left:50%`;
  return `<span class="season-development-metric">
    <span class="season-development-period">${escapeHtml(label)}</span>
    <i class="season-development-diverging" aria-hidden="true"><b class="${tone}" style="width:${width}%;${direction}"></b></i>
    <strong class="${tone}">${signedNumber(amount)}</strong>
  </span>`;
}

function leagueActivitySubject(subject) {
  const portrait = subject.kind === "staff" ? staffPortraitMarkup(subject, coachPortraitAssignments([subject]).get(staffIdentity(subject)), "wire-staff-portrait") : playerHeadshotMarkup(subject, "wire-player-headshot");
  return `<div class="wire-subject ${subject.kind === "pick" ? "is-pick" : ""}"><div class="wire-subject-art">${portrait}${subject.kind === "pick" ? `<strong class="wire-pick-label">${escapeHtml(subject.season || "Draft")}<small>${subject.round ? `ROUND ${escapeHtml(subject.round)}` : "PICK"}</small></strong>` : ""}</div><span>${escapeHtml(subject.name || "")}</span></div>`;
}

function leagueActivityComment(event) {
  const paragraphs = event.activity_comments || [];
  return `<details class="wire-comments"><summary>Details <span>1 comment</span></summary><div class="wire-comment"><div class="wire-comment-author">League Insider <span>@leagueinsider</span></div>${paragraphs.map(text => `<p>${escapeHtml(text)}</p>`).join("") || `<p>${escapeHtml(event.headline || "No additional details available.")}</p>`}${(event.activity_groups || []).some(group => (group.subjects || []).some(subject => subject.kind === "player")) ? `<small class="wire-profile-note">Player profiles reflect the current season.</small>` : ""}</div></details>`;
}

function seasonLeagueWire(expanded = false) {
  const events = state.home?.league_events?.events || [];
  if (expanded) {
    const items = events.map((event) => {
      const normalized = normalizeLeagueEvent(event);
      const groups = event.activity_groups || [];
      const media = groups.some(group => group.subjects?.length) ? groups.map(group => {
        const subjects = group.subjects || [];
        const columns = subjects.length > 1 ? 2 : 1;
        return `<section class="wire-asset-group" style="--asset-columns:${columns};--asset-rows:${Math.max(1, Math.ceil(subjects.length / columns))}">${groups.length > 1 ? `<div class="wire-asset-team"><strong>${escapeHtml(group.team)}</strong><span>receives</span></div>` : ""}${teamLogoSrc(group.team) ? `<img class="wire-group-logo" src="${escapeAttr(teamLogoSrc(group.team))}" alt="${escapeAttr(group.team)}">` : ""}<div class="wire-subjects">${subjects.map(leagueActivitySubject).join("")}</div></section>`;
      }).join("") : normalized.teams.map(team => `<img class="wire-fallback-logo" src="${escapeAttr(teamLogoSrc(team))}" alt="${escapeAttr(team)}">`).join("");
      return `<article class="season-wire-post" data-league-event-id="${escapeAttr(event.id || "")}"><header class="wire-post-author"><span class="wire-reporter-avatar">LI</span><div><strong>League Insider</strong><span>@leagueinsider · <time datetime="${escapeAttr(normalized.date)}">${escapeHtml(formatDashboardShortDate(normalized.date) || normalized.date)}</time></span></div></header><div class="wire-post-type">${escapeHtml(rowLabel(normalized.kind))}</div><div class="wire-post-media ${groups.length > 1 ? "is-trade" : ""}">${media}</div><h3 class="wire-post-headline">${escapeHtml(event.activity_headline || normalized.text)}</h3>${leagueActivityComment(event)}</article>`;
    }).join("");
    return `<footer class="season-league-wire season-league-wire-expanded" aria-label="League activity"><div class="season-wire-activity-list">${items || `<div class="season-wire-activity-empty">No league activity to show.</div>`}</div></footer>`;
  }
  const items = events.slice(0, 12).map((event) => {
    const normalized = normalizeLeagueEvent(event);
    const marks = normalized.teams.map((team) => {
      const logo = teamLogoSrc(team);
      return logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(team)}" />` : "";
    }).join("");
    return `<span class="season-wire-item">${marks}<em>${escapeHtml(wireTickerDate(normalized.date, state.home?.save?.current_date))}</em><strong>${escapeHtml(normalized.text)}</strong></span>`;
  }).join("");
  return `<footer class="season-league-wire"><div class="season-wire-window"><div class="season-wire-track">${items || `<span class="season-wire-item"><strong>No recent league events.</strong></span>`}</div></div></footer>`;
}

function setLeagueWireCardExpanded(expanded, card) {
  if (!card) return false;
  const template = document.createElement("template");
  template.innerHTML = seasonLeagueWire(Boolean(expanded)).trim();
  const updated = template.content.firstElementChild;
  if (!updated) return false;
  card.className = updated.className;
  card.innerHTML = updated.innerHTML;
  return true;
}

