/* app-draft-offseason.js: the draft and lottery, the offseason stops, checklist and Set The Roster. Split out of app.js (2026-11-30); loads after it, in index.html order. */
function draftDashboardWorkspace() {
  const draft = state.data.draft || {};
  const current = draft.current_selection || {};
  const selection = current.selection || {};
  const prospect = current.prospect || {};
  const status = draft.state?.status || "in_progress";
  const locked = status === "locked_until_draft";
  const completedDraft = !state.draftPlaybackRunning && (status === "completed" || (!current.selection && (draft.draft_timeline || []).length > 0));
  syncDraftPresentationStage(draft, locked);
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
            <div><h4>${escapeHtml(draft.year || "")} Draft Summary</h4><p>${escapeHtml((draft.draft_timeline || []).length)} picks</p></div>
            ${draftClassTabs(draft, true)}
          </div>
          ${draftClassShown(draft, true) ? draftClassTable(draftClassShown(draft, true)) : completedDraftSummary(draft.draft_timeline || [])}
        </section>
        <aside class="draft-ledger-column">
          <section class="draft-ledger-panel draft-trade-recap-panel">
            <div class="draft-panel-head"><div><h4>Draft-Night Trades</h4><p>${escapeHtml(draftTradeCount(draft.trade_recap || draft.trade_news || []))}</p></div></div>
            ${completedDraftTradeRecap(draft.trade_recap || draft.trade_news || [])}
            ${draftYourPicks(draft)}
          </section>
        </aside>` : draftClassShown(draft, false) ? `<section class="draft-prospect-panel draft-summary-panel">
          <div class="draft-panel-head"><div><h4>Your past classes</h4></div>${draftClassTabs(draft, false)}</div>
          ${draftClassTable(draftClassShown(draft, false))}
        </section>
        <aside class="draft-ledger-column"><section class="draft-ledger-panel">${draftYourPicks(draft)}</section></aside>` : `<section class="draft-prospect-panel draft-night-board" aria-label="Draft-night prospect board">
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
            ${(draft.draft_classes || []).length ? `<button type="button" class="ui-command draft-class-open" data-draft-class="${escapeAttr(draft.draft_classes[0].year)}">${String(draft.draft_classes[0].year) === String(Number(draft.year) - 1) ? "Last year's class" : "Past classes"}</button>` : ""}
            <label class="draft-board-filter"><span>Show</span><select id="draftBoardFilter" aria-label="Prospect availability filter"><option value="available" ${state.draftBoardFilter === "available" ? "selected" : ""}>Available</option><option value="all" ${state.draftBoardFilter === "all" ? "selected" : ""}>All prospects</option></select></label>
          </header>
          ${draftPickStage(draft, freshPick)}
          ${globalThis.draftScoutMarkup?.(draft) || ""}
          ${(draft.trade_news || []).length ? `<div class="draft-news-strip"><strong>Breaking:</strong> ${escapeHtml((draft.trade_news || []).map((item) => item.headline || textValue(item)).join(" · "))}</div>` : ""}
          ${draftProspectBoard(visibleBoard, userOnClock, state.selectedDraftProspect, freshPick, current.selection ? currentPick : 0)}
        </section>
        <aside class="draft-ledger-column">
          <section class="draft-ledger-panel draft-order-ledger-panel"${Number(state.draftRowHeight) > 0 ? ` style="--draft-row-h:${Number(state.draftRowHeight)}px"` : ""}>
            <div class="draft-panel-head"><div><h4>Draft Order</h4><p>${escapeHtml((draft.previous_picks || []).length)} of ${escapeHtml(draft.state?.total_picks || (draft.draft_timeline || []).length)} made</p></div></div>
            ${globalThis.draftOffersMarkup?.(draft) || ""}
            <div class="draft-order-spacer" data-draft-order-spacer aria-hidden="true" style="height:${Number(state.draftOrderGap) || 0}px"></div>
            ${draftPickTimeline(draft.draft_timeline || [], freshPick)}
            ${draftYourPicks(draft)}
          </section>
        </aside>`}
      </div>
    </div>`;
}

