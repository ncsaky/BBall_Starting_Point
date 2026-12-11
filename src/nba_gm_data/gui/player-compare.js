/* player-compare.js: the one comparison every decision page shares (user, 2026-12-01).
   Two or three players side by side: ratings, key skills, role and minutes, contract, age and trend. Any button with
   data-compare-open="id1,id2" opens it, and PlayerCompare.open([ids]) does the same from code. The player card, the
   offseason decisions table, the trade room and free agency all use this, so the comparison looks and reads the same
   everywhere. It reads only what the player card already loads (loadPlayerCardDetail), so every number is one the
   game's other screens show. */
(function () {
  "use strict";
  const MAX = 3;
  const SKILLS = [["Shooting", "shooting"], ["Creation", "creation"], ["Handle", "handle"], ["Passing", "passing"], ["Rim pressure", "rim_pressure"],
    ["Defense", "defense"], ["Rim deterrence", "rim_deterrence"], ["Rebounding", "rebounding"], ["Athleticism", "athleticism"], ["Basketball IQ", "iq"]];
  const g = () => globalThis;
  const esc = (v) => (typeof g().escapeHtml === "function" ? g().escapeHtml(v) : String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])));
  const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const one = (v) => (num(v) == null ? "—" : Number(v).toFixed(1));
  const money = (v) => `$${Number(v).toFixed(1)}M`;
  const shortSeason = (s) => (typeof g().shortSeasonLabel === "function" ? g().shortSeasonLabel(s) : String(s || ""));

  let ids = [];
  let root = null;
  let opener = null;
  let paintToken = 0;
  let extra = [];
  let pinned = null;
  let finderRows = null;
  const details = new Map();
  const recent = [];
  const known = new Map();
  let hits = [];
  let active = 0;

  // What a column needs from a player's card detail. Pure, so it can be tested without a page.
  function facts(detail) {
    const ratings = detail?.ratings || {};
    const header = detail?.inputs_profile?.header;
    const coach = detail?.inputs_profile?.coach || {};
    const seasons = (detail?.salary_seasons || []).filter((row) => num(row.salary_millions) != null && Number(row.salary_millions) > 0);
    const roleLabel = (key) => {
      if (!key || key === "Hidden") return key === "Hidden" ? "Not yet seen" : "—";
      const chips = typeof PLAYER_ROLE_CHIPS === "object" ? PLAYER_ROLE_CHIPS : null;
      return chips?.[key]?.[0] || String(key);
    };
    const tier = typeof PC4_TIER === "object" ? PC4_TIER[coach.rotation_priority] : null;
    return {
      id: detail?.player_id ?? detail?.id,
      name: detail?.name || "Player",
      line: [detail?.position, detail?.age != null ? `${detail.age} yrs` : "", detail?.team?.abbrev].filter(Boolean).join(" · "),
      ovr: num(header ? header.ovr : ratings.overall),
      off: num(header ? header.off : ratings.offense),
      def: num(header ? header.def : ratings.defense),
      skills: SKILLS.map(([label, key]) => [label, num(ratings[key])]),
      offRole: roleLabel(coach.primary_off_role),
      defRole: roleLabel(coach.primary_def_role),
      minutes: num(coach.minutes_projection),
      spot: tier || (coach.rotation_priority ? String(coach.rotation_priority).replace(/_/g, " ") : "—"),
      salary: seasons.length ? `${money(seasons[0].salary_millions)} × ${seasons.length}` : (detail?.is_prospect ? "Prospect" : "None"),
      through: seasons.length ? shortSeason(seasons[seasons.length - 1].season) : "—",
      age: num(detail?.age),
      trend: num(detail?.decline_watch?.per_year),
      runway: num(detail?.upside_remaining),
      tradeValue: num(detail?.trade_value),
      risk: num(detail?.health_risk),
    };
  }

  // The rows, in order: [section, label, value-for-each-player, how to pick the best (1 high, -1 low, 0 none)].
  function rows(list, more = extra) {
    const bar = (v) => (v == null ? "—" : `<span class="pcmp-bar"><i><b style="width:${Math.max(0, Math.min(99, v))}%;background:${typeof g().ratingInkColor === "function" ? g().ratingInkColor(v) : "#7cc0ff"}"></b></i><strong>${one(v)}</strong></span>`);
    const text = (v) => esc(v == null ? "—" : v);
    const make = (section, label, get, render, better = 0, tip = "") => ({section, label, tip, better, cells: list.map((p) => ({raw: get(p), html: render(get(p), p)}))});
    return [
      make("Ratings", "Overall", (p) => p.ovr, bar, 1, "The game's own value of the player: the number every table shows."),
      make("Ratings", "Offense", (p) => p.off, bar, 1),
      make("Ratings", "Defense", (p) => p.def, bar, 1),
      ...SKILLS.map(([label], index) => [label, index]).filter(([label]) => label !== "Defense").map(([label, index]) => make("Key skills", label, (p) => p.skills[index][1], bar, 1)),
      make("Role and minutes", "Offensive role", (p) => p.offRole, text),
      make("Role and minutes", "Defensive role", (p) => p.defRole, text),
      make("Role and minutes", "Minutes a game", (p) => p.minutes, (v, p) => (v == null ? esc(p.spot) : `${one(v)}<small class="pcmp-sub">${esc(p.spot)}</small>`), 0, "What the coach projects for him on his current team."),
      make("Contract", "Salary", (p) => p.salary, (v, p) => `${esc(v)}${p.through !== "—" ? `<small class="pcmp-sub">to ${esc(p.through)}</small>` : ""}`, 0, "First-season salary × seasons left."),
      make("Age and trend", "Age", (p) => p.age, (v) => (v == null ? "—" : String(v))),
      make("Age and trend", "Rating trend a year", (p) => p.trend, (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(1)}`), 1, "Expected change in his ratings each year (decline watch)."),
      make("Age and trend", "Growth runway", (p) => p.runway, (v) => (v == null ? "—" : `${v.toFixed(1)} / 5`), 1, "How much improvement his scouts still see in him."),
      make("Age and trend", "Trade value", (p) => p.tradeValue, (v) => one(v), 1),
      make("Age and trend", "Injury risk", (p) => p.risk, (v) => one(v), -1, "The front office's injury-risk score; lower is better."),
      // A caller's own rows (free agency adds the asking price): {section, label, get(id) -> text, tip?}.
      ...more.map((row) => make(row.section || "More", row.label, (p) => row.get(p.id), text, 0, row.tip || "")),
    ];
  }

  function bestIndexes(row) {
    if (!row.better) return [];
    const values = row.cells.map((cell) => num(cell.raw));
    const known = values.filter((v) => v != null);
    if (known.length < 2) return [];
    const best = row.better > 0 ? Math.max(...known) : Math.min(...known);
    if (known.every((v) => v === best)) return [];
    return values.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0);
  }

  function tableMarkup(list) {
    const body = [];
    let section = "";
    for (const row of rows(list, extra)) {
      if (row.section !== section) {
        section = row.section;
        body.push(`<tr class="pcmp-section"><th scope="colgroup" colspan="${list.length + 1}">${esc(section)}</th></tr>`);
      }
      const best = bestIndexes({...row, cells: row.cells.map((cell, i) => (list[i].loading ? {raw: null} : cell))});
      body.push(`<tr><th scope="row"${row.tip ? ` title="${esc(row.tip)}"` : ""}>${esc(row.label)}</th>${row.cells.map((cell, i) => (list[i].loading ? `<td class="pcmp-wait"><i></i></td>` : `<td${best.includes(i) ? ' class="is-best"' : ""}>${cell.html}</td>`)).join("")}</tr>`);
    }
    return body.join("");
  }

  function headMarkup(list) {
    return list.map((p, i) => {
      const photo = p.detail && typeof g().playerHeadshotMarkup === "function" ? g().playerHeadshotMarkup(p.detail, "pcmp-photo") : "";
      const canRemove = list.length > 1 && String(p.id) !== pinned;
      return `<th scope="col" class="pcmp-who"><div class="pcmp-who-in"><span class="pcmp-face">${photo}</span><span class="pcmp-id"><button type="button" class="pcmp-name" data-pcmp-card="${esc(p.id)}" title="Open ${esc(p.name)}'s card">${esc(p.name)}</button><small>${esc(p.loading ? "Loading…" : p.line)}</small></span>${canRemove ? `<button type="button" class="pcmp-x" data-pcmp-remove="${i}" aria-label="Remove ${esc(p.name)} from the comparison" title="Remove">×</button>` : ""}</div></th>`;
    }).join("");
  }

  // Your roster is the pool for "add a player"; players handed in by a caller (a trade partner's) join it.
  function pool(extra = []) {
    const out = new Map();
    try {
      const app = typeof state !== "undefined" ? state : null;
      const dash = app?.data?.statusDashboard?.rotation?.length ? app.data.statusDashboard : app?.data?.dashboard;
      const list = typeof g().rosterRows === "function" && dash ? g().rosterRows(dash) : (dash?.rotation || []);
      for (const row of list) if (row?.id) out.set(String(row.id), {id: String(row.id), name: row.name, position: row.position, ovr: num(row.display_ratings?.overall ?? row.overall)});
    } catch { /* no roster to offer */ }
    for (const id of extra) if (!out.has(String(id))) out.set(String(id), {id: String(id), name: String(id), position: "", ovr: null});
    return [...out.values()];
  }

  // Search: every player in the league (the Player Finder's list, free agents included); your roster if that is not available.
  async function loadFinderRows() {
    if (finderRows) return finderRows;
    let rowsIn = null;
    try {
      const app = typeof state !== "undefined" ? state : null;
      if (app?.playerFinder?.payload?.rows && app.playerFinder.saveId === app.currentSave) rowsIn = app.playerFinder.payload.rows;
      else if (typeof g().action === "function" && typeof g().savePayload === "function") rowsIn = (await g().action("player_finder", g().savePayload()))?.rows;
    } catch { /* fall back to the roster */ }
    finderRows = (rowsIn || pool()).map((row) => ({id: String(row.id), name: row.name || String(row.id), position: row.position || "", team: row.team_abbrev || "", ovr: num(row.ratings?.overall ?? row.ovr)}));
    for (const row of finderRows) known.set(row.id, row);
    return finderRows;
  }
  const fold = (v) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // Pure: the best matches for what was typed, best first, skipping players already in the comparison.
  function search(query, list, skip = [], limit = 8) {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const out = [];
    for (const row of list) {
      if (skip.includes(String(row.id))) continue;
      const name = fold(row.name);
      if (!words.every((w) => name.includes(w))) continue;
      const start = name.startsWith(words[0]) || name.split(/\s+/).some((part) => part.startsWith(words[0]));
      out.push({row, rank: start ? 0 : 1});
    }
    out.sort((a, b) => a.rank - b.rank || (b.row.ovr ?? 0) - (a.row.ovr ?? 0) || String(a.row.name).localeCompare(String(b.row.name)));
    return out.slice(0, limit).map((item) => item.row);
  }

  function pickMarkup() {
    const full = ids.length >= MAX;
    const quick = recent.filter((id) => !ids.includes(id)).map((id) => known.get(id)).filter(Boolean);
    return `<div class="pcmp-search"><input type="search" class="pcmp-input" data-pcmp-search placeholder="${full ? "Remove a player to add another" : "Add a player"}" aria-label="Add a player to the comparison" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="pcmpHits"${full ? " disabled" : ""}><ul class="pcmp-hits" id="pcmpHits" role="listbox" hidden></ul></div>${full || !quick.length ? "" : `<div class="pcmp-recent">${quick.map((row) => `<button type="button" class="ui-command" data-pcmp-add="${esc(row.id)}">${esc(row.name)}</button>`).join("")}</div>`}`;
  }
  function paintPick() {
    const holder = root?.querySelector(".pcmp-pick");
    if (!holder) return;
    holder.innerHTML = pickMarkup();
    hits = [];
  }
  function hitsOpen() { return Boolean(root?.querySelector(".pcmp-hits:not([hidden])")); }
  function closeHits() {
    const list = root?.querySelector(".pcmp-hits");
    if (list) { list.hidden = true; list.innerHTML = ""; }
    root?.querySelector("[data-pcmp-search]")?.setAttribute("aria-expanded", "false");
    hits = [];
  }
  async function showHits() {
    const input = root?.querySelector("[data-pcmp-search]");
    if (!input) return;
    const rowsIn = await loadFinderRows();
    if (!root || root.querySelector("[data-pcmp-search]") !== input) return;
    hits = search(input.value, rowsIn, ids);
    active = 0;
    const list = root.querySelector(".pcmp-hits");
    if (!hits.length) {
      list.hidden = !input.value.trim();
      list.innerHTML = input.value.trim() ? `<li class="pcmp-none">No player found</li>` : "";
      input.setAttribute("aria-expanded", String(!list.hidden));
      return;
    }
    list.innerHTML = hits.map((row, i) => `<li role="option" data-pcmp-hit="${esc(row.id)}" class="${i === active ? "is-active" : ""}" aria-selected="${i === active}"><span>${esc(row.name)}</span><small>${esc([row.position, row.team].filter(Boolean).join(" · "))}${row.ovr != null ? ` · ${one(row.ovr)}` : ""}</small></li>`).join("");
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }
  function markActive() {
    root?.querySelectorAll(".pcmp-hits li[data-pcmp-hit]").forEach((li, i) => { li.classList.toggle("is-active", i === active); li.setAttribute("aria-selected", String(i === active)); });
  }
  function addPlayer(id) {
    id = String(id);
    if (!id || ids.includes(id) || ids.length >= MAX) return false;
    ids.push(id);
    const at = recent.indexOf(id);
    if (at >= 0) recent.splice(at, 1);
    recent.unshift(id);
    recent.length = Math.min(recent.length, 4);
    paintPick();
    paint();
    root?.querySelector("[data-pcmp-search]")?.focus();
    return true;
  }
  function removeAt(index) {
    if (ids[index] == null || ids[index] === pinned) return false;
    ids.splice(index, 1);
    paintPick();
    paint();
    return true;
  }

  async function paint() {
    if (!root) return;
    const token = ++paintToken;
    const panel = root.querySelector(".pcmp-body");
    const view = () => ids.map((id) => (details.has(id) ? {...facts(details.get(id)), id, detail: details.get(id)} : {...facts(null), id, name: known.get(id)?.name || "Player", loading: true}));
    const draw = (list) => {
      if (list.length < 2 && !list.some((p) => p.loading)) { panel.innerHTML = `<p class="pcmp-empty">Add a second player to compare.</p>`; return; }
      panel.innerHTML = `<div class="pcmp-scroll"><table class="pcmp-table" style="--pcmp-count:${list.length}"><thead><tr><td class="pcmp-corner"></td>${headMarkup(list)}</tr></thead><tbody>${tableMarkup(list)}</tbody></table></div>`;
    };
    if (!ids.length) { panel.innerHTML = `<p class="pcmp-empty">Add a player to compare.</p>`; return; }
    const missing = ids.filter((id) => !details.has(id));
    draw(view());
    if (!missing.length) return;
    await Promise.all(missing.map(async (id) => {
      try {
        const detail = await g().loadPlayerCardDetail(id);
        if (detail) details.set(id, detail);
      } catch { /* a player that will not load is left out */ }
    }));
    if (token !== paintToken || !root) return;
    for (const id of ids) if (details.has(id)) known.set(id, {...(known.get(id) || {}), id, name: details.get(id).name || id});
    ids = ids.filter((id) => details.has(id));
    paintPick();
    if (!ids.length) { panel.innerHTML = `<p class="pcmp-empty">These players could not be loaded.</p>`; return; }
    draw(view());
  }

  function close() {
    if (!root) return;
    paintToken += 1;
    root.remove();
    root = null;
    document.removeEventListener("keydown", onKey, true);
    try { opener?.focus?.(); } catch { /* the opener is gone */ }
    opener = null;
  }
  function onKey(event) {
    if (event.key === "Escape") {
      event.preventDefault(); event.stopPropagation();
      if (hitsOpen()) { closeHits(); return; }
      close();
    }
  }

  // Opened with one player, the table already has a second: the closest teammate at his position by overall.
  function withNeighbour(first) {
    const mine = pool();
    const me = mine.find((p) => p.id === String(first));
    const others = mine.filter((p) => p.id !== String(first));
    if (!others.length) return [String(first)];
    const same = others.filter((p) => me?.position && p.position === me.position);
    const base = same.length ? same : others;
    const target = me?.ovr ?? 0;
    base.sort((a, b) => Math.abs((a.ovr ?? 0) - target) - Math.abs((b.ovr ?? 0) - target));
    return [String(first), base[0].id];
  }

  function open(list, options = {}) {
    let next = [...new Set((Array.isArray(list) ? list : [list]).filter(Boolean).map(String))].slice(0, MAX);
    if (!next.length) return;
    if (root) close();
    const alone = next.length === 1 && !options.alone;
    if (alone) next = withNeighbour(next[0]);
    ids = next;
    pinned = alone ? next[0] : null;
    details.clear();
    extra = Array.isArray(options.extra) ? options.extra : [];
    opener = document.activeElement;
    root = document.createElement("div");
    root.className = "pcmp-root";
    root.innerHTML = `<div class="pcmp" role="dialog" aria-modal="true" aria-labelledby="pcmpTitle"><header><h3 id="pcmpTitle">Compare players</h3><button type="button" class="pcmp-close" data-pcmp-close aria-label="Close the comparison" title="Close">×</button></header><div class="pcmp-pick">${pickMarkup()}</div><div class="pcmp-body" aria-live="polite"><p class="pcmp-empty">Loading…</p></div></div>`;
    document.body.append(root);
    root.addEventListener("click", (event) => {
      if (event.target === root || event.target.closest("[data-pcmp-close]")) { close(); return; }
      const remove = event.target.closest("[data-pcmp-remove]");
      if (remove) { removeAt(Number(remove.dataset.pcmpRemove)); return; }
      const hit = event.target.closest("[data-pcmp-hit], [data-pcmp-add]");
      if (hit) { addPlayer(hit.dataset.pcmpHit || hit.dataset.pcmpAdd); return; }
      const card = event.target.closest("[data-pcmp-card]");
      if (card) {
        const id = card.dataset.pcmpCard;
        close();
        try { g().dashboardPlayerCard?.(id); } catch { /* the card is not available here */ }
      }
    });
    root.addEventListener("input", (event) => { if (event.target.closest("[data-pcmp-search]")) showHits(); });
    root.addEventListener("focusin", (event) => { if (event.target.closest("[data-pcmp-search]")) loadFinderRows(); });
    root.addEventListener("keydown", (event) => {
      if (!event.target.closest("[data-pcmp-search]")) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (!hits.length) return;
        event.preventDefault();
        active = (active + (event.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length;
        markActive();
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (hits[active]) addPlayer(hits[active].id);
      }
    });
    root.addEventListener("mousedown", (event) => { if (event.target.closest(".pcmp-hits")) event.preventDefault(); });
    document.addEventListener("keydown", onKey, true);
    root.querySelector("[data-pcmp-close]").focus();
    paint();
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-compare-open]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    open(String(button.dataset.compareOpen || "").split(",").map((v) => v.trim()).filter(Boolean));
  }, true);

  globalThis.PlayerCompare = Object.freeze({open, close, facts, rows, bestIndexes, tableMarkup, MAX, search, addPlayer, removeAt, ids: () => [...ids], isOpen: () => Boolean(root), finderRows: loadFinderRows});
})();
