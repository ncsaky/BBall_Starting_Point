/* app-season-cards.js: the season dashboard's cards: identity, heat maps, standings, games, opponent, sortable tables, efficiency, prospects, awards, staff, minutes, development, league wire. Split out of app.js (2026-11-30); loads after it, in index.html order. */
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
        ${viewedTeam !== userTeam() ? globalThis.TradeTalks?.teamCallButton?.(viewedTeam) || "" : ""}
      </div>
      <div class="season-command-actions">
        ${save.current_date === tradeDeadlineDate() ? '<button type="button" class="trade-deadline-today ui-command" data-trade-deadline-open>Trade deadline · Today</button>' : ""}
        <button type="button" data-dashboard-player-finder ${disabled}>Player Finder</button>
        <button type="button" data-dashboard-settings>Settings</button>
      </div>
    </header>
    <main class="season-command-grid">
      <section class="season-command-panel season-front-panel">${globalThis.CardPages?.enabled?.() ? globalThis.HomeFront?.markup?.() || "" : ""}</section>
      <section class="season-command-panel season-home-awards-panel">${globalThis.CardPages?.enabled?.() ? globalThis.HomeDesk?.awardsMarkup?.() || "" : ""}</section>
      <section class="season-command-panel season-stories-panel">${globalThis.CardPages?.enabled?.() ? globalThis.HomeFront?.storiesPage?.() || "" : ""}</section>
      <section class="season-command-panel season-executives-panel">${globalThis.CardPages?.enabled?.() ? globalThis.Executives?.markup?.() || "" : ""}</section>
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
        <section class="season-command-panel season-minutes-panel" data-players-view="${globalThis.CardPages?.enabled?.() ? globalThis.PlayersTable?.current?.() || "minutes" : "minutes"}">${seasonMinutesCard(rows, editable)}</section>
        ${globalThis.CardPages?.enabled?.() ? homeDepthPanel(rows, editable) + homeStaffPanel(dash) : ""}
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
    // The owner's meter is your job security (owner.py); shown only when it moves (Stage 2, owner feature on).
    ...(morale.job_security ? [["Job Security", morale.job_security.value, {secure: 75, review: 55, ultimatum: 20}[morale.job_security.stage]]] : []),
    ["Fans", morale.fan_confidence?.overall ?? morale.fan_confidence ?? 50],
  ];
  // PLAYERS-AS-PEOPLE slice 6: the team's name as a place to play (team_place), its word on hover.
  if (dash.team_place) moraleRows.push(["Place to play", dash.team_place.value, null, `${dash.team_place.word}. ${teamPlaceTitle(dash.team_place)}`]);
  const factors = state.data.dashboardTrends?.four_factors || [];
  return [
    ["Team Signals", broad.map(([label, key, value, rank]) => seasonIdentityBar(label, key, value, rank, count)).join("")],
    ["Morale", moraleRows.map(([label, value, tone, title]) => seasonMoraleBar(label, value, tone, title)).join("")],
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
  return `<div class="season-signal-row" data-team-signal-key="${escapeAttr(key)}" title="${TeamRating.format(value)} team rating · ranked ${numericRank} of ${count}">
    <span>${escapeHtml(label)}</span><i><b style="${performanceBarStyle(width)};background-color:${performanceBarColor(width)} !important"></b></i><strong data-team-signal-rank>#${numericRank}/${count}</strong>
  </div>`;
}

