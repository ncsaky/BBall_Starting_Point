/* app-clipboard.js: phase windows (clipboard cards), the draft night playback, the free-agency room and its panels, waivers, signing cards. Split out of app.js (2026-11-30); loads after it, in index.html order. */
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
  // The market days ending closes free agency's bidding, not signings: from late summer through the season anyone
  // still unsigned can be signed (the sidebar's Free agents tool).
  const later = ["offseason", "training_camp", "preseason", "regular_season"].includes(String(state.home?.save?.phase || ""));
  const over = !later && room.phase !== "re_signing" && room.state?.status === "completed";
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
  // The decisions of June (options, qualifying offers) are made on Home's depth chart (UI notes Dec 11).
  if (kind === "free_agency" && state.data.freeagency) {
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
    // Cards with a set size are not measured: a measure here lays out the whole page, about 100 ms at the end of every
    // sim for the free-agent cards alone (pass 3, 2026-12-14).
    const measurements = definitions.map(([name, selector, title]) => {
      const panel = seed.querySelector(selector);
      const sized = `${phase}-${name}` in CLIPBOARD_FIXED_CARD_SIZES || (phase === "playoffs" && name === "bracket") || (phase === "draft" && name === "lottery");
      const rect = sized ? null : panel?.getBoundingClientRect();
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
      } else if (phase === "cutdown" && (active || rosterView)) {
        // The roster is open now and only still on its way (the window loads it as it opens).
        card.innerHTML = `<div class="empty" role="status">Loading roster…</div>`;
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
      // The market and the wire outside free agency: the sidebar's Free agents tool opens them on a page of their own
      // (card-pages.js "free-agents"), whenever you can sign someone.
      const toolCard = phase === "free_agency" && !active && ["market", "wire"].includes(name) && (!legal.size || legal.has("free_agent_signings"));
      cards.push({id:`phase-${phase}-${name}`, title: title2, card, width:cardWidth, height:cardHeight, sizingKey, locked, galleryVisible:(active || archiveBracket || rosterView || toolCard) && Boolean(panel), mandatory:["staff_retention", "cutdown"].includes(phase) && !(rosterView && !required), required:required && Boolean(panel), measured:Boolean(panel), phaseActive:(active || rosterView) && Boolean(panel)});
    }
    seed.remove();
  }
  // Set The Roster is not a window any more: its options and extensions are on Home's depth chart (home-depth.js).
  return cards;
}

function clipboardLockedCards() {
  const legal = clipboardLegalActions();
  const locks = {};
  if (!legal.has("trades") && !legal.has("draft_trades")) {
    for (const id of ["trade-builder", "trade-finder", "league-block", "team-block", "team-wants"]) locks[id] = true;
  }
  if (!legal.has("advance") || isClipboardPhase(dashboardPhaseKind())) locks.week = true;
  if (!legal.has("staff_changes")) locks.staff = true;
  // On pages this card is the Players table (roster, stats, contracts), open in every phase; its minutes are not
  // offered while no games are played.
  if (dashboardPhaseKind() === "fantasy_draft" && !globalThis.CardPages?.enabled?.()) locks.minutes = true;
  return locks;
}

