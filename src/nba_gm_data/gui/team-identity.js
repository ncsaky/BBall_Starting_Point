/* team-identity.js: a team's playstyle (a gift for the user, 2026-12-11). One analyst phrase for the offense and one for
   the defense ("Heliocentric through Doncic", "Drop coverage, protect the rim"), the one or two players the style runs
   through with their own playstyle labels, and six league-ranked bars (pace, threes, rim attempts, ball movement,
   offensive glass, defensive pressure). The server builds it from the season's box scores and the engine's own inputs
   for the roster (team_identity.py); this file only draws it.

   Two places: the team page (a block in its middle column; team-page.js calls pageMarkup) and Home's Roster screen
   (a strip under your depth chart; home-depth.js calls homeStrip, which asks the server once a day and never during a
   sim). The strip steps aside when the chart needs the room (a tall view such as Contracts on a full roster). */
(() => {
  "use strict";
  if (typeof document === "undefined") return;
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const app = () => (typeof state !== "undefined" ? state : null);
  const call = (name, ...args) => { try { return typeof globalThis[name] === "function" ? globalThis[name](...args) : undefined; } catch { return undefined; } };
  const ordinal = (n) => { const v = n % 100; return `${n}${v >= 11 && v <= 13 ? "th" : ({1: "st", 2: "nd", 3: "rd"}[n % 10] || "th")}`; };

  // The hover number for each bar, in the unit the server names.
  const FORMAT = {
    pace: (v) => `${v.toFixed(1)} possessions a game`,
    three: (v) => `${(100 * v).toFixed(1)}% of shots from three`,
    rim: (v) => `${(100 * v).toFixed(1)}% of shots at the rim`,
    ball: (v) => `${(100 * v).toFixed(1)}% of made shots assisted`,
    oreb: (v) => `${(100 * v).toFixed(1)}% of its misses rebounded`,
    pressure: (v) => `${v.toFixed(1)} turnovers forced per 100 possessions`,
  };

  function bars(identity) {
    const projected = !identity.games;
    return `<ol class="ti-bars">${(identity.chart || []).map((bar) => {
      if (!bar.rank) return "";
      const of = Number(bar.of) || 30, rank = Number(bar.rank);
      const fill = Math.max(4, Math.round(100 * (of - rank + 1) / of));
      const value = bar.value !== null && bar.value !== undefined && Number.isFinite(Number(bar.value)) && FORMAT[bar.key] ? ` · ${FORMAT[bar.key](Number(bar.value))} so far` : "";
      const tip = `${bar.label}: ${projected ? "projected " : ""}${ordinal(rank)} of ${of}${value}`;
      // The rank sits right at the end of its bar (the style guide's value bars); no track behind it.
      return `<li title="${esc(tip)}"><span>${esc(bar.label)}</span><span class="ti-bar"><i style="--fill:${fill / 100}" aria-hidden="true"></i><b>${esc(ordinal(rank))}</b></span></li>`;
    }).join("")}</ol>`;
  }

  function builtAround(identity) {
    const rows = (identity.built_around || []).filter((row) => row.id);
    if (!rows.length) return "";
    return `<div class="ti-built"><small>Built around</small><ul>${rows.map((row) => `<li><button type="button" class="ti-player" data-dashboard-player-card="${esc(row.id)}" title="${esc(`Open ${row.name}`)}">
      ${call("playerHeadshotMarkup", row, "ti-face") || ""}<b>${esc(row.name)}</b>${row.label ? `<span>${esc(row.label)}</span>` : ""}</button></li>`).join("")}</ul></div>`;
  }

  const words = (identity) => `<dl class="ti-words"><div><dt>Offense</dt><dd>${esc(identity.offense)}</dd></div><div><dt>Defense</dt><dd>${esc(identity.defense)}</dd></div></dl>`;
  const body = (identity) => `${words(identity)}${builtAround(identity)}${bars(identity)}`;
  const title = (identity) => (identity.games ? "Playstyle" : "Projected playstyle");

  // The team page (team-page.js): the two phrases sit in its header beside the record, set like it (a small label,
  // a bold value); the block in the middle column has who it runs through and the bars. Nothing without an identity.
  function headMarkup(payload) {
    const identity = payload?.identity;
    if (!identity) return "";
    return `<span class="ti-head"><span><small>Offense</small><b>${esc(identity.offense)}</b></span><span><small>Defense</small><b>${esc(identity.defense)}</b></span></span>`;
  }
  function pageMarkup(payload) {
    const identity = payload?.identity;
    if (!identity) return "";
    return `<section class="front-block ti ti-page"><h2><span>${title(identity)}</span></h2>${builtAround(identity)}${bars(identity)}</section>`;
  }

  // ---- Home's Roster screen: your team's strip under the depth chart.
  let data = null, dataKey = "", asking = false, failedKey = "";
  const keyOf = (st) => `${st?.currentSave || ""}|${st?.home?.save?.season || ""}|${st?.home?.save?.phase || ""}|${st?.home?.save?.current_date || ""}`;
  const failed = () => failedKey !== "" && failedKey === keyOf(app());
  const stripInner = () => (failed() ? `<p role="alert">This could not be loaded. <button type="button" class="ui-command" data-ti-retry>Try again</button></p>`
    : data?.identity ? `<h3>${title(data.identity)}</h3>${body(data.identity)}` : "");

  // The strip stays under the chart while its rows scroll (the Dec 14 brief: "keep the play-style footer visible while
  // rows scroll"; it used to step aside whenever the chart needed to scroll, so it came and went as views changed).
  // It steps aside only on a window so short that, with it shown, no bench row would be left in view under the
  // starters (your team page still has it). Checked again whenever the chart's rows change size.
  const watched = typeof WeakSet === "function" ? new WeakSet() : null;
  let observer = null, queued = false;
  function watch(depth) {
    if (!depth || !watched || typeof ResizeObserver !== "function") return;
    observer ||= new ResizeObserver(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; fit(); }); } });
    for (const part of depth.querySelectorAll(".depth-starters, .depth-groups")) {
      if (!watched.has(part)) { watched.add(part); observer.observe(part); }
    }
  }
  const BENCH_ROOM = 90;   // about two bench rows and the group heading
  function fit() {
    for (const slot of document.querySelectorAll(".ti-home")) {
      if (failed()) { slot.hidden = false; continue; }
      if (!data?.identity) { slot.hidden = true; continue; }
      const depth = slot.closest(".depth"), chart = depth?.querySelector(".depth-body");
      slot.hidden = false;
      if (chart?.contains?.(slot)) continue;   // your team's page scrolls it with the bench: it never takes their room
      const starters = chart?.querySelector(".depth-starters");
      if (chart && chart.scrollHeight > chart.clientHeight + 1 && chart.clientHeight < (starters?.offsetHeight || 0) + BENCH_ROOM) slot.hidden = true;
      watch(depth);
    }
  }
  // The answer comes a moment after the chart is drawn: the strip is changed in place (morph.js), so a strip that
  // already shows the same thing is not rebuilt under the pointer two seconds after every sim (pass 3, 2026-12-14).
  function paint() {
    const inner = stripInner();
    for (const slot of document.querySelectorAll(".ti-home")) {
      if (globalThis.Morph?.update && slot.firstElementChild) {
        if (!globalThis.Morph.update(slot, inner)) continue;
      } else slot.innerHTML = inner;
      call("wireDashboardPlayerCards", slot);
    }
    fit();
  }
  // PASS16-FIXES: a first failure is asked again after two seconds; a second one says so, with a button (it used to
  // leave the block empty until the date changed).
  let retrying = "", missed = "";
  function missedOnce(key) {
    if (missed === key) { failedKey = key; return; }
    missed = retrying = key;
    const again = () => { if (app()?.busy || app()?.simulationRunning || app()?.tutorial) { setTimeout(again, 2000); return; } retrying = ""; load(); };
    setTimeout(again, 2000);
  }
  let held = false;
  function load() {
    const st = app();
    // The welcome window refuses every request: look again until it is closed.
    if (st?.tutorial) { if (!held) { held = true; setTimeout(() => { held = false; load(); }, 1000); } return; }
    if (!st?.home?.save || asking || retrying === keyOf(st) || st.simulationRunning || st.busy) return;
    const key = keyOf(st);
    if ((data && dataKey === key) || failedKey === key || !document.querySelector(".ti-home")) return;
    asking = true;
    call("action", "team_identity", call("savePayload")).then((result) => {
      if (keyOf(app()) !== key) return;
      data = result;
      dataKey = key;
      missed = "";
    }).catch(() => missedOnce(key)).finally(() => { asking = false; paint(); });
  }
  // home-depth.js puts this under your chart; the last answer stays on screen while a new day's is asked for.
  function homeStrip() {
    setTimeout(() => { load(); fit(); }, 0);
    return `<section class="ti ti-home"${data?.identity || failed() ? "" : " hidden"}>${stripInner()}</section>`;
  }
  if (typeof document !== "undefined") document.addEventListener?.("click", (event) => {
    if (!event.target.closest?.("[data-ti-retry]")) return;
    failedKey = missed = "";
    paint();
    load();
  });
  if (typeof window !== "undefined") window.addEventListener("resize", () => requestAnimationFrame(fit));

  globalThis.TeamIdentity = Object.freeze({headMarkup, pageMarkup, homeStrip, paint, ordinal});
})();
