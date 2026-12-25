/* trade-desk-lists.js: Trade block and Trade wants as two tabs of the Trade Room (frame in trade-desk.js, the table in
   trade-desk-deals.js). Everything the two older windows did (home-desk.js, team-wants.js) is here in the room's look.

   It draws and never decides: who a front office would list, what a want means and what may be saved are the server's
   (set_team_block, set_team_wants) and team-wants.js's. The older windows are still used when the room can't open. */
(() => {
  "use strict";
  const TD = globalThis.TradeDesk;
  if (!TD?.deals) return;
  const {D, kit} = TD;
  const {call, st, esc, num, me, label, idOf, fail, handle, logo, face, last, contract, optionYears, ties, holdMark, offdef, overall, outlook, outlookSummary, askOutlook, line, role, seasons, set} = kit;
  const ROOM = 6, TOP = 12;
  const team6 = () => (st().teams || []).map((t) => t.abbrev).filter((t) => t && t !== me()).sort();
  const steps = (list, at, by) => list[(Math.max(0, list.indexOf(at)) + by + list.length) % list.length];
  const pickTeam = (stops, at, key, none) => `<span class="wt2"><button data-act="${key}step" data-by="-1" aria-label="Previous team">‹</button><span class="sel">${at ? logo(at) : ""}<b>${esc(at || none)}</b><select data-${key}team aria-label="Team">${stops.map((t) => `<option value="${esc(t)}" ${t === at ? "selected" : ""}>${esc(t || none)}</option>`).join("")}</select></span><button data-act="${key}step" data-by="1" aria-label="Next team">›</button></span>`;
  const teamPage = (t) => `<button class="ln" data-act="teampage" data-team="${esc(t)}">Team page</button>`;

  // ------------------------------------------------------------------ the block
  const B = {sort: "val", dir: -1, others: false, team: "", rec: null, turn: 0, sure: null, busy: false};
  const desk = () => { const d = st().data?.assetsDesktop?.payload; return d && label(d.team) === me() ? d : null; };
  const mine = () => { const d = st().data?.tradeUser; return d?.assets && label(d.team) === me() ? d : desk(); };
  const listed = (d) => new Set([...(d?.team_block_player_ids || []), ...(d?.team_block_pick_ids || [])].map(String));
  const L = TD.deals({key: "trade-desk-block-columns", groups: [["outlook", "Outlook"], ["contract", "Contract"], ["minutes", "Minutes"], ["stats", "Stats"], ["roles", "Roles"], ["risk", "Injury risk"]], shown: ["ratings", "outlook", "contract", "stats"], id: idOf, items: () => [], read: (x) => x, empty: () => "", round: (a) => `R${Number(a.round) === 2 ? 2 : 1}`});
  const played = (k) => (a) => { const s = line(a); return s.gp === 0 ? null : s[k]; };
  const inches = (a) => { const m = /(\d+)\D+(\d+)?/.exec(a.height || ""); return m ? Number(m[1]) * 12 + Number(m[2] || 0) : null; };
  const READ = {name: (a) => last(a.name), pos: (a) => { const i = ["PG", "SG", "SF", "PF", "C"].indexOf(String(a.position || "").split(/[/-]/)[0]); return i < 0 ? null : i; }, age: (a) => num(a.age), ht: inches, ovr: overall, off: (a) => offdef(a, "offense"), def: (a) => offdef(a, "defense"),
    n1: (a) => num(outlook(a)[1]?.overall), n2: (a) => num(outlook(a)[2]?.overall), n3: (a) => num(outlook(a)[3]?.overall), ceil: (a) => num(outlookSummary(a)?.high), con: (a) => num(a.salary_by_year?.[seasons()[0]]),
    mpg: (a) => num(a.minutes_projection ?? a.mpg), min: played("min"), pts: played("pts"), reb: played("reb"), ast: played("ast"), fg: played("fg"), tp: played("tp"), ts: played("ts"), orole: (a) => role(a.primary_off_role), drole: (a) => role(a.primary_def_role), risk: (a) => num(a.health_risk), val: (a) => num(a.trade_value)};
  function sorted(rows) {
    const by = READ[B.sort] || READ.val, gone = (v) => v === null || v === "" || v === undefined;
    return rows.map((a) => ({a, v: by(a)})).sort((x, y) => (gone(x.v) || gone(y.v) ? gone(x.v) - gone(y.v) : (typeof x.v === "string" ? x.v.localeCompare(y.v) : x.v - y.v) * B.dir) || (num(y.a.trade_value) || 0) - (num(x.a.trade_value) || 0)).map((x) => x.a);
  }
  const head = (name) => `<div class="hr rh"><span></span>${L.cols().map(([k, text]) => `<button class="${k === "name" ? "nm" : k} ${B.sort === k ? "on" : ""}" data-act="bsort" data-key="${k}">${k === "name" ? name : text}${B.sort === k ? `<u>${B.dir < 0 ? "▼" : "▲"}</u>` : ""}</button>`).join("")}<span class="fd2"></span></div>`;
  const plain = (name) => `<div class="hr rh two"><span></span><span class="nm">${name}</span></div>`;
  const find = (a, kind, team) => `<button class="el fd" data-act="bfind" data-kind="${kind}" data-id="${esc(idOf(a))}" data-team="${esc(team)}" title="Find trades for ${esc(a.name || a.label || "this pick")}">Find</button>`;
  // A row with one more cell at its end (Find), so the names keep their column.
  const withEnd = (html, end) => html.replace(/<\/div>$/, `<span class="fd2">${end}</span></div>`);

  function ownList(d) {
    const on = listed(d), full = on.size >= ROOM, tick = (id, name) => `<i class="bx2" role="checkbox" aria-checked="${on.has(id)}" ${full && !on.has(id) ? `aria-disabled="true"` : ""} tabindex="0" aria-label="${esc(name)} on your block"></i>`;
    const row = (a, kind) => {
      const id = idOf(a), name = a.name || a.label || "", off = full && !on.has(id);
      return withEnd(L.row(a, {}, {lead: tick(id, name), extra: kind === "player" ? `${ties(a)}${holdMark(a)}` : "", cls: `${on.has(id) ? "sel" : ""} ${off ? "ice" : ""}`, attrs: `data-act="block" data-kind="${kind}" data-id="${esc(id)}" ${off ? `title="Your block holds ${ROOM}"` : ""}`}), on.has(id) ? find(a, kind, me()) : "");
    };
    const people = d.assets.filter((a) => a.kind === "player"), picks = [...(d.picks || [])].sort((a, b) => (num(b.trade_value) || 0) - (num(a.trade_value) || 0));
    return `<div class="ros">${head("Players")}${sorted(people).map((a) => row(a, "player")).join("") || `<p class="none">Nobody on the roster.</p>`}${plain("Picks")}${picks.map((a) => row({...a, kind: a.kind || "pick"}, "pick")).join("") || `<p class="none">No picks you can trade.</p>`}</div>`;
  }
  // The league's rows name the same things a little differently.
  const theirs = (d) => (d?.league_block || []).map((r) => ({...r, kind: "player", id: r.player_id}));
  function otherRows(d) {
    const all = theirs(d), value = (a, b) => (num(b.trade_value) || 0) - (num(a.trade_value) || 0);
    return B.team ? all.filter((r) => r.team_abbrev === B.team) : [...all].sort(value).slice(0, TOP);
  }
  function otherList(d) {
    const rows = sorted(otherRows(d));
    return `<div class="ros">${head("Players")}${rows.map((a) => withEnd(L.row(a, {}, {lead: `<span class="tl" title="${esc(a.team_abbrev)}">${logo(a.team_abbrev)}</span>`, attrs: `data-act="card" data-id="${esc(idOf(a))}"`}), find(a, "player", a.team_abbrev))).join("") || `<p class="none">${B.team ? `${esc(B.team)} has nobody on the block.` : "Nobody is on the block around the league."}</p>`}</div>`;
  }
  // Who a front office in your place would list, each with why. Nothing changes until "Use this block".
  const advice = (d) => { const by = new Map(d.assets.filter((a) => a.kind === "player").map((a) => [idOf(a), a])); return (d.block_recommendation || []).map((r) => ({...r, player: by.get(String(r.player_id))})).filter((r) => r.player).slice(0, ROOM); };
  function adviceList(d) {
    const rows = advice(d);
    if (!rows.length) return `<p class="none">Nobody on your roster stands out as a player to shop right now.</p>`;
    return `<div class="ros rc"><div class="hr rh two"><span></span><span class="nm">Players</span><span>Pos</span><span>Age</span><span>OVR</span><span>Contract</span><span>Value</span><span class="nm">Why</span></div>${rows.map(({player: a, reasons}) => `<div class="rw ${B.rec.has(idOf(a)) ? "sel" : ""}" data-act="brec" data-id="${esc(idOf(a))}"><i class="bx2" role="checkbox" aria-checked="${B.rec.has(idOf(a))}" tabindex="0" aria-label="${esc(a.name)}"></i><span class="nm">${face(a)}<button data-act="card" data-id="${esc(idOf(a))}">${esc(a.name)}</button></span><span>${esc(a.position || "—")}</span><span>${num(a.age) === null ? "—" : Math.floor(a.age)}</span><span>${kit.rating(overall(a))}</span><span>${esc(contract(a))}${optionYears(a)}</span><span class="val">${kit.one(a.trade_value)}</span><span class="nm wy">${esc((reasons || []).join(". "))}</span></div>`).join("")}</div>`;
  }
  function blockBar(d) {
    const tabs = `<nav class="t2"><button data-act="bview" class="${B.others ? "" : "on"}">Your block</button><button data-act="bview" data-others="1" class="${B.others ? "on" : ""}">Other teams</button></nav>`;
    if (!d) return `<div class="fb">${tabs}</div>`;
    if (B.rec) {
      const now = listed(d), same = !(d.team_block_pick_ids || []).length && now.size === B.rec.size && [...B.rec].every((id) => now.has(id)), rows = advice(d).length;
      return `<div class="fb"><b class="ttl">Recommended</b><span class="nt3">${!rows ? "" : same ? "This is your block now." : now.size ? "Replaces what is on your block now." : ""}</span><span class="sp8"></span><span class="fe"><button class="ln" data-act="brecoff">${rows ? "Cancel" : "Back"}</button>${rows ? `<button class="bt go sm" data-act="brecuse" ${B.busy ? "disabled" : ""}>Use this block</button>` : ""}</span></div>`;
    }
    if (B.others) { const n = otherRows(d).length; return `<div class="fb">${tabs}${pickTeam(["", ...team6()], B.team, "b", "Top of the league")}<span class="nt3">${n} player${n === 1 ? "" : "s"}</span>${B.team ? teamPage(B.team) : ""}<span class="sp8"></span>${L.ticks()}</div>`; }
    return `<div class="fb">${tabs}<span class="nt3"><b>${listed(d).size}</b> of ${ROOM}</span><span class="sp8"></span>${L.ticks()}${st().simulationRunning ? "" : `<span class="fe"><button class="ln" data-act="brecon">Recommended</button></span>`}</div>`;
  }
  // The list changes at once and the save follows. The whole list goes each time, so the newest answer is the one that
  // counts; a refusal puts the last saved list back and says why.
  async function saveBlock(players, picks) {
    const put = (p, k) => [st().data?.tradeUser, desk()].forEach((d) => { if (d && label(d.team) === me()) { d.team_block_player_ids = p; d.team_block_pick_ids = k; } });
    const d = mine(), save = st().currentSave, turn = ++B.turn;
    if (B.sure?.save !== save || !B.waiting) B.sure = {save, players: d.team_block_player_ids || [], picks: d.team_block_pick_ids || []};
    B.waiting = (B.waiting || 0) + 1;
    put(players, picks);
    TD.redraw();
    try {
      const done = await call("action", "set_team_block", {...call("savePayload"), team: me(), player_ids: players, pick_ids: picks});
      if (done?.status !== "updated") throw new Error(done?.reason || "Could not update the trade block.");
      if (save !== st().currentSave) return false;
      B.sure = {save, players: done.team_block_player_ids, picks: done.team_block_pick_ids};
      if (turn === B.turn) put(B.sure.players, B.sure.picks);
      return true;
    } catch (error) {
      if (save === st().currentSave && turn === B.turn) put(B.sure.players, B.sure.picks);
      fail(error);
      return false;
    } finally { B.waiting -= 1; TD.redraw(); }
  }
  function toggle(kind, id) {
    const d = mine(), on = listed(d);
    if (st().simulationRunning || (!on.has(id) && on.size >= ROOM)) return;   // not while days are played, as before
    const flip = (list) => (on.has(id) ? list.filter((x) => String(x) !== id) : [...list, id]);
    const players = d.team_block_player_ids || [], picks = d.team_block_pick_ids || [];
    return saveBlock(kind === "player" ? flip(players) : players, kind === "player" ? picks : flip(picks));
  }
  // The Finder with this player or pick in it, searching at once (as the older list's Find did).
  async function findFor(kind, id, team) {
    const s = st();
    Object.assign(s, {tradePartner: team, selectedFrom: [], selectedTo: [], tradeResults: []});
    await call("openTradeRoomModal", "finder", {targetTeam: team, [kind === "pick" ? "targetPickId" : "targetPlayerId"]: id});
    if (s.modal?.kind === "tradeRoom" && s.tradeTab === "finder") await D.views.finder.search();
  }
  const page = (main, name) => { if (!main.querySelector(`:scope > .ofs[data-of="${name}"]`)) { main._html = ""; main.innerHTML = `<div class="ofs" data-of="${name}"><div class="tp"></div><div class="ls"></div></div>`; } return main.querySelector(".ls"); };
  const boxKey = (event) => { const box = event.key === " " || event.key === "Enter" ? event.composedPath()[0] : null; if (!box?.matches?.(".bx2")) return false; box.closest("[data-act]").click(); return true; };

  D.views.block = {
    draw(main) {
      if (B.save !== st().currentSave) Object.assign(B, {save: st().currentSave, rec: null, team: "", others: false});
      const box = page(main, "block"), d = mine(), tab = B.rec ? "rec" : B.others ? `o|${B.team}` : "own";
      set(main.querySelector(".tp"), blockBar(d));
      const people = !d ? [] : B.others ? otherRows(d) : d.assets.filter((a) => a.kind === "player");
      askOutlook(people);
      L.fitContracts(people);
      L.widths(box, "44px ", 50);
      const held = D.root.activeElement?.closest?.(".rw")?.dataset.id;
      const drew = set(box, !d ? `<p class="none wait">Loading your list…</p>` : B.rec ? adviceList(d) : B.others ? otherList(d) : ownList(d));
      if (drew && held) [...box.querySelectorAll(".rw")].find((n) => n.dataset.id === held)?.querySelector(".bx2")?.focus({preventScroll: true});
      if (box.dataset.tab !== tab) box.scrollTop = 0;
      box.dataset.tab = tab;
    },
    act(name, b) {
      if (name === "block") return void toggle(b.dataset.kind, b.dataset.id);
      if (name === "bfind") return handle(findFor(b.dataset.kind, b.dataset.id, b.dataset.team));
      if (name === "bview") { B.others = Boolean(b.dataset.others); B.rec = null; }
      else if (name === "bstep") B.team = steps(["", ...team6()], B.team, Number(b.dataset.by));
      else if (name === "bsort") { const key = b.dataset.key; B.dir = B.sort === key ? -B.dir : ["name", "pos", "age", "orole", "drole"].includes(key) ? 1 : -1; B.sort = key; }
      else if (name === "brecon") B.rec = new Set(advice(mine()).map((r) => idOf(r.player)));
      else if (name === "brecoff") B.rec = null;
      else if (name === "brec") { const id = b.dataset.id; if (!B.rec.delete(id)) B.rec.add(id); }
      else if (name === "brecuse") {
        // The picks you listed yourself stay while they fit beside the players.
        const ids = [...B.rec], picks = (mine().team_block_pick_ids || []).slice(0, Math.max(0, ROOM - ids.length));
        B.busy = true;
        saveBlock(ids, picks).then((ok) => { B.busy = false; if (ok) B.rec = null; TD.redraw(); });
      }
      else if (name === "teampage") return void openTeam(b.dataset.team);
      TD.redraw();
    },
    change(event) { if ("bteam" in (event.target.dataset || {})) { B.team = event.target.value; return TD.redraw(); } L.view.change(event); },
    key(event) { if (event.key === "Escape" && B.rec) { B.rec = null; TD.redraw(); return true; } return boxKey(event); },
  };

  // ------------------------------------------------------------------ the wants
  const W = {rec: null, busy: false, reading: "", failed: ""};
  const whose = () => st().wantsTeam || me();
  const wants = () => { const r = st().wantsRead; return r?.save === st().currentSave && r.team === whose() ? r.payload : null; };
  const editing = () => st().wantEditor?.inRoom && st().wantEditor.save === st().currentSave && whose() === me() ? st().wantEditor : null;
  const say = (w, roster) => String(call("wantDescription", w, roster) || "").replace(/>=/g, "≥").replace(/<=/g, "≤").split(" · ");
  const terms = (w, roster) => { const [first, ...rest] = say(w, roster); return `<b class="wn2">${esc(first)}</b><span class="wt3">${rest.map((t) => `<i>${esc(t)}</i>`).join("")}</span>`; };
  function readWants() {
    const key = `${st().currentSave}|${whose()}`;
    if (wants() || W.reading === key || W.failed === key) return;
    W.reading = key;
    Promise.resolve(call("readTeamWants", whose())).catch((error) => { W.failed = key; fail(error); }).finally(() => { W.reading = ""; TD.redraw(); });
  }
  function wantList(p) {
    const own = whose() === me(), rows = p.entries || [], full = rows.length >= ROOM, ed = editing();
    const acts = (i) => `<span class="wa2"><button data-act="wmove" data-i="${i}" data-by="-1" aria-label="Move want ${i + 1} up" title="Higher priority" ${i ? "" : "disabled"}>↑</button><button data-act="wmove" data-i="${i}" data-by="1" aria-label="Move want ${i + 1} down" title="Lower priority" ${i < rows.length - 1 ? "" : "disabled"}>↓</button><button class="el" data-act="wedit" data-i="${i}">Edit</button><button class="el" data-act="wdrop" data-i="${i}">Remove</button></span>`;
    const more = own ? p.recommended || [] : [];
    return `<div class="ros ws2"><div class="wh2"><b>${own ? "Your wants" : `${esc(whose())} wants`}</b></div>${rows.map((w, i) => `<div class="wr ${w.active === false ? "ice" : ""} ${ed?.index === i ? "sel" : ""}" ${w.reason ? `title="${esc(w.reason)}"` : ""}><span class="wi">${i + 1}</span>${terms(w, p.roster)}${own ? acts(i) : ""}</div>`).join("") || `<p class="none">${own ? "No published wants." : "No current wants."}</p>`}${more.length ? `<div class="wh2"><b>Recommended</b></div>${more.map((w, i) => `<div class="wr"><span class="wi"></span>${terms(w, p.roster)}<span class="wy">${esc(w.reason || "")}</span><span class="wa2"><button class="el" data-act="wadd" data-i="${i}" ${full ? `disabled title="You can publish ${ROOM}"` : ""}>Add</button></span></div>`).join("")}` : ""}</div>`;
  }
  // The whole suggested list. Its headlines are the older window's own words.
  function suggested(p) {
    const box = document.createElement("template");
    box.innerHTML = globalThis.HomeDesk?.wantsBody?.(p) || "";
    const heads = [...box.content.querySelectorAll(".desk-rec-who b")].map((n) => n.textContent);
    return (p.suggestions || []).map((w, i) => ({w, head: heads[i] || ""}));
  }
  function suggestedList(p) {
    const rows = suggested(p);
    if (!rows.length) return `<p class="none">No wants to suggest right now.</p>`;
    return `<div class="ros ws2 rc2">${rows.map(({w, head}, i) => `<div class="wr can ${W.rec.has(i) ? "sel" : ""}" data-act="wrec" data-i="${i}" data-id="${i}"><i class="bx2" role="checkbox" aria-checked="${W.rec.has(i)}" tabindex="0" aria-label="${esc(head)}"></i><b class="wn2">${esc(head)}</b><span class="wt3">${say(w, p.roster).map((t) => `<i>${esc(t)}</i>`).join("")}</span></div>`).join("")}</div>`;
  }
  const choice = (name, options, now, attrs) => { const at = options.find(([v]) => String(v) === String(now)); return `<span class="sel ch3"><b>${esc(at ? at[1] : now ?? "")}</b><u aria-hidden="true">⌄</u><select ${attrs} aria-label="${esc(name)}">${options.map(([v, text]) => `<option value="${esc(v)}" ${String(v) === String(now) ? "selected" : ""}>${esc(text)}</option>`).join("")}</select></span>`; };
  const OPS = [[">=", "≥"], [">", ">"], ["<=", "≤"], ["<", "<"], ["=", "="]];
  function editor({draft: w, payload: p, index}) {
    const picks = w.kind === "picks", swap = picks && w.swap, next = Array.from({length: 7}, (_, i) => [i + 1, `Next ${i + 1}`]);
    const field = (name, html) => `<div class="ef"><span>${name}</span>${html}</div>`, prop = (name, key, options) => field(name, choice(name, options, w[key], `data-wprop="${key}"`));
    const kinds = [["player", "Player profile"], ["youth", "Young upside"], ["rotation", "Rotation help"], ["upgrade", "Upgrade a player"], ["picks", "Draft capital"], ["swap", "First-round pick swap"], ...(p.recommended || p.suggestions || []).map((r, i) => [`suggestion:${i}`, `Suggested: ${say(r, p.roster).join(", ")}`])];
    const labels = typeof WANT_LABELS === "object" ? Object.entries(WANT_LABELS) : [], roster = (p.roster || []).map((r) => [r.id, `${r.name}${r.position ? `, ${r.position}` : ""}`]);
    if (w.kind === "upgrade" && !roster.some(([id]) => id === w.target_player_id)) roster.unshift([w.target_player_id, "Former roster player, inactive"]);
    const body = picks
      ? `${swap ? "" : prop("Round", "round", [[1, "Round 1"], [2, "Round 2"]])}${prop("From draft", "from", next)}${prop("Through draft", "through", next)}${swap ? "" : `${prop("Protection", "protection", [["any", "Any"], ["light", "Top-4 or less"], ["unprotected", "Unprotected only"]])}${prop("Quality", "quality", [["any", "Any"], ["premium", "Premium"]])}`}`
      : `${w.kind === "upgrade" ? prop("Upgrade over", "target_player_id", roster) : ""}${field("Positions", `<span class="ep">${["PG", "SG", "SF", "PF", "C"].map((x) => `<label><input type="checkbox" data-wpos="${x}" ${(w.positions || []).includes(x) ? "checked" : ""}> ${x}</label>`).join("")}</span>`)}
        ${(w.conditions || []).map((c, i) => `<div class="ec" data-i="${i}">${choice(`Condition ${i + 1}`, labels, c.field, `data-wcond="field" data-i="${i}"`)}${choice(`Condition ${i + 1} comparison`, OPS, c.op, `data-wcond="op" data-i="${i}"`)}<input type="number" step="0.1" value="${esc(c.value ?? "")}" data-wcond="value" data-i="${i}" aria-label="Condition ${i + 1} value"><button class="el" data-act="wcdrop" data-i="${i}" aria-label="Remove condition ${i + 1}">Remove</button></div>`).join("")}<button class="ln" data-act="wcadd" ${(w.conditions || []).length >= 8 ? "disabled" : ""}>Add a condition</button>`;
    return `<section class="we"><h3>${index === null ? "Add a want" : `Edit want ${index + 1}`}</h3><div class="es">${field("Looking for", choice("Looking for", kinds, swap ? "swap" : w.kind, "data-wkind"))}${body}</div><p class="er" role="alert"></p><div class="eb"><button class="ln" data-act="wcancel">Cancel</button><button class="bt go" data-act="wpublish">Publish</button></div></section>`;
  }
  function wantBar(p) {
    const own = whose() === me(), n = (p?.entries || []).length;
    if (W.rec) return `<div class="fb"><b class="ttl">Recommended</b><span class="nt3">${n && p?.suggestions?.length ? "Replaces the wants you have published." : ""}</span><span class="sp8"></span><span class="fe"><button class="ln" data-act="wrecoff">${p?.suggestions?.length ? "Cancel" : "Back"}</button>${p?.suggestions?.length ? `<button class="bt go sm" data-act="wrecuse" ${W.busy ? "disabled" : ""}>Use these wants</button>` : ""}</span></div>`;
    return `<div class="fb">${pickTeam([me(), ...team6()], whose(), "w", "")}${own ? `<span class="nt3"><b>${n}</b> of ${ROOM}</span>` : teamPage(whose())}<span class="sp8"></span>${own && p ? `<span class="fe"><button class="ln" data-act="wrecon">Recommended</button><button class="bt ${editing() ? "" : "go"} sm" data-act="wnew" ${n >= ROOM ? `disabled title="You can publish ${ROOM}"` : ""}>Add a want</button></span>` : ""}</div>`;
  }
  const saveWants = (rows, p, options) => Promise.resolve(call("saveTeamWants", rows, p.revision, options)).then(() => true, (error) => { fail(error); return false; });
  const fresh = (w, i = 0) => ({...structuredClone(w), id: `want_${globalThis.crypto?.randomUUID?.() || `${Date.now()}_${i}`}`});
  const drop = () => { if (st().wantEditor?.inRoom) st().wantEditor = null; };
  async function edit(index) {
    if (await call("prepareWantEditor", index)) st().wantEditor.inRoom = true;
    TD.redraw();
  }
  function publish() {
    const ed = editing();
    if (!ed) return;
    if ((ed.draft.conditions || []).some((c) => num(c.value) === null)) { D.root.querySelector(".we .er").textContent = "Give every condition a number."; return; }
    const rows = structuredClone(ed.payload.entries);
    if (ed.index === null) rows.push(ed.draft); else rows[ed.index] = ed.draft;
    drop();
    saveWants(rows, ed.payload);
  }
  function openTeam(team) { return (globalThis.TeamPage?.open || globalThis.openTeamPage)?.(team); }

  D.views.wants = {
    draw(main) {
      if (W.save !== st().currentSave) Object.assign(W, {save: st().currentSave, rec: null, failed: ""});
      readWants();
      const p = wants(), ed = W.rec ? null : editing(), box = page(main, "wants"), ofs = box.parentNode;
      set(main.querySelector(".tp"), wantBar(p));
      const held = D.root.activeElement?.dataset || {};
      const drew = set(box, !p ? `<p class="none ${W.failed ? "" : "wait"}">${W.failed ? "The wants could not be read." : "Loading wants…"}</p>` : W.rec ? suggestedList(p) : wantList(p));
      if (drew && held.act) [...box.querySelectorAll("[data-act]")].find((n) => n.dataset.act === held.act && n.dataset.i === held.i && n.dataset.by === held.by)?.focus({preventScroll: true});
      let side = ofs.querySelector(":scope > .ed");
      if (ed && !side) { side = document.createElement("aside"); side.className = "ed"; ofs.append(side); }
      ofs.classList.toggle("has-ed", Boolean(ed));
      if (ed) { if (side._draft !== ed.draft || side._stamp !== ed.stamp) { side._draft = ed.draft; side._stamp = ed.stamp; side.innerHTML = editor(ed); } } else side?.remove();
    },
    act(name, b) {
      const s = st(), p = wants(), i = Number(b.dataset.i), ed = editing(), rows = () => structuredClone(p.entries || []), again = () => { ed.stamp = (ed.stamp || 0) + 1; };
      if (name === "wstep") { drop(); W.rec = null; W.failed = ""; s.wantsTeam = steps([me(), ...team6()], whose(), Number(b.dataset.by)); }
      else if (name === "teampage") return void openTeam(b.dataset.team);
      else if (name === "wnew") return handle(edit(null));
      else if (name === "wedit") return handle(edit(i));
      else if (name === "wcancel") drop();
      else if (name === "wpublish") return publish();
      else if (name === "wcadd") { ed.draft.conditions.push({field: "overall", op: ">=", value: 75}); again(); }
      else if (name === "wcdrop") { ed.draft.conditions.splice(i, 1); again(); }
      else if (name === "wdrop") { drop(); const next = rows(); next.splice(i, 1); saveWants(next, p, {delay: 300}); }
      else if (name === "wmove") { drop(); const next = rows(), j = i + Number(b.dataset.by); [next[i], next[j]] = [next[j], next[i]]; saveWants(next, p, {delay: 300}); }
      else if (name === "wadd") { const row = p.recommended?.[i]; if (row && (p.entries || []).length < ROOM) saveWants([...rows(), fresh(row)], p); }
      else if (name === "wrecon") { drop(); W.rec = new Set((p.suggestions || []).map((_, k) => k)); }
      else if (name === "wrecoff") W.rec = null;
      else if (name === "wrec") { if (!W.rec.delete(i)) W.rec.add(i); }
      else if (name === "wrecuse") {
        W.busy = true;
        saveWants([...W.rec].sort((x, y) => x - y).map((k) => fresh(p.suggestions[k], k)), p).then((ok) => { W.busy = false; if (ok) W.rec = null; TD.redraw(); });
      }
      TD.redraw();
    },
    change(event) {
      const t = event.target, d = t.dataset || {}, ed = editing();
      if ("wteam" in d) { drop(); W.rec = null; W.failed = ""; st().wantsTeam = t.value; return TD.redraw(); }
      if (!ed) return;
      const w = ed.draft;
      if ("wkind" in d) ed.draft = call("wantPreset", t.value, ed.payload);
      else if (d.wprop) w[d.wprop] = ["round", "from", "through"].includes(d.wprop) ? Number(t.value) : t.value;
      else if (d.wpos) w.positions = ["PG", "SG", "SF", "PF", "C"].filter((x) => (x === d.wpos ? t.checked : (w.positions || []).includes(x)));
      else if (d.wcond === "field" || d.wcond === "op") w.conditions[Number(d.i)][d.wcond] = t.value;
      else return;
      if (!d.wpos) ed.stamp = (ed.stamp || 0) + 1;
      TD.redraw();
    },
    input(event) { const t = event.target, ed = editing(); if (ed && t.dataset?.wcond === "value") ed.draft.conditions[Number(t.dataset.i)].value = t.value === "" ? null : Number(t.value); },
    leave() { drop(); W.rec = null; },
    key(event) {
      if (event.key === "Escape" && (W.rec || editing())) { drop(); W.rec = null; TD.redraw(); return true; }
      return boxKey(event);
    },
  };

  // The sidebar's Trade block and Trade wants open here. False: the room can't open now, so the older window does.
  TD.openList = async (kind) => {
    const s = st();
    if (!TD.on() || !["trades", "draft_trades"].some((name) => call("clipboardLegalActions")?.has(name))) return false;
    if (kind === "wants") s.wantsTeam = me(); else Object.assign(B, {others: false, rec: null});
    if (s.modal?.kind === "tradeRoom" && D.host?.isConnected) {
      Object.assign(s, {tradeListOpen: kind, tradeOffersOpen: false, tradeMarketOpen: false, tradePocketOpen: false});
      call("renderTradeRoom");
    } else await call("openTradeRoomModal", s.tradeTab || "builder", {list: kind});
    return true;
  };
})();
