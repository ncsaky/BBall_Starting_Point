/* team-page.js: another team's page, a pop-up opened from a row of Today's standings (user note, 2026-12-11).
   One page that does not scroll, built from Home's own pieces: the general manager's bar (Home's "Your job" bar for a
   team that is not yours), the standings card, the starting five and depth chart (home-depth.js, read-only), the staff,
   the fit tiers the AI gives each player, a button for the draft picks, and the trading block and wants with the
   players and picks of yours that fit them. The server sends it all in one request (app_actions.team_page_payload). */
(() => {
  "use strict";
  if (typeof document === "undefined") return;
  const esc = (value) => escapeHtml(value ?? "");
  const ROOT_ID = "teamPageRoot";
  let seq = 0;
  let shown = null;   // {team, payload}
  let waiting = 0;
  let sort = null;    // how its roster table is sorted (your own page keeps its own)

  const WINDOW_WORDS = {entering: "Window opening", exiting: "Window closing", middle: "In the middle", rebuilding: "Rebuilding", contending: "Contending"};
  const STRATEGY_WORDS = {push_now: "Pushing now", build: "Building", retool: "Retooling", sell: "Selling", hold: "Holding"};
  const STATUS_WORDS = {exact: "fits", near: "nearly fits"};
  const words = (map, key) => map[key] || String(key || "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

  const rootEl = () => document.getElementById(ROOT_ID);
  function isOpen() { return Boolean(rootEl()); }

  function close() {
    seq += 1;
    clearInterval(waiting);
    rootEl()?.remove();
    shown = null;
    globalThis.HomeDepth?.setForeign?.(null);
    document.body.classList.remove("has-team-page", "team-page-over");
  }

  const standingRow = (abbrev) => (globalThis.HomeFront?.table?.(state) || []).find((row) => row.abbrev === abbrev);
  const ordinal = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 >> 3) ^ 1 && n % 10 < 4 ? n % 10 : 0]}`;

  // The season so far against what the owner judges the team on today (season_expectations.on_pace).
  function paceMark(pace) {
    if (!pace) return "";
    const diff = Number(pace.diff);
    const tone = diff >= 1 ? " is-up" : diff <= -1 ? " is-down" : "";
    const why = pace.expected === pace.forecast ? `Expected wins: ${pace.expected}` : `Expected wins: ${pace.expected} (preseason forecast ${pace.forecast}, adjusted for injuries)`;
    return `<span class="tp-pace${tone}" title="${esc(why)}">On pace for <b>${esc(pace.pace)}</b><em class="g-accent">${diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : "±0"} vs expected</em></span>`;
  }

  function header(abbrev, payload) {
    const row = standingRow(abbrev);
    const name = payload?.team?.name || (typeof dashboardTeamName === "function" ? dashboardTeamName(abbrev) : abbrev);
    const logo = typeof teamLogoSrc === "function" ? teamLogoSrc(abbrev) : "";
    const record = row ? `<span class="tp-record"><b>${row.wins}–${row.losses}</b>${row.conference ? `<small>${ordinal(row.seed)} in the ${esc(row.conference)}</small>` : ""}</span>` : "";
    return `<header class="tp-head">${logo ? `<img class="tp-logo" src="${esc(logo)}" alt="">` : ""}<h2>${esc(name)}</h2>${record}${paceMark(payload?.pace)}
      <span class="tp-head-actions">${payload ? `<button type="button" class="desk-button" data-tp-picks>Draft picks</button>` : ""}
      <button type="button" class="desk-button" data-tp-close aria-label="Close ${esc(abbrev)} page" title="Close (Esc)">Close</button></span></header>`;
  }

  // Under the name, three groups side by side, each its facts (a small label over a bold value) and at most one line
  // under them (UI notes Dec 11: the header was "cluttered ... displayed kind of poorly and unorganized"): who runs the
  // team (Home's "Your job" bar for a team that is not yours; the general manager on Stage 2 saves), where it is headed
  // (its window and strength), and how it plays (its offense and defense phrases).
  function jobBar(payload) {
    const gm = payload.gm, win = payload.window || {};
    const office = [], direction = [];
    if (gm) {
      const career = gm.career || {};
      const rep = Math.max(0, Math.min(100, Number(gm.reputation) || 0));
      office.push(`<span><small>In the job</small><b>${Number(gm.seasons_in_job) || 0} season${Number(gm.seasons_in_job) === 1 ? "" : "s"}</b></span>`);
      if (career.seasons) office.push(`<span><small>Record there</small><b>${career.wins}–${career.losses}${career.titles ? ` · ${career.titles} title${career.titles === 1 ? "" : "s"}` : ""}</b></span>`);
      office.push(`<span class="tp-rep" title="${esc(gm.reputation_words || "")}"><small>Reputation</small><b>${rep.toFixed(0)}</b><i class="ex-meter-track"><i class="ex-meter-fill is-secure" style="width:${rep}%"></i></i></span>`);
      if (gm.standing?.words) office.push(`<span${gm.standing.why?.length ? ` title="${esc(gm.standing.why.join("\n"))}"` : ""}><small>With you</small><b>${esc(gm.standing.words)}</b></span>`);
    }
    if (win.phase) direction.push(`<span><small>Window</small><b>${esc(words(WINDOW_WORDS, win.phase))}${win.strategy ? ` · ${esc(words(STRATEGY_WORDS, win.strategy))}` : ""}</b></span>`);
    if (win.league_rank) direction.push(`<span><small>Strength rank</small><b>${esc(ordinal(Number(win.league_rank)))}</b></span>`);
    const who = gm ? `<h3><span>${esc(gm.name)}</span><small>General manager</small></h3>` : `<h3><span>Front office</span></h3>`;
    const line = (text) => (text ? `<p class="tp-note">${esc(text)}</p>` : "");
    const group = (kind, inner) => `<div class="tp-group is-${kind}">${inner}</div>`;
    const style = globalThis.TeamIdentity?.headMarkup?.(payload) || "";
    return `<section class="front-block tp-job">
      ${group("office", `${who}<div class="tp-facts">${office.join("")}</div>${line(gm?.known_for ? `Known for: ${gm.known_for}.` : "")}`)}
      ${direction.length || win.reason ? group("direction", `<div class="tp-facts">${direction.join("")}</div>${line(win.reason ? `${win.reason.replace(/^./, (c) => c.toUpperCase())}.` : "")}`) : ""}
      ${style ? group("style", style) : ""}</section>`;
  }

  const chip = (row) => `<button type="button" class="tp-chip" data-dashboard-player-card="${esc(row.id)}" title="${esc(`${row.name}${row.position ? ` · ${row.position}` : ""}${row.age ? ` · ${Math.floor(row.age)}` : ""}`)}">${playerHeadshotMarkup(row, "tp-face") || ""}<span>${esc(row.name)}</span>${Number.isFinite(Number(row.overall)) ? `<b style="${playerRatingBarStyle(Number(row.overall))}">${Number(row.overall).toFixed(0)}</b>` : ""}</button>`;

  function tiers(payload) {
    const rows = (payload.tiers || []).map((tier) => `<div class="tp-tier${tier.players.length ? "" : " is-empty"}"><h4>${esc(tier.label.replace(/^./, (c) => c.toUpperCase()))}</h4>
      <div class="tp-chips">${tier.players.map(chip).join("") || `<em>Nobody</em>`}</div></div>`).join("");
    // PASS 6.1: this team's fit map, read for their roster as their coach plans it; the managed team stays yours.
    const fit = globalThis.FitMap ? `<span class="tp-fit-slot"><button type="button" class="tp-fit-open" data-tp-fit title="How their players fit together, from the game's own rules">Fit map<i aria-hidden="true">↗</i></button></span>` : "";
    return `<section class="front-block tp-tiers"><h2><span>Core and roles</span>${fit}</h2><div class="tp-tier-list">${rows}</div></section>`;
  }

  // Their fit map in the game's window: the page steps aside while it is open and comes back when it closes. Nothing
  // here changes Home or the team you manage (lineup_fit reads `team` only).
  async function openFit(abbrev) {
    if (!globalThis.FitMap || state.simulationRunning) return;
    let read = null;
    try { read = await globalThis.FitMap.load({team: abbrev}); } catch (error) { globalThis.showToast?.(error.message || "Could not read their fit.", true); return; }
    if (!read || !isOpen() || shown?.team !== abbrev) return;
    stepAside();
    const name = read.team?.name || abbrev;
    globalThis.FitMap.open({read, ids: Object.keys(read.players || {}), five: read.five?.ids || [], team: abbrev, layout: "team", foreign: true,
      title: `${name}: fit map`, request: {team: abbrev}, fetch: (five, base) => globalThis.FitMap.load({team: abbrev, five, base})});
  }

  // Who this team has its history with (rivalries.py): each rival, why, and the regular-season series last year and this.
  function rivalsBlock(payload) {
    const rows = payload.rivals || [];
    if (!rows.length) return "";
    const years = [["last_season", rows[0].last_label], ["this_season", rows[0].this_label]].filter(([key]) => key === "last_season" || rows.some((row) => row[key]));
    const record = (pair) => (pair ? `${pair[0]}–${pair[1]}` : "—");
    const body = rows.map((row) => {
      // One meeting is already all of the reason line; with more, the latest is named under it.
      const last = row.last && (row.playoffs?.[0] || 0) + (row.playoffs?.[1] || 0) > 1 ? `Last: ${row.last.year} ${row.last.round}, ${row.last.won ? "won" : "lost"} ${row.last.games}` : "";
      return `<tr><td><span class="tp-rival"${globalThis.teamPageAttr?.(row.team) ?? ""}>${teamLogoSrc(row.team) ? `<img src="${esc(teamLogoSrc(row.team))}" alt="">` : ""}<b>${esc(row.team)}</b></span></td>
        <td class="tp-rival-why">${esc(row.reason)}${last ? `<small> · ${esc(last)}</small>` : ""}</td>${years.map(([key]) => `<td class="tp-rival-record">${record(row[key])}</td>`).join("")}</tr>`;
    }).join("");
    return `<section class="front-block tp-rivals"><h2><span>Rivals</span></h2><table><thead><tr><th>Team</th><th>History</th>${years.map(([, label]) => `<th class="tp-rival-record">${esc(label)} games</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></section>`;
  }

  // The right column is three tabs, one thing at a time (a 1280x720 screen has room for one list, not all three):
  // what the team wants and what of yours fits, what it would sell, and its core and roles.
  const RIGHT_TABS = [["wants", "Wants"], ["block", "Trading block"], ["core", "Core and roles"]];
  let rightTab = "wants";

  function wantsPanel(payload) {
    const wants = payload.wants || {};
    const entries = wants.entries || [];
    const fit = (want) => {
      const rows = (wants.fits || {})[want.id] || [];
      if (!rows.length) return `<small class="tp-fit-none">Nothing of yours fits.</small>`;
      return `<span class="tp-fit">${rows.slice(0, 5).map((row) => (row.kind === "player"
        ? `<button type="button" class="tp-fit-asset" data-dashboard-player-card="${esc(row.id)}" title="${esc(STATUS_WORDS[row.status] || "")}">${esc(row.label)}</button>`
        : `<span class="tp-fit-asset" title="${esc(STATUS_WORDS[row.status] || "")}">${esc(row.label)}</span>`)).join("")}${rows.length > 5 ? `<em>+${rows.length - 5}</em>` : ""}</span>`;
    };
    const rows = entries.map((want, index) => `<li><i class="tp-want-n">${index + 1}</i><div><span class="tp-want">${esc(wantDescription(want, wants.roster || []).replace(/>=/g, "≥").replace(/<=/g, "≤"))}</span>${payload.is_user_team ? "" : fit(want)}</div></li>`).join("");
    return `<section class="front-block tp-market tp-wants-panel">
      <ul class="tp-wants">${rows || `<li class="front-none">No wants on file.</li>`}</ul></section>`;
  }

  function blockPanel(payload) {
    const block = payload.block || {};
    const listed = [...(block.players || []).map((row) => `<li>${chip(row)}${row.reasons?.length ? `<small>${esc(row.reasons[0])}</small>` : ""}</li>`),
      ...(block.picks || []).map((pick) => `<li><span class="tp-pick">${esc(pick.label)}</span></li>`)];
    return `<section class="front-block tp-market tp-block-panel">
      <ul class="tp-block">${listed.join("") || `<li class="front-none">Nobody is listed.</li>`}</ul></section>`;
  }

  function rightColumn(payload) {
    const tabs = RIGHT_TABS.map(([key, label]) => `<button type="button" data-tp-tab="${key}" aria-pressed="${key === rightTab}">${label}</button>`).join("");
    const body = rightTab === "block" ? blockPanel(payload) : rightTab === "core" ? tiers(payload) : wantsPanel(payload);
    return `<div class="tp-tabs" role="group" aria-label="Team details">${tabs}</div><div class="tp-right-body">${body}</div>`;
  }

  function standingsBlock(abbrev) {
    const league = globalThis.HomeFront?.table?.(state) || [];
    const markup = globalThis.HomeFront?.standings?.(league, abbrev) || "";
    // The heading is a plain label here, not a link to another page.
    return markup.replace(/<button type="button" data-front-go="standings">([^<]*)<\/button>/, "<span>$1</span>");
  }

  // The staff as a compact list (Home's staff panel is built for a tall column): face, name and job, grade, pay.
  function staffBlock(dash) {
    const roles = ["Head Coach", "Performance Lead", "Development Lead", "Scouting Lead"];
    const rows = [...staffRows(dash)].sort((x, y) => {
      const order = (row) => { const i = roles.indexOf(staffRoleLabel(row.slot || row.role)); return i < 0 ? roles.length : i; };
      return order(x) - order(y);
    });
    const portraits = coachPortraitAssignments(rows);
    const items = rows.map((row) => {
      const grade = Number(staffGrade(row) || 0), pay = staffAav(row), years = staffYears(row);
      return `<li><button type="button" class="tp-staff-row" data-dashboard-staff-card="${esc(staffIdentity(row))}" aria-label="Open coach card for ${esc(staffName(row))}">
        <span class="tp-staff-photo">${staffPortraitMarkup(row, portraits.get(staffIdentity(row)), "hstaff-face")}</span>
        <span class="tp-staff-who"><b>${esc(staffName(row))}</b><small>${esc(staffRoleLabel(row.slot || row.role))}</small></span>
        <em style="${performanceBarStyle(grade)}">${staffGradeText(row)}</em>
        <span class="tp-staff-deal">${pay ? esc(money(pay)) : "—"}${years ? ` · ${esc(years)}y` : ""}</span></button></li>`;
    }).join("");
    return `<section class="front-block tp-staff-block"><h2><span>Staff</span></h2><ol class="tp-staff-list">${items || `<li class="front-none">No staff loaded.</li>`}</ol></section>`;
  }

  // Another team's coach: a card from what this page already shows (name, job, grade, contract), with nothing to press.
  async function rivalCoachCard(staffId) {
    const dash = shown?.payload?.dashboard || {};
    const rows = staffRows(dash);
    const staff = rows.find((row, index) => staffIdentity(row, index) === String(staffId || ""));
    if (!staff) return;
    const spread = dash.staff_grade_spreads?.[String(staff.slot || staff.role || "")] || state.data.dashboard?.staff_grade_spreads?.[String(staff.slot || staff.role || "")];
    const info = Array.isArray(spread) ? {spreads: {grade: spread}, peer_values: {grade: spread}} : {};
    const pay = staffAav(staff), years = staffYears(staff);
    const body = `<div class="coach-profile-card is-strip is-rival">
      <section class="coach-profile-identity">
        ${staffPortraitMarkup(staff, coachPortraitAssignments(rows).get(staffIdentity(staff)), "coach-profile-portrait")}
        <div class="coach-profile-bio"><h2>${esc(staffName(staff))}</h2><p>${esc(staffRoleLabel(staff.slot || staff.role))}</p></div>
        <dl class="coach-profile-contract" aria-label="Coach contract"><dt>Contract</dt><dd>${pay ? `${esc(money(pay))} × ${esc(years || "—")}` : "—"}</dd></dl>
        <div class="coach-profile-overview" aria-label="Coach overview ratings">${coachRatingRow("Grade", staffGrade(staff), "grade", info, staff.grade_range)}</div>
      </section></div>`;
    await openPlayerCardOnClipboard({key: `coach:${staff.id || staffId}`, title: `${staffName(staff)} · Coach Card`, kind: "coach", body});
  }

  function draw(abbrev, payload) {
    const el = rootEl();
    if (!el) return;
    const dash = payload.dashboard || {};
    const rows = rosterRows(dash);
    globalThis.HomeDepth?.setForeign?.({rows, morale: payload.morale, title: "Roster", team: abbrev,
      sortGet: () => sort, sortSet: (value) => { sort = value; }, redraw: () => drawRoster(rows)});
    el.querySelector(".tp-card").innerHTML = `${header(abbrev, payload)}
      <div class="tp-body">
        ${jobBar(payload)}
        <section class="tp-depth">${globalThis.HomeDepth.markup(rows, false)}</section>
        <div class="tp-lower">
          <div class="tp-right">${rightColumn(payload)}</div>
          <section class="tp-standings"><div class="front is-solo">${standingsBlock(abbrev)}</div></section>
          <div class="tp-people">${staffBlock(dash)}${globalThis.TeamIdentity?.pageMarkup?.(payload) || ""}</div>
          ${rivalsBlock(payload)}
        </div>
      </div>`;
    if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(el);
  }
  // A sort redraws the roster alone, where the page is scrolled to.
  function drawRoster(rows) {
    const holder = rootEl()?.querySelector(".tp-depth");
    if (!holder) return;
    const slid = holder.querySelector(".yt-bench")?.scrollLeft || 0;
    const held = document.activeElement?.closest?.(".tp-depth [data-team-sort]")?.dataset.teamSort;
    holder.innerHTML = globalThis.HomeDepth.markup(rows, false);
    const bench = holder.querySelector(".yt-bench");
    if (bench) bench.scrollLeft = slid;
    if (held) holder.querySelector(`[data-team-sort="${held}"]`)?.focus({preventScroll: true});
    if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(holder);
  }

  async function open(abbrev) {
    if (!abbrev || !state?.currentSave) return;
    const mine = ++seq;
    let el = rootEl();
    if (!el) {
      el = document.createElement("div");
      el.id = ROOT_ID;
      el.className = "team-page";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", `${abbrev} team page`);
      el.innerHTML = `<div class="tp-card pages-stage is-full"></div>`;
      (document.getElementById("app") || document.body).append(el);
      document.body.classList.add("has-team-page");
    }
    // Opened from inside a pop-up (standings, the block, a box score): the pop-up waits underneath, out of sight, and is
    // there again when this page closes.
    document.body.classList.add("team-page-over");
    // Opened from a player's card while the page was stepped aside: bring it back, now showing this team.
    if (el.hidden) { el.hidden = false; clearInterval(waiting); }
    if (shown?.team !== abbrev) sort = null;
    el.setAttribute("aria-label", `${abbrev} team page`);
    el.querySelector(".tp-card").innerHTML = `${header(abbrev, null)}<p class="tp-wait">Loading…</p>`;
    el.querySelector("[data-tp-close]")?.focus({preventScroll: true});
    try {
      const payload = await action("team_page", {...savePayload(), team: abbrev});
      if (seq !== mine || !isOpen()) return;
      shown = {team: abbrev, payload};
      draw(abbrev, payload);
    } catch (error) {
      if (seq !== mine || !isOpen()) return;
      el.querySelector(".tp-wait").textContent = error.message || "This team's page could not be loaded.";
    }
  }

  // A player's card opens on the page behind: step aside until it is closed, then come back.
  function stepAside() {
    const el = rootEl();
    if (!el) return;
    el.hidden = true;
    document.body.classList.remove("team-page-over");
    clearInterval(waiting);
    let seen = false, ticks = 0;
    waiting = setInterval(() => {
      ticks += 1;
      // The pages strip shows a Back button while a player's page is open.
      const open = Boolean(document.querySelector("[data-pages-detail-back]")?.getClientRects?.().length) || Boolean(state.modal);
      if (open) seen = true;
      if ((seen && !open) || ticks > 40 && !seen) { clearInterval(waiting); if (rootEl()) { rootEl().hidden = false; document.body.classList.add("team-page-over"); } }
    }, 250);
  }
  // The one shared way in (teamPageAttr in app-helpers.js puts data-team-page="BOS" on a logo or a name). It runs first
  // (capture) so a logo inside a row or button opens the team and the row's own action does not also fire; a real
  // button or link nested inside the marked element keeps its own action.
  const marked = (target) => {
    const link = target?.closest?.("[data-team-page]");
    if (!link) return null;
    const inner = target.closest("button, a, select, input, textarea, [data-dashboard-player-card]");
    return inner && inner !== link && link.contains(inner) ? null : link;
  };
  document.addEventListener("click", (event) => {
    const link = marked(event.target);
    if (!link) return;
    event.preventDefault();
    event.stopPropagation();
    open(link.dataset.teamPage);
  }, true);
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!target?.closest) return;
    if (target.closest(`#${ROOT_ID} [data-dashboard-player-card], #${ROOT_ID} [data-dashboard-staff-card]`)) setTimeout(stepAside, 0);
    if (target.closest("[data-tp-close]")) { close(); return; }
    const coach = target.closest(`#${ROOT_ID} [data-dashboard-staff-card]`);
    if (coach) { rivalCoachCard(coach.dataset.dashboardStaffCard); return; }
    const tab = target.closest(`#${ROOT_ID} [data-tp-tab]`);
    if (tab && shown) {
      rightTab = tab.dataset.tpTab;
      rootEl().querySelector(".tp-right").innerHTML = rightColumn(shown.payload);
      if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(rootEl().querySelector(".tp-right"));
      return;
    }
    if (target === rootEl()) { close(); return; }
    if (target.closest("[data-tp-picks]") && shown) { openDraftPicksModal(shown.team); return; }
    if (target.closest(`#${ROOT_ID} [data-tp-fit]`) && shown) { openFit(shown.team); return; }
    // A team in the page's own standings card opens that team.
    const inside = target.closest(`#${ROOT_ID} [data-front-team]`);
    if (inside) { open(inside.dataset.frontTeam); return; }
    const row = !isOpen() && target.closest(".season-front-panel .front-standing[data-front-team]");
    if (row) open(row.dataset.frontTeam);
  });
  document.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && event.target?.matches?.("[data-team-page]") && !event.target.matches("button, a")) {
      event.preventDefault(); event.stopPropagation(); open(event.target.dataset.teamPage); return;
    }
    if (event.key === "Escape" && isOpen() && !rootEl().hidden && !document.querySelector(".depth-deal-pop")) { event.stopPropagation(); close(); return; }
    if ((event.key === "Enter" || event.key === " ") && !isOpen()) {
      const row = event.target?.closest?.(".season-front-panel .front-standing[data-front-team]");
      if (row) { event.preventDefault(); open(row.dataset.frontTeam); }
    }
  }, true);

  // PASS61-STALE: the team on show traded, signed or let a player go (trade-fresh.js): its page is read again and drawn
  // where it is (the tab on the right kept), with one line saying what moved.
  function team() { return isOpen() && shown ? shown.team : null; }
  async function refresh(note = "") {
    if (!shown || !isOpen()) return false;
    const abbrev = shown.team, mine = ++seq;
    const payload = await action("team_page", {...savePayload(), team: abbrev});
    if (seq !== mine || !isOpen() || shown?.team !== abbrev) return false;
    shown = {team: abbrev, payload};
    draw(abbrev, payload);
    if (note) rootEl()?.querySelector(".tp-head-actions")?.insertAdjacentHTML("beforebegin", `<span class="tf-team-note" role="status">${esc(note)}</span>`);
    return true;
  }

  globalThis.TeamPage = Object.freeze({open, close, isOpen, marked, team, refresh});
})();
