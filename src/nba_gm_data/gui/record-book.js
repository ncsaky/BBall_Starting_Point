/* League › Record Book (RECORD-BOOK, 2026-11-30; board "Next up" item 4, first slice).

   What the save remembers about its finished seasons, in five views: Champions (every title and Finals, with the
   titles each team has won), Awards (every winner of each award, team awards included, and who has won it most),
   Franchises (a team's seasons, titles, best and worst records and its leaders), League Records (the best single
   seasons by players and teams) and Your Résumé (your seasons as general manager and your players' awards).

   Everything shown comes from the record_book action (record_book.py), asked for when the page is on screen and
   again only when the save, season or phase changes. A new save has no finished seasons: the page says so and shows
   nothing invented. app.js only draws the empty panel (.season-record-panel); this file fills it. */
(() => {
  "use strict";
  const VIEWS = [["champions", "Champions"], ["awards", "Awards"], ["franchises", "Franchises"], ["league", "League Records"], ["hall", "Hall of Fame"], ["resume", "Your Résumé"]];
  const HALL_VIEWS = [["members", "Inductees"], ["farewells", "Farewells"], ["waiting", "Waiting"]];
  const LIMIT = 10;
  const ui = {view: "champions", award: "", team: "", leaders: "career", hall: "members", sorts: {}};
  let book = null;
  let bookKey = "";
  let asking = false;
  let failedKey = "";

  const app = () => (typeof state !== "undefined" ? state : null);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const call = (name, ...args) => { try { return typeof globalThis[name] === "function" ? globalThis[name](...args) : undefined; } catch { return undefined; } };
  const logo = (abbrev) => { const src = call("teamLogoSrc", abbrev); return src ? `<img class="rb-logo" src="${esc(src)}" alt="" loading="lazy" decoding="async">` : ""; };
  const team = (ref) => (ref?.abbrev ? `<span class="rb-team">${logo(ref.abbrev)}<span>${esc(ref.abbrev)}</span></span>` : "—");
  const pct = (value) => (Number.isFinite(Number(value)) ? Number(value).toFixed(3).replace(/^0/, "") : "—");
  const record = (row) => (row ? `${row.wins}–${row.losses}` : "—");
  const number = (value) => (value === null || value === undefined || value === "" ? "—" : esc(value));
  // A per-game average always shows one decimal (10.0, not 10).
  const average = (value) => (value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? "—" : Number(value).toFixed(1));
  const mine = () => String(book?.user_team_id || "");

  // A person: their picture (the team logo when the save has none), then the name. Players open their page.
  function person(id, name, teamRef, kind = "player") {
    const src = book?.faces?.[id];
    const face = src ? `<span class="rb-face"><img src="${esc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`
      : `<span class="rb-face is-logo">${logo(teamRef?.abbrev)}</span>`;
    const inner = `${face}<span class="rb-name">${esc(name || "—")}</span>`;
    return kind === "player" && id ? `<button type="button" class="rb-person" data-rb-player="${esc(id)}">${inner}</button>` : `<span class="rb-person">${inner}</span>`;
  }

  // ---------- One sortable table. columns: {key, label, type ("text"|"number"), value(row), cell(row), name, width}.
  function sortRows(rows, column, direction) {
    const order = globalThis.HouseTable?.order;
    if (order) return order(rows, {direction, type: column.type || "number", valueOf: column.value});
    const sign = direction === "desc" ? -1 : 1;
    return [...rows].sort((a, b) => {
      const x = column.value(a), y = column.value(b);
      return (typeof x === "string" ? String(x).localeCompare(String(y)) : Number(x) - Number(y)) * sign;
    });
  }
  function table(id, columns, rows, {sort, limit = 0, rowClass = () => ""} = {}) {
    // The table's starting order counts as its current sort, so the first click on that heading flips it.
    const chosen = ui.sorts[id] || (ui.sorts[id] = {...sort});
    const column = columns.find((item) => item.key === chosen.key) || columns[0];
    let shown = sortRows(rows, column, chosen.direction);
    if (limit) shown = shown.slice(0, limit);
    const head = columns.map((item) => {
      const active = item.key === column.key;
      const arrow = active ? (chosen.direction === "desc" ? "▼" : "▲") : "";
      return `<th scope="col" class="${item.name ? "is-name" : ""}" aria-sort="${active ? (chosen.direction === "desc" ? "descending" : "ascending") : "none"}"><button type="button" data-rb-sort="${esc(id)}:${esc(item.key)}">${esc(item.label)}<i aria-hidden="true">${arrow}</i></button></th>`;
    }).join("");
    const body = shown.map((row) => `<tr class="${rowClass(row)}">${columns.map((item) => `<td class="${item.name ? "is-name" : ""}">${item.cell(row)}</td>`).join("")}</tr>`).join("");
    const cols = columns.map((item) => `<col${item.width ? ` style="width:${item.width}px"` : ""}>`).join("");
    return `<table class="rb-table" data-rb-table="${esc(id)}"><colgroup>${cols}</colgroup><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  }
  // Clicking the active column flips it; a new column starts high to low (names and seasons A to Z / newest first).
  function resort(id, key) {
    const current = ui.sorts[id];
    const columns = TABLES[id]?.() || [];
    const column = columns.find((item) => item.key === key);
    if (!column) return;
    ui.sorts[id] = current?.key === key ? {key, direction: current.direction === "desc" ? "asc" : "desc"}
      : {key, direction: column.first || (column.type === "text" ? "asc" : "desc")};
  }

  const seasonCol = {key: "season", label: "Season", type: "text", first: "desc", value: (row) => row.season, cell: (row) => esc(row.season), width: 74};
  const teamCol = (key = "team", label = "Team", pick = (row) => row.team) => ({key, label, type: "text", value: (row) => pick(row)?.abbrev || "", cell: (row) => team(pick(row)), width: 74});
  const resultCol = {key: "result", label: "Result", value: (row) => row.rank, cell: (row) => esc(row.result), width: 190};
  const recordCol = {key: "record", label: "Record", value: (row) => row.win_pct, cell: (row) => record(row), width: 70};
  const seedCol = {key: "seed", label: "Seed", first: "asc", value: (row) => row.seed, cell: (row) => number(row.seed), width: 50};
  const stat = (key, label, width = 58) => ({key, label, value: (row) => row[key], cell: (row) => number(row[key]), width});
  const perGame = (key, label, width = 48) => ({key, label, value: (row) => row[key], cell: (row) => average(row[key]), width});

  // The columns of every table, by id (the sort handler reads them too).
  const TABLES = {
    champions: () => [
      seasonCol,
      teamCol("champion", "Champion", (row) => row.champion),
      {key: "record", label: "Record", value: (row) => row.wins / Math.max(1, row.wins + row.losses), cell: (row) => record(row), width: 70},
      seedCol,
      teamCol("runner", "Runner-up", (row) => row.runner_up),
      {key: "series", label: "Finals", type: "text", value: (row) => row.series, cell: (row) => number(row.series), width: 64},
      {key: "mvp", label: "Finals MVP", type: "text", name: true, value: (row) => row.finals_mvp?.name || "", cell: (row) => (row.finals_mvp ? person(row.finals_mvp.id, row.finals_mvp.name, row.finals_mvp.team, row.finals_mvp.kind) : "—")},
    ],
    awards: () => {
      const type = awardType();
      const columns = [seasonCol];
      if (type?.team_award) columns.push({key: "rank", label: "Team", value: (row) => ({First: 1, Second: 2, Third: 3})[row.team_rank] ?? 9, first: "asc", cell: (row) => number(row.team_rank), width: 68});
      columns.push({key: "name", label: type?.kind === "coach" ? "Coach" : "Player", type: "text", name: true, value: (row) => row.name, cell: (row) => person(row.id, row.name, row.team, row.kind)});
      columns.push(teamCol());
      if (type?.kind !== "coach") {
        columns.push({key: "pts", label: "PTS", value: (row) => row.line?.pts, cell: (row) => average(row.line?.pts), width: 52});
        columns.push({key: "reb", label: "REB", value: (row) => row.line?.reb, cell: (row) => average(row.line?.reb), width: 52});
        columns.push({key: "ast", label: "AST", value: (row) => row.line?.ast, cell: (row) => average(row.line?.ast), width: 52});
      }
      return columns;
    },
    "award-most": () => [
      {key: "name", label: awardType()?.kind === "coach" ? "Coach" : "Player", type: "text", name: true, value: (row) => row.name, cell: (row) => person(row.id, row.name, row.team, row.kind)},
      {key: "count", label: "Won", value: (row) => row.count, cell: (row) => number(row.count), width: 52},
      {key: "last", label: "Last", type: "text", first: "desc", value: (row) => row.last, cell: (row) => esc(row.last), width: 74},
    ],
    "franchise-seasons": () => [seasonCol, recordCol, seedCol, resultCol],
    "franchise-leaders": () => [
      {key: "name", label: "Player", type: "text", name: true, value: (row) => row.name, cell: (row) => person(row.player_id, row.name, franchise()?.team)},
      ui.leaders === "career"
        ? {key: "seasons", label: "Seasons", value: (row) => row.seasons, cell: (row) => number(row.seasons), width: 66}
        : {...seasonCol},
      stat("games", "G", 50), stat("points", "PTS"), stat("rebounds", "REB"), stat("assists", "AST"),
    ],
    "league-players": () => [
      {key: "name", label: "Player", type: "text", name: true, value: (row) => row.name, cell: (row) => person(row.player_id, row.name, row.team)},
      teamCol(), {...seasonCol}, stat("games", "G", 44),
      perGame("points", "PTS"), perGame("rebounds", "REB"), perGame("assists", "AST"), perGame("steals", "STL"), perGame("blocks", "BLK"), perGame("fg3m", "3PM"),
    ],
    "league-best": () => [teamCol(), seasonCol, recordCol, resultCol],
    "league-worst": () => [teamCol(), seasonCol, recordCol, resultCol],
    "resume-seasons": () => [seasonCol, recordCol, seedCol, resultCol],
    "hall-waiting": () => [
      {key: "name", label: "Player", type: "text", name: true, value: (row) => row.name, cell: (row) => person(row.player_id, row.name, {abbrev: row.teams?.[0]?.abbrev}, "retired")},
      {key: "last", label: "Last season", type: "text", first: "desc", value: (row) => row.last, cell: (row) => esc(row.last), width: 96},
      {key: "eligible", label: "Eligible", first: "asc", value: (row) => row.eligible, cell: (row) => esc(row.eligible), width: 76},
      {key: "allnba", label: "All-NBA", value: (row) => row.all_nba, cell: (row) => number(row.all_nba), width: 70},
      {key: "titles", label: "Titles", value: (row) => (row.titles || []).length, cell: (row) => number((row.titles || []).length), width: 60},
      {key: "games", label: "G", value: (row) => row.games, cell: (row) => number(row.games), width: 60},
      {key: "pts", label: "PTS", value: (row) => row.per_game?.ppg, cell: (row) => average(row.per_game?.ppg), width: 52},
      {key: "reb", label: "REB", value: (row) => row.per_game?.rpg, cell: (row) => average(row.per_game?.rpg), width: 52},
      {key: "ast", label: "AST", value: (row) => row.per_game?.apg, cell: (row) => average(row.per_game?.apg), width: 52},
    ],
    "resume-awards": () => [
      seasonCol,
      {key: "award", label: "Award", type: "text", value: (row) => row.label, cell: (row) => esc(row.label), width: 220},
      {key: "name", label: "Winner", type: "text", name: true, value: (row) => row.name, cell: (row) => person(row.id, row.name, row.team, row.kind)},
    ],
  };
  const isMine = (row) => (row.team?.id && row.team.id === mine() ? "is-mine" : "");

  // ---------- The views.
  function awardType() {
    const types = book?.award_types || [];
    return types.find((item) => item.code === ui.award) || types[0] || null;
  }
  function franchise() {
    const list = book?.franchises || [];
    return list.find((row) => row.team.id === ui.team) || list.find((row) => row.team.id === mine()) || list[0] || null;
  }
  const pills = (name, options, chosen) => `<div class="rb-pill" role="tablist">${options.map(([id, label]) => `<button type="button" role="tab" data-rb-${name}="${esc(id)}" aria-selected="${id === chosen}">${esc(label)}</button>`).join("")}</div>`;
  const tiles = (items) => `<div class="rb-tiles">${items.map(([label, value]) => `<div class="rb-tile"><b>${value}</b><span>${esc(label)}</span></div>`).join("")}</div>`;
  const section = (title, inner, extra = "") => `<section class="rb-section${extra}">${title ? `<h3>${esc(title)}</h3>` : ""}${inner}</section>`;

  function championsView() {
    const titles = book.titles || [];
    const banners = titles.length ? `<div class="rb-banners">${titles.map((row) => `<button type="button" class="rb-banner${row.team.id === mine() ? " is-mine" : ""}" data-rb-franchise="${esc(row.team.id)}" title="${esc(row.seasons.join(", "))}">${logo(row.team.abbrev)}<b>${row.titles}</b></button>`).join("")}</div>` : "";
    return `${banners}${section("", table("champions", TABLES.champions(), book.champions, {sort: {key: "season", direction: "desc"}, rowClass: (row) => (row.champion.id === mine() ? "is-mine" : "")}), " is-fill is-scroll")}`;
  }

  function awardsView() {
    const types = book.award_types || [];
    const type = awardType();
    const rows = (book.awards || []).filter((row) => row.group === type?.code);
    const counts = new Map();
    for (const row of rows) {
      const key = `${row.kind}:${row.id || row.name}`;
      const entry = counts.get(key) || {id: row.id, name: row.name, kind: row.kind, team: row.team, count: 0, last: ""};
      entry.count += 1;
      if (row.season > entry.last) { entry.last = row.season; entry.team = row.team; }
      counts.set(key, entry);
    }
    const most = [...counts.values()];
    return `<div class="rb-bar">${pills("award", types.map((item) => [item.code, item.short || item.label]), type?.code)}</div>
      <div class="rb-cols">
        ${section(type?.label || "", table("awards", TABLES.awards(), rows, {sort: {key: "season", direction: "desc"}, rowClass: isMine}), " is-fill is-scroll")}
        ${section("Most won", table("award-most", TABLES["award-most"](), most, {sort: {key: "count", direction: "desc"}, limit: LIMIT}), " is-side")}
      </div>`;
  }

  function franchisesView() {
    const chosen = franchise();
    if (!chosen) return "";
    const strip = `<div class="rb-teams" role="tablist">${(book.franchises || []).map((row) => `<button type="button" role="tab" class="${row.team.id === mine() ? "is-mine" : ""}" data-rb-franchise="${esc(row.team.id)}" aria-selected="${row === chosen}" title="${esc(row.team.name)}">${logo(row.team.abbrev)}${row.titles ? `<i>${row.titles}</i>` : ""}</button>`).join("")}</div>`;
    const best = chosen.best ? `${record(chosen.best)}<small>${esc(chosen.best.season)}</small>` : "—";
    const worst = chosen.worst ? `${record(chosen.worst)}<small>${esc(chosen.worst.season)}</small>` : "—";
    const head = `<header class="rb-franchise-head">${logo(chosen.team.abbrev)}<h3>${esc(chosen.team.name)}</h3>
      ${tiles([["Titles", chosen.titles], ["Finals", chosen.finals], ["Playoffs", chosen.playoffs], ["Seasons", chosen.seasons.length], ["Best", best], ["Worst", worst]])}</header>`;
    const leaders = ui.leaders === "career" ? chosen.career_leaders : chosen.season_leaders;
    return `${strip}${head}
      <div class="rb-cols">
        ${section("Seasons", table("franchise-seasons", TABLES["franchise-seasons"](), chosen.seasons, {sort: {key: "season", direction: "desc"}}), " is-side is-scroll")}
        ${section("", `<div class="rb-bar">${pills("leaders", [["career", "Career"], ["season", "Single season"]], ui.leaders)}</div>${table("franchise-leaders", TABLES["franchise-leaders"](), leaders, {sort: {key: "points", direction: "desc"}, limit: LIMIT})}`, " is-fill")}
      </div>`;
  }

  function leagueView() {
    const league = book.league || {};
    return `<div class="rb-cols">
      ${section("Best seasons", table("league-players", TABLES["league-players"](), league.player_seasons || [], {sort: {key: "points", direction: "desc"}, limit: LIMIT, rowClass: isMine}), " is-fill")}
      <div class="rb-stack">
        ${section("Best teams", table("league-best", TABLES["league-best"](), league.best_teams || [], {sort: {key: "record", direction: "desc"}, rowClass: isMine}), " is-side")}
        ${section("Worst teams", table("league-worst", TABLES["league-worst"](), league.worst_teams || [], {sort: {key: "record", direction: "asc"}, rowClass: isMine}), " is-side")}
      </div>
    </div>`;
  }

  function resumeView() {
    const resume = book.resume || {};
    const totals = resume.totals || {};
    const head = `<header class="rb-franchise-head">${logo(resume.team?.abbrev)}<h3>${esc(resume.team?.name || "")}</h3>
      ${tiles([["Seasons", totals.seasons ?? 0], ["Record", `${totals.wins ?? 0}–${totals.losses ?? 0}`], ["Win %", pct(totals.win_pct)], ["Playoffs", totals.playoffs ?? 0], ["Finals", totals.finals ?? 0], ["Titles", totals.titles ?? 0]])}</header>`;
    const awards = resume.awards || [];
    return `${head}<div class="rb-cols">
      ${section("Seasons", table("resume-seasons", TABLES["resume-seasons"](), resume.seasons || [], {sort: {key: "season", direction: "desc"}}), " is-side is-scroll")}
      ${section("Awards", awards.length ? table("resume-awards", TABLES["resume-awards"](), awards, {sort: {key: "season", direction: "desc"}}) : `<p class="rb-none">None yet.</p>`, " is-fill is-scroll")}
    </div>`;
  }

  // HALL-OF-FAME: the classes (plaques by year, newest first), the retired greats' farewells, and who is waiting.
  // A plaque opens that player's farewell card.
  function hallView() {
    const hall = book.hall_of_fame || {};
    const rules = hall.rules || {};
    const bar = `<div class="rb-bar">${pills("hall", HALL_VIEWS, ui.hall)}</div>`;
    const plaques = (rows) => `<div class="rb-plaques">${rows.map((row) => globalThis.SendOff?.plaque(row) || "").join("")}</div>`;
    if (ui.hall === "farewells") {
      const bySummer = new Map();
      for (const row of hall.send_offs || []) { if (!bySummer.has(row.left)) bySummer.set(row.left, []); bySummer.get(row.left).push(row); }
      const body = [...bySummer].map(([season, rows]) => section(`Summer ${String(Number(String(season).slice(0, 4)) + 1)}`, plaques(rows))).join("");
      return `${bar}<div class="rb-hall is-scroll">${body || `<p class="rb-none">No great has retired yet.</p>`}</div>`;
    }
    if (ui.hall === "waiting") {
      const rows = hall.waiting || [];
      return `${bar}${rows.length ? section("", table("hall-waiting", TABLES["hall-waiting"](), rows, {sort: {key: "eligible", direction: "asc"}}), " is-fill is-scroll") : `<p class="rb-none">No one is waiting for a vote.</p>`}`;
    }
    const body = (hall.classes || []).map((row) => section(`Class of ${row.year}`, plaques(row.members))).join("");
    const none = `<p class="rb-none">No one has been inducted yet. A retired player can be voted in ${esc(rules.wait_seasons ?? 3)} seasons after his last.</p>`;
    return `${bar}<div class="rb-hall is-scroll">${body || none}</div>`;
  }

  // A plaque opens the farewell card of that career (the slideshow window, one slide per player of that group).
  function openFarewell(playerId) {
    const hall = book?.hall_of_fame || {};
    const all = [...(hall.classes || []).flatMap((row) => row.members), ...(hall.send_offs || [])];
    const row = all.find((item) => item.player_id === playerId);
    if (!row || !globalThis.SeasonSlideshow) return;
    const group = ui.hall === "farewells" ? (hall.send_offs || []).filter((item) => item.left === row.left)
      : (hall.classes || []).find((item) => item.members.some((member) => member.player_id === playerId))?.members || [row];
    const faces = book.faces || {};
    const slides = group.map((item) => ({key: "send_off", title: item.name, ...item, headshot_url: item.headshot_url || faces[item.player_id]}));
    const label = ui.hall === "farewells" ? (row.left || "") : `Class of ${row.inducted || ""}`;
    globalThis.SeasonSlideshow.present({kind: "farewell", season: label, slides}, {startAt: Math.max(0, group.indexOf(row))});
  }

  const VIEW_MARKUP = {champions: championsView, awards: awardsView, franchises: franchisesView, league: leagueView, hall: hallView, resume: resumeView};

  function markup() {
    const st = app();
    if (!st?.home?.save) return "";
    const key = keyOf(st);
    if (!book || bookKey !== key) return `<div class="rb is-waiting"><p class="rb-none">${asking ? "Opening the record book…" : ""}</p></div>`;
    if (!(book.seasons || []).length) return `<div class="rb is-empty"><p class="rb-none">No finished seasons yet. The record book fills in when the first Finals end.</p></div>`;
    if (!VIEW_MARKUP[ui.view]) ui.view = "champions";
    return `<div class="rb" data-rb-view="${esc(ui.view)}">
      <div class="rb-bar is-views">${pills("view", VIEWS, ui.view)}</div>
      <div class="rb-body">${VIEW_MARKUP[ui.view]()}</div>
    </div>`;
  }
  const paint = () => { if (typeof document !== "undefined") for (const panel of document.querySelectorAll(".season-record-panel")) panel.innerHTML = markup(); };

  // ---------- Asking the save: once the page is on screen, and again when the save, season or phase changes. Never
  // while a sim runs (a request during a sim slows it).
  const keyOf = (st) => `${st?.currentSave || ""}|${st?.home?.save?.season || ""}|${st?.home?.save?.phase || ""}`;
  function refresh() {
    const st = app();
    if (typeof document === "undefined" || !st?.home?.save || asking || st.simulationRunning || st.busy) return;
    const panel = document.querySelector(".season-record-panel");
    const page = panel?.closest(".pages-page");
    if (!panel || !page || page.hidden) return;
    const key = keyOf(st);
    if ((book && bookKey === key) || failedKey === key) return;
    asking = true;
    paint();
    Promise.resolve(call("action", "record_book", call("savePayload"))).then((result) => {
      if (!result || keyOf(app()) !== key) return;
      book = result;
      bookKey = key;
      globalThis.RecordBookFaces = result.faces || {};
      if (!ui.team) ui.team = String(result.user_team_id || "");
    }).catch(() => { failedKey = key; }).finally(() => { asking = false; paint(); });
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      const hit = (name) => event.target.closest?.(`.rb [${name}]`);
      const view = hit("data-rb-view");
      if (view) { ui.view = view.dataset.rbView; paint(); return; }
      const award = hit("data-rb-award");
      if (award) { ui.award = award.dataset.rbAward; paint(); return; }
      const hallPick = hit("data-rb-hall");
      if (hallPick) { ui.hall = hallPick.dataset.rbHall; paint(); return; }
      const plaque = event.target.closest?.(".rb [data-so-open]");
      if (plaque) { openFarewell(plaque.dataset.soOpen); return; }
      const leaders = hit("data-rb-leaders");
      if (leaders) { ui.leaders = leaders.dataset.rbLeaders; paint(); return; }
      const club = hit("data-rb-franchise");
      if (club) { ui.team = club.dataset.rbFranchise; ui.view = "franchises"; paint(); return; }
      const sort = hit("data-rb-sort");
      if (sort) { const [id, key] = sort.dataset.rbSort.split(":"); resort(id, key); paint(); return; }
      const player = hit("data-rb-player");
      if (player) call("dashboardPlayerCard", player.dataset.rbPlayer);
    });
    let frame = 0;
    const watch = new MutationObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(refresh); });
    const start = () => watch.observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"]});
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }

  if (typeof window !== "undefined") window.RecordBook = Object.freeze({markup, paint, refresh, resort, keyOf, ui, TABLES, set: (value, key = "") => { book = value; bookKey = key; }});
})();