function seasonMoraleBar(label, value, toneScore = null, title = "") {
  // toneScore: the colour's own score when the number's colour would mislead (job security is coloured by its stage).
  // title: a hover line (the team's name as a place to play gives its word).
  const score = clampNumber(Number(value || 0), 0, 100);
  const style = toneScore == null ? performanceBarStyle(score) : `--fill:${score}%;--bar-color:${performanceBarColor(clampNumber(Number(toneScore), 0, 100))}`;
  return `<div class="season-signal-row"${title ? ` title="${escapeAttr(title)}"` : ""}><span>${escapeHtml(label)}</span><i><b style="${style}"></b></i><strong>${score.toFixed(0)}</strong></div>`;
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
        <span>${index + 1}</span><span class="season-standing-team-cell" data-standing-team-id="${escapeAttr(row.team?.id || row.team_id || "")}">${logo ? `<img src="${escapeAttr(logo)}" alt=""${globalThis.teamPageAttr?.(team) ?? ""} />` : ""}<span class="season-standing-team-name">${escapeHtml(team)}</span><i class="season-row-motion" aria-hidden="true" hidden></i></span><span>${Number(row.wins || 0)}-${Number(row.losses || 0)}</span><span>${escapeHtml(winPct(row.win_pct))}</span><span>${escapeHtml(gamesBackLabel)}</span>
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
  const currentText = globalThis.DayClock?.today?.() || String(state.home?.save?.current_date || "").slice(0, 10);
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
      ${game?.__completed && (game.game_id || game.id) ? `<button type="button" class="season-week-node" data-box-score="${escapeAttr(game.game_id || game.id)}" aria-label="Box score: ${escapeAttr(opponent)} ${escapeAttr(iso)}"><img src="${escapeAttr(logo)}" alt="${escapeAttr(opponent)}" /></button>` : `<div class="season-week-node">${logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(opponent)}"${globalThis.teamPageAttr?.(opponent) ?? ""} />` : "<i></i>"}</div>`}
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
  if (match) {
    // The class ahead of the draft: once this season's draft is over (re-signing and free agency come after it, and
    // so does any date from July on), the board turns to the next year's class (user, 2026-12-10).
    const draftYear = Number(match[1]) + 1;
    const afterDraft = ["re_signing", "free_agency"].includes(String(save.phase || "")) || String(save.current_date || "") >= `${draftYear}-07-01`;
    return String(draftYear + (afterDraft ? 1 : 0));
  }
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
    player: {type: "text", col: 1}, age: {first: "asc", col: 2}, position: {first: "asc", col: 3}, ovr: {col: 4},
    role: {type: "text", first: "asc", col: 5}, height: {col: 6},
    minutes: {col: 7}, fatigue: {col: 8},
    // The other views of the Players table (players-table.js): ratings and value, averages, salaries, releases.
    ...Object.fromEntries(["value", "r_offense", "r_defense", "r_shooting", "r_creation", "r_passing", "r_rebounding", "r_rim_deterrence", "r_athleticism", "r_range", "st_games", "st_mpg", "st_points", "st_rebounds", "st_assists", "st_steals", "st_blocks", "st_turnovers", "pay0", "pay1", "pay2", "pay3", "c_left", "c_total", "c_cap", "c_fa", "move_pay", "cost"].map((key) => [key, {col: 7}])),
    guaranteed: {type: "text", first: "asc", col: 7},
  },
  development: {
    player: {type: "text", col: 1}, age: {first: "asc", col: 2},
    movement: {col: 3}, season: {col: 3}, month: {col: 3},
  },
  staff: {name: {first: "asc", type: "text", col: 1}, role: {first: "asc", col: 2}, grade: {col: 3}, contract: {col: 4}},
  "home-staff": {role: {first: "asc", col: 1}, name: {type: "text", col: 2}, grade: {col: 3}, contract: {col: 4}},
  "scout-calls": {year: {col: 1}, prospect: {type: "text", first: "asc", col: 2}, rank: {first: "asc", col: 3}, picked: {first: "asc", col: 4}, now: {col: 5}, best: {col: 6}},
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
  "home-staff": {key: "role", direction: "asc"},
  "staff-market": {key: "grade", direction: "desc"},
  standings: {key: "seed", direction: "asc"},
  opponent: {key: "overall", direction: "desc"},
  "scout-calls": {key: "year", direction: "desc"},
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
      // Players who are out keep their minutes in the plan, so they sort by them too.
      return Number(state.rotationDraft[row.dataset.minuteRow] || 0);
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
      // A card held off the page is not measured (each look made the page lay itself out; the speed pass, 2026-12-10).
      if (!ticker.isConnected || ticker.closest("[hidden]") || ticker.clientWidth < 1) return;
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
          <span>${logo ? `<img src="${escapeAttr(logo)}" alt=""${globalThis.teamPageAttr?.(opponent) ?? ""} />` : ""}<span${globalThis.teamPageAttr?.(opponent) ?? ""}>${escapeHtml(opponent || "—")}</span></span>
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
    if (plot.closest("[hidden]")) return;   // held off the page: drawn when it is placed (the speed pass, 2026-12-10)
    const width = plot.clientWidth, height = plot.clientHeight;
    const size = `${width},${height}`;
    if (width <= 40 || height <= 40 || size === lastSize) return;
    lastSize = size;
    popup.hidden = true;
    pinnedEvent = false;
    plot.innerHTML = seasonEfficiencyCard(state.data.dashboard || {}, width, height, true);
  };
  // Drawn when the page has its size: the observer reports it after the page's own layout and before it is painted.
  // Measuring here, while the page is still being built, laid it all out an extra time (about 190 ms at the end of a
  // sim, pass 3, 2026-12-14).
  seasonEfficiencyResizeObserver = new ResizeObserver(redraw);
  seasonEfficiencyResizeObserver.observe(plot);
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
    return `<img class="season-prospect-origin season-prospect-college-logo" src="/assets/team_logos/colleges/${escapeAttr(collegeLogo)}${collegeLogo === "ohio-state" ? "-wordmark.svg" : ".png"}" alt="${escapeAttr(`${label} logo`)}" title="${escapeAttr(label)}" loading="lazy" decoding="async" />`;
  }
  const initials = label.split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "?";
  return `<span class="season-prospect-origin season-prospect-source-fallback" role="img" aria-label="${escapeAttr(label)}" title="${escapeAttr(label)}">${escapeHtml(initials)}</span>`;
}

// Upcoming Prospects table. Columns: [column, [[sort key, header label, header tip], ...]]. The draft-range column holds two sorts
// (league consensus, your scouts). Numbers start high-to-low on the first click; ranks, names and ages low-to-high.
// Round 14: the same columns and look as the preseason Prospect watch slide; each column its own sortable header.
const SEASON_PROSPECT_COLUMNS = [
  ["name", [["name", "Prospect"]]],
  ["from", [["from", "From", "School or club"]]],
  ["range", [["rank", "League boards", "Where the 30 teams' boards put him: box the middle half, whiskers every team, white tick the consensus, gold dot your scouts"]]],
  ["yours", [["yours", "Your scouts", "Your scouts' board rank (talent only); the arrow is how far they differ from the league"]]],
  ["scouted", [["scouted", "Scouted", "How much of him your scouts have seen"]]],
];
// The full-width board (Home and Front Office > Draft) adds your scouts' outlook between the school and the boards
// (UI notes Dec 7): the same four numbers as the preseason Prospect watch table, in a player page's order.
const SEASON_PROSPECT_OUTLOOK_COLUMNS = [
  ["now", [["now", "Today", "Your scouts' estimate of his overall today"]]],
  ["potential", [["potential", "Expected peak", "The overall your scouts expect him to reach. His true potential stays hidden until he signs and plays"]]],
  ["floor", [["floor", "Floor", "Your scouts' overall for him if he develops poorly"]]],
  ["ceiling", [["ceiling", "Ceiling", "Your scouts' overall for him if he develops very well"]]],
];
const SEASON_PROSPECT_DESC_FIRST = new Set(["now", "potential", "ceiling", "floor", "scouted"]);

// ...and his playstyle label at his peak after the school (prospect-comps.js; today's on hover).
const SEASON_PROSPECT_STYLE_COLUMN = ["style", [["style", "Style", "His likely playstyle at his peak, from your scouts' read and the game's development forecast. Hover for his game today"]]];

function seasonProspectColumns(expanded) {
  return expanded ? [...SEASON_PROSPECT_COLUMNS.slice(0, 2), SEASON_PROSPECT_STYLE_COLUMN, ...SEASON_PROSPECT_OUTLOOK_COLUMNS, ...SEASON_PROSPECT_COLUMNS.slice(2)] : SEASON_PROSPECT_COLUMNS;
}

// An outlook number, as on a player page: one decimal in the game's rating colours (60 red to 98 blue).
function seasonProspectOutlook(value) {
  const number = Number(value);
  if (value == null || value === "" || !Number.isFinite(number)) return "—";
  return `<b class="season-prospect-outlook" style="color:${ratingInkColor(Math.max(0, Math.min(100, (number - 60) / 38 * 100)))}">${number.toFixed(1)}</b>`;
}

function seasonProspectSortValue(row, key) {
  const number = (value) => (value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value));
  // Scouting fog: the outlook comes only from your scouts' read, never from the prospect's own (hidden) numbers.
  if (["now", "potential", "ceiling", "floor"].includes(key)) return number(row.scout?.[key]);
  if (key === "name") return String(row.name || "") || null;
  if (key === "position") return typeof housePositionRank === "function" ? number(housePositionRank(row.position)) : String(row.position || "") || null;
  if (key === "height") { const inches = heightToInches(row.height); return Number.isFinite(inches) ? inches : null; }
  if (key === "rank") return number(row.consensusRank);
  if (key === "from") return String(row.sourceTeam || "") || null;
  if (key === "style") return globalThis.ProspectComps?.label?.(row) || null;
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
  const columns = seasonProspectColumns(options.expanded);
  const known = columns.some(([, keys]) => keys.some(([key]) => key === stored.key));
  const sort = known ? stored : {key:"rank", direction:"asc"};
  const sourceRows = options.rows || draftBoardRows(state.data.dashboardProspects || {});
  const sortedRows = sortSeasonProspectRows(sourceRows, sort);
  // The expanded board shows its best ten on Home (user, 2026-12-08, night: "I don't need 19 rows"); a caller can ask for more.
  const rows = options.expanded ? sortedRows.slice(0, options.limit || 10) : sortedRows.slice(0, 6);
  const ranks = rows.flatMap((row) => [row.consensusWorst, row.draftRangeHigh, row.consensusRank, row.rank]).map(Number).filter(Number.isFinite);
  const maxRank = Math.max(10, Math.ceil(Math.max(1, ...ranks) / 5) * 5);
  const arrow = (key) => (sort.key === key ? `<i class="season-prospect-sort-arrow" aria-hidden="true">${sort.direction === "desc" ? "▼" : "▲"}</i>` : "");
  const head = columns.map(([column, keys]) => {
    const active = keys.some(([key]) => key === sort.key);
    const buttons = keys.map(([key, label, tip]) => `<button type="button" data-season-prospect-sort="${key}" aria-pressed="${sort.key === key}" title="${escapeAttr(`${tip || `Sort by ${label}`}${column === "range" ? `. Bar: whiskers every team, box the middle half, dark tick the league, blue dot your scouts (scale #1 to #${maxRank})` : ""}`)}">${key === "yours" ? `<i class="season-prospect-ours-key" aria-hidden="true"></i>` : ""}${escapeHtml(label)}${arrow(key)}</button>`).join(`<i class="season-prospect-sort-divider" aria-hidden="true">·</i>`);
    return `<th scope="col" class="season-prospect-col-${column}${active ? " is-sorted" : ""}" aria-sort="${active ? (sort.direction === "desc" ? "descending" : "ascending") : "none"}">${buttons}</th>`;
  }).join("");
  const sortedColumn = columns.find(([, keys]) => keys.some(([key]) => key === sort.key))?.[0];
  const cell = (column, content) => `<td class="season-prospect-col-${column}${column === sortedColumn ? " is-sorted" : ""}">${content}</td>`;
  return `<div class="season-prospect-list${options.expanded ? " season-prospect-list-expanded" : ""}">
      <table class="season-prospect-table" data-local-sort aria-label="Upcoming prospects">
        <thead><tr>${head}</tr></thead>
        <tbody>${rows.map((row) => {
          const confidence = clampNumber(Number(row.scoutedPct ?? Number(row.confidence || 0) * 100), 0, 100);
          return `<tr data-draft-prospect-card="${escapeAttr(row.id)}" title="Open scouting report for ${escapeAttr(row.name)}">
            ${cell("name", `<span class="season-prospect-name">${seasonProspectFace(row)}<span class="season-prospect-id"><b class="season-prospect-open">${escapeHtml(row.name || "Unknown")}</b><small>${escapeHtml([row.position, row.age === "" || row.age == null ? "" : row.age].filter(Boolean).join(" · "))}${globalThis.draftLeadCallMark?.(row) ? ` · ${globalThis.draftLeadCallMark(row)}` : ""}</small></span>${prospectInjuryMarkup(row.injuryReport, { compact: true })}</span>`)}
            ${cell("from", `<span class="ss-school">${prospectOriginMarkup(row.sourceTeam)}<span>${escapeHtml(row.sourceTeam || "—")}</span></span>`)}
            ${options.expanded ? cell("style", globalThis.ProspectComps?.styleCell?.(row) || "—") : ""}
            ${options.expanded ? ["now", "potential", "ceiling", "floor"].map((key) => cell(key, seasonProspectOutlook(row.scout?.[key]))).join("") : ""}
            ${cell("range", seasonProspectRankRange(row, maxRank, "rank"))}
            ${cell("yours", (() => {
              if (row.rank == null || row.rank === "") return "—";
              const diff = Number(row.consensusRank) - Number(row.rank);
              const tag = Number.isFinite(diff) && diff ? `<small class="ss-rank-diff ${diff > 0 ? "is-up" : "is-down"}">${diff > 0 ? "▲" : "▼"}${Math.abs(diff)}</small>` : "";
              return `<span class="ss-your-rank"><b>#${escapeHtml(row.rank)}</b>${tag}</span>`;
            })())}
            ${cell("scouted", `<span class="ss-scouted" aria-label="Scouted ${confidence.toFixed(0)} percent"><i><b style="width:${confidence.toFixed(0)}%"></b></i><strong>${confidence.toFixed(0)}%</strong></span>`)}
          </tr>`;
        }).join("") || `<tr><td colspan="${columns.length}" class="empty">Prospect board unavailable.</td></tr>`}</tbody>
      </table>
      <div class="season-prospect-legend" aria-label="How to read League rank"><span><i class="is-box"></i>Middle half of teams</span><span><i class="is-whisker"></i>Every team</span><span><i class="is-median"></i>League consensus</span><span><i class="season-prospect-ours-key"></i>Your scouts</span></div>
    </div>`;
}

