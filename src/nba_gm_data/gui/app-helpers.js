/* app-helpers.js: shared helpers: draft board rows, generic tables, league events, labels, money, busy state, confirm, toast, escaping. Split out of app.js (2026-11-30); loads after it, in index.html order. */
function draftBoardRows(board) {
  return (board?.entries || []).map((entry) => {
    const prospect = entry.prospect || entry;
    const scout = entry.scout_display || prospect.scout_display || {};
    const draftLow = Number(prospect.rank_range?.low), draftHigh = Number(prospect.rank_range?.high);
    const hasDraftRange = Number.isInteger(draftLow) && Number.isInteger(draftHigh) && draftLow >= 1 && draftHigh >= draftLow;
    const development = entry.development || scout.development || {};
    return {
      id: prospect.id || prospect.prospect_id || entry.prospect_id,
      rank: entry.scout_rank || entry.board_rank || prospect.rank || "",
      consensusRank: entry.consensus_rank ?? prospect.rank ?? null,
      consensusBest: entry.consensus_best ?? null,
      consensusWorst: entry.consensus_worst ?? null,
      developmentKey: development.key || "",
      developmentLabel: development.label || "",
      developmentTimeline: development.timeline || "",
      scoutsDiffer: entry.scouts_differ || "",
      seasonStartRank: entry.season_start_rank ?? prospect.preseason_rank ?? prospect.rank,
      rankChange: entry.rank_change ?? (entry.season_start_rank != null ? Number(entry.season_start_rank) - Number(entry.board_rank || prospect.rank) : null),
      draftRangeLow: hasDraftRange ? draftLow : null,
      draftRangeHigh: hasDraftRange ? draftHigh : null,
      name: prospect.name,
      position: prospect.position,
      sourceTeam: prospect.source_team || "",
      age: Number.isFinite(Number(prospect.age)) ? Math.round(Number(prospect.age)) : "",
      height: heightFromRow(prospect),
      now: scout.now ?? prospect.now ?? prospect.current_rating ?? prospect.current_ability,
      potential: scout.potential || prospect.potential || prospect.potential_rating,
      fit: entry.fit_grade ?? entry.grade,
      floor: scout.floor ?? prospect.floor,
      ceiling: scout.ceiling ?? prospect.ceiling,
      scoutedPct: scout.scouted_pct ?? prospect.scouted_pct,
      style: entry.style || prospect.style || null,   // playstyle labels now and at his peak (prospect-comps.js)
      volatility: prospect.volatility,
      developmentCurve: prospect.development_curve,
      rookieContractValue: prospect.rookie_contract_value,
      confidence: prospect.confidence,
      injuryReport: prospect.injury_report || entry.injury_report || null,
      prospect,
      scout,
      status: entry.draft_status || "available",
      selectedPick: entry.selected_pick,
      selectedTeam: entry.selected_team,
    };
  });
}

function draftMetric(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(1) : "—";
}

function sortDraftBoardRows(rows, sort) {
  const key = sort?.key || "rank";
  const direction = sort?.direction === "desc" ? -1 : 1;
  const numeric = new Set(["rank", "consensus", "age", "now", "potential", "fit", "scouted"]);
  const field = {consensus: "consensusRank", scouted: "scoutedPct", type: "developmentLabel", from: "sourceTeam"};
  // The outlook columns sort on the same scouts' numbers they show.
  const outlook = new Set(["now", "potential", "ceiling", "floor"]);
  return [...rows].sort((left, right) => {
    let comparison = 0;
    if (numeric.has(key) || outlook.has(key)) {
      const value = (row) => Number(outlook.has(key) ? row.scout?.[key] ?? row[key] : row[field[key] || key]);
      const leftValue = value(left);
      const rightValue = value(right);
      comparison = (Number.isFinite(leftValue) ? leftValue : -Infinity) - (Number.isFinite(rightValue) ? rightValue : -Infinity);
    } else if (key === "height") {
      comparison = heightToInches(left.height) - heightToInches(right.height);
    } else if (key === "style") {
      const style = (row) => globalThis.ProspectComps?.label?.(row) || "";
      comparison = style(left).localeCompare(style(right), undefined, { sensitivity: "base" });
    } else if (key === "injury") {
      const risk = (row) => (row.injuryReport?.available ? Number(row.injuryReport.risk_penalty) || 0 : -1);
      comparison = risk(left) - risk(right);
    } else {
      comparison = String(left[field[key] || key] || "").localeCompare(String(right[field[key] || key] || ""), undefined, { sensitivity: "base" });
    }
    if (comparison === 0) comparison = Number(left.consensusRank || left.rank || 999) - Number(right.consensusRank || right.rank || 999);
    return comparison * direction;
  });
}

