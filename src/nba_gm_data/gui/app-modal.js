/* app-modal.js: the shared pop-up renderer (renderModal) and the player finder pop-up's wiring. Split out of app.js (2026-11-30); loads after it, in index.html order. */
function renderModal() {
  if (!els.modalRoot) return;
  GameInterface.modalWillRender(state.modal);
  if (!state.modal) {
    els.modalRoot.hidden = true;
    els.modalRoot.innerHTML = "";
    return;
  }
  if (["playerFinder", "leagueLeaders"].includes(state.modal.kind)) {
    state.modal.body = playerFinderModalBody();
  }
  els.modalRoot.hidden = false;
  const modalClass = state.modal.kind === 'teamWants' ? ' modal-team-wants' : state.modal.kind === 'waivers' ? ' modal-waivers' : ["playerFinder", "leagueLeaders", "freeAgentComparison"].includes(state.modal.kind)
    ? (["playerFinder", "leagueLeaders"].includes(state.modal.kind) ? " modal-wide modal-player-finder" : " modal-wide")
    : state.modal.kind === "draftProspect"
      ? " modal-fantasy-player modal-prospect-card"
    : ["fantasyPlayer", "dashboardPlayer", "freeAgentPlayer"].includes(state.modal.kind)
      ? " modal-fantasy-player"
    : state.modal.kind === "dashboardStaff"
      ? " modal-coach-card"
    : state.modal.kind === "tradeRoom"
      ? " modal-trade-room"
      : ["tradeOffers", "humanTradeOffers"].includes(state.modal.kind)
        ? ` modal-trade-offers${(state.modal.kind === "tradeOffers" && !state.modal.offers?.length) ? " is-empty" : ""}`
      : state.modal.kind === "photoCredits"
        ? " modal-settings modal-photo-credits"
      : state.modal.kind === "injuryStop"
        ? " modal-settings modal-injury-stop"
      : state.modal.kind === "gameTool"
        ? " modal-settings modal-game-tool"
      : ["dashboardSettings", "issueReport", "seasonSlideshows"].includes(state.modal.kind)
        ? " modal-settings modal-slideshows"
      : state.modal.kind === "playerTalk"
        ? " modal-player-talk"
      : state.modal.kind === "staffNegotiation"
        ? " modal-staff-negotiation"
      : state.modal.kind === "contractExtension"
        ? " modal-contract-extension"
      : state.modal.kind === "freeAgentNegotiation"
        ? " modal-free-agent-negotiation"
      : ["boxScore", "playoffBoxScore"].includes(state.modal.kind)
        ? (globalThis.GameNight ? " modal-box-score modal-game-night" : " modal-box-score")
      : state.modal.kind === "champion"
        ? " modal-champion"
      : ["tradeDeadline","postseason"].includes(state.modal.kind)
        ? " modal-box-score modal-trade-deadline"
      : state.modal.kind === "standings"
        ? " modal-standings"
      : state.modal.kind === "storylines"
        ? " modal-storylines"
      : state.modal.kind === "staffRoom"
        ? " modal-staff-room"
      : state.modal.kind === "draftPicks"
        ? " modal-draft-picks"
      : state.modal.kind === "faSigned"
        ? " modal-fa-signed"
      : state.modal.kind === "teamOutlook"
        ? " modal-team-outlook"
      : state.modal.kind === "teamPayroll"
        ? " modal-team-payroll"
      : state.modal.kind === "fitMap"
        ? " modal-fit-map"
        : "";
  const closeLabel = ["standings", "storylines", "staffRoom", "draftPicks", "faSigned", "teamOutlook", "teamPayroll", "fitMap", "teamWants", "waivers", "playerFinder", "leagueLeaders", "dashboardSettings", "gameTool", "injuryStop", "issueReport", "photoCredits", "seasonSlideshows"].includes(state.modal.kind) ? state.modal.title : state.modal.kind === "tradeDeadline" ? "Trade Deadline" : state.modal.kind === "tradeRoom"
    ? "Trade Room"
    : state.modal.kind === "dashboardStaff"
      ? "Coach Card"
    : state.modal.kind === "staffNegotiation"
      ? "Staff Negotiation"
    : state.modal.kind === "draftProspect"
      ? "Prospect Card"
    : ["fantasyPlayer", "dashboardPlayer", "freeAgentPlayer"].includes(state.modal.kind)
      ? "Player Card"
    : ["freeAgentNegotiation", "freeAgentComparison"].includes(state.modal.kind)
      ? "Free Agency"
    : ["boxScore", "playoffBoxScore"].includes(state.modal.kind)
      ? "Box Score"
      : ["tradeOffers", "humanTradeOffers"].includes(state.modal.kind)
      ? "Trade Offers"
      : state.modal.title || "";
  const isBoxScore = ["boxScore", "playoffBoxScore"].includes(state.modal.kind);
  const hasClipboardTitlebar = isBoxScore || ["standings", "storylines", "staffRoom", "draftPicks", "faSigned", "teamOutlook", "teamPayroll", "fitMap", "teamWants", "waivers", "playerFinder", "leagueLeaders", "tradeRoom", "tradeDeadline", "postseason", "champion", "staffNegotiation", "dashboardSettings", "gameTool", "injuryStop", "issueReport", "photoCredits", "seasonSlideshows", "tradeOffers", "humanTradeOffers"].includes(state.modal.kind);
  const closeControl = hasClipboardTitlebar
    ? `<button type="button" class="modal-close-icon card-board-control card-board-close" data-close-modal aria-label="Close ${closeLabel}" title="Close"><img src="/assets/window-icons/x.svg" alt="" aria-hidden="true"></button>`
    : `<button type="button" class="modal-close-icon" data-close-modal aria-label="Close ${escapeAttr(closeLabel)}" title="Close">×</button>`;
  const seriesNavigation = state.modal.kind === "playoffBoxScore"
    ? `<nav class="series-box-score-navigation" aria-label="Series games">
        <button type="button" data-playoff-box-step="-1" aria-label="Previous game" title="Previous game" ${state.modal.gameIndex <= 0 ? "disabled" : ""}>‹</button>
        <span>Game ${Number(state.modal.gameIndex || 0) + 1} / ${(state.modal.gameIds || []).length}</span>
        <button type="button" data-playoff-box-step="1" aria-label="Next game" title="Next game" ${state.modal.gameIndex >= (state.modal.gameIds || []).length - 1 ? "disabled" : ""}>›</button>
      </nav>`
    : "";
  els.modalRoot.innerHTML = `
    <div class="modal-shell${modalClass}" role="dialog" aria-modal="true" aria-label="${escapeAttr(state.modal.title || "Detail")}">
      <header class="modal-head${hasClipboardTitlebar ? " card-board-titlebar" : ""}">
        <div>
          ${hasClipboardTitlebar ? modalWindowMark(state.modal.kind) : ""}
          ${state.modal.subtitle ? `<p class="eyebrow">${escapeHtml(state.modal.subtitle)}</p>` : ""}
          <h3>${escapeHtml(state.modal.title || "Detail")}</h3>
        </div>
        ${seriesNavigation}
        ${closeControl}
      </header>
      <div class="modal-body">${state.modal.kind === "staffNegotiation" ? `<div class="staff-negotiation-content">${state.modal.body || ""}</div>` : state.modal.body || ""}</div>
    </div>`;
  if(typeof wireWantModal==='function')wireWantModal(els.modalRoot);
  if (state.modal.kind === "tradeOffers") {
    wireOfferButtons(els.modalRoot, state.modal.offers || []);
  }
  if (state.modal.kind === "humanTradeOffers") {
    els.modalRoot.querySelectorAll("[data-human-trade-accept]").forEach((button) => {
      button.addEventListener("click", () => respondHumanTrade(button.dataset.humanTradeAccept, "accept"));
    });
    els.modalRoot.querySelectorAll("[data-human-trade-reject]").forEach((button) => {
      button.addEventListener("click", () => respondHumanTrade(button.dataset.humanTradeReject, "reject"));
    });
  }
  if (["playerFinder", "leagueLeaders"].includes(state.modal.kind)) {
    wirePlayerFinderModal();
  }
  if (state.modal.kind === "fantasyPlayer") {
    els.modalRoot.querySelector("[data-fantasy-card-select]")?.addEventListener("click", (event) => {
      rememberFantasyBoardScroll();
      state.selectedFantasyPlayer = event.currentTarget.dataset.fantasyCardSelect || "";
      closeModal();
      renderDashboard();
    });
    els.modalRoot.querySelector("[data-fantasy-card-watch]")?.addEventListener("click", async (event) => {
      const playerId = event.currentTarget.dataset.fantasyCardWatch || "";
      await fantasyDraftToggleWatchlist(playerId);
      fantasyPlayerCard(playerId);
    });
  }
  if (state.modal.kind === "tradeRoom") {
    wireTradeRoom();
  }
  if (state.modal.kind === "tradeOffers" && typeof seenSimOfferNotices === "function") seenSimOfferNotices();
  if (state.modal.kind === "standings") wireStandingsPopup(els.modalRoot);
  if (state.modal.kind === "teamOutlook") globalThis.HomeDepth?.drawAhead(els.modalRoot);
  if (state.modal.kind === "fitMap") globalThis.FitMap?.mount(els.modalRoot);
  if (state.modal.kind === "teamPayroll") {
    const host = els.modalRoot.querySelector("[data-payroll-room]");
    if (globalThis.KeepBoth) globalThis.KeepBoth.mount(host, {chart: (deals) => globalThis.HomeDepth?.payrollWith(deals)});
    else globalThis.PayrollRoom?.mount(host, {planner: true});
  }
  // The staff room fills itself in (and again on coming back from a negotiation).
  if (state.modal.kind === "staffRoom") setStaffCardExpanded(true, els.modalRoot.querySelector("[data-staff-room-modal]"));
  if (state.modal.kind === "gameTool") {
    els.modalRoot.querySelectorAll("[data-coach-rest-choice]").forEach(button => button.addEventListener("click", async () => {
      const on = button.dataset.coachRestChoice === "on";
      button.parentElement.querySelectorAll("[data-coach-rest-choice]").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
      await setCoachRestsPlayers(on);
      document.dispatchEvent(new Event("game-tool-changed"));
    }));
    wireSimWatchSettings(els.modalRoot);
  }
  if (state.modal.kind === "dashboardSettings") {
    wireCoachRestToggles(els.modalRoot);
    wireSimWatchSettings(els.modalRoot);
    globalThis.DayClock?.wireSettings(els.modalRoot);
    els.modalRoot.querySelector("[data-report-issue]")?.addEventListener("click", openIssueReport);
    els.modalRoot.querySelector("[data-photo-credits]")?.addEventListener("click", openPhotoCreditsModal);
    els.modalRoot.querySelector("[data-return-save-selection]")?.addEventListener("click", returnToSaveSelection);
    els.modalRoot.querySelector("[data-settings-slideshows]")?.addEventListener("click", () => openSeasonSlideshowsModal());
    els.modalRoot.querySelector("[data-welcome-open]")?.addEventListener("click", () => {
      state.modal = null;
      renderModal();
      openWelcome().catch(error => showToast(error.message || "Could not open the Welcome.", true));
    });
    els.modalRoot.querySelectorAll("[data-tips-choice]").forEach(button => button.addEventListener("click", () => {
      const on = button.dataset.tipsChoice === "on";
      button.parentElement.querySelectorAll("[data-tips-choice]").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
      setTipsOn(on);
    }));
    els.modalRoot.querySelector("[data-tips-reset]")?.addEventListener("click", () => {
      resetPageTips();
      els.modalRoot.querySelectorAll("[data-tips-choice]").forEach(other => other.setAttribute("aria-pressed", String(other.dataset.tipsChoice === "on")));
      showToast("Page tips will show again the first time you open each page.");
    });
    els.modalRoot.querySelector("[data-replay-tutorial]")?.addEventListener("click", () => {
      state.modal = null;
      renderModal();
      startGameTutorial(true);
    });
  }
  if (state.modal.kind === "injuryStop") wireInjuryStopPicker(els.modalRoot);
  if (state.modal.kind === "photoCredits") {
    els.modalRoot.querySelectorAll("[data-credit-sort]").forEach(button => button.addEventListener("click", () => sortPhotoCredits(els.modalRoot, button.dataset.creditSort)));
    sortPhotoCredits(els.modalRoot, "use");
  }
  if (state.modal.kind === "issueReport") {
    els.modalRoot.querySelector("[data-issue-report-form]")?.addEventListener("submit", saveIssueReport);
  }
  if (state.modal.kind === "staffNegotiation") {
    els.modalRoot.querySelector("[data-staff-negotiation-form]")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      await submitDashboardStaffNegotiation();
    });
    const salary = els.modalRoot.querySelector("[data-staff-offer-salary]");
    salary?.addEventListener("input", () => {
      const maximum = Number(state.modal?.maxOffer || 0);
      const amount = Number(salary?.value || 0);
      salary?.setCustomValidity(amount > maximum + 0.001 ? `Maximum legal offer is ${money(maximum)}.` : "");
      updateStaffOfferInterest();
    });
    els.modalRoot.querySelector("[data-staff-offer-years]")?.addEventListener("input", () => updateStaffOfferInterest());
  }
  if (state.modal.kind === "contractExtension") wireExtensionNegotiationModal();
  if (isBoxScore) (globalThis.GameNight ? globalThis.GameNight.wire : wireBoxScorePages)(els.modalRoot, state.modal);
  if (state.modal.kind === "tradeDeadline") {
    const resume = state.modal.deadlineResume;
    els.modalRoot.querySelector('[data-enter-trade-deadline]')?.addEventListener('click', async () => {
      acknowledgeTradeDeadline(resume?.trade_deadline_confirmed || tradeDeadlineDate());
      closeAllModals();
      try { await openTradeRoomModal("builder"); } catch (error) { showToast(error.message || "Could not open trade tools.", true); }
    });
    els.modalRoot.querySelector('[data-sim-through-deadline]')?.addEventListener('click', async () => {
      acknowledgeTradeDeadline(resume?.trade_deadline_confirmed || tradeDeadlineDate());
      closeAllModals();
      // The prompt opens while the sim that reached the deadline is still finishing (playback, refresh); advance()
      // ignores a request made during that window, so wait for it to settle instead of silently doing nothing.
      try {
        if (!(await waitForSimulationIdle())) return showToast("The sim is still finishing. Try Sim to... again in a moment.", true);
        await advance(resume);
      } catch (error) { showToast(error.message || "Could not continue the sim.", true); }
    });
  }
  if (state.modal.kind === "postseason") {
    els.modalRoot.querySelector('[data-review-postseason]')?.addEventListener('click', () => {
      closeAllModals();
    });
  }
  if (state.modal.kind === "freeAgentPlayer") {
    els.modalRoot.querySelector("[data-fa-card-negotiate]")?.addEventListener("click", (event) => openFreeAgentNegotiation(event.currentTarget.dataset.faCardNegotiate || ""));
  }
  if (state.modal.kind === "freeAgentComparison") {
    els.modalRoot.querySelectorAll("[data-fa-comparison-card]").forEach((button) => button.addEventListener("click", () => freeAgentPlayerCard(button.dataset.faComparisonCard || "")));
    els.modalRoot.querySelectorAll("[data-fa-comparison-negotiate]").forEach((button) => button.addEventListener("click", () => openFreeAgentNegotiation(button.dataset.faComparisonNegotiate || "")));
  }
  wireDashboardPlayerCards(els.modalRoot);
  els.modalRoot.querySelectorAll("[data-dashboard-staff-card]").forEach(button => {
    button.addEventListener("click", () => dashboardCoachCard(button.dataset.dashboardStaffCard));
  });
  if (state.modal.kind === "playoffBoxScore") {
    els.modalRoot.querySelectorAll("[data-playoff-box-step]").forEach((button) => {
      button.addEventListener("click", () => navigatePlayoffSeriesBoxScore(Number(button.dataset.playoffBoxStep || 0)));
    });
  }
  els.modalRoot.querySelectorAll("[data-dashboard-team-jump]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!lookingAtAnotherTeam(button.dataset.dashboardTeamJump)) closeModal();
      await switchDashboardTeam(button.dataset.dashboardTeamJump || userTeam());
    });
  });
  GameInterface.modalDidRender();
  if (state.modal?.kind === "staffNegotiation" && state.modal.outcome) mountStaffNegotiationOutcome(state.modal);
}

