/* team-floor.js: how "Your team" looks (chosen by the user with Palate, Dec 2026; values: .palate/DESIGN-BRIEF.md,
   styles: team-floor.css). The five starters are cards across the top, the bench is one table under them, and the same
   tick boxes add a row to every card and columns to the table. Every column sorts.

   home-depth.js still owns everything the page does (minutes, plans, Auto minutes, rest, roster moves, contracts, fit)
   and hands over the pieces it draws with (`kit`). The hooks it and other files look for are kept on the new markup:
   data-depth-id on every player, .depth-line[data-depth-show] on every fact, .depth-starters, .depth-groups and
   .depth-body. Another team's page (team-page.js) is drawn here too, read-only and with none of your tools. */
(() => {
  "use strict";
  const g = globalThis;
  const esc = (value) => g.escapeHtml ? g.escapeHtml(value ?? "") : String(value ?? "");
  const attr = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const DASH = `<span class="yt-no">—</span>`;
  const SLOTS = ["PG", "SG", "SF", "PF", "C"];
  const GROUPS = ["Guards", "Wings", "Bigs"];
  let kit = null;
  let byId = new Map();   // everyone in the bench table as last drawn, for the cells written later
  // Your page and another team's page (team-page.js) can both be drawn, so each keeps its own pieces and people.
  const books = {home: null, away: null};
  const use = (side) => { if (books[side]) ({kit, byId} = books[side]); return books[side]; };

  // The club's colour behind the photo, as the player card has it (player-strip.js).
  function teamColor(abbrev) {
    for (const hex of (typeof TEAM_BRAND_COLORS === "object" && TEAM_BRAND_COLORS[abbrev]) || []) {
      const value = String(hex || "").replace("#", "");
      if (value.length !== 6) continue;
      const [r, green, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
      if (0.2126 * r + 0.7152 * green + 0.0722 * b > 0.55) continue;
      const high = Math.max(r, green, b), low = Math.min(r, green, b), spread = high - low, light = (high + low) / 2;
      const hue = !spread ? 0 : 60 * (high === r ? ((green - b) / spread + 6) % 6 : high === green ? (b - r) / spread + 2 : (r - green) / spread + 4);
      const strength = spread ? spread / (1 - Math.abs(2 * light - 1)) : 0;
      return `hsl(${hue.toFixed(0)} ${(Math.min(strength, 0.72) * 100).toFixed(0)}% ${(Math.min(0.46, Math.max(0.34, light)) * 100).toFixed(0)}%)`;
    }
    return "#3a4450";
  }

  // ------------------------------------------------------------------ one fact at a time
  const number = (value) => { const n = Number(value); return value === null || value === undefined || value === "" || !Number.isFinite(n) ? null : n; };
  const rate = (row, key) => { const n = number(kit.rating(row, key)); return n !== null && n > 0 ? n : null; };
  const whole = (value) => value === null ? DASH : value.toFixed(0);
  const overall = (row) => kit.overall(row) || DASH;
  const role = (row, side) => { const label = kit.roles(row)[side]; return label ? esc(label) : DASH; };
  const rated = (value) => `<b style="color:${kit.ink(value)}">${Number(value).toFixed(1)}</b>`;
  const AHEAD = [["now", "Now"], ["peak", "Peak"], ["low", "Floor"], ["high", "Ceiling"]];
  function ahead(row, field) {
    const found = kit.outlook(row);
    if (!found) return found === undefined ? `<span class="yt-no">…</span>` : DASH;
    return `<span title="${attr(kit.outlookTitle(field, found))}">${rated(found[field])}</span>`;
  }
  // Warm when a quarter above a typical rotation player, green when a fifth below (the reading home-depth.js has).
  function risk(row, field) {
    const found = kit.risk(row);
    if (!found) return found === undefined ? `<span class="yt-no">…</span>` : DASH;
    const games = Number(found.games), typical = Number(found.typical), gap = Math.round(games - typical), part = Number(found.part_relative);
    const tone = typical > 0 && games > typical * 1.25 ? "is-warn" : typical > 0 && games < typical * 0.8 ? "is-good" : "";
    if (field === "games") return `<b class="${tone}" title="Games a season he is expected to miss injured, at his usual minutes">${games.toFixed(0)}</b>`;
    if (field === "gap") return typical > 0 ? `<b class="${tone}" title="${attr(`A typical rotation player loses ${typical.toFixed(0)} games a season`)}">${gap > 0 ? `+${gap}` : gap < 0 ? `−${-gap}` : "even"}</b>` : DASH;
    if (field === "now") return found.current && !byId.get(String(row.id))?.note ? `<em class="is-bad" title="His current injury">${esc(found.current)}</em>` : "";
    return found.part ? `<b title="${attr(Number.isFinite(part) ? `${part.toFixed(1)}× a typical player's risk there` : "")}">${esc(found.part)}</b>` : DASH;
  }
  const atRisk = (row) => kit.risk(row) ? risk(row, "part") + risk(row, "now") : risk(row, "part");
  const now = (row) => kit.risk(row) ? risk(row, "now") : "";
  const stat = (row, key) => Number(row.games) > 0 && number(row[key]) !== null ? Number(row[key]).toFixed(1) : DASH;

  // ------------------------------------------------------------------ a starter's card
  const line = (view, label, body, cls = "") => `<span class="depth-line yt-ln ${cls}" data-depth-show="${view}" data-depth-label="${label}"><small>${label}</small><span class="yt-v">${body}</span></span>`;
  const nums = (view, list, more = "") => `<span class="depth-line yt-nums" data-depth-show="${view}" style="--n:${list.length}">${numsBody(list)}${more}</span>`;
  const numsBody = (list) => list.map(([label, body]) => `<span><small>${label}</small>${body}</span>`).join("");
  const aheadList = (row) => AHEAD.map(([field, label]) => [label, ahead(row, field)]);
  const riskList = (row) => [["Games lost", risk(row, "games")], ["Vs typical", risk(row, "gap")], ["Most at risk", risk(row, "part")]];

  function card(row, index, view) {
    const {seasons, slidable, team} = view;
    const facts = kit.facts(row), standIn = kit.standIn(row).replace("> · ", ">");
    const logo = typeof teamLogoSrc === "function" ? teamLogoSrc(team) : "";
    const move = kit.move(row), away = kit.note(row), hurt = kit.out(row);
    const season = Number(row.games) > 0
      ? nums("stats", [["PTS", `<b>${stat(row, "points_per_game")}</b>`], ["REB", `<b>${stat(row, "rebounds_per_game")}</b>`], ["AST", `<b>${stat(row, "assists_per_game")}</b>`]])
      : line("stats", "Stats", "No games yet", "is-plain");
    return `<li class="depth-starter-tile yt-pc${kit.fitClass(row)}" data-depth-id="${attr(row.id)}" data-depth-out="${hurt ? 1 : 0}">
      <button type="button" class="depth-starter yt-ph" data-dashboard-player-card="${attr(row.id)}">
        ${logo ? `<img class="yt-lg" src="${attr(logo)}" alt="">` : ""}<span class="depth-photo">${kit.photo(row)}</span>
        <span class="yt-o" data-depth-show="ratings">${overall(row)}</span>
        ${kit.name(row)}<span class="depth-slot"><i>${SLOTS[index] || esc(facts.pos)}</i>${standIn || [facts.age, facts.height].filter(Boolean).map((fact) => `<i>${esc(fact)}</i>`).join("")}</span></button>
      <span class="depth-lines">${line("minutes", "Minutes", kit.minutes(row, slidable), "is-wide")}${nums("ratings", [["OFF", `<b>${whole(rate(row, "offense"))}</b>`], ["DEF", `<b>${whole(rate(row, "defense"))}</b>`]])}${
        line("roles", "Offense", role(row, 0))}${line("roles", "Defense", role(row, 1))}${
        view.fit ? line("fit", "Fit", kit.fit(row)) : ""}${view.coaching ? line("coaching", "Coach", kit.coach(row) || DASH) : ""}${
        line("contracts", "Contract", kit.contract(row, seasons))}${season}${line("morale", "Morale", kit.morale(row), "is-plain")}${
        nums("outlook", aheadList(row))}${nums("injury", riskList(row), now(row))}${
        move.choice ? line("moves", "Roster", move.choice) : ""}${
        move.release ? line("moves", "Release", `<span title="This season's guarantee">Guaranteed ${move.guarantee}</span><span title="What releasing him costs">${move.release}</span>`, "is-plain") : ""}${move.decide ? line("moves", "Decision", move.decide, "is-decide is-wide") : ""}</span>
      ${away ? `<span class="yt-note is-${away.kind}" title="${attr(away.title)}">${away.text}</span>` : ""}</li>`;
  }

  // ------------------------------------------------------------------ the bench table
  // [key, tick box it belongs to ("" always shows), heading, how it sorts, what it says, class]. A text column sorts A
  // to Z first, a number the highest first.
  function columns(view) {
    const fact = (row) => kit.facts(row);
    const list = [
      ["pos", "", "Pos", (p) => { const at = ["PG", "SG", "G", "SF", "F", "PF", "C"].indexOf(fact(p.row).pos); return at < 0 ? null : 7 - at; }, (p) => esc(fact(p.row).pos) || DASH],
      ["age", "", "Age", (p) => number(p.row.age), (p) => esc(fact(p.row).age) || DASH],
      ["ht", "", "Ht", (p) => { const m = /(\d+)\D+(\d+)/.exec(fact(p.row).height); return m ? Number(m[1]) * 12 + Number(m[2]) : null; }, (p) => esc(fact(p.row).height) || DASH],
      ...(view.people.some((p) => p.note) ? [["why", "", "Status", (p) => p.note?.text || null, (p) => p.note ? `<span class="is-${p.note.kind}" title="${attr(p.note.title)}">${p.note.text}</span>` : "", "yt-why is-text"]] : []),
      ["min", "minutes", "Min", (p) => p.kind === "bench" ? kit.minuteValue(p.row) : null, (p) => p.minutes, "yt-min"],
      ["ovr", "ratings", "OVR", (p) => rate(p.row, "overall") ?? number(p.row.overall), (p) => overall(p.row), "yt-ovr"],
      ["off", "ratings", "OFF", (p) => rate(p.row, "offense"), (p) => whole(rate(p.row, "offense"))],
      ["def", "ratings", "DEF", (p) => rate(p.row, "defense"), (p) => whole(rate(p.row, "defense"))],
      ["ro", "roles", "Offense", (p) => kit.roles(p.row)[0] || null, (p) => role(p.row, 0), "is-text"],
      ["rd", "roles", "Defense", (p) => kit.roles(p.row)[1] || null, (p) => role(p.row, 1), "is-text"],
      ...(view.fit ? [["fit", "fit", "Fit", (p) => kit.fitCount(p.row), (p) => p.kind === "bench" ? kit.fit(p.row) : DASH, "yt-fit"]] : []),
      ...(view.coaching ? [["coach", "coaching", "Coach", (p) => number(p.row.coach_plan_minutes), (p) => p.kind === "bench" && kit.coach(p.row) || DASH]] : []),
      ["con", "contracts", "Contract", (p) => p.pay ?? kit.salary(p.row), (p) => p.contract ?? kit.contract(p.row, view.seasons)],
      ["pts", "stats", "PTS", (p) => Number(p.row.games) > 0 ? number(p.row.points_per_game) : null, (p) => stat(p.row, "points_per_game")],
      ["reb", "stats", "REB", (p) => Number(p.row.games) > 0 ? number(p.row.rebounds_per_game) : null, (p) => stat(p.row, "rebounds_per_game")],
      ["ast", "stats", "AST", (p) => Number(p.row.games) > 0 ? number(p.row.assists_per_game) : null, (p) => stat(p.row, "assists_per_game")],
      ["mood", "morale", "Morale", (p) => kit.moraleValue(p.row), (p) => kit.morale(p.row), "yt-mood"],
      ...AHEAD.map(([field, label]) => [`o-${field}`, "outlook", label, (p) => number(kit.outlook(p.row)?.[field]), (p) => ahead(p.row, field)]),
      ["r-games", "injury", "Games lost", (p) => number(kit.risk(p.row)?.games), (p) => risk(p.row, "games")],
      ["r-gap", "injury", "Vs typical", (p) => { const r = kit.risk(p.row); return r ? Number(r.games) - Number(r.typical) : null; }, (p) => risk(p.row, "gap")],
      ["r-part", "injury", "At risk", (p) => kit.risk(p.row)?.part || null, (p) => atRisk(p.row)],
    ];
    if (view.moves) {
      const decides = view.people.some((p) => p.move.decide);
      if (decides) list.push(["dec", "moves", "Decision", (p) => p.move.decide ? 1 : null, (p) => p.move.decide || DASH]);
      if (!decides || view.cutdown || view.people.some((p) => p.move.choice)) list.push(["mv", "moves", "Roster", (p) => p.move.kind ? Number(p.move.kind !== "keep") : null, (p) => p.move.choice || DASH, "yt-mv"]);
      if (view.cutdown) list.push(["gua", "moves", "Guaranteed", (p) => ({full: 3, unknown: 3, partial: 2, none: 1, camp: 1})[p.move.guaranteeKind] ?? null, (p) => p.move.guarantee || DASH],
        ["rel", "moves", "Release", (p) => p.move.cost ?? null, (p) => p.move.release || DASH]);
    }
    return list.map(([key, box, label, sort, html, cls = ""]) => ({key, box, label, sort, html, cls}));
  }
  const NAME = {key: "name", box: "", label: "Player", sort: (p) => String(p.row.name || "")};
  const sorted = () => (kit?.sortGet ? kit.sortGet() : typeof state === "object" && state.teamSort) || null;

  function order(people, cols) {
    const by = sorted(), col = by && (by.key === "name" ? NAME : cols.find((c) => c.key === by.key));
    if (!col) return people;
    // Whoever has no value for it stays at the foot either way.
    return people.map((p, at) => ({p, at, value: col.sort(p)})).sort((a, b) => {
      if (a.value === null || b.value === null) return (a.value === null) - (b.value === null) || a.at - b.at;
      const step = typeof a.value === "string" ? a.value.localeCompare(String(b.value)) : a.value - b.value;
      return step * by.dir || a.at - b.at;
    }).map((item) => item.p);
  }

  function table(view) {
    const cols = columns(view), by = sorted(), free = Boolean(by && (by.key === "name" || cols.some((c) => c.key === by.key)));
    const head = (c, extra = "") => {
      const on = free && by.key === c.key;
      return `<th scope="col" class="yt-c ${c.cls || ""} ${extra}" ${c.box ? `data-depth-show="${c.box}"` : ""}${on ? ` aria-sort="${by.dir > 0 ? "ascending" : "descending"}"` : ""}><button type="button" data-team-sort="${c.key}">${c.label}</button></th>`;
    };
    let last = "", box = "";
    const first = new Set(cols.filter((c) => { const starts = Boolean(c.box) && c.box !== box; box = c.box; return starts; }).map((c) => c.key));
    const rows = order(view.people, cols).map((p) => {
      const opens = !free && p.group !== last; last = p.group;
      const id = attr(p.row.id);
      return `<tr class="depth-row${opens ? " is-first" : ""}${p.kind === "two" ? " is-two-way" : ""}${p.kind === "candidate" ? " is-two-way is-candidate" : ""}${p.kind === "decision" ? " is-decision" : ""}${kit.fitClass(p.row)}" data-depth-id="${id}" data-team-group="${attr(p.group)}" data-depth-out="${kit.out(p.row) ? 1 : 0}"${p.kind === "bench" ? " data-team-rotation" : ""}>
        <td class="yt-g">${opens || free ? esc(p.group) : ""}</td>
        <td class="yt-nm"><button type="button" class="depth-player" data-dashboard-player-card="${id}">${kit.face(p.row)}<span class="depth-who">${kit.name(p.row)}</span></button></td>${cols.map((c) =>
          `<td class="${c.box ? "depth-line " : ""}yt-c ${c.cls} ${first.has(c.key) ? "is-start" : ""}" data-team-cell="${c.key}"${c.box ? ` data-depth-show="${c.box}"` : ""}>${c.html(p)}</td>`).join("")}</tr>`;
    }).join("");
    // Whoever is out says why in his empty minutes cell; the Status column is for everyone else's news.
    const why = view.people.some((p) => p.note && p.kind !== "out") ? "all" : "out";
    return `<div class="depth-groups yt-bench" data-why="${why}"><table><thead><tr><th scope="col" class="yt-g">Bench</th>${head(NAME, "yt-nm")}${cols.map((c) => head(c, first.has(c.key) ? "is-start" : "")).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  // Everyone who is not in the five, in the order the page gives them: the rotation by position and minutes, whoever
  // misses this game, the two-way players, free agents who could take an open two-way place, and your own free agents.
  function people(view) {
    const list = [];
    for (const [index, group] of GROUPS.entries()) {
      for (const row of view.bench.filter((item) => kit.groupOf(item) === index)) {
        list.push({kind: "bench", group, row, minutes: kit.minutes(row, view.slidable), move: kit.move(row), note: kit.note(row)});
      }
    }
    for (const row of view.missing) {
      const why = kit.outWhy(row);
      list.push({kind: "out", group: "Out", row, minutes: `<span class="yt-reason is-${why.kind}">${esc(why.text)}</span>`, move: kit.move(row), note: {kind: why.kind, text: esc(why.text), title: why.text}});
    }
    for (const row of view.twoWays) {
      const games = Number(row.active_limit) ? `<span title="${attr(`${Number(row.active_games) || 0} of ${Number(row.active_limit)} NBA games`)}">${Number(row.active_games) || 0} / ${Number(row.active_limit)} games</span>` : DASH;
      const pay = number((row.seasons || [])[0]?.salary_millions);
      list.push({kind: "two", group: "Two-way", row, minutes: games, pay, contract: pay === null ? undefined : `<b>${esc(kit.money(pay))}</b>`, move: kit.twoWayMove(row), note: null});
    }
    for (const row of view.candidates) {
      const pay = number(row.pay_millions);
      list.push({kind: "candidate", group: "Two-way open", row, minutes: DASH, pay, contract: pay === null ? undefined : `<b>${esc(kit.money(pay))}</b>`,
        move: kit.twoWayMove(row, true), note: {kind: "back", text: "Free agent", title: "A free agent who could take an open two-way place"}});
    }
    for (const row of view.decisions) {
      const text = kit.decisionWord(row);
      list.push({kind: "decision", group: "Free agents", row, minutes: DASH, move: kit.move(row), note: {kind: "back", text, title: text}});
    }
    return list;
  }

  // ------------------------------------------------------------------ the page
  function markup(view, pieces) {
    kit = pieces;
    view.people = people(view);
    byId = new Map([...view.people.map((p) => [String(p.row.id), p]), ...view.starters.map((row) => [String(row.id), {row, note: kit.note(row)}])]);
    books[view.foreign ? "away" : "home"] = {kit, byId};
    const {shown, offered, editable} = view;
    const link = (cls, data, title, label) => `<button type="button" class="yt-lk ${cls}" ${data} title="${attr(title)}">${label}</button>`;
    // Another team's page: the same cards and table, under its own heading, with none of your tools.
    const tools = view.foreign ? "" : `<span class="depth-pending"${view.pending ? "" : " hidden"}><button type="button" data-depth-minutes="discard">Discard</button><button type="button" data-depth-minutes="save">${esc(pieces.setLabel())}</button></span>
        <span class="yt-links">${pieces.coachButton()}${link("depth-ahead-open", "data-depth-ahead", "Open a chart of your players over this season and the next three", "Seasons ahead")}${
          link("", "data-depth-scout", "Compare players around the league with someone on your roster", "Scout upgrades")}${
          link("depth-payroll-open", "data-depth-payroll", "Open your payroll for this season and the next three", "Payroll")}${
          view.fit ? link("fx-open", "data-fx-open", "All of this five's links at once, with bench previews", "Fit map") : ""}</span>`;
    return `<div class="depth yt" data-depth-views="${shown.join(" ")}" data-depth-count="${shown.length}"${view.flags} style="--t:${attr(teamColor(view.team))}">
      <header class="yt-hd"><h2>${view.foreign ? esc(view.title) : "Your team"}</h2>${view.foreign ? "" : pieces.scopeBar(editable)}
        ${tools}</header>
      <div class="yt-tk"><div class="depth-views" role="group" aria-label="Show with each player">${offered.map(([id, label]) => `<button type="button" class="yt-tick" data-depth-view-go="${id}" aria-pressed="${shown.includes(id)}">${label}</button>`).join("")}</div>${pieces.ruleControls(editable)}</div>
      <div class="depth-body">
        <ol class="depth-starters yt-five">${view.starters.map((row, index) => card(row, index, view)).join("")}</ol>
        ${table(view)}
        ${view.foreign ? "" : g.TeamIdentity?.homeStrip?.() || ""}
      </div>
      ${pieces.fitBar()}
      ${pieces.movesBar()}
    </div>`;
  }

  // The outlook and injury answers arrive after the page is drawn: only their own cells are written.
  let last = {};
  function fill(box, side = "home") {
    if (!use(side) || typeof document === "undefined") return;
    const chart = document.querySelector(side === "away" ? "#teamPageRoot .yt" : ".season-depth-panel .yt");
    if (!chart) return;
    const values = [];
    for (const cell of chart.querySelectorAll(`[data-depth-show="${box}"]`)) {
      const id = cell.closest("[data-depth-id]")?.dataset.depthId;
      if (!id) continue;
      const key = cell.dataset.teamCell || "", field = key.slice(2);
      const html = !key ? (box === "outlook" ? numsBody(aheadList({id})) : numsBody(riskList({id})) + now({id})) : box === "outlook" ? ahead({id}, field) : field === "part" ? atRisk({id}) : risk({id}, field);
      if (cell.innerHTML !== html) cell.innerHTML = html;
      if (key && key === sorted()?.key) values.push([id, cell.textContent]);
    }
    // A table sorted by one of these is put in order once its numbers are in.
    const seen = JSON.stringify(values);
    if (values.length && last[`${side} ${box}`] !== seen) { last[`${side} ${box}`] = seen; kit.refresh(); }
  }

  // Highest first, then lowest first, then back to the usual order (a name or a role starts at A).
  const TEXT = new Set(["name", "why", "ro", "rd", "r-part"]);
  function sortBy(key, side = "home") {
    use(side);
    const now = sorted(), start = TEXT.has(key) ? 1 : -1;
    const next = now?.key !== key ? {key, dir: start} : now.dir === start ? {key, dir: -start} : null;
    if (kit?.sortSet) kit.sortSet(next); else state.teamSort = next;
    kit?.refresh();
  }

  // Your team is drawn on the arena itself, as chosen: the blue glass behind Home fades out while it is the screen in
  // view and comes back on the others.
  let watcher = null, watched = null;
  function watch(panel) {
    const wide = panel?.querySelector?.(".yt-bench");
    if (wide && typeof requestAnimationFrame === "function") requestAnimationFrame(() => wide.toggleAttribute("data-slid", wide.scrollLeft > 12));
    if (typeof IntersectionObserver !== "function" || !panel?.querySelector?.(".yt") || panel === watched) return;
    watcher?.disconnect();
    watched = panel;
    watcher = new IntersectionObserver((entries) => {
      const seen = entries[entries.length - 1];
      panel.closest(".pages-sheet")?.toggleAttribute("data-team-floor", seen.intersectionRatio > 0.55);
    }, {threshold: [0, 0.4, 0.55, 0.7, 1]});
    watcher.observe(panel);
  }

  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("click", (event) => {
      const head = event.target.closest?.("[data-team-sort]");
      if (head) sortBy(head.dataset.teamSort, head.closest("#teamPageRoot") ? "away" : "home");
    });
    // The names stay in view when a wide table is pushed sideways, over a solid ground only then.
    document.addEventListener("scroll", (event) => {
      if (event.target.classList?.contains("yt-bench")) event.target.toggleAttribute("data-slid", event.target.scrollLeft > 12);
    }, true);
  }

  g.TeamFloor = Object.freeze({markup, fill, sortBy, watch, teamColor});
})();
