/* The record book (RECORD-BOOK, 2026-11-30). It was a League page until the pages went (user, 2026-12-08); it is back
   as a pop-up from "Record book" on the Storylines heading on Today (user, 2026-12-10: "Yes, as a pop-up").

   What the save remembers about its finished seasons, in six views: Champions (every title and Finals, with the titles
   each team has won), Awards (every winner of one award at a time, and who has won it most), Franchises (a team's
   seasons, titles, best and worst records and its leaders), League records (the best single seasons by players and
   teams), Hall of Fame (the classes, the farewells and who is waiting for a vote) and Your résumé (your seasons as
   general manager and your players' awards).

   Everything shown comes from the record_book action (record_book.py), asked for when the pop-up opens and again only
   when the save, season or phase changes. A new save has no finished seasons: the pop-up says so and shows nothing
   invented. Names wrap instead of ending in dots. */
(() => {
  "use strict";
  const VIEWS = [["champions", "Champions"], ["awards", "Awards"], ["franchises", "Franchises"], ["league", "League records"], ["hall", "Hall of Fame"], ["resume", "Your résumé"]];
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
  const logo = (abbrev) => { const src = abbrev ? call("teamLogoSrc", abbrev) : ""; return src ? `<img class="rb-logo" src="${esc(src)}" alt="" loading="lazy" decoding="async">` : ""; };
  const team = (ref) => (ref?.abbrev ? `<span class="rb-team"${call("teamPageAttr", ref.abbrev) || ""}>${logo(ref.abbrev)}<span>${esc(ref.abbrev)}</span></span>` : "—");
  const pct = (value) => (Number.isFinite(Number(value)) ? Number(value).toFixed(3).replace(/^0/, "") : "—");
  const record = (row) => (row ? `${row.wins}–${row.losses}` : "—");
  const number = (value) => (value === null || value === undefined || value === "" ? "—" : esc(value));
  // A per-game average always shows one decimal (10.0, not 10).
  const average = (value) => (value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? "—" : Number(value).toFixed(1));
  const mine = () => String(book?.user_team_id || "");

  // A person: their picture standing on the row's line (the team logo when the save has none), then the name. Players
  // open their page.
  function person(id, name, teamRef, kind = "player") {
    const src = book?.faces?.[id];
    const face = src ? `<span class="rb-face"><img src="${esc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`
      : `<span class="rb-face is-logo">${logo(teamRef?.abbrev)}</span>`;
    const inner = `${face}<span class="rb-name">${esc(name || "—")}</span>`;
    return kind === "player" && id ? `<button type="button" class="rb-person" data-rb-player="${esc(id)}">${inner}</button>` : `<span class="rb-person">${inner}</span>`;
  }

  // ---------- One sortable table. columns: {key, label, type ("text"|"number"), value(row), cell(row), name, wrap, width}.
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
    const kind = (item) => [item.name ? "is-name" : "", item.wrap ? "is-wrap" : ""].filter(Boolean).join(" ");
    const head = columns.map((item) => {
      const active = item.key === column.key;
      const arrow = active ? (chosen.direction === "desc" ? "▼" : "▲") : "";
      return `<th scope="col" class="${kind(item)}" aria-sort="${active ? (chosen.direction === "desc" ? "descending" : "ascending") : "none"}"><button type="button" data-rb-sort="${esc(id)}:${esc(item.key)}">${esc(item.label)}<i aria-hidden="true">${arrow}</i></button></th>`;
    }).join("");
    const body = shown.map((row) => `<tr class="${rowClass(row)}">${columns.map((item) => `<td class="${kind(item)}">${item.cell(row)}</td>`).join("")}</tr>`).join("");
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
  const teamCol = (key = "team", label = "Team", pick = (row) => row.team) => ({key, label, type: "text", value: (row) => pick(row)?.abbrev || "", cell: (row) => team(pick(row)), width: 78});
  const resultCol = {key: "result", label: "Result", wrap: true, value: (row) => row.rank, cell: (row) => esc(row.result)};
  const recordCol = {key: "record", label: "Record", value: (row) => row.win_pct, cell: (row) => record(row), width: 70};
  const seedCol = {key: "seed", label: "Seed", first: "asc", value: (row) => row.seed, cell: (row) => number(row.seed), width: 50};
  const stat = (key, label, width = 58) => ({key, label, value: (row) => row[key], cell: (row) => number(row[key]), width});
  const perGame = (key, label, width = 50) => ({key, label, value: (row) => row[key], cell: (row) => average(row[key]), width});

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
      // The team that beat its preseason forecast by the most (season_expectations.py).
      {key: "surprise", label: "Surprise", type: "text", value: (row) => row.surprise?.diff, cell: (row) => (row.surprise ? `<span class="rb-surprise" title="${esc(`${row.surprise.wins} wins against a preseason forecast of ${row.surprise.forecast}`)}">${team(row.surprise.team)}<b>+${esc(row.surprise.diff)}</b></span>` : "—"), width: 112},
    ],
    awards: () => {
      const type = awardType();
      const columns = [seasonCol];
      // The team the award named (All-NBA First, Second, Third), headed by the award so it is not taken for the club.
      if (type?.team_award) columns.push({key: "rank", label: type.short || type.label, value: (row) => ({First: 1, Second: 2, Third: 3})[row.team_rank] ?? 9, first: "asc", cell: (row) => number(row.team_rank), width: 104});
      columns.push({key: "name", label: type?.kind === "coach" ? "Coach" : "Player", type: "text", name: true, value: (row) => row.name, cell: (row) => person(row.id, row.name, row.team, row.kind)});
      columns.push(teamCol());
      if (type?.kind !== "coach") {
        columns.push({key: "pts", label: "PTS", value: (row) => row.line?.pts, cell: (row) => average(row.line?.pts), width: 52});
        columns.push({key: "reb", label: "REB", value: (row) => row.line?.reb, cell: (row) => average(row.line?.reb), width: 52});
        columns.push({key: "ast", label: "AST", value: (row) => row.line?.ast, cell: (row) => average(row.line?.ast), width: 52});
      }
      return columns;
    },
    // In-season honors: one row a week or month, East and West, newest first.
    "period-awards": () => [
      seasonCol,
      {key: "when", label: awardType()?.code === "POTW" ? "Week of" : "Month", type: "text", first: "desc", value: (row) => row.start, cell: (row) => esc(row.when), width: 118},
      {key: "conference", label: "Conf", type: "text", value: (row) => row.conference, cell: (row) => esc(row.conference), width: 54},
      {key: "name", label: "Player", type: "text", name: true, value: (row) => row.name, cell: (row) => person(row.id, row.name, row.team, row.kind)},
      teamCol(),
      {key: "pts", label: "PTS", value: (row) => row.line?.pts, cell: (row) => average(row.line?.pts), width: 52},
      {key: "reb", label: "REB", value: (row) => row.line?.reb, cell: (row) => average(row.line?.reb), width: 52},
      {key: "ast", label: "AST", value: (row) => row.line?.ast, cell: (row) => average(row.line?.ast), width: 52},
    ],
    "award-most": () => [
      {key: "name", label: awardType()?.kind === "coach" ? "Coach" : "Player", type: "text", name: true, value: (row) => row.name, cell: (row) => person(row.id, row.name, row.team, row.kind)},
      {key: "count", label: "Won", value: (row) => row.count, cell: (row) => number(row.count), width: 50},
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
      {...teamCol(), width: 70}, {...seasonCol, width: 70}, stat("games", "G", 40),
      perGame("points", "PTS", 46), perGame("rebounds", "REB", 46), perGame("assists", "AST", 46), perGame("steals", "STL", 44), perGame("blocks", "BLK", 44), perGame("fg3m", "3PM", 46),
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
      {key: "award", label: "Award", type: "text", wrap: true, value: (row) => row.label, cell: (row) => esc(row.when ? `${row.label}, ${row.when}` : row.label), width: 210},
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
  // A small pill group (the house's: role="group" with aria-pressed buttons).
  const pills = (name, options, chosen, label) => `<div class="rb-pill" role="group" aria-label="${esc(label)}">${options.map(([id, text]) => `<button type="button" data-rb-${name}="${esc(id)}" aria-pressed="${id === chosen}">${esc(text)}</button>`).join("")}</div>`;
  const facts = (items) => `<dl class="rb-facts">${items.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
  const section = (title, inner, extra = "") => `<section class="rb-section${extra}">${title ? `<h3>${title}</h3>` : ""}${inner}</section>`;

  function championsView() {
    const titles = book.titles || [];
    const banners = titles.length ? `<div class="rb-banners">${titles.map((row) => `<button type="button" class="rb-banner${row.team.id === mine() ? " is-mine" : ""}" data-rb-franchise="${esc(row.team.id)}" title="${esc(`${row.team.name}: ${row.seasons.join(", ")}`)}">${logo(row.team.abbrev)}<b>${row.titles}</b></button>`).join("")}</div>` : "";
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
    // Ten awards are too many for one row of buttons: the award is a drop-down that names the table.
    const pick = `<select class="rb-award-pick" data-rb-award-pick aria-label="Award">${types.map((item) => `<option value="${esc(item.code)}"${item.code === type?.code ? " selected" : ""}>${esc(item.label)}</option>`).join("")}</select>`;
    return `<div class="rb-cols">
        ${section(pick, `<div class="rb-scroll is-scroll">${type?.period
          ? table("period-awards", TABLES["period-awards"](), rows, {sort: {key: "when", direction: "desc"}, rowClass: isMine})
          : table("awards", TABLES.awards(), rows, {sort: {key: "season", direction: "desc"}, rowClass: isMine})}</div>`, " is-fill")}
        ${section("Most won", table("award-most", TABLES["award-most"](), [...counts.values()], {sort: {key: "count", direction: "desc"}, limit: LIMIT}), " is-side")}
      </div>`;
  }

  function franchisesView() {
    const chosen = franchise();
    if (!chosen) return "";
    const strip = `<div class="rb-teams" role="group" aria-label="Franchise">${(book.franchises || []).map((row) => `<button type="button" class="${row.team.id === mine() ? "is-mine" : ""}" data-rb-franchise="${esc(row.team.id)}" aria-pressed="${row === chosen}" title="${esc(row.team.name)}">${logo(row.team.abbrev)}${row.titles ? `<i>${row.titles}</i>` : ""}</button>`).join("")}</div>`;
    const best = chosen.best ? `${record(chosen.best)}<small>${esc(chosen.best.season)}</small>` : "—";
    const worst = chosen.worst ? `${record(chosen.worst)}<small>${esc(chosen.worst.season)}</small>` : "—";
    const head = `<header class="rb-head"><span class="rb-head-logo"${call("teamPageAttr", chosen.team.abbrev) || ""}>${logo(chosen.team.abbrev)}</span><h3>${esc(chosen.team.name)}</h3>
      ${facts([["Titles", chosen.titles], ["Finals", chosen.finals], ["Playoffs", chosen.playoffs], ["Seasons", chosen.seasons.length], ["Best", best], ["Worst", worst]])}</header>`;
    const leaders = ui.leaders === "career" ? chosen.career_leaders : chosen.season_leaders;
    return `${strip}${head}
      <div class="rb-cols">
        ${section("Seasons", `<div class="rb-scroll is-scroll">${table("franchise-seasons", TABLES["franchise-seasons"](), chosen.seasons, {sort: {key: "season", direction: "desc"}})}</div>`, " is-side")}
        ${section(`<span>Leaders</span>${pills("leaders", [["career", "Career"], ["season", "Single season"]], ui.leaders, "Leaders")}`, `<div class="rb-scroll is-scroll">${table("franchise-leaders", TABLES["franchise-leaders"](), leaders, {sort: {key: "points", direction: "desc"}, limit: LIMIT})}</div>`, " is-fill")}
      </div>`;
  }

  function leagueView() {
    const league = book.league || {};
    return `<div class="rb-cols">
      ${section("Best seasons", `<div class="rb-scroll is-scroll">${table("league-players", TABLES["league-players"](), league.player_seasons || [], {sort: {key: "points", direction: "desc"}, limit: LIMIT, rowClass: isMine})}</div>`, " is-fill")}
      <div class="rb-stack">
        ${section("Best teams", table("league-best", TABLES["league-best"](), league.best_teams || [], {sort: {key: "record", direction: "desc"}, rowClass: isMine}), " is-side")}
        ${section("Worst teams", table("league-worst", TABLES["league-worst"](), league.worst_teams || [], {sort: {key: "record", direction: "asc"}, rowClass: isMine}), " is-side")}
      </div>
    </div>`;
  }

  function resumeView() {
    const resume = book.resume || {};
    const totals = resume.totals || {};
    const head = `<header class="rb-head">${logo(resume.team?.abbrev)}<h3>${esc(resume.team?.name || "")}</h3>
      ${facts([["Seasons", totals.seasons ?? 0], ["Record", `${totals.wins ?? 0}–${totals.losses ?? 0}`], ["Win %", pct(totals.win_pct)], ["Playoffs", totals.playoffs ?? 0], ["Finals", totals.finals ?? 0], ["Titles", totals.titles ?? 0]])}</header>`;
    const awards = resume.awards || [];
    return `${head}<div class="rb-cols">
      ${section("Seasons", `<div class="rb-scroll is-scroll">${table("resume-seasons", TABLES["resume-seasons"](), resume.seasons || [], {sort: {key: "season", direction: "desc"}})}</div>`, " is-side")}
      ${section("Awards", awards.length ? `<div class="rb-scroll is-scroll">${table("resume-awards", TABLES["resume-awards"](), awards, {sort: {key: "season", direction: "desc"}})}</div>` : `<p class="rb-none">None yet.</p>`, " is-fill")}
    </div>`;
  }

  // HALL-OF-FAME: the classes (plaques by year, newest first), the retired greats' farewells, and who is waiting.
  // A plaque opens that player's farewell card.
  function hallView() {
    const hall = book.hall_of_fame || {};
    const rules = hall.rules || {};
    const bar = `<div class="rb-bar">${pills("hall", HALL_VIEWS, ui.hall, "Hall of Fame")}</div>`;
    const plaques = (rows) => `<div class="rb-plaques">${rows.map((row) => globalThis.SendOff?.plaque(row) || "").join("")}</div>`;
    if (ui.hall === "farewells") {
      const bySummer = new Map();
      for (const row of hall.send_offs || []) { if (!bySummer.has(row.left)) bySummer.set(row.left, []); bySummer.get(row.left).push(row); }
      const body = [...bySummer].map(([season, rows]) => section(`Summer ${esc(String(Number(String(season).slice(0, 4)) + 1))}`, plaques(rows))).join("");
      return `${bar}<div class="rb-hall is-scroll">${body || `<p class="rb-none">No great has retired yet.</p>`}</div>`;
    }
    if (ui.hall === "waiting") {
      const rows = hall.waiting || [];
      return `${bar}${rows.length ? section("", `<div class="rb-scroll is-scroll">${table("hall-waiting", TABLES["hall-waiting"](), rows, {sort: {key: "eligible", direction: "asc"}})}</div>`, " is-fill") : `<p class="rb-none">No one is waiting for a vote.</p>`}`;
    }
    const body = (hall.classes || []).map((row) => section(`Class of ${esc(row.year)}`, plaques(row.members))).join("");
    const none = `<p class="rb-none">No one has been inducted yet. A retired player can be voted in ${esc(rules.wait_seasons ?? 3)} seasons after his last.</p>`;
    return `${bar}<div class="rb-hall is-scroll">${body || none}</div>`;
  }

  // A plaque opens the farewell card of that career (the slideshow window, one slide per player of that group). The
  // slides sit under pop-ups, so the record book closes while they show and opens again, as it was, when they close.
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
    const st = app();
    if (st) { st.modal = null; call("renderModal"); }
    if (!globalThis.SeasonSlideshow.present({kind: "farewell", season: label, slides}, {startAt: Math.max(0, group.indexOf(row))})) { open(); return; }
    const back = new MutationObserver(() => {
      if (document.body.classList.contains("season-slideshow-open")) return;
      back.disconnect();
      if (!app()?.modal) open();
    });
    back.observe(document.body, {attributes: true, attributeFilter: ["class"]});
  }

  const VIEW_MARKUP = {champions: championsView, awards: awardsView, franchises: franchisesView, league: leagueView, hall: hallView, resume: resumeView};

  function markup() {
    const st = app();
    if (!st?.home?.save) return "";
    const key = keyOf(st);
    if (failedKey === key && !(book && bookKey === key)) return `<div class="rb rb-book is-empty"><p class="rb-none" role="alert">This could not be loaded. <button type="button" class="ui-command" data-rb-retry>Try again</button></p></div>`;
    if (!book || bookKey !== key) return `<div class="rb rb-book is-waiting"><p class="rb-none">Opening the record book…</p></div>`;
    // Weekly and monthly honors are in the book before the first season is finished.
    if (!(book.seasons || []).length && !(book.awards || []).length) return `<div class="rb rb-book is-empty"><p class="rb-none">No finished seasons yet. The record book fills in when the first Finals end.</p></div>`;
    if (!VIEW_MARKUP[ui.view]) ui.view = "champions";
    return `<div class="rb rb-book" data-rb-view="${esc(ui.view)}">
      <div class="rb-bar is-views">${pills("view", VIEWS, ui.view, "Record book")}</div>
      <div class="rb-body">${VIEW_MARKUP[ui.view]()}</div>
    </div>`;
  }
  // Redraws the open pop-up. A sort or a new answer keeps where each list was scrolled; a new view starts at the top.
  function paint({keepScroll = true} = {}) {
    const st = app();
    if (!st?.modal?.recordBook) return;
    st.modal.body = markup();
    if (typeof document === "undefined") return;
    const shown = document.querySelector("#modalRoot .rb-book");
    if (!shown) return;
    const scrolls = keepScroll ? [...shown.querySelectorAll(".is-scroll")].map((el) => el.scrollTop) : [];
    shown.outerHTML = st.modal.body;
    const fresh = document.querySelectorAll("#modalRoot .rb-book .is-scroll");
    scrolls.forEach((top, index) => { if (fresh[index]) fresh[index].scrollTop = top; });
  }

  // ---------- Asking the save: when the pop-up opens, and again only when the save, season or phase changes. Never
  // while a sim runs (a request during a sim slows it).
  const keyOf = (st) => `${st?.currentSave || ""}|${st?.home?.save?.season || ""}|${st?.home?.save?.phase || ""}`;
  // PASS16-FIXES: a first failure is asked again after two seconds; a second one says so, with a button (it used to
  // leave the block empty until the date changed).
  let retrying = "", missed = "";
  function missedOnce(key) {
    if (missed === key) { failedKey = key; return; }
    missed = retrying = key;
    const again = () => { if (app()?.simulationRunning) { setTimeout(again, 2000); return; } retrying = ""; ask(); };
    setTimeout(again, 2000);
  }
  function ask() {
    const st = app();
    if (!st?.home?.save || asking || retrying === keyOf(st) || st.simulationRunning) return;
    const key = keyOf(st);
    if (book && bookKey === key) return;
    asking = true;
    failedKey = "";
    Promise.resolve(call("action", "record_book", call("savePayload"))).then((result) => {
      if (!result || keyOf(app()) !== key) return;
      book = result;
      bookKey = key;
      missed = "";
      globalThis.RecordBookFaces = result.faces || {};
      if (!ui.team) ui.team = String(result.user_team_id || "");
    }).catch(() => missedOnce(key)).finally(() => { asking = false; paint({keepScroll: false}); });
  }

  function open() {
    const st = app();
    if (!st?.home?.save) return;
    st.modal = {kind: "teamWants", title: "Record book", subtitle: "", body: markup(), recordBook: true, flyFrom: '.pages-tool[data-pages-tool="recordbook"]'};
    call("renderModal");
    if (typeof document !== "undefined") call("standingsFlight", document.querySelector("#modalRoot .modal-shell"), false, st.modal.flyFrom);
    ask();
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      if (event.target.closest?.("[data-rb-open]")) { open(); return; }
      if (event.target.closest?.("[data-rb-retry]")) { failedKey = missed = ""; ask(); paint(); return; }
      const hit = (name) => event.target.closest?.(`.rb-book [${name}]`);
      const view = hit("data-rb-view");
      if (view) { ui.view = view.dataset.rbView; paint({keepScroll: false}); return; }
      const hallPick = hit("data-rb-hall");
      if (hallPick) { ui.hall = hallPick.dataset.rbHall; paint({keepScroll: false}); return; }
      const plaque = event.target.closest?.(".rb-book [data-so-open]");
      if (plaque) { openFarewell(plaque.dataset.soOpen); return; }
      const leaders = hit("data-rb-leaders");
      if (leaders) { ui.leaders = leaders.dataset.rbLeaders; paint(); return; }
      const club = hit("data-rb-franchise");
      if (club) { ui.team = club.dataset.rbFranchise; ui.view = "franchises"; paint({keepScroll: false}); return; }
      const sort = hit("data-rb-sort");
      if (sort) { const [id, key] = sort.dataset.rbSort.split(":"); resort(id, key); paint(); return; }
      const player = hit("data-rb-player");
      if (player) call("dashboardPlayerCard", player.dataset.rbPlayer);
    });
    document.addEventListener("change", (event) => {
      const pick = event.target.closest?.(".rb-book [data-rb-award-pick]");
      if (pick) { ui.award = pick.value; paint({keepScroll: false}); }
    });
  }

  if (typeof window !== "undefined") window.RecordBook = Object.freeze({markup, paint, open, ask, resort, keyOf, ui, TABLES, set: (value, key = "") => { book = value; bookKey = key; }});
})();
