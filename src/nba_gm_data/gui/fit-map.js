/* fit-map.js: five on the floor (PASS 5, user 2026-12-15; PASS 6.1 relationships and a free map). The four-colour
   relationship icons and the constellation, from the `lineup_fit` read (fit_map.py): relationships between named
   teammates from the game's own rules (several per pair, each with how strong it is in this five), the five's few
   standout notes, and each player's role from his own inputs (a scouting read). Colours and icon shapes are the approved
   study's (output/fit-study-1215); everything else uses the game's own chrome.
   - Complement: one creates a chance for the other (who sets his ball screens, an open roll behind a pull-up handler).
   - Cover: one takes their top scorer so the other guards someone easier.
   - Overlap: two players doing one job with diminishing returns (two rim protectors).
   - Competition: two players who both want a large share of the shots. Shared demand, not a verdict.
   home-depth.js shows the icons in Your Team (the Fit checkbox); `open` shows the constellation in a window, for the
   GM's team or another team's (team-page.js). Players can be dragged on and off the map and moved; where the GM puts
   them is kept per team and map. Nothing on the map changes the plan, the five or the managed team. */
(() => {
  "use strict";

  const C = ["#55dfc3", "#7abfff", "#c2a5ff", "#ffaf78"];
  const LABELS = ["Complement", "Cover", "Overlap", "Competition"];
  const DASH = ["", "", "1 6", "10 6"];
  const PATH = {
    screens: "M5 19V5h5v14z M14 18Q20 16 19 6m-4 4 4-5 3 5",
    roll: "M4 5h6q8 0 8 8v6m-4-4 4 4 4-4M4 12a3 3 0 1 0 .1 0",
    stopper: "M2 12h8m-4-4 4 4-4 4m10-13v14m-4-9 4-5 4 5",
    cover: "M12 2 4 6v5q0 6 8 11 8-5 8-11V6zM8 11l3 3 5-6",
    rim_overlap: "M13 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0M23 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0",
    share: "M2 4h3q4 0 7 7t7 7h3m-4-4 4 4-4 4M2 20h3q4 0 7-8t7-8h3m-4-3 4 3-4 4",
  };
  const KEY_KIND = ["screens", "cover", "rim_overlap", "share"];
  const SIDES = [["all", "Overall"], ["off", "Offense"], ["def", "Defense"]];
  const esc = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const icon = (kind, size = 16) => `<svg class="fx-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATH[kind] || ""}"/></svg>`;
  const short = (data, id) => data?.players?.[id]?.short || data?.players?.[id]?.name || "";
  const app = () => (typeof state !== "undefined" ? state : globalThis.state);

  // ---- The read. Never asked for while a sim runs (one process serves both).
  async function load(payload) {
    if (app()?.simulationRunning) return null;
    return globalThis.action("lineup_fit", {...globalThis.savePayload(), ...payload});
  }

  // ---- Rows.
  const pairOf = (row) => [row.a, row.b].map(String);
  const between = (rows, x, y) => (rows || []).filter((row) => { const [a, b] = pairOf(row); return (a === String(x) && b === String(y)) || (a === String(y) && b === String(x)); });
  const involving = (rows, x) => (rows || []).filter((row) => pairOf(row).includes(String(x)));

  // How strong a relationship is in the five it was read in, in words: the pair's interaction in points per 100
  // possessions where the game's formula gives it (two rim protectors, the cover; its sentence says what it is), else
  // the share its sentence quotes (only inside a named five), in the game's own words (row.share) so the two never
  // round differently; the rounding here is only for a row without them.
  const tenths = (x) => { const n = Math.max(1, Math.round(Number(x) * 10)); return n >= 10 ? "all" : `about ${n} in 10`; };
  function strengthText(row, nameOf) {
    if (!row) return "";
    if (row.amount) return row.amount;
    if (row.n == null || row.read_in === "likely") return "";
    const share = row.share || tenths(row.n);
    if (row.kind === "screens") return `Sets ${share} of ${nameOf?.(row.b) ? `${nameOf(row.b)}'s` : "the handler's"} ball screens`;
    return row.kind === "share" ? `Together ${share} of the shots` : "";
  }

  // One icon, coloured by its category. Its words ride along for the tip (hover, focus or tap).
  function mark(row, data, extra = "") {
    const info = data?.kinds?.[row.kind] || {};
    const others = (row.with || []).map((id) => short(data, id)).filter(Boolean);
    const withText = row.read_in === "likely" && others.length ? `In a five with ${others.join(", ").replace(/, ([^,]*)$/, " and $1")}.` : "";
    return `<button type="button" class="fx-mark${extra}" style="--fx:${C[row.cat] || C[0]};color:${C[row.cat] || C[0]}" data-fx-tip data-fx-cat="${esc(info.category)}" data-fx-title="${esc(info.title)}" data-fx-text="${esc(row.text)}" data-fx-detail="${esc(row.detail || "")}" data-fx-amount="${esc(row.amount || "")}" data-fx-with="${esc(withText)}" data-fx-why="${esc(info.why || "")}" aria-label="${esc(`${info.category}, ${info.title}: ${row.text}${row.amount ? ` ${row.amount}.` : ""}`)}">${icon(row.kind, 15)}</button>`;
  }
  // Each kind once (the strongest), for a player's own summary.
  const distinct = (rows) => [...new Map([...rows].sort((p, q) => p.cat - q.cat || q.strength - p.strength).map((row) => [row.kind, row])).values()];

  // Your Team, one player's Fit line. Nobody picked: his own links as icons (a button: pick him). He is picked:
  // "Selected". Someone else is picked: the icons between the two, or a dash.
  function slot(data, id, picked) {
    if (!data) return `<span class="fx-wait" aria-hidden="true">···</span>`;
    const rows = data.pairs || [];
    const name = data.players?.[id]?.name || "this player";
    if (!data.players?.[id]) return "";
    if (!picked) {
      const mine = distinct(involving(rows, id));
      const icons = mine.map((row) => `<i class="fx-dot" style="--fx:${C[row.cat]};color:${C[row.cat]}" title="${esc(data.kinds?.[row.kind]?.title || "")}">${icon(row.kind, 13)}</i>`).join("");
      return `<button type="button" class="fx-pick" data-fx-pick="${esc(id)}" aria-pressed="false" aria-label="${esc(`Show ${name}'s connections`)}" title="${esc(`Show ${name}'s connections`)}">${icons || `<span class="fx-none">No named links</span>`}</button>`;
    }
    if (String(picked) === String(id)) return `<button type="button" class="fx-pick is-self" data-fx-pick="${esc(id)}" aria-pressed="true" title="Show everyone again">Selected</button>`;
    const shared = between(rows, picked, id);
    return shared.length ? `<span class="fx-marks">${shared.map((row) => mark(row, data)).join("")}</span>` : `<span class="fx-none" title="No link the game's rules name between these two">—</span>`;
  }
  const key = () => `<span class="fx-key" aria-label="Line colours">${LABELS.map((label, i) => `<span style="--fx:${C[i]};color:${C[i]}">${icon(KEY_KIND[i], 13)}${label}</span>`).join("")}</span>`;
  const roleText = (data, id) => (data?.players?.[id]?.roles || []).map((role) => role.text).join(" · ");

  // ---- A move (free agency, the Trade Room): for each named player, his role (a scouting read) and, teammate by
  // teammate, the icons between them, read in the five the two would most likely share on the roster after the move.
  // A newcomer's minutes are the game's own projection for him on the new roster (PASS 6), never his old team's role.
  // Quiet when nothing is named. `title` heads the list ("After the deal"); `none` is the quiet line.
  function moveList(data, ids, options = {}) {
    if (!data) return "";
    const rows = data.pairs || [];
    const people = ids.map(String).filter((id) => data.players?.[id]).map((id) => {
      const mates = new Map();
      for (const row of involving(rows, id)) {
        const other = pairOf(row).find((x) => x !== id);
        if (!mates.has(other)) mates.set(other, []);
        mates.get(other).push(row);
      }
      const list = [...mates.entries()].sort((p, q) => Math.min(...p[1].map((r) => r.cat)) - Math.min(...q[1].map((r) => r.cat)) || q[1].length - p[1].length);
      const role = options.roles === false ? "" : roleText(data, id);
      return `<div class="fx-move-player">${ids.length > 1 || options.names ? `<b>${esc(data.players[id].name)}</b>` : ""}${role ? `<small class="fx-move-role" title="A scouting read of his ratings and habits">${esc(role)}</small>` : ""}${list.length
        ? `<ul class="fx-move-list">${list.slice(0, options.limit || 6).map(([other, links]) => `<li><span class="fx-move-mate">${esc(short(data, other) || other)}</span><span class="fx-marks">${links.map((row) => mark(row, data)).join("")}</span></li>`).join("")}</ul>`
        : `<p class="fx-quiet">${esc(options.none || "No link the game's rules name with the players here.")}</p>`}</div>`;
    }).join("");
    return people ? `<div class="fx-move">${options.title ? `<h5 class="fx-move-head">${esc(options.title)}</h5>` : ""}${people}</div>` : "";
  }

  // ---- The tip: one floating box for every icon. Hover or focus shows it; a tap pins it until the next tap or Escape.
  let tip = null, pinned = null;
  function tipBox() {
    if (tip?.isConnected) return tip;
    tip = document.createElement("div");
    tip.className = "fx-tip";
    tip.setAttribute("role", "tooltip");
    tip.hidden = true;
    document.body.append(tip);
    return tip;
  }
  function showTip(button) {
    const box = tipBox(), d = button.dataset;
    box.innerHTML = `<b style="color:${esc(button.style.getPropertyValue("--fx"))}">${esc(d.fxCat)} · ${esc(d.fxTitle)}</b><p>${esc(d.fxText)}</p>${d.fxDetail ? `<p>${esc(d.fxDetail)}</p>` : ""}${d.fxAmount ? `<p class="fx-tip-amount">${esc(d.fxAmount)}</p>` : ""}${d.fxWith ? `<small>${esc(d.fxWith)}</small>` : ""}${d.fxWhy ? `<small>${esc(d.fxWhy)}</small>` : ""}`;
    box.hidden = false;
    const r = button.getBoundingClientRect(), w = Math.min(300, innerWidth - 16);
    box.style.width = `${w}px`;
    const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    const h = box.offsetHeight, above = r.top - h - 8;
    box.style.left = `${left}px`;
    box.style.top = `${above >= 8 ? above : r.bottom + 8}px`;
  }
  function hideTip(force = false) {
    if (!tip || (pinned && !force)) return;
    tip.hidden = true;
    if (force) { pinned?.removeAttribute("aria-expanded"); pinned = null; }
  }
  if (typeof document !== "undefined") {
    document.addEventListener("mouseover", (event) => { const b = event.target.closest?.("[data-fx-tip]"); if (b && !pinned) showTip(b); });
    document.addEventListener("mouseout", (event) => { const b = event.target.closest?.("[data-fx-tip]"); if (b && !b.contains(event.relatedTarget)) hideTip(); });
    document.addEventListener("focusin", (event) => { const b = event.target.closest?.("[data-fx-tip]"); if (b && !pinned) showTip(b); });
    document.addEventListener("focusout", (event) => { if (event.target.closest?.("[data-fx-tip]")) hideTip(); });
    document.addEventListener("click", (event) => {
      const b = event.target.closest?.("[data-fx-tip]");
      if (!b) { if (pinned && !event.target.closest?.(".fx-tip")) hideTip(true); return; }
      if (pinned === b) { hideTip(true); return; }
      pinned?.removeAttribute("aria-expanded");
      pinned = b;
      b.setAttribute("aria-expanded", "true");
      showTip(b);
    });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape" && tip && !tip.hidden) hideTip(true); });
    globalThis.addEventListener?.("scroll", () => hideTip(true), true);
  }

  // ---- The constellation. Five places (the point guard on top, the bigs at the foot); a substitute takes the place of
  // the player he replaces, so nobody jumps. One line per pair, in the colour of its first relationship, with an icon
  // for each of its relationships stacked at the middle (PASS 6.1: a pair can have several, helping and costing).
  //
  // PASS 6 (user, Dec 15): two fives at once. A five being compared (a bench preview, the five after a trade) shares
  // most of its players with the five it is compared with (yours, "Now"): each place where the two differ holds both
  // players, side by side, and the four who stay keep their places. Each five is read on its own, and the two players
  // of one place are never on the floor together, so they are never linked. Which five is read: Now ("a"), the
  // hypothetical one ("b") or both ("both": each alternative's links in his own five, no five-wide notes). A
  // relationship in both fives with a different strength shows both strengths in every view.
  //
  // PASS 6.1 (user, Dec 15): a free map. Players are dragged from the roster onto the map (onto a player: he takes that
  // place; onto open space: he joins) and off it, and moved anywhere; every drag has a button or a key too. More (or
  // fewer) than five on the map is a group: no five is read as a whole, each pair is read in the five the two would
  // most likely share (drawn from the map first), never six on the floor. Where the GM puts each player is kept per
  // save, team and map (localStorage), so a moved player stays put.
  const COURT = [[360, 78], [608, 185], [520, 364], [200, 364], [112, 185]];
  const ORDER = [0, 2, 4, 3, 1];
  // Two players in one place: across it, yours first (left at the top, above elsewhere). At the foot the two stand one
  // above the other with their names outside, so a line from the other foot never runs through the first to reach
  // the second. Offsets from the place, so a place the GM moved keeps its pair together.
  const SPLIT = [[[296, 78], [424, 78]], [[608, 126], [608, 248]], [[520, 318], [520, 410]], [[200, 318], [200, 410]], [[112, 126], [112, 248]]];
  // Open spots for a player added without a drop point (the Add button): the middle first, then the corners.
  const FREE = [[360, 228], [236, 228], [484, 228], [360, 312], [68, 60], [652, 60], [68, 404], [652, 404], [250, 140], [470, 140], [360, 420], [40, 300], [680, 300]];
  const W = 720, H = 460, NEAR = 70;
  const fiveKey = (ids) => [...ids].map(String).sort().join("|");
  const rowKey = (row) => `${row.a}|${row.b}|${row.kind}`;
  let M = null;   // the open map

  // ---- Where the GM put each player: kept per save, team and map.
  const layoutKey = () => `nbaGmFitMap:${app()?.currentSave || ""}:${M?.team || ""}:${M?.layout || ""}`;
  function loadLayout() {
    try {
      const value = JSON.parse(globalThis.localStorage?.getItem(layoutKey()) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  }
  function saveLayout() {
    try {
      if (Object.keys(M.pos).length) globalThis.localStorage?.setItem(layoutKey(), JSON.stringify(M.pos));
      else globalThis.localStorage?.removeItem(layoutKey());
    } catch { /* private mode: positions last for this window only */ }
  }
  const clampAt = ([x, y]) => [Math.round(Math.max(40, Math.min(W - 40, x))), Math.round(Math.max(40, Math.min(H - 40, y)))];

  function remember(read) {
    if (!read || !M) return;
    for (const five of [read.five, read.base_five, ...Object.values(read.swaps || {})]) if (five?.ids?.length === 5) M.fives.set(fiveKey(five.ids), five);
    if (read.group?.ids) M.groups.set(fiveKey(read.group.ids), read.group.pairs || []);
    for (const [id, row] of Object.entries(read.players || {})) M.players[id] = {...(M.players[id] || {}), ...row};
  }
  const fiveOf = (ids) => (ids?.length === 5 ? M.fives.get(fiveKey(ids)) || null : null);
  // A group: the players on the map when they are not one five.
  const inGroup = () => Array.isArray(M.group);
  const groupRows = () => (inGroup() ? M.groups.get(fiveKey(M.group)) || null : null);
  // The places where the two fives differ (indexes into the five), and the players on each side of them.
  const splits = () => (inGroup() ? [] : M.five.map((id, s) => (M.base[s] !== id ? s : -1)).filter((s) => s >= 0));
  const comparing = () => splits().length > 0;
  const altsOf = (side) => splits().map((s) => (side === "a" ? M.base[s] : M.five[s]));
  const sideOf = (id) => (comparing() ? (altsOf("a").includes(id) ? "a" : altsOf("b").includes(id) ? "b" : "") : "");
  const view = () => (comparing() ? M.view : "b");
  const shownFive = () => (view() === "a" ? M.base : view() === "b" ? M.five : null);
  const now = () => fiveOf(shownFive() || M.five);
  const ready = () => (inGroup() ? Boolean(groupRows()) || M.group.length < 2 : Boolean(fiveOf(M.five) && (!comparing() || fiveOf(M.base))));
  const onMap = () => (inGroup() ? [...M.group] : [...new Set([...M.five, ...(comparing() ? M.base : [])])]);

  // Where a player stands: where the GM put him, else his place (or his half of a shared place), else an open spot.
  const centre = (k) => M.pos[M.base[ORDER[k]]] || COURT[k];
  const shift = (k, at) => { const c = centre(k); return [c[0] + at[0] - COURT[k][0], c[1] + at[1] - COURT[k][1]]; };
  function placeOf(id) {
    if (inGroup()) return M.group.includes(id) ? {k: -1, at: M.pos[id] || courtSpot(id) || [360, 228], side: ""} : null;
    for (let k = 0; k < 5; k += 1) {
      const s = ORDER[k];
      if (M.base[s] === id && M.five[s] === id) return {k, at: M.pos[id] || COURT[k], side: ""};
      if (M.five[s] === id) return {k, at: shift(k, SPLIT[k][1]), side: "b"};
      if (M.base[s] === id && comparing()) return {k, at: shift(k, SPLIT[k][0]), side: "a"};
    }
    return null;
  }
  // A player of your five keeps his court place in a group; anyone else is given an open spot when he joins.
  function courtSpot(id) {
    const s = M.base.indexOf(id);
    return s >= 0 ? COURT[ORDER.indexOf(s)] : null;
  }
  function openSpot(except) {
    const taken = onMap().filter((id) => id !== except).map((id) => placeOf(id)?.at).filter(Boolean);
    return FREE.find((spot) => taken.every((at) => Math.hypot(at[0] - spot[0], at[1] - spot[1]) >= NEAR)) || FREE[0];
  }

  // The links to draw, each with where it is read (`in`: "a", "b" or "ab", both), its standing (`st`): "gained" (the
  // other five has it, yours does not), "lost" (yours has it, the other does not: drawn faint), "only" (between two
  // players in both fives, read in one of them only, when both are shown), and `other`: the same relationship in the
  // other five when both have it (its strength may differ).
  function rowsNow() {
    if (inGroup()) return (groupRows() || []).map((row) => ({...row, in: "g", st: ""}));
    const A = fiveOf(M.base), B = fiveOf(M.five);
    if (!comparing()) return (B?.links || []).map((row) => ({...row, in: "ab", st: ""}));
    const ka = new Map((A?.links || []).map((row) => [rowKey(row), row])), kb = new Map((B?.links || []).map((row) => [rowKey(row), row]));
    const tag = (row, from, other) => ({...row, from, ...(other ? {other: {...other, from: from === "a" ? "b" : "a"}} : {})});
    if (view() === "a") return (A?.links || []).map((row) => ({...tag(row, "a", kb.get(rowKey(row))), in: "a", st: ""}));
    if (view() === "b") return [...(B?.links || []).map((row) => ({...tag(row, "b", ka.get(rowKey(row))), in: "b", st: ka.has(rowKey(row)) ? "" : "gained"})),
      ...(A?.links || []).filter((row) => !kb.has(rowKey(row))).map((row) => ({...tag(row, "a"), in: "a", st: "lost"}))];
    const alts = new Set([...altsOf("a"), ...altsOf("b")]);
    const touches = (row) => alts.has(String(row.a)) || alts.has(String(row.b));
    return [...(A?.links || []).map((row) => ({...tag(row, "a", kb.get(rowKey(row))), in: kb.has(rowKey(row)) ? "ab" : "a", st: kb.has(rowKey(row)) || touches(row) ? "" : "only"})),
      ...(B?.links || []).filter((row) => !ka.has(rowKey(row))).map((row) => ({...tag(row, "b"), in: "b", st: touches(row) ? "" : "only"}))];
  }
  // A relationship both fives have, at a different strength.
  const changed = (row) => Boolean(row.other) && strengthText(row, (id) => short(M, id)) !== strengthText(row.other, (id) => short(M, id));

  function graph() {
    const groups = new Map();
    for (const row of rowsNow()) {
      if (M.side !== "all" && row.side !== M.side) continue;
      const [a, b] = pairOf(row), id = [a, b].sort().join("~");
      if (!groups.has(id)) {
        const p = placeOf(a), q = placeOf(b);
        if (!p || !q) continue;
        let first = p, second = q;
        if (p.k >= 0 && q.k >= 0 && (q.k - p.k + 5) % 5 > 2) [first, second] = [q, p];
        const outer = first.k >= 0 && second.k >= 0 && (second.k - first.k + 5) % 5 === 1 && !M.pos[a] && !M.pos[b];
        groups.set(id, {id, outer, from: first.at, to: second.at, ids: [a, b], list: []});
      }
      groups.get(id).list.push(row);
    }
    return [...groups.values()];
  }
  const shown = (g) => !M.picked.length || g.ids.filter((x) => M.picked.includes(x)).length === Math.min(M.picked.length, 2);
  const pairTitle = (g) => g.ids.map((id) => short(M, id)).join(" & ");

  // Where a pair's line runs and where its `count` icons sit: side by side along the line, touching, centred on its
  // middle (a long pair of fives keeps them clear of the faces: never closer than 46 to either end).
  function wireShape(g, count) {
    const [x, y] = g.from, [X, Y] = g.to, dx = X - x, dy = Y - y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    const arc = g.outer ? -12 : 0;
    const point = (t, o) => [x + t * dx + nx * (4 * t * (1 - t) * arc + o), y + t * dy + ny * (4 * t * (1 - t) * arc + o)];
    const [mx, my] = point(.5, 0), span = (count - 1) * 27;
    const half = Math.min(span / 2, Math.max(0, L / 2 - 46));
    const spots = Array.from({length: count}, (_, i) => {
      const off = count === 1 ? 0 : -half + (2 * half) * (i / (count - 1));
      return `translate(${(mx + ux * off).toFixed(1)} ${(my + uy * off).toFixed(1)})`;
    });
    return {line: `M${point(0, 0)} Q${point(.5, arc)} ${point(1, 0)}`, spots};
  }

  // One line per pair, in its first relationship's colour; its icons stacked at the middle, one per relationship.
  function wire(g) {
    const kinds = [...new Map([...g.list].sort((p, q) => p.cat - q.cat || q.strength - p.strength).map((row) => [row.kind, row])).values()];
    const lead = kinds[0], all = (rows, st) => rows.length && rows.every((row) => row.st === st);
    const ghost = all(g.list, "lost") ? " is-lost" : all(g.list, "only") ? " is-only" : "";
    const {line, spots} = wireShape(g, kinds.length);
    const stroke = `<path class="fx-stroke${ghost}" d="${line}" stroke="${C[lead.cat]}" stroke-width="3.1"${ghost === " is-lost" ? ` stroke-dasharray="2 7"` : DASH[lead.cat] ? ` stroke-dasharray="${DASH[lead.cat]}"` : ""}/>`;
    const badges = kinds.map((row, i) => {
      const rows = g.list.filter((r) => r.kind === row.kind);
      const st = rows.every((r) => r.st === "lost") ? "lost" : rows.some((r) => r.st === "gained") ? "gained" : rows.every((r) => r.st === "only") ? "only" : "";
      const flag = st === "gained" ? `<g class="fx-flag"><circle cx="11" cy="-11" r="6.5"/><path d="M8 -11h6M11 -14v6"/></g>` : st === "lost" ? `<g class="fx-flag is-lost"><circle cx="11" cy="-11" r="6.5"/><path d="M8 -11h6"/></g>` : "";
      const moved = !st && rows.some(changed) ? `<g class="fx-flag is-changed"><circle cx="11" cy="-11" r="6.5"/><path d="M8.2 -13h5.6M11 -15.8v5.6M8.2 -7.6h5.6"/></g>` : "";
      return `<g class="fx-badge-wrap${st ? ` is-${st}` : ""}" transform="${spots[i]}" color="${C[row.cat]}"><circle class="fx-badge" r="14" stroke="${C[row.cat]}" stroke-width="1.2"/><g transform="translate(-8.5 -8.5) scale(.71)" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="${PATH[row.kind]}"/></g>${flag}${moved}</g>`;
    }).join("");
    const label = `${pairTitle(g)}: ${kinds.map((row) => `${M.kinds[row.kind]?.title || ""}${g.list.some((r) => r.kind === row.kind && !r.st && changed(r)) ? " (another strength in the other five)" : ""}`).join(", ")}`;
    return `<g class="fx-wire" role="button" tabindex="0" data-fx-wire="${esc(g.id)}" aria-label="${esc(label)}"><path d="${line}" stroke="var(--fx-under)" stroke-width="8"/>${stroke}<path d="${line}" stroke="transparent" stroke-width="28"/>${badges}</g>`;
  }

  function node(id) {
    const place = placeOf(id);
    if (!place) return "";
    const [x, y] = place.at, j = place.k, p = M.players[id] || {}, row = M.rows[id] || {};
    const beside = (j === 2 || j === 3) && Boolean(place.side) && !M.pos[M.base[ORDER[j]]];
    const down = !beside && y > 250, off = beside ? (j === 2 ? 44 : -44) : j === 1 && !M.pos[id] ? 15 : j === 4 && !M.pos[id] ? -15 : 0;
    // An inline style: the stylesheet centres every label, which a text-anchor attribute cannot overrule.
    const anchor = beside ? ` style="text-anchor:${j === 2 ? "start" : "end"}"` : "";
    const nameY = beside ? -1 : down ? 55 : -55, posY = beside ? 17 : down ? 74 : -37;
    const initials = String(p.name || "").split(" ").map((s) => s[0] || "").join("").slice(0, 3);
    const url = p.headshot_url || row.headshot_url;
    const face = url ? `<image href="${esc(url)}" x="-26" y="-26" width="52" height="52" clip-path="url(#fx-face)" preserveAspectRatio="xMidYMin slice"/>` : `<text class="fx-initial" y="6">${esc(initials)}</text>`;
    // His minutes in the five on show: before the move on "Now", after it otherwise.
    const mins = Number(view() === "a" && M.before?.[id]?.plan ? M.before[id].plan.minutes : p.minutes) || 0;
    const minutes = mins > 0 ? ` · ${Math.round(mins)} min` : "";
    const pos = typeof compactPos === "function" ? compactPos(p.position) : (p.position || "");
    const side = place.side, ghost = side && view() !== "both" && side !== view();
    const what = side ? (ghost ? `Read ${p.name || ""}'s five` : view() === "both" ? `Read only ${p.name || ""}'s five` : "Show both fives") : `Select ${p.name || ""}`;
    const keys = side === "a" ? "" : ". Arrow keys move him, Delete takes him off the map";
    return `<g transform="translate(${x} ${y})" class="fx-node${side ? ` is-alt is-${side}` : ""}${ghost ? " is-ghost" : ""}" tabindex="0" role="button" data-fx-node="${esc(id)}" aria-label="${esc(what + keys)}"><rect x="${beside ? (j === 2 ? -36 : -160) : -62}" y="${beside ? -36 : down ? -32 : -74}" width="${beside ? 196 : 124}" height="${beside ? 72 : 110}" fill="transparent"/><circle class="fx-ring" r="32"/><circle class="fx-face" r="26"/>${face}<text class="fx-surname" x="${off}" y="${nameY}"${anchor}>${esc(p.short || p.name || "")}</text><text class="fx-pos" x="${off}" y="${posY}"${anchor}>${esc(pos + minutes)}</text></g>`;
  }

  // ---- The panel: a line or a pair inspected, one player picked (his role and his links), a group of picks (the links
  // among them), or the five (what changes against yours, its standout notes); with both fives shown, each
  // alternative's links in his own five and nothing said about a five as a whole; with a group on the map, its pairs.
  const names = (list) => list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0] || "";
  const altNames = (side) => names(altsOf(side).map((id) => short(M, id)));
  const label = (side) => (side === "a" ? M.labels.a : M.labels.b);
  const nowName = () => M.labels.now;
  const inFive = (row) => (!comparing() || view() !== "both" ? "" : row.in === "a" ? `With ${altNames("a")}` : row.in === "b" ? `With ${altNames("b")}` : "In both fives");
  // A group's pair: the five it is read in (yours, when the two are in it; else the five the two would most likely share).
  function withLine(row) {
    if (row.in !== "g" || !row.with?.length) return "";
    if (row.read_in === "five" && fiveKey([row.a, row.b, ...row.with]) === fiveKey(M.base)) return `In ${nowName().toLowerCase()}`;
    return `In a five with ${names(row.with.map((id) => short(M, id)))}`;
  }
  // Its strength in the five read and, when the other five has it too at another strength, both, each named.
  const nameOf = (id) => short(M, id);
  const strength = (row) => strengthText(row, nameOf);
  const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);
  // The second strength says only what differs when the words around the number are the same ("about 6 in 10").
  const NUMBER = /^(.*?)(about \d+(?:\.\d+)? (?:in 10|points?)|under 1 point|\ball\b)(.*)$/;
  function tail(first, second) {
    const x = NUMBER.exec(first), y = NUMBER.exec(second);
    return x && y && x[1].toLowerCase() === y[1].toLowerCase() && x[3] === y[3] ? y[2] : lower(second);
  }
  function amountLine(row) {
    if (changed(row)) {
      const [[fa, ta], [fb, tb]] = [[row.from, strength(row)], [row.other.from, strength(row.other)]].sort((p, q) => (p[0] === "a" ? -1 : 1) - (q[0] === "a" ? -1 : 1));
      return `<p class="fx-amount is-changed"><span class="fx-amount-label">${esc(label(fa))}:</span> ${esc(lower(ta))}<span class="fx-amount-sep" aria-hidden="true"> · </span><span class="fx-amount-label">${esc(label(fb))}:</span> ${esc(tail(ta, tb))}</p>`;
    }
    return row.amount ? `<p class="fx-amount">${esc(row.amount)}</p>` : "";
  }
  const item = (row, {where: say = true} = {}) => {
    const tag = row.st === "gained" ? `<em class="fx-tag is-gained">New</em>` : row.st === "lost" ? `<em class="fx-tag is-lost">Gone</em>` : "";
    const where = say ? inFive(row) || withLine(row) : "";
    return `<div class="fx-item${row.st ? ` is-${row.st}` : ""}"><b style="color:${C[row.cat]}">${icon(row.kind, 18)}${esc(LABELS[row.cat])} · ${esc(M.kinds[row.kind]?.title || "")}${tag}</b><p>${esc(row.text)}</p>${row.detail ? `<p class="fx-sub">${esc(row.detail)}</p>` : ""}${amountLine(row)}${where ? `<p class="fx-sub">${esc(where)}</p>` : ""}</div>`;
  };
  // The same, short (both fives side by side): the sentence, its strength; the detail on hover.
  const brief = (row) => `<div class="fx-item is-brief${row.st ? ` is-${row.st}` : ""}"${row.detail ? ` title="${esc(row.detail)}"` : ""}><p><span style="color:${C[row.cat]}">${icon(row.kind, 15)}</span>${esc(row.text)}</p>${amountLine(row).replace("fx-amount", "fx-amount fx-sub")}${row.st === "only" ? `<p class="fx-sub">${esc(inFive(row))}</p>` : ""}</div>`;
  const sideWord = () => SIDES.find(([id]) => id === M.side)[1];
  // A player's role in the five read: the read's own words for the five it was asked about (the coach's projection
  // after a move, the plan in Your Team); a preview moves him in or out of the five, never his minutes.
  function roleOf(id, side = sideOf(id) || "b") {
    const p = M.players[id] || {}, five = side === "a" ? M.base : M.five;
    if (side === "a" && M.before?.[id]?.plan) return M.before[id].plan.text;
    if (p.leaving) return p.plan?.text || "";
    const mins = Number(side === "a" && M.before?.[id] ? M.before[id].plan.minutes : p.minutes) || 0;
    if (!inGroup() && five.includes(id)) return mins >= .5 ? `Starts, about ${Math.round(mins)} min` : "Starts in this five, no minutes planned";
    if (inGroup() && M.base.includes(id)) return mins >= .5 ? `Starts, about ${Math.round(mins)} min` : "Starts, no minutes planned";
    return mins >= .5 ? `Bench, about ${Math.round(mins)} min` : "Out of the rotation";
  }
  // The five read, by name, when two fives are on the map (a share of its screens or shots belongs to that five).
  const fiveLine = (ids) => `<p class="fx-five">${ids.map((id) => esc(short(M, id))).join(" · ")}</p>`;
  // What the five on show is called: Now (the five as it is) or a hypothetical one (a preview, the five after a move).
  function fiveTitle() {
    const named = (text) => ({caps: "Hypothetical", title: `${text}${/hypothetical/i.test(text) ? "" : " (hypothetical)"}`});
    const now = {caps: "Now", title: `Now: ${nowName().toLowerCase()}`};
    if (view() === "a") return now;
    // A move that leaves the five as it is: the same five, after the move (its bench and minutes change).
    if (!comparing()) return M.swapped ? named(M.labels.b) : M.move && M.labels.plain ? named(M.labels.plain) : now;
    // The five the map opened on (the five after a deal) keeps its name; a five the GM made names its swap.
    const opened = fiveKey(M.five) === fiveKey(M.start) && M.start.join() === M.five.join();
    return (!M.labels.b || M.labels.b === "Hypothetical" || !opened) ? {caps: "Hypothetical", title: `Hypothetical: ${altNames("b")} for ${altNames("a")}`} : named(M.labels.b);
  }

  function fivePanel(vis) {
    const shownIds = shownFive() || M.five, five = now(), notes = five?.notes || {};
    const list = [...(M.side !== "def" ? notes.off || [] : []), ...(M.side !== "off" ? notes.def || [] : [])];
    const head = fiveTitle();
    // Against your five: what the five changes (three-point threat against creation, who carries the shots), then the
    // links it gains, loses and changes (both strengths named).
    let changes = "";
    if ((comparing() && view() === "b") || (!comparing() && M.swapped)) {
      const moved = M.side !== "def" ? five?.change || [] : [];
      const gained = vis.filter((row) => row.st === "gained"), lost = vis.filter((row) => row.st === "lost"), diff = vis.filter((row) => !row.st && changed(row));
      const block = (title, rows) => rows.length ? `<div class="fx-group"><div class="fx-caps">${title}</div>${rows.map(item).join("")}</div>` : "";
      changes = (moved.length ? `<div class="fx-change"><div class="fx-caps">Compared with ${esc(nowName().toLowerCase())}</div>${moved.map((row) => `<p title="${esc(row.why || "")}">${esc(row.text)}</p>${row.detail ? `<p class="fx-sub">${esc(row.detail)}</p>` : ""}`).join("")}</div>` : "")
        + block("Gained", gained) + block("Lost", lost) + block("Another strength than now", diff);
    }
    // Now: its own relationships, each with the hypothetical five's strength beside it when that differs.
    const own = view() === "a" && comparing() ? vis.filter((row) => changed(row)) : [];
    const shift = own.length ? `<div class="fx-group"><div class="fx-caps">Another strength in the other five</div>${own.map(item).join("")}</div>` : "";
    const quiet = vis.some((row) => row.st !== "lost") ? "" : `<p class="fx-quiet">No link the game's rules name in this five.</p>`;
    return `<div class="fx-caps">${esc(head.caps)} · ${sideWord()}</div><h3>${esc(head.title)}</h3>${comparing() ? fiveLine(shownIds) : ""}${changes}${shift}${list.map((note) => `<p title="${esc(note.why || "")}">${esc(note.text)}</p>`).join("")}${quiet}`;
  }

  function bothPanel(vis) {
    const common = M.five.filter((id) => M.base.includes(id));
    const block = (side) => {
      const alts = altsOf(side), rows = vis.filter((row) => row.in === side && (alts.includes(String(row.a)) || alts.includes(String(row.b))));
      const who = alts.map((id) => `<span class="fx-alt-name"><b>${esc(M.players[id]?.name || "")}</b><small>${esc(roleOf(id, side))}</small></span>`).join("");
      return `<div class="fx-side"><div class="fx-caps">${esc(label(side))}</div>${who}${rows.map(brief).join("") || `<p class="fx-quiet">No link the game's rules name with these four.</p>`}</div>`;
    };
    const only = vis.filter((row) => row.st === "only"), diff = vis.filter((row) => row.in === "ab" && changed(row));
    const twin = (row) => `<div class="fx-item is-brief is-changed"><p><span style="color:${C[row.cat]}">${icon(row.kind, 15)}</span>${esc(`${short(M, row.a)} & ${short(M, row.b)}`)} · ${esc(M.kinds[row.kind]?.title || "")}</p>${amountLine(row)}</div>`;
    return `<div class="fx-caps">Compare · ${sideWord()}</div><h3>${esc(altNames("a"))} or ${esc(altNames("b"))}</h3><p class="fx-sub">With ${esc(names(common.map((id) => short(M, id))))}. Each five read on its own.</p>${block("a")}${block("b")}${diff.length ? `<div class="fx-side"><div class="fx-caps">In both fives, at another strength</div>${diff.map(twin).join("")}</div>` : ""}${only.length ? `<div class="fx-side"><div class="fx-caps">Between the others, in one five only</div>${only.map(brief).join("")}</div>` : ""}`;
  }

  function groupPanel(vis) {
    const n = M.group.length, count = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"][n] || String(n);
    const quiet = groupRows() ? (vis.length ? "" : `<p class="fx-quiet">No link the game's rules name between these players.</p>`) : `<p class="fx-quiet">Reading…</p>`;
    // The pairs your current five holds are read in it, under one heading; every other pair names its own five.
    const mine = (row) => row.read_in === "five" && row.with?.length && fiveKey([row.a, row.b, ...row.with]) === fiveKey(M.base);
    const held = vis.filter(mine), rest = vis.filter((row) => !mine(row));
    const block = (title, rows, where) => rows.length ? `<div class="fx-group"><div class="fx-caps">${esc(title)}</div>${rows.map((row) => item(row, {where})).join("")}</div>` : "";
    return `<div class="fx-caps">Group · ${sideWord()}</div><h3>${esc(count)} player${n === 1 ? "" : "s"} on the map</h3><p class="fx-sub">${n > 5 ? "More than five" : "Fewer than five"}: no five is read as a whole. Each pair is read in the five the two would most likely share, from the players here first.</p>${block(`In ${nowName().toLowerCase()}`, held, false)}${block("Each in its own five", rest, true)}${quiet}`;
  }

  function panel(groups, current) {
    if (current) return `<div class="fx-caps">Pair · ${sideWord()}</div><h3>${esc(pairTitle(current))}</h3>${current.list.map(item).join("")}<p class="fx-why">${esc([...new Set(current.list.map((row) => M.kinds[row.kind]?.why))].join(" "))}</p>`;
    const vis = groups.filter(shown).flatMap((g) => g.list);
    if (M.picked.length === 1) {
      const id = M.picked[0], roles = M.players[id]?.roles || [];
      const role = roleOf(id, view() === "a" ? "a" : "b");
      const plan = role ? `<p class="fx-plan" title="${esc(M.projection?.why || "")}">${esc(role)}</p>` : "";
      const scout = roles.length ? `<div class="fx-caps">Scouting read · his ratings and habits</div><ul class="fx-roles">${roles.map((r) => `<li>${esc(r.text)}</li>`).join("")}</ul>` : "";
      const off = sideOf(id) === "a" ? "" : `<button type="button" class="fx-take" data-fx-remove="${esc(id)}">Take off the map</button>`;
      return `<div class="fx-caps">Connections · ${sideWord()}</div><h3>${esc(M.players[id]?.name || "")}</h3>${plan}${scout}${vis.map(item).join("") || `<p class="fx-quiet">No link the game's rules name with ${inGroup() ? "these players" : "this five"}.</p>`}${off}`;
    }
    if (M.picked.length > 1) {
      const title = M.picked.length === 2 ? "This pair" : M.picked.length === 3 ? "This trio" : "This group";
      return `<div class="fx-caps">${title} · ${sideWord()}</div><h3>${esc(M.picked.map((id) => short(M, id)).join(", "))}</h3>${vis.map(item).join("") || `<p class="fx-quiet">No link the game's rules name between them.</p>`}`;
    }
    if (inGroup()) return groupPanel(vis);
    return comparing() && view() === "both" ? bothPanel(vis) : fivePanel(vis);
  }

  function paint() {
    const root = M?.root;
    if (!root?.isConnected) return;
    const groups = graph(), current = groups.find((g) => g.id === (M.hover || M.locked)) || null;
    root.querySelectorAll("[data-fx-wire]").forEach((w) => {
      const g = groups.find((d) => d.id === w.dataset.fxWire), ok = Boolean(g) && shown(g);
      w.classList.toggle("is-quiet", !ok);
      w.classList.toggle("is-faint", ok && Boolean(current) && current !== g);
      w.classList.toggle("is-lit", current === g);
      w.setAttribute("aria-pressed", String(g?.id === M.locked));
      w.style.pointerEvents = ok ? "auto" : "none";
      w.setAttribute("tabindex", ok ? "0" : "-1");
    });
    root.querySelectorAll("[data-fx-node]").forEach((n) => {
      const id = n.dataset.fxNode, on = M.picked.includes(id);
      n.classList.toggle("is-picked", on);
      n.classList.toggle("is-bright", Boolean(current) && current.ids.includes(id));
      n.classList.toggle("is-low", current ? !current.ids.includes(id) : M.picked.length > 1 && !on);
      n.setAttribute("aria-pressed", String(on || (sideOf(id) !== "" && view() === sideOf(id))));
    });
    root.querySelector(".fx-insight").innerHTML = panel(groups, current);
    const clear = root.querySelector("[data-fx-clear]");
    if (clear) clear.disabled = !M.picked.length && !M.locked;
  }

  // The roster under the map: everyone not on it. A tap tries him in for the starter named in the menu (a five) or
  // adds him (a group); "+" adds him beside the five; he can also be dragged onto a player or open space.
  function benchMarkup() {
    // A five's bench keeps the starter a preview took out, so he can go back in.
    const here = new Set(inGroup() ? M.group : M.five);
    const bench = M.ids.filter((id) => !here.has(id));
    const options = M.five.map((id) => `<option value="${esc(id)}"${id === M.focus ? " selected" : ""}>${esc(M.players[id]?.name || id)}</option>`).join("");
    const chip = (id) => {
      const row = M.rows[id] || {}, p = M.players[id] || {};
      const face = typeof playerHeadshotMarkup === "function" ? playerHeadshotMarkup({...row, headshot_url: row.headshot_url || p.headshot_url, name: row.name || p.name, id}, "fx-bench-face") : "";
      const mins = Number(p.minutes) > 0 ? `${Math.round(Number(p.minutes))}` : "—";
      const fresh = M.fresh.includes(id) ? `<i class="fx-new" title="Joins in the deal">New</i>` : "";
      const tip = inGroup() ? `${p.name || ""}: ${roleOf(id) || ""}. Add him to the map` : `${p.name || ""}: ${roleOf(id) || ""}. Try him in for ${M.players[M.focus]?.name || ""}`;
      const add = inGroup() ? "" : `<button type="button" class="fx-add" data-fx-add="${esc(id)}" aria-label="${esc(`Add ${p.name || ""} to the map`)}" title="Add him to the map beside the five">+</button>`;
      return `<span class="fx-chip"><button type="button" class="fx-in" data-fx-in="${esc(id)}" title="${esc(tip)}">${face}<span>${esc(p.short || p.name || id)}${fresh}</span><small>${esc(mins)}</small></button>${add}</span>`;
    };
    const minutes = M.projection?.label ? `<span class="fx-minutes" title="${esc(M.projection.why || "")}">Minutes: ${esc(M.projection.label.charAt(0).toLowerCase() + M.projection.label.slice(1))}</span>` : "";
    const lead = inGroup() ? `<span>Add to the map:</span>` : `<label>Try <select class="fx-out" data-fx-out aria-label="Starter to take out">${options}</select> out, in:</label>`;
    const reset = (inGroup() || fiveKey(M.five) !== fiveKey(M.start) || M.five.join() !== M.start.join()) ? "" : " disabled";
    return `<div class="fx-bench-tools">${lead}${minutes}<span class="fx-tools"><button type="button" data-fx-undo${M.history.length ? "" : " disabled"}>Undo</button><button type="button" data-fx-reset${reset}>Reset</button><button type="button" data-fx-layout${Object.keys(M.pos).length ? "" : " disabled"} title="Put every player back in his own place">Reset layout</button></span></div><div class="fx-bench" data-fx-bench>${bench.map(chip).join("") || `<span class="fx-quiet">No one else is available.</span>`}</div><p class="fx-note">${esc(M.note)}</p>`;
  }

  // Which five is read: Now, both, the hypothetical one. Shown only while two fives are on the map.
  function viewsMarkup() {
    if (!comparing()) return "";
    const opts = [["a", M.labels.a], ["both", "Both"], ["b", M.labels.b]];
    return `<span class="fx-views" role="group" aria-label="Which five">${opts.map(([id, text]) => `<button type="button" data-fx-view="${id}" aria-pressed="${view() === id}">${esc(text)}</button>`).join("")}</span>`;
  }

  function draw() {
    const root = M?.root;
    if (!root?.isConnected) return;
    M.hover = M.locked = "";
    root.dataset.side = M.side;
    root.dataset.view = comparing() ? view() : inGroup() ? "group" : "";
    root.querySelectorAll("[data-fx-side]").forEach((b) => { const on = b.dataset.fxSide === M.side; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
    root.querySelector(".fx-views-slot").innerHTML = viewsMarkup();
    const groups = graph();
    const sky = root.querySelector(".fx-sky");
    sky.classList.toggle("is-waiting", !ready());
    // Lines under the people; a player who is not in the five read is drawn first, under the others.
    const hidden = (id) => Number(placeOf(id)?.side !== "" && view() !== "both" && placeOf(id)?.side !== view());
    const order = onMap().sort((p, q) => hidden(q) - hidden(p));
    sky.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="${inGroup() ? "Who does what for whom among these players" : "Who does what for whom in this five"}"><defs><clipPath id="fx-face"><circle r="26"/></clipPath><pattern id="fx-grid" width="23" height="23" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#a5b6fa" opacity=".09"/></pattern></defs><rect class="fx-ground" width="${W}" height="${H}" fill="url(#fx-grid)"/>${splitMarks()}${groups.map(wire).join("")}${order.map(node).join("")}</svg>`;
    root.querySelector(".fx-bench-wrap").innerHTML = benchMarkup();
    paint();
  }
  // A shared place is one place: a faint oval holds its two players.
  function splitMarks() {
    return splits().map((s) => {
      const k = ORDER.indexOf(s), [x1, y1] = shift(k, SPLIT[k][0]), [x2, y2] = shift(k, SPLIT[k][1]), cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, w = Math.abs(x2 - x1) / 2 + 44, h = Math.abs(y2 - y1) / 2 + 44;
      return `<ellipse class="fx-place" cx="${cx}" cy="${cy}" rx="${w}" ry="${h}"/>`;
    }).join("");
  }

  // The read a group needs: every pair inside it, each in its own likely five. Asked with the map's own request (the
  // roster, minutes, team or move it was opened with), so nothing about the five on show changes.
  function groupRequest(ids) {
    const r = M.read || {};
    const base = {...(M.request || {})};
    if (!M.request) {
      if (M.foreign && M.team) base.team = M.team;
      if (r.without?.length) base.without = r.without;
      if (r.adding?.length) base.adding = r.adding;
      base.ids = M.ids;
      if (r.projection?.source === "shown") base.minutes = Object.fromEntries(M.ids.map((id) => [id, Number(M.players[id]?.minutes) || 0]));
    }
    return {...base, group: ids, swaps: false};
  }
  async function ensure() {
    if (ready()) return;
    const mine = M;
    if (inGroup()) {
      const ask = [...M.group];
      try {
        const data = await load(groupRequest(ask));
        if (M !== mine) return;
        remember(data);
        if (data) M.groups.set(fiveKey(ask), data.group?.pairs || []);
      } catch (error) {
        if (M === mine) { M.groups.set(fiveKey(ask), []); globalThis.showToast?.(error.message || "Could not read these players.", true); }
      }
      if (M === mine && inGroup() && fiveKey(M.group) === fiveKey(ask)) draw();
      return;
    }
    const ask = M.five;
    try {
      const data = await mine.fetch(ask, M.base);
      if (M !== mine) return;   // closed or reopened while it loaded: the answer belongs to the old window
      remember(data);
    } catch (error) {
      if (M === mine) globalThis.showToast?.(error.message || "Could not read that five.", true);
    }
    if (M === mine && M.five === ask) draw();
  }

  const snapshot = () => ({five: M.five, group: M.group, focus: M.focus, picked: M.picked, view: M.view});
  // The map holds exactly five again: they are a five (read as one, against yours).
  function settle() {
    if (inGroup() && M.group.length === 5) {
      M.five = align(M.base, M.group);
      M.group = null;
      M.focus = M.five.includes(M.focus) ? M.focus : M.five[0];
      M.view = "b";
    }
    M.swapped = !inGroup() && fiveKey(M.five) !== fiveKey(M.base);
    M.picked = M.picked.filter((id) => onMap().includes(id));
  }
  function swap(out, inn) {
    if (!M || !M.five.includes(out) || M.five.includes(inn) || inGroup()) return;
    M.history.push(snapshot());
    // A player in both fives keeps his own place (review, Dec 15: the displaced starter came back in a second place).
    M.five = align(M.base, M.five.map((id) => (id === out ? inn : id)));
    M.focus = inn;
    M.picked = M.picked.filter((id) => id !== out && !sideOf(id));
    M.swapped = fiveKey(M.five) !== fiveKey(M.base);
    // A new comparison reads the new five; putting your own player back reads yours.
    M.view = "b";
    draw();
    ensure();
  }
  // Onto open space (or the Add button): he joins the players on the map, who become a group.
  const holds = (id) => (inGroup() ? M.group : M.five).includes(id);
  function addToMap(id, at) {
    if (!M || holds(id) || !M.ids.includes(id)) return;
    M.history.push(snapshot());
    M.group = [...(inGroup() ? M.group : M.five), id];
    M.pos[id] = clampAt(at || openSpot(id));
    saveLayout();
    settle();
    draw();
    ensure();
  }
  // Off the map (dragged out, Delete, or the panel's button). A player of your five in a comparison who is not in the
  // five read stays: he is "Now", not a choice.
  function removeFromMap(id) {
    if (!M || !onMap().includes(id) || sideOf(id) === "a") return;
    M.history.push(snapshot());
    M.group = (inGroup() ? M.group : M.five).filter((x) => x !== id);
    settle();
    draw();
    ensure();
  }
  // Onto a player: he takes that place.
  function replaceOnMap(target, id) {
    if (!M || holds(id) || !M.ids.includes(id)) return;
    if (!inGroup()) {
      const slot = M.base.indexOf(target) >= 0 && !M.five.includes(target) ? M.base.indexOf(target) : M.five.indexOf(target);
      if (slot >= 0) swap(M.five[slot], id);
      return;
    }
    if (!M.group.includes(target)) return;
    M.history.push(snapshot());
    M.pos[id] = clampAt(placeOf(target)?.at || openSpot(id));
    M.group = M.group.map((x) => (x === target ? id : x));
    saveLayout();
    settle();
    draw();
    ensure();
  }
  // Moved: he stays where he is put. One of two players sharing a place moves the place with him.
  function setAt(id, at) {
    const place = placeOf(id);
    if (!place) return;
    if (place.side && place.k >= 0) {
      const k = place.k, off = SPLIT[k][place.side === "a" ? 0 : 1];
      M.pos[M.base[ORDER[k]]] = clampAt([at[0] - (off[0] - COURT[k][0]), at[1] - (off[1] - COURT[k][1])]);
    } else {
      M.pos[id] = clampAt(at);
    }
    saveLayout();
  }

  function setView(next) {
    if (!comparing() || !["a", "b", "both"].includes(next)) return;
    M.view = next;
    M.picked = M.picked.filter((id) => !sideOf(id));
    draw();
  }

  // ---- Dragging: a player on the map (move him; out of the map takes him off) or one from the roster (onto a player:
  // he takes that place; onto open space: he joins). A press that does not move is a tap.
  let drag = null;
  const cssId = (id) => (globalThis.CSS?.escape ? globalThis.CSS.escape(id) : String(id).replace(/["\\]/g, "\\$&"));
  function svgAt(clientX, clientY) {
    const svg = M?.root?.querySelector(".fx-sky svg"), m = svg?.getScreenCTM?.();
    if (!m) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  }
  function insideSky(clientX, clientY) {
    const r = M?.root?.querySelector(".fx-sky")?.getBoundingClientRect?.();
    return Boolean(r) && clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  }
  function nodeAt(at, except) {
    let best = null, gap = 38;
    for (const id of onMap()) {
      if (id === except) continue;
      const p = placeOf(id)?.at;
      const d = p ? Math.hypot(p[0] - at[0], p[1] - at[1]) : Infinity;
      if (d < gap) { gap = d; best = id; }
    }
    return best;
  }
  // While a player is dragged, his lines and their icons follow him. The pairs are read once, when the drag starts; a
  // frame only moves what is already drawn, and the map is drawn properly again when he is let go.
  function followStart(d) {
    const at = placeOf(d.id)?.at;
    d.wires = !at ? [] : graph().filter((g) => g.ids.includes(d.id)).map((g) => {
      const el = M.root.querySelector(`[data-fx-wire="${cssId(g.id)}"]`);
      return el && {g: {...g, outer: false}, end: g.from[0] === at[0] && g.from[1] === at[1] ? "from" : "to",
        paths: [...el.querySelectorAll(":scope > path")], icons: [...el.querySelectorAll(":scope > .fx-badge-wrap")]};
    }).filter(Boolean);
  }
  function follow(d, at) {
    d.to = at;
    if (d.frame || !d.wires?.length) return;
    d.frame = requestAnimationFrame(() => {
      d.frame = 0;
      for (const w of d.wires) {
        w.g[w.end] = d.to;
        const {line, spots} = wireShape(w.g, w.icons.length);
        w.paths.forEach((path) => path.setAttribute("d", line));
        w.icons.forEach((icon, i) => icon.setAttribute("transform", spots[i]));
      }
    });
  }
  function dragStart(event) {
    if (!M || event.button !== 0 || drag) return;
    const n = event.target.closest?.("[data-fx-node]"), c = event.target.closest?.("[data-fx-in]");
    if (!n && !c) return;
    drag = {kind: n ? "node" : "chip", id: (n || c).dataset[n ? "fxNode" : "fxIn"], el: n || c, x: event.clientX, y: event.clientY, moved: false, ghost: null};
  }
  function dragMove(event) {
    if (!drag) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    if (!drag.moved) {
      drag.moved = true;
      M.root.classList.add("is-dragging");
      if (drag.kind === "chip") {
        drag.ghost = document.createElement("div");
        drag.ghost.className = "fx-drag-ghost";
        drag.ghost.textContent = M.players[drag.id]?.short || M.players[drag.id]?.name || "";
        document.body.append(drag.ghost);
      } else {
        drag.el.classList.add("is-moving");
        followStart(drag);
      }
    }
    event.preventDefault();
    const at = svgAt(event.clientX, event.clientY), inside = insideSky(event.clientX, event.clientY);
    if (drag.kind === "node" && at) {
      const to = clampAt(at);
      drag.el.setAttribute("transform", `translate(${to.join(" ")})`);
      follow(drag, to);
    }
    if (drag.ghost) { drag.ghost.style.left = `${event.clientX + 12}px`; drag.ghost.style.top = `${event.clientY + 10}px`; }
    const target = inside && at ? nodeAt(at, drag.id) : null;
    M.root.querySelectorAll(".fx-node.is-target").forEach((el) => el.classList.remove("is-target"));
    if (target && drag.kind === "chip") M.root.querySelector(`[data-fx-node="${cssId(target)}"]`)?.classList.add("is-target");
    M.root.classList.toggle("is-off", drag.kind === "node" && !inside);
    M.root.querySelector(".fx-sky")?.classList.toggle("is-drop", drag.kind === "chip" && inside && !target);
  }
  function dragEnd(event) {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.frame) cancelAnimationFrame(d.frame);
    d.ghost?.remove();
    M.root?.classList.remove("is-dragging", "is-off");
    M.root?.querySelector(".fx-sky")?.classList.remove("is-drop");
    if (!d.moved || event.type === "pointercancel") { if (d.moved) draw(); return; }
    M.justDragged = Date.now();
    const at = svgAt(event.clientX, event.clientY), inside = insideSky(event.clientX, event.clientY);
    if (d.kind === "node") {
      if (!inside) { removeFromMap(d.id); if (onMap().includes(d.id)) draw(); return; }
      if (at) setAt(d.id, at);
      draw();
      return;
    }
    if (!inside || !at) return;
    const target = nodeAt(at, d.id);
    if (target) replaceOnMap(target, d.id);
    else addToMap(d.id, at);
  }

  function wire_(root) {
    root.addEventListener("click", (event) => {
      if (M.justDragged && Date.now() - M.justDragged < 400) { M.justDragged = 0; return; }
      const t = event.target;
      const n = t.closest("[data-fx-node]");
      if (n) { pick(n.dataset.fxNode); return; }
      const w = t.closest("[data-fx-wire]");
      if (w) { M.hover = ""; M.locked = M.locked === w.dataset.fxWire ? "" : w.dataset.fxWire; paint(); return; }
      const s = t.closest("[data-fx-side]");
      if (s) { M.side = s.dataset.fxSide; draw(); return; }
      const v = t.closest("[data-fx-view]");
      if (v) { setView(v.dataset.fxView); return; }
      const add = t.closest("[data-fx-add]");
      if (add) { addToMap(add.dataset.fxAdd, null); return; }
      const off = t.closest("[data-fx-remove]");
      if (off) { removeFromMap(off.dataset.fxRemove); return; }
      const i = t.closest("[data-fx-in]");
      if (i) { if (inGroup()) addToMap(i.dataset.fxIn, null); else swap(M.focus, i.dataset.fxIn); return; }
      if (t.closest("[data-fx-undo]") && M.history.length) { Object.assign(M, M.history.pop()); settle(); draw(); ensure(); return; }
      if (t.closest("[data-fx-reset]")) { M.five = [...M.start]; M.group = null; M.focus = M.start[0]; M.history = []; M.picked = []; M.view = "b"; M.swapped = fiveKey(M.five) !== fiveKey(M.base); draw(); ensure(); return; }
      if (t.closest("[data-fx-layout]")) { M.pos = {}; saveLayout(); draw(); return; }
      if (t.closest("[data-fx-clear]")) { M.picked = []; M.locked = M.hover = ""; paint(); }
    });
    root.addEventListener("keydown", (event) => {
      const target = event.target.closest?.("[data-fx-node], [data-fx-wire]");
      if (target && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); target.dispatchEvent(new MouseEvent("click", {bubbles: true})); return; }
      const id = event.target.closest?.("[data-fx-node]")?.dataset.fxNode;
      // Off the map by keyboard: the focus goes to his Add button on the bench (Enter puts him back), else the first
      // player left on the map, so a keyboard user keeps their place (the map's picture itself takes no focus).
      if (id && (event.key === "Delete" || event.key === "Backspace")) { event.preventDefault(); removeFromMap(id); (M.root.querySelector(`[data-fx-add="${cssId(id)}"]`) || M.root.querySelector("[data-fx-node]"))?.focus?.(); return; }
      const step = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
      if (id && step && sideOf(id) !== "a") {
        event.preventDefault();
        const at = placeOf(id)?.at, size = event.shiftKey ? 48 : 12;
        if (at) { setAt(id, [at[0] + step[0] * size, at[1] + step[1] * size]); draw(); M.root.querySelector(`[data-fx-node="${cssId(id)}"]`)?.focus?.(); }
        return;
      }
      if (event.key === "Escape" && (M.locked || M.hover || M.picked.length)) { event.stopPropagation(); if (M.locked || M.hover) M.locked = M.hover = ""; else M.picked = []; paint(); }
    });
    root.addEventListener("change", (event) => { if (event.target.matches("[data-fx-out]")) { M.focus = event.target.value; root.querySelector(".fx-bench-wrap").innerHTML = benchMarkup(); } });
    const over = (event) => { const w = event.target.closest?.("[data-fx-wire]"); if (w && !M.locked && !drag && M.hover !== w.dataset.fxWire) { M.hover = w.dataset.fxWire; paint(); } };
    const away = (event) => { const w = event.target.closest?.("[data-fx-wire]"); if (w && M.hover === w.dataset.fxWire && !w.contains(event.relatedTarget)) { M.hover = ""; paint(); } };
    root.addEventListener("mouseover", over);
    root.addEventListener("focusin", over);
    root.addEventListener("mouseout", away);
    root.addEventListener("focusout", away);
    root.addEventListener("pointerdown", dragStart);
    // Moves and the release are followed on the page, so a player dragged off the map still lands.
    const doc = root.ownerDocument;
    if (doc && !doc.__fxDrag) {
      doc.__fxDrag = true;
      doc.addEventListener("pointermove", (event) => dragMove(event), {passive: false});
      doc.addEventListener("pointerup", (event) => dragEnd(event));
      doc.addEventListener("pointercancel", (event) => dragEnd(event));
    }
  }
  // A player of both fives (or of a five with no rival): pick him, or add him to the group. One of two players for a
  // place: read his five (again: both fives).
  function pick(id) {
    const side = sideOf(id);
    if (side) { setView(view() === side ? "both" : side); return; }
    if (M.picked.includes(id)) M.picked = M.picked.filter((x) => x !== id);
    else { M.picked = [...M.picked, id]; if (M.five.includes(id)) M.focus = id; if (M.picked.length === 5) M.picked = []; }
    M.hover = M.locked = "";
    M.root.querySelector(".fx-bench-wrap").innerHTML = benchMarkup();
    paint();
  }

  // Line up the compared five with yours: a player in both keeps his place; the others take the places left, in their
  // own order (a newcomer takes the place of the starter he replaces).
  function align(base, five) {
    const out = base.map((id) => (five.includes(id) ? id : null));
    const rest = five.filter((id) => !base.includes(id));
    return out.map((id) => id ?? rest.shift());
  }

  // The window's body (app-modal.js mounts it). opts: {read, rows: {id: roster row}, five, ids, fetch(fiveIds, baseIds),
  // base (yours, when the read compares), labels {a, b, plain, now}, note, team (whose map: its positions are kept
  // apart), layout (which map: "home", "team", "move"), request (the payload that reproduces this read, for a group)}.
  const body = () => `<div class="fx-map"><div class="fx-viewbar"><span class="fx-views-slot"></span><span class="fx-sides" role="group" aria-label="Side of the ball">${SIDES.map(([id, label]) => `<button type="button" data-fx-side="${id}" aria-pressed="false">${label}</button>`).join("")}</span>${key()}</div><div class="fx-main"><div class="fx-sky"></div><aside class="fx-insight" aria-live="polite"></aside></div><div class="fx-hint"><span>Drag players from the roster onto the map or off it, and anywhere on it. Point at a line to read it.</span><button type="button" data-fx-clear disabled>Show all</button></div><div class="fx-bench-wrap"></div></div>`;
  function open(opts) {
    const read = opts.read || {};
    const five = (opts.five || read.five?.ids || []).map(String);
    const base = (opts.base || read.base_five?.ids || five).map(String);
    const start = align(base, five);
    const foreign = Boolean(opts.foreign ?? read.foreign);
    M = {read, rows: opts.rows || {}, five: start, start, base, ids: (opts.ids || Object.keys(read.players || {}).filter((id) => !read.players[id]?.leaving)).map(String),
      fetch: opts.fetch, fives: new Map(), groups: new Map(), group: null, players: {}, kinds: read.kinds || {}, side: "all", picked: [], hover: "", locked: "", history: [],
      focus: String(start[0] || ""), swapped: fiveKey(start) !== fiveKey(base), view: "b", root: null, projection: read.projection || null,
      labels: {a: "Now", b: "Hypothetical", plain: foreign ? "Their current five" : "Your current five", now: foreign ? "Their current five" : "Your current five", ...(opts.labels || {})},
      fresh: (opts.fresh || read.adding || []).map(String), before: read.before || null, foreign, request: opts.request || null, move: Boolean(read.adding?.length || read.without?.length),
      team: String(opts.team || read.team?.abbrev || read.team_id || ""), layout: opts.layout || (foreign ? "team" : read.adding?.length || read.without?.length ? "move" : "home"),
      note: opts.note || (foreign ? "Their team as their coach plans it: nothing of yours changes." : "A preview only: your minutes and your five stay as they are."), pos: {}};
    M.pos = loadLayout();
    remember(read);
    const s = app();
    s.modal = {kind: "fitMap", title: opts.title || "Fit map", subtitle: "", flyFrom: opts.flyFrom || "", body: body()};
    globalThis.renderModal?.();
  }
  function mount(root) {
    const map = root?.querySelector(".fx-map");
    if (!map || !M) return;
    M.root = map;
    wire_(map);
    draw();
    ensure();
  }

  globalThis.FitMap = Object.freeze({C, LABELS, PATH, icon, load, mark, slot, key, roleText, between, involving, moveList, open, mount, align, strengthText, hideTip: () => hideTip(true)});
})();
