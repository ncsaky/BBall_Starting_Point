/* fit-map.js: five on the floor (PASS 5, user 2026-12-15). The four-colour mechanism icons and the constellation, from
   the `lineup_fit` read (fit_map.py): links between named teammates from the game's own rules, the five's few standout
   notes, and each player's role from his own inputs (a scouting read). Colours and icon shapes are the approved study's
   (output/fit-study-1215); everything else uses the game's own chrome.
   - Complement: one creates a chance for the other (ball screens, an open roll, drawing their best defender).
   - Cover: one takes their top scorer so the other guards someone easier.
   - Overlap: two players doing the same job with diminishing returns (two rim protectors).
   - Competition: two players who both want a large share of the shots. Shared demand, not a verdict.
   home-depth.js shows the icons in Your Team (the Fit checkbox); `open` shows the constellation in a window. A bench
   preview there changes nothing: the plan and the five stay as they are. */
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

  // One icon, coloured by its category. Its words ride along for the tip (hover, focus or tap).
  function mark(row, data, extra = "") {
    const info = data?.kinds?.[row.kind] || {};
    const others = (row.with || []).map((id) => short(data, id)).filter(Boolean);
    const withText = row.read_in === "likely" && others.length ? `In a five with ${others.join(", ").replace(/, ([^,]*)$/, " and $1")}.` : "";
    return `<button type="button" class="fx-mark${extra}" style="--fx:${C[row.cat] || C[0]};color:${C[row.cat] || C[0]}" data-fx-tip data-fx-cat="${esc(info.category)}" data-fx-title="${esc(info.title)}" data-fx-text="${esc(row.text)}" data-fx-detail="${esc(row.detail || "")}" data-fx-with="${esc(withText)}" data-fx-why="${esc(info.why || "")}" aria-label="${esc(`${info.category}, ${info.title}: ${row.text}`)}">${icon(row.kind, 15)}</button>`;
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
    box.innerHTML = `<b style="color:${esc(button.style.getPropertyValue("--fx"))}">${esc(d.fxCat)} · ${esc(d.fxTitle)}</b><p>${esc(d.fxText)}</p>${d.fxDetail ? `<p>${esc(d.fxDetail)}</p>` : ""}${d.fxWith ? `<small>${esc(d.fxWith)}</small>` : ""}${d.fxWhy ? `<small>${esc(d.fxWhy)}</small>` : ""}`;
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

  // ---- The constellation. Five fixed places (the point guard on top, the bigs at the foot); a substitute takes the
  // place of the player he replaces, so nobody jumps. Lines between two players carry one colour per category, side
  // by side, and one badge per reason (two reasons of one colour are two badges on that colour's line).
  //
  // PASS 6 (user, Dec 15): two fives at once. A five being compared (a bench preview, the five after a trade) shares
  // most of its players with the five it is compared with (yours): each place where the two differ holds both players,
  // side by side, and the four who stay keep their places. Each five is read on its own, and the two players of one
  // place are never on the floor together, so they are never linked. Which five is read: yours ("a"), the other ("b")
  // or both ("both": each alternative's links in his own five, no five-wide notes). Picking an alternative reads his
  // five; picking him again shows both. In "b", links the other five gains are marked, and links it loses stay faint
  // beside the player who leaves.
  const COURT = [[360, 78], [608, 185], [520, 364], [200, 364], [112, 185]];
  const ORDER = [0, 2, 4, 3, 1];
  // Two players in one place: across it, yours first (left at the top, above elsewhere). At the foot the two stand one
  // above the other with their names outside, so a line from the other foot never runs through the first to reach
  // the second.
  const SPLIT = [[[296, 78], [424, 78]], [[608, 126], [608, 248]], [[520, 318], [520, 410]], [[200, 318], [200, 410]], [[112, 126], [112, 248]]];
  const fiveKey = (ids) => [...ids].map(String).sort().join("|");
  const rowKey = (row) => `${row.a}|${row.b}|${row.kind}`;
  let M = null;   // the open map

  function remember(read) {
    if (!read || !M) return;
    for (const five of [read.five, read.base_five, ...Object.values(read.swaps || {})]) if (five?.ids?.length === 5) M.fives.set(fiveKey(five.ids), five);
    for (const [id, row] of Object.entries(read.players || {})) M.players[id] = {...(M.players[id] || {}), ...row};
  }
  const fiveOf = (ids) => (ids?.length === 5 ? M.fives.get(fiveKey(ids)) || null : null);
  // The places where the two fives differ (indexes into the five), and the players on each side of them.
  const splits = () => M.five.map((id, s) => (M.base[s] !== id ? s : -1)).filter((s) => s >= 0);
  const comparing = () => splits().length > 0;
  const altsOf = (side) => splits().map((s) => (side === "a" ? M.base[s] : M.five[s]));
  const sideOf = (id) => (comparing() ? (altsOf("a").includes(id) ? "a" : altsOf("b").includes(id) ? "b" : "") : "");
  const view = () => (comparing() ? M.view : "b");
  const shownFive = () => (view() === "a" ? M.base : view() === "b" ? M.five : null);
  const now = () => fiveOf(shownFive() || M.five);
  const ready = () => Boolean(fiveOf(M.five) && (!comparing() || fiveOf(M.base)));

  // Where a player stands: his place, or his half of a shared place.
  function placeOf(id) {
    for (let k = 0; k < 5; k += 1) {
      const s = ORDER[k];
      if (M.base[s] === id && M.five[s] === id) return {k, at: COURT[k], side: ""};
      if (M.five[s] === id) return {k, at: M.base[s] === id ? COURT[k] : SPLIT[k][1], side: M.base[s] === id ? "" : "b"};
      if (M.base[s] === id && comparing()) return {k, at: SPLIT[k][0], side: "a"};
    }
    return null;
  }

  // The links to draw, each with where it is read (`in`: "a", "b" or "ab", both) and its standing (`st`): "gained"
  // (the other five has it, yours does not), "lost" (yours has it, the other does not: drawn faint), "only" (between
  // two players in both fives, read in one of them only, when both are shown).
  function rowsNow() {
    const A = fiveOf(M.base), B = fiveOf(M.five);
    if (!comparing()) return (B?.links || []).map((row) => ({...row, in: "ab", st: ""}));
    const ka = new Set((A?.links || []).map(rowKey)), kb = new Set((B?.links || []).map(rowKey));
    if (view() === "a") return (A?.links || []).map((row) => ({...row, in: "a", st: ""}));
    if (view() === "b") return [...(B?.links || []).map((row) => ({...row, in: "b", st: ka.has(rowKey(row)) ? "" : "gained"})),
      ...(A?.links || []).filter((row) => !kb.has(rowKey(row))).map((row) => ({...row, in: "a", st: "lost"}))];
    const alts = new Set([...altsOf("a"), ...altsOf("b")]);
    const touches = (row) => alts.has(String(row.a)) || alts.has(String(row.b));
    return [...(A?.links || []).map((row) => ({...row, in: kb.has(rowKey(row)) ? "ab" : "a", st: kb.has(rowKey(row)) || touches(row) ? "" : "only"})),
      ...(B?.links || []).filter((row) => !ka.has(rowKey(row))).map((row) => ({...row, in: "b", st: touches(row) ? "" : "only"}))];
  }

  function graph() {
    const groups = new Map();
    for (const row of rowsNow()) {
      if (M.side !== "all" && row.side !== M.side) continue;
      const [a, b] = pairOf(row), id = [a, b].sort().join("~");
      if (!groups.has(id)) {
        const p = placeOf(a), q = placeOf(b);
        if (!p || !q) continue;
        let first = p, second = q;
        if ((q.k - p.k + 5) % 5 > 2) [first, second] = [q, p];
        groups.set(id, {id, i: first.k, j: second.k, from: first.at, to: second.at, ids: [a, b], list: []});
      }
      groups.get(id).list.push(row);
    }
    return [...groups.values()];
  }
  const shown = (g) => !M.picked.length || g.ids.filter((x) => M.picked.includes(x)).length === Math.min(M.picked.length, 2);
  const pairTitle = (g) => g.ids.map((id) => short(M, id)).join(" & ");

  function wire(g) {
    const [x, y] = g.from, [X, Y] = g.to, dx = X - x, dy = Y - y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    const outer = (g.j - g.i + 5) % 5 === 1, arc = outer ? -12 : 0;
    const point = (t, o) => [x + t * dx + nx * (4 * t * (1 - t) * arc + o), y + t * dy + ny * (4 * t * (1 - t) * arc + o)];
    const line = (o) => `M${point(0, o)} Q${point(.5, arc + o)} ${point(1, o)}`;
    const cats = [...new Set(g.list.map((row) => row.cat))].sort();
    const all = (rows, st) => rows.length && rows.every((row) => row.st === st);
    const strokes = cats.map((c, i) => {
      const rows = g.list.filter((row) => row.cat === c), ghost = all(rows, "lost") ? " is-lost" : all(rows, "only") ? " is-only" : "";
      return `<path class="fx-stroke${ghost}" d="${line((i - (cats.length - 1) / 2) * 7)}" stroke="${C[c]}" stroke-width="3.1"${ghost === " is-lost" ? ` stroke-dasharray="2 7"` : DASH[c] ? ` stroke-dasharray="${DASH[c]}"` : ""}/>`;
    }).join("");
    // One badge per reason, spread along the line, in category order.
    const kinds = [...new Map([...g.list].sort((p, q) => p.cat - q.cat || q.strength - p.strength).map((row) => [row.kind, row])).values()];
    const spots = kinds.length === 1 ? [.5] : kinds.length === 2 ? (outer ? [.38, .62] : [.3, .7]) : kinds.map((_, i) => .24 + i * (.52 / (kinds.length - 1)));
    const badges = kinds.map((row, i) => {
      const [u, v] = point(spots[i], 0), st = g.list.filter((r) => r.kind === row.kind).every((r) => r.st === "lost") ? "lost"
        : g.list.some((r) => r.kind === row.kind && r.st === "gained") ? "gained" : g.list.filter((r) => r.kind === row.kind).every((r) => r.st === "only") ? "only" : "";
      const mark = st === "gained" ? `<g class="fx-flag"><circle cx="11" cy="-11" r="6.5"/><path d="M8 -11h6M11 -14v6"/></g>` : st === "lost" ? `<g class="fx-flag is-lost"><circle cx="11" cy="-11" r="6.5"/><path d="M8 -11h6"/></g>` : "";
      return `<g class="fx-badge-wrap${st ? ` is-${st}` : ""}" transform="translate(${u} ${v})" color="${C[row.cat]}"><circle class="fx-badge" r="15" stroke="${C[row.cat]}" stroke-width="1.2"/><g transform="translate(-9 -9) scale(.75)" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="${PATH[row.kind]}"/></g>${mark}</g>`;
    }).join("");
    const label = `${pairTitle(g)}: ${g.list.map((row) => M.kinds[row.kind]?.title).join(", ")}`;
    return `<g class="fx-wire" role="button" tabindex="0" data-fx-wire="${esc(g.id)}" aria-label="${esc(label)}"><path d="${line(0)}" stroke="var(--fx-under)" stroke-width="${cats.length > 1 ? 15 : 8}"/>${strokes}<path d="${line(0)}" stroke="transparent" stroke-width="28"/>${badges}</g>`;
  }

  function node(id) {
    const place = placeOf(id);
    if (!place) return "";
    const [x, y] = place.at, j = place.k, p = M.players[id] || {}, row = M.rows[id] || {}, foot = j === 2 || j === 3, beside = foot && Boolean(place.side);
    const down = foot && !beside, off = beside ? (j === 2 ? 44 : -44) : j === 1 ? 15 : j === 4 ? -15 : 0, anchor = beside ? ` text-anchor="${j === 2 ? "start" : "end"}"` : "";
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
    return `<g transform="translate(${x} ${y})" class="fx-node${side ? ` is-alt is-${side}` : ""}${ghost ? " is-ghost" : ""}" tabindex="0" role="button" data-fx-node="${esc(id)}" aria-label="${esc(what)}"><rect x="${beside ? (j === 2 ? -36 : -160) : -62}" y="${beside ? -36 : down ? -32 : -74}" width="${beside ? 196 : 124}" height="${beside ? 72 : 110}" fill="transparent"/><circle class="fx-ring" r="32"/><circle class="fx-face" r="26"/>${face}<text class="fx-surname" x="${off}" y="${nameY}"${anchor}>${esc(p.short || p.name || "")}</text><text class="fx-pos" x="${off}" y="${posY}"${anchor}>${esc(pos + minutes)}</text></g>`;
  }

  // ---- The panel: a line or a pair inspected, one player picked (his role and his links), a group (the links among
  // them), or the five (what changes against yours, its standout notes); with both fives shown, each alternative's
  // links in his own five and nothing said about a five as a whole.
  const names = (list) => list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0] || "";
  const altNames = (side) => names(altsOf(side).map((id) => short(M, id)));
  const inFive = (row) => (!comparing() || view() !== "both" ? "" : row.in === "a" ? `With ${altNames("a")}` : row.in === "b" ? `With ${altNames("b")}` : "In both fives");
  const item = (row) => {
    const tag = row.st === "gained" ? `<em class="fx-tag is-gained">New</em>` : row.st === "lost" ? `<em class="fx-tag is-lost">Gone</em>` : "";
    const where = inFive(row);
    return `<div class="fx-item${row.st ? ` is-${row.st}` : ""}"><b style="color:${C[row.cat]}">${icon(row.kind, 18)}${esc(LABELS[row.cat])} · ${esc(M.kinds[row.kind]?.title || "")}${tag}</b><p>${esc(row.text)}</p>${row.detail ? `<p class="fx-sub">${esc(row.detail)}</p>` : ""}${where ? `<p class="fx-sub">${esc(where)}</p>` : ""}</div>`;
  };
  // The same, short (both fives side by side): the sentence, its detail on hover.
  const brief = (row) => `<div class="fx-item is-brief${row.st ? ` is-${row.st}` : ""}"${row.detail ? ` title="${esc(row.detail)}"` : ""}><p><span style="color:${C[row.cat]}">${icon(row.kind, 15)}</span>${esc(row.text)}</p>${row.st === "only" ? `<p class="fx-sub">${esc(inFive(row))}</p>` : ""}</div>`;
  const sideWord = () => SIDES.find(([id]) => id === M.side)[1];
  const label = (side) => (side === "a" ? M.labels.a : M.labels.b);
  // A player's role in the five read: the read's own words for the five it was asked about (the coach's projection
  // after a move, the plan in Your Team); a preview moves him in or out of the five, never his minutes.
  function roleOf(id, side = sideOf(id) || "b") {
    const p = M.players[id] || {}, five = side === "a" ? M.base : M.five;
    if (side === "a" && M.before?.[id]?.plan) return M.before[id].plan.text;
    if (p.leaving) return p.plan?.text || "";
    const mins = Number(side === "a" && M.before?.[id] ? M.before[id].plan.minutes : p.minutes) || 0;
    if (five.includes(id)) return mins >= .5 ? `Starts, about ${Math.round(mins)} min` : "Starts in this five, no minutes planned";
    return mins >= .5 ? `Bench, about ${Math.round(mins)} min` : "Out of the rotation";
  }
  // The five read, by name, when two fives are on the map (a share of its screens or shots belongs to that five).
  const fiveLine = (ids) => `<p class="fx-five">${ids.map((id) => esc(short(M, id))).join(" · ")}</p>`;
  const was = (text) => (/about \d+ in 10|\ball\b/.exec(text || "") || [""])[0];

  function fivePanel(vis) {
    const shownIds = shownFive() || M.five, five = now(), notes = five?.notes || {};
    const list = [...(M.side !== "def" ? notes.off || [] : []), ...(M.side !== "off" ? notes.def || [] : [])];
    const title = comparing() ? label(view()) : M.swapped ? M.labels.b : M.labels.plain;
    // Against your five: what the five changes (three-point threat against creation, who carries the shots), then the
    // links it gains, loses and changes.
    let changes = "";
    if ((comparing() && view() === "b") || (!comparing() && M.swapped)) {
      const moved = M.side !== "def" ? five?.change || [] : [];
      const A = new Map((fiveOf(M.base)?.links || []).map((row) => [rowKey(row), row]));
      const gained = vis.filter((row) => row.st === "gained"), lost = vis.filter((row) => row.st === "lost");
      const changed = vis.filter((row) => !row.st && A.has(rowKey(row)) && A.get(rowKey(row)).text !== row.text);
      const block = (head, rows, extra = () => "") => rows.length ? `<div class="fx-group"><div class="fx-caps">${head}</div>${rows.map((row) => item(row) + extra(row)).join("")}</div>` : "";
      changes = (moved.length ? `<div class="fx-change"><div class="fx-caps">Compared with ${esc(M.labels.a.toLowerCase())}</div>${moved.map((row) => `<p title="${esc(row.why || "")}">${esc(row.text)}</p>${row.detail ? `<p class="fx-sub">${esc(row.detail)}</p>` : ""}`).join("")}</div>` : "")
        + block("Gained", gained) + block("Lost", lost)
        + block("Changed", changed, (row) => was(A.get(rowKey(row)).text) ? `<p class="fx-sub fx-was">${esc(M.labels.a)}: ${esc(was(A.get(rowKey(row)).text))}</p>` : "");
    }
    const quiet = vis.some((row) => row.st !== "lost") ? "" : `<p class="fx-quiet">No link the game's rules name in this five.</p>`;
    return `<div class="fx-caps">This five · ${sideWord()}</div><h3>${esc(title)}</h3>${comparing() ? fiveLine(shownIds) : ""}${changes}${list.map((note) => `<p title="${esc(note.why || "")}">${esc(note.text)}</p>`).join("")}${quiet}`;
  }

  function bothPanel(vis) {
    const common = M.five.filter((id) => M.base.includes(id));
    const block = (side) => {
      const alts = altsOf(side), rows = vis.filter((row) => row.in === side && (alts.includes(String(row.a)) || alts.includes(String(row.b))));
      const who = alts.map((id) => `<span class="fx-alt-name"><b>${esc(M.players[id]?.name || "")}</b><small>${esc(roleOf(id, side))}</small></span>`).join("");
      return `<div class="fx-side"><div class="fx-caps">${esc(label(side))}</div>${who}${rows.map(brief).join("") || `<p class="fx-quiet">No link the game's rules name with these four.</p>`}</div>`;
    };
    const only = vis.filter((row) => row.st === "only");
    return `<div class="fx-caps">Compare · ${sideWord()}</div><h3>${esc(altNames("a"))} or ${esc(altNames("b"))}</h3><p class="fx-sub">With ${esc(names(common.map((id) => short(M, id))))}. Each five read on its own.</p>${block("a")}${block("b")}${only.length ? `<div class="fx-side"><div class="fx-caps">Between the others, in one five only</div>${only.map(brief).join("")}</div>` : ""}`;
  }

  function panel(groups, current) {
    if (current) return `<div class="fx-caps">Pair · ${sideWord()}</div><h3>${esc(pairTitle(current))}</h3>${current.list.map(item).join("")}<p class="fx-why">${esc([...new Set(current.list.map((row) => M.kinds[row.kind]?.why))].join(" "))}</p>`;
    const vis = groups.filter(shown).flatMap((g) => g.list);
    if (M.picked.length === 1) {
      const id = M.picked[0], roles = M.players[id]?.roles || [];
      const role = roleOf(id, view() === "a" ? "a" : "b");
      const plan = role ? `<p class="fx-plan" title="${esc(M.projection?.why || "")}">${esc(role)}</p>` : "";
      const scout = roles.length ? `<div class="fx-caps">Scouting read · his ratings and habits</div><ul class="fx-roles">${roles.map((r) => `<li>${esc(r.text)}</li>`).join("")}</ul>` : "";
      return `<div class="fx-caps">Connections · ${sideWord()}</div><h3>${esc(M.players[id]?.name || "")}</h3>${plan}${scout}${vis.map(item).join("") || `<p class="fx-quiet">No link the game's rules name with this five.</p>`}`;
    }
    if (M.picked.length > 1) {
      const title = M.picked.length === 2 ? "This pair" : M.picked.length === 3 ? "This trio" : "This group";
      return `<div class="fx-caps">${title} · ${sideWord()}</div><h3>${esc(M.picked.map((id) => short(M, id)).join(", "))}</h3>${vis.map(item).join("") || `<p class="fx-quiet">No link the game's rules name between them.</p>`}`;
    }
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

  function benchMarkup() {
    const bench = M.ids.filter((id) => !M.five.includes(id));
    const options = M.five.map((id) => `<option value="${esc(id)}"${id === M.focus ? " selected" : ""}>${esc(M.players[id]?.name || id)}</option>`).join("");
    const chip = (id) => {
      const row = M.rows[id] || {}, p = M.players[id] || {};
      const face = typeof playerHeadshotMarkup === "function" ? playerHeadshotMarkup({...row, headshot_url: row.headshot_url || p.headshot_url, name: row.name || p.name, id}, "fx-bench-face") : "";
      const mins = Number(p.minutes) > 0 ? `${Math.round(Number(p.minutes))}` : "—";
      const fresh = M.fresh.includes(id) ? `<i class="fx-new" title="Joins in the deal">New</i>` : "";
      return `<button type="button" class="fx-in" data-fx-in="${esc(id)}" title="${esc(`${p.name || ""}: ${roleOf(id) || ""}. Try him in for ${M.players[M.focus]?.name || ""}`)}">${face}<span>${esc(p.short || p.name || id)}${fresh}</span><small>${esc(mins)}</small></button>`;
    };
    const minutes = M.projection?.label ? `<span class="fx-minutes" title="${esc(M.projection.why || "")}">Minutes: ${esc(M.projection.label.charAt(0).toLowerCase() + M.projection.label.slice(1))}</span>` : "";
    return `<div class="fx-bench-tools"><label>Try <select class="fx-out" data-fx-out aria-label="Starter to take out">${options}</select> out, in:</label>${minutes}<span class="fx-tools"><button type="button" data-fx-undo${M.history.length ? "" : " disabled"}>Undo</button><button type="button" data-fx-reset${fiveKey(M.five) !== fiveKey(M.start) || M.five.join() !== M.start.join() ? "" : " disabled"}>Reset</button></span></div><div class="fx-bench">${bench.map(chip).join("") || `<span class="fx-quiet">No one else is available.</span>`}</div><p class="fx-note">${esc(M.note)}</p>`;
  }

  // Which five is read: yours, both, the other. Shown only while two fives are on the map.
  function viewsMarkup() {
    if (!comparing()) return "";
    const opts = [["a", M.labels.a], ["both", "Both"], ["b", M.labels.b]];
    return `<span class="fx-views" role="tablist" aria-label="Which five">${opts.map(([id, text]) => `<button type="button" role="tab" data-fx-view="${id}" aria-selected="${view() === id}">${esc(text)}</button>`).join("")}</span>`;
  }

  function draw() {
    const root = M?.root;
    if (!root?.isConnected) return;
    M.hover = M.locked = "";
    root.dataset.side = M.side;
    root.dataset.view = comparing() ? view() : "";
    root.querySelectorAll("[data-fx-side]").forEach((b) => { const on = b.dataset.fxSide === M.side; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
    root.querySelector(".fx-views-slot").innerHTML = viewsMarkup();
    const groups = graph();
    const sky = root.querySelector(".fx-sky");
    sky.classList.toggle("is-waiting", !ready());
    const people = [...new Set([...M.five, ...(comparing() ? M.base : [])])];
    // Lines under the people; a player who is not in the five read is drawn first, under the others.
    const order = people.sort((p, q) => Number(placeOf(q)?.side !== "" && view() !== "both" && placeOf(q)?.side !== view()) - Number(placeOf(p)?.side !== "" && view() !== "both" && placeOf(p)?.side !== view()));
    sky.innerHTML = `<svg viewBox="0 0 720 460" role="group" aria-label="Who does what for whom in this five"><defs><clipPath id="fx-face"><circle r="26"/></clipPath><pattern id="fx-grid" width="23" height="23" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#a5b6fa" opacity=".09"/></pattern></defs><rect width="720" height="460" fill="url(#fx-grid)"/>${splitMarks()}${groups.map(wire).join("")}${order.map(node).join("")}</svg>`;
    root.querySelector(".fx-bench-wrap").innerHTML = benchMarkup();
    paint();
  }
  // A shared place is one place: a faint oval holds its two players.
  function splitMarks() {
    return splits().map((s) => {
      const k = ORDER.indexOf(s), [[x1, y1], [x2, y2]] = SPLIT[k], cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, w = Math.abs(x2 - x1) / 2 + 44, h = Math.abs(y2 - y1) / 2 + 44;
      return `<ellipse class="fx-place" cx="${cx}" cy="${cy}" rx="${w}" ry="${h}"/>`;
    }).join("");
  }

  async function ensure() {
    if (ready()) return;
    const ask = M.five, mine = M;
    try {
      const data = await mine.fetch(ask, M.base);
      if (M !== mine) return;   // closed or reopened while it loaded: the answer belongs to the old window
      remember(data);
    } catch (error) {
      if (M === mine) globalThis.showToast?.(error.message || "Could not read that five.", true);
    }
    if (M === mine && M.five === ask) draw();
  }

  function swap(out, inn) {
    if (!M || !M.five.includes(out) || M.five.includes(inn)) return;
    M.history.push({five: M.five, focus: M.focus, picked: M.picked, view: M.view});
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

  function setView(next) {
    if (!comparing() || !["a", "b", "both"].includes(next)) return;
    M.view = next;
    M.picked = M.picked.filter((id) => !sideOf(id));
    draw();
  }

  function wire_(root) {
    root.addEventListener("click", (event) => {
      const t = event.target;
      const n = t.closest("[data-fx-node]");
      if (n) { pick(n.dataset.fxNode); return; }
      const w = t.closest("[data-fx-wire]");
      if (w) { M.hover = ""; M.locked = M.locked === w.dataset.fxWire ? "" : w.dataset.fxWire; paint(); return; }
      const s = t.closest("[data-fx-side]");
      if (s) { M.side = s.dataset.fxSide; draw(); return; }
      const v = t.closest("[data-fx-view]");
      if (v) { setView(v.dataset.fxView); return; }
      const i = t.closest("[data-fx-in]");
      if (i) { swap(M.focus, i.dataset.fxIn); return; }
      if (t.closest("[data-fx-undo]") && M.history.length) { Object.assign(M, M.history.pop()); M.swapped = fiveKey(M.five) !== fiveKey(M.base); draw(); ensure(); return; }
      if (t.closest("[data-fx-reset]")) { M.five = [...M.start]; M.focus = M.start[0]; M.history = []; M.picked = []; M.view = "b"; M.swapped = fiveKey(M.five) !== fiveKey(M.base); draw(); ensure(); return; }
      if (t.closest("[data-fx-clear]")) { M.picked = []; M.locked = M.hover = ""; paint(); }
    });
    root.addEventListener("keydown", (event) => {
      const target = event.target.closest?.("[data-fx-node], [data-fx-wire]");
      if (target && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); target.dispatchEvent(new MouseEvent("click", {bubbles: true})); }
      if (event.key === "Escape" && (M.locked || M.hover || M.picked.length)) { event.stopPropagation(); if (M.locked || M.hover) M.locked = M.hover = ""; else M.picked = []; paint(); }
    });
    root.addEventListener("change", (event) => { if (event.target.matches("[data-fx-out]")) { M.focus = event.target.value; root.querySelector(".fx-bench-wrap").innerHTML = benchMarkup(); } });
    const over = (event) => { const w = event.target.closest?.("[data-fx-wire]"); if (w && !M.locked && M.hover !== w.dataset.fxWire) { M.hover = w.dataset.fxWire; paint(); } };
    const away = (event) => { const w = event.target.closest?.("[data-fx-wire]"); if (w && M.hover === w.dataset.fxWire && !w.contains(event.relatedTarget)) { M.hover = ""; paint(); } };
    root.addEventListener("mouseover", over);
    root.addEventListener("focusin", over);
    root.addEventListener("mouseout", away);
    root.addEventListener("focusout", away);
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
  // base (yours, when the read compares), labels {a, b, plain}, note}.
  const body = () => `<div class="fx-map"><div class="fx-viewbar"><span class="fx-views-slot"></span><span class="fx-sides" role="group" aria-label="Side of the ball">${SIDES.map(([id, label]) => `<button type="button" data-fx-side="${id}" aria-pressed="false">${label}</button>`).join("")}</span>${key()}</div><div class="fx-main"><div class="fx-sky"></div><aside class="fx-insight" aria-live="polite"></aside></div><div class="fx-hint"><span>Pick players to see only their links. Point at a line to read it.</span><button type="button" data-fx-clear disabled>Show all</button></div><div class="fx-bench-wrap"></div></div>`;
  function open(opts) {
    const read = opts.read || {};
    const five = (opts.five || read.five?.ids || []).map(String);
    const base = (opts.base || read.base_five?.ids || five).map(String);
    const start = align(base, five);
    M = {read, rows: opts.rows || {}, five: start, start, base, ids: (opts.ids || Object.keys(read.players || {}).filter((id) => !read.players[id]?.leaving)).map(String),
      fetch: opts.fetch, fives: new Map(), players: {}, kinds: read.kinds || {}, side: "all", picked: [], hover: "", locked: "", history: [],
      focus: String(start[0] || ""), swapped: fiveKey(start) !== fiveKey(base), view: "b", root: null, projection: read.projection || null,
      labels: {a: "Your five", b: "Preview", plain: "On the floor", ...(opts.labels || {})}, fresh: (opts.fresh || read.adding || []).map(String), before: read.before || null,
      note: opts.note || "A preview only: your minutes and your five stay as they are."};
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

  globalThis.FitMap = Object.freeze({C, LABELS, PATH, icon, load, mark, slot, key, roleText, between, involving, moveList, open, mount, align, hideTip: () => hideTip(true)});
})();
