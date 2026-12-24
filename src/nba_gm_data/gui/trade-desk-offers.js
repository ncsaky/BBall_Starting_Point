/* trade-desk-offers.js: the Trade Room's Offers and Pocketed tabs (Palate, Dec 23; frame in trade-desk.js).

   Offers is a list with a line for every piece of every deal. A click opens one: the deal as cards, the other team's
   words beside the ways to answer, and three panels (team numbers, the court, the talk so far). The answers are the
   game's own moves for that talk (TradeTalks.parts.movesList and declineList), sent by TradeTalks.send. */
(() => {
  "use strict";
  const TD = globalThis.TradeDesk;
  if (!TD) return;
  const {D, kit} = TD;
  const {capNote, call, st, esc, num, one, signed, clamp, ord, me, label, idOf, calm, handle, EASE, teamColor, logo, face, rating, last, hurt, hurtWords, cross, seasons, shortSeason, contract, contractTitle, optionTag, offdef, overall, line, outlook, outlookSummary, askOutlook, pick, legsOf, flow, forecast, fit, payload, numbersMarkup, change, set, offers, seasonWords, M} = kit;
  const O = {open: "", panel: "", menu: "", picking: null, busy: "", hold: null, other: "", swaps: {}, bench: {}, fit: true, chosen: "", pocketed: new Set(), wheel: 0, wheelAt: 0, seen: new Map()};
  const GROUPS = [["ratings", "Ratings"], ["outlook", "Outlook"], ["contract", "Contract"], ["stats", "Stats"]];
  let shown = new Set(["ratings", "outlook", "contract", "stats"]);
  try { const kept = JSON.parse(localStorage.getItem("trade-desk-offer-columns") || "null"); if (Array.isArray(kept)) shown = new Set(kept); } catch { /* storage off: all of them */ }

  // ------------------------------------------------------------------ one offer, read once per draw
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
  function read(offer) {
    const talk = offer.talk || null, held = O.hold?.id === offerId(offer) ? O.hold : null;
    const current = talk ? (talk.stage === "offer" ? talk.current : null) : offer;
    const deal = current?.proposal || null;
    const legs = held?.legs || legsOf(deal).filter((l) => l.assets?.length);
    const partner = talk?.partner_abbrev || legs.map((l) => (l.from === me() ? l.to : l.from)).find((t) => t !== me()) || "";
    const mine = flow(legs, me());
    const blocks = [];
    if (deal || held) {
      const from = [...new Set(legs.filter((l) => l.to === me()).map((l) => l.from))];
      from.forEach((t) => blocks.push({title: from.length > 1 ? `${t} sends you` : "You get", team: t, coming: true, assets: legs.filter((l) => l.to === me() && l.from === t).flatMap((l) => l.assets)}));
      const to = [...new Set(legs.filter((l) => l.from === me()).map((l) => l.to))];
      to.forEach((t) => blocks.push({title: to.length > 1 ? `You send ${t}` : "You send", team: me(), assets: legs.filter((l) => l.from === me() && l.to === t).flatMap((l) => l.assets)}));
      legs.filter((l) => l.from !== me() && l.to !== me()).forEach((l) => blocks.push({title: `${l.from} sends ${l.to}`, team: l.from, assets: l.assets}));
    } else if (talk?.options?.length) {
      const theirs = talk.kind === "sell";
      blocks.push({title: theirs ? "They offer" : "They ask about", team: theirs ? partner : me(), coming: theirs, assets: talk.options});
    }
    const said = [...(talk?.thread || [])].reverse().find((l) => l.who === "them") || (talk?.thread || []).at(-1);
    const key = String(talk?.chosen || talk?.subject_id || "");
    return {id: offerId(offer), offer, talk, current, deal, legs, partner, mine, blocks, key, held, over: talk?.stage === "over", text: String(said?.text || offer.headline || offer.summary || ""), note: String(said?.note || ""), moves: movesOf(talk, offer),
      legal: (current?.legality?.status || "legal") === "legal", issues: [...(current?.legality?.issues || []), ...(current?.legality?.manual_review || [])], warnings: current?.promise_warnings || offer.promise_warnings || [], owner: current?.owner_warnings || offer.owner_warnings || []};
  }
  function list() {
    const rows = [...(st().modal?.offers || offers())];
    if (O.hold && !rows.some((o) => offerId(o) === O.hold.id)) rows.splice(Math.min(O.hold.index, rows.length), 0, O.hold.offer);
    return rows.filter((o) => !O.pocketed.has(offerId(o)) || offerId(o) === O.open);
  }
  const now = () => { const o = list().find((x) => offerId(x) === O.open); return o ? read(o) : null; };
  const textOf = (html) => { const t = document.createElement("template"); t.innerHTML = html || ""; return t.content.textContent.trim(); };

  // ------------------------------------------------------------------ the list
  const COLS = () => [["name", "", "minmax(215px,1fr)"], ["pos", "Pos", "34px"], ["age", "Age", "32px"], ["ht", "Ht", "46px"],
    ...(shown.has("ratings") ? [["ovr", "OVR", "52px"], ["off", "OFF", "44px"], ["def", "DEF", "44px"]] : []),
    ...(shown.has("outlook") ? [...seasons().slice(1).map((s, i) => [`n${i + 1}`, shortSeason(s), "50px"]), ["ceil", "Ceiling", "54px"]] : []),
    ...(shown.has("contract") ? [["con", "Contract", `${O.con || 116}px`]] : []),
    ...(shown.has("stats") ? [["min", "MIN", "40px"], ["pts", "PTS", "40px"], ["reb", "REB", "38px"], ["ast", "AST", "38px"], ["fg", "FG%", "42px"], ["tp", "3P%", "42px"], ["ts", "TS%", "42px"]] : []), ["val", "Value", "58px"]];
  function row(a, b) {
    if (a.kind !== "player") {
      const p = pick(a, b.coming);
      return `<div class="rw pk" ${p.full ? `title="${esc(p.full)}"` : ""}><span class="nm">${p.teams.slice(0, 2).map((t) => logo(t)).join("")}<b>${esc(p.year ? `${p.year} ${p.round}` : p.short)}</b><i>${esc([p.swap ? "Swap right" : "", p.note].filter(Boolean).join(", "))}</i></span><span class="val">${one(a.trade_value)}</span></div>`;
    }
    const s = line(a), path = outlook(a), sum = outlookSummary(a), was = (i) => num(path[i]?.overall);
    const cell = {pos: esc(a.position || "—"), age: a.age == null ? "—" : Math.floor(a.age), ht: esc(a.height || "—"), ovr: rating(overall(a)), off: one(offdef(a, "offense")), def: one(offdef(a, "defense")), con: `<span title="${esc(contractTitle(a))}">${esc(contract(a))}</span>`, val: one(a.trade_value),
      min: s.gp === 0 ? "—" : one(s.min), pts: one(s.gp === 0 ? null : s.pts), reb: one(s.gp === 0 ? null : s.reb), ast: one(s.gp === 0 ? null : s.ast), fg: one(s.fg), tp: one(s.tp), ts: one(s.ts), ceil: rating(sum?.high)};
    [1, 2, 3].forEach((i) => { const v = was(i), p = was(i - 1), d = v === null || p === null ? 0 : v - p; cell[`n${i}`] = v === null ? "—" : `<span class="gr ${d > .15 ? "up" : d < -.15 ? "dn" : ""}">${rating(v)}</span>`; });
    return `<div class="rw">${COLS().map(([k]) => (k === "name" ? `<span class="nm">${face(a)}<button data-act="card" data-id="${esc(idOf(a))}" class="${hurt(a) ? "hu" : ""}">${esc(a.name || a.label)}</button>${cross(a)}</span>` : `<span class="${k}">${cell[k]}</span>`)).join("")}</div>`;
  }
  function closedRow(m) {
    const head = (b, i) => `<div class="hr"><span class="nm">${esc(b.title)}${i ? "" : links(m)}</span>${i ? "" : COLS().slice(1).map(([k, name]) => `<span class="${k}">${name}</span>`).join("")}</div>`;
    return `${m.blocks.map((b, i) => `<div class="bl ${b.team === me() ? "mine" : ""}"><span class="gt">${logo(b.team)}</span><div>${head(b, i)}${b.assets.map((a) => row(a, b)).join("")}</div></div>`).join("") || `<div class="bl"><span class="gt">${logo(m.partner)}</span><div><div class="hr"><span class="nm">${esc(m.text)}${links(m)}</span></div></div></div>`}`;
  }
  function links(m) {
    const chip = m.talk ? textOf(globalThis.TradeTalks?.parts?.chip?.(m.talk)) : Number(m.offer.repeat_count) > 1 ? `Sent ${m.offer.repeat_count} times` : "", words = chip.replace(/^Taking offers · d/, "D");
    return `<span class="lk">${m.deal ? `<button data-act="pocket" data-id="${esc(m.id)}">Pocket</button>` : ""}${m.over ? `<button data-act="dismiss" data-id="${esc(m.id)}">Close</button>` : m.moves.decline.length ? `<span class="dm"><button data-act="menu" data-id="${esc(m.id)}">Decline</button>${O.menu === m.id && O.open !== m.id ? menu(m) : ""}</span>` : ""}${words ? `<em title="${esc(chip)}">${esc(words)}</em>` : ""}</span>`;
  }
  const menu = (m) => `<span class="mn" role="menu">${m.moves.decline.map((d, i) => `<button role="menuitem" data-act="decline" data-id="${esc(m.id)}" data-i="${i}" title="${esc(d.title)}">${esc(d.label)}</button>`).join("")}</span>`;

  // ------------------------------------------------------------------ the open deal
  function cardFor(a, team, coming, i) {
    const locked = O.picking && !O.picking.ids.has(idOf(a)), chosen = O.picking?.chosen.has(idOf(a));
    const cls = `${O.picking ? (locked ? "lock" : "can") : ""} ${chosen ? "rej" : ""}`;
    if (a.kind !== "player") {
      const p = pick(a, coming), gone = D.y && Number(p.year) - Number(seasons()[0].slice(0, 4)) <= D.y;
      return `<article class="cd pk ${cls} ${gone ? "gone" : ""}" style="--t:${teamColor(p.teams[0] || team)};--i:${i}" data-piece="${esc(idOf(a))}"><div class="im">${logo(p.teams[0] || team, "big")}</div><header><b>${esc(p.year || "")}</b><span>${p.round}</span></header><div class="bd"><p title="${esc(p.full || "")}">${esc(gone ? "Drafted" : [p.swap ? "Swap right" : "", p.note].filter(Boolean).join(". "))}</p><div class="kv" data-k="val"><span>Value</span><b>${one(a.trade_value)}</b></div></div></article>`;
    }
    const s = line(a), path = outlook(a), sum = outlookSummary(a), h = hurtWords(a), v = [0, 1, 2, 3].map((k) => (k ? num(path[k]?.overall) : overall(a)));
    const y = (x) => (x === null ? 7 : 7 - clamp((x - v[0]) * 1.1, -5.5, 5.5)).toFixed(1), end = v[3] ?? v[0], trend = end - v[0] > .3 ? "up" : end - v[0] < -.3 ? "dn" : "fl";
    const top = `<div class="im">${logo(team, "bk")}${face(a, "big")}</div>${h ? `<em class="hx" title="${esc(h.title)}">✚ ${esc(h.text || "Out")}</em>` : ""}<header><b class="${h ? "hu" : ""}" data-act="card" data-id="${esc(idOf(a))}">${esc(a.name || a.label)}</b><span><i>${esc(a.position || "")}</i><i>${a.age == null ? "" : Math.floor(a.age) + D.y}</i><i>${esc(a.height || "")}</i></span></header>`;
    const shell = (body) => `<article class="cd ${cls}" style="--t:${teamColor(team)};--i:${i}" data-piece="${esc(idOf(a))}">${top}<div class="bd">${body}</div></article>`;
    if (D.y) {
      const s0 = seasons(), pay = (q) => num(a.salary_by_year?.[s0[q]]) || 0, free = !pay(D.y);
      return shell(`<div class="ov" data-k="ovr">${rating(v[D.y], "bg")}<span class="df ${change(v[0], v[D.y])}">${v[D.y] === null || v[0] === null ? "" : `${v[D.y] - v[0] >= 0 ? "+" : "−"}${Math.abs(v[D.y] - v[0]).toFixed(1)}`}</span></div><p class="fa">${free ? "Free agent" : "Under contract"}</p><div class="ys">${s0.map((q, k) => `<div class="${k === D.y ? "on" : ""}" data-act="season" data-y="${k}"><span>${shortSeason(q)}</span>${rating(v[k])}<span>${pay(k) ? `${M(pay(k))}${optionTag(a, q)}` : "—"}</span></div>`).join("")}</div>`);
    }
    const kv = (k, name, value, title = "") => `<div class="kv" data-k="${k}"${title ? ` title="${esc(title)}"` : ""}><span>${name}</span><b>${value}</b></div>`;
    const box = (k, name, value) => `<span data-k="${k}">${name}<b>${s.gp === 0 && !["fg", "tp", "ts"].includes(k) ? "—" : one(value)}</b></span>`;
    return shell(`<div class="ov"><span data-k="ovr" title="Overall">${rating(overall(a), "bg")}</span><span class="od"><span data-k="off">OFF<b>${one(offdef(a, "offense"))}</b></span><span data-k="def">DEF<b>${one(offdef(a, "defense"))}</b></span></span></div>
      <div class="yr"><div class="y3">${[1, 2, 3].map((k) => `<span data-k="y${k}">${shortSeason(seasons()[k])}${rating(v[k])}</span>`).join("")}<svg class="${trend}" viewBox="0 0 90 14" preserveAspectRatio="none" aria-hidden="true"><path d="M0 ${y(v[0])}L15 ${y(v[1])}L45 ${y(v[2])}L75 ${y(v[3])}L90 ${y(v[3])}" vector-effect="non-scaling-stroke"/></svg></div><span class="cl" data-k="ceil" title="His best season over the next five if things go well">Ceiling${rating(sum?.high)}</span></div>
      ${kv("con", "Contract", esc(contract(a)), contractTitle(a))}${kv("val", "Value", one(a.trade_value))}
      <div class="bx">${box("pts", "PTS", s.pts)}${box("reb", "REB", s.reb)}${box("ast", "AST", s.ast)}${box("fg", "FG%", s.fg)}${box("tp", "3P%", s.tp)}${box("ts", "TS%", s.ts)}</div>`);
  }
  function hand(m) {
    const done = m.held?.done, sides = m.blocks.filter((b) => b.assets.length);
    const mine = sides.filter((b) => b.team === me()), theirs = sides.filter((b) => b.team !== me());
    const order = done ? [...theirs, ...mine] : [...mine, ...theirs];
    let i = 0;
    return order.map((b, n) => { const many = b.assets.length > 5, w = b.assets.reduce((x, a) => x + (a.kind === "player" ? 1 : many ? .5 : .68), 0); return `${n ? `<span class="ar" aria-hidden="true">${b.team !== me() && !done ? "⇄" : done ? "⇄" : ""}</span>` : ""}<div class="sd" style="--w:${Math.max(w, .9)}"><h4>${esc(done ? b.title.replace("You get", "You got").replace("You send", "You sent") : b.title)}</h4><div class="cs">${b.assets.map((a) => cardFor(a, b.team, b.coming, i++)).join("")}</div></div>`; }).join("");
  }
  function message(m) {
    if (m.held?.done) return `<span class="ms"><b>Trade done.</b></span>`;
    const subject = m.blocks.flatMap((b) => b.assets).find((a) => idOf(a) === m.key)?.name || "";
    const text = esc(m.text).split(esc(subject || "\u0000")).join(`<b>${esc(subject)}</b>`);
    return `<span class="ms">${text}${m.note ? ` <i>${esc(m.note)}</i>` : ""}</span>`;
  }
  function bar(m) {
    const off = O.busy ? "disabled" : "", chip = m.talk ? textOf(globalThis.TradeTalks?.parts?.chip?.(m.talk)) : "", feel = m.talk?.standing ? textOf(globalThis.TradeTalks?.parts?.feelMarkup?.(m.talk.standing)) : "";
    let acts;
    if (m.held?.done) acts = `<button class="bt go" data-act="finish">Close</button>`;
    else if (O.picking) acts = `<button class="ln" data-act="unpick">Cancel</button><button class="bt go" data-act="askelse" ${O.picking.chosen.size ? "" : "disabled"}>Ask for something else</button>`;
    else {
      const main = m.moves.main.map((b, i) => `<button class="${b.move === "walk_away" || b.dismiss ? "ln" : `bt ${b.primary ? "go" : ""}`}" data-act="move" data-i="${i}" title="${esc(b.title)}" ${b.disabled ? "disabled" : off}>${esc(b.label)}</button>`).join("");
      acts = `${m.deal ? `<button class="ln" data-act="pocket" data-id="${esc(m.id)}">Pocket it</button>` : ""}${m.moves.decline.length > 1 ? `<span class="dm"><button class="ln" data-act="menu" data-id="${esc(m.id)}" ${off}>Decline</button>${O.menu === m.id ? menu(m) : ""}</span>` : m.moves.decline.length ? `<button class="ln" data-act="decline" data-id="${esc(m.id)}" data-i="0" title="${esc(m.moves.decline[0].title)}" ${off}>${esc(m.moves.decline[0].label)}</button>` : ""}${main}`;
    }
    return `<div class="br" data-act="shut" style="--t:${teamColor(m.partner)}"><span class="cv2" aria-hidden="true">⌄</span>${logo(m.partner)}${O.picking ? `<span class="ms">${O.picking.words}</span>` : message(m)}${chip && !O.picking && !m.held?.done ? `<em class="ch" title="${esc(feel)}">${esc(chip)}</em>` : feel && !O.picking ? `<em class="ch">${esc(feel)}</em>` : ""}<span class="ac">${acts}</span></div>`;
  }
  function strip(m) {
    const rows = list(), at = rows.findIndex((o) => offerId(o) === m.id), other = otherTeam(m);
    const entry = m.legs.length ? forecast(m.legs) : null, teams = [me(), other].map((t) => entry?.data?.teams.find((x) => x.abbrev === t)).filter(Boolean);
    const arrow = (b, a, cls) => (cls ? `<s>${b}</s> → <b class="${cls}">${a}</b>` : `<b>${a}</b>`);
    const net = teams.map((t) => `${t.abbrev} ${arrow(signed(t.before.net), signed(t.after.net), change(t.before.net, t.after.net))}`).join("<i></i>");
    const rank = teams.map((t) => { const r = t.seasons?.[D.y]; return r && num(r.after) !== null ? `${t.abbrev} ${arrow(ord(r.before), ord(r.after), r.after < r.before ? "up" : r.after > r.before ? "dn" : "")}` : ""; }).filter(Boolean).join("<i></i>");
    const tog = (id, name) => `<button data-act="panel" data-panel="${id}" class="${O.panel === id ? "on" : ""}" aria-expanded="${O.panel === id}">${name} <u>⌄</u></button>`;
    const extra = m.legs.length ? [...new Set(m.legs.flatMap((l) => [l.from, l.to]))].filter((t) => t !== me()) : [];
    return `<div class="sp">${m.legs.length ? tog("team", "Team numbers") + tog("court", "Court") : ""}${(m.talk?.thread || []).length > 1 ? tog("talk", "Talk so far") : ""}${extra.length > 1 ? `<span class="tg">${extra.map((t) => `<button data-act="other" data-team="${esc(t)}" class="${t === other ? "on" : ""}">${logo(t)}</button>`).join("")}</span>` : ""}<span class="sn2">${entry && !entry.data ? `<span class="wait">${entry.status === "error" ? "" : "Working out both teams…"}</span>` : `${net ? `<span><em>Net rating</em>${net}</span>` : ""}${rank ? `<span><em>League rank ${shortSeason(seasons()[D.y])}</em>${rank}</span>` : ""}`}</span><span class="ps">${at + 1} of ${rows.length}<button data-act="step" data-by="-1" aria-label="Previous offer" ${at <= 0 ? "disabled" : ""}>⌃</button><button data-act="step" data-by="1" aria-label="Next offer" ${at >= rows.length - 1 ? "disabled" : ""}>⌄</button></span></div>`;
  }
  const otherTeam = (m) => { const all = [...new Set(m.legs.flatMap((l) => [l.from, l.to]))].filter((t) => t !== me()); return all.includes(O.other) ? O.other : all.includes(m.partner) ? m.partner : all[0] || m.partner; };
  function warn(m) {
    const words = [...(m.legal || m.over || !m.deal ? [] : m.issues.map(String)), ...(m.warnings?.length ? [globalThis.ContractTalks?.breakLine?.(m.warnings) || "This breaks a promise you made."] : []), ...m.owner.map((w) => w?.text).filter(Boolean)];
    if (m.held?.done) return "";
    return `${words.length ? `<p class="wn">${esc(words.join(" "))}</p>` : ""}${m.deal && m.legal && !m.over ? capNote(forecast(m.legs)?.data?.cap_note) : ""}`;
  }

  // ------------------------------------------------------------------ the court
  const SPOT = [[40, 45], [29, 18], [30, 59], [17, 36], [9, 55]];
  const PLACE = (p) => { const s = String(p || "").toUpperCase(); return s.startsWith("PG") ? 0 : s.startsWith("SG") || s === "G" ? 1 : s.startsWith("SF") ? 2 : s === "F" ? 2.5 : s.startsWith("PF") ? 3 : 4; };
  function lineup(m, team, right) {
    const entry = fit(team, m.legs), data = entry?.data;
    if (!data) return null;
    const {out, in: coming} = flow(m.legs, team), joins = new Set(coming.map(idOf)), roster = payload(team);
    const info = (id) => { const a = [...coming, ...out, ...(roster?.players || []), ...(roster?.assets || [])].find((x) => idOf(x) === id) || {}, p = data.players?.[id] || {}; return {...p, ...a, id, name: a.name || p.name || "", minutes: num(p.minutes ?? data.minutes?.[id]) || 0, fresh: joins.has(id)}; };
    const key = `${m.id}|${team}`, base = (data.five?.ids || []).map(String), rest = Object.keys(data.players || {}).filter((id) => !base.includes(id) && !out.some((a) => idOf(a) === id)).map(info).sort((a, b) => b.minutes - a.minutes).map((p) => p.id);
    let ids = O.swaps[key];
    if (!ids || ids.length !== base.length + rest.length) ids = O.swaps[key] = [...base.map(info).sort((a, b) => PLACE(a.position) - PLACE(b.position)).map((p) => p.id), ...rest];
    if (O.bench[key]) ids = [...ids.slice(5, 10), ...ids.slice(0, 5), ...ids.slice(10)];
    const shownIds = ids.slice(0, 14);
    const people = shownIds.map((id, i) => { const n = Math.min(shownIds.length, 14) - 5, x = i < 5 ? SPOT[i][0] : 4 + (i - 5) * (42 / Math.max(6, n - 1)), y = i < 5 ? SPOT[i][1] : 87; return {...info(id), x: right ? 100 - x : x, y, bench: i >= 5}; });
    return {data, key, people, out: out.filter((a) => a.kind === "player")};
  }
  function court(m) {
    const other = otherTeam(m), sides = [lineup(m, me(), false), lineup(m, other, true)], C = globalThis.FitMap?.LABELS || ["Complement", "Cover", "Overlap", "Competition"], INK = ["#79b8a8", "#83a9cc", "#ab9acb", "#cf9c78"];
    if (sides.some((s) => !s)) return `<div class="ct wait"><p class="quiet">Setting both lineups…</p></div>`;
    const net = forecast(m.legs)?.data?.teams || [];
    const links = O.fit ? sides.map((s) => {
      const on = s.people.filter((p) => !p.bench || p.id === O.chosen), at = new Map(on.map((p) => [p.id, p]));
      return (s.data.pairs || []).filter((r) => at.has(String(r.a)) && at.has(String(r.b)) && (!O.chosen || !at.has(O.chosen) || [String(r.a), String(r.b)].includes(O.chosen))).map((r) => { const a = at.get(String(r.a)), b = at.get(String(r.b)); return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${INK[r.cat] || INK[0]}" stroke-width="${2 + clamp(num(r.strength) || 0, 0, 1) * 2}" vector-effect="non-scaling-stroke"><title>${esc(r.text || C[r.cat])}</title></line>`; }).join("");
    }).join("") : "";
    const token = (p, s) => `<button class="tn ${p.bench ? "bn" : ""} ${p.fresh ? "new" : ""} ${O.chosen === p.id ? "pick" : ""}" style="left:${p.x}%;top:${p.y}%" data-act="token" data-side="${esc(s.key)}" data-id="${esc(p.id)}" title="${esc(p.name)}">${face(p)}${p.fresh ? "<u>New</u>" : ""}<span>${esc(last(p.name))} ${rating(overall(p))}</span>${p.bench ? "" : `<em>${hurt(p) ? cross(p) : `${Math.round(p.minutes)} min`}</em>`}</button>`;
    const head = (t, s, side) => { const r = net.find((x) => x.abbrev === t); return `<span class="nr ${side}">${logo(t)}${r ? `<b class="${change(r.before.net, r.after.net)}">${signed(r.after.net)}</b>` : ""}</span><button class="sw2 ${side}" data-act="bench" data-side="${esc(s.key)}">${O.bench[s.key] ? "Starters" : "Bench five"}</button>${s.out.length ? `<span class="lv ${side}">${s.out.map((a) => `<span title="${esc(a.name)}">${face(a)}${esc(last(a.name))} leaves</span>`).join("")}</span>` : ""}`; };
    return `<div class="ct" style="--a:${teamColor(me())};--b:${teamColor(other)}"><svg viewBox="0 0 100 80" preserveAspectRatio="none" aria-hidden="true"><path d="M50 0V77M0 77H100M0 25H15V54H0M100 25H85V54H100M0 9H11Q32 12 32 40T11 71H0M100 9H89Q68 12 68 40T89 71H100" vector-effect="non-scaling-stroke"/><ellipse cx="50" cy="40" rx="5" ry="11.5" vector-effect="non-scaling-stroke"/></svg><svg class="ln2" viewBox="0 0 100 100" preserveAspectRatio="none">${links}</svg><span class="nt">Net rating</span>${head(me(), sides[0], "l")}${head(other, sides[1], "r")}${sides.map((s) => s.people.map((p) => token(p, s)).join("")).join("")}<label class="ft"><input type="checkbox" data-fit ${O.fit ? "checked" : ""}> Fit</label>${O.fit ? `<span class="lg2">${C.map((n, i) => `<i style="--c:${INK[i]}">${n}</i>`).join("")}</span>` : ""}</div>`;
  }
  const talkPanel = (m) => `<div class="th">${(m.talk?.thread || []).map((l) => `<p class="${esc(l.who)}"><span>${l.who === "them" ? esc(m.partner) : l.who === "you" ? "You" : ""}</span>${esc(l.text)}${l.note ? ` <i>${esc(l.note)}</i>` : ""}${l.date ? `<em>${esc(call("shortDate", l.date) || l.date)}</em>` : ""}</p>`).join("")}</div>`;

  function openDeal(m) {
    const panel = !m.legs.length && O.panel !== "talk" ? "" : O.panel;
    return `${bar(m)}<div class="in ${panel === "court" ? "short" : ""}"><div class="hand">${hand(m)}</div>${warn(m)}${strip(m)}${panel ? `<div class="pn ${panel}">${panel === "team" ? numbersMarkup(m.legs, [me(), otherTeam(m)]) : panel === "court" ? court(m) : talkPanel(m)}</div>` : ""}</div>`;
  }

  // ------------------------------------------------------------------ drawing
  function draw(main) {
    if (O.save !== st().currentSave) Object.assign(O, {save: st().currentSave, open: "", panel: "", picking: null, hold: null, menu: "", busy: "", pocketed: new Set()});
    const rows = list().map(read);
    if (O.open && !rows.some((m) => m.id === O.open)) { O.open = ""; O.picking = null; }
    askOutlook(rows.flatMap((m) => m.blocks.flatMap((b) => b.assets)));
    const off = st().data?.dashboardOffers?.off_market || st().data?.offers?.off_market || [], hidden = offers().filter((o) => O.pocketed.has(offerId(o)) && offerId(o) !== O.open).length;
    O.con = Math.max(116, ...rows.flatMap((m) => m.blocks.flatMap((b) => b.assets.filter((a) => a.kind === "player").map((a) => contract(a).length * 7.1 + 6))));
    const top = O.open ? seasonWords() : rows.length ? `<span class="tk2">${GROUPS.map(([id, name]) => `<label><input type="checkbox" data-group="${id}" ${shown.has(id) ? "checked" : ""}> ${name}</label>`).join("")}</span>` : "";
    if (!main.querySelector(":scope > .ofs")) { main._html = ""; main.innerHTML = `<div class="ofs"><div class="tp"></div><div class="ls"></div><p class="ft2"></p></div>`; O.seen = new Map(); }
    set(main.querySelector(".tp"), top);
    const box = main.querySelector(".ls");
    box.classList.toggle("open", Boolean(O.open));
    box.style.setProperty("--c", COLS().map(([, , w]) => w).join(" "));
    // Sections are kept by id, so an offer that stays keeps its place, its photos and its scroll.
    const before = new Map([...box.children].map((n) => [n.dataset.offer, n.getBoundingClientRect()])), scroll = box.scrollTop, nodes = new Map([...box.children].map((n) => [n.dataset.offer, n]));
    rows.forEach((m, i) => {
      let node = nodes.get(m.id);
      if (!node) { node = document.createElement("section"); node.dataset.offer = m.id; }
      nodes.delete(m.id);
      const open = m.id === O.open;
      node.className = `of ${open ? "on" : ""} ${open && O.panel ? "pan" : ""} ${m.over ? "over" : ""} ${m.held?.done ? "done" : ""}`;
      set(node, open ? openDeal(m) : closedRow(m));
      if (box.children[i] !== node) box.insertBefore(node, box.children[i] || null);
    });
    nodes.forEach((n) => n.remove());
    if (!rows.length) { if (!box.querySelector(".none")) box.innerHTML = `<p class="none">No offers right now.</p>`; } else box.querySelector(".none")?.remove();
    set(main.querySelector(".ft2"), `${off.length ? `<span>Off the market</span>${off.map((p) => `<b>${esc(p.name)}</b><button data-act="putback" data-id="${esc(p.player_id)}">Put back</button>`).join("")}` : ""}${hidden ? `<span>${hidden} pocketed</span><button data-act="showpocketed">Show</button>` : ""}`);
    main.querySelector(".ft2").hidden = !off.length && !hidden;
    const node = O.open && box.querySelector(".of.on"), state_ = `${O.open}|${O.panel}`;
    if (O.was !== state_) {
      const moved = O.was !== undefined; O.was = state_;
      if (node) {
        const h = box.clientHeight;
        node.style.height = `${O.panel ? h - 4 : Math.min(h - 58, 560)}px`;
        box.scrollTop = clamp(node.offsetTop - (O.panel ? 2 : Math.max(2, (h - node.offsetHeight) / 2)), 0, box.scrollHeight);
      } else box.scrollTop = scroll;
      box.querySelectorAll(".of:not(.on)").forEach((n) => { n.style.height = ""; });
      if (moved && !calm() && !document.hidden) [...box.children].forEach((n) => {
        const a = before.get(n.dataset.offer), b = n.getBoundingClientRect();
        if (!a || (Math.abs(a.top - b.top) < 1 && Math.abs(a.height - b.height) < 1)) return;
        n.animate([{transform: `translateY(${a.top - b.top}px)`, height: `${a.height}px`}, {transform: "none", height: `${b.height}px`}], {duration: 380, easing: EASE});
      });
    } else if (box.scrollTop !== scroll) box.scrollTop = scroll;
  }
  const mainBox = () => D.root.querySelector(".main");
  const paint = () => TD.repaint();

  function open(id) { O.open = id; O.menu = ""; O.picking = null; O.chosen = ""; if (!id) { O.panel = ""; TD.stopPlay(); D.y = 0; } paint(); }
  function step(by) {
    const rows = list(), at = rows.findIndex((o) => offerId(o) === O.open), next = rows[at + by];
    if (!next || at < 0) return false;
    if (!read(next).legs.length && O.panel !== "talk") O.panel = "";
    open(offerId(next));
    return true;
  }

  // ------------------------------------------------------------------ answers (the game's own)
  function hold(m) { O.hold = {id: m.id, offer: m.offer, legs: Object.assign([...m.legs], {}), index: list().findIndex((o) => offerId(o) === m.id), done: false}; }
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
    if (name === "accept") { hold(m); O.hold.reads = kit.readsOf(m.legs, [me(), otherTeam(m)]); }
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
  function pickPieces(m) {
    const groups = call("unwantedGroups", m.deal, {buying: m.talk?.kind === "sell", locked: [m.talk?.chosen || m.talk?.subject_id]}) || [];
    if (!groups.length) return;
    const part = new Map(groups.flatMap((g) => g.assets.map((a) => [idOf(a), g.part])));
    O.picking = {ids: new Set(part.keys()), part, chosen: new Set(), words: `Pick what you'd ${groups.every((g) => g.label === "Rather keep") ? "rather keep" : groups.every((g) => g.label === "Not interested in") ? "rather not get" : "like changed"}.`};
    O.panel = "";
    paint();
  }
  function pocketOffer(m) {
    TD.layer((box) => globalThis.TradePocket?.ask?.(box, {deal: globalThis.TradeOffer.pocketDeal(m.deal, m.partner), name: `${m.partner}'s offer`, done: () => { O.pocketed.add(m.id); if (O.open === m.id) open(""); else paint(); }}));
  }
  function act(name, b, event) {
    const m = b.dataset.id && name !== "token" ? list().map(read).find((x) => x.id === b.dataset.id) : now();
    if (name === "shut") { if (!event.target.closest("button,.mn")) open(""); return; }
    if (name === "menu") { O.menu = O.menu === b.dataset.id ? "" : b.dataset.id; return paint(); }
    if (name === "panel") { O.panel = O.panel === b.dataset.panel ? "" : b.dataset.panel; return paint(); }
    if (name === "other") { O.other = b.dataset.team; return paint(); }
    if (name === "step") return step(Number(b.dataset.by));
    if (name === "pocket" && m) return pocketOffer(m);
    if (name === "putback") return handle(globalThis.TradeTalks?.putBack?.(b.dataset.id));
    if (name === "showpocketed") { O.pocketed.clear(); return paint(); }
    if (name === "finish") { O.hold = null; O.panel = ""; return open(""); }
    if (name === "unpick") { O.picking = null; return paint(); }
    if (name === "askelse" && m) return handle(send(m, "anything_else", {unwanted: [...O.picking.chosen]}));
    if (name === "dismiss" && m) return dismiss(m);
    if (name === "decline" && m) { const d = m.moves.decline[Number(b.dataset.i)]; return d && handle(run(m, d)); }
    if (name === "move" && m) { const d = m.moves.main[Number(b.dataset.i)]; return d && handle(run(m, d)); }
    if (name === "bench") { const k = b.dataset.side; O.bench[k] = !O.bench[k]; return paint(); }
    if (name === "token") return token(b.dataset.side, b.dataset.id);
  }
  function run(m, d) {
    if (d.dismiss) return dismiss(m);
    if (d.pieces) return pickPieces(m);
    if (d.build) return globalThis.TradeTalks.openInBuilder(m.offer);
    return send(m, d.move, m.talk ? {player_id: d.player || undefined, all: d.all || undefined, scope: d.scope || undefined} : {});
  }
  function dismiss(m) { if (O.open === m.id) O.open = ""; if (globalThis.TradeTalks?.dismiss) globalThis.TradeTalks.dismiss(m.id); paint(); }
  // On the court: click one player, then another on the same team, and they trade places.
  function token(side, id) {
    const first = O.chosen, ids = O.swaps[side];
    if (first && first !== id && ids?.includes(first) && ids.includes(id)) { const a = ids.indexOf(first), b = ids.indexOf(id); [ids[a], ids[b]] = [ids[b], ids[a]]; O.chosen = ""; }
    else O.chosen = first === id ? "" : id;
    paint();
  }

  // Tilt a card under the pointer, and light up the same number on every card.
  let tilted = null, lit = "";
  function level() { if (tilted) { tilted.style.transform = ""; tilted.classList.remove("up2"); tilted = null; } }
  D.views.offers = {
    head: () => "", legs: () => { const m = now(); return m && !m.held?.done ? m.legs : []; }, draw,
    leave() { Object.assign(O, {open: "", panel: "", menu: "", picking: null, was: undefined}); if (O.hold?.done) O.hold = null; D.y = 0; },
    act, change(event) {
      const t = event.target;
      if (t.dataset?.group) { if (t.checked) shown.add(t.dataset.group); else shown.delete(t.dataset.group); try { localStorage.setItem("trade-desk-offer-columns", JSON.stringify([...shown])); } catch { /* storage off */ } paint(); }
      if (t.dataset && "fit" in t.dataset) { O.fit = t.checked; paint(); }
    },
    click(event) {
      const t = event.target;
      if (O.menu && !t.closest?.(".dm")) { O.menu = ""; paint(); }
      if (t.closest?.("label,input")) return;
      const card = t.closest?.(".cd");
      if (O.picking && card) {
        const id = card.dataset.piece, p = O.picking;
        if (!p.ids.has(id)) return;
        if (!p.chosen.has(id) && [...p.chosen].some((x) => p.part.get(x) !== p.part.get(id))) p.chosen.clear();
        if (p.chosen.has(id)) p.chosen.delete(id); else p.chosen.add(id);
        return paint();
      }
      const section = t.closest?.(".of:not(.on)");
      if (section && !O.busy) open(section.dataset.offer);
    },
    pointermove(event) {
      if (calm() || event.pointerType === "touch") return;
      const c = event.target.closest?.(".cd"), k = event.target.closest?.("[data-k]")?.dataset.k || "";
      if (k !== lit) { lit = k; D.root.querySelectorAll(".cd .lit").forEach((n) => n.classList.remove("lit")); if (k) D.root.querySelectorAll(`.cd [data-k="${k}"]`).forEach((n) => n.classList.add("lit")); }
      if (c !== tilted) level();
      if (!c || O.panel === "court") return;
      const r = c.getBoundingClientRect(), x = (event.clientX - r.left) / r.width - .5, y = (event.clientY - r.top) / r.height - .5;
      tilted = c; c.classList.add("up2"); c.style.transform = `perspective(1100px) translateY(-5px) rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 7).toFixed(2)}deg) scale(1.018)`;
    },
    pointerout(event) { if (!event.relatedTarget) level(); },
    wheel(event) {
      if (!O.open || O.panel === "talk" || O.picking || event.target.closest?.(".pay")) return;
      event.preventDefault();
      const t = performance.now();
      if (t - O.wheelAt > 130 && t > (O.cool || 0)) O.wheel = 0;
      O.wheelAt = t;
      if (t < (O.cool || 0)) return;
      O.wheel += event.deltaY;
      if (Math.abs(O.wheel) > 45) { const by = Math.sign(O.wheel); O.wheel = 0; O.cool = t + 420; step(by); }
    },
    key(event) {
      if (event.key === "Escape") { if (O.menu) { O.menu = ""; paint(); return true; } if (O.picking) { O.picking = null; paint(); return true; } if (O.open) { if (O.hold?.done) O.hold = null; open(""); return true; } return false; }
      if (!O.open || event.metaKey || event.ctrlKey) return false;
      if (event.key === "ArrowDown") { step(1); return true; }
      if (event.key === "ArrowUp") { step(-1); return true; }
      return false;
    },
  };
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
