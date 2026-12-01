/* League › Trades (TRADE-REGRADES, 2026-11-30; board "Next up" item 4, "A game that remembers").

   Three views, one at a time (the standard pill tabs at the top):
     Front offices  every team's trade record: deals that look good, fair or bad a season or more on, the wins it has
                    got beyond its partners, and the reporters' average grade when the deals were made
     Trades         every trade, newest first; choose one to see each side's grade then and now, its reason, and what
                    each piece brought (wins with the team, or the player a pick became)
     Re-drafts      each draft class ranked by what its players did in their first three seasons (steals and busts)

   Data: the trade_history action (trade_report_cards.trade_history_payload), asked once a game day while the tab is
   on screen. Nothing is invented here. */
(() => {
  "use strict";
  const app = () => (typeof state !== "undefined" ? state : null);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const call = (name, ...args) => { try { return typeof globalThis[name] === "function" ? globalThis[name](...args) : undefined; } catch { return undefined; } };
  const logo = (abbrev) => call("teamLogoSrc", abbrev) || "";
  const logoImg = (team) => (logo(team?.abbrev) ? `<img class="th-logo" src="${esc(logo(team.abbrev))}" alt="" loading="lazy" decoding="async">` : "");
  const teamCell = (team) => `<span class="th-team${team?.mine ? " is-mine" : ""}">${logoImg(team)}<b>${esc(team?.abbrev || "—")}</b></span>`;
  const shortDate = (iso) => call("formatDashboardShortDate", iso) || String(iso || "");
  const signed = (value) => (value === null || value === undefined ? "—" : `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(Number(value)).toFixed(1)}`);
  const signedInt = (value) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : "0");
  const GRADE_POINTS = {"A+": 4.3, "A": 4, "A-": 3.7, "B+": 3.3, "B": 3, "B-": 2.7, "C+": 2.3, "C": 2, "C-": 1.7, "D": 1, "F": 0};
  const gradeOf = (points) => (points === null || points === undefined ? null
    : Object.entries(GRADE_POINTS).reduce((best, [grade, value]) => (Math.abs(value - points) < Math.abs(GRADE_POINTS[best] - points) ? grade : best), "B"));
  const gradeTone = (grade) => (!grade ? "" : /^A/.test(grade) ? " is-good" : /^[DF]|^C-/.test(grade) ? " is-bad" : "");
  const gradeMark = (grade) => `<span class="th-grade${gradeTone(grade)}">${esc(grade || "—")}</span>`;

  const view = {tab: "offices", trade: "", year: "", sort: {offices: {key: "net", direction: "desc"}, redraft: {key: "redraft", direction: "asc"}}};
  let asked = "", asking = false;

  const data = () => app()?.data?.tradeHistory || null;

  // ---------- Front offices: one row a team.
  const OFFICE_COLUMNS = {
    team: {label: "Team", type: "text", value: (row) => row.team.abbrev, first: "asc"},
    trades: {label: "Trades", value: (row) => row.trades},
    good: {label: "Good", value: (row) => row.good},
    fair: {label: "Fair", value: (row) => row.fair},
    bad: {label: "Bad", value: (row) => row.bad},
    net: {label: "Wins over partners", value: (row) => (row.regraded ? row.wins_edge : null), title: "Wins its trades brought it beyond what the other sides got, a season or more on"},
    then: {label: "Grade when made", value: (row) => row.average_grade_then, title: "The reporters' average grade on the day of each deal"},
  };
  function offices(payload) {
    const columns = OFFICE_COLUMNS, sort = view.sort.offices;
    const table = globalThis.HouseTable;
    const rows = table ? table.order(payload.records || [], {direction: sort.direction, type: columns[sort.key]?.type || "number", valueOf: columns[sort.key]?.value || (() => 0)}) : (payload.records || []);
    const head = Object.entries(columns).map(([key, column]) => (table ? table.headerCell({key, label: column.label, sort, title: column.title || ""}) : `<span>${esc(column.label)}</span>`)).join("");
    const body = rows.map((row, index) => `<div class="th-office-row${row.team.mine ? " is-mine" : ""}" data-house-row data-house-order="${index}">
        ${teamCell(row.team)}<span>${row.trades}</span><span${row.good ? ' class="is-good-text"' : ""}>${row.regraded ? row.good : "—"}</span><span>${row.regraded ? row.fair : "—"}</span>
        <span${row.bad ? ' class="is-bad-text"' : ""}>${row.regraded ? row.bad : "—"}</span><span>${row.regraded ? signed(row.wins_edge) : "—"}</span><span>${gradeMark(gradeOf(row.average_grade_then))}</span></div>`).join("");
    return `<div class="th-offices" data-house-table data-th-table="offices"><div class="th-office-row th-head" data-house-head role="row">${head}</div>${body || `<p class="th-none">No trades yet.</p>`}</div>`;
  }

  // ---------- Trades: the list and the chosen trade.
  function tradeList(payload) {
    return (payload.trades || []).map((trade) => `<button type="button" class="th-trade-row${trade.id === view.trade ? " is-chosen" : ""}${trade.mine ? " is-mine" : ""}" data-th-trade="${esc(trade.id)}">
        <time>${esc(shortDate(trade.date))}${trade.season && trade.date.slice(0, 4) !== String(app()?.home?.save?.current_date || "").slice(0, 4) ? ` ${esc(trade.date.slice(0, 4))}` : ""}</time>
        ${trade.sides.map((side) => `<span class="th-side">${logoImg(side.team)}<b>${esc(side.team.abbrev)}</b>${gradeMark(side.grade_then)}${side.grade_now ? `<i class="th-arrow" aria-label="now">→</i>${gradeMark(side.grade_now)}` : ""}</span>`).join("")}
      </button>`).join("") || `<p class="th-none">No trades yet.</p>`;
  }
  function assetLine(asset) {
    const status = {pending: "still to come", not_conveyed: "did not convey", traded_on: "traded on"}[asset.status] || "";
    const detail = asset.became ? `became ${esc(asset.became)}` : status;
    return `<li><b>${esc(asset.name)}</b><span>${esc(detail)}</span><span>${asset.wins === undefined ? "—" : `${signed(asset.wins)} wins`}</span></li>`;
  }
  function tradeDetail(payload) {
    const trade = (payload.trades || []).find((row) => row.id === view.trade) || (payload.trades || [])[0];
    if (!trade) return `<p class="th-none">Trades show here once one is made.</p>`;
    view.trade = trade.id;
    const now = trade.regraded_after ? `Graded again after ${trade.regraded_after}${trade.final ? " (final)" : ""}` : "Graded again after its first season";
    return `<header class="th-detail-head"><h2>${esc(trade.sides.map((side) => side.team.name).join(" · "))}</h2><p>${esc(shortDate(trade.date))} ${esc(trade.date.slice(0, 4))}</p></header>
      ${trade.sides.map((side) => `<section class="th-detail-side${side.team.mine ? " is-mine" : ""}">
        <div class="th-detail-team">${logoImg(side.team)}<b>${esc(side.team.name)}</b></div>
        <div class="th-detail-grades">
          <div><small>On the day</small>${gradeMark(side.grade_then)}</div>
          <div><small>${esc(now)}</small>${side.grade_now ? gradeMark(side.grade_now) : `<span class="th-grade is-later">—</span>`}</div>
          <div><small>Wins from it</small><span class="th-figure">${trade.regraded_after ? signed(side.wins) : "—"}</span></div>
        </div>
        ${side.reason ? `<p class="th-reason">${esc(side.reason)}</p>` : ""}
        <ul class="th-assets">${side.assets.map(assetLine).join("")}</ul>
      </section>`).join("")}`;
  }

  // ---------- Re-drafts: one class at a time.
  const REDRAFT_COLUMNS = {
    redraft: {label: "Re-draft", value: (row) => row.redraft, first: "asc"},
    name: {label: "Player", type: "text", value: (row) => row.name, first: "asc"},
    pick: {label: "Picked", value: (row) => row.pick, first: "asc"},
    move: {label: "Move", value: (row) => row.move},
    wins: {label: "Wins", value: (row) => row.wins, title: "Wins above a bench player over the seasons counted"},
    team: {label: "Drafted by", type: "text", value: (row) => row.team?.abbrev || "", first: "asc"},
  };
  function redrafts(payload) {
    const classes = payload.classes || [];
    if (!classes.length) return `<p class="th-none">A draft class is re-drafted three seasons after its draft. The first look comes after this season.</p>`;
    const chosen = classes.find((entry) => String(entry.year) === String(view.year)) || classes.find((entry) => entry.final) || classes[0];
    view.year = String(chosen.year);
    const sort = view.sort.redraft, table = globalThis.HouseTable, columns = REDRAFT_COLUMNS;
    const rows = table ? table.order(chosen.rows, {direction: sort.direction, type: columns[sort.key]?.type || "number", valueOf: columns[sort.key].value}) : chosen.rows;
    const head = Object.entries(columns).map(([key, column]) => (table ? table.headerCell({key, label: column.label, sort, title: column.title || ""}) : `<span>${esc(column.label)}</span>`)).join("");
    const move = (row) => (row.move >= 10 || (row.pick > 30 && row.redraft <= 30) ? `<span class="is-good-text">Steal ${signedInt(row.move)}</span>`
      : row.pick <= 14 && row.redraft - row.pick >= 15 ? `<span class="is-bad-text">Bust ${signedInt(row.move)}</span>` : signedInt(row.move));
    const years = classes.map((entry) => `<button type="button" role="tab" data-th-year="${entry.year}" aria-selected="${String(entry.year) === view.year}">${entry.year}${entry.final ? "" : " so far"}</button>`).join("");
    return `<div class="th-tabs th-years" role="tablist" aria-label="Draft class">${years}</div>
      <p class="th-counted">Seasons counted: ${esc(chosen.seasons.join(", "))}${chosen.final ? "" : " (the class is re-drafted after its third season)"}</p>
      <div class="th-redraft" data-house-table data-th-table="redraft"><div class="th-redraft-row th-head" data-house-head role="row">${head}</div>
      ${rows.map((row, index) => `<div class="th-redraft-row" data-house-row data-house-order="${index}"><span>${row.redraft}</span><span class="th-name"><b>${esc(row.name)}</b></span>
        <span>${row.pick || "—"}</span><span>${move(row)}</span><span>${signed(row.wins)}</span><span>${row.team ? teamCell(row.team) : "—"}</span></div>`).join("")}</div>`;
  }

  function markup() {
    const payload = data();
    const tabs = [["offices", "Front offices"], ["trades", "Trades"], ["redrafts", "Re-drafts"]].map(([id, label]) =>
      `<button type="button" role="tab" data-th-tab="${id}" aria-selected="${view.tab === id}">${label}</button>`).join("");
    const body = !payload ? `<p class="th-none">Loading the trade history…</p>`
      : view.tab === "trades" ? `<div class="th-trades"><div class="th-trade-list">${tradeList(payload)}</div><div class="th-detail">${tradeDetail(payload)}</div></div>`
      : view.tab === "redrafts" ? redrafts(payload) : offices(payload);
    return `<div class="trade-history" data-th-view="${view.tab}"><div class="th-tabs" role="tablist" aria-label="Trade history">${tabs}</div><div class="th-body">${body}</div></div>`;
  }

  function paint() {
    if (typeof document === "undefined") return;
    for (const panel of document.querySelectorAll(".trade-history-panel")) {
      panel.innerHTML = markup();
      for (const table of panel.querySelectorAll("[data-th-table]")) {
        const kind = table.dataset.thTable === "offices" ? "offices" : "redraft";
        const keys = Object.keys(kind === "offices" ? OFFICE_COLUMNS : REDRAFT_COLUMNS);
        globalThis.HouseTable?.markSort?.(table, view.sort[kind], (key) => keys.indexOf(key) + 1);
        globalThis.HouseTable?.stripe?.([...table.querySelectorAll("[data-house-row]")]);
      }
    }
  }

  // Asked once a game day, while the tab is on screen.
  function refresh() {
    const st = app();
    if (!st?.home?.save || typeof document === "undefined" || !document.querySelector(".trade-history-panel")) return;
    const day = `${st.currentSave || ""}|${st.home.save.current_date || ""}`;
    if (asking || (asked === day && st.data?.tradeHistory)) {
      const panel = document.querySelector(".trade-history-panel");
      if (panel && !panel.querySelector(".trade-history")) paint();
      return;
    }
    asked = day;
    asking = true;
    Promise.resolve(call("action", "trade_history", call("savePayload"))).then((result) => {
      const now = app();
      if (result && now?.data) now.data.tradeHistory = result;
      paint();
    }).catch(() => { asked = ""; }).finally(() => { asking = false; });
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      const hit = (name) => event.target.closest?.(`.trade-history [${name}]`);
      const tab = hit("data-th-tab");
      if (tab) { view.tab = tab.dataset.thTab; paint(); return; }
      const trade = hit("data-th-trade");
      if (trade) { view.trade = trade.dataset.thTrade; paint(); return; }
      const year = hit("data-th-year");
      if (year) { view.year = year.dataset.thYear; paint(); return; }
      const sort = hit("data-house-sort");
      if (sort) {
        const kind = sort.closest("[data-th-table]")?.dataset.thTable === "offices" ? "offices" : "redraft";
        const columns = kind === "offices" ? OFFICE_COLUMNS : REDRAFT_COLUMNS;
        view.sort[kind] = globalThis.HouseTable?.nextSort?.(view.sort[kind], sort.dataset.houseSort, columns) || view.sort[kind];
        paint();
      }
    });
    let frame = 0;
    const watch = new MutationObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(refresh); });
    const start = () => watch.observe(document.body, {childList: true, subtree: true});
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }

  if (typeof window !== "undefined") window.TradeHistory = Object.freeze({markup, offices, redrafts, tradeDetail, view, gradeOf});
})();