function wirePlayerFinderModal() {
  const root=els.modalRoot;
  const finder=state.playerFinder;
  if (state.modal.scouting) return ScoutUpgrades.mount(root.querySelector("[data-scout]"), finder);
  root.querySelector("[data-start-scout]")?.addEventListener("click", () => {
    Object.assign(state.modal, {scouting: true, title: "Scout upgrades"});
    renderModal();
  });
  finder.filters ||= [];
  const redrawFilters=()=>{root.querySelector('[data-player-finder-filters]').innerHTML=playerFinderFiltersMarkup(); refreshPlayerFinderTable();};
  root.querySelector('[data-player-finder-name]')?.addEventListener('input',event=>{finder.name=event.target.value;refreshPlayerFinderTable();});
  root.querySelector('[data-player-finder-add]')?.addEventListener('click',()=>{
    finder.filters.push({field:'overall',operator:'>',value:''});redrawFilters();
    root.querySelector('.player-finder-filter:last-child [data-finder-field]')?.focus();
  });
  const filters=root.querySelector('[data-player-finder-filters]');
  filters?.addEventListener('change',event=>{
    if(!event.target.matches('[data-finder-field]')) return;
    const index=Number(event.target.closest('[data-finder-filter]').dataset.finderFilter), filter=finder.filters[index];
    filter.field=event.target.value;
    if(!playerFinderOperators(filter.field).includes(filter.operator)) filter.operator=playerFinderOperators(filter.field)[0];
    redrawFilters();root.querySelector(`[data-finder-filter="${index}"] [data-finder-field]`)?.focus();
  });
  filters?.addEventListener('input',event=>{
    if(!event.target.matches('[data-finder-value]')) return;
    finder.filters[Number(event.target.closest('[data-finder-filter]').dataset.finderFilter)].value=event.target.value;
    refreshPlayerFinderTable();
  });
  filters?.addEventListener('click',event=>{
    const row=event.target.closest('[data-finder-filter]');if(!row) return;
    const index=Number(row.dataset.finderFilter), filter=finder.filters[index];
    if(event.target.closest('[data-finder-remove]')) {
      finder.filters.splice(index,1);redrawFilters();
      (root.querySelector(`[data-finder-filter="${Math.min(index,finder.filters.length-1)}"] [data-finder-remove]`) || root.querySelector('[data-player-finder-add]'))?.focus();
    } else if(event.target.closest('[data-finder-operator]')) {
      const operators=playerFinderOperators(filter.field);filter.operator=operators[(operators.indexOf(filter.operator)+1)%operators.length];
      redrawFilters();root.querySelector(`[data-finder-filter="${index}"] [data-finder-operator]`)?.focus();
    }
  });
  const wrap=root.querySelector('#playerFinderTableWrap');
  wrap?.addEventListener('click',async event=>{
    const sort=event.target.closest('[data-finder-sort]');
    if(sort){const key=sort.dataset.finderSort;finder.sortDirection=finder.sortField===key?(finder.sortDirection==='asc'?'desc':'asc'):['player','team','position','height'].includes(key)?'asc':'desc';finder.sortField=key;refreshPlayerFinderTable();root.querySelector(`[data-finder-sort="${key}"]`)?.focus();return;}
    const row=event.target.closest('[data-finder-player]');if(!row) return;
    const player=finder.payload.rows.find(player=>player.id===row.dataset.finderPlayer);if(!player) return;
    if(event.target.closest('[data-finder-trade]')) {
      if(!player.team_id || player.team_abbrev==='FA') return;
      try {await openTradeRoomModal('finder',{targetTeam:player.team_abbrev,targetPlayerId:player.id});} catch(error){showToast(error.message || 'Could not open Trade Finder.',true);}
    } else await dashboardPlayerCard(player.id);
  });
  wrap?.addEventListener('keydown',event=>{
    if(event.target.matches('[data-finder-player]') && ['Enter',' '].includes(event.key)){event.preventDefault();void dashboardPlayerCard(event.target.dataset.finderPlayer);}
  });
  refreshPlayerFinderTable();
}

function refreshPlayerFinderTable() {
  const finder=state.playerFinder || {}, payload=finder.payload || {};
  const rows=filteredPlayerFinderRows(payload.rows || []);
  const count=document.getElementById('playerFinderCount');
  if(count) count.textContent=`${rows.length} / ${payload.rows?.length || 0} players`;
  const wrap=document.getElementById('playerFinderTableWrap');
  if(wrap){wrap.innerHTML=playerFinderTable(rows);wrap.scrollTop=0;}
}

function wireViewJumpButtons() {
  els.content.querySelectorAll("[data-view-jump]").forEach((button) => {
    button.addEventListener("click", async () => {
      state.view = button.dataset.viewJump || "dashboard";
      for (const navButton of els.nav.querySelectorAll("button")) navButton.classList.toggle("active", navButton.dataset.view === state.view);
      await ensureViewData(true);
      render();
      window.scrollTo({ top: 0, left: 0 });
    });
  });
}


