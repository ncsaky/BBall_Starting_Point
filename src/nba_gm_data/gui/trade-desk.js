/* trade-desk.js: the Trade Room as one page (Palate, Dec 23). The frame: title, tabs (Builder, Finder, Offers,
   Pocketed, and Block and Wants from trade-desk-lists.js), the team tabs, the payroll panel, and what the views share. trade-desk-deals.js draws a list of deals for
   trade-desk-offers.js (Offers, and Pocketed) and trade-desk-find.js (Finder); trade-desk-build.js draws the Builder.

   It draws and never decides: the deal in the tiles, the talks, the checks and the money are app-trades.js,
   trade-offer.js, trade-talks.js and trade-pocket.js, as before. app-trades.js hands over in tradeRoomModalBody (shell),
   wireTradeRoom (mount) and renderTradeRoom (repaint). Without this file, or before its styles are in, the older window
   is drawn. The Trade Market keeps its own page inside this frame (the slot).

   The page lives in a shadow root, so none of the older Trade Room styles reach it; trade-desk.css is read once into it. */
(() => {
  "use strict";
  const call = (name, ...args) => (typeof globalThis[name] === "function" ? globalThis[name](...args) : undefined);
  const st = () => (typeof state !== "undefined" ? state : globalThis.state || {});
  const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const one = (v) => (num(v) === null ? "—" : Number(v).toFixed(1));
  const signed = (v) => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`;
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
  const ord = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 >> 3) ^ 1 && n % 10] || "th"}`;
  const me = () => call("userTeam") || "";
  const label = (team) => call("teamLabel", team) || String(team || "");
  const idOf = (a) => String(a?.id ?? a?.value ?? "");
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fail = (error) => call("showToast", error?.message || String(error), true);
  const handle = (task) => Promise.resolve(task).catch(fail);
  const EASE = "cubic-bezier(.2,.8,.2,1)";

  const D = {host: null, root: null, sheet: null, view: "", y: 0, play: 0, phase: "after", held: false, payTeam: "", loop: 0, legacy: false, views: {}, forecasts: new Map(), fits: new Map(), payloads: new Map()};

  // ------------------------------------------------------------------ helpers the views share
  function teamColor(abbrev) {
    for (const hex of (typeof TEAM_BRAND_COLORS === "object" && TEAM_BRAND_COLORS[abbrev]) || []) {
      const value = String(hex || "").replace("#", "");
      if (value.length !== 6) continue;
      const [r, green, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
      if (0.2126 * r + 0.7152 * green + 0.0722 * b > 0.55) continue;
      const high = Math.max(r, green, b), low = Math.min(r, green, b), spread = high - low, light = (high + low) / 2;
      const hue = !spread ? 0 : 60 * (high === r ? ((green - b) / spread + 6) % 6 : high === green ? (b - r) / spread + 2 : (r - green) / spread + 4);
      const strength = spread ? spread / (1 - Math.abs(2 * light - 1)) : 0;
      return `hsl(${hue.toFixed(0)} ${(Math.min(strength, 0.76) * 100).toFixed(0)}% ${(clamp(light, 0.3, 0.4) * 100).toFixed(0)}%)`;
    }
    return "#3a4450";
  }
  const logo = (team, cls = "") => { const src = call("teamLogoSrc", team); return src ? `<img class="lg ${cls}" src="${esc(src)}" alt="${esc(team)}">` : `<i class="lg ${cls}"></i>`; };
  const face = (a, cls = "") => { const src = String(a?.headshot_url || "").trim(); return `<span class="fc ${cls}">${src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ""}</span>`; };
  const ink = (v) => (num(v) === null ? "" : `color:${call("tradeRatingColor", Number(v)) || "#fff"}`);
  const rating = (v, cls = "") => (num(v) === null ? `<b class="${cls}">—</b>` : `<b class="${cls}" style="${ink(v)}">${one(v)}</b>`);
  const last = (name) => String(name || "").trim().replace(/\s+(jr\.?|sr\.?|ii|iii|iv)$/i, "").split(/\s+/).slice(-1)[0] || "";
  const hurt = (a) => Boolean(call("isPlayerInjured", a?.health));
  function hurtWords(a) {
    if (!hurt(a)) return null;
    const games = call("injuryGamesRemaining", a);
    const what = String(a.health?.label || "Injured").replace(/~.*$/, "").trim();
    return {n: num(games), text: num(games) === null ? "" : `${games} game${Number(games) === 1 ? "" : "s"}`, title: [what, num(games) === null ? call("injuryReturnWords", a) : `out ${games} more game${Number(games) === 1 ? "" : "s"}`].filter(Boolean).join(": ")};
  }
  const cross = (a) => { const h = hurtWords(a); return h ? `<em class="inj" title="${esc(h.title)}">✚${h.n === null ? "" : ` ${h.n}`}</em>` : ""; };
  const holdMark = (a) => (a?.trade_hold ? `<em class="hold" title="${esc(a.trade_hold.until ? `Can't be traded until ${call("shortDate", a.trade_hold.until) || a.trade_hold.until}` : "Can't be traded now")}">🔒</em>` : "");
  const seasonNow = () => String(call("contractSeasonNow") || Object.keys(st().data?.tradeUser?.cap_by_year || {}).sort()[0] || "");
  function seasons() {
    const start = Number(seasonNow().slice(0, 4)) || 2026;
    return [0, 1, 2, 3].map((i) => `${start + i}-${String((start + i + 1) % 100).padStart(2, "0")}`);
  }
  const shortSeason = (s) => `${s.slice(2, 4)}-${s.slice(-2)}`;
  const contract = (a) => String(call("contractSpan", a)?.base || "—").replace(/ × /g, " × ");
  const contractTitle = (a) => call("contractSpan", a)?.title || "";
  function optionTag(a, season) {
    const option = call("contractOptionFor", a, season);
    return option ? `<sup class="op ${option.who === "player" ? "po" : "to"}" title="${option.who === "player" ? "Player option" : "Team option"}">${option.who === "player" ? "PO" : "TO"}</sup>` : "";
  }
  // The option years behind a contract ("$1.4M × 2" and a small +TO).
  const optionYears = (a) => { const all = call("contractSpan", a)?.options || []; return ["team", "player"].map((who) => { const n = all.filter((o) => o.who === who).length; return n ? `<sup class="op ${who === "player" ? "po" : "to"}" title="${n > 1 ? `${n} ${who} options` : `${who === "player" ? "Player" : "Team"} option`}">+${n > 1 ? n : ""}${who === "player" ? "PO" : "TO"}</sup>` : ""; }).join(""); };
  const role = (key) => { const [name] = (typeof PLAYER_ROLE_CHIPS === "object" && PLAYER_ROLE_CHIPS[key]) || [key]; return name || ""; };
  const ties = (a) => (a.ties || []).length ? `<em class="${a.ties.some((t) => t.kind === "bad") ? "bad" : "good"}" title="${esc(a.ties.map((t) => t.text).join(". "))}">${a.ties.some((t) => t.kind === "bad") ? "ϟ" : "♥"}</em>` : "";
  const offdef = (a, key) => { const v = num(a[key] ?? a.ratings?.[key]); if (v !== null || key !== "offense") return v; const parts = [a.ratings?.shooting, a.ratings?.creation, a.ratings?.passing].map(num).filter((x) => x !== null); return parts.length ? parts.reduce((x, y) => x + y, 0) / parts.length : null; };
  const overall = (a) => num(a.overall ?? a.ratings?.overall);
  // This season's line. A tile from an offer and a row from a team's list name the same numbers differently.
  const line = (a) => ({gp: num(a.gp ?? a.games), min: num(a.season_mpg ?? a.minutes_projection ?? a.mpg), pts: num(a.ppg ?? a.points_per_game), reb: num(a.rpg ?? a.rebounds_per_game), ast: num(a.apg ?? a.assists_per_game), fg: num(a.fg_pct), tp: num(a.fg3_pct), ts: num(a.ts_pct)});
  const outlook = (a) => (st().tradeOutlook?.players?.[idOf(a)] || []);
  const outlookSummary = (a) => call("tradeOutlookSummary", outlook(a));
  const askOutlook = (assets) => call("tradeOutlookFor", assets.filter((a) => a.kind === "player"));
  // "Best of WAS, [worst of BKN, PHX]" as a sentence: "The best of WAS, and the worse of BKN and PHX".
  function plainPick(note) {
    const say = (text) => {
      const m = /^((?:\w+ )?)(best|worst) of (.+)$/i.exec(text.trim());
      if (!m) return text.trim();
      const parts = m[3].split(/\s*,\s*(?![^[]*\])/).filter(Boolean).map((x) => { const inner = /^\[(.+)\]$/.exec(x); return inner ? say(inner[1]) : x; }), long = parts.some((x) => x.includes(" "));
      const word = m[1] || parts.length !== 2 ? m[2].toLowerCase() : m[2].toLowerCase() === "best" ? "better" : "worse";
      return `the ${m[1].toLowerCase()}${word} of ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")}${long && parts.length > 2 ? "," : ""} and ${parts.at(-1)}` : parts[0]}`;
    };
    const said = say(String(note || ""));
    return said ? said[0].toUpperCase() + said.slice(1) : "";
  }
  // A pick, for the team receiving it when that is known.
  function pick(a, incoming = false) {
    const asset = incoming && a.user_view && !a.receiver_view ? {...a, receiver_view: a.user_view, receiver_team: me()} : a;
    const words = call("tradePickText", asset) || {short: a.label || "", note: "", full: ""};
    const meaning = call("tradePickMeaning", a, incoming) || "";
    const teams = a.kind === "pick_swap" ? (a.original_team_abbrevs || []).filter(Boolean) : [a.original_team_abbrev].filter(Boolean);
    return {...words, meaning, teams, year: a.season, round: Number(a.round) === 2 ? "2nd round" : "1st round", swap: a.kind === "pick_swap", note: plainPick(words.note) || meaning || ""};
  }
  const pickLine = (a, incoming) => { const p = pick(a, incoming); return a.season ? `${p.year} ${p.round}` : p.short; };

  // ------------------------------------------------------------------ deals: {teams, legs [{from, to, assets}]}
  function legsOf(deal) {
    if (!deal) return [];
    if (deal.transfers) return deal.transfers.map((leg) => ({from: label(leg.from_team_id), to: label(leg.to_team_id), assets: leg.assets || []}));
    return [{from: label(deal.from_team_id || deal.from_team), to: label(deal.to_team_id || deal.to_team), assets: deal.from_assets || []},
      {from: label(deal.to_team_id || deal.to_team), to: label(deal.from_team_id || deal.from_team), assets: deal.to_assets || []}];
  }
  function builderLegs() {
    const rows = call("tradeWorkspaceParticipants") || [], legs = [];
    for (const row of rows) for (const asset of row.selected || []) {
      const to = call("tradeAssetDestination", row.team, asset, rows);
      let leg = legs.find((item) => item.from === row.team && item.to === to);
      if (!leg) legs.push(leg = {from: row.team, to, assets: []});
      leg.assets.push(asset);
    }
    return legs;
  }
  const flow = (legs, team) => ({out: legs.filter((l) => l.from === team).flatMap((l) => l.assets), in: legs.filter((l) => l.to === team).flatMap((l) => l.assets)});
  const teamsIn = (legs) => [...new Set([me(), ...legs.flatMap((l) => [l.from, l.to])])].filter(Boolean);

  // What a deal stops you doing for the rest of the season and what it adds in tax (cap_consequences.py).
  const capNote = (note) => (note?.lines?.length ? `<p class="cn">${note.lines.map((t) => `<span class="${/ down from /.test(t) ? "ok" : ""}">${esc(t)}${note.more?.length && t.startsWith("You can no longer") ? ` <u title="${esc(`Also: ${note.more.join(", ")}`)}">and ${note.more.length} more</u>` : ""}</span>`).join("")}</p>` : "");
  // Reads kept for the day: the forecast, the fit lines, a team's list. Each redraws the room when it lands.
  const dayKey = () => `${st().currentSave || ""}|${st().home?.save?.current_date || ""}|${st().data?.tradeUser?.assets?.length || 0}`;
  function keptRead(store, name, payload, day = dayKey()) {
    const key = JSON.stringify([name, day, payload]);
    const hit = store.get(key);
    if (hit) return hit;
    const entry = {status: "loading", data: null};
    if (store.size > 40) store.delete(store.keys().next().value);
    store.set(key, entry);
    call("action", name, {...call("savePayload"), ...payload}).then((data) => { entry.status = "ready"; entry.data = data; })
      .catch(() => { entry.status = "error"; }).finally(() => { if (entry.status === "ready") entry.at = performance.now(); redraw(); });
    return entry;
  }
  // A finished trade keeps the numbers it was made on: the league has moved since, so asking again would be wrong.
  const frozen = new WeakMap();
  const readsOf = (legs, teams) => (legs.length ? {forecast: forecast(legs), fit: Object.fromEntries(teams.map((t) => [t, fit(t, legs)]))} : {});
  const freeze = (legs, reads) => { if (legs && reads) frozen.set(legs, reads); };
  function forecast(legs) {
    if (frozen.has(legs)) return frozen.get(legs).forecast;
    const moves = legs.filter((l) => l.assets.length).map((l) => ({to_team: l.to, player_ids: l.assets.filter((a) => a.kind === "player").map(idOf).sort(), pick_ids: l.assets.filter((a) => a.kind === "pick").map(idOf).sort()}));
    if (!moves.length) return null;
    return keptRead(D.forecasts, "trade_forecast", {teams: teamsIn(legs), moves});
  }
  function fit(team, legs) {
    if (frozen.has(legs)) return frozen.get(legs).fit?.[team];
    const {out, in: coming} = flow(legs, team), ids = (list) => list.filter((a) => a.kind === "player").map(idOf).sort();
    return keptRead(D.fits, "lineup_fit", {...(team === me() ? {} : {team}), trade: true, swaps: false, without: ids(out), adding: ids(coming)});
  }
  const lockerRead = (request) => keptRead(D.fits, "trade_locker_note", request);
  function payload(team) {
    if (team === me() && st().data?.tradeUser?.assets) return st().data.tradeUser;
    if (team === label(st().data?.tradePartner?.team) && st().data?.tradePartner?.assets) return st().data.tradePartner;
    const key = `${dayKey()}|${team}`, hit = D.payloads.get(key);
    if (hit) return hit.data;
    const entry = {data: null};
    D.payloads.set(key, entry);
    Promise.resolve(call("tradeAssetsFor", team)).then((data) => { entry.data = data; redraw(); }).catch(() => {});
    return null;
  }

  // ------------------------------------------------------------------ net rating, league rank and the four factors
  const FACTORS = [["Net rating", (n) => n.net, -8, 8, 1], ["Offense", (n) => n.offense, 104, 121, 1], ["Defense", (n) => n.defense, 104, 121, -1],
    ["eFG%", (n) => n.own.efg, 49, 60, 1], ["Opp. eFG%", (n) => n.opponent.efg, 49, 60, -1], ["Turnovers", (n) => n.own.tov, 8, 17, -1], ["Forced turnovers", (n) => n.opponent.tov, 8, 17, 1],
    ["Off. rebounds", (n) => n.own.oreb, 16, 36, 1], ["FT rate", (n) => n.own.ftr, 12, 34, 1]];
  function change(before, after, good = 1) {
    const b = Number(one(before)), a = Number(one(after));
    return a === b ? "" : (a - b) * good > 0 ? "up" : "dn";
  }
  function numbersMarkup(legs, teams) {
    const entry = forecast(legs);
    if (!entry || entry.status === "error") return `<p class="quiet">No team numbers for this deal.</p>`;
    if (!entry.data) return `<p class="quiet wait">Working out both teams…</p>`;
    const rows = teams.map((t) => entry.data.teams.find((x) => x.abbrev === t)).filter(Boolean);
    const cell = ([, read, low, high, good], team) => {
      const b = num(read(team.before)), a = num(read(team.after));
      if (b === null || a === null) return `<span class="tk"></span><em>—</em>`;
      const cls = change(b, a, good), at = (v) => { const p = clamp((v - low) / (high - low), 0, 1); return 3 + 94 * (good < 0 ? 1 - p : p); };
      return `<span class="tk ${cls}"><u style="left:${Math.min(at(a), at(b))}%;width:${Math.abs(at(a) - at(b))}%"></u>${cls ? `<i class="was" style="left:${at(b)}%"></i>` : ""}<i style="left:${at(a)}%"></i></span><em class="${cls}">${cls ? `<s>${signed(b)}</s>` : ""}<b data-from="${b}" data-to="${a}">${signed(a)}</b></em>`;
    };
    const ranks = seasons();
    return `<div class="nums" style="--n:${rows.length}"><div class="ff"><span></span>${rows.map((t) => `<span class="h">${logo(t.abbrev)}${esc(t.abbrev)}</span>`).join("")}${FACTORS.map((f) => `<span class="k">${f[0]}</span>${rows.map((t) => cell(f, t)).join("")}`).join("")}</div>
      <div class="rk"><span class="t">League rank</span>${rows.map((t) => `<span class="h">${logo(t.abbrev)}${esc(t.abbrev)}</span>`).join("")}${ranks.map((s, i) => `<span class="k ${i === D.y ? "on" : ""}">${shortSeason(s)}</span>${rows.map((t) => { const r = t.seasons?.[i]; if (!r || num(r.after) === null) return `<em>—</em>`; const cls = r.after < r.before ? "up" : r.after > r.before ? "dn" : ""; return `<em class="${cls}">${cls ? `<s>${ord(r.before)}</s>` : ""}<b>${ord(r.after)}</b></em>`; }).join("")}`).join("")}</div></div>`;
  }

  // ------------------------------------------------------------------ the payroll panel
  // Its nodes stay for the life of the page, so a changed deal moves the bars from where they are.
  const PAY = {el: null, cols: [], key: ""};
  const M = (v) => `$${Number(v).toFixed(1)}M`;
  function payModel(legs) {
    const teams = teamsIn(legs);
    if (!teams.includes(D.payTeam)) D.payTeam = me();
    const team = D.payTeam, data = payload(team);
    if (!data?.cap_by_year) return {team, teams, cols: null};
    const {out, in: coming} = flow(legs, team), outIds = new Set(out.filter((a) => a.kind === "player").map(idOf));
    // Exact dollars where the contract gives them, so the totals here agree with the team tabs.
    const pay = (a, s) => { const shown = num(a.salary_by_year?.[s]) || 0, exact = shown && num((a.contract_terms || []).find((t) => t.start_season === s)?.salary); return exact ? exact / 1e6 : shown; };
    const roster = data.players?.length ? data.players : (data.assets || []).filter((a) => a.kind === "player");
    const cols = seasons().map((s) => {
      const cap = data.cap_by_year[s] || {}, exact = data.trade_payroll?.season === s ? data.trade_payroll : {}, dollars = (n, shown) => (num(n) === null ? num(shown) : n / 1e6);
      const total = dollars(exact.payroll, cap.salary_total_millions);
      const people = roster.filter((p) => pay(p, s) > 0).map((p) => ({id: idOf(p), name: last(p.name), pay: pay(p, s), option: call("contractOptionFor", p, s)?.who || "", out: outIds.has(idOf(p))}));
      const other = total === null ? 0 : total - people.reduce((sum, p) => sum + p.pay, 0);
      if (other > 0.4) people.push({id: "other", name: "Other", title: "Released players and other charges", pay: other, option: ""});
      const now = total ?? people.reduce((sum, p) => sum + p.pay, 0);
      const joins = coming.filter((a) => a.kind === "player" && pay(a, s) > 0).map((p) => ({id: idOf(p), name: last(p.name), pay: pay(p, s), option: call("contractOptionFor", p, s)?.who || "", in: true}));
      const delta = joins.reduce((sum, p) => sum + p.pay, 0) - people.filter((p) => p.out).reduce((sum, p) => sum + p.pay, 0);
      return {season: s, people, joins, now, after: now + delta, delta, tax: dollars(exact.tax, cap.tax_line_millions), hard: dollars(exact.hard, cap.hard_cap_millions)};
    });
    return {team, teams, cols, deal: legs.some((l) => l.assets.some((a) => a.kind === "player") && (l.from === team || l.to === team))};
  }
  function paintPayroll(legs) {
    const box = D.root.querySelector(".pay");
    if (!box) return;
    const m = payModel(legs);
    if (!PAY.el || PAY.el.parentNode !== box) {
      box.innerHTML = `<div class="pt"><h3></h3><span class="sw"><button data-act="phase" data-phase="before">Before</button><button data-act="phase" data-phase="after">After</button></span></div><p class="pl"></p><div class="pg"><div class="pa">${[0, 1, 2, 3].map((i) => `<div class="pc" data-act="season" data-y="${i}"><b class="tt"></b><span class="dt"></span><div class="cv"><i class="tx"></i><i class="hd2"></i><i class="ws"></i></div><span class="sn"></span></div>`).join("")}</div></div><div class="key"><span class="k1">Tax</span><span class="k2">Hard cap</span><span class="k3">Before</span><span class="k4">Going out</span><span class="k5">Coming in</span><span class="k6">Option year</span></div>`;
      PAY.el = box.firstChild; PAY.cols = [...box.querySelectorAll(".pc")].map((el) => ({el, segs: new Map()})); PAY.key = "";
      box.onmouseenter = () => { D.held = true; };
      box.onmouseleave = () => { D.held = false; };
    }
    box.querySelector("h3").innerHTML = m.teams.length > 1 ? `${m.teams.map((t) => `<button data-act="payteam" data-team="${esc(t)}" class="${t === m.team ? "on" : ""}" title="${esc(t)} payroll">${logo(t)}</button>`).join("")}${esc(m.team)} payroll` : `${logo(m.team)}${esc(m.team)} payroll`;
    if (!m.cols) { box.classList.add("empty"); return; }
    box.classList.remove("empty");
    PAY.model = m;
    const key = JSON.stringify([m.team, legs.map((l) => [l.from, l.to, l.assets.map(idOf)])]);
    if (key !== PAY.key) { const first = !PAY.key; PAY.key = key; if (!D.pin) D.phase = m.deal && !first && !calm() ? "before" : "after"; schedule(first ? 3000 : 260); }
    layPayroll();
  }
  function schedule(ms) {
    clearTimeout(D.loop);
    D.loop = setTimeout(() => {
      if (!D.host?.isConnected) return;
      if (D.pin || calm() || !PAY.model?.deal || document.hidden) return schedule(1500);
      if (D.held) return schedule(500);
      D.phase = D.phase === "after" ? "before" : "after";
      layPayroll();
      schedule(D.phase === "after" ? 3000 : 2000);
    }, ms);
  }
  function layPayroll() {
    const m = PAY.model, box = D.root?.querySelector(".pay");
    if (!m?.cols || !box) return;
    const after = !m.deal || D.phase === "after";
    const top = Math.max(...m.cols.flatMap((c) => [c.now, c.after, c.hard || 0, c.tax || 0])) * 1.03;
    const pct = (v) => `${(v / top * 100).toFixed(3)}%`;
    box.querySelectorAll("[data-phase]").forEach((b) => { b.classList.toggle("on", (b.dataset.phase === "after") === after); b.hidden = !m.deal; });
    const at = m.cols[D.y] || m.cols[0], now = after ? at.after : at.now;
    const pl = box.querySelector(".pl");
    pl.className = `pl ${at.hard && now > at.hard + .05 ? "bad" : at.tax && now > at.tax ? "warn" : ""}`;
    pl.textContent = at.tax === null ? "" : at.hard && now > at.hard + .05 ? `${M(now - at.hard)} over the hard cap` : now > at.tax ? `${M(now - at.tax)} over the tax line` : `${M(at.tax - now)} under the tax line`;
    m.cols.forEach((c, i) => {
      const col = PAY.cols[i], el = col.el, cv = el.querySelector(".cv"), total = after ? c.after : c.now;
      el.classList.toggle("on", i === D.y); el.classList.toggle("dim", D.y > 0 && i !== D.y);
      const tt = el.querySelector(".tt"); tt.textContent = `$${total.toFixed(1)}`; tt.classList.toggle("over", Boolean(c.hard && total > c.hard + .05));
      const dt = el.querySelector(".dt"); dt.textContent = !m.deal ? "" : Math.abs(c.delta) < .05 ? "no change" : `${c.delta > 0 ? "+" : "−"}$${Math.abs(c.delta).toFixed(1)}`; dt.className = `dt ${!m.deal || Math.abs(c.delta) < .05 ? "" : c.delta > 0 ? "dn" : "up"}`;
      el.querySelector(".sn").textContent = shortSeason(c.season);
      const mark = (sel, v) => { const node = cv.querySelector(sel); node.hidden = v === null || v === undefined; if (!node.hidden) node.style.bottom = pct(v); };
      mark(".tx", c.tax); mark(".hd2", c.hard); mark(".ws", m.deal ? c.now : null);
      const place = (list) => { let y = 0; const out = new Map(); [...list].sort((a, b) => (a.id === "other" ? 1 : b.id === "other" ? -1 : b.pay - a.pay)).forEach((p) => { out.set(p.id, y); y += p.pay; }); return out; };
      const before = place(c.people), later = place([...c.people.filter((p) => !p.out), ...c.joins]);
      const seen = new Set();
      for (const p of [...c.people, ...c.joins]) {
        seen.add(p.id);
        let node = col.segs.get(p.id);
        const fresh = !node;
        if (fresh) { node = document.createElement("div"); node.className = "sg"; node.append(document.createElement("span")); cv.append(node); col.segs.set(p.id, node); }
        const shown = after ? !p.out : !p.in, y = (after && !p.out) || p.in ? later.get(p.id) : before.get(p.id);
        if (fresh) node.style.transition = "none";
        node.className = `sg ${p.out ? "go" : p.in ? "come" : ""} ${p.option ? "opt" : ""}`;
        node.style.height = pct(p.pay); node.style.bottom = pct(y);
        node.style.transform = shown ? "none" : `translateX(${p.out ? -60 : 60}%)`; node.style.opacity = shown ? 1 : 0;
        node.title = `${p.title || p.name} ${M(p.pay)}${p.option ? `, ${p.option} option` : ""}`;
        node.firstChild.textContent = p.pay / top > .048 ? p.name : "";
        if (fresh) { node.offsetWidth; node.style.transition = ""; }
      }
      for (const [id, node] of col.segs) if (!seen.has(id)) { col.segs.delete(id); node.style.opacity = 0; setTimeout(() => node.remove(), 450); }
    });
  }

  // ------------------------------------------------------------------ the frame
  const view = () => { const s = st(); return D.views[s.tradeListOpen] ? s.tradeListOpen : s.tradeMarketOpen ? "market" : s.tradePocketOpen ? "pocket" : s.tradeOffersOpen ? "offers" : s.tradeTab === "finder" ? "finder" : "builder"; };
  const offers = () => st().data?.dashboardOffers?.offers || st().data?.offers?.offers || [];
  const seasonWords = () => `<span class="yrs"><button data-act="play" class="pb" aria-label="${D.play ? "Stop" : "Play the seasons"}" title="${D.play ? "Stop" : "Play the seasons"}">${D.play ? "❚❚" : "▶"}</button>${seasons().map((s, i) => `<button data-act="season" data-y="${i}" class="${i === D.y ? "on" : ""}">${shortSeason(s)}</button>`).join("")}</span>`;

  function shell() { return `<div id="tradeDesk" class="trade-desk" data-trade-desk></div>`; }
  const on = () => Boolean(D.sheet) && !D.legacy && typeof HTMLElement !== "undefined" && Boolean(HTMLElement.prototype.attachShadow);

  function mount() {
    const host = document.querySelector("#modalRoot #tradeDesk");
    if (!host) return false;
    if (D.host !== host || !D.root) {
      D.host = host;
      D.root = host.shadowRoot || host.attachShadow({mode: "open"});
      D.root.adoptedStyleSheets = [D.sheet];
      D.root.innerHTML = `<div class="tdk"><header class="hd"><h2>Trade Room</h2><nav class="tabs"></nav><div class="tms"></div><button class="x" data-act="close" aria-label="Close" title="Close (Esc)">×</button></header><div class="body"><main class="main"></main><aside class="pay" aria-label="Payroll"></aside></div><footer class="bot"></footer><div class="old"><slot></slot></div></div><slot name="pop"></slot>`;
      PAY.el = null;
      D.view = "";
      D.root.addEventListener("click", clicked);
      for (const type of ["change", "input"]) D.root.addEventListener(type, (event) => D.views[view()]?.[type]?.(event));
      for (const type of ["pointerover", "pointerout", "pointermove", "pointerdown", "wheel"]) D.root.addEventListener(type, (event) => D.views[view()]?.[type]?.(event), {passive: type !== "wheel"});
      schedule(3000);
    }
    paint();
    return true;
  }

  // Redraw asked for by a read that landed: one per frame, only while the room is up.
  let waiting = 0;
  function redraw() {
    if (waiting) return;
    waiting = requestAnimationFrame(() => { waiting = 0; if (D.host?.isConnected && on()) paint(); });
  }
  function repaint() {
    if (!on() || !D.host?.isConnected || D.host !== document.querySelector("#modalRoot #tradeDesk")) return false;
    paint();
    return true;
  }

  function paint() {
    const now = view(), room = D.root.querySelector(".tdk");
    const fresh = now !== D.view;
    if (fresh) { D.views[D.view]?.leave?.(); D.view = now; stopPlay(); }
    room.dataset.view = now;
    const count = {finder: D.views.finder?.count?.() || 0, offers: offers().length, pocket: globalThis.TradePocket?.data?.deals?.length || 0};
    const tab = (id, name, n = 0) => `<button data-act="tab" data-tab="${id}" class="${now === id ? "on" : ""}" aria-pressed="${now === id}">${name}${n ? `<sup>${n}</sup>` : ""}</button>`;
    set(room.querySelector(".tabs"), tab("builder", "Builder") + tab("finder", "Finder", count.finder) + tab("offers", "Offers", count.offers) + tab("pocket", "Pocketed", count.pocket) + (D.views.block ? tab("block", "Block") + tab("wants", "Wants") : "") + (now === "market" ? tab("market", "Trade Market") : ""));
    const page = D.views[now];
    set(room.querySelector(".tms"), page?.head?.() || "");
    const legacy = !page;
    room.classList.toggle("is-old", legacy);
    if (legacy) return drawOld();
    clearOld(now);
    page?.draw?.(room.querySelector(".main"), fresh);
    set(room.querySelector(".bot"), page?.foot?.() || "");
    paintPayroll(page?.legs?.() || []);
    terms();
  }
  // Sets a node's markup only when it changed, so hover, focus and scroll stay.
  function set(node, html) { if (node && node._html !== html) { node._html = html; node.innerHTML = html; return true; } return false; }

  // The Trade Market: its own page, drawn and wired by app-trades.js in the frame's slot.
  function drawOld() {
    const scroll = [...D.host.querySelectorAll("[data-trade-scroll]")].map((n) => [n.dataset.tradeScroll, n.scrollTop, n.scrollLeft]);
    const held = document.activeElement?.dataset || {}, keep = [["assetId", "assetSide"], ["pickKey", "pickField"]].map(([a, b]) => (held[a] && held[b] ? [a, held[a], b, held[b]] : null)).find(Boolean);
    D.legacy = true;
    try {
      let box = D.host.querySelector(":scope > .tdk-old");
      if (!box) { D.host.replaceChildren(); box = document.createElement("div"); box.className = "tdk-old"; D.host.append(box); }
      box.innerHTML = call("tradeRoomModalBody");
      call("wireTradeRoom");
    } finally { D.legacy = false; }
    for (const [key, top, left] of scroll) { const n = [...D.host.querySelectorAll("[data-trade-scroll]")].find((x) => x.dataset.tradeScroll === key); if (n) { n.scrollTop = top; n.scrollLeft = left; } }
    if (keep) [...D.host.querySelectorAll("*")].find((n) => n.dataset[keep[0]] === keep[1] && n.dataset[keep[2]] === keep[3])?.focus({preventScroll: true});
  }
  function clearOld(now) { D.host.querySelectorAll(":scope > .tdk-old").forEach((n) => n.remove()); if (D.popView && D.popView !== now) D.host.querySelectorAll(":scope > .tdk-pop").forEach((n) => n.remove()); }
  // A pop-up another file draws (pick conditions, Pocket, Send elsewhere): it goes in the page's own light layer, where
  // the game's styles and its wiring reach it.
  function layer(fill) {
    D.host.querySelectorAll(":scope > .tdk-pop").forEach((n) => n.remove());
    const box = document.createElement("div");
    box.className = "tdk-pop";
    box.slot = "pop";
    D.popView = view();
    D.host.append(box);
    fill(box);
    const gone = () => { if (!box.querySelector(".tr-terms-pop")) { box.remove(); watch.disconnect(); } };
    const watch = new MutationObserver(gone);
    watch.observe(box, {childList: true, subtree: true});
    gone();
    return box;
  }

  // A pick's conditions (protection, swap right): the game's own editor for the pick in state.tradePickTermsFor, opened
  // from its link in the Builder's deal or the Finder's list, and drawn again as its rules change.
  function openTerms(id) { D.terms = st().tradePickTermsFor = id; paint(); }
  function terms() {
    const html = D.terms && st().tradePickTermsFor === D.terms ? call("tradePickTermsPopover") : "", open = D.host.querySelector(":scope > .tdk-pop[data-terms]");
    if (!html) { D.terms = ""; open?.remove(); return; }
    const box = open || Object.assign(document.createElement("div"), {className: "tdk-pop", slot: "pop"});
    box.dataset.terms = "1"; box.innerHTML = html;
    if (!open) D.host.append(box);
    call("wireTradePickTermsPopover", box); call("wireTradePickTerms", box);
  }

  async function goTo(tab) {
    const s = st();
    if (tab === "market") return;
    if (tab === "block" || tab === "wants") return globalThis.TradeDesk.openList(tab);
    s.tradeListOpen = "";
    if (tab === "pocket") { s.tradeOffersOpen = false; return globalThis.TradePocket?.open?.(); }
    if (tab === "offers") return openOffers();
    s.tradeMarketOpen = false; s.tradePocketOpen = false; s.tradeOffersOpen = false;
    if (s.tradeTab === tab) return call("renderTradeRoom");
    return call("switchTradeWorkspace", tab);
  }
  // The offers list is a tab of this room. True when it opened here; false leaves it to the older window (no trading in
  // this phase, or no desk).
  async function openOffers() {
    const s = st();
    if (!on() || !["trades", "draft_trades"].some((name) => call("clipboardLegalActions")?.has(name))) return false;
    if (!s.data.dashboardOffers) s.data.dashboardOffers = await call("action", "user_trade_offers", call("savePayload"));
    globalThis.CardBoard?.updateOfferCount(offers().length);
    if (s.modal?.kind === "tradeRoom" && D.host?.isConnected) {
      s.tradeListOpen = ""; s.tradeOffersOpen = true; s.tradeMarketOpen = false; s.tradePocketOpen = false;
      s.modal.offers = offers();
      call("renderTradeRoom");
    } else {
      await call("openTradeRoomModal", "builder", {offers: true});
      if (s.modal?.kind !== "tradeRoom") return true;   // said why, or the save changed
      s.modal.offers = offers();
    }
    if (typeof seenSimOfferNotices === "function") seenSimOfferNotices();
    return true;
  }
  const inbox = () => st().modal?.kind === "tradeRoom" && Boolean(st().tradeOffersOpen) && Boolean(D.host?.isConnected);

  function stopPlay() { clearInterval(D.play); D.play = 0; }
  function season(y) { D.y = y; paint(); }
  function clicked(event) {
    const button = event.target.closest?.("[data-act]");
    const page = D.views[view()];
    if (!button) return page?.click?.(event);
    const act = button.dataset.act;
    if (act === "close") return document.querySelector("#modalRoot [data-close-modal]")?.click();
    if (act === "tab") return handle(goTo(button.dataset.tab));
    if (act === "season") { stopPlay(); return season(Number(button.dataset.y)); }
    if (act === "play") {
      if (D.play) { stopPlay(); return paint(); }
      D.play = setInterval(() => { if (!D.host?.isConnected) return stopPlay(); season((D.y + 1) % 4); }, 1300);
      return season(D.y === 3 ? 0 : D.y);
    }
    if (act === "phase") { const next = button.dataset.phase; D.pin = D.pin === next ? "" : next; D.phase = next; return layPayroll(); }
    if (act === "payteam") { D.payTeam = button.dataset.team; return paint(); }
    if (act === "card") return handle(call("dashboardPlayerCard", button.dataset.id));
    page?.act?.(act, button, event);
  }
  // Escape and the arrow keys, before the window's own (which would close the whole room).
  document.addEventListener?.("keydown", (event) => {
    if (!D.host?.isConnected || !on() || document.body.classList.contains("team-page-over") || document.querySelector(".command-overlay, .askbox, dialog[open]") || D.host.querySelector(".tdk-pop")) return;
    if (/^(input|select|textarea)$/i.test(event.composedPath()[0]?.tagName || "") && event.key !== "Escape") return;
    if (D.views[view()]?.key?.(event)) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);

  globalThis.TradeDesk = {D, on, shell, mount, repaint, redraw, openOffers, openTerms, inbox, layer, season, stopPlay, paintPayroll,
    kit: {capNote, call, st, esc, num, one, signed, clamp, ord, me, label, idOf, calm, fail, handle, EASE, teamColor, logo, face, ink, rating, last, hurt, hurtWords, cross, holdMark, seasons, shortSeason, contract, contractTitle, optionTag, optionYears, role, ties, offdef, overall, line, outlook, outlookSummary, askOutlook, pick, plainPick, pickLine, legsOf, builderLegs, flow, teamsIn, forecast, fit, readsOf, freeze, lockerRead, payload, numbersMarkup, change, set, offers, seasonWords, M}};

  const version = document.querySelector?.('script[src*="trade-desk.js"]')?.src.split("?")[1] || "";
  fetch(`/trade-desk.css${version ? `?${version}` : ""}`).then((r) => (r.ok ? r.text() : Promise.reject(new Error("no styles")))).then((css) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    D.sheet = sheet;
  }).catch(() => {});
})();
