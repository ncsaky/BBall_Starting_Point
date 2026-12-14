/* app-shell.js: drawing the app: the start screen, the multiplayer lobby, phase routing, the dashboard and its tabs, team colours. Split out of app.js (2026-11-30); loads after it, in index.html order. */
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
  clearSimNotices();
  window.SimRecap?.cancel();
  closeAllModals();
  globalThis.SeasonSlideshow?.close();
  render();
}

// Draw the game again with fresh numbers without costing the user their place: every scrolled list keeps its place and
// the focused control keeps its focus (found again by its id or first data- attribute). The end of a sim and the day
// clock's new day both draw this way (pass 2, 2026-12-13: the sim's end used to reset every list to the top).
function renderKeepingPlace() {
  // An element is known again by its tag and first class, counted in page order: a state class (is-still, is-active)
  // that a redraw adds or drops does not lose its place.
  const kind = (el) => `${el.tagName}.${String(el.className?.baseVal ?? el.className ?? "").trim().split(/\s+/)[0]}`;
  const scrollKey = (el, index) => `${kind(el)}#${index}`;
  const marks = new Map(), seen = new Map();
  for (const el of document.querySelectorAll("#app *, .pages-shell *")) {
    const k = kind(el), n = seen.get(k) || 0; seen.set(k, n + 1);
    if (el.scrollTop || el.scrollLeft) marks.set(scrollKey(el, n), [el.scrollTop, el.scrollLeft]);
  }
  const y = window.scrollY;
  const held = document.activeElement;
  let heldKey = "";
  if (held && held !== document.body && held.closest?.("#app, .pages-shell")) {
    const attr = held.id ? "" : [...held.attributes].find((a) => a.name.startsWith("data-"));
    heldKey = held.id ? `#${CSS.escape(held.id)}` : attr ? `${held.tagName.toLowerCase()}[${attr.name}="${CSS.escape(attr.value)}"]` : "";
  }
  render();
  if (heldKey) { try { document.querySelector(heldKey)?.focus({preventScroll: true}); } catch { /* the control is gone */ } }
  if (marks.size) {
    const again = new Map();
    for (const el of document.querySelectorAll("#app *, .pages-shell *")) {
      const k = kind(el), n = again.get(k) || 0; again.set(k, n + 1);
      const at = marks.get(scrollKey(el, n));
      if (at) { el.scrollTop = at[0]; el.scrollLeft = at[1]; }
    }
  }
  window.scrollTo(0, y);
}
globalThis.renderKeepingPlace = renderKeepingPlace;

function render() {
  const save = state.home?.save;
  applyPhaseRouting();
  if (state.view !== "dashboard" || !state.currentSave) window.CardBoard?.unmount();
  document.body.dataset.view = state.currentSave ? state.view : "startup";
  els.startupScreen.hidden = Boolean(state.currentSave);
  if (!state.currentSave) {
    window.AssistantGMPhone?.hide();
    renderStartup();
    window.StartupBackdrop?.sync();
    return;
  }
  els.startupScreen.hidden = true;
  window.StartupBackdrop?.sync();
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
  globalThis.DayClock?.mount();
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
    globalThis.PlayersTable?.wire?.(target);
    globalThis.HomeDepth?.wire?.(target);
    if (!phaseKind && state.data.freeagency) wireFreeAgencyMarket(target);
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

