/* A player's first tab (UI polish pass, 2026-11-27; user: "The first section should be the player's career stats.
   Tabs for playoffs and regular season and per36. Then also maybe just a 1 row table for their contract, and a
   projected ovr by age table like we have in the extensions ... I'd put a storylines or narratives or 'things to
   watch' kind of section in there"; reference: docs/ui-references/jfresh-player-card-full.webp).

   One page, read top to bottom: his contract as one row, then his career season by season (regular season or
   playoffs, per game or per 36 minutes) beside what to watch about him and his projected overall by age.
   Everything shown is data the game already holds:
     the player_card payload   career_seasons (per-game lines; a season's playoffs when he played in them),
                               salary_seasons, decline_watch, upside_remaining, injury_body_map
     HomeFront.storylines      the threads about him (talks, demands, injuries: the same ones Home shows)
     the player_outlook action extension_analysis.ability_projection, the scenario model the extension page uses
   Nothing is invented here. */
(() => {
  "use strict";
  const app = () => (typeof state !== "undefined" ? state : null);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const call = (name, ...args) => { try { return typeof globalThis[name] === "function" ? globalThis[name](...args) : undefined; } catch { return undefined; } };
  const logo = (abbrev) => { const src = call("teamLogoSrc", abbrev) || ""; return src ? `<img src="${esc(src)}" alt=""${call("teamPageAttr", abbrev) || ""} loading="lazy" decoding="async">` : ""; };
  const shortSeason = (season) => String(season || "").replace(/^(\d{2})(\d{2})-(\d{2})$/, "$2-$3");
  const money = (millions) => `$${Number(millions).toFixed(1)}M`;
  const view = {scope: "regular", mode: "game"};   // the tabs' choice, kept while you move between players

  // ---------- Career: one row a season, newest first, and the career line.
  const COUNTING = [["ppg", "PTS"], ["rpg", "REB"], ["apg", "AST"], ["spg", "STL"], ["bpg", "BLK"], ["topg", "TO"]];
  const SHOOTING = [["fg_pct", "FG%"], ["fg3_pct", "3P%"], ["ft_pct", "FT%"]];
  // The Advanced view (user, 2026-12-05): rates the game works out from a season's totals, then the attempts behind them.
  const ADVANCED = [["ts_pct", "TS%", "True shooting: points per shot, free throws counted"],
    ["efg_pct", "eFG%", "Field goal percentage with a three counted as one and a half"],
    ["fg3a_rate", "3PA rate", "Share of his shots that are threes"],
    ["ft_rate", "FT rate", "Free throws per 100 shots"],
    ["ast_to", "AST/TO", "Assists per turnover"],
    ["fga_per_game", "FGA", "Shots per game"], ["fg3a_per_game", "3PA", "Threes tried per game"], ["fta_per_game", "FTA", "Free throws per game"]];

  const COLUMNS = [
    ["Season", row => String(row.season || "")],
    ["Team", row => row.teams.length > 1 ? `${row.teams.length} teams` : row.teams[0]],
    ["GP", row => row.games],
    ["MPG", row => row.mpg],
    ...COUNTING.map(([, label], index) => [label, row => row.counting[index]]),
    ...SHOOTING.map(([, label], index) => [label, row => row.shooting[index]]),
  ];
  const ADVANCED_COLUMNS = [...COLUMNS.slice(0, 4), ...ADVANCED.map(([, label, hint], index) => [label, row => row.advanced[index], hint])];
  const columns = () => (view.mode === "advanced" ? ADVANCED_COLUMNS : COLUMNS);
  const DEFAULT_SORT = {column: 0, direction: "descending"};

  // A season's line for the chosen scope: his regular season, or that season's playoffs when he played in them.
  function lineOf(season, scope) {
    if (scope !== "playoffs") return season;
    const playoffs = season?.playoffs;
    return playoffs && Number(playoffs.games) > 0 ? {...playoffs, season: season.season, team_abbrevs: playoffs.team_abbrevs || season.team_abbrevs} : null;
  }

  function careerRows(career, scope = "regular", mode = "game") {
    const rows = [...(career || [])].map((season) => lineOf(season, scope)).filter((line) => line && Number(line.games) > 0)
      .sort((a, b) => String(b.season).localeCompare(String(a.season)));
    const per36 = (line, key) => (Number(line.mpg) > 0 ? Number(line[key] || 0) * 36 / Number(line.mpg) : 0);
    const value = (line, key) => (mode === "per36" ? per36(line, key) : Number(line[key] || 0));
    const shaped = rows.map((line) => ({
      season: line.season, teams: line.team_abbrevs || [], games: Number(line.games), mpg: Number(line.mpg || 0),
      counting: COUNTING.map(([key]) => value(line, key)), shooting: SHOOTING.map(([key]) => (line[key] == null ? null : Number(line[key]))),
      advanced: ADVANCED.map(([key]) => (line[key] == null ? null : Number(line[key]))),
    }));
    // A career's rates come from its attempts over all those games, not from averaging the seasons' rates.
    const careerRates = () => {
      const sum = (key) => rows.reduce((all, line) => all + Number(line.games) * Number(line[key] || 0), 0);
      const points = sum("ppg"), fga = sum("fga_per_game"), threes = sum("fg3a_per_game"), fta = sum("fta_per_game"), turnovers = sum("topg");
      const made = rows.reduce((all, line) => all + Number(line.games) * (Number(line.fga_per_game || 0) * Number(line.fg_pct || 0) / 100 + 0.5 * Number(line.fg3m_per_game || 0)), 0);
      const games = rows.reduce((all, line) => all + Number(line.games), 0);
      const share = (top, bottom, scale = 100) => (bottom ? top / bottom * scale : null);
      return [share(points, 2 * (fga + 0.44 * fta)), share(made, fga), share(threes, fga), share(fta, fga), share(sum("apg"), turnovers, 1),
        share(fga, games, 1), share(threes, games, 1), share(fta, games, 1)];
    };
    // The career line weights each season by its games (minutes for the per-36 view); shooting needs the attempts
    // the payload does not carry for every split, so it is weighted by games as an approximation of the makes.
    const games = shaped.reduce((sum, row) => sum + row.games, 0);
    const minutes = shaped.reduce((sum, row) => sum + row.games * row.mpg, 0);
    const total = games ? {
      season: "Career", teams: [], games, mpg: minutes / games, career: true, advanced: careerRates(),
      counting: COUNTING.map((_, index) => (mode === "per36"
        ? (minutes ? shaped.reduce((sum, row) => sum + row.counting[index] * row.games * row.mpg, 0) / minutes : 0)
        : shaped.reduce((sum, row) => sum + row.counting[index] * row.games, 0) / games)),
      shooting: SHOOTING.map((_, index) => { const seen = shaped.filter((row) => row.shooting[index] != null); const weight = seen.reduce((sum, row) => sum + row.games, 0); return weight ? seen.reduce((sum, row) => sum + row.shooting[index] * row.games, 0) / weight : null; }),
    } : null;
    return {rows: shaped, total};
  }

  // versus: {name, career} of the player chosen with the card's Compare button (card-versus.js): his career line goes
  // under this player's, marked with the same white diamond as on the rating bars.
  function careerTable(career, sort = DEFAULT_SORT, versus = null) {
    const {rows, total} = careerRows(career, view.scope, view.mode);
    const theirs = versus ? careerRows(versus.career || [], view.scope, view.mode) : null;
    const theirTotal = theirs ? theirs.total || (theirs.rows.length === 1 ? {...theirs.rows[0], career: true} : null) : null;
    const shownColumns = columns();
    if (!shownColumns[sort.column]) sort = DEFAULT_SORT;
    const getValue = shownColumns[sort.column][1];
    const sign = sort.direction === "ascending" ? 1 : -1;
    rows.sort((a, b) => {
      const av = getValue(a), bv = getValue(b);
      if (av == null || bv == null) return av == null ? (bv == null ? 0 : 1) : -1;
      const order = typeof av === "number" ? av - bv : av.localeCompare(bv, undefined, {numeric: true});
      return sign * order;
    });
    const one = (value) => (value == null ? "–" : Number(value).toFixed(1));
    // The compared player's line: his name spans the season and team columns, so it never widens them.
    const line = (row, who = "") => `<tr class="${row.career ? "is-career" : ""}${who ? " is-versus" : ""}">${who ? `<th scope="row" colspan="2" title="${esc(`${who}'s career`)}"><i class="pp-vs-mark" aria-hidden="true">◆</i>${esc(who)}</th>` : `<th scope="row">${esc(row.career ? "Career" : shortSeason(row.season))}</th>
      <td class="pp-team"${!row.career && row.teams.length > 1 ? ` aria-label="${esc(row.teams.join(", "))}"` : ""}>${row.career ? "" : row.teams.length > 1 ? row.teams.map(logo).join("") : `${logo(row.teams[0])}<span>${esc(row.teams[0] || "")}</span>`}</td>`}
      <td>${row.games}</td><td>${one(row.mpg)}</td>${view.mode === "advanced"
        ? row.advanced.map((value, index) => `<td class="${index === 0 ? "is-lead" : ""}">${one(value)}</td>`).join("")
        : `${row.counting.map((value, index) => `<td class="${index === 0 ? "is-lead" : ""}">${one(value)}</td>`).join("")}${row.shooting.map((value) => `<td>${one(value)}</td>`).join("")}`}</tr>`;
    const versusLine = versus ? (theirTotal ? line({...theirTotal, career: true}, versus.name || "Other player")
      : `<tr class="is-career is-versus"><th scope="row" colspan="2"><i class="pp-vs-mark" aria-hidden="true">◆</i>${esc(versus.name || "Other player")}</th><td class="pp-none" colspan="${shownColumns.length - 2}">${view.scope === "playoffs" ? "No playoff games yet." : "No games yet."}</td></tr>`) : "";
    const body = (rows.length
      ? rows.map((row) => line(row)).join("") + (total && rows.length > 1 ? line(total) : "")
      : `<tr><td class="pp-none" colspan="${shownColumns.length}">${view.scope === "playoffs" ? "No playoff games yet." : "No games yet."}</td></tr>`) + versusLine;
    const headers = shownColumns.map(([label, , hint], index) => {
      const active = index === sort.column;
      const arrow = active ? `<span class="sort-tri" aria-hidden="true">${sign > 0 ? "▲" : "▼"}</span>` : "";
      return `<th scope="col"${active ? ` aria-sort="${sort.direction}"` : ""}><button type="button" class="local-sort pp-career-sort" data-pp-sort="${index}" title="${hint ? `${hint}. ` : ""}Sort by ${label}">${label}${arrow}</button></th>`;
    }).join("");
    return `<table class="pp-career-table" data-no-sort aria-label="Career statistics"><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table>`;
  }

  const pick = (group, value, label, current) => `<button type="button" role="tab" data-pp-${group}="${value}" aria-selected="${current === value}">${label}</button>`;
  function careerBlock(career, sort = DEFAULT_SORT, versus = null) {
    return `<section class="pp-career" data-pp-career="${esc(JSON.stringify(career || []))}"${versus ? ` data-pp-versus="${esc(JSON.stringify(versus))}"` : ""}>
      <header><h4>Career stats</h4>
        <div class="pp-tabs" role="tablist" aria-label="Games">${pick("scope", "regular", "Regular season", view.scope)}${pick("scope", "playoffs", "Playoffs", view.scope)}</div>
        <div class="pp-tabs" role="tablist" aria-label="Numbers">${pick("mode", "game", "Per game", view.mode)}${pick("mode", "per36", "Per 36", view.mode)}${pick("mode", "advanced", "Advanced", view.mode)}</div>
      </header>
      <div class="pp-career-scroll">${careerTable(career, sort, versus)}</div></section>`;
  }

  // ---------- Things to watch: the storylines about him, then the plain facts that shape his next year.
  function watch(detail) {
    const st = app();
    const id = detail.player_id;
    const today = String(st?.home?.save?.current_date || "");
    const date = (iso) => (call("formatDashboardShortDate", iso) || iso) + (today && iso && iso.slice(0, 4) !== today.slice(0, 4) ? ` ${iso.slice(0, 4)}` : "");
    const items = [];
    const mine = String(st?.home?.save?.user_team?.abbrev || "");
    for (const thread of globalThis.HomeFront?.storylines?.(st, mine) || []) {
      if (thread.kind !== "player" || thread.id !== id) continue;
      for (const step of thread.steps) items.push({tone: thread.closed ? "" : "is-live", when: step.date ? date(step.date) : "Now", text: step.text});
    }
    if (detail.reputation && !detail.is_prospect) items.push({tone: "", when: "History", text: detail.reputation});
    const paid = (detail.salary_seasons || []).filter((row) => row.salary_millions != null && Number.isFinite(Number(row.salary_millions)));
    // Option years are a choice still, not signed seasons (user, 2026-12-06): the last signed season is the one that
    // counts, and each option says whose choice it is.
    const signed = paid.filter((row) => !row.option);
    if (paid.length && signed.length <= 1 && paid.length === signed.length) items.push({tone: "is-warn", when: "Contract", text: "In the last season of his contract"});
    const options = {team_option: "Team option", rookie_option: "Team option", player_option: "Player option", early_termination: "Early termination option"};
    for (const row of paid.filter((item) => item.option)) {
      const who = ["player_option", "early_termination"].includes(row.option) ? "his choice" : "the team's choice";
      items.push({tone: "is-warn", when: "Contract", text: `${options[row.option] || "Option"} for ${call("shortSeasonLabel", row.season) || row.season} (${money(row.salary_millions)}): ${who}, not guaranteed yet`});
    }
    const row = (st?.data?.statusDashboard?.rotation || []).find((item) => item.id === id);
    if (row?.extension_eligible) items.push({tone: "is-warn", when: "Contract", text: "Can sign an extension now"});
    const decline = Number(detail.decline_watch?.per_year);
    if (call("declineWatchApplies", detail)) items.push({tone: "is-bad", when: "Aging", text: `Ratings expected to slip about ${Math.abs(decline).toFixed(1)} a year`});
    else if (Number(detail.upside_remaining) > 0) items.push({tone: "is-good", when: "Growth", text: `Room to grow: ${Number(detail.upside_remaining).toFixed(1)} of 5`});
    const body = detail.injury_body_map || {};
    if (body.current_label) items.push({tone: "is-bad", when: "Health", text: `Out: ${body.current_label}`});
    if (Number.isFinite(Number(body.expected_games_total)) && Number.isFinite(Number(body.typical_games_total))) {
      const gap = Number(body.expected_games_total) - Number(body.typical_games_total);
      items.push({tone: gap > 3 ? "is-bad" : gap < -3 ? "is-good" : "", when: "Health", text: `About ${Number(body.expected_games_total).toFixed(0)} games a season lost to injury (a typical player: ${Number(body.typical_games_total).toFixed(0)})`});
    }
    return `<section class="pp-watch"><h4>Things to watch</h4>${items.length
      ? `<ul>${items.map((item) => `<li class="${item.tone}"><time>${esc(item.when)}</time><span>${esc(item.text)}</span></li>`).join("")}</ul>`
      : `<p class="pp-none">Nothing out of the ordinary.</p>`}</section>`;
  }

  // ---------- Projected overall by age: the scenario model's middle line and its range.
  const outlooks = new Map();   // per save, day and player: the action's rows
  const outlookKey = (id) => `${app()?.currentSave || ""}|${app()?.home?.save?.current_date || ""}|${id}`;
  // versus: {name, rows} of the player chosen with the card's Compare button, drawn season by season over the same
  // years as a dashed white line with diamonds (card-versus.js).
  function outlookChart(rows, versus = null, pay = null) {
    const points = (rows || []).filter((row) => Number.isFinite(Number(row.overall)));
    if (points.length < 2) return `<p class="pp-none">No projection for this player.</p>`;
    const width = 320, height = 150, left = 30, right = 10, top = 12, bottom = 26;
    const theirs = (versus?.rows || []).filter((row) => Number.isFinite(Number(row.overall))).slice(0, points.length);
    const lows = points.map((row) => Number(row.low ?? row.overall)), highs = points.map((row) => Number(row.high ?? row.overall));
    const theirValues = theirs.map((row) => Number(row.overall));
    const floor = Math.floor((Math.min(...lows, ...theirValues) - 1.5) / 5) * 5, ceiling = Math.ceil((Math.max(...highs, ...theirValues) + 1.5) / 5) * 5;
    const x = (index) => left + (width - left - right) * index / (points.length - 1);
    const y = (value) => top + (height - top - bottom) * (1 - (value - floor) / Math.max(1, ceiling - floor));
    const path = (values) => values.map((value, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join(" ");
    const band = `${path(highs)} ${lows.map((value, index) => `L${x(lows.length - 1 - index).toFixed(1)} ${y(lows[lows.length - 1 - index]).toFixed(1)}`).join(" ")} Z`;
    const ticks = [];
    for (let value = floor; value <= ceiling; value += 5) ticks.push(value);
    return `<svg class="pp-outlook-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(`Projected overall from ${points[0].overall} at age ${points[0].age} to ${points.at(-1).overall} at age ${points.at(-1).age}`)}">
      ${ticks.map((value) => `<line class="pp-grid" x1="${left}" x2="${width - right}" y1="${y(value).toFixed(1)}" y2="${y(value).toFixed(1)}"></line><text class="pp-axis" x="${left - 6}" y="${(y(value) + 3.5).toFixed(1)}" text-anchor="end">${value}</text>`).join("")}
      <path class="pp-band" d="${band}"></path><path class="pp-line" d="${path(points.map((row) => Number(row.overall)))}"></path>
      ${points.map((row, index) => `<circle class="pp-dot" cx="${x(index).toFixed(1)}" cy="${y(Number(row.overall)).toFixed(1)}" r="2.6"></circle><text class="pp-axis" x="${x(index).toFixed(1)}" y="${height - 8}" text-anchor="middle">${esc(row.age)}</text>`).join("")}
      <text class="pp-value" x="${x(0).toFixed(1)}" y="${(y(Number(points[0].overall)) - 7).toFixed(1)}" text-anchor="start">${Number(points[0].overall).toFixed(1)}</text>
      ${theirs.length >= 2 ? "" : `<text class="pp-value" x="${x(points.length - 1).toFixed(1)}" y="${(y(Number(points.at(-1).overall)) - 7).toFixed(1)}" text-anchor="end">${Number(points.at(-1).overall).toFixed(1)}</text>`}
      ${theirs.length >= 2 ? `<path class="pp-vs-line" d="${path(theirValues)}"></path>${theirs.map((row, index) => `<path class="pp-vs-dot" d="M${x(index).toFixed(1)} ${(y(Number(row.overall)) - 4).toFixed(1)} l4 4 l-4 4 l-4 -4 Z"><title>${esc(`${versus.name}: ${Number(row.overall).toFixed(1)} at age ${row.age}`)}</title></path>`).join("")}` : ""}
    </svg><p class="pp-outlook-key"><i class="pp-key-line"></i>Projected overall<i class="pp-key-band"></i>Scenario range${theirs.length >= 2 ? `<i class="pp-key-vs" aria-hidden="true">◆</i>${esc(versus.name)}` : ""}</p>${outlookTable(points, theirs.length >= 2 ? {name: versus.name, points: theirs} : null, pay)}`;
  }
  // Under the chart, what it does not show (UI notes Dec 11: "these still aren't the right fields"; Now, Peak and his
  // peak age were the chart's own labels and axis). Floor and Ceiling are the game's one reading of the forecast
  // (tradeOutlookSummary: his best season over these six if things go badly, and if they go well), so they match the
  // depth chart and the trade lists; then which season his expected best is, and what his contract pays him in it.
  // pay: his salary_seasons ({season, salary_millions, option}), the same six seasons as the projection.
  function outlookTable(points, versus = null, pay = null) {
    // Overalls take the game's rating colours (60 red to 98 blue).
    const cell = (value) => {
      const ink = call("ratingInkColor", Math.max(0, Math.min(100, (Number(value) - 60) / 38 * 100)));
      return `<td>${ink ? `<b style="color:${esc(ink)}">${Number(value).toFixed(1)}</b>` : Number(value).toFixed(1)}</td>`;
    };
    const title = (field, summary) => esc(call("outlookFieldTitle", field, summary) || "");
    const season = (summary) => `<td title="${title("peak", summary)}">${esc(call("shortSeasonLabel", summary.peakSeason) || summary.peakSeason || "")}<small>${summary.past ? "now" : `age ${esc(summary.peakAge)}`}</small></td>`;
    const paid = (summary) => {
      if (!pay) return `<td>—</td>`;
      const found = pay.find((row) => row.season === summary.peakSeason);
      if (!found || found.salary_millions == null || !Number.isFinite(Number(found.salary_millions))) return `<td title="Not under contract that season">Not signed</td>`;
      const who = ["player_option", "early_termination"].includes(found.option) ? "PO" : found.option ? "TO" : "";
      return `<td>${esc(money(found.salary_millions))}${who ? `<small title="${who === "PO" ? "Player option: his choice" : "Team option: the team's choice"}">${who}</small>` : ""}</td>`;
    };
    const row = (list) => {
      const summary = call("tradeOutlookSummary", list);
      return summary ? `${cell(summary.low)}${cell(summary.high)}${season(summary)}` : "<td></td><td></td><td></td>";
    };
    // With a comparison, a second row for the other player, marked with his diamond; a dot marks this player's row.
    const theirs = versus?.points?.length ? versus.points : null;
    const mark = theirs ? `<td class="pp-vs-who" aria-label="This player"><i class="pp-me-mark"></i></td>` : "";
    const mine = call("tradeOutlookSummary", points);
    const second = theirs ? `<tr class="is-versus" title="${esc(versus.name)}"><td class="pp-vs-who" aria-label="${esc(versus.name)}"><i class="pp-vs-mark" aria-hidden="true">◆</i></td>${row(theirs)}<td>—</td></tr>` : "";
    return `<table class="pp-career-table pp-outlook-table${theirs ? " has-versus" : ""}" data-no-sort aria-label="Projection summary"><thead><tr>${theirs ? "<th></th>" : ""}`
      + `<th title="${title("low")}">Floor</th><th title="${title("high")}">Ceiling</th><th title="The season of his expected best">Peak season</th><th title="What his contract pays him that season">Pay then</th></tr></thead>`
      + `<tbody><tr>${mark}${row(points)}${mine ? paid(mine) : "<td></td>"}</tr>${second}</tbody></table>`;
  }
  function outlook(detail) {
    const known = outlooks.get(outlookKey(detail.player_id));
    const pay = detail.salary_seasons || [];
    return `<section class="pp-outlook" data-pp-outlook="${esc(detail.player_id)}" data-pp-pay="${esc(JSON.stringify(pay))}"${known ? " data-loaded" : ""}><h4>Projected overall by age</h4><div class="pp-outlook-body">${known ? outlookChart(known, null, pay) : `<p class="pp-none" role="status">Working it out…</p>`}</div></section>`;
  }
  // One request a player per save and day, shared by every card and comparison that wants it.
  const asked = new Map();
  function fetchOutlook(id) {
    const key = outlookKey(id);
    if (outlooks.has(key)) return Promise.resolve(outlooks.get(key));
    if (!asked.has(key)) {
      asked.set(key, Promise.resolve(call("action", "player_outlook", {...(call("savePayload") || {}), player_id: id}))
        .then((result) => { outlooks.set(key, result?.projection || []); return outlooks.get(key); })
        .finally(() => asked.delete(key)));
    }
    return asked.get(key);
  }
  // Draw a section's chart from what is known: this player's projection, and the compared player's when there is one.
  function paintOutlook(target) {
    const mine = outlooks.get(outlookKey(target.dataset.ppOutlook));
    if (!mine) return;
    const vsId = target.dataset.ppVersusId;
    const theirs = vsId ? outlooks.get(outlookKey(vsId)) : null;
    target.dataset.loaded = "1"; delete target.dataset.loading;
    let pay = null;
    try { pay = JSON.parse(target.dataset.ppPay || "null"); } catch { pay = null; }
    target.querySelector(".pp-outlook-body").innerHTML = outlookChart(mine, theirs ? {name: target.dataset.ppVersusName || "", rows: theirs} : null, pay);
  }
  function loadOutlooks() {
    if (typeof document === "undefined") return;
    for (const node of document.querySelectorAll("[data-pp-outlook]:not([data-loaded]):not([data-loading])")) {
      const id = node.dataset.ppOutlook;
      node.dataset.loading = "1";
      fetchOutlook(id).then(() => {
        for (const target of document.querySelectorAll(`[data-pp-outlook="${CSS.escape(id)}"]`)) paintOutlook(target);
      }).catch(() => { delete node.dataset.loading; node.dataset.loaded = "1"; node.querySelector(".pp-outlook-body").innerHTML = `<p class="pp-none">The projection could not be worked out.</p>`; });
    }
  }
  // The card's comparison (card-versus.js): versus {id, name, career?} or null to take it away. On the career block it
  // redraws the table with the other player's line; on an outlook section it adds his projection when it arrives.
  function setVersus(node, versus) {
    if (node.matches?.("[data-pp-career]")) {
      let career = [];
      try { career = JSON.parse(node.dataset.ppCareer || "[]"); } catch { career = []; }
      const area = node.querySelector(".pp-career-scroll");
      const head = area?.querySelector(".pp-career-table th[aria-sort]");
      const sort = head ? {column: Number(head.querySelector("[data-pp-sort]")?.dataset.ppSort || 0), direction: head.getAttribute("aria-sort")} : DEFAULT_SORT;
      const value = versus ? {name: versus.name, career: versus.career || []} : null;
      if (value) node.dataset.ppVersus = JSON.stringify(value); else delete node.dataset.ppVersus;
      if (area) area.innerHTML = careerTable(career, sort, value);
      return;
    }
    if (!node.matches?.("[data-pp-outlook]")) return;
    if (versus?.id) {
      node.dataset.ppVersusId = String(versus.id); node.dataset.ppVersusName = versus.name || "";
      fetchOutlook(String(versus.id)).then(() => paintOutlook(node)).catch(() => {});
    } else {
      delete node.dataset.ppVersusId; delete node.dataset.ppVersusName;
    }
    paintOutlook(node);
  }

  // Under the outlook (UI notes Dec 10): his team's payroll for the next four seasons with his part highlighted (the
  // chart the contract pages use), then the short table we put under payroll charts: his salary and his share.
  function payroll(detail) {
    const seasons = (detail.salary_seasons || []).slice(0, 4);
    if (!seasons.some((row) => Number(row.salary_millions) > 0)) return "";
    const chart = call("approvedCapShareChart", detail) || "";
    if (!chart) return "";
    const team = String(detail.team?.abbrev || "");
    const rows = seasons.map((row) => {
      const pay = Number(row.salary_millions || 0);
      const total = Number(detail.cap_by_year?.[row.season]?.salary_total_millions);
      const option = row.option ? call("contractOptionFor", {option_by_year: {[row.season]: row.option}}, row.season) : null;
      const amount = pay > 0 ? (option ? `<span class="asset-contract-option is-${esc(option.who)}-option" title="${esc(call("contractOptionMeaning", option, pay) || "")}">${money(pay)}</span>` : money(pay)) : "—";
      return `<tr><th scope="row">${esc(shortSeason(row.season))}</th><td>${amount}</td><td>${pay > 0 && total > 0 ? `${Math.round((pay / total) * 100)}%` : "—"}</td></tr>`;
    }).join("");
    return `<section class="pp-payroll"><h4>${logo(team)}${esc(team ? `${team} payroll, next four seasons` : "Payroll, next four seasons")}</h4>${chart}`
      + `<table class="pp-career-table pp-payroll-table" data-no-sort aria-label="His salary and share of the payroll"><thead><tr><th>Season</th><th>Salary</th><th>Share of payroll</th></tr></thead><tbody>${rows}</tbody></table></section>`;
  }

  // The whole first tab. The side column scrolls when it runs past the page (UI notes Dec 10).
  function page(detail) {
    // Closest players (UI note 12) sit under the career table, beside the side column (player-banner.js).
    return `<div class="pp-career-grid">${careerBlock(detail.career_seasons || [])}${globalThis.PlayerBanner?.closest?.(detail) || ""}<aside class="pp-side">${watch(detail)}${outlook(detail)}${payroll(detail)}</aside></div>`;
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      const control = event.target.closest?.("[data-pp-scope], [data-pp-mode], [data-pp-sort]");
      const block = control?.closest("[data-pp-career]");
      if (!block) return;
      let career = [], versus = null;
      try { career = JSON.parse(block.dataset.ppCareer || "[]"); } catch { career = []; }
      try { versus = block.dataset.ppVersus ? JSON.parse(block.dataset.ppVersus) : null; } catch { versus = null; }
      const active = block.querySelector(".pp-career-table th[aria-sort]");
      let sort = active ? {
        column: Number(active.querySelector("[data-pp-sort]").dataset.ppSort),
        direction: active.getAttribute("aria-sort"),
      } : DEFAULT_SORT;
      if (control.hasAttribute("data-pp-sort")) {
        const column = Number(control.dataset.ppSort);
        const direction = column === sort.column
          ? (sort.direction === "ascending" ? "descending" : "ascending")
          : (column === 1 ? "ascending" : "descending");
        const area = block.querySelector(".pp-career-scroll");
        area.innerHTML = careerTable(career, {column, direction}, versus);
        area.querySelector(`[data-pp-sort="${column}"]`)?.focus({preventScroll: true});
        return;
      }
      if (control.dataset.ppScope) view.scope = control.dataset.ppScope;
      if (control.dataset.ppMode) {
        // Past the first four columns the two views hold different numbers: start from the season order again.
        if ((control.dataset.ppMode === "advanced") !== (view.mode === "advanced") && sort.column > 3) sort = DEFAULT_SORT;
        view.mode = control.dataset.ppMode;
      }
      block.outerHTML = careerBlock(career, sort, versus);
    });
    let frame = 0;
    const watchDom = new MutationObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(loadOutlooks); });
    const start = () => watchDom.observe(document.body, {childList: true, subtree: true});
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }

  if (typeof window !== "undefined") window.PlayerCareer = Object.freeze({page, careerRows, careerTable, careerBlock, watch, outlookChart, outlookTable, setVersus, view});
})();
