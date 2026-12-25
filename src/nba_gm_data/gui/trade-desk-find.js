/* trade-desk-find.js: the Trade Room's Finder (Palate, Dec 23; frame in trade-desk.js, the list and the cards in
   trade-desk-deals.js).

   Two pages in one place. "Shopping" opens the list you pick from: your players and picks, or another team's. The
   deals the game found stand under what they would cost you, and one opens as cards. The search, its rules and what
   happens to a deal are the game's own: runTradeSearch, askFinderElse, inspectFinderTrade, TradeOffer.make. */
(() => {
  "use strict";
  const TD = globalThis.TradeDesk;
  if (!TD?.deals) return;
  const {D, kit} = TD;
  const {call, st, esc, num, me, idOf, fail, handle, logo, face, last, line, holdMark, ties, role, seasons, offdef, overall, outlook, outlookSummary, askOutlook, pick, legsOf, set} = kit;
  const F = {snap: null, sort: "val", dir: -1, sending: ""};
  const gone = new WeakMap();   // a list of found deals -> the ones you turned down, newest last
  const textOf = (html) => { const t = document.createElement("template"); t.innerHTML = html || ""; return t.content.textContent.replace(/\s+/g, " ").trim(); };

  // ------------------------------------------------------------------ what is on the page
  const getting = () => Boolean(st().tradeFinderTargetTeam);
  const chosen = () => (getting() ? st().selectedTo : st().selectedFrom) || [];
  const team = () => (getting() ? st().tradeFinderTargetTeam : st().tradeFinderScope || "");
  const here = () => st().tradeTab === "finder";
  const kept = () => { const d = st().tradeWorkspaceDrafts?.finder; return d?.save === st().currentSave ? d : null; };
  const found = () => (here() ? st().tradeResults : kept()?.results) || [];
  const near = () => ((here() ? st().tradeSearchCompleted && st().tradeNearLegal : kept()?.searchCompleted && kept()?.nearLegal) || []);
  const searching = () => Boolean(st().tradeFinderSearching);
  const picking = () => !(st().tradeFinderView === "results" && (st().tradeSearchCompleted || searching()));
  const idFor = (c) => String(c?.proposal?.id || "");
  const turned = () => { const key = found(); if (!gone.has(key)) gone.set(key, []); return gone.get(key); };
  const away = () => new Set(turned().flat());

  // ------------------------------------------------------------------ one found deal, read once per draw
  // "GSW wants Miles McBride": which pieces answer what the team getting them is looking for.
  function wants(c, legs) {
    const pieces = new Map(legs.flatMap((l) => l.assets.map((a) => [idOf(a), {a, to: l.to}]))), said = {}, sure = new Set((c.wants_matches || []).filter((w) => w.status === "exact").map((w) => String(w.asset_id)));
    for (const id of new Set((c.wants_matches || []).map((w) => String(w.asset_id)))) {
      const p = pieces.get(id), exact = sure.has(id);
      if (p) (said[`${exact ? 1 : 0}|${p.to}`] ||= {exact, who: p.to === me() ? "You want" : `${p.to} wants`, names: []}).names.push(p.a.kind === "player" ? p.a.name || p.a.label : pickName(p.a, p.to === me()));
    }
    return Object.values(said).map(({exact, who, names}) => (exact ? `${who} ${names.join(" and ")}` : `${names.join(" and ")}: close to what ${who.replace("You", "you")}`)).join(" · ");
  }
  function read(c) {
    const p = c.proposal || {}, legs = legsOf(p).filter((l) => l.assets.length), blocks = TD.blocksOf(legs), short = near().includes(c), dead = Boolean(globalThis.TradeFresh?.cardGone?.(c));
    const others = [...new Set(legs.flatMap((l) => [l.from, l.to]))].filter((t) => t && t !== me());
    const partner = getting() && others.includes(team()) ? team() : legs.find((l) => l.from === me())?.to || others[0] || "";
    // The side every deal shares stands once above them: what you send, or the player you are after.
    const head = blocks.filter((b) => (getting() ? b.coming : b.team === me())), rows = blocks.filter((b) => !head.includes(b));
    if (!rows.some((b) => (getting() ? b.team === me() : b.coming))) rows.unshift({title: getting() ? "You send nothing" : "You get nothing", team: partner, assets: []});
    const rules = (c.near_legal?.rules || []).map((r) => String(r.text || "")), none = (here() ? st().tradeFinderNoElse : kept()?.noElse)?.[idFor(c)] || "";
    const stale = dead ? c.fresh_gone : c.fresh_changed ? `${c.fresh_changed_words} Opening it checks it again.` : "";
    const words = [stale, ...rules, c.anything_else ? "Their other offer" : ""].filter(Boolean), want = wants(c, legs);
    const about = rows.filter((b) => (getting() ? b.team === me() : b.coming)).flatMap((b) => b.assets.map((a) => ({a, coming: b.coming})));
    const no = [{label: "This deal", ids: () => [idFor(c)]}, ...about.map(({a, coming}) => ({label: a.kind === "player" ? a.name || a.label : pickName(a, coming), mark: a.kind === "player" ? face(a) : logo(pick(a, coming).teams[0]), ids: () => all().filter((x) => piecesOf(x).has(idOf(a))).map(idFor)})),
      ...others.filter((t) => !(getting() && t === team())).map((t) => ({label: t, mark: logo(t), ids: () => all().filter((x) => legsOf(x.proposal).some((l) => l.from === t || l.to === t)).map(idFor)}))];
    return {id: idFor(c), c, near: short, dead, deal: p, legs, blocks, rows, head, partner, key: "", over: false, legal: short ? false : (c.legality?.status || "legal") === "legal",
      group: `${short ? "n" : "f"}|${head.flatMap((b) => b.assets.map(idOf)).sort().join()}`, text: others.join(" and "), note: [none, ...words.filter((w) => !rules.includes(w)), want].filter(Boolean).join(" · ").replace(`${others.join(" and ")} `, ""),
      line: words.length ? {text: words.join(" "), bad: dead || short} : null, mark: want ? `<em class="want" title="${esc(want)}">✓</em>` : "", issues: rules.length ? rules : [...(c.legality?.issues || []), ...(c.legality?.manual_review || [])], warnings: c.promise_warnings || [], owner: c.owner_warnings || [],
      pocket: asBuilt(c), pocketName: `Deal with ${others.join(" and ")}`,
      moves: {main: [{label: "Change the deal", run: "change", primary: short, disabled: dead}, ...(short ? [] : [{label: "Make offer", run: "send", primary: true, disabled: dead, title: `Send it to ${partner}`}])], decline: no}};
  }
  const pickName = (a, coming) => { const p = pick(a, coming); return p.year ? `${p.year} R${Number(a.round) === 2 ? 2 : 1}${p.teams.length ? ` ${p.teams.join("/")}` : ""}` : p.short; };
  const piecesOf = (c) => new Set(legsOf(c.proposal).filter((l) => (getting() ? l.from === me() : l.to === me())).flatMap((l) => l.assets.map(idOf)));
  // A pick the deal puts new conditions on is pocketed as the pick and its conditions (as inspectFinderTrade opens it).
  function asBuilt(c) {
    const terms = (c.pick_obligation_terms || []).filter((t) => t.pending_asset_grant), swap = (list) => (list || []).map((a) => { const t = terms.find((x) => x.id === (a.id || a.value)); return t ? {kind: "pick", id: t.primary_pick_id || t.team_a_pick_id} : a; });
    const p = c.proposal || {}, rules = {pick_rules: c.ui_pick_rules || []};
    return p.transfers ? {...p, ...rules, transfers: p.transfers.map((l) => ({...l, assets: swap(l.assets)}))} : {...p, ...rules, from_assets: swap(p.from_assets), to_assets: swap(p.to_assets)};
  }

  // Deals that ask for the same things stand together, in the order the search ranked them.
  const all = () => [...found(), ...near()];
  function items() {
    const no = away(), groups = new Map();
    for (const c of all()) if (!no.has(idFor(c))) { const {group} = read(c); groups.set(group, [...(groups.get(group) || []), c]); }
    return [...groups.values()].flat();
  }
  const count = () => { const no = away(), pocketed = L.O.save === st().currentSave ? L.O.pocketed : new Set(); return found().filter((c) => !no.has(idFor(c)) && !pocketed.has(idFor(c))).length; };

  // ------------------------------------------------------------------ the deals
  const L = TD.deals({
    key: "trade-desk-finder-columns", groups: [["outlook", "Outlook"], ["contract", "Contract"], ["stats", "Stats"], ["roles", "Roles"], ["risk", "Injury risk"]], shown: ["ratings", "outlook", "contract", "stats"],
    decline: "Not interested", declineTitle: "Not interested in", heads: true, id: idFor, items, read, round: (a) => `R${Number(a.round) === 2 ? 2 : 1}`,
    top: (right) => bar(right),
    before(m, prev) {
      const out = [];
      if (m.near && !prev?.near) { if (!prev) out.push({id: "none", cls: "sgn", html: nothing()}); out.push({id: "near", cls: "sgn", html: "<h4>We’d do these if you can make them legal</h4>"}); }
      if (m.group !== prev?.group) out.push({id: `g:${m.group}`, cls: "sgp", html: m.head.map((b) => L.table(b)).join("")});
      return out;
    },
    empty: () => (searching() ? `<p class="wait" role="status">Finding trades…</p>` : all().length ? "<p>No deals left.</p>" : nothing()),
    foot() {
      const n = away().size, pocketed = all().filter((c) => L.O.pocketed.has(idFor(c)) && idFor(c) !== L.O.open).length;
      return searching() ? "" : `${n ? `<span>${n} hidden</span><button data-act="undo">Undo</button>` : ""}${pocketed ? `<span>${pocketed} pocketed</span><button data-act="showpocketed">Show</button>` : ""}`;
    },
    more: (m, off) => (!m.near && !m.dead && call("finderElseGroups", m.deal)?.length ? `<button class="ln" data-act="else" ${off} title="${getting() ? "Say what of yours you’d rather keep; they look for something else of about the same value" : "Say what you don’t want; they look for something else of about the same value"}">Anything else?</button>` : ""),
    pieces: (m) => call("finderElseGroups", m.deal),
    under: (a, m, coming) => (coming && !m.near && !m.dead && !m.deal.transfers ? `<button class="el sx" data-act="elsewhere" data-who="${esc(idOf(a))}" title="Open this trade and send him straight to a third team">Send elsewhere</button>` : ""),
    panels: (m) => ((m.c.evaluations || []).length ? [["why", "Trade analysis"]] : []),
    panel: (id, m) => analysis(m),
    async ask(m, unwanted) {
      const list = st().tradeResults, at = list.indexOf(m.c);
      if (at < 0) return;
      L.O.busy = m.id; L.paint();
      try {
        await call("askFinderElse", at, unwanted, {querySelectorAll: () => []});
        if (L.O.open === m.id && list[at] !== m.c) L.O.open = idFor(list[at]);
      } finally { L.O.busy = ""; L.O.picking = null; L.paint(); }
    },
    async run(m, d) {
      if (d.ids) return hide(m, d.ids());
      if (L.O.busy) return;
      L.O.busy = m.id; L.O.menu = ""; L.paint();
      try {
        await openInBuilder(m);
        if (d.run === "send" && st().tradeTab === "builder") D.views.builder.act("offer", {dataset: {}});
      } finally { L.O.busy = ""; L.paint(); }
    },
    act(name, b, m) {
      if (name === "undo") { turned().pop(); L.paint(); return true; }
      if (name === "else" && m) { L.pickPieces(m); return true; }
      if (name === "elsewhere" && m) { handle(openInBuilder(m).then(() => { if (st().tradeTab === "builder") D.views.builder.act("elsewhere", {dataset: {id: b.dataset.who}}); })); return true; }
      return shop(name, b);
    },
  });
  const openInBuilder = (m) => (m.near ? call("inspectFinderTrade", near().indexOf(m.c), near()) : call("inspectFinderTrade", found().indexOf(m.c)));
  // Turned down: the deal, everything with that player or pick, or everything with that team. The next one opens.
  function hide(m, ids) {
    const before = L.list().map(idFor), was = L.O.open, at = before.indexOf(was);
    turned().push(ids);
    L.O.menu = "";
    if (!was || !ids.includes(was)) return L.paint();
    const no = away(), next = before.slice(at).find((id) => !no.has(id)) || before.slice(0, at).reverse().find((id) => !no.has(id)) || "";
    return L.open(next);
  }
  // Your side of the value sum, and what the search knows of the others (tradeEvaluationPanel decides what may be shown).
  function analysis(m) {
    const cols = (m.c.evaluations || []).map((e) => {
      const box = document.createElement("template");
      box.innerHTML = call("tradeEvaluationPanel", e) || "";
      const q = (sel) => [...box.content.querySelectorAll(sel)], text = (n) => n?.textContent.replace(/\s+/g, " ").trim() || "";
      const [name, answer] = q("header > *").map(text), pairs = [...q(".trade-evaluation-score").map((n) => [...n.children].map(text)), ...q("dl > div").map((n) => [...n.children].map(text))], said = [...q(".trade-evaluation-refusal"), ...q("li")].map(text), help = q(".trade-value-help p").map(text).filter(Boolean);
      return `<section><h5>${logo(name)}${esc(name)}<span>${esc(answer || "")}</span></h5><dl>${pairs.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>${said.map((t) => `<p>${esc(t)}</p>`).join("")}${help.length ? `<details><summary>Why this decision?</summary>${help.map((t) => `<p>${esc(t)}</p>`).join("")}</details>` : ""}</section>`;
    });
    return `<div class="why">${cols.join("")}</div>`;
  }
  // An empty search says why, and offers the one thing left to try.
  function nothing() {
    const s = st(), blocked = s.tradeFinderBlocked || [];
    if (blocked.length) { const box = document.createElement("template"); box.innerHTML = call("tradeResultCards", []) || ""; const read = (sel) => textOf(box.content.querySelector(sel)?.innerHTML); return `<b>Can’t be traded yet</b><p>${esc(read(".trade-results-empty p"))}</p>`; }
    if (s.tradeFinderGaveAway && !getting()) return "<b>No takers</b><p>No team would take this package, even for less. Adding a pick to it may help.</p>";
    return `<b>No matching offers</b><p>No team had a legal trade for this. Try another team, or change what you ${getting() ? "ask for" : "send"}.</p>${getting() ? "" : `<button class="bt" data-act="giveaway" title="Search again, allowing offers worth less than what you are shopping">Just get rid of it</button>`}`;
  }

  // ------------------------------------------------------------------ the line above: what you shop, and to whom
  function bar(right) {
    const s = st(), open = picking(), mine = call("tradeTilesMerged", chosen()) || chosen(), names = mine.map((a) => (a.kind === "player" ? a.name || a.label : pickName(a, getting())));
    const said = !names.length ? (open ? "" : "Pick") : names.length > (open ? 2 : 3) ? `${names.length} players and picks` : names.join(names.length > 2 ? ", " : " and ");
    const people = `${mine.slice(0, 4).map((a) => (a.kind === "player" ? face(a) : logo(pick(a, getting()).teams[0]))).join("")}<b>${esc(said)}</b>`;
    const teams = (s.teams || []).filter((t) => t.abbrev !== me()), at = team();
    const who = `<span class="wt2"><small>${getting() ? "from" : "with"}</small><button data-act="fstep" data-by="-1" aria-label="Previous team">‹</button><span class="sel">${at ? logo(at) : ""}<b>${esc(at || "Any team")}</b><select data-fteam aria-label="${getting() ? "Team to get from" : "Teams to search"}">${getting() ? "" : `<option value="">Any team</option>`}${teams.map((t) => `<option value="${esc(t.abbrev)}" ${t.abbrev === at ? "selected" : ""}>${esc(`${t.abbrev} ${t.name || ""}`)}</option>`).join("")}</select></span><button data-act="fstep" data-by="1" aria-label="Next team">›</button></span>`;
    const left = open ? `<nav class="t2"><button data-act="fmode" data-get="" class="${getting() ? "" : "on"}">Shopping</button><button data-act="fmode" data-get="1" class="${getting() ? "on" : ""}">Getting</button></nav><span class="sh8 at">${people}</span>${who}`
      : `<button class="sh8" data-act="shop" aria-expanded="false"><small>${getting() ? "Getting" : "Shopping"}</small>${people}<u aria-hidden="true">⌄</u></button>${who}`;
    const errors = (call("tradePickRuleErrors") || []).length;
    const end = open ? `<span class="fe"><button class="ln" data-act="fclear" ${chosen().length ? "" : "disabled"}>Clear</button>${F.snap ? `<button class="ln" data-act="fcancel">Cancel</button>` : ""}<button class="bt go sm" data-act="find" ${chosen().length && !errors ? "" : "disabled"}>Find deals</button></span>` : "";
    return `<div class="fb">${left}<span class="sp8"></span>${right}${end}</div>`;
  }

  // ------------------------------------------------------------------ the list you pick from
  const inches = (a) => { const m = /(\d+)\D+(\d+)?/.exec(a.height || ""); return m ? Number(m[1]) * 12 + Number(m[2] || 0) : null; };
  const played = (k) => (a) => { const s = line(a); return s.gp === 0 ? null : s[k]; };
  const READ = {name: (a) => last(a.name), pos: (a) => a.position || "", age: (a) => num(a.age), ht: inches, ovr: overall, off: (a) => offdef(a, "offense"), def: (a) => offdef(a, "defense"),
    n1: (a) => num(outlook(a)[1]?.overall), n2: (a) => num(outlook(a)[2]?.overall), n3: (a) => num(outlook(a)[3]?.overall), ceil: (a) => num(outlookSummary(a)?.high), con: (a) => num(a.salary_by_year?.[seasons()[0]]),
    min: played("min"), pts: played("pts"), reb: played("reb"), ast: played("ast"), fg: played("fg"), tp: played("tp"), ts: played("ts"), orole: (a) => role(a.primary_off_role), drole: (a) => role(a.primary_def_role), risk: (a) => num(a.health_risk), val: (a) => num(a.trade_value)};
  const FROZEN = "Frozen by the second apron. It can't be traded.";
  function roster(box) {
    const data = st().data?.[getting() ? "tradePartner" : "tradeUser"], owner = getting() ? team() : me(), on = new Set(chosen().map(idOf));
    if (!data?.assets) return `<p class="none wait">Loading ${esc(owner)}…</p>`;
    const people = data.assets.filter((a) => a.kind === "player"), by = READ[F.sort] || READ.val;
    askOutlook(people);
    L.fitContracts(people);
    L.widths(box, "44px ");
    const sorted = people.map((a) => ({a, v: by(a)})).sort((x, y) => (x.v === null || x.v === "" ? 1 : y.v === null || y.v === "" ? -1 : (typeof x.v === "string" ? x.v.localeCompare(y.v) : x.v - y.v) * F.dir) || (num(y.a.trade_value) || 0) - (num(x.a.trade_value) || 0)).map((x) => x.a);
    const merged = call("tradeSwapMergedIds", data) || new Set(), own = data.assets.filter((a) => a.kind !== "player" && !merged.has(a.id)), have = new Set(own.map(idOf));
    const picks = [...own, ...(data.draft_assets || []).filter((a) => a.frozen && !have.has(idOf(a)))].sort((a, b) => (num(b.trade_value) || 0) - (num(a.trade_value) || 0));
    const head = (name, sort) => `<div class="hr rh ${sort ? "" : "two"}"><span></span>${sort ? L.cols().map(([k, text]) => `<button class="${k === "name" ? "nm" : k} ${F.sort === k ? "on" : ""}" data-act="fsort" data-key="${k}">${k === "name" ? name : text}${F.sort === k ? `<u>${F.dir < 0 ? "▼" : "▲"}</u>` : ""}</button>`).join("") : `<span class="nm">${name}</span>`}</div>`;
    const tick = (a, name) => `<i class="bx2" role="checkbox" aria-checked="${on.has(idOf(a))}" tabindex="0" aria-label="${esc(name)}"></i>`;
    const want = (a) => { const m = call("tradeWantMark", getting() ? "to" : "from", a); return m ? `<em class="want" title="${esc(m.title)}">✓</em>` : ""; };
    const attrs = (a) => `data-act="tick" data-kind="${esc(a.kind)}" data-id="${esc(idOf(a))}"`, cls = (a) => (on.has(idOf(a)) ? "sel" : "");
    const terms = (a) => (on.has(idOf(a)) && globalThis.TradePickTerms?.eligible?.(a) ? `<button class="el" data-act="fterms" data-id="${esc(idOf(a))}">${(st().tradePickRules || []).some((r) => r.pick_id === idOf(a) && r.enabled !== false) ? "Conditions" : "Add conditions"}</button>` : "");
    const errors = (call("tradePickRuleErrors") || []).map((e) => `<p class="wn">${esc(e.message)}</p>`).join("");
    return `<div class="ros">${errors}${head("Players", true)}${sorted.map((a) => L.row(a, {coming: getting()}, {lead: tick(a, a.name), extra: `${want(a)}${ties(a)}${holdMark(a)}`, attrs: attrs(a), cls: cls(a)})).join("")}${picks.length ? head("Picks") : ""}${picks.map((a) => (a.frozen && !on.has(idOf(a)) ? L.row(a, {coming: getting()}, {lead: "<i></i>", extra: /frozen/i.test(a.condition_summary || "") ? "" : `<em class="fz" title="${esc(FROZEN)}">Frozen</em>`, cls: "ice"}) : L.row(a, {coming: getting()}, {lead: tick(a, pickName(a, getting())), extra: `${want(a)}${terms(a)}`, attrs: attrs(a), cls: cls(a)}))).join("")}</div>`;
  }

  // What Cancel goes back to: the search as it stood, while nothing in the league has moved since.
  const moment = () => `${st().currentSave}|${st().home?.save?.current_date || ""}|${globalThis.TradeFresh?.known ?? ""}|${st().data?.tradeUser?.assets?.length || 0}`;
  const FIELDS = ["tradeFinderTargetTeam", "tradeFinderScope", "tradeResults", "tradeSearchCompleted", "tradeNearLegal", "tradeFinderNoElse", "tradeFinderGaveAway", "tradeFinderBlocked", "tradeFinderBlockedFrom", "tradePartner"];
  const keep = () => { const s = st(); F.snap = {at: moment(), fields: Object.fromEntries(FIELDS.map((k) => [k, s[k]])), from: [...s.selectedFrom], to: [...s.selectedTo], rules: [...(s.tradePickRules || [])]}; };
  async function back() {
    const s = st(), snap = F.snap;
    F.snap = null;
    if (!snap || snap.at !== moment()) return L.paint();
    const partner = s.tradePartner;
    Object.assign(s, snap.fields, {selectedFrom: snap.from, selectedTo: snap.to, tradePickRules: snap.rules, tradeFinderView: "results"});
    if (partner !== s.tradePartner) { s.data.tradePartner = {}; L.paint(); await call("loadTradeRoomAssets"); }
    L.paint();
  }
  async function search(options) {
    const s = st();
    F.snap = null;
    L.O.open = ""; L.O.top = 0;
    s.tradeFinderSearching = true; s.tradeFinderView = "results";
    L.paint();
    D.root.querySelector(".ls")?.scrollTo?.(0, 0);
    try { await call("runTradeSearch", options); } catch (error) { fail(error); } finally { s.tradeFinderSearching = false; L.paint(); }
  }
  function shop(name, b) {
    const s = st();
    if (name === "shop") { keep(); L.O.open = ""; L.O.menu = ""; TD.stopPlay(); D.y = 0; s.tradeFinderView = "pick"; L.paint(); }
    else if (name === "fcancel") handle(back());
    else if (name === "fclear") { s.tradePickRules = []; s.selectedFrom = []; s.selectedTo = []; s.tradeResults = []; s.tradeSearchCompleted = false; s.tradeFinderView = "pick"; L.paint(); }
    else if (name === "fmode") { if (Boolean(b.dataset.get) !== getting()) handle(call("setTradeFinderMode", Boolean(b.dataset.get))); }
    else if (name === "fstep") handle(call("stepTradeWorkspaceTeam", Number(b.dataset.by)));
    else if (name === "fsort") { const key = b.dataset.key; F.dir = F.sort === key ? -F.dir : ["name", "pos", "age", "orole", "drole"].includes(key) ? 1 : -1; F.sort = key; L.paint(); }
    else if (name === "tick") call("toggleAsset", getting() ? "to" : "from", b.dataset.kind, b.dataset.id);
    else if (name === "fterms") TD.openTerms(b.dataset.id);
    else if (name === "find") handle(search());
    else if (name === "giveaway") handle(search({giveAway: true}));
    else return false;
    return true;
  }

  // ------------------------------------------------------------------ the view
  function draw(main, fresh) {
    if (F.save !== st().currentSave) Object.assign(F, {save: st().currentSave, snap: null});
    if (!picking()) return L.view.draw(main, fresh);
    if (!main.querySelector(":scope > .ofs[data-of=shop]")) { main._html = ""; main.innerHTML = `<div class="ofs" data-of="shop"><div class="tp"></div><div class="ls"></div></div>`; }
    set(main.querySelector(".tp"), bar(L.ticks()));
    const box = main.querySelector(".ls"), who = `${getting()}|${team()}`;
    set(box, roster(box));
    if (getting() && box.dataset.who && box.dataset.who !== who) box.scrollTop = 0;
    box.dataset.who = who;
  }
  const sum = (list) => list.reduce((n, a) => n + (num(a.trade_value) || 0), 0);
  D.views.finder = {...L.view, draw, count, search,
    legs: () => (picking() ? (chosen().length ? [getting() ? {from: team(), to: me(), assets: chosen()} : {from: me(), to: team(), assets: chosen()}] : []) : L.view.legs()),
    // The open deal's value, side against side, along the bottom.
    foot() {
      const m = picking() ? null : L.now();
      if (!m) return "";
      const out = sum(m.legs.filter((l) => l.from === me()).flatMap((l) => l.assets)), got = sum(m.legs.filter((l) => l.to === me()).flatMap((l) => l.assets)), share = out + got ? out / (out + got) * 100 : 50;
      return `<i class="vl" title="Value: you send ${out.toFixed(1)}, you get ${got.toFixed(1)}"><u style="flex:${share}"></u><u style="flex:${100 - share}"></u></i>`;
    },
    change(event) { if ("fteam" in (event.target.dataset || {})) return handle(call("setTradeWorkspaceTeam", event.target.value)); L.view.change(event); },
    key(event) {
      if (picking()) {
        if (event.key === "Escape" && F.snap) { handle(back()); return true; }
        const box = event.key === " " || event.key === "Enter" ? event.composedPath()[0] : null;
        if (box?.matches?.(".bx2")) { box.closest("[data-act]").click(); return true; }
        return false;
      }
      return L.view.key(event);
    },
  };
})();
