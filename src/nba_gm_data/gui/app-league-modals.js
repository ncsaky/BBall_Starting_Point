/* app-league-modals.js: league and calendar views, settings, player finder, box scores, settings and photo-credit pop-ups, issue reports. Split out of app.js (2026-11-30); loads after it, in index.html order. */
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
  const current = globalThis.DayClock?.today?.() || String(state.home?.save?.current_date || "").slice(0,10);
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
  const narrative = state.data.settings || {};
  els.content.innerHTML = `
    <section class="section featured">
      ${sectionHead("Settings")}
      <div class="grid-2">
        <div class="item"><strong>Narrative</strong><span class="muted">${escapeHtml(narrative.status || "")} | ${escapeHtml(narrative.provider || "")} ${escapeHtml(narrative.model || "")}</span></div>
      </div>
      <div class="toolbar">
        <button id="replayGameTutorial">Replay Tutorial</button>
        <button id="leaveGame">Leave Game</button>
      </div>
    </section>`;
  document.getElementById("replayGameTutorial").addEventListener("click", async () => {
    state.view = "dashboard";
    await refreshHome();
    startGameTutorial(true);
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

async function openPlayerFinderModal(options = {}) {
  const save = state.currentSave, team = userTeam(), modal = state.modal;
  const payload = await action("player_finder", savePayload());
  if (state.currentSave !== save || userTeam() !== team || state.modal !== modal) return;
  const previous = state.playerFinder?.saveId === state.currentSave ? state.playerFinder : {};
  state.playerFinder = {payload, saveId:state.currentSave, name:previous.name || "", filters:previous.filters || [], sortField:previous.sortField || "overall", sortDirection:previous.sortDirection || "desc"};
  const scouting = options?.scouting === true;
  state.modal = {kind:"playerFinder", title:scouting ? "Scout upgrades" : "Player Finder", scouting};
  renderModal();
}

function playerFinderModalBody() {
  const finder = state.playerFinder || {}, payload = finder.payload || {};
  if (state.modal?.scouting) return '<div class="scout" data-scout></div>';
  const scout = finder.saveId && globalThis.ScoutUpgrades ? '<button type="button" class="ui-command" data-start-scout>Scout upgrades</button>' : "";
  return `<div class="player-finder-search"><label>Player name<input type="search" data-player-finder-name value="${escapeAttr(finder.name || "")}" placeholder="Search all players…" autocomplete="off"></label><button type="button" class="ui-command" data-player-finder-add>+ Filter</button>${scout}<span id="playerFinderCount" role="status" aria-live="polite"></span></div><div class="player-finder-filters" data-player-finder-filters>${playerFinderFiltersMarkup()}</div><div class="player-finder-table-wrap" id="playerFinderTableWrap">${playerFinderTable(filteredPlayerFinderRows(payload.rows || []))}</div>`;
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
  // Team Stats takes the player box score's height, so turning the page doesn't change the pop-up's size.
  const matchHeights = () => {
    const [team, players] = pages, comparison = team?.querySelector?.('.box-score-team-comparison');
    if (!comparison || !players) return;
    const hidden = players.hidden;
    players.hidden = false;
    const height = players.offsetHeight;
    players.hidden = hidden;
    if (height) comparison.style.height = `${height}px`;
  };
  const showPage = index => {
    const shell = root.querySelector('.modal-shell'), before = shell?.offsetHeight;
    modal.boxScorePage = ((index % pages.length) + pages.length) % pages.length;
    pages.forEach((page, pageIndex) => { page.hidden = pageIndex !== modal.boxScorePage; });
    root.querySelector('[data-box-score-page-title]').textContent = pages[modal.boxScorePage].dataset.pageTitle;
    root.querySelector('[data-box-score-page-count]').textContent = `${modal.boxScorePage + 1}/${pages.length}`;
    // A page too tall to match (a long series list, a small window) still grows or shrinks smoothly.
    const after = shell?.offsetHeight;
    if (before && after && Math.abs(after - before) > 1 && shell.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shell.animate([{height: `${before}px`}, {height: `${after}px`}], {duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)'});
    }
  };
  matchHeights();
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
  // Opens ordered by points; players who did not play stay at the bottom.
  const played = (row) => !(row.minutes !== null && row.minutes !== undefined && Number(row.minutes) === 0);
  const ordered = [...players].sort((a, b) => played(b) - played(a) || Number(b.points || 0) - Number(a.points || 0));
  return `<div class="box-score-player-table-wrap"><table class="box-score-player-table">
    <thead><tr>${headers.map((header) => `<th${header === "PTS" ? ' data-sorted="descending"' : ""}>${header}</th>`).join("")}</tr></thead>
    <tbody>${ordered.map((row) => row.minutes !== null && row.minutes !== undefined && Number(row.minutes) === 0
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
    // Game night (2026-12-10): the box score's summary and players tabs (game-night.js); the old two pages stay as
    // the fallback if that file is missing.
    const night = globalThis.GameNight;
    state.modal = {
      kind: gameIds.length ? "playoffBoxScore" : "boxScore",
      title: night ? "Box score" : `${teamLabel(box.away_team)} ${box.away_score} @ ${teamLabel(box.home_team)} ${box.home_score}`,
      subtitle: "",
      body: night ? night.body(box) : boxScoreModalBody(box),
      box,
      boxScorePage: Number(options.page) === 1 ? 1 : 0,
      gameIds,
      gameIndex: resolvedIndex,
      seriesId: options.seriesId || "",
      flyFrom: options.flyFrom || "",
    };
    renderModal();
    if (options.flyFrom) standingsFlight(els.modalRoot?.querySelector(".modal-shell"), false, options.flyFrom);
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

// A window come back to with Back is stored with the HTML it had when another window covered it. The trade windows are
// drawn again from what is true now (an offer answered or withdrawn since must not come back).
function freshenRestoredModal() {
  const kind = state.modal?.kind;
  if (kind === "tradeOffers") globalThis.TradeTalks?.freshenInbox?.(state.modal);
  else if (kind === "tradeRoom" && typeof tradeRoomModalBody === "function") {
    if (state.tradeOffersOpen) state.modal.offers = (state.data.dashboardOffers || state.data.offers || {}).offers || [];
    state.modal = {...state.modal, body: tradeRoomModalBody()};
  }
}

function closeModal() {
  if(typeof acknowledgeClosedWantReminder==='function')acknowledgeClosedWantReminder();
  if (state.modal?.kind === "staffNegotiation" && state.modal.submitting) return;
  if ((state.modal?.kind === "standings" || state.modal?.flyFrom) && !state.modal.leaving) {
    const modal = state.modal, flight = standingsFlight(els.modalRoot?.querySelector(".modal-shell"), true, modal.flyFrom);
    if (flight) { modal.leaving = true; flight.finished.finally(() => { if (state.modal === modal) closeModal(); }); return; }
  }
  const postseasonBoundary = state.modal?.kind === "postseason" ? state.modal.postseasonBoundary : "";
  if (postseasonBoundary) {
    state.postseasonReviewedSave = state.currentSave;
    state.postseasonReviewedDate = postseasonBoundary;
    try { localStorage.setItem(postseasonReviewKey(postseasonBoundary), "1"); } catch {}
  }
  const refreshStaff = state.modal?.kind === "staffNegotiation" && state.modal.staffNeedsRefresh;
  if (state.modal?.kind === "freeAgentComparison") state.freeAgentCompareMode = true;
  state.modal = GameInterface.previousModal();
  freshenRestoredModal();
  renderModal();
  if (state.modal?.kind === "tradeRoom") {
    // As when the Trade Room is opened: its conversation is read again, and so is a deal a move touched meanwhile.
    if (state.tradeNego && !state.simulationRunning) globalThis.TradeOffer?.refresh?.()?.catch?.(() => {});
    globalThis.TradeFresh?.reopened?.()?.catch?.(() => {});
  }
  if (postseasonBoundary) window.CardBoard?.open("phase-playoffs-bracket");
  if(!state.modal && typeof maybeShowWantReminder==='function')maybeShowWantReminder();
  if (!state.modal) window.SimRecap?.maybeOpen();
  if (!state.modal) maybeOpenSeasonSlideshow();
  if (refreshStaff) refreshHome().catch(error => showToast(error.message || "Could not refresh coaching staff.", true));
}

function openSettingsModal() {
  // The welcome holds the screen: Settings waits until it ends (it opened behind it from the keyboard, UI-SCREENS-1202).
  if (state.tutorial) return;
  // Organised in sections (user, 2026-11-24: "completely disorganized"): Game, Look, Sound, Help, Credits, each a
  // row with its label on the left and its control on the right; every choice is the standard long pill.
  const game = state.home?.game_settings || {};
  const onOff = (attr, on) => settingsPill("", [["off", "Off"], ["on", "On"]].map(([key, label]) => `<button type="button" ${attr}="${key}" aria-pressed="${(key === "on") === Boolean(on)}">${label}</button>`).join(""));
  state.modal = {
    kind: "dashboardSettings",
    title: "Settings",
    subtitle: "",
    body: `
      ${state.currentSave ? `<section class="settings-group settings-game">
        <h4>Game</h4>
        ${typeof simWatchSettingsRows === "function" ? simWatchSettingsRows(onOff) : ""}
        ${globalThis.DayClock?.settingsRows ? globalThis.DayClock.settingsRows(onOff) : ""}
      </section>` : ""}
      <section class="settings-group">
        <h4>Look</h4>
        ${typeof cardTransparencyMenuMarkup === "function" ? cardTransparencyMenuMarkup() : ""}
        ${typeof uiLookMenuMarkup === "function" ? uiLookMenuMarkup("font") + uiLookMenuMarkup("buttons") + uiLookMenuMarkup("motion") : ""}
      </section>
      ${soundMenuMarkup(onOff)}
      <section class="settings-group">
        <h4>Help</h4>
        <div class="settings-actions"><button type="button" data-welcome-open>Welcome</button><button type="button" data-settings-slideshows>Slideshows</button><button type="button" data-replay-tutorial>Quick tour</button><button type="button" data-interface-shortcuts>Keyboard shortcuts</button><button type="button" class="ui-command" data-report-issue>Report a Problem</button></div>
        ${settingsRow("Page tips", onOff("data-tips-choice", typeof tipsOn === "function" ? tipsOn() : true), "A short note the first time you open Trades, Minutes, Free agency, Contracts or Draft in a save.")}
        <div class="settings-actions"><button type="button" data-tips-reset>Show page tips again</button></div>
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

// The season slideshows, reachable at any time from the sidebar (they used to sit in Settings): one button for each kind
// of slideshow in each season, newest season first (season_slides.available_slideshows lists each kind once a season).
const SLIDESHOW_KIND_LABELS = {welcome: "Welcome", outlook: "Preseason Outlook", recap: "Year-End Recap", farewell: "Farewells"};
function seasonSlideshowMenuMarkup() {
  if (!state.currentSave) return "";
  const rows = seasonSlideshowsAvailable();
  // The Welcome is always there: your team and situation, drawn from today's save.
  const welcome = `<div class="slideshow-season"><b>Your team</b><div class="settings-actions" role="group" aria-label="Welcome"><button type="button" data-season-slideshow="welcome">Welcome</button></div></div>`;
  if (!rows.length) return welcome;
  const seen = new Set();
  const seasons = new Map();
  for (const row of rows) {
    if (row.kind === "outlook" && row.season === state.home?.save?.season && state.home?.save?.phase !== "fantasy_draft") continue;
    const key = `${row.season}|${row.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!seasons.has(row.season)) seasons.set(row.season, []);
    seasons.get(row.season).push(row);
  }
  const order = ["outlook", "recap", "farewell"];
  return welcome + [...seasons.entries()].sort((a, b) => String(b[0]).localeCompare(String(a[0]))).map(([season, items]) => {
    const buttons = items.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
      .map(row => `<button type="button" data-season-slideshow="${escapeAttr(row.kind)}" data-season="${escapeAttr(row.season)}">${escapeHtml(SLIDESHOW_KIND_LABELS[row.kind] || row.label)}</button>`);
    return `<div class="slideshow-season"><b>${escapeHtml(season)}</b><div class="settings-actions" role="group" aria-label="${escapeAttr(`${season} slideshows`)}">${buttons.join("")}</div></div>`;
  }).join("");
}

function openSeasonSlideshowsModal() {
  const body = seasonSlideshowMenuMarkup();
  if (!body || state.tutorial) return;
  state.modal = {kind: "seasonSlideshows", title: "Slideshows", subtitle: "", body: `<div class="slideshow-menu">${body}</div>`};
  renderModal();
}

// "Report a problem" packs a note, the recent game log and (if ticked) the open save into one ZIP the game saves on
// this computer; the tester sends that file to the developer by hand. Nothing is uploaded.
function reportSavePath() {
  if (state.currentSave) return state.currentSave;
  const picked = typeof selectedStartupSave === "function" ? selectedStartupSave() : null;
  return picked?.status === "ok" ? picked.path : "";
}

async function openIssueReport() {
  if (state.tutorial || state.busy) return;
  const report = GameFeedback.snapshot(state);
  const savePath = reportSavePath();
  state.modal = {
    kind: "issueReport", title: "Report a Problem", subtitle: "",
    report, savePath,
    body: `<form class="issue-report-form" data-issue-report-form>
      <label><span>What went wrong?</span><input name="summary" maxlength="200" required /></label>
      <label><span>What were you doing? <small>Optional</small></span><textarea name="steps" maxlength="3000" rows="3"></textarea></label>
      <label><span>What did you expect? <small>Optional</small></span><textarea name="expected" maxlength="3000" rows="2"></textarea></label>
      <label><span>What happened instead? <small>Optional</small></span><textarea name="actual" maxlength="3000" rows="2"></textarea></label>
      ${savePath ? `<label class="issue-report-check"><input type="checkbox" name="include_save" checked /> Include my save, so the problem can be reproduced</label>` : ""}
      <p class="issue-report-privacy">Nothing is sent anywhere. The game saves one file on this computer; you send it to the developer yourself.</p>
      <details><summary>Screen details included</summary><pre data-issue-diagnostics>${escapeHtml(JSON.stringify(report, null, 2))}</pre></details>
      <p data-issue-report-status role="status" aria-live="polite"></p>
      <button type="submit" class="ui-command">Save Problem Report</button>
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

async function saveIssueReport(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const modal = state.modal;
  const status = form.querySelector("[data-issue-report-status]");
  const button = form.querySelector('button[type="submit"]');
  const notes = Object.fromEntries(["summary", "steps", "expected", "actual"].map(key => [key, form.elements.namedItem(key).value.slice(0, 3000)]));
  const includeSave = Boolean(modal.savePath) && form.elements.namedItem("include_save")?.checked !== false;
  status.textContent = "Packing your report…";
  status.classList.remove("is-error");
  button.disabled = true;
  try {
    const result = await action("problem_report", {save_path: modal.savePath || undefined, include_save: includeSave, notes, client_report: {...modal.report, notes}});
    status.textContent = `Saved ${result.filename} in ${result.folder}. Send that file to the developer.${result.included_save || !includeSave ? "" : " Your save could not be included."}`;
    button.textContent = "Saved";
  } catch (error) {
    status.textContent = error.message || String(error);
    status.classList.add("is-error");
    button.disabled = false;
  }
}

