/* trade-desk-build.js: the Trade Room's Builder (Palate, Dec 23; frame in trade-desk.js).

   One team's list at a time (its tab at the top), a drawer underneath with the deal, the talks and the fit, and one bar
   of buttons that never move. Picking, money, checks and answers are the game's own: toggleAsset, tradeSalaryFlow,
   tradeSalaryOptions, evaluateBuiltTrade, TradeOffer. */
(() => {
  "use strict";
  const TD = globalThis.TradeDesk;
  if (!TD) return;
  const {D, kit} = TD;
  const {capNote, call, st, esc, num, one, signed, clamp, me, label, idOf, calm, handle, teamColor, logo, face, rating, last, hurt, hurtWords, cross, holdMark, seasons, shortSeason, contract, contractTitle, optionTag, offdef, overall, line, outlookSummary, askOutlook, pick, legsOf, builderLegs, forecast, fit, numbersMarkup, set, M} = kit;
  const B = {kind: "players", sort: "val", dir: -1, drawer: "", tab: "fit", sel: "", menu: "", terms: "", picking: null, busy: "", read: new Map(), wantKey: "", saw: "", order: ["ratings", "contract", "stats", "outlook", "roles", "risk", "size"], off: new Set(["roles", "risk", "size"])};
  try { const kept = JSON.parse(localStorage.getItem("trade-desk-columns") || "null"); if (kept) { const known = B.order; B.order = [...kept.order.filter((x) => known.includes(x)), ...known.filter((x) => !kept.order.includes(x))]; B.off = new Set(kept.off); } } catch { /* storage off */ }
  const keepColumns = () => { try { localStorage.setItem("trade-desk-columns", JSON.stringify({order: B.order, off: [...B.off]})); } catch { /* storage off */ } };
  const paint = () => TD.repaint();
  const rows = () => call("tradeWorkspaceParticipants") || [];
  const nego = () => globalThis.TradeOffer?.active?.() || null;
  const side = () => { const all = rows(); return all.find((r) => r.side === (st().tradeRosterSide || "from")) || all[0]; };
  const texts = (value) => (typeof value === "string" ? value : call("textValue", value) || "");

  // ------------------------------------------------------------------ the columns
  const role = (key) => { const [name] = (typeof PLAYER_ROLE_CHIPS === "object" && PLAYER_ROLE_CHIPS[key]) || [key]; return name || ""; };
  const stat = (key, name, width, title, digits = 1) => ({key, name, width, title, read: (a) => (num(a.gp ?? a.games) ? line(a)[key] : null), cell: (a, v) => (v === null ? "—" : v.toFixed(digits))});
  const ahead = (key, name, title, field) => ({key, name, width: 46, title, read: (a) => num(outlookSummary(a)?.[field]), cell: (a, v) => (field === "peakAge" ? (v === null ? "—" : Math.floor(v)) : rating(v))});
  const GROUPS = {
    ratings: {name: "Ratings", cols: () => [{key: "ovr", name: "OVR", width: 48, read: overall, cell: (a, v) => rating(v, "big")}, {key: "off", name: "OFF", width: 44, read: (a) => offdef(a, "offense"), cell: (a, v) => one(v)}, {key: "def", name: "DEF", width: 44, read: (a) => offdef(a, "defense"), cell: (a, v) => one(v)}]},
    contract: {name: "Contract, $M", cols: () => seasons().map((s, i) => ({key: `sal${i}`, name: shortSeason(s), width: 52, read: (a) => num(a.salary_by_year?.[s]) || null, cell: (a, v) => (v ? `${v.toFixed(1)}${optionTag(a, s)}` : "—")}))},
    stats: {name: "Stats this season", cols: () => [{key: "gp", name: "GP", width: 34, read: (a) => num(a.gp), cell: (a, v) => v ?? "—"}, stat("min", "MIN", 40, "Minutes a game"), stat("pts", "PTS", 40, "Points a game"), stat("reb", "REB", 40, "Rebounds a game"), stat("ast", "AST", 40, "Assists a game"), stat("fg", "FG%", 42, "Field goal percentage"), stat("tp", "3P%", 42, "Three-point percentage"), stat("ts", "TS%", 42, "True shooting percentage")]},
    outlook: {name: "Outlook, next five years", cols: () => [ahead("peak", "Peak", "His expected best season over the next five", "peak"), ahead("page", "Age", "How old he is at his peak", "peakAge"), ahead("low", "Floor", "His best season over the next five if things go badly", "low"), ahead("high", "Ceiling", "His best season over the next five if things go well", "high")]},
    roles: {name: "Roles", cols: () => [{key: "orole", name: "Offense", width: 118, text: true, read: (a) => role(a.primary_off_role), cell: (a, v) => esc(v || "—")}, {key: "drole", name: "Defense", width: 118, text: true, read: (a) => role(a.primary_def_role), cell: (a, v) => esc(v || "—")}]},
    risk: {name: "Injury risk", cols: () => [{key: "risk", name: "Risk", width: 46, title: "Out of 100", read: (a) => num(a.health_risk), cell: (a, v) => (v === null ? "—" : Math.round(v))}]},
    size: {name: "Size and growth", cols: () => [{key: "ht", name: "Ht", width: 46, read: (a) => { const m = /(\d+)\D+(\d+)?/.exec(a.height || ""); return m ? Number(m[1]) * 12 + Number(m[2] || 0) : null; }, cell: (a) => esc(a.height || "—")}, {key: "up", name: "Upside", width: 52, title: "Room to grow, out of 5", read: (a) => num(a.upside_remaining), cell: (a, v) => one(v)}]},
  };
  const FIXED = [{key: "name", name: "Name", width: 0, text: true, read: (a) => last(a.name)}, {key: "pos", name: "Pos", width: 46, text: true, read: (a) => a.position || ""}, {key: "age", name: "Age", width: 38, read: (a) => num(a.age)}, {key: "val", name: "Value", width: 112, read: (a) => num(a.trade_value)}];
  const shownGroups = () => B.order.filter((id) => !B.off.has(id)).map((id) => ({id, name: GROUPS[id].name, cols: GROUPS[id].cols()}));

  // ------------------------------------------------------------------ the header: a tab for each team
  function head() {
    const all = rows(), at = side(), s = st(), taken = new Set(all.map((r) => r.team)), teams = (s.teams || []).map((t) => t.abbrev);
    const choose = (now, list, attr, first = "") => `<select ${attr} aria-label="Team">${first}${list.map((t) => `<option value="${esc(t)}" ${t === now ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
    return `${all.map((r) => {
      const f = call("tradeSalaryFlow", r.team, r.payload, r.selected, call("tradeReceivedAssets", r.team, all)) || {}, moved = r.selected.length || (f.incoming || 0) > 0;
      const over = f.tone === "bad" ? {t: f.status, c: "bad"} : f.after != null && f.tax != null && f.after > f.tax ? {t: `${M(f.after - f.tax)} over the tax line`, c: "warn"} : {t: f.after != null && f.tax != null ? `${M(f.tax - f.after)} under the tax line` : "", c: ""};
      const partner = r.side === "to", extra = String(r.side).startsWith("extra:");
      return `<div class="tm ${r.side === at.side ? "on" : ""}" style="--t:${teamColor(r.team)}" data-act="side" data-side="${esc(r.side)}" role="button" tabindex="0">${logo(r.team)}<span class="tn3">${partner ? `<button data-act="partner" data-by="-1" aria-label="Previous team">‹</button><span class="sel"><b>${esc(r.team)}</b>${choose(r.team, teams.filter((t) => t === r.team || !taken.has(t)), "data-partner")}</span><button data-act="partner" data-by="1" aria-label="Next team">›</button>` : `<b>${esc(r.team)}</b>`} gives</span><span class="mo" title="${esc([f.status, f.fix, f.warn].filter(Boolean).join(". "))}">${f.payroll == null ? "" : moved && f.after != null ? `<u>${M(f.payroll)} → </u><b>${M(f.after)}</b>` : `<b>${M(f.payroll)}</b>`} <i class="${over.c}">${esc(over.t || "")}</i></span><b class="ct2">${r.selected.length || ""}</b>${extra ? `<button class="rm" data-act="dropteam" data-team="${esc(r.team)}" aria-label="Remove ${esc(r.team)}">×</button>` : ""}</div>`;
    }).join("")}${all.length < 6 ? `<span class="sel add"><b>+ Team</b>${choose("", teams.filter((t) => !taken.has(t)), "data-addteam", `<option value="">Add a team</option>`)}</span>` : ""}`;
  }

  // ------------------------------------------------------------------ who the other team is looking for
  function wantsMarkup(r) {
    const mine = r.side === "from", source = mine ? rows()[1] : rows()[0];
    if (!["from", "to"].includes(r.side)) return "";
    const wants = source?.payload?.wants, live = (wants?.entries || []).filter((w) => w.active !== false).slice(0, 3);
    const marks = typeof tradeWantHighlights === "object" ? (mine ? tradeWantHighlights.theirs : tradeWantHighlights.ours) || {} : {};
    const who = mine ? `${esc(source?.team || "")} wants` : "You want";
    if (!live.length) return `<span class="wa"><b>${who}</b><i>Nothing listed</i></span>`;
    const SHORT = {OVR: "OVR", "Salary ($M)": "Salary", "Contract years": "Years", "Injury risk": "Injury risk"};
    return `<span class="wa"><b>${who}</b>${live.map((w) => {
      const text = call("wantDescription", w, wants.roster || []) || "";
      const field = (k, v) => `<span><small>${esc(k)}</small>${esc(v)}</span>`;
      const labels = typeof WANT_LABELS === "object" ? WANT_LABELS : {};
      const parts = w.kind === "picks" ? field("Picks", text.split(" · ").slice(0, 2).join(", ").replace(/\bR1\b/g, "1st round").replace(/\bR2\b/g, "2nd round")) : field("Pos", w.kind === "upgrade" ? text.split(" · ")[0].replace("Upgrade over", "Better than") : (w.positions || []).join("/") || "Any") + (w.conditions || []).slice(0, 4).map((c) => field(SHORT[labels[c.field]] || labels[c.field] || c.field, `${{">=": "", ">": "over ", "<=": "up to ", "<": "under "}[c.op] ?? `${c.op} `}${c.value}${c.op === ">=" ? "+" : ""}`)).join("");
      const hits = Object.entries(marks).filter(([, m]) => m.text === text && m.status !== "near").map(([k]) => (r.payload?.assets || []).find((a) => `${a.kind}:${idOf(a)}` === k)).filter((a) => a && !a.frozen);
      const best = hits.sort((a, b) => (num(b.trade_value) || 0) - (num(a.trade_value) || 0))[0];
      return `<span class="ne" title="${esc(text)}">${parts}${best ? `<button data-act="toggle" data-side="${esc(r.side)}" data-kind="${esc(best.kind)}" data-id="${esc(idOf(best))}">${best.kind === "player" ? face(best) : ""}${esc(best.kind === "player" ? last(best.name) : kit.pickLine(best))}</button>` : `<i>No one</i>`}</span>`;
    }).join("")}</span>`;
  }

  // ------------------------------------------------------------------ the list
  function players(r) {
    const list = (r.payload?.assets || []).filter((a) => a.kind === "player"), chosen = new Set((r.selected || []).map(idOf));
    askOutlook(list);
    const groups = shownGroups(), cols = [...FIXED, ...groups.flatMap((g) => g.cols)], by = cols.find((c) => c.key === B.sort) || FIXED[3];
    const sorted = list.map((a) => ({a, v: by.read(a)})).sort((x, y) => (x.v === null || x.v === "" ? 1 : y.v === null || y.v === "" ? -1 : (by.text ? String(x.v).localeCompare(String(y.v)) : x.v - y.v) * B.dir) || (num(y.a.trade_value) || 0) - (num(x.a.trade_value) || 0)).map((x) => x.a);
    const width = (c) => (c.key === "name" ? "minmax(210px,2fr)" : c.key === "val" ? "minmax(100px,1fr)" : c.width >= 100 ? `minmax(${c.width}px,1fr)` : `${c.width}px`);
    const top = Math.max(60, ...list.map((a) => num(a.trade_value) || 0)), options = rows().length === 2 ? call("tradeSalaryOptions", rows()) : null;
    const grid = `--g:30px 52px ${FIXED.map(width).join(" ")} ${groups.map((g) => `14px ${g.cols.map(width).join(" ")}`).join(" ")}`;
    const h = (c) => `<button class="${c.key} ${c.text ? "tx" : ""} ${B.sort === c.key ? "on" : ""}" data-act="sort" data-key="${c.key}" data-text="${c.text ? 1 : ""}" ${c.title ? `title="${esc(c.title)}"` : ""}>${c.name}${B.sort === c.key ? `<u>${B.dir < 0 ? "▼" : "▲"}</u>` : ""}</button>`;
    const salary = (a) => { const e = options?.entries?.get(idOf(a)); if (!e || chosen.has(idOf(a))) return ""; const match = !e.remove && options.singles > 0 && e.preview.fits; return match || (e.partners.length && options.pairMarks) ? `<em class="fits" title="${esc(match ? "Salaries fit with him in the deal" : `Salaries fit with him and ${e.partners.map((p) => p.name).join(" or ")}`)}">${match ? "$" : "$2"}</em>` : ""; };
    const want = (a) => { const m = call("tradeWantMark", r.side, a); return m ? `<em class="want" title="${esc(m.title)}">✓</em>` : ""; };
    const ties = (a) => (a.ties || []).length ? `<em class="${a.ties.some((t) => t.kind === "bad") ? "bad" : "good"}" title="${esc(a.ties.map((t) => t.text).join(". "))}">${a.ties.some((t) => t.kind === "bad") ? "ϟ" : "♥"}</em>` : "";
    const cell = (c, a) => `<span class="${c.key} ${c.text ? "tx" : ""}">${c.cell(a, c.read(a))}</span>`;
    return `<div class="tb" style="${grid}"><div class="gh"><span style="grid-column:span 6"></span>${groups.map((g) => `<span></span><span style="grid-column:span ${g.cols.length}">${g.name}</span>`).join("")}</div><div class="th2"><span></span><span></span>${FIXED.map(h).join("")}${groups.map((g) => `<span></span>${g.cols.map(h).join("")}`).join("")}</div>${sorted.map((a) => {
      const id = idOf(a), v = num(a.trade_value);
      return `<div class="tr2 ${chosen.has(id) ? "sel" : ""}" data-act="toggle" data-side="${esc(r.side)}" data-kind="player" data-id="${esc(id)}"><i class="bx2" role="checkbox" aria-checked="${chosen.has(id)}" tabindex="0" aria-label="${esc(a.name)}"></i>${face(a)}<span class="name"><button data-act="card" data-id="${esc(id)}" class="${hurt(a) ? "hu" : ""}">${esc(a.name)}</button>${cross(a)}${want(a)}${ties(a)}${holdMark(a)}${salary(a)}</span><span class="pos">${esc(a.position || "—")}</span><span class="age">${a.age == null ? "—" : Math.floor(a.age)}</span><span class="val"><i style="width:${clamp((v || 0) / top, 0, 1) * 52}px"></i>${one(v)}</span>${groups.map((g) => `<span></span>${g.cols.map((c) => cell(c, a)).join("")}`).join("")}</div>`;
    }).join("") || `<p class="none wait">Loading ${esc(r.team)}…</p>`}</div>`;
  }
  const FROZEN = "Frozen by the second apron. It can't be traded.";
  function picks(r) {
    const merged = call("tradeSwapMergedIds", r.payload) || new Set(), chosen = new Set((r.selected || []).map(idOf)), incoming = r.side !== "from";
    const own = (r.payload?.assets || []).filter((a) => a.kind !== "player" && !merged.has(a.id)), have = new Set(own.map(idOf));
    // The game leaves a frozen pick out of the tradable ones and lists it with the team's draft picks.
    const list = [...own, ...(r.payload?.draft_assets || []).filter((a) => a.frozen && !have.has(idOf(a)))], years = [...new Set(list.map((a) => Number(a.season)).filter(Boolean))].sort();
    const card = (a) => { const p = pick(a, incoming), w = call("tradeWantMark", r.side, a);
      // A first-round pick frozen by the second apron stays in sight and can't be ticked (one already in an older deal can still come out).
      if (a.frozen && !chosen.has(idOf(a))) return `<div class="pc2 ice" data-words="${esc(FROZEN)}" title="${esc(FROZEN)}"><i></i>${logo(p.teams[0] || r.team)}<span><b>${esc(p.teams.join("/") || r.team)}</b><small>Frozen</small></span></div>`;
      return `<div class="pc2 ${chosen.has(idOf(a)) ? "sel" : ""}" data-act="toggle" data-side="${esc(r.side)}" data-kind="${esc(a.kind)}" data-id="${esc(idOf(a))}" data-words="${esc(p.full || p.meaning || p.note || `${p.short}, no conditions`)}"><i class="bx2" role="checkbox" aria-checked="${chosen.has(idOf(a))}" tabindex="0" aria-label="${esc(p.short)}"></i>${logo(p.teams[0] || r.team)}<span><b>${esc(p.teams.join("/") || r.team)}${w ? ` <em class="want" title="${esc(w.title)}">✓</em>` : ""}</b>${p.swap || p.note ? `<small>${p.swap ? "Swap right" : "Conditions"}</small>` : ""}</span><strong>${one(a.trade_value)}</strong></div>`; };
    if (!list.length) return `<p class="none">${esc(r.team)} has no picks to trade.</p>`;
    return `<div class="pk3" style="--n:${years.length}"><span></span>${years.map((y) => `<h5>${y}</h5>`).join("")}${[1, 2].map((round) => `<span class="rl">${round === 1 ? "First round" : "Second round"}</span>${years.map((y) => `<div>${list.filter((a) => Number(a.season) === y && Number(a.round) === round).map(card).join("")}</div>`).join("")}`).join("")}</div><p class="wd"></p>`;
  }
  function columnsMenu() {
    return `<span class="mn cm">${B.order.map((id) => `<label data-col="${id}"><input type="checkbox" data-colgroup="${id}" ${B.off.has(id) ? "" : "checked"}><span>${GROUPS[id].name.replace(", $M", "").replace(" this season", "").replace(", next five years", "")}</span><i data-grip title="Drag to move">≡</i></label>`).join("")}</span>`;
  }

  // ------------------------------------------------------------------ the drawer
  function dealColumn(all, talks) {
    const first = talks ? globalThis.TradeOffer?.firstOf?.(talks.talk) : null, table = talks ? globalThis.TradeOffer?.tableOf?.(talks.talk) : null;
    const had = first && table && globalThis.TradeOffer.packageKey(first.deal) !== globalThis.TradeOffer.packageKey(table) ? new Set(legsOf(first.deal).flatMap((l) => l.assets.map(idOf))) : null;
    const multi = all.length > 2, total = (list) => ({pay: list.reduce((s, a) => s + (num(a.salary_by_year?.[seasons()[0]]) || 0), 0), value: list.reduce((s, a) => s + (num(a.trade_value) || 0), 0)});
    const row = (a, r) => {
      const id = idOf(a), mark = had && !had.has(id) ? `<em class="ad">${first.mine ? `${esc(talks.partner)} added` : "Added"}</em>` : "", on = B.picking?.chosen.has(id), can = B.picking?.ids.has(id);
      const to = multi ? `<span class="sel to"><b>to ${esc(call("tradeAssetDestination", r.team, a, all))}</b><select data-route="${esc(call("tradeRouteKey", r.team, a))}" aria-label="Where he goes">${all.filter((x) => x.team !== r.team).map((x) => `<option ${x.team === call("tradeAssetDestination", r.team, a, all) ? "selected" : ""}>${esc(x.team)}</option>`).join("")}</select></span>` : "";
      const send = !multi && r.side === "to" && a.kind === "player" ? `<button class="el" data-act="elsewhere" data-id="${esc(id)}" title="Send him straight to a third team in this deal">Send elsewhere</button>` : "";
      const drop = B.picking ? "" : `<button class="rm" data-act="toggle" data-side="${esc(r.side)}" data-kind="${esc(a.kind)}" data-id="${esc(id)}" aria-label="Take out">×</button>`, cls = `${on ? "rej" : ""} ${B.picking ? (can ? "can" : "lock") : ""}`;
      if (a.kind !== "player") { const p = pick(a, r.side !== "from"), terms = globalThis.TradePickTerms?.eligible?.(a) && !B.picking, rule = (st().tradePickRules || []).some((x) => x.pick_id === id && x.enabled !== false); return `<div class="dr ${cls}" data-piece="${esc(id)}">${logo(p.teams[0] || r.team)}<span class="nm" title="${esc(p.full || "")}"><b>${esc(p.year ? `${p.year} ${p.round}` : p.short)}</b>${mark}${to}</span><span></span><span class="co">${terms ? `<button class="el" data-act="terms" data-id="${esc(id)}">${rule || p.note ? "Conditions" : "Add conditions"}</button>` : esc(p.note ? "Conditions" : "")}</span><b class="va">${one(a.trade_value)}</b>${drop}</div>`; }
      return `<div class="dr ${cls}" data-piece="${esc(id)}">${face(a)}<span class="nm"><button data-act="card" data-id="${esc(id)}" class="${hurt(a) ? "hu" : ""}">${esc(a.name)}</button>${cross(a)}${mark}${to}${send}</span>${rating(overall(a))}<span class="co" title="${esc(contractTitle(a))}">${esc(contract(a))}</span><b class="va">${one(a.trade_value)}</b>${drop}</div>`;
    };
    const block = (r, title, cls) => { const list = call("tradeTilesMerged", r.selected) || r.selected, t = total(list); return `<div class="dl ${cls}"><h5><span>${title}</span><i>OVR</i><i>Contract</i><i>Value</i></h5>${list.map((a) => row(a, r)).join("")}${gone(r.team)}${list.length ? `<div class="dt2"><span>Total</span><span>${t.pay ? M(t.pay) : ""}</span><b>${one(t.value)}</b></div>` : `<p class="quiet">Nothing yet</p>`}</div>`; };
    const options = !multi ? call("tradeSalaryOptions", all) : null, close = options && !options.base.fits && options.singles ? [...options.entries.entries()].filter(([, e]) => !e.remove && e.preview.fits).slice(0, 3) : [];
    return `<div class="c1">${multi ? all.map((r, i) => block(r, r.team === me() ? "You send" : `${esc(r.team)} sends`, i ? "get" : "")).join("") : block(all[0], "You send", "") + block(all[1], "You get", "get")}${close.length ? `<p class="fw"><span>Salaries fit with</span>${close.map(([id, e]) => `<button data-act="toggle" data-side="${e.side === 0 ? "from" : "to"}" data-kind="player" data-id="${esc(id)}">${face(e.asset)}${esc(last(e.asset.name))}</button>`).join("")}</p>` : options?.base?.hold && (all[0].selected.length || all[1].selected.length) ? `<p class="fw bad" title="${esc(options.base.why || "")}">${esc(options.base.text)}</p>` : ""}</div>`;
  }
  // Pieces a restored or older deal had that are gone now (trade-pocket.js, trade-fresh.js): named, never dropped quietly.
  function gone(team) {
    const s = st(), kept = s.tradePocketRestored?.save === s.currentSave ? s.tradePocketRestored.gone || [] : [], lost = s.tradeGone?.save === s.currentSave ? s.tradeGone.items || [] : [];
    return [...kept, ...lost].filter((x) => x.team === team).map((x) => `<div class="dr was"><i></i><s class="nm">${esc(x.label || x.name || "")}</s><em>${esc(x.words || "No longer available")}</em></div>`).join("");
  }
  const BAND = {no: 1, short: 2, more: 3, close: 4, yes: 5};
  function assistant() {
    const c = st().tradeCandidate;
    if (!c) return "";
    const read = c.private_read, legal = read ? read.legal !== false : c.legality?.status === "legal";
    const others = (c.evaluations || []).filter((e) => label(e.perspective_team_id) !== me()), yes = legal && others.length > 0 && others.every((e) => e.accepted);
    const band = legal ? (read ? BAND[read.band] : yes ? 5 : 2) || 0 : 0, word = legal ? texts(read?.word) || (yes ? "They accept" : "They decline") : "Not allowed";
    const issues = [...(c.legality?.issues || []), ...(c.legality?.manual_review || [])].map(texts);
    const notes = [read?.line && legal ? "" : "", !legal && read?.if_legal ? `If it were allowed: ${texts(read.if_legal)}` : "", ...(read?.teams || []).flatMap((t) => [t.market, t.memory]), ...(read?.remembered || []), ...(c.partner_read?.lines || []).map((l) => l.text)].filter(Boolean).map(texts);
    const teams = (read?.teams || []).length > 1 ? `<p>${read.teams.map((t) => `<b>${esc(t.abbrev || label(t.team_id))}</b> ${esc(texts(t.word))}`).join(" &nbsp; ")}</p>` : "";
    return `<div class="as"><h6>Your assistant <i>Only you see this</i></h6><strong class="b${band}">${esc(word)}</strong>${teams}<p>${esc((legal ? texts(read?.line) : issues[0]) || "")}</p>${band ? `<span class="mt b${band}" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= band ? "on" : ""}"></i>`).join("")}</span>` : ""}${issues.slice(legal ? 0 : 1).map((t) => `<p>${esc(t)}</p>`).join("")}${capNote(c.cap_note)}${notes.length ? `<details ${B.notes ? "open" : ""}><summary data-notes>What you know about them</summary>${[...new Set(notes)].map((t) => `<p>${esc(t)}</p>`).join("")}</details>` : ""}${yes && !read ? `<button class="bt go" data-act="apply">Accept trade</button>` : ""}</div>`;
  }
  function notices() {
    const s = st(), out = [], kept = s.tradePocketRestored?.save === s.currentSave ? s.tradePocketRestored : null, lost = s.tradeGone?.save === s.currentSave ? s.tradeGone : null;
    if (kept) out.push([`${kept.pocketed ? "Pocketed" : "Restored"} ${kept.title || ""}`, kept.status?.words, kept.status?.because, ...(kept.rule_flags || []).map((f) => f.words)].filter(Boolean).join(". "));
    if (lost?.note) out.push(texts(lost.note));
    const request = call("tradeImpactRequest");
    const locker = request?.moves?.length ? kit.lockerRead(request) : null;
    // Why buyers offer less comes first: it is about the price, the rest is the room (tradeLockerPaint's order).
    const said = locker?.data?.lines || [];
    [...said.filter((l) => l.tone === "price"), ...said.filter((l) => l.tone !== "price")].forEach((l) => out.push(texts(l.text)));
    const errors = call("tradePickRuleErrors") || [];
    errors.forEach((e) => out.push(e.message));
    const mine = rows()[0]?.selected || [], CT = globalThis.ContractTalks, box = document.createElement("template");
    box.innerHTML = [CT?.promiseWarningMarkup?.(mine, [mine]), CT?.favouriteWarningMarkup?.(mine, [mine], s.tradeCandidate)].filter(Boolean).join("");
    const bad = [...box.content.querySelectorAll("p span")].map((x) => x.textContent).filter(Boolean), more = limits().slice(1);
    return [...more.map((x) => `<p class="me ${x.bad ? "bad" : "gold"}">${esc(x.text)}</p>`), ...bad.map((t) => `<p class="me gold">${esc(t)}</p>`), ...out.map((t) => `<p class="me">${esc(t)}</p>`)].join("");
  }
  // What the salary rules say about this deal: why it is refused and what would fix it, or the hard cap it brings.
  // The first one stands beside the button that sends the deal, any others in the middle column.
  function limits() {
    const all = rows(), out = all.map((r) => call("tradeSalaryFlow", r.team, r.payload, r.selected, call("tradeReceivedAssets", r.team, all)) || {})
      .flatMap((f, i) => (f.fix ? [{bad: true, text: f.fix, i}] : f.warn ? [{text: f.warn, i}] : []));
    return out.sort((a, b) => (b.bad ? 1 : 0) - (a.bad ? 1 : 0) || a.i - b.i);
  }
  function talkColumn(talks) {
    const t = talks?.talk, thread = t?.thread || [], id = talks?.id || "";
    // A line that just came in shows as being typed first.
    const seen = B.read.get(id), nowAt = performance.now();
    if (!seen || seen.n !== thread.length) B.read.set(id, {n: thread.length, from: seen ? seen.n : thread.length, at: nowAt});
    const mark = B.read.get(id), fresh = (i) => !calm() && i >= mark.from && nowAt - mark.at < 2200;
    const said = thread.map((l, i) => `<div class="li ${esc(l.who)} ${fresh(i) && l.who === "them" ? "fresh" : ""}">${l.who === "them" ? logo(talks.partner) : ""}<p>${l.who === "you" ? "<b>You</b> " : ""}<span>${esc(l.text)}</span>${l.note ? ` <i>${esc(l.note)}</i>` : ""}</p>${fresh(i) && l.who === "them" ? `<span class="dots"><i></i><i></i><i></i></span>` : ""}</div>`).join("");
    const feel = t?.standing ? document.createElement("template") : null;
    if (feel) feel.innerHTML = globalThis.TradeTalks?.parts?.feelMarkup?.(t.standing) || "";
    return `<div class="c2">${said}${B.busy === "team" ? `<div class="li them">${logo(rows()[1]?.team)}<span class="dots on"><i></i><i></i><i></i></span></div>` : ""}${assistant()}${B.busy === "ask" ? `<div class="as"><h6>Your assistant <i>Only you see this</i></h6><span class="dots on"><i></i><i></i><i></i></span></div>` : ""}${notices()}${feel?.content.textContent.trim() ? `<p class="me">${esc(feel.content.textContent.trim())}</p>` : ""}${!said && !st().tradeCandidate && !B.busy ? `<p class="quiet">Pick what each side gives, then ask your assistant or make the offer.</p>` : ""}</div>`;
  }
  const INK = ["#79b8a8", "#83a9cc", "#ab9acb", "#cf9c78"];
  function fitColumn(legs, all) {
    const tabs = `<nav class="t3"><button data-act="dtab" data-tab="fit" class="${B.tab === "fit" ? "on" : ""}">Fit map</button><button data-act="dtab" data-tab="nums" class="${B.tab === "nums" ? "on" : ""}">Ratings</button></nav>`;
    const partner = all[1]?.team;
    if (B.tab === "nums") return `<div class="c3">${tabs}${legs.length ? numbersMarkup(legs, [me(), partner]) : `<p class="quiet">Add players to see what changes.</p>`}</div>`;
    const out = legs.filter((l) => l.from === me()).flatMap((l) => l.assets).filter((a) => a.kind === "player"), coming = legs.filter((l) => l.to === me()).flatMap((l) => l.assets).filter((a) => a.kind === "player");
    const people = [...coming.map((a) => ({a, in: true})), ...out.map((a) => ({a}))];
    if (!people.length) return `<div class="c3">${tabs}<p class="quiet">Add a player to see who he fits with.</p></div>`;
    const before = fit(me(), []), after = fit(me(), legs);
    if (!people.some((p) => idOf(p.a) === B.sel)) B.sel = idOf(people[0].a);
    const mins = (id) => [num(before?.data?.players?.[id]?.minutes), num(after?.data?.players?.[id]?.minutes)].map((v) => Math.round(v || 0));
    const chip = (p) => { const id = idOf(p.a), [b, a] = mins(id), was = p.in ? Math.round(line(p.a).min || 0) : b; const end = p.in ? a : 0; return `<button data-act="who" data-id="${esc(id)}" class="${id === B.sel ? "on" : ""}">${face(p.a)}<span>${esc(last(p.a.name))}<em class="${end > was ? "up" : end < was ? "dn" : ""}" title="Minutes a game">${was} → ${after?.data ? end : "…"}</em></span></button>`; };
    const now = people.find((p) => idOf(p.a) === B.sel), source = now.in ? after : before, data = source?.data;
    let map = `<p class="quiet wait">${source?.status === "error" ? "The fit could not be read." : "Reading the fit…"}</p>`;
    if (data) {
      const links = new Map();
      (data.pairs || []).filter((r) => [String(r.a), String(r.b)].includes(B.sel)).sort((x, y) => (num(y.strength) || 0) - (num(x.strength) || 0)).forEach((r) => { const other = String(r.a) === B.sel ? String(r.b) : String(r.a); if (!links.has(other)) links.set(other, []); links.get(other).push(r); });
      const mates = [...links.entries()].slice(0, 8), n = mates.length;
      const spot = (i) => { const a = -Math.PI / 2 + (i + .5) / Math.max(1, n) * Math.PI * 2; return [50 + Math.cos(a) * 38, 50 + Math.sin(a) * 36]; };
      const person = (id) => data.players?.[id] || {};
      map = n ? `<div class="fm"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${mates.flatMap(([, rs], i) => { const [x, y] = spot(i); return rs.slice(0, 3).map((r, k) => { const o = (k - (Math.min(rs.length, 3) - 1) / 2) * 1.6; return `<line x1="${50 + o}" y1="${50 + o}" x2="${x + o}" y2="${y + o}" stroke="${INK[r.cat] || INK[0]}" stroke-width="${2 + clamp(num(r.strength) || 0, 0, 1) * 3}" vector-effect="non-scaling-stroke"/>`; }); }).join("")}</svg><span class="fp me2" style="left:50%;top:50%">${face(now.a)}</span>${mates.map(([id, rs], i) => { const [x, y] = spot(i); return `<span class="fp" style="left:${x}%;top:${y}%;--c:${INK[rs[0].cat] || INK[0]}" data-words="${esc(rs.map((r) => r.text).join(" "))}">${face(person(id))}<b>${esc(last(person(id).name))}</b></span>`; }).join("")}</div><p class="wd">${esc(mates[0][1][0].text || "")}</p>` : `<p class="quiet">The game sees no special link between ${esc(last(now.a.name))} and ${now.in ? "your players" : "the players he leaves"}.</p>`;
    }
    return `<div class="c3">${tabs}<div class="chs">${people.map(chip).join("")}</div>${map}<span class="lg2">${(globalThis.FitMap?.LABELS || ["Complement", "Cover", "Overlap", "Competition"]).map((x, i) => `<i style="--c:${INK[i]}">${x}</i>`).join("")}</span></div>`;
  }
  function drawer(all, legs) {
    const talks = nego(), n = legs.reduce((s, l) => s + l.assets.length, 0), mode = B.drawer || (talks || st().tradeCandidate ? "open" : "min");
    const t = document.createElement("template"); t.innerHTML = talks ? globalThis.TradeTalks?.parts?.chip?.(talks.talk) || "" : "";
    const undo = st().tradeHelpUndo;
    return {mode, html: `<div class="dh" data-act="drawer" data-to="${mode === "min" ? "open" : "min"}">${talks ? logo(talks.partner) : ""}<b>${talks ? `Talks with ${esc(talks.partner)}` : n ? `Your deal: you send ${all[0].selected.length}, you get ${legs.filter((l) => l.to === me()).flatMap((l) => l.assets).length}` : "Your deal"}</b><em>${esc(t.content.textContent.trim())}</em><span>${undo ? `<button class="ln" data-act="undo">${undo.kind === "offers" ? "Back to offers" : "My deal"}</button>` : ""}<button data-act="drawer" data-to="${mode === "full" ? "open" : "full"}" aria-label="${mode === "full" ? "Smaller" : "Full height"}" title="${mode === "full" ? "Smaller" : "Full height"}">⤢</button><button data-act="drawer" data-to="${mode === "min" ? "open" : "min"}" aria-label="${mode === "min" ? "Open" : "Close"}" title="${mode === "min" ? "Open" : "Close"}">${mode === "min" ? "▴" : "▾"}</button></span></div>${mode === "min" ? "" : `<div class="db">${dealColumn(all, talks)}${talkColumn(talks)}${fitColumn(legs, all)}</div>`}`};
  }

  // ------------------------------------------------------------------ the bar
  function answers(talks) {
    const box = document.createElement("template");
    box.innerHTML = (globalThis.TradeTalks?.parts?.movesList?.(talks.talk) || []).join("");
    const read = (b) => ({label: b.textContent, move: b.dataset.talkMove || "", player: b.dataset.talkPlayer || "", all: b.hasAttribute("data-talk-all"), scope: b.dataset.talkScope || "", title: b.title, disabled: b.disabled, primary: b.classList.contains("is-primary"), pieces: b.hasAttribute("data-talk-else"), build: !b.dataset.talkMove && !b.hasAttribute("data-talk-else") && !b.hasAttribute("data-talk-dismiss")});
    const all = [...box.content.querySelectorAll("button")];
    return {main: all.filter((b) => !b.closest(".tt-decline")).map(read), decline: all.filter((b) => b.closest(".tt-decline")).map(read)};
  }
  function foot() {
    const rule = limits()[0];
    return `${rule && !B.picking ? `<p class="lim ${rule.bad ? "bad" : ""}" role="status">${esc(rule.text)}</p>` : ""}${footButtons()}`;
  }
  function footButtons() {
    const all = rows(), talks = nego(), TO = globalThis.TradeOffer, legs = builderLegs(), empty = !legs.length, errors = (call("tradePickRuleErrors") || []).length;
    const c = st().tradeCandidate, blocked = c?.private_read ? c.private_read.legal === false : c?.legality?.status === "illegal", busy = B.busy ? "disabled" : "";
    const sent = all[0]?.selected.reduce((s, a) => s + (num(a.trade_value) || 0), 0) || 0, got = legs.filter((l) => l.to === me()).flatMap((l) => l.assets).reduce((s, a) => s + (num(a.trade_value) || 0), 0);
    const share = sent + got ? sent / (sent + got) * 100 : 50, bar2 = `<i class="vl" title="Value: you send ${one(sent)}, you get ${one(got)}"><u style="flex:${share}"></u><u style="flex:${100 - share}"></u></i>`;
    const btn = (cls, act, name, extra = "") => `<button class="${cls}" data-act="${act}" ${extra} ${busy}>${name}</button>`;
    const pocket = empty ? "" : btn("ln", "bpocket", "Pocket it");
    const final = `<label class="fo" title="A final offer gets a yes or no, never a counter-offer."><input type="checkbox" data-final ${st().tradeFinalOffer ? "checked" : ""}> Final offer</label>`;
    const ask = btn("bt a", "check", "Ask your assistant", `title="Only you see the answer." ${errors || empty ? "disabled" : ""}`);
    if (B.picking) return `${bar2}<span class="wh">Pick what you'd like changed.</span>${btn("ln", "bunpick", "Cancel")}<span class="a"></span>${btn("bt go", "baskelse", "Ask for more", B.picking.chosen.size ? "" : "disabled")}`;
    if (!talks) return `${bar2}${years() ? btn("ln", "years", "Find pick years") : ""}${pocket}${final}${ask}${btn("bt go", "offer", "Make offer", errors || empty || blocked ? "disabled" : "")}`;
    const talk = talks.talk || {}, over = talk.stage === "over", changed = !over && TO.edited(talks), first = TO.firstOf?.(talk), table = TO.tableOf?.(talk);
    if (over) return `${bar2}${pocket}<span class="a"></span>${btn("bt go", "endtalks", "Close talks")}`;
    const firstLink = first && TO.packageKey(first.deal) !== TO.tilesKey() ? btn("ln", "loadfirst", first.mine ? "Your first offer" : "Their first offer") : "";
    const m = answers(talks);
    if (changed && (talk.moves || []).includes("make_offer")) return `${bar2}${pocket}${firstLink}${btn("ln", "loadback", "Undo changes")}${talk.kind === "offer" ? final : ""}${ask}${btn("bt go", "counter", esc(TO.sendLabel?.(talk) || "Send counter"), errors || empty || blocked ? "disabled" : "")}`;
    const at = (d, i, cls, list = "bmove") => btn(cls, list, esc(d.label), `data-i="${i}" title="${esc(d.title)}" ${d.disabled || (changed && d.move === "accept") ? "disabled" : ""}`);
    const go = m.main.findIndex((d) => d.primary), slot = m.main.findIndex((d, i) => i !== go && (d.build || (d.move && d.move !== "walk_away")));
    const decline = m.decline.length > 1 ? `<span class="dm"><button class="ln" data-act="bmenu" ${busy}>Decline</button>${B.menu === "decline" ? `<span class="mn up3">${m.decline.map((d, i) => `<button data-act="bdecline" data-i="${i}" title="${esc(d.title)}">${esc(d.label)}</button>`).join("")}</span>` : ""}</span>` : m.decline.map((d, i) => at(d, i, "ln", "bdecline")).join("");
    return `${bar2}${pocket}${firstLink}${changed ? btn("ln", "loadback", "Undo changes") : ""}${decline}${m.main.map((d, i) => (i === go || i === slot ? "" : at(d, i, "ln"))).join("")}${slot >= 0 ? at({...m.main[slot], label: m.main[slot].build && table ? "Change the deal" : m.main[slot].label}, slot, "bt a") : `<span class="a"></span>`}${go >= 0 ? at(m.main[go], go, "bt go") : `<span class="g2"></span>`}`;
  }
  // The help the older panel offers inside a deal of three or more teams (trade-help.js), asked of it directly.
  function helper() {
    const box = document.createElement("div");
    box.innerHTML = `<div class="trade-builder-layout"><div class="tr-terms-pop"><div class="tr-terms-card"><aside class="tr-verdict"><div class="tr-verdict-actions"></div></aside></div></div></div>`;
    globalThis.TradeHelp?.afterBuilder?.(box, {view: "deal", multi: rows().length > 2, candidate: st().tradeCandidate});
    return box;
  }
  const years = () => rows().length > 2 && Boolean(st().tradeCandidate?.proposal?.transfers) && Boolean(helper().querySelector(".th-open"));

  // ------------------------------------------------------------------ drawing
  function draw(main, fresh) {
    const all = rows(), at = side(), legs = builderLegs();
    if (!main.querySelector(":scope > .bd2")) { main._html = ""; main.innerHTML = `<div class="bd2"><div class="sb"></div><div class="lt"></div><section class="dw"></section></div>`; }
    if (st().tradeNego?.id !== B.saw) { B.saw = st().tradeNego?.id; B.drawer = ""; B.picking = null; }
    const count = (r) => (r.payload?.assets || []).filter((a) => a.kind !== "player").length;
    set(main.querySelector(".sb"), `<nav class="t2"><button data-act="kind" data-kind="players" class="${B.kind === "players" ? "on" : ""}">Players</button><button data-act="kind" data-kind="picks" class="${B.kind === "picks" ? "on" : ""}">Picks<sup>${count(at) || ""}</sup></button></nav>${wantsMarkup(at)}${B.kind === "players" ? `<span class="dm cl2"><button class="bt sm" data-act="columns">Columns ▾</button>${B.menu === "columns" ? columnsMenu() : ""}</span>` : ""}`);
    const list = main.querySelector(".lt"), who = `${at.team}|${B.kind}`;
    set(list, B.kind === "picks" ? picks(at) : players(at));
    if (list.dataset.who !== who) { list.dataset.who = who; list.scrollTop = 0; }
    const box = main.querySelector(".dw"), d = drawer(all, legs), old = box.querySelector(".c2"), stay = old ? old.scrollHeight - old.scrollTop - old.clientHeight > 8 : false, was = old?.scrollTop, count2 = (nego()?.talk?.thread || []).length;
    box.dataset.mode = d.mode;
    main.firstChild.dataset.mode = d.mode;
    if (set(box, d.html)) { const c = box.querySelector(".c2"); if (c) c.scrollTop = stay && B.lines === count2 ? was : c.scrollHeight; }
    B.lines = count2;
    const key = `${st().currentSave}|${all[1]?.team}|${all[0]?.payload?.assets?.length}|${all[1]?.payload?.assets?.length}|${st().home?.save?.current_date}`;
    if (B.wantKey !== key && all[1]?.payload?.assets) { B.wantKey = key; Promise.resolve(call("refreshTradeWantHighlights")).then(() => TD.redraw()); }
    if (fresh) globalThis.TradeOffer?.active?.();
  }
  function popups() {
    const s = st(), html = B.terms && s.tradePickTermsFor === B.terms ? call("tradePickTermsPopover") : "", open = D.host.querySelector(":scope > .tdk-pop[data-terms]");
    if (!html) { B.terms = ""; open?.remove(); return; }
    const box = open || Object.assign(document.createElement("div"), {className: "tdk-pop"});
    box.dataset.terms = "1"; box.innerHTML = html;
    if (!open) D.host.append(box);
    call("wireTradePickTermsPopover", box); call("wireTradePickTerms", box);
  }

  // ------------------------------------------------------------------ what the buttons do
  async function waitFor(kind, task) {
    if (B.busy) return;
    B.busy = kind;
    if ((B.drawer || "min") === "min") B.drawer = "open";
    paint();
    try { return await task(); } finally { B.busy = ""; paint(); }
  }
  const TO = () => globalThis.TradeOffer;
  function run(d) {
    if (!d) return;
    if (d.build) { B.drawer = "min"; return paint(); }
    if (d.pieces) {
      const talk = nego()?.talk, groups = call("unwantedGroups", talk?.current?.proposal, {buying: talk?.kind === "sell", locked: [talk?.chosen || talk?.subject_id]}) || [];
      const part = new Map(groups.flatMap((g) => g.assets.map((a) => [idOf(a), g.part])));
      if (part.size) { B.picking = {ids: new Set(part.keys()), part, chosen: new Set()}; if (B.drawer === "min") B.drawer = "open"; paint(); }
      return;
    }
    return waitFor("team", () => TO().move(d.move, {player_id: d.player || undefined, all: d.all || undefined, scope: d.scope || undefined}));
  }
  function act(name, b, event) {
    const s = st();
    if (name === "side") { if (event.target.closest("select,.sel")) return; s.tradeRosterSide = b.dataset.side; B.menu = ""; return paint(); }
    if (name === "partner") return handle(call("stepTradeWorkspaceTeam", Number(b.dataset.by)));
    if (name === "dropteam") return call("removeTradeParticipant", b.dataset.team);
    if (name === "kind") { B.kind = b.dataset.kind; return paint(); }
    if (name === "sort") { const key = b.dataset.key; B.dir = B.sort === key ? -B.dir : b.dataset.text || key === "age" ? 1 : -1; B.sort = key; return paint(); }
    if (name === "columns") { B.menu = B.menu === "columns" ? "" : "columns"; return paint(); }
    if (name === "toggle") { if (B.busy) return; B.picking = null; call("toggleAsset", b.dataset.side, b.dataset.kind, b.dataset.id); s.tradePickTermsFor = ""; return paint(); }
    if (name === "drawer") { B.drawer = b.dataset.to; return paint(); }
    if (name === "dtab") { B.tab = b.dataset.tab; return paint(); }
    if (name === "who") { B.sel = b.dataset.id; return paint(); }
    if (name === "terms") { B.terms = s.tradePickTermsFor = b.dataset.id; return paint(); }
    if (name === "elsewhere") return elsewhere(b.dataset.id);
    if (name === "undo") return helper().querySelector(".th-undo")?.click();
    if (name === "years") { const box = helper(); return TD.layer((host) => { host.append(...box.childNodes); host.querySelector(".tr-terms-pop").addEventListener("click", (e) => { if (e.target.classList.contains("tr-terms-pop")) e.target.remove(); }); host.querySelector(".th-open").click(); }); }
    if (name === "bpocket") return TD.layer((host) => globalThis.TradePocket.ask(host));
    if (name === "check") return handle(waitFor("ask", () => call("evaluateBuiltTrade")));
    if (name === "offer") return handle(waitFor("team", () => TO().make()));
    if (name === "counter") return handle(waitFor("team", () => TO().sendCounter()));
    if (name === "apply") return handle(call("applyCandidate", s.tradeCandidate, "builder"));
    if (name === "endtalks") return TO().close();
    if (name === "loadfirst") return handle(TO().loadBack(nego(), "first"));
    if (name === "loadback") { const n = nego(); return handle(TO().loadBack(n, TO().tableOf(n.talk) ? "table" : "base")); }
    if (name === "bmenu") { B.menu = B.menu === "decline" ? "" : "decline"; return paint(); }
    if (name === "bunpick") { B.picking = null; return paint(); }
    if (name === "baskelse") { const unwanted = [...B.picking.chosen]; B.picking = null; return handle(waitFor("team", () => TO().move("anything_else", {unwanted}))); }
    if (name === "bmove" || name === "bdecline") { const n = nego(); if (!n) return; B.menu = ""; const m = answers(n); return handle(run((name === "bmove" ? m.main : m.decline)[Number(b.dataset.i)])); }
  }
  function elsewhere(id) {
    const asset = (st().selectedTo || []).find((a) => idOf(a) === id);
    if (!asset || !globalThis.TradeHelp) return;
    TD.layer((host) => { host.innerHTML = `<div class="trade-builder-layout"><span hidden>${globalThis.TradeHelp.redirectControl(asset)}</span></div>`; globalThis.TradeHelp.afterBuilder(host, {view: "pick", multi: false}); host.querySelector("[data-th-redirect]")?.click(); });
  }
  let drag = null;
  D.views.builder = {
    head, draw, foot, legs: builderLegs, act,
    leave() { B.menu = ""; B.picking = null; },
    after: popups,
    change(event) {
      const t = event.target, d = t.dataset || {};
      if ("partner" in d) return handle(call("setTradeWorkspaceTeam", t.value));
      if ("addteam" in d) { const team = t.value; t.value = ""; return team && handle(call("addTradeParticipant", team)); }
      if (d.colgroup) { if (t.checked) B.off.delete(d.colgroup); else if (B.off.size < B.order.length - 1) B.off.add(d.colgroup); keepColumns(); return paint(); }
      if (d.route) { const s = st(); s.tradeAssetRoutes ||= {}; s.tradeAssetRoutes[d.route] = t.value; s.tradeCandidate = null; s.tradeIdentityPreview = null; return call("renderTradeRoom"); }
      if ("final" in d) st().tradeFinalOffer = t.checked;
    },
    click(event) {
      const t = event.target;
      if (B.menu && !t.closest?.(".dm")) { B.menu = ""; return paint(); }
      if (t.closest?.("[data-notes]")) { B.notes = !B.notes; return; }
      const r = B.picking && t.closest?.("[data-piece]");
      if (r) { const id = r.dataset.piece, p = B.picking; if (!p.ids.has(id)) return; if (!p.chosen.has(id) && [...p.chosen].some((x) => p.part.get(x) !== p.part.get(id))) p.chosen.clear(); if (p.chosen.has(id)) p.chosen.delete(id); else p.chosen.add(id); paint(); }
    },
    pointerover(event) { const w = event.target.closest?.("[data-words]"); if (w) { const p = w.closest(".lt,.c3")?.querySelector(".wd"); if (p) p.textContent = w.dataset.words; } },
    pointerdown(event) {
      const grip = event.target.closest?.("[data-grip]");
      if (!grip) return;
      event.preventDefault();
      drag = grip.closest("[data-col]").dataset.col;
      const move = (e) => { const over = D.root.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-col]"); if (!over || over.dataset.col === drag) return; const to = B.order.indexOf(over.dataset.col); B.order.splice(B.order.indexOf(drag), 1); B.order.splice(to, 0, drag); paint(); };
      const up = () => { drag = null; keepColumns(); removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
      addEventListener("pointermove", move); addEventListener("pointerup", up);
    },
    key(event) {
      if (event.key === "Escape") { if (B.menu) { B.menu = ""; paint(); return true; } if (B.picking) { B.picking = null; paint(); return true; } if (B.drawer === "full") { B.drawer = "open"; paint(); return true; } }
      const box = event.key === " " || event.key === "Enter" ? event.composedPath()[0] : null;
      if (box?.matches?.(".bx2,.tm")) { box.closest("[data-act]").click(); return true; }
      return false;
    },
  };
})();
