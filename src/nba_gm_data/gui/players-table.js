/* players-table.js: Home > Players is one table with views to switch between (user, 2026-12-05). The rows and the
   leading columns (player, age, position, overall, roles, height) are the same in every view; switching changes only
   the columns to their right, in place: nothing is redrawn and the rows keep their order. The table is the minutes
   table (app-season-cards.js seasonMinutesCard); this file adds the other views' cells to it. Every row carries every
   view's cells, and players-table.css shows the ones for the panel's data-players-view. */
(() => {
  "use strict";

  const VIEWS = [["minutes", "Minutes"], ["roster", "Roster"], ["stats", "Stats"], ["contracts", "Contracts"], ["twoway", "Two-way"]];
  const phase = () => String(state.home?.save?.phase || "");
  const gamesOn = () => globalThis.GameProgress?.PHASES?.[phase()]?.games !== false;
  const ownTeam = () => teamLabel(state.data.dashboard?.team || state.dashboardTeam || userTeam()) === userTeam();
  // Two-way places and in-season releases. Before opening night those are a step of their own (the roster screen).
  const movesPhase = () => phase() === "regular_season" && ownTeam();
  const movesOpen = () => movesPhase() && Boolean(state.data.cutdown);

  const views = () => VIEWS.filter(([id]) => id === "minutes" ? gamesOn() : id === "twoway" ? movesPhase() : true).map(([id, label]) => ({id, label}));
  function current() {
    const open = views();
    return open.some((view) => view.id === state.playersView) ? state.playersView : open[0].id;
  }
  // The roster and contract fields are the ones the Roster and Contracts tables already define (assets-desktop.js).
  // The shared leading columns are left out of them.
  const SHARED = new Set(["name", "age", "position", "overall", "primary_off_role", "primary_def_role"]);
  function fieldViews(rows) {
    const seasons = contractSeasons(rows).slice(0, 4);
    const groups = assetsRosterGroups(seasons);
    const fields = (id) => groups.find((group) => group.id === id).fields.filter((field) => !SHARED.has(field.key));
    return {
      seasons,
      roster: fields("roster").map((field) => ({...field, sort: field.key === "trade_value" ? "value" : `r_${field.key}`})),
      stats: fields("stats").map((field) => ({...field, sort: `st_${field.key}`})),
      contracts: [...contractFacts(seasons), ...fields("contracts").map((field, index) => ({...field, sort: `pay${index}`, className: "is-year"}))],
    };
  }

  // What the salaries add up to, left of the years: seasons left, money left, share of the cap, free agency.
  function contractFacts(seasons) {
    const paid = (row) => Object.entries(row.salary_by_year || {}).filter(([season, value]) => season >= seasons[0] && Number(value) > 0).sort();
    // Option years are someone's choice still: they are named beside the signed years, not counted in them (user,
    // 2026-12-06).
    const signed = (row) => paid(row).filter(([season]) => !contractOptionFor(row, season));
    const options = (row) => paid(row).map(([season, value]) => ({...contractOptionFor(row, season), salary: Number(value)})).filter((option) => option.kind);
    const who = (row) => options(row).every((option) => option.who === "player") ? "player" : "team";
    const optionTip = (row) => options(row).map((option) => contractOptionMeaning(option, option.salary)).join("\n");
    const total = (row) => signed(row).reduce((sum, [, value]) => sum + Number(value), 0);
    const cap = () => Number(state.data.dashboard?.cap_by_year?.[seasons[0]]?.salary_cap_millions || 0);
    const share = (row) => cap() ? Number(row.salary_by_year?.[seasons[0]] || 0) / cap() * 100 : 0;
    // The summer after his last paid season.
    const free = (row) => { const last = paid(row).at(-1)?.[0]; return last ? Number(last.slice(0, 4)) + 1 : ""; };
    const freeSigned = (row) => { const last = signed(row).at(-1)?.[0] || seasons[0]; return Number(last.slice(0, 4)) + 1; };
    const optionMark = (row, text, tag = "span") => options(row).length ? `<${tag} class="contract-option-words is-${who(row)}-option" title="${escapeAttr(optionTip(row))}">${escapeHtml(text)}</${tag}>` : "";
    const field = (sort, label, title, value, text) => ({sort, label, title, value, cell: (row) => paid(row).length ? text(row) : "—"});
    return [
      field("c_left", "Years", "Signed seasons left, this one included; +N: option years after them (blue: the team's choice, pink: the player's)",
        (row) => paid(row).length, (row) => `${signed(row).length}${optionMark(row, ` +${options(row).length}`)}`),
      field("c_total", "Total", "Salary left on his signed seasons, this one included (option years not counted)", total, (row) => escapeHtml(money(total(row)))),
      field("c_cap", "Cap %", "This season's salary as a share of the salary cap", share, (row) => share(row) ? `${share(row).toFixed(1)}%` : "—"),
      field("c_fa", "Free agent", "The summer his contract runs out; with option years, the earliest and latest summer", free,
        (row) => options(row).length ? `<span class="contract-span is-stacked">${freeSigned(row)}${optionMark(row, `or ${free(row)}`, "small")}</span>` : String(free(row))),
    ];
  }

  const MOVE_COLUMNS = [["pay0", "Contract", "This season's salary × signed seasons left, then any option years (blue: the team's choice, pink: the player's); point at it for every season"], ["guaranteed", "Guaranteed", "This season's guarantee: what you owe if you release him"], ["cost", "Cost to release", "Waiving: salary that stays on your books. Buying out: the payout."]];

  function headMarkup(rows) {
    const set = fieldViews(rows);
    const head = (view, key, label, title = "") => houseHeader("minutes", key, label, {attributes: `data-view="${view}"`, title});
    return ["roster", "stats", "contracts"].map((view) => set[view].map((field) => head(view, field.sort, field.label, field.title)).join("")).join("")
      + MOVE_COLUMNS.map(([key, label, title]) => `<span role="columnheader" class="house-th${houseSort("minutes").key === (key === "pay0" ? "move_pay" : key) ? " is-sorted" : ""}" data-view="twoway" data-house-header="${key === "pay0" ? "move_pay" : key}"><button type="button" class="house-sort" data-house-sort="${key === "pay0" ? "move_pay" : key}" title="${escapeAttr(title)}">${label}<i class="house-sort-arrow" aria-hidden="true"></i></button></span>`).join("")
      + `<span role="columnheader" class="house-th players-choice-head" data-view="twoway">Keep or release</span>`;
  }

  const cell = (view, markup, className = "") => `<span class="players-cell${className ? ` ${className}` : ""}" data-view="${view}">${markup}</span>`;
  const sortable = (value) => value === undefined || value === null ? "" : escapeAttr(value);

  function moveContext() {
    const room = movesOpen() ? state.data.cutdown : null;
    return {room, choices: room ? cutdownChoicesFor(room) : {}, players: new Map((room?.players || []).map((row) => [String(row.player_id), row]))};
  }

  function moveCells(row, context) {
    const move = context.players.get(String(row.id));
    if (!move) return ["", "", "", ""];
    const choice = context.choices[String(row.id)] || "keep";
    return [cutdownContractText(move), cutdownGuaranteeText(move), cutdownReleaseText(move, choice), cutdownDecisionCell(move, context.choices)];
  }

  // One player's cells for every view but minutes, and the values those columns sort by.
  function builder(rows) {
    const set = fieldViews(rows);
    const context = moveContext();
    return (row) => {
      let sort = "";
      let cells = "";
      for (const view of ["roster", "stats", "contracts"]) {
        for (const field of set[view]) {
          sort += ` data-sort-${field.sort}="${sortable(field.value(row))}"`;
          const value = field.cell ? field.cell(row) : escapeHtml(field.value(row) ?? "—");
          cells += cell(view, value, field.className);
        }
      }
      const move = context.players.get(String(row.id));
      const choice = context.choices[String(row.id)] || "keep";
      const quote = move && (choice === "buyout" ? move.buyout : move.waiver);
      sort += ` data-sort-move_pay="${sortable(set.seasons.length ? Number(row.salary_by_year?.[set.seasons[0]] || 0) : "")}" data-sort-guaranteed="${sortable(move?.guarantee?.kind)}" data-sort-cost="${sortable(quote ? Number(choice === "buyout" ? quote.payout_millions : quote.remaining_cost_millions) : "")}"`;
      moveCells(row, context).forEach((markup, index) => { cells += cell("twoway", markup, ["is-contract", "is-guarantee", "is-cost", "is-choice"][index]); });
      return {sort, cells, releasing: choice !== "keep"};
    };
  }

  // Two-way places: their players and, for an open place, the free agents who can sign. Listed under the standard
  // players, in the Two-way view only.
  function extraRows() {
    const room = movesOpen() ? state.data.cutdown : null;
    if (!room) return "";
    const view = room.roster || {};
    const filled = view.two_ways || [];
    const limit = Number(view.two_way_limit || 3);
    const open = Math.max(0, limit - filled.length);
    const roles = cutdownRoleText();
    const editable = !state.hydrating;
    const buttons = (list) => editable ? `<div class="cutdown-choice" role="group">${list.join("")}</div>` : "";
    const line = (row, contract, guarantee, cost, choice) => `<div class="players-extra-row cutdown-tw-row" data-view="twoway">
      <button type="button" data-dashboard-player-card="${escapeAttr(row.player_id)}">${playerHeadshotMarkup(row, "roster-player-headshot") || playerHeadshotMarkup({is_prospect: true}, "roster-player-headshot")}<span class="season-minute-identity"><span class="season-minute-name-line"><span class="season-minute-player-name">${escapeHtml(row.name || "")}</span></span></span></button>
      <span class="season-minute-age">${Number.isFinite(Number(row.age)) ? Math.floor(Number(row.age)) : "—"}</span>
      <span class="season-minute-position">${escapeHtml(compactPos(row.position) || "—")}</span>
      <span class="season-minute-ovr-cell">${Number.isFinite(Number(row.overall)) ? overallTodayMarkup({healthy: Number(row.overall), drop: 0, out: false, today: Number(row.overall)}, "season-minute-ovr") : "—"}</span>
      <span class="season-minute-role-cell">${roles(row)}</span>
      <span class="season-minute-height">${escapeHtml(row.height || "")}</span>
      <span class="players-cell">${contract}</span><span class="players-cell">${guarantee}</span><span class="players-cell">${cost}</span><span class="players-cell is-choice">${choice}</span>
    </div>`;
    const taken = filled.map((row) => {
      const convert = row.convert || {};
      const pay = (row.seasons || [])[0];
      return line(row, pay ? `${money(pay.salary_millions)} × ${(row.seasons || []).length}` : "—",
        `<span title="${escapeAttr(`Active for ${row.active_games} of the ${row.active_limit} NBA games a two-way allows this season`)}">Two-way</span>`, money(0),
        buttons([`<button type="button" data-two-way-convert="${escapeAttr(row.player_id)}" ${convert.ok ? "" : "disabled"} title="${escapeAttr(convert.ok ? `Convert to a standard minimum contract (${money(convert.salary_millions)} this season): he can play every game and in the playoffs.` : (convert.reason || ""))}">Make standard</button>`, `<button type="button" data-two-way-release="${escapeAttr(row.player_id)}">Release</button>`]));
    });
    const candidates = (open ? room.two_way_candidates || [] : []).map((row) => line(row, `${money(row.pay_millions)} × 1`, "Free agent", "—",
      buttons([`<button type="button" class="is-sign" data-two-way-sign="${escapeAttr(row.player_id)}" title="Sign ${escapeAttr(row.name || "him")} to a one-season two-way contract: outside the cap and your 15 spots, up to 50 NBA games">Sign two-way</button>`])));
    const title = `Two-way players sit outside your 15 standard spots and the salary cap, and can each be active for up to 50 NBA games a season.`;
    return `<div class="players-section" data-view="twoway" title="${escapeAttr(title)}">Two-way places · ${filled.length} / ${limit}${open ? ` · ${open} open` : ""}</div>${taken.join("")}${candidates.join("")}`;
  }

  // The strip under the table. It keeps its height in every view, so the rows never move when the view changes.
  function footMarkup() {
    const room = movesOpen() ? state.data.cutdown : null;
    return `<div class="players-foot"><div class="asset-contract-key" data-view="contracts" aria-label="Contract colours"><span><i class="is-new"></i>New contract starts</span><span><i class="is-extension"></i>Extension eligible: click to negotiate</span><span><i class="is-expiring"></i>Expires after this season</span><span><i class="is-team-option"></i>Team option: the team decides</span><span><i class="is-player-option"></i>Player option: he decides</span></div>${room ? `<div class="players-moves-foot" data-view="twoway">${cutdownFootMarkup(room)}</div>` : ""}</div>`;
  }

  const panels = () => Array.from(document.querySelectorAll(".season-minutes-panel"));

  // The two-way places and release costs are asked for when the table is on screen (a refresh drops them, and a new
  // day makes them stale), then the dashboard is drawn again with them.
  let reading = null;
  function load() {
    const stale = () => !state.data.cutdown || (state.data.cutdown.date && state.data.cutdown.date !== state.home?.save?.current_date);
    if (reading || !state.currentSave || state.hydrating || state.tutorial || !movesPhase() || !stale()) return reading;
    const save = state.currentSave;
    const asked = {date: state.home?.save?.current_date, changes: globalThis.Smooth?.changes, room: state.data.cutdown};
    reading = Promise.resolve(action("roster_cutdown", savePayload())).then((room) => {
      // Kept when it is still today's room for this save, though Home's data was reloaded meanwhile (the end of a sim
      // reloads it as this answer comes in): dropping it had the depth chart ask for the same room again, 2.5 s of the
      // game's time after every sim (pass 2, 2026-12-13).
      if (!room || state.currentSave !== save || (room.date && room.date !== state.home?.save?.current_date)) return;
      // Not kept over a same-day change to the save made meanwhile (a release or signing: this answer may be from
      // before it), nor over a fresher room another request put in (review of pass 2, 2026-12-14).
      if (asked.date === state.home?.save?.current_date && globalThis.Smooth?.changes !== asked.changes) return;
      if (state.data.cutdown && state.data.cutdown !== asked.room) return;
      state.data.cutdown = room;
      if (state.view === "dashboard") redraw();
    }).catch((error) => showToast(error.message || String(error), true)).finally(() => { reading = null; });
    return reading;
  }

  // With the answer in: all of Home is drawn again only when this table is on screen. On the page layout it is not, and
  // the depth chart (its two-way places) is the one thing on screen that shows the answer, so only it is redrawn. Home
  // drawn again after each sim day held the page still for a second (pass 1, 2026-12-13). A depth chart in use (a
  // minutes slider held or focused) is redrawn once it is let go, and keeps its place in the list.
  function redraw() {
    if (panels().some((panel) => panel.offsetParent)) { renderDashboard(); return; }
    const depth = document.querySelector(".season-depth-panel");
    if (!depth || typeof globalThis.HomeDepth?.refresh !== "function") return;
    if (depth.contains(document.activeElement) && document.activeElement?.matches?.("input, select, textarea")) {
      depth.addEventListener("focusout", () => setTimeout(redraw, 0), {once: true});
      return;
    }
    // Hidden behind a player's page: redrawn when it shows again. A hidden list reads (and takes) no scroll position,
    // so Back would land the chart at the top (pass 1 review; the user asked for the place kept, Dec 11).
    if (!depth.offsetParent && typeof ResizeObserver === "function") { whenShown(depth); return; }
    const lists = [...depth.querySelectorAll(".depth-body")].map((list) => list.scrollTop);
    globalThis.HomeDepth.refresh();
    depth.querySelectorAll(".depth-body").forEach((list, index) => { if (lists[index]) list.scrollTop = lists[index]; });
  }

  let waitingToShow = null, waitingFor = null;
  function whenShown(element) {
    if (waitingToShow && waitingFor === element && element.isConnected) return;
    waitingToShow?.disconnect();   // the chart was drawn anew since: watch the one on the page now
    waitingFor = element;
    // Shown again (it takes up room, wherever it is scrolled to). The redraw waits until Back has put the lists' scroll
    // back (card-pages restores it two frames after showing Home), so it reads and keeps the place (review, round 2).
    waitingToShow = new ResizeObserver((entries) => {
      if (!entries.some((entry) => entry.contentRect.width > 0 && entry.contentRect.height > 0)) return;
      waitingToShow.disconnect();
      waitingToShow = null;
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(redraw, 0)));
    });
    waitingToShow.observe(element);
  }

  function choose(view) {
    state.playersView = view;
    const shown = current();
    for (const panel of panels()) panel.dataset.playersView = shown;
    document.querySelectorAll("[data-players-view-go]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.playersViewGo === shown)));
  }

  // A Keep / Waive / Buy out choice: only that table's two-way cells and its bar are redrawn.
  function refreshMoves(panel, focusSelector, slide) {
    const context = moveContext();
    panel.querySelectorAll(".season-minute-row").forEach((row) => {
      const player = {id: row.dataset.minuteRow};
      const cells = row.querySelectorAll(':scope > .players-cell[data-view="twoway"]');
      moveCells(player, context).forEach((markup, index) => { if (cells[index]) cells[index].innerHTML = markup; });
      row.classList.toggle("is-releasing", Boolean(context.choices[row.dataset.minuteRow]));
    });
    const foot = panel.querySelector(".players-moves-foot");
    if (foot && context.room) foot.innerHTML = cutdownFootMarkup(context.room);
    // The buttons in those places are new ones: wire them again.
    panel.querySelectorAll("[data-moves-wired]").forEach((node) => delete node.dataset.movesWired);
    wireMoves(panel);
    if (focusSelector) panel.querySelector(focusSelector)?.focus();
    slideCutdownThumb(panel, slide);
  }

  // The roster screen's own wiring (app-cutdown.js), on fresh copies of the nodes so a button is wired once.
  function wireMoves(panel) {
    panel.querySelectorAll(".players-cell.is-choice, .players-moves-foot").forEach((node) => {
      if (node.dataset.movesWired) return;
      node.dataset.movesWired = "true";
      wireCutdownControls(node, (focusSelector, slide) => refreshMoves(panel, focusSelector, slide));
    });
  }

  function wire(root) {
    for (const panel of root?.querySelectorAll?.(".season-minutes-panel") || []) {
      if (panel.offsetParent) load();
      wireAssetExtensions(panel);
      if (!movesOpen()) continue;
      // The cells and the bar are replaced, not re-wired: clear the marks innerHTML leaves on the holders.
      panel.querySelectorAll("[data-moves-wired]").forEach((node) => delete node.dataset.movesWired);
      wireMoves(panel);
    }
  }

  // The week and month sim updates games and averages in place.
  function updateStats(rows, changedIds) {
    if (!rows?.length) return;
    const set = fieldViews(rows);
    const byId = new Map(rows.map((row) => [String(row.id), row]));
    for (const panel of panels()) {
      for (const id of changedIds) {
        const row = panel.querySelector(`.season-minute-row[data-minute-row="${CSS.escape(id)}"]`);
        const player = byId.get(id);
        if (!row || !player) continue;
        const cells = row.querySelectorAll(':scope > .players-cell[data-view="stats"]');
        set.stats.forEach((field, index) => {
          if (cells[index]) cells[index].innerHTML = field.cell ? field.cell(player) : escapeHtml(field.value(player) ?? "—");
          row.setAttribute(`data-sort-${field.sort}`, String(field.value(player) ?? ""));
        });
      }
    }
  }

  globalThis.PlayersTable = {views, current, choose, headMarkup, builder, extraRows, footMarkup, load, wire, updateStats};
})();