// Which of the draft's three screens to show: the odds card, the reveal or draft night. The game says where a room
// opens; after that the screen only moves on when the user does, except that a lottery this manager has not opened
// always starts at the odds (also over a same-named earlier career's screen).
function syncDraftPresentationStage(draft, locked) {
  const key = `${state.currentSave}:${draft.year || "draft"}`;
  if (state.draftPresentationKey !== key) {
    state.draftPresentationKey = key;
    state.draftPresentationStage = draft.presentation_stage || (locked ? "odds" : "draft");
  } else if (draft.presentation_stage === "odds" && draft.lottery_seen === false) {
    state.draftPresentationStage = "odds";
  } else if (draft.presentation_stage === "draft" && state.draftPresentationStage === "odds") {
    state.draftPresentationStage = "draft";
  }
  if (locked && !["odds","reveal"].includes(state.draftPresentationStage)) state.draftPresentationStage = draft.presentation_stage || "odds";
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
  // His playstyle label (prospect-comps.js), from the board's row for him.
  const style = globalThis.ProspectComps?.pickLabel?.(pick.prospect, draftBoardRows(draft.draft_board || {})) || "";
  const detail = [pick.prospect.position, Number.isFinite(age) && age > 0 ? `age ${Math.round(age)}` : "", style].filter(Boolean).join(" · ");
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
    <div class="draft-odds-grid">${(lottery.odds || []).map((row) => `<article class="draft-odds-row"><span class="draft-seed">${escapeHtml(row.seed)}</span>${draftTeamLogo(row.team)}<strong>${escapeHtml(teamLabel(row.team))}${lotteryBarredMark(row)}</strong><em>${(Number(row.odds || 0) * (Number(row.odds || 0) <= 1 ? 100 : 1)).toFixed(1)}%</em>${row.context ? `<small>${escapeHtml(row.context)}</small>` : ""}</article>`).join("") || `<div class="empty">Lottery odds are not available for this fixed draft order.</div>`}</div>
    <footer class="draft-lottery-note">${lotteryDrawsEveryPick(lottery) ? `All ${(lottery.odds || []).length} picks drawn` : "Four picks drawn · Remaining teams follow record order."}</footer>
  </div>`;
}

// A 3-2-1 lottery team the repeat-winner limit keeps from the first pick (the 0.0% rows) says why on hover.
function lotteryBarredMark(row) {
  const highest = Number(row?.highest_pick || 1);
  if (highest <= 1) return "";
  const why = `Barred from the top pick by the repeat-winner limit: ${highest > 2 ? `top five two years running, so No. ${highest} at best` : "picked first last year"}.`;
  return ` <i class="g-info lottery-barred" tabindex="0" data-draft-asset-tooltip="${escapeAttr(why)}" aria-label="${escapeAttr(why)}">i</i>`;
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

// A first viewing starts from the sealed envelopes, whatever this browser remembers under the same save name and year.
function forgetLotteryReveal(draft) {
  try { localStorage.removeItem(lotteryRevealKey(draft)); } catch {}
  state.lotteryRevealKey = "";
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
    + (draft.current_pick_is_user_owned ? '' : button('draftTradePick','draft-trade','Trade For This Pick'))
    + button('draftAll','draft-all', draft.current_pick_is_user_owned || draft.next_user_selection ? 'Finish Draft, Auto-Pick Mine' : 'Finish Draft');
}

// The pick on the clock, already in the Trade Room.
async function draftTradeForPick() {
  const current = state.data.draft?.current_selection;
  if (!current?.selection) return;
  await openTradeRoomModal("builder", {targetTeam: teamLabel(current.team), targetPickId: current.selection.pick_id});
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
// The draft-night table is Home's Upcoming Prospects table (UI notes Dec 8): your scouts' overall today, expected
// peak, ceiling and floor, the league-board range bar, your scouts' rank and how much they have seen, plus the pick
// that took him. Columns: [key, label, width, sort key].
// The prospect column takes what the others leave. Status is shown only on the All prospects view: on Available every
// row would read "Available" (UI notes Dec 11: the columns past League boards were cut off).
const DRAFT_BOARD_HEADINGS = [
  ["name", "Prospect", 0, "name"], ["from", "From", 120, "from"], ["style", "Style", 140, "style"], ["now", "Today", 52, "now"],
  ["potential", "Expected peak", 92, "potential"], ["floor", "Floor", 50, "floor"], ["ceiling", "Ceiling", 58, "ceiling"],
  ["range", "League boards", 152, "consensus"], ["yours", "Your scouts", 86, "rank"], ["scouted", "Scouted", 84, "scouted"],
  ["status", "Status", 86, "status"],
];
const DRAFT_BOARD_TIPS = {
  consensus: "League consensus: the median of all 30 teams' scouting. Bar: whiskers every team, box the middle half, tick the league, dot your scouts.",
  name: "Click a name for the full scouting report.",
  status: "Available, your selection, or the pick that took him.",
  style: "His likely playstyle at his peak, from your scouts' read and the game's development forecast. Hover for his game today",
  rank: "Your scouts' board: talent only, no team fit. The arrow is how far above or below the league they have him.",
  now: "Your scouts' estimate of his overall today",
  potential: "The overall your scouts expect him to reach. His true potential stays hidden",
  ceiling: "Your scouts' overall for him if he develops very well",
  floor: "Your scouts' overall for him if he develops poorly",
  scouted: "How much of him your scouts have seen",
};

function draftBoardSortHeader(key, label) {
  const sort = state.draftBoardSort || {};
  const active = sort.key === key;
  const direction = active ? (sort.direction === "desc" ? "descending" : "ascending") : "";
  return `<button type="button" class="draft-sort-button${active ? " is-active" : ""}" data-draft-sort="${escapeAttr(key)}" aria-label="Sort by ${escapeAttr(label)}${direction ? `, ${direction}` : ""}"${DRAFT_BOARD_TIPS[key] ? ` title="${escapeAttr(DRAFT_BOARD_TIPS[key])}"` : ""}>${escapeHtml(label)}${draftSortMark(key)}</button>`;
}

function draftFallerMark(row, clockPick) {
  const rank = Number(row.consensusRank);
  const past = clockPick - rank;
  if (!(clockPick > 0 && rank > 0 && past >= 4) || row.status === "drafted") return "";
  const reason = row.injuryReport ? "injured" : row.scoutsDiffer ? `your scouts ${row.scoutsDiffer}` : "";
  const full = `The league ranked him #${rank}; he is still here at pick #${clockPick}${reason ? ` (${reason})` : ""}.`;
  return `<em class="draft-faller" title="${escapeAttr(full)}">Fell ${past}${reason ? ` · ${escapeHtml(reason)}` : ""}</em>`;
}

