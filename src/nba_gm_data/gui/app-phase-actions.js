/* app-phase-actions.js: staff retention, phase-workspace wiring, fantasy draft actions, dashboard rotators. Split out of app.js (2026-11-30); loads after it, in index.html order. */
function staffRetentionDashboardWorkspace() {
  const room = state.data.staffRetention || {};
  const windowRow = room.window || {};
  const staff = room.staff || {};
  const candidates = room.market?.candidates || [];
  if (room.status !== "required") return `<div class="empty">No staff contract decision is pending.</div>`;
  const plans = windowRow.slot === "head_coach" && globalThis.CoachDesk;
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
        <p class="phase-prospect-name">Grade ${room.staff?.grade_range ? staffGradeText(room.staff) : plainNumber(room.staff_grade)}</p>
        ${plans ? CoachDesk.compareButton(staff.id || windowRow.staff_id) : ""}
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
        ${candidates.length ? table(["Name","Grade","Contract",""],candidates,candidate=>[
          html(`<button type="button" data-retention-candidate="${escapeAttr(candidate.id)}">${escapeHtml(candidate.name || "Candidate")}</button>${candidate.first_time_head_coach ? `<small class="retention-first-time">${escapeHtml(candidate.background || "First-time head coach")}</small>` : ""}`),
          html(`<span class="staff-grade-cell"><i><b style="${performanceBarStyle(Number(candidate.grade||0))}"></b></i>${candidate.grade_range ? staffGradeText(candidate) : draftMetric(candidate.grade)}</span>`),
          `${money(candidate.asking_salary_millions)} × ${candidate.asking_years || 1}`,
          html(`<span class="retention-actions">${plans ? `<button type="button" data-coach-compare="${escapeAttr(candidate.id)}">His plan</button>` : ""}<button type="button" data-retention-hire="${escapeAttr(candidate.id)}">Hire</button></span>`)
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
      const highFirst = ["now", "potential", "ceiling", "floor", "scouted"].includes(key);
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
        const centered = Math.max(0, ledger.scrollTop + rowRect.top - ledgerRect.top - (ledger.clientHeight - rowRect.height) / 2);
        // Whole rows only, so the order's rows stay level with the board's.
        ledger.scrollTop = rowRect.height > 0 ? Math.round(centered / rowRect.height) * rowRect.height : centered;
        state.draftLedgerScrollTop = ledger.scrollTop;
      });
    } else if (ledger) {
      // Same pick as before (a sort, a selection, a reload of the cards): keep the order where the user left it.
      ledger.scrollTop = Number(state.draftLedgerScrollTop || 0);
    }
    ledger?.addEventListener("scroll", () => { state.draftLedgerScrollTop = ledger.scrollTop; }, { passive: true });
    // The results table sorts by any heading and keeps its place.
    const summaryScroll = root.querySelector("[data-draft-summary-scroll]");
    if (summaryScroll && state.draftSummaryView) {
      const view = state.draftSummaryView;
      state.draftSummaryView = null;
      summaryScroll.scrollTop = view.top;
      if (view.focus) root.querySelector(view.focus)?.focus({preventScroll: true});
    }
    root.querySelectorAll("[data-draft-summary-sort]").forEach((button) => button.addEventListener("click", () => {
      const key = button.dataset.draftSummarySort || "pick";
      const current = state.draftSummarySort || { key: "pick", direction: "asc" };
      const highFirst = ["move", "age", "height"].includes(key);
      state.draftSummarySort = { key, direction: current.key === key ? (current.direction === "asc" ? "desc" : "asc") : (highFirst ? "desc" : "asc") };
      state.draftSummaryView = { top: summaryScroll?.scrollTop || 0, focus: `[data-draft-summary-sort="${key}"]` };
      renderDashboard();
    }));
    root.querySelectorAll("[data-draft-class]").forEach((button) => button.addEventListener("click", () => {
      state.draftClassTab = button.dataset.draftClass || "";
      renderDashboard();
    }));
    root.querySelectorAll("[data-draft-class-sort]").forEach((button) => button.addEventListener("click", () => {
      const key = button.dataset.draftClassSort || "pick";
      const current = state.draftClassSort || { key: "pick", direction: "asc" };
      const lowFirst = ["pick", "name", "league_rank", "scout_rank", "paid", "where"].includes(key);
      state.draftClassSort = { key, direction: current.key === key ? (current.direction === "asc" ? "desc" : "asc") : (lowFirst ? "asc" : "desc") };
      renderDashboard();
    }));
    requestAnimationFrame(alignDraftOrder);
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
      button.addEventListener("click", () => retentionCandidateCard(button.dataset.retentionCandidate));
    });
    root.querySelectorAll("[data-retention-hire]").forEach((button) => {
      button.addEventListener("click", () => replaceExpiringStaff(button.dataset.retentionHire));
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

// A replacement's name opens his card; only the Hire button, once confirmed, hires.
async function retentionCandidateCard(candidateId) {
  const candidates = state.data.staffRetention?.market?.candidates || [];
  const candidate = candidates.find((row) => row.id === candidateId);
  if (!candidate) return;
  const info = await action("coach_card", {...savePayload(), staff_id: candidate.id});
  if (!info) return;
  const portraitId = coachPortraitAssignments(candidates).get(staffIdentity(candidate));
  // The card's own reading of him, not the market row: it has the habits the engine uses (star workload, rotation
  // depth) and the "in close calls" lines. The market row's asking contract stays on top of it.
  const staff = {...candidate, ...info.staff};
  await openPlayerCardOnClipboard({key: `coach:${candidate.id}`, title: `${staffName(candidate)} · Coach Card`, kind: "coach",
    body: coachProfileCardMarkup(staff, portraitId, {...info, staff}, {candidate: true, context: "Candidate", strip: true})});
}

let retentionHiring = false;   // from the question until the hire is saved: a second click sends nothing
async function replaceExpiringStaff(candidateId) {
  const room = state.data.staffRetention || {};
  const candidate = (room.market?.candidates || []).find((row) => row.id === candidateId);
  if (retentionHiring || !candidate || !room.window) return;
  retentionHiring = true;
  try {
    const years = Number(candidate.asking_years || 1);
    const sure = await askConfirm(`Hire ${candidate.name} as ${staffRoleLabel(room.window.slot)} at ${money(candidate.asking_salary_millions)} a year for ${years} year${years === 1 ? "" : "s"}, replacing ${room.staff?.name || room.window.staff_name}?`,
      {title: "Hire replacement", confirmLabel: "Hire"});
    if (!sure) return;
    const offer = await action("negotiate_staff", {
      ...savePayload(),
      team: userTeam(),
      staff_id: candidate.id,
      slot: room.window.slot,
      salary_millions: candidate.asking_salary_millions,
      years: candidate.asking_years,
      seed: 7,
    });
    const terms = offer.negotiation || {};
    if (!terms.accepted) {
      showToast(terms.decision === "reject_budget" ? `${candidate.name}'s salary is over your staff budget.`
        : terms.decision === "reject_season_limit" ? terms.notes : `${candidate.name} declined the offer.`, true);
      return;
    }
    const hired = await action("hire_staff", { ...savePayload(), negotiation_id: terms.id });
    const applied = hired.status === "applied";
    showToast(applied ? `${candidate.name} hired` : hired.result?.notes || rowLabel(hired.status), !applied);
    await refreshHome();
  } finally {
    retentionHiring = false;
  }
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

