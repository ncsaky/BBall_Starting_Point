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

function unifiedDashboardWorkspace(rows, dash, editable, readonlyClass) {
  if (state.dashboardWorkspace === "season") {
    return `<main class="unified-dashboard-workspace unified-season-workspace">
      <section class="unified-primary-panel calendar-card">${dashboardMonthCalendar()}</section>
      <aside class="unified-context-stack">
        <section class="unified-context-panel standings-card">${userConferenceStandings()}</section>
        <section class="unified-context-panel development-trend-card">${developmentTrendCard(rows)}</section>
      </aside>
    </main>`;
  }
  if (state.dashboardWorkspace === "league") {
    return `<main class="unified-dashboard-workspace unified-league-workspace">
      <section class="unified-primary-panel events-card">${leagueEventRotator(true)}</section>
      <aside class="unified-context-stack">
        <section class="unified-context-panel free-agent-market-card${readonlyClass}">${dashboardFreeAgentMarketCard(editable, 12, true)}</section>
        <section class="unified-context-panel standings-card">${userConferenceStandings()}</section>
      </aside>
    </main>`;
  }
  if (state.dashboardWorkspace === "office") {
    return `<main class="unified-dashboard-workspace unified-office-workspace">
      <section class="unified-primary-panel unified-office-staff">${staffDashboardCard(rows, dash, editable)}</section>
      <aside class="unified-context-stack">
        <section class="unified-context-panel draft-picks-card">${draftPicksCard()}</section>
        <section class="unified-context-panel unified-office-actions">${unifiedOfficeActions(editable)}</section>
      </aside>
    </main>`;
  }
  return `<main class="unified-dashboard-workspace unified-roster-workspace">
    <section class="unified-primary-panel player-summary-card">${dashboardPlayerSummaryTable(rows)}</section>
    <aside class="unified-team-intelligence" data-unified-team-intelligence>
      ${unifiedTeamIntelligence(rows, dash, editable)}
    </aside>
  </main>`;
}

function unifiedTeamIntelligence(rows, dash, editable) {
  const tabs = [["profile", "Profile"], ["starting", "Starting 5"], ["staff", "Staff"]];
  const selected = tabs.some(([key]) => key === state.dashboardIntelPanel) ? state.dashboardIntelPanel : "profile";
  let body = unifiedTeamProfile(dash);
  if (selected === "starting") body = startingFiveBlock(rows, editable);
  if (selected === "staff") body = staffDashboardCard(rows, dash, editable);
  return `<div class="unified-intelligence-tabs">${tabs.map(([key, label]) => `<button type="button" data-unified-intel-panel="${key}" class="${selected === key ? "active" : ""}">${label}</button>`).join("")}</div>
    <div class="unified-intelligence-body">${body}</div>`;
}

function unifiedTeamProfile(dash) {
  const identity = dash.team_identity || {};
  const metrics = identity.metrics || {};
  const ranks = identity.ranks || {};
  const count = identity.league_team_count || identity.team_count || 30;
  const cap = state.data.dashboardAssets?.cap || state.data.dashboardAssets?.cap_summary || {};
  const primary = [["OVR", metrics.overall, ranks.overall], ["OFF", metrics.offense, ranks.offense], ["DEF", metrics.defense, ranks.defense], ["DEPTH", metrics.depth, ranks.depth]];
  return `<section class="unified-profile-panel">
    <div class="unified-profile-metrics">${primary.map(([label, value, rank]) => `<div><span>${label}</span><strong>${Number(value || 0).toFixed(1)}</strong><small>#${escapeHtml(rank || count)}/${escapeHtml(count)}</small></div>`).join("")}</div>
    ${teamIdentityRadarChart(metrics, ranks, count)}
    ${cap && Object.keys(cap).length ? tradeCapStrip(cap) : ""}
  </section>`;
}

function unifiedOfficeActions(editable) {
  const disabled = editable ? "" : "disabled";
  const offerCount = Number(state.data.dashboardOffers?.offers?.length || 0);
  return `<div class="unified-office-action-grid">
    <button type="button" data-dashboard-trade="builder" ${disabled}>Trade Builder</button>
    <button type="button" data-dashboard-trade="finder" ${disabled}>Trade Finder</button>
    <button type="button" data-dashboard-player-finder ${disabled}>Player Finder</button>
    <button type="button" data-dashboard-view="draft" ${disabled}>Prospects</button>
    <button type="button" data-dashboard-offers ${disabled}>Trade Offers${offerCount ? ` (${offerCount})` : ""}</button>
    <button type="button" data-dashboard-settings ${disabled}>Settings</button>
  </div>`;
}

function commandDashboardMarkup(rows, dash, editable, readonlyClass, phaseKind, viewedTeam) {
  return `
    <div class="dashboard-overview ${phaseKind ? `phase-dashboard phase-dashboard-${phaseKind}` : ""}" ${teamBrandStyle(viewedTeam)}>
      <aside class="dashboard-team-rail">
        <section class="section panel-rail identity-card">${teamIdentityRankBlock(dash)}</section>
        <section class="section panel-rail starting-card">${startingFiveBlock(rows, editable)}</section>
        <section class="section panel-rail staff-card">${staffDashboardCard(rows, dash, editable)}</section>
      </aside>
      <div class="dashboard-command-deck">
        <section class="section panel-rail player-summary-card">${dashboardPlayerSummaryTable(rows)}</section>
        ${phaseKind ? `<section class="section panel-rail phase-takeover-card">${dashboardPhaseWorkspace(phaseKind)}</section>` : `
          <div class="dashboard-intelligence-grid">
            <div class="dashboard-column schedule-column">
              <section class="section panel-rail calendar-card">${dashboardMonthCalendar()}</section>
              <section class="section panel-rail development-trend-card">${developmentTrendCard(rows)}</section>
            </div>
            <div class="dashboard-column trend-column">
              <section class="section panel-rail events-card">${leagueEventRotator()}</section>
            </div>
            <div class="dashboard-column competition-column">
              <section class="section panel-rail standings-card">${userConferenceStandings()}</section>
            </div>
            <div class="dashboard-column finance-column">
              <section class="section panel-rail draft-picks-card">${draftPicksCard()}</section>
            </div>
            <div class="dashboard-column market-column">
              <section class="section panel-rail free-agent-market-card${readonlyClass}">${dashboardFreeAgentMarketCard(editable)}</section>
            </div>
          </div>`}
      </div>
      ${dashboardActionsCard(editable, true)}
    </div>`;
}

function franchiseJourneyMarkup(rows, dash, editable, readonlyClass, phaseKind, viewedTeam) {
  const identity = dash.team_identity || {};
  const metrics = identity.metrics || {};
  const logo = teamLogoSrc(viewedTeam);
  const teamName = dashboardTeamName(viewedTeam);
  const record = dashboardTeamRecord(viewedTeam);
  const save = state.home?.save || {};
  const nextGame = journeyNextGame(viewedTeam);
  const latestEvent = normalizeLeagueEvent((state.home?.league_events?.events || [])[0] || {});
  const franchisePlayer = [...rows].filter((row) => !row.__summaryEmpty).sort((a, b) => Number(rating(b, "overall") || 0) - Number(rating(a, "overall") || 0))[0];
  const chapters = phaseKind
    ? [["today", "Now"], ["moment", rowLabel(phaseKind)], ["roster", "Roster"], ["office", "Office"], ["league", "League"]]
    : [["today", "Now"], ["roster", "Roster"], ["season", "Season"], ["office", "Office"], ["league", "League"]];
  return `
    <div class="franchise-journey" ${teamBrandStyle(viewedTeam)}>
      <header class="journey-topbar">
        <button class="journey-club" data-journey-jump="today" aria-label="Return to today">
          ${logo ? `<img src="${escapeAttr(logo)}" alt="" />` : ""}
          <span><strong>${escapeHtml(viewedTeam)}</strong><small>${escapeHtml(String(save.season || "Franchise"))}</small></span>
        </button>
        <div class="journey-date"><span>${escapeHtml(formatWrittenDate(save.current_date) || save.current_date || "")}</span><strong>${escapeHtml(rowLabel(save.phase || "season"))}</strong></div>
        <div class="journey-view-switch" aria-label="Dashboard experience">
          <button class="active" data-dashboard-experience="journey">Journey</button>
          <button data-dashboard-experience="command">Command View</button>
        </div>
      </header>

      <nav class="journey-rail" aria-label="Franchise journey chapters">
        ${chapters.map(([key, label], index) => `<button class="${index === 0 ? "active" : ""}" data-journey-jump="${escapeAttr(key)}"><span>${String(index + 1).padStart(2, "0")}</span><em>${escapeHtml(label)}</em></button>`).join("")}
      </nav>

      <main class="journey-scroll" data-journey-scroll>
        <section class="journey-chapter journey-today" data-journey-chapter="today">
          <div class="journey-court-lines" aria-hidden="true"></div>
          <div class="journey-hero-copy">
            <p class="journey-kicker">Your franchise / ${escapeHtml(String(save.season || "current season"))}</p>
            <h1>${escapeHtml(teamName)}</h1>
            <div class="journey-record"><strong>${escapeHtml(record.split(" · ")[0] || record)}</strong><span>${escapeHtml(record.split(" · ")[1] || rowLabel(save.phase || "season"))}</span></div>
            <div class="journey-hero-actions">
              <button class="journey-primary-action" data-advance="next-event"><span>Advance</span><strong>Next Event</strong></button>
              <button data-dashboard-trade="finder"><span>Explore</span><strong>Trade Market</strong></button>
            </div>
          </div>
          <div class="journey-logo-stage" data-journey-logo-stage>
            <span class="journey-logo-index">${escapeHtml(viewedTeam)}</span>
            ${logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(`${teamName} logo`)}" />` : `<strong>${escapeHtml(viewedTeam)}</strong>`}
          </div>
          <div class="journey-scoreboard">
            <div><small>OVR</small><strong>${Number(metrics.overall || 0).toFixed(1)}</strong></div>
            <div><small>OFF</small><strong>${Number(metrics.offense || 0).toFixed(1)}</strong></div>
            <div><small>DEF</small><strong>${Number(metrics.defense || 0).toFixed(1)}</strong></div>
            <div><small>DEPTH</small><strong>${Number(metrics.depth || 0).toFixed(1)}</strong></div>
          </div>
          <article class="journey-next-card">
            <p>${nextGame ? "Next on the schedule" : "Franchise focus"}</p>
            <strong>${escapeHtml(nextGame?.title || franchisePlayer?.name || "Build the next contender")}</strong>
            <span>${escapeHtml(nextGame?.detail || (franchisePlayer ? `${compactPos(franchisePlayer.position)} · ${Number(rating(franchisePlayer, "overall") || 0).toFixed(1)} OVR` : rowLabel(save.phase || "season")))}</span>
          </article>
          <article class="journey-wire-tease">
            <span>League wire</span>
            <p>${escapeHtml(latestEvent.text || "The league is quiet. For now.")}</p>
          </article>
          <button class="journey-scroll-cue" data-journey-jump="${escapeAttr(chapters[1][0])}"><span>Scroll to enter the season</span><i>↓</i></button>
        </section>

        ${phaseKind ? `
          <section class="journey-chapter journey-moment" data-journey-chapter="moment">
            <section class="section panel-rail phase-takeover-card">${dashboardPhaseWorkspace(phaseKind)}</section>
          </section>` : ""}

        <section class="journey-chapter journey-roster" data-journey-chapter="roster">
          ${journeyChapterIntro("The Roster", "Know every piece", "Ratings, roles, health, minutes, and contracts in one deliberate basketball workspace.")}
          <div class="journey-roster-stage">
            <section class="section panel-rail player-summary-card">${dashboardPlayerSummaryTable(rows)}</section>
            <aside class="journey-roster-aside">
              <section class="section panel-rail identity-card">${teamIdentityRankBlock(dash)}</section>
              <section class="section panel-rail starting-card">${startingFiveBlock(rows, editable)}</section>
            </aside>
          </div>
        </section>

        ${!phaseKind ? `
          <section class="journey-chapter journey-season" data-journey-chapter="season">
            ${journeyChapterIntro("The Season", "Time moves. Context changes.", "Read the schedule, watch the standings bend, and see development accumulate as the year unfolds.")}
            <div class="journey-season-stage">
              <section class="section panel-rail calendar-card">${dashboardMonthCalendar()}</section>
              <section class="section panel-rail standings-card">${userConferenceStandings()}</section>
              <section class="section panel-rail development-trend-card">${developmentTrendCard(rows)}</section>
            </div>
          </section>` : ""}

        <section class="journey-chapter journey-office" data-journey-chapter="office">
          ${journeyChapterIntro("Front Office", "Build beyond tonight", "Contracts, staff, picks, and transactions turn a good season into a durable franchise.")}
          <div class="journey-office-stage">
            <section class="section panel-rail dashboard-actions-card${readonlyClass}">${dashboardActionsCard(editable)}</section>
            <section class="section panel-rail draft-picks-card">${draftPicksCard()}</section>
            <section class="section panel-rail staff-card">${staffDashboardCard(rows, dash, editable)}</section>
          </div>
        </section>

        <section class="journey-chapter journey-league" data-journey-chapter="league">
          ${journeyChapterIntro("Around The League", "Thirty stories. One season.", "The news cycle, the best players, and the talent market move whether you are watching or not.")}
          <div class="journey-league-stage">
            <section class="section panel-rail events-card">${leagueEventRotator(true)}</section>
            <section class="section panel-rail free-agent-market-card${readonlyClass}">${dashboardFreeAgentMarketCard(editable, 9, true)}</section>
          </div>
        </section>
      </main>
      <div class="journey-progress" aria-hidden="true"><span></span></div>
    </div>`;
}

function journeyChapterIntro(eyebrow, title, description) {
  return `<header class="journey-chapter-intro"><p>${escapeHtml(eyebrow)}</p><h2>${escapeHtml(title)}</h2><span>${escapeHtml(description)}</span></header>`;
}

function dashboardTeamName(team) {
  const source = state.teams.find((candidate) => teamLabel(candidate) === team) || {};
  return source.full_name || source.name || [source.city, source.nickname].filter(Boolean).join(" ") || `${team} Basketball`;
}

function journeyNextGame(team) {
  const current = String(state.home?.save?.current_date || "").slice(0, 10);
  const games = (state.data.dashboardCalendar?.games || [])
    .filter((game) => [game.home, game.home_team, game.away, game.away_team].includes(team))
    .filter((game) => String(game.date || "").slice(0, 10) >= current)
    .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  const game = games[0];
  if (!game) return null;
  const home = teamLabel(game.home || game.home_team);
  const away = teamLabel(game.away || game.away_team);
  const opponent = home === team ? away : home;
  return {
    title: `${home === team ? "vs" : "at"} ${opponent}`,
    detail: formatWrittenDate(game.date) || String(game.date || "Upcoming game"),
  };
}

function teamBrandStyle(_team) {
  return "";
}

function dashboardPhaseWorkspace(kind) {
  if (kind === "fantasy_draft") return fantasyDraftDashboardWorkspace();
  if (kind === "playoffs") return playoffDashboardWorkspace();
  if (kind === "draft") return draftDashboardWorkspace();
  if (kind === "free_agency") return freeAgencyDashboardWorkspace();
  if (kind === "cutdown") return rosterCutdownDashboardWorkspace();
  if (kind === "staff_retention") return staffRetentionDashboardWorkspace();
  return `<div class="empty">Seasonal workspace unavailable.</div>`;
}

// "22", not "22.0": a whole age is written whole.
function wholeAge(value) {
  return Number.isInteger(Number(value)) && value !== null && value !== "" ? String(Number(value)) : plainNumber(value);
}

function fantasyDraftDashboardWorkspace() {
  const room = state.data.fantasyDraft || {};
  const current = room.current_team || {};
  const viewer = room.viewer_team || {};
  const roster = room.viewer_roster || [];
  const position = state.fantasyPosition || "all";
  const search = String(state.fantasySearch || "").trim().toLowerCase();
  const available = (room.available_players || []).filter((player) => {
    const matchesPosition = position === "all" || String(player.position || "").includes(position);
    const matchesSearch = !search || String(player.name || "").toLowerCase().includes(search);
    return matchesPosition && matchesSearch;
  });
  if (
    state.selectedFantasyPlayer &&
    !(room.available_players || []).some((player) => player.player_id === state.selectedFantasyPlayer)
  ) {
    state.selectedFantasyPlayer = "";
  }
  const selected = (room.available_players || []).find(
    (player) => player.player_id === state.selectedFantasyPlayer,
  );
  const watchlist = room.watchlist || [];
  const isMultiplayer = Boolean(state.multiplayer.session && state.multiplayer.league?.status === "active");
  const clock = state.multiplayer.league?.clock || {};
  return `
    <div class="phase-workspace-head fantasy-draft-head">
      <div>
        <p class="eyebrow">League Reset · Snake Draft</p>
        <h3>Fantasy Draft War Room</h3>
      </div>
      <div class="fantasy-clock">
        <span>Pick ${escapeHtml(room.pick_number || 0)} / ${escapeHtml(room.total_picks || 450)}</span>
        <strong>${escapeHtml(room.is_viewer_turn ? "You're on the clock" : current.abbrev ? `${current.abbrev} on the clock` : "Complete")}</strong>
        <small>Round ${escapeHtml(room.round || 1)}${isMultiplayer && clock.remaining_seconds !== undefined ? ` · ${formatClock(clock.remaining_seconds)}` : ""}</small>
      </div>
      <div class="toolbar phase-workspace-controls">
        <button id="fantasyExitSaves">Exit To Saves</button>
        ${isMultiplayer && room.is_viewer_turn ? `<button id="fantasyClockExtension">+45s</button>` : ""}
        ${!isMultiplayer && !room.is_viewer_turn && room.status === "in_progress" ? `<button id="fantasySimOne">Sim One Pick</button>` : ""}
        ${!isMultiplayer && !room.is_viewer_turn && room.status === "in_progress" ? `<button id="fantasyToUser">Sim To My Pick</button>` : ""}
        <button id="fantasyPick" class="primary-action" ${room.is_viewer_turn && selected ? "" : "disabled"}>
          ${selected ? `Draft ${escapeHtml(selected.name)}` : (room.is_viewer_turn ? "Select A Player" : `Waiting For ${escapeHtml(current.abbrev || "draft")}`)}
        </button>
      </div>
    </div>
    <div class="fantasy-draft-layout">
      <section class="phase-board-panel fantasy-player-board">
        <div class="fantasy-board-tools">
          <label>
            <span>Search players</span>
            <input id="fantasySearch" value="${escapeAttr(state.fantasySearch || "")}" placeholder="Name" />
          </label>
          <label>
            <span>Position</span>
            <select id="fantasyPosition">
              ${["all", "PG", "SG", "SF", "PF", "C"].map((value) => `<option value="${value}" ${position === value ? "selected" : ""}>${value === "all" ? "All positions" : value}</option>`).join("")}
            </select>
          </label>
          <span>${available.length} shown · ${room.available_count || 0} available</span>
        </div>
        <div class="fantasy-player-table">
          <div class="fantasy-player-row fantasy-player-labels">
            <span>Player</span><span>Age</span><span>OVR</span><span>Ceiling</span><span>Fit</span><span>Contract</span><span>Watch</span>
          </div>
          ${available.map((player) => {
            const value = Number(player.display_overall || player.ratings?.overall || player.ratings_prior_overall || player.impact || 0);
            const fit = Number(player.fit_score || 0);
            return `<div class="fantasy-player-row ${state.selectedFantasyPlayer === player.player_id ? "selected" : ""}" data-fantasy-player="${escapeAttr(player.player_id)}" role="button" tabindex="0">
              <span class="fantasy-player-name">
                ${playerHeadshotMarkup(player, "fantasy-headshot")}
                <button data-fantasy-card="${escapeAttr(player.player_id)}" title="Open player card">${escapeHtml(player.name || "Unknown")}</button>
                <small>${escapeHtml(player.position || "—")} · ${escapeHtml(heightFromRow(player) || "—")}</small>
              </span>
              <span>${wholeAge(player.age)}</span>
              <span class="fantasy-meter" style="--meter:${Math.max(0, Math.min(100, value))}%"><i></i><em>${plainNumber(value)}</em></span>
              <span class="fantasy-ceiling"><strong>${plainNumber(player.ceiling_overall || value)}</strong><small>+${plainNumber(player.growth_runway || 0)}</small></span>
              <span class="fantasy-meter fit" style="--meter:${Math.max(0, Math.min(100, fit))}%"><i></i><em>${plainNumber(fit)}</em></span>
              <span>${contractLabel(player.salary_millions, player.contract_years)}</span>
              <button class="fantasy-watch-button ${player.is_watchlisted ? "active" : ""}" data-fantasy-watch="${escapeAttr(player.player_id)}">${player.is_watchlisted ? "Watching" : "Watch"}</button>
            </div>`;
          }).join("") || `<div class="empty">No available players match these filters.</div>`}
        </div>
      </section>
      <section class="phase-focus-panel fantasy-roster-board">
        ${sectionHead(`${escapeHtml(viewer.abbrev || userTeam())} Roster`, `${roster.length}/${room.roster_size || 15} · ${money(room.viewer_payroll_millions)}`)}
        <div class="fantasy-roster-list">
          ${roster.map((player, index) => `<div>
            <span>${index + 1}</span>
            <strong><button data-fantasy-card="${escapeAttr(player.player_id)}">${escapeHtml(player.name || "Unknown")}</button></strong>
            <small>${escapeHtml(player.position || "")} · age ${wholeAge(player.age)}</small>
            <em>${money(player.salary_millions)}</em>
          </div>`).join("") || `<div class="empty">Your first selection will establish the roster.</div>`}
        </div>
        <div class="fantasy-watchlist-head">
          <span>Watchlist</span>
          <small>${watchlist.length} available</small>
        </div>
        <div class="fantasy-watchlist">
          ${watchlist.map((player) => `<div data-fantasy-player="${escapeAttr(player.player_id)}" role="button" tabindex="0">
            <span>${escapeHtml(player.position || "")}</span>
            <strong><button data-fantasy-card="${escapeAttr(player.player_id)}">${escapeHtml(player.name || "Unknown")}</button></strong>
            <em>${plainNumber(player.display_overall || player.ratings?.overall || player.ratings_prior_overall || player.impact)} OVR</em>
            <button data-fantasy-watch="${escapeAttr(player.player_id)}" aria-label="Remove ${escapeAttr(player.name || "player")} from watchlist">Remove</button>
          </div>`).join("") || `<div class="empty">Watch players to keep a short board. Drafted players disappear automatically.</div>`}
        </div>
        ${selected ? `<div class="fantasy-selection-card">
          <p class="eyebrow">On Your Board</p>
          <h4><button data-fantasy-card="${escapeAttr(selected.player_id)}">${escapeHtml(selected.name)}</button></h4>
          <p>${escapeHtml(selected.position || "")} · age ${wholeAge(selected.age)} · ${escapeHtml(heightFromRow(selected) || "")}</p>
          <div class="fantasy-selection-metrics">
            <span><small>On court</small><strong>${plainNumber(selected.on_court_value)}</strong></span>
            <span><small>Contract surplus</small><strong>${plainNumber(selected.contract_surplus)}</strong></span>
            <span><small>Ceiling OVR</small><strong>${plainNumber(selected.ceiling_overall)}</strong></span>
            <span><small>Fit</small><strong>${plainNumber(selected.fit_score)}</strong></span>
          </div>
          <button class="fantasy-selected-watch ${selected.is_watchlisted ? "active" : ""}" data-fantasy-watch="${escapeAttr(selected.player_id)}">${selected.is_watchlisted ? "Remove From Watchlist" : "Add To Watchlist"}</button>
        </div>` : ""}
      </section>
      <aside class="phase-upcoming-panel fantasy-draft-ticker">
        ${sectionHead("Draft Wire", `${escapeHtml(current.abbrev || "Complete")} on clock`)}
        <div class="fantasy-upcoming">
          ${(room.upcoming || []).map((pick, index) => `<div class="${index === 0 ? "on-clock" : ""}">
            <span>#${escapeHtml(pick.pick_number)}</span>
            <img src="/assets/team_logos/${escapeAttr(pick.team?.abbrev || "")}.png" alt="" />
            <strong>${escapeHtml(pick.team?.abbrev || "")}</strong>
            <small>R${escapeHtml(pick.round || "")}</small>
          </div>`).join("")}
        </div>
        <p class="eyebrow fantasy-recent-label">Recent selections</p>
        <div class="fantasy-recent">
          ${(room.recent_picks || []).map((pick) => `<div>
            <span>#${escapeHtml(pick.pick_number)}</span>
            <strong>${escapeHtml(pick.player_name || "")}</strong>
            <small>${escapeHtml((state.teams || []).find((team) => team.id === pick.team_id)?.abbrev || "")}</small>
          </div>`).join("") || `<div class="empty">The clock is open.</div>`}
        </div>
      </aside>
    </div>`;
}

async function fantasyPlayerCard(playerId) {
  const room = state.data.fantasyDraft || {};
  const player = [
    ...(room.available_players || []),
    ...(room.viewer_roster || []),
    ...(room.watchlist || []),
  ].find((row) => row.player_id === playerId);
  if (!player) return;
  const ratings = player.ratings || {};
  const growth = player.growth_outlook || {};
  const offenseAxes = [
    ["Shooting", ratings.shooting],
    ["Range", ratings.range],
    ["Creation", ratings.creation],
    ["Passing", ratings.passing],
    ["Rim", ratings.rim_pressure],
    ["Portability", ratings.portability],
  ];
  const defenseAxes = [
    ["Defense", ratings.defense],
    ["Effort", ratings.def_effort],
    ["Navigation", ratings.screen_nav],
    ["Rim protect", ratings.rim_deterrence],
    ["Rebound", ratings.rebounding],
    ["Athleticism", ratings.athleticism],
  ];
  const ratingRows = [
    ["OVR", ratings.overall || player.ratings_prior_overall],
    ["Shooting", ratings.shooting], ["Release", ratings.release], ["Range", ratings.range],
    ["Shot versatility", ratings.versatility], ["Creation", ratings.creation], ["Handle", ratings.handle],
    ["Passing", ratings.passing], ["Rim pressure", ratings.rim_pressure], ["Defense", ratings.defense],
    ["Defensive effort", ratings.def_effort], ["Screen navigation", ratings.screen_nav],
    ["Rim deterrence", ratings.rim_deterrence], ["Rebounding", ratings.rebounding],
    ["Offensive rebounding", ratings.oreb], ["Athleticism", ratings.athleticism],
    ["Stamina", ratings.stamina], ["Basketball IQ", ratings.iq], ["Portability", ratings.portability],
    ["Playoff translation", ratings.playoff],
  ].filter(([, value]) => value !== undefined && value !== null);
  const available = (room.available_players || []).some((row) => row.player_id === playerId);
  const body = `<div class="fantasy-player-card">
      <header class="approved-profile-name fantasy-card-name">${playerHeadshotMarkup(player, "fantasy-headshot")}<h3>${escapeHtml(player.name || "Player")}</h3><span>${escapeHtml([player.position, `age ${Math.round(Number(player.age) || 0) || "—"}`, heightFromRow(player)].filter(Boolean).join(" · "))}</span></header>
      <section class="fantasy-card-hero">
        <div class="fantasy-card-number">
          <span>OVR</span>
          <strong>${plainNumber(player.display_overall || ratings.overall || player.ratings_prior_overall)}</strong>
          <small>${escapeHtml(player.original_team_id ? teamLabel(player.original_team_id) : "Fantasy pool")}</small>
        </div>
        <div class="fantasy-card-outlook">
          <p class="eyebrow">Three-year outlook</p>
          <h4>${escapeHtml(growth.label || "Scouting projection")}</h4>
          <div>
            <span><small>Likely growth</small><strong>+${plainNumber(growth.likely_growth || 0)} OVR</strong></span>
            <span><small>Good-situation runway</small><strong>+${plainNumber(growth.high_end_growth || 0)} OVR</strong></span>
            <span><small>Ceiling OVR</small><strong>${plainNumber(growth.ceiling_overall || player.ceiling_overall)}</strong></span>
          </div>
          <p>${escapeHtml(growth.explanation || "Projection accounts for age, role, present rating, and remaining development runway.")}</p>
        </div>
        <div class="fantasy-card-actions">
          <span><small>Projected role</small><strong>${plainNumber(player.minutes_projection)} MPG</strong></span>
          <span><small>Health risk</small><strong>${plainNumber(player.health_risk)}</strong></span>
          <span><small>Contract surplus</small><strong>${signedNumber(player.contract_surplus)}</strong></span>
          ${available ? `<button data-fantasy-card-select="${escapeAttr(playerId)}">Place On Draft Board</button>
            <button data-fantasy-card-watch="${escapeAttr(playerId)}" class="${player.is_watchlisted ? "active" : ""}">${player.is_watchlisted ? "Remove From Watchlist" : "Add To Watchlist"}</button>` : `<small>Already selected</small>`}
        </div>
      </section>
      <section class="fantasy-card-radars">
        ${fantasyPlayerRadar("Offensive shape", offenseAxes, "offense")}
        ${fantasyPlayerRadar("Defense / physical", defenseAxes, "defense")}
      </section>
      <section class="fantasy-card-ratings">
        <div class="fantasy-card-section-head"><span>Rating ledger</span><small>same 1-99 scale used by the team dashboard</small></div>
        <div class="fantasy-rating-grid">
          ${ratingRows.map(([label, value]) => `<div class="${ratingTone(value)}"><span>${escapeHtml(label)}</span><strong>${plainNumber(value)}</strong><i style="--rating:${clampNumber(Number(value || 0), 0, 99)}%"></i></div>`).join("")}
        </div>
      </section>
      <section class="fantasy-card-contract">
        <div class="fantasy-card-section-head"><span>Contract runway</span><small>red is this player's salary against each season's hard cap</small></div>
        ${fantasyPlayerContractChart(player.contract_seasons || [])}
      </section>
    </div>`;
  await openPlayerCardOnClipboard({
    key:`fantasy:${playerId}`,
    title:`${player.name || "Player"} · Player Card`,
    kind:"fantasy",
    body,
  });
}

function dashboardPlayerCard(playerId) {
  const dash = state.data.dashboard || {};
  const player = rosterRows(dash).find((row) => row.id === playerId);
  if (!player) return;
  const ratings = player.display_ratings || player.ratings || player.attributes || {};
  const viewedTeam = teamLabel(dash.team || state.dashboardTeam || userTeam());
  const capByYear = dash.cap_by_year || {};
  const salaryByYear = player.salary_by_year || {};
  const seasons = Object.keys(capByYear).slice(0, 4).map((season) => ({
    season,
    salary_millions: Number(salaryByYear[season] || 0),
    hard_cap_millions: Number(capByYear[season]?.hard_cap_millions || 0),
  }));
  const offenseAxes = [
    ["Shooting", ratings.shooting],
    ["Range", ratings.range],
    ["Creation", ratings.creation],
    ["Passing", ratings.passing],
    ["Rim pressure", ratings.rim_pressure],
    ["Portability", ratings.portability],
  ];
  const defenseAxes = [
    ["Defense", ratings.defense],
    ["Effort", ratings.def_effort],
    ["Navigation", ratings.screen_nav],
    ["Rim protect", ratings.rim_deterrence],
    ["Rebound", ratings.rebounding],
    ["Athleticism", ratings.athleticism],
  ];
  const ratingRows = [
    ["OVR", ratings.overall], ["Shooting", ratings.shooting], ["Release", ratings.release],
    ["Range", ratings.range], ["Shot versatility", ratings.versatility], ["Creation", ratings.creation],
    ["Handle", ratings.handle], ["Passing", ratings.passing], ["Rim pressure", ratings.rim_pressure],
    ["Defense", ratings.defense], ["Defensive effort", ratings.def_effort],
    ["Screen navigation", ratings.screen_nav], ["Rim deterrence", ratings.rim_deterrence],
    ["Rebounding", ratings.rebounding], ["Offensive rebounding", ratings.oreb],
    ["Athleticism", ratings.athleticism], ["Stamina", ratings.stamina], ["Basketball IQ", ratings.iq],
    ["Portability", ratings.portability], ["Playoff translation", ratings.playoff],
  ].filter(([, value]) => value !== undefined && value !== null);
  const health = player.health || {};
  const gamesMissed = gamesMissedFromRow(player);
  const healthStatus = isPlayerInjured(health)
    ? `${health.label || "Injured"}${gamesMissed ? ` · ${gamesMissed} games missed` : ""}`
    : "Available";
  const role = player.is_starting_five
    ? `Starting five · slot ${player.starting_slot || "—"}`
    : Number(player.minutes_projection || 0) > 0
      ? "Rotation"
      : "Depth";
  state.modal = {
    kind: "dashboardPlayer",
    title: player.name || "Player Card",
    subtitle: `${viewedTeam} · ${player.position || "—"} · age ${decimalNumber(player.age)} · ${heightFromRow(player) || "height unavailable"}`,
    body: `<div class="fantasy-player-card dashboard-player-card">
      <section class="fantasy-card-hero">
        <div class="fantasy-card-number">
          <span>OVR</span>
          <strong>${plainNumber(ratings.overall)}</strong>
          <small>${escapeHtml(viewedTeam)}</small>
        </div>
        <div class="fantasy-card-outlook dashboard-player-production">
          <p class="eyebrow">${escapeHtml(statsContextLabel(dash.stats_context) || "Season production")}</p>
          <h4>${plainNumber(player.points_per_game)} PPG · ${plainNumber(player.rebounds_per_game)} RPG · ${plainNumber(player.assists_per_game)} APG</h4>
          <div>
            <span><small>Minutes</small><strong>${plainNumber(mpgFromRow(player))} MPG</strong></span>
            <span><small>Games</small><strong>${decimalNumber(player.games || 0)} played</strong></span>
            <span><small>Role</small><strong>${escapeHtml(role)}</strong></span>
          </div>
          <p>${escapeHtml(healthStatus)}</p>
        </div>
        <div class="fantasy-card-actions dashboard-player-context">
          <span><small>FG</small><strong>${plainNumber(player.fg_pct)}%</strong></span>
          <span><small>3PT</small><strong>${plainNumber(player.fg3_pct)}%</strong></span>
          <span><small>STL / BLK</small><strong>${plainNumber(player.steals_per_game)} / ${plainNumber(player.blocks_per_game)}</strong></span>
          <small>${seasons[0]?.salary_millions > 0 ? `${money(seasons[0].salary_millions)} current-season salary` : "No guaranteed current-season salary"}</small>
        </div>
      </section>
      <section class="fantasy-card-radars">
        ${fantasyPlayerRadar("Offensive shape", offenseAxes, "offense")}
        ${fantasyPlayerRadar("Defense / physical", defenseAxes, "defense")}
      </section>
      <section class="fantasy-card-ratings">
        <div class="fantasy-card-section-head"><span>Rating ledger</span><small>dashboard 1-99 presentation scale</small></div>
        <div class="fantasy-rating-grid">
          ${ratingRows.map(([label, value]) => `<div class="${ratingTone(value)}"><span>${escapeHtml(label)}</span><strong>${plainNumber(value)}</strong><i style="--rating:${clampNumber(Number(value || 0), 0, 99)}%"></i></div>`).join("")}
        </div>
      </section>
      <section class="fantasy-card-contract">
        <div class="fantasy-card-section-head"><span>Contract runway</span><small>${seasons.filter((season) => season.salary_millions > 0).length} guaranteed season(s) shown</small></div>
        ${fantasyPlayerContractChart(seasons)}
      </section>
    </div>`,
  };
  renderModal();
}

async function draftProspectCard(prospectId) {
  const rows = [...draftBoardRows(state.data.draft?.draft_board || {}), ...draftBoardRows(state.data.dashboardProspects || {})];
  const row = rows.find(item => String(item.id) === String(prospectId));
  if (!row) return;
  const detail = await action("prospect_card", {...savePayload(), prospect_id:prospectId, year:row.prospect?.draft_year});
  if (!detail) return;
  await openPlayerCardOnClipboard({
    key:`prospect:${prospectId}`, title:`${detail.name || row.name || "Prospect"} · Prospect Card`, kind:"prospect",
    body:approvedPlayerCardBody({...detail, board_rank:detail.board_rank ?? row.consensusRank}),
  });
}

function fantasyPlayerRadar(title, axes, className, showTitle = true) {
  const width = 360;
  const height = 240;
  const centerX = width / 2;
  const centerY = 112;
  const radius = 72;
  const point = (index, proportion, extra = 0) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / axes.length;
    return {
      x: centerX + Math.cos(angle) * (radius * proportion + extra),
      y: centerY + Math.sin(angle) * (radius * proportion + extra),
    };
  };
  const polygon = (proportion) => axes.map((_, index) => {
    const position = point(index, proportion);
    return `${position.x.toFixed(1)},${position.y.toFixed(1)}`;
  }).join(" ");
  const shape = axes.map(([, value], index) => {
    const position = point(index, clampNumber(Number(value || 0) / 99, 0.04, 1));
    return `${position.x.toFixed(1)},${position.y.toFixed(1)}`;
  }).join(" ");
  return `<div class="fantasy-player-radar ${escapeAttr(className)}">
    ${showTitle ? `<h5>${escapeHtml(title)}</h5>` : ''}
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeAttr(title)} radar chart">
      ${[0.25, 0.5, 0.75, 1].map((level) => `<polygon class="player-radar-grid" points="${polygon(level)}"></polygon>`).join("")}
      ${axes.map((_, index) => { const edge = point(index, 1); return `<line class="player-radar-axis" x1="${centerX}" y1="${centerY}" x2="${edge.x.toFixed(1)}" y2="${edge.y.toFixed(1)}"></line>`; }).join("")}
      ${axes.every(([,value])=>value != null) ? `<polygon class="player-radar-shape" points="${shape}"><title>${escapeHtml(axes.map(([label, value]) => `${label}: ${decimalNumber(value)}`).join(" | "))}</title></polygon>` : `<text x="${centerX}" y="${centerY}" text-anchor="middle" class="prospect-radar-locked">Scouting incomplete</text>`}
      ${axes.map(([label, value], index) => {
        const labelPoint = point(index, 1, 28);
        const anchor = Math.abs(labelPoint.x - centerX) < 8 ? "middle" : labelPoint.x < centerX ? "end" : "start";
        return `<text class="player-radar-label" text-anchor="middle" x="${labelPoint.x.toFixed(1)}" y="${labelPoint.y.toFixed(1)}"><tspan x="${labelPoint.x.toFixed(1)}">${escapeHtml(label)}</tspan><tspan class="player-radar-value" x="${labelPoint.x.toFixed(1)}" dy="15">${value == null ? "Locked" : decimalNumber(value)}</tspan></text>`;
      }).join("")}
    </svg>
  </div>`;
}

function fantasyPlayerContractChart(seasons) {
  return `<div class="fantasy-player-contract-columns">
    ${seasons.slice(0, 4).map((season) => {
      const salary = Number(season.salary_millions || 0);
      const hardCap = Math.max(1, Number(season.hard_cap_millions || 230));
      const height = clampNumber((salary / hardCap) * 100, 0, 100);
      return `<div class="fantasy-player-contract-year">
        <strong>${escapeHtml(season.season || "—")}</strong>
        <div class="fantasy-player-contract-column" title="${escapeAttr(salary ? `${money(salary)} of ${money(hardCap)} hard cap` : "No guaranteed salary")}">
          <i style="height:${height}%"></i>
        </div>
        <span>${salary ? money(salary) : "—"}</span>
      </div>`;
    }).join("")}
  </div>`;
}

function ratingTone(value) {
  const rating = Number(value || 0);
  if (rating >= 92) return "elite";
  if (rating >= 82) return "strong";
  if (rating < 68) return "weak";
  return "average";
}

function decimalNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(1) : "—";
}

function averageNumber(values, fallback = 0) {
  const numbers = values.map(Number).filter(Number.isFinite);
  return numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : fallback;
}

function playoffDashboardWorkspace() {
  const room = state.data.playoffs || {};
  const series = room.series || [];
  return `
    <div class="playoff-command-center">
      <div class="phase-playoff-layout">
        <div class="phase-bracket-shell">
          ${playoffBracket(series, room.champion, room.play_in)}
        </div>
        <aside class="phase-leaders-panel playoff-stats-panel" data-playoff-stats>
          ${playoffStatsTable(state.data.playoffLeaders?.leaders || [], state.playoffStatsSort)}
        </aside>
        <aside class="playoff-stats-panel playoff-injuries-panel" data-playoff-injuries>
          ${playoffInjuriesCard(state.data.playoffInjuries)}
        </aside>
      </div>
    </div>`;
}

// Playoff Stats card: every player's playoff line (playoff games only), sortable by any column.
const PLAYOFF_STATS_LIMIT = 500;
const PLAYOFF_STATS_DEFAULT_SORT = { key: "points_per_game", direction: "desc" };
const PLAYOFF_STATS_COLUMNS = [
  { key: "player", label: "Player", title: "Player", text: true, width: 150 },
  { key: "team", label: "Team", title: "Team", text: true, width: 52 },
  { key: "games", label: "GP", title: "Playoff games played", digits: 0, width: 30 },
  { key: "minutes_per_game", label: "MIN", title: "Minutes per playoff game", width: 38 },
  { key: "points_per_game", label: "PTS", title: "Points per playoff game", width: 38 },
  { key: "rebounds_per_game", label: "REB", title: "Rebounds per playoff game", width: 38 },
  { key: "assists_per_game", label: "AST", title: "Assists per playoff game", width: 38 },
  { key: "steals_per_game", label: "STL", title: "Steals per playoff game", width: 34 },
  { key: "blocks_per_game", label: "BLK", title: "Blocks per playoff game", width: 34 },
  { key: "screen_assists_per_game", label: "SAST", title: "Screen assists per playoff game: screens that directly led to a teammate's basket", width: 40 },
  { key: "fg3m_per_game", label: "3PM", title: "Threes made per playoff game", width: 36 },
  { key: "fg_pct", label: "FG%", title: "Playoff field-goal percentage", width: 40 },
  { key: "fg3_pct", label: "3P%", title: "Playoff three-point percentage", width: 40 },
  { key: "ft_pct", label: "FT%", title: "Playoff free-throw percentage", width: 40 },
];

function playoffStatsColumn(key) {
  return PLAYOFF_STATS_COLUMNS.find((column) => column.key === key) || null;
}

function playoffStatsSortState(sort) {
  return playoffStatsColumn(sort?.key) && ["asc", "desc"].includes(sort?.direction) ? sort : PLAYOFF_STATS_DEFAULT_SORT;
}

// Clicking the sorted column flips direction; a new column starts high-to-low (names and teams A-Z).
function nextPlayoffStatsSort(current, key) {
  const column = playoffStatsColumn(key);
  if (!column) return playoffStatsSortState(current);
  const active = playoffStatsSortState(current);
  if (active.key === key) return { key, direction: active.direction === "desc" ? "asc" : "desc" };
  return { key, direction: column.text ? "asc" : "desc" };
}

function playoffStatsName(row) {
  return String(row.player_name || row.player?.name || "Unknown");
}

function playoffStatsValue(row, key) {
  if (key === "player" || key === "team") {
    const raw = key === "player" ? playoffStatsName(row) : String(row.team_abbrev || "");
    const text = raw.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    return { value: text, numeric: false, missing: !text };
  }
  const raw = row[key];
  const number = Number(raw);
  return { value: number, numeric: true, missing: raw === null || raw === undefined || raw === "" || !Number.isFinite(number) };
}

// Rows without a value (e.g. no three-point attempts) stay at the bottom in either direction.
function playoffStatsOrderedRows(rows, sort) {
  const active = playoffStatsSortState(sort);
  const tiebreak = (left, right) => {
    const points = Number(right.row.points_per_game || 0) - Number(left.row.points_per_game || 0);
    if (points) return points;
    const name = playoffStatsName(left.row).localeCompare(playoffStatsName(right.row));
    return name || left.index - right.index;
  };
  return (rows || []).map((row, index) => ({ row, index })).sort((left, right) => {
    const a = playoffStatsValue(left.row, active.key);
    const b = playoffStatsValue(right.row, active.key);
    if (a.missing !== b.missing) return a.missing ? 1 : -1;
    if (a.missing) return tiebreak(left, right);
    let comparison = a.numeric && b.numeric ? a.value - b.value : a.value < b.value ? -1 : a.value > b.value ? 1 : 0;
    if (active.direction === "desc") comparison *= -1;
    return comparison || tiebreak(left, right);
  }).map(({ row }) => row);
}

function playoffStatsCellText(row, column) {
  const { value, missing } = playoffStatsValue(row, column.key);
  if (missing) return "—";
  return value.toFixed(column.digits ?? 1);
}

function playoffStatsTable(rows, sort) {
  const active = playoffStatsSortState(sort);
  const ordered = playoffStatsOrderedRows(rows, active);
  const head = PLAYOFF_STATS_COLUMNS.map((column) => {
    const sorted = column.key === active.key;
    const ariaSort = sorted ? (active.direction === "desc" ? "descending" : "ascending") : "none";
    const mark = sorted ? `<i class="sort-tri" aria-hidden="true">${active.direction === "desc" ? "▼" : "▲"}</i>` : "";
    return `<th scope="col" class="playoff-stats-col-${column.key}${sorted ? " is-sorted" : ""}" aria-sort="${ariaSort}"><button type="button" data-playoff-stats-sort="${column.key}" title="Sort by ${escapeHtml(column.title)}">${escapeHtml(column.label)}${mark}</button></th>`;
  }).join("");
  const body = ordered.map((row, index) => {
    const id = String(row.player_id || row.player?.id || "");
    const name = playoffStatsName(row);
    const portraitRow = { headshot_url: row.headshot_url || row.player?.headshot_url || "" };
    const portrait = playerHeadshotMarkup(portraitRow, "roster-player-headshot") || playerHeadshotMarkup({ is_prospect: true }, "roster-player-headshot");
    const team = String(row.team_abbrev || "");
    const logo = team ? teamLogoSrc(team) : "";
    const cells = PLAYOFF_STATS_COLUMNS.map((column) => {
      const sortedClass = column.key === active.key ? " is-sorted" : "";
      if (column.key === "player") {
        return `<th scope="row" class="playoff-stats-col-player${sortedClass}"><button type="button" class="playoff-stats-player-link" data-dashboard-player-card="${escapeAttr(id)}" aria-label="Open ${escapeAttr(name)} player card">${portrait}<span class="playoff-stats-rank">${index + 1}.</span><span class="player-name-text">${escapeHtml(name)}</span></button></th>`;
      }
      if (column.key === "team") {
        return `<td class="playoff-stats-col-team${sortedClass}"><span class="playoff-stats-team">${logo ? `<img src="${escapeAttr(logo)}" alt="" aria-hidden="true" loading="lazy" decoding="async">` : ""}<span>${escapeHtml(team || "—")}</span></span></td>`;
      }
      return `<td class="playoff-stats-col-${column.key}${sortedClass}">${playoffStatsCellText(row, column)}</td>`;
    }).join("");
    return `<tr data-playoff-stats-player="${escapeAttr(id)}">${cells}</tr>`;
  }).join("");
  const empty = `<tr class="playoff-stats-empty"><td colspan="${PLAYOFF_STATS_COLUMNS.length}">Playoff stats appear after the first playoff game.</td></tr>`;
  return `<div class="playoff-stats-scroll"><table class="playoff-stats-table" aria-label="Playoff stats, per playoff game"><colgroup>${PLAYOFF_STATS_COLUMNS.map((column) => `<col style="width:${column.width}px">`).join("")}</colgroup><thead><tr>${head}</tr></thead><tbody>${body || empty}</tbody></table></div>`;
}

// Re-sorts in place so the card keeps its window, scroll position and keyboard focus.
function wirePlayoffStatsTable(root = document) {
  root.querySelectorAll("[data-playoff-stats]").forEach((panel) => {
    wireDashboardPlayerCards(panel);
    panel.querySelectorAll("[data-playoff-stats-sort]").forEach((button) => {
      if (button.dataset.playoffStatsSortWired) return;
      button.dataset.playoffStatsSortWired = "true";
      button.addEventListener("click", () => {
        const key = button.dataset.playoffStatsSort;
        state.playoffStatsSort = nextPlayoffStatsSort(state.playoffStatsSort, key);
        const scroll = panel.querySelector(".playoff-stats-scroll");
        const top = scroll?.scrollTop || 0;
        const left = scroll?.scrollLeft || 0;
        panel.innerHTML = playoffStatsTable(state.data.playoffLeaders?.leaders || [], state.playoffStatsSort);
        const next = panel.querySelector(".playoff-stats-scroll");
        if (next) { next.scrollTop = top; next.scrollLeft = left; }
        wirePlayoffStatsTable(panel.parentElement || panel);
        panel.querySelector(`[data-playoff-stats-sort="${key}"]`)?.focus();
      });
    });
  });
}

// Playoff Injuries card: injured players on teams still in the playoffs (league-wide by default, or your team),
// sorted by OVR. Uses the engine's health state only: out with an expected return, or back but rusty / on a
// minutes limit. Bars show the player's usual OVR/OFF/DEF; rust lowers his in-game ratings by the amount shown.
const PLAYOFF_INJURIES_DEFAULT_SORT = { key: "overall", direction: "desc" };
const PLAYOFF_INJURIES_COLUMNS = [
  { key: "player", label: "Player", title: "Player", text: true, width: 128 },
  { key: "team", label: "Team", title: "Team", text: true, width: 52 },
  { key: "overall", label: "OVR", title: "Overall rating (his usual level)", width: 66 },
  { key: "offense", label: "OFF", title: "Offense rating (his usual level)", width: 66 },
  { key: "defense", label: "DEF", title: "Defense rating (his usual level)", width: 66 },
  { key: "status", label: "Status", title: "Out injured, or back but rusty / on a minutes limit", text: true, width: 116 },
  { key: "back", label: "Expected back", title: "Expected return date and games, or when rust and the minutes limit wear off", width: 76 },
];

async function loadPlayoffInjuries() {
  try { return await action("playoff_injuries", savePayload()); }
  catch { return null; }
}

function playoffInjuriesSortState(sort) {
  return PLAYOFF_INJURIES_COLUMNS.some((column) => column.key === sort?.key) && ["asc", "desc"].includes(sort?.direction) ? sort : PLAYOFF_INJURIES_DEFAULT_SORT;
}

function nextPlayoffInjuriesSort(current, key) {
  const column = PLAYOFF_INJURIES_COLUMNS.find((item) => item.key === key);
  if (!column) return playoffInjuriesSortState(current);
  const active = playoffInjuriesSortState(current);
  if (active.key === key) return { key, direction: active.direction === "desc" ? "asc" : "desc" };
  return { key, direction: column.text || key === "back" ? "asc" : "desc" };
}

// Out players first, by days left; returning players by the games until they are back to normal.
function playoffInjuryBackValue(row) {
  if (row.status === "out") return Number.isFinite(Number(row.days_left)) ? Number(row.days_left) : 999;
  return 1000 + Math.max(Number(row.rust_games) || 0, Number(row.minutes_limit_games) || 0);
}

function playoffInjuriesValue(row, key) {
  if (key === "player") return String(row.name || "").toLowerCase();
  if (key === "team") return String(row.team_abbrev || "").toLowerCase();
  if (key === "status") return row.status === "out" ? `0${String(row.injury || "").toLowerCase()}` : "1";
  if (key === "back") return playoffInjuryBackValue(row);
  const value = Number(row[key]);
  return Number.isFinite(value) ? value : -Infinity;
}

function playoffInjuriesRows(payload, scope, sort) {
  const active = playoffInjuriesSortState(sort);
  const rows = (payload?.players || []).filter((row) => scope !== "team" || row.user_team);
  return rows.map((row, index) => ({ row, index })).sort((left, right) => {
    const a = playoffInjuriesValue(left.row, active.key), b = playoffInjuriesValue(right.row, active.key);
    let comparison = typeof a === "string" ? a.localeCompare(b) : a - b;
    if (active.direction === "desc") comparison *= -1;
    return comparison || Number(right.row.overall || 0) - Number(left.row.overall || 0) || left.index - right.index;
  }).map(({ row }) => row);
}

function playoffInjuryRatingCell(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return `<span class="playoff-injury-rating player-rating-bar" style="${playerRatingBarStyle(number)}"><em>${number.toFixed(0)}</em><i aria-hidden="true"><b style="${playerRatingBarStyle(number)}"></b></i></span>`;
}

function playoffInjuryStatusCell(row) {
  if (row.status === "out") {
    const injury = row.injury ? rowLabel(row.injury) : "Injured";
    return `<span class="playoff-injury-status is-out" title="${escapeAttr(`Out: ${injury}`)}"><span class="season-injury-status" aria-hidden="true">✚</span><span>${escapeHtml(injury)}</span></span>`;
  }
  const parts = [];
  if (Number(row.rust_penalty) >= 0.1) parts.push(`rust −${Number(row.rust_penalty).toFixed(1)}`);
  if (Number(row.minutes_limit_pct) < 100) parts.push(`${Number(row.minutes_limit_pct)}% min`);
  const title = `Back from injury: in-game ratings −${Number(row.rust_penalty || 0).toFixed(1)} for about ${Number(row.rust_games || 0)} more game(s)${Number(row.minutes_limit_pct) < 100 ? `; the coach limits him to about ${Number(row.minutes_limit_pct)}% of his usual minutes next game, back to full over ${Number(row.minutes_limit_games || 0)} game(s)` : ""}.`;
  return `<span class="playoff-injury-status is-returning" title="${escapeAttr(title)}"><span class="player-rust-status" aria-hidden="true">↓</span><span>Back: ${escapeHtml(parts.join(", ") || "easing in")}</span></span>`;
}

function playoffInjuryBackCell(row) {
  if (row.status === "out") {
    const date = row.return_date ? String(row.return_date).slice(5).replace("-", "/") : "—";
    const games = Number(row.games_estimate);
    return `<span title="${escapeAttr(row.return_date ? `Expected back ${row.return_date}${Number.isFinite(games) ? `, about ${games} game${games === 1 ? "" : "s"}` : ""}` : "Return date unknown")}">${escapeHtml(date)}${Number.isFinite(games) ? ` <small>~${games}g</small>` : ""}</span>`;
  }
  const games = Math.max(Number(row.rust_games) || 0, Number(row.minutes_limit_games) || 0);
  return games ? `<span title="Rust and minutes limit gone in about ${games} game${games === 1 ? "" : "s"}">Normal in ${games}g</span>` : "—";
}

function playoffInjuriesTable(rows, sort) {
  const active = playoffInjuriesSortState(sort);
  const head = PLAYOFF_INJURIES_COLUMNS.map((column) => {
    const sorted = column.key === active.key;
    return `<th scope="col" class="playoff-stats-col-${column.key}${sorted ? " is-sorted" : ""}" aria-sort="${sorted ? (active.direction === "desc" ? "descending" : "ascending") : "none"}"><button type="button" data-playoff-injuries-sort="${column.key}" title="Sort by ${escapeAttr(column.title)}">${escapeHtml(column.label)}${sorted ? `<i class="sort-tri" aria-hidden="true">${active.direction === "desc" ? "▼" : "▲"}</i>` : ""}</button></th>`;
  }).join("");
  const body = rows.map((row, index) => {
    const id = String(row.player_id || "");
    const portrait = playerHeadshotMarkup({ headshot_url: row.headshot_url || "" }, "roster-player-headshot") || playerHeadshotMarkup({ is_prospect: true }, "roster-player-headshot");
    const logo = row.team_abbrev ? teamLogoSrc(row.team_abbrev) : "";
    const cls = (key) => `playoff-stats-col-${key}${key === active.key ? " is-sorted" : ""}`;
    const cells = {
      player: `<th scope="row" class="${cls("player")}"><button type="button" class="playoff-stats-player-link" data-dashboard-player-card="${escapeAttr(id)}" aria-label="Open ${escapeAttr(row.name || "player")} player card">${portrait}<span class="playoff-stats-rank">${index + 1}.</span><span class="player-name-text">${escapeHtml(row.name || "Unknown")}</span></button></th>`,
      team: `<td class="${cls("team")}"><span class="playoff-stats-team">${logo ? `<img src="${escapeAttr(logo)}" alt="" aria-hidden="true" loading="lazy" decoding="async">` : ""}<span>${escapeHtml(row.team_abbrev || "—")}</span></span></td>`,
      overall: `<td class="${cls("overall")}">${playoffInjuryRatingCell(row.overall)}</td>`,
      offense: `<td class="${cls("offense")}">${playoffInjuryRatingCell(row.offense)}</td>`,
      defense: `<td class="${cls("defense")}">${playoffInjuryRatingCell(row.defense)}</td>`,
      status: `<td class="${cls("status")}">${playoffInjuryStatusCell(row)}</td>`,
      back: `<td class="${cls("back")}">${playoffInjuryBackCell(row)}</td>`,
    };
    return `<tr class="${row.user_team ? "is-user-team" : ""}" data-playoff-injury-player="${escapeAttr(id)}">${PLAYOFF_INJURIES_COLUMNS.map((column) => cells[column.key]).join("")}</tr>`;
  }).join("");
  return { head, body };
}

function playoffInjuriesCard(payload) {
  const scope = state.playoffInjuriesScope === "team" ? "team" : "league";
  const sort = playoffInjuriesSortState(state.playoffInjuriesSort);
  const rows = playoffInjuriesRows(payload, scope, sort);
  const userAlive = (payload?.teams_alive || []).includes(payload?.user_team_id);
  const { head, body } = playoffInjuriesTable(rows, sort);
  const emptyText = !payload ? "Injury report unavailable."
    : scope === "team" ? (userAlive ? "Your team has no injured players." : "Your team is out of the playoffs.")
    : "No injured players on playoff teams.";
  const counts = (payload?.players || []).reduce((total, row) => ({ out: total.out + (row.status === "out" ? 1 : 0), back: total.back + (row.status === "out" ? 0 : 1) }), { out: 0, back: 0 });
  return `<div class="playoff-injuries-toolbar">
      <div class="playoff-injuries-scope" role="group" aria-label="Injury report scope">
        <button type="button" data-playoff-injuries-scope="league" aria-pressed="${scope === "league"}">Playoff teams</button>
        <button type="button" data-playoff-injuries-scope="team" aria-pressed="${scope === "team"}">Your team</button>
      </div>
      <span class="playoff-injuries-count">${counts.out} out · ${counts.back} easing back</span>
    </div>
    <div class="playoff-stats-scroll"><table class="playoff-stats-table playoff-injuries-table" aria-label="Injured players on playoff teams"><colgroup>${PLAYOFF_INJURIES_COLUMNS.map((column) => `<col style="width:${column.width}px">`).join("")}</colgroup><thead><tr>${head}</tr></thead><tbody>${body || `<tr class="playoff-stats-empty"><td colspan="${PLAYOFF_INJURIES_COLUMNS.length}">${escapeHtml(emptyText)}</td></tr>`}</tbody></table></div>`;
}

function wirePlayoffInjuriesCard(root = document) {
  root.querySelectorAll("[data-playoff-injuries]").forEach((panel) => {
    if (panel.dataset.playoffInjuriesWired) return;
    panel.dataset.playoffInjuriesWired = "true";
    wireDashboardPlayerCards(panel);
    panel.addEventListener("click", (event) => {
      const sortButton = event.target.closest("[data-playoff-injuries-sort]");
      const scopeButton = event.target.closest("[data-playoff-injuries-scope]");
      if (!sortButton && !scopeButton) return;
      if (sortButton) state.playoffInjuriesSort = nextPlayoffInjuriesSort(state.playoffInjuriesSort, sortButton.dataset.playoffInjuriesSort);
      if (scopeButton) state.playoffInjuriesScope = scopeButton.dataset.playoffInjuriesScope;
      const focusSelector = sortButton ? `[data-playoff-injuries-sort="${sortButton.dataset.playoffInjuriesSort}"]` : `[data-playoff-injuries-scope="${scopeButton.dataset.playoffInjuriesScope}"]`;
      const scroll = panel.querySelector(".playoff-stats-scroll");
      const top = scroll?.scrollTop || 0;
      panel.innerHTML = playoffInjuriesCard(state.data.playoffInjuries);
      const next = panel.querySelector(".playoff-stats-scroll");
      if (next && sortButton) next.scrollTop = top;
      wireDashboardPlayerCards(panel);
      panel.querySelector(focusSelector)?.focus();
    });
  });
}


function draftDashboardWorkspace() {
  const draft = state.data.draft || {};
  const current = draft.current_selection || {};
  const selection = current.selection || {};
  const prospect = current.prospect || {};
  const status = draft.state?.status || "in_progress";
  const locked = status === "locked_until_draft";
  const completedDraft = !state.draftPlaybackRunning && (status === "completed" || (!current.selection && (draft.draft_timeline || []).length > 0));
  const presentationKey = `${state.currentSave}:${draft.year || "draft"}`;
  if (state.draftPresentationKey !== presentationKey) {
    state.draftPresentationKey = presentationKey;
    state.draftPresentationStage = draft.presentation_stage || (locked ? "odds" : "draft");
  } else if (draft.presentation_stage === "draft" && state.draftPresentationStage === "odds") {
    state.draftPresentationStage = "draft";
  }
  if (locked && !["odds","reveal"].includes(state.draftPresentationStage)) state.draftPresentationStage = draft.presentation_stage || "odds";
  if (state.draftPresentationStage === "odds") return draftLotteryOddsWorkspace(draft);
  if (state.draftPresentationStage === "reveal") return draftLotteryRevealWorkspace(draft);
  const boardRows = draftBoardRows(draft.draft_board);
  // The prospect just taken stays on the Available view for the frame that announces him, struck through.
  const freshPick = draftFreshPick(draft);
  const filteredBoard = state.draftBoardFilter === "all" ? boardRows : boardRows.filter((row) => row.status !== "drafted" || (freshPick && Number(row.selectedPick) === freshPick));
  const visibleBoard = sortDraftBoardRows(filteredBoard, state.draftBoardSort);
  // The team that owns the current pick (from the draft order), not the board's point of view.
  const clockTeam = current.team || (draft.draft_timeline || []).find((row) => row.draft_status === "current")?.team || selection.team_id || draft.board_context_team;
  const currentPick = Number(selection.overall_pick || 0);
  const currentPickKey = `${draft.year || "draft"}:${currentPick}:${teamLabel(clockTeam)}`;
  const userOnClock = Boolean(draft.current_pick_is_user_owned);
  const availableIds = new Set(boardRows.filter((row) => row.status !== "drafted").map((row) => String(row.id)));
  if (state.draftSelectionPickKey !== currentPickKey) {
    state.draftSelectionPickKey = currentPickKey;
    state.selectedDraftProspect = "";
  }
  if (!availableIds.has(String(state.selectedDraftProspect || ""))) state.selectedDraftProspect = "";
  const selectedProspect = boardRows.find((row) => String(row.id) === String(state.selectedDraftProspect || ""));
  const nextUserPick = Number(draft.next_user_selection?.selection?.overall_pick || 0);
  const canSimToUser = Boolean(current.selection && !userOnClock && nextUserPick > currentPick);
  const boardContext = teamLabel(draft.board_context_team || clockTeam);
  return `
    <div class="draft-night-shell">
      <div class="draft-night-grid">
        ${completedDraft ? `<section class="draft-prospect-panel draft-summary-panel">
          <div class="draft-panel-head">
            <div><h4>${escapeHtml(draft.year || "")} Draft Summary</h4><p>Every selection, in order. The draft board is closed.</p></div>
            <span class="pill">${escapeHtml((draft.draft_timeline || []).length)} picks</span>
          </div>
          ${completedDraftSummary(draft.draft_timeline || [])}
        </section>
        <aside class="draft-ledger-column">
          <section class="draft-ledger-panel draft-trade-recap-panel">
            <div class="draft-panel-head"><div><h4>Draft-Night Trades</h4><p>Every trade completed during the draft.</p></div></div>
            ${completedDraftTradeRecap(draft.trade_recap || draft.trade_news || [])}
          </section>
        </aside>` : `<section class="draft-prospect-panel draft-night-board" aria-label="Draft-night prospect board">
          <header class="draft-board-stage">
            <div class="draft-board-clock">
              ${draftTeamLogo(clockTeam)}
              <div>
                <p>${current.selection ? `On the clock · Pick ${escapeHtml(selection.overall_pick)} of ${escapeHtml(draft.state?.total_picks || "")}` : "Draft complete"}</p>
                <h4>${current.selection ? escapeHtml(teamLabel(clockTeam)) : `${escapeHtml(draft.year || "")} Draft Complete`}</h4>
              </div>
            </div>
            <div class="draft-board-decision">${current.selection
              ? `<span>${userOnClock ? "Your pick" : "AI selection"}</span><strong>${userOnClock ? (selectedProspect ? escapeHtml(selectedProspect.name) : "Choose a prospect from the board") : `Next: pick #${escapeHtml(currentPick)}`}</strong>`
              : `<span>All ${escapeHtml(draft.state?.total_picks || "")} selections are in</span>`}</div>
            ${pageInfoMark(`Consensus: the median of all 30 teams' scouting. Your board: ${boardContext}'s scouts, talent only${draft.draft_board?.month_label ? ` (${draft.draft_board.month_label} update)` : ""}. ${userOnClock ? "Click a row, or press Enter on it, to choose your pick." : "Rows become selectable when your team is on the clock."}`)}
            <label class="draft-board-filter"><span>Show</span><select id="draftBoardFilter" aria-label="Prospect availability filter"><option value="available" ${state.draftBoardFilter === "available" ? "selected" : ""}>Available</option><option value="all" ${state.draftBoardFilter === "all" ? "selected" : ""}>All prospects</option></select></label>
          </header>
          ${draftPickStage(draft, freshPick)}
          ${(draft.trade_news || []).length ? `<div class="draft-news-strip"><strong>Breaking:</strong> ${escapeHtml((draft.trade_news || []).map((item) => item.headline || textValue(item)).join(" · "))}</div>` : ""}
          ${draftProspectBoard(visibleBoard, userOnClock, state.selectedDraftProspect, freshPick)}
        </section>
        <aside class="draft-ledger-column">
          <section class="draft-ledger-panel draft-order-ledger-panel">
            <div class="draft-panel-head"><div><h4>Draft Order</h4><p>${escapeHtml((draft.previous_picks || []).length)} complete · current pick centered</p></div></div>
            ${draftPickTimeline(draft.draft_timeline || [], freshPick)}
          </section>
        </aside>`}
      </div>
    </div>`;
}

// Per-pick animation, once: a pick animates the first time it becomes the newest completed selection on screen
// (a playback frame, a single simulated pick, or the user's own pick). Picks already made when the draft room is
// first shown, re-renders (sorting, selecting, reloads) and the final room after playback never animate again.
function draftFreshPick(draft = state.data.draft || {}) {
  const key = `${state.currentSave}:${draft.year || "draft"}`;
  const latest = (draft.draft_timeline || []).reduce((max, row) => row.draft_status === "selected" ? Math.max(max, Number(row.selection?.overall_pick) || 0) : max, 0);
  if (state.draftAnimatedKey !== key || latest < Number(state.draftAnimatedThrough || 0)) {
    state.draftAnimatedKey = key;
    state.draftAnimatedThrough = latest;
    return 0;
  }
  if (latest > state.draftAnimatedThrough) {
    state.draftAnimatedThrough = latest;
    return latest;
  }
  return 0;
}

function draftPickWhy(explanation) {
  return String(explanation || "").replace(/^[^:]*: /, "");
}

// The pick reveal at the top of the board: during playback, the pick being announced (with Skip); otherwise the
// most recent selection. Only the pick that is fresh in this render carries the animation class.
function draftPickStage(draft, freshPick) {
  const playing = Boolean(state.draftPlaybackRunning);
  const reveal = playing && state.draftPlaybackReveal?.type === "pick" ? state.draftPlaybackReveal : null;
  const lastRow = [...(draft.draft_timeline || [])].reverse().find((row) => row.draft_status === "selected");
  const pick = reveal
    ? {pick:reveal.overall_pick, team:reveal.team, prospect:reveal.prospect || {}, why:draftPickWhy(reveal.explanation)}
    : lastRow ? {pick:lastRow.selection?.overall_pick, team:lastRow.team, prospect:lastRow.prospect || {}, why:draftPickWhy(lastRow.explanation)} : null;
  const skip = playing ? `<button type="button" class="ui-command draft-playback-skip" data-draft-playback-skip>Skip to results</button>` : "";
  if (!pick) return playing ? `<div class="draft-pick-reveal is-playing" role="status" aria-live="polite"><span class="draft-pick-reveal-number">Draft selections underway</span><div class="draft-pick-reveal-text"><strong>Revealing picks in order</strong></div>${skip}</div>` : "";
  const fresh = Number(freshPick) > 0 && Number(pick.pick) === Number(freshPick);
  const age = Number(pick.prospect.age);
  const detail = [pick.prospect.position, Number.isFinite(age) && age > 0 ? `age ${Math.round(age)}` : ""].filter(Boolean).join(" · ");
  return `<div class="draft-pick-reveal${fresh ? " is-fresh" : ""}${playing ? " is-playing" : " is-last-pick"}"${playing ? ' role="status" aria-live="polite"' : ""} data-draft-reveal-pick="${escapeAttr(pick.pick)}">
    ${draftTeamLogo(pick.team)}
    <span class="draft-pick-reveal-number">${playing ? "Pick" : "Last pick"} #${escapeHtml(pick.pick)}</span>
    <div class="draft-pick-reveal-text"><strong>${escapeHtml(teamLabel(pick.team))} selects ${escapeHtml(pick.prospect.name || "Unknown prospect")}</strong>${detail ? `<small>${escapeHtml(detail)}</small>` : ""}${pick.why ? `<small class="draft-pick-why" title="${escapeAttr(pick.why)}">${escapeHtml(pick.why)}</small>` : ""}</div>
    ${skip}
  </div>`;
}

function draftLotteryOddsWorkspace(draft) {
  const lottery = draft.lottery || {};
  return `<div class="draft-lottery-card" style="--lottery-rows:${Math.ceil((lottery.odds || []).length / 2) || 7}">
    <header class="draft-lottery-summary"><strong>${escapeHtml(draft.year || "")} Draft Lottery</strong><span>No. 1 Odds</span></header>
    <div class="draft-odds-grid">${(lottery.odds || []).map((row) => `<article class="draft-odds-row"><span class="draft-seed">${escapeHtml(row.seed)}</span>${draftTeamLogo(row.team)}<strong>${escapeHtml(teamLabel(row.team))}</strong><em>${(Number(row.odds || 0) * (Number(row.odds || 0) <= 1 ? 100 : 1)).toFixed(1)}%</em>${row.context ? `<small>${escapeHtml(row.context)}</small>` : ""}</article>`).join("") || `<div class="empty">Lottery odds are not available for this fixed draft order.</div>`}</div>
    <footer class="draft-lottery-note">${lotteryDrawsEveryPick(lottery) ? `All ${(lottery.odds || []).length} picks drawn` : "Four picks drawn · Remaining teams follow record order."}</footer>
  </div>`;
}

// Grid placement only: pick 1 sits top-left and the last pick bottom-right.
// Reveal order (last pick first) comes from GameSimulation.lotteryRevealState.
function draftLotteryGridPicks(total) {
  return Array.from({length:Math.max(0, Number(total) || 0)},(_,i)=>i+1);
}

// From the 2027 draft the lottery is the NBA's "3-2-1" format: 16 teams, every pick drawn (lottery.format).
function lotteryDrawsEveryPick(lottery) { return lottery?.format === "3-2-1"; }

function draftLotteryRevealWorkspace(draft) {
  const lottery = draft.lottery || {};
  const count = lotteryRevealCount(draft);
  const reveal = GameSimulation.lotteryRevealState(lottery,count);
  const visible = new Map(reveal.revealed.map(row=>[Number(row.pick),row]));
  const jumping = lotteryDrawsEveryPick(lottery) ? [] : (lottery.odds || []).filter(row=>reveal.promoted.includes(row.team.id) && !reveal.revealed.some(p=>p.original_team?.id===row.team.id));
  return `<div class="draft-lottery-card draft-reveal-shell" aria-label="Draft lottery reveal" style="--lottery-rows:${Math.ceil(reveal.total / 2) || 7}">
    <header class="draft-lottery-summary"><strong>${escapeHtml(draft.year || "")} Draft Lottery</strong><span>${reveal.complete ? 'Order Complete' : `Next: #${reveal.nextPick}`}</span></header>
    <div class="draft-reveal-grid">${draftLotteryGridPicks(reveal.total).map(pick=>{
      const row = visible.get(pick);
      if (!row) return `<article class="draft-reveal-row is-unrevealed" data-lottery-pick="${pick}"><span class="draft-pick-number">${pick}</span><div class="lottery-envelope" aria-hidden="true"></div><strong>Unrevealed</strong><span>—</span></article>`;
      return `<article class="draft-reveal-row${row === reveal.revealed.at(-1) ? ' is-latest' : ''}" data-lottery-pick="${pick}" data-revealed="true"><span class="draft-pick-number">${pick}</span>${draftTeamLogo(row.original_team)}<div><strong>${escapeHtml(teamLabel(row.original_team))}</strong><small>Seed ${escapeHtml(row.starting_seed || pick)}${row.ownership_changed ? ` · Pick → ${escapeHtml(teamLabel(row.owner_team))}` : ''}</small></div><em class="${Number(row.movement)>0?'up':Number(row.movement)<0?'down':''}">${Number(row.movement)>0?`↑${row.movement}`:Number(row.movement)<0?`↓${Math.abs(row.movement)}`:'—'}</em></article>`;
    }).join('')}</div>
    <footer class="draft-lottery-note${jumping.length ? ' lottery-jump-notice' : ''}" role="status">${jumping.length ? `${jumping.map(row=>escapeHtml(teamLabel(row.team))).join(', ')} jumped into the top four` : reveal.complete ? 'Lottery complete' : `${reveal.total} → 1`}</footer>
  </div>`;
}

function lotteryRevealKey(draft = state.data.draft || {}) { return `nbaGmLotteryReveal:${state.currentSave}:${draft.year}`; }
function lotteryRevealCount(draft = state.data.draft || {}) {
  if (state.lotteryRevealKey !== lotteryRevealKey(draft)) {
    state.lotteryRevealKey = lotteryRevealKey(draft);
    try { state.lotteryRevealCount = Math.max(0,Number(localStorage.getItem(state.lotteryRevealKey) || 0)) || 0; }
    catch { state.lotteryRevealCount = 0; }
  }
  return state.lotteryRevealCount || 0;
}

function clipboardPhaseCommands() {
  const button = (id,command,label,disabled=false)=>`<button type="button" class="ui-command" id="${id}" data-phase-command="${command}"${disabled?' disabled':''}>${label}</button>`;
  if (state.home?.save?.postseason_exit_required) return button('postseasonAdvance','postseason-exit','Start The Offseason (Jun 17)');
  if (dashboardPhaseKind() === 'free_agency') return freeAgencyPhaseCommands(button);
  if (!dashboardPhaseKind() && state.home?.save?.phase === 'preseason') return preseasonPhaseCommands(button);
  // Late summer and training camp (taste deck round 3): nothing happens day to day in the offseason, so one button
  // goes straight to the next stop (the engine's next event: camp, then opening week). No Sim menu.
  if (!dashboardPhaseKind() && ['offseason', 'training_camp'].includes(state.home?.save?.phase)) {
    const dates = offseasonCalendar();
    const today = String(state.home?.save?.current_date || '');
    const next = dates.camp && today < dates.camp ? `Go To Training Camp (${shortDate(dates.camp)})` : 'Go To The Preseason';
    return button('offseasonNextStop', 'offseason-next', next);
  }
  if (dashboardPhaseKind() !== 'draft') return '';
  const draft = state.data.draft || {};
  if (state.draftPresentationStage === 'odds') return button('draftRevealLottery','lottery-reveal','Reveal Lottery');
  if (state.draftPresentationStage === 'reveal') {
    if (state.lotteryRevealRunning) return button('draftSkipReveal','lottery-skip','Skip Reveal');
    if (lotteryRevealCount(draft) < (draft.lottery?.reveal || []).length) return button('draftRevealLottery','lottery-reveal','Continue Reveal');
    return button('draftEnterNight','draft-enter','Enter Draft Night');
  }
  const current = draft.current_selection?.selection;
  if (!current) return button('draftAdvanceStage','draft-next','Advance To Next Stage');
  const picked = draftBoardRows(draft.draft_board).find(row=>row.id===state.selectedDraftProspect);
  return (draft.current_pick_is_user_owned
    ? button('draftApply','draft-apply',picked?`Draft ${escapeHtml(picked.name)}`:'Choose A Prospect',!picked)
    : button('draftSimCurrent','draft-one',`Sim Pick #${Number(current.overall_pick)}`))
    + (!draft.current_pick_is_user_owned && draft.next_user_selection ? button('draftToUser','draft-user','Sim To My Pick'):'')
    + button('draftAll','draft-all','Finish Draft');
}

async function runLotteryReveal() {
  if (state.lotteryRevealRunning) return;
  const draft = state.data.draft, key = lotteryRevealKey(draft), save = state.currentSave;
  lotteryRevealCount(draft);
  const runId = (state.lotteryRunId || 0) + 1;
  state.lotteryRunId = runId;
  state.lotteryRevealRunning = true;
  renderDashboard();
  try {
    while (state.currentSave === save && state.lotteryRunId === runId && state.lotteryRevealKey === key && state.lotteryRevealCount < (draft.lottery?.reveal || []).length) {
      await GameSimulation.wait(1100);
      if (!state.lotteryRevealRunning || state.currentSave !== save || state.lotteryRunId !== runId) break;
      state.lotteryRevealCount += 1;
      globalThis.GameSound?.play("reveal");
      try { localStorage.setItem(key,String(state.lotteryRevealCount)); } catch {}
      const panel = document.querySelector('[data-board-window="phase-draft-lottery"] .draft-lottery-card');
      if (panel) panel.outerHTML = draftLotteryRevealWorkspace(draft);
    }
  } finally {
    if (state.lotteryRunId === runId) {
      state.lotteryRevealRunning = false;
      if (state.currentSave === save && !state.simulationRunning) renderDashboard();
    }
  }
}

function finishLotteryReveal() {
  state.lotteryRunId = (state.lotteryRunId || 0) + 1;
  state.lotteryRevealRunning = false;
  state.lotteryRevealCount = (state.data.draft?.lottery?.reveal || []).length;
  try { localStorage.setItem(lotteryRevealKey(),String(state.lotteryRevealCount)); } catch {}
  renderDashboard();
}

// Two boards side by side (draft-boards plan): the league consensus (median of the 30 teams' scouting, with the
// range of team ranks) and your scouts' board (talent only, with the change since last month). "Fit for us" is the
// GM's need and roster fit, kept apart from the scouts' talent read. Now/Pot are your scouts' estimates.
// Draft-night layout follows the expanded Upcoming Prospects card (rank, origin logo + name, Now -> Pot, your board,
// scouted bar), enlarged, on the shared table style. Columns: [key, label, width, sort keys].
const DRAFT_BOARD_HEADINGS = [
  ["consensus", "Consensus", 70, ["consensus"]], ["name", "Prospect", 196, ["name"]], ["position", "Pos", 46, ["position"]],
  ["age", "Age", 38, ["age"]], ["height", "Ht", 42, ["height"]], ["nowpot", "Now → Pot", 82, ["now", "potential"]],
  ["rank", "Your board", 72, ["rank"]], ["type", "Scouts' read", 150, ["type"]], ["scouted", "Scouted", 108, ["scouted"]],
  ["fit", "Fit for us", 56, ["fit"]], ["injury", "Injury", 80, ["injury"]], ["status", "Status", 86, ["status"]],
];
const DRAFT_BOARD_TIPS = {
  consensus: "League consensus: the median of all 30 teams' scouting reports. The small range is where most teams (the middle half) rank him.",
  name: "Prospect and where he plays now. Click a name for the full scouting report.",
  injury: "Injury history, any current injury, and projected injury risk from his medical file.",
  status: "Available, your selection, or the pick that took him.",
  rank: "Your scouts' board: talent only (current level, upside, age, risk), no team fit. The arrow is the change since last month's update.",
  now: "Your scouts' estimate of his current level on the overall scale.",
  potential: "Your scouts' estimate of his realistic peak. Not his hidden true rating.",
  type: "Your scouts' read: raw with upside, ready now, or some of both.",
  scouted: "How much of him your scouts have seen. More coverage means tighter estimates.",
  fit: "Fit for us: your positional need and roster fit (the GM's view). Your scouts' board ignores it.",
};

function draftRankMove(change) {
  const value = Number(change);
  if (change == null || !Number.isFinite(value) || value === 0) return "";
  return `<span class="draft-rank-move ${value > 0 ? "is-up" : "is-down"}" title="${value > 0 ? "Up" : "Down"} ${Math.abs(value)} since last month">${value > 0 ? "▲" : "▼"}${Math.abs(value)}</span>`;
}

function draftBoardSortHeader(key, label) {
  const sort = state.draftBoardSort || {};
  const active = sort.key === key;
  const direction = active ? (sort.direction === "desc" ? "descending" : "ascending") : "";
  return `<button type="button" class="draft-sort-button${active ? " is-active" : ""}" data-draft-sort="${escapeAttr(key)}" aria-label="Sort by ${escapeAttr(label)}${direction ? `, ${direction}` : ""}"${DRAFT_BOARD_TIPS[key] ? ` title="${escapeAttr(DRAFT_BOARD_TIPS[key])}"` : ""}>${escapeHtml(label)}${draftSortMark(key)}</button>`;
}

function draftProspectBoard(rows, selectable = false, selectedId = "", freshPick = 0) {
  const sort = state.draftBoardSort || {};
  const sortedColumn = DRAFT_BOARD_HEADINGS.find(([, , , keys]) => keys.includes(sort.key))?.[0] || "";
  const sortedClass = (key) => (sortedColumn === key ? " is-sorted" : "");
  const head = DRAFT_BOARD_HEADINGS.map(([key, label, , keys]) => {
    const ariaSort = sortedColumn === key ? (sort.direction === "desc" ? "descending" : "ascending") : "none";
    const content = key === "nowpot"
      ? `<span class="draft-nowpot-sorts">${draftBoardSortHeader("now", "Now")}<i aria-hidden="true">→</i>${draftBoardSortHeader("potential", "Pot")}</span>`
      : draftBoardSortHeader(keys[0], label);
    return `<th scope="col" class="draft-col-${escapeAttr(key)}${sortedClass(key)}" aria-sort="${ariaSort}">${content}</th>`;
  }).join("");
  const body = rows.map((row) => {
    const available = row.status !== "drafted";
    const selected = available && String(row.id) === String(selectedId || "");
    const fresh = !available && Number(freshPick) > 0 && Number(row.selectedPick) === Number(freshPick);
    const spread = row.draftRangeLow != null && row.draftRangeHigh != null ? `<small class="draft-rank-spread" title="Most teams (the middle half) rank him #${escapeAttr(row.draftRangeLow)} to #${escapeAttr(row.draftRangeHigh)}; every team: #${escapeAttr(row.consensusBest ?? row.draftRangeLow)} to #${escapeAttr(row.consensusWorst ?? row.draftRangeHigh)}">${row.draftRangeLow === row.draftRangeHigh ? `#${escapeHtml(row.draftRangeLow)}` : `${escapeHtml(row.draftRangeLow)}–${escapeHtml(row.draftRangeHigh)}`}</small>` : "";
    const consensus = Number(row.consensusRank);
    const scouted = Number(row.scoutedPct);
    const now = Number(row.now), potential = Number(row.potential), fit = Number(row.fit);
    const cells = {
      consensus: `<span class="draft-board-rank">${Number.isFinite(consensus) ? String(consensus).padStart(2, "0") : "—"}</span>${spread}`,
      name: `<span class="draft-board-name">${prospectFaceMarkup(row)}${prospectOriginMarkup(row.sourceTeam)}<button type="button" class="draft-prospect-name" data-draft-prospect-card="${escapeAttr(row.id)}" title="${escapeAttr(`Open scouting report for ${row.name || "this prospect"}${row.scoutsDiffer ? `. Your scouts are ${row.scoutsDiffer} than the league.` : ""}`)}">${escapeHtml(row.name || "Unknown")}</button></span>`,
      position: escapeHtml(row.position || "—"), age: escapeHtml(row.age ?? "—"), height: escapeHtml(row.height || "—"),
      nowpot: `<span class="draft-board-nowpot" title="Your scouts' estimates: current level ${Number.isFinite(now) ? now.toFixed(1) : "unknown"}, realistic peak ${Number.isFinite(potential) ? potential.toFixed(1) : "unknown"}"><strong>${Number.isFinite(now) ? now.toFixed(0) : "—"}</strong><i aria-hidden="true">→</i><b>${Number.isFinite(potential) ? potential.toFixed(0) : "—"}</b></span>`,
      rank: `<span class="draft-board-yours"><strong>#${escapeHtml(row.rank ?? "—")}</strong>${draftRankMove(row.rankChange)}</span>`,
      type: `<span class="draft-scout-read draft-scout-read-${escapeAttr(row.developmentKey || "balanced")}" title="${escapeAttr(row.developmentTimeline || row.developmentLabel || "")}">${escapeHtml(row.developmentLabel || "—")}</span>`,
      scouted: Number.isFinite(scouted) ? `<span class="season-scouted draft-board-scouted" aria-label="Scouted ${scouted.toFixed(0)} percent"><i><b style="${performanceBarStyle(scouted)}"></b></i><strong>${scouted.toFixed(0)}%</strong></span>` : "—",
      fit: Number.isFinite(fit) ? `<span title="${escapeAttr(DRAFT_BOARD_TIPS.fit)}">${fit.toFixed(0)}</span>` : "—",
      injury: prospectInjuryMarkup(row.injuryReport) || `<span class="muted" title="No medical file">—</span>`,
      status: row.status === "drafted" ? `<span class="drafted-badge${fresh ? " is-fresh" : ""}">#${escapeHtml(row.selectedPick)} ${escapeHtml(teamLabel(row.selectedTeam))}</span>` : selected ? `<span class="available-badge selected-badge">Selected</span>` : `<span class="available-badge">Available</span>`,
    };
    const rowLabel = selectable && available ? ` aria-label="${escapeAttr(`${row.name || "Prospect"}, consensus ${Number.isFinite(consensus) ? `#${consensus}` : "unranked"}${selected ? ", selected" : ""}. Press Enter to choose.`)}"` : "";
    return `<tr class="${row.status === "drafted" ? "is-drafted" : ""}${selected ? " is-selected" : ""}${fresh ? " is-fresh" : ""}${selectable && available ? " is-selectable" : ""}" ${selectable && available ? `data-draft-prospect="${escapeAttr(row.id)}" tabindex="0"` : ""}${rowLabel}>${DRAFT_BOARD_HEADINGS.map(([key]) => `<td class="draft-col-${escapeAttr(key)}${key === "injury" ? " draft-prospect-injury" : ""}${sortedClass(key)}">${cells[key]}</td>`).join("")}</tr>`;
  }).join("");
  return `<div class="draft-prospect-scroll" data-draft-board-scroll><table class="draft-prospect-table draft-two-boards draft-board-table" aria-label="Prospect board"><colgroup>${DRAFT_BOARD_HEADINGS.map(([key, , width]) => `<col class="draft-col-${escapeAttr(key)}" style="width:${width}px">`).join("")}</colgroup><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${DRAFT_BOARD_HEADINGS.length}" class="empty">No prospects match this view.</td></tr>`}</tbody></table></div>`;
}

function draftPickTimeline(rows, freshPick = 0) {
  return `<div class="draft-ledger-scroll" data-draft-ledger>${rows.map((row) => {
    const status = row.draft_status || "upcoming";
    const completed = status === "selected";
    const current = status === "current";
    const revealing = completed && Number(freshPick) > 0 && Number(freshPick) === Number(row.selection?.overall_pick);
    return `<div class="draft-ledger-row ${current ? "is-current" : completed ? "is-complete" : "is-upcoming"}${revealing ? " is-revealing" : ""}" data-draft-pick="${escapeAttr(row.selection?.overall_pick || "")}" ${current ? "data-current-draft-pick" : ""}${completed && row.explanation ? ` title="${escapeAttr(row.explanation)}"` : ""}><span class="draft-pick-number">${escapeHtml(row.selection?.overall_pick || "—")}</span>${draftTeamLogo(row.team)}<div><strong>${completed ? escapeHtml(row.prospect?.name || "Unknown prospect") : escapeHtml(teamLabel(row.team))}</strong><small>${completed ? `${escapeHtml(teamLabel(row.team))} · ${escapeHtml(row.prospect?.position || "")}` : current ? "On the clock" : "Upcoming pick"}</small></div>${current ? `<em>NOW</em>` : ""}</div>`;
  }).join("") || `<div class="empty">No draft order is available.</div>`}</div>`;
}

function completedDraftSummary(rows) {
  return `<div class="draft-summary-scroll"><table class="draft-summary-table"><thead><tr><th>Pick</th><th>Team</th><th>Prospect</th><th>Pos</th><th>Age</th><th>Height</th><th>Why</th></tr></thead><tbody>${rows.map((row) => {
    const prospect = row.prospect || {};
    const why = String(row.explanation || "").replace(/^[^:]*: /, "");
    return `<tr><td><strong>#${escapeHtml(row.selection?.overall_pick || "—")}</strong></td><td><span class="draft-summary-team">${draftTeamLogo(row.team)}<span>${escapeHtml(teamLabel(row.team))}</span></span></td><td><strong>${escapeHtml(prospect.name || "Unknown prospect")}</strong></td><td>${escapeHtml(prospect.position || "—")}</td><td>${escapeHtml(prospect.age ?? "—")}</td><td>${escapeHtml(heightFromRow(prospect) || "—")}</td><td class="draft-summary-why" title="${escapeAttr(row.explanation || "")}">${escapeHtml(why || "—")}</td></tr>`;
  }).join("") || `<tr><td colspan="7" class="empty">No selections were recorded.</td></tr>`}</tbody></table></div>`;
}

function completedDraftTradeRecap(rows) {
  return `<div class="draft-trade-recap-list">${rows.map((row, index) => `<article class="draft-trade-recap-item"><span>${row.overall_pick ? `Pick #${escapeHtml(row.overall_pick)}` : `Trade ${index + 1}`}</span><strong>${escapeHtml(row.headline || textValue(row))}</strong>${row.date ? `<small>${escapeHtml(formatWrittenDate(row.date) || row.date)}</small>` : ""}</article>`).join("") || `<div class="draft-trade-recap-empty"><strong>No draft-night trades</strong><p>All selections were made without a trade.</p></div>`}</div>`;
}

function draftTeamLogo(team) {
  const abbrev = teamLabel(team);
  const logo = teamLogoSrc(abbrev);
  return logo ? `<span class="draft-team-logo"><img src="${escapeAttr(logo)}" alt="${escapeAttr(abbrev)} logo" /></span>` : `<span class="draft-team-logo draft-team-logo-fallback">${escapeHtml(abbrev)}</span>`;
}

// Free-agency room: the market table, the offer builder and the signing wire open together once per phase entry.
// Every number is the engine's: market asks and rival bids from the AI market, the salary your offer must reach and the
// retirement limit from the signing rule the Sign button runs (manual_save_pool_signing), and the cap check from the
// rule that blocks a signing (signing_cap_check). Selecting, sorting and building an offer update the windows in place.
const FREE_AGENCY_POSITIONS = ["PG", "SG", "SF", "PF", "C"];
const FREE_AGENCY_SIGNING_KINDS = new Set(["free_agent_signing", "free_agency_signing", "free_agency"]);

function freeAgencyRoomState(room = state.data.freeagency || {}) {
  const phase = String(room.phase || "");
  const status = String(room.state?.status || "");
  const exclusive = phase === "re_signing";
  const completed = phase === "free_agency" && status === "completed";
  return { phase, exclusive, completed, open: exclusive || (phase === "free_agency" && !completed) };
}

function ensureFreeAgencySelection(room = state.data.freeagency || {}) {
  const candidates = room.candidates || [];
  state.freeAgentCompareIds = state.freeAgentCompareIds.filter((id) => candidates.some((candidate) => candidate.id === id)).slice(0, 3);
  if (!candidates.some((candidate) => String(candidate.id) === String(state.selectedFreeAgent || ""))) {
    state.selectedFreeAgent = freeAgencyMarketRows(room)[0]?.id || sortFreeAgencyCandidates(candidates)[0]?.id || null;
  }
}

function freeAgencyDashboardWorkspace() {
  const room = state.data.freeagency || {};
  ensureFreeAgencySelection(room);
  return `<div class="fa-room" data-free-agency-room>
    ${phaseFreeAgencyMarketCard(room)}
    ${freeAgencySigningWirePanel(room)}
    ${room.offseason_checklist ? offseasonChecklistPanel(room) : ""}
  </div>`;
}

// Preseason (taste deck round 2: "once the roster is set there should be one clear button"): while decisions are
// waiting, one button opens Set The Roster; once none are, one button starts the season. No Sim menu here.
function preseasonPhaseCommands(button) {
  const list = state.data.setRoster;
  if (!list) return "";
  const waiting = (list.items || []).filter((item) => item.status === "pending").length;
  if (waiting) return button("presetSetRoster", "preseason-roster", `Finish Set The Roster (${waiting} left)`);
  const opening = list.calendar?.opening_night;
  return button("presetStartSeason", "preseason-start", `Start The Season${opening ? ` (${shortDate(opening)})` : ""}`);
}

function freeAgencyPhaseCommands(button) {
  if (!state.data.freeagency) return "";
  const { exclusive, completed } = freeAgencyRoomState();
  // FA-REAL slice 2: stop 1 (decide who to keep) runs to the draft, then on to the market June 30.
  if (exclusive) {
    const dates = offseasonCalendar();
    const beforeDraft = dates.draft_round_one && String(state.home?.save?.current_date || "") < dates.draft_round_one;
    return beforeDraft
      ? button("reSignToDraft", "resign-day", `Go To Draft Night (${shortDate(dates.draft_round_one)})`)
      : button("reSignOpenMarket", "resign-open", `Open Free Agency (${shortDate(dates.market_opens)})`);
  }
  if (completed) return button("faAdvanceStage", "fa-next", "Continue To Late Summer");
  return button("faAdvanceDay", "fa-day", "Next Market Day") + button("faAdvanceEnd", "fa-end", "Finish First Wave");
}

// ---------------------------------------------------------------------------------------------------------------------
// FA-REAL slice 2: the four offseason stops. Stop 1 (decide who to keep) and stop 3 (signing day) live in the
// free-agency room's checklist window; stop 2 is the market; stop 4 (set the roster) is a preseason window.

function offseasonCalendar() {
  return state.data.freeagency?.offseason_checklist?.calendar || state.data.setRoster?.calendar || {};
}

function shortDate(value) {
  if (!value) return "";
  const [, month, day] = String(value).split("-").map(Number);
  return `${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][month - 1] || ""} ${day}`;
}

const OFFSEASON_STOPS = [
  ["decide_who_to_keep", "1", "Decide who to keep"],
  ["make_offers", "2", "Make offers"],
  ["finalize", "3", "Signing day"],
  ["set_the_roster", "4", "Set the roster"],
];

// The four stops, one short date each (playtest 2026-11-22: less text). The finer dates and the rules for the current
// stop sit in its tooltip; a badge on the current stop counts the decisions waiting.
function offseasonStopTimeline(stop, dates, waiting = 0, note = "") {
  const range = (from, to) => {
    const a = shortDate(from), b = shortDate(to);
    if (!a || !b) return a || b;
    return a.split(" ")[0] === b.split(" ")[0] ? `${a}–${b.split(" ")[1]}` : `${a} – ${b}`;
  };
  const when = {
    decide_who_to_keep: range(dates.offseason_opens, dates.decisions_deadline),
    make_offers: dates.market_opens ? `From ${shortDate(dates.market_opens)}` : "",
    finalize: dates.market_wave_ends ? `After ${shortDate(dates.market_wave_ends)}` : "",
    set_the_roster: dates.roster_deadline ? `By ${shortDate(dates.roster_deadline)}` : "",
  };
  const tips = {
    decide_who_to_keep: dates.draft_round_one ? `Draft ${range(dates.draft_round_one, dates.draft_round_two)}.` : "",
    make_offers: dates.league_year ? `League year opens ${shortDate(dates.league_year)}.` : "",
    finalize: "", set_the_roster: "Opening roster: 15 players.",
  };
  return `<ol class="offseason-stops" aria-label="The four offseason stops">${OFFSEASON_STOPS.map(([key, number, label]) => {
    const current = key === stop;
    const tip = [tips[key], current ? note : ""].filter(Boolean).join(" ");
    return `
    <li class="${current ? "is-current" : ""}"${current ? ' aria-current="step"' : ""}${tip ? ` title="${escapeAttr(tip)}"` : ""}><b>${number}</b><span>${escapeHtml(label)}${current && waiting ? ` <em class="offseason-waiting" title="${waiting} decision${waiting === 1 ? "" : "s"} waiting">${waiting}</em>` : ""}</span><small>${escapeHtml(when[key] || "")}</small></li>`;
  }).join("")}</ol>`;
}

const OFFSEASON_ITEM_LABELS = {
  team_option: "Team option",
  rookie_option: "Rookie-scale option",
  player_option_result: "Player option",
  qualifying_offer: "Qualifying offer",
  own_free_agent: "Your free agent",
  roster: "Opening roster",
  rookie_extension: "Rookie-scale extension",
  two_way_qualifying_offer: "Two-way qualifying offer",
  two_way_places: "Two-way places",
};

// Status as a coloured icon and plain text, never a coloured pill (taste deck 2026-11-23).
const STATUS_MARK_TONES = {
  pending: ["pending", "◷"], exercised: ["good", "✓"], kept: ["good", "✓"], accepted: ["good", "✓"], signed: ["good", "✓"], done: ["good", "✓"],
  tendered: ["info", "➜"], restricted: ["info", "◆"], open: ["info", "○"], free_agent: ["muted", "○"],
  declined: ["bad", "✕"], not_tendered: ["bad", "✕"], withdrawn: ["bad", "✕"], lapsed: ["bad", "✕"],
};
function statusMarkMarkup(status, words, title = "") {
  const [tone, icon] = STATUS_MARK_TONES[status] || ["muted", "•"];
  return `<span class="status-mark is-${tone}"${title ? ` title="${escapeAttr(title)}"` : ""}><i aria-hidden="true">${icon}</i>${escapeHtml(words)}</span>`;
}

function offseasonItemStatus(item) {
  const words = {
    pending: "Your decision", exercised: "Kept", declined: "Declined", tendered: "Offer sent",
    not_tendered: "No offer", withdrawn: "Withdrawn", accepted: "He signed it", signed: "Re-signed",
    free_agent: "Free agent", restricted: "Restricted", open: "Open", done: "Done",
  };
  return words[item.status] || rowLabel(item.status || "");
}

function offseasonItemMoney(item) {
  if (item.kind === "qualifying_offer") {
    return `${money(item.amount_millions)}${item.max_qo_millions ? `<small>max ${money(item.max_qo_millions)}</small>` : ""}`;
  }
  if (item.kind === "own_free_agent") return item.hold_millions != null ? `${money(item.hold_millions)}<small>cap hold</small>` : "—";
  if (item.salary_millions != null) return money(item.salary_millions);
  if (item.kind === "roster" || item.kind === "two_way_places") return `${item.count} / ${item.target}`;
  if (item.kind === "two_way_qualifying_offer") return item.amount_millions != null ? money(item.amount_millions) : "—";
  return "—";
}

function offseasonItemActions(item, editable) {
  if (!editable) return "";
  const pid = escapeAttr(item.player_id || "");
  if (["team_option", "rookie_option"].includes(item.kind) && item.status === "pending") {
    return `<button type="button" class="ui-command" data-offseason-option="exercise" data-player-id="${pid}">Keep him</button>
      <button type="button" class="ui-command" data-offseason-option="decline" data-player-id="${pid}">Decline</button>`;
  }
  if (item.kind === "qualifying_offer") {
    if (["pending", "not_tendered"].includes(item.status) && String(state.home?.save?.current_date || "") <= String(item.deadline || "")) {
      return `<button type="button" class="ui-command" data-offseason-qo="tender" data-player-id="${pid}">Send offer</button>
        ${item.max_qo_millions ? `<button type="button" class="ui-command" data-offseason-qo="maximum" data-player-id="${pid}" title="Also offer five years at his maximum salary: he may take either">Max offer</button>` : ""}
        ${item.status === "pending" ? `<button type="button" class="ui-command" data-offseason-qo="none" data-player-id="${pid}">No offer</button>` : ""}`;
    }
    if (item.status === "tendered") return `<button type="button" class="ui-command" data-offseason-qo="withdraw" data-player-id="${pid}">Withdraw</button>`;
    return "";
  }
  if (item.kind === "own_free_agent") {
    const hold = (state.data.freeagency?.cap_ledger?.current?.holds || []).find((row) => String(row.player_id) === String(item.player_id));
    return `${typeof signingsOpen !== "function" || signingsOpen() ? `<button type="button" class="ui-command" data-offseason-negotiate="${pid}">Negotiate</button>` : ""}
      ${hold?.renounce ? `<button type="button" class="ui-command" data-fa-renounce="${pid}" title="${escapeAttr(hold.renounce.loses)}">Renounce</button>` : ""}`;
  }
  if (item.kind === "rookie_extension") return `<button type="button" class="ui-command" data-offseason-extend="${pid}">Extend</button>`;
  if (item.kind === "roster" || item.kind === "two_way_places") return `<button type="button" class="ui-command" data-offseason-cutdown>${item.kind === "roster" && item.status === "pending" ? "Cut down" : "Roster view"}</button>`;
  if (item.kind === "two_way_qualifying_offer") {
    if (["pending", "not_tendered", "tendered"].includes(item.status) && String(state.home?.save?.current_date || "") <= String(item.deadline || "")) {
      return `${item.status !== "tendered" ? `<button type="button" class="ui-command" data-offseason-twqo="tender" data-player-id="${pid}">Send offer</button>` : ""}
        ${item.status !== "not_tendered" ? `<button type="button" class="ui-command" data-offseason-twqo="none" data-player-id="${pid}">No offer</button>` : ""}`;
    }
    return "";
  }
  return "";
}

// CONTRACT-TERMS part 3: the Option Decisions card. Player options are the player's call (with his reason: the money
// available, his role, age or an injury); your team options wait for your Keep or Decline. Notable decisions around
// the league are listed below yours. Every row is a record the engine wrote (offseason_decisions.option_decisions_view).
const OPTION_ITEM_KINDS = new Set(["team_option", "rookie_option", "player_option_result"]);

function optionDecisionWords(row) {
  if (row.status === "pending") return "Your decision";
  if (row.decided_by === "player") return row.status === "exercised" ? "Opted in" : "Opted out";
  if (row.decided_by === "default") return "Lapsed";
  return row.status === "exercised" ? "Kept" : "Declined";
}

function optionDecisionWho(row) {
  if (row.decided_by === "player") return "The player";
  if (row.decided_by === "user" || row.status === "pending") return "You";
  if (row.decided_by === "default") return "Deadline passed";
  return "The team";
}

// Your options and your deadlines share one column set, so the two tables line up (playtest 2026-11-22).
const OFFSEASON_COLUMNS = `<colgroup><col style="width:230px"><col style="width:84px"><col style="width:190px"><col style="width:90px"><col style="width:64px"><col style="width:110px"><col></colgroup>
      <thead><tr><th scope="col">Player</th><th scope="col">OVR</th><th scope="col">Decision</th><th scope="col">Money</th><th scope="col">Due</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>`;

function optionDecisionsMarkup(view, editable) {
  const yours = view?.yours || [];
  const league = view?.league || [];
  if (!yours.length && !league.length) return "";
  const chipTone = (row) => row.status === "pending" ? "pending" : row.status === "exercised" ? "exercised" : "declined";
  const actions = (row) => editable && row.status === "pending" && ["team_option", "rookie_option"].includes(row.kind)
    ? `<button type="button" class="ui-command" data-offseason-option="exercise" data-player-id="${escapeAttr(row.player_id || "")}">Keep him</button>
       <button type="button" class="ui-command" data-offseason-option="decline" data-player-id="${escapeAttr(row.player_id || "")}">Decline</button>` : "";
  // The option's terms drop down from a Details toggle (game content, not a rule; taste deck 2026-11-23).
  const option = (row) => {
    const name = escapeHtml(row.kind_words.replace(/^./, (c) => c.toUpperCase()));
    const season = shortSeasonLabel(view.season || "");
    const terms = [`One more season (${season}) at ${money(row.salary_millions)}.`, row.reason || ""].filter(Boolean).join(" ");
    return `<details class="option-terms"><summary>${name}</summary><p>${escapeHtml(terms)}</p></details>`;
  };
  // Why the decision went this way (or what happens by default) reads on hover instead of a paragraph per row.
  const why = (row) => [row.reason, row.status === "pending" ? `Declined if you do nothing by ${shortDate(row.deadline)}.` : ""].filter(Boolean).join(" ");
  const chip = (row) => statusMarkMarkup(row.decided_by === "default" ? "lapsed" : row.status, optionDecisionWords(row), why(row));
  const yourRows = yours.map((row) => `<tr class="${row.status === "pending" ? "is-pending" : ""}">
      <th scope="row" class="offseason-player">${offseasonPlayerCell(row)}</th>
      <td>${row.overall != null ? compactRatingBar(row.overall) : "—"}</td>
      <td>${option(row)}</td>
      <td class="offseason-money">${row.salary_millions != null ? escapeHtml(contractLabel(row.salary_millions, 1)) : "—"}</td>
      <td class="offseason-due">${row.status === "pending" ? escapeHtml(shortDate(row.deadline)) : "—"}</td>
      <td class="offseason-status">${chip(row)}</td>
      <td class="offseason-actions">${actions(row)}</td>
    </tr>`).join("");
  const leagueRows = league.map((row) => `<tr>
      <th scope="row" class="offseason-player">${offseasonPlayerCell(row)}</th>
      <td>${teamLogoSrc(row.team_abbrev) ? `<span class="offseason-team"><img src="${escapeAttr(teamLogoSrc(row.team_abbrev))}" alt="" aria-hidden="true">${escapeHtml(row.team_abbrev || "")}</span>` : escapeHtml(row.team_abbrev || "")}</td>
      <td>${row.overall != null ? compactRatingBar(row.overall) : "—"}</td>
      <td>${option(row)}</td>
      <td class="offseason-money">${row.salary_millions != null ? escapeHtml(contractLabel(row.salary_millions, 1)) : "—"}</td>
      <td class="offseason-status">${chip(row)}</td>
    </tr>`).join("");
  return `<section class="option-decisions" data-option-decisions aria-label="Option decisions">
    <h4>Options · ${escapeHtml(shortSeasonLabel(view.season || ""))}</h4>
    ${yours.length ? `<table class="offseason-table option-decisions-table" aria-label="Your team's option decisions">
      ${OFFSEASON_COLUMNS}
      <tbody>${yourRows}</tbody></table>` : `<p class="offseason-empty">No options on your team this time.</p>`}
    ${league.length ? `<h4>Around the league</h4><table class="offseason-table option-decisions-table" aria-label="Notable option decisions around the league">
      <colgroup><col style="width:230px"><col style="width:84px"><col style="width:84px"><col style="width:160px"><col style="width:84px"><col style="width:110px"></colgroup>
      <thead><tr><th scope="col">Player</th><th scope="col">Team</th><th scope="col">OVR</th><th scope="col">Option</th><th scope="col">Salary</th><th scope="col">Decision</th></tr></thead>
      <tbody>${leagueRows}</tbody></table>` : ""}
  </section>`;
}

// Player cell for the offseason tables: headshot and name (opens his card).
function offseasonPlayerCell(row) {
  if (!row.player_id) return escapeHtml(row.name || "");
  const face = playerHeadshotMarkup(row, "roster-player-headshot") || playerHeadshotMarkup({is_prospect: true}, "roster-player-headshot");
  return `<span class="offseason-player-cell">${face}<button type="button" class="fa-player-name" data-fa-player-card="${escapeAttr(row.player_id)}">${escapeHtml(row.name || "")}</button></span>`;
}

function offseasonChecklistTable(items, editable) {
  if (!items.length) return "";
  const bird = (item) => item.bird_level ? ` (${({full: "Full Bird", early: "Early Bird", non: "Non-Bird"}[item.bird_level] || "")})` : "";
  const detail = (item) => [item.text, item.basis ? `Amount: ${item.basis}.` : "", item.status === "pending" ? item.default : ""].filter(Boolean).join(" ");
  const rows = items.map((item) => {
    const label = OFFSEASON_ITEM_LABELS[item.kind] || rowLabel(item.kind);
    const tip = detail(item);
    return `<tr class="${item.status === "pending" ? "is-pending" : ""}"${tip ? ` title="${escapeAttr(tip)}"` : ""}>
      <th scope="row" class="offseason-player">${item.player_id ? offseasonPlayerCell(item) : escapeHtml(label)}</th>
      <td>${item.overall != null ? compactRatingBar(item.overall) : ""}</td>
      <td>${item.player_id ? escapeHtml(label + bird(item)) : ""}</td>
      <td class="offseason-money">${offseasonItemMoney(item)}</td>
      <td class="offseason-due">${escapeHtml(shortDate(item.deadline))}</td>
      <td class="offseason-status">${statusMarkMarkup(item.status || "", offseasonItemStatus(item))}</td>
      <td class="offseason-actions">${offseasonItemActions(item, editable)}</td>
    </tr>`;
  }).join("");
  return `<section class="offseason-deadlines"><h4>Deadlines</h4><table class="offseason-table" aria-label="Offseason decisions">
    ${OFFSEASON_COLUMNS}
    <tbody>${rows}</tbody></table></section>`;
}

// Stop 3: who signed, who left, and what is still open after the first wave.
function signingDayRecap(room) {
  const userId = room.team?.id;
  const mine = (room.league_moves || []).filter((move) => (move.team_ids || []).includes(userId)
    && FREE_AGENCY_SIGNING_KINDS.has(move.kind));
  const departed = (room.offseason_checklist?.departed || []).map((row) => ({headline: `${row.name} signed with ${row.team_abbrev}${row.departure_text ? `, ${row.departure_text}` : ""}.`}));
  const line = (move) => `<li>${escapeHtml(move.headline || move.player_name || "")}${move.aav_millions ? ` <small>${money(move.aav_millions)}${move.years ? ` × ${move.years}` : ""}</small>` : ""}</li>`;
  return `<div class="offseason-recap">
    <section><h4>Your signings</h4>${mine.length ? `<ul>${mine.slice(0, 8).map(line).join("")}</ul>` : "<p>None yet.</p>"}</section>
    <section><h4>Your free agents who left</h4>${departed.length ? `<ul>${departed.slice(0, 8).map(line).join("")}</ul>` : "<p>None.</p>"}</section>
    <section><h4>Still open</h4>${offerSheetStillOpen(room)}</section>
  </div>`;
}

// FA-REAL slice 3: offer sheets. A rival's sheet for one of your restricted free agents waits for your Match or Pass
// (the day does not end until you decide). Every number is the engine's (offer_sheets.sheet_view).
function offerSheetStillOpen(room) {
  const sheets = room.offer_sheets || {};
  const waiting = sheets.for_you || [];
  const yours = (sheets.yours || []).filter((row) => row.status === "pending");
  const decided = (sheets.league || []).filter((row) => row.status !== "pending");
  const line = (row) => `<li>${escapeHtml(row.name || "")} <small>${escapeHtml(row.bidder_abbrev)} sheet · ${money(row.total_millions)} over ${row.years.length} years · ${escapeHtml(offerSheetStatusWords(row))}</small></li>`;
  const parts = [];
  if (waiting.length) parts.push(`<p><b>Your decision:</b> ${waiting.map((row) => `${escapeHtml(row.name)} (${escapeHtml(row.bidder_abbrev)} sheet, decide by ${escapeHtml(shortDate(row.match_deadline))})`).join("; ")}.</p>`);
  if (yours.length) parts.push(`<p><b>Your sheets:</b> ${yours.map((row) => `${escapeHtml(row.name)} (${escapeHtml(row.rights_abbrev)} decides by ${escapeHtml(shortDate(row.match_deadline))}; your ${escapeHtml(row.paid_with || "payment")} stays reserved)`).join("; ")}.</p>`);
  if (decided.length) parts.push(`<ul>${decided.slice(0, 6).map(line).join("")}</ul>`);
  if (!parts.length) parts.push("<p>No offer sheets this summer yet. Other teams may still sign your restricted free agents to one; you then get a day to match. A restricted free agent can also sign his qualifying offer or wait (it expires October 1).</p>");
  return parts.join("");
}

function offerSheetStatusWords(row) {
  if (row.status === "matched") return `${row.rights_abbrev} matched`;
  if (row.status === "passed") return `${row.rights_abbrev} passed: he joins ${row.bidder_abbrev}`;
  return `${row.rights_abbrev} decides by ${shortDate(row.match_deadline)}`;
}

function offerSheetDecisionMarkup(room = state.data.freeagency || {}) {
  const waiting = room.offer_sheets?.for_you || [];
  if (!waiting.length) return "";
  const editable = !state.hydrating;
  return waiting.map((sheet) => {
    const due = Number(sheet.days_left || 0);
    const countdown = due <= 0 ? "Decide today" : `${due} day${due === 1 ? "" : "s"} left`;
    const cell = (value) => (value == null ? `<td class="fa-muted">—</td>` : `<td class="${Number(value) < 0 ? "is-negative" : ""}">${signedMoney(value)}</td>`);
    const effect = (sheet.years || []).map((year, index) => {
      const row = (sheet.cap_effect || [])[index] || {};
      return `<tr>
        <th scope="row">${escapeHtml(shortSeasonLabel(year.season))}</th>
        <td><strong>${money(year.salary_millions)}</strong></td>
        <td>${row.payroll_millions == null ? "—" : money(row.payroll_millions)}</td>
        <td>${row.after_millions == null ? "—" : money(row.after_millions)}</td>
        ${cell(row.cap_room_after_millions)}${cell(row.tax_room_after_millions)}${cell(row.first_apron_room_after_millions)}
      </tr>`;
    }).join("");
    const hardCap = sheet.hard_cap ? `You are hard-capped at ${escapeHtml(sheet.hard_cap.words || "an apron")} (${money(sheet.hard_cap.amount_millions)}) this season.` : "No hard cap this season.";
    return `<section class="offer-sheet-decision" data-offer-sheet="${escapeAttr(sheet.id)}" aria-label="Offer sheet for ${escapeAttr(sheet.name)}: match or pass">
      <header>
        <div><p>Offer sheet · ${escapeHtml(sheet.bidder_abbrev)} · signed ${escapeHtml(shortDate(sheet.signed_date))}</p>
          <h4><button type="button" class="fa-player-name" data-fa-player-card="${escapeAttr(sheet.player_id)}">${escapeHtml(sheet.name)}</button></h4>
          <span>${money(sheet.total_millions)} over ${sheet.years.length} years${sheet.backloaded ? " · back-loaded (year-3 jump)" : ""}</span></div>
        <div class="offer-sheet-clock${due <= 0 ? " is-due" : ""}" role="timer" aria-label="Match deadline"><strong>${escapeHtml(countdown)}</strong><small>by the end of ${escapeHtml(shortDate(sheet.match_deadline))}</small></div>
      </header>
      <table class="fa-cap-table offer-sheet-table" aria-label="What matching does to your cap, year by year">
        <colgroup><col style="width:12%"><col style="width:14%"><col style="width:14%"><col style="width:15%"><col style="width:15%"><col style="width:15%"><col style="width:15%"></colgroup>
        <thead><tr><th scope="col">Season</th><th scope="col" title="His salary that season under the sheet">Salary</th><th scope="col" title="Your payroll now (signed salaries and dead money)">Payroll</th><th scope="col" title="Your payroll if you match">If matched</th><th scope="col">Cap room</th><th scope="col">Tax room</th><th scope="col">1st apron</th></tr></thead>
        <tbody>${effect}</tbody>
      </table>
      <dl class="offer-sheet-facts">
        <div><dt>Matching</dt><dd>${sheet.can_match ? `Paid with <strong>${escapeHtml(sheet.match_route || "Bird rights")}</strong>. ${escapeHtml(hardCap)}` : `<strong class="is-negative">You can't match:</strong> ${escapeHtml(sheet.match_blocked || "")}`}</dd></div>
        ${Number(sheet.tax_cost_millions) > 0 ? `<div><dt>Luxury tax</dt><dd>About ${money(sheet.tax_cost_millions)} more this season if you match.</dd></div>` : ""}
        <div><dt>If you match</dt><dd>${escapeHtml(sheet.if_matched || "")}</dd></div>
        <div><dt>If you pass</dt><dd>${escapeHtml(sheet.if_passed || "")}</dd></div>
        <div><dt>Assistant GM</dt><dd>${escapeHtml(sheet.advice?.reason || "")}</dd></div>
      </dl>
      <footer>${editable ? `<button type="button" class="ui-command is-ready" data-offer-sheet-match="${escapeAttr(sheet.id)}" ${sheet.can_match ? "" : "disabled"}>Match</button>
        <button type="button" class="ui-command" data-offer-sheet-pass="${escapeAttr(sheet.id)}">Pass</button>` : ""}</footer>
    </section>`;
  }).join("");
}

async function decideOfferSheet(sheetId, match) {
  const sheet = (state.data.freeagency?.offer_sheets?.for_you || []).find((row) => row.id === sheetId);
  const name = sheet?.name || "him";
  const question = match
    ? `Match ${sheet?.bidder_abbrev || "the"} offer sheet and keep ${name}: ${money(sheet?.total_millions)} over ${sheet?.years?.length || ""} years? He can't be traded for a year. This cannot be undone.`
    : `Pass and let ${name} join ${sheet?.bidder_abbrev || "the other team"}? You get nothing back. This cannot be undone.`;
  if (!await askConfirm(question)) return;
  const result = await action("offer_sheet_decision", { ...savePayload(), team: userTeam(), sheet_id: sheetId, match, seed: 7 });
  if (result.status === "blocked") {
    showToast(result.reason || "That decision could not be made.", true);
    return;
  }
  showToast(result.headline || (match ? "Matched." : "Passed."));
  await refreshDashboardAfterPhaseMutation("freeagency", result.room);
}

function offseasonChecklistPanel(room = state.data.freeagency || {}) {
  const list = room.offseason_checklist || {};
  const stop = room.stop || list.stop || "decide_who_to_keep";
  const dates = list.calendar || {};
  const items = list.items || [];
  const editable = !state.hydrating;
  const notes = {
    decide_who_to_keep: `Teams may talk to their own free agents now; deals are official the moment both sides agree. Options and qualifying offers are due ${shortDate(dates.decisions_deadline)}. Other teams' free agents open ${shortDate(dates.market_opens)}.`,
    make_offers: "Talk to anyone. Another team's restricted free agent (one sent a qualifying offer) signs with you only on an offer sheet, which his team may match by the end of the next day.",
    finalize: "The first wave is over. Late summer runs in the background; the game stops only for your decisions.",
  };
  // FA-REAL slice 3: a rival's offer sheet waiting for your Match or Pass is a decision too.
  const pending = items.filter((item) => item.status === "pending").length + (room.offer_sheets?.for_you || []).length;
  return `<section class="fa-panel offseason-checklist" data-offseason-checklist aria-label="Offseason checklist">
    <header class="offseason-head is-compact">
      <div class="offseason-cap">${list.cap_room_millions != null ? `<span class="fa-cap-chip${Number(list.cap_room_millions) < 0 ? " is-over" : ""}"><small>Cap room</small><strong>${escapeHtml(signedMoney(list.cap_room_millions))}</strong></span>` : ""}${list.holds_millions ? `<span class="fa-cap-chip"><small>Cap holds</small><strong>${escapeHtml(money(list.holds_millions))}</strong></span>` : ""}</div>
    </header>
    <div class="offseason-scroll"${notes[stop] ? ` title="${escapeAttr(notes[stop])}"` : ""}>${offerSheetDecisionMarkup(room)}${stop === "finalize" ? signingDayRecap(room) : ""}${optionDecisionsMarkup(list.option_decisions, editable)}${offseasonChecklistTable(list.option_decisions ? items.filter((item) => !OPTION_ITEM_KINDS.has(item.kind)) : items, editable)}</div>
  </section>`;
}

function setRosterChecklistPanel(list = state.data.setRoster || {}) {
  const dates = list.calendar || {};
  const items = list.items || [];
  const pending = items.filter((item) => item.status === "pending").length;
  // No four-stop offseason timeline here: the preseason card is just the decisions, each with its own due date
  // (taste deck 2026-11-23: the offseason stops felt forced into this card).
  void dates; void pending;
  // Round 3 ("too bare"): beside the decisions, what they are for: the next four seasons' payroll and this
  // season's room under the tax and the hard cap.
  const dash = state.data.dashboard || {};
  const rows = rosterRows(dash);
  const seasons = contractSeasons(rows).slice(0, 4);
  const cap = (dash.cap_by_year || {})[seasons[0]] || {};
  const payroll = Number(cap.salary_total_millions), tax = Number(cap.tax_line_millions), hard = Number(cap.hard_cap_millions);
  const room = (line) => Number.isFinite(payroll) && Number.isFinite(line) && line > 0 ? `<b class="${payroll > line ? "is-over" : "is-under"}">${money(Math.abs(line - payroll))}</b> ${payroll > line ? "over" : "under"}` : "—";
  const outlook = rows.length && seasons.length ? `<aside class="set-roster-outlook">
      <h4>Payroll, next four seasons</h4>
      <div class="set-roster-chart">${summaryContractChart(rows, seasons, dash)}</div>
      <dl class="set-roster-room"><div><dt>Payroll ${escapeHtml(shortSeasonLabel(seasons[0]))}</dt><dd>${Number.isFinite(payroll) ? money(payroll) : "—"}</dd></div><div><dt>Tax line</dt><dd>${room(tax)}</dd></div><div><dt>Hard cap</dt><dd>${room(hard)}</dd></div><div><dt>Roster</dt><dd>${rows.length} players</dd></div></dl>
    </aside>` : "";
  return `<section class="fa-panel offseason-checklist has-outlook" data-set-roster-checklist aria-label="Set the roster">
    <div class="offseason-scroll">${optionDecisionsMarkup(list.option_decisions, !state.hydrating)}${offseasonChecklistTable(list.option_decisions ? items.filter((item) => !OPTION_ITEM_KINDS.has(item.kind)) : items, !state.hydrating)}</div>
    ${outlook}
  </section>`;
}

// The opening-roster (cut-down) window is open all preseason, but the preseason dashboard loads through the snapshot,
// which leaves its roster unloaded: the window opened locked and empty ("Available during Cutdown"). Load the roster
// first, rebuild the board so the window has content, then open it (playtest 2026-11-22).
async function openRosterView() {
  if (!state.data.cutdown && preseasonRosterViewOpen()) {
    try {
      state.data.cutdown = await action("roster_cutdown", savePayload());
    } catch (error) {
      showToast(error.message || "Could not load the roster.", true);
      return;
    }
    renderDashboard();
  }
  window.CardBoard?.open("phase-cutdown-decision");
}

function wireOffseasonChecklist(panel) {
  panel.querySelectorAll("[data-offseason-option]").forEach((button) => button.addEventListener("click", () =>
    decideOffseasonOption(button.dataset.playerId || "", button.dataset.offseasonOption === "exercise")));
  panel.querySelectorAll("[data-offseason-qo]").forEach((button) => button.addEventListener("click", () =>
    decideQualifyingOffer(button.dataset.playerId || "", button.dataset.offseasonQo || "")));
  panel.querySelectorAll("[data-offer-sheet-match]").forEach((button) => button.addEventListener("click", () => decideOfferSheet(button.dataset.offerSheetMatch || "", true)));
  panel.querySelectorAll("[data-offer-sheet-pass]").forEach((button) => button.addEventListener("click", () => decideOfferSheet(button.dataset.offerSheetPass || "", false)));
  panel.querySelectorAll("[data-offseason-negotiate]").forEach((button) => button.addEventListener("click", () => openFreeAgentNegotiation(button.dataset.offseasonNegotiate || "")));
  panel.querySelectorAll("[data-fa-renounce]").forEach((button) => button.addEventListener("click", () => renounceCapHold(button.dataset.faRenounce || "")));
  panel.querySelectorAll("[data-offseason-extend]").forEach((button) => button.addEventListener("click", () => openExtensionNegotiation(button.dataset.offseasonExtend || "")));
  panel.querySelectorAll("[data-offseason-cutdown]").forEach((button) => button.addEventListener("click", () => openRosterView()));
  panel.querySelectorAll("[data-offseason-twqo]").forEach((button) => button.addEventListener("click", async () => {
    const result = await action("two_way_qualifying_offer", { ...savePayload(), team: userTeam(), player_id: button.dataset.playerId || "", tender: button.dataset.offseasonTwqo === "tender" });
    await afterOffseasonDecision(result, result?.status === "tendered" ? "Two-way qualifying offer sent" : "No two-way offer");
  }));
  panel.querySelectorAll("[data-fa-player-card]").forEach((button) => button.addEventListener("click", (event) => {
    event.stopPropagation();
    freeAgentPlayerCard(button.dataset.faPlayerCard || "");
  }));
}

async function afterOffseasonDecision(result, okText) {
  if (!result || result.status === "blocked") {
    showToast(result?.reason || "That decision could not be made.", true);
    return;
  }
  showToast(okText);
  if (state.data.setRoster && result.checklist?.stop === "set_the_roster") {
    state.data.setRoster = result.checklist;
    renderDashboard();
    return;
  }
  const room = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
  await refreshDashboardAfterPhaseMutation("freeagency", room);
}

async function decideOffseasonOption(playerId, exercise) {
  const item = [...(state.data.freeagency?.offseason_checklist?.items || []), ...(state.data.setRoster?.items || [])]
    .find((row) => String(row.player_id) === String(playerId));
  if (!exercise && !await askConfirm(`Decline ${item?.name || "his"} option? ${item?.kind === "rookie_option" ? "His deal ends after next season and he becomes an unrestricted free agent." : "He becomes a free agent now; you keep his Bird rights."}`)) return;
  const result = await action("decide_option", { ...savePayload(), team: userTeam(), player_id: playerId, exercise });
  await afterOffseasonDecision(result, `${item?.name || "Option"}: ${exercise ? "kept" : "declined"}.`);
}

async function decideQualifyingOffer(playerId, choice) {
  const payload = { ...savePayload(), team: userTeam(), player_id: playerId };
  if (choice === "withdraw") {
    if (!await askConfirm("Withdraw the qualifying offer? Through July 13 you keep his Bird rights; after that you give up his rights too.")) return;
    payload.withdraw = true;
  } else {
    payload.tender = choice !== "none";
    payload.maximum = choice === "maximum";
  }
  const result = await action("qualifying_offer", payload);
  await afterOffseasonDecision(result, result?.qualifying_offer?.reason || "Qualifying offer updated.");
}

async function openFreeAgencyFromStopOne() {
  const items = state.data.freeagency?.offseason_checklist?.items || [];
  const waiting = items.filter((item) => item.status === "pending");
  if (waiting.length) {
    const lines = waiting.map((item) => `• ${item.name}: ${item.default || "no decision"}`).join("\n");
    if (!await askConfirm(`These are still undecided and take their default when free agency opens:\n${lines}\n\nOpen free agency?`)) return;
  }
  await advanceReSigning("open_market");
}

function freeAgencyMinimum(room = state.data.freeagency || {}) {
  return Number(room.offer_rules?.minimum_aav_millions ?? 1.9);
}

// The largest salary the cap rule allows (the league minimum is always allowed).
function freeAgencyMaxOffer(room = state.data.freeagency || {}) {
  return Math.max(freeAgencyMinimum(room), Number(room.cap?.max_offer_aav_millions ?? freeAgencyMinimum(room)));
}

// Rosters are cut to the season maximum before opening night (15).
function freeAgencyRosterMaximum(room = state.data.freeagency || {}) {
  return Number(room.offer_rules?.season_roster_maximum ?? 15);
}

// Open roster spots under the season maximum. Your own expiring players in the re-signing window are not on the
// roster yet, so re-signing one takes a spot too.
function freeAgencyOpenRosterSpots(room = state.data.freeagency || {}) {
  const count = Number(room.roster_count);
  return room.roster_count != null && Number.isFinite(count) ? Math.max(0, freeAgencyRosterMaximum(room) - count) : Infinity;
}

// His legal salary range from your team (cap_ledger via the room payload: his minimum by years of service, and the most
// any legal way to pay lets you offer him: Bird rights, cap room or an exception's remaining budget).
function freeAgencyPlayerMinimum(player, room = state.data.freeagency || {}) {
  const value = Number(player?.legal?.min_millions);
  // Rounded up to the slider's tenth: rounding down offered a salary under his real minimum, which nothing can pay.
  return Number.isFinite(value) && value > 0 ? Math.ceil(value * 10 - 1e-6) / 10 : freeAgencyMinimum(room);
}

function freeAgencyPlayerMaximum(player, room = state.data.freeagency || {}) {
  const value = Number(player?.legal?.most_you_can_pay_millions);
  const top = Number.isFinite(value) && value > 0 ? value : Math.max(freeAgencyMaxOffer(room), Number(player?.bird_rights?.limit_millions || 0));
  // Rounded down to the slider's tenth, so the top of the slider is a salary that can really be paid.
  return Math.max(freeAgencyPlayerMinimum(player, room), Math.floor(top * 10 + 1e-6) / 10);
}

// "Fits our room": he would sign a guaranteed offer you can legally make, and you have an open roster spot.
function freeAgencyPlayerFitsRoom(player, room) {
  const floor = Number(player.accept_floor_offer_millions?.guaranteed);
  return Number.isFinite(floor) && floor <= freeAgencyPlayerMaximum(player, room) + 1e-9 && freeAgencyOpenRosterSpots(room) > 0;
}

function phaseFreeAgencyMarketCard(room = state.data.freeagency || {}) {
  const { phase, exclusive, completed } = freeAgencyRoomState(room);
  const rows = freeAgencyMarketRows(room);
  const total = (room.candidates || []).length;
  const cap = room.cap || {};
  const ledger = room.cap_ledger?.current || {};
  const logo = teamLogoSrc(userTeam());
  const title = exclusive ? "Your Free Agents" : phase === "free_agency" ? "Free Agency" : "Current Free Agents";
  const calendar = room.offseason_checklist?.calendar || {};
  const day = exclusive
    ? `Own-team talks · other teams from ${shortDate(calendar.market_opens) || "June 30"}`
    : phase === "free_agency" ? (completed ? "First wave over" : `Market day ${room.state?.day || 1} of ${room.state?.day_count || 5}`) : rowLabel(phase || "regular_season");
  const note = exclusive
    ? "Only your own free agents for now: Bird rights let you go over the cap and the tax to keep them (never past a hard cap you triggered). A deal is official as soon as he agrees."
    : phase === "free_agency"
      ? (completed ? "Free agency is over. Advance to the next phase from the top bar." : "Your offers are answered right away by the rule rival bids face: reach today's bar and beat the best bid.")
      : "Signings open in the re-signing window and in free agency.";
  const filters = state.freeAgentMarketFilters || {};
  const scopes = [
    ["market", "All", total],
    ["shortlist", "Shortlist", state.freeAgentShortlistIds.length],
    ["bids", "Has bids", (room.candidates || []).filter((p) => Number(p.offer_count || 0) > 0).length],
    ["offers", "My offers", freeAgencyMyOfferIds(room).size],
  ];
  const compareMode = state.freeAgentCompareMode;
  const compared = state.freeAgentCompareIds.length;
  const compareLabel = !compareMode ? "Compare" : compared >= 2 ? `Compare ${compared}` : "Cancel compare";
  const chip = (label, value, tone = "") => `<span class="fa-cap-chip${tone ? ` is-${tone}` : ""}"><small>${escapeHtml(label)}</small><strong>${escapeHtml(value)}</strong></span>`;
  return `<section class="fa-panel fa-market" data-free-agency-market-card aria-label="Free-agent market">
    <header class="fa-market-head">
      <div class="fa-market-title">
        ${logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(userTeam())} logo" />` : ""}
        <div><p>${escapeHtml(day)} · ${escapeHtml(rows.length)} of ${escapeHtml(total)} players</p><h3>${escapeHtml(title)}${pageInfoMark(note)}</h3></div>
      </div>
      <div class="fa-cap-chips" aria-label="${escapeAttr(`${room.signing_season || "Next season"} cap position`)}" title="${escapeAttr(`Your ${room.signing_season || "next-season"} books, the season a new contract starts. Cap room counts cap holds and empty roster spots; the tax and the aprons count signed salaries only.`)}">
        ${chip("Roster", room.roster_count == null ? "—" : `${room.roster_count} / ${freeAgencyRosterMaximum(room)}`, Number(room.roster_count) >= freeAgencyRosterMaximum(room) ? "over" : "")}
        ${chip("Payroll", money(cap.salary_total_millions) || "—")}
        ${chip("Cap room", signedMoney(ledger.cap_room_millions ?? cap.cap_room_millions) || "—", Number(ledger.cap_room_millions) < 0 ? "over" : "")}
        ${chip("Under tax", signedMoney(cap.tax_space_millions) || "—", Number(cap.tax_space_millions) < 0 ? "over" : "")}
        ${chip("Under 1st apron", signedMoney(ledger.room_under_first_apron_millions) || "—", Number(ledger.room_under_first_apron_millions) < 0 ? "over" : "")}
        ${ledger.hard_cap ? chip("Hard-capped", `${ledger.hard_cap.level === "first_apron" ? "1st" : "2nd"} apron`, "over") : chip("Largest offer", money(freeAgencyMaxOffer(room)))}
        ${cap.tax_payout ? chip(`Tax ${cap.tax_payout.tax_bill_millions > 0 ? "bill" : "payout"} ${shortSeasonLabel(cap.tax_payout.season)}`, cap.tax_payout.tax_bill_millions > 0 ? signedMoney(-cap.tax_payout.tax_bill_millions) : signedMoney(cap.tax_payout.payout_millions), cap.tax_payout.tax_bill_millions > 0 ? "over" : "") : ""}
      </div>
    </header>
    <div class="fa-market-tools" role="group" aria-label="Filter and sort free agents">
      <div class="fa-scope" role="radiogroup" aria-label="Which players">${scopes.map(([scope, label, count]) => `<button type="button" role="radio" aria-checked="${state.freeAgentMarketScope === scope}" class="${state.freeAgentMarketScope === scope ? "is-active" : ""}" data-fa-market-scope="${scope}">${escapeHtml(label)} <b>${escapeHtml(count)}</b></button>`).join("")}</div>
      <label class="fa-filter-search"><span class="sr-only">Search players</span><input type="search" data-fa-filter-search value="${escapeAttr(filters.search || "")}" placeholder="Search players" autocomplete="off" /></label>
      <label><span>Pos</span><select data-fa-filter-position aria-label="Position">${[["all", "All"], ...FREE_AGENCY_POSITIONS.map((p) => [p, p])].map(([value, label]) => `<option value="${value}" ${(filters.position || "all") === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <label><span>Age</span><select data-fa-filter-age aria-label="Maximum age">${[["", "Any"], ["24", "≤ 24"], ["27", "≤ 27"], ["30", "≤ 30"], ["33", "≤ 33"]].map(([value, label]) => `<option value="${value}" ${String(filters.maxAge || "") === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <label><span>OVR ≥</span><input type="number" min="1" max="99" step="1" data-fa-filter-overall value="${escapeAttr(filters.minOverall || "")}" placeholder="Any" aria-label="Minimum overall rating" /></label>
      <label class="fa-filter-check" title="${escapeAttr(`Only players who would sign a guaranteed offer from you that fits under your cap limit, while you have an open roster spot (${room.roster_count ?? "?"} of ${freeAgencyRosterMaximum(room)} used; rosters are cut to ${freeAgencyRosterMaximum(room)} before opening night)`)}"><input type="checkbox" data-fa-filter-afford ${filters.afford ? "checked" : ""} /> <span>Fits our room</span></label>
      <button type="button" class="ui-command" data-fa-filter-reset>Reset</button>
      <button type="button" class="ui-command${compareMode ? " is-active" : ""}" data-fa-compare-toggle aria-pressed="${compareMode}">${escapeHtml(compareLabel)}</button>
      <span class="fa-market-links"><button type="button" class="ui-command" data-fa-open-roster>My Roster</button>${tradingOpen() ? `<button type="button" class="ui-command" data-fa-open-trade>Trade Room</button>` : ""}<button type="button" class="ui-command" data-open-waivers>Waivers</button></span>
    </div>
    <div class="fa-market-scroll">${freeAgencyMarketTable(rows, room)}</div>
  </section>`;
}

function freeAgencyMyOfferIds(room) {
  return new Set([
    ...(room.user_offers || []).map((offer) => String(offer.player_id || "")),
    ...(room.user_offer_history || []).map((offer) => String(offer.player_id || "")),
  ].filter(Boolean));
}

function scopedFreeAgencyCandidates(room) {
  const filters = state.freeAgentMarketFilters || {};
  const query = String(filters.search || "").trim().toLowerCase();
  const minimum = Number(filters.minOverall);
  const maxAge = Number(filters.maxAge);
  let candidates = (room.candidates || []).filter((candidate) => {
    if (query && !String(candidate.name || "").toLowerCase().includes(query)) return false;
    if (filters.position && filters.position !== "all" && !String(candidate.position || "").split("/").includes(filters.position)) return false;
    if (filters.minOverall !== "" && filters.minOverall != null && Number.isFinite(minimum) && Number(candidate.ratings?.overall || 0) < minimum) return false;
    if (filters.maxAge && Number.isFinite(maxAge) && Number(candidate.age || 0) > maxAge) return false;
    if (filters.afford && !freeAgencyPlayerFitsRoom(candidate, room)) return false;
    return true;
  });
  if (state.freeAgentMarketScope === "shortlist") {
    const shortlisted = new Set(state.freeAgentShortlistIds.map(String));
    candidates = candidates.filter((candidate) => shortlisted.has(String(candidate.id)));
  } else if (state.freeAgentMarketScope === "bids") {
    candidates = candidates.filter((candidate) => Number(candidate.offer_count || 0) > 0);
  } else if (state.freeAgentMarketScope === "offers") {
    const offered = freeAgencyMyOfferIds(room);
    candidates = candidates.filter((candidate) => offered.has(String(candidate.id)));
  }
  return candidates;
}

function freeAgencyMarketRows(room = state.data.freeagency || {}) {
  return sortFreeAgencyCandidates(scopedFreeAgencyCandidates(room));
}

// Rival-bid mood: his best bid's interest against the bar he needs today to sign it (the bar falls each day).
function freeAgencyMood(player, exclusive = false) {
  if (exclusive) return { tone: "rights", label: "Your rights", interest: null, bar: null, title: "Exclusive re-signing window: no other team may bid yet." };
  const offer = player.highest_offer;
  if (!offer) return { tone: "quiet", label: "No bids", interest: null, bar: null, title: "No team has bid on him yet." };
  const interest = Number(offer.interest_score || 0);
  const bar = Number(player.sign_bar_today);
  const ready = Number.isFinite(bar) && interest >= bar;
  return {
    tone: ready ? "hot" : "cool",
    label: ready ? "Ready to sign" : "Weighing bids",
    interest, bar: Number.isFinite(bar) ? bar : null,
    title: `Best bid: ${offer.team_abbrev || "—"}. ${ready ? "He is ready to sign it at the end of the day unless a better bid arrives." : "He is still weighing it."}`,
  };
}

function freeAgencyMoodCell(player, exclusive = false) {
  const mood = freeAgencyMood(player, exclusive);
  // No rival score or bar is printed: an interest level (Strong / Some / Watching) from the same two numbers.
  const level = mood.interest == null ? "" : globalThis.ContractTalks?.interestMarkup?.(globalThis.ContractTalks.interestLevel(mood.interest, mood.bar)) || "";
  return `<span class="fa-mood fa-mood-${mood.tone}" title="${escapeAttr(mood.title)}">${level || `<em>${escapeHtml(mood.label)}</em>`}</span>`;
}

function freeAgencyBidsCell(player, exclusive = false) {
  const offer = player.highest_offer;
  const count = Number(player.offer_count || 0);
  // FA-REAL slices 2-3: a restricted free agent signs elsewhere only on an offer sheet his team may match.
  if (player.offer_sheet_pending) {
    const sheet = player.offer_sheet_pending;
    return `<span class="fa-sheet-chip" title="${escapeAttr(`He signed an offer sheet with ${sheet.bidder_abbrev}; ${sheet.rights_abbrev} has until the end of ${sheet.match_deadline} to match.`)}">Sheet · ${escapeHtml(sheet.bidder_abbrev)}</span>`;
  }
  if (player.restricted && (!offer || !count)) {
    const holder = player.restricted.yours ? "you" : player.restricted.team_abbrev;
    return `<span class="fa-muted" title="${escapeAttr(holder === "you" ? "Your restricted free agent: other teams can sign him only to an offer sheet, which you may match." : `Restricted free agent of ${holder}: sign him to an offer sheet, which ${holder} may match.`)}">Restricted · ${escapeHtml(holder === "you" ? "yours" : holder)}</span>`;
  }
  if (!offer || !count) return `<span class="fa-muted">${exclusive ? "Exclusive" : "—"}</span>`;
  const logo = teamLogoSrc(offer.team_abbrev);
  return `<span class="fa-bids" title="${escapeAttr(`${count} live bid${count === 1 ? "" : "s"}; best: ${offer.team_abbrev}`)}"><b>${escapeHtml(count)}</b>${logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(offer.team_abbrev || "")}" />` : ""}<span>${escapeHtml(offer.team_abbrev || "")}</span></span>`;
}

const FREE_AGENCY_MARKET_COLUMNS = [
  { key: "shortlist", label: "", sortable: false, width: 22, title: "Shortlist" },
  { key: "name", label: "Player", width: 146 },
  { key: "position", label: "Pos", width: 36 },
  { key: "age", label: "Age", width: 32 },
  { key: "overall", label: "OVR", width: 80, title: "Overall rating (the same number the roster tables show)" },
  { key: "offense", label: "OFF", width: 80 },
  { key: "defense", label: "DEF", width: 80 },
  { key: "production", label: "Last season", width: 66, title: "Points / rebounds / assists per game last season (sorts by points)" },
  { key: "ask_millions", label: "Ask", width: 66, title: "His market ask per season: what rival teams bid against. It moves each day." },
  { key: "bids", label: "Bids", width: 90, title: "Live rival bids and the best one" },
  { key: "interest", label: "Mood", width: 104, title: "His best rival bid's interest against the bar he needs today to sign it" },
  { key: "team_fit_score", label: "Fit for us", width: 44, title: "A rough guide: his overall rating plus how many rotation players you have at his position (+6 if he is one of your likely suitors). It does not change whether he signs." },
];

function freeAgencyMarketTable(rows, room = state.data.freeagency || {}) {
  const { exclusive } = freeAgencyRoomState(room);
  const sort = state.freeAgentMarketSort || { key: "overall", direction: "desc" };
  const columns = [
    ...(state.freeAgentCompareMode ? [{ key: "compare", label: "", sortable: false, width: 24, title: "Compare" }] : []),
    ...FREE_AGENCY_MARKET_COLUMNS,
  ];
  const width = columns.reduce((sum, column) => sum + column.width, 0);
  const sorted = (key) => (sort.key === key ? " is-sorted" : "");
  const head = columns.map((column) => {
    if (column.sortable === false) return `<th scope="col" class="fa-col-${column.key}"><span class="sr-only">${escapeHtml(column.title || column.key)}</span></th>`;
    const active = sort.key === column.key;
    const aria = active ? (sort.direction === "asc" ? "ascending" : "descending") : "none";
    return `<th scope="col" class="fa-col-${column.key}${sorted(column.key)}" aria-sort="${aria}"><button type="button" data-fa-market-sort="${column.key}"${column.title ? ` title="${escapeAttr(column.title)}"` : ""}>${escapeHtml(column.label)}${active ? `<i class="sort-tri" aria-hidden="true">${sort.direction === "asc" ? "▲" : "▼"}</i>` : ""}</button></th>`;
  }).join("");
  const body = rows.map((player) => {
    const ratings = player.ratings || {};
    const id = String(player.id);
    const selected = String(state.selectedFreeAgent || "") === id;
    const shortlisted = state.freeAgentShortlistIds.includes(player.id);
    const compared = state.freeAgentCompareIds.includes(player.id);
    const bar = (value) => `<span class="fa-rating player-rating-bar" style="${playerRatingBarStyle(value)}"><em>${draftMetric(value)}</em><i aria-hidden="true"><b style="${playerRatingBarStyle(value)}"></b></i></span>`;
    return `<tr class="${selected ? "is-selected" : ""}" data-fa-select="${escapeAttr(id)}" tabindex="${selected ? 0 : -1}" aria-selected="${selected}">
      ${state.freeAgentCompareMode ? `<td class="fa-col-compare"><input type="checkbox" class="free-agency-compare-checkbox" data-fa-compare="${escapeAttr(id)}" tabindex="${selected ? 0 : -1}" aria-label="Compare ${escapeAttr(player.name)}" ${compared ? "checked" : ""} /></td>` : ""}
      <td class="fa-col-shortlist"><button type="button" class="fa-star${shortlisted ? " is-active" : ""}" data-fa-shortlist="${escapeAttr(id)}" tabindex="${selected ? 0 : -1}" aria-pressed="${shortlisted}" aria-label="${shortlisted ? "Remove from" : "Add to"} shortlist: ${escapeAttr(player.name)}" title="${shortlisted ? "On your shortlist" : "Add to shortlist"}">${shortlisted ? "★" : "☆"}</button></td>
      <th scope="row" class="fa-col-name${sorted("name")}"><span class="fa-player">${playerHeadshotMarkup(player, "roster-player-headshot") || playerHeadshotMarkup({ is_prospect: true }, "roster-player-headshot")}<button type="button" class="fa-player-name" data-fa-player-card="${escapeAttr(id)}" tabindex="${selected ? 0 : -1}" title="Open ${escapeAttr(player.name)}'s player card">${playerNameWithInjuryMarkup(player)}</button></span></th>
      <td class="${sorted("position").trim()}">${escapeHtml(player.position || "—")}</td>
      <td class="${sorted("age").trim()}">${escapeHtml(Number.isFinite(Number(player.age)) ? Math.round(Number(player.age)) : "—")}</td>
      <td class="${sorted("overall").trim()}">${bar(ratings.overall)}</td>
      <td class="${sorted("offense").trim()}">${bar(ratings.offense ?? ratings.overall)}</td>
      <td class="${sorted("defense").trim()}">${bar(ratings.defense)}</td>
      <td class="${sorted("production").trim()}">${Number(player.games || 0) ? `${draftMetric(player.ppg)}/${draftMetric(player.rpg)}/${draftMetric(player.apg)}` : `<span class="fa-muted" title="No games played last season">—</span>`}</td>
      <td class="${sorted("ask_millions").trim()}"><span class="fa-ask"><strong>${escapeHtml(compactMarketMoney(player.ask_millions))}</strong>${freeAgencyAskChange(player.ask_change_millions)}</span></td>
      <td class="${sorted("bids").trim()}">${freeAgencyBidsCell(player, exclusive)}</td>
      <td class="${sorted("interest").trim()}">${freeAgencyMoodCell(player, exclusive)}</td>
      <td class="${sorted("team_fit_score").trim()}">${draftMetric(player.team_fit_score)}</td>
    </tr>`;
  }).join("");
  return `<table class="fa-market-table" style="min-width:${width}px" aria-label="Free agents" aria-rowcount="${rows.length}">
    <colgroup>${columns.map((column) => `<col style="width:${column.width}px">`).join("")}</colgroup>
    <thead><tr>${head}</tr></thead>
    <tbody>${body || `<tr><td colspan="${columns.length}" class="fa-empty">No players match these filters.</td></tr>`}</tbody>
  </table>`;
}

function sortFreeAgencyCandidates(candidates) {
  const sort = state.freeAgentMarketSort || { key: "overall", direction: "desc" };
  const direction = sort.direction === "asc" ? 1 : -1;
  return [...candidates].sort((a, b) => {
    const av = freeAgencySortValue(a, sort.key);
    const bv = freeAgencySortValue(b, sort.key);
    if (typeof av === "number" && typeof bv === "number") return (av - bv) * direction || String(a.name || "").localeCompare(String(b.name || ""));
    return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" }) * direction || String(a.name || "").localeCompare(String(b.name || ""));
  });
}

function freeAgencySortValue(player, key) {
  const ratings = player.ratings || {};
  if (key === "offense") return Number(ratings.offense ?? ratings.overall ?? 0);
  if (key in ratings) return Number(ratings[key] || 0);
  if (key === "production") return Number(player.ppg || 0);
  if (key === "interest") return Number(player.highest_offer?.interest_score || 0);
  if (key === "highest_offer") return Number(player.highest_offer?.aav_millions || 0);
  if (key === "bids") return Number(player.offer_count || 0) * 1000 + Number(player.highest_offer?.aav_millions || 0);
  if (key === "age") return Number(player.age || 0);
  const value = player[key];
  return typeof value === "number" ? value : String(value || "");
}

// ---- Offer builder -------------------------------------------------------------------------------------------------

function roundOfferTenth(value) {
  return Math.round(Number(value || 0) * 10) / 10;
}

function freeAgencyOfferDraft(player, room = state.data.freeagency || {}) {
  if (!player) return null;
  state.freeAgentOfferDrafts ||= {};
  const key = `${state.currentSave || ""}:${room.phase || ""}:${player.id}`;
  if (!state.freeAgentOfferDrafts[key]) {
    const minimum = freeAgencyPlayerMinimum(player, room);
    const safe = Number.isFinite(Number(player.safe_years)) ? Number(player.safe_years) : 5;
    const sheet = player.offer_sheet;
    state.freeAgentOfferDrafts[key] = {
      aav: roundOfferTenth(clampNumber(Number((sheet ? sheet.want_millions : 0) || player.ask_millions || minimum), minimum, freeAgencyPlayerMaximum(player, room))),
      years: Math.max(sheet ? Number(sheet.min_years || 2) : player.bird_rights?.level === "early" ? 2 : 1, Math.min(4, safe || 1)),
      backload: false,  // FA-REAL slice 3: the Arenas year-3 jump (offer sheets to players with 1-2 years in the league)
      guaranteed: true,
      route: "",       // "" = the best legal way to pay (cap_ledger.quote picks it)
      // CONTRACT-TERMS: the salary path ("rising" = the largest legal raise, "flat", "declining" = the largest legal
      // decrease) and the final-season option ("none", "player", "team").
      path: "rising",
      option: "none",
      // Not touched yet: if the cap blocks these terms, the page moves to ones it allows (freeAgencyStartStep).
      auto: true,
    };
  }
  return state.freeAgentOfferDrafts[key];
}

// The signing page opens on an offer you can make (user, 2026-11-27). When the game says the opening terms cannot be
// paid, these are tried in turn, largest salary first: each way of paying that the cap sheet shows money in. The game's
// quote decides every one; nothing here says what is legal.
function freeAgencyStartCandidates(player, room, draft) {
  const minimum = freeAgencyPlayerMinimum(player, room);
  const fewest = player.offer_sheet ? Number(player.offer_sheet.min_years || 2) : 1;
  const books = room.cap_ledger?.current || {};
  const ways = [
    ...(player.bird_rights ? [{ most: Number(player.bird_rights.limit_millions), longest: draft.years }] : []),
    { most: Number(books.cap_room_millions), longest: draft.years },
    ...Object.values(books.exceptions || {}).filter((row) => row.available).map((row) => ({ most: Number(row.balance_millions), longest: Number(row.max_years) })),
    { most: minimum, longest: 2 },
  ];
  const seen = new Set([`${draft.aav}:${draft.years}`]);
  return ways.map((way) => ({
    aav: roundOfferTenth(Math.min(Number(draft.aav), Math.floor(way.most * 10 + 1e-6) / 10)),
    years: Math.max(fewest, Math.min(Number(draft.years), way.longest || draft.years)),
  })).filter((terms) => {
    const key = `${terms.aav}:${terms.years}`;
    if (!(terms.aav >= minimum - 1e-9) || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => b.aav - a.aav || b.years - a.years);
}

// One step of that search, after a quote arrives. True when the terms changed and the page should ask again. When
// nothing can be paid the opening terms come back, with the reasons.
function freeAgencyStartStep(player, room, draft, quote) {
  if (!draft.auto || !quote) return false;
  if (quote.ok || player.offer_sheet?.blocked_reason || player.signing_blocked_reason) { draft.auto = false; return false; }
  if (draft.auto === true) draft.auto = { first: { aav: draft.aav, years: draft.years }, left: freeAgencyStartCandidates(player, room, draft) };
  const next = draft.auto.left.shift();
  Object.assign(draft, next || draft.auto.first);
  if (!next) draft.auto = false;
  return true;
}

const CONTRACT_PATH_LABELS = { rising: "Rising", flat: "Flat", declining: "Declining" };
const CONTRACT_OPTION_LABELS = { none: "None", player: "Player option", team: "Team option" };

// Plain words for a salary path and option (the engine's contract_terms.describe says the same).
function contractShapeTitle(path, pct) {
  if (path === "flat") return "The same salary every season";
  if (path === "declining") return `The salary falls by ${pct}% of the first year each season (the largest legal decrease)`;
  return `The salary rises by ${pct}% of the first year each season (the largest legal raise)`;
}

function contractOptionTitle(option) {
  if (option === "player") return "Player option on the last season: he decides whether to play it (players like this)";
  if (option === "team") return "Team option on the last season: you decide whether to keep him (players count it as less money)";
  return "Every season is part of the deal";
}

// FA-REAL: legality comes from the engine's money calculator (action free_agent_offer_quote -> cap_ledger.quote), the
// same call submit_free_agent_offer makes, so the screen and the save agree. The room caches one quote per offer.
function freeAgencyQuoteKey(player, draft = {}) {
  return [state.currentSave || "", player?.id || "", roundOfferTenth(draft.aav).toFixed(1), Number(draft.years || 1), draft.route || "", draft.path || "rising", draft.option || "none", draft.guaranteed === false ? "n" : "g", draft.backload ? "b" : ""].join("|");
}

function freeAgencyQuote(player, draft = {}) {
  return state.freeAgentQuotes?.[freeAgencyQuoteKey(player, draft)] || null;
}

function freeAgencyRaisePct(player, draft = {}) {
  return (draft.path || "rising") === "flat" ? 0 : null;
}

function freeAgencyCapVerdict(quote, rules = {}) {
  if (rules.blocked_reason) return { ok: false, pending: false, limit: "review", message: rules.blocked_reason };
  if (!quote) return { ok: true, pending: true, limit: "", message: "" };
  return {
    ok: Boolean(quote.ok), pending: false, limit: quote.route || "", quote,
    message: quote.ok ? `Paid with ${quote.label || "a legal route"}.` : (quote.message || "Your team has no legal way to pay this."),
  };
}

function requestFreeAgencyQuote(player, draft, done) {
  if (!player || freeAgencyQuote(player, draft)) return;
  const key = freeAgencyQuoteKey(player, draft);
  clearTimeout(state.freeAgentQuoteTimer);
  state.freeAgentQuoteTimer = setTimeout(async () => {
    try {
      const result = await action("free_agent_offer_quote", {
        ...savePayload(), team: userTeam(), player_id: player.id, years: Number(draft.years || 1),
        aav_millions: roundOfferTenth(draft.aav), route: draft.route || "", raise_pct: freeAgencyRaisePct(player, draft),
        salary_path: draft.path || "rising", option: draft.option || "none", guaranteed: draft.guaranteed !== false,
        backload: Boolean(draft.backload),
      });
      state.freeAgentQuotes ||= {};
      state.freeAgentQuotes[key] = result.quote ? { ...result.quote, offer_sheet: result.offer_sheet || null, player_terms: result.player_terms || null } : null;
      if (freeAgencyQuoteKey(player, draft) === key) done?.();
    } catch (error) {
      console.warn("free_agent_offer_quote failed", error);
    }
  }, 160);
}

function freeAgencyCapSeasons(room = {}) {
  const start = String(room.signing_season || "");
  return Object.entries(room.cap_by_year || {})
    .filter(([season]) => !start || season >= start)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 5);
}

function freeAgencyAcceptFloor(player, years, key = "guaranteed") {
  const table = player?.accept_floor_by_years?.[key];
  const raw = table && Object.prototype.hasOwnProperty.call(table, String(years)) ? table[String(years)] : player?.accept_floor_offer_millions?.[key];
  return raw === null || raw === undefined || raw === "" ? Infinity : Number(raw);
}

function freeAgencyOfferPreview(player, room = {}, draft = {}) {
  const rules = room.offer_rules || {};
  const aav = roundOfferTenth(draft.aav);
  const maxYears = freeAgencyMaxYears(player, rules);
  const sheetTerms = player?.offer_sheet || null;
  const minYears = sheetTerms ? Number(sheetTerms.min_years || 2) : 1;
  const years = Math.max(minYears, Math.min(maxYears, Math.round(Number(draft.years || 1))));
  const guaranteed = sheetTerms ? true : draft.guaranteed !== false;
  const key = guaranteed ? "guaranteed" : "non_guaranteed";
  // The engine's floor for this length and guarantee (the AI bids' rule: today's bar and the best rival bid); null means
  // no salary wins him from you today.
  const safe = Number.isFinite(Number(player?.safe_years)) ? Number(player.safe_years) : 5;
  const quote = freeAgencyQuote(player, { ...draft, aav, years });
  // CONTRACT-TERMS: with a salary path or option other than the usual (rising, no option) the engine's quote says what
  // the shape is worth to him and the first-year salary he needs on these terms (play.user_offer_decision).
  const terms = sheetTerms ? null : quote?.player_terms || null;
  const usual = (draft.path || "rising") === "rising" && (draft.option || "none") === "none";
  const floor = terms ? (terms.floor_millions === null || terms.floor_millions === undefined ? Infinity : Number(terms.floor_millions))
    : usual ? freeAgencyAcceptFloor(player, years, key) : NaN;
  const floorOffer = floor;
  const cap = freeAgencyCapVerdict(quote, rules);
  const retires = years > safe;
  const optionProblem = terms?.option_problem || ((draft.option || "none") !== "none" && years < 2 ? "An option needs a contract of at least two seasons (the option is the last one)." : "");
  const accepts = !optionProblem && Number.isFinite(floor) && aav >= floor && !retires;
  const ratio = Number.isFinite(floor) && floor > 0 ? aav / floor : 0;
  const schedule = quote?.schedule || [];
  // The ledger's books by season (cap_ledger.cap_table): this season's cap payroll counts holds and empty-spot charges.
  const seasons = (room.cap_ledger?.by_year || []).map((row, index) => {
    const year = schedule[index];
    const salary = index < years ? Number(year ? year.salary_millions : aav) : 0;
    const charge = index < years ? Number(year ? year.cap_charge_millions : aav) : 0;
    const capRoom = index === 0 && quote?.ok && quote.cap_room_after_millions != null
      ? Number(quote.cap_room_after_millions) : Number(row.cap_room_millions || 0) - charge;
    return {
      season: row.season, salary, charge, payroll: Number(row.cap_payroll_millions || 0),
      after: Number(row.tax_payroll_millions || 0) + charge, capRoom,
      taxRoom: Number(row.room_under_tax_millions || 0) - charge,
      apronRoom: Number(row.room_under_first_apron_millions || 0) - charge,
      holds: Number(row.holds_millions || 0), hardCap: row.hard_cap,
    };
  });
  const total = schedule.length ? schedule.reduce((sum, row) => sum + Number(row.salary_millions || 0), 0) : aav * years;
  let verdict;
  const sheetQuote = quote?.offer_sheet || null;
  if (sheetTerms) {
    // FA-REAL slice 3: another team's restricted free agent signs only an offer sheet (offer_sheets.player_takes_sheet).
    const signs = sheetQuote ? sheetQuote.player_signs : aav >= Number(sheetTerms.want_millions || 0);
    if (sheetTerms.blocked_reason) verdict = { tone: "blocked", headline: "No offer sheet now", detail: sheetTerms.blocked_reason };
    else if (!cap.ok) verdict = { tone: "blocked", headline: sheetQuote && !sheetQuote.legal ? "Not a legal offer sheet" : "Blocked by the cap", detail: cap.message };
    else if (!signs) verdict = { tone: "no", headline: "He won't sign this sheet", detail: sheetQuote?.player_reason || `He wants at least ${money(sheetTerms.want_millions)} a year now.` };
    else verdict = { tone: "yes", headline: "He signs the offer sheet", detail: `${player.restricted?.team_abbrev || "His team"} then has until the end of the next day to match. ${cap.message || ""}`.trim() };
    return { aav, years, maxYears, minYears, guaranteed, total, floor, floorOffer, safe, cap, quote, retires: false, accepts: signs && cap.ok, ratio, seasons, verdict,
      canSubmit: cap.ok && !sheetTerms.blocked_reason, offerSheet: sheetTerms };
  }
  const effect = terms?.effect ? ` ${terms.effect}` : "";
  if (player?.signing_blocked_reason) verdict = { tone: "blocked", headline: "Can't sign him", detail: player.signing_blocked_reason };
  else if (optionProblem) verdict = { tone: "blocked", headline: "Option not allowed", detail: optionProblem };
  else if (!cap.ok) verdict = { tone: "blocked", headline: "Blocked by the cap", detail: cap.message };
  else if (Number.isNaN(floor)) verdict = { tone: "pending", headline: "Checking his answer…", detail: "Working out what these terms are worth to him." };
  else if (retires) verdict = safe < 1
    ? { tone: "no", headline: "He turns this down", detail: "He plans to retire before the season starts; he will not sign a new contract." }
    : { tone: "no", headline: "He turns this down", detail: `He plans to retire after ${safe} season${safe === 1 ? "" : "s"}. Offer ${safe} year${safe === 1 ? "" : "s"} or fewer.` };
  else if (!accepts && !Number.isFinite(floor)) verdict = { tone: "no", headline: "He turns this down", detail: `No salary wins him from you today${player?.offer_rule?.best_rival ? `: ${player.offer_rule.best_rival.team_abbrev || "a rival"}'s bid interests him more` : ""}. His bar drops each day.` };
  else if (!accepts) verdict = { tone: "no", headline: "He turns this down", detail: `He signs with you from ${money(floorOffer)} in the first year on these terms${guaranteed ? "" : " (non-guaranteed)"}. You are ${money(Math.max(0, floorOffer - aav))} short.${effect}` };
  else verdict = { tone: "yes", headline: "He signs", detail: `${money(aav)} in the first year meets the ${money(floorOffer)} he needs from you on these terms${guaranteed ? "" : " without a guarantee"}.${effect}${cap.message ? ` ${cap.message}` : ""}` };
  return { aav, years, maxYears, guaranteed, total, floor, floorOffer, safe, cap, quote, retires, accepts, ratio, seasons, verdict, terms,
    canSubmit: cap.ok && !player?.signing_blocked_reason && !optionProblem };
}

// CONTRACT-TERMS: one line under the selectors: the shape in words and what it does to his answer.
function freeAgencyShapeNote(preview, draft = {}) {
  const terms = preview.terms;
  const words = terms?.words || (preview.years < 2 ? "One season" : `${CONTRACT_PATH_LABELS[draft.path || "rising"]} salary, ${CONTRACT_OPTION_LABELS[draft.option || "none"].toLowerCase()}`);
  const value = terms && Math.abs(Number(terms.factor || 1) - 1) >= 0.005
    ? ` He counts these terms as ${Math.round(Math.abs(Number(terms.factor) - 1) * 100)}% ${Number(terms.factor) > 1 ? "more" : "less"} than the same first-year salary with the usual raises and no option.`
    : "";
  return `${words}. Salaries are saved year by year and the cap, tax and roster plans use them.${value}`;
}

// Only a team with full Bird rights may offer a fifth year (submit_free_agent_offer_action); everyone else offers four.
function freeAgencyMaxYears(player, rules = {}) {
  if (player?.offer_sheet) return Number(player.offer_sheet.max_years || 4);
  return Math.min(Number(rules.max_years || 5), Number(player?.bird_rights?.max_years || rules.outside_max_years || 4));
}

// One place to negotiate (user, 2026-11-27): a free agent is signed on his own page, the first tab, laid out like
// the contract extension page. There is no offer builder beside the market or the checklist any more.
const FREE_AGENCY_SIGNING_VIEWS = [["pay", "How it's paid"], ["bids", "Rival bids"], ["cap", "Your cap sheet"], ["other", "Other ways"]];
const FREE_AGENCY_SIGNING_TITLES = {pay: "How It's Paid", bids: "Rival Bids", cap: "Your Cap Sheet", other: "Other Ways To Add Him"};

function freeAgencySigningTitle(player, room = state.data.freeagency || {}) {
  return player?.offer_sheet ? "Offer Sheet" : freeAgencyRoomState(room).exclusive ? "Re-signing Offer" : "Contract Offer";
}

function freeAgencySigningPage(room, player) {
  const title = freeAgencySigningTitle(player, room);
  return `<section class="player-card-page player-card-page--extension player-card-page--signing" data-player-page="0" data-page-title="${title}" aria-label="${title}">${freeAgencySigningLayout(room, player.id)}</section>`;
}

// What he asks for. The "signs with you from" figure follows the length you choose.
function freeAgencyFloorMarkup(player, preview) {
  const floor = freeAgencyAcceptFloor(player, preview.years, "guaranteed");
  const loose = freeAgencyAcceptFloor(player, preview.years, "non_guaranteed");
  const term = `${preview.years} year${preview.years === 1 ? "" : "s"}`;
  const words = Number.isFinite(floor)
    ? `${term}, guaranteed: ${money(floor)}; without a guarantee: ${Number.isFinite(loose) ? money(loose) : "no salary"}. Your offer is judged by the same rule as rival bids.`
    : `No salary beats the best rival bid for ${term}. His bar drops each day.`;
  return `<div title="${escapeAttr(words)}"><dt>Signs with you from <i class="ext-info" aria-hidden="true">i</i></dt><dd><strong>${Number.isFinite(floor) ? money(floor) : "Not today"}</strong><span class="ext-hint">${escapeHtml(words)}</span></dd></div>`;
}

function freeAgencySigningLayout(room, playerId) {
  const player = (room.candidates || []).find((candidate) => String(candidate.id) === String(playerId)) || null;
  if (!player) return `<div class="extension-page-layout" data-free-agency-builder data-fa-builder-player=""><p class="extension-analysis-empty">He is no longer a free agent.</p></div>`;
  const { exclusive, open } = freeAgencyRoomState(room);
  const draft = freeAgencyOfferDraft(player, room);
  const preview = freeAgencyOfferPreview(player, room, draft);
  const minimum = freeAgencyPlayerMinimum(player, room);
  const maximum = freeAgencyPlayerMaximum(player, room);
  const sheet = player.offer_sheet || null;
  const routes = (room.offer_rules?.routes || []).filter((row) => sheet ? (sheet.routes || []).includes(row.route) : (row.route !== "bird" || player.bird_rights));
  const legal = clipboardLegalActions().has("free_agent_signings");
  const shortlisted = state.freeAgentShortlistIds.includes(player.id);
  const safe = preview.safe;
  const radio = (name, value, label, checked, disabled = false, title = "") => `<button type="button" role="radio" aria-checked="${checked}" class="${checked ? "is-active" : ""}" data-fa-offer-${name}="${escapeAttr(value)}" tabindex="${checked ? 0 : -1}"${disabled ? " disabled" : ""}${title ? ` title="${escapeAttr(title)}"` : ""}>${escapeHtml(label)}</button>`;
  const info = `<i class="ext-info" aria-hidden="true">i</i>`;
  const limit = `${money(minimum)} his minimum (${player.legal?.years_of_service ?? "?"} years in the league) to ${money(maximum)}, the most a legal way to pay lets you offer${Number(player.legal?.max_millions) > maximum + 0.05 ? ` (his maximum is ${money(player.legal.max_millions)})` : ""}.${player.bird_rights ? ` ${player.bird_rights.text}` : ""}`;
  const guaranteeWords = preview.guaranteed ? "Every season is owed in full, even if you release him." : `Each season becomes guaranteed on ${room.offer_rules?.non_guaranteed_until || "January 10"}; release him before then and you owe nothing. He asks more for this.`;
  const routeWords = "Bird rights, cap room, the minimum, the mid-level or the bi-annual. The engine picks the first legal one unless you choose.";
  const pct = Number(preview.terms?.max_raise ? Math.round(preview.terms.max_raise * 100) : (player.bird_rights && ["full", "early"].includes(player.bird_rights.level) ? 8 : 5));
  const path = draft.path || "rising";
  const option = draft.option || "none";
  const pathButtons = ["rising", "flat", "declining"].map((value) => radio("path", value, CONTRACT_PATH_LABELS[value], path === value, Boolean(sheet) && value === "declining", sheet && value === "declining" ? "Offer sheets rise or stay flat" : contractShapeTitle(value, pct))).join("");
  const optionButtons = ["none", "player", "team"].map((value) => radio("option", value, CONTRACT_OPTION_LABELS[value], option === value, Boolean(sheet) && value !== "none", sheet && value !== "none" ? "Offer sheets in this game carry no option" : contractOptionTitle(value))).join("");
  const bids = (room.active_offers || [])
    .filter((offer) => String(offer.player_id || "") === String(player.id))
    .sort((a, b) => Number(b.interest_score || 0) - Number(a.interest_score || 0) || Number(b.aav_millions || 0) - Number(a.aav_millions || 0));
  const bar = Number(player.sign_bar_today);
  const history = (room.user_offer_history || []).filter((row) => String(row.player_id) === String(player.id));
  const lastResult = state.freeAgentOfferResults?.[`${state.currentSave || ""}:${player.id}`];
  const other = freeAgencyOtherDealsMarkup(player, room);
  const views = FREE_AGENCY_SIGNING_VIEWS.filter(([key]) => key !== "other" || other);
  const view = views.some(([key]) => key === state.freeAgentSigningView) ? state.freeAgentSigningView : "pay";
  const count = { bids: exclusive ? 0 : bids.length };
  const bidsMarkup = `<div class="fa-builder-bids">${exclusive
        ? `<p class="fa-muted">Exclusive window: no other team may bid until free agency opens.</p>`
        : bids.length ? `<ol>${bids.map((offer, index) => {
          const team = teamLabel(offer.team_id || offer.team_abbrev || "");
          const logo = teamLogoSrc(team);
          const interest = Number(offer.interest_score || 0);
          const ready = Number.isFinite(bar) && interest >= bar;
          return `<li class="${index === 0 ? "is-leading" : ""}">${globalThis.ContractTalks?.rivalMarkup?.(team, globalThis.ContractTalks.interestLevel(interest, bar), () => logo) || escapeHtml(team)}<small>${index === 0 ? (ready ? "Leading · ready to sign" : "Leading") : `Day ${escapeHtml(offer.day || 1)}`}</small></li>`;
        }).join("")}</ol><p class="fa-muted">He settles rival bids at the end of each day: the best bid signs once its interest reaches today's bar. Your offer is judged the same way, on the spot: it must reach that bar and beat the leading bid.</p>` : `<p class="fa-muted">No rival bids yet.</p>`}</div>
      ${history.length || lastResult ? `<div class="fa-builder-history"><h4>Your Offers To Him</h4><ol>${[
        ...(lastResult ? [lastResult] : []),
        ...history.filter((row) => !lastResult || row.date !== lastResult.date || Number(row.aav_millions) !== Number(lastResult.aav_millions)),
      ].slice(0, 4).map((row) => `<li><span>${escapeHtml(String(row.date || "").slice(5))}</span><strong>${money(row.aav_millions)} × ${escapeHtml(row.years || 1)}${row.guaranteed === false ? " non-gtd" : ""}</strong><em class="${row.accepted ? "is-yes" : "is-no"}">${escapeHtml(row.accepted ? "Signed" : row.decision === "retirement_risk" ? "Declined: retiring" : row.decision === "blocked" ? "Blocked" : `Declined${row.needed_millions ? ` · needed ${money(row.needed_millions)}` : ""}`)}</em></li>`).join("")}</ol></div>` : ""}
`;
  const body = { pay: `${sheet ? freeAgencyOfferSheetMarkup(player, draft, preview) : ""}<div data-fa-slot="pay">${freeAgencyPayMarkup(preview, sheet?.blocked_reason)}</div>`, bids: bidsMarkup, cap: freeAgencyCapSheetMarkup(room), other };
  return `<div class="extension-page-layout" data-free-agency-builder data-fa-builder-player="${escapeAttr(player.id)}" aria-label="Contract offer for ${escapeAttr(player.name)}">
      <div class="fa-panel fa-builder ext-builder">
        <div class="fa-builder-scroll">
          <section class="approved-card-panel fa-builder-market"><header>What He Wants${exclusive ? "" : `<button type="button" class="ui-command fa-star signing-star${shortlisted ? " is-active" : ""}" data-fa-shortlist="${escapeAttr(player.id)}" aria-pressed="${shortlisted}">${shortlisted ? "★ Shortlisted" : "☆ Shortlist"}</button>`}</header><dl>
            <div title="His market ask per season: what rival teams bid against. It moves each day."><dt>Market ask ${info}</dt><dd><strong>${money(player.ask_millions)}</strong>${freeAgencyAskChange(player.ask_change_millions)}</dd></div>
            <div class="signing-floor" data-fa-slot="floor">${freeAgencyFloorMarkup(player, preview)}</div>
            <div title="${safe >= 5 ? "The league maximum" : "He plans to retire after that"}"><dt>Longest deal ${info}</dt><dd><strong>${safe >= 5 ? "5 years" : safe < 1 ? "None" : `${safe} year${safe === 1 ? "" : "s"}`}</strong></dd></div>
          </dl></section>
          <section class="approved-card-panel fa-builder-offer"><header>Your Offer</header>
            <div class="fa-offer-field fa-offer-salary" title="${escapeAttr(limit)}">
              <label for="faOfferAav"><small>Salary per season ${info}</small></label>
              <span class="money-input"><b>$</b><input id="faOfferAav" type="number" inputmode="decimal" min="${minimum.toFixed(1)}" max="${maximum.toFixed(1)}" step="0.1" value="${preview.aav.toFixed(1)}" data-fa-offer-aav aria-describedby="faOfferAavHelp"><b>M</b></span>
              <div class="salary-track"><input type="range" min="${minimum.toFixed(1)}" max="${maximum.toFixed(1)}" step="0.1" value="${preview.aav.toFixed(1)}" data-fa-offer-range aria-label="Salary per season, in millions" />
                ${salaryMarksMarkup([
                  ...(Number.isFinite(preview.floorOffer) ? [{ label: "His price", value: preview.floorOffer, attr: "data-fa-offer-set", title: `What he signs for from you: ${money(preview.floorOffer)}` }] : []),
                  { label: "Market ask", value: Number(player.ask_millions), attr: "data-fa-offer-set", title: `His market ask: ${money(player.ask_millions)}` },
                  { label: "Minimum", value: minimum, attr: "data-fa-offer-set", title: `His minimum: ${money(minimum)}` },
                ])}</div>
              <small id="faOfferAavHelp" class="ext-hint">${escapeHtml(limit)}</small>
            </div>
            <div class="fa-offer-pair"><div class="fa-offer-field"><small id="faOfferYearsLabel">Years</small><div class="fa-segmented" role="radiogroup" aria-labelledby="faOfferYearsLabel">${[1, 2, 3, 4, 5].map((years) => radio("years", years, String(years), preview.years === years, years > preview.maxYears || years < (preview.minYears || 1), sheet && (years > preview.maxYears || years < preview.minYears) ? `An offer sheet runs ${preview.minYears} to ${preview.maxYears} seasons` : years > preview.maxYears ? "Only a team with full Bird rights can offer a fifth year" : years > safe ? `He plans to retire after ${safe} season${safe === 1 ? "" : "s"}; he refuses ${years} years` : "")).join("")}</div></div>
              <div class="fa-offer-field" title="${escapeAttr(guaranteeWords)}"><small id="faOfferGuaranteeLabel">Guarantee ${info}</small><div class="fa-segmented" role="radiogroup" aria-labelledby="faOfferGuaranteeLabel">${radio("guarantee", "true", "Guaranteed", preview.guaranteed)}${radio("guarantee", "false", "Non-guaranteed", !preview.guaranteed, Boolean(sheet), sheet ? "Offer sheets are fully guaranteed" : "")}</div>
                <p class="fa-offer-note ext-hint">${escapeHtml(guaranteeWords)}</p></div></div>
            <div class="fa-offer-pair"><div class="fa-offer-field"><small id="faOfferPathLabel">Salary path</small><div class="fa-segmented" role="radiogroup" aria-labelledby="faOfferPathLabel" data-fa-path-group>${pathButtons}</div></div>
              <div class="fa-offer-field"><small id="faOfferOptionLabel">Option on the last season</small><div class="fa-segmented" role="radiogroup" aria-labelledby="faOfferOptionLabel" data-fa-option-group>${optionButtons}</div></div></div>
            <div class="fa-offer-field signing-route" title="${escapeAttr(routeWords)}"><label for="faOfferRoute"><small>How you pay ${info}</small></label><select id="faOfferRoute" data-fa-offer-route aria-describedby="faOfferRouteHelp"><option value="">Best legal way</option>${routes.map((row) => `<option value="${escapeAttr(row.route)}" ${draft.route === row.route ? "selected" : ""}>${escapeHtml(row.short)}</option>`).join("")}</select><p id="faOfferRouteHelp" class="fa-offer-note ext-hint">${routeWords}</p></div>
            <p class="fa-offer-note fa-offer-options ext-hint" data-fa-offer-shape>${escapeHtml(freeAgencyShapeNote(preview, draft))}</p>
          </section>
        </div>
        <div data-fa-slot="verdict">${freeAgencyVerdictMarkup(preview)}</div>
        <footer class="fa-builder-foot" data-fa-offer-foot>${freeAgencyOfferFootMarkup(player, preview, { legal, open, exclusive })}</footer>
      </div>
      <div class="extension-page-impact" data-signing-open="${view}">
        <section class="approved-card-panel fa-offer-cap ext-cap" data-fa-slot="cap">${freeAgencyCapTableMarkup(preview)}</section>
        <section class="approved-card-panel extension-analysis signing-more"><header><span data-signing-title>${FREE_AGENCY_SIGNING_TITLES[view]}</span><div class="extension-analysis-tabs" role="tablist" aria-label="More about this offer">${views.map(([key, label]) => `<button type="button" role="tab" data-signing-tab="${key}" aria-selected="${key === view}">${label}${count[key] ? ` · ${count[key]}` : ""}</button>`).join("")}</div></header>
          ${views.map(([key]) => `<div class="signing-view" data-signing-view="${key}"${key === view ? "" : " hidden"}>${body[key]}</div>`).join("")}
        </section>
      </div>
    </div>`;
}

// FA-REAL slice 4: the other ways to add a player: a two-way contract, a camp deal (Exhibit 10), a sign-and-trade.
// Every button shows the engine's own eligibility answer (two_way, camp, sign_and_trade).
function freeAgencyOtherDealsMarkup(player, room = state.data.freeagency || {}) {
  const edge = player.roster_edge;
  if (!edge) return "";
  const legal = clipboardLegalActions().has("free_agent_signings") || ["offseason", "training_camp", "preseason"].includes(String(state.home?.save?.phase || ""));
  const tw = edge.two_way || {};
  const camp = edge.camp || {};
  const snt = edge.sign_and_trade || {};
  const twoWay = `<div class="fa-edge-row"><div><strong>Two-way contract</strong><small>${escapeHtml(tw.ok
    ? `${money(tw.pay_millions)} this season, outside the salary cap; up to 50 NBA games; he doesn't take one of your 15 spots.`
    : (tw.reason || "Not available."))}</small></div>
    ${legal ? `<span class="fa-edge-buttons"><button type="button" class="ui-command" data-fa-two-way="1" ${tw.ok ? "" : "disabled"}>Sign: 1 season</button>${tw.two_years ? `<button type="button" class="ui-command" data-fa-two-way="2">2 seasons</button>` : ""}</span>` : ""}</div>`;
  const campRow = `<div class="fa-edge-row"><div><strong>Camp invite (Exhibit 10)</strong><small>${escapeHtml(camp.ok
    ? `One season at his minimum (${money(camp.salary_millions)}), not guaranteed. Cut him before opening night and he can join your G League affiliate for up to ${money((camp.bonus || 0) / 1e6)}; or move him to a two-way.`
    : (camp.reason || "Not available."))}</small></div>
    ${legal ? `<span class="fa-edge-buttons"><button type="button" class="ui-command" data-fa-camp-invite ${camp.ok ? "" : "disabled"}>Invite to camp</button></span>` : ""}</div>`;
  const sntRow = snt.available ? `<div class="fa-edge-row"><div><strong>Sign-and-trade</strong><small>${escapeHtml(snt.role === "sender"
    ? "You re-sign him with your rights and trade him at once to the team he wants to join, and get something back instead of losing him for nothing."
    : `${snt.rights_abbrev} holds his rights: they re-sign him and trade him to you. You send back salary (if you're over the cap) and a pick; you become hard-capped at the first apron.`)}</small></div>
    <span class="fa-edge-buttons"><button type="button" class="ui-command" data-fa-snt-open>${snt.role === "sender" ? "Find a partner" : `Ask ${escapeHtml(snt.rights_abbrev)}`}</button></span></div>
    ${state.signAndTrade?.player_id === String(player.id) ? freeAgencySignAndTradeMarkup(player, room) : ""}` : "";
  return `<section class="approved-card-panel fa-builder-edge" data-fa-edge>${twoWay}${campRow}${sntRow}</section>`;
}

function freeAgencySignAndTradeMarkup(player, room) {
  const st = state.signAndTrade || {};
  const options = st.options || {};
  if (st.loading) return `<div class="fa-snt"><p class="fa-muted">Checking the rules…</p></div>`;
  if (options.available === false) return `<div class="fa-snt"><p class="fa-muted">${escapeHtml(options.reason || "")}</p></div>`;
  const verdict = (terms, answer) => {
    if (!terms) return "";
    const lines = [...(terms.problems || []).map((t) => `<li class="is-no">${escapeHtml(t)}</li>`), ...(terms.notes || []).map((t) => `<li>${escapeHtml(t)}</li>`)];
    const schedule = (terms.schedule || []).map((row) => `${shortSeasonLabel(row.season)} ${money(row.salary / 1e6)}`).join(" · ");
    return `<div class="fa-snt-verdict ${terms.ok && answer?.ok ? "is-ok" : "is-no"}"><p><b>${terms.ok ? (answer?.ok ? "Legal, and everyone agrees." : `Legal, but ${escapeHtml(answer?.reason || "")}`) : "Not legal:"}</b>${schedule ? ` ${escapeHtml(schedule)}` : ""}</p><ul>${lines.join("")}</ul></div>`;
  };
  if (options.role === "sender") {
    const rows = (options.receivers || []).map((row) => `<li class="${row.ok ? "is-ok" : ""}"><b>${escapeHtml(row.abbrev)}</b><span>${escapeHtml(row.ok ? `${money(row.salary_millions)} × ${row.years}${(row.outgoing_ids || []).length ? `, they send ${(row.outgoing_ids || []).length} player${(row.outgoing_ids || []).length === 1 ? "" : "s"} back` : ""}${(row.pick_ids || []).length ? " and a second-round pick" : ""}` : (row.problems || [])[0] || "Not legal")}</span>${row.ok ? `<button type="button" class="ui-command" data-fa-snt-propose="${escapeAttr(row.team_id)}">Propose</button>` : ""}</li>`).join("");
    return `<div class="fa-snt"><p class="fa-muted">Teams he'd join, at his ask (${money(options.ask_millions)} a year, ${options.years} years, 5% raises, first year guaranteed):</p><ol class="fa-snt-teams">${rows || "<li>No team he wants can take him.</li>"}</ol>${verdict(st.terms, st.answer)}</div>`;
  }
  const picked = new Set(st.outgoing || []);
  const bench = options.bench || [];
  return `<div class="fa-snt"><p class="fa-muted">${escapeHtml(options.sender_abbrev || "")} re-signs him for ${money(options.ask_millions)} × ${options.years} years and trades him to you. Over the cap, you send salary back:</p>
    <div class="fa-snt-players">${bench.map((row) => `<label><input type="checkbox" data-fa-snt-out="${escapeAttr(row.player_id)}" ${picked.has(String(row.player_id)) ? "checked" : ""}> ${escapeHtml(row.name || "")} <small>${money(row.salary_millions)}</small></label>`).join("") || "<small>No player you can trade.</small>"}</div>
    ${options.pick_id ? `<label class="fa-snt-pick"><input type="checkbox" data-fa-snt-pick ${st.pick ? "checked" : ""}> Add our next second-round pick</label>` : ""}
    <span class="fa-edge-buttons"><button type="button" class="ui-command" data-fa-snt-check>Check the rules</button><button type="button" class="ui-command" data-fa-snt-submit ${st.terms?.ok && st.answer?.ok ? "" : "disabled"}>Make the deal</button></span>
    ${verdict(st.terms, st.answer)}</div>`;
}

async function freeAgencySignAndTrade(player, step, extra = {}) {
  const st = state.signAndTrade = (state.signAndTrade?.player_id === String(player.id) ? state.signAndTrade : { player_id: String(player.id) });
  const rerender = () => refreshFreeAgencyPanels({ builder: true });
  if (step === "open") {
    st.loading = true; rerender();
    const result = await action("sign_and_trade_options", { ...savePayload(), team: userTeam(), player_id: player.id });
    st.loading = false;
    st.options = result.options || { available: false, reason: result.reason };
    rerender();
    return;
  }
  const options = st.options || {};
  const payload = {
    ...savePayload(), team: userTeam(), player_id: player.id,
    salary_millions: options.ask_millions, years: options.years,
  };
  if (options.role === "sender") {
    const row = (options.receivers || []).find((r) => r.team_id === extra.receiver) || {};
    Object.assign(payload, { sender: state.data.freeagency?.team?.id, receiver: extra.receiver, outgoing_ids: row.outgoing_ids || [], pick_ids: row.pick_ids || [] });
  } else {
    Object.assign(payload, { sender: options.sender ? undefined : undefined, receiver: state.data.freeagency?.team?.id, outgoing_ids: st.outgoing || [], pick_ids: st.pick && st.pick_id ? [st.pick_id] : [] });
  }
  if (step === "check" || (options.role === "sender" && step === "propose" && !extra.confirmed)) {
    const result = await action("sign_and_trade_quote", payload);
    st.terms = result.terms; st.answer = result.answer;
    rerender();
    if (!(step === "propose" && result.terms?.ok && result.answer?.ok)) return;
    const words = (result.terms.schedule || []).map((row) => `${row.season}: ${money(row.salary / 1e6)}`).join("\n");
    if (!await askConfirm(`Sign-and-trade ${player.name} to ${teamLabel(extra.receiver)}?\n\n${words}\n\n${(result.terms.notes || []).join("\n")}`)) return;
  } else if (step === "submit") {
    if (!await askConfirm(`Make the sign-and-trade for ${player.name}? It is official at once.\n\n${(st.terms?.notes || []).join("\n")}`)) return;
  }
  const done = await action("sign_and_trade_submit", payload);
  if (done.status !== "executed") {
    st.terms = done.terms || st.terms; st.answer = done.answer || { ok: false, reason: done.reason };
    showToast(done.reason || done.answer?.reason || "The sign-and-trade did not happen.", true);
    rerender();
    return;
  }
  state.signAndTrade = null;
  closeSigningCards(player.id);
  showToast(`Sign-and-trade done: ${player.name}.`);
  const room = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
  await refreshDashboardAfterPhaseMutation("freeagency", room);
}

async function freeAgencyRosterEdgeSign(player, kind, years = 1) {
  const words = kind === "camp" ? `Invite ${player.name} to camp on an Exhibit 10 deal (one season at his minimum, not guaranteed)?`
    : `Sign ${player.name} to a ${years}-season two-way contract (outside the salary cap and your 15 spots)?`;
  if (!await askConfirm(words)) return;
  const result = await action(kind === "camp" ? "camp_invite" : "two_way_sign", { ...savePayload(), team: userTeam(), player_id: player.id, years });
  if (!result || result.status !== "signed") {
    showToast(result?.reason || "Not allowed.", true);
    return;
  }
  showToast(kind === "camp" ? `${player.name} invited to camp` : `${player.name} signed to a two-way contract`);
  state.selectedFreeAgent = null;
  closeSigningCards(player.id);
  const room = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
  await refreshDashboardAfterPhaseMutation("freeagency", room);
}

// FA-REAL slice 3: the offer-sheet terms for another team's restricted free agent (offer_sheets.sheet_terms).
function freeAgencyOfferSheetMarkup(player, draft, preview) {
  const sheet = player.offer_sheet || {};
  const quoted = preview.quote?.offer_sheet;
  const backload = sheet.arenas ? `<div class="fa-offer-field"><small id="faOfferShapeLabel">Shape</small><div class="fa-segmented" role="radiogroup" aria-labelledby="faOfferShapeLabel">
      <button type="button" role="radio" aria-checked="${!draft.backload}" class="${draft.backload ? "" : "is-active"}" data-fa-offer-backload="0">Even raises</button>
      <button type="button" role="radio" aria-checked="${Boolean(draft.backload)}" class="${draft.backload ? "is-active" : ""}" data-fa-offer-backload="1" title="Year one at the full mid-level, year two 5% more, then a jump in year three (needs cap room for the average)">Year-3 jump</button></div>
      <p class="fa-offer-note">He has ${escapeHtml(sheet.years_of_service)} year${Number(sheet.years_of_service) === 1 ? "" : "s"} in the league: year one can't pass ${money(sheet.first_year_limit_millions)} (the Arenas rule). With the jump you count the average each year; ${escapeHtml(player.restricted?.team_abbrev || "his team")} would count the real salaries.</p></div>` : "";
  const schedule = quoted?.salaries_millions?.length ? `<p class="fa-offer-note"><b>Salary by year:</b> ${quoted.salaries_millions.map((v) => money(v)).join(" · ")}${quoted.backloaded ? ` · you count ${money(quoted.bidder_charges_millions[0])} each year` : ""}</p>` : "";
  return `<div class="fa-offer-sheet" data-fa-offer-sheet>
      <p class="fa-offer-note fa-offer-sheet-words"><b>Offer sheet.</b> ${escapeHtml(sheet.words || "")}</p>
      <p class="fa-offer-note">His qualifying offer: ${money(sheet.qualifying_offer_millions)}. He signs a sheet from ${money(sheet.want_millions)} a year today.</p>
      ${backload}${schedule}
      ${sheet.blocked_reason ? `<p class="fa-offer-note fa-pay-blocked">${escapeHtml(sheet.blocked_reason)}</p>` : ""}
    </div>`;
}

function freeAgencyVerdictMarkup(preview) {
  const verdict = preview.verdict;
  const meter = clampNumber(preview.ratio * 100, 0, 150);
  // A no within a tenth of his price is amber and says so, as on the extension page. It is still a no.
  const close = verdict.tone === "no" && !preview.offerSheet && Number(preview.ratio) >= 0.9 && Number(preview.ratio) < 1;
  return `<section class="approved-card-panel fa-offer-verdict ext-verdict fa-verdict-${verdict.tone}${close ? " is-close" : ""}" role="status" aria-live="polite">
      <header>Will He Sign?</header>
      <div class="fa-verdict-line" title="${escapeAttr(verdict.detail)}"><strong>${escapeHtml(close ? "Close, but he says no" : verdict.headline)}</strong> <i class="ext-info" aria-hidden="true">i</i><span class="ext-hint">${escapeHtml(verdict.detail)}</span></div>
      ${Number.isFinite(preview.floor) ? `<div class="fa-verdict-meter" title="Your salary against the salary he needs from you (100% signs)"><i><b style="width:${meter / 1.5}%"></b><u style="left:${100 / 1.5}%"></u></i><em>${Math.round(preview.ratio * 100)}% of his price</em></div>` : ""}
    </section>`;
}

function freeAgencyCapTableMarkup(preview) {
  const rows = preview.seasons.map((row, index) => {
    const tone = row.apronRoom < 0 ? "is-hard" : row.taxRoom < 0 ? "is-tax" : "";
    return `<tr class="${row.salary ? "has-offer" : ""} ${tone}">
      <th scope="row"${index === 0 ? ` title="The signing is checked against this season; its cap payroll includes ${escapeAttr(money(row.holds))} of cap holds"` : ""}>${escapeHtml(shortSeasonLabel(row.season))}${index === 0 ? "*" : ""}</th>
      <td>${money(row.payroll)}</td>
      <td>${row.salary ? `+${money(row.charge)}` : `<span class="fa-muted">—</span>`}</td>
      <td><strong>${money(row.after)}</strong></td>
      <td class="${row.capRoom < 0 ? "is-negative" : ""}">${signedMoney(row.capRoom)}</td>
      <td class="${row.taxRoom < 0 ? "is-negative" : ""}">${signedMoney(row.taxRoom)}</td>
      <td class="${row.apronRoom < 0 ? "is-negative" : ""}">${signedMoney(row.apronRoom)}</td>
    </tr>`;
  }).join("");
  return `<header>Cap Position With This Offer <i class="ext-info" aria-hidden="true" title="${escapeAttr(`${preview.seasons[0] ? shortSeasonLabel(preview.seasons[0].season) : "Next season"} payroll counts cap holds for your unsigned free agents and a minimum charge for each empty spot below 12; later seasons count signed contracts only.`)}">i</i></header>
      <table class="fa-cap-table ext-cap-table" aria-label="Payroll by season with this offer">
        <colgroup><col style="width:12%"><col style="width:15%"><col style="width:13%"><col style="width:15%"><col style="width:15%"><col style="width:15%"><col style="width:15%"></colgroup>
        <thead><tr><th scope="col">Season</th><th scope="col" title="Cap payroll: signed salaries, dead money and, this season, cap holds and empty-spot charges">Payroll</th><th scope="col" title="What this contract counts on the cap that season">Offer</th><th scope="col" title="Tax payroll after this offer (signed salaries and dead money)">After</th><th scope="col" title="Cap room after this offer">Cap room</th><th scope="col" title="Room under the luxury tax after this offer">Tax room</th><th scope="col" title="Room under the first apron after this offer">1st apron</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="7" class="fa-empty">No cap seasons available.</td></tr>`}</tbody>
      </table>
      <p class="fa-muted ext-hint">* ${escapeHtml(preview.seasons[0] ? shortSeasonLabel(preview.seasons[0].season) : "Next season")} payroll counts cap holds for your unsigned free agents and a minimum charge for each empty spot below 12; later seasons count signed contracts only.</p>`;
}

function freeAgencyPayMarkup(preview, said = "") {
  const quote = preview.quote;
  const paidWith = !quote ? `<p class="fa-muted fa-pay-pending">Checking how you can pay…</p>` : quote.ok
    ? `<dl class="fa-pay-terms">
        <div><dt>Paid with</dt><dd><strong>${escapeHtml(quote.label || "")}</strong></dd></div>
        <div><dt>Salary by year</dt><dd>${quote.schedule.map((row) => `<span title="${escapeAttr(row.cap_charge_millions !== row.salary_millions ? `Counts ${money(row.cap_charge_millions)} on the cap: the league pays the rest of a veteran's one-year minimum` : "")}">${escapeHtml(shortSeasonLabel(row.season))} ${money(row.salary_millions)}</span>`).join(" · ")}<small>${escapeHtml(money(quote.total_millions))} total${Number(quote.raise_pct) > 0 ? `, ${quote.raise_pct}% raises` : Number(quote.raise_pct) < 0 ? `, ${-quote.raise_pct}% decreases` : ", flat"}${preview.terms?.option && preview.terms.option !== "none" ? `, ${CONTRACT_OPTION_LABELS[preview.terms.option].toLowerCase()} on ${escapeHtml(shortSeasonLabel(quote.schedule[quote.schedule.length - 1]?.season || ""))}` : ""}</small></dd></div>
        ${quote.locks ? `<div><dt>Locks in</dt><dd class="${quote.hard_cap ? "fa-pay-lock" : ""}">${escapeHtml(quote.locks)}</dd></div>` : ""}
        <div><dt>Tradable from</dt><dd>${escapeHtml(formatWrittenDate(quote.trade_eligible_date) || quote.trade_eligible_date || "—")}</dd></div>
      </dl>`
    : freeAgencyBlockedMarkup(quote, said);
  return paidWith;
}

// No legal way to pay: the headline once, then one line per way. The game's message repeats every way's reason after
// its first sentence, so only that sentence heads the list when the list is there.
function freeAgencyBlockedMarkup(quote, said = "") {
  const rows = (quote.routes || []).filter((row) => row.reason && row.route !== "bird" || row.ok);
  const full = String(quote.message || "No legal way to pay this.");
  const repeats = rows.some((row) => row.reason && full.includes(`${row.short}: ${row.reason}`));
  const message = repeats ? full.split(/(?<=\.)\s/)[0] : full;
  return `${said && message === said ? "" : `<p class="fa-pay-blocked">${escapeHtml(message)}</p>`}<ul class="fa-pay-routes">${rows.map((row) => `<li class="${row.ok ? "is-ok" : ""}"><b>${escapeHtml(row.short)}</b> ${escapeHtml(row.ok ? "would work" : row.reason)}</li>`).join("")}</ul>`;
}

// FA-REAL: your books as the cap ledger sees them, with the holds you can renounce (before/after room shown).
function freeAgencyCapSheetMarkup(room = state.data.freeagency || {}) {
  const ledger = room.cap_ledger || {};
  const now = ledger.current;
  if (!now) return "";
  const line = (label, value, title = "") => `<div${title ? ` title="${escapeAttr(title)}"` : ""}><dt>${escapeHtml(label)}</dt><dd>${value}</dd></div>`;
  const order = ["non_taxpayer_mle", "taxpayer_mle", "room_mle", "bi_annual"];
  const exceptions = Object.entries(now.exceptions || {}).sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)).map(([key, row]) => `<tr class="${row.available ? "" : "is-off"}">
      <th scope="row">${escapeHtml(row.short)}</th><td>${money(row.amount_millions)}</td><td><strong>${money(row.balance_millions)}</strong></td><td>${escapeHtml(row.max_years)} yr</td>
      <td title="${escapeAttr(row.reason || (row.hard_cap ? `Using it hard-caps you at the ${row.hard_cap === "first_apron" ? "first" : "second"} apron for the season` : "No hard cap"))}">${escapeHtml(row.available ? (row.hard_cap ? `Hard-caps at ${row.hard_cap === "first_apron" ? "1st" : "2nd"} apron` : "Available") : (row.reason || "Not available"))}</td></tr>`).join("");
  const holds = (now.holds || []).map((hold) => `<tr>
      <th scope="row">${escapeHtml(hold.name || hold.player_id)}</th><td>${escapeHtml(String(hold.kind || "").replace("_bird", " Bird").replace(/^./, (c) => c.toUpperCase()))}</td>
      <td>${money(hold.amount_millions)}</td>
      <td>${hold.renounce ? signedMoney(hold.renounce.cap_room_after_millions) : "—"}</td>
      <td>${hold.renounce ? `<button type="button" class="ui-command" data-fa-renounce="${escapeAttr(hold.player_id)}" title="${escapeAttr(hold.renounce.loses)}">Renounce</button>` : ""}</td></tr>`).join("");
  return `<section class="approved-card-panel fa-cap-sheet" data-fa-cap-sheet aria-label="Your cap sheet ${escapeAttr(shortSeasonLabel(ledger.season))}">
    <dl class="fa-cap-lines">
      ${line("Signed salaries", money(now.signed_millions))}
      ${line("Dead money", money(now.dead_millions))}
      ${line("Cap holds", money(now.holds_millions), ledger.words?.hold || "")}
      ${line("Empty-spot charges", `${money(now.roster_charge_millions)}${now.empty_roster_spots ? ` <small>${escapeHtml(now.empty_roster_spots)} spot${now.empty_roster_spots === 1 ? "" : "s"}</small>` : ""}`)}
      ${line("Cap payroll", `<strong>${money(now.cap_payroll_millions)}</strong> <small>cap ${money(now.salary_cap_millions)}</small>`)}
      ${line("Cap room", `<strong class="${Number(now.cap_room_millions) < 0 ? "is-negative" : ""}">${signedMoney(now.cap_room_millions)}</strong>`, ledger.words?.cap_room || "")}
      ${line("Under the tax", signedMoney(now.room_under_tax_millions), `Tax line ${money(now.tax_line_millions)}`)}
      ${line("Under 1st / 2nd apron", `${signedMoney(now.room_under_first_apron_millions)} / ${signedMoney(now.room_under_second_apron_millions)}`, `Aprons ${money(now.first_apron_millions)} and ${money(now.second_apron_millions)}`)}
      ${line("Hard cap", now.hard_cap ? `<strong class="is-negative">${escapeHtml(now.hard_cap.words)} (${money(now.hard_cap.amount_millions)})</strong> <small>after ${escapeHtml(now.hard_cap.trigger || "an earlier move")}</small>` : "None this season", ledger.words?.hard_cap || "")}
    </dl>
    <table class="fa-cap-table fa-exception-table" aria-label="Exceptions this season">
      <colgroup><col style="width:28%"><col style="width:14%"><col style="width:14%"><col style="width:10%"><col style="width:34%"></colgroup>
      <thead><tr><th scope="col" title="${escapeAttr(ledger.words?.mid_level || "")}">Exception</th><th scope="col">Budget</th><th scope="col">Left</th><th scope="col">Years</th><th scope="col">Status</th></tr></thead>
      <tbody>${exceptions}</tbody>
    </table>
    <table class="fa-cap-table fa-hold-table" aria-label="Cap holds">
      <colgroup><col style="width:32%"><col style="width:18%"><col style="width:15%"><col style="width:17%"><col style="width:18%"></colgroup>
      <thead><tr><th scope="col">Cap hold</th><th scope="col">Rights</th><th scope="col">Hold</th><th scope="col" title="Your cap room if you renounce this hold">Room after</th><th scope="col"></th></tr></thead>
      <tbody>${holds || `<tr><td colspan="5" class="fa-empty">No cap holds: you hold no unsigned free agents' rights.</td></tr>`}</tbody>
    </table>
  </section>`;
}

function freeAgencyOfferFootMarkup(player, preview, { legal = true, open = true, exclusive = false } = {}) {
  const reason = !legal || !open ? (exclusive ? "" : "Signings are closed right now.") : "";
  const disabled = !legal || !open || !preview.canSubmit;
  const label = preview.offerSheet ? "Sign Offer Sheet" : preview.accepts ? `${exclusive ? "Re-sign" : "Sign"} for ${money(preview.aav)} × ${preview.years}` : "Make Offer";
  const paid = preview.quote?.ok ? `paid with ${preview.quote.label}` : preview.quote ? "no legal way to pay" : "checking how you pay";
  return `<div><strong>${escapeHtml(money(preview.aav))} first year × ${escapeHtml(preview.years)} yr${preview.years === 1 ? "" : "s"} · ${escapeHtml(money(preview.total))} total</strong><span>${escapeHtml(reason || `${preview.guaranteed ? "Guaranteed" : "Non-guaranteed"} · ${paid} · ${preview.verdict.headline.toLowerCase()}`)}</span></div>
    <button type="button" class="ui-command fa-submit extension-submit${preview.accepts && !disabled ? " is-ready" : ""}" data-fa-submit-offer="${escapeAttr(player.id)}" ${disabled ? "disabled" : ""}>${escapeHtml(label)}</button>`;
}

// ---- Signing wire --------------------------------------------------------------------------------------------------

function freeAgencyWireKind(kind) {
  if (FREE_AGENCY_SIGNING_KINDS.has(String(kind || ""))) return "signing";
  if (String(kind || "") === "trade") return "trade";
  return "other";
}

function sentenceCase(text) { const value = String(text || ""); return value.charAt(0).toUpperCase() + value.slice(1); }

function freeAgencySigningWirePanel(room = state.data.freeagency || {}) {
  const userId = room.team?.id || "";
  const filter = state.freeAgencyWireFilter || "all";
  const moves = (room.league_moves || room.recent_signings?.map((event) => ({
    date: event.date, kind: event.kind, headline: event.headline, team_ids: event.team_ids || [],
    player_name: event.details?.player_name, aav_millions: event.details?.aav_millions, years: event.details?.years,
  })) || []);
  const visible = moves.filter((move) => filter === "all" || (filter === "ours" ? (move.team_ids || []).includes(userId) : freeAgencyWireKind(move.kind) === filter));
  const offers = room.active_offers || [];
  const contested = new Set(offers.map((offer) => String(offer.player_id || ""))).size;
  const ready = (room.candidates || []).filter((player) => freeAgencyMood(player).tone === "hot").length;
  const { exclusive } = freeAgencyRoomState(room);
  const filters = [["all", "All"], ["signing", "Signings"], ["trade", "Trades"], ["ours", "Ours"]];
  return `<section class="fa-panel fa-wire" data-free-agency-wire aria-label="Signing wire">
    <header class="fa-wire-head">
      <p>${exclusive ? "Exclusive window: no outside bids yet" : `${escapeHtml(offers.length)} live bid${offers.length === 1 ? "" : "s"} on ${escapeHtml(contested)} player${contested === 1 ? "" : "s"} · ${escapeHtml(ready)} ready to sign`}</p>
      <div class="fa-scope" role="radiogroup" aria-label="Which moves">${filters.map(([value, label]) => `<button type="button" role="radio" aria-checked="${filter === value}" class="${filter === value ? "is-active" : ""}" data-fa-wire-filter="${value}">${label}</button>`).join("")}</div>
    </header>
    <ol class="fa-wire-list">${visible.map((move) => {
      const kind = freeAgencyWireKind(move.kind);
      const teams = (move.team_ids || []).map((id) => teamLabel(id)).filter(Boolean);
      const ours = (move.team_ids || []).includes(userId);
      const logos = teams.slice(0, 2).map((team) => teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="${escapeAttr(team)} logo" />` : `<b>${escapeHtml(team)}</b>`).join("");
      const title = kind === "signing" ? (move.player_name || String(move.headline || "").split(" signs")[0]) : kind === "trade" ? `Trade · ${teams.join(" / ")}` : rowLabel(move.kind);
      const terms = kind === "signing" && move.aav_millions
        ? `${teams[0] || ""} · ${money(move.aav_millions)}${move.years ? ` × ${move.years}` : ""}${move.years ? ` · ${money(Number(move.aav_millions) * Number(move.years))} total` : ""}`
        : String(move.headline || "").replace(/^Trade completed:\s*/, "");
      const when = freeAgencyWireDate(move.date, room.as_of_date);
      return `<li class="fa-wire-row fa-wire-${kind}${ours ? " is-ours" : ""}"><time datetime="${escapeAttr(when.date)}"${when.title ? ` title="${escapeAttr(when.title)}"` : ""}>${escapeHtml(when.label)}</time><span class="fa-wire-logos">${logos}</span><div><strong>${escapeHtml(title)}</strong><span title="${escapeAttr(move.headline || "")}">${escapeHtml(terms)}</span>${kind === "signing" && move.departure_text ? `<span class="fa-wire-why">${escapeHtml(sentenceCase(move.departure_text))}</span>` : ""}</div></li>`;
    }).join("") || `<li class="fa-empty">${moves.length ? "No moves of this kind yet." : "No league moves yet."}</li>`}</ol>
  </section>`;
}

// Wire dates: a move the game has already applied never shows a date after today (the engine records some offseason
// moves for 1 or 3 July while applying them when the re-signing window opens), and moves from another year say so.
function freeAgencyWireDate(value, today = "") {
  const recorded = String(value || "");
  const asOf = String(today || "");
  const date = asOf && recorded > asOf ? asOf : recorded;
  const label = !date ? "" : asOf && date.slice(0, 4) !== asOf.slice(0, 4)
    ? `${date.slice(5).replace("-", "/")}/${date.slice(2, 4)}`
    : date.slice(5).replace("-", "/");
  return { date, label, title: date !== recorded ? `Already done; recorded for ${recorded}` : "" };
}

function shortSeasonLabel(season) {
  const match = String(season || "").match(/(\d{4})-(\d{2,4})/);
  if (!match) return season || "—";
  return `${match[1].slice(-2)}-${match[2].slice(-2)}`;
}

function freeAgencyAskChange(value) {
  const change = Number(value || 0);
  if (!Number.isFinite(change) || Math.abs(change) < 0.05) return "";
  const direction = change > 0 ? "up" : "down";
  const arrow = change > 0 ? "▲" : "▼";
  return `<span class="ask-change ask-change-${direction}" title="${change > 0 ? "Up" : "Down"} ${money(Math.abs(change))} since yesterday"><span class="ask-change-arrows" aria-hidden="true"><i>${arrow}</i><i>${arrow}</i><i>${arrow}</i></span><b>${money(Math.abs(change))}</b></span>`;
}

// Mandatory roster cut-down: every player is kept unless you mark him Waive or Buy out. The counter shows the roster
// after your choices against the regular-season limit; "Release" stays disabled until enough players are marked, then
// asks for confirmation before anything is sent. Costs are the engine's own waiver and buyout quotes.
function cutdownChoicesFor(room = state.data.cutdown || {}) {
  const key = `${state.currentSave}:${room.date || ""}:${room.team?.id || ""}`;
  if (state.cutdownChoiceKey !== key) {
    state.cutdownChoiceKey = key;
    state.cutdownChoices = {};
  }
  const ids = new Set((room.players || []).filter((row) => row.can_waive !== false).map((row) => String(row.player_id)));
  for (const id of Object.keys(state.cutdownChoices || {})) if (!ids.has(id)) delete state.cutdownChoices[id];
  return state.cutdownChoices;
}

function cutdownReleaseCost(row, choice) {
  const quote = choice === "buyout" ? row.buyout : row.waiver;
  if (!quote || quote.unquantified) return null;
  const value = Number(choice === "buyout" ? quote.payout_millions : quote.remaining_cost_millions);
  return Number.isFinite(value) ? value : null;
}

function cutdownSelectionSummary(room, choices = {}) {
  const players = room?.players || [];
  const target = Number(room?.target_count || 15);
  const current = Number(room?.current_count ?? players.length);
  const releasing = players.filter((row) => ["waive", "buyout"].includes(choices[String(row.player_id)]));
  // FA-REAL slice 4: a camp deal or draft pick moved to a two-way place leaves the standard roster too.
  const moving = players.filter((row) => choices[String(row.player_id)] === "twoway");
  const required = Math.max(0, current - target);
  const costs = releasing.map((row) => cutdownReleaseCost(row, choices[String(row.player_id)]));
  const leaving = releasing.length + moving.length;
  return {
    current, target, required,
    releasing: releasing.length,
    moving: moving.length,
    names: [...releasing.map((row) => row.name || "Player"), ...moving.map((row) => `${row.name || "Player"} (to two-way)`)],
    after: current - leaving,
    remaining: Math.max(0, required - leaving),
    extra: Math.max(0, leaving - required),
    ready: leaving > 0 && leaving >= required,
    costMillions: costs.reduce((sum, value) => sum + (value ?? 0), 0),
    unknownCost: costs.some((value) => value === null),
  };
}

function cutdownContractCell(row) {
  const years = Object.entries(row.salary_by_year || {}).filter(([, value]) => value != null).sort(([a], [b]) => a.localeCompare(b));
  if (!years.length) return "—";
  const title = years.map(([season, value]) => `${season}: ${money(value)}`).join("\n");
  return `<span class="cutdown-contract" title="${escapeAttr(title)}"><strong>${escapeHtml(money(years[0][1]))}</strong><small>${years.length === 1 ? "this season" : `${years.length} seasons left`}</small></span>`;
}

// FA-REAL slice 4: this season's guarantee in plain words (the engine's contract), and the kind of deal.
function cutdownGuaranteeCell(row) {
  const words = row.guarantee?.words || "—";
  const tag = row.contract_kind === "camp" ? `<em class="cutdown-tag is-camp" title="Exhibit 10 camp deal: one season at his minimum, not guaranteed. Waive him before opening night and he can join your G League affiliate for a bonus; or move him to a two-way place.">Camp deal</em>`
    : row.contract_kind === "rookie" ? `<em class="cutdown-tag" title="This summer's draft pick: you may sign him to a two-way instead of his rookie deal before opening night.">Draft pick</em>` : "";
  return `<span class="cutdown-guarantee is-${escapeAttr(row.guarantee?.kind || "unknown")}">${tag}<small>${escapeHtml(words)}</small></span>`;
}

// Two-way places (taste deck round 3): rows of the opening-roster table itself, under a section row, with the same
// columns and buttons as the standard players above. Filled places: contract, "Two-way" as the guarantee, the NBA games
// used of the 50 in the cost column, Make standard / Release. Open places list the best free agents eligible right
// now (the engine's eligibility and the AI teams' preference order) with a Sign button.
function cutdownTwoWayRows(room, roleCell) {
  const view = room.roster || {};
  const rows = view.two_ways || [];
  const limit = Number(view.two_way_limit || 3);
  const editable = !state.hydrating;
  const face = (row) => `<span class="cutdown-player">${playerHeadshotMarkup(row, "roster-player-headshot") || playerHeadshotMarkup({is_prospect:true}, "roster-player-headshot")}<button type="button" class="cutdown-player-name" data-dashboard-player-card="${escapeAttr(row.player_id)}">${escapeHtml(row.name || "")}</button></span>`;
  const ovr = (row) => Number.isFinite(Number(row.overall)) ? `<b class="cutdown-ovr" style="color:${ratingInkColor(clampNumber((Number(row.overall) - 60) / 38 * 100, 0, 100))}">${Number(row.overall).toFixed(0)}</b>` : "—";
  const age = (row) => Number.isFinite(Number(row.age)) ? Math.round(Number(row.age)) : "—";
  const buttons = (list) => `<div class="cutdown-choice" role="group">${list.join("")}</div>`;
  const filled = rows.map((row) => {
    const convert = row.convert || {};
    const pct = Math.min(100, Math.round(100 * Number(row.active_games || 0) / Math.max(1, Number(row.active_limit || 50))));
    const pay = (row.seasons || [])[0];
    void pct;
    return `<tr class="cutdown-tw-row" title="${escapeAttr(`Two-way: active for ${row.active_games} of the ${row.active_limit} NBA games a two-way allows this season`)}">
      <th scope="row">${face(row)}</th><td>${escapeHtml(compactPos(row.position) || "—")}</td><td>${age(row)}</td><td>${ovr(row)}</td><td>${roleCell(row)}</td>
      <td>${pay ? `${money(pay.salary_millions)} × ${(row.seasons || []).length}` : "—"}</td>
      <td></td>
      <td><span class="cutdown-quote" title="Two-way pay sits outside the cap: releasing him leaves nothing on your books and opens the place.">${money(0)}</span></td>
      <td>${editable ? buttons([`<button type="button" data-two-way-convert="${escapeAttr(row.player_id)}" ${convert.ok ? "" : "disabled"} title="${escapeAttr(convert.ok ? `Convert to a standard minimum contract (${money(convert.salary_millions)} this season): he can play every game and in the playoffs.` : (convert.reason || ""))}">Make standard</button>`, `<button type="button" data-two-way-release="${escapeAttr(row.player_id)}">Release</button>`]) : ""}</td>
    </tr>`;
  });
  const open = Math.max(0, limit - rows.length);
  const candidates = open ? room.two_way_candidates || [] : [];
  const candidateRows = candidates.map((row) => `<tr class="cutdown-tw-row is-candidate">
      <th scope="row">${face(row)}</th><td>${escapeHtml(compactPos(row.position) || "—")}</td><td>${age(row)}</td><td>${ovr(row)}</td><td>${roleCell(row)}</td>
      <td>${money(row.pay_millions)} × 1</td><td></td><td>—</td>
      <td>${editable ? buttons([`<button type="button" class="is-sign" data-two-way-sign="${escapeAttr(row.player_id)}" title="Sign ${escapeAttr(row.name || "him")} to a one-season two-way contract: outside the cap and your 15 spots, up to 50 NBA games">Sign two-way</button>`]) : ""}</td>
    </tr>`);
  const section = `<tr class="cutdown-section-row"><th scope="rowgroup" colspan="9"><span>Two-way places · ${escapeHtml(rows.length)} / ${escapeHtml(limit)}${open ? ` · ${open} open` : ""}</span><details class="cutdown-details"><summary>Details</summary><p>Two-way players sit outside your 15 standard spots and the salary cap. Each can be active for up to 50 NBA games a season; convert one to a standard contract before the last regular-season game to keep him for the playoffs.${open && candidates.length ? " The free agents listed can be signed into an open place now." : open ? " No free agent is eligible for a two-way right now." : ""}</p></details></th></tr>`;
  return section + filled.join("") + candidateRows.join("");
}

function cutdownQuoteCell(row, kind) {
  const quote = kind === "buyout" ? row.buyout : row.waiver;
  if (!quote) return "—";
  if (quote.unquantified) return `<span class="cutdown-quote" title="The contract's protection is unknown, so the cost cannot be quoted.">Unknown</span>`;
  const cost = kind === "buyout" ? quote.payout_millions : quote.remaining_cost_millions;
  const note = kind === "buyout"
    ? (Number(quote.savings_millions) > 0 ? `saves ${money(quote.savings_millions)} if he clears` : "no savings")
    : `clears ${String(quote.clearance_date || "").slice(5).replace("-", "/") || "waivers"}`;
  const title = kind === "buyout"
    ? `${quote.policy || "Buyout"}\nPayout: ${money(quote.payout_millions)}. He goes on waivers until ${quote.clearance_date || "clearance"}; a claim moves the original contract instead.`
    : `Waived salary stays on your books: ${money(quote.remaining_cost_millions)}${quote.unverified ? " (includes salary whose protection is unverified, reserved in full)" : ""}. Waivers clear ${quote.clearance_date || "after two days"}; a claim moves the contract to the claiming team.`;
  return `<span class="cutdown-quote" title="${escapeAttr(title)}"><strong>${escapeHtml(money(cost))}</strong><small>${escapeHtml(note)}${quote.unverified ? " ·" : ""}${quote.unverified ? ` <abbr title="Includes salary whose protection is unverified (reserved in full)">reserve</abbr>` : ""}</small></span>`;
}

function rosterCutdownDashboardWorkspace() {
  const room = state.data.cutdown || {};
  const choices = cutdownChoicesFor(room);
  const summary = cutdownSelectionSummary(room, choices);
  const players = room.players || [];
  const decision = (row) => {
    const id = String(row.player_id);
    const value = choices[id] || "keep";
    if (row.can_waive === false) return `<span class="muted">Protected</span>`;
    const options = [["keep", "Keep"], ["waive", "Waive"], ...(row.contract_kind === "camp" ? [] : [["buyout", "Buy out"]]), ...(row.two_way_convertible ? [["twoway", "Two-way"]] : [])];
    // Round 6: one long pill; the chosen option is a filled pill inside it that slides to a new choice.
    const chosenIndex = Math.max(0, options.findIndex(([option]) => option === value));
    return `<div class="cutdown-choice is-slider" role="radiogroup" data-cutdown-slider="${escapeAttr(id)}" style="--n:${options.length};--i:${chosenIndex}" aria-label="${escapeAttr(`Keep or release ${row.name || "player"}`)}"><span class="cutdown-choice-thumb is-${escapeAttr(value)}" aria-hidden="true"></span>${options.map(([option, label]) => `<button type="button" role="radio" aria-checked="${value === option}" class="cutdown-choice-${option}${value === option ? " is-active" : ""}" data-cutdown-choice="${escapeAttr(id)}" data-cutdown-option="${option}" tabindex="${value === option ? 0 : -1}"${option === "twoway" ? ` title="Move him to an open two-way place (outside the 15 and the cap)"` : ""}>${label}</button>`).join("")}</div>`;
  };
  const view = room.roster || {};
  const short = room.status === "short" ? room.short || {} : null;
  const camp = !view.in_season_limits && Number(view.offseason_total || 0) > 0;
  const status = short
    ? `You have ${short.count} players; teams must carry ${short.minimum}.`
    : summary.required === 0
    ? (view.submitted ? `Opening roster submitted ${shortDate(view.submitted.date)}.` : "Your roster is within the limit.")
    : summary.remaining > 0
      ? `Mark ${summary.remaining} more player${summary.remaining === 1 ? "" : "s"} to release.`
      : summary.extra > 0
        ? `Ready. You are releasing ${summary.extra} more than required.`
        : "Ready to release.";
  // Round 10: what each released player is still owed, in contract form ("$9.0M × 4"), not one lump total.
  const owedText = (row, choice) => {
    const kind = choice === "buyout" ? "buyout" : "waive";
    const quote = kind === "buyout" ? row.buyout : row.waiver;
    if (!quote || quote.unquantified) return "unknown";
    const perSeason = (quote.seasons || []).map((season) => Math.max(0, Number(season.salary || 0) - (kind === "buyout" ? Number(quote.concessions?.[season.season] || 0) : 0) - Number(season.earned_salary || 0)) / 1e6).filter((value) => value >= 0.005);
    return perSeason.length ? `${money(perSeason[0])} × ${perSeason.length}` : money(kind === "buyout" ? quote.payout_millions : quote.remaining_cost_millions);
  };
  const releasedLines = players.filter((row) => ["waive", "buyout"].includes(choices[String(row.player_id)]))
    .map((row) => `${row.name || "Player"} ${owedText(row, choices[String(row.player_id)])}`);
  const movedLines = players.filter((row) => choices[String(row.player_id)] === "twoway").map((row) => `${row.name || "Player"} (to two-way)`);
  const costText = summary.releasing ? "owed to released players" : "No one marked yet";
  const dashRows = new Map(rosterRows(state.data.dashboard || {}).map((row) => [String(row.id), row]));
  const roleText = (row) => {
    const dashRow = row.primary_off_role || row.primary_def_role ? row : dashRows.get(String(row.player_id)) || {};
    return `<span class="season-minute-roles">${[dashRow.primary_off_role, dashRow.primary_def_role].filter(Boolean).map((role) => {
      const [label, tone] = PLAYER_ROLE_CHIPS[role] || [role, "unknown"];
      return `<span class="role-text role-${escapeAttr(tone)}">${escapeHtml(label)}</span>`;
    }).join("") || "—"}</span>`;
  };
  const contractText = (row) => {
    const years = Object.entries(row.salary_by_year || {}).filter(([, value]) => value != null && Number(value) > 0).sort(([a], [b]) => a.localeCompare(b));
    if (!years.length) return "—";
    return `<span title="${escapeAttr(years.map(([season, value]) => `${season}: ${money(value)}`).join("\n"))}">${escapeHtml(money(years[0][1]))} × ${years.length}</span>`;
  };
  const guaranteeText = (row) => {
    const kind = row.guarantee?.kind || "unknown";
    const word = {full: "Full", unknown: "Full", partial: "Partial", none: "None", camp: "None"}[kind] || "—";
    const tag = row.contract_kind === "camp" ? " · camp deal" : row.contract_kind === "rookie" ? " · draft pick" : "";
    return `<span class="cutdown-guarantee is-${escapeAttr(kind)}" title="${escapeAttr(`${row.guarantee?.words || ""}${tag}`)}">${word}${tag ? `<small>${tag.slice(3)}</small>` : ""}</span>`;
  };
  const releaseCost = (row, choice) => {
    const kind = choice === "buyout" ? "buyout" : "waive";
    const quote = kind === "buyout" ? row.buyout : row.waiver;
    if (!quote) return "—";
    if (quote.unquantified) return `<span title="The contract's protection is unknown, so the cost cannot be quoted.">Unknown</span>`;
    const cost = kind === "buyout" ? quote.payout_millions : quote.remaining_cost_millions;
    const title = kind === "buyout"
      ? `Buyout payout ${money(quote.payout_millions)}${Number(quote.savings_millions) > 0 ? `; saves ${money(quote.savings_millions)} if he clears waivers` : ""}. He clears waivers ${quote.clearance_date || "after two days"}.`
      : `Waived salary that stays on your books: ${money(quote.remaining_cost_millions)}${quote.unverified ? " (includes salary whose protection is unverified, reserved in full)" : ""}. He clears waivers ${quote.clearance_date || "after two days"}.`;
    // Round 4: in the contract form, "$23.1M × 3": this season's charge and the seasons it lasts (each season's
    // charge is listed in the hover text). Buyouts subtract the surrendered amount season by season, as the engine does.
    const perSeason = (quote.seasons || []).map((row) => {
      const charge = Number(row.salary || 0) - (kind === "buyout" ? Number(quote.concessions?.[row.season] || 0) : 0) - Number(row.earned_salary || 0);
      return {season: row.season, millions: Math.max(0, charge) / 1e6};
    }).filter((row) => row.millions >= 0.005);
    const shown = perSeason.length ? `${money(perSeason[0].millions)} × ${perSeason.length}` : money(cost);
    const seasonsTitle = perSeason.length > 1 ? `\n${perSeason.map((row) => `${row.season}: ${money(row.millions)}`).join("\n")}` : "";
    return `<span class="cutdown-cost${choice === "keep" ? "" : " is-chosen"}" title="${escapeAttr(title + seasonsTitle)}">${escapeHtml(shown)}</span>`;
  };
  const rules = short ? `You have ${short.count} players; teams must carry ${short.minimum}. The game won't sign anyone onto your roster: sign a free agent, or let your assistant fill the roster with minimum contracts.`
    : room.phase === "regular_season" ? `At most ${summary.target} standard players and ${view.two_way_limit || 3} two-ways.`
    : `Due ${shortDate(view.roster_deadline)}, the day before opening night: at most ${summary.target} standard players plus ${view.two_way_limit || 3} two-ways (up to ${view.offseason_limit || 21} through camp). Waive a player by ${shortDate(view.clear_by)} and he clears waivers before opening night, so non-guaranteed money is never owed.`;
  const moves = summary.releasing + summary.moving;
  return `<div class="cutdown-workspace is-compact" data-cutdown-workspace>
    <div class="cutdown-scroll"><table class="cutdown-table" aria-label="Opening roster choices">
      <colgroup><col style="width:190px"><col style="width:40px"><col style="width:34px"><col style="width:46px"><col style="width:214px"><col style="width:96px"><col style="width:76px"><col style="width:110px"><col style="width:214px"></colgroup>
      <thead><tr><th scope="col">Player</th><th scope="col">Pos</th><th scope="col">Age</th><th scope="col">OVR</th><th scope="col">Roles</th><th scope="col" title="This season's salary × seasons left; hover for every season">Contract</th><th scope="col" title="This season's guarantee: what you owe if you release him">Guaranteed</th><th scope="col" title="Waiving: salary that stays on your books. Buying out: the payout. Two-way players: nothing (their pay is outside the cap).">Cost to release</th><th scope="col">Keep or release</th></tr></thead>
      <tbody>${players.map((row) => {
        const choice = choices[String(row.player_id)] || "keep";
        const overall = Number(row.overall);
        const injured = row.health && !["ok", "healthy", "active"].includes(String(row.health.status || "ok"));
        return `<tr class="${choice === "keep" ? "" : "is-releasing"}">
          <th scope="row"><span class="cutdown-player">${playerHeadshotMarkup(row, "roster-player-headshot") || playerHeadshotMarkup({is_prospect:true}, "roster-player-headshot")}<button type="button" class="cutdown-player-name" data-dashboard-player-card="${escapeAttr(row.player_id)}">${escapeHtml(row.name || "Unknown")}</button>${injured ? `<span class="season-injury-status" title="${escapeAttr(row.health.label || "Injured")}">✚</span>` : ""}</span></th>
          <td>${escapeHtml(compactPos(row.position) || "—")}</td>
          <td>${escapeHtml(Number.isFinite(Number(row.age)) ? Math.round(Number(row.age)) : "—")}</td>
          <td>${Number.isFinite(overall) ? `<b class="cutdown-ovr" style="color:${ratingInkColor(clampNumber((overall - 60) / 38 * 100, 0, 100))}">${overall.toFixed(0)}</b>` : "—"}</td>
          <td>${roleText(row)}</td>
          <td>${contractText(row)}</td>
          <td>${guaranteeText(row)}</td>
          <td>${releaseCost(row, choice)}</td>
          <td>${decision(row)}</td>
        </tr>`;
      }).join("") || `<tr><td colspan="9" class="empty">No roster loaded.</td></tr>`}
      ${cutdownTwoWayRows(room, roleText)}</tbody>
    </table></div>
    <footer class="cutdown-foot">
      <div class="cutdown-foot-status"><strong>${escapeHtml(status)}</strong>${summary.names.length ? `<span>${escapeHtml([...releasedLines, ...movedLines].join(", "))}${summary.releasing ? ` · ${escapeHtml(costText)}` : ""}</span>` : ""}</div>
      <div class="cutdown-foot-count${(summary.ready || summary.required === 0) && !short ? " is-ready" : ""}" role="status" aria-live="polite"><b>${escapeHtml(summary.after)}</b>/${escapeHtml(summary.target)} standard<i aria-hidden="true">·</i><b>${escapeHtml(view.two_way_count ?? 0)}</b>/${escapeHtml(view.two_way_limit || 3)} two-way</div>
      <details class="cutdown-details is-foot"><summary>Rules</summary><p>${escapeHtml(rules)}</p></details>
      ${short ? `<button type="button" class="ui-command cutdown-confirm" data-roster-fill>Fill with minimum contracts</button>` : ""}
      ${moves || summary.required ? `<button type="button" class="ui-command cutdown-confirm" data-cutdown-confirm ${summary.ready ? "" : "disabled"}>${moves ? `Apply ${moves} move${moves === 1 ? "" : "s"}` : "Release players"}</button>` : ""}
      ${!moves && !summary.required && !short ? (view.in_season_limits === false && room.phase === "preseason" && !view.submitted
        ? `<button type="button" class="ui-command cutdown-confirm" data-roster-submit title="Set your opening roster now (a legal roster is also submitted for you on the deadline)">Set roster</button>`
        : `<button type="button" class="ui-command cutdown-confirm" disabled title="Your roster is set: no changes to apply">Roster set</button>`) : ""}
    </footer>
  </div>`;
}

// Restored round 6: lost in the round 2 rewrite, which left "Apply moves" (and the wiring after it) broken.
async function confirmCutdownReleases() {
  const room = state.data.cutdown || {};
  const choices = cutdownChoicesFor(room);
  const summary = cutdownSelectionSummary(room, choices);
  if (!summary.ready) return;
  const releases = (room.players || []).filter((row) => ["waive", "buyout"].includes(choices[String(row.player_id)]));
  const moves = (room.players || []).filter((row) => choices[String(row.player_id)] === "twoway");
  const lines = [...moves.map((row) => `• Move ${row.name} to a two-way place (outside the 15 and the cap)`), ...releases.map((row) => {
    const choice = choices[String(row.player_id)];
    const cost = cutdownReleaseCost(row, choice);
    const charges = choice === "buyout" && row.buyout?.cap_charges?.length
      ? ` (cap charges if unclaimed: ${row.buyout.cap_charges.map((r) => `${r.season} ${r.salary == null ? "unknown" : money(r.salary / 1000000)}`).join(", ")})`
      : "";
    return `• ${choice === "buyout" ? "Buy out" : "Waive"} ${row.name}: ${cost === null ? "cost unknown" : `${money(cost)} stays on your books`}${charges}${row.clears_waivers ? ` (clears waivers ${row.clears_waivers})` : ""}`;
  })];
  if (!await askConfirm(`Apply ${lines.length} roster move${lines.length === 1 ? "" : "s"}? This cannot be undone.\n\n${lines.join("\n")}${releases.length ? "\n\nReleased players go on waivers for two days; a claim moves the contract to the claiming team." : ""}`)) return;
  let done = 0;
  try {
    for (const row of moves) {
      const result = await action("camp_to_two_way", { ...savePayload(), player_id: row.player_id });
      if (result.status !== "converted") throw new Error(result.reason || result.status || `Could not move ${row.name}`);
      done += 1;
    }
    for (const row of releases) {
      const choice = choices[String(row.player_id)];
      const result = await action(choice === "buyout" ? "buyout_player" : "waive_player", { ...savePayload(), player_id: row.player_id });
      if (result.status !== "waived") throw new Error(result.reason || result.status || `Could not waive ${row.name}`);
      done += 1;
    }
    showToast(`${done} player${done === 1 ? "" : "s"} released`);
  } catch (error) {
    showToast(error.message || String(error), true);
  } finally {
    state.cutdownChoices = {};
    await refreshHome();
  }
}

function wireCutdownWorkspace(root) {
  const workspace = root.querySelector("[data-cutdown-workspace]");
  if (!workspace) return;
  const rerender = (focusSelector, slide) => {
    const scroll = workspace.querySelector(".cutdown-scroll")?.scrollTop || 0;
    const template = document.createElement("template");
    template.innerHTML = rosterCutdownDashboardWorkspace().trim();
    const next = template.content.firstElementChild;
    workspace.replaceWith(next);
    const nextScroll = next.querySelector(".cutdown-scroll");
    if (nextScroll) nextScroll.scrollTop = scroll;
    wireCutdownWorkspace(next.parentElement);
    wireDashboardPlayerCards(next);
    if (focusSelector) next.querySelector(focusSelector)?.focus();
    // Slide the chosen pill from where it was (the row was re-rendered with it already in place).
    const slider = slide && next.querySelector(`[data-cutdown-slider="${CSS.escape(slide.id)}"]`);
    const thumb = slider?.querySelector(".cutdown-choice-thumb");
    if (thumb && slide.from !== Number(slider.style.getPropertyValue("--i"))) {
      thumb.style.transition = "none";
      thumb.style.transform = `translateX(${slide.from * 100}%)`;
      if (slide.fromKind) thumb.classList.replace(thumb.classList[1], `is-${slide.fromKind}`);
      void thumb.offsetWidth;
      thumb.style.transition = "";
      thumb.style.transform = "";
      thumb.className = `cutdown-choice-thumb is-${slide.toKind}`;
    }
  };
  workspace.querySelectorAll("[data-cutdown-choice]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.cutdownChoice;
      const option = button.dataset.cutdownOption;
      const group = button.closest("[data-cutdown-slider]");
      const from = group ? Number(group.style.getPropertyValue("--i")) : 0;
      const fromKind = group?.querySelector(".cutdown-choice-thumb")?.classList[1]?.replace(/^is-/, "") || "";
      if (option === "keep") delete state.cutdownChoices[id];
      else state.cutdownChoices[id] = option;
      rerender(`[data-cutdown-choice="${CSS.escape(id)}"][data-cutdown-option="${option}"]`, { id, from, fromKind, toKind: option });
    });
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const options = ["keep", "waive", "buyout"];
      const index = options.indexOf(button.dataset.cutdownOption);
      const present = Array.from(workspace.querySelectorAll(`[data-cutdown-choice="${CSS.escape(button.dataset.cutdownChoice)}"]`)).map((b) => b.dataset.cutdownOption);
      const pool = options.filter((option) => present.includes(option)).concat(present.filter((option) => !options.includes(option)));
      const nextOption = pool[(pool.indexOf(button.dataset.cutdownOption) + (event.key === "ArrowRight" ? 1 : pool.length - 1)) % pool.length];
      void index;
      workspace.querySelector(`[data-cutdown-choice="${CSS.escape(button.dataset.cutdownChoice)}"][data-cutdown-option="${nextOption}"]`)?.click();
    });
  });
  workspace.querySelector("[data-cutdown-clear]")?.addEventListener("click", () => {
    state.cutdownChoices = {};
    rerender("[data-cutdown-clear]");
  });
  workspace.querySelector("[data-cutdown-confirm]")?.addEventListener("click", confirmCutdownReleases);
  // FA-REAL slice 4: the two-way places, the roster submission and the assistant's minimum-contract fill.
  const rosterAction = async (name, payload, okText, confirmText = "") => {
    if (confirmText && !await askConfirm(confirmText)) return;
    const result = await action(name, { ...savePayload(), ...payload });
    if (!result || result.status === "blocked") {
      showToast(result?.reason || "That move is not allowed.", true);
      return;
    }
    showToast(okText(result));
    state.cutdownChoices = {};
    await refreshHome();
  };
  workspace.querySelectorAll("[data-two-way-convert]").forEach((button) => button.addEventListener("click", () =>
    rosterAction("two_way_convert", { player_id: button.dataset.twoWayConvert }, () => "Converted to a standard contract",
      "Convert him to a standard minimum contract? He takes a standard roster spot and his salary counts on the cap.")));
  workspace.querySelectorAll("[data-two-way-release]").forEach((button) => button.addEventListener("click", () =>
    rosterAction("two_way_release", { player_id: button.dataset.twoWayRelease }, () => "Two-way player released",
      "Release him? His two-way place opens and he becomes a free agent.")));
  workspace.querySelectorAll("[data-two-way-sign]").forEach((button) => button.addEventListener("click", () =>
    rosterAction("two_way_sign", { player_id: button.dataset.twoWaySign, years: 1 }, () => "Signed to a two-way contract",
      "Sign him to a one-season two-way contract? He stays outside the salary cap and your 15 standard spots.")));
  workspace.querySelector("[data-roster-submit]")?.addEventListener("click", () =>
    rosterAction("submit_roster", {}, () => "Opening roster submitted"));
  workspace.querySelector("[data-roster-fill]")?.addEventListener("click", () =>
    rosterAction("fill_roster_minimum", {}, (result) => `Signed ${(result.signed || []).length} player${(result.signed || []).length === 1 ? "" : "s"} at the minimum`,
      "Let your assistant sign the best available free agents at their minimum until you reach the roster minimum?"));
}

function staffRetentionDashboardWorkspace() {
  const room = state.data.staffRetention || {};
  const windowRow = room.window || {};
  const staff = room.staff || {};
  const candidates = room.market?.candidates || [];
  if (room.status !== "required") return `<div class="empty">No staff contract decision is pending.</div>`;
  return `
    <div class="phase-workspace-head">
      <div>
        <p class="eyebrow">${escapeHtml(windowRow.team_abbrev || userTeam())} · ${escapeHtml(rowLabel(windowRow.slot || "staff"))}</p>
        <h3>Staff Contract Decision</h3>
      </div>
      <div class="dashboard-meta">
        <span>Budget ${money(room.budget?.current_spend_millions)} / ${money(room.budget?.annual_budget_millions)}</span>
        <span>Max offer ${money(room.max_offer_millions)}</span>
        <button type="button" class="ui-command" data-dashboard-settings>Settings</button>
      </div>
    </div>
    <div class="phase-staff-retention-layout">
      <section class="phase-focus-panel staff-retention-current">
        <h3>${escapeHtml(staff.name || windowRow.staff_name || "Staff member")}</h3>
        <p class="phase-prospect-name">Grade ${plainNumber(room.staff_grade)}</p>
        <div class="staff-retention-effects">
          ${(room.effect_rows || []).map((effect) => `<div><strong>${escapeHtml(effect.label || effect.name || "Impact")}</strong>${effectRatingBar(effect.value ?? effect.rating)}</div>`).join("")}
        </div>
      </section>
      <section class="phase-offer-panel staff-retention-offer">
        ${sectionHead("Re-sign", `${money(room.ask_millions)} × ${room.ask_years || 2}`)}
        <label>Annual salary<input id="staffRetentionSalary" type="number" min="0.1" max="${escapeAttr(room.max_offer_millions || 0)}" step="0.1" value="${escapeAttr(Math.min(Number(room.ask_millions || 0), Number(room.max_offer_millions || 0)).toFixed(2))}"></label>
        <label>Years<input id="staffRetentionYears" type="number" min="1" max="5" step="1" value="${escapeAttr(room.ask_years || 2)}"></label>
        <div class="toolbar">
          <button id="staffRetentionResign">Submit Offer</button>
          <button id="staffRetentionInterim">Accept Interim</button>
        </div>
      </section>
      <section class="phase-board-panel staff-retention-market">
        ${sectionHead("Available Replacements", rowLabel(windowRow.slot || "staff"))}
        ${candidates.length ? table(["Name","Grade","Contract"],candidates,candidate=>[
          html(`<button type="button" data-retention-candidate="${escapeAttr(candidate.id)}">${escapeHtml(candidate.name || "Candidate")}</button>`),
          html(`<span class="staff-grade-cell"><i><b style="${performanceBarStyle(Number(candidate.grade||0))}"></b></i>${draftMetric(candidate.grade)}</span>`),
          `${money(candidate.asking_salary_millions)} × ${candidate.asking_years || 1}`
        ],"retention-market") : `<div class="empty">No replacements are currently available.</div>`}
      </section>
    </div>`;
}

function wireDashboardPhaseWorkspace(kind, root = els.content) {
  if (kind === "fantasy_draft") {
    root.querySelector(".fantasy-player-table")?.addEventListener("scroll", (event) => {
      state.fantasyBoardScrollTop = event.currentTarget.scrollTop;
    }, { passive: true });
    root.querySelectorAll("[data-fantasy-card]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        rememberFantasyBoardScroll();
        fantasyPlayerCard(button.dataset.fantasyCard || "");
      });
    });
    root.querySelectorAll("[data-fantasy-player]").forEach((row) => {
      row.addEventListener("click", () => {
        rememberFantasyBoardScroll();
        state.selectedFantasyPlayer = row.dataset.fantasyPlayer || "";
        renderDashboard();
      });
    });
    root.querySelectorAll("[data-fantasy-watch]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        fantasyDraftToggleWatchlist(button.dataset.fantasyWatch || "");
      });
    });
    root.querySelector("#fantasySearch")?.addEventListener("change", (event) => {
      state.fantasySearch = event.target.value || "";
      state.fantasyBoardScrollTop = 0;
      renderDashboard();
    });
    root.querySelector("#fantasyPosition")?.addEventListener("change", (event) => {
      state.fantasyPosition = event.target.value || "all";
      state.fantasyBoardScrollTop = 0;
      renderDashboard();
    });
    root.querySelector("#fantasyPick")?.addEventListener("click", fantasyDraftPick);
    root.querySelector("#fantasyExitSaves")?.addEventListener("click", returnToSaveSelection);
    root.querySelector("#fantasySimOne")?.addEventListener("click", () => fantasyDraftSim("fantasy_draft_sim_one"));
    root.querySelector("#fantasyToUser")?.addEventListener("click", () => fantasyDraftSim("fantasy_draft_sim_to_user"));
    root.querySelector("#fantasyClockExtension")?.addEventListener("click", fantasyDraftClockExtension);
  }
  if (kind === "playoffs") {
    root.querySelectorAll("[data-game-box]").forEach((button) => button.addEventListener("click", () => openBoxScore(button.dataset.gameBox)));
    root.querySelectorAll("[data-playoff-series]").forEach((button) => {
      button.addEventListener("click", () => openPlayoffSeriesBoxScore(button.dataset.playoffSeries || ""));
    });
    wirePlayoffStatsTable(root);
    wirePlayoffInjuriesCard(root);
  }
  if (kind === "draft") {
    // Re-renders keep the board's scroll position and put focus back where it was (sort button or row).
    const boardScroll = root.querySelector("[data-draft-board-scroll]");
    const remember = (focus) => {
      state.draftBoardView = {top: boardScroll?.scrollTop || 0, left: boardScroll?.scrollLeft || 0, focus};
    };
    if (boardScroll && state.draftBoardView) {
      const view = state.draftBoardView;
      state.draftBoardView = null;
      boardScroll.scrollTop = view.top;
      boardScroll.scrollLeft = view.left;
      if (view.focus) root.querySelector(view.focus)?.focus({preventScroll: true});
    }
    root.querySelector("[data-draft-playback-skip]")?.addEventListener("click", (event) => {
      state.draftPlaybackSkip = true;
      event.currentTarget.dataset.skipRequested = "true";
      event.currentTarget.disabled = true;
      event.currentTarget.textContent = "Skipping…";
    });
    root.querySelector("#draftBoardFilter")?.addEventListener("change", (event) => {
      state.draftBoardFilter = event.currentTarget.value || "available";
      remember("#draftBoardFilter");
      renderDashboard();
    });
    root.querySelectorAll("[data-draft-sort]").forEach((button) => button.addEventListener("click", () => {
      const key = button.dataset.draftSort || "rank";
      const current = state.draftBoardSort || { key: "consensus", direction: "asc" };
      const highFirst = ["now", "potential", "fit", "scouted"].includes(key);
      state.draftBoardSort = {
        key,
        direction: current.key === key ? (current.direction === "asc" ? "desc" : "asc") : (highFirst ? "desc" : "asc"),
      };
      remember(`[data-draft-sort="${key}"]`);
      renderDashboard();
    }));
    root.querySelectorAll("[data-draft-prospect]").forEach((row) => {
      const select = () => {
        state.selectedDraftProspect = row.dataset.draftProspect || "";
        remember(`[data-draft-prospect="${CSS.escape(row.dataset.draftProspect || "")}"]`);
        renderDashboard();
      };
      row.addEventListener("click", select);
      row.addEventListener("keydown", (event) => {
        if (event.target !== row) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select();
        }
      });
    });
    root.querySelectorAll("[data-draft-prospect-card]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        draftProspectCard(button.dataset.draftProspectCard || "");
      });
    });
    const ledger = root.querySelector("[data-draft-ledger]");
    const currentRow = ledger?.querySelector("[data-current-draft-pick]");
    const currentKey = state.draftSelectionPickKey || "";
    if (ledger && currentRow && state.draftLedgerCenteredKey !== currentKey) {
      state.draftLedgerCenteredKey = currentKey;
      requestAnimationFrame(() => {
        const ledgerRect = ledger.getBoundingClientRect();
        const rowRect = currentRow.getBoundingClientRect();
        ledger.scrollTop = Math.max(
          0,
          ledger.scrollTop + rowRect.top - ledgerRect.top - (ledger.clientHeight - rowRect.height) / 2,
        );
        state.draftLedgerScrollTop = ledger.scrollTop;
      });
    } else if (ledger) {
      // Same pick as before (a sort, a selection, a reload of the cards): keep the order where the user left it.
      ledger.scrollTop = Number(state.draftLedgerScrollTop || 0);
    }
    ledger?.addEventListener("scroll", () => { state.draftLedgerScrollTop = ledger.scrollTop; }, { passive: true });
  }
  if (kind === "free_agency") {
    // The day controls live in the top bar (data-phase-command), like draft night.
    wireFreeAgencyRoom(root);
  }
  if (kind === "cutdown") {
    wireCutdownWorkspace(root);
  }
  if (kind === "staff_retention") {
    root.querySelector("#staffRetentionResign")?.addEventListener("click", () => resolveStaffRetention("re_sign"));
    root.querySelector("#staffRetentionInterim")?.addEventListener("click", () => resolveStaffRetention("interim"));
    root.querySelectorAll("[data-retention-candidate]").forEach((button) => {
      button.addEventListener("click", () => replaceExpiringStaff(button.dataset.retentionCandidate));
    });
  }
}

async function fantasyDraftPick() {
  const playerId = state.selectedFantasyPlayer;
  if (!playerId) return;
  const player = (state.data.fantasyDraft?.available_players || []).find((row) => row.player_id === playerId);
  const result = await action("fantasy_draft_pick", {
    ...savePayload(),
    team: userTeam(),
    player_id: playerId,
  });
  state.selectedFantasyPlayer = "";
  showToast(`${player?.name || "Player"} selected${result.ai_picks?.length ? ` · ${result.ai_picks.length} AI pick(s) followed` : ""}`);
  await refreshDashboardAfterPhaseMutation("fantasyDraft", result.room);
}

async function fantasyDraftSim(actionName) {
  showToast(actionName === "fantasy_draft_sim_one" ? "Simulating one selection..." : actionName === "fantasy_draft_sim_all" ? "Finishing the draft..." : "Advancing to your pick...");
  const result = await action(actionName, {
    ...savePayload(),
    team: userTeam(),
  });
  state.selectedFantasyPlayer = "";
  const count = Number(result.applied_count || 0);
  showToast(`${count} pick${count === 1 ? "" : "s"} made`);
  await refreshDashboardAfterPhaseMutation("fantasyDraft", result.room);
}

async function fantasyDraftFinish() {
  if (!await askConfirm("Finish the draft? Your assistant makes the rest of your picks. This cannot be undone.", {confirmLabel: "Finish draft"})) return;
  await fantasyDraftSim("fantasy_draft_sim_all");
}

async function fantasyDraftToggleWatchlist(playerId) {
  if (!playerId) return;
  rememberFantasyBoardScroll();
  const result = await action("fantasy_draft_watchlist", {
    ...savePayload(),
    team: userTeam(),
    player_id: playerId,
  });
  state.data.fantasyDraft = result.room;
  showToast(result.watching ? "Added to watchlist" : "Removed from watchlist");
  renderDashboard();
}

async function fantasyDraftClockExtension() {
  const result = await multiplayerRequest("request_clock_extension", {
    expected_revision: state.multiplayer.league?.revision,
    seconds: 45,
  });
  state.multiplayer.league = result.league || result;
  showToast("Fantasy draft clock extended by 45 seconds.");
  renderDashboard();
}

async function resolveStaffRetention(choice) {
  const room = state.data.staffRetention || {};
  const windowId = room.window?.id;
  if (!windowId) return;
  const payload = { ...savePayload(), window_id: windowId, choice };
  if (choice === "re_sign") {
    payload.salary_millions = Number(document.getElementById("staffRetentionSalary")?.value || room.ask_millions || 0);
    payload.years = Number(document.getElementById("staffRetentionYears")?.value || room.ask_years || 2);
  } else if (!await askConfirm(`Accept an interim ${rowLabel(room.window?.slot || "staff role")}?`)) {
    return;
  }
  const result = await action("resolve_staff_retention", payload);
  showToast(result.status === "re_signed" || result.status === "applied" ? "Staff role resolved" : rowLabel(result.status), !["re_signed", "applied"].includes(result.status));
  await refreshHome();
}

async function replaceExpiringStaff(candidateId) {
  const room = state.data.staffRetention || {};
  const candidate = (room.market?.candidates || []).find((row) => row.id === candidateId);
  if (!candidate || !room.window) return;
  const negotiation = await action("negotiate_staff", {
    ...savePayload(),
    team: userTeam(),
    staff_id: candidate.id,
    slot: room.window.slot,
    salary_millions: candidate.asking_salary_millions,
    years: candidate.asking_years,
    seed: 7,
  });
  if (!negotiation.negotiation?.accepted) {
    showToast("The replacement declined the offer.", true);
    return;
  }
  const hired = await action("hire_staff", { ...savePayload(), negotiation_id: negotiation.negotiation.id });
  showToast(hired.status === "applied" ? `${candidate.name} hired` : rowLabel(hired.status), hired.status !== "applied");
  await refreshHome();
}

const DASHBOARD_ROTATOR_MS = 6500;
const dashboardRotatorState = {
  frame: null,
  elapsed: 0,
  lastFrame: 0,
  paused: false,
};

function startLeagueEventRotator() {
  stopDashboardRotatorClock();
}

function startSummaryLeaderRotator() {
  const rotator = document.querySelector("[data-summary-leader-rotator]");
  if (!rotator) return;
  const select = document.getElementById("summaryLeaderSelect");
  setSummaryLeaderActive(Number(select?.value || 0));
  if (select) {
    select.addEventListener("change", () => {
      setSummaryLeaderActive(Number(select.value || 0));
      resetDashboardRotatorProgress();
    });
  }
}

function startDashboardMarketRotators() {
  const rotators = Array.from(document.querySelectorAll("[data-market-rotator]"));
  rotators.forEach((rotator) => {
    setMarketRotatorActive(rotator, Number(rotator.dataset.marketIndex || 0));
  });
  document.querySelectorAll("[data-market-select]").forEach((select) => {
    select.addEventListener("change", () => {
      const rotator = document.querySelector(`[data-market-rotator][data-market-id="${select.dataset.marketSelect}"]`);
      if (rotator) setMarketRotatorActive(rotator, Number(select.value || 0));
      resetDashboardRotatorProgress();
    });
  });
  startDashboardRotatorClock();
}

function wireFreeAgentModeToggles(root = els.content) {
  root.querySelectorAll("[data-free-agent-mode-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      state.dashboardFreeAgentMode = state.dashboardFreeAgentMode === "current" ? "upcoming" : "current";
      const card = button.closest(".free-agent-market-card");
      if (!card) return;
      const editable = !card.classList.contains("readonly-card");
      const limit = Number(button.dataset.limit || 5);
      const expanded = button.dataset.expanded === "true";
      card.innerHTML = dashboardFreeAgentMarketCard(editable, limit, expanded);
      const rotator = card.querySelector("[data-market-rotator]");
      if (rotator) setMarketRotatorActive(rotator, 0);
      const select = card.querySelector("[data-market-select]");
      if (select) {
        select.addEventListener("change", () => {
          const localRotator = card.querySelector("[data-market-rotator]");
          if (localRotator) setMarketRotatorActive(localRotator, Number(select.value || 0));
          resetDashboardRotatorProgress();
        });
      }
      wireFreeAgentModeToggles(card);
      resetDashboardRotatorProgress();
    });
  });
}

function stopDashboardRotatorClock() {
  if (dashboardRotatorState.frame) cancelAnimationFrame(dashboardRotatorState.frame);
  dashboardRotatorState.frame = null;
  dashboardRotatorState.elapsed = 0;
  dashboardRotatorState.lastFrame = 0;
  dashboardRotatorState.paused = false;
}

function startDashboardRotatorClock() {
  stopDashboardRotatorClock();
  if (!document.querySelector('[data-event-rotator], [data-summary-leader-rotator], [data-market-rotator]')) return;
  wireDashboardRotatorPauseCards();
  resetDashboardRotatorProgress();
  dashboardRotatorState.lastFrame = performance.now();
  const step = (now) => {
    const delta = now - dashboardRotatorState.lastFrame;
    dashboardRotatorState.lastFrame = now;
    if (!dashboardRotatorState.paused) {
      dashboardRotatorState.elapsed += delta;
      while (dashboardRotatorState.elapsed >= DASHBOARD_ROTATOR_MS) {
        dashboardRotatorState.elapsed -= DASHBOARD_ROTATOR_MS;
        advanceDashboardRotatorCards();
      }
      updateDashboardRotatorProgress();
    }
    dashboardRotatorState.frame = requestAnimationFrame(step);
  };
  dashboardRotatorState.frame = requestAnimationFrame(step);
}

function resetDashboardRotatorProgress() {
  dashboardRotatorState.elapsed = 0;
  updateDashboardRotatorProgress();
}

function updateDashboardRotatorProgress() {
  const scale = clampNumber(1 - dashboardRotatorState.elapsed / DASHBOARD_ROTATOR_MS, 0, 1);
  document.querySelectorAll(".dashboard-overview .rotator-progress span").forEach((span) => {
    span.style.transform = `scaleX(${scale})`;
  });
}

function wireDashboardRotatorPauseCards() {
  document.querySelectorAll(".events-card, .summary-side-card, .staff-market-card, .free-agent-market-card").forEach((card) => {
    card.addEventListener("mouseenter", () => {
      dashboardRotatorState.paused = true;
      card.closest(".dashboard-overview")?.classList.add("rotators-paused");
    });
    card.addEventListener("mouseleave", () => {
      dashboardRotatorState.paused = false;
      dashboardRotatorState.lastFrame = performance.now();
      card.closest(".dashboard-overview")?.classList.remove("rotators-paused");
    });
  });
}

function advanceDashboardRotatorCards() {
  advanceLeagueEventRotator();
  advanceSummaryLeaderRotator();
  advanceMarketRotators();
}

function advanceLeagueEventRotator() {
  const rotator = document.querySelector("[data-event-rotator]");
  const dataNode = document.getElementById("leagueEventRotatorData");
  if (!rotator || !dataNode) return;
  let events = [];
  try {
    events = JSON.parse(dataNode.textContent || "[]");
  } catch {
    events = [];
  }
  if (events.length <= 1) return;
  const current = Number(rotator.dataset.eventIndex || 0);
  const next = (current + 1) % events.length;
  const body = rotator.querySelector(".event-rotator-body");
  rotator.dataset.eventIndex = String(next);
  if (body) {
    body.innerHTML = leagueEventSlide(events[next]);
    body.classList.remove("event-swap");
    void body.offsetWidth;
    body.classList.add("event-swap");
  }
}

function setSummaryLeaderActive(value) {
  const rotator = document.querySelector("[data-summary-leader-rotator]");
  if (!rotator) return;
  const slides = Array.from(rotator.querySelectorAll(".summary-leader-slide"));
  if (!slides.length) return;
  const index = Math.max(0, Math.min(slides.length - 1, Number(value || 0)));
  slides.forEach((slide, slideIndex) => slide.classList.toggle("active", slideIndex === index));
  const select = document.getElementById("summaryLeaderSelect");
  if (select) select.value = String(index);
}

function advanceSummaryLeaderRotator() {
  const rotator = document.querySelector("[data-summary-leader-rotator]");
  if (!rotator) return;
  const slides = Array.from(rotator.querySelectorAll(".summary-leader-slide"));
  if (slides.length <= 1) return;
  const current = Math.max(0, slides.findIndex((slide) => slide.classList.contains("active")));
  setSummaryLeaderActive((current + 1) % slides.length);
}

function advanceMarketRotators() {
  document.querySelectorAll("[data-market-rotator]").forEach((rotator) => {
    const slides = Array.from(rotator.querySelectorAll(".market-slide"));
    if (slides.length <= 1) return;
    const current = Number(rotator.dataset.marketIndex || 0);
    const next = (current + 1) % slides.length;
    setMarketRotatorActive(rotator, next);
  });
}

function setMarketRotatorActive(rotator, value) {
  const slides = Array.from(rotator.querySelectorAll(".market-slide"));
  if (!slides.length) return;
  const index = Math.max(0, Math.min(slides.length - 1, Number(value || 0)));
  slides.forEach((slide, slideIndex) => slide.classList.toggle("active", slideIndex === index));
  rotator.dataset.marketIndex = String(index);
  const select = document.querySelector(`[data-market-select="${rotator.dataset.marketId}"]`);
  if (select) select.value = String(index);
}

// TRADE-ROOM REDO (2026-11-23): one window with three tools. The builder's deal is the hero (what each team gives,
// its salary picture and the partner's answer); asset lists sit underneath. Tabs are a light tint with an underline.
function tradeRoomModalBody() {
  const user = userTeam();
  const market = Boolean(state.tradeMarketOpen);
  const finder = state.tradeTab === "finder" && !market;
  const acquiring = Boolean(state.tradeFinderTargetTeam);
  const scope = acquiring ? state.tradeFinderTargetTeam : state.tradeFinderScope || "";
  const partnerOptions = state.teams
    .filter((team) => team.abbrev !== user && (finder || !(state.tradeAdditionalTeams || []).includes(team.abbrev)))
    .map((team) => `<option value="${escapeAttr(team.abbrev)}" ${team.abbrev === (finder ? scope : state.tradePartner) ? "selected" : ""}>${escapeHtml(team.abbrev)} ${escapeHtml(team.name || "")}</option>`)
    .join("");
  const tab = (active) => `aria-pressed="${active}" class="${active ? "active" : ""}"`;
  const extraTeams = state.teams.filter(team => team.abbrev !== user && team.abbrev !== state.tradePartner && !(state.tradeAdditionalTeams || []).includes(team.abbrev));
  return `
    <div class="trade-room-toolbar tr-toolbar">
      <div class="trade-room-mode">
        <div class="tabs tr-tabs" aria-label="Trade tools"><button type="button" data-trade-tab="builder" ${tab(!finder && !market)}>Builder</button><button type="button" data-trade-tab="finder" ${tab(finder)}>Finder</button><button type="button" data-trade-tab="market" ${tab(market)}>Market</button></div>
        ${!finder && !market && state.tradeWorkspaceDrafts?.finder ? '<button type="button" class="tr-text-button" data-back-finder>‹ Back to results</button>' : ""}
      </div>
      ${finder ? `
        <div class="tr-toolbar-controls">
          <label class="trade-finder-mode"><select id="tradeFinderMode" aria-label="Trade Finder mode"><option value="shop" ${!acquiring ? "selected" : ""}>Shop my assets</option><option value="acquire" ${acquiring ? "selected" : ""}>Get another team's assets</option></select></label>
          <div class="trade-partner-navigation">
            <button type="button" class="tr-step" data-trade-team-step="-1" aria-label="Previous Trade Finder team">‹</button>
            ${scope && teamLogoSrc(scope) ? `<img src="${escapeAttr(teamLogoSrc(scope))}" alt="" />` : ""}
            <label class="trade-partner-field" for="tradeFinderTeam"><span class="sr-only">${acquiring ? "Target team" : "Search teams"}</span><select id="tradeFinderTeam">${!acquiring ? `<option value="" ${!scope ? "selected" : ""}>All ${state.teams.length - 1} teams</option>` : ""}${partnerOptions}</select></label>
            <button type="button" class="tr-step" data-trade-team-step="1" aria-label="Next Trade Finder team">›</button>
          </div>
        </div>` : market ? `
        <div class="tr-toolbar-controls">
          <div class="trade-partner-navigation">
            <button type="button" class="tr-step" data-trade-team-step="-1" aria-label="Previous team">‹</button>
            ${teamLogoSrc(state.tradePartner) ? `<img src="${escapeAttr(teamLogoSrc(state.tradePartner))}" alt="" />` : ""}
            <label class="trade-partner-field" for="tradePartner"><span class="sr-only">Front office to read</span><select id="tradePartner">${partnerOptions}</select></label>
            <button type="button" class="tr-step" data-trade-team-step="1" aria-label="Next team">›</button>
          </div>
        </div>` : `
        <div class="tr-toolbar-controls">
          <div class="trade-add-participant"><select id="tradeAddTeam" aria-label="Additional trade team"><option value="">Add a team…</option>${extraTeams.map(team => `<option value="${escapeAttr(team.abbrev)}">${escapeHtml(team.abbrev)} ${escapeHtml(team.name || "")}</option>`).join("")}</select><button type="button" class="tr-text-button" data-trade-add-team aria-label="Add team to trade" ${(state.tradeAdditionalTeams || []).length >= 4 ? "disabled" : ""}>Add</button></div>
        </div>`}
    </div>
    <div id="tradeBody" class="tr-body"></div>`;
}

// The engine's salary checks for one team in this deal, in display form. Mirrors transactions.salary_matching_issue:
// above the tax line after the trade, incoming salary over $7.5M may be at most 125% of outgoing salary plus $5M;
// a team may not finish above the hard cap (or its own triggered hard cap) unless it was already there. Roster
// minimum 12. The engine counts only guaranteed money as outgoing salary, so a non-guaranteed contract can make
// this read a little generous until the deal is asked; the partner's answer then carries the engine's verdict.
function tradeSalaryFlow(team, payload = {}, sends = [], receives = []) {
  const cap = payload.cap || {};
  const season = cap.season || Object.keys(payload.cap_by_year || {}).sort()[0] || "";
  const salary = asset => asset.kind !== "player" ? 0 : tradeKnownNumber(asset.salary_by_year?.[season]);
  const total = list => list.reduce((sum, asset) => sum === null || salary(asset) === null ? null : sum + salary(asset), 0);
  const out = total(sends), incoming = total(receives), payroll = tradeKnownNumber(cap.salary_total_millions);
  const after = payroll === null || out === null || incoming === null ? null : payroll - out + incoming;
  const tax = tradeKnownNumber(cap.tax_line_millions);
  const triggered = cap.triggered_hard_cap ? tradeKnownNumber(cap.triggered_hard_cap.amount ?? cap.triggered_hard_cap) : null;
  const hard = triggered !== null ? (triggered > 10000 ? triggered / 1e6 : triggered) : tradeKnownNumber(cap.hard_cap_millions);
  const limit = out === null ? null : Math.max(7.5, out * 1.25 + 5);
  const players = Array.isArray(payload.players) ? payload.players.length : null;
  const rosterAfter = players === null ? null : players - sends.filter(a => a.kind === "player").length + receives.filter(a => a.kind === "player").length;
  const active = sends.length + receives.length > 0;
  let status = "", tone = "";
  if (!active) status = "";
  else if (after === null) { status = "Salary unknown"; tone = "unknown"; }
  else if (tax !== null && after > tax && incoming > limit) { status = `Takes back ${money(incoming - limit)} too much`; tone = "bad"; }
  else if (hard !== null && after > hard && after > payroll + 0.25) { status = `${money(after - hard)} over the hard cap`; tone = "bad"; }
  else if (rosterAfter !== null && rosterAfter < 12 && rosterAfter < players) { status = `Roster drops to ${rosterAfter}`; tone = "bad"; }
  else if (tax !== null && after <= tax) { status = "Under the tax"; tone = "good"; }
  else { status = incoming > 0 ? "Salaries match" : "Salary works"; tone = "good"; }
  return {team, season, out, incoming, payroll, after, tax, hard, limit, rosterNow: players, rosterAfter, status, tone, triggered: triggered !== null};
}

// Salary picture in the payroll-chart language: before and after bars on one 0-based scale, dashed tax (gold) and
// hard-cap (red) lines, what leaves hatched, what arrives in blue. One status line; the numbers sit in hover text.
function tradeSalaryGauge(flow, {bars = true} = {}) {
  if (flow.payroll === null) return `<div class="tr-salary is-unknown"><div class="tr-salary-line"><span>Payroll</span><strong>—</strong></div></div>`;
  const kept = flow.payroll - (flow.out || 0);
  const after = flow.after ?? flow.payroll;
  const top = Math.max(1, flow.payroll, after, flow.hard || 0, flow.tax || 0) * 1.06;
  const pct = value => `${Math.max(0, Math.min(100, Number(value || 0) / top * 100)).toFixed(2)}%`;
  const line = (value, cls, label) => value === null ? "" : `<i class="tr-salary-mark ${cls}" style="left:${pct(value)}" title="${escapeAttr(`${label} ${money(value)}`)}"><span>${label}</span></i>`;
  const limitText = flow.tax !== null && after > flow.tax && flow.limit !== null ? ` · can take back up to ${money(flow.limit)}` : "";
  const detail = `Payroll ${money(flow.payroll)}${flow.after !== null && (flow.out || flow.incoming) ? ` → ${money(flow.after)}` : ""} · sends ${money(flow.out || 0)} · takes back ${money(flow.incoming || 0)}${limitText}${flow.tax !== null ? ` · tax line ${money(flow.tax)}` : ""}${flow.hard !== null ? ` · ${flow.triggered ? "its own hard cap" : "hard cap"} ${money(flow.hard)}` : ""}`;
  const room = flow.hard === null ? "" : `${money(Math.abs(flow.hard - after))} ${after <= flow.hard ? "under" : "over"} the hard cap`;
  const mark = flow.tone === "good" ? "✓" : flow.tone === "bad" ? "✕" : "";
  return `<div class="tr-salary" title="${escapeAttr(detail)}">
    <div class="tr-salary-line"><span>Payroll</span><strong>${money(flow.payroll)}${flow.after !== null && (flow.out || flow.incoming) ? ` <em>→</em> ${money(flow.after)}` : ""}</strong>
      ${flow.out ? `<span class="tr-salary-out" title="This season's salary going out in this deal">Sends <b>${money(flow.out)}</b></span>` : ""}<span class="tr-salary-status${flow.tone ? ` is-${flow.tone}` : ""}">${mark ? `<b aria-hidden="true">${mark}</b>` : ""}${escapeHtml(flow.status || room)}</span></div>
    ${bars ? `<div class="tr-salary-bars" role="img" aria-label="${escapeAttr(detail)}">
      <div class="tr-salary-bar is-before"><i class="tr-kept" style="width:${pct(kept)}"></i>${flow.out ? `<i class="tr-out" style="width:${pct(flow.out)}" title="${escapeAttr(`Sends ${money(flow.out)}`)}"></i>` : ""}</div>
      <div class="tr-salary-bar is-after"><i class="tr-kept" style="width:${pct(kept)}"></i>${flow.incoming ? `<i class="tr-in" style="width:${pct(flow.incoming)}" title="${escapeAttr(`Takes back ${money(flow.incoming)}`)}"></i>` : ""}</div>
      ${line(flow.tax, "is-tax", "Tax")}${line(flow.hard, "is-hard", "Hard cap")}
    </div>` : ""}
  </div>`;
}

// One side of the deal: who gives what, as compact tiles, with that team's salary picture underneath.
function tradeDealSide(row, participants, fresh = "", options = {}) {
  const {team, side, payload = {}, selected = []} = row;
  const multi = participants.length > 2;
  const receives = tradeReceivedAssets(team, participants);
  const flow = tradeSalaryFlow(team, payload, selected, receives);
  const record = payload.record || {};
  const recordText = `${Number(record.wins || 0)}-${Number(record.losses || 0)}`;
  const logo = teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : "";
  const partnerPicker = side === "to" ? `<div class="trade-partner-navigation tr-partner-picker">
      <button type="button" class="tr-step" data-trade-team-step="-1" aria-label="Previous trade partner">‹</button>
      <button type="button" class="tr-side-team" data-trade-team-roster="${escapeAttr(team)}" title="${escapeAttr(`${team} roster · ${recordText}`)}">${logo}</button>
      <label class="trade-partner-field" for="tradePartner"><span class="sr-only">Trade partner</span><select id="tradePartner">${state.teams.filter(item => item.abbrev !== userTeam() && !(state.tradeAdditionalTeams || []).includes(item.abbrev)).map(item => `<option value="${escapeAttr(item.abbrev)}" ${item.abbrev === state.tradePartner ? "selected" : ""}>${escapeHtml(item.abbrev)}</option>`).join("")}</select></label>
      <button type="button" class="tr-step" data-trade-team-step="1" aria-label="Next trade partner">›</button>
    </div>` : `<button type="button" class="tr-side-team" data-trade-team-roster="${escapeAttr(team)}" title="${escapeAttr(`${team} roster · ${recordText}`)}">${logo}<strong>${escapeHtml(team)}</strong></button>`;
  const sideHead = options.plain ? `<button type="button" class="tr-side-team" data-trade-team-roster="${escapeAttr(team)}" title="${escapeAttr(`${team} roster · ${recordText}`)}">${logo}<strong>${escapeHtml(team)}</strong></button>` : partnerPicker;
  const remove = side.startsWith("extra:") ? `<button type="button" class="tr-text-button tr-side-remove" data-trade-remove-team="${escapeAttr(team)}" aria-label="Remove ${escapeAttr(team)} from trade" title="Remove ${escapeAttr(team)}">×</button>` : "";
  const total = selectedTradeValue(selected);
  const colorOf = (index) => TRADE_ASSET_COLORS[index % TRADE_ASSET_COLORS.length];
  const tiles = selected.length
    ? selected.map((asset, index) => tradeDealTile(asset, {removeSide: side, routeFrom: multi ? team : "", fresh: fresh === `${side}:${asset.kind}:${asset.id}`, color: colorOf(index)})).join("")
    : options.plain ? `<li class="tr-tiles-empty"><span>Nothing yet. Tick players or picks in ${escapeHtml(team)}'s list.</span></li>`
    : `<li class="tr-tiles-empty"><button type="button" class="tr-text-button" data-trade-roster-side="${escapeAttr(side)}" data-trade-view="pick">Choose from ${escapeHtml(team)}'s list</button></li>`;
  return `<section class="tr-side${state.tradeRosterSide === side ? " is-picking" : ""}" data-tr-side="${escapeAttr(side)}" ${teamBrandStyle(team)}>
    <header class="tr-side-head">${sideHead}<span class="tr-side-verb">gives</span>${selected.length ? tradeSideTotalBar(selected, total, participants, colorOf, team) : ""}${remove}</header>
    <ul class="tr-tiles" data-trade-scroll="selected-${escapeAttr(side)}" aria-label="${escapeAttr(team)} gives">${selected.length ? `<li class="tr-tiles-head" aria-hidden="true"><span></span><span>Player</span>${participants.length > 2 ? "<span>To</span>" : ""}<span>Roles</span><span>Value</span><span>OVR</span><span>Contract</span>${remove || side ? "<span></span>" : ""}</li>` : ""}${tiles}</ul>
    ${tradeSalaryGauge(flow, {bars: false})}
    ${globalThis.ContractTalks?.promiseWarningMarkup?.(selected, participants.map(item => item.selected)) || ""}
  </section>`;
}

// The side's total listed value: the number, then one bar made of each asset's segment in that asset's colour. Every
// side shares one scale (the larger of 120 and the biggest side), so the two bars compare at a glance.
function tradeSideTotalBar(selected, total, participants, colorOf, team) {
  const scale = Math.max(TRADE_VALUE_SCALE, ...participants.map(row => selectedTradeValue(row.selected || [])));
  const segments = selected.map((asset, index) => {
    const value = Math.max(0, tradeKnownNumber(asset.trade_value) || 0);
    const name = asset.name || asset.label || "Asset";
    return value ? `<b style="width:${(value / scale * 100).toFixed(2)}%;background:${colorOf(index)}" title="${escapeAttr(`${name}: ${value.toFixed(1)}`)}"></b>` : "";
  }).join("");
  return `<span class="tr-side-total" title="Listed trade value of what ${escapeAttr(team)} gives (before fit and role)"><strong>${total.toFixed(1)}</strong><i class="tr-side-total-bar" role="img" aria-label="${escapeAttr(`Total value ${total.toFixed(1)}`)}">${segments}</i></span>`;
}

function tradeLowerTabs(page) {
  const labels = ["Assets", "Value", "Payroll", "Team identity"];
  return `<nav class="tr-lower-tabs" aria-label="Trade details">${labels.map((label, index) => `<button type="button" data-trade-page="${index}" aria-pressed="${page === index}" class="${page === index ? "active" : ""}">${label}</button>`).join("")}</nav>`;
}

function tradeTeamPickerTabs(participants, current) {
  return `<div class="trade-roster-switch tr-team-tabs" aria-label="Team asset lists">${participants.map(({side, team, selected}) => `<span class="trade-participant-tab"><button type="button" data-trade-roster-side="${escapeAttr(side)}" aria-pressed="${current === side}" class="${current === side ? "active" : ""}">${teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : ""}<strong>${escapeHtml(team)}</strong>${selected.length ? `<small>${selected.length}</small>` : ""}</button></span>`).join("")}</div>`;
}

async function openTradeMarketBoard() {
  await openTradeRoomModal(state.tradeTab || "builder", {market: true});
  if (state.modal?.kind !== "tradeRoom" || !state.currentSave) return;
  await loadTradeMarket(true);
}

async function openTradeRoomModal(tab = state.tradeTab || "builder", options = {}) {
  state.tradeMarketOpen = Boolean(options.market);
  if (state.tradeAdditionalSave !== state.currentSave) {
    state.tradeAdditionalSave = state.currentSave;
    state.tradeAdditionalTeams = [];
    state.tradeExtraSelections = {};
    state.tradeAssetRoutes = {};
    state.tradePickRules = [];
    state.data.tradeAdditionalAssets = {};
  }
  if (!["trades", "draft_trades"].some(action => clipboardLegalActions().has(action))) {
    showToast("Trading is unavailable during this phase.", true);
    return;
  }
  if (state.tradeTab !== tab) {
    rememberTradeWorkspace();
    restoreTradeWorkspace(tab);
  }
  state.tradeTab = tab;
  if (options.targetTeam || options.targetPlayerId || options.targetPickId) {
    state.tradeFinderTargetTeam = options.targetTeam && teamLabel(options.targetTeam) !== userTeam() ? teamLabel(options.targetTeam) : null;
    if (state.tradeFinderTargetTeam) state.tradePartner = state.tradeFinderTargetTeam;
    state.tradeResults = [];
    state.tradeSearchCompleted = false;
    state.selectedFrom = [];
    state.selectedTo = [];
  }
  syncDefaultPartner();
  if (!(await loadTradeRoomAssets())) return;
  if (options.targetPlayerId || options.targetPickId) {
    const side = state.tradeFinderTargetTeam ? "To" : "From";
    state[`selected${side}`] = hydrateTradeSelection([{kind:options.targetPickId ? "pick" : "player",id:options.targetPickId || options.targetPlayerId}], state.data[side === "From" ? "tradeUser" : "tradePartner"]);
  }
  state.modal = {
    kind: "tradeRoom",
    title: "Trade Room",
    subtitle: "",
    body: tradeRoomModalBody(),
  };
  renderModal();
}

function rememberTradeWorkspace() {
  state.tradeWorkspaceDrafts ||= {};
  state.tradeWorkspaceDrafts[state.tradeTab] = {
    save: state.currentSave,
    partner: state.tradePartner,
    selectedFrom: [...state.selectedFrom], selectedTo: [...state.selectedTo],
    additionalTeams:[...(state.tradeAdditionalTeams || [])],
    extraSelections:Object.fromEntries(Object.entries(state.tradeExtraSelections || {}).map(([team,items]) => [team,[...items]])),
    assetRoutes:{...(state.tradeAssetRoutes || {})}, rosterSide:state.tradeRosterSide,
    candidate: state.tradeCandidate,
    pickRules:(state.tradePickRules || []).map(rule=>({...rule,fallback_pick_ids:[...(rule.fallback_pick_ids || [])]})),
    targetTeam: state.tradeFinderTargetTeam || null,
    scope: state.tradeFinderScope || "",
    results: state.tradeResults, searchCompleted: state.tradeSearchCompleted,
    resultScroll: els.modalRoot?.querySelector("#tradeResults")?.scrollTop || 0,
  };
}

function restoreTradeWorkspace(tab) {
  const stored = state.tradeWorkspaceDrafts?.[tab];
  const draft = stored?.save === state.currentSave ? stored : null;
  state.tradeAdditionalTeams = tab === "builder" ? [...(draft?.additionalTeams || [])] : [];
  state.tradeExtraSelections = tab === "builder" ? Object.fromEntries(Object.entries(draft?.extraSelections || {}).map(([team,items]) => [team,[...items]])) : {};
  state.tradeAssetRoutes = tab === "builder" ? {...(draft?.assetRoutes || {})} : {};
  state.tradeRosterSide = tab === "builder" ? draft?.rosterSide || "from" : "from";
  state.tradePickRules = (draft?.pickRules || state.tradePickRules || []).map(rule=>({...rule,fallback_pick_ids:[...(rule.fallback_pick_ids || [])]}));
  if (!draft) {
    state.tradeCandidate = null;
    if (tab === "finder") {
      state.tradeFinderTargetTeam = null;
      state.tradeFinderScope = "";
      if (state.selectedFrom.length > 2) {
        state.selectedFrom = state.selectedFrom.slice(0, 2);
        showToast("Trade Finder starts with the first two selected assets. Your full builder package is saved.");
      }
      state.selectedTo = [];
      state.tradeResults = [];
      state.tradeSearchCompleted = false;
    }
    return;
  }
  state.tradePartner = draft.partner;
  state.selectedFrom = [...draft.selectedFrom];
  state.selectedTo = [...draft.selectedTo];
  state.tradeCandidate = draft.candidate;
  if (tab === "finder") {
    state.tradeFinderTargetTeam = draft.targetTeam;
    state.tradeFinderScope = draft.scope;
    state.tradeResults = draft.results;
    state.tradeSearchCompleted = draft.searchCompleted;
  }
}

async function loadTradeRoomAssets() {
  const save = state.currentSave;
  const partner = state.tradePartner;
  const payload = savePayload();
  const [userAssets, partnerAssets] = await Promise.all([
    action("team_assets", { ...payload, team: userTeam() }),
    action("team_assets", { ...payload, team: partner }),
  ]);
  if (save !== state.currentSave || partner !== state.tradePartner) return false;
  state.data.tradeUser = userAssets;
  state.data.tradePartner = partnerAssets;
  const currentAssets = (items, payload) => items.map(item => (payload.assets || []).find(asset => asset.kind === item.kind && asset.id === item.id)).filter(Boolean);
  state.selectedFrom = currentAssets(state.selectedFrom, userAssets);
  state.selectedTo = currentAssets(state.selectedTo, partnerAssets);
  for (const team of state.tradeAdditionalTeams || []) {
    const extra = await action("team_assets", {...payload,team});
    if (save !== state.currentSave || partner !== state.tradePartner) return false;
    state.data.tradeAdditionalAssets ||= {};
    state.data.tradeAdditionalAssets[team] = extra;
    state.tradeExtraSelections ||= {};
    state.tradeExtraSelections[team] = currentAssets(state.tradeExtraSelections[team] || [],extra);
  }
  pruneTradePickRules();
  return true;
}

async function switchTradeWorkspace(tab) {
  if (tab === state.tradeTab) return;
  const loadedPartner = state.tradePartner;
  rememberTradeWorkspace();
  restoreTradeWorkspace(tab);
  state.tradeTab = tab;
  if (loadedPartner !== state.tradePartner || !state.data.tradeUser || !state.data.tradePartner) {
    state.data.tradePartner = {};
    renderTradeRoom();
    if (!(await loadTradeRoomAssets())) return;
  }
  renderTradeRoom();
  if (tab === "finder") {
    const results = els.modalRoot?.querySelector("#tradeResults");
    if (results) results.scrollTop = state.tradeWorkspaceDrafts?.finder?.resultScroll || 0;
  }
}

async function setTradeWorkspaceTeam(team) {
  if (state.tradeTab === "builder" && (state.tradeAdditionalTeams || []).includes(team)) return showToast("That team is already in this trade.",true);
  if (state.tradeTab === "finder" && !state.tradeFinderTargetTeam) {
    const searched = state.tradeSearchCompleted;
    state.tradeFinderScope = team;
    state.tradeResults = [];
    state.tradeSearchCompleted = false;
    if (team && (state.tradePickRules || []).length) {
      const save = state.currentSave;
      const payload = await action('team_assets',{...savePayload(),team});
      if (save !== state.currentSave || team !== state.tradeFinderScope) return;
      state.data.tradeRuleCounterparty = {team,payload};
    }
    state.tradeFinderSearching = Boolean(searched && state.selectedFrom.length);
    renderTradeRoom();
    if (searched && state.selectedFrom.length) {
      try { await runTradeSearch(); }
      finally {
        if (state.tradeFinderSearching) { state.tradeFinderSearching = false; renderTradeRoom(); }
      }
    }
    return;
  }
  state.tradePartner = team;
  if (state.tradeTab === "finder") {
    state.tradeFinderTargetTeam = team;
    state.tradeResults = [];
    state.tradeSearchCompleted = false;
  }
  state.selectedTo = [];
  state.tradeCandidate = null;
  state.data.tradePartner = {};
  renderTradeRoom();
  if (!(await loadTradeRoomAssets())) return;
  renderTradeRoom();
}

async function stepTradeWorkspaceTeam(direction) {
  const finderShop = state.tradeTab === "finder" && !state.tradeFinderTargetTeam;
  const teams = state.teams.filter(team => team.abbrev !== userTeam() && (state.tradeTab !== "builder" || !(state.tradeAdditionalTeams || []).includes(team.abbrev))).map(team => team.abbrev);
  const choices = finderShop ? ["", ...teams] : teams;
  if (!choices.length) return;
  const current = finderShop ? state.tradeFinderScope || "" : state.tradePartner;
  const index = Math.max(0, choices.indexOf(current));
  await setTradeWorkspaceTeam(choices[(index + direction + choices.length) % choices.length]);
}

function renderTradeRoom() {
  if (state.modal?.kind !== "tradeRoom") return;
  const scroll = [...(els.modalRoot?.querySelectorAll?.("[data-trade-scroll], .modal-body") || [])].map(node => [node.dataset.tradeScroll || "modal", node.scrollTop, node.scrollLeft]);
  const focused = typeof document !== "undefined" ? document.activeElement : null;
  const focusAsset = focused?.dataset?.assetId;
  const focusSide = focused?.dataset?.assetSide;
  const focusRule = focused?.dataset?.pickKey;
  const focusRuleField = focused?.dataset?.pickField;
  state.modal = {
    ...state.modal,
    body: tradeRoomModalBody(),
  };
  renderModal();
  for (const [key, top, left] of scroll) {
    const node = [...(els.modalRoot?.querySelectorAll?.("[data-trade-scroll], .modal-body") || [])].find(item => (item.dataset.tradeScroll || "modal") === key);
    if (node) { node.scrollTop = top; node.scrollLeft = left; }
  }
  if (focusAsset && focusSide) [...(els.modalRoot?.querySelectorAll?.("[data-asset-side]") || [])].find(node => node.dataset.assetId === focusAsset && node.dataset.assetSide === focusSide)?.focus({preventScroll:true});
  if (focusRule && focusRuleField) [...(els.modalRoot?.querySelectorAll?.('[data-pick-key]') || [])].find(node=>node.dataset.pickKey===focusRule && node.dataset.pickField===focusRuleField)?.focus({preventScroll:true});
}

function wireTradeRoom() {
  const root = els.modalRoot;
  // Round 9: "Add or change players" lives in the top bar, beside Add a team.
  root.querySelector("[data-trade-view-switch]")?.addEventListener("click", (event) => { state.tradeView = event.currentTarget.dataset.tradeViewSwitch; renderTradeRoom(); });
  const partner = root.querySelector("#tradePartner");
  const handle = task => Promise.resolve(task).catch(error => showToast(error.message || String(error), true));
  root.querySelector("[data-trade-add-team]")?.addEventListener("click", () => handle(addTradeParticipant(root.querySelector("#tradeAddTeam")?.value)));
  partner?.addEventListener("change", event => handle(setTradeWorkspaceTeam(event.target.value)));
  root.querySelector("#tradeFinderTeam")?.addEventListener("change", event => handle(setTradeWorkspaceTeam(event.target.value)));
  root.querySelectorAll("[data-trade-team-step]").forEach(button => button.addEventListener("click", () => handle(stepTradeWorkspaceTeam(Number(button.dataset.tradeTeamStep)))));
  root.querySelectorAll("[data-trade-roster-side]").forEach(button => button.addEventListener("click", () => {
    state.tradeRosterSide = button.dataset.tradeRosterSide;
    renderTradeRoom();
  }));
  root.querySelector("[data-back-finder]")?.addEventListener("click", () => handle(switchTradeWorkspace("finder")));
  root.querySelector("#tradeFinderMode")?.addEventListener("change", event => handle((async () => {
    if (event.target.value === "acquire") {
      state.tradeFinderShopSelection = [...state.selectedFrom];
      state.tradeFinderTargetTeam = state.tradePartner;
      state.selectedTo = [];
      await loadTradeRoomAssets();
    } else {
      state.tradeFinderTargetTeam = null;
      state.selectedFrom = [...(state.tradeFinderShopSelection || state.selectedFrom)];
      state.selectedTo = [];
    }
    state.tradeResults = [];
    state.tradeSearchCompleted = false;
    pruneTradePickRules();
    renderTradeRoom();
  })()));
  root.querySelector(".tabs")?.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-trade-tab]");
    if (!button) return;
    if (button.dataset.tradeTab === "market") {
      state.tradeMarketOpen = true;
      renderTradeRoom();
      handle(loadTradeMarket(true));
      return;
    }
    const wasMarket = state.tradeMarketOpen;
    state.tradeMarketOpen = false;
    if (wasMarket && button.dataset.tradeTab === state.tradeTab) return renderTradeRoom();
    handle(switchTradeWorkspace(button.dataset.tradeTab));
  });
  if (state.tradeMarketOpen) renderTradeMarket(root);
  else if (state.tradeTab === "finder") renderTradeFinder(root);
  else renderTradeBuilder(root);
}

// TRADE-MARKET: the Trade Market board. Players being shopped, who is interested, how far talks have gone and
// your own offer's standing, final offers waiting for you, and your assistant GM's read on each front office
// (words only; the read sharpens with your dealings with that team).
async function loadTradeMarket(force = false) {
  if (state.data.tradeMarket && !force) return state.data.tradeMarket;
  const save = state.currentSave;
  const result = await action("trade_market", savePayload());
  if (save !== state.currentSave) return null;
  state.data.tradeMarket = result;
  if (state.modal?.kind === "tradeRoom") renderTradeRoom();
  return result;
}

// TRADE-FOLLOWUPS: the same read on another team's page (its dashboard header): words only, sharpening with your
// dealings with that team, describing the traits its trade decisions actually use.
function teamFrontOfficeButton(read) {
  const first = (read?.lines || [])[0]?.text || "No clear read yet. Deal with them to learn more.";
  return `<button type="button" class="team-front-office-button" data-team-front-office title="${escapeAttr(textValue(first))}">Front Office</button>`;
}

function openTeamFrontOfficeRead() {
  const dash = state.data.dashboard || {};
  const read = dash.front_office_read;
  if (!read) return;
  const team = teamLabel(dash.team || state.dashboardTeam);
  const note = `<p class="team-front-office-note">How ${escapeHtml(dashboardTeamName(team) || team)}'s front office deals, as your assistant GM sees it. The read gets sharper the more you deal with them (offers, counters, trades).</p>`;
  state.modal = {kind: "teamFrontOffice", title: `${team} Front Office`, body: `<section class="team-front-office-read">${note}${frontOfficeReadMarkup(read, "Your assistant GM's read")}</section>`};
  renderModal();
}

function frontOfficeReadMarkup(read, title = "Front-office read") {
  const lines = read?.lines || [];
  if (!lines.length) return `<div class="front-office-read"><strong>${escapeHtml(title)}</strong><span>No clear read yet. Deal with them to learn more.</span></div>`;
  const precision = {reputation: "from its reputation", rough: "from your first dealings", sharp: "from several dealings"}[read.precision] || "";
  return `<div class="front-office-read"><strong>${escapeHtml(title)}${read.abbrev ? ` · ${escapeHtml(read.abbrev)}` : ""}</strong>${precision ? `<small>${escapeHtml(precision)}</small>` : ""}<ul>${lines.map(line => `<li>${escapeHtml(textValue(line.text))}</li>`).join("")}</ul></div>`;
}

function renderTradeMarket(root) {
  const body = root.querySelector("#tradeBody");
  if (!body) return;
  const board = state.data.tradeMarket;
  if (!board) {
    body.innerHTML = `<div class="trade-results-empty"><strong>Loading the trade market…</strong></div>`;
    return;
  }
  // The Market as a page of its own (trade-market.js): a row a player, the teams circling him, and a way straight
  // into an offer. The table below stays as the fallback.
  if (globalThis.TradeMarketView?.markup) {
    body.innerHTML = globalThis.TradeMarketView.markup(board, {partner: state.tradePartner, readMarkup: frontOfficeReadMarkup});
    body.querySelector("[data-open-trade-offers]")?.addEventListener("click", () => openTradeOffersModal().catch(error => showToast(error.message || String(error), true)));
    body.querySelectorAll("[data-market-build]").forEach(button => button.addEventListener("click", () => openTradeRoomModal("builder", {targetTeam: button.dataset.marketBuild, targetPlayerId: button.dataset.marketPlayer}).catch(error => showToast(error.message || String(error), true))));
    wireDashboardPlayerCards(body);
    return;
  }
  const rows = board.shopped || [];
  const stage = row => row.stage === "sold" ? `Sold to ${row.sold_to || "another team"}` : row.stage === "bidding war" ? `Bidding war${row.rounds ? ` · ${row.rounds} round${row.rounds === 1 ? "" : "s"}` : ""}` : "Taking offers";
  const yoursLabel = row => row.your_offer === "leading" ? "Your offer leads" : row.your_offer === "outbid" ? "You have been outbid" : row.you_interested ? "You asked" : "";
  // BIDWAR-PRICE: why your offer leads or trails, in the seller's own terms (the same comparison the seller makes).
  const yours = row => row.your_offer_note ? html(`<span class="trade-market-yours">${escapeHtml(yoursLabel(row))}<small style="display:block;opacity:.8">${escapeHtml(textValue(row.your_offer_note))}</small></span>`) : yoursLabel(row);
  const stageCell = row => row.sale_note ? html(`<span title="${escapeAttr(textValue(row.sale_note))}">${escapeHtml(stage(row))}</span>`) : stage(row);
  const shopped = table(["Player", "Team", "Why he is available", "Interested", "Stage", "Decision by", "Your offer"], rows, row => [
    html(`<span class="trade-market-player">${playerHeadshotMarkup(row, "player-headshot")}<span>${escapeHtml(textValue(row.player_name))}${row.overall != null ? ` <b class="tr-rating" style="color:${tradeRatingColor(row.overall)}">${escapeHtml(String(Math.round(Number(row.overall))))}</b>` : ""}</span></span>`),
    textValue(row.team),
    (row.why || []).join("; "),
    html(`<span title="${escapeAttr((row.interested || []).join(", "))}">${escapeHtml(String(row.interested_count || 0))} team${row.interested_count === 1 ? "" : "s"}</span>`),
    stageCell(row),
    textValue(row.decide_by || ""),
    yours(row),
  ], "trade-market-table");
  const finals = (board.final_offers || []).map(row => `<li><strong>${escapeHtml(textValue(row.team))}</strong> ${escapeHtml(textValue(row.text))}${row.why ? `<div>${escapeHtml(textValue(row.why))}</div>` : ""}</li>`).join("");
  const partnerRead = (board.front_offices || {})[state.tradePartner];
  body.innerHTML = `<div class="trade-market-board tr-market" data-trade-scroll="market">
      <section class="trade-market-section tr-market-main"><h4 title="Teams shop players they have a reason to move. Make your offer in the Trade Builder: it is compared with every other team's offer.">Players on the market <span class="ext-info" aria-hidden="true">i</span></h4>${rows.length ? shopped : `<p class="trade-results-empty">No team is shopping a player right now.</p>`}</section>
      <div class="tr-market-side">
        ${finals ? `<section class="trade-market-section"><h4>Final offers waiting for you</h4><ul class="trade-market-finals">${finals}</ul><div class="tr-market-actions"><button type="button" class="tr-button is-primary" data-open-trade-offers>Review offers</button></div></section>` : ""}
        <section class="trade-market-section">${frontOfficeReadMarkup(partnerRead, "Your assistant GM's read")}</section>
      </div>
    </div>`;
  body.querySelector("[data-open-trade-offers]")?.addEventListener("click", () => openTradeOffersModal().catch(error => showToast(error.message || String(error), true)));
  body.querySelectorAll("[data-sort-table]").forEach(button => button.addEventListener("click", () => {
    const key = button.dataset.sortTable, index = Number(button.dataset.sortIndex);
    const current = state.sorts[key];
    state.sorts[key] = {index, direction: current?.index === index && current.direction === "desc" ? "asc" : "desc"};
    renderTradeRoom();
  }));
}

function renderTradeBuilder(root) {
  const body = root.querySelector("#tradeBody");
  if (!body) return;
  const userAssets = state.data.tradeUser || {};
  const partnerAssets = state.data.tradePartner || {};
  const participants = tradeWorkspaceParticipants();
  const multi = participants.length > 2;
  const current = participants.find(team => team.side === state.tradeRosterSide) || participants[0];
  const page = Math.max(0, Math.min(3, Number(state.tradeInsightPage || 0)));
  const candidate = state.tradeCandidate;
  const userId = state.home?.save?.user_team?.id;
  const partnerAnswers = (candidate?.evaluations || []).filter(row => row.perspective_team_id !== userId && teamLabel(row.perspective_team_id) !== userTeam());
  const canApply = candidate?.legality?.status === "legal" && partnerAnswers.length > 0 && partnerAnswers.every(row => row.accepted);
  const counterOpen = !canApply && Boolean(candidate?.counter_offer?.proposal && !candidate.counter_offer.proposal.transfers);
  const empty = !participants.some(row => row.selected.length);
  const hasPicks = participants.some(row => row.selected.some(asset => asset.kind !== "player")) || (state.tradePickRules || []).length;
  const fresh = state.tradeFreshAsset || "";
  state.tradeFreshAsset = "";
  const freshVerdict = Boolean(state.tradeVerdictFresh);
  state.tradeVerdictFresh = false;
  const ask = multi ? "Ask every team" : candidate ? "Ask again" : `Ask ${state.tradePartner}`;
  // Three steps (user, 2026-11-26): "the checkbox list of assets and the page showing the assets that have been
  // selected should be separate, and then the what-it-does section is still separate from that". state.tradeView:
  // "pick" (both teams' lists), "deal" (what each side gives, the salary check, the other side's answer) and
  // "effect" (what the trade would mean for a team, in sections).
  if (!["pick", "deal", "effect"].includes(state.tradeView)) state.tradeView = empty ? "pick" : "deal";
  const view = empty ? "pick" : state.tradeView;
  const strip = participants.map(row => `<button type="button" class="tr-strip-side${row.side === current.side ? " is-current" : ""}" data-trade-roster-side="${escapeAttr(row.side)}">${teamLogoSrc(row.team) ? `<img src="${escapeAttr(teamLogoSrc(row.team))}" alt="" />` : ""}<strong>${escapeHtml(row.team)}</strong><span>${row.selected.length ? row.selected.map(asset => escapeHtml(asset.kind === "player" ? (asset.name || "").split(" ").slice(-1)[0] : tradePickText(asset).short)).join(", ") : "nothing yet"}</span></button>`).join('<i aria-hidden="true">⇄</i>');
  const step = (target, number, label) => `<button type="button" data-trade-view="${target}" ${view === target ? 'aria-current="step"' : ""} ${target !== "pick" && empty ? "disabled" : ""}><i>${number}</i>${label}</button>`;
  const counts = participants.map(row => `<span><b>${escapeHtml(row.team)}</b> ${row.selected.length ? `gives ${row.selected.length}` : "nothing yet"}</span>`).join("");
  const onward = view === "pick" ? `<span class="tr-steps-count">${counts}</span><button type="button" class="tr-button is-primary" data-trade-view="deal" ${empty ? "disabled" : ""}>The deal ›</button>`
    : view === "deal" ? `<button type="button" class="tr-button is-primary" data-trade-view="effect">What it does ›</button>` : "";
  const steps = `<nav class="tr-steps" aria-label="Trade steps">${step("pick", 1, "Pick assets")}${step("deal", 2, "The deal")}${step("effect", 3, "What it does")}<span class="tr-steps-onward">${onward}</span></nav>`;
  // Two teams: both lists side by side. More teams: one list at a time, chosen from the strip.
  const lists = multi
    ? `<div class="tr-pick-bar"><div class="tr-strip">${strip}</div></div>${assetColumn(`${current.team} gives`, current.payload, current.side, current.team)}`
    : participants.map(row => assetColumn(`${row.team} gives`, row.payload, row.side, row.team, row.side === "to" ? {tabs: tradePartnerPicker(row.team, row.payload)} : {})).join("");
  body.innerHTML = view === "pick" ? `
    <div class="trade-builder-layout tr-builder tr-page-pick${multi ? " is-multi" : ""}">
      ${steps}
      <div class="tr-pick-body" style="--tr-lists:${multi ? 1 : participants.length}">${lists}</div>
      ${tradePickTermsPopover()}
    </div>` : view === "deal" ? `
    <div class="trade-builder-layout tr-builder tr-page-deal${multi ? " is-multi" : ""}">
      ${steps}
      <div class="tr-deal-body">
        <section class="tr-stage" style="--tr-sides:${participants.length}">
          ${participants.map(row => tradeDealSide(row, participants, fresh)).join("")}
        </section>
        <aside class="tr-verdict${freshVerdict ? " is-fresh" : ""}" aria-label="The other side's answer">
          <div id="tradeRead">${tradeReadout(candidate)}</div>
          <div class="tr-verdict-actions">
            <label class="trade-final-toggle" title="A final offer gets a yes or no, never a counter-offer."><input type="checkbox" id="tradeFinalOffer" ${state.tradeFinalOffer ? "checked" : ""}> Final offer</label>
            <button type="button" id="evaluateTrade" class="${canApply || counterOpen ? "tr-text-button" : "tr-button is-primary"}" ${tradePickRuleErrors().length || empty ? "disabled" : ""}>${escapeHtml(ask)}</button>
          </div>
        </aside>
      </div>
      ${tradePickTermsPopover()}
    </div>` : `
    <div class="trade-builder-layout tr-builder tr-page-effect${multi ? " is-multi" : ""}">
      ${steps}
      ${tradeEffectPage(participants, candidate, multi)}
      ${tradePickTermsPopover()}
    </div>`;
  wireTradePickTermsPopover(body);
  body.querySelectorAll("[data-trade-view]").forEach(button => button.addEventListener("click", () => { state.tradeView = button.dataset.tradeView; if (state.tradeView === "effect") state.tradePayrollPlayed = false; renderTradeRoom(); }));
  body.querySelector("[data-trade-payroll-replay]")?.addEventListener("click", () => {
    const section = body.querySelector(".tr-payroll");
    section.classList.remove("is-playing", "is-settled");
    void section.offsetWidth;
    section.classList.add("is-playing");
  });
  if (view === "effect" && !state.tradePayrollPlayed) state.tradePayrollPlayed = true;
  body.querySelectorAll("[data-trade-roster-side]").forEach(button => button.addEventListener("click", () => { state.tradeRosterSide = button.dataset.tradeRosterSide; state.tradeView = "pick"; renderTradeRoom(); }));
  body.querySelectorAll("[data-trade-remove-team]").forEach(button => button.addEventListener("click", () => removeTradeParticipant(button.dataset.tradeRemoveTeam)));
  body.querySelectorAll("[data-trade-page]").forEach(button => button.addEventListener("click", () => { state.tradeInsightPage = Number(button.dataset.tradePage); renderTradeRoom(); }));
  const handle = task => Promise.resolve(task).catch(error => showToast(error.message || String(error), true));
  body.querySelector("#tradePartner")?.addEventListener("change", event => handle(setTradeWorkspaceTeam(event.target.value)));
  body.querySelectorAll("[data-trade-team-step]").forEach(button => button.addEventListener("click", () => handle(stepTradeWorkspaceTeam(Number(button.dataset.tradeTeamStep)))));
  body.querySelectorAll("[data-trade-identity-team]").forEach(button => button.addEventListener("click", () => { state.tradeIdentityTeam = button.dataset.tradeIdentityTeam; renderTradeRoom(); }));
  body.querySelector("[data-trade-identity-retry]")?.addEventListener("click", () => loadTradeIdentity(true));
  if (view === "effect") {
    loadTradeIdentity().catch(error => showToast(error.message, true));
    loadTradeImpact().catch(error => showToast(error.message, true));
  }
  body.querySelectorAll("[data-trade-effect-tab]").forEach(button => button.addEventListener("click", () => { state.tradeEffectTab = button.dataset.tradeEffectTab; if (state.tradeEffectTab === "money") state.tradePayrollPlayed = false; renderTradeRoom(); }));
  // The pair of maps is drawn at its own size and enlarged as one piece to the width it is given.
  const maps = body.querySelector(".trade-identity-fade .trade-identity-comparison");
  if (maps) {
    maps.style.zoom = "";
    const room = maps.parentElement.clientWidth, own = maps.offsetWidth;
    const page = body.querySelector(".tr-effect-body");
    const tall = page ? page.getBoundingClientRect().bottom - maps.getBoundingClientRect().top - 12 : Infinity;
    if (room > 0 && own > 0) maps.style.zoom = String(Math.max(.7, Math.min(2.2, room / own * .95, tall / Math.max(1, maps.offsetHeight))));
  }
  body.querySelector("[data-trade-impact-retry]")?.addEventListener("click", () => loadTradeImpact(true).catch(error => showToast(error.message, true)));
  body.querySelectorAll("[data-trade-fade]").forEach(button => button.addEventListener("click", () => {
    state.tradeFade = button.dataset.tradeFade;
    const box = body.querySelector(".trade-identity-fade");
    if (box) box.dataset.fade = state.tradeFade;
    body.querySelectorAll("[data-trade-fade]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
  }));
  wireTradeAssetControls(body);
  body.querySelector("#tradeFinalOffer")?.addEventListener("change", event => { state.tradeFinalOffer = Boolean(event.target.checked); });
  body.querySelector("#evaluateTrade")?.addEventListener("click", () => evaluateBuiltTrade().catch(error => showToast(error.message || String(error), true)));
  body.querySelector("#applyBuiltTrade")?.addEventListener("click", () => applyCandidate(state.tradeCandidate, "builder").catch(error => showToast(error.message || String(error), true)));
  body.querySelector("#acceptCounterTrade")?.addEventListener("click", () => applyCandidate(state.tradeCandidate?.counter_offer, "counter").catch(error => showToast(error.message || String(error), true)));
  body.querySelector("#editCounterTrade")?.addEventListener("click", () => editCounterOffer());
  body.querySelector("#declineCounterTrade")?.addEventListener("click", () => { state.tradeCandidate = {...state.tradeCandidate, counter_offer: null}; state.tradeCounterChain = null; showToast("Counter-offer declined"); tradeResponseEffect("declined"); renderTradeRoom(); });
  body.querySelectorAll("[data-trade-team-roster]").forEach((button) => button.addEventListener("click", () => openTeamRosterCard(button.dataset.tradeTeamRoster)));
  wireDashboardPlayerCards(body);
}

// The trade partner's picker (previous / logo / select / next): in the deal's side header, and at the head of the
// partner's list on the deal page.
function tradePartnerPicker(team, payload = {}) {
  const record = payload.record || {};
  const recordText = `${Number(record.wins || 0)}-${Number(record.losses || 0)}`;
  const logo = teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : "";
  return `<div class="trade-partner-navigation tr-partner-picker">
      <button type="button" class="tr-step" data-trade-team-step="-1" aria-label="Previous trade partner">‹</button>
      <button type="button" class="tr-side-team" data-trade-team-roster="${escapeAttr(team)}" title="${escapeAttr(`${team} roster · ${recordText}`)}">${logo}</button>
      <label class="trade-partner-field" for="tradePartner"><span class="sr-only">Trade partner</span><select id="tradePartner">${state.teams.filter(item => item.abbrev !== userTeam() && !(state.tradeAdditionalTeams || []).includes(item.abbrev)).map(item => `<option value="${escapeAttr(item.abbrev)}" ${item.abbrev === state.tradePartner ? "selected" : ""}>${escapeHtml(item.abbrev)}</option>`).join("")}</select></label>
      <button type="button" class="tr-step" data-trade-team-step="1" aria-label="Next trade partner">›</button>
      <strong class="tr-picker-verb">gives</strong>
    </div>`;
}

// ---- "What it does": one page for what the trade would mean for a team (user, 2026-11-26). Everything on it is
// computed by the game: the team ratings and the coach's minutes come from the trade_team_impact action
// (team_identity_report and team_rotation_projection on the roster as it would be); the payroll and the values are
// the ones the deal page uses. The game has no forecast of four factors or of morale after a trade, so neither is
// shown here.
const TRADE_EFFECT_RATINGS = [
  ["overall", "Overall", true], ["offense", "Offense", true], ["defense", "Defense", true], ["depth", "Depth", true],
  ["spacing", "Spacing"], ["creation", "Shot creation"], ["playmaking", "Playmaking"], ["rim_pressure", "Rim pressure"],
  ["rebounding", "Rebounding"], ["rim_protection", "Rim protection"], ["on_ball_defense", "On-ball defense"],
  ["team_defense", "Team defense"], ["athleticism", "Athleticism"],
];

function tradeImpactRequest(participants = tradeWorkspaceParticipants()) {
  const legs = new Map();
  for (const row of participants) for (const asset of row.selected) {
    if (asset.kind !== "player") continue;
    const to = tradeAssetDestination(row.team, asset, participants);
    if (!legs.has(to)) legs.set(to, []);
    legs.get(to).push(String(asset.id));
  }
  return {teams: participants.map(row => row.team), moves: [...legs].map(([to_team, player_ids]) => ({to_team, player_ids: player_ids.sort()}))};
}

async function loadTradeImpact(force = false) {
  const request = tradeImpactRequest();
  const key = JSON.stringify([state.currentSave, state.home?.save?.current_date, request]);
  if (!force && state.tradeImpact?.key === key) return;
  const impact = {key, status: "loading", data: null, error: ""};
  state.tradeImpact = impact;
  const save = state.currentSave;
  try {
    impact.data = await action("trade_team_impact", {...savePayload(), ...request});
    impact.status = "ready";
  } catch (error) {
    impact.status = "error";
    impact.error = error.message || "The change could not be worked out.";
  }
  if (state.tradeImpact === impact && save === state.currentSave && state.modal?.kind === "tradeRoom" && state.tradeView === "effect") renderTradeRoom();
}

// The team's ratings before and after, as rows {id, label, main, before, after, change, rankBefore, rankAfter, moved},
// and the coach's minutes that change; null while the game is still working it out.
function tradeEffectData(team) {
  const impact = state.tradeImpact;
  const key = JSON.stringify([state.currentSave, state.home?.save?.current_date, tradeImpactRequest()]);
  if (!impact || impact.key !== key || impact.status === "loading") return {wait: `<p class="tr-effect-wait" role="status">Working out the change…</p>`};
  if (impact.status === "error") return {wait: `<p class="tr-effect-wait" role="status">${escapeHtml(impact.error)} <button type="button" class="tr-text-button" data-trade-impact-retry>Try again</button></p>`};
  const row = (impact.data?.teams || []).find(item => item.abbrev === team);
  if (!row) return {wait: `<p class="tr-effect-wait">No ratings for ${escapeHtml(team)}.</p>`};
  const ratings = TRADE_EFFECT_RATINGS.map(([id, label, main]) => {
    const before = Number(row.before.metrics?.[id]), after = Number(row.after.metrics?.[id]);
    if (!Number.isFinite(before) || !Number.isFinite(after)) return null;
    const rankBefore = Number(row.before.ranks?.[id]) || 0, rankAfter = Number(row.after.ranks?.[id]) || 0;
    return {id, label, main: Boolean(main), before, after, change: Math.round((after - before) * 10) / 10, rankBefore, rankAfter, moved: rankAfter && rankBefore ? rankBefore - rankAfter : 0};
  }).filter(Boolean);
  const moved = new Set(impact.data.moved_player_ids || []);
  const minutes = (row.minutes || []).map(item => ({...item, change: Number(item.after || 0) - Number(item.before || 0), traded: moved.has(item.player_id)}))
    .filter(item => Math.abs(item.change) >= 0.5).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  return {ratings, minutes, count: Number(impact.data.league_team_count || 30)};
}

// "What it does" › The team: the four headline ratings large, then every other rating and who plays.
function tradeEffectTeam(team) {
  const data = tradeEffectData(team);
  if (data.wait) return `<div class="tr-effect-team">${data.wait}</div>`;
  const ordinal = (n) => { const ends = ["th", "st", "nd", "rd"], v = n % 100; return n + (ends[(v - 20) % 10] || ends[v] || ends[0]); };
  const tone = (value) => value > 0 ? " is-up" : value < 0 ? " is-down" : "";
  const signed = (value, digits = 1) => value ? `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)}` : "–";
  const rank = (item) => item.rankBefore ? `${ordinal(item.rankBefore)}${item.moved ? ` <i aria-hidden="true">→</i> ${ordinal(item.rankAfter)}` : ""}` : "";
  const heroes = data.ratings.filter(item => item.main).map(item => `<div class="tr-effect-hero">
      <small>${item.label}</small>
      <span class="tr-effect-hero-figure"><em>${item.before.toFixed(1)}</em><i aria-hidden="true">→</i><b>${item.after.toFixed(1)}</b></span>
      <span class="tr-effect-hero-foot"><b class="tr-effect-change${tone(item.change)}">${signed(item.change)}</b><span class="tr-effect-rank${tone(item.moved)}" title="League rank of ${data.count}">${rank(item)}</span></span>
    </div>`).join("");
  // Beside each rating, where it sits now (the tick) and after the trade (the bar), on the scale the ratings share.
  const low = 40, high = 85;
  const place = (value) => Math.max(0, Math.min(100, (value - low) / (high - low) * 100)).toFixed(1);
  const bar = (item) => `<td class="tr-effect-bar${tone(item.change)}" aria-hidden="true"><i><u style="width:${place(item.after)}%"></u><s style="left:${place(item.before)}%"></s></i></td>`;
  const rest = data.ratings.filter(item => !item.main).map(item => `<tr><th scope="row">${item.label}</th>${bar(item)}<td>${item.before.toFixed(1)}</td><td><b>${item.after.toFixed(1)}</b></td>
      <td class="tr-effect-change${tone(item.change)}">${signed(item.change)}</td><td class="tr-effect-rank${tone(item.moved)}" title="League rank of ${data.count}">${rank(item)}</td></tr>`).join("");
  const minuteBar = (item) => `<td class="tr-effect-bar${tone(item.change)}" aria-hidden="true"><i><u style="width:${Math.min(100, Number(item.after || 0) / 40 * 100).toFixed(1)}%"></u><s style="left:${Math.min(100, Number(item.before || 0) / 40 * 100).toFixed(1)}%"></s></i></td>`;
  const minuteRows = data.minutes.slice(0, 12).map(item => `<tr><th scope="row">${escapeHtml(item.name || "")}${item.traded ? `<small>${item.after == null ? "leaves" : "arrives"}</small>` : ""}</th>${minuteBar(item)}<td>${item.before == null ? "–" : Number(item.before).toFixed(0)}</td><td><b>${item.after == null ? "–" : Number(item.after).toFixed(0)}</b></td>
      <td class="tr-effect-change${tone(item.change)}">${signed(item.change, 0)}</td></tr>`).join("");
  return `<div class="tr-effect-team">
      <div class="tr-effect-heroes">${heroes}</div>
      <section><h4>Every rating</h4>
        <table class="tr-effect-table" data-no-sort aria-label="${escapeAttr(team)} team ratings before and after the trade"><thead><tr><th scope="col">Rating</th><th scope="col" aria-hidden="true"></th><th scope="col">Now</th><th scope="col">After</th><th scope="col">Change</th><th scope="col">League rank</th></tr></thead><tbody>${rest}</tbody></table></section>
      <section><h4 title="The coach's projected minutes a game, now and with the new roster">Who plays</h4>
        ${minuteRows ? `<table class="tr-effect-table tr-effect-minutes" data-no-sort aria-label="Minutes a game before and after the trade"><thead><tr><th scope="col">Player</th><th scope="col" aria-hidden="true"></th><th scope="col">Now</th><th scope="col">After</th><th scope="col">Change</th></tr></thead><tbody>${minuteRows}</tbody></table>` : `<p class="tr-effect-wait">Nobody's minutes change.</p>`}</section>
    </div>`;
}

// "What it does" › The money: the team's payroll over four seasons, each team's salary check, and the values.
function tradeEffectMoney(participants, viewed, candidate, multi) {
  const value = multi ? tradeMultiValuePreview(participants) : `<div class="trade-team-decisions">${(candidate?.evaluations || []).map(tradeEvaluationPanel).join("")}</div>${tradeSegmentedValueBoard(candidate, state.selectedFrom, state.selectedTo, userTeam(), state.tradePartner)}`;
  const checks = participants.map(row => `<div class="tr-effect-check"><strong>${teamLogoSrc(row.team) ? `<img src="${escapeAttr(teamLogoSrc(row.team))}" alt="" />` : ""}${escapeHtml(row.team)}</strong>${tradeSalaryGauge(tradeSalaryFlow(row.team, row.payload, row.selected, tradeReceivedAssets(row.team, participants)), {bars: false})}</div>`).join("");
  return `<div class="tr-effect-money">
      <section class="tr-lower-body" data-trade-page-body="0">${tradePayrollAnimation(participants, viewed.team)}</section>
      <section class="tr-effect-money-side">
        <h4>Salary check</h4><div class="tr-effect-checks">${checks}</div>
        <h4>Value</h4><div class="tr-effect-value tr-lower-body" data-trade-page-body="1"><div class="tr-value-page">${value}</div></div>
      </section>
    </div>`;
}

function tradeEffectPage(participants, candidate, multi) {
  const context = tradeIdentityContext();
  const viewed = participants.find(row => row.side === context.side) || participants[0];
  const tab = ["team", "court", "money"].includes(state.tradeEffectTab) ? state.tradeEffectTab : "team";
  const names = (row) => row.selected.length ? row.selected.map(asset => escapeHtml(asset.kind === "player" ? asset.name || "" : tradePickText(asset).short)).join(", ") : "nothing";
  const teams = `<div class="tr-effect-teams" role="tablist" aria-label="Whose team">${participants.map(row => `<button type="button" role="tab" data-trade-identity-team="${escapeAttr(row.side)}" aria-selected="${row.side === viewed.side}">${teamLogoSrc(row.team) ? `<img src="${escapeAttr(teamLogoSrc(row.team))}" alt="" />` : ""}<span>${escapeHtml(row.team)}</span></button>`).join("")}</div>`;
  const tabs = `<div class="tr-effect-tabs" role="tablist" aria-label="What it does">${[["team", "The team"], ["court", "On the court"], ["money", "The money"]].map(([id, label]) => `<button type="button" role="tab" data-trade-effect-tab="${id}" aria-selected="${tab === id}">${label}</button>`).join("")}</div>`;
  const summary = participants.map(row => `<span><b>${escapeHtml(row.team)}</b> gives ${names(row)}</span>`).join('<i aria-hidden="true">⇄</i>');
  const section = tab === "team" ? tradeEffectTeam(viewed.team)
    : tab === "court" ? `<div class="tr-effect-court tr-lower-body" data-trade-page-body="3"><div class="tr-identity-page">${tradeIdentityPage({openMinutes: true})}</div></div>`
    : tradeEffectMoney(participants, viewed, candidate, multi);
  return `<header class="tr-effect-head">${teams}${tabs}<p class="tr-effect-summary">${summary}</p></header>
    <div class="tr-effect-body" data-effect-tab="${tab}">${section}</div>`;
}

function tradePickParticipants() {
  if (state.tradeTab !== 'finder') return tradeWorkspaceParticipants().map(row=>({...row,receiverFor:asset=>tradeAssetDestination(row.team,asset)}));
  const target=state.tradeFinderTargetTeam, owner=target || userTeam(), other=target?userTeam():state.tradeFinderScope;
  const payload=state.data[target?'tradePartner':'tradeUser'] || {};
  const otherPayload=target?state.data.tradeUser:state.data.tradeRuleCounterparty?.team===other?state.data.tradeRuleCounterparty?.payload:other===state.tradePartner?state.data.tradePartner:{};
  return [{team:owner,payload,selected:target?state.selectedTo:state.selectedFrom,recipient:other},
    ...(other?[{team:other,payload:otherPayload || {},selected:[],recipient:owner}]:[])];
}

// Round 10: a pick's conditions (protection or swap right) are set in a pop-up that opens when the pick is added from
// the asset list, or from the pick's "Conditions" link in the deal, instead of a Draft Terms bar under the deal.
function tradePickRulePrefix(pickId) { return `pick-${String(pickId).replace(/[^A-Za-z0-9_]/g, "_")}-`; }
function tradePickRuleSummary(pickId) {
  const rule = (state.tradePickRules || []).find(row => row.pick_id === pickId && row.enabled !== false);
  if (!rule) return "";
  return rule.type === "protected_pick" ? `Protected #${rule.from}–${rule.through}` : rule.type === "pick_swap" ? "Swap right" : "";
}
function tradePickTermsPopover() {
  const pickId = state.tradePickTermsFor;
  if (!pickId || state.tradeTab === "finder" || !globalThis.TradePickTerms) return "";
  const rows = tradePickParticipants();
  const owner = rows.find(row => (row.selected || []).some(asset => asset.kind === "pick" && asset.id === pickId));
  const pick = owner?.selected.find(asset => asset.id === pickId);
  if (!pick || !TradePickTerms.eligible(pick)) { state.tradePickTermsFor = ""; return ""; }
  const only = rows.map(row => ({...row, selected: (row.selected || []).filter(asset => asset.kind === "pick" && asset.id === pickId)}));
  const rules = (state.tradePickRules || []).filter(rule => rule.pick_id === pickId);
  const title = typeof tradePickText === "function" ? tradePickText(pick).short : pick.label || pickId;
  const editor = rules.length ? TradePickTerms.markup(only, rules) : "";
  return `<div class="tr-terms-pop" role="dialog" aria-label="Conditions for ${escapeAttr(title)}"><div class="tr-terms-card">
    <header><strong>Conditions for ${escapeHtml(title)}</strong><span>${escapeHtml(owner.team)} gives this pick</span></header>
    ${editor || `<p class="tr-terms-none">No conditions: the pick conveys as it is.</p>`}
    <footer>${rules.length ? "" : `<button type="button" class="tr-text-button" data-pick-terms-add="protected_pick">Add protection</button><button type="button" class="tr-text-button" data-pick-terms-add="pick_swap">Add a swap right</button>`}<button type="button" class="tr-button is-primary" data-pick-terms-close>Done</button></footer>
  </div></div>`;
}
function wireTradePickTermsPopover(body) {
  const pickId = state.tradePickTermsFor;
  body.querySelectorAll("[data-pick-terms-open]").forEach(button => button.addEventListener("click", event => {
    event.stopPropagation();
    state.tradePickTermsFor = button.dataset.pickTermsOpen;
    renderTradeRoom();
  }));
  body.querySelector("[data-pick-terms-close]")?.addEventListener("click", () => { state.tradePickTermsFor = ""; renderTradeRoom(); });
  body.querySelector(".tr-terms-pop")?.addEventListener("click", event => { if (event.target.classList.contains("tr-terms-pop")) { state.tradePickTermsFor = ""; renderTradeRoom(); } });
  body.querySelectorAll("[data-pick-terms-add]").forEach(button => button.addEventListener("click", () => {
    const owner = tradePickParticipants().find(row => (row.selected || []).some(asset => asset.id === pickId));
    const pick = owner?.selected.find(asset => asset.id === pickId);
    if (!pick) return;
    const low = Number(pick.round) === 1 ? 1 : 31;
    const type = button.dataset.pickTermsAdd;
    state.tradePickRules = [...(state.tradePickRules || []).filter(rule => rule.pick_id !== pickId), type === "pick_swap"
      ? {key: `${tradePickRulePrefix(pickId)}1`, pick_id: pickId, type, other_pick_id: "", benefit: "better", enabled: true}
      : {key: `${tradePickRulePrefix(pickId)}1`, pick_id: pickId, type, from: low, through: low + 3, fallback_pick_ids: [], enabled: true}];
    state.tradeCandidate = null;
    renderTradeRoom();
  }));
}

function tradePickTermsMarkup() { return globalThis.TradePickTerms?.markup(tradePickParticipants(),state.tradePickRules || []) || ''; }
function tradePickRuleErrors() { return globalThis.TradePickTerms?.errors(state.tradePickRules || [],tradePickParticipants()) || []; }
function tradePickRulesRequest() { return globalThis.TradePickTerms?.request(state.tradePickRules || []) || []; }
function pruneTradePickRules() {
  if (globalThis.TradePickTerms) state.tradePickRules=TradePickTerms.prune(state.tradePickRules || [],tradePickParticipants());
}
function wireTradePickTerms(root) {
  globalThis.TradePickTerms?.wire(root,tradePickParticipants(),state.tradePickRules || [],(rules,focus)=>{
    state.tradePickRules=rules;
    state.tradeCandidate=null;
    state.tradeResults=[];
    state.tradeSearchCompleted=false;
    renderTradeRoom();
    if (focus) {
      const control=focus.add?els.modalRoot.querySelector('[data-pick-add]'):[...els.modalRoot.querySelectorAll('[data-pick-key]')].find(n=>n.dataset.pickKey===focus.key && n.dataset.pickField===focus.field);
      control?.focus({preventScroll:true});
    }
    loadTradeRuleCounterparty().catch(error=>showToast(error.message,true));
  });
}

async function loadTradeRuleCounterparty() {
  const team=state.tradeFinderScope, save=state.currentSave;
  if (state.tradeTab!=='finder' || state.tradeFinderTargetTeam || !team || state.data.tradeRuleCounterparty?.team===team) return;
  const payload=await action('team_assets',{...savePayload(),team});
  if (save!==state.currentSave || team!==state.tradeFinderScope || state.tradeTab!=='finder') return;
  state.data.tradeRuleCounterparty={team,payload};
  renderTradeRoom();
}

function tradeWorkspaceParticipants() {
  return [
    {team:userTeam(),side:"from",payload:state.data.tradeUser || {},selected:state.selectedFrom},
    {team:state.tradePartner,side:"to",payload:state.data.tradePartner || {},selected:state.selectedTo},
    ...(state.tradeAdditionalTeams || []).map(team => ({team,side:`extra:${team}`,payload:state.data.tradeAdditionalAssets?.[team] || {},selected:state.tradeExtraSelections?.[team] || []})),
  ];
}

function tradeRouteKey(owner, asset) { return `${owner}:${asset.kind}:${asset.id}`; }

function tradeAssetDestination(owner, asset, participants = tradeWorkspaceParticipants()) {
  const destination = state.tradeAssetRoutes?.[tradeRouteKey(owner,asset)];
  const others = participants.filter(row => row.team !== owner);
  if (others.some(row => row.team === destination)) return destination;
  const normal = owner === userTeam() ? state.tradePartner : userTeam();
  return others.find(row => row.team === normal)?.team || others[0]?.team || "";
}

function tradeReceivedAssets(team, participants = tradeWorkspaceParticipants()) {
  return participants.flatMap(sender => sender.team === team ? [] : sender.selected.filter(asset => tradeAssetDestination(sender.team,asset,participants) === team));
}

function tradeSidePayload(side) {
  if (side === "from") return state.data.tradeUser || {};
  if (side === "to") return state.data.tradePartner || {};
  return state.data.tradeAdditionalAssets?.[String(side).replace(/^extra:/,"")] || {};
}

async function addTradeParticipant(team) {
  if (!team || !state.teams.some(row => row.abbrev === team)) return;
  if (tradeWorkspaceParticipants().some(row => row.team === team)) return showToast("That team is already in this trade.",true);
  if ((state.tradeAdditionalTeams || []).length >= 4) return showToast("A trade can include at most six teams.", true);
  const save = state.currentSave;
  const payload = await action("team_assets", {...savePayload(),team});
  if (save !== state.currentSave || state.tradeTab !== "builder" || (state.tradeAdditionalTeams || []).length >= 4 || tradeWorkspaceParticipants().some(row => row.team === team)) return;
  state.tradeAdditionalTeams ||= [];
  state.tradeAdditionalTeams.push(team);
  state.tradeExtraSelections ||= {};
  state.tradeExtraSelections[team] = [];
  state.data.tradeAdditionalAssets ||= {};
  state.data.tradeAdditionalAssets[team] = payload;
  state.tradeRosterSide = `extra:${team}`;
  state.tradeCandidate = null;
  state.tradeIdentityPreview = null;
  renderTradeRoom();
}

function removeTradeParticipant(team) {
  if (!(state.tradeAdditionalTeams || []).includes(team)) return;
  let resetDestination = false;
  state.tradeAdditionalTeams = (state.tradeAdditionalTeams || []).filter(item => item !== team);
  if (state.tradeExtraSelections) delete state.tradeExtraSelections[team];
  for (const [key,destination] of Object.entries(state.tradeAssetRoutes || {})) {
    if (destination === team) resetDestination = true;
    if (key.startsWith(`${team}:`) || destination === team) delete state.tradeAssetRoutes[key];
  }
  if (state.tradeRosterSide === `extra:${team}`) state.tradeRosterSide = "from";
  pruneTradePickRules();
  state.tradeCandidate = null;
  state.tradeIdentityPreview = null;
  renderTradeRoom();
  if (resetDestination) showToast(`${team} removed; affected destinations reset.`);
}

function tradeMultiValuePreview(participants) {
  const totals = participants.map(row => ({...row,receives:tradeReceivedAssets(row.team,participants)}));
  const maximum = Math.max(1,...totals.flatMap(row => [selectedTradeValue(row.selected),selectedTradeValue(row.receives)]));
  return `<div class="trade-team-decisions">${(state.tradeCandidate?.evaluations || []).map(tradeEvaluationPanel).join("")}</div><section class="trade-multi-value"><header>Listed asset values</header>${totals.map(row => {
    const sent=selectedTradeValue(row.selected),received=selectedTradeValue(row.receives),delta=received-sent;
    return `<section><h4>${escapeHtml(row.team)}</h4><div class="trade-multi-value-flow"><span>Sends ${sent.toFixed(1)}</span><i aria-label="Outgoing listed value"><b style="width:${sent/maximum*100}%"></b></i><span>Receives ${received.toFixed(1)}</span><i class="receives" aria-label="Incoming listed value"><b style="width:${received/maximum*100}%"></b></i><strong>${delta>=0?"+":""}${delta.toFixed(1)} listed value change</strong></div></section>`;
  }).join("")}</section>`;
}

function tradeTeamHeading(team, payload) {
  const record = payload.record || {};
  const wins = Number(record.wins || 0);
  const losses = Number(record.losses || 0);
  return `<button type="button" class="approved-trade-team" data-trade-team-roster="${escapeAttr(team)}">${teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="${escapeAttr(team)} logo" />` : ""}<span><strong>${escapeHtml(team)}</strong><small>${wins}-${losses} · ${record.conference_rank ? `#${escapeHtml(record.conference_rank)} conference` : "season record"}</small></span></button>`;
}

// Round 10: a team is always its logo with its abbreviation; a pick is its logo mark with its short name.
function tradeValueTeamMark(team) {
  const logo = teamLogoSrc(team);
  return `<span class="tr-team-mark">${logo ? `<img src="${escapeAttr(logo)}" alt="" />` : ""}<b>${escapeHtml(team)}</b></span>`;
}
function tradeValueAssetLabel(detail, source) {
  const full = detail.label || detail.id || "";
  if (source && source.kind !== "player" && typeof tradePickText === "function") {
    const glyph = typeof draftAssetGlyph === "function" ? draftAssetGlyph(source, true, true) : "";
    return `<span class="tr-value-asset is-pick" title="${escapeAttr(full)}"><span class="tr-value-face">${glyph}</span><span>${escapeHtml(tradePickText(source).short)}</span></span>`;
  }
  return `<span class="tr-value-asset" title="${escapeAttr(full)}">${escapeHtml(full)}</span>`;
}

function tradeSegmentedValueBoard(candidate, outgoing, incoming, outgoingTeam, incomingTeam) {
  const breakdown = candidate?.value_breakdown || {};
  const archived = Object.keys(breakdown).length && breakdown.version !== 2;
  const normalized = (row, fallback) => row?.asset_details?.length
    ? row.asset_details
    : fallback.map((asset) => ({
        id: asset.id,
        label: asset.label || asset.id,
        adjusted_value: Number(asset.trade_value || 0),
        components: { asset_value: Number(asset.trade_value || 0) },
      }));
  const rows = [
    [outgoingTeam, normalized(breakdown.to_team_receives, outgoing), incomingTeam, breakdown.to_team_receives],
    [incomingTeam, normalized(breakdown.from_team_receives, incoming), outgoingTeam, breakdown.from_team_receives],
  ];
  const all = rows.flatMap(([, details]) => details);
  const maximum = Math.max(1, ...all.map((asset) => Math.max(
    Object.values(asset.components || {}).filter((value) => Number(value) > 0).reduce((sum, value) => sum + Number(value), 0),
    Object.values(asset.components || {}).filter((value) => Number(value) < 0).reduce((sum, value) => sum + Math.abs(Number(value)), 0),
  )), ...rows.map(([, details]) => Math.abs(details.reduce((sum, asset) => sum + Number(asset.adjusted_value || 0), 0))));
  // Round 10: single assets are drawn against the largest single asset (not the team total), so their bars spread
  // out; the team totals have their own scale. With no negative parts anywhere, the bars use the full width.
  const partSum = (asset, sign) => Object.values(asset.components || {}).filter((value) => sign * Number(value) > 0).reduce((sum, value) => sum + Math.abs(Number(value)), 0);
  const assetMaximum = Math.max(1, ...all.map((asset) => Math.max(partSum(asset, 1), partSum(asset, -1))));
  const totalMaximum = Math.max(1, ...rows.map(([, details, , pack]) => Math.abs(pack?.total == null ? details.reduce((sum, asset) => sum + Number(asset.adjusted_value || 0), 0) : Number(pack.total))));
  const sourceAssets = new Map([...(outgoing || []), ...(incoming || [])].map((asset) => [asset.id, asset]));
  const positiveOnly = all.every((asset) => partSum(asset, -1) < 0.005);
  void maximum;
  const labels = { quality: "Quality", age_upside: "Age and growth value", contract: "Contract", scarcity: "Scarcity", playoffs: "Playoffs", health: "Health", fit: "Fit", role: "Projected role", retention: "Recent acquisition", draft_capital: "Draft capital", swap_value: "Swap value", asset_value: "Asset value" };
  const explanations = {quality:"Current on-court contribution.",age_upside:"Age curve and remaining development; older players can have a negative age adjustment even with no upside remaining.",contract:"Salary value relative to contribution, not salary in dollars.",scarcity:"How difficult this skill set is to replace.",playoffs:"Contribution expected to translate to playoff basketball.",health:"Injury risk reduces value.",fit:"Fit with this team's needs.",role:"Change from the listed value for the projected role after outgoing players leave. Fewer usable minutes can mean a large reduction; this is not a ratings penalty.",retention:"Extra cost of moving a recently acquired player.",draft_capital:"Pick value including year, projected position and protections.",swap_value:"Value of the swap right, not ownership of an extra pick."};
  // Round 7: a listed value (before the other team answers) is drawn in the asset's own colour, the one beside it in
  // the deal, never grey.
  const bar = (components, tint = "", scale = assetMaximum) => {
    const entries = Object.entries(components || {}).filter(([, value]) => Math.abs(Number(value)) >= 0.005);
    const positive = entries.filter(([, value]) => Number(value) > 0);
    const negative = entries.filter(([, value]) => Number(value) < 0).reverse();
    return `<div class="trade-value-diverging"><span class="negative-side">${negative.map(([key, value]) => `<i class="value-${escapeAttr(key)}" style="width:${clampNumber(Math.abs(Number(value)) / scale * 100, 0, 100)}%" title="${escapeAttr(`${labels[key] || rowLabel(key)} ${Number(value).toFixed(1)}`)}"></i>`).join("")}</span><b></b><span class="positive-side">${positive.map(([key, value]) => `<i class="value-${escapeAttr(key)}" style="width:${clampNumber(Number(value) / scale * 100, 0, 100)}%${tint && key === "asset_value" ? `;background:${tint}` : ""}" title="${escapeAttr(`${labels[key] || rowLabel(key)} +${Number(value).toFixed(1)}`)}"></i>`).join("")}</span></div>`;
  };
  const componentKeys = [...new Set(all.flatMap((asset) => Object.keys(asset.components || {})))];
  return `<section class="approved-trade-values${positiveOnly ? " is-positive-only" : ""}"><header>${archived ? 'Archived asset estimates' : 'Receiving-team asset values'}</header>${archived ? '<p class="trade-value-help">This saved offer uses the older chart calculation. Review it in the builder and evaluate again for corrected totals; these archived bars are not the decision ledger.</p>' : ''}<details class="trade-value-help"><summary>What changes the listed value?</summary><p>Listed value is a market reference, not OVR or dollars. These bars show value to the receiving team: right adds value, left subtracts it. Age, upside, contract and health are already included in the reference value; the colored segments explain that value, not extra bonuses. Projected role and fit depend on the destination roster. Package adjustment discounts a bundle of depth relative to a concentrated return. Strategy is separate, so this total is not an acceptance score.</p></details>${rows.map(([team, details, destination, pack]) => {
    const subtotal = details.reduce((sum, asset) => sum + Number(asset.adjusted_value || 0), 0);
    const net = pack?.total == null ? subtotal : Number(pack.total);
    const adjustment = net-subtotal;
    return `<div class="trade-value-team"><strong title="${escapeAttr(`Valued by ${destination}`)}">${tradeValueTeamMark(team)} sends</strong>${details.length ? details.map((asset, index) => `<div class="approved-value-row" title="${escapeAttr(`${asset.listed_value == null ? '' : `Listed ${Number(asset.listed_value).toFixed(1)} · `}${asset.expected_role || ''}`)}">${tradeValueAssetLabel(asset, sourceAssets.get(asset.id))}${bar(asset.components, typeof TRADE_ASSET_COLORS === "object" ? TRADE_ASSET_COLORS[index % TRADE_ASSET_COLORS.length] : "")}<em>${Number(asset.adjusted_value || 0).toFixed(1)}</em></div>`).join("") : `<div class="trade-value-empty">No assets selected</div>`}${Math.abs(adjustment)>.05 ? `<div class="approved-value-row"><span>Package adjustment</span>${bar({asset_value:adjustment}, "", totalMaximum)}<em>${adjustment.toFixed(1)}</em></div>` : ''}<div class="approved-value-row net"><span>Roster value</span>${bar({ asset_value: net }, "#9ec9ff", totalMaximum)}<em>${net.toFixed(1)}</em></div></div>`;
  }).join("")}<footer>${componentKeys.map((key) => `<span class="value-${escapeAttr(key)}" title="${escapeAttr(explanations[key] || labels[key] || rowLabel(key))}">${escapeHtml(labels[key] || rowLabel(key))}</span>`).join("")}</footer><details class="trade-value-help"><summary>Value components</summary><dl>${componentKeys.filter(key=>explanations[key]).map(key=>`<div><dt>${escapeHtml(labels[key])}</dt><dd>${escapeHtml(explanations[key])}</dd></div>`).join('')}</dl></details></section>`;
}

function tradeCapImpactRows(payload, receives, sends, seasons) {
  const salaryDelta = (season) => receives.reduce((sum, item) => sum + Number(item.salary_by_year?.[season] || 0), 0) - sends.reduce((sum, item) => sum + Number(item.salary_by_year?.[season] || 0), 0);
  const knownSalaries = [...receives,...sends].every(item => item.kind !== "player" || Object.keys(item.salary_by_year || {}).length > 0);
  return seasons.map((season) => {
    const cap = payload.cap_by_year?.[season] || {};
    const delta = knownSalaries ? salaryDelta(season) : null;
    return {
      season,
      delta,
      payroll: cap.salary_total_millions == null || delta === null ? null : Number(cap.salary_total_millions) + delta,
      players: !payload.players ? null : payload.players.length + receives.filter((item) => item.kind === "player").length - sends.filter((item) => item.kind === "player").length,
      tax: cap.tax_space_millions == null || delta === null ? null : Number(cap.tax_space_millions) - delta,
      hard: cap.hard_cap_space_millions == null || delta === null ? null : Number(cap.hard_cap_space_millions) - delta,
    };
  });
}

function tradeCapDeltaChart(rows) {
  const maxDelta = Math.max(1, ...rows.map((row) => Math.abs(Number(row.delta || 0))));
  return `<div class="trade-cap-delta-chart">${rows.map((row) => {
    const delta = Number(row.delta || 0);
    const height = clampNumber(Math.abs(delta) / maxDelta * 44, delta ? 5 : 0, 44);
    return `<div class="trade-cap-delta-year"><span>${escapeHtml(shortSeasonLabel(row.season))}</span><div class="trade-cap-delta-track"><b></b>${delta > 0 ? `<i class="salary-added" style="height:${height}%"></i>` : delta < 0 ? `<i class="space-gained" style="height:${height}%"></i>` : ""}</div><strong class="${delta > 0 ? "negative" : delta < 0 ? "positive" : ""}">${delta ? `${delta > 0 ? "+" : "−"}${money(Math.abs(delta))}` : "—"}</strong></div>`;
  }).join("")}<div class="trade-cap-delta-legend"><span class="salary-added">Added salary</span><span class="space-gained">Cap space gained</span></div></div>`;
}

function tradeCapImpactTeam(team, payload, rows) {
  return `<div class="approved-trade-cap-team"><strong>${escapeHtml(team)}</strong>${tradeCapDeltaChart(rows)}<table><thead><tr><th>Year</th><th>Payroll</th><th>Players</th><th>Tax room</th><th>Hard-cap room</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${escapeHtml(shortSeasonLabel(row.season))}</td><td>${row.payroll === null ? "—" : money(row.payroll)} <small class="${row.delta > 0 ? "negative" : row.delta < 0 ? "positive" : ""}">${row.delta ? `${row.delta > 0 ? "+" : "−"}${money(Math.abs(row.delta))}` : ""}</small></td><td>${row.players ?? "—"}</td><td class="${row.tax < 0 ? "negative" : "positive"}">${row.tax === null ? "—" : signedMoney(row.tax)}</td><td class="${row.hard < 0 ? "negative" : "positive"}">${row.hard === null ? "—" : signedMoney(row.hard)}</td></tr>`).join("")}</tbody></table></div>`;
}

function tradeFourYearImplications(userPayload, partnerPayload, outgoing, incoming, participants = null) {
  const seasons = [...new Set((participants || [{payload:userPayload},{payload:partnerPayload}]).flatMap(row => Object.keys(row.payload.cap_by_year || {})))].sort().slice(0, 4);
  const teams = participants ? participants.map(row => ({team:row.team,payload:row.payload,sends:row.selected,receives:tradeReceivedAssets(row.team,participants)})) : [
    {team:userTeam(),payload:userPayload,receives:incoming,sends:outgoing},
    {team:state.tradePartner,payload:partnerPayload,receives:outgoing,sends:incoming},
  ];
  teams.forEach(team => { team.after = tradeCapImpactRows(team.payload, team.receives, team.sends, seasons); });
  const colorPlayerIds = [...new Set(teams.flatMap(team => [...(team.payload.players || []),...team.receives.filter(asset => asset.kind === "player")].map(player => player.id)))].sort();
  const scaleMaximum = Math.max(1,...teams.flatMap(team => seasons.flatMap((season,index) => {
    const cap = team.payload.cap_by_year?.[season] || {};
    return [Number(cap.salary_total_millions || 0), Number(cap.tax_line_millions || 0), Number(cap.hard_cap_millions || 0), team.after[index].payroll || 0];
  }))) * 1.06;
  const charts = teams.map(({team,payload,receives,sends,after}) => [false,true].map(changed => {
    const removed = new Set(sends.filter(asset => asset.kind === "player").map(asset => asset.id));
    const roster = changed ? [...(payload.players || []).filter(player => !removed.has(player.id)), ...receives.filter(asset => asset.kind === "player")] : payload.players || [];
    const payroll = Object.fromEntries(seasons.map((season,index) => [season,changed ? after[index].payroll : payload.cap_by_year?.[season]?.salary_total_millions]));
    const known = seasons.length === 4 && Object.values(payroll).every(value => tradeKnownNumber(value) !== null);
    return `<section class="trade-payroll-frame"><header>${escapeHtml(team)} · ${changed ? "After" : "Before"}</header>${known ? salaryHorizonChart({seasons,rows:roster,capByYear:payload.cap_by_year || {},payrollByYear:payroll,scaleMaximum,colorPlayerIds}) : '<div class="trade-package-empty">Scheduled payroll unavailable</div>'}</section>`;
  }).join("")).join("");
  const ledger = teams.map(({team,after}) => `<section><h4>${escapeHtml(team)} after trade</h4><table><thead><tr><th>Year</th><th>Payroll</th><th>Change</th><th>Tax room</th><th>Hard-cap room</th></tr></thead><tbody>${after.map(row => `<tr><th>${escapeHtml(shortSeasonLabel(row.season))}</th><td>${row.payroll === null ? "—" : money(row.payroll)}</td><td class="${row.delta > 0 ? "negative" : "positive"}">${row.delta === null ? "—" : signedMoney(row.delta)}</td><td class="${row.tax < 0 ? "negative" : "positive"}">${row.tax === null ? "—" : signedMoney(row.tax)}</td><td class="${row.hard < 0 ? "negative" : "positive"}">${row.hard === null ? "—" : signedMoney(row.hard)}</td></tr>`).join("")}</tbody></table></section>`).join("");
  return `<section class="approved-trade-cap"><div class="trade-payroll-plots" tabindex="0" aria-label="Four-year payroll before and after trade">${charts}</div><div class="trade-payroll-ledgers">${ledger}</div></section>`;
}

// The trade's payroll change, animated (taste deck round 2: payroll always in the four-year segmented chart, and the
// change from the trade animated so you see it happen). One frame per team: its payroll today with the players it
// sends outlined, which then gives way to its payroll after the trade with the arrivals outlined. Plays once on
// opening; the Replay button plays it again. Same chart, colours and scale as the payroll window.
function tradePayrollAnimation(participants, only = "") {
  const seasons = [...new Set(participants.flatMap(row => Object.keys(row.payload?.cap_by_year || {})))].sort().slice(0, 4);
  if (seasons.length < 4) return `<div class="trade-package-empty">Scheduled payroll unavailable</div>`;
  const teams = participants.map(row => {
    const receives = tradeReceivedAssets(row.team, participants);
    return {team: row.team, payload: row.payload || {}, sends: row.selected, receives, after: tradeCapImpactRows(row.payload || {}, receives, row.selected, seasons)};
  });
  const colorPlayerIds = [...new Set(teams.flatMap(team => [...(team.payload.players || []), ...team.receives.filter(asset => asset.kind === "player")].map(player => player.id)))].sort();
  const scaleMaximum = Math.max(1, ...teams.flatMap(team => seasons.flatMap((season, index) => {
    const cap = team.payload.cap_by_year?.[season] || {};
    return [Number(cap.salary_total_millions || 0), Number(cap.tax_line_millions || 0), Number(cap.hard_cap_millions || 0), team.after[index].payroll || 0];
  }))) * 1.06;
  const frames = teams.filter(({team}) => !only || team === only).map(({team, payload, sends, receives, after}) => {
    const leaving = sends.filter(asset => asset.kind === "player").map(asset => String(asset.id));
    const arriving = receives.filter(asset => asset.kind === "player").map(asset => String(asset.id));
    const removed = new Set(leaving);
    const chart = (changed) => salaryHorizonChart({seasons, capByYear: payload.cap_by_year || {}, scaleMaximum, colorPlayerIds,
      rows: changed ? [...(payload.players || []).filter(player => !removed.has(String(player.id))), ...receives.filter(asset => asset.kind === "player")] : payload.players || [],
      payrollByYear: Object.fromEntries(seasons.map((season, index) => [season, changed ? after[index].payroll : payload.cap_by_year?.[season]?.salary_total_millions])),
      markIds: Object.fromEntries((changed ? arriving : leaving).map(id => [id, changed ? "is-arriving" : "is-leaving"]))});
    const first = after[0] || {};
    const change = first.delta === null || first.delta === undefined ? "" : `<b class="${first.delta > 0 ? "is-up" : first.delta < 0 ? "is-down" : ""}">${signedMoney(first.delta)}</b>`;
    return `<figure class="tr-payroll-frame" ${teamBrandStyle(team)}>
        <figcaption>${teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : ""}<strong>${escapeHtml(team)}</strong>${change}<span class="tr-payroll-phase"><em class="is-before">Now</em><em class="is-after">After the trade</em></span></figcaption>
        <div class="tr-payroll-stage"><div class="tr-payroll-layer is-before">${chart(false)}</div><div class="tr-payroll-layer is-after">${chart(true)}</div></div>
        ${tradePayrollTable(payload, after, seasons)}
      </figure>`;
  }).join("");
  return `<section class="tr-payroll${state.tradePayrollPlayed ? " is-settled" : " is-playing"}" aria-label="Four-year payroll, now and after the trade">
      <header class="tr-payroll-head"><h4>Payroll, next four seasons</h4><button type="button" class="tr-text-button" data-trade-payroll-replay>Replay</button></header>
      <div class="tr-payroll-frames" style="--tr-frames:${only ? 1 : teams.length}">${frames}</div>
    </section>`;
}

// Round 11: the Finder shows the same four-season payroll chart as the deal (same proportions, colours and scale): the
// shopped players outlined in today's payroll, or the targets added and outlined, with the small now / after table.
function tradeFinderPayrollChart(targetMode, selection) {
  const payload = state.data.tradeUser || {};
  const seasons = Object.keys(payload.cap_by_year || {}).sort().slice(0, 4);
  if (seasons.length < 4 || typeof salaryHorizonChart !== "function") return "";
  const receives = targetMode ? selection : [];
  const sends = targetMode ? [] : selection;
  const after = tradeCapImpactRows(payload, receives, sends, seasons);
  const players = payload.players || [];
  const arriving = receives.filter(asset => asset.kind === "player");
  const colorPlayerIds = [...new Set([...players, ...arriving].map(player => player.id))].sort();
  const scaleMaximum = Math.max(1, ...seasons.flatMap((season, index) => {
    const cap = payload.cap_by_year?.[season] || {};
    return [Number(cap.salary_total_millions || 0), Number(cap.tax_line_millions || 0), Number(cap.hard_cap_millions || 0), after[index].payroll || 0];
  })) * 1.06;
  const marked = (targetMode ? arriving : sends.filter(asset => asset.kind === "player")).map(asset => String(asset.id));
  const chart = salaryHorizonChart({seasons, capByYear: payload.cap_by_year || {}, scaleMaximum, colorPlayerIds,
    rows: targetMode ? [...players, ...arriving] : players,
    payrollByYear: Object.fromEntries(seasons.map((season, index) => [season, targetMode ? after[index].payroll : payload.cap_by_year?.[season]?.salary_total_millions])),
    markIds: Object.fromEntries(marked.map(id => [id, targetMode ? "is-arriving" : "is-leaving"]))});
  return `<div class="tr-finder-payroll${marked.length ? " is-shopping" : ""}">${chart}${tradePayrollTable(payload, after, seasons)}</div>`;
}

// Under each payroll chart (round 4): the four seasons as a small table, payroll now, after the trade, and the change.
function tradePayrollTable(payload, after, seasons) {
  const rows = seasons.map((season, index) => {
    const now = tradeKnownNumber(payload.cap_by_year?.[season]?.salary_total_millions);
    const row = after[index] || {};
    const delta = row.delta === null || row.delta === undefined ? null : Number(row.delta);
    const tone = delta > 0.05 ? "is-up" : delta < -0.05 ? "is-down" : "";
    return `<tr><th scope="row">${escapeHtml(shortSeasonLabel(season))}</th><td>${now === null ? "—" : money(now)}</td><td>${row.payroll === null || row.payroll === undefined ? "—" : money(row.payroll)}</td><td class="${tone}">${delta === null ? "—" : Math.abs(delta) < 0.05 ? "—" : signedMoney(delta)}</td></tr>`;
  }).join("");
  return `<table class="tr-payroll-table"><thead><tr><th>Season</th><th>Now</th><th>After</th><th>Change</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// The asset list for one team: every player and pick it could send. Table rules: one dark header line, centred
// columns (the name left), every header sorts, sorted column shaded and bold, stripes, whole-row hover. A row click
// adds or removes the asset; the name opens the player card.
const TRADE_ASSET_SORTS = {
  name: asset => String(asset.name || asset.label || "").toLowerCase(),
  pos: asset => asset.kind === "player" ? String(asset.position || "") : null,
  age: asset => tradeKnownNumber(asset.age),
  height: asset => { const match = String(asset.height || "").match(/(\d+)'(\d+)/); return match ? Number(match[1]) * 12 + Number(match[2]) : null; },
  roles: asset => asset.kind === "player" ? String(asset.primary_off_role || "") : null,
  ovr: asset => tradeKnownNumber(asset.overall ?? asset.ratings?.overall),
  off: asset => tradeKnownNumber(asset.offense ?? asset.ratings?.offense),
  def: asset => tradeKnownNumber(asset.defense ?? asset.ratings?.defense),
  runway: asset => tradeKnownNumber(asset.upside_remaining),
  injury: asset => tradeKnownNumber(asset.health_risk),
  contract: asset => { const values = Object.values(asset.salary_by_year || {}).map(Number).filter(value => value > 0); return values.length ? values[0] : null; },
  value: asset => tradeKnownNumber(asset.trade_value),
};
const TRADE_ASSET_ASCENDING = new Set(["name", "pos", "roles", "injury"]);

function sortTradeAssets(assets, sort) {
  const read = TRADE_ASSET_SORTS[sort?.key];
  if (!read) return assets;
  const direction = sort.dir === "asc" ? 1 : -1;
  return [...assets].sort((a, b) => {
    const left = read(a), right = read(b);
    if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1;
    return (typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right))) * direction;
  });
}

function assetColumn(title, payload, side, team, options = {}) {
  const allAssets = payload.assets || [];
  const filter = state.tradeAssetFilters?.[side] || "all";
  const assets = allAssets.filter((asset) => {
    if (filter === "all") return true;
    if (filter === "players") return asset.kind === "player";
    if (filter === "picks") return asset.kind === "pick";
    return asset.kind === "pick_swap";
  });
  const sort = state.tradeAssetSorts?.[side] || {key: "value", dir: "desc"};
  const counts = {all: allAssets.length, players: allAssets.filter(a => a.kind === "player").length, picks: allAssets.filter(a => a.kind === "pick").length, swaps: allAssets.filter(a => a.kind === "pick_swap").length};
  const filters = [["all", "All"], ["players", "Players"], ["picks", "Picks"], ["swaps", "Swaps"]].filter(([value]) => value === "all" || counts[value] || filter === value);
  // Round 6 ("I never like scrolling"): the list shows the rows that fit, with pages, instead of a scrolling list.
  // All rows are rendered; fitTradeAssetPages() hides the ones off the current page and fills in the pager.
  const sorted = sortTradeAssets(assets, sort);
  return `
    <section class="trade-asset-column tr-picker" ${teamBrandStyle(team)}>
      <header class="tr-picker-head">
        ${options.tabs || `<div class="trade-team-lockup">${teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : ""}<strong>${escapeHtml(title)}</strong></div>`}
        <div class="tr-filter" role="group" aria-label="${escapeAttr(title)} filter">${filters.map(([value, label]) => `<button type="button" data-asset-filter-side="${escapeAttr(side)}" data-asset-filter="${value}" aria-pressed="${filter === value}" class="${filter === value ? "active" : ""}">${label}</button>`).join("")}</div>
        <nav class="tr-pager" data-asset-pager="${escapeAttr(side)}" aria-label="${escapeAttr(title)} pages" hidden></nav>
      </header>
      ${typeof tradeWantsStrip === 'function' ? tradeWantsStrip(payload) : ''}
      <div class="trade-asset-list is-paged" data-trade-scroll="catalog-${escapeAttr(side)}" data-trade-fit-side="${escapeAttr(side)}" aria-label="${escapeAttr(title)}">
        ${assets.length ? tradeAssetTable(sorted, {side, label: title, sort}) : `<div class="trade-list-empty">No ${filter === "all" ? "tradeable assets" : escapeHtml(filter)} available for ${escapeHtml(team)}.</div>`}
      </div>
    </section>`;
}

// Pages for the trade asset lists: as many rows as fit in the list's room, the rest on further pages. Works on the
// rendered rows in place (no re-render, so it never interrupts the trade room while it loads).
function fitTradeAssetPages(root) {
  root.querySelectorAll("[data-trade-fit-side]").forEach((list) => {
    const side = list.dataset.tradeFitSide;
    const rows = [...list.querySelectorAll("tbody > tr")];
    const pager = root.querySelector(`[data-asset-pager="${CSS.escape(side)}"]`);
    if (!rows.length || !pager) return;
    rows.forEach(row => { row.hidden = false; });
    const rowHeight = rows[0].offsetHeight || 34;
    if (!list.clientHeight) return;
    const room = list.clientHeight - (list.querySelector("thead")?.offsetHeight || 0) - 2;
    const size = Math.max(4, Math.floor(room / rowHeight));
    const pages = Math.max(1, Math.ceil(rows.length / size));
    state.tradeAssetPages ||= {};
    const page = Math.min(pages - 1, Math.max(0, Number(state.tradeAssetPages[side]) || 0));
    state.tradeAssetPages[side] = page;
    rows.forEach((row, index) => { row.hidden = index < page * size || index >= (page + 1) * size; });
    pager.hidden = pages < 2;
    if (pages < 2) { pager.innerHTML = ""; return; }
    const button = (target, label, aria) => `<button type="button" data-asset-page="${target}" aria-label="${escapeAttr(aria)}"${target === page ? ' aria-current="page" class="active"' : ""}${target < 0 || target >= pages ? " disabled" : ""}>${label}</button>`;
    pager.innerHTML = button(page - 1, "‹", "Previous page") + Array.from({length: pages}, (_, index) => button(index, String(index + 1), `Page ${index + 1}`)).join("") + button(page + 1, "›", "Next page");
    pager.querySelectorAll("[data-asset-page]").forEach(control => control.addEventListener("click", () => {
      state.tradeAssetPages[side] = Number(control.dataset.assetPage) || 0;
      fitTradeAssetPages(root);
    }));
  });
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("resize", () => { if (state.modal?.kind === "tradeRoom" && els.modalRoot) fitTradeAssetPages(els.modalRoot); });
}

function assetButton(asset, side, maxValue = 100, team = "") {
  return tradeAssetRow(asset, {side});
}

function renderTradeFinder(root) {
  const body = root.querySelector("#tradeBody");
  if (!body) return;
  const targetMode = Boolean(state.tradeFinderTargetTeam);
  const finderTeam = targetMode ? state.tradeFinderTargetTeam : userTeam();
  const selection = targetMode ? state.selectedTo : state.selectedFrom;
  const side = targetMode ? "to" : "from";
  const userAssets = state.data[targetMode ? "tradePartner" : "tradeUser"] || {};
  const seasons = Object.keys(userAssets.cap_by_year || {}).sort().slice(0, 4);
  const capRows = targetMode
    ? tradeCapImpactRows(state.data.tradeUser || {}, selection, [], Object.keys(state.data.tradeUser?.cap_by_year || {}).sort().slice(0, 4))
    : tradeCapImpactRows(userAssets, [], selection, seasons);
  const fresh = state.tradeFreshAsset || "";
  state.tradeFreshAsset = "";
  const scopeName = state.tradeFinderScope || "the league";
  // Two steps, like the Builder (checkpoint 14, "finish the trade room"): what you shop or want on the first page, the
  // trades the game found on the second, so each has the whole window. state.tradeFinderView is "pick" or "results".
  const searching = Boolean(state.tradeFinderSearching);
  const searched = state.tradeSearchCompleted || searching;
  const view = state.tradeFinderView === "results" && searched ? "results" : "pick";
  const step = (target, number, label, count = "") => `<button type="button" data-finder-view="${target}" ${view === target ? 'aria-current="step"' : ""} ${target === "results" && !searched ? "disabled" : ""}><i>${number}</i>${label}${count === "" ? "" : `<b class="tr-steps-found">${count}</b>`}</button>`;
  const clear = `<button id="clearTradeMarket" type="button" class="tr-text-button" ${selection.length || state.tradeResults.length ? "" : "disabled"}>Clear</button>`;
  const find = `<button id="runTrade" type="button" class="tr-button is-primary" ${selection.length && !tradePickRuleErrors().length ? "" : "disabled"}>Find trades</button>`;
  const steps = `<nav class="tr-steps" aria-label="Finder steps">${step("pick", 1, "Pick assets")}${step("results", 2, "Found trades", state.tradeResults.length || "")}<span class="tr-steps-onward">${clear}${view === "pick" ? find : ""}</span></nav>`;
  body.innerHTML = view === "pick" ? `
    <div class="trade-finder-layout tr-finder tr-finder-page is-pick">
      ${steps}
      <div class="tr-finder-body">
        ${assetColumn(`${finderTeam} ${targetMode ? "target" : "available"} assets`, userAssets, side, finderTeam)}
        <section class="trade-finder-brief tr-finder-brief" data-trade-scroll="finder-brief" ${teamBrandStyle(userTeam())}>
          <header class="tr-side-head"><span class="tr-side-team">${teamLogoSrc(finderTeam) ? `<img src="${escapeAttr(teamLogoSrc(finderTeam))}" alt="" />` : ""}<strong>${targetMode ? `Get from ${escapeHtml(finderTeam)}` : `Shop to ${escapeHtml(scopeName)}`}</strong></span><span class="trade-selection-count">${selection.length} of 2</span></header>
          <ul class="tr-tiles" data-trade-scroll="selected-${escapeAttr(side)}">${selection.length ? selection.map(asset => tradeDealTile(asset, {removeSide: side, fresh: fresh === `${side}:${asset.kind}:${asset.id}`})).join("") : `<li class="tr-tiles-empty"><span>Choose up to two assets from the list</span></li>`}</ul>
          ${selection.some(asset => asset.kind !== "player") || (state.tradePickRules || []).length ? tradePickTermsMarkup() : ""}
          <div class="trade-finder-cap"><header>${teamLogoSrc(userTeam()) ? `<img src="${escapeAttr(teamLogoSrc(userTeam()))}" alt="" />` : ""}<span>${escapeHtml(userTeam())} payroll, next four seasons</span></header>${tradeFinderPayrollChart(targetMode, selection) || tradeCapDeltaChart(capRows)}</div>
        </section>
      </div>
    </div>` : `
    <div class="trade-finder-layout tr-finder tr-finder-page is-results">
      ${steps}
      <section class="trade-finder-results tr-finder-results">
        <div id="tradeResults" class="trade-results-list" data-trade-scroll="finder-results" aria-live="polite">${searching ? `<p class="tr-effect-wait" role="status">Finding trades…</p>` : tradeResultCards(state.tradeResults)}</div>
      </section>
    </div>`;
  wireTradeAssetControls(body);
  wireTradeInsightPagers(body);
  body.querySelectorAll("[data-finder-view]").forEach(button => button.addEventListener("click", () => { state.tradeFinderView = button.dataset.finderView; renderTradeRoom(); }));
  body.querySelector("#runTrade")?.addEventListener("click", () => runTradeSearch().catch(error => showToast(error.message || String(error), true)));
  body.querySelector("#clearTradeMarket").addEventListener("click", () => {
    state.tradePickRules = [];
    state.selectedFrom = [];
    state.selectedTo = [];
    state.tradeResults = [];
    state.tradeSearchCompleted = false;
    state.tradeFinderView = "pick";
    renderTradeRoom();
  });
  body.querySelectorAll("[data-inspect-finder]").forEach((button) => {
    button.addEventListener("click", () => inspectFinderTrade(Number(button.dataset.inspectFinder)).catch(error => showToast(error.message || String(error), true)));
  });
  wireDashboardPlayerCards(body);
}

function hydrateTradeSelection(specs, payload) {
  const assets = payload?.assets || [];
  return (specs || []).map((spec) => {
    const id = spec.id || spec.value;
    return assets.find((asset) => asset.kind === spec.kind && (asset.id === id || asset.value === id)) || {
      ...spec,
      id,
      label: spec.label || spec.name || id,
      trade_value: Number(spec.trade_value || 0),
      salary_by_year: spec.salary_by_year || {},
    };
  });
}

async function inspectFinderTrade(index) {
  const candidate = state.tradeResults[index];
  const proposal = candidate?.proposal || {};
  if (!candidate) return;
  rememberTradeWorkspace();
  const fromTeam = teamLabel(proposal.from_team_id || proposal.from_team || "");
  const toTeam = teamLabel(proposal.to_team_id || proposal.to_team || "");
  const userIsFrom = fromTeam === userTeam();
  const previousPartner = state.tradePartner;
  state.tradePartner = userIsFrom ? toTeam : fromTeam;
  if (previousPartner !== state.tradePartner || !state.data.tradePartner?.assets) await loadTradeRoomAssets();
  const originals = specs => (specs || []).map(spec=>{
    const term=(candidate.pick_obligation_terms || []).find(t=>t.id===(spec.id || spec.value) && t.pending_asset_grant);
    return term ? {kind:'pick',id:term.primary_pick_id || term.team_a_pick_id} : spec;
  });
  state.selectedFrom = hydrateTradeSelection(originals(userIsFrom ? proposal.from_assets : proposal.to_assets), state.data.tradeUser);
  state.selectedTo = hydrateTradeSelection(originals(userIsFrom ? proposal.to_assets : proposal.from_assets), state.data.tradePartner);
  state.tradePickRules = (candidate.ui_pick_rules || []).map((rule,i)=>({...rule,key:`condition-${i+1}`,enabled:true,fallback_pick_ids:[...(rule.fallback_pick_ids || [])]}));
  state.tradeCandidate = candidate;
  state.tradeTab = "builder";
  renderTradeRoom();
}

async function evaluateBuiltTrade() {
  if (!tradeWorkspaceParticipants().some(row => row.selected.length)) return showToast("Select at least one asset.", true);
  if (tradePickRuleErrors().length) return showToast(tradePickRuleErrors()[0].message,true);
  const save = state.currentSave, partner = state.tradePartner;
  const request = () => {
    if (!(state.tradeAdditionalTeams || []).length) return {from_team:userTeam(),to_team:state.tradePartner,
      from_assets:state.selectedFrom.map(assetSpec),to_assets:state.selectedTo.map(assetSpec),pick_rules:tradePickRulesRequest()};
    const transfers = [];
    for (const row of tradeWorkspaceParticipants()) for (const asset of row.selected) {
      const to = tradeAssetDestination(row.team,asset);
      let leg = transfers.find(leg => leg.from_team_id === row.team && leg.to_team_id === to);
      if (!leg) { leg = {from_team_id:row.team,to_team_id:to,assets:[]}; transfers.push(leg); }
      leg.assets.push(assetSpec(asset));
    }
    return {transfers,pick_rules:tradePickRulesRequest()};
  };
  const selectionKey = JSON.stringify(request());
  // A negotiation with one partner (trade step 3): the earlier offers and counters go back with each evaluation, so
  // the partner never repeats a package and each new counter asks for less than its last one.
  const chain = state.tradeCounterChain?.partner === partner ? state.tradeCounterChain.rounds : [];
  const result = await action("evaluate_trade", {
    ...savePayload(),
    ...request(),
    counter_chain: chain.map(({package: key, asking_net}) => ({package: key, asking_net})),
    final_offer: Boolean(state.tradeFinalOffer) || undefined,
    seed: 7,
  });
  if (save !== state.currentSave || partner !== state.tradePartner) return;
  if (selectionKey !== JSON.stringify(request())) return;
  result.headline = tradeHeadline(result);
  const rounds = [...chain];
  if (result.offer_package) rounds.push({package: result.offer_package});
  const counter = result.counter_offer?.counter;
  if (counter) rounds.push({package: counter.package, asking_net: counter.asking_net, text: counter.text, round: counter.rounds});
  state.tradeCounterChain = {partner, rounds};
  state.tradeCandidate = result;
  state.tradeVerdictFresh = true;
  renderTradeRoom();
}

function editCounterOffer() {
  const proposal = state.tradeCandidate?.counter_offer?.proposal;
  if (!proposal) return;
  const specs = assets => (assets || []).map(asset => ({kind: asset.kind, id: asset.id || asset.value}));
  const userIsFrom = teamLabel(proposal.from_team_id) === userTeam();
  state.selectedFrom = hydrateTradeSelection(specs(userIsFrom ? proposal.from_assets : proposal.to_assets), state.data.tradeUser);
  state.selectedTo = hydrateTradeSelection(specs(userIsFrom ? proposal.to_assets : proposal.from_assets), state.data.tradePartner);
  state.tradeCandidate = null;
  state.tradeInsightPage = 0;
  renderTradeRoom();
}

async function runTradeSearch() {
  const selection = state.tradeFinderTargetTeam ? state.selectedTo : state.selectedFrom;
  if (!selection.length) return showToast("Select at least one asset.", true);
  if (tradePickRuleErrors().length) return showToast(tradePickRuleErrors()[0].message,true);
  const save = state.currentSave, target = state.tradeFinderTargetTeam || null, scope = state.tradeFinderScope || "";
  const selectionKey = JSON.stringify([selection.map(asset => `${asset.kind}:${asset.id}`).sort(),tradePickRulesRequest()]);
  const data = await action("find_trade_for_assets", {
    ...savePayload(),
    seller_team: state.tradeFinderTargetTeam || userTeam(),
    for_team: userTeam(),
    buyer_team: state.tradeFinderTargetTeam ? undefined : state.tradeFinderScope || undefined,
    assets: selection.map(assetSpec),
    pick_rules:tradePickRulesRequest(),
    limit: 12,
    seed: 7,
  });
  if (save !== state.currentSave || target !== (state.tradeFinderTargetTeam || null) || scope !== (state.tradeFinderScope || "")) return;
  const currentSelection = state.tradeFinderTargetTeam ? state.selectedTo : state.selectedFrom;
  if (selectionKey !== JSON.stringify([currentSelection.map(asset => `${asset.kind}:${asset.id}`).sort(),tradePickRulesRequest()])) return;
  state.tradeFinderSearching = false;
  state.tradeResults = data.candidates || data.offers || [];
  state.tradeSearchCompleted = true;
  state.tradeFinderView = "results";
  renderTradeRoom();
}

async function applyCandidate(candidate, source) {
  if (!candidate) return;
  if (state.tradeTab === 'builder' && (state.tradeAdditionalTeams || []).length && !candidate.proposal?.transfers) {
    return showToast('Evaluate the complete multi-team package before submitting.',true);
  }
  const save = state.currentSave;
  if (candidate.promise_warnings?.length && !await askConfirm(globalThis.ContractTalks?.breakLine?.(candidate.promise_warnings) || "This breaks a promise you made.", {confirmLabel: "Make the trade"})) return;
  const result = await action("apply_trade_candidate", { ...savePayload(), candidate, source });
  if (save !== state.currentSave) return;
  if (result.status !== "applied") {
    showToast(result.notes || result.result?.notes || `Trade not completed: ${rowLabel(result.status)}`, true);
    return;
  }
  showToast("Trade completed");
  globalThis.ContractTalks?.afterTrade?.(result);
  tradeResponseEffect("accepted");
  state.tradeCounterChain = null;
  state.selectedFrom = [];
  state.selectedTo = [];
  state.tradeExtraSelections = {};
  state.tradeAssetRoutes = {};
  state.tradeCandidate = null;
  state.tradeIdentityPreview = null;
  state.tradeResults = [];
  state.tradeSearchCompleted = false;
  state.tradeWorkspaceDrafts = {};
  state.tradePickRules = [];
  await refreshHome();
  if (state.modal?.kind === "tradeRoom") {
    await loadTradeAssets();
    renderTradeRoom();
  }
}

function renderOffers() {
  const offers = state.data.offers?.offers || [];
  els.content.innerHTML = `
    <section class="section featured">
      ${tradeOffersList(offers)}
    </section>`;
  wireOfferButtons(els.content, offers);
}

function tradeOffersList(offers) {
  return `<div class="trade-offers-list">${offers.length ? offers.map((offer, index) => offerCard(offer, index)).join("") : `<div class="trade-offers-empty"><strong>Your desk is clear.</strong><span>No active AI offers to your team.</span></div>`}</div>`;
}

function tradeOffersModalBody(offers) {
  return tradeOffersList(offers);
}

async function openTradeOffersModal() {
  if (!state.data.dashboardOffers) {
    state.data.dashboardOffers = await action("user_trade_offers", savePayload());
  }
  const offers = state.data.dashboardOffers?.offers || [];
  window.CardBoard?.updateOfferCount(offers.length);
  state.modal = {
    kind: "tradeOffers",
    title: "AI Trade Offers To You",
    subtitle: `${offers.length} active incoming offer${offers.length === 1 ? "" : "s"}`,
    offers,
    body: tradeOffersModalBody(offers),
  };
  renderModal();
}

function returnToPlayerTradeContext(context) {
  if (!context) return;
  if (context.kind === "tradeOffers") return openTradeOffersModal();
  if (context.kind !== "tradeRoom") return;
  state.tradeTab = context.activeTab || state.tradeTab || "builder";
  state.modal = {...context, body:tradeRoomModalBody()};
  renderModal();
}

function wireOfferButtons(root, offers) {
  wireDashboardPlayerCards(root);
  wireTradeInsightPagers(root);
  root.querySelectorAll("[data-offer-accept]").forEach((button) => {
    button.addEventListener("click", () => respondOffer(offers[Number(button.dataset.offerAccept)], "accept").catch(error => showToast(error.message, true)));
  });
  root.querySelectorAll("[data-offer-reject]").forEach((button) => {
    button.addEventListener("click", () => respondOffer(offers[Number(button.dataset.offerReject)], "reject").catch(error => showToast(error.message, true)));
  });
}

async function respondOffer(offer, decision) {
  const proposalId = offer?.proposal?.id || offer?.id;
  const currentSave = state.currentSave, inboxModal = state.modal;
  if (decision === "accept" && offer?.promise_warnings?.length && !await askConfirm(globalThis.ContractTalks?.breakLine?.(offer.promise_warnings) || "This breaks a promise you made.", {confirmLabel: "Make the trade"})) return;
  const result = await action("respond_user_trade_offer", { ...savePayload(), proposal_id: proposalId, decision, ...(decision === "reject" ? {summary_only:true} : {}) });
  if (state.currentSave !== currentSave) return;
  if (decision === "accept" && result.status !== "applied") {
    showToast(result.result?.notes || `Trade not completed: ${rowLabel(result.status)}`, true);
    return;
  }
  if (decision === "reject") {
    let remaining = result.offers;
    if (!remaining && Array.isArray(result.pending_offer_ids)) {
      const pendingIds = new Set(result.pending_offer_ids);
      const known = (inboxModal?.kind === "tradeOffers" ? inboxModal.offers : state.data.offers?.offers) || state.data.dashboardOffers?.offers || [];
      const offers = known.filter(item => pendingIds.has(item.proposal?.id || item.id));
      remaining = {offer_count:result.offer_count, offers};
      // Another manager may have added an offer since this inbox was opened.
      if (offers.length !== pendingIds.size) remaining = await action("user_trade_offers", savePayload());
      if (state.currentSave !== currentSave) return;
    }
    if (!remaining) throw new Error("The offer inbox could not be updated. Please reopen it.");
    state.data.offers = remaining;
    state.data.dashboardOffers = remaining;
    const count = Number(remaining.offer_count ?? remaining.offers.length);
    for (const counts of [state.home?.save?.pending_counts, state.home?.pending?.pending_counts]) {
      if (counts) counts.user_trade_offers = count;
    }
    window.CardBoard?.updateOfferCount(count);
    showToast(result.status === "rejected" ? "Offer declined" : `Offer ${rowLabel(result.status)}`);
    if (result.status === "rejected") tradeResponseEffect("declined");
    if (state.modal === inboxModal && state.modal?.kind === "tradeOffers") {
      const scrollTop = els.modalRoot?.querySelector(".modal-shell")?.scrollTop || 0;
      state.modal.offers = remaining.offers;
      state.modal.subtitle = `${count} active incoming offer${count === 1 ? "" : "s"}`;
      state.modal.body = tradeOffersModalBody(remaining.offers);
      renderModal();
      const shell = els.modalRoot?.querySelector(".modal-shell");
      if (shell) shell.scrollTop = scrollTop;
    } else if (state.view === "offers") renderOffers();
    return;
  }
  state.data.offers = result.offers;
  state.data.dashboardOffers = result.offers;
  window.CardBoard?.updateOfferCount(Number(result.offers?.offers?.length || 0));
  showToast(result.status === "applied" ? "Trade completed" : `Offer ${rowLabel(result.status)}`, result.status !== "applied");
  if (result.status === "applied") { tradeResponseEffect("accepted"); globalThis.ContractTalks?.afterTrade?.(result); }
  if (state.modal?.kind === "tradeOffers") {
    await refreshHome();
    const offers = state.data.dashboardOffers?.offers || [];
    state.modal = {
      kind: "tradeOffers",
      title: "AI Trade Offers To You",
      subtitle: `${offers.length} active incoming offer${offers.length === 1 ? "" : "s"}`,
      offers,
      body: tradeOffersModalBody(offers),
    };
    renderModal();
    return;
  }
  await refreshHome();
}

function isClipboardPhase(kind) {
  return ["playoffs", "draft", "free_agency", "fantasy_draft", "staff_retention", "cutdown"].includes(kind);
}

function clipboardLegalActions() {
  return new Set(state.home?.save?.legal_actions || state.data.dashboard?.legal_actions || []);
}

// When trading or signings are closed, the buttons that open them are not shown at all (user, 2026-11-27).
function tradingOpen() {
  const legal = clipboardLegalActions();
  return !legal.size || legal.has("trades") || legal.has("draft_trades");
}
function signingsOpen() {
  const legal = clipboardLegalActions();
  const room = state.data.freeagency || {};
  const over = room.phase !== "re_signing" && room.state?.status === "completed";
  return !legal.size || (legal.has("free_agent_signings") && !over);
}

// An explaining line, kept behind a small "i" (user, 2026-11-27).
function pageInfoMark(text) {
  return `<span class="ss-info page-info"><i class="g-info" tabindex="0" aria-label="${escapeAttr(text)}">i</i><span class="ss-info-tip" aria-hidden="true">${escapeHtml(text)}</span></span>`;
}

// A coach card floats over the page it was opened on: leaving the page closes it, unless it is pinned.
function closeCoachCards() {
  const coaches = (state.clipboardPlayerCards || []).filter(entry => entry.kind === "coach");
  for (const entry of coaches) {
    const close = document.querySelector(`[data-board-close="${CSS.escape(entry.id)}"]`);
    if (close?.closest(".card-board-window")?.classList.contains("is-pinned")) continue;
    close?.click();
    state.clipboardPlayerCards = state.clipboardPlayerCards.filter(item => item !== entry);
  }
}
if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("gm:pagechange", () => closeCoachCards());

// [width, height, sizing revision] for phase cards that open together. A new revision resets a saved size once.
// Draft-night cards take the window's height (between 420 and 820 pixels) so the board shows as many rows as fit.
const draftNightCardHeight = () => Math.round(Math.min(820, Math.max(420, (window.innerHeight || 900) - 160)));
const CLIPBOARD_FIXED_CARD_SIZES = {
  "playoffs-leaders": [600, 400, "playoff-stats-v2"],
  "playoffs-injuries": [556, 400, "playoff-injuries-v1"],
  get "draft-board"() { return [1060, draftNightCardHeight(), "draft-night-v2"]; },
  get "draft-order"() { return [330, draftNightCardHeight(), "draft-night-v2"]; },
  get "draft-summary"() { return [1010, draftNightCardHeight(), "draft-night-v2"]; },
  get "draft-trades"() { return [380, draftNightCardHeight(), "draft-night-v2"]; },
  // Free agency: the market, the offer builder and the signing wire side by side, as tall as the window allows.
  get "free_agency-market"() { return [756, draftNightCardHeight(), "free-agency-room-v1"]; },
  get "free_agency-selected"() { return [440, draftNightCardHeight(), "free-agency-room-v1"]; },
  get "free_agency-wire"() { return [220, draftNightCardHeight(), "free-agency-room-v1"]; },
  // FA-REAL slice 2: the offseason checklist (stop 1, signing day) and the preseason set-the-roster window.
  get "free_agency-checklist"() { return [950, draftNightCardHeight(), "offseason-checklist-v2"]; },
  // Cut-down: tall enough for the whole roster when the window allows (header, table, footer).
  get "cutdown-decision"() {
    const rows = (state.data.cutdown?.players || []).length || 15;
    // Round 6: 1040 wide for the tables' side margins and the sliding Keep / Waive / Buy out pill.
    return [1040, Math.round(Math.min(Math.max(420, (window.innerHeight || 900) - 150), 92 + 26 + rows * 33 + 54)), "cutdown-v3"];
  },
};

// Which cards open together, and how they are arranged, the first time a phase is entered (or, for the draft
// results, the first time they appear). Applied once; after that the saved layout is respected, including windows
// the user closed. Rows are centered and stacked top to bottom.
function clipboardEntryLayout() {
  const kind = dashboardPhaseKind();
  if (kind === "playoffs" && !state.home?.save?.postseason_exit_required) {
    return {rows: [["phase-playoffs-bracket"], ["phase-playoffs-leaders", "phase-playoffs-injuries", "minutes"]]};
  }
  if (kind === "draft" && !["odds", "reveal"].includes(state.draftPresentationStage)) {
    const draft = state.data.draft || {};
    const completed = (draft.state?.status === "completed") || (!draft.current_selection?.selection && (draft.draft_timeline || []).length > 0);
    return {rows: [completed ? ["phase-draft-summary", "phase-draft-trades"] : ["phase-draft-board", "phase-draft-order"]]};
  }
  // Re-signing and free agency: the market, the offer builder and the signing wire open together, once per phase.
  if (kind === "free_agency" && state.data.freeagency) {
    // Stop 1 opens on its checklist (options, qualifying offers, your free agents); the market below it.
    if ((state.data.freeagency.phase === "re_signing" || (state.data.freeagency.offer_sheets?.for_you || []).length)
        && state.data.freeagency.offseason_checklist) {
      // Side by side with the offer builder ("Negotiate" fills it); the market and wire are one click away (a second
      // row of tall cards does not fit the window, so the board would leave it closed anyway).
      return {rows: [["phase-free_agency-checklist"]]};
    }
    return {rows: [["phase-free_agency-market", "phase-free_agency-wire"]]};
  }
  return null;
}

function seasonalClipboardCards(dashboard) {
  const kind = dashboardPhaseKind();
  const sections = {
    staff_retention: [["decision", ".required-decision-workspace", "Staff Retention - Required"]],
    // The wrapper exists only while the cut is required; in preseason the roster view is the workspace itself.
    cutdown: [["decision", ".required-decision-workspace, .cutdown-workspace", "Roster Cutdown - Required"]],
    playoffs: [
      ["bracket", ".phase-bracket-shell", "Playoff Bracket"],
      ["leaders", ".phase-leaders-panel", "Playoff Stats"],
      ["injuries", ".playoff-injuries-panel", "Playoff Injuries"],
    ],
    draft: [
      ["lottery", ".draft-lottery-card", "Draft Lottery"],
      ["board", ".draft-prospect-panel:not(.draft-summary-panel)", "Draft Prospect Board"],
      ["order", ".draft-order-ledger-panel", "Draft Order"],
      ["summary", ".draft-summary-panel", "Draft Summary"],
      ["trades", ".draft-trade-recap-panel", "Draft-Night Trades"],
    ],
    // One room: the market table, the offer builder (selected player, offer, cap position, rival bids) and the wire.
    free_agency: [
      ["market", "[data-free-agency-market-card]", "Free-Agent Market"],
      ["wire", "[data-free-agency-wire]", "Signing Wire"],
      ["checklist", "[data-offseason-checklist]", "Offseason Checklist"],
    ],
    fantasy_draft: [
      ["control", ".fantasy-draft-head", "Fantasy Draft Controls"],
      ["board", ".fantasy-player-board", "Fantasy Player Board"],
      ["roster", ".fantasy-roster-board", "Fantasy Draft Roster"],
      ["ticker", ".fantasy-draft-ticker", "Fantasy Draft Ticker"],
    ],
  };
  const legal = clipboardLegalActions();
  const cards = [];
  for (const [phase, definitions] of Object.entries(sections)) {
    const seed = document.createElement("div");
    seed.className = "unified-phase-dashboard seasonal-card-seed";
    seed.dataset.phase = phase;
    const active = phase === kind;
    const required = active && ["staff_retention", "cutdown"].includes(phase);
    const roomKey = {playoffs:"playoffs", draft:"draft", free_agency:"freeagency", fantasy_draft:"fantasyDraft", staff_retention:"staffRetention", cutdown:"cutdown"}[phase];
    const rosterView = phase === "cutdown" && preseasonRosterViewOpen();
    if (!state.hydrating && state.data[roomKey] && (active || rosterView || phase === "free_agency" || phase === 'playoffs' && state.home?.save?.playoff_status === 'completed')) {
      seed.innerHTML = phase === "free_agency" && !active
        ? freeAgencyDashboardWorkspace()
        : dashboardPhaseWorkspace(phase);
      if (required) {
        const workspace = document.createElement("div");
        workspace.className = "required-decision-workspace";
        workspace.append(...seed.childNodes);
        seed.append(workspace);
      }
    }
    dashboard.append(seed);
    // Measure the existing phase layout before detaching any of its sections.
    const measurements = definitions.map(([name, selector, title]) => {
      const panel = seed.querySelector(selector);
      const rect = panel?.getBoundingClientRect();
      return {name, title, panel, width:Math.max(100, rect?.width || 320), height:Math.max(40, rect?.height || 240)};
    });
    for (const {name, title, panel, width, height} of measurements) {
      const card = document.createElement("div");
      card.className = required ? "required-clipboard-card" : "seasonal-clipboard-card";
      const phaseContext = document.createElement("div");
      phaseContext.className = "unified-phase-dashboard";
      phaseContext.dataset.seasonalContext = "";
      card.append(phaseContext);
      let parent = phaseContext;
      const ancestors = [];
      for (let node = panel?.parentElement; node && node !== seed; node = node.parentElement) ancestors.unshift(node);
      for (const ancestor of ancestors) {
        const context = ancestor.cloneNode(false);
        context.removeAttribute("id");
        context.dataset.seasonalContext = "";
        parent.append(context);
        parent = context;
      }
      if (panel) {
        parent.append(panel);
        if (name === "control") panel.querySelectorAll("button").forEach(button => button.dataset.windowCommand = "");
        if (phase === "draft" && name === "control") {
          const news = seed.querySelector(".draft-news-strip, .draft-ceremony-note");
          if (news) parent.append(news);
        }
      } else card.innerHTML = `<div class="empty">Available during ${escapeHtml(rowLabel(phase))}.</div>`;
      const archiveBracket = phase === 'playoffs' && name === 'bracket' && state.home?.save?.playoff_status === 'completed';
      const available = Boolean(panel) && (active || archiveBracket || rosterView || phase === "free_agency");
      const signingClosed = phase === "free_agency" && ["market", "selected"].includes(name)
        && state.data.freeagency?.state?.status === "completed";
      const locked = !available || (phase === "free_agency" && !legal.has("free_agent_signings")) || signingClosed;
      const bracket = phase === "playoffs" && name === "bracket";
      const lottery = phase === 'draft' && name === 'lottery';
      // Fixed sizes for cards that open together (entry layouts): the board arranges them side by side and scales a
      // row down only when the screen is too narrow.
      const fixed = CLIPBOARD_FIXED_CARD_SIZES[`${phase}-${name}`];
      const cardWidth = bracket ? Math.min(1420, Math.max(320, window.innerWidth - 60)) : lottery ? Math.min(700,Math.max(320,window.innerWidth-60)) : fixed ? fixed[0] : width;
      const cardHeight = bracket ? 480 : lottery ? (state.draftPresentationStage==='odds'?444:454) : fixed ? fixed[1] : height;
      const sizingKey = lottery ? `lottery-v3:${state.draftPresentationStage}` : fixed ? fixed[2] : null;
      const inSeason = String(state.home?.save?.phase || "") === "regular_season";
      const title2 = phase === "cutdown" ? (required ? (Number(state.home?.save?.pending_counts?.cutdowns || 0) > 0 ? (inSeason ? "Roster - Cut Required" : "Opening Roster - Cut Required") : "Roster Minimum - Sign Players") : (inSeason ? "Roster & Two-Way Places" : "Opening Roster")) : title;
      cards.push({id:`phase-${phase}-${name}`, title: title2, card, width:cardWidth, height:cardHeight, sizingKey, locked, galleryVisible:(active || archiveBracket || rosterView) && Boolean(panel), mandatory:["staff_retention", "cutdown"].includes(phase) && !(rosterView && !required), required:required && Boolean(panel), measured:Boolean(panel), phaseActive:(active || rosterView) && Boolean(panel)});
    }
    seed.remove();
  }
  const setRoster = setRosterClipboardCard();
  if (setRoster) cards.push(setRoster);
  return cards;
}

// Stop 4 (set the roster): a window in preseason (and until the rookie-option deadline when one is still open).
function setRosterClipboardCard() {
  const list = state.data.setRoster;
  if (state.hydrating || !list || !(list.items || []).length) return null;
  const card = document.createElement("div");
  card.className = "seasonal-clipboard-card";
  card.innerHTML = `<div class="unified-phase-dashboard" data-seasonal-context>${setRosterChecklistPanel(list)}</div>`;
  const rows = (list.items || []).length;
  return {id: "phase-set_roster-checklist", title: "Set The Roster", card, width: 1120,
          height: Math.min(720, Math.max(560, 260 + rows * 48)), sizingKey: "set-roster-v3", locked: false, galleryVisible: true,
          mandatory: false, required: false, measured: true, phaseActive: true};
}

function maybeOpenSetRosterWindow() {
  const list = state.data.setRoster;
  if (!list || !(list.items || []).length || !window.CardBoard) return;
  // Pages layout: Home's to-do list carries these jobs; nothing opens by itself.
  if (globalThis.CardPages?.enabled?.() && globalThis.GameProgress) return;
  const key = `nbaGmSetRosterSeen:${state.currentSave}:${list.season}:${list.pending_count ? "pending" : "open"}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
  } catch { /* storage may be unavailable */ }
  window.CardBoard.open("phase-set_roster-checklist");
}

function clipboardLockedCards() {
  const legal = clipboardLegalActions();
  const locks = {};
  if (!legal.has("trades") && !legal.has("draft_trades")) {
    for (const id of ["trade-builder", "trade-finder", "league-block", "team-block", "team-wants"]) locks[id] = true;
  }
  if (!legal.has("advance") || isClipboardPhase(dashboardPhaseKind())) locks.week = true;
  if (!legal.has("staff_changes")) locks.staff = true;
  if (dashboardPhaseKind() === "fantasy_draft") locks.minutes = true;
  return locks;
}

async function openClipboardWindow(view) {
  if (state.view !== "dashboard") {
    state.view = "dashboard";
    await ensureViewData();
    render();
  }
  if (view === "calendar") {
    // Pages layout: the calendar's own page is Schedule (the month), not the week on Home.
    if (globalThis.CardPages?.enabled?.()) window.CardBoard?.expand("week");
    else window.CardBoard?.open("week");
    return;
  }
  const phase = dashboardPhaseKind();
  const phaseCard = view === "draft" && ["draft", "fantasy_draft"].includes(phase)
    ? phase === 'draft' ? (['odds','reveal'].includes(state.draftPresentationStage) ? 'phase-draft-lottery' : 'phase-draft-board') : 'phase-fantasy_draft-control'
    : view === "playoffs" ? "phase-playoffs-bracket"
    : ["freeagents", "freeagency"].includes(view) ? "phase-free_agency-market" : null;
  if (phaseCard && ["freeagents", "freeagency"].includes(view) && !state.data.freeagency) {
    state.data.freeagency = await action("free_agency_room", {...savePayload(), team:userTeam(), seed:7});
    renderDashboard();
  }
  if (phaseCard) {
    window.CardBoard?.open(phaseCard);
    return;
  }
  const cardId = {"staff":"staff", "draft":"prospects"}[view];
  if (cardId) {
    window.CardBoard?.open(cardId);
    window.CardBoard?.expand(cardId);
  }
}

function renderProspectBoard(target = els.content, options = {}) {
  const draft = state.data.draft || {};
  const rows = draftBoardRows(draft.draft_board);
  target.classList.toggle("season-prospects-expanded", Boolean(options.clipboard));
  target.innerHTML = options.clipboard
    ? `<div class="season-prospects-expanded-body">${seasonProspectsCard({rows, expanded:true})}</div>`
    : `<section class="section prospect-preview">${sectionHead("Upcoming Prospects", draft.year || "")}${draftProspectBoard(sortDraftBoardRows(rows, state.draftBoardSort))}</section>`;
  if (options.clipboard) {
    wireSeasonProspectSort(target);
    wireDashboardProspectCards(target);
    return;
  }
  target.querySelectorAll("[data-draft-sort]").forEach(button => button.addEventListener("click", () => {
    const key = button.dataset.draftSort;
    state.draftBoardSort = {key, direction: state.draftBoardSort.key === key && state.draftBoardSort.direction === "asc" ? "desc" : "asc"};
    renderProspectBoard(target, options);
  }));
  target.querySelectorAll("[data-draft-prospect-card]").forEach(button => button.addEventListener("click", () => draftProspectCard(button.dataset.draftProspectCard)));
}

async function setProspectsCardExpanded(expanded, card) {
  if (!card) return;
  card.classList.toggle("season-prospects-expanded", expanded);
  if (!expanded) {
    card.innerHTML = seasonProspectsCard();
    wireSeasonProspectSort(card);
    wireDashboardPlayerCards(card);
    return;
  }
  if (!state.data.draft) {
    card.innerHTML = `<div class="season-prospects-expanded-loading">Loading prospect board...</div>`;
    try {
      const currentSave = state.currentSave;
      state.data.draft = await action("draft_room", {...savePayload(), team:userTeam(), seed:7});
      if (state.currentSave !== currentSave || !card.isConnected || !card.classList.contains("season-prospects-expanded")) return;
    } catch (error) {
      if (card.isConnected && card.classList.contains("season-prospects-expanded")) {
        card.innerHTML = `<div class="season-prospects-expanded-loading">Prospect board unavailable.</div>`;
      }
      showToast(error.message || String(error), true);
      return;
    }
  }
  if (card.isConnected && card.classList.contains("season-prospects-expanded")) renderProspectBoard(card, {clipboard:true});
}

function wireSeasonProspectSort(root) {
  wireDashboardProspectCards(root);
  root.querySelectorAll("[data-season-prospect-sort]").forEach(button => button.addEventListener("click", () => {
    state.dashboardProspectSort = nextSeasonProspectSort(button.dataset.seasonProspectSort);
    const panel = button.closest(".season-prospects-panel");
    if (panel) {
      panel.innerHTML = seasonProspectsCard();
      wireSeasonProspectSort(panel);
      wireDashboardPlayerCards(panel);
      return;
    }
    const card = button.closest('[data-board-window="prospects"]');
    if (card?.classList.contains("season-prospects-expanded")) renderProspectBoard(card, {clipboard:true});
  }));
}

function renderDraft() {
  if (dashboardPhaseKind() !== "draft") return renderProspectBoard();
  els.content.innerHTML = `
    <section class="section draft-standalone-shell">${draftDashboardWorkspace()}</section>`;
  wireDashboardPhaseWorkspace("draft");
}

async function draftApplyCurrent() {
  const result = await action("draft_apply_current", {
    ...savePayload(),
    team: userTeam(),
    seed: 7,
    prospect_id: state.selectedDraftProspect,
  });
  showToast(`Draft pick: ${result.status}`);
  if (result.status === "blocked" && result.notes) showToast(result.notes, true);
  await refreshDashboardAfterPhaseMutation("draft", result.room);
}

async function draftRevealLottery() {
  const result = await action("draft_reveal_lottery", { ...savePayload(), team: userTeam(), seed: 7 });
  if (result.status !== "revealed" || !result.room) {
    showToast(result.notes || "The lottery could not be revealed.", true);
    return;
  }
  state.data.draft = result.room;
  state.draftPresentationStage = "reveal";
  await runLotteryReveal();
}

async function draftEnterNight() {
  if (state.lotteryRevealRunning) return;
  state.draftPresentationStage = "draft";
  await advance({draft_enter:true});
}

async function draftSim(actionName) {
  const result = await action(actionName, { ...savePayload(), team: userTeam(), seed: 7 });
  const appliedCount = Number(result.result?.applied_count ?? (result.status === "applied" ? 1 : 0));
  const events = result.result?.presentation_events || [];
  if (events.length) {
    await playDraftSimulation(result.room, events, appliedCount);
    return;
  }
  showToast(`Draft sim: ${appliedCount} pick${appliedCount === 1 ? "" : "s"}`);
  await refreshDashboardAfterPhaseMutation("draft", result.room);
}

async function playDraftSimulation(finalRoom, events, appliedCount) {
  state.draftPlaybackRunning = true;
  state.draftPlaybackReveal = null;
  window.AssistantGMPhone?.setDraftPlaybackActive?.(true);
  state.busyDepth += 1;
  setBusy(true);
  let revealedPicks = 0;
  let tradeNotificationsShown = false;
  const draftTradeNotices = events.filter(event => event.type === "trade");
  const showTradeAlerts = async () => {
    if (tradeNotificationsShown || !draftTradeNotices.length) return;
    tradeNotificationsShown = true;
    const showAlerts = window.AssistantGMPhone?.presentDraftTrades;
    if (showAlerts) await showAlerts(draftTradeNotices);
    else await GameSimulation.wait(1800);
  };
  state.draftPlaybackSkip = false;
  try {
    state.data.draft = GameSimulation.draftPlaybackFrame(finalRoom, events, 0);
    await refreshDashboardAfterPhaseMutation("draft", state.data.draft);
    setBusy(true);
    for (const event of events) {
      // Skip jumps straight to the final room; the trade alerts still appear once.
      if (state.draftPlaybackSkip) break;
      if (event.type === "trade") {
        globalThis.GameSound?.play("news");
        await showTradeAlerts();
        continue;
      }
      if (event.type !== "pick") continue;
      revealedPicks += 1;
      globalThis.GameSound?.play("pick");
      state.draftPlaybackReveal = event;
      state.data.draft = GameSimulation.draftPlaybackFrame(finalRoom, events, revealedPicks);
      updateDraftPlaybackCard();
      await GameSimulation.wait(GameSimulation.reducedMotion() ? 160 : 430);
    }
    await showTradeAlerts();
    showToast(`Draft sim: ${appliedCount} pick${appliedCount === 1 ? "" : "s"}`);
  } finally {
    state.draftPlaybackSkip = false;
    state.data.draft = finalRoom;
    state.draftPlaybackRunning = false;
    state.draftPlaybackReveal = null;
    updateDraftPlaybackCard();
    state.busyDepth = Math.max(0, state.busyDepth - 1);
    setBusy(state.busyDepth > 0 || state.hydrating);
    // The footer and the sidebar were drawn at the first pick: draw them again for where the draft now stands, or they
    // keep saying "Pick 1 is up" and "Sim to my pick" when you are on the clock.
    renderDashboard();
    window.AssistantGMPhone?.setDraftPlaybackActive?.(false);
    if(typeof maybeShowWantReminder==='function')maybeShowWantReminder();
  }
}

// Playback frames update the Prospect Board and Draft Order cards in place (each card keeps its window, size and
// scroll). The workspace markup is built once per frame, so each pick's animation class appears in exactly one frame.
function updateDraftPlaybackCard() {
  const boardPanel = document.querySelector('[data-board-window="phase-draft-board"] .draft-night-board');
  const orderPanel = document.querySelector('[data-board-window="phase-draft-order"] .draft-order-ledger-panel');
  const template = document.createElement("template");
  template.innerHTML = draftDashboardWorkspace().trim();
  const nextBoard = template.content.querySelector(".draft-night-board");
  const nextOrder = template.content.querySelector(".draft-order-ledger-panel");
  if (!boardPanel || !nextBoard) {
    renderDashboard();
    setBusy(true);
    return;
  }
  const scroll = boardPanel.querySelector("[data-draft-board-scroll]");
  const view = {top: scroll?.scrollTop || 0, left: scroll?.scrollLeft || 0};
  boardPanel.replaceWith(nextBoard);
  const nextScroll = nextBoard.querySelector("[data-draft-board-scroll]");
  if (nextScroll) { nextScroll.scrollTop = view.top; nextScroll.scrollLeft = view.left; }
  if (orderPanel && nextOrder) orderPanel.replaceWith(nextOrder);
  wireDashboardPhaseWorkspace("draft", document.querySelector(".card-board-canvas") || document);
  setBusy(true);
}

async function draftAdvanceStage() {
  const result = await action("advance_save", { ...savePayload(), next_event: true, seed: 7 });
  state.home = result.home;
  clearViewCaches();
  applyPhaseRouting();
  await ensureViewData(true);
  render();
  showToast(`Advanced to ${formatDashboardShortDate(state.home?.save?.current_date) || "the next stage"}`);
}

function renderFreeAgency() {
  const room = state.data.freeagency || {};
  const { exclusive, completed, open } = freeAgencyRoomState(room);
  ensureFreeAgencySelection(room);
  // The standalone view has no card-board toolbar, so it carries its own day controls (same ids and actions).
  const controls = exclusive
    ? `<button type="button" class="ui-command" id="reSignAdvanceDay">Advance Exclusive Day</button><button type="button" class="ui-command" id="reSignOpenMarket">Open Free Agency</button>`
    : completed ? `<button type="button" class="ui-command" id="faAdvanceStage">Advance To Next Phase</button>`
      : open ? `<button type="button" class="ui-command" id="faAdvanceDay">Sim FA Day</button><button type="button" class="ui-command" id="faAdvanceEnd">Sim To End</button>` : "";
  els.content.innerHTML = `
    <section class="section standalone-phase-shell standalone-free-agency-shell">
      ${controls ? `<div class="fa-standalone-controls">${controls}</div>` : ""}
      ${freeAgencyDashboardWorkspace()}
    </section>`;
  wireFreeAgencyRoom(els.content);
  els.content.querySelector("#faAdvanceDay")?.addEventListener("click", () => advanceFreeAgency("day"));
  els.content.querySelector("#faAdvanceEnd")?.addEventListener("click", () => advanceFreeAgency("end"));
  els.content.querySelector("#faAdvanceStage")?.addEventListener("click", freeAgencyAdvanceStage);
  els.content.querySelector("#reSignAdvanceDay")?.addEventListener("click", () => advanceReSigning("day"));
  els.content.querySelector("#reSignOpenMarket")?.addEventListener("click", () => advanceReSigning("open_market"));
}

// Wires whatever free-agency panels are inside `root` (the market, the offer builder, the signing wire).
function wireFreeAgencyRoom(root = els.content) {
  if (!root) return;
  const markets = root.matches?.("[data-free-agency-market-card]") ? [root] : [...root.querySelectorAll("[data-free-agency-market-card]")];
  markets.forEach(wireFreeAgencyMarketPanel);
  const builders = root.matches?.("[data-free-agency-builder]") ? [root] : [...root.querySelectorAll("[data-free-agency-builder]")];
  builders.forEach(wireFreeAgencyBuilderPanel);
  const checklists = root.matches?.("[data-offseason-checklist]") ? [root] : [...root.querySelectorAll("[data-offseason-checklist]")];
  checklists.forEach(wireOffseasonChecklist);
  const wires = root.matches?.("[data-free-agency-wire]") ? [root] : [...root.querySelectorAll("[data-free-agency-wire]")];
  wires.forEach((panel) => panel.querySelectorAll("[data-fa-wire-filter]").forEach((button) => button.addEventListener("click", () => {
    state.freeAgencyWireFilter = button.dataset.faWireFilter || "all";
    refreshFreeAgencyPanels({ wire: true, focus: `[data-fa-wire-filter="${state.freeAgencyWireFilter}"]` });
  })));
}

// Kept for callers outside the room (the season dashboard's free-agent card).
function wireFreeAgencyMarket(root = els.content) {
  wireFreeAgencyRoom(root);
}

function wireFreeAgencyMarketPanel(panel) {
  panel.querySelectorAll("[data-open-waivers]").forEach((button) => button.addEventListener("click", openWaiverRoom));
  panel.querySelectorAll("[data-fa-open-trade]").forEach((button) => button.addEventListener("click", () => openTradeRoomModal()));
  panel.querySelectorAll("[data-fa-open-roster]").forEach((button) => button.addEventListener("click", () => openTeamRosterCard()));
  const refresh = (focus) => refreshFreeAgencyPanels({ market: true, focus });
  const updateFilter = (key, value, focus) => {
    state.freeAgentMarketFilters = { ...state.freeAgentMarketFilters, [key]: value };
    refresh(focus);
  };
  panel.querySelector("[data-fa-filter-search]")?.addEventListener("input", (event) => updateFilter("search", event.currentTarget.value, "[data-fa-filter-search]"));
  panel.querySelector("[data-fa-filter-position]")?.addEventListener("change", (event) => updateFilter("position", event.currentTarget.value, "[data-fa-filter-position]"));
  panel.querySelector("[data-fa-filter-age]")?.addEventListener("change", (event) => updateFilter("maxAge", event.currentTarget.value, "[data-fa-filter-age]"));
  panel.querySelector("[data-fa-filter-overall]")?.addEventListener("change", (event) => updateFilter("minOverall", event.currentTarget.value, "[data-fa-filter-overall]"));
  panel.querySelector("[data-fa-filter-afford]")?.addEventListener("change", (event) => updateFilter("afford", event.currentTarget.checked, "[data-fa-filter-afford]"));
  panel.querySelector("[data-fa-filter-reset]")?.addEventListener("click", () => {
    state.freeAgentMarketFilters = { search: "", position: "all", minOverall: "", maxAge: "", afford: false };
    state.freeAgentMarketScope = "market";
    refresh("[data-fa-filter-reset]");
  });
  panel.querySelectorAll("[data-fa-market-scope]").forEach((button) => button.addEventListener("click", () => {
    state.freeAgentMarketScope = button.dataset.faMarketScope || "market";
    refresh(`[data-fa-market-scope="${state.freeAgentMarketScope}"]`);
  }));
  panel.querySelectorAll("[data-fa-market-sort]").forEach((button) => button.addEventListener("click", () => {
    const key = button.dataset.faMarketSort || "overall";
    const current = state.freeAgentMarketSort || {};
    const lowFirst = ["name", "position", "age"].includes(key);
    state.freeAgentMarketSort = { key, direction: current.key === key ? (current.direction === "desc" ? "asc" : "desc") : (lowFirst ? "asc" : "desc") };
    refresh(`[data-fa-market-sort="${key}"]`);
  }));
  panel.querySelector("[data-fa-compare-toggle]")?.addEventListener("click", () => {
    if (!state.freeAgentCompareMode) state.freeAgentCompareMode = true;
    else if (state.freeAgentCompareIds.length >= 2) return openFreeAgentComparison();
    else { state.freeAgentCompareMode = false; state.freeAgentCompareIds = []; }
    refresh("[data-fa-compare-toggle]");
  });
  panel.querySelectorAll("[data-fa-compare]").forEach((checkbox) => {
    checkbox.addEventListener("click", (event) => event.stopPropagation());
    checkbox.addEventListener("change", () => {
      const id = checkbox.dataset.faCompare || "";
      if (checkbox.checked && !state.freeAgentCompareIds.includes(id)) {
        if (state.freeAgentCompareIds.length >= 3) {
          checkbox.checked = false;
          showToast("Compare up to three free agents at a time.", true);
          return;
        }
        state.freeAgentCompareIds.push(id);
      } else if (!checkbox.checked) state.freeAgentCompareIds = state.freeAgentCompareIds.filter((playerId) => playerId !== id);
      refresh(`[data-fa-compare="${id}"]`);
    });
  });
  panel.querySelectorAll("[data-fa-player-card]").forEach((button) => button.addEventListener("click", (event) => {
    event.stopPropagation();
    selectFreeAgent(button.dataset.faPlayerCard || "", { focusRow: false });
    freeAgentPlayerCard(button.dataset.faPlayerCard || "");
  }));
  wireFreeAgencyShortlistButtons(panel);
  const rows = [...panel.querySelectorAll("[data-fa-select]")];
  rows.forEach((row, index) => {
    row.addEventListener("click", (event) => {
      if (event.target.closest("button, input, select, a, label")) return;
      selectFreeAgent(row.dataset.faSelect || "", { focusRow: false });
      openFreeAgentNegotiation(row.dataset.faSelect || "");
    });
    row.addEventListener("keydown", (event) => {
      if (event.target !== row) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectFreeAgent(row.dataset.faSelect || "", { focusRow: false });
        openFreeAgentNegotiation(row.dataset.faSelect || "");
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const next = rows[index + (event.key === "ArrowDown" ? 1 : -1)];
        if (next) selectFreeAgent(next.dataset.faSelect || "");
      }
    });
  });
}

function wireFreeAgencyShortlistButtons(panel) {
  panel.querySelectorAll("[data-fa-shortlist]").forEach((button) => button.addEventListener("click", (event) => {
    event.stopPropagation();
    const id = button.dataset.faShortlist || "";
    state.freeAgentShortlistIds = state.freeAgentShortlistIds.includes(id)
      ? state.freeAgentShortlistIds.filter((playerId) => playerId !== id)
      : [...state.freeAgentShortlistIds, id];
    const inBuilder = Boolean(button.closest("[data-free-agency-builder]"));
    refreshFreeAgencyPanels({ market: true, builder: true, focus: `${inBuilder ? "[data-free-agency-builder] " : "[data-free-agency-market-card] "}[data-fa-shortlist="${id}"]` });
  }));
}

// Selecting a player marks his row in place (no table rebuild, scroll kept).
function selectFreeAgent(playerId, { focusRow = true } = {}) {
  if (!playerId) return;
  state.selectedFreeAgent = playerId;
  els.content.querySelectorAll("[data-free-agency-market-card] [data-fa-select]").forEach((row) => {
    const selected = row.dataset.faSelect === String(playerId);
    row.classList.toggle("is-selected", selected);
    row.setAttribute("aria-selected", String(selected));
    row.tabIndex = selected ? 0 : -1;
    // Roving focus: only the selected row's buttons are Tab stops; arrow keys move between rows.
    row.querySelectorAll("button, input").forEach((control) => { control.tabIndex = selected ? 0 : -1; });
    if (selected && focusRow) {
      row.focus({ preventScroll: true });
      row.scrollIntoView?.({ block: "nearest" });
    }
  });
}

function wireFreeAgencyBuilderPanel(panel) {
  if (panel.dataset.faWired) return;
  panel.dataset.faWired = "1";
  panel.querySelectorAll("[data-signing-tab]").forEach((tab) => tab.addEventListener("click", () => {
    state.freeAgentSigningView = tab.dataset.signingTab;
    panel.querySelectorAll("[data-signing-tab]").forEach((other) => other.setAttribute("aria-selected", String(other === tab)));
    panel.querySelectorAll("[data-signing-view]").forEach((view) => { view.hidden = view.dataset.signingView !== tab.dataset.signingTab; });
    const side = panel.querySelector("[data-signing-open]");
    if (side) side.dataset.signingOpen = tab.dataset.signingTab;
    const title = panel.querySelector("[data-signing-title]");
    if (title) title.textContent = FREE_AGENCY_SIGNING_TITLES[tab.dataset.signingTab] || "";
  }));
  const room = state.data.freeagency || {};
  const player = freeAgencyCandidate(panel.dataset.faBuilderPlayer || "");
  wireFreeAgencyShortlistButtons(panel);
  if (!player) return;
  const draft = freeAgencyOfferDraft(player, room);
  const minimum = freeAgencyPlayerMinimum(player, room);
  const maximum = freeAgencyPlayerMaximum(player, room);
  const number = panel.querySelector("[data-fa-offer-aav]");
  const range = panel.querySelector("[data-fa-offer-range]");
  const update = () => {
    const preview = freeAgencyOfferPreview(player, room, draft);
    if (!preview.quote) requestFreeAgencyQuote(player, { ...draft, aav: preview.aav, years: preview.years }, update);
    if (freeAgencyStartStep(player, room, draft, preview.quote)) {
      if (number) number.value = draft.aav.toFixed(1);
      if (range) range.value = String(draft.aav);
      update();
      return;
    }
    const fill = (name, markup) => { const slot = panel.querySelector(`[data-fa-slot="${name}"]`); if (slot) slot.innerHTML = markup; };
    fill("verdict", freeAgencyVerdictMarkup(preview));
    fill("cap", freeAgencyCapTableMarkup(preview));
    fill("pay", freeAgencyPayMarkup(preview, player.offer_sheet?.blocked_reason));
    fill("floor", freeAgencyFloorMarkup(player, preview));
    const foot = panel.querySelector("[data-fa-offer-foot]");
    const { exclusive, open } = freeAgencyRoomState(room);
    if (foot) {
      foot.innerHTML = freeAgencyOfferFootMarkup(player, preview, { legal: clipboardLegalActions().has("free_agent_signings"), open, exclusive });
      foot.querySelector("[data-fa-submit-offer]")?.addEventListener("click", () => submitFreeAgentOffer(player.id));
    }
    panel.querySelectorAll("[data-fa-offer-years]").forEach((button) => {
      const active = Number(button.dataset.faOfferYears) === preview.years;
      button.classList.toggle("is-active", active); button.setAttribute("aria-checked", String(active)); button.tabIndex = active ? 0 : -1;
    });
    panel.querySelectorAll("[data-fa-offer-guarantee]").forEach((button) => {
      const active = (button.dataset.faOfferGuarantee === "true") === preview.guaranteed;
      button.classList.toggle("is-active", active); button.setAttribute("aria-checked", String(active)); button.tabIndex = active ? 0 : -1;
    });
    panel.querySelectorAll("[data-fa-offer-path]").forEach((button) => {
      const active = button.dataset.faOfferPath === (draft.path || "rising");
      button.classList.toggle("is-active", active); button.setAttribute("aria-checked", String(active)); button.tabIndex = active ? 0 : -1;
    });
    panel.querySelectorAll("[data-fa-offer-option]").forEach((button) => {
      const active = button.dataset.faOfferOption === (draft.option || "none");
      button.classList.toggle("is-active", active); button.setAttribute("aria-checked", String(active)); button.tabIndex = active ? 0 : -1;
    });
    const shape = panel.querySelector("[data-fa-offer-shape]");
    if (shape) shape.textContent = freeAgencyShapeNote(preview, draft);
    const guarantee = panel.querySelector("[data-fa-offer-guarantee]")?.closest(".fa-offer-field");
    const words = preview.guaranteed ? "Every season is owed in full, even if you release him." : `Each season becomes guaranteed on ${room.offer_rules?.non_guaranteed_until || "January 10"}; release him before then and you owe nothing. He asks more for this.`;
    const note = guarantee?.querySelector(".fa-offer-note");
    if (note) { note.textContent = words; guarantee.setAttribute("title", words); }
  };
  const setSalary = (value, { fromRange = false, commit = false } = {}) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    const salary = commit || fromRange ? roundOfferTenth(clampNumber(parsed, minimum, maximum)) : parsed;
    draft.auto = false;
    draft.aav = roundOfferTenth(clampNumber(salary, minimum, maximum));
    if (number && (commit || fromRange)) number.value = draft.aav.toFixed(1);
    if (range) range.value = String(draft.aav);
    update();
  };
  number?.addEventListener("input", () => setSalary(number.value));
  number?.addEventListener("change", () => setSalary(number.value, { commit: true }));
  range?.addEventListener("input", () => setSalary(range.value, { fromRange: true }));
  panel.querySelectorAll("[data-fa-offer-set]").forEach((button) => button.addEventListener("click", () => setSalary(button.dataset.faOfferSet, { commit: true })));
  requestAnimationFrame(() => positionSalaryMarks(panel));
  const wireRadios = (selector, apply) => {
    const buttons = [...panel.querySelectorAll(selector)];
    buttons.forEach((button, index) => {
      button.addEventListener("click", () => { draft.auto = false; apply(button); update(); });
      button.addEventListener("keydown", (event) => {
        const step = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        const next = buttons[(index + step + buttons.length) % buttons.length];
        draft.auto = false; apply(next); update(); next.focus();
      });
    });
  };
  wireRadios("[data-fa-offer-years]", (button) => { draft.years = Number(button.dataset.faOfferYears || 1); });
  wireRadios("[data-fa-offer-guarantee]", (button) => { draft.guaranteed = button.dataset.faOfferGuarantee === "true"; });
  wireRadios("[data-fa-offer-path]", (button) => { draft.path = button.dataset.faOfferPath || "rising"; });
  wireRadios("[data-fa-offer-option]", (button) => { draft.option = button.dataset.faOfferOption || "none"; });
  wireRadios("[data-fa-offer-backload]", (button) => {
    draft.backload = button.dataset.faOfferBackload === "1";
    if (draft.backload && player.offer_sheet?.first_year_limit_millions) {
      draft.aav = roundOfferTenth(Number(player.offer_sheet.first_year_limit_millions));
      draft.years = Math.max(3, Number(draft.years || 3));
      if (number) number.value = draft.aav.toFixed(1);
      if (range) range.value = String(draft.aav);
    }
    panel.querySelectorAll("[data-fa-offer-backload]").forEach((other) => {
      const active = (other.dataset.faOfferBackload === "1") === Boolean(draft.backload);
      other.classList.toggle("is-active", active); other.setAttribute("aria-checked", String(active));
    });
  });
  panel.querySelector("[data-fa-offer-route]")?.addEventListener("change", (event) => { draft.auto = false; draft.route = event.target.value || ""; update(); });
  panel.querySelectorAll("[data-fa-renounce]").forEach((button) => button.addEventListener("click", () => renounceCapHold(button.dataset.faRenounce || "")));
  panel.querySelector("[data-fa-submit-offer]")?.addEventListener("click", () => submitFreeAgentOffer(player.id));
  // FA-REAL slice 4: two-way, camp invite and sign-and-trade.
  panel.querySelectorAll("[data-fa-two-way]").forEach((button) => button.addEventListener("click", () => freeAgencyRosterEdgeSign(player, "two_way", Number(button.dataset.faTwoWay || 1))));
  panel.querySelector("[data-fa-camp-invite]")?.addEventListener("click", () => freeAgencyRosterEdgeSign(player, "camp"));
  panel.querySelector("[data-fa-snt-open]")?.addEventListener("click", () => freeAgencySignAndTrade(player, "open"));
  panel.querySelectorAll("[data-fa-snt-propose]").forEach((button) => button.addEventListener("click", () => freeAgencySignAndTrade(player, "propose", { receiver: button.dataset.faSntPropose })));
  panel.querySelectorAll("[data-fa-snt-out]").forEach((box) => box.addEventListener("change", () => {
    const st = state.signAndTrade || {};
    const set = new Set(st.outgoing || []);
    if (box.checked) set.add(box.dataset.faSntOut); else set.delete(box.dataset.faSntOut);
    st.outgoing = Array.from(set); st.terms = null; st.answer = null;
  }));
  panel.querySelector("[data-fa-snt-pick]")?.addEventListener("change", (event) => { const st = state.signAndTrade || {}; st.pick = event.target.checked; st.pick_id = st.options?.pick_id || null; });
  panel.querySelector("[data-fa-snt-check]")?.addEventListener("click", () => freeAgencySignAndTrade(player, "check"));
  panel.querySelector("[data-fa-snt-submit]")?.addEventListener("click", () => freeAgencySignAndTrade(player, "submit"));
  update();
}

// FA-REAL: give up a free agent's rights to clear his cap hold, after showing the before/after cap room.
async function renounceCapHold(playerId) {
  const room = state.data.freeagency || {};
  const hold = (room.cap_ledger?.current?.holds || []).find((row) => String(row.player_id) === String(playerId));
  if (!hold?.renounce) return;
  const preview = hold.renounce;
  const question = `Renounce ${hold.name}? His ${money(preview.hold_millions)} cap hold comes off your books: cap room goes from ${signedMoney(preview.cap_room_before_millions)} to ${signedMoney(preview.cap_room_after_millions)}.\n\n${preview.loses}\n\nThis cannot be undone.`;
  if (!await askConfirm(question)) return;
  const result = await action("renounce_cap_hold", { ...savePayload(), team: userTeam(), player_id: playerId, seed: 7 });
  if (result.status !== "renounced") {
    showToast(result.reason || "Could not renounce.", true);
    return;
  }
  state.freeAgentQuotes = {};
  showToast(`Renounced ${hold.name}: cap room now ${signedMoney(preview.cap_room_after_millions)}.`);
  await refreshDashboardAfterPhaseMutation("freeagency", result.room);
}

async function openWaiverRoom() {
  const room = await action('waiver_room', savePayload());
  const roster = new Map(room.roster.map((p) => [p.id, p.name]));
  state.modal = {kind: 'waivers', title: 'Waiver Wire', body: table(['Player', 'Clears', 'Existing contract', 'Roster move', ''], room.players, (row) => [
    row.player_name, row.clearance_date,
    row.contract.map((r) => `${r.season}: ${r.salary == null ? 'Unknown' : money(r.salary / 1000000)}`).join(' / '),
    row.options.length ? html(`<select data-waiver-cut="${escapeAttr(row.id)}" aria-label="Player to waive for ${escapeAttr(row.player_name)}">${row.options.map((o) => `<option value="${escapeAttr(o.cut_player_id || '')}">${escapeHtml(o.cut_player_id ? `Waive ${roster.get(o.cut_player_id)} (${money(o.cut_cost_millions)} owed)` : 'Open roster spot')}</option>`).join('')}</select>`) : 'No legal claim',
    html(`<button class="ui-command" data-claim-waiver="${escapeAttr(row.id)}" ${row.claimed || !row.options.length ? 'disabled' : ''}>${row.claimed ? 'Claim submitted' : 'Claim'}</button>`),
  ]) + `<details><summary>Release a player</summary>${table(['Player', 'Remaining buyout', ''], room.roster, (p) => [p.name,
    p.buyout.unquantified ? 'Unknown' : money(p.buyout.payout_millions),
    html(`<button class="ui-command" data-wire-release="${escapeAttr(p.id)}" data-buyout="false">Waive</button> <button class="ui-command" data-wire-release="${escapeAttr(p.id)}" data-buyout="true">Buyout</button>`),
  ])}</details>`};
  renderModal();
  els.modalRoot.querySelectorAll('[data-wire-release]').forEach((button) => button.addEventListener('click', async () => {
    const p = room.roster.find((r) => r.id === button.dataset.wireRelease);
    const quote = p.buyout;
    const buyout = button.dataset.buyout === 'true';
    const charges = (buyout ? quote.cap_charges : quote.seasons).map((r) => `${r.season}: ${r.salary == null ? 'Unknown' : money(r.salary / 1000000)}`).join('\n');
    if (!await askConfirm(`${buyout ? 'Buy out' : 'Waive'} ${p.name}?\n${buyout ? quote.policy : 'Guaranteed obligations remain unless another team claims the contract.'}\nCap charges if unclaimed:\n${charges}\nWaivers clear ${quote.clearance_date}.`)) return;
    await action(buyout ? 'buyout_player' : 'waive_player', {...savePayload(), player_id: p.id});
    await refreshHome();
    await openWaiverRoom();
  }));
  els.modalRoot.querySelectorAll('[data-claim-waiver]').forEach((button) => button.addEventListener('click', async () => {
    const id = button.dataset.claimWaiver;
    const select = Array.from(els.modalRoot.querySelectorAll('[data-waiver-cut]')).find((s) => s.dataset.waiverCut === id);
    if (!await askConfirm('Submit this waiver claim? If awarded, you assume the existing contract and the selected roster move is applied. Claims cannot be withdrawn.')) return;
    await action('claim_waiver', { ...savePayload(), waiver_id: id, cut_player_id: select?.value || null });
    await openWaiverRoom();
  }));
}

// Re-render free-agency panels in place (inside their windows), keeping the market's scroll and the keyboard focus.
function refreshFreeAgencyPanels({ market = false, builder = false, wire = false, focus = "" } = {}) {
  const room = state.data.freeagency || {};
  const active = document.activeElement;
  const caret = active && typeof active.selectionStart === "number" ? [active.selectionStart, active.selectionEnd] : null;
  const replace = (selector, markup) => {
    els.content.querySelectorAll(selector).forEach((panel) => {
      const own = typeof markup === "function" ? markup(panel) : markup;
      const scroll = panel.querySelector(".fa-market-scroll, .fa-builder-scroll, .fa-wire-list");
      const position = scroll ? [scroll.scrollLeft, scroll.scrollTop] : null;
      const holder = document.createElement("div");
      holder.innerHTML = own;
      const next = holder.firstElementChild;
      if (!next) return;
      panel.replaceWith(next);
      const nextScroll = next.querySelector(".fa-market-scroll, .fa-builder-scroll, .fa-wire-list");
      if (nextScroll && position) [nextScroll.scrollLeft, nextScroll.scrollTop] = position;
      wireFreeAgencyRoom(next);
    });
  };
  if (market) replace("[data-free-agency-market-card]", phaseFreeAgencyMarketCard(room));
  if (builder) replace("[data-free-agency-builder]", (panel) => freeAgencySigningLayout(room, panel.dataset.faBuilderPlayer));
  if (wire) replace("[data-free-agency-wire]", freeAgencySigningWirePanel(room));
  if (focus) {
    const target = els.content.querySelector(focus);
    if (target) {
      target.focus({ preventScroll: true });
      if (caret && typeof target.setSelectionRange === "function") {
        try { target.setSelectionRange(caret[0], caret[1]); } catch { /* number inputs have no caret */ }
      }
    }
  }
}

function freeAgencyCandidate(playerId) {
  return (state.data.freeagency?.candidates || []).find((player) => String(player.id) === String(playerId));
}

// Negotiating with a free agent: his page opens with the offer as its first tab. Every way in comes here.
async function openFreeAgentNegotiation(playerId) {
  const player = freeAgencyCandidate(playerId);
  if (!player) return;
  if (["freeAgentComparison", "freeAgentPlayer"].includes(state.modal?.kind)) closeModal();
  selectFreeAgent(player.id, { focusRow: false });
  const detail = await loadPlayerCardDetail(player.id);
  if (!detail) return;
  const context = { playerId: player.id, detail };
  await openPlayerCardOnClipboard({
    key: `signing:${player.id}`, title: `${player.name || "Free Agent"} · ${freeAgencySigningTitle(player)}`, kind: "signing", context,
    body: signingCardBody(context),
  });
}

// The page as the room stands now: the offer comes first while he can be signed; otherwise it is his plain page.
function signingCardBody(context) {
  const room = state.data.freeagency || {};
  const player = freeAgencyCandidate(context.playerId);
  const detail = player ? { ...context.detail, ratings: player.ratings || context.detail.ratings, name: player.name } : context.detail;
  return approvedPlayerCardBody(detail, { signing: player && signingsOpen() ? { room, player } : null });
}

// A signing that goes through closes his offer page and takes you back to where you were.
function closeSigningCards(playerId) {
  const cards = (state.clipboardPlayerCards || []).filter((entry) => entry.kind === "signing" && String(entry.context?.playerId) === String(playerId));
  for (const entry of cards) {
    document.querySelector(`[data-board-close="${CSS.escape(entry.id)}"]`)?.click();
    state.clipboardPlayerCards = state.clipboardPlayerCards.filter((item) => item !== entry);
  }
}

function freeAgentOfferSummary(player) {
  const offer = player.highest_offer;
  if (!offer) return `<span>${state.data.freeagency?.phase === "re_signing" ? "Exclusive rights · no outside bids" : "No active offers"}</span>`;
  return `<span class="free-agent-modal-leading">${teamLogoSrc(offer.team_abbrev) ? `<img src="${escapeAttr(teamLogoSrc(offer.team_abbrev))}" alt="${escapeAttr(offer.team_abbrev)} logo" />` : ""}${escapeHtml(offer.team_abbrev || "—")} is bidding</span>`;
}

function freeAgentPlayerCard(playerId) {
  const player = freeAgencyCandidate(playerId);
  if (!player) return;
  const ratings = player.ratings || {};
  const offenseAxes = [
    ["Shooting", ratings.shooting], ["Spacing", ratings.spacing], ["Creation", ratings.creation],
    ["Passing", ratings.passing], ["Rim pressure", ratings.rim_pressure], ["Portability", ratings.portability],
  ];
  const defenseAxes = [
    ["Defense", ratings.defense], ["Effort", ratings.def_effort], ["Navigation", ratings.screen_nav],
    ["Rim protect", ratings.rim_deterrence], ["Rebound", ratings.rebounding], ["Athleticism", ratings.athleticism],
  ];
  const ratingRows = [
    ["OVR", ratings.overall], ["Shooting", ratings.shooting], ["Release", ratings.release],
    ["Range", ratings.range], ["Shot versatility", ratings.versatility], ["Spacing", ratings.spacing],
    ["Creation", ratings.creation], ["Handle", ratings.handle], ["Passing", ratings.passing],
    ["Rim pressure", ratings.rim_pressure], ["Defense", ratings.defense], ["Defensive effort", ratings.def_effort],
    ["Screen navigation", ratings.screen_nav], ["Rim deterrence", ratings.rim_deterrence],
    ["Rebounding", ratings.rebounding], ["Offensive rebounding", ratings.oreb],
    ["Athleticism", ratings.athleticism], ["Stamina", ratings.stamina], ["Basketball IQ", ratings.iq],
    ["Portability", ratings.portability], ["Playoff translation", ratings.playoff],
  ].filter(([, value]) => value !== undefined && value !== null);
  state.modal = {
    kind: "freeAgentPlayer",
    title: player.name || "Free Agent",
    subtitle: `Free agent · ${player.position || "—"} · age ${decimalNumber(player.age)} · ${player.height || "height unavailable"}`,
    body: `<div class="fantasy-player-card free-agent-player-card">
      <section class="fantasy-card-hero">
        <div class="fantasy-card-number"><span>OVR</span><strong>${plainNumber(ratings.overall)}</strong><small>Free agent</small></div>
        <div class="fantasy-card-outlook dashboard-player-production">
          <p class="eyebrow">Previous-season production</p>
          <h4>${plainNumber(player.ppg)} PPG · ${plainNumber(player.rpg)} RPG · ${plainNumber(player.apg)} APG</h4>
          <div><span><small>Minutes</small><strong>${plainNumber(player.previous_mpg)} MPG</strong></span><span><small>Games</small><strong>${escapeHtml(player.games || 0)} played</strong></span><span><small>Projected role</small><strong>${plainNumber(player.mpg)} MPG</strong></span></div>
          <p>${plainNumber(player.spg)} STL · ${plainNumber(player.bpg)} BLK · ${plainNumber(player.topg)} TO</p>
        </div>
        <div class="fantasy-card-actions dashboard-player-context">
          <span><small>Ask</small><strong>${money(player.ask_millions)}</strong></span>
          <span><small>Team fit</small><strong>${draftMetric(player.team_fit_score)}</strong></span>
          <span><small>Active offers</small><strong>${escapeHtml(player.offer_count || 0)}</strong></span>
          ${freeAgentOfferSummary(player)}
          <button type="button" data-fa-card-negotiate="${escapeAttr(player.id)}">Negotiate</button>
        </div>
      </section>
      <section class="fantasy-card-radars">${fantasyPlayerRadar("Offensive shape", offenseAxes, "offense")}${fantasyPlayerRadar("Defense / physical", defenseAxes, "defense")}</section>
      <section class="fantasy-card-ratings">
        <div class="fantasy-card-section-head"><span>Rating ledger</span><small>same 1-99 presentation scale used across the game</small></div>
        <div class="fantasy-rating-grid">${ratingRows.map(([label, value]) => `<div class="${ratingTone(value)}"><span>${escapeHtml(label)}</span><strong>${plainNumber(value)}</strong><i style="--rating:${clampNumber(Number(value || 0), 0, 99)}%"></i></div>`).join("")}</div>
      </section>
      <section class="fantasy-card-contract free-agent-market-outlook">
        <div class="fantasy-card-section-head"><span>Market outlook</span><small>live bidding context</small></div>
        <div class="draft-outlook-strip"><span><small>Asking AAV</small><strong>${money(player.ask_millions)}</strong></span><span><small>Offers</small><strong>${escapeHtml(player.offer_count || 0)}</strong></span><span><small>Current leader</small><strong>${escapeHtml(player.highest_offer?.team_abbrev || "None")}</strong></span><span><small>Leading AAV</small><strong>${player.highest_offer ? money(player.highest_offer.aav_millions) : "—"}</strong></span></div>
      </section>
    </div>`,
  };
  renderModal();
}

async function loadPlayerCardDetail(playerId) {
  if (!playerId) return null;
  if (!state.playerCardDetails[playerId]) {
    state.playerCardDetails[playerId] = await action("player_card", { ...savePayload(), player_id: playerId });
  }
  return state.playerCardDetails[playerId];
}

function playerCardRatingGroups(ratings = {}, includeOverall = true, includeLocked = false) {
  const group = (label, rows) => ({label, rows: rows.filter(([, value]) => includeLocked || (value !== undefined && value !== null))});
  const hasInterior = ["post_creation", "assisted_finishing", "screening"].some(key => Object.prototype.hasOwnProperty.call(ratings, key));
  return [
    group("Offense", [
      ...(includeOverall ? [["OVR", ratings.overall, "overall"]] : []), ["Shooting", ratings.shooting, "shooting"], ["Release", ratings.release, "release"],
      ["Range", ratings.range, "range"], ["Shot versatility", ratings.versatility, "versatility"], ["Spacing", ratings.spacing, "spacing"],
      ["Creation", ratings.creation, "creation"], ["Handle", ratings.handle, "handle"], ["Passing", ratings.passing, "passing"],
      ...(!hasInterior ? [["Rim pressure", ratings.rim_pressure, "rim_pressure"]] : []),
    ]),
    ...(hasInterior ? [group("Interior & Rebounding", [
      ["Rim pressure", ratings.rim_pressure, "rim_pressure"], ["Post creation", ratings.post_creation, "post_creation"],
      ["Assisted finishing", ratings.assisted_finishing, "assisted_finishing"], ["Screening", ratings.screening, "screening"],
      ["Rebounding", ratings.rebounding, "rebounding"],
      ["Offensive rebounding", ratings.offensive_rebounding ?? ratings.oreb, ratings.offensive_rebounding != null ? "offensive_rebounding" : "oreb"],
    ])] : []),
    group("Defense", [
      ["Defense", ratings.defense, "defense"], ["Defensive effort", ratings.def_effort, "def_effort"],
      ["Screen navigation", ratings.screen_nav, "screen_nav"], ["Steal", ratings.steal, "steal"],
      ["Block", ratings.block, "block"], ["Rim deterrence", ratings.rim_deterrence, "rim_deterrence"],
      ...(hasInterior ? [["Athleticism", ratings.athleticism, "athleticism"], ["Lateral agility", ratings.lateral_agility, "lateral_agility"]] : []),
    ]),
    ...(!hasInterior ? [group("Rebounding", [
      ["Rebounding", ratings.rebounding, "rebounding"],
      ["Offensive rebounding", ratings.offensive_rebounding ?? ratings.oreb, ratings.offensive_rebounding != null ? "offensive_rebounding" : "oreb"],
    ])] : []),
    group(hasInterior ? "Mind, Body & Coach" : "Mental and Physical", [
      ...(!hasInterior ? [["Athleticism", ratings.athleticism, "athleticism"], ["Lateral agility", ratings.lateral_agility, "lateral_agility"]] : []),
      ["Stamina", ratings.stamina, "stamina"], ["Basketball IQ", ratings.iq, "iq"], ["Scheme IQ", ratings.scheme_iq, "scheme_iq"],
      ...(hasInterior ? [["Portability", ratings.portability, "portability"], ["Playoff translation", ratings.playoff, "playoff"]] : []),
    ]),
    ...(!hasInterior ? [group("Coach Perspective", [
      ["Portability", ratings.portability, "portability"], ["Playoff translation", ratings.playoff, "playoff"],
    ])] : []),
  ].filter(item => item.rows.length);
}

function playerCardRatingRows(ratings = {}) {
  return playerCardRatingGroups(ratings).flatMap(group => group.rows);
}

function playerCardRatingBar(label, value, key, detail = {}) {
  if (detail.is_prospect && value == null) return `<div class="prospect-rating-locked" aria-label="${escapeAttr(label)}: not unlocked yet"><span>${escapeHtml(label)}</span><i aria-hidden="true"></i><strong title="Unlock through scouting">Locked</strong></div>`;
  const score = clampNumber(Number(value || 0), 0, 99);
  const reference = Number(detail.rating_league_averages?.[key]);
  const referenceLabel = detail.rating_average_label || "League average";
  // No marker when there is no real reference value (never a made-up midpoint).
  const marker = Number.isFinite(reference)
    ? (() => { const average = clampNumber(reference, 0, 99); return `<em class="rating-average-marker" style="left:${average}%" title="${escapeAttr(referenceLabel)}: ${average.toFixed(1)}" aria-label="${escapeAttr(referenceLabel)} ${average.toFixed(1)}"></em>`; })()
    : "";
  return `<div class="${ratingQuartileTone(value, key, detail.rating_quartiles)}"><span>${escapeHtml(label)}</span><i><b style="${performanceBarStyle(score)}"></b>${marker}</i><strong>${draftMetric(value)}</strong></div>`;
}

function ratingQuartileTone(value, key, thresholds = {}) {
  const score = Number(value);
  const bands = thresholds?.[key] || {};
  if (!Number.isFinite(score) || !Number.isFinite(Number(bands.lower))) return ratingTone(value);
  if (score >= Number(bands.upper)) return "elite";
  if (score >= Number(bands.middle)) return "strong";
  if (score >= Number(bands.lower)) return "average";
  return "weak";
}

function playerEvidenceRing(label, value, maximum, color, suffix = "") {
  const progress = clampNumber(Number(value || 0) / Math.max(0.01, maximum), 0, 1);
  const circumference = 100.53;
  return `<div class="player-evidence-ring" aria-label="${escapeAttr(`${label}: ${draftMetric(value)}${suffix}`)}">
    <span><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16"></circle><circle cx="20" cy="20" r="16" style="stroke:${escapeAttr(color)};stroke-dasharray:${circumference};stroke-dashoffset:${circumference * (1 - progress)}"></circle></svg><strong>${draftMetric(value)}</strong></span>
    <div><b>${escapeHtml(label)}</b><small>${escapeHtml(suffix)}</small></div>
  </div>`;
}

function prospectLockIcon() {
  return `<svg class="prospect-lock-icon" viewBox="0 0 48 56" aria-hidden="true"><path d="M12 24v-9a12 12 0 0 1 24 0v9" fill="none" stroke="currentColor" stroke-width="5"/><rect x="4" y="22" width="40" height="31" rx="5" fill="currentColor"/><circle cx="24" cy="35" r="4" fill="var(--ui-panel)"/><path d="M24 35v8" stroke="var(--ui-panel)" stroke-width="4"/></svg>`;
}

// Round 8: the card header shows plain facts (team, contract, roles, size) instead of injury risk, decline watch and
// trade value (those stay on their own pages and in the trade room).
function playerHeaderFacts(detail) {
  // Round 10: contract and roles as three label / value rows set exactly like the OVR / OFF / DEF rows beside them
  // (same font, size, colours and row spacing), so the header reads as one piece.
  const coach = detail.inputs_profile?.coach || {};
  const seasons = (detail.salary_seasons || []).filter(row => row.salary_millions !== null && Number.isFinite(Number(row.salary_millions)));
  const row = (label, value, extra = "") => `<div class="player-header-fact"><small>${label}</small><span>${value}${extra}</span></div>`;
  const contract = seasons.length
    ? row("Contract", `${escapeHtml(money(Number(seasons[0].salary_millions)))} × ${seasons.length}`)
    : row("Contract", detail.is_prospect ? "Prospect" : "None");
  const role = (key, side) => {
    if (!key) return "";
    const [label, tone] = (typeof PLAYER_ROLE_CHIPS === "object" && PLAYER_ROLE_CHIPS[key]) || [rowLabel(key), "unknown"];
    return row(side, `<span class="role-text role-${escapeAttr(tone)}">${escapeHtml(label)}</span>`);
  };
  return `<div class="player-header-facts">${contract}${role(coach.primary_off_role, "Offensive role")}${role(coach.primary_def_role, "Defensive role")}</div>`;
}

function playerCardEvidence(detail) {
  if (detail.is_prospect) {
    const low = detail.rank_range?.low ?? detail.board_rank;
    const high = detail.rank_range?.high ?? detail.board_rank;
    const range = low == null ? '—' : low === high ? `#${low}` : `#${low}–${high}`;
    // Even at 100% scouting this is the scouts' estimate; a prospect's true potential stays hidden until he signs.
    const upside = detail.upside_unlocked
      ? `<div title="Your scouts' estimate of this prospect's upside: the gap between their read of his potential and his current level, on a 0-5 scale. His true potential stays hidden until he signs and plays.">${playerEvidenceRing("Scouts' upside estimate", detail.upside_remaining, 5, playerUpsideColor(detail.upside_remaining), " / 5")}</div>`
      : `<div class="player-evidence-ring prospect-upside-locked" aria-label="Scouts' upside estimate: available at 100% scouting" title="Your scouts' estimate of this prospect's upside (the gap between their read of his potential and his current level, 0-5) appears once he is fully scouted. Even then it is their estimate; his true potential stays hidden until he signs."><span>${prospectLockIcon()}</span><div><b>Scouts' upside estimate</b><small>At 100% scouting</small></div></div>`;
    const boards = detail.draft_boards || {};
    const twoBoards = boards.consensus_rank != null
      ? `<div class="prospect-rank-range prospect-two-boards" aria-label="Consensus ${escapeAttr(boards.consensus_rank)}, your board ${escapeAttr(boards.scout_rank)}" title="${escapeAttr(`${boards.note || ""} Consensus: median of all 30 teams' scouting (most teams rank him ${range}; every team: #${boards.consensus_best}-${boards.consensus_worst}). Your board: your scouts' talent ranking${boards.month_label ? `, ${boards.month_label} update` : ""}.`)}"><b>Consensus #${escapeHtml(boards.consensus_rank)} · Your board #${escapeHtml(boards.scout_rank)}${draftRankMove(boards.scout_rank_change)}</b><strong>${escapeHtml(boards.development?.label || "")}</strong><small>${escapeHtml(boards.note || `Teams: ${range}`)}</small></div>`
      : `<div class="prospect-rank-range" aria-label="Projected ranking range ${escapeAttr(range)}"><b>Projected rank</b><strong>${escapeHtml(range)}</strong><small>Draft range</small></div>`;
    return `<div class="approved-player-evidence"><div class="player-evidence-rings">${playerEvidenceRing("Scouted", detail.scouting_coverage, 100, "#668ea7", "%")}${upside}${twoBoards}</div></div>`;
  }
  const upside = clampNumber(Number(detail.upside_remaining || 0), 0, 5);
  const upsideColor = playerUpsideColor(upside);
  return `<div class="approved-player-evidence"><div class="player-evidence-rings">${injuryBodyMini(detail)}${declineWatchApplies(detail) ? `<div class="player-evidence-ring player-decline-watch" title="${escapeAttr(declineWatchDetail(detail.decline_watch))}" aria-label="${escapeAttr(declineWatchDetail(detail.decline_watch))}"><span><strong>${Number(detail.decline_watch.per_year).toFixed(1)}</strong></span><div><b>Decline watch</b><small>per rating, next year</small></div></div>` : playerEvidenceRing("Growth runway", upside, 5, upsideColor, " / 5")}${playerEvidenceRing("Trade Value", detail.trade_value, 100, "#668ea7")}</div></div>`;
}

// ---- Injury body map (2026-11-19): per-body-part outlook from the injury model the sim uses ----
const INJURY_BODY_SPOTS = {
  front: {
    head: [[60, 20]], shoulder: [[33, 50], [87, 50]], wrist: [[19, 148], [101, 148]], hand: [[16, 165], [104, 165]],
    thumb: [[22, 163], [98, 163]], hip: [[40, 136], [80, 136]], groin: [[60, 146]], quadriceps: [[48, 172], [72, 172]],
    knee: [[47, 203], [73, 203]], ankle: [[47, 243], [73, 243]], foot: [[46, 252], [74, 252]], toe: [[39, 255], [81, 255]],
  },
  back: {
    shoulder: [[33, 50], [87, 50]], back: [[60, 108]], hamstring: [[48, 176], [72, 176]], calf: [[47, 220], [73, 220]],
    achilles: [[47, 240], [73, 240]],
  },
};
const INJURY_RISK_STOPS = [[0.6, [79, 191, 134]], [1.0, [222, 220, 204]], [1.3, [242, 193, 78]], [1.7, [239, 138, 58]], [2.3, [216, 67, 75]]];

function injuryRiskColor(relative) {
  const value = Number.isFinite(relative) ? relative : 1;
  if (value <= INJURY_RISK_STOPS[0][0]) return `rgb(${INJURY_RISK_STOPS[0][1].join(",")})`;
  for (let index = 1; index < INJURY_RISK_STOPS.length; index += 1) {
    const [high, highColor] = INJURY_RISK_STOPS[index];
    const [low, lowColor] = INJURY_RISK_STOPS[index - 1];
    if (value <= high) {
      const t = (value - low) / (high - low);
      return `rgb(${lowColor.map((c, i) => Math.round(c + (highColor[i] - c) * t)).join(",")})`;
    }
  }
  return `rgb(${INJURY_RISK_STOPS[INJURY_RISK_STOPS.length - 1][1].join(",")})`;
}

function injuryPartTitle(part, map) {
  const typical = Number(part.typical_games || 0);
  const relative = part.relative == null ? "" : ` (${Math.round(part.relative * 100)}% of a typical rotation player's ${typical.toFixed(1)})`;
  const history = part.recent_injuries ? ` · ${part.recent_injuries} injur${part.recent_injuries === 1 ? "y" : "ies"} here in the last 3 years` : "";
  const current = part.current ? ` · CURRENT INJURY${map.current_label ? `: ${map.current_label}` : ""}` : "";
  return `${part.label}: about ${Number(part.expected_games).toFixed(1)} games a season expected to be missed${relative}${history}${current}`;
}

// Round 13: the body is a real figure (public-domain outlines, body-outlines.js, a 148 x 318 frame) and each part's
// risk glows inside its outline, so the colours follow the body's shape. These are the parts' places on that figure.
const INJURY_BODY_SPOTS_REAL = {
  front: {
    head: [[74,25]],
    shoulder: [[27,58],[121,58]],
    wrist: [[8,150],[140,150]],
    hand: [[6,171],[143,171]],
    thumb: [[16,160],[132,160]],
    hip: [[45,158],[103,158]],
    groin: [[74,164]],
    quadriceps: [[57,198],[91,198]],
    knee: [[57,235],[91,235]],
    ankle: [[53,298],[95,298]],
    foot: [[51,315],[97,315]],
    toe: [[48,323],[100,323]],
  },
  back: {
    shoulder: [[27,58],[121,58]],
    back: [[74,112]],
    hamstring: [[57,208],[91,208]],
    calf: [[55,262],[93,262]],
    achilles: [[53,296],[95,296]],
  },
};

function injuryBodyFigureReal(map, view, options = {}) {
  const outline = (globalThis.INJURY_BODY_OUTLINES || {})[view];
  if (!outline) return "";
  const parts = Object.fromEntries((map?.parts || []).map(part => [part.part, part]));
  const overall = map && map.typical_games_total ? map.expected_games_total / map.typical_games_total : 1;
  const tone = injuryRiskColor(overall);
  const clip = `injury-clip-${view}`;
  const path = (row, extra = "") => `<path d="${escapeAttr(row.d)}"${row.transform ? ` transform="${escapeAttr(row.transform)}"` : ""}${extra}/>`;
  const shapes = outline.filter(row => row.kind === "shape");
  const spots = Object.entries(INJURY_BODY_SPOTS_REAL[view]).flatMap(([key, points]) => {
    const part = parts[key];
    if (!part) return [];
    const games = Math.max(0, Number(part.expected_games || 0));
    const relative = Number(part.relative ?? 1);
    const radius = Math.max(6, Math.min(22, 6 + 5 * Math.sqrt(games)));
    const color = part.current ? "rgb(155,16,48)" : injuryRiskColor(relative);
    const strength = part.current ? 0.95 : Math.min(0.92, 0.35 + 0.55 * Math.min(1, Math.abs(relative - 1) / 0.8));
    const title = escapeHtml(injuryPartTitle(part, map));
    return points.map(([x, y]) => `<g class="injury-spot${part.current ? " is-current" : ""}" data-injury-part="${escapeAttr(key)}"><title>${title}</title>
      <g style="opacity:${strength.toFixed(2)}">${[[1, 0.25], [0.66, 0.5], [0.36, 0.95]].map(([scale, alpha]) => `<circle cx="${x}" cy="${y}" r="${(radius * scale).toFixed(1)}" fill="${color}" fill-opacity="${alpha}"/>`).join("")}</g>
      ${part.current ? `<circle class="injury-current-ring" cx="${x}" cy="${y}" r="${(radius * 0.7).toFixed(1)}"/>` : ""}</g>`);
  }).join("");
  const label = options.mini ? "" : `<text class="injury-body-view-label" x="74" y="342">${view === "front" ? "Front" : "Back"}</text>`;
  return `<svg class="injury-body-figure is-real${options.mini ? " mini" : ""}" viewBox="0 0 148 ${options.mini ? 332 : 348}" role="img" aria-label="${escapeAttr(`${view === "front" ? "Front" : "Back"} body map of injury risk`)}">
    <defs><clipPath id="${clip}">${shapes.map(row => path(row)).join("")}</clipPath></defs>
    <g class="injury-body-real" style="--injury-body-tone:${tone}">${shapes.map(row => path(row, ' class="injury-body-fill"')).join("")}</g>
    <g class="injury-spots" clip-path="url(#${clip})">${spots}</g>
    <g class="injury-body-lines">${shapes.map(row => path(row, ' class="injury-body-outline"')).join("")}${outline.filter(row => row.kind === "line").map(row => path(row, ' class="injury-body-outline"')).join("")}${outline.filter(row => row.kind === "detail").map(row => path(row, ' class="injury-body-detail"')).join("")}</g>
    ${label}</svg>`;
}

function injuryBodyFigure(map, view, options = {}) {
  if (globalThis.INJURY_BODY_OUTLINES?.[view]) return injuryBodyFigureReal(map, view, options);
  const parts = Object.fromEntries((map?.parts || []).map(part => [part.part, part]));
  const overall = map && map.typical_games_total ? map.expected_games_total / map.typical_games_total : 1;
  const tone = injuryRiskColor(overall);
  const limb = (x1, y1, x2, y2, w) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${w}"/>`;
  const silhouette = `<g class="injury-body-shape" style="--injury-body-tone:${tone}">
    <circle cx="60" cy="20" r="13"/><rect x="54" y="31" width="12" height="11" rx="3"/>
    <path d="M35 45 Q60 38 85 45 L87 92 Q83 116 81 128 L83 146 L37 146 L39 128 Q37 116 33 92 Z"/>
    <g class="injury-body-limbs">${limb(33, 51, 24, 106, 12)}${limb(87, 51, 96, 106, 12)}${limb(24, 106, 18, 152, 10)}${limb(96, 106, 102, 152, 10)}
    ${limb(48, 144, 47, 205, 18)}${limb(72, 144, 73, 205, 18)}${limb(47, 205, 47, 243, 13)}${limb(73, 205, 73, 243, 13)}</g>
    <circle cx="16" cy="163" r="6"/><circle cx="104" cy="163" r="6"/>
    <ellipse cx="44" cy="251" rx="9" ry="5"/><ellipse cx="76" cy="251" rx="9" ry="5"/>
    ${view === "back" ? `<path class="injury-body-spine" d="M60 46 L60 140"/>` : ""}
  </g>`;
  const spots = Object.entries(INJURY_BODY_SPOTS[view]).flatMap(([key, points]) => {
    const part = parts[key];
    if (!part) return [];
    const games = Math.max(0, Number(part.expected_games || 0));
    const relative = Number(part.relative ?? 1);
    const radius = Math.max(options.mini ? 6 : 4, Math.min(options.mini ? 20 : 16, 4 + 4.2 * Math.sqrt(games))) * (options.mini ? 1.2 : 1);
    const color = part.current ? "rgb(155,16,48)" : injuryRiskColor(relative);
    const strength = part.current ? 0.95 : Math.min(0.9, 0.3 + 0.55 * Math.min(1, Math.abs(relative - 1) / 0.8));
    const title = escapeHtml(injuryPartTitle(part, map));
    return points.map(([x, y]) => `<g class="injury-spot${part.current ? " is-current" : ""}" data-injury-part="${escapeAttr(key)}"><title>${title}</title>
      <g style="opacity:${strength.toFixed(2)}">${[[1, 0.28], [0.68, 0.5], [0.38, 0.95]].map(([scale, alpha]) => `<circle cx="${x}" cy="${y}" r="${(radius * scale).toFixed(1)}" fill="${color}" fill-opacity="${alpha}"/>`).join("")}</g>
      ${part.current ? `<circle class="injury-current-ring" cx="${x}" cy="${y}" r="${(radius * 0.7).toFixed(1)}"/>` : ""}</g>`);
  }).join("");
  const label = options.mini ? "" : `<text class="injury-body-view-label" x="60" y="274">${view === "front" ? "Front" : "Back"}</text>`;
  return `<svg class="injury-body-figure${options.mini ? " mini" : ""}" viewBox="0 ${options.mini ? 0 : 0} 120 ${options.mini ? 262 : 280}" role="img" aria-label="${escapeAttr(`${view === "front" ? "Front" : "Back"} body map of injury risk`)}">
    ${silhouette}<g class="injury-spots">${spots}</g>${label}</svg>`;
}

const INJURY_PART_LABELS = {ankle: "Ankle", knee: "Knee", back: "Back", hamstring: "Hamstring", hip: "Hip", foot: "Foot", calf: "Calf",
  shoulder: "Shoulder", groin: "Groin", quadriceps: "Quad", toe: "Toe", head: "Head", wrist: "Wrist", hand: "Hand", achilles: "Achilles",
  thumb: "Thumb", illness: "Illness"};

function injuryBodyFromCompact(body) {
  if (body?.parts) return body;
  if (!body?.p?.length) return null;
  const parts = body.p.map(([part, games, relative]) => ({
    part, label: INJURY_PART_LABELS[part] || part, expected_games: Number(games), relative: relative == null ? null : Number(relative),
    typical_games: relative ? Number(games) / Number(relative) : Number(games), recent_injuries: 0, current: part === body.c,
  }));
  return {parts, current_part: body.c || null, current_label: body.c ? (INJURY_PART_LABELS[body.c] || body.c) : null,
    expected_games_total: body.t, typical_games_total: body.y};
}

function injuryRiskBody(risk, body, label = "Injury risk") {
  const map = injuryBodyFromCompact(body);
  const value = risk == null || !Number.isFinite(Number(risk)) ? null : Number(risk);
  const index = value == null ? "" : ` ${draftMetric(value)} model index`;
  if (!map) return value == null ? `<span class="injury-risk-body" title="${escapeAttr(`${label} unavailable`)}">—</span>`
    : `<span class="injury-risk-body is-meter" title="${escapeAttr(`${label}${index}`)}">${injuryRiskMeter(value)}<b>${draftMetric(value)}</b></span>`;
  const hottest = map.current_part ? map.parts.find(part => part.current)
    : [...map.parts].sort((a, b) => (b.expected_games - b.typical_games) - (a.expected_games - a.typical_games))[0];
  const note = map.current_part ? `Injured: ${map.current_label}` : hottest && hottest.relative > 1.15 ? `Watch: ${hottest.label}` : "No hotspot";
  const title = `${label}${index} (the front office's injury-risk score; most players 1–4). Body map: about ${map.expected_games_total} games a season expected to be missed to injury (typical rotation player ${map.typical_games_total}). ${note}.`;
  // Round 6: a five-step meter (light yellow to dark red as it fills, like fatigue) instead of the tiny body figure;
  // the full body map stays on the player card's Health page.
  return `<span class="injury-risk-body is-meter" title="${escapeAttr(title)}" aria-label="${escapeAttr(title)}">${injuryRiskMeter(value)}${value == null ? "" : `<b>${draftMetric(value)}</b>`}</span>`;
}

function injuryRiskMeter(value) {
  const colors = ["#f2dd7a", "#f2c25e", "#ef9a45", "#e06a3e", "#c8423a"];
  const filled = value == null ? 0 : Math.max(0, Math.min(5, Math.round(Number(value))));
  return `<i class="injury-risk-meter" aria-hidden="true">${colors.map((color, index) => `<b${index < filled ? ` style="background:${color}"` : ""}></b>`).join("")}</i>`;
}

function injuryBodyMini(detail) {
  const risk = Number(detail.health_risk || 0);
  const map = detail.injury_body_map;
  if (!map?.parts?.length) return playerEvidenceRing("Health risk", risk, 10, risk >= 7 ? "#e04d55" : risk >= 4 ? "#bd5b5d" : "#8e6263", "/10");
  const top = map.current_part ? map.parts.find(part => part.current) : [...map.parts].sort((a, b) => (b.expected_games - b.typical_games) - (a.expected_games - a.typical_games))[0];
  const note = map.current_part ? `Injured: ${map.current_label || top?.label || "out"}` : top && top.relative > 1.15 ? `Watch: ${top.label}` : "No hotspot";
  const summary = `Injury risk ${draftMetric(risk)} model index (the front office's injury-risk score; most players 1–4). Body map: about ${map.expected_games_total} games a season expected to be missed to injury, against ${map.typical_games_total} for a typical rotation player. ${note}. See the Health page for the full map.`;
  // The figure carries it: no index number or "Watch" line beside it (playtest 2026-11-22); both stay in the tooltip.
  return `<div class="player-evidence-ring injury-body-evidence" title="${escapeAttr(summary)}" aria-label="${escapeAttr(summary)}"><span>${injuryBodyFigure(map, "front", { mini: true })}</span><div><b>Injury risk</b></div></div>`;
}

function injuryBodyMapPanel(detail) {
  const map = detail.injury_body_map;
  if (!map?.parts?.length) return `<section class="approved-card-panel injury-body-panel"><header>Injury Outlook</header><p class="player-page-empty">Body map unavailable for this player.</p></section>`;
  const ranked = [...map.parts].filter(part => part.part !== "illness").sort((a, b) => b.expected_games - a.expected_games).slice(0, 8);
  const scale = Math.max(...ranked.map(part => Math.max(part.expected_games, part.typical_games)), 1);
  const illness = map.parts.find(part => part.part === "illness");
  const rows = ranked.map(part => `<tr class="${part.current ? "is-current" : ""}" title="${escapeAttr(injuryPartTitle(part, map))}"><th scope="row"><i style="background:${part.current ? "rgb(155,16,48)" : injuryRiskColor(Number(part.relative ?? 1))}"></i>${escapeHtml(part.label)}${part.current ? " <b>now</b>" : ""}</th>
    <td><span class="injury-bar"><span style="width:${(part.expected_games / scale * 100).toFixed(1)}%;background:${injuryRiskColor(Number(part.relative ?? 1))}"></span><em style="left:${(part.typical_games / scale * 100).toFixed(1)}%" title="Typical rotation player"></em></span></td>
    <td>${Number(part.expected_games).toFixed(1)}</td><td>${part.relative == null ? "—" : `${Math.round(part.relative * 100)}%`}</td><td>${part.recent_injuries || "—"}</td></tr>`).join("");
  const current = map.current_part ? `<p class="injury-body-current">Currently injured: <b>${escapeHtml(map.current_label || map.current_part)}</b></p>` : "";
  return `<section class="approved-card-panel injury-body-panel"><header>Injury Outlook · Body Map</header>
    <div class="injury-body-layout">
      <div class="injury-body-figures">${injuryBodyFigure(map, "front")}${injuryBodyFigure(map, "back")}</div>
      <div class="injury-body-detail">
        <p class="injury-body-summary">About <b>${map.expected_games_total}</b> games a season expected to be missed to injury, assuming about ${map.minutes_basis} minutes a game. A typical rotation player: ${map.typical_games_total}.</p>
        ${current}
        <table class="injury-body-table"><thead><tr><th scope="col">Body part</th><th scope="col">Games a season vs typical</th><th scope="col">Games</th><th scope="col">vs typical</th><th scope="col">Last 3 yrs</th></tr></thead><tbody>${rows}</tbody></table>
        ${illness ? `<p class="injury-body-note">Illness: about ${Number(illness.expected_games).toFixed(1)} games a season.</p>` : ""}
        <div class="injury-body-key" aria-label="Color key"><span><i style="background:${injuryRiskColor(0.6)}"></i>Lower than typical</span><span><i style="background:${injuryRiskColor(1)}"></i>Typical</span><span><i style="background:${injuryRiskColor(1.5)}"></i>Higher</span><span><i style="background:${injuryRiskColor(2.3)}"></i>Much higher</span><span><i style="background:rgb(155,16,48)"></i>Current injury</span><span class="injury-key-size">Bigger spot = more games at stake</span></div>
        <p class="injury-body-note">From the same per-body-part injury model the season simulation uses: age, size, workload, playing style and this player's injury history. Recent injuries to a body part raise its risk; the effect fades over about two years.</p>
      </div>
    </div></section>`;
}

function selectSpatialCourtView(button) {
  const root = button.closest(".spatial-heatmap");
  const group = button.dataset.courtGroup;
  const view = button.dataset.courtTab;
  if (!root || !SPATIAL_COURT_VIEWS[view]) return;
  root.querySelectorAll(`.spatial-court[data-court-group="${group}"]`).forEach(svg => svg.toggleAttribute("hidden", svg.dataset.courtView !== view));
  root.querySelectorAll(`.spatial-court-tab[data-court-group="${group}"]`).forEach(tab => tab.setAttribute("aria-pressed", String(tab === button)));
  const legend = root.querySelectorAll(".spatial-legend > span")[group === "offense" ? 0 : 1];
  if (legend) legend.textContent = SPATIAL_COURT_VIEWS[view].legend;
  const caption = root.querySelector(`[data-court-caption="${group}"]`);
  if (caption) caption.textContent = spatialCourtCaption(view, root.dataset.courtEntity === "team");
}

if (typeof document !== "undefined") {
  document.addEventListener("click", event => {
    const button = event.target.closest?.(".spatial-court-tab");
    if (button) { event.preventDefault(); selectSpatialCourtView(button); }
  });
}

function playerUpsideColor(upside) {
  return upside >= 3.5 ? "#2fc77a" : upside >= 1.5 ? "#4e9c70" : "#687c70";
}

function gameArtwork(category, extraClass = "") {
  const subjects = {shooting: "Stephen Curry shooting", rebounding: "Dennis Rodman rebounding", "trade-builder": "Trade builder", "trade-finder": "Trade finder", defense: "Kawhi Leonard defending", mentality: "Kobe Bryant", coach: "Gregg Popovich", prospects: "Victor Wembanyama and Adam Silver on draft night", staff: "Coaching clipboard", awards: "Basketball trophy", payroll: "Cash bundles", availability: "Stopwatch and medical cross"};
  if (!subjects[category]) return "";
  return `<span class="game-artwork ${escapeAttr(extraClass)}" data-artwork="${category}" aria-hidden="true" title="${escapeAttr(subjects[category])} artwork"><img class="game-artwork-light" src="/assets/game-art/${category}-silver.webp" alt="" decoding="async" draggable="false"><img class="game-artwork-dark" src="/assets/game-art/${category}-ink.webp" alt="" decoding="async" draggable="false"></span>`;
}

function gameArtworkTitle(title, category) {
  return `<span class="illustrated-panel-title">${gameArtwork(category, "panel-heading-art")}<span>${escapeHtml(title)}</span></span>`;
}

function playerSeasonTeamLogos(season) {
  if (season.college_team) return `<span class="player-season-teams">${prospectOriginMarkup(season.college_team)}</span>`;
  return `<span class="player-season-teams">${(season.team_abbrevs || []).map(team => {
    const logo = teamLogoSrc(team);
    return logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(team)}" title="${escapeAttr(team)}" width="24" height="24">` : '';
  }).join('')}</span>`;
}

function scoutingNotesMarkup(scouting) {
  // The scouts' strengths and concerns for a real prospect (public boards / recruiting services, paraphrased).
  if (!scouting) return "";
  const rows = [["Scouts like", scouting.strengths], ["Concerns", scouting.weaknesses]].filter(([, tags]) => (tags || []).length);
  const lines = rows.map(([label, tags]) => `<li><span class="scouting-label">${label}:</span> ${escapeHtml(tags.join(" · "))}</li>`);
  if (scouting.declare_note) lines.push(`<li class="scouting-declare-note">${escapeHtml(scouting.declare_note)}</li>`);
  return lines.length ? `<ul class="scouting-notes" title="${escapeAttr(scouting.rank_hint || "")}">${lines.join("")}</ul>` : "";
}

function scoutingProfileStrip(scouting) {
  // Real high-school and international prospects: no college games, so the scouting view leads the card.
  return `<section class="approved-card-panel approved-season-line scouting-profile-line"><header><span>Scouting Report</span><span title="${escapeAttr(scouting.rank_hint || "")}">${escapeHtml(scouting.rank_label || "")}</span></header>${scoutingNotesMarkup(scouting) || `<ul class="scouting-notes"><li>No scouting notes yet.</li></ul>`}</section>`;
}

function collegeProfileStrip(profile, scouting = null) {
  // Real college prospects: the college rates his game skills are read from (same strip style as the season line).
  const stats = profile.stats || [];
  const facts = [scouting?.rank_label, profile.conference, profile.class_year, profile.role, profile.recruit_rating != null ? `Recruit ${draftMetric(profile.recruit_rating)}` : ""].filter(Boolean).join(" · ");
  return `<section class="approved-card-panel approved-season-line college-profile-line" title="${escapeAttr(profile.stats_note || "")}"><header><span>College Profile</span><span title="${escapeAttr(scouting?.rank_hint || "")}">${escapeHtml(facts)}</span></header><div style="--season-field-count:${stats.length}">${stats.map(([label, value, hint]) => `<span title="${escapeAttr(hint || label)}"><small>${escapeHtml(label)}</small><strong>${escapeHtml(value == null ? "—" : draftMetric(value))}</strong></span>`).join("")}</div>${scoutingNotesMarkup(scouting)}</section>`;
}

function playerSeasonStrip(season, career = []) {
  season = career.find(row => row.season === season.season) || season;
  const fields=[['GP/All',`${season.games ?? 0}/${season.team_games ?? '—'}`,'Games played / team games played'],['MPG',season.mpg],['PTS',season.ppg],['REB',season.rpg],['AST',season.apg],...(season.screen_assists_per_game!=null?[['SAST',season.screen_assists_per_game,"Screen assists per game: screens that directly led to a teammate's basket"]]:[]),['STL',season.spg],['BLK',season.bpg],['TO',season.topg],['FGA',season.fga_per_game],['FG%',season.fg_pct,'Field-goal percentage'],['3PM',season.fg3m_per_game],['3PA',season.fg3a_per_game],['3P%',season.fg3_pct,'Three-point percentage'],['FTA',season.fta_per_game],['FT%',season.ft_pct,'Free-throw percentage']];
  return `<section class="approved-card-panel approved-season-line" data-player-career-options="${escapeAttr(JSON.stringify(career.length?career:[season]))}"><header><span>${season.college_team ? "College Season" : "Season"}</span><details class="player-career-picker"><summary aria-label="Select player career season">${playerSeasonTeamLogos(season)}<span>${escapeHtml(season.season || 'Current season')}</span><span aria-hidden="true">▾</span></summary><div class="player-career-menu" aria-label="Career seasons">${(career.length?career:[season]).map(row=>`<button type="button" data-player-career-season="${escapeAttr(row.season || '')}" aria-pressed="${row.season===season.season}">${playerSeasonTeamLogos(row)}<span>${escapeHtml(row.season || 'Current season')}</span></button>`).join('')}</div></details></header><div style="--season-field-count:${fields.length}">${fields.map(([label,value,hint])=>`<span title="${escapeAttr(hint || `${label} per game`)}"><small>${label}</small><strong>${escapeHtml(typeof value==='string'?value:value==null?'—':draftMetric(value))}</strong></span>`).join('')}</div></section>`;
}

function playerCardGroupedRatings(ratings, detail, profiles = {}) {
  const groups = playerCardRatingGroups(ratings, false, detail.is_prospect);
  const interior = groups.find(group => group.label === "Interior & Rebounding");
  const columns = interior ? [
    [groups.find(group => group.label === "Offense")],
    [groups.find(group => group.label === "Defense")],
    [interior, groups.find(group => group.label === "Mind, Body & Coach")],
  ] : [
    [groups.find(group => group.label === "Offense")],
    [groups.find(group => group.label === "Defense")],
    [groups.find(group => group.label === "Rebounding"), groups.find(group => group.label === "Mental and Physical"), groups.find(group => group.label === "Coach Perspective")],
  ];
  const categoryArt = {Offense: "shooting", Rebounding: "rebounding", "Interior & Rebounding": "rebounding", Defense: "defense", "Mental and Physical": "mentality", "Coach Perspective": "coach"};
  const headingArt = label => label === "Mind, Body & Coach"
    ? gameArtwork("mentality", "rating-category-art") + gameArtwork("coach", "rating-category-art")
    : gameArtwork(categoryArt[label], "rating-category-art");
  return `<div class="approved-rating-groups">${columns.map(column => `<div class="approved-rating-column">${column.filter(Boolean).map(group => `<section class="${profiles[group.label] ? 'rating-group-with-radar' : ''}" style="--rating-rows:${group.rows.length}"><h4 class="illustrated-rating-heading"><span>${escapeHtml(group.label)}</span>${headingArt(group.label)}</h4>${profiles[group.label] || ''}<div class="approved-rating-rail">${group.rows.map(([label, value, key]) => playerCardRatingBar(label, value, key, detail)).join("")}</div></section>`).join("")}</div>`).join("")}</div>`;
}

function approvedCapShareChart(detail, options = {}) {
  const years = (detail.salary_seasons || []).slice(0, 4);
  while (years.length < 4) years.push({ season: `Year ${years.length + 1}`, salary_millions: null });
  const playerId=String(detail.player?.id||detail.player_id||'player-focus');
  const salaryByYear=Object.fromEntries(years.map(row=>[row.season,Number(row.salary_millions||0)]));
  return salaryHorizonChart({seasons:years.map(row=>row.season),rows:[{id:playerId,salary_by_year:salaryByYear}],capByYear:detail.cap_by_year||{},highlightPlayerId:playerId,offer:Boolean(options.offer),className:'approved-cap-share'});
}

function approvedSalaryLedger(detail) {
  const rows = [...(detail.salary_seasons || [])].slice(0, 6);
  while (rows.length < 6) rows.push({ season: `Year ${rows.length + 1}`, salary_millions: null });
  return `<div class="approved-salary-ledger">${rows.map((row) => `<div><span>${escapeHtml(shortSeasonLabel(row.season))}</span><strong>${Number(row.salary_millions || 0) ? money(row.salary_millions) : "—"}</strong></div>`).join("")}</div>`;
}

function approvedRecentGames(detail) {
  const rows = [...(detail.recent_games || [])].slice(-5).reverse();
  while (rows.length < 5) rows.push(null);
  return `<div class="approved-recent-games">${rows.map(row => {
    if (!row) return `<div class="is-empty"><span>—</span><span class="approved-recent-opponent">—</span><strong>—</strong><span>—</span><span>—</span><em>—</em></div>`;
    const opponent = row.opponent_abbrev || "";
    const logo = teamLogoSrc(opponent);
    return `<div><span>${escapeHtml(String(row.date || "").slice(5))}</span><span class="approved-recent-opponent" title="${escapeAttr(opponent || 'Opponent unavailable')}">${logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(opponent)} logo" decoding="async">` : "—"}</span><strong>${escapeHtml(row.points ?? 0)} PTS</strong><span>${escapeHtml(row.rebounds ?? 0)} REB</span><span>${escapeHtml(row.assists ?? 0)} AST</span><em>${draftMetric(row.game_score)} GS</em></div>`;
  }).join("")}</div>`;
}

function approvedGameScoreChart(detail) {
  const rows = (detail.recent_games || []).filter(row=>Number(row.minutes || 0)>0);
  const gamesPlayed = Math.max(0, Number(detail.season?.games ?? rows.length) || 0);
  const points = (gamesPlayed ? rows.slice(-Math.min(15, gamesPlayed)) : []).map(row => ({label:String(row.date || "").slice(5), value:Number(row.game_score || 0)}));

  return `<div class="approved-game-score-chart" data-game-score-points="${escapeAttr(JSON.stringify(points))}">${playerGameScoreSvg(points, 420, 220)}</div>`;
}

function playerGameScoreSvg(points, width, height) {
  const left = 28, right = width - 7, top = 7, bottom = height - 42;
  const plotWidth = right - left, plotHeight = bottom - top;
  const min = -5, max = 60;
  const xFor = index => left + index / 14 * plotWidth;
  const yFor = value => top + (max - clampNumber(value, min, max)) / (max - min) * plotHeight;
  const plottedY = value => yFor(value);
  // One column per game; five-point score intervals keep the cells readable.
  const columns = 14;
  const gridRows = (max - min) / 2.5;
  const labelStep = 2;
  const verticalGrid = Array.from({length:columns + 1}, (_, index) => {
    const x = left + index / columns * plotWidth;
    return `<line class="grid vertical" x1="${x}" y1="${top}" x2="${x}" y2="${bottom}"></line>`;
  }).join("");
  const horizontalGrid = Array.from({length:gridRows + 1}, (_, index) => {
    const y = top + index / gridRows * plotHeight;
    const value = max - index / gridRows * (max - min);
    const labeled = index === 0 || index === gridRows || index % labelStep === 0;
    return `<line class="grid horizontal" x1="${left}" y1="${y}" x2="${right}" y2="${y}"></line>${labeled ? `<line class="axis-notch" x1="${left - 3}" y1="${y}" x2="${left}" y2="${y}"></line><text class="axis-label" x="${left - 5}" y="${y}">${value.toFixed(0)}</text>` : ""}`;
  }).join("");
  const dates = points.map((point,index) => `<line class="axis-notch" x1="${xFor(index)}" y1="${bottom}" x2="${xFor(index)}" y2="${bottom + 3}"></line><text class="axis-label x-label" transform="translate(${xFor(index)},${bottom + 8}) rotate(-60)">${escapeHtml(point.label)}</text>`).join("");
  const mean = points.length ? points.reduce((sum,point)=>sum+point.value,0)/points.length : 0;
  const tone = mean > .15 ? "positive" : mean < -.15 ? "negative" : "neutral";
  return `<svg class="player-game-score-chart season-efficiency-chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Game score over the last 15 games on a shared league-wide scale from minus 5 to 60">${verticalGrid}${horizontalGrid}${dates}<line class="zero" x1="${left}" y1="${yFor(0)}" x2="${right}" y2="${yFor(0)}"></line><polyline class="net ${tone}" points="${points.map((point,index) => `${xFor(index)},${plottedY(point.value)}`).join(" ")}"><title>${escapeHtml(points.length ? `Game score from ${points[0].label} to ${points.at(-1).label}` : "No game-score history yet")}</title></polyline>${points.map((point,index) => `<circle class="chart-node ${tone}" cx="${xFor(index)}" cy="${plottedY(point.value)}" r="1.8"><title>${escapeHtml(point.label)}: ${point.value.toFixed(1)}</title></circle>`).join("")}</svg>`;
}

let playerGameScoreResizeObserver, playerGameScoreFrame = 0;
function wirePlayerGameScoreCharts() {
  playerGameScoreResizeObserver?.disconnect();
  cancelAnimationFrame(playerGameScoreFrame);
  const charts = [...document.querySelectorAll('[data-game-score-points]')];
  if (!charts.length) return;
  const redraw = () => {
    for (const chart of charts) {
      if (!chart.isConnected) continue;
      const svg = chart.querySelector('svg');
      if (!svg || svg.clientWidth < 40 || svg.clientHeight < 50) continue;
      const signature = `${svg.clientWidth},${svg.clientHeight}`;
      if (chart.dataset.chartSize === signature) continue;
      chart.dataset.chartSize = signature;
      chart.innerHTML = playerGameScoreSvg(JSON.parse(chart.dataset.gameScorePoints), svg.clientWidth, svg.clientHeight);
    }
  };
  const schedule = () => { cancelAnimationFrame(playerGameScoreFrame); playerGameScoreFrame = requestAnimationFrame(redraw); };
  playerGameScoreResizeObserver = new ResizeObserver(schedule);
  charts.forEach(chart => playerGameScoreResizeObserver.observe(chart));
  schedule();
}

// New "Ratings & Profiles" page for inputs-model universes (payload key inputs_profile).
const PC4_SEG = ["--pc4-seg1", "--pc4-seg2", "--pc4-seg3", "--pc4-seg4", "--pc4-seg5"];
const PC4_TIER = { core_rotation: "Core rotation", rotation: "Rotation player", deep_rotation: "Deep rotation", fringe: "Fringe roster spot", development_priority: "Development player" };
const pc4Pct = value => `${Math.round(value * 100)}%`;
const pc4Pretty = key => String(key).replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
const pc4Evidence = row => row.evidence === "player" ? "Based on this player's stats" : "Estimate from similar players";
const pc4FtIn = inches => `${Math.floor(inches / 12)}'${Math.round(inches % 12)}"`;

function pc4Track(fill, prior, avg, band, tall) {
  const lo = band ? clampNumber(band[0], 0, 100) : 0, hi = band ? clampNumber(band[1], 0, 100) : 0;
  const bandHtml = band ? `<i class="pc4-band" style="left:${lo}%;width:${Math.max(0.5, hi - lo)}%"></i>` : "";
  const avgHtml = avg == null ? "" : `<i class="pc4-avg" style="left:${clampNumber(avg, 0, 100)}%"></i>`;
  // Round 6: every bar carries his dot, and nothing is drawn as "estimated".
  void prior;
  const dot = `<i class="pc4-rg-dot" style="left:${clampNumber(fill, 0, 100)}%;--dot:${typeof ratingInkColor === "function" ? ratingInkColor(clampNumber(fill, 0, 100)) : "#3f7fc1"}"></i>`;
  return `<div class="pc4-track has-dot${tall ? " tall" : ""}">${bandHtml}<i class="pc4-fill" style="width:${clampNumber(fill, 0, 100)}%"></i>${avgHtml}${dot}</div>`;
}

// Round 4: every rating as a range bar, like Four Factors. Each row's axis runs from the league's lowest to its
// highest (so every row's range is the same width), the whisker is that full range, the box the middle half, the
// tick the median; the small mark is the position average and the dot is this player (round 6: always solid; once hollow when estimated from
// similar players), coloured by his league percentile. The faint strip around the dot is his likely range.
function pc4RangeTrack(row, value = row.value, avg = row.pos_avg, band = row.interval) {
  const league = row.league;
  if (!Array.isArray(league) || league.length < 5 || !Number.isFinite(Number(value))) return null;
  let lo = Math.min(Number(league[0]), Number(value)), hi = Math.max(Number(league[4]), Number(value));
  if (!(hi > lo)) hi = lo + 1;
  const pad = (hi - lo) * .04; lo -= pad; hi += pad;
  const at = (x) => clampNumber((Number(x) - lo) / (hi - lo) * 100, 0, 100).toFixed(2);
  const [min, q1, median, q3, max] = league.map(Number);
  const pct = Number.isFinite(Number(row.pct)) ? Number(row.pct) : 50;
  const color = typeof ratingInkColor === "function" ? ratingInkColor(pct) : "#3f7fc1";
  const bandHtml = Array.isArray(band) && band.length === 2 && Number.isFinite(Number(band[0]))
    ? `<i class="pc4-rg-band" style="left:${at(Math.max(lo, band[0]))}%;width:${Math.max(0.6, at(Math.min(hi, band[1])) - at(Math.max(lo, band[0]))).toFixed(2)}%;background:${color}"></i>` : "";
  const avgHtml = avg == null || !Number.isFinite(Number(avg)) ? "" : `<i class="pc4-rg-avg" style="left:${at(avg)}%"></i>`;
  return `<div class="pc4-rg" role="img" aria-label="${escapeAttr(`${row.name}: league percentile ${Math.round(pct)}`)}"><i class="pc4-rg-whisker" style="left:${at(min)}%;width:${(at(max) - at(min)).toFixed(2)}%"></i><i class="pc4-rg-box" style="left:${at(q1)}%;width:${Math.max(0.6, at(q3) - at(q1)).toFixed(2)}%"></i><i class="pc4-rg-median" style="left:${at(median)}%"></i>${bandHtml}${avgHtml}<i class="pc4-rg-dot" style="left:${at(value)}%;--dot:${color}"></i></div>`;
}

function pc4Range(row) {
  if (!row.interval) return "";
  const [lo, hi] = row.interval;
  return ` | likely range ${row.kind === "propensity" ? `${pc4Pct(lo)}-${pc4Pct(hi)}` : `${Math.round(lo)}-${Math.round(hi)}`}`;
}

function pc4Tip(row, valueText) {
  const pct = row.pct != null ? ` | league percentile ${Math.round(row.pct)}` : "";
  return escapeAttr(`${row.name} · ${valueText}${pc4Range(row)}${pct}`);
}

function pc4GradeRow(row) {
  const value = Math.round(row.value);
  return `<div class="pc4-r" title="${pc4Tip(row, value)}"><span class="pc4-l">${escapeHtml(row.name)}</span>${pc4RangeTrack(row) || pc4Track(row.value, row.evidence === "prior", row.pos_avg, row.interval)}<strong${typeof ratingInkColor === "function" ? ` style="color:${ratingInkColor(Number(row.pct ?? 50))}"` : ""}>${value}</strong></div>`;
}

function pc4PassingRows(pairs) {
  const cell = row => `${pc4RangeTrack(row) || pc4Track(row.value, row.evidence === "prior", row.pos_avg, row.interval)}<strong title="${pc4Tip(row, Math.round(row.value))}"${typeof ratingInkColor === "function" ? ` style="color:${ratingInkColor(Number(row.pct ?? 50))}"` : ""}>${Math.round(row.value)}</strong>`;
  return `<div class="pc4-pass-head"><span></span><b>Read</b><span></span><b>Delivery</b><span></span></div>`
    + pairs.map(pair => `<div class="pc4-r pass" title="${escapeAttr(pair.name)}"><span class="pc4-l">${escapeHtml(pair.name)}</span>${cell(pair.read)}${cell(pair.delivery)}</div>`).join("");
}

function pc4MeasureText(row, coach) {
  const cm = row.value, inch = cm / 2.54;
  if (row.id === "P04") return `${Math.round(coach.weight_lbs || cm * 2.2046)} lb <small>${Math.round(cm)} kg</small>`;
  if (row.id === "P10") return `${Math.round(inch)} in <small>${Math.round(cm)} cm</small>`;
  return `${pc4FtIn(inch)} <small>${Math.round(cm)} cm</small>`;
}

function pc4MeasureRow(row, coach) {
  return `<div class="pc4-r measure" title="${pc4Tip(row, `${Number(row.value).toFixed(1)} ${row.unit || ""}`)}"><span class="pc4-l">${escapeHtml(row.name)}</span>${pc4RangeTrack(row) || pc4Track(row.pct, row.evidence === "prior", row.pos_avg_pct, row.interval_pct)}<strong>${pc4MeasureText(row, coach)}</strong></div>`;
}

function pc4PropensityRow(row) {
  const band = row.interval ? row.interval.map(x => x * 100) : null;
  return `<div class="pc4-r" title="${pc4Tip(row, pc4Pct(row.value))}"><span class="pc4-l">${escapeHtml(row.name)}</span>${pc4RangeTrack(row) || pc4Track(row.value * 100, row.evidence === "prior", row.pos_avg * 100, band)}<strong>${pc4Pct(row.value)}</strong></div>`;
}

function pc4DistributionRow(row) {
  const keys = (row.outcomes && row.outcomes.length ? row.outcomes : Object.keys(row.value)).filter(key => key in row.value);
  const segments = keys.map((key, index) => {
    const range = row.intervals && row.intervals[key] ? ` (range ${pc4Pct(row.intervals[key][0])}-${pc4Pct(row.intervals[key][1])})` : "";
    const avg = row.pos_avg && row.pos_avg[key] != null ? `, position average ${pc4Pct(row.pos_avg[key])}` : "";
    return `<i style="width:${row.value[key] * 100}%;background:var(${PC4_SEG[index % 5]})" title="${escapeAttr(`${pc4Pretty(key)} ${pc4Pct(row.value[key])}${range}${avg}`)}"></i>`;
  }).join("");
  const legend = keys.map((key, index) => `<span><em style="background:var(${PC4_SEG[index % 5]})"></em>${escapeHtml(pc4Pretty(key))} <b>${pc4Pct(row.value[key])}</b></span>`).join("");
  const prior = row.evidence === "prior";
  void prior;
  return `<div class="pc4-dist" title="${escapeAttr(row.name)}"><div class="pc4-t">${escapeHtml(row.name)}</div><div class="pc4-stackbar">${segments}</div><div class="pc4-dleg">${legend}</div></div>`;
}

function pc4Entry(row, coach) {
  if (row.kind === "measure") return pc4MeasureRow(row, coach);
  if (row.kind === "propensity") return pc4PropensityRow(row);
  if (row.kind === "distribution") return pc4DistributionRow(row);
  return pc4GradeRow(row);
}

function pc4Group(group, coach) {
  const count = group.pairs ? "9 types, read and delivery" : group.entries.length;
  const rows = group.pairs ? pc4PassingRows(group.pairs) : group.entries.map(row => pc4Entry(row, coach)).join("");
  void count; // Round 6: no counts or captions ("how often", "each bar adds to 100%") beside group headers.
  return `<div class="pc4-group"><h4>${escapeHtml(group.name)}</h4>${rows}</div>`;
}

function pc4LayerHeader(index, layer) {
  // Round 5: the layer's explanation is hover info (an "i" mark), not a line of text under the header.
  // Round 6: ratings read as definite: no numbering, no "N of M from player data" count (the engine still knows
  // which values are estimates; the card doesn't show it).
  void index;
  return `<header><h2>${escapeHtml(layer.title)}<i class="pc4-info" tabindex="0" title="${escapeAttr(layer.subtitle || "")}" aria-label="${escapeAttr(layer.subtitle || "")}">i</i></h2></header>`;
}

function pc4CoachLayer(profile) {
  const coach = profile.coach || {};
  const minutes = Number(coach.minutes_projection);
  const tags = [coach.primary_off_role || "None", coach.secondary_off_role].filter(Boolean).map(role => `<span class="pc4-tag">${escapeHtml(role)}</span>`).join("");
  const defRole = coach.primary_def_role === "Hidden" ? "Not yet revealed" : coach.primary_def_role || "None";
  const minutesRow = coach.availability_note && !(minutes > 0)
    ? `<strong>${escapeHtml(coach.availability_note)}</strong>`
    : Number.isFinite(minutes)
    ? `<div class="pc4-minbar"><div class="pc4-track tall"><i class="pc4-fill" style="width:${clampNumber(minutes / 40 * 100, 0, 100)}%"></i></div><strong>${minutes.toFixed(1)} per game</strong></div>`
    : "<strong>—</strong>";
  return `<section class="pc4-layer pc4-coach"><header><h2>Coach Usage &amp; Deployment<i class="pc4-info" tabindex="0" title="Decided by the coach, not player talent. Changes with team, lineup and game. You set rough minutes for your own team; the coach adjusts game by game (foul trouble, fatigue, hot hands, blowouts, matchups)." aria-label="Decided by the coach, not player talent. Changes with team, lineup and game.">i</i></h2></header>
    <div class="pc4-body">
      <div class="pc4-kv"><span>Position</span><strong>${escapeHtml(coach.position || "—")}</strong></div>
      <div class="pc4-kv"><span>Offensive role</span><strong>${tags}</strong></div>
      <div class="pc4-kv"><span>Defensive role</span><strong><span class="pc4-tag">${escapeHtml(defRole)}</span></strong></div>
      <div class="pc4-kv"><span>Projected minutes</span>${minutesRow}</div>
      <div class="pc4-kv"><span>Usage share</span><strong class="pc4-ph">Set by the coach during games</strong></div>
      <div class="pc4-kv"><span>Rotation spot</span><strong>${escapeHtml(PC4_TIER[coach.rotation_priority] || coach.rotation_priority || "—")}</strong></div>
    </div></section>`;
}

function inputsProfilePage(profile) {
  const coach = profile.coach || {};
  const [technique, physical, tendencies] = profile.layers;
  // Round 8: whole groups stay in one column; the passing pairs get their own full-width band so their read and
  // delivery bars are as long as every other bar.
  const left = technique.groups.filter(group => group.column === 0 && !group.pairs).map(group => pc4Group(group, coach)).join("");
  const right = technique.groups.filter(group => group.column === 1 && !group.pairs).map(group => pc4Group(group, coach)).join("");
  const passing = technique.groups.filter(group => group.pairs).map(group => {
    const per = Math.ceil(group.pairs.length / 3);
    const chunks = [0, 1, 2].map(index => group.pairs.slice(index * per, index * per + per)).filter(chunk => chunk.length);
    return `<div class="pc4-group is-pairs"><h4>${escapeHtml(group.name)}</h4><div class="pc4-pass-cols">${chunks.map(chunk => `<div>${pc4PassingRows(chunk)}</div>`).join("")}</div></div>`;
  }).join("");
  return `<div class="pc4" data-inputs-profile>
    <div class="pc4-legend pc4-legend-range">
      <span><i class="pc4-key whisker"></i>League range</span>
      <span><i class="pc4-key box"></i>Middle half</span>
      <span><i class="pc4-key median"></i>Median</span>
      <span><i class="pc4-key avg"></i>${escapeHtml(profile.position || "Position")} average</span>
      <span><i class="pc4-key dot"></i>Him</span>
    </div>
    <div class="pc4-layers">
      <section class="pc4-layer">${pc4LayerHeader(1, technique)}<div class="pc4-body"><div class="pc4-cols"><div>${left}</div><div>${right}</div></div>${passing ? `<div class="pc4-pass-band">${passing}</div>` : ""}</div></section>
      <div class="pc4-stack"><section class="pc4-layer">${pc4LayerHeader(2, physical)}<div class="pc4-body">${physical.groups.map(group => pc4Group({ ...group, note: "" }, coach).replace(/<h4>.*?<\/h4>/, "")).join("")}</div></section>${pc4CoachLayer(profile)}</div>
      <section class="pc4-layer">${pc4LayerHeader(3, tendencies)}<div class="pc4-body">${tendencies.groups.map(group => pc4Group(group, coach)).join("")}</div></section>
    </div></div>`;
}

function approvedPlayerCardBody(detail, options = {}) {
  // Contract talks (real mode) takes the extension tab's place as a player's first tab (contract-talks.js).
  const talksReal = Boolean(globalThis.ContractTalks?.realFor?.(detail, options));
  const extension = talksReal ? null : options.extension || null;
  const signing = options.signing || null;
  const pageOffset = extension || signing || talksReal ? 1 : 0;
  const ratings = detail.ratings || options.ratings || {};
  const season = detail.season || {};
  const offenseAxes = [["Shooting", ratings.shooting], ["Spacing", ratings.spacing], ["Creation", ratings.creation], ["Passing", ratings.passing], ["Rim pressure", ratings.rim_pressure], ["Portability", ratings.portability]].filter(([, value]) => detail.is_prospect || value != null);
  const defenseAxes = [["Defense", ratings.defense], ["Effort", ratings.def_effort], ["Navigation", ratings.screen_nav], ["Rim protect", ratings.rim_deterrence], ["Rebound", ratings.rebounding], ["Athleticism", ratings.athleticism]].filter(([, value]) => detail.is_prospect || value != null);
  const radar = (title, axes, tone) => {
    if (detail.is_prospect && axes.some(([,value]) => value == null)) return `<div class="player-rating-radar prospect-radar-placeholder" role="img" aria-label="${escapeAttr(title)} locked until its ratings are scouted">${prospectLockIcon()}<span>Profile locked</span><small>Scout all profile ratings to unlock</small></div>`;
    return axes.length >= 3 ? fantasyPlayerRadar(title, axes, `${tone} player-rating-radar`, false) : `<div class="player-page-empty">${escapeHtml(title)} profile unavailable.</div>`;
  };
  // On a page (not the small floating card) a contracted player's first tab is his career (player-career.js; user,
  // 2026-11-27) and the heat maps are a tab of their own. Prospects keep their college page.
  const careerFirst = !detail.is_prospect && Boolean(globalThis.CardPages?.enabled?.()) && Boolean(globalThis.PlayerCareer);
  // A prospect's page splits the same way: with the maps under the college tables they were drawn over each other.
  const prospectCourt = Boolean(detail.is_prospect) && Boolean(globalThis.CardPages?.enabled?.());
  const careerShift = careerFirst || prospectCourt ? 1 : 0;
  const court = `<section class="approved-card-panel approved-player-spatial player-overview-court">${spatialHeatmapMarkup(detail.spatial_profile, { compact: true })}</section>`;
  return `<div class="approved-player-card approved-player-pages${detail.is_prospect ? " approved-prospect-pages" : ""}" data-player-pages>
    <div class="player-page-bar"><span data-player-page-title>${extension ? "Contract Extension" : signing ? freeAgencySigningTitle(signing.player, signing.room) : detail.is_prospect ? "College Season & Games" : "Season, Games & Contract"}</span><div class="player-page-nav"><button type="button" class="ui-command" data-player-page-step="-1" aria-label="Previous player card page" title="Previous page">‹</button><button type="button" class="ui-command" data-player-page-step="1" aria-label="Next player card page" title="Next page">›</button><span data-player-page-count aria-live="polite" aria-atomic="true">1/${(extension || talksReal ? 1 : 0) + 2 + (detail.is_prospect ? 0 : 1) + careerShift}</span></div></div>
    <section class="approved-player-identity player-page-identity"><div class="approved-player-profile-head"><span class="profile-headshot-wrap">${playerHeadshotMarkup(detail, "approved-profile-headshot")}${detail.team?.abbrev && typeof teamLogoSrc === "function" && teamLogoSrc(detail.team.abbrev) ? `<img class="profile-team-badge" src="${escapeAttr(teamLogoSrc(detail.team.abbrev))}" alt="${escapeAttr(detail.team.name || detail.team.abbrev)}" title="${escapeAttr(detail.team.name || detail.team.abbrev)}" />` : ""}</span><div class="approved-profile-name"><h3>${escapeHtml(detail.name || options.name || "Player")}</h3><p>${escapeHtml([detail.position, detail.age != null ? `${detail.age} years` : "", detail.height].filter(Boolean).join(" · "))}${globalThis.ContractTalks?.promiseMark?.(detail.player_id ?? detail.id) || ""}</p><p class="player-draft-details">${escapeHtml(detail.is_prospect ? [detail.college_profile ? detail.source_team : (detail.scouting_profile?.where || detail.source_team), detail.college_profile?.coach ? `Coach ${detail.college_profile.coach}` : "", `${detail.draft_year} draft class`].filter(Boolean).join(" · ") : detail.draft_position ? `${detail.draft_year || 'Draft'} · Pick #${detail.draft_position}` : detail.draft_status==='undrafted' ? `Undrafted${detail.draft_year?` · ${detail.draft_year}`:''}` : detail.draft_year ? `Draft year ${detail.draft_year}` : 'Draft details unavailable')}</p></div>${playerSummaryRatings(detail)}</div>${typeof playerHeaderFacts === "function" ? playerHeaderFacts(detail) : playerCardEvidence(detail)}${options.actions || ""}</section>
    ${extension ? extensionNegotiationPage(extension.room, extension.selectedPlayerId, extension.response, detail, extension.draft) : ""}
    ${talksReal ? `<section class="player-card-page player-card-page--talks" data-player-page="0" data-page-title="Contract talks" aria-label="Contract talks">${globalThis.ContractTalks.pageMarkup(detail, {real: true, signing: options.signing})}</section>` : ""}
    ${signing && !talksReal ? freeAgencySigningPage(signing.room, signing.player) : ""}
    ${careerFirst ? `<section class="player-card-page player-card-page--overview player-card-page--career" data-player-page="${pageOffset}" data-page-title="Career, Contract & Outlook" aria-label="Career statistics, contract and outlook"${signing ? " hidden" : ""}>
      ${globalThis.PlayerCareer.page(detail)}
    </section>
    <section class="player-card-page player-card-page--overview player-card-page--hotspots" data-player-page="${pageOffset + 1}" data-page-title="Hotspots" aria-label="Shooting and defense by zone" hidden>
      <section class="approved-card-panel approved-player-spatial player-overview-court">${spatialHeatmapMarkup(detail.spatial_profile, { compact: true })}</section>
    </section>` : `<section class="player-card-page player-card-page--overview" data-player-page="${pageOffset}" data-page-title="${detail.is_prospect ? "College Season & Games" : "Season, Games & Contract"}" aria-label="Season statistics, recent games, game score and contract">
      ${detail.scouting_profile && !detail.college_profile ? scoutingProfileStrip(detail.scouting_profile) : playerSeasonStrip(season, detail.career_seasons || [])}
      ${detail.college_profile ? collegeProfileStrip(detail.college_profile, detail.scouting_profile) : ""}
      ${/* Round 10: the heat maps are this page's main display (recent games, the game-score chart and the payroll
          share left the page; the contract is in the header). */ ""}
      ${prospectCourt ? "" : court}
    </section>${prospectCourt ? `<section class="player-card-page player-card-page--overview player-card-page--hotspots" data-player-page="${pageOffset + 1}" data-page-title="Hotspots" aria-label="Shooting and defense by zone" hidden>
      ${court}
    </section>` : ""}`}
    <section class="player-card-page player-card-page--details${detail.inputs_profile ? " player-card-page--layers" : ""}" data-player-page="${pageOffset + 1 + careerShift}" data-page-title="Ratings & Profiles" aria-label="Complete ratings and radar profiles" hidden>
      ${detail.inputs_profile ? inputsProfilePage(detail.inputs_profile) : `<div class="approved-player-identity-ratings" aria-label="Complete ratings">${playerCardGroupedRatings(ratings, detail, {
        Offense: radar("Offensive shape", offenseAxes, "offense"),
        Defense: radar("Defense / physical", defenseAxes, "defense")
      })}</div>`}
    </section>
    ${detail.is_prospect ? "" : `<section class="player-card-page player-card-page--health" data-player-page="${pageOffset + 2 + careerShift}" data-page-title="Health & Injury Outlook" aria-label="Injury body map and outlook" hidden>${injuryBodyMapPanel(detail)}</section>`}
    ${globalThis.ContractTalks?.demoEnabled?.() && !detail.is_prospect && !extension && !signing ? `<section class="player-card-page player-card-page--talks" data-player-page="${pageOffset + 3 + careerShift}" data-page-title="Contract talks" aria-label="Contract talks" hidden>${globalThis.ContractTalks.pageMarkup(detail)}</section>` : ""}
  </div>`;
}

// Round 13: a click anywhere on a player's row in a board table opens his card (not only on his name).
if (typeof document !== "undefined" && !globalThis.__rowCardClickWired) {
  globalThis.__rowCardClickWired = true;
  document.addEventListener("click", event => {
    const row = event.target.closest?.(".card-board-body tbody tr");
    if (!row || event.target.closest("button, a, input, select, textarea, summary, details, label, [role='button']")) return;
    row.querySelector("[data-fa-player-card], [data-dashboard-player-card]")?.click();
  });
}

function wirePlayerCardPages(card, entry) {
  const root = card.querySelector('[data-player-pages]');
  if (!root) return;
  const pages = [...root.querySelectorAll('[data-player-page]')];
  if (!pages.length) return;
  if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(root);
  const showPage = index => {
    entry.page = ((index % pages.length) + pages.length) % pages.length;
    pages.forEach((page, pageIndex) => { page.hidden = pageIndex !== entry.page; });
    root.dataset.page = String(entry.page);
    root.querySelector('[data-player-page-title]').textContent = pages[entry.page].dataset.pageTitle;
    root.querySelector('[data-player-page-count]').textContent = `${entry.page + 1}/${pages.length}`;
  };
  card._showPlayerCardPage = showPage;
  globalThis.ContractTalks?.attach?.(root);
  card._playerCardPageRoot = root;
  // Round 13: the view pills, keys and captions above and below each heat map are exactly as wide as the court drawn
  // (the court keeps its shape inside a wider box), so nothing overhangs the maps.
  const fitCourts = () => root.querySelectorAll('.player-overview-court .spatial-heatmap').forEach(map => {
    const court = [...map.querySelectorAll('svg.spatial-court')].find(svg => svg.clientHeight > 0);
    const box = court?.viewBox?.baseVal;
    if (!court || !box?.height) return;
    map.style.setProperty('--court-draw-w', `${Math.round(Math.min(court.clientWidth, court.clientHeight * box.width / box.height))}px`);
    // Round 14: then line each pill, key and caption up with its own court's centre (the court columns and the pill
    // columns are separate grids, so they drifted a few pixels apart: left on offense, right on defense).
    const courts = [...map.querySelectorAll('svg.spatial-court')].filter(svg => svg.clientHeight > 0);
    const rows = ['.spatial-court-tab-group', '.spatial-legend', '.spatial-court-caption'].map(selector => [...map.querySelectorAll(selector)]);
    const scale = map.getBoundingClientRect().width / Math.max(1, map.offsetWidth) || 1;
    courts.forEach((svg, index) => {
      const target = svg.getBoundingClientRect();
      const centre = target.left + target.width / 2;
      rows.forEach(list => {
        const node = list[index];
        if (!node) return;
        node.style.transform = '';
        const own = node.getBoundingClientRect();
        const shift = (centre - (own.left + own.width / 2)) / scale;
        if (Math.abs(shift) >= 0.5) node.style.transform = `translateX(${shift.toFixed(1)}px)`;
      });
    });
  });
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => fitCourts());
    root.querySelectorAll('.player-overview-court').forEach(node => observer.observe(node));
  }
  if (typeof setTimeout === 'function') setTimeout(fitCourts, 0);
  showPage(Number.isInteger(entry.page) ? entry.page : 0);
  const updateSeason = (strip, selected) => {
    const career = JSON.parse(strip.dataset.playerCareerOptions || '[]');
    const season = career.find(row=>row.season===selected);
    if (season) strip.outerHTML=playerSeasonStrip(season,career);
  };
  const strip=root.querySelector('[data-player-career-options]');
  if (strip && entry.careerSeason) updateSeason(strip,entry.careerSeason);
  root.addEventListener('click',event=>{
    const choice=event.target.closest('[data-player-career-season]');
    if (!choice) return;
    event.preventDefault();
    entry.careerSeason=choice.dataset.playerCareerSeason;
    updateSeason(choice.closest('[data-player-career-options]'),entry.careerSeason);
    root.querySelector('.player-career-picker summary')?.focus();
  });
  root.addEventListener('keydown',event=>{
    if (event.key==='Escape') {
      const picker=root.querySelector('.player-career-picker[open]');
      if (picker) { picker.open=false; picker.querySelector('summary').focus(); event.preventDefault(); }
    }
  });
  if (!card._playerCardPageClickHandler) {
    card._playerCardPageClickHandler = event => {
      const button = event.target.closest('[data-player-page-step]');
      const activeRoot = card._playerCardPageRoot;
      if (!button || !activeRoot?.contains(button)) return;
      event.preventDefault();
      card._showPlayerCardPage?.(entry.page + Number(button.dataset.playerPageStep));
      // Keep the same card DOM, size, scroll position, and selection when paging.
      wirePlayerGameScoreCharts();
    };
    card.addEventListener('click', card._playerCardPageClickHandler);
  }
}

document.addEventListener('click',event=>{
  document.querySelectorAll('.player-career-picker[open]').forEach(picker=>{
    if (!picker.contains(event.target)) picker.open=false;
  });
});

function clipboardPlayerCardWindows(cardId = null) {
  const saveId = String(state.currentSave || "");
  return (state.clipboardPlayerCards || []).filter(entry => entry.saveId === saveId && (!cardId || entry.id === cardId)).map(entry => {
    if (entry.kind === "signing") entry.body = signingCardBody(entry.context);
    const card = document.createElement("div");
    card.className = `clipboard-player-card${entry.kind === "fantasy" ? " clipboard-player-card--fantasy" : entry.kind === "extension" ? " clipboard-player-card--extension" : entry.kind === "signing" ? " clipboard-player-card--extension clipboard-player-card--signing" : entry.kind === "coach" ? " clipboard-player-card--coach" : ""}`;
    if(entry.kind==="extension") card.dataset.extensionEntryId=entry.id;
    card.innerHTML = entry.body;
    wirePlayerCardPages(card, entry);
    if (entry.context?.tradeReturn) {
      card.addEventListener("click", event => {
        if (event.target.closest('[data-player-return-trade]')) returnToPlayerTradeContext(entry.context.tradeReturn);
      });
    }
    if (entry.kind === "extension") {
      const redraw=()=>{ entry.body=extensionNegotiationBody(entry.context.room,entry.context.selectedPlayerId,entry.context.response,entry.context.detail); card.innerHTML=entry.body; card.classList.remove("has-extension-result"); wirePlayerCardPages(card,entry); wireExtensionNegotiationModal(card,entry.context,redraw,close); if(entry.context.outcome) mountPlayerExtensionOutcome(card,entry.context,close); };
      const close=async()=>{ const applied=Boolean(entry.context?.extensionApplied); if(applied) entry.context.extensionApplied=false; card.closest('.card-board-window')?.querySelector('[data-board-close]')?.click(); state.clipboardPlayerCards=state.clipboardPlayerCards.filter(item=>item.id!==entry.id); if(applied){ showToast(`${entry.context.outcome?.message||"Player signed an extension."}`); await refreshHome(); } };
      wireExtensionNegotiationModal(card,entry.context,redraw,close);
      if(entry.context?.outcome) mountPlayerExtensionOutcome(card,entry.context,close);
    } else if (entry.kind === "signing") {
      wireFreeAgencyRoom(card);
    } else if (entry.kind === "freeAgent") {
      card.addEventListener("click", event => {
        const button = event.target.closest("[data-fa-card-negotiate]");
        if (button) openFreeAgentNegotiation(button.dataset.faCardNegotiate || "");
      });
    } else if (entry.kind === "fantasy") {
      card.addEventListener("click", async event => {
        const select = event.target.closest("[data-fantasy-card-select]");
        if (select) {
          state.selectedFantasyPlayer = select.dataset.fantasyCardSelect || "";
          rememberFantasyBoardScroll();
          renderDashboard();
          showToast("Player selected for the draft.");
          return;
        }
        const watch = event.target.closest("[data-fantasy-card-watch]");
        if (watch) {
          const playerId = watch.dataset.fantasyCardWatch || "";
          await fantasyDraftToggleWatchlist(playerId);
          await fantasyPlayerCard(playerId);
        }
      });
    }
    const isFantasyCard = entry.kind === "fantasy";
    const isExtensionCard = entry.kind === "extension" || entry.kind === "signing";
    const sizeRevision = Number(entry.sizeRevision) || 0;
    return {
      id:entry.id,
      title:entry.title,
      card,
      // Round 7 ("make it wholesale larger", no scrolling): player cards are 2100 x 1270 (round 8: larger again, ratings on one line) and shown at 65%, not 70%.
      width:isExtensionCard ? (sizeRevision >= 8 && entry.width ? entry.width : 1530) : sizeRevision >= 6 && entry.width ? entry.width : isFantasyCard ? 1120 : entry.kind === "coach" ? 900 : 2100,
      height:sizeRevision >= 6 && entry.height ? entry.height : isFantasyCard ? 700 : entry.kind === "coach" ? 252 : 1270,
      initialScale:isExtensionCard ? .626166 : isFantasyCard || entry.kind === "coach" ? 1 : .65,
      minScale:isExtensionCard ? .5 : undefined,
      sizeRevision:isExtensionCard ? 9 : 6,
      galleryVisible:false,
      iconKind:entry.kind,
    };
  });
}

async function focusOpenExtensionCard(playerId) {
  const entry = state.clipboardPlayerCards.find(item => item.saveId === String(state.currentSave || "") && item.key === `extension:${playerId}` && (window.CardBoard?.isOpen(item.id) ?? item.windowOpen));
  if (!entry) return false;
  closeAllModals();
  if (state.view !== "dashboard") {
    state.view = "dashboard";
    state.dashboardTeam = userTeam();
    state.dashboardTab = "overview";
    await ensureViewData(true);
    render();
  }
  return Boolean(window.CardBoard?.open(entry.id));
}

async function openPlayerCardOnClipboard({key, title, body, kind = "player", context = null}) {
  const playerId = /^(?:dashboard|free-agent|extension):(.+)$/.exec(key)?.[1];
  if (playerId && await focusOpenExtensionCard(playerId)) return;
  closeAllModals();
  const saveId = String(state.currentSave || "");
  if (!saveId) return;
  let entry = state.clipboardPlayerCards.find(item => item.saveId === saveId && item.key === key);
  if (!entry && kind === "extension") entry = state.clipboardPlayerCards.find(item => item.saveId === saveId && item.key === `dashboard:${context?.selectedPlayerId}`);
  if (!entry) {
    state.clipboardPlayerCardSequence += 1;
    entry = {id:`player-card-${state.clipboardPlayerCardSequence}`, saveId, key, title, body, kind, width:kind === "coach" ? 900 : kind === "fantasy" ? 1120 : kind === "extension" || kind === "signing" ? 1530 : 2100, height:kind === "coach" ? 252 : kind === "fantasy" ? 700 : kind === "extension" || kind === "signing" ? 900 : 1270, sizeRevision:kind === "extension" || kind === "signing" ? 9 : 6};
    state.clipboardPlayerCards.push(entry);
  } else {
    const extensionSizeUpdate = kind === "extension" && (Number(entry.sizeRevision) || 0) < 9
      ? {sizeRevision:9}
      : {};
    Object.assign(entry, {key, title, body, kind, ...extensionSizeUpdate});
  }
  entry.context=context;
  if(kind==="extension" || kind==="signing") entry.page=0;

  if (state.view !== "dashboard") {
    state.view = "dashboard";
    state.dashboardTeam = userTeam();
    state.dashboardTab = "overview";
    await ensureViewData(true);
    render();
  }
  let descriptor = clipboardPlayerCardWindows(entry.id)[0];
  let opened = descriptor && window.CardBoard?.addCard(descriptor);
  if (!opened) {
    render();
    descriptor = clipboardPlayerCardWindows(entry.id)[0];
    opened = descriptor && window.CardBoard?.addCard(descriptor);
  }
  if (!opened) showToast("Player cards are available on the season card workspace.", true);
  wirePlayerGameScoreCharts();
}

async function dashboardPlayerCard(playerId) {
  if (await focusOpenExtensionCard(playerId)) return;
  const tradeReturn = ["tradeRoom", "tradeOffers"].includes(state.modal?.kind) ? {...state.modal, activeTab:state.tradeTab} : null;
  const player = rosterRows(state.data.dashboard || {}).find((row) => String(row.id) === String(playerId));
  const detail = await loadPlayerCardDetail(playerId);
  if (!detail) return;
  // A free agent you can sign is negotiated with wherever you open him.
  if (!tradeReturn && state.data.freeagency && freeAgencyCandidate(playerId) && signingsOpen()) return openFreeAgentNegotiation(playerId);
  const returnLabel = tradeReturn?.kind === "tradeOffers" ? "Back to Offers" : tradeReturn?.activeTab === "finder" ? "Back to Trade Finder" : "Back to Trade Builder";
  await openPlayerCardOnClipboard({
    key:`dashboard:${playerId}`,
    title:`${detail.name || player?.name || "Player"} · Player Card`,
    body:approvedPlayerCardBody(detail, {name:player?.name, ratings:player?.display_ratings || player?.ratings,
      actions:tradeReturn ? `<button type="button" class="ui-command player-page-return" data-player-return-trade>${returnLabel}</button>` : ""}),
    context:tradeReturn ? {tradeReturn} : null,
  });
}

async function freeAgentPlayerCard(playerId) {
  if (await focusOpenExtensionCard(playerId)) return;
  const player = freeAgencyCandidate(playerId);
  // Round 13: offseason tables use this button for the user's own players too; they get their regular card.
  if (!player) return dashboardPlayerCard(playerId);
  if (signingsOpen()) return openFreeAgentNegotiation(playerId);
  const detail = await loadPlayerCardDetail(playerId);
  if (!detail) return;
  await openPlayerCardOnClipboard({
    key:`free-agent:${playerId}`,
    title:`${player.name || "Free Agent"} · Player Card`,
    kind:"freeAgent",
    body:approvedPlayerCardBody({ ...detail, ratings: player.ratings || detail.ratings, name: player.name }),
  });
}

function openFreeAgentComparison() {
  const players = state.freeAgentCompareIds.map(freeAgencyCandidate).filter(Boolean).slice(0, 3);
  if (players.length < 2) {
    showToast("Select at least two free agents to compare.", true);
    return;
  }
  const ratingFields = [
    ["OVR", "overall"], ["Shooting", "shooting"], ["Spacing", "spacing"], ["Creation", "creation"],
    ["Passing", "passing"], ["Defense", "defense"], ["Rebounding", "rebounding"],
    ["Rim protection", "rim_deterrence"], ["Athleticism", "athleticism"], ["Basketball IQ", "iq"],
  ];
  state.modal = {
    kind: "freeAgentComparison",
    title: "Compare Free Agents",
    subtitle: `${players.length} players · previous-season production and live market context`,
    body: `<div class="free-agent-comparison" style="--comparison-count:${players.length}">${players.map((player) => `<article class="free-agent-comparison-column">
      <header><button type="button" data-fa-comparison-card="${escapeAttr(player.id)}">${escapeHtml(player.name)}</button><span>${escapeHtml(player.position || "—")} · age ${escapeHtml(player.age ?? "—")} · ${escapeHtml(player.height || "—")}</span></header>
      <div class="free-agent-comparison-overview">${playerSummaryRatings(player)}<b>${money(player.ask_millions)} ask</b></div>
      <div class="free-agent-comparison-market"><span>${escapeHtml(player.offer_count || 0)} active offer${Number(player.offer_count || 0) === 1 ? "" : "s"}</span>${freeAgentOfferSummary(player)}</div>
      <div class="free-agent-comparison-stats"><span><small>GP</small><b>${escapeHtml(player.games || 0)}</b></span><span><small>MPG</small><b>${draftMetric(player.previous_mpg)}</b></span><span><small>PTS</small><b>${draftMetric(player.ppg)}</b></span><span><small>REB</small><b>${draftMetric(player.rpg)}</b></span><span><small>AST</small><b>${draftMetric(player.apg)}</b></span><span><small>STL</small><b>${draftMetric(player.spg)}</b></span><span><small>BLK</small><b>${draftMetric(player.bpg)}</b></span><span><small>TO</small><b>${draftMetric(player.topg)}</b></span></div>
      <div class="free-agent-comparison-ratings">${ratingFields.map(([label, key]) => `<div><span>${escapeHtml(label)}</span><i><b style="width:${clampNumber(Number(player.ratings?.[key] || 0), 0, 99)}%"></b></i><strong>${draftMetric(player.ratings?.[key])}</strong></div>`).join("")}</div>
      ${signingsOpen() ? `<button type="button" class="free-agency-negotiate-button" data-fa-comparison-negotiate="${escapeAttr(player.id)}">Negotiate</button>` : ""}
    </article>`).join("")}</div>`,
  };
  renderModal();
}

async function submitFreeAgentOffer(playerId = state.selectedFreeAgent) {
  const room = state.data.freeagency || {};
  const player = freeAgencyCandidate(playerId);
  if (!player) {
    showToast("Choose a player first.", true);
    return;
  }
  const preview = freeAgencyOfferPreview(player, room, freeAgencyOfferDraft(player, room));
  if (!preview.canSubmit) {
    showToast(preview.verdict.detail, true);
    return;
  }
  const { exclusive } = freeAgencyRoomState(room);
  const draft = freeAgencyOfferDraft(player, room);
  const quote = preview.quote;
  const byYear = quote?.schedule?.length ? quote.schedule.map((row) => money(row.salary_millions)).join(", ") : `${money(preview.aav)} a season`;
  const optionWords = preview.years >= 2 && (draft.option || "none") !== "none" ? `, ${CONTRACT_OPTION_LABELS[draft.option].toLowerCase()} on the last season` : "";
  const terms = `${byYear} over ${preview.years} season${preview.years === 1 ? "" : "s"} (${money(preview.total)} total, ${preview.guaranteed ? "guaranteed" : "non-guaranteed"}${optionWords})`;
  const paid = quote?.ok ? `\n\nPaid with ${quote.label}.${quote.locks ? ` ${quote.locks}` : ""}` : "";
  const question = preview.offerSheet
    ? `Sign ${player.name} to an offer sheet: ${terms}?${paid}\n\n${player.restricted?.team_abbrev || "His team"} can match it by the end of the next day. If it does, he stays there; if not, he joins you. This cannot be undone.`
    : preview.accepts
    ? `${exclusive ? "Re-sign" : "Sign"} ${player.name}: ${terms}?${paid}\n\nThis cannot be undone.`
    : `Offer ${player.name} ${terms}?${paid}\n\n${preview.verdict.detail}`;
  if (!await askConfirm(question)) return;
  const result = await action("submit_free_agent_offer", { ...savePayload(), player_id: player.id, team: userTeam(), years: preview.years, guaranteed: preview.guaranteed, aav_millions: preview.aav, route: draft.route || "", raise_pct: freeAgencyRaisePct(player, draft), salary_path: draft.path || "rising", option: draft.option || "none", backload: Boolean(draft.backload), auto_apply: true, seed: 7 });
  state.freeAgentQuotes = {};
  if ((result.offer_sheet && result.status === "offer_sheet_signed") || result.apply_result?.status === "applied") closeSigningCards(player.id);
  if (result.offer_sheet) {
    // FA-REAL slice 3: an offer sheet is signed when he agrees; his team then has a day to match.
    if (result.status === "offer_sheet_signed") showToast(`${player.name} signed your offer sheet: ${terms}. ${player.restricted?.team_abbrev || "His team"} has until the end of ${result.sheet?.match_deadline || "tomorrow"} to match.`);
    else showToast(result.reason || result.offer_sheet.player_reason || "He did not sign the sheet.", true);
    const nextRoom = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
    await refreshDashboardAfterPhaseMutation("freeagency", nextRoom);
    return;
  }
  const decision = result.negotiation?.decision || {};
  const signed = result.apply_result?.status === "applied";
  state.freeAgentOfferResults ||= {};
  state.freeAgentOfferResults[`${state.currentSave || ""}:${player.id}`] = {
    date: state.home?.save?.current_date, aav_millions: preview.aav, years: preview.years, guaranteed: preview.guaranteed,
    accepted: signed, decision: result.status === "blocked" ? "blocked" : decision.decision, needed_millions: decision.ask_threshold_millions,
  };
  if (result.status === "blocked") {
    showToast(result.cap_check?.message || result.reason || "Offer blocked.", true);
    refreshFreeAgencyPanels({ builder: true });
    return;
  }
  if (signed) showToast(`${player.name} ${exclusive ? "re-signed" : "signed"}: ${terms}.`);
  else if (decision.accepted) showToast(`${player.name} agreed, but the contract was not recorded: ${result.apply_result?.notes || result.apply_result?.status || "unknown reason"}.`, true);
  else showToast(`${player.name} turned it down${decision.decision === "retirement_risk" ? ": he plans to retire before it ends" : decision.ask_threshold_millions ? `: he needs ${money(decision.ask_threshold_millions)}` : ""}.`, true);
  const nextRoom = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
  await refreshDashboardAfterPhaseMutation("freeagency", nextRoom);
}

async function advanceReSigning(mode) {
  const result = await action("advance_re_signing", { ...savePayload(), team: userTeam(), mode, seed: 7 });
  const defaults = (result.defaults || []).join(" ");
  showToast(result.status === "open_market" ? `Free agency is open: talk to anyone.${defaults ? ` ${defaults}` : ""}`
    : result.status === "draft" ? "Draft night." : (result.reason || result.status), result.status === "blocked");
  await refreshDashboardAfterPhaseMutation("freeagency", result.room);
}

async function advanceFreeAgency(mode) {
  const result = await action("advance_free_agency", { ...savePayload(), team: userTeam(), mode, seed: 7 });
  if (result.status === "decision_needed") {
    // FA-REAL slice 3: a rival's offer sheet for one of your players: Match or Pass before the day ends.
    showToast(result.reason || "Match or pass on the offer sheet first.", true);
    await refreshDashboardAfterPhaseMutation("freeagency", result.room);
    window.CardBoard?.open("phase-free_agency-checklist");
    return;
  }
  const done = result.room?.state?.status === "completed";
  showToast(done ? "The first wave is over: signing day recap." : `Market day ${result.room?.state?.day || ""}: ${Number(result.result?.accepted_count || 0)} signing(s).`);
  await refreshDashboardAfterPhaseMutation("freeagency", result.room);
  if (done) window.CardBoard?.open("phase-free_agency-checklist");
}

async function freeAgencyAdvanceStage() {
  const result = await action("advance_save", { ...savePayload(), next_event: true, seed: 7 });
  state.home = result.home;
  clearViewCaches();
  applyPhaseRouting();
  if (state.view === "freeagents" || state.view === "freeagency") state.view = "dashboard";
  await ensureViewData(true);
  render();
  showToast(`Advanced to ${formatDashboardShortDate(state.home?.save?.current_date) || "the next phase"}`);
}

function expandedStaffMarkup(report, slots, market) {
  const portraits = coachPortraitAssignments(market);
  // Use the dashboard's raw slots, not the room's separate derived grades.
  const currentSlots = report.dashboard_staff_slots || slots.map(({grade, ...slot}) => slot);
  const dash = {...(state.data.dashboard || {}), staff:currentSlots, staff_slots:currentSlots, staff_budget:report.budget, staff_action_permissions:report.staff_action_permissions};
  state.data.dashboard = dash;
  return `<div class="season-staff-management">
    <section class="season-staff-current" aria-label="Current coaching staff">${seasonStaffCard(dash, false, {actions:true, available:report.budget?.available_millions ?? null})}</section>
    <section class="season-staff-market" aria-label="Available coaching staff">
      <header class="season-staff-market-head"><h3>Available Staff</h3><select id="staffSlot" aria-label="Filter available staff by role"><option value="">All roles</option>${["head_coach", "offensive_coordinator", "defensive_coordinator", "performance_lead", "development_lead", "scouting_lead"].map(slot => `<option value="${slot}" ${slot === state.staffSlot ? "selected" : ""}>${staffRoleLabel(slot)}</option>`).join("")}</select></header>
      <div class="season-staff-market-list" data-house-table="staff-market"><div class="season-staff-head" data-house-head>${houseHeader("staff-market", "role", "Staff Member", {title:"Sort by role, head coach first"})}${houseHeader("staff-market", "grade", "Grade")}${houseHeader("staff-market", "contract", "Asking Contract", {title:"Sort by asking salary per season"})}<span aria-hidden="true"></span></div>${market.map((row, order) => seasonStaffRowMarkup(row, portraits.get(staffIdentity(row)), {actions:true, candidate:true, permissions:report.staff_action_permissions, order})).join("") || '<div class="empty">No available staff for this role.</div>'}</div>
    </section>
  </div>`;
}

let staffRoomRefreshId = 0;
async function refreshFilteredStaffRoom(target) {
  const requestId = ++staffRoomRefreshId;
  const currentSave = state.currentSave;
  const slot = state.staffSlot;
  const wasExpanded = target.classList.contains("season-staff-expanded");
  try {
    const room = await action("staff_room", {...savePayload(), team:userTeam(), slot:slot || undefined, limit:30});
    if (requestId !== staffRoomRefreshId || currentSave !== state.currentSave || slot !== state.staffSlot) return;
    state.data.staff = room;
    if (target.isConnected && wasExpanded === target.classList.contains("season-staff-expanded")) renderStaff(target);
  } catch (error) {
    if (requestId === staffRoomRefreshId && currentSave === state.currentSave) showToast(error.message || "Available staff could not be refreshed.", true);
  }
}

function renderStaff(target = els.content) {
  const room = state.data.staff || {};
  const report = room.team_report || {};
  const slots = report.gameplay_staff_slots || [];
  const market = [...(room.market?.candidates || [])].sort((a,b)=>Number(b.grade||0)-Number(a.grade||0));
  target.innerHTML = target.classList.contains("season-staff-expanded") ? expandedStaffMarkup(report, slots, market) : `
    <div class="staff-workspace">
      <section class="section featured">
        <div class="section-head"><h3>Coaching Staff</h3><span>${money(report.budget?.annual_spend_millions)} / ${money(report.budget?.annual_budget_millions)}</span><span class="pill">${signedMoney(report.budget?.available_millions)} available</span></div>
        ${table(["Role", "Name", "Grade", "Contract", ""], slots, (row) => [rowLabel(row.slot || row.role), row.name, row.grade, `${money(row.contract?.annual_salary_millions)} × ${row.contract?.years_remaining || 0}`, `<button data-fire-slot="${escapeAttr(row.slot)}" ${staffActionAttributes(row.slot, "fire", report.staff_action_permissions)}>Fire</button>`])}
      </section>
      <section class="section">
        <div class="section-head">
          <h3>Staff Market</h3>
          <select id="staffSlot">
            <option value="">All roles</option>
            ${["head_coach", "offensive_coordinator", "defensive_coordinator", "development_lead", "scouting_lead", "performance_lead"].map((slot) => `<option value="${slot}" ${slot === state.staffSlot ? "selected" : ""}>${rowLabel(slot)}</option>`).join("")}
          </select>
        </div>
        ${table(["Name", "Role", "Grade", "Specialty", "Asking contract", ""], market, (candidate) => [candidate.name, rowLabel(candidate.slot), html(`<span class="staff-grade-cell"><i><b style="${performanceBarStyle(Number(candidate.grade||0))}"></b></i>${draftMetric(candidate.grade)}</span>`), candidate.archetype || "—", contractLabel(candidate.asking_salary_millions, candidate.asking_years || 2), html(`<button type="button" data-staff-id="${escapeAttr(candidate.id)}" ${staffActionAttributes(candidate.slot, "negotiate", report.staff_action_permissions)}>Negotiate</button>`)], "staff-market")}
      </section>
    </div>`;
  wireDashboardStaffCards(target);
  wireHouseTables(target);
  target.querySelector("#staffSlot").addEventListener("change", async (event) => {
    state.staffSlot = event.target.value;
    await refreshFilteredStaffRoom(target);
  });
  target.querySelectorAll("[data-staff-id]").forEach((button) => {
    button.addEventListener("click", () => openDashboardStaffNegotiation(button.dataset.staffId));
  });
  target.querySelectorAll("[data-fire-slot]").forEach((button) => {
    button.addEventListener("click", () => fireStaff(button.dataset.fireSlot, target));
  });
}

async function setStaffCardExpanded(expanded, card) {
  if (!card) return;
  card.classList.toggle("season-staff-expanded", expanded);
  if (!expanded) {
    card.innerHTML = seasonStaffCard(state.data.dashboard || {}, false);
    wireDashboardStaffCards(card);
    wireHouseTables(card);
    return;
  }
  if (!state.data.staff || String(state.data.staff.market?.slot || "") !== state.staffSlot) {
    card.innerHTML = `<div class="season-staff-expanded-loading">Loading staff room...</div>`;
    try {
      const currentSave = state.currentSave;
      state.data.staff = await action("staff_room", {...savePayload(), team:userTeam(), slot:state.staffSlot || undefined, limit:30});
      if (state.currentSave !== currentSave || !card.isConnected || !card.classList.contains("season-staff-expanded")) return;
    } catch (error) {
      if (card.isConnected && card.classList.contains("season-staff-expanded")) {
        card.innerHTML = `<div class="season-staff-expanded-loading">Staff room unavailable.</div>`;
      }
      showToast(error.message || String(error), true);
      return;
    }
  }
  if (card.isConnected && card.classList.contains("season-staff-expanded")) {
    renderStaff(card);
    GameInterface.enhance(card);
  }
}

async function negotiateStaff(staffId, slot, ask, years) {
  const result = await action("negotiate_staff", { ...savePayload(), team: userTeam(), staff_id: staffId, slot, salary_millions: ask, years, seed: 7 });
  const negotiation = result.negotiation;
  if (negotiation.accepted) {
    const hired = await action("hire_staff", { ...savePayload(), negotiation_id: negotiation.id });
    showToast(`Staff hire: ${hired.status}`);
    state.data.staff = hired.room;
  } else {
    showToast(negotiation.decision === "reject_season_limit" ? negotiation.notes : `Staff declined: ${negotiation.decision}`, true);
    state.data.staff = result.room;
  }
  renderStaff();
}

async function fireStaff(slot, target = els.content) {
  const currentSave = state.currentSave;
  const result = await action("fire_staff", { ...savePayload(), team: userTeam(), slot });
  if (currentSave !== state.currentSave) return;
  // A mutation response contains an unfiltered market. Keep the visible
  // filtered candidates until a matching room refresh has completed.
  state.data.staff = {...state.data.staff, team_report:result.room?.team_report || state.data.staff?.team_report};
  showToast(result.result?.notes || `Staff move: ${result.status}`, result.status !== "applied");
  await refreshFilteredStaffRoom(target);
}

function dashboardStaffCandidate(staffId) {
  return marketCandidates(state.data.staff?.market).find((candidate) => String(candidate.id || "") === String(staffId || ""));
}

function dashboardCurrentStaff(slot) {
  const dashStaff = staffRows(state.data.dashboard || {});
  const roomStaff = state.data.staff?.team_report?.gameplay_staff_slots || [];
  return [...roomStaff, ...dashStaff].find((staff) => String(staff.slot || staff.role || "") === String(slot || "")) || null;
}

function staffOfferInterestScore(salary, years, askingSalary, askingYears) {
  const salaryPart = 52 * Math.min(1.3, Math.max(0, Number(salary) || 0) / Math.max(Number(askingSalary) || 0, 0.1));
  const yearsPart = 16 * Math.min(1, Math.max(1, Number(years) || 1) / Math.max(1, Number(askingYears) || 1));
  return Math.round(clampNumber(salaryPart + yearsPart, 0, 100));
}

function staffOfferInterestBand(score) {
  return score < 40 ? "low" : score < 70 ? "medium" : "high";
}

function updateStaffOfferInterest(modal = state.modal) {
  if (!modal || modal.kind !== "staffNegotiation") return;
  const root = els.modalRoot.querySelector("[data-staff-offer-interest]");
  const salaryInput = els.modalRoot.querySelector("[data-staff-offer-salary]");
  const yearsInput = els.modalRoot.querySelector("[data-staff-offer-years]");
  const meter = root?.querySelector("[role='progressbar']");
  const bar = root?.querySelector("[data-staff-interest-bar]");
  const value = root?.querySelector("[data-staff-interest-value]");
  if (!root || !salaryInput || !yearsInput || !meter || !bar || !value) return;
  const salary = Math.min(Number(modal.maxOffer || 0), Math.max(0, Number(salaryInput.value) || 0));
  const years = clampNumber(Number(yearsInput.value) || 1, 1, 5);
  const score = staffOfferInterestScore(salary, years, modal.askingSalary, modal.askingYears);
  const band = staffOfferInterestBand(score);
  root.classList.remove("is-low", "is-medium", "is-high");
  root.classList.add(`is-${band}`);
  bar.style.width = `${score}%`;
  value.textContent = `${score}%`;
  meter.setAttribute("aria-valuenow", String(score));
  meter.setAttribute("aria-valuetext", `${score}% estimated interest`);
}

async function openDashboardStaffNegotiation(staffId) {
  const candidate = dashboardStaffCandidate(staffId);
  if (!candidate) return showToast("That staff candidate is no longer available.", true);
  const slot = String(candidate.slot || candidate.role_preference || "");
  const permission = staffActionPermission(slot);
  if (permission.can_negotiate === false) return showToast(permission.negotiate_reason, true);
  const current = dashboardCurrentStaff(slot);
  const currentSave = state.currentSave;
  const info = current?.id ? await action("coach_card", {...savePayload(), staff_id:current.id}) : {};
  if (state.currentSave !== currentSave || (current?.id && !info)) return;
  const currentCoach = info.staff || current;
  const budget = state.data.staff?.team_report?.budget || state.data.dashboard?.staff_budget || {};
  const currentSalary = staffAav(current || {});
  const spend = Number(budget.annual_spend_millions ?? staffBudgetSummary(staffRows(state.data.dashboard || {})).used ?? 0);
  const maxBudget = Number(budget.annual_budget_millions ?? staffBudgetSummary(staffRows(state.data.dashboard || {})).max ?? 0);
  const maxOffer = Math.max(0, Math.floor((maxBudget - Math.max(0, spend - currentSalary) + 0.000001) * 10) / 10);
  const askingSalary = Number(candidate.asking_salary_millions || staffAav(candidate) || 0);
  const askingYears = Number(candidate.asking_years || staffYears(candidate) || 1);
  const initialOffer = Math.min(Math.round(askingSalary * 10) / 10, maxOffer);
  const initialYears = Math.max(1, Math.min(5, askingYears));
  const initialInterest = staffOfferInterestScore(initialOffer, initialYears, askingSalary, askingYears);
  const initialInterestBand = staffOfferInterestBand(initialInterest);
  const upgrade = Number(staffGrade(candidate) || 0) - Number(staffGrade(currentCoach || {}) || 0);
  const currentPortraits = coachPortraitAssignments(staffRows(state.data.dashboard || {}));
  const candidatePortraits = coachPortraitAssignments(marketCandidates(state.data.staff?.market));

  state.modal = {
    kind: "staffNegotiation",
    title: "Staff Negotiation",
    staffId: String(candidate.id || ""),
    slot,
    maxOffer,
    askingSalary,
    askingYears,
    body: `<div class="staff-negotiation-profiles">
      <section aria-label="Candidate staff card">${coachProfileCardMarkup(candidate, candidatePortraits.get(staffIdentity(candidate)), {...info, staff:candidate}, {candidate:true, context:"Candidate", gradeChange:current ? upgrade : null})}</section>
      ${currentCoach ? `<div class="staff-negotiation-swap" role="img" aria-label="Hire ${escapeAttr(staffName(candidate))} to replace ${escapeAttr(staffName(currentCoach))}" title="Staff replacement"><svg viewBox="0 0 32 28" aria-hidden="true"><path d="M10 24V4m-6 6 6-6 6 6M22 4v20m-6-6 6 6 6-6"/></svg></div><section aria-label="Current staff card">${coachProfileCardMarkup(currentCoach, currentPortraits.get(staffIdentity(currentCoach)), info, {context:"Current coach"})}</section>` : `<p class="staff-negotiation-vacancy">This staff position is vacant.</p>`}
    </div>
    <section class="staff-negotiation-budget" aria-label="Staff budget">
      <div><span>Current payroll</span><strong>${money(spend)}</strong></div>
      <div><span>Staff budget</span><strong>${money(maxBudget)}</strong></div>
      <div><span>Maximum offer</span><strong>${money(maxOffer)}</strong></div>
    </section>
    <form class="staff-contract-offer" data-staff-negotiation-form>
      <header>Contract Offer</header>
      <div class="staff-contract-controls">
      <label>Annual salary
        <div class="money-input"><span>$</span><input type="number" min="0.1" max="${maxOffer.toFixed(1)}" step="0.1" value="${initialOffer.toFixed(1)}" data-staff-offer-salary required><span>M</span></div>
      </label>
      <span class="staff-contract-times" aria-hidden="true">×</span>
      <label>Years
        <input type="number" min="1" max="5" step="1" value="${initialYears}" data-staff-offer-years required>
      </label>
      <div class="staff-offer-interest is-${initialInterestBand}" data-staff-offer-interest>
        <div><span>Coach interest</span><strong data-staff-interest-value>${initialInterest}%</strong></div>
        <i role="progressbar" aria-label="Estimated coach signing interest" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${initialInterest}" aria-valuetext="${initialInterest}% estimated interest"><b data-staff-interest-bar style="width:${initialInterest}%"></b></i>
      </div>
      <button type="submit" ${maxOffer < 0.1 ? "disabled" : ""}>${current ? `Offer &amp; Replace ${escapeHtml(staffName(current))}` : "Offer &amp; Hire"}</button>
      </div>
      ${askingSalary > maxOffer + 0.001 ? `<p class="staff-budget-warning">Asking salary exceeds your budget. A lower offer may be declined.</p>` : ""}
    </form>`,
  };
  renderModal();
}

async function submitDashboardStaffNegotiation() {
  const modal = state.modal;
  if (!modal || modal.kind !== "staffNegotiation" || modal.submitting || modal.outcome) return;
  const salaryInput = els.modalRoot.querySelector("[data-staff-offer-salary]");
  const yearsInput = els.modalRoot.querySelector("[data-staff-offer-years]");
  const maxOffer = Number(modal.maxOffer || 0);
  const salary = Math.min(maxOffer, Math.max(0.1, Number(salaryInput?.value || 0)));
  const years = Math.max(1, Math.min(5, Number(yearsInput?.value || 1)));
  if (salary > maxOffer + 0.001 || maxOffer < 0.1) return showToast("That offer exceeds the available staff budget.", true);
  modal.submitting = true;
  showStaffNegotiationOutcome(modal, {kind:"pending", title:"Sending offer…", message:"Waiting for the staff member’s decision."});
  try {
    const result = await action("negotiate_staff", {
      ...savePayload(),
      team: userTeam(),
      staff_id: modal.staffId,
      slot: modal.slot,
      salary_millions: salary,
      years,
      seed: 7,
    });
    const negotiation = result.negotiation || {};
    if (!negotiation.accepted) {
      state.data.staff = result.room;
      const blocked = negotiation.decision === "reject_season_limit";
      modal.staffNeedsRefresh = blocked;
      modal.submitting = false;
      showStaffNegotiationOutcome(modal, {
        kind:"declined", title:blocked || negotiation.decision === "reject_budget" ? "Offer blocked" : "Offer declined",
        message:blocked ? negotiation.notes : negotiation.decision === "reject_budget" ? "This offer exceeds the available staff budget." : "The staff member declined this contract. Adjust the salary or years to make another offer.",
        allowRetry:!blocked,
      });
      return;
    }
    const hired = await action("hire_staff", { ...savePayload(), negotiation_id: negotiation.id });
    if (hired.status !== "applied") {
      state.data.staff = hired.room;
      modal.staffNeedsRefresh = true;
      modal.submitting = false;
      showStaffNegotiationOutcome(modal, {kind:"declined", title:"Replacement not completed", message:hired.result?.notes || "The staff replacement could not be completed. Close this result to refresh the staff list.", allowRetry:false});
      return;
    }
    state.data.staff = hired.room;
    modal.staffNeedsRefresh = true;
    modal.submitting = false;
    showStaffNegotiationOutcome(modal, {kind:"accepted", title:"Offer accepted", message:`${staffName(negotiation.candidate || {})} is now your ${staffRoleLabel(modal.slot)}.`});
  } catch (error) {
    modal.staffNeedsRefresh = true;
    modal.submitting = false;
    showStaffNegotiationOutcome(modal, {kind:"declined", title:"Offer not confirmed", message:error.message || "The offer could not be confirmed. Close this result to refresh the staff list.", allowRetry:false});
  }
}

function staffNegotiationOutcomeMarkup(outcome) {
  const accepted = outcome.kind === "accepted";
  const pending = outcome.kind === "pending";
  const handshake = `<svg class="staff-result-handshake" viewBox="0 0 400 240" aria-hidden="true">
    <g class="staff-handshake-shake" stroke="#495968" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
      <g class="staff-hand staff-hand-left">
        <path class="staff-hand-sleeve" d="M24 113 86 79 121 140 59 175Z"/><path class="staff-hand-cuff" d="m86 79 21-11 35 61-21 11Z"/>
        <path class="staff-hand-skin" d="m110 77 30-16q15-8 29 0l42 23 38 44q6 8 0 15l-8 7q-1 11-13 15l-8 9q-8 8-17 1l-10 6q-9 5-17-2l-43-40-8-4Z"/>
        <path class="staff-hand-detail" d="m177 128 43 46m-28-62 47 49m-78-19 36 36"/>
      </g>
      <g class="staff-hand staff-hand-right">
        <path class="staff-hand-sleeve" d="m376 113-62-34-35 61 62 35Z"/><path class="staff-hand-cuff" d="m314 79-21-11-35 61 21 11Z"/>
        <path class="staff-hand-skin" d="m290 77-26-15q-12-6-25 0l-23 13h-17q-9 0-15 6l-24 24q-7 8 0 15 7 7 15 0l24-20 23 10 33 31 20-7Z"/>
        <path class="staff-hand-detail" d="m199 100 12-9m42 41 11-9"/>
      </g>
    </g>
  </svg>`;
  const mark = `<svg class="staff-result-mark" viewBox="0 0 240 240" aria-hidden="true">${accepted
    ? '<circle class="staff-result-halo" cx="120" cy="120" r="101"/><path class="staff-result-check" pathLength="1" d="m56 121 43 43 86-91"/>'
    : '<path class="staff-result-cross staff-result-cross-first" pathLength="1" d="m32 32 176 176"/><path class="staff-result-cross staff-result-cross-second" pathLength="1" d="m208 32-176 176"/>'}</svg>`;
  return `<div class="staff-result-art" aria-hidden="true">${pending ? '<span class="staff-result-pending"></span>' : `${accepted ? handshake : ""}${mark}`}</div>
    <div class="staff-result-copy" role="status" aria-live="polite" aria-atomic="true"><h2>${escapeHtml(outcome.title)}</h2><p>${escapeHtml(outcome.message || "")}</p></div>
    ${pending ? "" : `<button type="button" data-staff-result-dismiss>${accepted ? "Continue" : outcome.allowRetry ? "Revise offer" : "Close"}</button>`}`;
}

function showStaffNegotiationOutcome(modal, outcome) {
  modal.outcome = outcome;
  if (state.modal !== modal) return;
  mountStaffNegotiationOutcome(modal);
}

function mountStaffNegotiationOutcome(modal) {
  const body = els.modalRoot.querySelector(".modal-staff-negotiation > .modal-body");
  const content = body?.querySelector(".staff-negotiation-content");
  if (!body || !content || !modal.outcome) return;
  body.querySelector(".staff-negotiation-result")?.remove();
  body.classList.add("has-staff-result");
  content.inert = true;
  const close = els.modalRoot.querySelector("[data-close-modal]");
  if (close) close.disabled = Boolean(modal.submitting);
  const overlay = document.createElement("div");
  overlay.className = `staff-negotiation-result staff-outcome--${modal.outcome.kind}`;
  overlay.setAttribute("role", "region");
  overlay.setAttribute("aria-label", "Staff contract result");
  overlay.tabIndex = -1;
  overlay.innerHTML = staffNegotiationOutcomeMarkup(modal.outcome);
  body.append(overlay);
  const dismiss = overlay.querySelector("[data-staff-result-dismiss]");
  dismiss?.addEventListener("click", () => {
    if (state.modal !== modal || modal.submitting) return;
    if (modal.outcome.kind === "accepted" || !modal.outcome.allowRetry) return closeModal();
    delete modal.outcome;
    overlay.remove();
    body.classList.remove("has-staff-result");
    content.inert = false;
    body.querySelector("[data-staff-offer-salary]")?.focus({preventScroll:true});
  });
  (dismiss || overlay).focus({preventScroll:true});
}

async function fireDashboardStaff(slot, name) {
  const permission = staffActionPermission(slot);
  if (permission.can_fire === false) return showToast(permission.fire_reason, true);
  if (!await askConfirm(`Fire ${name}? An interim ${rowLabel(slot)} will take over immediately.`)) return;
  try {
    const result = await action("fire_staff", { ...savePayload(), team: userTeam(), slot, reason: "user decision" });
    showToast(result.status === "applied" ? `${name} fired. An interim has been appointed.` : result.result?.notes || `Staff move: ${result.status}`, result.status !== "applied");
    await refreshHome();
  } catch (error) {
    showToast(error.message || "Staff firing failed.", true);
  }
}

function staffDashboardCard(rows, dash, editable = true) {
  const room = state.data.staff || {};
  const report = room.team_report || {};
  const staff = staffRows(dash).length
    ? staffRows(dash)
    : report.gameplay_staff_slots || [];
  const budget = staffBudgetSummary(staff, dash);

  return `
    <div class="section-head staff-card-head">
      <div class="staff-card-title">
        <h3>Staff</h3>
        <span class="staff-budget-inline">${money(budget.used)} / ${money(budget.max)}</span>
      </div>
      ${editable ? `<button type="button" class="staff-market-disclosure" data-staff-market-toggle aria-expanded="false" aria-label="Show available staff" title="Show available staff">▸</button>` : ""}
    </div>
    <div class="staff-dashboard-grid">
      <div class="staff-role-list">
        ${staff.length
          ? staff.map((row) => staffRoleButton(row, editable)).join("")
          : `<div class="empty">No staff data loaded.</div>`}
      </div>
    </div>
    ${editable ? staffMarketPopover() : ""}`;
}

function staffRoleButton(row, editable = true) {
  const role = row.slot || row.role || "";
  const name = staffName(row);
  const grade = staffGrade(row);
  const aav = staffAav(row);
  const years = staffYears(row);

  return `<button class="staff-role-button" data-staff-role="${escapeAttr(role)}" data-staff-name="${escapeAttr(name)}" ${editable ? staffActionAttributes(role, "fire") : "disabled"}>
    <span class="staff-role">${escapeHtml(rowLabel(role))}</span>
    <span class="staff-name-row">
      <strong>${escapeHtml(name)}</strong>
      <em>${grade !== "" ? Number(grade).toFixed(1) : "—"}</em>
    </span>
    <span class="staff-meta">
      ${aav ? `${money(aav)}${years ? ` × ${years}` : ""}` : "No contract data"}
    </span>
    ${editable ? `<span class="staff-fire-hover">Fire</span>` : ""}
  </button>`;
}

function staffMarketPopover() {
  const candidates = [...marketCandidates(state.data.staff?.market)]
    .sort((left, right) => Number(staffGrade(right) || 0) - Number(staffGrade(left) || 0));
  const roles = [
    ["all", "All Roles"],
    ["head_coach", "Head Coach"],
    ["offensive_coordinator", "Offensive Coordinator"],
    ["defensive_coordinator", "Defensive Coordinator"],
    ["development_lead", "Development Lead"],
    ["performance_lead", "Performance Lead"],
    ["scouting_lead", "Scouting Lead"],
  ];
  return `<aside class="staff-market-popover" data-staff-market-popover hidden>
    <div class="staff-market-popover-head">
      <div><strong>Available Staff</strong><small>Sorted by grade</small></div>
      <button type="button" class="icon-button" data-staff-market-close aria-label="Close available staff" title="Close">×</button>
    </div>
    <select class="staff-market-role-filter" data-staff-market-filter aria-label="Filter available staff by role">
      ${roles.map(([value, label]) => `<option value="${escapeAttr(value)}">${escapeHtml(label)}</option>`).join("")}
    </select>
    <div class="staff-market-popover-list">
      ${candidates.map((candidate) => {
        const role = String(candidate.slot || candidate.role_preference || "");
        return `<button type="button" class="staff-market-candidate" data-staff-candidate="${escapeAttr(candidate.id || "")}" data-staff-candidate-slot="${escapeAttr(role)}" ${staffActionAttributes(role, "negotiate")}>
          <span class="staff-market-candidate-main"><strong>${escapeHtml(staffName(candidate))}</strong><small>${escapeHtml(rowLabel(role))}</small></span>
          <span class="staff-market-candidate-grade">${Number(staffGrade(candidate) || 0).toFixed(1)}</span>
          <span class="staff-market-candidate-ask">${money(candidate.asking_salary_millions || staffAav(candidate))} × ${escapeHtml(candidate.asking_years || staffYears(candidate) || 1)}</span>
        </button>`;
      }).join("") || `<div class="empty">No available staff.</div>`}
    </div>
  </aside>`;
}

function staffBudgetSummary(staff, dash = state.data.dashboard || {}) {
  const paidStaff = staff
    .map((row, index) => ({
      row,
      index,
      aav: staffAav(row),
    }))
    .filter((item) => item.aav > 0);
  return {
    paidStaff,
    used: paidStaff.reduce((sum, item) => sum + item.aav, 0),
    max: staffBudgetMillions(staff, paidStaff, dash),
  };
}

function staffAav(row) {
  return normalizeStaffMoney(
    row.aav_millions ??
    row.salary_millions ??
    row.contract_aav_millions ??
    row.annual_salary_millions ??
    row.asking_salary_millions ??
    row.aav ??
    row.salary ??
    row.contract?.aav_millions ??
    row.contract?.salary_millions ??
    row.contract?.annual_salary_millions ??
    row.contract?.aav ??
    row.contract?.salary ??
    row.staff?.aav_millions ??
    row.staff?.salary_millions ??
    row.staff?.contract?.aav_millions ??
    row.staff?.contract?.salary_millions ??
    0
  );
}

function staffName(row) {
  return (
    row.name ??
    row.staff?.name ??
    row.person?.name ??
    row.employee?.name ??
    "Vacant"
  );
}

function staffGrade(row) {
  const direct = (
    row.grade ??
    row.rating ??
    row.overall ??
    row.staff_grade ??
    row.reputation_grade_target ??
    row.staff?.grade ??
    row.staff?.rating ??
    row.staff?.overall ??
    row.evaluation?.grade ??
    ""
  );
  if (direct !== "") return direct;
  const traitValues = [
    ...Object.values(row.skill_traits || {}),
    ...Object.values(row.personality_traits || {}),
  ].map(Number).filter(Number.isFinite);
  if (!traitValues.length) return "";
  return traitValues.reduce((sum, value) => sum + value, 0) / traitValues.length;
}

function staffYears(row) {
  return (
    row.years ??
    row.contract_years ??
    row.years_remaining ??
    row.contract?.years ??
    row.contract?.years_remaining ??
    row.staff?.contract?.years ??
    row.staff?.contract?.years_remaining ??
    ""
  );
}

function normalizeStaffMoney(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number) || number <= 0) return 0;

  // Backend may return raw dollars instead of millions.
  if (number > 100000) return number / 1000000;

  return number;
}

function staffBudgetMillions(staff, paidStaff, dash = state.data.dashboard || {}) {
  const room = state.data.staff || {};
  const report = room.team_report || {};
  const reportBudget = report.budget || {};
  const dashboardBudget = dash.staff_budget || {};

  const explicit =
    dashboardBudget.annual_budget_millions ??
    reportBudget.annual_budget_millions ??
    report.staff_budget_millions ??
    report.budget_millions ??
    report.staff_salary_budget_millions ??
    room.staff_budget_millions ??
    room.budget_millions;

  if (explicit !== undefined && explicit !== null) return Number(explicit);

  const total = paidStaff.reduce((sum, item) => sum + item.aav, 0);

  // Fallback until we know the exact backend field name.
  return Math.max(20, Math.ceil(total * 1.25));
}

function renderLeague() {
  const standings = standingsRows(state.data.standings);
  const east = standings.filter((row) => row.team?.conference === "East");
  const west = standings.filter((row) => row.team?.conference === "West");
  const leaders = state.data.leagueLeaders?.leaders || [];
  const traits = state.data.leagueTraits?.leaders || [];
  els.content.innerHTML = `
    <div class="league-grid">
      <section class="section">${sectionHead("East Standings")}${table(["#", "Team", "W", "L", "Win%"], east, (row, index) => [index + 1, teamLabel(row.team || row), row.wins, row.losses, winPct(row.win_pct)], "league-east")}</section>
      <section class="section">${sectionHead("West Standings")}${table(["#", "Team", "W", "L", "Win%"], west, (row, index) => [index + 1, teamLabel(row.team || row), row.wins, row.losses, winPct(row.win_pct)], "league-west")}</section>
      <section class="section wide">
        <div class="section-head">
          <h3>League Leaders</h3>
          <div class="toolbar compact">
            <select id="leagueStat">${["points", "rebounds", "assists", "steals", "blocks", "screen_assists"].map((stat) => `<option value="${stat}" ${stat === state.leagueStat ? "selected" : ""}>${rowLabel(stat)}</option>`).join("")}</select>
            <select id="leagueTrait">${["overall", "offense", "defense", "spacing", "creation", "rim_pressure", "rebounding", "athleticism", "disruption", "rim_protection", "passing"].map((trait) => `<option value="${trait}" ${trait === state.leagueTrait ? "selected" : ""}>${rowLabel(trait)}</option>`).join("")}</select>
          </div>
        </div>
        <div class="league-leader-grid">
          <div>${table(["Player", "Team", "GP", rowLabel(state.leagueStat), "Per G"], leaders, (row) => [row.player?.name || row.player_name, row.team_abbrev || teamLabel(row.team_id), row.games, row[state.leagueStat], row[`${state.leagueStat}_per_game`]], "league-stats")}</div>
          <div>${table(["Player", "Team", "Pos", "MPG", rowLabel(state.leagueTrait), "PTS", "REB", "AST", "Contract"], traits, (row) => [row.player_name, row.team_abbrev, row.position, row.minutes, gradeNumber(row[state.leagueTrait]), row.points_per_game, row.rebounds_per_game, row.assists_per_game, row.contract], "league-traits")}</div>
        </div>
      </section>
      <section class="section wide">${sectionHead("Recent League Events")}${list((state.data.events?.events || []).map(eventLine))}</section>
    </div>`;
  document.getElementById("leagueStat").addEventListener("change", async (event) => {
    state.leagueStat = event.target.value;
    state.data.leagueLeaders = await action("league_leaders", { ...savePayload(), stat: state.leagueStat, limit: 30 });
    renderLeague();
  });
  document.getElementById("leagueTrait").addEventListener("change", async (event) => {
    state.leagueTrait = event.target.value;
    state.data.leagueTraits = await action("league_traits", { ...savePayload(), trait: state.leagueTrait, limit: 40 });
    renderLeague();
  });
}

function renderCalendar(target = els.content, options = {}) {
  const current = String(state.home?.save?.current_date || "").slice(0,10);
  const month = state.calendarMonth || current.slice(0,7);
  const team = teamLabel(options.team || userTeam());
  const dataKey = options.dataKey || "calendar";
  const calendar = state.data[dataKey] || {};
  const games = calendar.games || calendar.calendar || [];
  const cells = monthCalendarCells(month);
  const label = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US",{month:"long",year:"numeric",timeZone:"UTC"});
  target.innerHTML = `<section class="clipboard-calendar" aria-label="${escapeAttr(team)} calendar">
    <header class="clipboard-calendar-head"><h2>${escapeHtml(label)}</h2><div>
      <button type="button" data-clipboard-calendar-step="-1" aria-label="Previous month" title="Previous month">&lt;</button>
      <button type="button" data-clipboard-calendar-today>Today</button>
      <button type="button" data-clipboard-calendar-step="1" aria-label="Next month" title="Next month">&gt;</button>
    </div></header>
    ${tradeDeadlineCalendarNotice(month)}
    <div class="clipboard-calendar-weekdays">${["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(day=>`<span>${day}</span>`).join("")}</div>
    <div class="clipboard-calendar-grid" style="--calendar-weeks:${cells.length/7}">${cells.map(cell=>clipboardCalendarDay(cell,games,current,team)).join("")}</div>
  </section>`;
  target.querySelectorAll("[data-box-score]").forEach((button) => {
    button.addEventListener("click", () => openBoxScore(button.dataset.boxScore));
  });
  target.querySelectorAll("[data-clipboard-calendar-step], [data-clipboard-calendar-today]").forEach(button=>button.addEventListener("click",async()=>{
    const date = new Date(`${month}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth()+Number(button.dataset.clipboardCalendarStep || 0));
    const nextMonth = button.hasAttribute("data-clipboard-calendar-today") ? current.slice(0,7) : date.toISOString().slice(0,7);
    const save = state.currentSave;
    target.querySelectorAll(".clipboard-calendar-head button").forEach(control=>control.disabled=true);
    try {
      const result = await action("calendar",{...savePayload(),from_date:`${nextMonth}-01`,through_date:monthEndDate(`${nextMonth}-01`)});
      if (!target.isConnected || save !== state.currentSave) return;
      state.calendarMonth = nextMonth;
      state.data[dataKey] = result;
      renderCalendar(target, options);
      GameInterface.enhance(target);
    } catch(error) {
      showToast(error.message || String(error),true);
    } finally {
      if (target.isConnected) target.querySelectorAll(".clipboard-calendar-head button").forEach(control=>control.disabled=false);
    }
  }));
}

function clipboardCalendarDay(cell, games, current, team) {
  if (!cell.date) return `<div class="clipboard-calendar-day blank" aria-hidden="true"></div>`;
  const game = games.filter(game=>String(game.date || "").slice(0,10) === cell.date && [teamLabel(game.home || game.home_team),teamLabel(game.away || game.away_team)].includes(team))
    .sort((a,b)=>Number(Boolean(scoreLine(b)))-Number(Boolean(scoreLine(a))))[0];
  const past = cell.date < current;
  const completed = Boolean(game && scoreLine(game));
  const gameId = game?.game_id || game?.id;
  const opponent = game ? seasonGameOpponent(game,team) : "";
  const logo = opponent ? teamLogoSrc(opponent) : "";
  const home = game && teamLabel(game.home || game.home_team) === team;
  const score = completed ? seasonGameScore(game,team) : "";
  const displayScore = score || (past ? "Not played" : "");
  const clickable = completed && gameId;
  const tag = clickable ? "button" : "div";
  return `<${tag} class="clipboard-calendar-day${past ? " past" : ""}${cell.date === current ? " today" : ""}${completed ? " completed" : ""}${cell.date === tradeDeadlineDate() ? " trade-deadline-day" : ""}" ${clickable ? `type="button" data-box-score="${escapeAttr(gameId)}" aria-label="Box score: ${escapeAttr(opponent)} ${cell.date} ${escapeAttr(score)}"` : ""}>
    <span class="clipboard-calendar-date">${Number(cell.date.slice(-2))}${cell.date === current ? `<small>Today</small>` : ""}</span>
    ${cell.date === tradeDeadlineDate() ? '<strong class="trade-deadline-day-label">Trade deadline</strong>' : ""}
    ${game ? `<div class="clipboard-calendar-matchup">${logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(opponent)}" />` : ""}<span>${home ? "vs" : "@"} ${escapeHtml(opponent)}</span>${game.national_tv ? '<small class="national-tv-marker" title="National TV game: stars are expected to play">TV</small>' : ""}${displayScore ? `<strong class="${score.startsWith("W") ? "win" : score.startsWith("L") ? "loss" : ""}">${escapeHtml(displayScore)}</strong>` : ""}</div>` : ""}
  </${tag}>`;
}

function renderSocial() {
  const posts = state.data.social?.posts || state.data.social?.timeline || [];
  els.content.innerHTML = `<section class="section featured">${sectionHead("Biggest League-Wide Timeline")}${list(posts.map(postLine))}</section>`;
}

function renderSettings() {
  // The old settings page: everything now lives in the organised Settings pop-up over the board.
  if (typeof openSettingsModal === "function" && state.currentSave) {
    state.view = "dashboard";
    render();
    openSettingsModal();
    return;
  }
  const gameSettings = state.home?.game_settings || {};
  const narrative = state.data.settings || {};
  els.content.innerHTML = `
    <section class="section featured">
      ${sectionHead("Settings")}
      <div class="grid-2">
        <div class="item"><strong>Press Conferences</strong><span class="muted">Forced press interruptions are temporarily ${gameSettings.press_conferences_enabled ? "enabled" : "disabled"}.</span></div>
        <div class="item"><strong>Narrative</strong><span class="muted">${escapeHtml(narrative.status || "")} | ${escapeHtml(narrative.provider || "")} ${escapeHtml(narrative.model || "")}</span></div>
      </div>
      <div class="toolbar">
        <button id="replayGameTutorial">Replay Tutorial</button>
        <button id="togglePress">${gameSettings.press_conferences_enabled ? "Disable" : "Enable"} Press Conferences</button>
        <button id="leaveGame">Leave Game</button>
      </div>
    </section>`;
  document.getElementById("replayGameTutorial").addEventListener("click", async () => {
    state.view = "dashboard";
    await refreshHome();
    startGameTutorial(true);
  });
  document.getElementById("togglePress").addEventListener("click", async () => {
    await action("update_game_settings", { ...savePayload(), settings: { press_conferences_enabled: !gameSettings.press_conferences_enabled } });
    await refreshHome();
  });
  document.getElementById("leaveGame").addEventListener("click", () => {
    localStorage.removeItem(LAST_SAVE_KEY);
    state.currentSave = "";
    state.home = null;
    state.view = "dashboard";
    state.dashboardTeam = "";
    clearViewCaches();
    render();
  });
}

function renderPlayoffs() {
  const room = state.data.playoffs || {};
  const series = room.series || [];
  els.content.innerHTML = `
    <section class="moment-screen playoff-moment">
      <div class="moment-topline">
        <button data-view-jump="dashboard">Back to Dashboard</button>
        <div>
          <p class="eyebrow">${escapeHtml(room.current_date || "")}</p>
          <h3>Playoff Command Board</h3>
        </div>
        <div class="dashboard-meta">
          <span>${escapeHtml(rowLabel(room.phase || ""))}</span>
          <span>${escapeHtml(rowLabel(room.round || "picture"))}</span>
          <span>${escapeHtml(rowLabel(room.status || ""))}</span>
        </div>
      </div>
      ${room.champion ? `<div class="headline-block champion-line">Champion: ${escapeHtml(teamLabel(room.champion))}</div>` : ""}
      <div class="playoff-grid">
        <section class="section wide panel-rail">
          ${sectionHead("Bracket")}
          ${playoffBracket(series, room.champion, room.play_in)}
        </section>
      </div>
    </section>`;
  wireViewJumpButtons();
}

async function refreshDashboardAfterPhaseMutation(roomKey, room) {
  state.home = await action("home", savePayload());
  state.view = "dashboard";
  const phaseKind = dashboardPhaseKind();
  const expectedKind = roomKey === "freeagency"
    ? "free_agency"
    : (roomKey === "fantasyDraft" ? "fantasy_draft" : roomKey);
  if (!phaseKind || phaseKind !== expectedKind) {
    await refreshHome();
    return;
  }
  state.data[roomKey] = room;
  if (roomKey === "fantasyDraft") {
    renderDashboard();
    return;
  }
  const team = state.dashboardTeam || userTeam();
  const dash = await action("team_dashboard", { ...savePayload(), team });
  state.data.dashboard = dash;
  if (team === userTeam()) state.data.statusDashboard = dash;
  if (roomKey === "playoffs") {
    state.data.playoffLeaders = await action("playoff_leaders", { ...savePayload(), stat: "points", limit: PLAYOFF_STATS_LIMIT });
    state.data.playoffInjuries = await loadPlayoffInjuries();
  }
  renderDashboard();
}

async function openPlayerFinderModal() {
  const payload = await action("player_finder", savePayload());
  const previous = state.playerFinder?.saveId === state.currentSave ? state.playerFinder : {};
  state.playerFinder = {payload, saveId:state.currentSave, name:previous.name || "", filters:previous.filters || [], sortField:previous.sortField || "overall", sortDirection:previous.sortDirection || "desc"};
  state.modal = {kind:"playerFinder", title:"Player Finder", body:playerFinderModalBody()};
  renderModal();
}

function playerFinderModalBody() {
  const finder = state.playerFinder || {}, payload = finder.payload || {};
  return `<div class="player-finder-search"><label>Player name<input type="search" data-player-finder-name value="${escapeAttr(finder.name || "")}" placeholder="Search all players…" autocomplete="off"></label><button type="button" class="ui-command" data-player-finder-add>+ Filter</button><span id="playerFinderCount" role="status" aria-live="polite"></span></div><div class="player-finder-filters" data-player-finder-filters>${playerFinderFiltersMarkup()}</div><div class="player-finder-table-wrap" id="playerFinderTableWrap">${playerFinderTable(filteredPlayerFinderRows(payload.rows || []))}</div>`;
}

function playerFinderFields(seasons = []) {
  return [
    ...[["overall","OVR"],["offense","OFF"],["defense","DEF"],["age","Age"],["height_inches","Height (inches)"],["health_risk","Injury risk"],["upside_remaining","Growth runway"],["shooting","Shooting"],["creation","Creation"],["spacing","Spacing"],["passing","Passing"],["rebounding","Rebounding"],["rim_deterrence","Rim protection"],["athleticism","Athleticism"],["release","Release"],["range","Range"],["handle","Handle"],["rim_pressure","Rim pressure"],["def_effort","Defensive effort"],["screen_nav","Screen navigation"],["lateral_agility","Lateral agility"],["stamina","Stamina"],["iq","IQ"],["games","Games played"],["games_missed","Games missed"],["display_mpg","MPG"],["points_per_game","PTS"],["rebounds_per_game","REB"],["assists_per_game","AST"],["steals_per_game","STL"],["blocks_per_game","BLK"],["turnovers_per_game","TO"]].map(([key,label])=>({key,label,type:"number"})),
    ...[["player","Player name"],["team","Team"],["position","Position"]].map(([key,label])=>({key,label,type:"text"})),
    ...seasons.map(season=>({key:season,label:`${shortSeasonLabel(season)} salary ($M)`,type:"number"})),
  ];
}

function playerFinderOperators(field) {
  return ["player","team","position"].includes(field) ? ["contains","=","≠"] : [">","≥","<","≤","=","≠"];
}

function playerFinderFiltersMarkup() {
  const finder=state.playerFinder || {}, fields=playerFinderFields(finder.payload?.seasons || []);
  return (finder.filters || []).map((filter,index)=>`<div class="player-finder-filter" data-finder-filter="${index}"><select data-finder-field aria-label="Filter ${index+1} field">${fields.map(field=>`<option value="${escapeAttr(field.key)}" ${field.key===filter.field?"selected":""}>${escapeHtml(field.label)}</option>`).join("")}</select><button type="button" class="ui-command player-finder-operator" data-finder-operator aria-label="Filter ${index+1} comparison ${escapeAttr(filter.operator)}; click to change" title="Click to change comparison">${escapeHtml(filter.operator)}</button><input data-finder-value aria-label="Filter ${index+1} value" value="${escapeAttr(filter.value)}" inputmode="${["player","team","position"].includes(filter.field)?"text":"decimal"}" placeholder="Value"><button type="button" class="ui-command player-finder-remove" data-finder-remove aria-label="Remove filter ${index+1}" title="Remove filter">×</button></div>`).join("");
}

function filteredPlayerFinderRows(rows) {
  const finder=state.playerFinder || {};
  const normalize=value=>String(value ?? "").normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const query=normalize(finder.name || "").trim();
  const filtered=rows.filter(row=>normalize(row.name).includes(query) && (finder.filters || []).every(filter=>{
    if(!String(filter.value ?? "").trim()) return true;
    const actual=playerFinderValue(row,filter.field);
    if(actual == null || actual === "") return false;
    if(["player","team","position"].includes(filter.field)) {
      const left=normalize(actual),right=normalize(filter.value).trim();
      return filter.operator==="="?left===right:filter.operator==="≠"?left!==right:left.includes(right);
    }
    const left=Number(actual), right=Number(filter.value);
    if(!Number.isFinite(left)||!Number.isFinite(right)) return false;
    return filter.operator===">"?left>right:filter.operator==="≥"?left>=right:filter.operator==="<"?left<right:filter.operator==="≤"?left<=right:filter.operator==="≠"?left!==right:left===right;
  }));
  const key=finder.sortField || "overall", direction=finder.sortDirection==="asc"?1:-1;
  return filtered.sort((a,b)=>{
    const av=playerFinderValue(a,key), bv=playerFinderValue(b,key);
    if(av==null||av==="") return bv==null||bv===""?String(a.name).localeCompare(String(b.name)):1;
    if(bv==null||bv==="") return -1;
    const comparison=typeof av==='number'&&typeof bv==='number'?av-bv:String(av).localeCompare(String(bv),undefined,{numeric:true,sensitivity:'base'});
    return comparison*direction || String(a.name).localeCompare(String(b.name));
  });
}

function playerFinderValue(row,key) {
  if(key==='player') return row.name;
  if(key==='team') return row.team_abbrev;
  if(/^[0-9]{4}-/.test(key)) return row.salary_by_year?.[key];
  if(key==='offense') return Math.round(Number(rating(row,'offense'))*10)/10;
  return row[key] ?? row.ratings?.[key];
}

function playerFinderTable(rows) {
  const finder=state.playerFinder || {};
  const fields=[["player","Player",260],["team","Team",48],["position","Pos",40],["age","Age",36],["height_inches","Height",54],["overall","OVR",104],["offense","OFF",104],["defense","DEF",104],["health_risk","Risk",56],["upside_remaining","Runway",60],["find","Find",58]].filter(([key])=>key!=="find" || typeof tradingOpen!=="function" || tradingOpen());
  const canFind=fields.some(([key])=>key==="find");
  const head=fields.map(([key,label])=>`<th scope="col" ${key!=="find"?`aria-sort="${finder.sortField===key?(finder.sortDirection==='asc'?'ascending':'descending'):'none'}"`:""}>${key==='find'?label:`<button type="button" data-finder-sort="${key}">${label}${finder.sortField===key?`<i class="sort-tri" aria-hidden="true">${finder.sortDirection==='asc'?'▲':'▼'}</i>`:''}</button>`}</th>`).join('');
  const body=rows.map(row=>`<tr data-finder-player="${escapeAttr(row.id)}" tabindex="0" aria-label="Open player card for ${escapeAttr(row.name)}"><td><span class="player-finder-identity">${playerHeadshotMarkup(row,'roster-player-headshot') || playerHeadshotMarkup({is_prospect:true},'roster-player-headshot')}${playerNameWithInjuryMarkup(row)}</span></td><td>${teamLogoSrc(row.team_abbrev)?`<span class="player-finder-team-logo" title="${escapeAttr(row.team_abbrev)}"><img src="${escapeAttr(teamLogoSrc(row.team_abbrev))}" alt="${escapeAttr(row.team_abbrev)} logo" loading="lazy" decoding="async"></span>`:escapeHtml(row.team_abbrev || "FA")}</td><td>${escapeHtml(compactPos(row.position))}</td><td>${escapeHtml(row.age == null ? "—" : Math.floor(row.age))}</td><td>${escapeHtml(heightFromRow(row) || "—")}</td>${['overall','offense','defense'].map(key=>`<td>${compactRatingBar(playerFinderValue(row,key))}</td>`).join('')}<td>${injuryRiskBody(row.health_risk,row.injury_body)}</td><td>${row.upside_remaining==null?'—':playerEvidenceRing('Growth runway',row.upside_remaining,5,playerUpsideColor(row.upside_remaining),' / 5')}</td>${canFind?`<td><button type="button" class="ui-command" data-finder-trade="${escapeAttr(row.id)}" aria-label="Find trades for ${escapeAttr(row.name)}" ${!row.team_id || row.team_abbrev==='FA'?'disabled title="Free agents cannot be traded"':'title="Open Trade Finder with this player selected"'}>Find</button></td>`:''}</tr>`).join('');
  return `<table class="player-finder-table"><colgroup>${fields.map(([, ,width])=>`<col style="width:${width}px">`).join('')}</colgroup><thead><tr>${head}</tr></thead><tbody>${body || '<tr><td colspan="11" class="player-finder-empty">No players match these filters.</td></tr>'}</tbody></table>`;
}

function boxScoreModalBody(box) {
  const away = teamLabel(box.away_team);
  const home = teamLabel(box.home_team);
  return `<div class="box-score-pages" data-box-score-pages>
    <div class="box-score-page-bar player-page-bar"><span data-box-score-page-title>Team Stats</span><nav class="player-page-nav" aria-label="Box score pages">
      <button type="button" class="ui-command" data-box-score-page-step="-1" aria-label="Previous box score page" title="Previous page">‹</button>
      <button type="button" class="ui-command" data-box-score-page-step="1" aria-label="Next box score page" title="Next page">›</button>
      <span data-box-score-page-count aria-live="polite" aria-atomic="true">1/2</span>
    </nav></div>
    <section class="box-score-page" data-box-score-page="0" data-page-title="Team Stats" aria-label="Team statistics comparison">
      ${boxScoreTeamComparison(box, away, home)}
    </section>
    <section class="box-score-page" data-box-score-page="1" data-page-title="Player Box Score" aria-label="Player box score" hidden>
      <div class="box-score-matchup-grid">
        ${boxScoreTeamSheet(box, away, box.away_score, "Away")}
        ${boxScoreTeamSheet(box, home, box.home_score, "Home")}
      </div>
    </section>
  </div>`;
}

function boxScoreTeamLine(box, team) {
  return (box.team_lines || []).find(row => (row.team_abbrev || teamLabel(row.team_id)) === team) || {};
}

function boxScoreComparisonMetric(line, key, attemptsKey = null) {
  const read = field => line[field] !== null && line[field] !== undefined && line[field] !== "" && Number.isFinite(Number(line[field])) ? Math.max(0, Number(line[field])) : null;
  const value = read(key);
  if (!attemptsKey) return { value, count:value, attempts:null, text: value === null ? "—" : String(value), detail: "" };
  const attempts = read(attemptsKey);
  if (value === null || attempts === null) return { value:null, count:null, attempts:null, text:"—", detail:"" };
  const percent = attempts > 0 ? Math.min(100, value / attempts * 100) : 0;
  return { value:percent, count:value, attempts, text:`${Math.round(percent)}%`, detail:`${value}/${attempts}` };
}

function boxScoreTeamComparison(box, away, home) {
  const awayLine = boxScoreTeamLine(box, away);
  const homeLine = boxScoreTeamLine(box, home);
  // Black and silver logos need their dark color against the light card surface.
  const color = team => ["BKN", "SAS"].includes(team) ? "#000000" : TEAM_BRAND_COLORS[team]?.[0] || "#65737D";
  const awayColor = color(away);
  const homeColor = color(home);
  const team = (abbrev, score, venue) => {
    const name = dashboardTeamName(abbrev);
    const logo = teamLogoSrc(abbrev);
    const scoreMarkup = `<strong class="box-score-team-score">${escapeHtml(score ?? "—")}</strong>`;
    const logoMarkup = logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(`${name} logo`)}" />` : "";
    const nameMarkup = `<div><span>${venue}</span><h4>${escapeHtml(name)}</h4></div>`;
    const identity = `<div class="box-score-team-identity">${venue === "Home" ? logoMarkup + nameMarkup : nameMarkup + logoMarkup}</div>`;
    return `<div class="box-score-comparison-team${venue === "Home" ? " is-home" : ""}">
      ${venue === "Home" ? identity + scoreMarkup : scoreMarkup + identity}
    </div>`;
  };
  const metrics = [
    ["Field Goal %", "fgm", "fga", 160, 40], ["Three Point %", "fg3m", "fg3a", 80, 20], ["Free Throw %", "ftm", "fta", 80, 20],
    ["Turnovers", "turnovers", null, 40, 10], ["Rebounds", "rebounds", null, 100, 25], ["Assists", "assists", null, 60, 15], ["Steals", "steals", null, 30, 5], ["Blocks", "blocks", null, 30, 5],
  ];
  const rows = metrics.map(([label, key, attemptsKey, maximum, step]) => {
    const a = boxScoreComparisonMetric(awayLine, key, attemptsKey);
    const h = boxScoreComparisonMetric(homeLine, key, attemptsKey);
    // Each fixed axis uses 90% of its half, reserving space beyond its last tick.
    const width = value => (clampNumber(Number(value || 0) / maximum, 0, 1) * 90).toFixed(3);
    const track = (metric, side) => {
      const overflow = Number(attemptsKey ? metric.attempts : metric.count) > maximum;
      const attemptBar = attemptsKey ? `<span class="box-score-comparison-undertone" style="width:${width(metric.attempts)}%"></span>` : '';
      return `<i class="box-score-comparison-track is-${side}" title="${attemptsKey ? `${metric.count ?? '—'} made / ${metric.attempts ?? '—'} attempted` : `${metric.count ?? '—'} ${label.toLowerCase()}`} · fixed scale 0–${maximum}${overflow ? ' · exceeds scale' : ''}">${attemptBar}<b style="width:${width(metric.count)}%"></b>${overflow ? `<em class="box-score-comparison-overflow" aria-hidden="true">${side === 'away' ? '‹' : '›'}</em>` : ''}</i>`;
    };
    const tick = position => `<span class="box-score-scale-tick" style="left:${position}%"></span>`;
    const ticks = [tick(50), ...Array.from({length:maximum / step},(_item,index) => {const value=(index + 1)*step;return tick(50-value / maximum*45) + tick(50+value / maximum*45);})].join('');
    const scaleDescription = attemptsKey ? `Shooting counts: made / attempted; fixed scale 0–${maximum} per team` : `Fixed scale 0–${maximum} per team`;
    return `<div class="box-score-comparison-row" aria-label="${escapeAttr(`${label}: ${away} ${a.text}${a.detail ? ` (${a.detail})` : ""}, ${home} ${h.text}${h.detail ? ` (${h.detail})` : ""}; ${scaleDescription}`)}">
      <div class="box-score-comparison-value">${a.detail ? `<small>(${escapeHtml(a.detail)})</small>` : ""}<strong>${escapeHtml(a.text)}</strong></div>
      <h4 title="${escapeAttr(scaleDescription)}">${label}</h4>
      <div class="box-score-comparison-value is-home">${h.detail ? `<small>(${escapeHtml(h.detail)})</small>` : ""}<strong>${escapeHtml(h.text)}</strong></div>
      <div class="box-score-comparison-bars" aria-hidden="true">${track(a,'away')}${track(h,'home')}</div>
      <div class="box-score-comparison-scale" aria-hidden="true">${ticks}</div>
    </div>`;
  }).join("");
  return `<div class="box-score-team-comparison" style="--box-away-color:${awayColor};--box-home-color:${homeColor}"><header class="box-score-comparison-head"><div class="box-score-comparison-head-teams">${team(away, box.away_score, "Away")}${team(home, box.home_score, "Home")}</div></header>${rows}</div>`;
}

function wireBoxScorePages(root, modal) {
  const pages = [...root.querySelectorAll('[data-box-score-page]')];
  const showPage = index => {
    modal.boxScorePage = ((index % pages.length) + pages.length) % pages.length;
    pages.forEach((page, pageIndex) => { page.hidden = pageIndex !== modal.boxScorePage; });
    root.querySelector('[data-box-score-page-title]').textContent = pages[modal.boxScorePage].dataset.pageTitle;
    root.querySelector('[data-box-score-page-count]').textContent = `${modal.boxScorePage + 1}/${pages.length}`;
  };
  showPage(modal.boxScorePage || 0);
  root.querySelectorAll('[data-box-score-page-step]').forEach(button => button.addEventListener('click', () => {
    showPage(modal.boxScorePage + Number(button.dataset.boxScorePageStep));
    root.querySelector('.modal-body').scrollTop = 0;
  }));
}

function boxScoreTeamSheet(box, team, score, venueLabel) {
  const line = boxScoreTeamLine(box, team);
  const players = (box.player_lines || []).filter((row) => row.team_abbrev === team);
  const logo = teamLogoSrc(team);
  const teamName = dashboardTeamName(team);
  return `<section class="box-score-team-sheet" ${teamBrandStyle(team)}>
    <header class="box-score-team-head">
      <div class="box-score-team-identity">
        ${logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(`${teamName} logo`)}" />` : ""}
        <div><span>${escapeHtml(venueLabel)}</span><h4>${escapeHtml(teamName)}</h4></div>
      </div>
      <strong class="box-score-team-score">${escapeHtml(score ?? "—")}</strong>
    </header>
    <div class="box-score-team-totals">
      <span><small>FG</small><strong>${line.fgm !== undefined ? `${line.fgm}/${line.fga}` : "—"}</strong></span>
      <span><small>3PT</small><strong>${line.fg3m !== undefined ? `${line.fg3m}/${line.fg3a}` : "—"}</strong></span>
      <span><small>REB</small><strong>${line.rebounds ?? "—"}</strong></span>
      <span><small>AST</small><strong>${line.assists ?? "—"}</strong></span>
      <span><small>TO</small><strong>${line.turnovers ?? "—"}</strong></span>
    </div>
    ${boxScorePlayerTable(players)}
  </section>`;
}

function boxScorePlayerTable(players) {
  // Screen assists (screens that directly led to a teammate's basket) exist only in new-ratings games.
  const screens = players.some((row) => row.screen_assists !== undefined && row.screen_assists !== null);
  const headers = ["Player", "MIN", "PTS", "REB", "AST", ...(screens ? ["SAST"] : []), "STL", "BLK", "TO", "FG", "3PT", "FTM/FTA", "PF", "+/-"];
  return `<div class="box-score-player-table-wrap"><table class="box-score-player-table">
    <thead><tr>${headers.map((header) => `<th>${header}</th>`).join("")}</tr></thead>
    <tbody>${players.map((row) => row.minutes !== null && row.minutes !== undefined && Number(row.minutes) === 0
      ? `<tr class="box-score-dnp"><td>${escapeHtml(row.player_name || "Unknown")}</td><td class="box-score-dnp-cell" colspan="${headers.length - 1}"><span class="box-score-dnp-label">DNP</span></td></tr>`
      : `<tr>
      <td>${escapeHtml(row.player_name || "Unknown")}</td>
      <td>${escapeHtml(decimalNumber(row.minutes))}</td>
      <td>${escapeHtml(row.points ?? 0)}</td>
      <td>${escapeHtml(row.rebounds ?? 0)}</td>
      <td>${escapeHtml(row.assists ?? 0)}</td>
      ${screens ? `<td title="Screen assists: screens that directly led to a teammate's basket">${escapeHtml(row.screen_assists ?? 0)}</td>` : ""}
      <td>${escapeHtml(row.steals ?? 0)}</td>
      <td>${escapeHtml(row.blocks ?? 0)}</td>
      <td>${escapeHtml(row.turnovers ?? 0)}</td>
      <td>${row.fgm !== undefined ? `${escapeHtml(row.fgm)}/${escapeHtml(row.fga)}` : "—"}</td>
      <td>${row.fg3m !== undefined ? `${escapeHtml(row.fg3m)}/${escapeHtml(row.fg3a)}` : "—"}</td>
      <td>${row.ftm !== undefined && row.fta !== undefined ? `${escapeHtml(row.ftm)}/${escapeHtml(row.fta)}` : Number(row.minutes) === 0 ? "0/0" : "—"}</td>
      <td>${escapeHtml(row.personal_fouls ?? row.pf ?? (Number(row.minutes) === 0 ? 0 : "—"))}</td>
      <td title="${row.plus_minus === null || row.plus_minus === undefined ? 'Not tracked for this game' : 'Plus-minus from modeled five-player scoring stints'}">${row.plus_minus === null || row.plus_minus === undefined ? "—" : escapeHtml(signedNumber(row.plus_minus, 0))}</td>
    </tr>`).join("")}</tbody>
  </table></div>`;
}

async function openBoxScore(gameId, options = {}) {
  if (!gameId) return;
  try {
    const box = await action("box_score", { ...savePayload(), game_id: gameId });
    const gameIds = (options.gameIds || []).map(String);
    const requestedIndex = Number(options.gameIndex);
    const resolvedIndex = gameIds.length
      ? (Number.isInteger(requestedIndex) && requestedIndex >= 0 ? requestedIndex : Math.max(0, gameIds.indexOf(String(gameId))))
      : -1;
    state.modal = {
      kind: gameIds.length ? "playoffBoxScore" : "boxScore",
      title: `${teamLabel(box.away_team)} ${box.away_score} @ ${teamLabel(box.home_team)} ${box.home_score}`,
      subtitle: "",
      body: boxScoreModalBody(box),
      boxScorePage: Number(options.page) === 1 ? 1 : 0,
      gameIds,
      gameIndex: resolvedIndex,
      seriesId: options.seriesId || "",
    };
    renderModal();
  } catch (error) {
    showToast(error.message || String(error), true);
  }
}

async function openPlayoffSeriesBoxScore(seriesId) {
  const series = (state.data.playoffs?.series || []).find((row) => String(row.id) === String(seriesId));
  const gameIds = (series?.game_ids || []).map(String);
  if (!gameIds.length) return showToast("No games have been played in this series yet.");
  const gameIndex = gameIds.length - 1;
  await openBoxScore(gameIds[gameIndex], { gameIds, gameIndex, seriesId });
}

async function navigatePlayoffSeriesBoxScore(step) {
  if (state.modal?.kind !== "playoffBoxScore") return;
  const gameIds = state.modal.gameIds || [];
  const gameIndex = Number(state.modal.gameIndex || 0) + Number(step || 0);
  if (gameIndex < 0 || gameIndex >= gameIds.length) return;
  await openBoxScore(gameIds[gameIndex], {
    gameIds,
    gameIndex,
    seriesId: state.modal.seriesId || "",
    page: state.modal.boxScorePage || 0,
  });
}

function closeModal() {
  if(typeof acknowledgeClosedWantReminder==='function')acknowledgeClosedWantReminder();
  if (state.modal?.kind === "staffNegotiation" && state.modal.submitting) return;
  const postseasonBoundary = state.modal?.kind === "postseason" ? state.modal.postseasonBoundary : "";
  if (postseasonBoundary) {
    state.postseasonReviewedSave = state.currentSave;
    state.postseasonReviewedDate = postseasonBoundary;
    try { localStorage.setItem(postseasonReviewKey(postseasonBoundary), "1"); } catch {}
  }
  const refreshStaff = state.modal?.kind === "staffNegotiation" && state.modal.staffNeedsRefresh;
  if (state.modal?.kind === "freeAgentComparison") state.freeAgentCompareMode = true;
  state.modal = GameInterface.previousModal();
  renderModal();
  if (postseasonBoundary) window.CardBoard?.open("phase-playoffs-bracket");
  if(!state.modal && typeof maybeShowWantReminder==='function')maybeShowWantReminder();
  if (!state.modal) maybeOpenSeasonSlideshow();
  if (refreshStaff) refreshHome().catch(error => showToast(error.message || "Could not refresh coaching staff.", true));
}

function openSettingsModal() {
  // Organised in sections (user, 2026-11-24: "completely disorganized"): Game, Look, Slideshows, Help, Credits, each a
  // row with its label on the left and its control on the right; every choice is the standard long pill.
  const game = state.home?.game_settings || {};
  const onOff = (attr, on) => settingsPill("", [["off", "Off"], ["on", "On"]].map(([key, label]) => `<button type="button" ${attr}="${key}" aria-pressed="${(key === "on") === Boolean(on)}">${label}</button>`).join(""));
  const slideshows = seasonSlideshowMenuMarkup();
  state.modal = {
    kind: "dashboardSettings",
    title: "Settings",
    subtitle: "",
    body: `
      ${state.currentSave ? `<section class="settings-group">
        <h4>Game</h4>
        ${settingsRow("Coach rests my players", onOff("data-coach-rest-choice", typeof coachRestsPlayers === "function" && coachRestsPlayers()), "Off (default): you set the minutes and nobody is rested automatically; the blue zZ shows when your coach would rest a player. On: your coach rests players by the same rules as the AI coaches.")}
        ${settingsRow("Press conferences", onOff("data-press-choice", game.press_conferences_enabled), "Whether press conferences can interrupt the season.")}
      </section>` : ""}
      <section class="settings-group">
        <h4>Look</h4>
        ${layoutModeMenuMarkup()}
        ${boardThemeMenuMarkup()}
        ${typeof cardTransparencyMenuMarkup === "function" ? cardTransparencyMenuMarkup() : ""}
        ${typeof uiLookMenuMarkup === "function" ? uiLookMenuMarkup("font") + uiLookMenuMarkup("buttons") + uiLookMenuMarkup("motion") : ""}
      </section>
      ${soundMenuMarkup(onOff)}
      ${slideshows ? `<section class="settings-group"><h4>Season slideshows</h4>${slideshows}</section>` : ""}
      <section class="settings-group">
        <h4>Help</h4>
        <div class="settings-actions"><button type="button" data-replay-tutorial>Replay Tutorial</button><button type="button" data-interface-shortcuts>Keyboard shortcuts</button><button type="button" class="ui-command" data-report-issue>Report an Issue</button></div>
      </section>
      <section class="settings-group">
        <h4>Credits</h4>
        <div class="settings-actions"><a class="artwork-credits-link" href="/assets/game-art/CREDITS.md" target="_blank" rel="noopener">Artwork credits</a><button type="button" data-photo-credits>Photo and music credits</button></div>
      </section>
      <footer class="settings-foot"><button class="settings-return-button" data-return-save-selection>Back to Save Selection</button></footer>`,
  };
  renderModal();
}

// Photo credits (required by CC BY and CC BY-SA): every stock photo used for made-up staff and prospects, and every
// real photo used under a free licence, with author, licence and source. Real photos shown for reference only (ESPN
// college rosters, the coaches' association, USA Basketball, club sites) are counted by source, like NBA headshots.
// The AI-generated faces of fictional people (generated/manifest.json) are credited as one group.
const PHOTO_CREDIT_COLUMNS = [["photo", "", "Photo"], ["use", "Used for", "Sort by what the photo is used for"], ["subject", "Photo", "Sort by photo title"], ["author", "Author", "Sort by author"], ["licence", "Licence", "Sort by licence"]];

async function openPhotoCreditsModal() {
  let stock = {}, real = {}, generated = {};
  try {
    [stock, real] = await Promise.all(["/assets/headshots/stock/credits.json", "/assets/headshots/real/manifest.json"].map(url => fetch(url, {cache: "no-cache"}).then(response => response.json())));
  } catch (error) {
    showToast("Could not load the photo credits.", true);
    return;
  }
  try {
    generated = (await fetch("/assets/headshots/generated/manifest.json", {cache: "no-cache"}).then(response => response.json())) || {};
  } catch (error) {
    generated = {};
  }
  let arenas = {};
  try {
    arenas = (await fetch("/assets/arenas/credits.json", {cache: "no-cache"}).then(response => response.json())) || {};
  } catch (error) {
    arenas = {};
  }
  const generatedPeople = Object.keys(generated.faces || {}).length;
  const generatedImages = Object.values(generated.faces || {}).reduce((total, face) => total + (face.stages || []).length, 0);
  const rows = (stock.photos || []).map(photo => ({file: photo.file, use: photo.use, subject: photo.title, author: photo.author, authorUrl: photo.author_url, licence: photo.licence, licenceUrl: photo.licence_url, source: photo.source_url}));
  for (const photo of arenas.photos || []) rows.push({file: photo.file, use: `Arena background (${photo.team}), ${photo.edited}`, subject: photo.title, author: photo.author, licence: photo.licence, licenceUrl: photo.licence_url, source: photo.source_url});
  // Background music (assets/music/tracks.json): public domain, credited as a courtesy.
  let music = {};
  try { music = (await fetch("/assets/music/tracks.json", {cache: "no-cache"}).then(response => response.json())) || {}; } catch (error) { music = {}; }
  for (const track of music.tracks || []) rows.push({file: `assets/music/${track.file}`, use: `Background music, ${track.edited}`, subject: track.title, author: track.artist, licence: track.licence, licenceUrl: track.licence_url, source: track.source_url});
  const reference = {};
  for (const [kind, entries] of [["Real head coach", real.coaches], ["Real prospect", real.prospects]]) {
    for (const entry of Object.values(entries || {})) {
      if (entry.status !== "real_photo") continue;
      if (entry.licence) rows.push({file: entry.file, use: kind, subject: entry.name, author: entry.author || "Unknown", licence: entry.licence, licenceUrl: entry.licence_url, source: entry.file_page || entry.source_page});
      else {
        const site = entry.source_name || ({espn_college_roster: "ESPN college rosters", nbca_coach_page: "National Basketball Coaches Association"})[entry.source] || "Public sports pages";
        reference[site] = (reference[site] || 0) + 1;
      }
    }
  }
  const link = (text, url) => url ? `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text || "—")}</a>` : escapeHtml(text || "—");
  const head = PHOTO_CREDIT_COLUMNS.map(([key, label, title]) => key === "photo" ? `<th scope="col" class="photo-credit-face-col"><span class="sr-only">Photo</span></th>` : `<th scope="col" data-credit-col="${key}"><button type="button" data-credit-sort="${key}" title="${escapeAttr(title)}">${escapeHtml(label)}</button></th>`).join("");
  const body = rows.map((row, index) => `<tr data-credit-row data-sort-use="${escapeAttr(row.use || "")}" data-sort-subject="${escapeAttr(row.subject || "")}" data-sort-author="${escapeAttr(row.author || "")}" data-sort-licence="${escapeAttr(row.licence || "")}" data-order="${index}">
      <td class="photo-credit-face"><span class="player-headshot-frame"><img src="${escapeAttr(row.file)}" alt="" loading="lazy" decoding="async"></span></td>
      <td data-credit-col="use">${escapeHtml(row.use || "")}</td>
      <td data-credit-col="subject">${link(row.subject, row.source)}</td>
      <td data-credit-col="author">${link(row.author, row.authorUrl)}</td>
      <td data-credit-col="licence">${link(row.licence, row.licenceUrl)}</td>
    </tr>`).join("");
  const referenceText = Object.entries(reference).sort((a, b) => b[1] - a[1]).map(([site, count]) => `${escapeHtml(site)} (${count})`).join(", ");
  state.modal = {
    kind: "photoCredits",
    title: "Photo and music credits",
    subtitle: "",
    body: `<div class="photo-credits">
      ${generatedPeople ? `<p class="photo-credits-generated">Made-up coaches, staff, draft prospects and the players they become get AI-generated faces of fictional people first: no real person is depicted. They were made with OpenAI's image tool, with older photos of each person for later in their career (${generatedPeople} fictional people, ${generatedImages} portraits).</p>` : ""}
      <p>${generatedPeople ? "When those run out, made-up people get" : "Made-up coaches, staff and draft prospects use"} openly licensed photos of real people (CC0, public domain, CC BY, CC BY-SA), cut out and shown in greyscale; the photographers and licences are listed below. Real coaches and prospects use their own photos: the freely licensed ones are listed below too.</p>
      ${(arenas.photos || []).length ? `<p class="photo-credits-arenas">${escapeHtml(arenas.note || "")}</p>` : ""}
      ${referenceText ? `<p class="photo-credits-reference">Shown for reference only, like the NBA player headshots: ${referenceText}.</p>` : ""}
      <p class="photo-credits-count">${rows.length} credited photos.</p>
      <div class="photo-credits-scroll"><table class="photo-credits-table" aria-label="Photo credits"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
    </div>`,
  };
  renderModal();
}

function sortPhotoCredits(root, key) {
  const table = root.querySelector(".photo-credits-table");
  if (!table) return;
  const descending = table.dataset.sortKey === key && table.dataset.sortDir !== "desc";
  table.dataset.sortKey = key;
  table.dataset.sortDir = descending ? "desc" : "asc";
  const body = table.tBodies[0];
  const rows = [...body.rows].sort((a, b) => (a.dataset[`sort${key[0].toUpperCase()}${key.slice(1)}`] || "").localeCompare(b.dataset[`sort${key[0].toUpperCase()}${key.slice(1)}`] || "") || Number(a.dataset.order) - Number(b.dataset.order));
  if (descending) rows.reverse();
  rows.forEach(row => body.appendChild(row));
  table.querySelectorAll("[data-credit-col]").forEach(cell => cell.classList.toggle("is-sorted", cell.dataset.creditCol === key));
  table.querySelectorAll("th[data-credit-col]").forEach(th => th.dataset.creditCol === key ? th.setAttribute("aria-sort", descending ? "descending" : "ascending") : th.removeAttribute("aria-sort"));
}

// Settings rows: the label (with an optional "i" for the explanation) on the left, the control on the right.
// Settings > Sound (sound.js): on or off, how loud, and whether every button clicks.
function soundMenuMarkup(onOff) {
  const sound = globalThis.GameSound?.settings();
  if (!sound) return "";
  return `<section class="settings-group">
        <h4>Sound</h4>
        ${settingsRow("Sound", onOff("data-sound-choice", sound.on), "Results, news, deals and jobs that need you. Made in the game itself.")}
        ${settingsRow("Volume", `<div class="settings-slider"><input type="range" min="0" max="100" step="5" value="${sound.volume}" data-sound-volume aria-label="Sound volume"><output>${sound.volume}%</output></div>`)}
        ${settingsRow("Button clicks", onOff("data-sound-clicks", sound.clicks), "A soft click on every button.")}
        ${musicMenuRows(onOff)}
      </section>`;
}

// Settings > Sound: background music (music.js). Its own switch and volume; the track playing, with a skip button.
function musicMenuRows(onOff) {
  const music = globalThis.GameMusic?.settings();
  if (!music) return "";
  const track = globalThis.GameMusic.current();
  // The track playing and its skip button sit beside the switch (the Settings window has no room for another row).
  return `${settingsRow("Music", `<div class="settings-music">${onOff("data-music-choice", music.on)}<span class="settings-track" data-music-track>${track ? escapeHtml(track.title) : ""}</span><button type="button" class="settings-skip" data-music-skip>Next track</button></div>`, "Six free tracks. They are listed under Photo and music credits.")}
        ${settingsRow("Music volume", `<div class="settings-slider"><input type="range" min="0" max="100" step="5" value="${music.volume}" data-music-volume aria-label="Music volume"><output>${music.volume}%</output></div>`)}`;
}

function settingsRow(label, control, info = "") {
  const tip = String(info).replace(/"/g, "&quot;");
  return `<div class="settings-row"><span class="settings-label">${label}${info ? `<i class="g-info" tabindex="0" title="${tip}" aria-label="${tip}">i</i>` : ""}</span><div class="settings-control">${control}</div></div>`;
}

function settingsPill(label, buttons) {
  return `<div class="settings-pill" role="group"${label ? ` aria-label="${label}"` : ""}>${buttons}</div>`;
}

// Settings > Layout (branch sidebar-pages): the sidebar of pages (default) or the free-floating card board.
function layoutModeMenuMarkup() {
  const pages = globalThis.CardPages;
  if (!pages) return "";
  const current = pages.enabled() ? "pages" : "board";
  const buttons = [["pages", "Pages"], ["board", "Board"]].map(([key, label]) => `<button type="button" data-layout-mode-choice="${key}" aria-pressed="${key === current}">${label}</button>`);
  return settingsRow("Layout", settingsPill("Layout", buttons.join("")), "Pages: a sidebar of pages, each filling the screen. Board: the free-floating windows.");
}

function boardThemeMenuMarkup() {
  const current = boardTheme();
  const buttons = BOARD_THEMES.map(([key, label]) => `<button type="button" data-board-theme-choice="${key}" aria-pressed="${key === current}">${label}</button>`);
  return settingsRow("Board background", settingsPill("Board background", buttons.join("")));
}

function cardTransparencyMenuMarkup() {
  const value = cardTransparency();
  return settingsRow("Card transparency", `<div class="settings-slider"><input type="range" min="${CARD_CLEAR_MIN}" max="100" step="5" value="${value}" data-card-transparency aria-label="Card transparency"><output>${value}%</output></div>`);
}

function uiLookMenuMarkup(name) {
  const setting = UI_LOOK_SETTINGS[name];
  if (!setting) return "";
  const current = uiLook(name);
  const buttons = setting.options.map(([key, label]) => `<button type="button" data-ui-look="${name}" data-ui-look-choice="${key}" aria-pressed="${key === current}"${name === "font" ? ` class="ui-font-sample is-${key}"` : ""}${name === "buttons" ? ` class="ui-button-sample is-${key}"` : ""}>${label}</button>`);
  return settingsRow(setting.label, settingsPill(setting.label, buttons.join("")));
}

function seasonSlideshowMenuMarkup() {
  if (!state.currentSave) return "";
  const rows = seasonSlideshowsAvailable();
  if (!rows.length) return "";
  const buttons = rows.map(row => `<button type="button" data-season-slideshow="${escapeAttr(row.kind)}" data-season="${escapeAttr(row.season)}">${escapeHtml(row.label)}</button>`);
  return `<div class="settings-actions" role="group" aria-label="Season slideshows">${buttons.join("")}</div>`;
}

async function openIssueReport() {
  if (state.tutorial || state.busy) return;
  const report = GameFeedback.snapshot(state);
  state.modal = {
    kind: "issueReport", title: "Report an Issue", subtitle: "",
    report,
    body: `<form class="issue-report-form" data-issue-report-form>
      <label>Summary<input name="summary" maxlength="200" required /></label>
      <label>Steps to reproduce<textarea name="steps" maxlength="3000" rows="3"></textarea></label>
      <label>Expected result<textarea name="expected" maxlength="3000" rows="2"></textarea></label>
      <label>Actual result<textarea name="actual" maxlength="3000" rows="2"></textarea></label>
      <p class="issue-report-privacy">Nothing is uploaded. The download includes your notes, build and screen information, video status and recent action names. No saves, file paths, tokens or raw logs. Notes are included as written; avoid personal information.</p>
      <details><summary>Included diagnostics</summary><pre data-issue-diagnostics>${escapeHtml(JSON.stringify(report, null, 2))}</pre></details>
      <p data-issue-report-status role="status" aria-live="polite"></p>
      <button type="submit" class="ui-command">Download Issue Report</button>
    </form>`,
  };
  renderModal();
  els.modalRoot.querySelector('[name="summary"]')?.focus();
  const modal = state.modal;
  const runtime = await GameFeedback.runtime(apiHeaders);
  // Preserve typed notes and never reopen a dialog after a late response.
  if (state.modal !== modal) return;
  const metadata = GameFeedback.snapshot(state, runtime);
  modal.report.runtime = metadata.runtime;
  modal.report.runtime_available = metadata.runtime_available;
  els.modalRoot.querySelector("[data-issue-diagnostics]").textContent = JSON.stringify(modal.report, null, 2);
}

function downloadIssueReport(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const report = {...state.modal.report, notes: Object.fromEntries(["summary", "steps", "expected", "actual"].map(key => [key, form.elements.namedItem(key).value.slice(0, 3000)]))};
  const blob = new Blob([JSON.stringify(report, null, 2) + "\n"], {type: "application/json"});
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `nba-gm-issue-${report.created_at.replace(/[:.]/g, "-")}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  form.querySelector("[data-issue-report-status]").textContent = "Report download requested. Share the JSON file with the game's creator. A save backup is separate and optional.";
}