function draftProspectBoard(rows, selectable = false, selectedId = "", freshPick = 0, clockPick = 0) {
  const sort = state.draftBoardSort || {};
  const headings = state.draftBoardFilter === "all" ? DRAFT_BOARD_HEADINGS : DRAFT_BOARD_HEADINGS.filter(([key]) => key !== "status");
  const sortedColumn = headings.find(([, , , sortKey]) => sortKey === sort.key)?.[0] || "";
  const columnClass = (key) => `draft-col-${key} season-prospect-col-${key}${sortedColumn === key ? " is-sorted" : ""}`;
  const head = headings.map(([key, label, , sortKey]) => {
    const ariaSort = sortedColumn === key ? (sort.direction === "desc" ? "descending" : "ascending") : "none";
    return `<th scope="col" class="${columnClass(key)}" aria-sort="${ariaSort}">${draftBoardSortHeader(sortKey, label)}</th>`;
  }).join("");
  const ranks = rows.flatMap((row) => [row.consensusWorst, row.draftRangeHigh, row.consensusRank, row.rank]).map(Number).filter(Number.isFinite);
  const maxRank = Math.max(10, Math.ceil(Math.max(1, ...ranks) / 5) * 5);
  const leaving = state.draftBoardFilter !== "all";
  const body = rows.map((row) => {
    const available = row.status !== "drafted";
    const selected = available && String(row.id) === String(selectedId || "");
    const fresh = !available && Number(freshPick) > 0 && Number(row.selectedPick) === Number(freshPick);
    const scouted = Number(row.scoutedPct);
    const ahead = Number(row.consensusRank) - Number(row.rank);
    const tag = Number.isFinite(ahead) && ahead ? `<small class="ss-rank-diff ${ahead > 0 ? "is-up" : "is-down"}">${ahead > 0 ? "▲" : "▼"}${Math.abs(ahead)}</small>` : "";
    const cells = {
      name: `<span class="season-prospect-name">${seasonProspectFace(row)}<span class="season-prospect-id"><button type="button" class="draft-prospect-name" data-draft-prospect-card="${escapeAttr(row.id)}" title="${escapeAttr(`Open scouting report for ${row.name || "this prospect"}`)}">${escapeHtml(row.name || "Unknown")}</button><small>${escapeHtml([row.position, row.age === "" || row.age == null ? "" : row.age, row.height].filter(Boolean).join(" · "))}</small></span>${prospectInjuryMarkup(row.injuryReport, {compact: true})}</span>`,
      from: `<span class="ss-school">${prospectOriginMarkup(row.sourceTeam)}<span>${escapeHtml(row.sourceTeam || "—")}</span></span>`,
      style: (globalThis.ProspectComps?.styleCell?.(row) || "—") + draftFallerMark(row, clockPick) + draftLeadCallMark(row),
      now: seasonProspectOutlook(row.scout?.now), potential: seasonProspectOutlook(row.scout?.potential),
      ceiling: seasonProspectOutlook(row.scout?.ceiling), floor: seasonProspectOutlook(row.scout?.floor),
      range: seasonProspectRankRange(row, maxRank, "rank"),
      yours: row.rank == null || row.rank === "" ? "—" : `<span class="ss-your-rank"><b>#${escapeHtml(row.rank)}</b>${tag}</span>`,
      scouted: Number.isFinite(scouted) ? `<span class="ss-scouted" aria-label="Scouted ${scouted.toFixed(0)} percent"><i><b style="width:${scouted.toFixed(0)}%"></b></i><strong>${scouted.toFixed(0)}%</strong></span>` : "—",
      status: row.status === "drafted" ? `<span class="drafted-badge${fresh ? " is-fresh" : ""}">#${escapeHtml(row.selectedPick)} ${escapeHtml(teamLabel(row.selectedTeam))}</span>` : selected ? `<span class="available-badge selected-badge">Selected</span>` : `<span class="available-badge">Available</span>`,
    };
    const rowLabel = selectable && available ? ` aria-label="${escapeAttr(`${row.name || "Prospect"}, consensus ${row.consensusRank != null ? `#${row.consensusRank}` : "unranked"}${selected ? ", selected" : ""}. Press Enter to choose.`)}"` : "";
    return `<tr class="${available ? "" : "is-drafted"}${selected ? " is-selected" : ""}${fresh ? ` is-fresh${leaving ? " is-leaving" : ""}` : ""}${selectable && available ? " is-selectable" : ""}" ${selectable && available ? `data-draft-prospect="${escapeAttr(row.id)}" tabindex="0"` : ""}${rowLabel}>${headings.map(([key]) => `<td class="${columnClass(key)}">${cells[key]}</td>`).join("")}</tr>`;
  }).join("");
  return `<div class="draft-prospect-scroll" data-draft-board-scroll><table class="draft-prospect-table draft-two-boards draft-board-table season-prospect-table" aria-label="Prospect board"><colgroup>${headings.map(([key, , width]) => `<col class="draft-col-${key}" style="width:${width ? `${width}px` : "auto"}">`).join("")}</colgroup><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${headings.length}" class="empty">No prospects match this view.</td></tr>`}</tbody></table></div>
    <div class="season-prospect-legend" aria-label="How to read League boards"><span><i class="is-box"></i>Middle half of teams</span><span><i class="is-whisker"></i>Every team</span><span><i class="is-median"></i>League consensus</span><span><i class="season-prospect-ours-key"></i>Your scouts</span></div>`;
}

// On the Available view the player just taken is shown going, then leaves the list.
globalThis.document?.addEventListener?.("animationend", (event) => {
  if (event.animationName === "draft-row-leave") event.target.closest?.("tr")?.remove();
});

// The draft order's heading row sits level with the board's headings: the gap above it is measured after each draw
// (and on resize) and kept, so a redraw during the picks starts at the right height.
function alignDraftOrder() {
  const spacer = document.querySelector("[data-draft-order-spacer]");
  const head = document.querySelector(".draft-night-board thead");
  const labels = spacer?.parentElement?.querySelector(".draft-ledger-labels");
  if (!spacer || !head || !labels) return;
  const gap = Math.max(0, Math.round(head.getBoundingClientRect().top - labels.getBoundingClientRect().top + spacer.offsetHeight));
  state.draftOrderGap = gap;
  spacer.style.height = `${gap}px`;
  // The order's rows take the board's row height exactly, so they stay level all the way down.
  const rowHeight = document.querySelector(".draft-night-board tbody tr")?.getBoundingClientRect().height || 0;
  if (rowHeight > 0) {
    state.draftRowHeight = Math.round(rowHeight * 100) / 100;
    spacer.parentElement.style.setProperty("--draft-row-h", `${state.draftRowHeight}px`);
  }
  uncutClockPick();
}

// The order is scrolled to the pick on the clock before its rows are resized here, which could leave that row half
// under the list's edge (pass 10.1). Only a cut row moves: a list scrolled elsewhere stays where it was put.
function uncutClockPick() {
  document.querySelectorAll("[data-draft-ledger]").forEach((ledger) => {
    const row = ledger.querySelector("[data-current-draft-pick]");
    if (!row || !ledger.clientHeight) return;
    const box = row.getBoundingClientRect(), view = ledger.getBoundingClientRect();
    const above = box.top - view.top, below = box.bottom - view.bottom;
    if (above >= ledger.clientHeight || above + box.height <= 0) return;
    if (below > 0.5) ledger.scrollTop += Math.ceil(below);
    else if (above < -0.5) ledger.scrollTop += Math.floor(above);
    else return;
    state.draftLedgerScrollTop = ledger.scrollTop;
  });
}
if (globalThis.addEventListener && !globalThis.__draftOrderAlignWired) {
  globalThis.__draftOrderAlignWired = true;
  globalThis.addEventListener("resize", () => requestAnimationFrame(alignDraftOrder));
}

// The order of picks: a header row level with the board's headings and rows as tall as the board's, so the two line
// up (UI notes Dec 11); about eight picks show and the rest scroll.
function draftPickTimeline(rows, freshPick = 0) {
  return `<div class="draft-ledger-labels" aria-hidden="true"><span>Pick</span><span>Team</span></div><div class="draft-ledger-scroll" data-draft-ledger>${rows.map((row) => {
    const status = row.draft_status || "upcoming";
    const completed = status === "selected";
    const current = status === "current";
    const revealing = completed && Number(freshPick) > 0 && Number(freshPick) === Number(row.selection?.overall_pick);
    return `<div class="draft-ledger-row ${current ? "is-current" : completed ? "is-complete" : "is-upcoming"}${revealing ? " is-revealing" : ""}" data-draft-pick="${escapeAttr(row.selection?.overall_pick || "")}" ${current ? "data-current-draft-pick" : ""}${completed && row.explanation ? ` title="${escapeAttr(row.explanation)}"` : ""}><span class="draft-pick-number">${escapeHtml(row.selection?.overall_pick || "—")}</span>${draftTeamLogo(row.team)}<div><strong>${completed ? escapeHtml(row.prospect?.name || "Unknown prospect") : escapeHtml(teamLabel(row.team))}</strong><small>${completed ? `${escapeHtml(teamLabel(row.team))} · ${escapeHtml(row.prospect?.position || "")}` : current ? "On the clock" : "Upcoming pick"}</small></div>${current ? `<em>NOW</em>` : ""}</div>`;
  }).join("") || `<div class="empty">No draft order is available.</div>`}</div>`;
}

// The results table. "Vs. league" is how far from the league consensus he went: ▲ taken earlier than the league had
// him (he rose), ▼ later (he fell). Every column sorts (batch 2 of the Dec 11 notes).
const DRAFT_SUMMARY_COLUMNS = [
  ["pick", "Pick"], ["team", "Team"], ["name", "Prospect"], ["position", "Pos"], ["age", "Age"], ["height", "Height"],
  ["consensus", "League rank"], ["move", "Vs. league"], ["why", "Why"],
];

function draftSummaryRows(rows) {
  const consensus = new Map(draftBoardRows(state.data.draft?.draft_board || {}).map((row) => [String(row.id), Number(row.consensusRank)]));
  return rows.map((row) => {
    const prospect = row.prospect || {};
    const pick = Number(row.selection?.overall_pick) || null;
    const rank = consensus.get(String(prospect.id || row.selection?.prospect_id || ""));
    const league = Number.isFinite(rank) && rank > 0 ? rank : null;
    return {row, prospect, pick, league, move: league != null && pick != null ? league - pick : null};
  });
}

function draftSummarySortValue(item, key) {
  const {row, prospect} = item;
  if (key === "pick") return item.pick;
  if (key === "team") return teamLabel(row.team);
  if (key === "name") return prospect.name || "";
  if (key === "position") return typeof housePositionRank === "function" ? housePositionRank(prospect.position) : prospect.position || "";
  if (key === "age") return Number(prospect.age) || null;
  if (key === "height") { const inches = heightToInches(heightFromRow(prospect)); return Number.isFinite(inches) ? inches : null; }
  if (key === "consensus") return item.league;
  if (key === "move") return item.move;
  return String(row.explanation || "");
}

function completedDraftSummary(rows) {
  const sort = state.draftSummarySort || {key: "pick", direction: "asc"};
  const direction = sort.direction === "desc" ? -1 : 1;
  const items = draftSummaryRows(rows).sort((a, b) => {
    const av = draftSummarySortValue(a, sort.key), bv = draftSummarySortValue(b, sort.key);
    if ((av == null) !== (bv == null)) return av == null ? 1 : -1;
    const compared = av == null ? 0 : typeof av === "string" ? av.localeCompare(String(bv), undefined, {sensitivity: "base"}) : av - bv;
    return compared * direction || (a.pick || 0) - (b.pick || 0);
  });
  const head = DRAFT_SUMMARY_COLUMNS.map(([key, label]) => {
    const active = sort.key === key;
    return `<th scope="col" class="draft-summary-col-${key}${active ? " is-sorted" : ""}" aria-sort="${active ? (sort.direction === "desc" ? "descending" : "ascending") : "none"}"><button type="button" data-draft-summary-sort="${key}">${escapeHtml(label)}${active ? `<i class="sort-tri" aria-hidden="true">${sort.direction === "desc" ? "▼" : "▲"}</i>` : ""}</button></th>`;
  }).join("");
  const move = (item) => {
    if (item.move == null) return "—";
    if (!item.move) return `<span class="draft-summary-move">Even</span>`;
    const rose = item.move > 0;
    const words = rose ? `Taken ${item.move} ${item.move === 1 ? "pick" : "picks"} before the league had him` : `Went ${-item.move} ${item.move === -1 ? "pick" : "picks"} after the league had him`;
    return `<span class="draft-summary-move ${rose ? "is-up" : "is-down"}" title="${escapeAttr(words)}">${rose ? "▲" : "▼"}${Math.abs(item.move)}</span>`;
  };
  return `<div class="draft-summary-scroll" data-draft-summary-scroll><table class="draft-summary-table"><colgroup>${DRAFT_SUMMARY_COLUMNS.map(([key]) => `<col class="draft-summary-col-${key}">`).join("")}</colgroup><thead><tr>${head}</tr></thead><tbody>${items.map((item) => {
    const {row, prospect} = item;
    const why = String(row.explanation || "").replace(/^[^:]*: /, "");
    return `<tr><td><strong>#${escapeHtml(item.pick || "—")}</strong></td><td><span class="draft-summary-team">${draftTeamLogo(row.team)}<span>${escapeHtml(teamLabel(row.team))}</span></span></td><td class="draft-summary-name"><strong>${escapeHtml(prospect.name || "Unknown prospect")}</strong></td><td>${escapeHtml(prospect.position || "—")}</td><td>${escapeHtml(prospect.age ?? "—")}</td><td>${escapeHtml(heightFromRow(prospect) || "—")}</td><td>${item.league != null ? `#${escapeHtml(item.league)}` : "—"}</td><td>${move(item)}</td><td class="draft-summary-why" title="${escapeAttr(row.explanation || "")}">${escapeHtml(why || "—")}</td></tr>`;
  }).join("") || `<tr><td colspan="${DRAFT_SUMMARY_COLUMNS.length}" class="empty">No selections were recorded.</td></tr>`}</tbody></table></div>`;
}

// PASS13: your scouting lead's February call, in the words the player card uses.
function draftLeadCallMark(row) {
  const call = row.leadCall;
  if (!call) return "";
  const month = ["January", "February", "March", "April", "May", "June"][Number(String(call.made_on).slice(5, 7)) - 1] || "spring";
  const words = `${call.lead_name}'s call · league #${call.league_rank} in ${month}`;
  return `<em class="draft-lead-call" title="${escapeAttr(`${words}. ${call.reason}`)}" aria-label="${escapeAttr(words)}">${escapeHtml(call.lead_name)}'s call</em>`;
}