// The draft class on Home's Roster screen, beside the staff (user, 2026-12-09: "make this into the structure of the cells
// with the starting 5 ... do the top 6, provide different ways to sort by, make it a column next to the staff, keep the
// Your draft picks button somewhere"). The best six under the sort you chose, each a cell built like a staff cell: his
// face, name, position, age and school; the rank as the figure with the boards' spread beside it (the staff grades' own
// symbols: every team, the middle half, the consensus, and your scouts as the dot); and your scouts' four numbers.
const HOME_PROSPECT_SORTS = Object.freeze([
  ["rank", "League", "Where the 30 teams' boards put him, best first"],
  ["yours", "Yours", "Your scouts' own board, best first"],
  ["name", "Name", "By name"],
  ["position", "Pos", "By position"],
  ["age", "Age", "By age"],
  ["from", "School or club", "By school or club"],
  ["style", "Type", "His likely playstyle at his peak"],
  ["now", "Today", "Your scouts' estimate of his overall today"],
  ["potential", "Peak", "The overall your scouts expect him to reach"],
  ["floor", "Floor", "Your scouts' overall for him if he develops poorly"],
  ["ceiling", "Ceiling", "Your scouts' overall for him if he develops very well"],
  ["range", "Boards", "Where the teams' boards have him: every team, the middle half, the consensus and your scouts"],
  ["scouted", "Scouted", "How much of him your scouts have seen"],
]);
// Today, Peak, Floor, Ceiling: the game's one order for the outlook fields (UI notes Dec 10).
const HOME_PROSPECT_STATS = Object.freeze([["now", "Today"], ["potential", "Peak"], ["floor", "Floor"], ["ceiling", "Ceiling"]]);

