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
  // The newcomer gets no minutes of his own: nothing here assumes he keeps his old team's role. Quiet when nothing is
  // named. `title` heads the list ("After the deal"); `none` is the quiet line.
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
  // by side, with the category's icon on each.
  const COURT = [[360, 78], [608, 185], [520, 364], [200, 364], [112, 185]];
  const ORDER = [0, 2, 4, 3, 1];
  const fiveKey = (ids) => [...ids].map(String).sort().join("|");
  let M = null;   // the open map

  function remember(read) {
    if (!read || !M) return;
    if (read.five?.ids?.length === 5) M.fives.set(fiveKey(read.five.ids), read.five);
    for (const five of Object.values(read.swaps || {})) if (five?.ids?.length === 5) M.fives.set(fiveKey(five.ids), five);
    Object.assign(M.players, read.players || {});
  }
  const now = () => M.fives.get(fiveKey(M.five)) || null;

  function graph() {
    const five = now(), slots = ORDER.map((j) => M.five[j]), groups = new Map();
    for (const row of five?.links || []) {
      if (M.side !== "all" && row.side !== M.side) continue;
      const [a, b] = pairOf(row), id = [a, b].sort().join("~");
      if (!groups.has(id)) {
        let i = slots.indexOf(a), j = slots.indexOf(b);
        if (i < 0 || j < 0) continue;
        if ((j - i + 5) % 5 > 2) [i, j] = [j, i];
        groups.set(id, {id, i, j, ids: [a, b], list: []});
      }
      groups.get(id).list.push(row);
    }
    return [...groups.values()];
  }
  const shown = (g) => !M.picked.length || g.ids.filter((x) => M.picked.includes(x)).length === Math.min(M.picked.length, 2);
  const pairTitle = (g) => g.ids.map((id) => short(M, id)).join(" & ");

  function wire(g) {
    const [x, y] = COURT[g.i], [X, Y] = COURT[g.j], dx = X - x, dy = Y - y, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
    const outer = (g.j - g.i + 5) % 5 === 1, arc = outer ? -12 : 0;
    const point = (t, o) => [x + t * dx + nx * (4 * t * (1 - t) * arc + o), y + t * dy + ny * (4 * t * (1 - t) * arc + o)];
    const line = (o) => `M${point(0, o)} Q${point(.5, arc + o)} ${point(1, o)}`;
    const cats = [...new Set(g.list.map((row) => row.cat))].sort();
    const strokes = cats.map((c, i) => `<path d="${line((i - (cats.length - 1) / 2) * 7)}" stroke="${C[c]}" stroke-width="3.1"${DASH[c] ? ` stroke-dasharray="${DASH[c]}"` : ""}/>`).join("");
    const badges = cats.map((c, i) => {
      const t = outer ? (cats.length === 2 ? .39 + i * .22 : .5) : (cats.length > 1 ? (i ? .76 : .24) : .5);
      const [u, v] = point(t, 0), kind = g.list.find((row) => row.cat === c).kind;
      return `<g transform="translate(${u} ${v})" color="${C[c]}"><circle class="fx-badge" r="15" stroke="${C[c]}" stroke-width="1.2"/><g transform="translate(-9 -9) scale(.75)" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="${PATH[kind]}"/></g></g>`;
    }).join("");
    const label = `${pairTitle(g)}: ${g.list.map((row) => M.kinds[row.kind]?.title).join(", ")}`;
    return `<g class="fx-wire" role="button" tabindex="0" data-fx-wire="${esc(g.id)}" aria-label="${esc(label)}"><path d="${line(0)}" stroke="var(--fx-under)" stroke-width="${cats.length > 1 ? 15 : 8}"/>${strokes}<path d="${line(0)}" stroke="transparent" stroke-width="28"/>${badges}</g>`;
  }

  function node(id, j) {
    const [x, y] = COURT[j], p = M.players[id] || {}, row = M.rows[id] || {}, down = j === 2 || j === 3, off = j === 1 ? 15 : j === 4 ? -15 : 0;
    const initials = String(p.name || "").split(" ").map((s) => s[0] || "").join("").slice(0, 3);
    const face = row.headshot_url ? `<image href="${esc(row.headshot_url)}" x="-26" y="-26" width="52" height="52" clip-path="url(#fx-face)" preserveAspectRatio="xMidYMin slice"/>` : `<text class="fx-initial" y="6">${esc(initials)}</text>`;
    const minutes = Number(p.minutes) > 0 ? ` · ${Math.round(Number(p.minutes))} min` : "";
    const pos = typeof compactPos === "function" ? compactPos(p.position) : (p.position || "");
    return `<g transform="translate(${x} ${y})" class="fx-node" tabindex="0" role="button" data-fx-node="${esc(id)}" aria-label="${esc(`Select ${p.name || ""}`)}"><rect x="-86" y="${down ? -32 : -74}" width="172" height="110" fill="transparent"/><circle class="fx-ring" r="32"/><circle class="fx-face" r="26"/>${face}<text class="fx-surname" x="${off}" y="${down ? 55 : -55}">${esc(p.short || p.name || "")}</text><text class="fx-pos" x="${off}" y="${down ? 74 : -37}">${esc(pos + minutes)}</text></g>`;
  }

  // The panel: a line or a pair inspected, one player picked (his role and his links), a group (the links among them,
  // one line each), or the five (its standout notes, quiet when nothing stands out).
  const item = (row) => `<div class="fx-item"><b style="color:${C[row.cat]}">${icon(row.kind, 18)}${esc(LABELS[row.cat])} · ${esc(M.kinds[row.kind]?.title || "")}</b><p>${esc(row.text)}</p>${row.detail ? `<p class="fx-sub">${esc(row.detail)}</p>` : ""}</div>`;
  function panel(groups, current) {
    const side = SIDES.find(([id]) => id === M.side)[1];
    if (current) return `<div class="fx-caps">Pair · ${side}</div><h3>${esc(pairTitle(current))}</h3>${current.list.map(item).join("")}<p class="fx-why">${esc([...new Set(current.list.map((row) => M.kinds[row.kind]?.why))].join(" "))}</p>`;
    const vis = groups.filter(shown).flatMap((g) => g.list);
    if (M.picked.length === 1) {
      const id = M.picked[0], roles = M.players[id]?.roles || [];
      const role = roles.length ? `<div class="fx-caps">Scouting read · his ratings and habits</div><ul class="fx-roles">${roles.map((r) => `<li>${esc(r.text)}</li>`).join("")}</ul>` : "";
      return `<div class="fx-caps">Connections · ${side}</div><h3>${esc(M.players[id]?.name || "")}</h3>${role}${vis.map(item).join("") || `<p class="fx-quiet">No link the game's rules name with this five.</p>`}`;
    }
    if (M.picked.length > 1) {
      const title = M.picked.length === 2 ? "This pair" : M.picked.length === 3 ? "This trio" : "This group";
      return `<div class="fx-caps">${title} · ${side}</div><h3>${esc(M.picked.map((id) => short(M, id)).join(", "))}</h3>${vis.map(item).join("") || `<p class="fx-quiet">No link the game's rules name between them.</p>`}`;
    }
    const notes = now()?.notes || {};
    const list = [...(M.side !== "def" ? notes.off || [] : []), ...(M.side !== "off" ? notes.def || [] : [])];
    // A preview says first what it changes against your five (offense: three-point threat against creation, and who
    // carries more of the shots); the five's own standout notes follow.
    const moved = M.swapped && M.side !== "def" ? now()?.change || [] : [];
    const changes = moved.length ? `<div class="fx-change"><div class="fx-caps">Compared with your five</div>${moved.map((row) => `<p title="${esc(row.why || "")}">${esc(row.text)}</p>${row.detail ? `<p class="fx-sub">${esc(row.detail)}</p>` : ""}`).join("")}</div>` : "";
    return `<div class="fx-caps">This five · ${side}</div><h3>${M.swapped ? "Preview" : "On the floor"}</h3>${changes}${list.map((note) => `<p title="${esc(note.why || "")}">${esc(note.text)}</p>`).join("")}${vis.length ? "" : `<p class="fx-quiet">No link the game's rules name in this five.</p>`}`;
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
      n.setAttribute("aria-pressed", String(on));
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
      const face = typeof playerHeadshotMarkup === "function" ? playerHeadshotMarkup({...row, id}, "fx-bench-face") : "";
      return `<button type="button" class="fx-in" data-fx-in="${esc(id)}" title="${esc(`Preview ${p.name || ""} in for ${M.players[M.focus]?.name || ""}`)}">${face}<span>${esc(p.short || p.name || id)}</span></button>`;
    };
    return `<div class="fx-bench-tools"><label>Preview <select class="fx-out" data-fx-out aria-label="Starter to take out">${options}</select> out, in:</label><span class="fx-tools"><button type="button" data-fx-undo${M.history.length ? "" : " disabled"}>Undo</button><button type="button" data-fx-reset${M.swapped ? "" : " disabled"}>Reset</button></span></div><div class="fx-bench">${bench.map(chip).join("") || `<span class="fx-quiet">No one else is available.</span>`}</div><p class="fx-note">A preview only: your minutes and your five stay as they are.</p>`;
  }

  function draw() {
    const root = M?.root;
    if (!root?.isConnected) return;
    M.hover = M.locked = "";
    root.dataset.side = M.side;
    root.querySelectorAll("[data-fx-side]").forEach((b) => { const on = b.dataset.fxSide === M.side; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
    const groups = graph();
    const sky = root.querySelector(".fx-sky");
    sky.classList.toggle("is-waiting", !now());
    sky.innerHTML = `<svg viewBox="0 0 720 460" role="group" aria-label="Who does what for whom in this five"><defs><clipPath id="fx-face"><circle r="26"/></clipPath><pattern id="fx-grid" width="23" height="23" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#a5b6fa" opacity=".09"/></pattern></defs><rect width="720" height="460" fill="url(#fx-grid)"/>${groups.map(wire).join("")}${ORDER.map((s, j) => node(M.five[s], j)).join("")}</svg>`;
    root.querySelector(".fx-bench-wrap").innerHTML = benchMarkup();
    paint();
  }

  async function swap(out, inn) {
    if (!M || !M.five.includes(out) || M.five.includes(inn)) return;
    const next = M.five.map((id) => (id === out ? inn : id));
    M.history.push({five: M.five, focus: M.focus, picked: M.picked});
    M.five = next;
    M.focus = inn;
    M.picked = M.picked.map((id) => (id === out ? inn : id));
    M.swapped = fiveKey(next) !== fiveKey(M.base);
    draw();
    if (now()) return;
    const ask = M.five, mine = M;
    try {
      const data = await mine.fetch(ask);
      if (M !== mine) return;   // closed or reopened while it loaded: the answer belongs to the old window
      remember(data);
    } catch (error) {
      if (M === mine) globalThis.showToast?.(error.message || "Could not read that five.", true);
    }
    if (M === mine && M.five === ask) draw();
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
      const i = t.closest("[data-fx-in]");
      if (i) { swap(M.focus, i.dataset.fxIn); return; }
      if (t.closest("[data-fx-undo]") && M.history.length) { Object.assign(M, M.history.pop()); M.swapped = fiveKey(M.five) !== fiveKey(M.base); draw(); return; }
      if (t.closest("[data-fx-reset]")) { M.five = [...M.base]; M.focus = M.base[0]; M.history = []; M.picked = []; M.swapped = false; draw(); return; }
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
  function pick(id) {
    if (M.picked.includes(id)) M.picked = M.picked.filter((x) => x !== id);
    else { M.picked = [...M.picked, id]; M.focus = id; if (M.picked.length === 5) M.picked = []; }
    M.hover = M.locked = "";
    M.root.querySelector(".fx-bench-wrap").innerHTML = benchMarkup();
    paint();
  }

  // The window's body (app-modal.js mounts it). opts: {read, rows: {id: roster row}, five, ids, fetch(fiveIds)}.
  const body = () => `<div class="fx-map"><div class="fx-viewbar"><span class="fx-sides" role="group" aria-label="Side of the ball">${SIDES.map(([id, label]) => `<button type="button" data-fx-side="${id}" aria-pressed="false">${label}</button>`).join("")}</span>${key()}</div><div class="fx-main"><div class="fx-sky"></div><aside class="fx-insight" aria-live="polite"></aside></div><div class="fx-hint"><span>Pick players to see only their links. Point at a line to read it.</span><button type="button" data-fx-clear disabled>Show all five</button></div><div class="fx-bench-wrap"></div></div>`;
  function open(opts) {
    M = {read: opts.read, rows: opts.rows || {}, five: (opts.five || []).map(String), base: (opts.five || []).map(String), ids: (opts.ids || []).map(String),
      fetch: opts.fetch, fives: new Map(), players: {}, kinds: opts.read?.kinds || {}, side: "all", picked: [], hover: "", locked: "", history: [],
      focus: String(opts.five?.[0] || ""), swapped: false, root: null};
    remember(opts.read);
    const s = app();
    s.modal = {kind: "fitMap", title: "Fit map", subtitle: "", flyFrom: opts.flyFrom || "", body: body()};
    globalThis.renderModal?.();
  }
  function mount(root) {
    const map = root?.querySelector(".fx-map");
    if (!map || !M) return;
    M.root = map;
    wire_(map);
    draw();
  }

  globalThis.FitMap = Object.freeze({C, LABELS, PATH, icon, load, mark, slot, key, roleText, between, involving, moveList, open, mount, hideTip: () => hideTip(true)});
})();