// PASS13: your draft class, that night and a year later. Which class is on screen: a year, "all" (every pick of a
// finished draft) or nothing yet (the finished draft opens on your class, draft day on the board).
function draftClassShown(draft, finished) {
  const classes = draft.draft_classes || [];
  const chosen = String(state.draftClassTab || "");
  if (finished && chosen === "all") return null;
  return classes.find((item) => String(item.year) === chosen)
    || (finished ? classes.find((item) => String(item.year) === String(draft.year)) || null : null);
}

function draftClassTabs(draft, finished) {
  const classes = draft.draft_classes || [];
  if (!classes.length) return "";
  const shown = draftClassShown(draft, finished);
  const tab = (value, label, on) => `<button type="button" class="draft-class-tab${on ? " is-active" : ""}" aria-pressed="${on}" data-draft-class="${escapeAttr(value)}">${escapeHtml(label)}</button>`;
  const years = classes.map((item) => tab(item.year, finished && String(item.year) === String(draft.year) ? "Your class" : `${item.year} class`, shown === item));
  const last = finished ? tab("all", "All picks", !shown) : tab("", "Back to the board", false);
  return `<div class="draft-class-tabs">${years.join("")}${last}</div>`;
}

const DRAFT_CLASS_NIGHT = [["pick", "Pick"], ["name", "Player"], ["league_rank", "League rank"], ["scout_rank", "Your scouts"], ["paid", "Traded for the pick"]];
const DRAFT_CLASS_SINCE = [["pick", "Pick"], ["name", "Player"], ["league_rank", "League rank"], ["scout_rank", "Your scouts"], ["games", "Games"],
  ["ppg", "PTS"], ["rpg", "REB"], ["apg", "AST"], ["your_board", "Your board"], ["overall_now", "Overall now"], ["where", "Team"]];

