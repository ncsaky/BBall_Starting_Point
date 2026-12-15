/* trade-fit.js: the fit map in every trade decision (PASS 6, user 2026-12-15). The constellation (fit-map.js) for the
   GM's roster after a move: the five now against the five the game will play after it, each read on its own, a newcomer
   in the place of the starter he replaces, with every player's projected role. Reached from the Trade Room (the
   Builder's steps bar and "What it does" › The team), incoming offers and talks, and a player card or free agent of
   another team (him added to your roster). Reads `lineup_fit` with `without` / `adding`; nothing is changed.
   - TradeFit.load(request) / get(request): the read for {without, adding}, kept per save and date (a deal asked about
     before answers at once). prefetch(request): the same, a moment after the deal stops changing.
   - TradeFit.open(request, opts): the Fit map window for the move (Back returns to the window it came from).
   - TradeFit.summaryHtml(read, request): the five now and after, the projected roles of the players who move, and the
     links the five gains and loses; for the Trade Room's "Fit with your team".
   - TradeFit.button(request, label) / offerButton(proposal): a button that opens the map (a player card's "Fit map"
     is button({adding: [his id]})). */
(() => {
  "use strict";

  const esc = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const app = () => (typeof state !== "undefined" ? state : globalThis.state);
  const ids = (list) => [...new Set((list || []).map(String))].sort();
  const request = (req) => ({without: ids(req?.without), adding: ids(req?.adding)});
  const moves = (req) => Boolean(req && (req.without.length || req.adding.length));
  const keyOf = (req) => JSON.stringify([app()?.currentSave, app()?.home?.save?.current_date, req.without, req.adding]);

  // ---- The read, one per deal. An answer that arrives after the deal changed is kept for later, never shown for it.
  const reads = new Map();
  function get(req) {
    const entry = reads.get(keyOf(request(req)));
    return entry?.status === "ready" ? entry.data : null;
  }
  function load(req) {
    const r = request(req), key = keyOf(r);
    if (!moves(r) || !globalThis.FitMap) return Promise.resolve(null);
    const known = reads.get(key);
    if (known?.status === "ready") return Promise.resolve(known.data);
    if (known?.promise && known.status === "loading") return known.promise;
    const entry = {status: "loading", data: null, promise: null};
    reads.set(key, entry);
    while (reads.size > 16) reads.delete(reads.keys().next().value);
    entry.promise = globalThis.FitMap.load(r).then((data) => {
      if (data === null) { reads.delete(key); return null; }   // a sim is running: asked again later
      entry.status = "ready";
      entry.data = data;
      return data;
    }, (error) => { entry.status = "error"; reads.delete(key); throw error; });
    return entry.promise;
  }
  let soon = 0;
  function prefetch(req) {
    clearTimeout(soon);
    const r = request(req);
    if (!moves(r) || get(r)) return;
    soon = setTimeout(() => { load(r).catch(() => {}); }, 450);
  }

  // ---- The map window for a move.
  async function open(req, opts = {}) {
    const r = request(req);
    if (!moves(r) || !globalThis.FitMap) return;
    if (app()?.simulationRunning) { globalThis.showToast?.("The fit map opens when the simulation stops."); return; }
    let data;
    try { data = await load(r); } catch (error) { globalThis.showToast?.(error.message || "Could not read the fit.", true); return; }
    if (!data) return;
    const P = data.players || {}, roster = Object.keys(P).filter((id) => !P[id]?.leaving);
    let label = opts.label || "After the deal", five = (data.five?.ids || []).map(String);
    // One player added and nobody leaving (a player card, a free agent): the game keeps your five, so he would come off
    // the bench. The map opens on him in the place of the starter he would push hardest (his own position, else the
    // fewest minutes), against your five now: a preview, said so, with his minutes the coach's projection for him.
    const solo = r.adding.length === 1 && !r.without.length && P[r.adding[0]] && !five.includes(r.adding[0]) ? r.adding[0] : "";
    if (solo && five.length === 5) {
      const pos = String(P[solo].position || ""), mins = (id) => Number(P[id]?.minutes) || 0;
      const same = five.filter((id) => pos && String(P[id]?.position || "") === pos);
      const out = (same.length ? same : five).slice().sort((x, y) => mins(x) - mins(y))[0];
      five = five.map((id) => (id === out ? solo : id));
      label = opts.label || `With ${P[solo].short || P[solo].name}`;
    }
    globalThis.FitMap.open({read: data, ids: roster, five, base: (data.base_five?.ids || data.five?.ids || []).map(String), fresh: r.adding,
      flyFrom: opts.flyFrom || "", labels: {a: "Now", b: label, plain: label}, note: "A preview only: nothing changes until you decide.",
      fetch: (ask, base) => globalThis.FitMap.load({five: ask, base, without: r.without, adding: r.adding})});
  }

  const button = (req, label = "Fit map", extra = "") => {
    const r = request(req);
    if (!moves(r) || !globalThis.FitMap) return "";
    return `<button type="button" class="tr-text-button fx-trade-open${extra}" data-fx-trade="${esc(JSON.stringify(r))}" title="The five now and after, on the fit map">${esc(label)}<i aria-hidden="true">↗</i></button>`;
  };

  // ---- An offer or a talk's proposal: what the GM's team sends and gets (players only).
  function offerRequest(proposal) {
    const me = typeof userTeam === "function" ? userTeam() : "";
    const label = (id) => (typeof teamLabel === "function" ? teamLabel(id) : id);
    const players = (assets) => (assets || []).filter((asset) => asset.kind === "player").map((asset) => String(asset.id || asset.value));
    if (!proposal || !me) return {without: [], adding: []};
    if (proposal.transfers) {
      const out = [], into = [];
      for (const leg of proposal.transfers) {
        if (label(leg.from_team_id) === me) out.push(...players(leg.assets));
        if (label(leg.to_team_id) === me) into.push(...players(leg.assets));
      }
      return request({without: out, adding: into});
    }
    const mine = label(proposal.from_team_id || proposal.from_team) === me;
    if (!mine && label(proposal.to_team_id || proposal.to_team) !== me) return {without: [], adding: []};
    return request({without: players(mine ? proposal.from_assets : proposal.to_assets), adding: players(mine ? proposal.to_assets : proposal.from_assets)});
  }
  const offerButton = (proposal) => {
    const html = button(offerRequest(proposal), "Fit map", " fx-offer-open");
    return html ? `<div class="fx-offer-fit">${html}</div>` : "";
  };

  // ---- The Trade Room's summary: the five, place by place, now and after the deal (a newcomer in the place of the
  // starter he replaces), the projected role of every player who moves or changes role, what the five changes, and the
  // links it gains and loses, as the map's icons (each with its sentence on hover).
  function summaryHtml(data, req) {
    const F = globalThis.FitMap;
    if (!data || !F) return "";
    const r = request(req), P = data.players || {}, before = data.before || {};
    const after = (data.five?.ids || []).map(String), base = (data.base_five?.ids || after).map(String);
    const five = F.align ? F.align(base, after) : after;
    const face = (id) => (P[id]?.headshot_url ? `<img class="fx-trade-face" src="${esc(P[id].headshot_url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : `<span class="fx-trade-face" aria-hidden="true"></span>`);
    const who = (id, cls = "") => `<span class="fx-trade-who${cls}">${face(id)}<b>${esc(P[id]?.short || P[id]?.name || "")}</b></span>`;
    // A starter who stays shows what his minutes were when the move changes them (the game trims the biggest plans to
    // make room for a newcomer).
    const was = (id) => {
      const now = Number(before[id]?.plan?.minutes), then = Number(P[id]?.plan?.minutes);
      return Number.isFinite(now) && Number.isFinite(then) && Math.abs(now - then) >= 1.5 ? `<em>was ${Math.round(now)}</em>` : "";
    };
    const places = five.map((id, s) => {
      const old = base[s];
      if (old === id) return `<div class="fx-trade-place" role="listitem">${who(id)}<small>${esc(P[id]?.plan?.text || "")}${was(id)}</small></div>`;
      return `<div class="fx-trade-place is-changed" role="listitem"><span class="fx-trade-swap">${who(old, " is-out")}<i aria-hidden="true">→</i>${who(id, " is-in")}</span><small>${esc(P[id]?.plan?.text || "")}</small></div>`;
    }).join("");
    // Everyone else whose role the move changes: arrivals off the bench, players who leave from the bench, and players
    // who move in or out of the five or out of the rotation.
    const others = [];
    for (const id of r.adding) if (P[id] && !after.includes(id)) others.push([id, "—", P[id].plan?.text || ""]);
    for (const id of r.without) if (!base.includes(id) && before[id]) others.push([id, before[id].plan?.text || "", "Leaves in the deal"]);
    for (const [id, row] of Object.entries(P)) {
      if (row.leaving || r.adding.includes(id) || after.includes(id) || base.includes(id) || !before[id]) continue;
      const now = before[id].plan || {};
      if (Boolean(now.minutes >= .5) !== Boolean(row.plan?.minutes >= .5)) others.push([id, now.text || "", row.plan?.text || ""]);
    }
    const name = (id) => P[id]?.name || before[id]?.name || "";
    const otherRows = others.length ? `<table class="tr-effect-table fx-trade-roles" data-no-sort aria-label="Roles that change"><thead><tr><th scope="col">Player</th><th scope="col">Now</th><th scope="col">After the deal</th></tr></thead><tbody>${others.map(([id, now, then]) => `<tr><th scope="row">${esc(name(id))}</th><td>${esc(now || "—")}</td><td>${esc(then || "—")}</td></tr>`).join("")}</tbody></table>` : "";
    // The links the five gains and loses, each five read on its own.
    const key = (row) => `${row.a}|${row.b}|${row.kind}`;
    const A = data.base_five?.links || data.five?.links || [], B = data.five?.links || [];
    const ka = new Set(A.map(key)), kb = new Set(B.map(key));
    const gained = B.filter((row) => !ka.has(key(row))), lost = A.filter((row) => !kb.has(key(row)));
    const roster = {...data, players: P};
    const marks = (rows) => `<span class="fx-marks">${rows.map((row) => F.mark(row, roster)).join("")}</span>`;
    const links = gained.length || lost.length ? `<p class="fx-trade-links">${gained.length ? `<span><em>Links gained</em>${marks(gained)}</span>` : ""}${lost.length ? `<span><em>Links lost</em>${marks(lost)}</span>` : ""}</p>` : "";
    const changes = (data.five?.change || []).map((row) => `<p class="fx-trade-change" title="${esc(row.why || "")}">${esc(row.text)}</p>`).join("");
    const source = data.projection?.label ? `<span class="fx-trade-src" title="${esc(data.projection.why || "")}">${esc(data.projection.label)}, everyone available</span>` : "";
    return `<div class="fx-trade"><div class="fx-trade-head"><h5>Five on the floor</h5>${source}${button(r)}</div><div class="fx-trade-five" role="list" aria-label="The five, now and after the deal">${places}</div>${otherRows}${changes}${links}</div>`;
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      const b = event.target.closest?.("[data-fx-trade]");
      if (!b) return;
      event.preventDefault();
      let req;
      try { req = JSON.parse(b.dataset.fxTrade); } catch { return; }
      open(req, {flyFrom: ""}).catch(() => {});
    });
  }

  globalThis.TradeFit = Object.freeze({request, load, get, prefetch, open, button, offerRequest, offerButton, summaryHtml});
})();
