/* app-phase-pages.js: phase workspaces: the franchise journey, fantasy draft, player quick cards, playoff stats and injuries. Split out of app.js (2026-11-30); loads after it, in index.html order. */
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
    <div class="unified-profile-metrics">${primary.map(([label, value, rank]) => `<div><span>${label}</span><strong>${TeamRating.format(value)}</strong><small>#${escapeHtml(rank || count)}/${escapeHtml(count)}</small></div>`).join("")}</div>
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
            <div><small>OVR</small><strong>${TeamRating.format(metrics.overall)}</strong></div>
            <div><small>OFF</small><strong>${TeamRating.format(metrics.offense)}</strong></div>
            <div><small>DEF</small><strong>${TeamRating.format(metrics.defense)}</strong></div>
            <div><small>DEPTH</small><strong>${TeamRating.format(metrics.depth)}</strong></div>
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
    ["Playoff level", ratings.playoff],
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

async function draftProspectCard(prospectId, outlookRow = null) {
  const row = outlookRow || [...draftBoardRows(state.data.draft?.draft_board || {}), ...draftBoardRows(state.data.dashboardProspects || {})]
    .find(item => String(item.id) === String(prospectId));
  if (!row) return;
  const detail = await action("prospect_card", {...savePayload(), prospect_id:prospectId, year:row.prospect?.draft_year});
  if (!detail) return;
  await openPlayerCardOnClipboard({
    key:`prospect:${prospectId}`, title:`${detail.name || row.name || "Prospect"} · Prospect Card`, kind:"prospect",
    body:approvedPlayerCardBody({...detail, board_rank:detail.board_rank ?? row.consensusRank, board_outlook:row}),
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
        ${playoffMatchupSlot(room)}
        <aside class="phase-leaders-panel playoff-stats-panel" data-playoff-stats>
          ${playoffStatsTable(state.data.playoffLeaders?.leaders || [], state.playoffStatsSort)}
        </aside>
        <aside class="playoff-stats-panel playoff-injuries-panel" data-playoff-injuries>
          ${playoffInjuriesCard(state.data.playoffInjuries)}
        </aside>
      </div>
    </div>`;
}

// Your next playoff matchup under Home's bracket (Pass 9): both starting fives, position by position, with this season's
// points, rebounds and assists. No ratings, no edge, no chance to win. While the opponent is unknown: your five over each
// possible opponent's. Asked for on its own once the bracket is on screen (loadPlayoffMatchup), never during a sim.
const MATCHUP_SLOTS = ["PG", "SG", "SF", "PF", "C"];
const matchupTeamId = () => state.home?.save?.user_team?.id || "";

function inPostseason(room) {
  const own = state.home?.save?.user_team;
  if (!own) return false;
  const mine = matchupTeamId(), abbrev = teamLabel(own);
  const is = (team) => Boolean(team) && (team.id === mine || team.abbrev === abbrev);
  return (room?.series || []).some((series) => !String(series.id).startsWith("preview:") && (series.teams || []).some(is))
    || Object.values(room?.play_in || {}).some((playIn) => Object.values(playIn.teams || {}).some(is));
}

// One line from what the bracket already holds: how your last series or play-in game ended, or the series just set.
function playoffMatchupLine(room) {
  const abbrev = teamLabel(state.home?.save?.user_team);
  const rounds = ["first_round", "conference_semifinals", "conference_finals", "finals"];
  const yours = (room?.series || []).filter((series) => !String(series.id).startsWith("preview:") && (series.teams || []).some((team) => team?.abbrev === abbrev))
    .sort((a, b) => rounds.indexOf(a.round) - rounds.indexOf(b.round)).pop();
  if (yours) {
    const me = yours.teams.findIndex((team) => team?.abbrev === abbrev), other = yours.teams[1 - me]?.abbrev || "";
    const winner = yours.winner?.abbrev;
    if (!winner) return `Next series: ${abbrev} vs ${other}`;
    const score = `${Math.max(...yours.score)}–${Math.min(...yours.score)}`;
    return winner === abbrev ? `${abbrev} beat ${other} ${score}` : `Season over: ${winner} won ${score}`;
  }
  for (const playIn of Object.values(room?.play_in || {})) {
    const games = playIn.games || [];
    for (let index = games.length - 1; index >= 0; index -= 1) {
      const game = games[index];
      const sides = [[game.home_team?.abbrev, game.home_score], [game.away_team?.abbrev, game.away_score]].sort((a, b) => b[1] - a[1]);
      if (!sides.some(([team]) => team === abbrev) || sides[0][1] === null || sides[0][1] === undefined) continue;
      const score = `${sides[0][1]}–${sides[1][1]}`;
      if (sides[0][0] === abbrev) return `${abbrev} beat ${sides[1][0]} ${score}`;
      return index === 0 ? `${sides[0][0]} beat ${abbrev} ${score}` : `Season over: ${sides[0][0]} won ${score}`;
    }
  }
  return "";
}

// A possible opponent's series as it stands, from its side ("1–0"); empty in the play-in, where there is none.
function matchupSeriesScore(room, abbrev) {
  const series = (room?.series || []).find((item) => !String(item.id).startsWith("preview:") && item.round === room.round && (item.teams || []).some((team) => team?.abbrev === abbrev));
  if (!series) return "";
  const index = series.teams.findIndex((team) => team?.abbrev === abbrev);
  return `${series.score?.[index] || 0}–${series.score?.[1 - index] || 0}`;
}

const playoffMatchupShell = (body, extra = "") => `<section class="playoff-matchup${extra}" aria-label="Next matchup">${body}</section>`;

function playoffMatchupCard(matchup, room = {}) {
  if (!matchup) return "";
  const logo = (team) => (teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt=""${globalThis.teamPageAttr?.(team) ?? ""}>` : "");
  const name = (team, score = "") => `<span class="playoff-matchup-team">${logo(team)}<b${globalThis.teamPageAttr?.(team) ?? ""}>${escapeHtml(team)}</b>${score !== "" ? `<i data-matchup-score="${escapeAttr(team)}">${score}</i>` : ""}</span>`;
  const either = () => matchup.waiting.map((team) => name(team)).join(`<span>or</span>`);
  if (matchup.waiting && !matchup.rivals) return playoffMatchupShell(`<h3>Waiting for ${either()}</h3>`, " is-waiting");
  const mine = teamLabel(state.home?.save?.user_team);
  const player = (row) => (row ? `<button type="button" class="playoff-matchup-player" data-dashboard-player-card="${escapeAttr(row.id)}" aria-label="Open ${escapeAttr(row.name || "")} player card">${playerHeadshotMarkup(row, "roster-player-headshot")}<b>${escapeHtml(row.name || "")}</b><span>${[row.points, row.rebounds, row.assists].map((value) => Number(value || 0).toFixed(1)).join(" · ")}</span></button>` : `<span></span>`);
  const side = (team, rows, score) => `${name(team, score)}${MATCHUP_SLOTS.map((slot, index) => player(rows?.[index])).join("")}`;
  const grid = (sides) => `<div class="playoff-matchup-grid">
        <span class="playoff-matchup-key">PTS · REB · AST</span>${MATCHUP_SLOTS.map((slot) => `<span class="playoff-matchup-slot">${slot}</span>`).join("")}
        ${sides}
      </div>`;
  if (matchup.waiting) {
    const two = matchup.rivals.length > 1;
    const title = two ? `Waiting for ${either()}` : `Next: ${name(matchup.rivals[0].team)}`;
    return playoffMatchupShell(`<h3>${title}</h3>${grid(`${side(mine, matchup.mine, "")}${matchup.rivals.map((rival) => side(rival.team, rival.five, matchupSeriesScore(room, rival.team))).join("")}`)}`, two ? " is-three" : "");
  }
  const where = matchup.home === true ? "vs" : "at";
  const when = formatDashboardShortDate(matchup.date) || "";
  return playoffMatchupShell(`<h3>Next ${where} ${escapeHtml(matchup.opponent || "")}<span>${escapeHtml(when)}</span></h3>
      ${grid(`${side(mine, matchup.mine, "")}${side(matchup.opponent, matchup.theirs, "")}`)}`);
}

// What the reserved space holds now: the result line, else the last answer for this save, else nothing yet.
function playoffMatchupBody(room) {
  const held = state.playoffMatchup?.save === state.currentSave ? state.playoffMatchup : null;
  const line = held?.line || (held && held.data === null ? playoffMatchupLine(room) : "");
  if (line) return playoffMatchupShell(`<h3>${escapeHtml(line)}</h3>`);
  return (held?.data && playoffMatchupCard(held.data, room)) || playoffMatchupShell("");
}

function playoffMatchupKey(room) {
  return [state.currentSave, state.home?.save?.current_date, globalThis.Smooth?.changes, room?.round,
    (room?.series || []).filter((series) => !String(series.id).startsWith("preview:")).map((series) => `${series.id}:${series.status === "completed"}`).join()].join("|");
}

function playoffMatchupSlot(room) {
  if (!inPostseason(room)) return "";
  if (globalThis.requestAnimationFrame) requestAnimationFrame(() => setTimeout(loadPlayoffMatchup, 0));
  return playoffMatchupBody(room);
}

function drawPlayoffMatchup() {
  const room = state.data.playoffs || {};
  const fresh = document.createElement("template");
  fresh.innerHTML = playoffMatchupBody(room).trim();
  const next = fresh.content.firstElementChild;
  for (const panel of document.querySelectorAll(".playoff-matchup")) {
    panel.className = next.className;
    panel.innerHTML = next.innerHTML;
    wireDashboardPlayerCards(panel);
  }
}

// One ask per state of the postseason. An answer overtaken by another sim is dropped.
async function loadPlayoffMatchup() {
  const room = state.data.playoffs;
  if (state.simulationRunning || !room || !inPostseason(room)) return;
  const key = playoffMatchupKey(room), save = state.currentSave, run = state.playoffSimRun || 0;
  if (state.playoffMatchup?.asked === key) return;
  state.playoffMatchup = {...(state.playoffMatchup?.save === save ? state.playoffMatchup : {}), save, asked: key};
  let answer;
  try {
    answer = await action("playoff_matchup", savePayload(), {lane: "background"});
  } catch {
    if (state.playoffMatchup?.asked === key) state.playoffMatchup.asked = "";
    return;
  }
  if (state.simulationRunning || run !== (state.playoffSimRun || 0) || state.currentSave !== save
      || playoffMatchupKey(state.data.playoffs) !== key) return;
  state.playoffMatchup = {save, asked: key, data: answer.matchup ?? null};
  drawPlayoffMatchup();
}

// The playoff tables move while days are simmed (user, 2026-12-09): the end-of-day event carries each player's playoff
// line and the injury report's health lines (save.py emit_progress -> app_actions.playoff_progress_tables).
function updatePlayoffTablesDuringSimulation(tables) {
  if (!tables) return;
  const leaders = state.data.playoffLeaders?.leaders;
  if (leaders) {
    const byId = new Map(leaders.map((row) => [String(row.player_id), row]));
    for (const line of tables.stats || []) {
      const row = byId.get(String(line.player_id));
      if (row) Object.assign(row, line);
    }
  }
  const report = state.data.playoffInjuries;
  if (report?.roster) {
    const alive = new Set(tables.teams_alive || report.teams_alive || []);
    const rows = [];
    for (const line of tables.health || []) {
      const who = report.roster[line.player_id];
      if (who && alive.has(who.team_id)) rows.push({ ...who, ...line });
    }
    rows.sort((a, b) => Number(b.overall || 0) - Number(a.overall || 0) || String(a.name || "").localeCompare(String(b.name || "")));
    report.players = rows;
    report.teams_alive = [...alive];
    report.round = tables.round || report.round;
  }
  for (const panel of document.querySelectorAll("[data-playoff-stats]")) {
    const scroll = panel.querySelector(".playoff-stats-scroll");
    const top = scroll?.scrollTop || 0, left = scroll?.scrollLeft || 0;
    panel.innerHTML = playoffStatsTable(leaders || [], state.playoffStatsSort);
    const next = panel.querySelector(".playoff-stats-scroll");
    if (next) { next.scrollTop = top; next.scrollLeft = left; }
    wirePlayoffStatsTable(panel.parentElement || panel);
  }
  for (const panel of document.querySelectorAll("[data-playoff-injuries]")) {
    const scroll = panel.querySelector(".playoff-stats-scroll");
    const top = scroll?.scrollTop || 0;
    panel.innerHTML = playoffInjuriesCard(report);
    const next = panel.querySelector(".playoff-stats-scroll");
    if (next) next.scrollTop = top;
    wireDashboardPlayerCards(panel);
  }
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