function homeProspectsPanel(rows) {
  const stored = state.dashboardProspectSort || {};
  const sort = HOME_PROSPECT_SORTS.some(([key]) => key === stored.key) ? stored : {key: "rank", direction: "asc"};
  // As many rows as the window has room for (user's screen: about twenty), never fewer than six.
  const room = typeof window !== "undefined" && window.innerHeight ? Math.floor((window.innerHeight - 320) / 30) : 0;
  const top = sortSeasonProspectRows(rows || [], sort).slice(0, Math.max(6, Math.min(30, room)));
  // One rank scale for the rows shown, so one row's spread reads against another's.
  const marks = top.flatMap((row) => [row.consensusWorst, row.draftRangeHigh, row.consensusRank, row.rank]).map(Number).filter(Number.isFinite);
  const maxRank = Math.max(10, Math.ceil(Math.max(1, ...marks) / 5) * 5);
  const place = (value) => clampNumber((Number(value) - 1) / Math.max(1, maxRank - 1) * 100, 0, 100).toFixed(1);
  const rank = (value) => (value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value));
  const chips = HOME_PROSPECT_SORTS.map(([key, label, tip]) => {
    const on = sort.key === key;
    return `<button type="button" data-season-prospect-sort="${key}" aria-pressed="${on}" title="${escapeAttr(tip)}">${label}${on ? `<i class="season-prospect-sort-arrow" aria-hidden="true">${sort.direction === "desc" ? "▼" : "▲"}</i>` : ""}</button>`;
  }).join("");
  const cells = top.map((row) => {
    const consensus = rank(row.consensusRank), ours = rank(row.rank);
    const low = rank(row.draftRangeLow), high = rank(row.draftRangeHigh);
    const best = rank(row.consensusBest) ?? low, worst = rank(row.consensusWorst) ?? high;
    const move = Number(row.rankChange);
    const title = [
      consensus != null ? `League consensus: #${consensus}` : "",
      low != null && high != null ? `Most teams (the middle half): #${low} to #${high}` : "",
      best != null && worst != null ? `Every team: #${best} to #${worst}` : "",
      ours != null ? `Your scouts: #${ours}${Number.isFinite(move) && move ? ` (${move > 0 ? "up" : "down"} ${Math.abs(move)} since last month)` : ""}` : "",
    ].filter(Boolean).join("\n");
    const range = `<span class="hstaff-range" role="img" aria-label="${escapeAttr(title.replace(/\n/g, ". "))}" title="${escapeAttr(title)}">`
      + (best != null && worst != null ? `<i class="hstaff-whisker" style="left:${place(best)}%;width:${(place(worst) - place(best)).toFixed(1)}%"></i>` : "")
      + (low != null && high != null ? `<i class="hstaff-box" style="left:${place(low)}%;width:${(place(high) - place(low)).toFixed(1)}%"></i>` : "")
      + (consensus != null ? `<i class="hstaff-median" style="left:${place(consensus)}%"></i>` : "")
      + (ours != null ? `<b class="hstaff-dot" style="left:${place(ours)}%"></b>` : "") + `</span>`;
    const stats = HOME_PROSPECT_STATS.map(([key, label]) => {
      const number = Number(row.scout?.[key]);
      const known = row.scout?.[key] != null && row.scout?.[key] !== "" && Number.isFinite(number);
      const ink = known ? ` style="color:${ratingInkColor(Math.max(0, Math.min(100, (number - 60) / 38 * 100)))}"` : "";
      return `<span${sort.key === key ? ' class="is-sorted"' : ""}><small>${label}</small><b${ink}>${known ? number.toFixed(1) : "—"}</b></span>`;
    }).join("");
    // How much of him your scouts have seen (UI notes Dec 11: "something here for what percentage scouted the player
    // is"), at the end of the rank line it qualifies (the four numbers below fill their line). The same figure as the
    // draft board's Scouted column.
    const scoutedValue = row.scoutedPct ?? (row.confidence == null || row.confidence === "" ? null : Number(row.confidence) * 100);
    const scouted = scoutedValue == null || scoutedValue === "" || !Number.isFinite(Number(scoutedValue)) ? null : clampNumber(Number(scoutedValue), 0, 100);
    const scoutedPair = `<span class="hpros-scouted" title="${escapeAttr(scouted == null ? "Not scouted yet" : `Your scouts have seen ${scouted.toFixed(0)}% of what they need to know about him`)}"><small>Scouted</small><b>${scouted == null ? "—" : `${scouted.toFixed(0)}%`}</b></span>`;
    const face = String(row?.prospect?.headshot_url || row?.headshot_url || "").trim();
    const text = (value) => (value === "" || value == null ? "—" : escapeHtml(value));
    return `<li><button type="button" class="hstaff-cell hpros-cell" data-draft-prospect-card="${escapeAttr(row.id)}" aria-label="Open scouting report for ${escapeAttr(row.name || "prospect")}">
      <span class="hstaff-grade"><em class="">${consensus == null ? "—" : `#${consensus}`}</em><em class="is-ours">${ours == null ? "—" : `#${ours}`}</em></span>
      <span class="hstaff-photo"><span class="hstaff-face">${face ? `<img src="${escapeAttr(face)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />` : ""}</span></span>
      <b class="hstaff-name">${escapeHtml(row.name || "Unknown")}</b>
      <span class="hpros-pos">${text(row.position)}</span><span class="hpros-age">${text(row.age)}</span><span class="hpros-school">${text(row.sourceTeam)}</span><span class="hpros-type">${globalThis.ProspectComps?.cellLine?.(row) || "—"}</span>
      <span class="hpros-stats">${stats}</span>${range}${scoutedPair}</button></li>`;
  }).join("");
  // The symbols key, one line like the staff key's, so the two columns end at the same height and their cells line up
  // row for row. No colour scale under it (user, 2026-12-10: "not necessary").
  const key = `<div class="hstaff-key" role="group" aria-label="How to read a rank">
    <div class="hstaff-key-marks"><span><i class="hstaff-key-line"></i>Every team</span><span><i class="hstaff-key-box"></i>Middle half</span><span><i class="hstaff-key-tick"></i>Consensus</span><span><i class="hstaff-key-dot"></i>Your scouts</span></div>
  </div>`;
  return `<div class="front is-solo hstaff hpros"><section class="front-block">
    <h2><span>Upcoming Prospects</span><button type="button" class="desk-button hpros-picks" data-hpros-picks>Your draft picks</button></h2>
    <div class="hpros-sorts" role="group" aria-label="Sort prospects by">${chips}</div>
    <ol class="hstaff-cells">${cells || `<li class="front-none">Prospect board unavailable.</li>`}</ol>${key}</section></div>`;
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
    // The leader and the next three in the voting (user, 2026-12-08).
    const [leader, ...chasers] = leaders.slice(0, 4);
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
  const roles = ["Head Coach", "Performance Lead", "Development Lead", "Scouting Lead"];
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

// Where a grade sits among the league's people in that job: one drawing for Home's Staff and for Hire and fire.
// The line always reaches every box, band and dot drawn on it; a coach not yet proven has a band and no dot.
function staffGradeScale(values) {
  const marks = values.filter((value) => value !== null && value !== undefined && value !== "").map(Number).filter(Number.isFinite);
  const low = Math.max(0, Math.floor((Math.min(...marks, 100) - 3) / 5) * 5), high = Math.min(100, Math.ceil((Math.max(...marks, 0) + 3) / 5) * 5);
  return (value) => Math.max(0, Math.min(1, (Number(value) - low) / Math.max(1, high - low))) * 100;
}

function staffRangeMarkup(spread, place, {grade, band, label, title}) {
  const at = (value) => place(value).toFixed(1);
  const span = (name, from, to) => `<i class="${name}" style="left:${at(from)}%;width:${(place(to) - place(from)).toFixed(1)}%"></i>`;
  const ends = [spread[0], spread[4], ...(band || [grade])].map(Number);
  return `<span class="hstaff-range"${label ? ` role="img" aria-label="${escapeAttr(label)}"` : ""} title="${escapeAttr(title)}">`
    + span("hstaff-whisker", Math.min(...ends), Math.max(...ends)) + span("hstaff-box", spread[1], spread[3])
    + `<i class="hstaff-median" style="left:${at(spread[2])}%"></i>`
    + (band ? span("staff-own-range", band[0], band[1]) : `<b class="hstaff-dot" style="${performanceBarStyle(Number(grade || 0))};left:${at(grade)}%"></b>`)
    + `</span>`;
}

const staffSpread = (row, spreads) => {
  const spread = spreads?.[String(row.slot || row.role || "")];
  return Array.isArray(spread) && spread.length === 5 ? spread : null;
};

function staffGradeChart(row, spreads, place) {
  const spread = staffSpread(row, spreads);
  if (!spread || !place) return "";
  return staffRangeMarkup(spread, place, {grade: staffGrade(row), band: row.grade_range,
    title: `The league's ${staffRoleLabel(row.slot || row.role).toLowerCase()}s grade ${spread[0].toFixed(0)} to ${spread[4].toFixed(0)}; the middle half ${spread[1].toFixed(0)} to ${spread[3].toFixed(0)}`});
}

function seasonStaffRowMarkup(row, portraitId, {actions = false, candidate = false, permissions, order = 0, spreads = null, scale = null} = {}) {
  const name = staffName(row);
  const role = staffRoleLabel(row.slot || row.role);
  const grade = Number(staffGrade(row) || 0);
  const salary = staffAav(row);
  const years = candidate ? row.asking_years || 2 : staffYears(row);
  const contract = `${salary ? money(salary) : "—"} × ${years || "—"}`;
  const personAction = candidate ? `data-staff-id="${escapeAttr(row.id)}"` : `data-dashboard-staff-card="${escapeAttr(staffIdentity(row))}"`;
  const actionAttributes = staffActionAttributes(row.slot || row.role, candidate ? "negotiate" : "fire", permissions);
  const roleRank = ["Head Coach", "Performance Lead", "Development Lead", "Scouting Lead"].indexOf(role);
  const sortData = `data-house-row data-house-order="${order}"${order % 2 ? " data-house-alt" : ""} data-sort-name="${escapeAttr(name)}" data-sort-role="${roleRank < 0 ? 4 : roleRank}" data-sort-grade="${grade.toFixed(2)}" data-sort-contract="${salary ? Number(salary).toFixed(3) : ""}"`;
  return `<div class="season-staff-row${candidate ? " season-staff-candidate-row" : ""}" ${sortData}>
    <button type="button" class="season-staff-person" ${personAction} ${candidate && actionAttributes ? actionAttributes : `title="${escapeAttr(name)}"`} aria-label="${candidate ? "Negotiate with" : "Open coach card for"} ${escapeAttr(name)}">${staffPortraitMarkup(row, portraitId, "season-staff-portrait")}<span><strong title="${escapeAttr(name)}">${escapeHtml(name)}</strong></span></button>
    <span class="season-staff-role">${escapeHtml(candidate && row.first_time_head_coach ? row.background || "First-time head coach" : role)}</span>
    <span class="season-staff-grade" aria-label="Grade ${staffGradeText(row)}"><em>${staffGradeText(row)}</em>${staffGradeChart(row, spreads, scale) || `<i><b style="${performanceBarStyle(grade)}"></b></i>`}</span>
    <span class="season-staff-contract"><strong>${escapeHtml(contract)}</strong></span>
    ${actions ? `<button type="button" class="season-staff-action" ${actionAttributes} ${candidate ? `data-staff-id="${escapeAttr(row.id)}"` : `data-fire-slot="${escapeAttr(row.slot || row.role)}"`}>${candidate ? "Negotiate" : "Fire"}</button>` : ""}
  </div>`;
}

function staffPayrollLine(dash, available = null) {
  const payroll = staffBudgetSummary(staffRows(dash), dash);
  const label = payroll.max > 0 ? `${money(payroll.used)}/${money(payroll.max)}` : money(payroll.used);
  return `<div class="season-staff-summary" aria-label="Coaching staff overview">
      <span><strong>Payroll ${escapeHtml(label.replace("/", " of "))}${available === null ? "" : ` · ${signedMoney(available)} available`}</strong></span>
    </div>`;
}

function seasonStaffCard(dash, includeHeader = true, {actions = false, available = null} = {}) {
  const roles = ["Head Coach", "Performance Lead", "Development Lead", "Scouting Lead"];
  const rows = [...staffRows(dash)].sort((a, b) => {
    const order = (row) => { const index = roles.indexOf(staffRoleLabel(row.slot || row.role)); return index < 0 ? roles.length : index; };
    return order(a) - order(b);
  });
  const portraits = coachPortraitAssignments(rows);
  return `${includeHeader ? seasonPanelHeader("Coaching Staff") : ""}
    ${staffPayrollLine(dash, available)}
    <div class="season-staff-table" data-house-table="staff">
      <div class="season-staff-head" data-house-head>${houseHeader("staff", "name", "Staff Member")}${houseHeader("staff", "role", "Role", {title:"Sort by role, head coach first"})}${houseHeader("staff", "grade", "Grade")}${houseHeader("staff", "contract", "Contract", {title:"Sort by salary per season"})}${actions ? '<span aria-hidden="true"></span>' : ""}</div>
      ${rows.map((row, order) => seasonStaffRowMarkup(row, portraits.get(staffIdentity(row)), {actions, permissions:dash.staff_action_permissions, order})).join("") || `<div class="empty">No staff loaded.</div>`}
    </div>`;
}

// An unproven coach is a range, not a number (the server sends only its middle and ends).
function staffGradeText(row, digits = 0) {
  if (row.grade_range) return `${row.grade_range[0]}–${row.grade_range[1]}`;
  const grade = staffGrade(row);
  return grade === "" ? "—" : Number(grade).toFixed(digits);
}

function coachRatingRow(label, value, key, info = {}, hidden = null) {
  if (hidden) {
    const text = `${hidden[0]}–${hidden[1]}`;
    const tip = `${label}: somewhere from ${text}. The exact rating shows once they have coached half a season.`;
    return `<div class="coach-trait-row coach-trait-unproven" tabindex="0" data-draft-asset-tooltip="${escapeAttr(tip)}" aria-label="${escapeAttr(`${label}: ${text}`)}"><span>${escapeHtml(label)}</span><i aria-hidden="true"><b style="left:${clampNumber(hidden[0],0,100)}%;width:${clampNumber(hidden[1],0,100)-clampNumber(hidden[0],0,100)}%"></b></i><strong>${text}</strong></div>`;
  }
  const average = info.averages?.[key];
  const display = value == null ? "—" : draftMetric(value);
  const description = info.descriptions?.[key] || "Impacts overall staff grade.";
  const difference = value == null || average == null ? null : Math.round((Number(value) - Number(average)) * 10) / 10;
  const comparison = difference == null ? "League average unavailable." : difference === 0
    ? "Equal to the league average for this role."
    : `${Math.abs(difference).toFixed(1)} rating points ${difference > 0 ? "above" : "below"} the league average for this role.`;
  const spread = info.spreads?.[key], peers = info.peer_values?.[key] || [];
  // His place among the same role: the share below him, ties counting half (colours the dot, as on a player's page).
  const pct = value == null || !peers.length ? null
    : (peers.filter(other => other < Number(value)).length + peers.filter(other => other === Number(value)).length / 2) / peers.length * 100;
  // The player page's range graph (app-player-card.js): whisker lowest to highest, box the middle half, tick the
  // median, mark the role average, dot this person.
  const range = typeof pc4RangeTrack === "function" && value != null
    ? pc4RangeTrack({name:label, league:spread, pct}, Number(value), average, null) : null;
  const tooltip = `${label} — ${display} / 100\n${description}\n${comparison}${average == null ? "" : `\nLeague average: ${draftMetric(average)} · ${info.peer_count} active staff in this role.`}${range ? `\nLowest ${draftMetric(spread[0])} · middle half ${draftMetric(spread[1])}–${draftMetric(spread[3])} · highest ${draftMetric(spread[4])}.` : ""}`;
  // A game server started before the spread was added sends only the average: the plain bar stands in until restart.
  const graph = range || `<i aria-hidden="true"><b style="${performanceBarStyle(Number(value))}"></b>${average == null ? "" : `<em class="coach-league-average" style="left:${clampNumber(Number(average),0,100)}%"></em>`}</i>`;
  const ink = range && pct != null && typeof ratingInkColor === "function" ? ` style="color:${ratingInkColor(pct)}"` : "";
  return `<div class="coach-trait-row" tabindex="0" data-draft-asset-tooltip="${escapeAttr(tooltip)}" aria-label="${escapeAttr(`${label}: ${display}`)}"><span>${escapeHtml(label)}</span>${graph}<strong${ink}>${value == null ? "—" : draftMetric(value)}</strong></div>`;
}

function coachTraitRows(traits = {}, info = {}, ranges = null) {
  const entries = Object.entries(traits).filter(([, value]) => value != null && Number.isFinite(Number(value)));
  if (!entries.length) return `<div class="empty">No trait data.</div>`;
  return entries.map(([key, value]) => coachRatingRow(rowLabel(key), value, key, info, ranges?.[key])).join("");
}

// PASS86: what a scouting lead called and what became of each name. The GM judges; the table never does.
function scoutCallsMarkup(calls) {
  if (!calls) return "";
  if (!calls.rows.length) return `<section class="coach-calls"><header>Calls</header><p>First call: ${escapeHtml(calls.first_call || "February 1")}</p></section>`;
  const columns = [["year", "Year"], ["prospect", "Prospect"], ["rank", "League then"], ["picked", "Picked"], ["now", "OVR now"], ["best", "Best PTS · REB · AST"]];
  const rows = calls.rows.map((row, index) => {
    const drafted = row.drafted, now = row.now || {};
    const picked = drafted ? `#${drafted.pick}${drafted.team ? ` ${drafted.team}` : ""}` : row.undrafted ? "Undrafted" : "—";
    const overall = now.out ? "Out of league" : now.overall != null ? Math.round(now.overall) : "—";
    const best = row.best ? [row.best.ppg, row.best.rpg, row.best.apg].map((value) => Number(value).toFixed(1)).join(" · ") : "—";
    const target = now.player_id ? `data-call-player="${escapeAttr(now.player_id)}"` : `data-call-prospect="${escapeAttr(row.prospect_id)}" data-call-year="${escapeAttr(row.draft_year)}"`;
    const sort = {year: row.draft_year, prospect: row.name, rank: row.league_rank, picked: drafted?.pick ?? "", now: now.overall ?? "", best: row.best?.ppg ?? ""};
    return `<div role="row" data-house-row data-house-order="${index}"${Object.entries(sort).map(([key, value]) => ` data-sort-${key}="${escapeAttr(value)}"`).join("")}>
      <span role="cell">${escapeHtml(row.draft_year)}</span><span role="cell"><button type="button" ${target}>${escapeHtml(row.name)}</button></span><span role="cell">#${escapeHtml(row.league_rank)}</span><span role="cell">${escapeHtml(picked)}</span><span role="cell">${escapeHtml(overall)}</span><span role="cell"${row.best ? ` title="${escapeAttr(`${row.best.season}, ${row.best.games} games`)}"` : ""}>${best}</span></div>`;
  }).join("");
  return `<section class="coach-calls"><header>Calls</header><div role="table" aria-label="Calls" data-house-table="scout-calls">
    <div role="row" data-house-head>${columns.map(([key, label]) => houseHeader("scout-calls", key, label)).join("")}</div>${rows}</div></section>`;
}

// PASS87: the development lead's projects. One row a slot; the same small chooser from here and from a player's card.
function trainingProjectsMarkup(projects, staffId) {
  if (!projects) return "";
  if (!projects.slots) return `<section class="coach-projects"><header>Projects</header><p>No room for a project yet.</p></section>`;
  const open = (player, text) => `<button type="button" class="ui-command" data-training-focus="${escapeAttr(staffId)}" data-training-player="${escapeAttr(player)}">${text}</button>`;
  const rows = projects.rows.map(row => {
    const focus = projects.focuses.find(item => item.key === row.focus)?.label || row.focus;
    const change = row.locked_until ? `From ${escapeHtml(row.locked_until)}` : open(row.player_id, "Change");
    return `<div role="row"><span role="cell"><button type="button" class="coach-project-name" data-call-player="${escapeAttr(row.player_id)}">${escapeHtml(row.name)}</button></span><span role="cell">${escapeHtml(row.paused ? `${focus} (paused)` : focus)}</span><span role="cell">${escapeHtml(trainingMonth(row.since))}</span><span role="cell">${change}</span></div>`;
  });
  const free = projects.slots - projects.rows.filter(row => !row.paused).length;
  const startable = projects.candidates.some(row => !row.locked_until);
  for (let slot = 0; slot < free; slot += 1) {
    rows.push(`<div role="row"><span role="cell">Open</span><span role="cell">—</span><span role="cell">—</span><span role="cell">${startable ? open("", "Choose player") : "—"}</span></div>`);
  }
  return `<section class="coach-projects"><header>Projects</header><div role="table" aria-label="Projects">
    <div role="row"><span role="columnheader">Player</span><span role="columnheader">Focus</span><span role="columnheader">Since</span><span role="columnheader">Change</span></div>${rows.join("")}</div></section>`;
}

function trainingMonth(day) {
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const month = names[Number(String(day).slice(5, 7)) - 1];
  return month ? `${month} ${String(day).slice(0, 4)}` : "—";
}

// Pick the player (unless one is given), then the focus. Resolves {player_id, focus} or null; focus "" ends a project.
function askTrainingFocus({players, focuses, cost, lockNote, current = ""}) {
  return new Promise(resolve => {
    const previous = document.activeElement;
    const root = document.createElement("div");
    root.className = "ask-confirm-root";
    let player = players.length === 1 ? players[0] : null;
    const finish = answer => {
      document.removeEventListener("keydown", onKey, true);
      root.remove();
      previous?.focus?.();
      resolve(answer);
    };
    const onKey = event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); finish(null); } };
    const draw = () => {
      const choices = !player
        ? players.map(row => `<button type="button" class="ui-command" data-pick-player="${escapeAttr(row.player_id)}"${row.locked_until ? " disabled" : ""}><b>${escapeHtml(row.name)}</b><span>${escapeHtml(row.locked_until ? `From ${row.locked_until}` : [row.position, row.age != null ? `${Math.floor(row.age)} years` : "", row.overall != null ? `OVR ${Number(row.overall).toFixed(1)}` : ""].filter(Boolean).join(" · "))}</span></button>`).join("")
        : focuses.map(item => `<button type="button" class="ui-command" data-pick-focus="${escapeAttr(item.key)}"${item.key === current ? " disabled" : ""}><b>${escapeHtml(item.label)}${item.key === player.pick ? "<em>Lead’s pick</em>" : ""}</b><span>${escapeHtml([player.better_than?.[item.key] != null ? `Better than ${player.better_than[item.key]}% of ${player.group} his age` : "", item.extra_cost].filter(Boolean).join(" · "))}</span></button>`).join("");
      root.innerHTML = `<div class="ask-confirm training-chooser" role="dialog" aria-modal="true" aria-labelledby="trainingChooserTitle">
        <header><h3 id="trainingChooserTitle">${escapeHtml(player ? player.name : "Choose a player")}</h3></header>
        ${player ? `<p>${escapeHtml(cost)} Set until ${escapeHtml(lockNote)} at least.</p>` : ""}<div class="training-choices">${choices}</div>
        <footer>${current ? `<button type="button" class="ui-command" data-pick-focus="">End project</button>` : ""}<button type="button" class="ui-command" data-pick-cancel>Cancel</button></footer></div>`;
      root.querySelector(".training-choices button:not([disabled])")?.focus();
    };
    root.addEventListener("click", event => {
      const who = event.target.closest("[data-pick-player]"), focus = event.target.closest("[data-pick-focus]");
      if (event.target === root || event.target.closest("[data-pick-cancel]")) return finish(null);
      if (who) { player = players.find(row => row.player_id === who.dataset.pickPlayer); draw(); event.stopPropagation(); }
      else if (focus) finish({player_id: player.player_id, focus: focus.dataset.pickFocus});
    });
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(root);
    draw();
  });
}

