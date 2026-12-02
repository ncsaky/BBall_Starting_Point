/* League › Executives (OWNER-JOB-REPUTATION, build steps 2 and 3; design docs/agents/tasks/owner-job-reputation-design.md).

   The league's general managers as people: every one in a job, ranked by reputation, with his years in charge, his
   record against what his rosters were expected to do, playoff series and titles, and what he is known for (the same
   traits the trade engine uses). Pick one to see his career. Beside it: candidates waiting for a job, the recent
   changes, and each season's Executive of the Year. Stage 2 saves only; other saves see a one-line note.

   Data: the general_managers action (general_managers.py, reputation.py), asked for when the page is on screen and
   again only when the save, season or phase changes, never during a sim. Table look: the Record Book's (.rb-table). */
(() => {
  "use strict";
  const VIEWS = [["job", "Your Job"], ["league", "General Managers"], ["candidates", "Candidates"], ["changes", "Changes"], ["awards", "Executive of the Year"]];
  const ui = {view: "job", person: "", sorts: {}};
  let job = null;
  let skipping = "";
  let data = null;
  let dataKey = "";
  let asking = false;
  let failedKey = "";

  const app = () => (typeof state !== "undefined" ? state : null);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const call = (name, ...args) => { try { return typeof globalThis[name] === "function" ? globalThis[name](...args) : undefined; } catch { return undefined; } };
  const logo = (abbrev) => { const src = abbrev ? call("teamLogoSrc", abbrev) : ""; return src ? `<img class="rb-logo" src="${esc(src)}" alt="" loading="lazy" decoding="async">` : ""; };
  const team = (abbrev) => (abbrev ? `<span class="rb-team">${logo(abbrev)}<span>${esc(abbrev)}</span></span>` : "—");
  const signed = (value) => (value === null || value === undefined ? "—" : `${value > 0 ? "+" : ""}${Number(value).toFixed(1)}`);
  const record = (career) => (career && career.seasons ? `${career.wins}–${career.losses}` : "—");

  function sortRows(rows, column, direction) {
    const order = globalThis.HouseTable?.order;
    if (order) return order(rows, {direction, type: column.type || "number", valueOf: column.value});
    const sign = direction === "desc" ? -1 : 1;
    return [...rows].sort((a, b) => {
      const x = column.value(a), y = column.value(b);
      return (typeof x === "string" ? String(x).localeCompare(String(y)) : Number(x ?? -999) - Number(y ?? -999)) * sign;
    });
  }
  function table(id, columns, rows, {sort, rowClass = () => "", rowAttr = () => ""} = {}) {
    const chosen = ui.sorts[id] || (ui.sorts[id] = {...sort});
    const column = columns.find((item) => item.key === chosen.key) || columns[0];
    const shown = sortRows(rows, column, chosen.direction);
    const head = columns.map((item) => {
      const active = item.key === column.key;
      const arrow = active ? (chosen.direction === "desc" ? "▼" : "▲") : "";
      return `<th scope="col" class="${item.name ? "is-name" : ""}" aria-sort="${active ? (chosen.direction === "desc" ? "descending" : "ascending") : "none"}"><button type="button" data-ex-sort="${esc(id)}:${esc(item.key)}">${esc(item.label)}<i aria-hidden="true">${arrow}</i></button></th>`;
    }).join("");
    const body = shown.map((row) => `<tr class="${rowClass(row)}" ${rowAttr(row)}>${columns.map((item) => `<td class="${item.name ? "is-name" : ""}">${item.cell(row)}</td>`).join("")}</tr>`).join("");
    const cols = columns.map((item) => `<col${item.width ? ` style="width:${item.width}px"` : ""}>`).join("");
    return `<table class="rb-table ex-table" data-ex-table="${esc(id)}"><colgroup>${cols}</colgroup><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  }
  function resort(id, key) {
    const current = ui.sorts[id];
    const column = (TABLES[id]?.() || []).find((item) => item.key === key);
    if (!column) return;
    ui.sorts[id] = current?.key === key ? {key, direction: current.direction === "desc" ? "asc" : "desc"}
      : {key, direction: column.first || (column.type === "text" ? "asc" : "desc")};
  }

  const nameCol = {key: "name", label: "General Manager", type: "text", name: true, width: 180, value: (row) => row.name,
    cell: (row) => `<span class="rb-person"><span class="rb-name">${esc(row.name)}${row.user ? ' <em class="ex-you">You</em>' : ""}</span></span>`};
  // TRADE-TALKS-2: how each GM feels about dealing with you (pressing for more after a final offer dents it).
  const STANDING_ORDER = {Good: 4, Cool: 3, Strained: 2, Poor: 1};
  const standingCell = (standing) => (standing ? `<span class="ex-standing is-${esc(String(standing.words).toLowerCase())}"><i aria-hidden="true"></i>${esc(standing.words)}</span>` : "—");
  const standingCol = {key: "standing", label: "With you", value: (row) => (row.user ? 9 : (row.standing?.total ?? 0) + (STANDING_ORDER[row.standing?.words] || 0) * 100),
    cell: (row) => (row.user ? "—" : standingCell(row.standing)), width: 92};
  const repCol = {key: "reputation", label: "Reputation", value: (row) => row.reputation, cell: (row) => `<span class="ex-rep" title="${esc(row.reputation_words || "")}"><b>${Number(row.reputation).toFixed(0)}</b></span>`, width: 84};
  const TABLES = {
    league: () => [
      {key: "rank", label: "#", first: "asc", value: (row) => row.rank, cell: (row) => esc(row.rank), width: 40},
      nameCol,
      {key: "team", label: "Team", type: "text", value: (row) => row.team, cell: (row) => team(row.team), width: 74},
      {key: "years", label: "Years", value: (row) => row.seasons_in_job, cell: (row) => `${esc(row.seasons_in_job)}${row.since_known ? "" : "+"}`, width: 58},
      {key: "record", label: "Record", value: (row) => row.career?.wins, cell: (row) => record(row.career), width: 76},
      {key: "gap", label: "Vs exp.", value: (row) => row.career?.gap_per_season, cell: (row) => signed(row.career?.gap_per_season), width: 64},
      {key: "titles", label: "Titles", value: (row) => row.career?.titles, cell: (row) => esc(row.career?.titles ?? 0), width: 54},
      repCol,
      standingCol,
    ],
    candidates: () => [
      nameCol,
      {key: "origin", label: "Background", type: "text", value: (row) => row.origin, cell: (row) => esc(row.origin === "assistant" ? "Assistant" : row.last_team ? `Formerly ${row.last_team}` : "Former GM"), width: 150},
      {key: "record", label: "Record", value: (row) => row.career?.wins, cell: (row) => record(row.career), width: 76},
      {key: "gap", label: "Vs exp.", value: (row) => row.career?.gap_per_season, cell: (row) => signed(row.career?.gap_per_season), width: 64},
      repCol,
    ],
  };

  const pills = (options, chosen) => `<div class="rb-pill" role="tablist">${options.map(([id, label]) => `<button type="button" role="tab" data-ex-view="${esc(id)}" aria-selected="${id === chosen}">${esc(label)}</button>`).join("")}</div>`;
  const section = (title, inner, extra = "") => `<section class="rb-section${extra}">${title ? `<h3>${esc(title)}</h3>` : ""}${inner}</section>`;

  function detail(row) {
    if (!row) return "";
    const career = row.career || {};
    return `<aside class="ex-detail">
      <header>${logo(row.team)}<h3>${esc(row.name)}</h3></header>
      <dl>
        <dt>Job</dt><dd>${esc(row.team)}, ${esc(row.seasons_in_job)}${row.since_known ? "" : "+"} season${row.seasons_in_job === 1 ? "" : "s"}</dd>
        <dt>Reputation</dt><dd>${Number(row.reputation).toFixed(0)}, ${esc(row.reputation_words)} (#${esc(row.rank)} of ${esc(data.rows.length)})</dd>
        <dt>Record here</dt><dd>${career.seasons ? `${career.wins}–${career.losses}, ${signed(career.gap_per_season)} wins a season against expectations` : "No finished season yet"}</dd>
        <dt>Playoffs</dt><dd>${esc(career.series_wins ?? 0)} series won, ${esc(career.titles ?? 0)} title${career.titles === 1 ? "" : "s"}</dd>
        ${row.known_for ? `<dt>Known for</dt><dd>${esc(row.known_for)}</dd>` : ""}
        ${row.user && data.your_standing ? `<dt>Among GMs</dt><dd>${standingCell(data.your_standing)}</dd>` : ""}
        ${!row.user && row.standing ? `<dt>With you</dt><dd>${standingCell(row.standing)}</dd>` : ""}
      </dl>
    </aside>`;
  }

  function leagueView() {
    const rows = data.rows || [];
    const chosen = rows.find((row) => row.person_id === ui.person) || rows.find((row) => row.user) || rows[0];
    return `<div class="rb-cols">
      ${section("", table("league", TABLES.league(), rows, {sort: {key: "rank", direction: "asc"},
        rowClass: (row) => `${row.user ? "is-mine" : ""}${row.person_id === chosen?.person_id ? " is-picked" : ""}`,
        rowAttr: (row) => `data-ex-person="${esc(row.person_id)}"`}), " is-fill is-scroll")}
      ${section("", detail(chosen), " is-side")}
    </div>`;
  }
  const candidatesView = () => section("", (data.candidates || []).length
    ? table("candidates", TABLES.candidates(), data.candidates, {sort: {key: "reputation", direction: "desc"}})
    : `<p class="rb-none">No candidates waiting.</p>`, " is-fill is-scroll");
  const changesView = () => section("", (data.changes || []).length
    ? `<ul class="ex-list">${data.changes.map((row) => `<li>${logo(String(row.team_id || "").replace("team_", "").toUpperCase())}<span><b>${esc(row.date || row.season)}</b> ${esc(row.headline || `${row.name}: ${row.reason}`)}</span></li>`).join("")}</ul>`
    : `<p class="rb-none">No general manager has lost his job yet.</p>`, " is-fill is-scroll");
  const awardsView = () => section("", (data.executives_of_the_year || []).length
    ? `<ul class="ex-list">${data.executives_of_the_year.map((row) => `<li>${logo(String(row.team_id || "").replace("team_", "").toUpperCase())}<span><b>${esc(row.season)}</b> ${esc(row.name)}, ${esc(row.wins)}–${esc(row.losses)} with a roster expected to win ${Number(row.expected).toFixed(0)}</span></li>`).join("")}</ul>`
    : `<p class="rb-none">Chosen when the first playoffs end.</p>`, " is-fill is-scroll");
  // ---------- Your job: the owner's plan, the meter and its stages, what moved it; between jobs, the offers.
  const STAGES = {secure: "Secure", review: "Under review", ultimatum: "Ultimatum", fired: "Fired"};
  function meterBar(view) {
    const value = Number(view.meter ?? 0);
    const marks = view.thresholds || {secure: 45, review: 30};
    return `<div class="ex-meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value.toFixed(0)}" aria-label="Job security">
      <div class="ex-meter-track"><i class="ex-meter-fill is-${esc(view.stage)}" style="width:${Math.max(0, Math.min(100, value))}%"></i>
        <b class="ex-meter-mark" style="left:${marks.review}%" title="Ultimatum below ${marks.review}"></b>
        <b class="ex-meter-mark" style="left:${marks.secure}%" title="Under review below ${marks.secure}"></b></div>
      <div class="ex-meter-legend"><span>Ultimatum</span><span>Under review</span><span>Secure</span></div>
    </div>`;
  }
  function planBlock(plan) {
    if (!plan) return `<p class="rb-none">The owner sets out this season's plan when its expectations are set (opening week).</p>`;
    const today = String(app()?.home?.save?.current_date || "");
    const open = plan.chosen_by !== "user" && (!plan.choose_by || today <= plan.choose_by);
    const options = (plan.options || []).map((option) => {
      const chosen = option.id === plan.chosen;
      return `<li class="${chosen ? "is-chosen" : ""}"><span>${esc(option.label)}</span>${open && !chosen
        ? `<button type="button" class="ui-command" data-ex-plan="${esc(option.id)}">Choose</button>` : chosen ? "<em>Your plan</em>" : ""}</li>`;
    }).join("");
    const result = plan.result ? `<p class="ex-verdict">${plan.result.champion ? "Champions." : plan.result.met ? "Plan met." : "Plan missed."}</p>` : "";
    return `<p>Expected wins for this roster: <b>${Number(plan.expected_wins).toFixed(0)}</b>.${open ? ` Choose by ${esc(plan.choose_by)}.` : ""}</p>
      <ul class="ex-plans">${options}</ul>
      ${plan.money_line ? `<p>Money line: ${esc(plan.money_line.label)}.</p>` : ""}
      ${plan.ask ? `<p>The owner asks: ${esc(plan.ask.label)} (${esc(plan.ask.why)}).</p>` : ""}${result}`;
  }
  function betweenJobs(view) {
    const out = view.between_jobs || {};
    const sendOff = out.send_off || {};
    const offers = (out.offers || []).map((offer) => `<li class="ex-offer">
        <header>${logo(offer.team)}<h4>${esc(offer.team)}</h4><span>reply by ${esc(offer.expires)}</span></header>
        <p>Expected wins ${Number(offer.expected_wins).toFixed(0)}; payroll $${Number(offer.payroll_millions ?? 0).toFixed(0)}M against a $${Number(offer.tax_line_millions ?? 0).toFixed(0)}M tax line.</p>
        <p>Owner: ${esc(offer.owner?.spending === "frugal" ? "minds every tax dollar" : offer.owner?.spending === "spender" ? "pays to win" : "normal spender")}, ${Number(offer.owner?.patience) >= 60 ? "patient" : Number(offer.owner?.patience) < 38 ? "impatient" : "middling patience"}.</p>
        <p>Best players: ${(offer.best_players || []).map((p) => esc(p.name)).join(", ")}</p>
        <div class="ex-offer-actions"><button type="button" class="ui-command" data-ex-accept="${esc(offer.team_id)}">Accept</button><button type="button" data-ex-decline="${esc(offer.team_id)}">Decline</button></div>
      </li>`).join("");
    return `${section("Between jobs", `<p>Fired by ${esc(out.from_team)} on ${esc(out.since)}: ${esc(out.reason)}.</p>
        ${sendOff.seasons ? `<p>Your record there: ${sendOff.wins}–${sendOff.losses} over ${sendOff.seasons} season${sendOff.seasons === 1 ? "" : "s"}${sendOff.titles ? `, ${sendOff.titles} title${sendOff.titles === 1 ? "" : "s"}` : ""}.</p>` : ""}
        <p>Reputation ${Number(out.reputation).toFixed(0)}. ${out.floor_in_days ? `A team will call within ${out.floor_in_days} days at most.` : "A team will call soon."}</p>
        <p>Watch the league with the usual sim buttons, or skip ahead: the league plays on until a team calls.</p>
        <button type="button" class="ui-command" data-ex-skip>${skipping ? "Stop" : "Skip ahead"}</button>`, " is-side")}
      ${section("Offers", offers ? `<ul class="ex-offers">${offers}</ul>` : `<p class="rb-none">No offers yet. Jobs open when general managers are fired or retire, mostly from April to June.</p>`, " is-fill is-scroll")}`;
  }
  function jobView() {
    if (!job) return `<p class="rb-none">${asking ? "Asking the owner…" : ""}</p>`;
    if (!job.enabled) return `<p class="rb-none">Owner and job security is off (Settings › Game).</p>`;
    if (job.between_jobs) return `<div class="rb-cols">${betweenJobs(job)}</div>`;
    const events = (job.events || []).map((row) => `<li><span><b>${esc(row.date)}</b> ${row.delta > 0 ? "+" : ""}${Number(row.delta ?? 0).toFixed(1)} · ${esc(row.reason)}</span></li>`).join("");
    const ultimatum = job.ultimatum ? `<p class="ex-ultimatum">Ultimatum: ${esc(job.ultimatum.target)} in ${esc(job.ultimatum.season)}, or the owner makes a change.</p>` : "";
    return `<div class="rb-cols">
      ${section(`Job security: ${STAGES[job.stage] || job.stage}${job.protected ? " (first season, protected)" : ""}`, `${meterBar(job)}${ultimatum}${section("The owner's plan", planBlock(job.plan))}`, " is-fill")}
      ${section("What moved it", events ? `<ul class="ex-list">${events}</ul>` : `<p class="rb-none">Nothing yet.</p>`, " is-side is-scroll")}
    </div>`;
  }

  const VIEW_MARKUP = {job: jobView, league: leagueView, candidates: candidatesView, changes: changesView, awards: awardsView};

  function markup() {
    const st = app();
    if (!st?.home?.save) return "";
    const key = keyOf(st);
    if (!data || dataKey !== key) return `<div class="rb ex is-waiting"><p class="rb-none">${asking ? "Opening the front offices…" : ""}</p></div>`;
    if (!data.enabled && ui.view !== "job") return `<div class="rb ex is-empty"><p class="rb-none">General managers as people come with the Stage 2 engine.</p></div>`;
    if (!VIEW_MARKUP[ui.view]) ui.view = "league";
    return `<div class="rb ex" data-ex-current="${esc(ui.view)}">
      <div class="rb-bar is-views">${pills(VIEWS, ui.view)}</div>
      <div class="rb-body">${VIEW_MARKUP[ui.view]()}</div>
    </div>`;
  }
  const paint = () => { if (typeof document !== "undefined") for (const panel of document.querySelectorAll(".season-executives-panel")) panel.innerHTML = markup(); };

  const keyOf = (st) => `${st?.currentSave || ""}|${st?.home?.save?.season || ""}|${st?.home?.save?.phase || ""}|${st?.home?.save?.current_date || ""}`;
  function refresh() {
    const st = app();
    if (typeof document === "undefined" || !st?.home?.save || asking || st.simulationRunning || st.busy) return;
    const panel = document.querySelector(".season-executives-panel");
    const page = panel?.closest(".pages-page");
    if (!panel || !page || page.hidden) return;
    const key = keyOf(st);
    if ((data && dataKey === key) || failedKey === key) return;
    asking = true;
    paint();
    Promise.all([call("action", "general_managers", call("savePayload")), call("action", "owner_job", call("savePayload"))]).then(([result, owner]) => {
      if (!result || keyOf(app()) !== key) return;
      data = result;
      job = owner || null;
      dataKey = key;
    }).catch(() => { failedKey = key; }).finally(() => { asking = false; paint(); });
  }

  // Skip ahead: one streamed request (job_market.skip_ahead) that plays the league on until a team calls; Stop ends it at
  // the end of the day like the sim's own Stop.
  async function skip() {
    if (skipping) {
      fetch("/api/action", {method: "POST", mode: "same-origin", headers: await call("apiHeaders", "cancel_simulation"),
        body: JSON.stringify({action: "cancel_simulation", payload: {simulation_id: skipping}})}).catch(() => {});
      return;
    }
    skipping = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    paint();
    try {
      const result = await call("action", "job_skip_ahead", {...(call("savePayload") || {}), seed: 1}, {progress: () => {}, simulationId: skipping});
      const words = {offer: "A team has called.", limit: "No call yet.", stopped: "Stopped.", stuck: "The league could not move on; use the sim buttons."};
      if (result?.status) call("showToast", words[result.status] || result.status);
    } catch (error) {
      call("showToast", error?.message || "Skipping ahead failed.", true);
    } finally {
      skipping = "";
      dataKey = "";
      failedKey = "";
      await call("refreshHome");
      refresh();
    }
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      const hit = (name) => event.target.closest?.(`.ex [${name}]`);
      const view = hit("data-ex-view");
      if (view) { ui.view = view.dataset.exView; paint(); return; }
      const sort = hit("data-ex-sort");
      if (sort) { const [id, key] = sort.dataset.exSort.split(":"); resort(id, key); paint(); return; }
      const person = hit("data-ex-person");
      if (person) { ui.person = person.dataset.exPerson; paint(); return; }
      const send = (name, payload) => Promise.resolve(call("action", name, {...(call("savePayload") || {}), ...payload}))
        .then((result) => { if (result?.reason) call("showToast", result.reason); dataKey = ""; failedKey = ""; refresh(); if (result?.status === "hired") call("refreshHome"); });
      const plan = hit("data-ex-plan");
      if (plan) { send("owner_choose_plan", {plan_id: plan.dataset.exPlan}); return; }
      const accept = hit("data-ex-accept");
      if (accept) { send("job_offer_answer", {team_id: accept.dataset.exAccept, accept: true}); return; }
      const decline = hit("data-ex-decline");
      if (decline) { send("job_offer_answer", {team_id: decline.dataset.exDecline, accept: false}); return; }
      if (hit("data-ex-skip")) { skip(); }
    });
    let frame = 0;
    const watch = new MutationObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(refresh); });
    const start = () => watch.observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"]});
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }

  if (typeof window !== "undefined") window.Executives = Object.freeze({markup, paint, refresh, ui, TABLES, set: (value, key = "") => { data = value; dataKey = key; }});
})();