// One row a pick of yours, with the five taken after it under it. A year on the table has what they have done.
function draftClassTable(item) {
  const since = (item.rows || []).some((row) => Number(row.games) > 0);
  const columns = since ? DRAFT_CLASS_SINCE : DRAFT_CLASS_NIGHT;
  const stored = state.draftClassSort || {};
  const sort = columns.some(([key]) => key === stored.key) ? stored : {key: "pick", direction: "asc"};
  const value = (row, key) => key === "paid" ? (row.paid || []).join(", ") : row[key];
  const rows = [...(item.rows || [])].sort((a, b) => {
    const av = value(a, sort.key), bv = value(b, sort.key);
    if ((av == null || av === "") !== (bv == null || bv === "")) return av == null || av === "" ? 1 : -1;
    const compared = typeof av === "string" ? av.localeCompare(String(bv)) : Number(av || 0) - Number(bv || 0);
    return compared * (sort.direction === "desc" ? -1 : 1) || a.pick - b.pick;
  });
  const number = (text) => text == null ? "—" : Number(text).toFixed(1);
  const cell = (row, key) => {
    if (key === "pick") return `<strong>#${escapeHtml(row.pick)}</strong>`;
    if (key === "name") return `<strong>${escapeHtml(row.name || "Unknown")}</strong> <small>${escapeHtml(row.position || "")}</small>`;
    if (key === "league_rank" || key === "scout_rank") return row[key] == null ? "—" : `#${escapeHtml(row[key])}`;
    if (key === "games") return escapeHtml(row.games ?? "—");
    if (["ppg", "rpg", "apg"].includes(key)) return Number(row.games) > 0 ? number(row[key]) : "—";
    if (key === "your_board" || key === "overall_now") return number(row[key]);
    if (key === "paid") return escapeHtml((row.paid || []).join(", ") || "—");
    return escapeHtml(row.where || "—");
  };
  const line = (row, after) => `<tr class="${after ? "is-after" : "is-yours"}">${columns.map(([key]) => `<td class="draft-class-col-${key}">${after && key === "paid" ? "" : cell(row, key)}</td>`).join("")}</tr>`;
  const head = columns.map(([key, label]) => {
    const active = sort.key === key;
    return `<th scope="col" class="draft-class-col-${key}" aria-sort="${active ? (sort.direction === "desc" ? "descending" : "ascending") : "none"}"><button type="button" data-draft-class-sort="${key}">${escapeHtml(label)}${active ? `<i class="sort-tri" aria-hidden="true">${sort.direction === "desc" ? "▼" : "▲"}</i>` : ""}</button></th>`;
  }).join("");
  const note = [item.gap_line, (item.rows || []).some((row) => (row.next || []).length) ? "Under each of your picks: the five taken after it." : ""].filter(Boolean).join(" ");
  return `${note ? `<p class="draft-class-note">${escapeHtml(note)}</p>` : ""}<div class="draft-summary-scroll"><table class="draft-summary-table draft-class-table" aria-label="${escapeAttr(`Your ${item.year} draft class`)}"><colgroup>${columns.map(([key]) => `<col class="draft-class-col-${key}">`).join("")}</colgroup><thead><tr>${head}</tr></thead><tbody>${rows.map((row) => line(row, false) + (row.next || []).map((other) => line(other, true)).join("")).join("")}</tbody></table></div>`;
}

function draftTradeCount(rows) {
  const count = (rows || []).length;
  return count ? `${count} ${count === 1 ? "trade" : "trades"}` : "No trades";
}