// From the lead's card (staffId set) or a player's card (staffId empty).
async function chooseTrainingFocus(staffId, playerId) {
  let players, focuses, cost, lockNote, current = "";
  if (staffId) {
    const projects = (await action("coach_card", {...savePayload(), staff_id:staffId}))?.projects;
    if (!projects) return;
    const row = projects.rows.find(item => item.player_id === playerId);
    players = row ? [row] : projects.candidates;
    current = row?.focus || "";
    ({focuses, cost, lock_note:lockNote} = projects);
  } else {
    const training = (await action("player_card", {...savePayload(), player_id:playerId}))?.training;
    if (!training) return;
    players = [training];
    current = training.focus || "";
    ({focuses, cost, lock_note:lockNote} = training);
  }
  if (!players.length) return showToast("No player is free to start a project.", true);
  const answer = await askTrainingFocus({players, focuses, cost, lockNote, current});
  if (!answer) return;
  if (!await action("set_training_focus", {...savePayload(), ...answer})) return;
  if (staffId) return dashboardCoachCard(staffId);
  await dashboardPlayerCard(answer.player_id);
  // A card already on screen keeps what it drew: the one line is replaced where it stands.
  const fresh = (await action("player_card", {...savePayload(), player_id:answer.player_id}))?.training;
  document.querySelectorAll("[data-training-line]").forEach(line => {
    if (line.dataset.trainingLine === answer.player_id) line.outerHTML = trainingLine(fresh);
  });
}