async function openClipboardWindow(view) {
  if (state.view !== "dashboard") {
    state.view = "dashboard";
    await ensureViewData();
    render();
  }
  if (view === "calendar") {
    // Pages layout: the month calendar is on Home > Today (the Schedule page is gone, 2026-12-07).
    if (globalThis.CardPages?.enabled?.()) globalThis.CardPages.go?.("home");   // the month calendar is on Today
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
  // Staff has no page of its own: hiring and firing is a pop-up (user, 2026-12-07).
  if (view === "staff" && document.documentElement?.dataset?.layout === "pages") return openStaffRoomModal();
  const cardId = {"staff":"staff", "draft":"prospects"}[view];
  if (cardId) {
    window.CardBoard?.open(cardId);
    window.CardBoard?.expand(cardId);
  }
}

function renderProspectBoard(target = els.content, options = {}) {
  // A sort pressed while the last board stands in for today's sorts that board, not an empty one.
  const draft = options.draft || state.data.draft || (state.lastProspectBoard?.save === state.currentSave ? state.lastProspectBoard.draft : null) || {};
  const rows = draftBoardRows(draft.draft_board);
  target.classList.toggle("season-prospects-expanded", Boolean(options.clipboard));
  const home = Boolean(options.clipboard && globalThis.CardPages?.enabled?.());
  target.innerHTML = home ? homeProspectsPanel(rows) : options.clipboard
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
    // The board last loaded for this save is shown while today's is on its way (the order moves little in a day), so
    // the card scrolled into view after a sim shows a board at once instead of 3 s of "Loading" (pass 2, 2026-12-14).
    const last = state.lastProspectBoard?.save === state.currentSave ? state.lastProspectBoard.draft : null;
    if (last && !card.querySelector(".hpros-cell")) renderProspectBoard(card, {clipboard:true, draft:last});   // not over a board already drawn
    else if (!last) card.innerHTML = `<div class="season-prospects-expanded-loading">Loading prospect board...</div>`;
    // While a save opens the team is not known yet and the loaded data is about to be cleared: Home is drawn again
    // once the save is open, and the board asks then. Asking now made the server build it twice (LOAD-SPEED).
    if (state.hydrating || !state.home) return;
    // The board is asked for when the card comes into view: every sim emptied it, and the card on a Home screen
    // scrolled out of sight (or a page not shown) rebuilt the whole draft board straight after, about 5 s of the game's
    // time while the GM was opening whatever came next (pass 2, 2026-12-13).
    if (typeof IntersectionObserver === "function" && !card.dataset.boardSeen) {
      if (card.dataset.boardWaiting) return;
      card.dataset.boardWaiting = "1";
      const sight = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        sight.disconnect();
        delete card.dataset.boardWaiting;
        card.dataset.boardSeen = "1";
        if (card.isConnected && card.classList.contains("season-prospects-expanded")) setProspectsCardExpanded(true, card);
      });
      sight.observe(card);
      return;
    }
    try {
      const currentSave = state.currentSave;
      state.data.draft = await action("draft_room", {...savePayload(), team:userTeam(), seed:7});
      if (state.currentSave === currentSave && state.data.draft) state.lastProspectBoard = {save:currentSave, draft:state.data.draft};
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
  // Home's prospect cells keep the Your draft picks button in their heading.
  root.querySelectorAll("[data-hpros-picks]").forEach(button => {
    if (button.dataset.picksWired) return;
    button.dataset.picksWired = "true";
    button.addEventListener("click", () => openDraftPicksModal());
  });
  root.querySelectorAll("[data-season-prospect-sort]").forEach(button => button.addEventListener("click", () => {
    state.dashboardProspectSort = nextSeasonProspectSort(button.dataset.seasonProspectSort);
    const panel = button.closest(".season-prospects-panel");
    // The full board (the card's panel, expanded) is redrawn as the full board, not cut back to the six-row card.
    if (panel?.classList.contains("season-prospects-expanded")) return renderProspectBoard(panel, {clipboard:true});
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
  // One press makes one pick: a second press while the first is on its way is ignored (pass 2, 2026-12-13).
  if (state.draftSimPending || state.draftPlaybackRunning) return;
  state.draftSimPending = true;
  try {
    const result = await action("draft_apply_current", {
      ...savePayload(),
      team: userTeam(),
      seed: 7,
      prospect_id: state.selectedDraftProspect,
    });
    showToast(`Draft pick: ${result.status}`);
    if (result.status === "blocked" && result.notes) showToast(result.notes, true);
    // The pick shows at once; Home and the roster (they gain the rookie) are fetched after it, not before.
    await showDraftRoom(result.room, {userPick: result.status === "applied"});
  } finally {
    state.draftSimPending = false;
  }
}

async function draftRevealLottery() {
  const result = await action("draft_reveal_lottery", { ...savePayload(), team: userTeam(), seed: 7 });
  if (result.status !== "revealed" || !result.room) {
    showToast(result.notes || "The lottery could not be revealed.", true);
    return;
  }
  state.data.draft = result.room;
  state.draftPresentationStage = "reveal";
  if (result.first_viewing) forgetLotteryReveal(result.room);
  await runLotteryReveal();
}

async function draftEnterNight() {
  if (state.lotteryRevealRunning) return;
  state.draftPresentationStage = "draft";
  await advance({draft_enter:true});
}

// A room that came back "slim" (an AI team's pick: only the order, the clock and who is gone) is laid over the room the
// page holds, so the board's scouting columns are not sent and rebuilt after every pick.
function mergeDraftRoom(room) {
  if (!room?.slim) return room;
  const previous = state.data.draft || {};
  const gone = new Map((room.drafted_prospects || []).map(row => [String(row.prospect_id), row]));
  const entries = (previous.draft_board?.entries || []).map(entry => {
    const hit = gone.get(String(entry.prospect?.id || entry.prospect_id || ""));
    return hit ? {...entry, draft_status:"drafted", selected_pick:hit.selected_pick, selected_team:hit.selected_team} : entry;
  });
  const {drafted_prospects, slim, ...rest} = room;
  return {...previous, ...rest, draft_board:{...(previous.draft_board || {}), entries}};
}

async function draftSim(actionName) {
  // One press, one request: a second press (or the key) while this one is working is ignored.
  if (state.draftSimPending || state.draftPlaybackRunning) return;
  state.draftSimPending = true;
  try {
    const slim = Boolean(state.data.draft?.draft_board?.entries?.length);
    const wasOnClock = Boolean(state.data.draft?.current_pick_is_user_owned);
    const newsBefore = (state.data.draft?.trade_news || []).length;
    const result = await action(actionName, { ...savePayload(), team: userTeam(), seed: 7, ...(slim ? {slim_room: true} : {}) });
    const room = mergeDraftRoom(result.room);
    const appliedCount = Number(result.result?.applied_count ?? (result.status === "applied" ? 1 : 0));
    const events = result.result?.presentation_events || [];
    if (events.length) {
      await playDraftSimulation(room, events, appliedCount);
      return;
    }
    showToast(`Draft sim: ${appliedCount} pick${appliedCount === 1 ? "" : "s"}`);
    await showDraftRoom(room, {wasOnClock, newsBefore});
  } finally {
    state.draftSimPending = false;
  }
}

// Show the room the server just returned without rebuilding the page: the board and the order are replaced in place,
// the footer and the sidebar heading are redrawn, and nothing is fetched first. Only a change the whole page shows (the
// draft finishing, your own pick, you coming on the clock, a draft-night trade) redraws Home.
async function showDraftRoom(room, options = {}) {
  state.view = "dashboard";
  const wasOnClock = options.wasOnClock ?? Boolean(state.data.draft?.current_pick_is_user_owned);
  const newsBefore = Number(options.newsBefore ?? (state.data.draft?.trade_news || []).length);
  state.data.draft = room;
  const complete = room?.state?.status === "completed" || !room?.current_selection?.selection;
  const onClockChanged = Boolean(room?.current_pick_is_user_owned) !== wasOnClock;
  // The sidebar's list can be redrawn in place when the page offers it (CardPages.refreshProgress); without it, a change of
  // who is on the clock redraws Home (after the pick is on screen).
  const railInPlace = typeof window.CardPages?.refreshProgress === "function";
  const wholePage = options.userPick || options.trades || (room?.trade_news || []).length > newsBefore || (onClockChanged && !railInPlace);
  if (!room?.state || complete || !document.querySelector('[data-board-window="phase-draft-board"] .draft-night-board')) {
    // The draft is over (or the board is not on this page): the footer and heading say so now, not after Home has been
    // fetched (a finished draft still offered "Sim pick" and "Finish draft" for the seconds that took).
    if (room?.state) refreshDraftDock();
    await refreshDashboardAfterPhaseMutation("draft", room);
    return;
  }
  updateDraftPlaybackCard();
  refreshDraftDock();
  // Your own pick, a draft-night trade, or the clock reaching you: Home and the roster are fetched after the pick is on
  // screen, and the buttons are free meanwhile.
  if (wholePage) refreshHomeAfterDraftPick().catch(error => console.warn("Home could not be refreshed after the pick", error));
}

async function refreshHomeAfterDraftPick() {
  const save = state.currentSave, team = state.dashboardTeam || userTeam();
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const home = await action("home", savePayload());
  const dash = await action("team_dashboard", { ...savePayload(), team });
  if (state.currentSave !== save) return;
  state.home = home;
  state.data.dashboard = dash;
  if (team === userTeam()) state.data.statusDashboard = dash;
  // The next press redraws the page anyway; do not draw over a pick that is already on its way.
  if (state.draftSimPending || state.draftPlaybackRunning) return;
  if (dashboardPhaseKind() !== "draft") { await refreshHome(); return; }
  renderDashboard();
}

// The footer's buttons and the sidebar heading, redrawn where they are (the click handlers are delegated). The focused
// button keeps focus by its id.
function refreshDraftDock() {
  const box = document.querySelector(".card-board-phase-actions:not(.talk-dock)");
  const markup = (window.CardPages?.enabled?.() && window.GameProgress?.dockMarkup()) || clipboardPhaseCommands();
  if (box && markup) {
    const focusId = document.activeElement && box.contains(document.activeElement) ? document.activeElement.id : "";
    box.innerHTML = markup;
    if (focusId) box.querySelector(`#${CSS.escape(focusId)}`)?.focus({preventScroll: true});
  }
  const heading = document.querySelector(".pages-sidebar .progress-phase");
  const head = window.GameProgress?.topMarkup?.();
  if (heading && head) heading.outerHTML = head;
  window.CardPages?.refreshProgress?.();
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
  const wasOnClock = Boolean(state.data.draft?.current_pick_is_user_owned);
  const newsBefore = (state.data.draft?.trade_news || []).length;
  try {
    // The first frame is the board as it stood before these picks: shown at once (the Skip button comes with it),
    // not after Home and the roster have been fetched.
    state.view = "dashboard";
    state.data.draft = GameSimulation.draftPlaybackFrame(finalRoom, events, 0);
    updateDraftPlaybackCard();
    setBusy(true);
    const pace = GameSimulation.reducedMotion() ? 160 : 430;
    for (const event of events) {
      // Skip jumps straight to the final room; the trade alerts still appear once.
      if (state.draftPlaybackSkip) break;
      if (event.type === "trade") {
        globalThis.GameSound?.play("news");
        await showTradeAlerts();
        continue;
      }
      if (event.type !== "pick") continue;
      const frameStart = performance.now();
      revealedPicks += 1;
      globalThis.GameSound?.play("pick");
      state.draftPlaybackReveal = event;
      state.data.draft = GameSimulation.draftPlaybackFrame(finalRoom, events, revealedPicks);
      updateDraftPlaybackCard();
      // Each pick holds the screen for the same time however long drawing it took.
      await GameSimulation.wait(Math.max(60, pace - (performance.now() - frameStart)));
    }
    await showTradeAlerts();
    showToast(`Draft sim: ${appliedCount} pick${appliedCount === 1 ? "" : "s"}`);
  } finally {
    state.draftPlaybackSkip = false;
    state.data.draft = finalRoom;
    state.draftPlaybackRunning = false;
    state.draftPlaybackReveal = null;
    state.busyDepth = Math.max(0, state.busyDepth - 1);
    setBusy(state.busyDepth > 0 || state.hydrating);
    window.AssistantGMPhone?.setDraftPlaybackActive?.(false);
    // The last frame, then the footer and the sidebar for where the draft now stands (they said "Pick 1 is up" and
    // "Sim to my pick" at the first pick). The whole page is drawn again only when the draft finished, you are on the
    // clock, or a draft-night trade moved picks.
    await showDraftRoom(finalRoom, {wasOnClock, newsBefore, trades: draftTradeNotices.length > 0});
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
    if (state.draftPlaybackRunning) setBusy(true);
    return;
  }
  const scroll = boardPanel.querySelector("[data-draft-board-scroll]");
  const view = {top: scroll?.scrollTop || 0, left: scroll?.scrollLeft || 0};
  boardPanel.replaceWith(nextBoard);
  const nextScroll = nextBoard.querySelector("[data-draft-board-scroll]");
  if (nextScroll) { nextScroll.scrollTop = view.top; nextScroll.scrollLeft = view.left; }
  if (orderPanel && nextOrder) orderPanel.replaceWith(nextOrder);
  // Wire only what was just drawn: wiring the whole canvas again stacked a second click handler on every other card's
  // prospect names with each pick.
  wireDashboardPhaseWorkspace("draft", nextBoard);
  if (orderPanel && nextOrder) wireDashboardPhaseWorkspace("draft", nextOrder);
  if (state.draftPlaybackRunning) setBusy(true);
}

async function draftAdvanceStage() {
  const result = await action("advance_save", { ...savePayload(), next_event: true, seed: 7, interactive: true });
  state.home = result.home;
  clearViewCaches();
  applyPhaseRouting();
  await ensureViewData(true);
  render();
  showToast(`Advanced to ${formatDashboardShortDate(state.home?.save?.current_date) || "the next stage"}`);
  // PASS61: contract results and calls that came on the way (this advance has no live updates): one notice each.
  if (result.contract_alerts?.length && typeof showSimTalkNotices === "function") showSimTalkNotices(result.contract_alerts);
}

function renderFreeAgency() {
  const room = state.data.freeagency || {};
  const { exclusive, completed, open } = freeAgencyRoomState(room);
  ensureFreeAgencySelection(room);
  // The standalone view has no card-board toolbar, so it carries its own day controls (same ids and actions).
  const controls = exclusive
    ? `<button type="button" class="ui-command" id="reSignAdvanceDay">Advance Exclusive Day</button><button type="button" class="ui-command" id="reSignOpenMarket">Open Free Agency</button>`
    : completed ? `<button type="button" class="ui-command" id="faAdvanceStage">Advance To Next Phase</button>`
      : open && room.phase === "free_agency" ? `<button type="button" class="ui-command" id="faAdvanceDay">Sim FA Day</button><button type="button" class="ui-command" id="faAdvanceEnd">Sim To End</button>` : "";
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
  const wires = root.matches?.("[data-free-agency-wire]") ? [root] : [...root.querySelectorAll("[data-free-agency-wire]")];
  // The waivers under the wire: its button opens the waiver window; the list loads after the page draws.
  wires.forEach((panel) => panel.querySelectorAll("[data-open-waivers]").forEach((button) => button.addEventListener("click", openWaiverRoom)));
  if (wires.length && typeof loadFreeAgencyWaivers === "function") setTimeout(loadFreeAgencyWaivers, 0);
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
  // A rival's offer sheet for one of your restricted free agents: Match or Pass, at the top of the market.
  panel.querySelectorAll("[data-offer-sheet-match]").forEach((button) => button.addEventListener("click", () => decideOfferSheet(button.dataset.offerSheetMatch || "", true)));
  panel.querySelectorAll("[data-offer-sheet-pass]").forEach((button) => button.addEventListener("click", () => decideOfferSheet(button.dataset.offerSheetPass || "", false)));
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
  // The "show for each player" tick boxes (app-free-agency.js): any number at once, for the whole market.
  panel.querySelectorAll("[data-fa-view]").forEach((button) => button.addEventListener("click", () => {
    const view = button.dataset.faView;
    const shown = freeAgencyShownViews();
    state.freeAgentViews = shown.includes(view) ? shown.filter((id) => id !== view) : [...shown, view];
    refresh(`[data-fa-view="${view}"]`);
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
  panel.querySelector("[data-fa-snt-salary]")?.addEventListener("change", (event) => freeAgencySignAndTradeTerm("salary", event.target.value));
  panel.querySelector("[data-fa-snt-years]")?.addEventListener("change", (event) => freeAgencySignAndTradeTerm("years", event.target.value));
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
    const released = await action(buyout ? 'buyout_player' : 'waive_player', {...savePayload(), player_id: p.id});
    if (released?.closed_offers?.length) showToast(`${p.name} released. ${released.closed_offers.join(' ')}`);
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