// Draft-night trades, readable at a glance (UI notes Dec 11): each trade is the teams in it, each with what it got,
// one line per piece ("No. 7  Beckham Black", "2035 2nd (GSW)"). The trade's story is the hover text.
function completedDraftTradeRecap(rows) {
  const card = (row, index) => {
    const sides = row.sides || [];
    const pieces = (side) => (side.assets || []).map((asset) => `<li title="${escapeAttr(asset.title || asset.label)}"><b>${escapeHtml(asset.label)}</b>${asset.player ? `<span>${escapeHtml(asset.player)}</span>` : ""}</li>`).join("");
    const body = sides.length
      ? sides.map((side) => `<div class="draft-trade-side">${draftTeamLogo(side.team)}<div><strong>${escapeHtml(teamLabel(side.team))} gets</strong><ul>${pieces(side)}</ul></div></div>`).join("")
      : `<p class="draft-trade-headline">${escapeHtml(row.headline || textValue(row))}</p>`;
    const title = row.overall_pick ? `Pick #${row.overall_pick}` : `Trade ${index + 1}`;
    return `<article class="draft-trade-card"${row.reason ? ` title="${escapeAttr(row.reason)}"` : ""}><header><span>${escapeHtml(title)}</span>${sides.length > 2 ? `<small>${sides.length} teams</small>` : ""}</header>${body}</article>`;
  };
  return `<div class="draft-trade-recap-list">${(rows || []).map(card).join("") || `<div class="draft-trade-recap-empty"><strong>No draft-night trades</strong></div>`}</div>`;
}

// Your picks this year under the draft order (and under the trades once the draft is done): the pick, whose it was
// if it came from another team, and who you took or what is still to come.
function draftYourPicks(draft) {
  const mine = String(teamLabel(draft.team || draft.board_context_team || "")).toUpperCase();
  const rows = (draft.draft_timeline || []).filter((row) => String(teamLabel(row.team)).toUpperCase() === mine);
  const body = rows.map((row) => {
    const status = row.draft_status || "upcoming";
    const prospect = row.prospect || {};
    const pick = row.selection?.overall_pick;
    const round = Number(row.selection?.round) || (Number(pick) > 30 ? 2 : 1);
    const line = status === "selected" ? escapeHtml(prospect.name || "Unknown prospect") : status === "current" ? "On the clock" : "To come";
    const detail = [status === "selected" ? prospect.position : "", `Round ${round}`, row.via ? `via ${teamLabel(row.via)}` : ""].filter(Boolean).join(" · ");
    return `<div class="draft-ledger-row draft-your-pick ${status === "current" ? "is-current" : status === "selected" ? "is-complete" : "is-upcoming"}"><span class="draft-pick-number">${escapeHtml(pick || "—")}</span>${draftTeamLogo(row.via || row.team)}<div><strong>${line}</strong><small>${escapeHtml(detail)}</small></div></div>`;
  }).join("");
  return `<div class="draft-your-picks"><h5>Your picks</h5>${body || `<p class="draft-your-picks-empty">No picks this year.</p>`}</div>`;
}