globalThis.document?.addEventListener?.("click", event => {
  const button = event.target.closest?.("[data-training-focus]");
  if (!button) return;
  chooseTrainingFocus(button.dataset.trainingFocus, button.dataset.trainingPlayer).catch(error => showToast(error.message, true));
});

async function openScoutedProspect(prospectId, year) {
  const detail = await action("prospect_card", {...savePayload(), prospect_id:prospectId, year});
  if (!detail) return;
  await openPlayerCardOnClipboard({key:`prospect:${prospectId}`, title:`${detail.name || "Prospect"} · Prospect Card`, kind:"prospect", body:approvedPlayerCardBody(detail)});
}

function coachProfileCardMarkup(staff, portraitId, info = {}, options = {}) {
  const role = staffRoleLabel(staff.slot || staff.role);
  const firstTime = options.candidate && staff.first_time_head_coach;
  const salary = options.candidate ? Number(staff.asking_salary_millions || staffAav(staff)) : staffAav(staff);
  const years = options.candidate ? Number(staff.asking_years || staffYears(staff)) : staffYears(staff);
  return `<div class="coach-profile-card${options.strip ? " is-strip" : ""}">
    <section class="coach-profile-identity">
      ${staffPortraitMarkup(staff, portraitId, "coach-profile-portrait")}
      <div class="coach-profile-bio">${options.context ? `<p class="coach-profile-context">${escapeHtml(options.context)}</p>` : ""}<h2>${escapeHtml(staffName(staff))}</h2><p>${escapeHtml(firstTime ? [ "First-time head coach", staff.background].filter(Boolean).join(" · ") : role)}</p>${options.fireSlot ? `<button type="button" class="coach-profile-fire" data-coach-fire="${escapeAttr(options.fireSlot)}" data-coach-name="${escapeAttr(staffName(staff))}" ${options.fireAttributes || ""}>Fire</button>` : ""}</div>
      <dl class="coach-profile-contract" aria-label="${options.candidate ? "Candidate asking contract" : "Coach contract"}"><dt>${options.candidate ? "Asking contract" : "Contract"}</dt><dd>${salary ? `${money(salary)} × ${years || "—"}` : "—"}</dd></dl>
      <div class="coach-profile-overview" aria-label="Coach overview ratings">${coachRatingRow("Grade", staffGrade(staff), "grade", info, staff.grade_range)}${options.candidate ? (options.gradeChange == null || staff.grade_range ? "" : `<p class="coach-profile-grade-change"><strong>${options.gradeChange > 0 ? "+" : ""}${options.gradeChange.toFixed(1)}</strong> rating points vs current coach</p>`) : `${coachRatingRow("Morale", staff.morale, "morale", info)}${coachRatingRow("Job security", staff.job_security, "job_security", info)}`}</div>
    </section>
    <div class="coach-strip">
    <div class="coach-profile-panels">
      <section class="coach-profile-traits"><header>Coaching Traits</header><div>${coachTraitRows(staff.skill_traits || {}, info, staff.trait_ranges)}</div></section>
      <section class="coach-profile-traits"><header>Working Style</header><div>${coachTraitRows(staff.personality_traits || {}, info, staff.trait_ranges)}</div>${(info.staff?.id === staff.id ? info.staff.record || staff.record : staff.record)?.map(line => `<p class="coach-profile-record">${escapeHtml(line)}</p>`).join("") || ""}</section>
    </div>${info.staff?.id === staff.id ? scoutCallsMarkup(info.calls) + trainingProjectsMarkup(info.projects, staff.id) : ""}
    </div>
    <div class="pc4-legend pc4-legend-range coach-profile-key" aria-label="What the rating graphs show">
      <span><i class="pc4-key whisker"></i>League range</span><span><i class="pc4-key box"></i>Middle half</span><span><i class="pc4-key median"></i>Median</span><span><i class="pc4-key avg"></i>Role average</span><span><i class="pc4-key dot"></i>This coach</span>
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
  // Firing is done from this card (Hire and fire lists only the available staff). Your own staff only: the server
  // fires by job, so a button on another team's coach would fire yours.
  const slot = String(staff.slot || staff.role || "");
  const own = typeof userTeam === "function" && teamLabel(state.data.dashboard?.team || state.dashboardTeam || userTeam()) === userTeam();
  const options = own && slot ? {fireSlot:slot, fireAttributes:staffActionAttributes(slot, "fire", state.data.dashboard?.staff_action_permissions)} : {};
  await openPlayerCardOnClipboard({key:`coach:${staff.id}`, title:`${staffName(info.staff)} · Coach Card`, kind:"coach", body:coachProfileCardMarkup(info.staff, portraitId, info, {...options, strip:true})});
}

function staffRoleLabel(role) {
  return ({
    head_coach: "Head Coach",
    development_lead: "Development Lead",
    performance_lead: "Performance Lead",
    scouting_lead: "Scouting Lead",
  })[String(role || "").toLowerCase()] || rowLabel(role || "Staff");
}

// Your staff on Home's Roster screen, beside the depth chart: a column of cells like the starting five's, each with
// the person's grade drawn as where it sits among the league's people in that job (the middle half of them, the
// median, the lowest and the highest; user, 2026-12-08, night). A cell opens the coach's card; Hire and fire opens
// the staff room as a pop-up.
const HOME_STAFF_SORTS = Object.freeze([["name", "Name"], ["role", "Role"], ["grade", "Grade"], ["contract", "Contract"]]);

function homeStaffPanel(dash) {
  const roles = ["Head Coach", "Performance Lead", "Development Lead", "Scouting Lead"];
  const rows = [...staffRows(dash)].sort((a, b) => {
    const order = (row) => { const index = roles.indexOf(staffRoleLabel(row.slot || row.role)); return index < 0 ? roles.length : index; };
    return order(a) - order(b);
  });
  const portraits = coachPortraitAssignments(rows);
  const payroll = staffBudgetSummary(rows, dash);
  const spreads = dash.staff_grade_spreads || {};
  // One scale for every cell, so a coach's range and a scouting lead's can be read against each other.
  const place = staffGradeScale([...rows.map(staffGrade), ...Object.values(spreads).flat()]);
  const sort = HOME_STAFF_SORTS.some(([key]) => key === state.homeStaffSort?.key) ? state.homeStaffSort : {key: "role", direction: "asc"};
  const roleRank = (row) => { const index = roles.indexOf(staffRoleLabel(row.slot || row.role)); return index < 0 ? roles.length : index; };
  const value = (row) => sort.key === "name" ? staffName(row) : sort.key === "grade" ? Number(staffGrade(row) || 0) : sort.key === "contract" ? Number(staffAav(row) || 0) : roleRank(row);
  const sign = sort.direction === "desc" ? -1 : 1;
  const ordered = [...rows].sort((a, b) => sign * (sort.key === "name" ? value(a).localeCompare(value(b)) : value(a) - value(b)) || roleRank(a) - roleRank(b));
  const heads = HOME_STAFF_SORTS.map(([key, label]) => `<button type="button" data-hstaff-sort="${key}" aria-pressed="${sort.key === key}">${label}${sort.key === key ? `<i class="season-prospect-sort-arrow" aria-hidden="true">${sort.direction === "desc" ? "▼" : "▲"}</i>` : ""}</button>`).join("");
  const body = ordered.map((row) => {
    const slot = String(row.slot || row.role || "");
    const name = staffName(row), role = staffRoleLabel(slot);
    const grade = Number(staffGrade(row) || 0), salary = staffAav(row), years = staffYears(row);
    const spread = staffSpread(row, spreads);
    const range = spread
      ? staffRangeMarkup(spread, place, {grade, label: `Grade ${grade.toFixed(0)}. The middle half of the league's ${role.toLowerCase()}s: ${spread[1].toFixed(0)} to ${spread[3].toFixed(0)}`,
        title: `The middle half of the league's ${role.toLowerCase()}s grade ${spread[1].toFixed(0)} to ${spread[3].toFixed(0)}; the middle one ${spread[2].toFixed(0)}; every one ${spread[0].toFixed(0)} to ${spread[4].toFixed(0)}`})
      : `<span class="hstaff-range is-plain"><i class="hstaff-fill" style="${performanceBarStyle(grade)}"></i></span>`;
    return `<li><button type="button" class="hstaff-cell" data-dashboard-staff-card="${escapeAttr(staffIdentity(row))}" aria-label="Open coach card for ${escapeAttr(name)}" data-name="${escapeAttr(name)}" data-role="${roleRank(row)}" data-grade="${grade}" data-contract="${Number(salary || 0)}">
      <span class="hstaff-photo">${staffPortraitMarkup(row, portraits.get(staffIdentity(row)), "hstaff-face")}</span>
      <span class="hstaff-who"><b class="hstaff-name">${escapeHtml(name)}</b><small class="hstaff-job">${escapeHtml(role)}</small></span>
      <span class="hstaff-grade"><em style="${performanceBarStyle(grade)}">${staffGradeText(row)}</em>${range}</span>
      <span class="hstaff-deal"><b>${salary ? escapeHtml(money(salary)) : "—"}</b>${years ? ` × ${escapeHtml(years)}` : ""}</span></button></li>`;
  }).join("");
  const pay = payroll.max > 0 ? `<b>${escapeHtml(money(payroll.used))}</b> of ${escapeHtml(money(payroll.max))}` : `<b>${escapeHtml(money(payroll.used))}</b>`;
  return `<section class="season-command-panel season-home-staff-panel"><div class="front is-solo hstaff"><section class="front-block">
    <h2><span>Staff</span><button type="button" class="desk-button hstaff-go" data-hstaff-go>Hire and fire</button></h2>
    <p class="hstaff-pay">Payroll ${pay}</p>
    <div class="hstaff-heads" role="group" aria-label="Sort staff by">${heads}</div>
    <ol class="hstaff-cells">${body || `<li class="front-none">No staff loaded.</li>`}</ol>${staffKeyMarkup()}</section></div></section>`;
}

