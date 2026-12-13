// One view of Player Finder. Use its displayed grades, then intersect with the actual
// block or negotiating room only when requested. No new fit score or simulated trade.
(() => {
  "use strict";
  const skills = {
    shooting: "Shooting", defense: "Defense", overall: "Overall", offense: "Offense",
    creation: "Creation", passing: "Passing", spacing: "Spacing", rim_pressure: "Rim pressure",
    handle: "Handle", screen_nav: "Screen navigation", rim_deterrence: "Rim protection",
    rebounding: "Rebounding", screening: "Screening", assisted_finishing: "Assisted finishing",
    athleticism: "Athleticism", lateral_agility: "Lateral agility", def_effort: "Defensive effort",
    stamina: "Stamina", playoff: "Playoff level",
  };
  const value = v => v == null || v === "" || !Number.isFinite(+v) ? null : +v;
  const grade = (p, key) => value(p.ratings?.[key]);
  const salary = (p, season) => value(p.salary_by_year?.[season]);
  const nextYear = season => {
    const year = parseInt(season,10) + 1;
    return `${year}-${String(year+1).slice(-2)}`;
  };
  const age = p => value(p.age) == null ? null : Math.floor(p.age);
  const one = n => n == null ? "—" : n.toFixed(1);
  const pay = n => n == null ? "—" : compactMarketMoney(n);
  const nameOrder = (a, b) => a.name.localeCompare(b.name);
  function initial(roster, starters, season) {
    const five = roster.filter(p => starters.has(p.id));
    const first = five.length ? five : [...roster].sort((a,b) => b.minutes_projection - a.minutes_projection).slice(0,5);
    const base = first.sort((a,b) => grade(a,"overall") - grade(b,"overall") || nameOrder(a,b))[0];
    return {base: base.id, position: base.position, x: "shooting", y: "defense", market: "league",
      budget: salary(base, season) > 0, younger: false, both: false, fits: false, sort: "", desc: true};
  }

  function search(players, base, season, q, market) {
    const cap = salary(base, season), next = nextYear(season);
    const bx = grade(base, q.x), by = grade(base, q.y);
    const pool = [];
    for (const p of players) {
      if (p.team_abbrev === base.team_abbrev || p.id === base.id) continue;
      if (q.position && p.position !== q.position) continue;
      const fa = q.market === "fa";
      const entry = market?.get(p.id);
      if (q.market !== "league" && !entry) continue;
      if (!fa && (!p.team_id || p.team_abbrev === "FA")) continue;
      if (fa && q.fits && !entry.fits) continue;
      const cost = fa ? value(entry.ask) : salary(p, season);
      if (q.budget && cap > 0 && (!(cost > 0) || cost > cap)) continue;
      if (q.younger && (age(base) == null || age(p) == null || age(p) >= age(base))) continue;
      const x = grade(p, q.x), y = grade(p, q.y);
      if (x == null || y == null) continue;
      const beats = bx != null && by != null && x > bx && y > by;
      pool.push({p, x, y, beats, cost, next: fa ? null : salary(p,next), age: age(p), overall: grade(p, "overall"), name: p.name});
    }
    const rows = pool.filter(r => !q.both || r.beats);
    rows.sort((a,b) => {
      if (!q.sort && a.beats !== b.beats) return a.beats ? -1 : 1;
      const key = q.sort || "overall";
      if (a[key] == null || b[key] == null) return (a[key] == null) - (b[key] == null) || nameOrder(a,b);
      const cmp = key === "name" ? nameOrder(a,b) : a[key] - b[key];
      return (q.desc ? -cmp : cmp) || nameOrder(a,b);
    });
    return {rows, pool, bx, by};
  }

  // Axes follow the data, including extreme players. Keep a little space around each end.
  function axis(numbers) {
    const low = Math.min(...numbers), high = Math.max(...numbers);
    const step = [1,2,5,10,15,20,25,50].find(n => (high-low) <= 6*n) || Math.ceil((high-low)/6);
    const start = Math.floor(low/step)*step, end = Math.ceil(high/step)*step;
    const ticks = [];
    for (let t=start; t<=end; t+=step) ticks.push(t);
    return {ticks, pct: n => 100*(n-start+step*.45)/(end-start+step*.9)};
  }

  const esc = v => escapeHtml(String(v ?? ""));
  const attr = v => escapeAttr(String(v ?? ""));
  const face = p => playerHeadshotMarkup(p,"sc-face") || playerHeadshotMarkup({is_prospect:true},"sc-face");
  function team(p) {
    const code = p.team_abbrev, logo = teamLogoSrc(code);
    return logo ? `<img class="sc-logo" src="${attr(logo)}" alt="${attr(code)}" title="${attr(code)}">` : esc(code);
  }
  function select(key, label, list, selected) {
    return `<div class="sc-field"><small>${label}</small><select data-sc-field="${key}" aria-label="${label}">${list.map(([id, name]) =>
      `<option value="${attr(id)}"${id === selected ? " selected" : ""}>${esc(name)}</option>`).join("")}</select></div>`;
  }
  const button = (key, text, pressed, hint = "") => `<button type="button" data-sc-switch="${key}" aria-pressed="${pressed}" title="${attr(hint || text)}">${text}</button>`;
  function controls(roster, base, q, season) {
    const market = [["league","Other rosters"],["block","Trade block"]];
    if (signingsOpen()) market.push(["fa","Free agents"]);
    const props = Object.entries(skills).filter(([key]) => grade(base,key) != null);
    const cost = salary(base, season);
    return `<div class="sc-filters">
      ${select("base","Your player",roster.map(p => [p.id, `${p.position} · ${p.name}`]),q.base)}
      ${select("position","Position", [["","All"],...["PG","SG","SF","PF","C"].map(k => [k,k])],q.position)}
      ${select("market","Market",market,q.market)}
      ${select("x","Skill →",props.filter(([k]) => k !== q.y),q.x)}
      ${select("y","Skill ↑",props.filter(([k]) => k !== q.x),q.y)}
      <button type="button" data-sc-back>Player Finder</button>
    </div><div class="sc-tools">
      ${cost > 0 ? button("budget",`${pay(cost)} or less`, q.budget, `${q.market === "fa" ? "Market ask" : "Salary"} up to ${base.name}’s ${season} salary. Trade rules still apply.`) : ""}
      ${button("younger","Younger",q.younger)}
      ${q.market === "fa" ? button("fits","Fits our room",q.fits,"A guaranteed offer he would sign fits your limit and there is an open spot.") : ""}
      ${button("both","Higher in both",q.both,"Show only players rated higher in both selected skills.")}
      <span class="sc-count" role="status"></span>
    </div>`;
  }

  function chart({pool, rows, bx, by}, q, base) {
    const x = axis([bx,...pool.map(r=>r.x)]), y = axis([by,...pool.map(r=>r.y)]);
    const pos = (a,b) => `left:${x.pct(a)}%;bottom:${y.pct(b)}%`;
    const dots = rows.map(({p,x:a,y:b,beats}) => {
      const tip = `${p.name} · ${skills[q.x]} ${one(a)} · ${skills[q.y]} ${one(b)}`;
      return `<button type="button" tabindex="-1" class="sc-dot${beats?" is-both":""}" data-sc-pick="${attr(p.id)}" style="${pos(a,b)}" aria-label="${attr(tip)}" title="${attr(tip)}"></button>`;
    }).join("");
    return `<div class="sc-chart">
      <div class="sc-legend"><span>◆ ${esc(base.name)}</span><b>● Higher in both</b></div>
      <div class="sc-plot">
        <div class="sc-zone" style="${pos(bx,by)}"></div>
        ${x.ticks.map(t => `<span class="sc-x" style="left:${x.pct(t)}%"><small>${t}</small></span>`).join("")}
        ${y.ticks.map(t => `<span class="sc-y" style="bottom:${y.pct(t)}%"><small>${t}</small></span>`).join("")}
        <i class="sc-cross-x" style="left:${x.pct(bx)}%"></i><i class="sc-cross-y" style="bottom:${y.pct(by)}%"></i>
        ${dots}<i class="sc-origin" style="${pos(bx,by)}" title="${attr(base.name)}"></i>
        <strong class="sc-axis-x">${skills[q.x]} →</strong><strong class="sc-axis-y">${skills[q.y]} →</strong>
      </div></div>`;
  }

  function nextPay(p, season, full = false) {
    const next = nextYear(season), amount = salary(p,next);
    const option = contractOptionFor(p,next);
    const tag = !option ? "" : option.kind === "early_termination" ? "ETO" : option.who === "team" ? "TO" : "PO";
    const tip = option ? contractOptionMeaning(option,amount) : amount > 0 ? `${next} salary` : `No salary listed for ${next}`;
    const text = amount > 0 ? pay(amount) : "—";
    return `<span title="${attr(tip)}">${text}${tag ? ` · ${full ? option.name : tag}` : ""}</span>`;
  }

  function table(rows, q, season) {
    const cols = [["name","Player"],["age","Age"],["cost",q.market==="fa"?"Ask":"Salary"],...(q.market==="fa" ? [] : [["next", "Next year"]]),["overall","OVR"],["x",skills[q.x]],["y",skills[q.y]]]
      .filter(([key]) => key !== "overall" || ![q.x,q.y].includes(key));
    const head = cols.map(([key,label]) => {
      const on = q.sort === key;
      return `<th scope="col" aria-sort="${on ? q.desc?"descending":"ascending":"none"}"><button type="button" data-sc-sort="${key}">${label}${on ? q.desc?" ▼":" ▲":""}</button></th>`;
    }).join("");
    return `<div class="sc-scroll"><table><thead><tr>${head}</tr></thead><tbody>${rows.map(r => {
      const {p} = r;
      return `<tr data-sc-pick="${attr(p.id)}" class="${r.beats?"is-both":""}"><td><button type="button" class="sc-name" title="${attr(p.name)}">
        ${face(p)}<span>${esc(p.name)}${playerInjuryStatusMarkup(p)}</span><small>${esc(p.position)}</small>${team(p)}</button></td>
        <td>${r.age ?? "—"}</td><td>${pay(r.cost)}</td>
        ${q.market === "fa" ? "" : `<td class="sc-next">${nextPay(p,season)}</td>`}
        ${cols.slice(q.market === "fa" ? 3 : 4).map(([key])=>`<td>${one(r[key])}</td>`).join("")}</tr>`;
    }).join("")}</tbody></table></div>`;
  }

  function comparison(base, r, q, season) {
    const {p} = r;
    const fa = q.market === "fa";
    const profile = (person, cost, label) => `<button class="sc-player" type="button" data-sc-card="${attr(person.id)}" title="Open ${attr(person.name)}">
      ${face(person)}<span><small>${team(person)} ${esc(person.position)} · Age ${age(person) ?? "—"}</small><b>${esc(person.name)}</b>
      <small>${label} ${pay(cost)}</small>
      ${fa && person === p ? "" : `<small class="sc-future">Next year ${nextPay(person,season,true)}</small>`}</span></button>`;
    const grades = [...new Set([q.x,q.y,"overall","offense","defense","playoff"])].slice(0,4);
    const lines = grades.map(key => {
      const a = grade(base,key), b = grade(p,key);
      const delta = a == null || b == null ? null : +(b-a).toFixed(1);
      return `<div class="sc-match"><span>${one(a)}</span><small>${skills[key]}</small><strong>${one(b)}</strong>
        <b class="${delta>0?"sc-up":delta<0?"sc-down":""}">${delta>0?"+":""}${one(delta)}</b></div>`;
    }).join("");
    const act = fa ? signingsOpen() : tradingOpen();
    return `${profile(base,salary(base,season),"Salary")}<div>${lines}</div>${profile(p,r.cost,fa?"Market ask":"Salary")}
      <div class="sc-act"><button type="button" data-compare-open="${attr(base.id)},${attr(p.id)}">Compare</button>
      ${act ? `<button type="button" data-sc-go>${fa?"Negotiate":"Find trades"}</button>` : ""}</div>`;
  }

  function mount(root, finder) {
    const players = finder.payload.rows, teamCode = userTeam();
    const roster = players.filter(p => p.team_abbrev === teamCode && p.team_id)
      .sort((a,b) => b.minutes_projection - a.minutes_projection || nameOrder(a,b));
    const starters = new Set(rosterRows(state.data.dashboard).filter(p=>p.is_starting_five).map(p=>p.id));
    const season = contractSeasons(players)[0];
    const back = () => {
      Object.assign(state.modal, {scouting:false, title:"Player Finder"});
      renderModal();
    };
    if (!roster.length) {
      root.innerHTML = '<p>No roster to compare yet.</p><button type="button">Player Finder</button>';
      root.querySelector("button").onclick = back;
      return;
    }
    const q = finder.scout ||= initial(roster, starters, season);
    const markets = new Map();
    let room, result, base, request = 0;
    const current = () => root.isConnected && state.playerFinder === finder && state.currentSave === finder.saveId && userTeam() === teamCode;
    function pick(id, scroll) {
      const chosen = result.rows.find(r => r.p.id === id);
      if (!chosen) return;
      q.selected = id;
      for (const node of root.querySelectorAll("[data-sc-pick]")) {
        const on = node.dataset.scPick === id;
        node.classList.toggle("is-target",on);
        if (node.matches("tr")) {
          node.querySelector("button").setAttribute("aria-pressed",String(on));
          if (scroll && on) node.scrollIntoView({block:"center"});
        }
      }
      const dot = root.querySelector(".sc-dot.is-target");
      // Label only the selected dot. A crowded market still has an exact selection in the list.
      const tag = document.createElement("span");
      tag.className = "sc-tag";
      tag.textContent = chosen.p.name;
      tag.style.left = dot.style.left;
      tag.style.bottom = dot.style.bottom;
      tag.classList.toggle("sc-left",parseFloat(dot.style.left)>50);
      tag.classList.toggle("sc-below",parseFloat(dot.style.bottom)>80);
      root.querySelector(".sc-tag")?.remove();
      root.querySelector(".sc-plot").append(tag);
      root.querySelector(".sc-compare").innerHTML = comparison(base, chosen, q, season);
    }

    async function loadMarket(key) {
      if (key === "block") {
        const data = await action("team_assets",{...savePayload(),team:teamCode});
        return new Map(data.league_block.map(p=>[p.player_id,p]));
      }
      // In the summer the game owns the bidding day. Reading a new room can start it.
      const summer = ["re_signing","free_agency"].includes(state.home.save.phase);
      const data = summer ? state.data.freeagency : await action("free_agency_room",{...savePayload(),team:teamCode,seed:7});
      if (!data?.candidates) throw new Error("Open Free agents first to start the market.");
      return {room:data, players:new Map(data.candidates.map(p=>[p.id,{ask:p.ask_millions, fits:freeAgencyPlayerFitsRoom(p,data)}]))};
    }

    async function draw() {
      const token = ++request;
      base = roster.find(p=>p.id === q.base);
      root.innerHTML = `${controls(roster,base,q,season)}<div class="sc-main"></div><div class="sc-compare"></div>`;
      const main = root.querySelector(".sc-main");
      const key = q.market;
      if (key !== "league" && !markets.has(key)) {
        main.innerHTML = '<p role="status">Reading the market…</p>';
        try {
          const market = await loadMarket(key);
          if (!current() || token !== request) return;
          if (key === "fa") room = market.room;
          markets.set(key,key === "fa" ? market.players : market);
        } catch (error) {
          if (current() && token === request) main.innerHTML = `<p role="alert">${esc(error.message)} <button type="button" data-sc-retry>Try again</button></p>`;
          return;
        }
      }
      result = search(players,base,season,q,markets.get(key));
      const {rows,pool,bx,by} = result;
      if (bx == null || by == null) {
        main.innerHTML = '<p>Choose two ratings available for this player.</p>';
        return;
      }
      const count = pool.filter(r=>r.beats).length;
      root.querySelector(".sc-count").textContent = pool.length
        ? `${count} of ${pool.length} higher in both${q.sort || !rows.length ? "" : q.both || !count || count === pool.length ? " · Highest overall first" : " · Higher in both first, then overall"}`
        : "";
      if (!rows.length) {
        const full = key === "fa" && q.fits && freeAgencyOpenRosterSpots(room) === 0;
        const why = full ? "Your roster is full." : pool.length && q.both ? "Nobody here beats both ratings." : "No players match these filters.";
        main.innerHTML = `<p>${why} <button type="button" data-sc-clear>${full ? "See players without an open spot" : pool.length ? "Show all matches" : "Clear filters"}</button></p>`;
        return;
      }
      main.innerHTML = chart(result,q,base) + table(rows,q,season);
      pick(rows.find(r=>r.p.id === q.selected)?.p.id || rows[0].p.id, !!q.selected);
    }
    root.addEventListener("change", event => {
      const key = event.target.dataset.scField;
      if (!key) return;
      q[key] = event.target.value;
      if (key === "base") {
        const next = roster.find(p=>p.id === q.base);
        q.position = next.position;
        if (!(salary(next,season)>0)) q.budget = false;
      }
      q.selected = q.sort = "";
      q.desc = true;
      draw();
      root.querySelector(`[data-sc-field="${key}"] + .glass-select`)?.focus();
    });
    root.addEventListener("click", async event => {
      const t = event.target.closest("button, tr[data-sc-pick]");
      if (!t || !current()) return;
      if (t.hasAttribute("data-sc-back")) return back();
      const point = t.closest("[data-sc-pick]");
      if (point) return pick(point.dataset.scPick, point.matches(".sc-dot"));
      if (t.dataset.scSwitch) {
        const key = t.dataset.scSwitch;
        q[key] = !q[key];
        q.selected = "";
        draw();
        root.querySelector(`[data-sc-switch="${key}"]`)?.focus();
      } else if (t.dataset.scSort) {
        const key = t.dataset.scSort;
        q.desc = q.sort === key ? !q.desc : !["age","cost","next","name"].includes(key);
        q.sort = key;
        q.selected = "";
        draw();
        root.querySelector(`[data-sc-sort="${key}"]`)?.focus();
      } else if (t.hasAttribute("data-sc-clear")) {
        if (q.market === "fa" && q.fits && freeAgencyOpenRosterSpots(room) === 0) q.fits = false;
        else if (result.pool.length && q.both) q.both = false;
        else Object.assign(q,{position:"",budget:false,younger:false,both:false,fits:false});
        draw();
      } else if (t.hasAttribute("data-sc-retry")) draw();
      else if (t.dataset.scCard || t.hasAttribute("data-sc-go")) {
        t.disabled = true;
        try {
          const p = result.rows.find(r=>r.p.id === q.selected).p;
          if (t.dataset.scCard) await dashboardPlayerCard(t.dataset.scCard, {initialPage:"ratings"});
          else if (q.market === "fa" && signingsOpen()) {
            state.data.freeagency = room;
            await openFreeAgentNegotiation(p.id);
          } else if (q.market !== "fa" && tradingOpen()) {
            await openTradeRoomModal("finder",{targetTeam:p.team_abbrev,targetPlayerId:p.id});
          }
        } catch (error) { showToast(error.message,true); }
        finally { t.disabled = false; }
      }
    });
    draw();
  }
  globalThis.ScoutUpgrades = Object.freeze({mount, initial, search, axis});
})();
