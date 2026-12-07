/* home-depth.js: your team on Home's sideways page (user, 2026-12-07). One picture of the roster in place of the player
   tables: the starting five as large tiles, the rest as a depth chart (guards, wings, bigs, most minutes first), and the
   two-way players under it with a mark. Buttons switch what shows with each player: minutes, ratings and roles,
   contracts and options, or this season's stats. Every player carries every view's line; the panel's data-depth-view
   shows one (home-depth.css), so switching redraws nothing. The full table (Set Minutes) is where minutes and roster
   moves are made. */
(() => {
  "use strict";

  const VIEWS = [["minutes", "Minutes"], ["ratings", "Ratings"], ["contracts", "Contracts"], ["stats", "Stats"]];
  const GROUPS = [["Guards", ["PG", "SG", "G"]], ["Wings", ["SF", "GF", "F", "SG-SF", "G-F"]], ["Bigs", ["PF", "C", "FC", "F-C"]]];
  const SLOTS = ["PG", "SG", "SF", "PF", "C"];
  const esc = (value) => escapeHtml(value ?? "");
  const current = () => VIEWS.some(([id]) => id === state.depthView) ? state.depthView : "minutes";

  const out = (row) => isPlayerInjured(row.health) || playerIsResting(row);
  const minutes = (row) => out(row) ? 0 : Number(state.rotationDraft?.[row.id] ?? row.rotation_target_minutes ?? row.minutes_projection ?? 0);
  const groupOf = (row) => {
    const first = String(row.position || "").toUpperCase().split(/[^A-Z]+/).filter(Boolean)[0] || "F";
    return Math.max(0, GROUPS.findIndex(([, list]) => list.includes(first)));
  };

  const ratingsLine = (row) => `${seasonMinuteOverall(row)}${seasonMinuteRoleLine(row)}`;
  const minutesLine = (row) => isPlayerInjured(row.health) ? `<b class="depth-out">Out</b>`
    : playerIsResting(row) ? `<b class="depth-out">Resting</b>` : `<b>${Math.round(minutes(row))}</b><small>min</small>`;
  function contractLine(row, seasons) {
    const paid = Object.entries(row.salary_by_year || {}).filter(([season, value]) => season >= seasons[0] && Number(value) > 0).sort();
    if (!paid.length) return `<small>No contract</small>`;
    const options = paid.map(([season]) => contractOptionFor(row, season)).filter(Boolean);
    const signed = paid.length - options.length;
    const optionText = options.map((option) => `<span class="contract-option-words is-${option.who}-option" title="${escapeAttr(contractOptionMeaning(option, row.salary_by_year?.[option.season]))}">${option.who === "player" ? "PO" : "TO"} ${esc(shortSeasonLabel(option.season))}</span>`).join("");
    return `<b>${esc(money(paid[0][1]))}</b><small>× ${signed}</small>${optionText}`;
  }
  const one = (value) => Number.isFinite(Number(value)) ? Number(value).toFixed(1) : "—";
  const statsLine = (row) => Number(row.games) > 0
    ? `<b>${one(row.points_per_game)}</b><small>pts</small><b>${one(row.rebounds_per_game)}</b><small>reb</small><b>${one(row.assists_per_game)}</b><small>ast</small>`
    : `<small>No games yet</small>`;

  function lines(row, seasons) {
    return `<span class="depth-line" data-depth-show="minutes">${minutesLine(row)}</span>`
      + `<span class="depth-line" data-depth-show="ratings">${ratingsLine(row)}</span>`
      + `<span class="depth-line" data-depth-show="contracts">${contractLine(row, seasons)}</span>`
      + `<span class="depth-line" data-depth-show="stats">${statsLine(row)}</span>`;
  }
  const name = (row) => `<span class="depth-name">${esc(row.name || "Unknown")}${playerInjuryStatusMarkup(row)}</span>`;

  function starterTile(row, index, seasons) {
    return `<li><button type="button" class="depth-starter" data-dashboard-player-card="${escapeAttr(row.id)}">
      <span class="depth-slot">${SLOTS[index] || esc(row.position)}</span>
      <span class="depth-photo">${playerHeadshotMarkup(row, "depth-headshot")}</span>
      ${name(row)}${lines(row, seasons)}</button></li>`;
  }
  const benchRow = (row, seasons) => `<li><button type="button" class="depth-player" data-dashboard-player-card="${escapeAttr(row.id)}">
      ${playerHeadshotMarkup(row, "depth-headshot")}<span class="depth-who">${name(row)}${lines(row, seasons)}</span></button></li>`;

  // Two-way players come from the roster screen's data (players-table.js loads it in season). Their own fields:
  // overall, roles, a two-way contract, NBA games left.
  function twoWayRow(row) {
    const id = row.player_id;
    const overall = Number(row.overall);
    const roles = seasonMinuteRoleLine(row);
    const pay = (row.seasons || [])[0];
    const games = Number(row.active_limit) ? `${Number(row.active_games) || 0} of ${Number(row.active_limit)} NBA games` : "";
    const show = (view, markup) => `<span class="depth-line" data-depth-show="${view}">${markup}</span>`;
    return `<li><button type="button" class="depth-player is-two-way" data-dashboard-player-card="${escapeAttr(id)}">
      ${playerHeadshotMarkup(row, "depth-headshot") || playerHeadshotMarkup({is_prospect: true}, "depth-headshot")}
      <span class="depth-who"><span class="depth-name">${esc(row.name)}<i class="depth-two-way" title="Two-way contract: outside your 15 spots and the cap, up to ${esc(row.active_limit || 50)} NBA games">2W</i></span>
      ${show("minutes", games ? `<small>${esc(games)}</small>` : "")}
      ${show("ratings", `${Number.isFinite(overall) ? overallTodayMarkup({healthy: overall, drop: 0, out: false, today: overall}, "season-minute-ovr") : ""}${roles}`)}
      ${show("contracts", pay ? `<b>${esc(money(pay.salary_millions))}</b><small>two-way</small>` : `<small>two-way</small>`)}
      ${show("stats", games ? `<small>${esc(games)}</small>` : "")}</span></button></li>`;
  }

  function markup(rows) {
    if (!rows?.length) return `<div class="empty">No roster loaded.</div>`;
    const seasons = contractSeasons(rows);
    const bySlot = rows.filter((row) => row.is_starting_five).sort((a, b) => Number(a.starting_slot || 9) - Number(b.starting_slot || 9));
    const byMinutes = [...rows].sort((a, b) => minutes(b) - minutes(a) || Number(rating(b, "overall") || 0) - Number(rating(a, "overall") || 0));
    const starters = bySlot.length >= 5 ? bySlot.slice(0, 5) : byMinutes.filter((row) => !out(row)).slice(0, 5);
    const bench = byMinutes.filter((row) => !starters.includes(row));
    const twoWays = state.data.cutdown?.roster?.two_ways || [];
    const shown = current();
    const columns = GROUPS.map(([label], index) => {
      const list = bench.filter((row) => groupOf(row) === index);
      return `<section class="depth-group"><h3>${label}</h3><ol>${list.map((row) => benchRow(row, seasons)).join("") || `<li class="depth-none">—</li>`}</ol></section>`;
    }).join("");
    return `<div class="depth" data-depth-view="${shown}">
      <header class="depth-head"><h2><span>Your team</span></h2>
        <div class="depth-views" role="group" aria-label="Show with each player">${VIEWS.map(([id, label]) => `<button type="button" data-depth-view-go="${id}" aria-pressed="${id === shown}">${label}</button>`).join("")}</div>
        <button type="button" class="depth-edit" data-depth-edit>Set minutes</button></header>
      <ol class="depth-starters">${starters.map((row, index) => starterTile(row, index, seasons)).join("")}</ol>
      <div class="depth-groups">${columns}</div>
      ${twoWays.length ? `<section class="depth-group depth-two-ways"><h3>Two-way</h3><ol>${twoWays.map(twoWayRow).join("")}</ol></section>` : ""}
    </div>`;
  }

  function choose(view) {
    state.depthView = VIEWS.some(([id]) => id === view) ? view : "minutes";
    document.querySelectorAll(".depth").forEach((panel) => { panel.dataset.depthView = state.depthView; });
    document.querySelectorAll("[data-depth-view-go]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.depthViewGo === state.depthView)));
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      const view = event.target.closest?.("[data-depth-view-go]");
      if (view) { choose(view.dataset.depthViewGo); return; }
      if (event.target.closest?.("[data-depth-edit]")) globalThis.CardPages?.go?.("players");
    });
  }

  globalThis.HomeDepth = Object.freeze({markup, choose, current, VIEWS});
})();