// What the symbols on a staff cell mean (user, 2026-12-09). The colour scale that sat under it was dropped (user,
// 2026-12-10: "not necessary"); the number and the dot still share the grade's colour.
function staffKeyMarkup() {
  return `<div class="hstaff-key" role="group" aria-label="How to read a grade">
    <div class="hstaff-key-marks"><span><i class="hstaff-key-line"></i>Whole league</span><span><i class="hstaff-key-box"></i>Middle half</span><span><i class="hstaff-key-tick"></i>Middle one</span><span><i class="hstaff-key-dot"></i>Grade</span></div>
  </div>`;
}

// Home's sideways page shows your team as a depth chart (home-depth.js; user, 2026-12-07). The two-way players in it
// come from the roster screen's data, read when Home is drawn in season.
function homeDepthPanel(rows, editable) {
  if (!globalThis.HomeDepth) return "";
  globalThis.PlayersTable?.load?.();
  return `<section class="season-command-panel season-depth-panel">${globalThis.HomeDepth.markup(rows, editable)}</section>`;
}

function seasonMinutesCard(rows, editable) {
  if (editable) ensureRotationDraft(rows);
  const assigned = (row) => rotationOffPlan(row) ? 0 : Number(state.rotationDraft[row.id] ?? rotationPlanMinutes(row));
  const sortedRows = [...rows].sort((left, right) => assigned(right) - assigned(left));
  const others = globalThis.CardPages?.enabled?.() ? globalThis.PlayersTable : null;
  const viewCells = others?.builder(rows);
  const tools = editable ? `<div class="season-minutes-tools">${coachRestToggleMarkup("minutes-coach-rest")}<button type="button" class="season-minutes-reset-all" data-minute-reset-all aria-label="Reset all player minutes to automatic allocation" title="Every player back to the coach's automatic minutes">Reset all minutes</button></div>` : "";
  return `${seasonPanelHeader("Minutes + Availability", "", "availability")}${tools}
    <div class="season-minutes-table" style="--roster-count:${Math.max(1, rows.length)}" data-house-table="minutes">
      <div class="season-minutes-head" data-house-head>${houseHeader("minutes", "player", "Player", {className:"season-minutes-player-head"})}${houseHeader("minutes", "age", "Age")}${houseHeader("minutes", "position", "Pos", {title:"Sort by position, point guard to center"})}${houseHeader("minutes", "ovr", "OVR", {title:"Sort by overall rating (today's, for a player still rusty after an injury)"})}${houseHeader("minutes", "role", "Roles", {title:"Sort by offensive role"})}${houseHeader("minutes", "height", "Height")}${houseHeader("minutes", "minutes", "Minutes", {title:"Sort by minutes. Sorting only reorders the list; it never changes anyone's minutes.", attributes:'data-view="minutes"'})}${houseHeader("minutes", "fatigue", "Fatigue", {attributes:'data-view="minutes"'})}${others?.headMarkup(rows) || ""}</div>
      ${sortedRows.map((row, index) => {
        const injured = isPlayerInjured(row.health);
        const resting = playerIsResting(row) || playerShutDown(row);
        // A player who is out keeps his minutes for when he is back, and they can be changed (UI notes Dec 11).
        const out = rotationOffPlan(row);
        const injuryStatus = playerInjuryStatusMarkup(row) + playerRestMarkup(row);
        const overall = playerOverallToday(row);
        const roles = [row.primary_off_role, row.primary_def_role].map(role => role ? (PLAYER_ROLE_CHIPS[role] || [role])[0] : "");
        const minuteValue = out ? 0 : clampNumber(assigned(row), 0, 48);
        const rotationLocked = !out && (state.rotationLockedPlayerIds.has(row.id) || row.rotation_user_set);
        const position = String(row.position || "—").trim() || "—";
        const height = heightFromRow(row) || "—";
        const age = Number(row.age) > 0 ? Math.floor(Number(row.age)) : null;
        const more = viewCells?.(row);
        return `<div class="season-minute-row${injured ? " injured" : ""}${resting ? " resting" : ""}${more?.releasing ? " is-releasing" : ""}"${more?.sort || ""} data-minute-row="${escapeAttr(row.id)}" data-house-row data-house-order="${index}"${index % 2 ? " data-house-alt" : ""} data-sort-player="${escapeAttr(row.name || "")}" data-sort-age="${age ?? ""}" data-sort-ovr="${overall ? overall.today.toFixed(1) : ""}" data-sort-role="${escapeAttr(roles[0] || roles[1] || "")}" data-sort-position="${housePositionRank(row.position)}" data-sort-height="${houseHeightInches(height)}">
          <button type="button" data-dashboard-player-card="${escapeAttr(row.id)}">${playerHeadshotMarkup(row, "roster-player-headshot")}<span class="season-minute-identity"><span class="season-minute-name-line"><span class="season-minute-player-name">${escapeHtml(row.name || "Unknown")}</span>${injuryStatus}</span></span><i class="season-row-motion" aria-hidden="true" hidden></i></button>
          <span class="season-minute-age">${escapeHtml(age ?? "—")}</span>
          <span class="season-minute-position" title="${escapeAttr(row.position || "Position unavailable")}">${escapeHtml(position)}</span>
          <span class="season-minute-ovr-cell">${seasonMinuteOverall(row)}</span>
          <span class="season-minute-role-cell">${seasonMinuteRoleLine(row)}</span>
          <span class="season-minute-height">${escapeHtml(height)}</span>
          <div class="season-minute-control" data-view="minutes"><label class="season-minute-slider${rotationLocked ? " user-locked" : ""}"><i><b class="season-minute-fill" style="width:${(minuteValue / 48 * 100).toFixed(2)}%"></b></i><input type="range" min="0" max="48" step="1" value="${minuteValue}" data-minute-player="${escapeAttr(row.id)}" aria-label="Minutes for ${escapeAttr(row.name || "player")}" ${editable && !out ? "" : "disabled"} /></label><span class="season-minute-number"><output data-minute-output="${escapeAttr(row.id)}">${minuteValue}</output>${playerRestButtonMarkup(row, editable)}</span><button type="button" class="season-minute-reset" data-minute-reset-player="${escapeAttr(row.id)}" aria-label="Reset ${escapeAttr(row.name || "player")} to automatic minutes" title="Reset to automatic minutes" ${rotationLocked && editable && !out ? "" : "hidden"} ${editable && !out ? "" : "disabled"}>×</button></div>
          ${seasonFatigueCell(row)}${more?.cells || ""}
        </div>`;
      }).join("") || `<div class="empty">No roster loaded.</div>`}
      ${others?.extraRows() || ""}
    </div>${others?.footMarkup() || ""}`;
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

// Fatigue as five small steps that fill from light yellow to dark red, like the injury-risk meter (one per 20 points).
function seasonFatigueCell(row) {
  const fatigue = clampNumber(Number(row.health?.fatigue || 0), 0, 100);
  const tone = seasonFatigueTone(fatigue);
  const filled = Math.ceil(fatigue / 20);
  const colors = ["#f2dd7a", "#f2c25e", "#ef9a45", "#e06a3e", "#c8423a"];
  return `<span class="season-fatigue ${tone}" data-view="minutes" data-fatigue-value="${fatigue.toFixed(1)}" title="${escapeAttr(seasonFatigueTooltip(row.health || {}))}"><span class="fatigue-steps" aria-hidden="true">${colors.map((color, index) => `<b${index < filled ? ` style="background:${color}"` : ""}></b>`).join("")}</span><em>${fatigue.toFixed(0)}</em></span>`;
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
  // A player the coach has shut down for the season can be brought back (UI notes Dec 11); one you brought back can be
  // handed back to the coach.
  const shutdown = playerShutDown(row);
  const lifted = !shutdown && Boolean(row.health?.shutdown_lifted);
  const shutdownBlock = shutdown
    ? `<strong>Shut down for the season</strong><button type="button" role="menuitem" data-rest-keep="1" title="The coach shut him down because the team is out of the race. He comes back to his minutes; the coach can still rest him on single nights.">Bring him back</button>`
    : lifted ? `<strong>You brought him back</strong><button type="button" role="menuitem" data-rest-undo="1" title="The coach may shut him down again for the rest of the season.">Let the coach decide</button><hr />` : "";
  const plan = !rest && !shutdown && coachRestsPlayers() ? row.health?.rest_suggestion : null;
  const planWhen = plan?.date ? ` on ${plan.date}` : "";
  const planned = !plan ? "" : plan.overridden
    ? `<button type="button" role="menuitem" data-rest-undo="1" title="The coach decides again whether to rest him${escapeAttr(planWhen)}.">Let the coach decide</button>`
    : `<button type="button" role="menuitem" data-rest-keep="1" title="${escapeAttr(`The coach planned to rest him${planWhen} (${plan.reason}). He plays his normal role instead; his fatigue and injury risk are what they are.`)}">Keep playing${escapeHtml(planWhen)}</button>`;
  menu.innerHTML = shutdown ? shutdownBlock : `${shutdownBlock}${plan ? `<strong>${escapeHtml(plan.overridden ? "You are keeping him in" : `Coach plans to rest him${planWhen}`)}</strong>${planned}<hr />` : ""}<strong>${escapeHtml(rest ? `Resting: back in ${restGamesLabel(restingLeft)}` : `Rest ${row.name || "player"} for his team's next`)}</strong>
    ${[1, 2, 3, 4, 5].map(option).join("")}
    ${rest ? `<button type="button" role="menuitem" data-rest-games="0" class="cancel">Cancel rest</button>` : ""}
    ${awardNote ? `<small title="His minutes target is kept; while he sits, the coach spreads his minutes.">${escapeHtml(awardNote)}</small>` : ""}`;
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
  menu.querySelectorAll("[data-rest-keep], [data-rest-undo]").forEach((item) => {
    item.addEventListener("click", async () => {
      closeRestMenu();
      await setRestOverride(playerId, Boolean(item.dataset.restKeep));
    });
  });
  setTimeout(() => document.addEventListener("click", function outside(event) {
    if (!menu.contains(event.target)) {
      closeRestMenu();
      document.removeEventListener("click", outside);
    }
  }), 0);
  (menu.querySelector("[data-rest-games]") || menu.querySelector("[data-rest-keep]"))?.focus();
}

async function setPlayerRest(playerId, games) {
  if (state.simulationRunning || state.busy) return;
  if (globalThis.HomeDepth?.pending?.() && !await globalThis.HomeDepth.guard()) return;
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

async function setRestOverride(playerId, keepPlaying) {
  if (state.simulationRunning || state.busy) return;
  try {
    const result = await action("set_rest_override", { ...savePayload(), player_id: playerId, keep_playing: keepPlaying });
    if (result.status === "blocked") return showToast(result.reason || "Not changed.", true);
    state.data.dashboard = result.dashboard;
    state.data.statusDashboard = result.dashboard;
    if (state.view === "dashboard") renderDashboard();
    const row = rosterRows(state.data.dashboard || {}).find((item) => item.id === playerId);
    showToast(keepPlaying ? (row?.health?.shutdown_lifted ? "He is back: the coach no longer shuts him down" : "He will play: the coach's rest is cancelled for that game") : "The coach decides again");
  } catch (error) {
    showToast(`Not changed. ${error.message || String(error)}`, true);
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

// Final scores for the sliding bar: every game of the latest day played, the winner in bold, your team marked.
function leagueScoreTickerItems() {
  const today = String(state.home?.save?.current_date || "");
  const mine = String(state.home?.save?.user_team?.abbrev || "");
  const played = (state.data?.dashboardCalendar?.games || []).filter((game) => game.status === "simulated" && game.home_score != null && game.away_score != null && (!today || game.date <= today));
  const day = played.map((game) => game.date).sort().at(-1);
  const games = played.filter((game) => game.date === day);
  if (!games.length) return "";
  const side = (team, points, won) => `<span class="wire-score-side${won ? " is-winner" : ""}${team === mine ? " is-mine" : ""}">${teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt=""${globalThis.teamPageAttr?.(team) ?? ""} />` : ""}<em${globalThis.teamPageAttr?.(team) ?? ""}>${escapeHtml(team)}</em><b>${Number(points)}</b></span>`;
  const label = `<span class="season-wire-item wire-score-day"><strong>${escapeHtml(formatDashboardShortDate(day) || day)}</strong></span>`;
  return label + games.map((game) => `<button type="button" class="season-wire-item wire-score" ${game.game_id ? `data-wire-box="${escapeAttr(game.game_id)}"` : "disabled"} aria-label="${escapeAttr(`${game.away_team} ${game.away_score}, ${game.home_team} ${game.home_score}${Number(game.overtime_periods) ? " (OT)" : ""}: open box score`)}">${side(game.away_team, game.away_score, Number(game.away_score) > Number(game.home_score))}${side(game.home_team, game.home_score, Number(game.home_score) > Number(game.away_score))}${Number(game.overtime_periods) ? "<small>OT</small>" : ""}</button>`).join("");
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
        return `<section class="wire-asset-group" style="--asset-columns:${columns};--asset-rows:${Math.max(1, Math.ceil(subjects.length / columns))}">${groups.length > 1 ? `<div class="wire-asset-team"><strong${globalThis.teamPageAttr?.(group.team) ?? ""}>${escapeHtml(group.team)}</strong><span>receives</span></div>` : ""}${teamLogoSrc(group.team) ? `<img class="wire-group-logo" src="${escapeAttr(teamLogoSrc(group.team))}" alt="${escapeAttr(group.team)}"${globalThis.teamPageAttr?.(group.team) ?? ""}>` : ""}<div class="wire-subjects">${subjects.map(leagueActivitySubject).join("")}</div></section>`;
      }).join("") : normalized.teams.map(team => `<img class="wire-fallback-logo" src="${escapeAttr(teamLogoSrc(team))}" alt="${escapeAttr(team)}"${globalThis.teamPageAttr?.(team) ?? ""}>`).join("");
      return `<article class="season-wire-post" data-league-event-id="${escapeAttr(event.id || "")}"><header class="wire-post-author"><span class="wire-reporter-avatar">LI</span><div><strong>League Insider</strong><span>@leagueinsider · <time datetime="${escapeAttr(normalized.date)}">${escapeHtml(formatDashboardShortDate(normalized.date) || normalized.date)}</time></span></div></header><div class="wire-post-type">${escapeHtml(rowLabel(normalized.kind))}</div><div class="wire-post-media ${groups.length > 1 ? "is-trade" : ""}">${media}</div><h3 class="wire-post-headline">${escapeHtml(event.activity_headline || normalized.text)}</h3>${leagueActivityComment(event)}</article>`;
    }).join("");
    return `<footer class="season-league-wire season-league-wire-expanded" aria-label="League activity"><div class="season-wire-activity-list">${items || `<div class="season-wire-activity-empty">No league activity to show.</div>`}</div></footer>`;
  }
  // The bar at the bottom of every page carries the latest day's final scores; before any game is played (or when
  // the game sends no calendar) it carries the league news instead.
  const scoreItems = leagueScoreTickerItems();
  if (scoreItems) return `<footer class="season-league-wire is-scores"><div class="season-wire-window"><div class="season-wire-track">${scoreItems}</div></div></footer>`;
  const items = events.slice(0, 12).map((event) => {
    const normalized = normalizeLeagueEvent(event);
    const marks = normalized.teams.map((team) => {
      const logo = teamLogoSrc(team);
      return logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(team)}"${globalThis.teamPageAttr?.(team) ?? ""} />` : "";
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