function draftTeamLogo(team) {
  const abbrev = teamLabel(team);
  const logo = teamLogoSrc(abbrev);
  return logo ? `<span class="draft-team-logo"${globalThis.teamPageAttr?.(abbrev) ?? ""}><img src="${escapeAttr(logo)}" alt="${escapeAttr(abbrev)} logo" /></span>` : `<span class="draft-team-logo draft-team-logo-fallback">${escapeHtml(abbrev)}</span>`;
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
  // After the market days anyone still unsigned can be signed through the regular season (the Free agents tool).
  const later = ["offseason", "training_camp", "preseason", "regular_season"].includes(phase);
  return { phase, exclusive, completed, open: exclusive || later || (phase === "free_agency" && !completed) };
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
  </div>`;
}

// Preseason (taste deck round 2: "once the roster is set there should be one clear button"): while decisions are
// waiting, one button takes you to the roster moves on Home; once none are, one button starts the season. No Sim menu here.
function preseasonPhaseCommands(button) {
  const list = state.data.setRoster;
  if (!list) return "";
  const waiting = (list.items || []).filter((item) => item.status === "pending" && item.kind !== "rookie_option").length;   // options are due Nov 2: they don't hold the season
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
  // UI notes Dec 10: the button says where it stops, not a bare date.
  return button("faAdvanceDay", "fa-day", "Next Market Day") + button("faAdvanceEnd", "fa-end", "Sim To End Of Free Agency");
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
  // A pending option is one extra season: say which, so it isn't read as part of the deal he already has.
  if (item.salary_millions != null && ["team_option", "rookie_option"].includes(item.kind) && item.status === "pending" && item.season) return `${money(item.salary_millions)}<small>for ${escapeHtml(shortSeasonLabel(item.season))}</small>`;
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

// The payroll chart beside the tables: this team's next four seasons against the cap, tax and aprons (the Home payroll
// pop-up's own chart). Before the new season starts that is next season on; the page redraws it after every decision.
function offseasonPayrollMarkup(stop) {
  const dash = state.data.dashboard || {};
  const rows = rosterRows(dash);
  if (!rows.length || typeof summaryContractChart !== "function") return "";
  // Pass 4: from the contract season (next season's deals count from June 17), so the market stop and the rest of the
  // summer start at next season too; it began at the season just finished after "decide who to keep" closed.
  const first = Number(String(state.home?.save?.contract_season || "").slice(0, 4))
    || Number(String(state.home?.save?.season || "").slice(0, 4)) + (stop === "decide_who_to_keep" ? 1 : 0);
  if (!first) return "";
  const seasons = [0, 1, 2, 3].map((year) => `${first + year}-${String(first + year + 1).slice(2)}`);
  return `<aside class="set-roster-outlook offseason-payroll"><h4>${escapeHtml(userTeam())} payroll, next four seasons</h4><div class="set-roster-chart">${summaryContractChart(rows, seasons, dash)}</div></aside>`;
}

// The deal he is on now: this season's salary × his signed seasons, then any option years still to be decided, named
// in their colour ("$11.7M × 1", "+ 2 team options"; user, 2026-12-06). Markup.
function offseasonRosterRow(playerId) {
  return rosterRows(state.data.dashboard || {}).find((row) => String(row.id || row.player_id) === String(playerId));
}
// What an option decides, in a sentence or two: what keeping him and declining mean, and any option after this one.
function optionTermsText(row) {
  const season = shortSeasonLabel(row.season || "");
  const before = shortSeasonLabel(`${Number(String(row.season || "").slice(0, 4)) - 1}-${String(row.season || "").slice(2, 4)}`);
  const player = offseasonRosterRow(row.player_id);
  const later = Object.entries(player?.option_by_year || {}).filter(([year]) => year > String(row.season || "")).sort(([a], [b]) => a.localeCompare(b));
  const team = ["team_option", "rookie_option"].includes(row.kind);
  const parts = team
    ? [`Keep him: ${season} is guaranteed at ${money(row.salary_millions)}.`,
       `Decline: his contract ends after ${before}${row.kind === "rookie_option" ? " and he becomes an unrestricted free agent" : ""}.`]
    : [`${season} at ${money(row.salary_millions)}: the player chooses to stay for it or become a free agent.`];
  for (const [year, kind] of later) {
    const option = contractOptionFor(player, year);
    parts.push(`${shortSeasonLabel(year)} (${money(player.salary_by_year?.[year])}) is another ${option.name.toLowerCase()}, decided ${option.who === "team" ? "a year from now" : "later"}.`);
  }
  // A pending option's reason says the same as the lines above; a decided one says who chose what.
  if (row.reason && row.status !== "pending") parts.push(row.reason);
  return parts.join(" ");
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

async function afterOffseasonDecision(result, okText) {
  if (!result || result.status === "blocked") {
    showToast(result?.reason || "That decision could not be made.", true);
    return;
  }
  showToast(okText);
  if (state.data.setRoster && result.checklist?.stop === "set_the_roster") {
    state.data.setRoster = result.checklist;
    // The roster behind Home's depth chart changes too (a kept option adds a year): fetch it again, and light up the
    // contract that changed (UI notes Dec 10 night: the line still read "× 1 TO 28-29" after keeping the option).
    const before = globalThis.HomeDepth?.snapshot?.();
    const team = state.dashboardTeam || userTeam();
    try {
      const dash = await action("team_dashboard", { ...savePayload(), team });
      state.data.dashboard = dash;
      if (team === userTeam()) state.data.statusDashboard = dash;
    } catch { /* the next refresh brings it */ }
    renderDashboard();
    globalThis.HomeDepth?.flashChanged?.(before);
    return;
  }
  // June: the room and the roster behind Home's depth chart are fetched again, and the contract that changed lights up.
  const before = globalThis.HomeDepth?.snapshot?.();
  const room = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
  await refreshDashboardAfterPhaseMutation("freeagency", room);
  globalThis.HomeDepth?.flashChanged?.(before);
}

/* offseason-queue:start (Pass 4, Q) */
// The June decisions (two-way and ordinary qualifying offers, options) go to the server one at a time, in the order they
// were clicked. Each distinct click counts once; the same decision clicked again while it is pending does nothing; the
// row clicked says "Sending..." at once and nothing else on the page moves; Home is drawn again only when the line is
// empty, in place and at the same scroll position. A failure names the player it was for and leaves the others alone.
function createOffseasonQueue(deps) {
  const live = new Map();      // key -> entry, from the click until its answer is in
  const sentSinceDraw = [];
  let tail = Promise.resolve();
  let count = 0;
  async function run(entry) {
    try {
      const result = await deps.send(entry.spec);
      if (!result || result.status === "blocked") { entry.state = "failed"; deps.fail?.(entry.spec, result?.reason); }
      else { entry.state = "sent"; entry.result = result; deps.ok?.(entry.spec, result); sentSinceDraw.push(entry); }
    } catch (error) {
      entry.state = "failed";
      deps.fail?.(entry.spec, error?.message || String(error));
    }
    live.delete(entry.key);
    count -= 1;
    deps.mark?.(entry);
    if (count === 0 && sentSinceDraw.length) {
      const batch = sentSinceDraw.splice(0);
      try { await deps.refresh?.(batch); } catch (error) { deps.refreshFailed?.(error); }
    }
    return entry.state === "sent" ? entry.result : null;
  }
  function enqueue(spec) {
    const key = `${spec.kind}:${spec.playerId}:${spec.choice}`;
    if (live.has(key)) return live.get(key).done;
    const entry = {spec, key, state: "sending", result: null, done: null};
    live.set(key, entry);
    count += 1;
    deps.mark?.(entry);
    entry.done = tail = tail.then(() => run(entry));
    return entry.done;
  }
  return {enqueue, live: () => [...live.values()], busy: () => count > 0 || sentSinceDraw.length > 0};
}
/* offseason-queue:end */

// The buttons of one decision's row: all the decision buttons beside the one clicked, and the clicked one.
function offseasonDecisionButtons(spec) {
  if (typeof document === "undefined" || !document.querySelectorAll) return {all: [], clicked: []};
  const id = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(String(spec.playerId)) : String(spec.playerId).replace(/["\\]/g, "\\$&");
  const attr = {qo: "data-offseason-qo", twqo: "data-offseason-twqo", option: "data-offseason-option"}[spec.kind];
  const all = [...document.querySelectorAll(`.depth [${attr}][data-player-id="${id}"]`)];
  return {all, clicked: all.filter((node) => node.getAttribute(attr) === spec.attrValue)};
}

function markOffseasonDecision(entry) {
  const {all, clicked} = offseasonDecisionButtons(entry.spec);
  for (const node of all) {
    if (node.dataset.queueWas === undefined && entry.state !== "failed") node.dataset.queueWas = node.textContent;
    if (entry.state === "failed") {
      if (node.dataset.queueWas !== undefined) { node.textContent = node.dataset.queueWas; delete node.dataset.queueWas; }
      node.disabled = false; node.removeAttribute("aria-busy"); delete node.dataset.sending;
    } else {
      node.disabled = true; node.dataset.sending = entry.state;
      if (clicked.includes(node)) { node.textContent = entry.state === "sent" ? "Sent" : "Sending…"; node.setAttribute("aria-busy", entry.state === "sending" ? "true" : "false"); }
    }
  }
}

// Put "Sending…" back on anything still waiting after the chart has been drawn again.
function remarkOffseasonDecisions() {
  for (const entry of offseasonQueue.live()) markOffseasonDecision(entry);
}

function scrollSnapshot() {
  const spots = [];
  if (typeof document === "undefined" || !document.querySelectorAll) return spots;
  const nodes = [document.scrollingElement, ...document.querySelectorAll(".pages-full-holder, .depth-body, .pages-shell, #content, main")].filter(Boolean);
  for (const node of nodes) if (node.scrollTop || node.scrollLeft) spots.push([node, node.scrollTop, node.scrollLeft]);
  return spots;
}
function restoreScroll(spots) {
  for (const [node, top, left] of spots) {
    if (!node.isConnected) continue;
    if (node.scrollTop !== top) node.scrollTop = top;
    if (node.scrollLeft !== left) node.scrollLeft = left;
  }
}

// After the last write: bring the room and the roster up to date and redraw the chart where it stands. A decision made
// from anywhere else (the option page) takes the full redraw it always did.
async function refreshAfterOffseasonQueue(batch) {
  const save = state.currentSave;
  const team = state.dashboardTeam || userTeam();
  const setRoster = Boolean(state.data.setRoster) && batch.some((entry) => entry.result?.checklist?.stop === "set_the_roster");
  const before = globalThis.HomeDepth?.snapshot?.();
  const full = batch.some((entry) => !entry.spec.quiet) || typeof globalThis.HomeDepth?.refresh !== "function";
  const [room, dash] = await Promise.all([
    setRoster ? null : action("free_agency_room", {...savePayload(), team: userTeam(), seed: 7}),
    action("team_dashboard", {...savePayload(), team}),
  ]);
  if (state.currentSave !== save) return;
  if (full) {
    if (setRoster) {
      state.data.dashboard = dash;
      if (team === userTeam()) state.data.statusDashboard = dash;
      renderDashboard();
    } else await refreshDashboardAfterPhaseMutation("freeagency", room);
    globalThis.HomeDepth?.flashChanged?.(before);
    return;
  }
  if (room) state.data.freeagency = room;
  state.data.dashboard = dash;
  if (team === userTeam()) state.data.statusDashboard = dash;
  const here = state.view === "dashboard" && (globalThis.CardPages?.current?.() ?? "home") === "home";
  const spots = here ? scrollSnapshot() : [];
  globalThis.HomeDepth.refresh();
  remarkOffseasonDecisions();
  globalThis.CardPages?.refreshProgress?.();
  if (here) {
    restoreScroll(spots);
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => restoreScroll(spots));
    globalThis.HomeDepth?.flashChanged?.(before);
  }
}

const offseasonQueue = createOffseasonQueue({
  send: (spec) => action(spec.route, spec.payload),
  mark: markOffseasonDecision,
  ok(spec, result) {
    showToast(`${spec.name}: ${typeof spec.okText === "function" ? spec.okText(result) : spec.okText}`);
    // The to-do list and the rows read the new answer at once; the rest of the room follows in the one redraw.
    if (result.checklist?.stop === "set_the_roster" && state.data.setRoster) state.data.setRoster = result.checklist;
    else if (result.checklist && state.data.freeagency?.offseason_checklist) state.data.freeagency.offseason_checklist = result.checklist;
  },
  fail: (spec, reason) => showToast(`${spec.name}: ${reason || "that decision could not be made."}`, true),
  refresh: refreshAfterOffseasonQueue,
  refreshFailed: () => showToast("The page could not be refreshed. Reload it to see the latest.", true),
});
if (typeof window !== "undefined" && window.addEventListener) {
  window.addEventListener("beforeunload", (event) => { if (offseasonQueue.busy()) { event.preventDefault(); event.returnValue = ""; } });
}

function queueOffseasonDecision(kind, attrValue, playerId, choice, route, payload, okText, name) {
  const spec = {kind, attrValue, playerId: String(playerId), choice, route, payload, okText, name: name || "He"};
  spec.quiet = offseasonDecisionButtons(spec).clicked.length > 0;
  return offseasonQueue.enqueue(spec);
}

function offseasonPlayerName(playerId) {
  const item = [...(state.data.freeagency?.offseason_checklist?.items || []), ...(state.data.setRoster?.items || [])]
    .find((row) => String(row.player_id) === String(playerId));
  return item?.name || offseasonRosterRow(playerId)?.name || "Player";
}

// A two-way qualifying offer (one more two-way season) for a two-way player whose contract ended, or none.
async function decideTwoWayQualifyingOffer(playerId, tender) {
  return queueOffseasonDecision("twqo", tender ? "tender" : "none", playerId, tender ? "tender" : "none", "two_way_qualifying_offer",
    {...savePayload(), team: userTeam(), player_id: playerId, tender},
    (result) => (result?.status === "tendered" ? "two-way qualifying offer sent" : "no two-way offer"), offseasonPlayerName(playerId));
}

async function decideOffseasonOption(playerId, exercise) {
  const item = [...(state.data.freeagency?.offseason_checklist?.items || []), ...(state.data.setRoster?.items || [])]
    .find((row) => String(row.player_id) === String(playerId));
  if (!exercise && !await askConfirm(`Decline ${item?.name || "his"} option? ${item?.kind === "rookie_option" ? "His deal ends after next season and he becomes an unrestricted free agent." : "He becomes a free agent now; you keep his Bird rights."}`)) return;
  return queueOffseasonDecision("option", exercise ? "exercise" : "decline", playerId, exercise ? "exercise" : "decline", "decide_option",
    {...savePayload(), team: userTeam(), player_id: playerId, exercise}, exercise ? "option kept." : "option declined.", item?.name || "Option");
}

async function decideQualifyingOffer(playerId, choice) {
  const payload = {...savePayload(), team: userTeam(), player_id: playerId};
  if (choice === "withdraw") {
    if (!await askConfirm("Withdraw the qualifying offer? Through July 13 you keep his Bird rights; after that you give up his rights too.")) return;
    payload.withdraw = true;
  } else {
    payload.tender = choice !== "none";
    payload.maximum = choice === "maximum";
  }
  return queueOffseasonDecision("qo", choice, playerId, choice, "qualifying_offer", payload,
    (result) => result?.qualifying_offer?.reason || "qualifying offer updated.", offseasonPlayerName(playerId));
}

