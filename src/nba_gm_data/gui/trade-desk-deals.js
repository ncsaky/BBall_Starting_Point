/* trade-desk-deals.js: the Trade Room's lists of deals (Palate, Dec 23; frame in trade-desk.js). Offers and the Finder
   show the same thing, so they share it: a line for every piece of every deal, and a click that opens one in place as
   cards, with its answers, the team numbers, the court, and a step to the next.

   TD.deals(src) makes one such list. The source says where its deals come from (items, id), what one of them is (read:
   blocks, legs, partner, moves, words) and what its buttons do (run, ask, act); it can add section headers (before),
   the line above and below the list (top, foot), panels of its own (panels, panel) and words for an empty list. */
(() => {
  "use strict";
  const TD = globalThis.TradeDesk;
  if (!TD) return;
  const {D, kit} = TD;
  const {capNote, st, esc, num, one, signed, clamp, ord, me, idOf, calm, handle, EASE, teamColor, logo, face, rating, last, hurt, hurtWords, cross, seasons, shortSeason, contract, contractTitle, optionTag, optionYears, role, offdef, overall, line, outlook, outlookSummary, askOutlook, pick, flow, forecast, fit, payload, numbersMarkup, change, set, seasonWords, M} = kit;

  // The two sides of a deal as blocks: what you get (from each team), what you send, and what others send each other.
  TD.blocksOf = (legs) => {
    const blocks = [];
    const from = [...new Set(legs.filter((l) => l.to === me()).map((l) => l.from))];
    from.forEach((t) => blocks.push({title: from.length > 1 ? `${t} sends you` : "You get", team: t, coming: true, assets: legs.filter((l) => l.to === me() && l.from === t).flatMap((l) => l.assets)}));
    const to = [...new Set(legs.filter((l) => l.from === me()).map((l) => l.to))];
    to.forEach((t) => blocks.push({title: to.length > 1 ? `You send ${t}` : "You send", team: me(), assets: legs.filter((l) => l.from === me() && l.to === t).flatMap((l) => l.assets)}));
    legs.filter((l) => l.from !== me() && l.to !== me()).forEach((l) => blocks.push({title: `${l.from} sends ${l.to}`, team: l.from, assets: l.assets}));
    return blocks;
  };

  TD.deals = (src) => {
    const O = {open: "", panel: "", menu: "", picking: null, busy: "", hold: null, other: "", swaps: {}, bench: {}, fit: true, chosen: "", pocketed: new Set(), wheel: 0, wheelAt: 0, seen: new Map(), top: 0};
    let shown = new Set(src.shown);
    try { const kept = JSON.parse(localStorage.getItem(src.key) || "null"); if (Array.isArray(kept)) shown = new Set(kept); } catch { /* storage off: the usual ones */ }
    const list = () => src.items().filter((o) => !O.pocketed.has(src.id(o)) || src.id(o) === O.open);
    const now = () => { const o = list().find((x) => src.id(x) === O.open); return o ? src.read(o) : null; };

    // ------------------------------------------------------------------ the list
    const COLS = () => [["name", "", "minmax(215px,1fr)"], ["pos", "Pos", "34px"], ["age", "Age", "32px"], ["ht", "Ht", "46px"],
      ...(shown.has("ratings") ? [["ovr", "OVR", "52px"], ["off", "OFF", "44px"], ["def", "DEF", "44px"]] : []),
      ...(shown.has("outlook") ? [...seasons().slice(1).map((s, i) => [`n${i + 1}`, shortSeason(s), "50px"]), ["ceil", "Ceiling", "54px"]] : []),
      ...(shown.has("contract") ? [["con", "Contract", `${O.con || 116}px`]] : []),
      ...(shown.has("minutes") ? [["mpg", "MPG", "42px"]] : []),   // the block only: the minutes he plays now, projected before his first game
      ...(shown.has("stats") ? [["min", "MIN", "40px"], ["pts", "PTS", "40px"], ["reb", "REB", "38px"], ["ast", "AST", "38px"], ["fg", "FG%", "42px"], ["tp", "3P%", "42px"], ["ts", "TS%", "42px"]] : []),
      ...(shown.has("roles") ? [["orole", "Offense role", "136px"], ["drole", "Defense role", "120px"]] : []), ...(shown.has("risk") ? [["risk", "Injury risk", "74px"]] : []), ["val", "Value", "58px"]];
    // One piece of a deal on its line. `lead` stands before the name and `extra` after it (the Finder's own list).
    function row(a, b, {lead = "", extra = "", attrs = "", cls = ""} = {}) {
      if (a.kind !== "player") {
        const p = pick(a, b.coming);
        return `<div class="rw pk ${cls}" ${attrs} ${p.full ? `title="${esc(p.full)}"` : ""}>${lead}<span class="nm">${p.teams.slice(0, 2).map((t) => logo(t)).join("")}<b>${esc(p.year ? `${p.year} ${src.round ? src.round(a) : p.round}` : p.short)}</b>${extra}</span><i class="pt2">${esc([p.swap ? "Swap right" : "", p.note].filter(Boolean).join(": "))}</i><span class="val">${one(a.trade_value)}</span></div>`;
      }
      const s = line(a), path = outlook(a), sum = outlookSummary(a), was = (i) => num(path[i]?.overall);
      const cell = {pos: esc(a.position || "—"), age: a.age == null ? "—" : Math.floor(a.age), ht: esc(a.height || "—"), ovr: rating(overall(a)), off: one(offdef(a, "offense")), def: one(offdef(a, "defense")), con: `<span title="${esc(contractTitle(a))}">${esc(contract(a))}${optionYears(a)}</span>`, val: one(a.trade_value),
        mpg: num(a.minutes_projection ?? a.mpg) > 0 ? num(a.minutes_projection ?? a.mpg).toFixed(0) : "—", min: s.gp === 0 ? "—" : one(s.min), pts: one(s.gp === 0 ? null : s.pts), reb: one(s.gp === 0 ? null : s.reb), ast: one(s.gp === 0 ? null : s.ast), fg: one(s.fg), tp: one(s.tp), ts: one(s.ts), ceil: rating(sum?.high), orole: esc(role(a.primary_off_role) || "—"), drole: esc(role(a.primary_def_role) || "—"), risk: one(a.health_risk)};
      [1, 2, 3].forEach((i) => { const v = was(i), p = was(i - 1), d = v === null || p === null ? 0 : v - p; cell[`n${i}`] = v === null ? "—" : `<span class="gr ${d > .15 ? "up" : d < -.15 ? "dn" : ""}">${rating(v)}</span>`; });
      return `<div class="rw ${cls}" ${attrs}>${lead}${COLS().map(([k]) => (k === "name" ? `<span class="nm">${face(a)}<button data-act="card" data-id="${esc(idOf(a))}" class="${hurt(a) ? "hu" : ""}">${esc(a.name || a.label)}</button>${cross(a)}${extra}</span>` : `<span class="${k}">${cell[k]}</span>`)).join("")}</div>`;
    }
    // One side of a deal: the team's logo, the column names, a line for each piece.
    function table(b, after = "", heads = true) {
      return `<div class="bl ${b.team === me() ? "mine" : ""}"><span class="gt">${logo(b.team)}</span><div><div class="hr"><span class="nm">${esc(b.title)}${after}</span>${heads ? COLS().slice(1).map(([k, name]) => `<span class="${k}">${name}</span>`).join("") : ""}</div>${b.assets.map((a) => row(a, b)).join("")}</div></div>`;
    }
    function closedRow(m) {
      const rows = (m.rows || m.blocks).map((b, i) => table(b, i ? "" : links(m), !i || src.heads)).join("") || `<div class="bl"><span class="gt">${logo(m.partner)}</span><div><div class="hr"><span class="nm">${esc(m.text)}${links(m)}</span></div></div></div>`;
      return `${rows}${m.line ? `<p class="ln3 ${m.line.bad ? "bad" : ""}">${esc(m.line.text)}</p>` : ""}`;
    }
    function links(m) {
      return `<span class="lk">${m.deal ? `<button data-act="pocket" data-id="${esc(m.id)}">Pocket</button>` : ""}${m.over ? `<button data-act="dismiss" data-id="${esc(m.id)}">Close</button>` : m.moves.decline.length ? `<span class="dm"><button data-act="menu" data-id="${esc(m.id)}">${src.decline}</button>${O.menu === m.id && O.open !== m.id ? menu(m) : ""}</span>` : ""}${m.tag ? `<em class="${m.tag.bad ? "bad" : ""}" title="${esc(m.tag.title || "")}">${esc(m.tag.text)}</em>` : ""}${m.mark || ""}</span>`;
    }
    const menu = (m) => `<span class="mn" role="menu">${src.declineTitle ? `<small>${src.declineTitle}</small>` : ""}${m.moves.decline.map((d, i) => `<button role="menuitem" data-act="decline" data-id="${esc(m.id)}" data-i="${i}" title="${esc(d.title || "")}">${d.mark || ""}${esc(d.label)}</button>`).join("")}</span>`;

    // ------------------------------------------------------------------ the open deal
    function cardFor(a, team, coming, i, m) {
      const locked = O.picking && !O.picking.ids.has(idOf(a)), chosen = O.picking?.chosen.has(idOf(a));
      const cls = `${O.picking ? (locked ? "lock" : "can") : ""} ${chosen ? "rej" : ""}`;
      if (a.kind !== "player") {
        const p = pick(a, coming), gone = D.y && Number(p.year) - Number(seasons()[0].slice(0, 4)) <= D.y;
        return `<article class="cd pk ${cls} ${gone ? "gone" : ""}" style="--t:${teamColor(p.teams[0] || team)};--i:${i}" data-piece="${esc(idOf(a))}"><div class="im">${logo(p.teams[0] || team, "big")}</div><header><b>${esc(p.year || "")}</b><span>${p.round}</span></header><div class="bd"><p title="${esc(p.full || "")}">${esc(gone ? "Drafted" : [p.swap ? "Swap right" : "", p.note].filter(Boolean).join(". "))}</p><div class="kv" data-k="val"><span>Value</span><b>${one(a.trade_value)}</b></div></div></article>`;
      }
      const s = line(a), path = outlook(a), sum = outlookSummary(a), h = hurtWords(a), v = [0, 1, 2, 3].map((k) => (k ? num(path[k]?.overall) : overall(a)));
      const y = (x) => (x === null ? 7 : 7 - clamp((x - v[0]) * 1.1, -5.5, 5.5)).toFixed(1), end = v[3] ?? v[0], trend = end - v[0] > .3 ? "up" : end - v[0] < -.3 ? "dn" : "fl";
      const top = `<div class="im">${logo(team, "bk")}${face(a, "big")}</div>${h ? `<em class="hx" title="${esc(h.title)}">✚ ${esc(h.text || "Out")}</em>` : ""}<header><b class="${h ? "hu" : ""}" data-act="card" data-id="${esc(idOf(a))}">${esc(a.name || a.label)}</b><span><i>${esc(a.position || "")}</i><i>${a.age == null ? "" : Math.floor(a.age) + D.y}</i><i>${esc(a.height || "")}</i>${D.y ? "" : src.under?.(a, m, coming) || ""}</span></header>`;
      const shell = (body) => `<article class="cd ${cls}" style="--t:${teamColor(team)};--i:${i}" data-piece="${esc(idOf(a))}">${top}<div class="bd">${body}</div></article>`;
      if (D.y) {
        const s0 = seasons(), pay = (q) => num(a.salary_by_year?.[s0[q]]) || 0, free = !pay(D.y);
        return shell(`<div class="ov" data-k="ovr">${rating(v[D.y], "bg")}<span class="df ${change(v[0], v[D.y])}">${v[D.y] === null || v[0] === null ? "" : `${v[D.y] - v[0] >= 0 ? "+" : "−"}${Math.abs(v[D.y] - v[0]).toFixed(1)}`}</span></div><p class="fa">${free ? "Free agent" : "Under contract"}</p><div class="ys">${s0.map((q, k) => `<div class="${k === D.y ? "on" : ""}" data-act="season" data-y="${k}"><span>${shortSeason(q)}</span>${rating(v[k])}<span>${pay(k) ? `${M(pay(k))}${optionTag(a, q)}` : "—"}</span></div>`).join("")}</div>`);
      }
      const kv = (k, name, value, title = "") => `<div class="kv" data-k="${k}"${title ? ` title="${esc(title)}"` : ""}><span>${name}</span><b>${value}</b></div>`;
      const box = (k, name, value) => `<span data-k="${k}">${name}<b>${s.gp === 0 && !["fg", "tp", "ts"].includes(k) ? "—" : one(value)}</b></span>`;
      return shell(`<div class="ov"><span data-k="ovr" title="Overall">${rating(overall(a), "bg")}</span><span class="od"><span data-k="off">OFF<b>${one(offdef(a, "offense"))}</b></span><span data-k="def">DEF<b>${one(offdef(a, "defense"))}</b></span></span></div>
        <div class="yr"><div class="y3">${[1, 2, 3].map((k) => `<span data-k="y${k}">${shortSeason(seasons()[k])}${rating(v[k])}</span>`).join("")}<svg class="${trend}" viewBox="0 0 90 14" preserveAspectRatio="none" aria-hidden="true"><path d="M0 ${y(v[0])}L15 ${y(v[1])}L45 ${y(v[2])}L75 ${y(v[3])}L90 ${y(v[3])}" vector-effect="non-scaling-stroke"/></svg></div><span class="cl" data-k="ceil" title="His best season over the next five if things go well">Ceiling${rating(sum?.high)}</span></div>
        ${kv("con", "Contract", `${esc(contract(a))}${optionYears(a)}`, contractTitle(a))}${kv("val", "Value", one(a.trade_value))}
        <div class="bx">${box("pts", "PTS", s.pts)}${box("reb", "REB", s.reb)}${box("ast", "AST", s.ast)}${box("fg", "FG%", s.fg)}${box("tp", "3P%", s.tp)}${box("ts", "TS%", s.ts)}</div>`);
    }
    function hand(m) {
      const done = m.held?.done, sides = m.blocks.filter((b) => b.assets.length);
      const mine = sides.filter((b) => b.team === me()), theirs = sides.filter((b) => b.team !== me());
      const order = done ? [...theirs, ...mine] : [...mine, ...theirs];
      let i = 0;
      return order.map((b, n) => { const many = b.assets.length > 5, w = b.assets.reduce((x, a) => x + (a.kind === "player" ? 1 : many ? .5 : .68), 0); return `${n ? `<span class="ar" aria-hidden="true">${b.team !== me() && !done ? "⇄" : done ? "⇄" : ""}</span>` : ""}<div class="sd" style="--w:${Math.max(w, .9)}"><h4>${esc(done ? b.title.replace("You get", "You got").replace("You send", "You sent") : b.title)}</h4><div class="cs">${b.assets.map((a) => cardFor(a, b.team, b.coming, i++, m)).join("")}</div></div>`; }).join("");
    }
    function message(m) {
      if (m.held?.done) return `<span class="ms"><b>Trade done.</b></span>`;
      const subject = m.blocks.flatMap((b) => b.assets).find((a) => idOf(a) === m.key)?.name || "";
      const text = esc(m.text).split(esc(subject || "\u0000")).join(`<b>${esc(subject)}</b>`);
      return `<span class="ms">${text}${m.note ? ` <i>${esc(m.note)}</i>` : ""}</span>`;
    }
    function bar(m) {
      const off = O.busy ? "disabled" : "", chip = m.chip || "", feel = m.feel || "";
      let acts;
      if (m.held?.done) acts = `<button class="bt go" data-act="finish">Close</button>`;
      else if (O.picking) acts = `<button class="ln" data-act="unpick">Cancel</button><button class="bt go" data-act="askelse" ${O.picking.chosen.size && !O.busy ? "" : "disabled"}>Ask for something else</button>`;
      else {
        const main = m.moves.main.map((b, i) => `<button class="${b.move === "walk_away" || b.dismiss ? "ln" : `bt ${b.primary ? "go" : ""}`}" data-act="move" data-i="${i}" title="${esc(b.title || "")}" ${b.disabled ? "disabled" : off}>${esc(b.label)}</button>`).join("");
        acts = `${m.deal ? `<button class="ln" data-act="pocket" data-id="${esc(m.id)}">Pocket it</button>` : ""}${src.more?.(m, off) || ""}${m.moves.decline.length > 1 ? `<span class="dm"><button class="ln" data-act="menu" data-id="${esc(m.id)}" ${off}>${src.decline}</button>${O.menu === m.id ? menu(m) : ""}</span>` : m.moves.decline.length ? `<button class="ln" data-act="decline" data-id="${esc(m.id)}" data-i="0" title="${esc(m.moves.decline[0].title || "")}" ${off}>${esc(m.moves.decline[0].label)}</button>` : ""}${main}`;
      }
      return `<div class="br" data-act="shut" style="--t:${teamColor(m.partner)}"><span class="cv2" aria-hidden="true">⌄</span>${logo(m.partner)}${O.picking ? `<span class="ms">${O.picking.words}</span>` : message(m)}${chip && !O.picking && !m.held?.done ? `<em class="ch" title="${esc(feel)}">${esc(chip)}</em>` : feel && !O.picking ? `<em class="ch">${esc(feel)}</em>` : ""}<span class="ac">${acts}</span></div>`;
    }
    function strip(m) {
      const rows = list(), at = rows.findIndex((o) => src.id(o) === m.id), other = otherTeam(m);
      const entry = m.legs.length ? forecast(m.legs) : null, teams = [me(), other].map((t) => entry?.data?.teams.find((x) => x.abbrev === t)).filter(Boolean);
      const arrow = (b, a, cls) => (cls ? `<s>${b}</s> → <b class="${cls}">${a}</b>` : `<b>${a}</b>`);
      const net = teams.map((t) => `${t.abbrev} ${arrow(signed(t.before.net), signed(t.after.net), change(t.before.net, t.after.net))}`).join("<i></i>");
      const rank = teams.map((t) => { const r = t.seasons?.[D.y]; return r && num(r.after) !== null ? `${t.abbrev} ${arrow(ord(r.before), ord(r.after), r.after < r.before ? "up" : r.after > r.before ? "dn" : "")}` : ""; }).filter(Boolean).join("<i></i>");
      const tog = (id, name) => `<button data-act="panel" data-panel="${id}" class="${O.panel === id ? "on" : ""}" aria-expanded="${O.panel === id}">${name} <u>⌄</u></button>`;
      const extra = m.legs.length ? [...new Set(m.legs.flatMap((l) => [l.from, l.to]))].filter((t) => t !== me()) : [];
      return `<div class="sp">${m.legs.length ? tog("team", "Team numbers") + tog("court", "Court") : ""}${(src.panels?.(m) || []).map(([id, name]) => tog(id, name)).join("")}${extra.length > 1 ? `<span class="tg">${extra.map((t) => `<button data-act="other" data-team="${esc(t)}" class="${t === other ? "on" : ""}">${logo(t)}</button>`).join("")}</span>` : ""}<span class="sn2">${entry && !entry.data ? `<span class="wait">${entry.status === "error" ? "" : "Working out both teams…"}</span>` : `${net ? `<span><em>Net rating</em>${net}</span>` : ""}${rank ? `<span><em>League rank ${shortSeason(seasons()[D.y])}</em>${rank}</span>` : ""}`}</span><span class="ps">${at + 1} of ${rows.length}<button data-act="step" data-by="-1" aria-label="Previous deal" ${at <= 0 ? "disabled" : ""}>⌃</button><button data-act="step" data-by="1" aria-label="Next deal" ${at >= rows.length - 1 ? "disabled" : ""}>⌄</button></span></div>`;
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
    function openDeal(m) {
      const own = (src.panels?.(m) || []).some(([id]) => id === O.panel), panel = m.legs.length || own ? O.panel : "";
      return `${bar(m)}<div class="in ${panel === "court" ? "short" : ""}"><div class="hand">${hand(m)}</div>${warn(m)}${strip(m)}${panel ? `<div class="pn ${panel}">${own ? src.panel(panel, m) : panel === "team" ? numbersMarkup(m.legs, [me(), otherTeam(m)]) : court(m)}</div>` : ""}</div>`;
    }

    // ------------------------------------------------------------------ drawing
    const ticks = () => `<span class="tk2">${src.groups.map(([id, name]) => `<label><input type="checkbox" data-group="${id}" ${shown.has(id) ? "checked" : ""}> ${name}</label>`).join("")}</span>`;
    // The contract column is as wide as the longest contract on the page.
    const fitContracts = (assets) => { O.con = Math.max(116, ...assets.filter((a) => a.kind === "player").map((a) => contract(a).length * 7.1 + (optionYears(a) ? 30 : 6))); };
    const widths = (box, lead = "", tail = 0) => {   // tail: a last cell of this width (the block's Find)
      const size = (w) => Number(/\d+/.exec(w)[0]), edge = (lead ? 44 : 80) + 4 + tail, sum = (list) => list.reduce((n, w) => n + size(w), 0) + edge;
      let cols = COLS().map(([, , w]) => w);
      // A small window: narrower columns first, two-part contracts on two lines; only then a list that slides.
      const tight = sum(cols) > box.clientWidth + 1, rest = COLS().slice(1).map(([k, , w]) => (k === "con" ? 116 : size(w))), fit = clamp((box.clientWidth - edge - 206) / rest.reduce((n, w) => n + w, 0), tail ? .81 : .85, 1);
      if (tight) cols = ["minmax(206px,1fr)", ...rest.map((w) => `${Math.floor(w * fit)}px`)];
      const need = sum(cols);
      box.classList.toggle("tight", tight);
      box.style.setProperty("--c", `${lead}${cols.join(" ")}${tail ? ` ${tail}px` : ""}`);
      box.style.setProperty("--w", `${need}px`);
      box.classList.toggle("wide", !O.open && need > box.clientWidth + 1);
    };
    function draw(main, fresh) {
      if (O.save !== st().currentSave) Object.assign(O, {save: st().currentSave, open: "", panel: "", picking: null, hold: null, menu: "", busy: "", pocketed: new Set(), top: 0});
      const rows = list().map(src.read);
      if (O.open && !rows.some((m) => m.id === O.open)) { O.open = ""; O.picking = null; }
      const assets = rows.flatMap((m) => m.blocks.flatMap((b) => b.assets));
      askOutlook(assets);
      fitContracts(assets);
      if (!main.querySelector(`:scope > .ofs[data-of="${src.key}"]`)) { main._html = ""; main.innerHTML = `<div class="ofs" data-of="${src.key}"><div class="tp"></div><div class="ls"></div><p class="ft2"></p></div>`; O.seen = new Map(); O.was = undefined; }
      const right = O.open ? seasonWords() : rows.length ? ticks() : "";
      set(main.querySelector(".tp"), src.top ? src.top(right) : right);
      const box = main.querySelector(".ls");
      box.classList.toggle("open", Boolean(O.open));
      widths(box);
      // Sections are kept by id, so a deal that stays keeps its place, its photos and its scroll.
      const kept = [...box.children].filter((n) => n.dataset.offer), before = new Map(kept.map((n) => [n.dataset.offer, n.getBoundingClientRect()])), scroll = fresh ? O.top || 0 : box.scrollTop, nodes = new Map(kept.map((n) => [n.dataset.offer, n]));
      const items = rows.flatMap((m, i) => [...(src.before?.(m, rows[i - 1]) || []), {id: m.id, m}]);
      items.forEach((item, i) => {
        const {m, id} = item, open = Boolean(m) && id === O.open;
        let node = nodes.get(id);
        if (!node) { node = document.createElement("section"); node.dataset.offer = id; }
        nodes.delete(id);
        node.className = m ? `of ${open ? "on" : ""} ${open && O.panel ? "pan" : ""} ${m.over ? "over" : ""} ${m.held?.done ? "done" : ""}` : item.cls;
        set(node, m ? (open ? openDeal(m) : closedRow(m)) : item.html);
        if (box.children[i] !== node) box.insertBefore(node, box.children[i] || null);
      });
      nodes.forEach((n) => n.remove());
      const none = rows.length ? "" : src.empty();
      let blank = box.querySelector(".none");
      if (!none) blank?.remove(); else { if (!blank) { blank = document.createElement("div"); blank.className = "none"; box.append(blank); } set(blank, none); }
      const foot = src.foot?.() || "";
      set(main.querySelector(".ft2"), foot);
      main.querySelector(".ft2").hidden = !foot;
      const node = O.open && box.querySelector(".of.on"), state_ = `${O.open}|${O.panel}|${rows.length}`;
      if (O.was !== state_) {
        const moved = O.was !== undefined; O.was = state_;
        // A deal still sliding shut would be measured mid-way: end its slide first (the new one starts from there).
        kept.forEach((n) => n.getAnimations?.().forEach((a) => { if (!a.animationName) a.cancel(); }));
        if (node) {
          const h = box.clientHeight;
          node.style.height = `${O.panel ? h - 4 : Math.min(h - 58, 560)}px`;
          box.scrollTop = clamp(node.offsetTop - (O.panel ? 2 : Math.max(2, (h - node.offsetHeight) / 2)), 0, box.scrollHeight);
        } else box.scrollTop = scroll;
        box.querySelectorAll(".of:not(.on)").forEach((n) => { n.style.height = ""; });
        if (moved && !calm() && !document.hidden) kept.filter((n) => n.isConnected).forEach((n) => {
          const a = before.get(n.dataset.offer), b = n.getBoundingClientRect();
          if (!a || (Math.abs(a.top - b.top) < 1 && Math.abs(a.height - b.height) < 1)) return;
          n.animate([{transform: `translateY(${a.top - b.top}px)`, height: `${a.height}px`}, {transform: "none", height: `${b.height}px`}], {duration: 380, easing: EASE});
        });
      } else if (box.scrollTop !== scroll) box.scrollTop = scroll;
      // A menu near the bottom of the list opens upward.
      const menu_ = box.querySelector(".lk .mn");
      if (menu_ && menu_.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom) menu_.classList.add("up3");
    }
    const paint = () => TD.repaint();

    function open(id) { O.open = id; O.menu = ""; O.picking = null; O.chosen = ""; if (!id) { O.panel = ""; TD.stopPlay(); D.y = 0; } paint(); }
    function step(by) {
      const rows = list(), at = rows.findIndex((o) => src.id(o) === O.open), next = rows[at + by];
      if (!next || at < 0) return false;
      const m = src.read(next);
      if (!m.legs.length && !(src.panels?.(m) || []).some(([id]) => id === O.panel)) O.panel = "";
      open(src.id(next));
      return true;
    }


    function act(name, b, event) {
      const m = b.dataset.id && name !== "token" ? list().map(src.read).find((x) => x.id === b.dataset.id) : now();
      if (src.act?.(name, b, m, event)) return;
      if (name === "shut") { if (!event.target.closest("button,.mn")) open(""); return; }
      if (name === "menu") { O.menu = O.menu === b.dataset.id ? "" : b.dataset.id; return paint(); }
      if (name === "panel") { O.panel = O.panel === b.dataset.panel ? "" : b.dataset.panel; return paint(); }
      if (name === "other") { O.other = b.dataset.team; return paint(); }
      if (name === "step") return step(Number(b.dataset.by));
      if (name === "pocket" && m) return pocketOffer(m);
      if (name === "showpocketed") { O.pocketed.clear(); return paint(); }
      if (name === "finish") { O.hold = null; O.panel = ""; return open(""); }
      if (name === "unpick") { O.picking = null; return paint(); }
      if (name === "askelse" && m) return handle(src.ask(m, [...O.picking.chosen]));
      if (name === "decline" && m) { const d = m.moves.decline[Number(b.dataset.i)]; return d && handle(src.run(m, d)); }
      if (name === "move" && m) { const d = m.moves.main[Number(b.dataset.i)]; return d && handle(src.run(m, d)); }
      if (name === "bench") { const k = b.dataset.side; O.bench[k] = !O.bench[k]; return paint(); }
      if (name === "token") return token(b.dataset.side, b.dataset.id);
    }
    // "Anything else?": the pieces of the deal that can be ruled out, picked on the cards.
    function pickPieces(m) {
      const groups = src.pieces(m) || [];
      if (!groups.length) return;
      const part = new Map(groups.flatMap((g) => g.assets.map((a) => [idOf(a), g.part])));
      O.picking = {ids: new Set(part.keys()), part, chosen: new Set(), words: `Pick what you'd ${groups.every((g) => g.label === "Rather keep") ? "rather keep" : groups.every((g) => g.label === "Not interested in") ? "rather not get" : "like changed"}.`};
      O.panel = "";
      paint();
    }
    function pocketOffer(m) {
      TD.layer((box) => globalThis.TradePocket?.ask?.(box, {deal: globalThis.TradeOffer.pocketDeal(m.pocket || m.deal, m.partner), name: m.pocketName || `${m.partner}'s offer`, done: () => { O.pocketed.add(m.id); if (O.open === m.id) open(""); else paint(); }}));
    }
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
    const view = {
      head: () => "", legs: () => { const m = now(); return m && !m.held?.done ? m.legs : []; }, draw,
      leave() { O.top = D.root.querySelector(`.ofs[data-of="${src.key}"] .ls`)?.scrollTop || 0; Object.assign(O, {open: "", panel: "", menu: "", picking: null, was: undefined}); if (O.hold?.done) O.hold = null; D.y = 0; },
      act, change(event) {
        const t = event.target;
        if (t.dataset?.group) { if (t.checked) shown.add(t.dataset.group); else shown.delete(t.dataset.group); try { localStorage.setItem(src.key, JSON.stringify([...shown])); } catch { /* storage off */ } paint(); }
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
        if (!O.open || (O.panel && O.panel !== "team" && O.panel !== "court") || O.picking || event.target.closest?.(".pay")) return;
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
    return {O, view, open, paint, list, now, row, table, cols: COLS, ticks, widths, fitContracts, pickPieces, otherTeam, shown};
  };
})();
