/* trade-desk-offers.js: the Trade Room's Offers and Pocketed tabs (Palate, Dec 23; frame in trade-desk.js).

   Offers is a list of deals (trade-desk-deals.js) with what this tab has of its own: the other team's words beside the
   ways to answer, and the talk so far. The answers are the game's own moves for that talk (TradeTalks.parts.movesList
   and declineList), sent by TradeTalks.send. */
(() => {
  "use strict";
  const TD = globalThis.TradeDesk;
  if (!TD?.deals) return;
  const {D, kit} = TD;
  const {call, st, esc, num, signed, clamp, me, label, calm, handle, logo, legsOf, flow, set, offers} = kit;
  const textOf = (html) => { const t = document.createElement("template"); t.innerHTML = html || ""; return t.content.textContent.trim(); };

  let O = {};
  const offerId = (offer) => String(offer?.proposal?.id || offer?.id || "");
  function movesOf(talk, offer) {
    if (O.hold?.done && offerId(offer) === O.hold.id) return {main: [], decline: []};
    if (!talk) return {main: [{label: "Accept trade", move: "accept", primary: true, disabled: (offer.legality?.status || "legal") !== "legal"}], decline: [{label: "Decline", move: "reject", title: "Turn this deal down."}]};
    const box = document.createElement("template");
    box.innerHTML = (globalThis.TradeTalks?.parts?.movesList?.(talk) || []).join("");
    const read = (b) => ({label: b.textContent, move: b.dataset.talkMove || "", player: b.dataset.talkPlayer || "", all: b.hasAttribute("data-talk-all"), scope: b.dataset.talkScope || "", title: b.title, disabled: b.disabled,
      primary: b.classList.contains("is-primary"), pieces: b.hasAttribute("data-talk-else"), build: b.hasAttribute("data-talk-build") || b.hasAttribute("data-talk-counter"), dismiss: b.hasAttribute("data-talk-dismiss")});
    return {main: [...box.content.querySelectorAll("button")].filter((b) => !b.closest(".tt-decline")).map(read), decline: [...box.content.querySelectorAll(".tt-decline button")].map(read)};
  }
  // The chip by a talk ("Day 2 of 5"), short for the list and whole in the open deal, and how they feel about it.
  function words(talk, offer) {
    const chip = talk ? textOf(globalThis.TradeTalks?.parts?.chip?.(talk)) : "", said = chip || (Number(offer.repeat_count) > 1 ? `Sent ${offer.repeat_count} times` : "");
    return {chip, feel: talk?.standing ? textOf(globalThis.TradeTalks?.parts?.feelMarkup?.(talk.standing)) : "", tag: said ? {text: said.replace(/^Taking offers · d/, "D"), title: said} : null};
  }
  function read(offer) {
    const talk = offer.talk || null, held = O.hold?.id === offerId(offer) ? O.hold : null;
    const current = talk ? (talk.stage === "offer" ? talk.current : null) : offer;
    const deal = current?.proposal || null;
    const legs = held?.legs || legsOf(deal).filter((l) => l.assets?.length);
    const partner = talk?.partner_abbrev || legs.map((l) => (l.from === me() ? l.to : l.from)).find((t) => t !== me()) || "";
    const mine = flow(legs, me());
    let blocks = [];
    if (deal || held) {
      blocks = TD.blocksOf(legs);
    } else if (talk?.options?.length) {
      const theirs = talk.kind === "sell";
      blocks.push({title: theirs ? "They offer" : "They ask about", team: theirs ? partner : me(), coming: theirs, assets: talk.options});
    }
    const said = [...(talk?.thread || [])].reverse().find((l) => l.who === "them") || (talk?.thread || []).at(-1);
    const key = String(talk?.chosen || talk?.subject_id || "");
    return {id: offerId(offer), offer, talk, current, deal, legs, partner, mine, blocks, key, held, over: talk?.stage === "over", text: String(said?.text || offer.headline || offer.summary || ""), note: String(said?.note || ""), moves: movesOf(talk, offer), ...words(talk, offer),
      legal: (current?.legality?.status || "legal") === "legal", issues: [...(current?.legality?.issues || []), ...(current?.legality?.manual_review || [])], warnings: current?.promise_warnings || offer.promise_warnings || [], owner: current?.owner_warnings || offer.owner_warnings || []};
  }
  const L = TD.deals({
    key: "trade-desk-offer-columns", groups: [["ratings", "Ratings"], ["outlook", "Outlook"], ["contract", "Contract"], ["stats", "Stats"]], shown: ["ratings", "outlook", "contract", "stats"], decline: "Decline",
    id: offerId, read,
    items() {
      const rows = [...(st().modal?.offers || offers())];
      if (O.hold && !rows.some((o) => offerId(o) === O.hold.id)) rows.splice(Math.min(O.hold.index, rows.length), 0, O.hold.offer);
      return rows;
    },
    empty: () => "No offers right now.",
    foot() {
      const off = st().data?.dashboardOffers?.off_market || st().data?.offers?.off_market || [], hidden = offers().filter((o) => O.pocketed.has(offerId(o)) && offerId(o) !== O.open).length;
      return `${off.length ? `<span>Off the market</span>${off.map((p) => `<b>${esc(p.name)}</b><button data-act="putback" data-id="${esc(p.player_id)}">Put back</button>`).join("")}` : ""}${hidden ? `<span>${hidden} pocketed</span><button data-act="showpocketed">Show</button>` : ""}`;
    },
    panels: (m) => ((m.talk?.thread || []).length > 1 ? [["talk", "Talk so far"]] : []),
    panel: (id, m) => talkPanel(m),
    pieces: (m) => call("unwantedGroups", m.deal, {buying: m.talk?.kind === "sell", locked: [m.talk?.chosen || m.talk?.subject_id]}),
    ask: (m, unwanted) => send(m, "anything_else", {unwanted}),
    run(m, d) {
      if (d.dismiss) return dismiss(m);
      if (d.pieces) return L.pickPieces(m);
      if (d.build) return globalThis.TradeTalks.openInBuilder(m.offer);
      return send(m, d.move, m.talk ? {player_id: d.player || undefined, all: d.all || undefined, scope: d.scope || undefined} : {});
    },
    act(name, b, m) {
      if (name === "putback") { handle(globalThis.TradeTalks?.putBack?.(b.dataset.id)); return true; }
      if (name === "dismiss" && m) { dismiss(m); return true; }
      return false;
    },
  });
  O = L.O;
  const {open, paint} = L;
  const talkPanel = (m) => `<div class="th">${(m.talk?.thread || []).map((l) => `<p class="${esc(l.who)}"><span>${l.who === "them" ? esc(m.partner) : l.who === "you" ? "You" : ""}</span>${esc(l.text)}${l.note ? ` <i>${esc(l.note)}</i>` : ""}${l.date ? `<em>${esc(call("shortDate", l.date) || l.date)}</em>` : ""}</p>`).join("")}</div>`;

  function dismiss(m) { if (O.open === m.id) O.open = ""; if (globalThis.TradeTalks?.dismiss) globalThis.TradeTalks.dismiss(m.id); paint(); }

  // ------------------------------------------------------------------ answers (the game's own)
  function hold(m) { O.hold = {id: m.id, offer: m.offer, legs: Object.assign([...m.legs], {}), index: L.list().findIndex((o) => offerId(o) === m.id), done: false}; }
  // The trade went through (trade-talks.js, app-trades.js respondOffer): the deal stays open with its cards in their new homes.
  function accepted(offer) {
    const id = offerId(offer);
    if (O.hold?.id !== id) return;
    const was = new Map([...D.root.querySelectorAll(".of.on .cd")].map((n) => [n.dataset.piece, n.getBoundingClientRect()]));
    const h = O.hold;
    kit.freeze(h.legs, h.reads);
    h.done = true;
    O.busy = "";
    if (!O.panel) O.panel = "team";
    paint();
    if (calm() || document.hidden) return;
    D.root.querySelectorAll(".of.on .cd").forEach((n, i) => {
      const a = was.get(n.dataset.piece), b = n.getBoundingClientRect();
      if (a) n.animate([{transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / Math.max(1, b.width)})`, transformOrigin: "0 0"}, {transform: "none", transformOrigin: "0 0"}], {duration: 900, delay: i * 60, easing: "cubic-bezier(.3,.7,.2,1)", fill: "backwards"});
    });
    D.root.querySelectorAll(".pn.team b[data-from]").forEach((n) => {
      const from = Number(n.dataset.from), to = Number(n.dataset.to);
      if (signed(from) === signed(to)) return;
      const t0 = performance.now() + 250, tick = () => { if (!n.isConnected) return; const p = clamp((performance.now() - t0) / 2000, 0, 1); n.textContent = signed(from + (to - from) * (1 - (1 - p) ** 3)); if (p < 1) requestAnimationFrame(tick); };
      tick();
    });
  }
  async function send(m, name, extra = {}) {
    if (O.busy) return;
    O.busy = m.id; O.menu = "";
    if (name === "accept") { hold(m); O.hold.reads = kit.readsOf(m.legs, [me(), L.otherTeam(m)]); }
    paint();
    let result;
    try {
      result = m.talk ? await globalThis.TradeTalks.send(m.offer, name, extra) : await call("respondOffer", m.offer, name);
    } finally {
      O.busy = "";
      if (name === "accept" && O.hold && !O.hold.done) O.hold = null;
      O.picking = null;
      paint();
    }
    return result;
  }
  D.views.offers = L.view;
  TD.accepted = accepted;
  TD.showOffer = (id) => { if (O.save !== st().currentSave) { O.save = st().currentSave; O.pocketed = new Set(); } O.open = String(id || ""); };

  // ------------------------------------------------------------------ Pocketed
  const P = {sort: "saved", dir: -1, asked: ""};
  D.views.pocket = {
    draw(main, fresh) {
      const TP = globalThis.TradePocket;
      if (fresh || P.asked !== st().currentSave) { P.asked = st().currentSave; TP?.load?.().catch(() => {}); }
      const data = TP?.data, mine = me();
      const val = (d) => (P.sort === "title" ? d.title.toLowerCase() : P.sort === "teams" ? d.teams.filter((t) => t !== mine).join() : P.sort === "status" ? `${{legal: 0, waiting: 1, changed: 2, illegal: 3, moved: 4, retired: 5}[d.status?.state] ?? 9}` : `${d.saved_on}${d.id}`);
      const rows = [...(data?.deals || [])].sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * P.dir);
      const th = (key, name) => (key ? `<button data-act="psort" data-key="${key}">${name}${P.sort === key ? `<u>${P.dir > 0 ? "▲" : "▼"}</u>` : ""}</button>` : `<span>${name}</span>`);
      const pieces = (items) => (items?.length ? items.map((x) => (x.gone ? `<s title="No longer in this deal">${esc(x.label)}</s>` : `<b>${esc(x.label)}</b>`)).join(", ") : "—");
      const remind = (d) => { if (d.reminded_on) return `Sent ${esc(call("shortDate", d.reminded_on) || d.reminded_on)}`; const s = d.status || {}, day = s.legal_from && ["waiting", "illegal"].includes(s.state) && s.legal_from > (data.today || "") ? s.legal_from : d.remind ? d.remind_date : ""; return day ? `<label><input type="checkbox" data-remind="${esc(d.id)}" ${d.remind ? "checked" : ""}> ${esc(call("shortDate", day) || day)}</label>` : "—"; };
      set(main, !data ? `<p class="none wait">Loading your pocketed deals…</p>` : !rows.length ? `<p class="none">Nothing pocketed.</p>` : `<div class="pk2"><div class="pr ph2">${th("title", "Deal")}${th("teams", "With")}${th("", "You send")}${th("", "You get")}${th("status", "Status")}${th("saved", "Pocketed")}${th("", "Remind me")}<span></span></div>${rows.map((d) => `<div class="pr" data-deal="${esc(d.id)}"><b>${esc(d.title)}</b><span class="tg">${d.teams.filter((t) => t !== mine).map((t) => logo(t)).join("")}</span><span>${pieces(d.gives)}</span><span>${pieces(d.gets)}</span><span class="${d.status?.state === "legal" ? "up" : d.status?.state === "waiting" || d.status?.state === "changed" ? "wt" : "dn"}" title="${esc(d.status?.because || "")}">${esc([d.status?.words, d.status?.because].filter(Boolean).join(". "))}</span><span>${esc(call("shortDate", d.saved_on) || d.saved_on || "")}</span><span>${remind(d)}</span><span class="ac"><button class="ln" data-act="premove" data-id="${esc(d.id)}">Remove</button><button class="bt" data-act="prestore" data-id="${esc(d.id)}">Restore</button></span></div>`).join("")}<p class="quiet">${rows.length} of ${Number(data.limit || 30)}</p></div>`);
    },
    act(name, b) {
      const TP = globalThis.TradePocket;
      if (name === "psort") { P.dir = P.sort === b.dataset.key ? -P.dir : b.dataset.key === "saved" ? -1 : 1; P.sort = b.dataset.key; return paint(); }
      if (name === "prestore") return handle(TP.restore(b.dataset.id));
      if (name === "premove") return handle(TP.remove(b.dataset.id));
    },
    change(event) { if (event.target.dataset?.remind) handle(globalThis.TradePocket.setRemind(event.target.dataset.remind, event.target.checked)); },
    click(event) { const r = event.target.closest?.("[data-deal]"); if (r && !event.target.closest("label,button")) handle(globalThis.TradePocket.restore(r.dataset.deal)); },
  };
})();