function heightToInches(value) {
  const match = String(value || "").match(/(\d+)'(\d+)/);
  return match ? Number(match[1]) * 12 + Number(match[2]) : -Infinity;
}

function draftSortMark(key) {
  const sort = state.draftBoardSort || {};
  if (sort.key !== key) return "";
  return `<i class="sort-tri" aria-hidden="true">${sort.direction === "desc" ? "▼" : "▲"}</i>`;
}

function rosterRows(dash) {
  return dash?.players || dash?.roster || dash?.rotation || dash?.rows || [];
}

function staffRows(dash) {
  return dash?.staff || dash?.staff_rows || dash?.staff_slots || [];
}

function standingsRows(data) {
  return data?.standings || data?.rows || data?.teams || [];
}

function sectionHead(title, meta = "", extra = "") {
  return `<div class="section-head"><h3>${escapeHtml(title)}</h3>${extra || ""}${meta ? `<span class="pill">${escapeHtml(meta)}</span>` : ""}</div>`;
}

function list(items) {
  if (!items.length) return `<div class="empty">Nothing to show yet.</div>`;
  return `<div class="list">${items.map((item) => `<div class="item">${typeof item === "string" ? item : textValue(item)}</div>`).join("")}</div>`;
}

function table(headers, rows, mapper, tableId = "table") {
  if (!rows || !rows.length) return `<div class="empty">Nothing to show yet.</div>`;
  const mapped = rows.map((row, index) => ({ row, cells: mapper(row, index) }));
  const sort = state.sorts[tableId];
  if (sort) {
    mapped.sort((a, b) => compareCell(a.cells[sort.index], b.cells[sort.index], sort.direction));
  }
  return `<div class="table-wrap"><table class="data-table ${escapeAttr(tableId)}"><thead><tr>${headers.map((header, index) => `<th aria-sort="${sort?.index === index ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}"><button class="sort-head" data-sort-table="${escapeAttr(tableId)}" data-sort-index="${index}">${escapeHtml(header)}${sort?.index === index ? `<i class="sort-tri" aria-hidden="true">${sort.direction === "asc" ? "▲" : "▼"}</i>` : ""}</button></th>`).join("")}</tr></thead><tbody>${mapped.map(({ cells }) => `<tr>${cells.map((cell) => `<td>${formatCell(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function compareCell(a, b, direction) {
  const av = sortValue(a);
  const bv = sortValue(b);
  const sign = direction === "asc" ? 1 : -1;
  if (typeof av === "number" && typeof bv === "number") return (av - bv) * sign;
  return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" }) * sign;
}

function sortValue(value) {
  if (typeof value === "object" && value?.__html !== undefined) value = value.__html.replace(/<[^>]+>/g, " ");
  if (typeof value === "number") return value;
  const text = String(value ?? "").replace(/<[^>]+>/g, " ").trim();
  const numeric = Number(text.replace(/[$,%+]/g, ""));
  return Number.isFinite(numeric) && text.match(/[0-9]/) ? numeric : text;
}

function formatCell(value) {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value === "object" && value.__html !== undefined) return value.__html;
  if (typeof value === "object" && value.html !== undefined) return value.html;
  if (typeof value === "number") return escapeHtml(Number.isInteger(value) ? String(value) : value.toFixed(1));
  if (typeof value === "string" && value.startsWith(`<span class="summary-rating`)) return value;
  return String(value).includes("<button") ? String(value) : escapeHtml(String(value));
}

function eventLine(event) {
  if (typeof event === "string") return escapeHtml(event);
  const date = event.date || event.created_at || "";
  const kind = event.kind || event.type || "";
  const text = event.text || event.headline || event.summary || event.description || textValue(event);
  return `<strong>${escapeHtml(date)} ${escapeHtml(kind)}</strong><span>${escapeHtml(text)}</span>`;
}

function leagueEventRotator(expanded = false) {
  const leadersMode = state.dashboardLeaguePanel === "leaders";
  const fields = state.data.dashboardSummaryLeaders?.fields || [];
  const panelHead = `<div class="section-head events-head league-panel-head">
    <h3><button type="button" class="league-panel-toggle" data-league-panel-toggle title="Switch to ${leadersMode ? "League Wire" : "League Leaders"}">${leadersMode ? "League Leaders" : "League Wire"}</button></h3>
    <div class="league-panel-head-actions">
      ${leadersMode ? `<select id="summaryLeaderSelect" aria-label="League leader category">${fields.map((field, index) => `<option value="${index}">${escapeHtml(field.label || field.key || "Field")}</option>`).join("")}</select>` : ""}
      <button data-league-panel-view-all>${leadersMode ? "View All" : "Expand Wire"}</button>
    </div>
  </div>`;

  if (leadersMode) {
    return `${panelHead}${summaryLeaderRotator(3, expanded, { header: false })}`;
  }

  const events = state.home?.league_events?.events || [];

  if (!events.length) {
    return `
      ${panelHead}
      <div class="event-rotator empty">
        No recent league events.
      </div>`;
  }

  return `
    ${panelHead}
    <div class="event-rotator" data-event-rotator data-event-index="0">
      <div class="event-rotator-body">
        ${leagueEventSlide(events[0])}
      </div>
      <div class="rotator-progress"><span></span></div>
    </div>
    <script type="application/json" id="leagueEventRotatorData">
      ${JSON.stringify(events.slice(0, 12)).replace(/</g, "\\u003c")}
    </script>`;
}

async function openLeagueLeadersModal() {
  const payload = await action("player_finder", savePayload());
  state.playerFinder = {
    payload,
    sortField: payload.default_sort || "overall",
    filterField: "player",
    filterValue: "",
  };
  state.modal = {
    kind: "leagueLeaders",
    title: "League Leaders",
    subtitle: `${payload.rows?.length || 0} league players · ${payload.as_of_date || ""}`,
    body: playerFinderModalBody(),
  };
  renderModal();
}

function syncAssistantGMPhone() {
  window.AssistantGMPhone?.sync({
    saveKey: String(state.currentSave || ""),
    enabled: Boolean(state.currentSave && state.home && !state.hydrating && state.view === "dashboard"),
    messages: state.home?.league_events?.assistant_messages || [],
    onOpen: async (message) => {
      if (message.target === "trade-deadline") {
        showTradeDeadlinePrompt();
      } else if (message.target === "trade-market") {
        // The Market page is gone (user, 2026-12-08): the block on Home shows who is being shopped.
        if (globalThis.HomeDesk?.openTool) globalThis.HomeDesk.openTool("block"); else await openTradeRoomModal("builder");
      } else if (message.target === "option-decisions") {
        // CONTRACT-TERMS: open the offseason checklist on its Option Decisions card.
        state.view = "dashboard";
        await loadDashboardSnapshot(userTeam());
        render();
        if (state.data.freeagency) window.CardBoard?.open("phase-free_agency-checklist"); else window.CardPages?.go?.("contracts");
        document.querySelector("[data-option-decisions]")?.scrollIntoView?.({ block: "start", behavior: "smooth" });
      } else if (message.target === "offer-sheet") {
        // FA-REAL slice 3: open the room on the Match or Pass decision.
        state.view = "dashboard";
        await loadDashboardSnapshot(userTeam());
        render();
        window.CardBoard?.open("phase-free_agency-checklist");
      } else if (message.target === "league-wire") {
        await openLeagueActivityCard();
        const post = [...document.querySelectorAll("[data-league-event-id]")].find(el => el.dataset.leagueEventId === message.event_id);
        const feed = post?.closest(".season-league-wire-expanded");
        if (post && feed) feed.scrollTo({top:feed.scrollTop + post.getBoundingClientRect().top - feed.getBoundingClientRect().top, behavior:"smooth"});
        if (post) post.classList.add("is-assistant-highlight");
      } else {
        state.dashboardTeam = userTeam();
        state.view = "dashboard";
        await loadDashboardSnapshot(userTeam());
        render();
        window.CardBoard?.open("contracts");
        const row = [...document.querySelectorAll('[data-board-window="contracts"] [data-dashboard-player-card]')].find(el => el.dataset.dashboardPlayerCard === message.player_id);
        row?.closest("tr")?.classList.add("is-assistant-highlight");
        const table = row?.closest(".linked-roster-scroll");
        if (row && table) table.scrollTo({top:Math.max(0, table.scrollTop + row.getBoundingClientRect().top - table.getBoundingClientRect().top - 30), behavior:"smooth"});
      }
    },
  });
}

async function openLeagueActivityCard() {
  closeAllModals();
  if (state.view !== "dashboard") {
    state.view = "dashboard";
    await ensureViewData();
    render();
  }
  window.CardBoard?.open("league-wire");
  return Boolean(window.CardBoard?.expand("league-wire"));
}

function leagueEventSlide(event) {
  const normalized = normalizeLeagueEvent(event);
  const teamMarks = normalized.teams.map((team) => leagueEventTeamMark(team)).join("");

  return `
    <div class="event-slide">
      <div class="event-team-marks">${teamMarks}</div>
      <div class="event-slide-copy">
        <strong>${escapeHtml(normalized.date)}${normalized.kind ? ` ${escapeHtml(normalized.kind)}` : ""}</strong>
        <p>${escapeHtml(normalized.text)}</p>
      </div>
    </div>`;
}

function leagueEventTeamMark(team) {
  const logo = teamLogoSrc(team);
  if (!logo) return "";
  return `<svg class="event-team-logo" viewBox="0 0 48 48" role="img" aria-label="${escapeAttr(team)}">
    <image href="${escapeAttr(logo)}" x="2" y="2" width="44" height="44" preserveAspectRatio="xMidYMid meet"></image>
  </svg>`;
}

function leagueEventTeams(event, text) {
  const known = new Set(Object.keys(TEAM_BRAND_COLORS));
  const candidates = [];
  const teamIds = [
    ...(Array.isArray(event?.team_ids) ? event.team_ids : []),
    event?.team_id,
    event?.details?.team_id,
    event?.details?.from_team_id,
    event?.details?.to_team_id,
  ].filter(Boolean);
  for (const id of teamIds) {
    const team = state.teams.find((candidate) => String(candidate.id || candidate.team_id || "") === String(id));
    const abbrev = teamLabel(team || id);
    if (known.has(abbrev) && !candidates.includes(abbrev)) candidates.push(abbrev);
  }
  for (const token of String(text || "").match(/\b[A-Z]{2,3}\b/g) || []) {
    if (known.has(token) && !candidates.includes(token)) candidates.push(token);
  }
  return candidates.slice(0, 2);
}

function normalizeLeagueEvent(event) {
  if (typeof event === "string") {
    return {
      date: "",
      kind: "",
      text: event,
      teams: leagueEventTeams({}, event),
    };
  }

  const date =
    event.date ||
    event.event_date ||
    event.created_at ||
    event.day ||
    "";

  const kind =
    event.kind ||
    event.type ||
    event.category ||
    "";

  const text =
    event.text ||
    event.headline ||
    event.summary ||
    event.message ||
    event.description ||
    event.details ||
    event.body ||
    event.content ||
    "";

  return {
    date: textValue(date),
    kind: textValue(kind),
    text: textValue(text || event),
    teams: leagueEventTeams(event, textValue(text || event)),
  };
}

function postLine(post) {
  if (typeof post === "string") return escapeHtml(post);
  const header = `${post.date || ""} ${post.handle || post.author || ""} [${post.sentiment ?? "0.0"}] ${post.subject || post.event_subject || ""}`;
  return `<strong>${escapeHtml(header)}</strong><span>${escapeHtml(post.text || post.body || post.content || "")}</span>`;
}

function scoreLine(game) {
  if (game.away_score === null || game.away_score === undefined || game.away_score === "") return "";
  if (game.home_score === null || game.home_score === undefined || game.home_score === "") return "";
  const away = Number(game.away_score);
  const home = Number(game.home_score);
  if (Number.isFinite(away) && Number.isFinite(home)) return `${away}-${home}`;
  return "";
}

function rating(row, key) {
  const displayRatings = row.display_ratings || {};
  if (key === "rebound") key = "rebounding";
  if (key === "offense") {
    if (displayRatings.offense != null) return displayRatings.offense;
    const displayParts = [displayRatings.shooting, displayRatings.creation, displayRatings.passing].map(Number).filter(Number.isFinite);
    if (displayParts.length) return displayParts.reduce((sum, item) => sum + item, 0) / displayParts.length;
  } else if (displayRatings[key] != null || displayRatings[key.toUpperCase()] != null) {
    return displayRatings[key] ?? displayRatings[key.toUpperCase()];
  }
  const ratings = row.ratings || row.attributes || row.traits || {};
  if (key === "offense") {
    if (row.offense != null || ratings.offense != null) return row.offense ?? ratings.offense;
    const parts = [ratings.shooting, ratings.creation, ratings.passing].map(Number).filter(Number.isFinite);
    if (parts.length) return parts.reduce((sum, item) => sum + item, 0) / parts.length;
  }
  return row[key] ?? ratings[key] ?? ratings[key.toUpperCase()] ?? "";
}

function statsContextLabel(context) {
  if (!context) return "";
  if (typeof context === "string") return context;
  return context.label || context.source || textValue(context);
}

function heightFromRow(row) {
  if (row.height) return row.height;
  if (row.height_inches) {
    const inches = Math.round(Number(row.height_inches));
    return `${Math.floor(inches / 12)}'${inches % 12}"`;
  }
  return "";
}

function mpgFromRow(row) {
  return row.mpg ?? row.display_mpg ?? row.season_minutes_per_game ?? row.minutes_projection ?? "";
}

function statFromRow(row, stat) {
  const key = `${stat}_per_game`;
  const short = { points: "ppg", rebounds: "rpg", assists: "apg" }[stat];
  return row[short] ?? row[key] ?? "";
}

function tradeHeadline(candidate) {
  const explicit = candidate?.headline || candidate?.summary?.headline || candidate?.proposal?.headline;
  if (explicit) return explicit;
  const proposal = candidate?.proposal || {};
  const fromTeam = teamLabel(proposal.from_team_id || proposal.from_team || "");
  const toTeam = teamLabel(proposal.to_team_id || proposal.to_team || "");
  const labels = (assets) => (assets || []).map((asset) => asset.label || asset.name || asset.value).filter(Boolean).join(", ") || "future considerations";
  if (fromTeam || toTeam) return `${fromTeam || "One team"} sends ${labels(proposal.from_assets)}; ${toTeam || "the other team"} sends ${labels(proposal.to_assets)}.`;
  return "Trade offer";
}

function money(value) {
  if (value === undefined || value === null || value === "") return "";
  const num = Number(value);
  if (Number.isFinite(num)) return `$${num.toFixed(1)}M`;
  return String(value);
}

function compactMarketMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  return `$${num.toFixed(1).replace(/\.0$/, "")}M`;
}

function compactSalaryYears(rows) {
  return Object.entries(rows || {})
    .filter(([, value]) => value !== null && value !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .slice(0, 2)
    .map(([season, value]) => `${season} ${money(value)}`)
    .join(" / ") || "—";
}

function signedMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "";
  return `${num >= 0 ? "+" : "−"}$${Math.abs(num).toFixed(1)}M`;   // "+$14.7M", "−$3.2M"
}

// Offseason steps live in one chip in the top bar, beside the date (taste deck round 2): the phase name and "Step N
// of 4"; clicking opens the four stops with their dates, the current one marked with its waiting decisions.
const OFFSEASON_PHASE_STOPS = {re_signing: "decide_who_to_keep", draft_lottery: "decide_who_to_keep", draft: "decide_who_to_keep",
  free_agency: "make_offers", offseason: "finalize", training_camp: "finalize", preseason: "set_the_roster"};

function offseasonStepsChip(phase) {
  const room = state.data?.freeagency || {};
  const summer = room.offseason_checklist;
  const stop = (phase === "preseason" ? "set_the_roster" : room.stop || summer?.stop) || OFFSEASON_PHASE_STOPS[phase];
  if (!stop || !OFFSEASON_PHASE_STOPS[phase]) return "";
  const list = phase === "preseason" ? state.data?.setRoster || {} : summer || {};
  const dates = list.calendar || offseasonCalendar();
  const pending = (list.items || []).filter((item) => item.status === "pending").length + (phase === "preseason" ? 0 : (room.offer_sheets?.for_you || []).length);
  const number = OFFSEASON_STOPS.findIndex(([key]) => key === stop) + 1;
  return `<details class="season-steps-chip" data-season-steps>
      <summary title="The four offseason steps"><span>${escapeHtml(seasonPhaseLabel(phase))}</span><b>Step ${number} of 4</b>${pending ? `<em title="${pending} decision${pending === 1 ? "" : "s"} waiting">${pending}</em>` : ""}<i aria-hidden="true">▾</i></summary>
      <div class="season-steps-menu">${offseasonStopTimeline(stop, dates, pending)}</div>
    </details>`;
}

// FA-REAL slice 2: the offseason phases in the words of the four stops.
function seasonPhaseLabel(phase) {
  return {re_signing: "Decide Who To Keep", free_agency: "Free Agency", offseason: "Late Summer",
          training_camp: "Training Camp", preseason: "Preseason · Set The Roster"}[phase] || rowLabel(phase);
}

function rowLabel(value) {
  return String(value || "").replaceAll("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function teamLabel(team) {
  if (!team) return "";
  if (typeof team === "string") return team.replace("team_", "").toUpperCase();
  return team.abbrev || team.name || team.id || textValue(team);
}

function shortName(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || "";
  return `${parts[0][0]}. ${parts[parts.length - 1]}`;
}

function userTeam() {
  const multiplayerTeam = multiplayerTeamAbbrev();
  if (multiplayerTeam) return multiplayerTeam;
  return teamLabel(state.home?.save?.user_team || state.home?.save?.team || "");
}

function setBusy(isBusy) {
  isBusy = isBusy || Boolean(state.simulationRunning);
  state.busy = isBusy;
  document.body.classList.toggle("busy", isBusy);
  // Buttons are only switched off while a simulation the user started is playing (that screen has its own sim display
  // and the server is busy with it). A save-changing request, a page loading or the clock's refresh leaves them alone
  // (round 5, smooth.js): the request itself runs in turn and the pressed button shows its own mark.
  const lockScreen = isBusy && Boolean(state.simulationRunning || state.draftPlaybackRunning);
  if (!lockScreen && !state.screenLocked) return;
  state.screenLocked = lockScreen;
  for (const control of document.querySelectorAll("button, select, input, textarea")) {
    if (control.closest("#seasonSlideshow, #simNotices, .day-clock")) continue;  // the slideshow, sim notices and the clock stay live
    // A field being typed in keeps its focus when something refreshes behind it (the real-time clock's refreshes do).
    if (control === document.activeElement && control.matches('textarea, input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]):not([type=range])')) continue;
    if (control.matches('[data-simulation-stop]')) {
      control.disabled = Boolean(state.simulationStopRequested);
      delete control.dataset.busyDisabled;
      continue;
    }
    if (control.matches('[data-phase-command="lottery-skip"], [data-draft-playback-skip]:not([data-skip-requested])')) {
      control.disabled = false;
      delete control.dataset.busyDisabled;
      continue;
    }
    if (lockScreen) {
      if (!control.disabled) {
        control.dataset.busyDisabled = "true";
        control.disabled = true;
      }
      continue;
    }
    if (control.dataset.busyDisabled === "true") {
      control.disabled = false;
      delete control.dataset.busyDisabled;
    }
  }
}

function setAppLoading(visible) {
  const dialog = document.getElementById("appLoading");
  if (!dialog) return;
  dialog.hidden = !visible;
  dialog.setAttribute("aria-hidden", String(!visible));
}

async function showAppLoading() {
  const startedAt = performance.now();
  setAppLoading(true);
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return startedAt;
}

async function hideAppLoading(startedAt) {
  if (startedAt !== null) {
    const remaining = 400 - (performance.now() - startedAt);
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
  }
  setAppLoading(false);
}

// In-game yes/no question. Replaces window.confirm, which some embedded browsers (the Claude app's browser pane)
// silently answer "no" without showing anything, so buttons that asked first did nothing (playtest 2026-11-21).
function askConfirm(message, { confirmLabel = "Confirm", cancelLabel = "Cancel", title = "Please confirm" } = {}) {
  return new Promise((resolve) => {
    const previous = document.activeElement;
    const root = document.createElement("div");
    root.className = "ask-confirm-root";
    root.innerHTML = `
      <div class="ask-confirm" role="alertdialog" aria-modal="true" aria-labelledby="askConfirmTitle" aria-describedby="askConfirmText">
        <header><h3 id="askConfirmTitle">${escapeHtml(title)}</h3></header>
        <p id="askConfirmText">${escapeHtml(String(message || ""))}</p>
        <footer>
          <button type="button" class="ui-command" data-ask-cancel>${escapeHtml(cancelLabel)}</button>
          <button type="button" class="ui-command ask-confirm-ok" data-ask-ok>${escapeHtml(confirmLabel)}</button>
        </footer>
      </div>`;
    const finish = (answer) => {
      document.removeEventListener("keydown", onKey, true);
      root.remove();
      if (previous && typeof previous.focus === "function") previous.focus();
      resolve(answer);
    };
    const onKey = (event) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); finish(false); }
      else if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); finish(true); }
    };
    root.addEventListener("click", (event) => { if (event.target === root) finish(false); });
    root.querySelector("[data-ask-cancel]").addEventListener("click", () => finish(false));
    root.querySelector("[data-ask-ok]").addEventListener("click", () => finish(true));
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(root);
    root.querySelector("[data-ask-ok]").focus();
  });
}

function showToast(message, isError = false) {
  if (isError) globalThis.GameSound?.play("blocked");
  els.toast.textContent = message;
  els.toast.classList.toggle("bad", isError);
  els.toast.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    els.toast.hidden = true;
  }, 3800);
}

function textValue(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(textValue).join(", ");
  if (typeof value === "object") {
    return Object.entries(value).map(([key, item]) => `${key}: ${textValue(item)}`).join(" | ");
  }
  return String(value);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}

// One shared way to make a team's logo or name open its team page (team-page.js listens for the attribute).
// Returns ' data-team-page="BOS"' for a real team abbreviation, and nothing for free agents, colleges or blanks.
function teamPageAttr(team) {
  const abbrev = String(team?.abbrev || team || "").trim().toUpperCase();
  return /^[A-Z]{2,4}$/.test(abbrev) && abbrev !== "FA" ? ` data-team-page="${abbrev}" role="link" tabindex="0"` : "";
}
