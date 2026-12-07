/* Team › Profile (TEAM-PROFILE-1203). One page, read top to bottom:
   who the team is (name, record, standing, the four team ratings with their league rank, the head coach),
   how it plays (the offense and defense radars drawn by the preseason outlook card, and the four factors),
   what it is best and worst at, its core players, and how it has been playing week by week.

   Everything shown comes from the dashboard the game already loads: team_identity (ratings and league ranks),
   the standings, the four-factors trends, the weekly efficiency trend, the rotation and the staff. The radars
   are SeasonSlideshow.curvedRadar, so they cannot drift from the preseason card. */
(() => {
  "use strict";
  const COUNT_DEFAULT = 30;
  // The radar parts are the preseason card's (season_slides.py): each side drawn from what it is made of.
  const LABELS = {spacing: "Shooting", creation: "Shot creation", playmaking: "Playmaking", ball_handling: "Ball handling",
    rim_pressure: "Rim pressure", athleticism: "Athleticism", offensive_rebounding: "Off. rebounding", basketball_iq: "Basketball IQ",
    rim_protection: "Rim protection", shot_blocking: "Shot blocking", defensive_disruption: "Disruption", steal_pressure: "Steals",
    on_ball_defense: "On-ball defense", switchability: "Switchability", team_defense: "Team defense", defensive_rebounding: "Def. rebounding",
    depth: "Depth", age_timeline: "Age outlook"};
  const SIDES = {
    offense: ["spacing", "creation", "playmaking", "ball_handling", "rim_pressure", "athleticism", "offensive_rebounding", "basketball_iq"],
    defense: ["rim_protection", "shot_blocking", "defensive_disruption", "steal_pressure", "on_ball_defense", "switchability", "team_defense", "defensive_rebounding"],
  };
  const TILES = [["overall", "Overall"], ["offense", "Offense"], ["defense", "Defense"], ["depth", "Depth"]];
  const ui = {sort: {key: "overall", direction: "desc"}};

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const call = (name, ...args) => { try { return typeof globalThis[name] === "function" ? globalThis[name](...args) : undefined; } catch { return undefined; } };
  const ordinal = (n) => { const v = Number(n); if (!Number.isFinite(v) || v < 1) return "—"; const s = ["th", "st", "nd", "rd"], m = v % 100; return v + (s[(m - 20) % 10] || s[m] || s[0]); };
  const num = (value, digits = 0) => (Number.isFinite(Number(value)) && value !== null && value !== "" ? Number(value).toFixed(digits) : "—");
  // League standing of a rank as a 0-100 share (1st of 30 is near 100), the radar's own scale.
  const standing = (rank, count) => Math.max(3, ((count - Math.min(count, Math.max(1, Number(rank) || count)) + 0.5) / count) * 100);
  const barColor = (share) => call("performanceBarColor", share) || "#69a6d8";
  const rated = (value) => `<b class="tp-rated" style="color:${esc(call("ratingInkColor", Number(value)) || "inherit")}">${num(value)}</b>`;

  // The radar's parts for one side, in the preseason card's order; a part the save has no rank for is left out.
  function axes(side, ranks) {
    return SIDES[side].filter((key) => ranks[key]).map((key) => ({key, label: LABELS[key], side, rank: ranks[key]}));
  }

  function tile([key, label], model) {
    const value = model.metrics[key];
    const rank = model.ranks[key];
    const share = standing(rank, model.count);
    return `<div class="tp-tile" data-tp-tile="${esc(key)}" title="${esc(`${label}: ${model.format(value)} on the game's team scale, ${ordinal(rank)} of ${model.count} teams`)}">
      <span class="tp-tile-label">${esc(label)}</span>
      <strong>${esc(model.format(value))}</strong>
      <span class="tp-tile-rank">${esc(ordinal(rank))} <small>of ${esc(model.count)}</small></span>
      <i class="tp-meter" aria-hidden="true"><b style="width:${share.toFixed(1)}%;background:${esc(barColor(share))}"></b></i>
    </div>`;
  }

  function radar(side, model) {
    const drawn = axes(side, model.ranks);
    const curved = globalThis.SeasonSlideshow?.curvedRadar;
    if (drawn.length < 3 || typeof curved !== "function") return `<p class="tp-none">No league ranks yet.</p>`;
    return curved(drawn, model.count);
  }

  // Best and worst: the team's three highest and three lowest league ranks among everything it is measured on.
  function extremes(model) {
    const rows = [...SIDES.offense, ...SIDES.defense, "depth", "age_timeline"].filter((key) => model.ranks[key]).map((key) => ({key, label: LABELS[key], rank: Number(model.ranks[key])}));
    const best = [...rows].sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label)).slice(0, 3);
    const worst = [...rows].filter((row) => !best.includes(row)).sort((a, b) => b.rank - a.rank || a.label.localeCompare(b.label)).slice(0, 3);
    return {best, worst};
  }
  function rankRows(rows, count) {
    return rows.map((row) => {
      const share = standing(row.rank, count);
      return `<li><span>${esc(row.label)}</span><i class="tp-meter" aria-hidden="true"><b style="width:${share.toFixed(1)}%;background:${esc(barColor(share))}"></b></i><strong>${esc(ordinal(row.rank))}</strong></li>`;
    }).join("");
  }

  // Core players: the best six by overall rating, sortable like every table.
  const COLUMNS = [
    {key: "name", label: "Player", name: true, type: "text", value: (p) => p.name},
    {key: "overall", label: "OVR", value: (p) => p.overall, width: 48},
    {key: "offense", label: "OFF", value: (p) => p.offense, width: 46},
    {key: "defense", label: "DEF", value: (p) => p.defense, width: 46},
    {key: "minutes", label: "MPG", value: (p) => p.minutes, width: 50},
  ];
  function cell(column, player) {
    if (column.key === "name") {
      const face = player.face ? `<span class="rb-face"><img src="${esc(player.face)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>` : `<span class="rb-face"></span>`;
      const inner = `${face}<span class="rb-name">${esc(player.name)}</span>`;
      return player.id ? `<button type="button" class="rb-person" data-tp-player="${esc(player.id)}">${inner}</button>` : `<span class="rb-person">${inner}</span>`;
    }
    if (column.key === "minutes") return esc(num(player.minutes));
    return rated(player[column.key]);
  }
  function sorted(players) {
    const column = COLUMNS.find((item) => item.key === ui.sort.key) || COLUMNS[2];
    const sign = ui.sort.direction === "asc" ? 1 : -1;
    return [...players].sort((a, b) => {
      const x = column.value(a), y = column.value(b);
      const order = column.type === "text" ? String(x ?? "").localeCompare(String(y ?? "")) : Number(x ?? -999) - Number(y ?? -999);
      return order * sign || String(a.name).localeCompare(String(b.name));
    });
  }
  function coreTable(players) {
    if (!players.length) return `<p class="tp-none">No players on the roster.</p>`;
    const head = COLUMNS.map((column) => {
      const active = column.key === ui.sort.key;
      return `<th scope="col" class="${column.name ? "is-name" : ""}" aria-sort="${active ? (ui.sort.direction === "desc" ? "descending" : "ascending") : "none"}"><button type="button" data-tp-sort="${esc(column.key)}">${esc(column.label)}<i aria-hidden="true">${active ? (ui.sort.direction === "desc" ? "▼" : "▲") : ""}</i></button></th>`;
    }).join("");
    const body = sorted(players).map((player) => `<tr>${COLUMNS.map((column) => `<td class="${column.name ? "is-name" : ""}">${cell(column, player)}</td>`).join("")}</tr>`).join("");
    return `<table class="rb-table tp-table"><colgroup>${COLUMNS.map((column) => `<col${column.width ? ` style="width:${column.width}px"` : ""}>`).join("")}</colgroup><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  }

  // The page, from one plain model (tested without a browser).
  function render(model) {
    const {best, worst} = extremes(model);
    const coach = model.coach;
    const facts = [
      [model.record, model.place],
      coach ? [`<button type="button" class="tp-coach" data-tp-go="staff" title="Open the coaching staff">${esc(coach.name)}${coach.grade !== "" && coach.grade != null ? ` <b>${esc(num(coach.grade))}</b>` : ""}</button>`, "Head coach"] : null,
    ].filter(Boolean);
    return `<div class="tp" data-team-profile>
      <header class="tp-head">
        ${model.logo ? `<img class="tp-logo" src="${esc(model.logo)}" alt="">` : ""}
        <div class="tp-name"><h2>${esc(model.name)}</h2>
          <p class="tp-facts">${facts.map(([value, label]) => `<span><b>${/^</.test(value) ? value : esc(value)}</b>${label ? `<small>${esc(label)}</small>` : ""}</span>`).join("")}</p></div>
        <div class="tp-tiles">${TILES.map((item) => tile(item, model)).join("")}</div>
      </header>
      <div class="tp-play">
        <section class="tp-card tp-radar" data-tp-radar="offense"><h3>Offense</h3>${radar("offense", model)}</section>
        <section class="tp-card tp-radar" data-tp-radar="defense"><h3>Defense</h3>${radar("defense", model)}</section>
      </div>
      <div class="tp-more">
        <section class="tp-card tp-factors"><h3>Four Factors</h3>${model.factorsHtml || `<p class="tp-none">No games played yet.</p>`}</section>
        <section class="tp-card tp-extremes"><h3>Best and worst</h3>
          <ul class="tp-ranks is-best" aria-label="Strongest">${rankRows(best, model.count)}</ul>
          <ul class="tp-ranks is-worst" aria-label="Weakest">${rankRows(worst, model.count)}</ul></section>
        <section class="tp-card tp-core"><h3>Core players</h3>${coreTable(model.players)}</section>
        <section class="tp-card tp-weekly"><h3>Weekly efficiency</h3>${model.efficiencyHtml || `<p class="tp-none">No games played yet.</p>`}</section>
      </div>
    </div>`;
  }

  // Gather the model from the game's loaded dashboard.
  function build() {
    const st = typeof state !== "undefined" ? state : null;
    const dash = st?.data?.dashboard;
    if (!dash) return null;
    const identity = dash.team_identity || {};
    const viewed = call("teamLabel", dash.team) || dash.team?.abbrev || "";
    const standings = call("standingsRows", st.data.dashboardStandings) || [];
    const row = standings.find((candidate) => call("teamLabel", candidate.team) === viewed);
    const conference = row?.team?.conference || dash.team?.conference || "";
    const seed = row ? standings.filter((candidate) => candidate.team?.conference === conference).findIndex((candidate) => call("teamLabel", candidate.team) === viewed) + 1 : 0;
    const wins = Number(dash.record?.wins ?? row?.wins ?? 0), losses = Number(dash.record?.losses ?? row?.losses ?? 0);
    const played = wins + losses > 0;
    const staff = call("staffRows", dash) || [];
    const head = staff.find((member) => String(member.slot || member.role || "") === "head_coach");
    const factors = st.data.dashboardTrends?.four_factors || [];
    const factorsHtml = factors.length && typeof globalThis.seasonFactorBar === "function"
      ? `<div class="season-identity-signals tp-factor-rows">${factors.map((factor) => globalThis.seasonFactorBar(factor)).join("")}</div>${globalThis.seasonFactorLegend?.() || ""}` : "";
    const efficiencyHtml = typeof globalThis.seasonEfficiencyCard === "function"
      ? String(globalThis.seasonEfficiencyCard(dash)).replace(/<header class="season-panel-header">[\s\S]*?<\/header>/, "") : "";
    const players = (dash.rotation || []).map((p) => {
      const ratings = p.display_ratings || p.attributes || {};
      return {id: p.id || p.player_id, name: p.name, position: p.position, face: p.headshot_url || "",
        overall: ratings.overall, offense: ratings.offense, defense: ratings.defense, minutes: p.display_mpg ?? p.minutes_projection};
    }).filter((p) => p.name).sort((a, b) => Number(b.overall ?? 0) - Number(a.overall ?? 0)).slice(0, 6);
    return {
      name: call("dashboardTeamName", viewed) || dash.team?.name || viewed,
      logo: call("teamLogoSrc", viewed) || "",
      record: `${wins}-${losses}`,
      place: played && conference ? `${seed > 0 ? ordinal(seed) : "—"} in the ${conference}` : "Season not started",
      metrics: identity.metrics || {}, ranks: identity.ranks || {},
      count: Number(identity.league_team_count || identity.team_count || COUNT_DEFAULT),
      format: (value) => (typeof globalThis.TeamRating?.format === "function" ? globalThis.TeamRating.format(value) : num(value)),
      coach: head ? {name: call("staffName", head), grade: call("staffGrade", head)} : null,
      factorsHtml, efficiencyHtml, players,
    };
  }

  function markup() {
    const model = build();
    return model ? render(model) : "";
  }
  function paint() {
    if (typeof document === "undefined") return;
    for (const panel of document.querySelectorAll(".season-profile-panel")) panel.innerHTML = markup();
    call("wireSeasonEfficiencyChart");
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      const hit = (name) => event.target.closest?.(`.tp [${name}]`);
      const sort = hit("data-tp-sort");
      if (sort) {
        const key = sort.dataset.tpSort;
        const column = COLUMNS.find((item) => item.key === key);
        ui.sort = ui.sort.key === key ? {key, direction: ui.sort.direction === "desc" ? "asc" : "desc"} : {key, direction: column?.type === "text" ? "asc" : "desc"};
        paint();
        return;
      }
      const player = hit("data-tp-player");
      if (player) { call("dashboardPlayerCard", player.dataset.tpPlayer); return; }
      const go = hit("data-tp-go");
      if (go) globalThis.CardPages?.go?.(go.dataset.tpGo);
    });
  }

  globalThis.TeamProfile = Object.freeze({markup, paint, render, build, axes, extremes, ui, LABELS, SIDES});
})();
