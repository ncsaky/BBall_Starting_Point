/* Your job (Home's Office screen) and the league's general managers (OWNER-JOB-REPUTATION; design
   docs/agents/tasks/owner-job-reputation-design.md).

   On the Office screen: one compact block, no tabs (user, 2026-12-08: the five-tab version looked "unfinished and
   sloppy"). Where you stand with the owner (a stage and a meter), the owner's plan for the season with its three
   goals as buttons, and what moved the meter. Between jobs it shows the offers instead.

   "General managers" in its heading opens the league's GMs as a pop-up: every one in a job, ranked by reputation, with
   his record against what his rosters were expected to do and how he feels about dealing with you. Pick one to see his
   career. The old Candidates, Changes and Executive of the Year tabs are gone: a firing and the man who replaces him
   are storylines (home-front.js), and Executive of the Year is one of the award races (home-desk.js).

   Data: the general_managers and owner_job actions, asked for when the block is on screen and again only when the
   save, season, phase or date changes, never during a sim. Table look: the Record Book's (.rb-table). */
(() => {
  "use strict";
  const ui = {person: "", sorts: {}};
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
  const team = (abbrev) => (abbrev ? `<span class="rb-team"${call("teamPageAttr", abbrev) || ""}>${logo(abbrev)}<span>${esc(abbrev)}</span></span>` : "—");
  const signed = (value) => (value === null || value === undefined ? "—" : `${value > 0 ? "+" : ""}${Number(value).toFixed(1)}`);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const shortDate = (iso) => { const text = String(iso || ""); return /^\d{4}-\d{2}-\d{2}/.test(text) ? `${MONTHS[Number(text.slice(5, 7)) - 1]} ${Number(text.slice(8, 10))}` : text; };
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
  // TRADE-RESULTS: how your trades with him turned out counts too, and goodwill has words of its own.
  const STANDING_ORDER = {"Owes you": 6, Friendly: 5, Good: 4, Cool: 3, Strained: 2, Poor: 1};
  const standingClass = (words) => String(words || "").toLowerCase().replace(/[^a-z]+/g, "-");
  const standingCell = (standing) => (standing ? `<span class="ex-standing is-${esc(standingClass(standing.words))}"${standing.why?.length ? ` title="${esc(standing.why.join("\n"))}"` : ""}><i aria-hidden="true"></i>${esc(standing.words)}</span>` : "—");
  const whyList = (why) => (why?.length ? `<ul class="ex-why">${why.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>` : "");
  const sharkNote = (mine) => (mine?.shark_words ? ` <em class="ex-shark" title="Part of what other general managers lost to you in trades. The sharpest ones feel it most.">${esc(mine.shark_words)}</em>` : "");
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
  };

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
        ${row.user && data.your_standing ? `<dt>Among GMs</dt><dd>${standingCell(data.your_standing)}${sharkNote(data.your_standing)}</dd>` : ""}
        ${!row.user && row.standing ? `<dt>With you</dt><dd>${standingCell(row.standing)}${whyList(row.standing.why)}</dd>` : ""}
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
  // ---------- Your job: the owner's plan, the meter and its stages, what moved it; between jobs, the offers.
  const STAGES = {secure: "Secure", review: "Under review", ultimatum: "Ultimatum", fired: "Fired"};
  function meterBar(view) {
    const value = Number(view.meter ?? 0);
    const marks = view.thresholds || {secure: 45, review: 30};
    return `<div class="ex-meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value.toFixed(0)}" aria-label="Job security">
      <div class="ex-meter-track"><i class="ex-meter-fill is-${esc(view.stage)}" style="width:${Math.max(0, Math.min(100, value))}%"></i>
        <b class="ex-meter-mark" style="left:${marks.review}%" title="Ultimatum below ${marks.review}"></b>
        <b class="ex-meter-mark" style="left:${marks.secure}%" title="Under review below ${marks.secure}"></b></div>
      <div class="ex-meter-legend" style="grid-template-columns:${marks.review}fr ${Math.max(1, marks.secure - marks.review)}fr ${Math.max(1, 100 - marks.secure)}fr"><span>Ultimatum</span><span>Under review</span><span>Secure</span></div>
    </div>`;
  }
  // The owner's plan: what this roster is expected to win, then the three goals as a row of buttons (yours is marked).
  function planBlock(plan) {
    if (!plan) return `<p class="rb-none">The owner sets this season's plan in opening week.</p>`;
    const today = String(app()?.home?.save?.current_date || "");
    const open = plan.chosen_by !== "user" && (!plan.choose_by || today <= plan.choose_by);
    // While the choice is open the goals are a row of buttons; once it is made, your goal is one of the facts.
    const options = open ? (plan.options || []).map((option) => (option.id === plan.chosen
      ? `<span class="ex-goal is-chosen">${esc(option.label)}<em>Your plan</em></span>`
      : `<button type="button" class="ex-goal" data-ex-plan="${esc(option.id)}">${esc(option.label)}</button>`)).join("") : "";
    const goal = (plan.options || []).find((option) => option.id === plan.chosen);
    const result = plan.result ? `<b class="ex-verdict">${plan.result.champion ? "Champions" : plan.result.met ? "Plan met" : "Plan missed"}</b>` : "";
    const facts = [
      !open && goal ? `<span class="is-goal"><small>Your goal</small><b>${esc(goal.label)}</b></span>` : "",
      `<span><small>Expected wins</small><b>${Number(plan.expected_wins).toFixed(0)}</b></span>`,
      plan.money_line ? `<span><small>Money line</small><b>${esc(plan.money_line.label)}</b></span>` : "",
      plan.ask ? `<span title="${esc(plan.ask.why || "")}"><small>The owner asks</small><b>${esc(plan.ask.label)}</b></span>` : "",
    ].join("");
    return `<div class="ex-plan">
      <h3><span>The owner's plan</span>${open ? `<small>Choose by ${esc(shortDate(plan.choose_by))}</small>` : ""}${result}</h3>
      ${options ? `<div class="ex-goals">${options}</div>` : ""}
      <div class="ex-facts">${facts}</div>
    </div>`;
  }
  function betweenJobs(view) {
    const out = view.between_jobs || {};
    const sendOff = out.send_off || {};
    const offers = (out.offers || []).map((offer) => `<li class="ex-offer">
        <header>${logo(offer.team)}<h4>${esc(offer.team)}</h4><span>reply by ${esc(offer.expires)}</span></header>
        <p>Expected wins ${Number(offer.expected_wins).toFixed(0)}; payroll $${Number(offer.payroll_millions ?? 0).toFixed(0)}M against a $${Number(offer.tax_line_millions ?? 0).toFixed(0)}M tax line.</p>
        <p>Owner: ${spendingWords(offer.owner)}, ${patienceWords(offer.owner)}.</p>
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
  const head = (stage = "", extra = "") => `<h2><span>Your job</span>${stage}${extra}
      <button type="button" class="desk-button" data-ex-league>General managers</button></h2>`;
  // The owner in one line, in the words the job offers use, with his favourites by name.
  const spendingWords = (owner) => (owner?.spending === "frugal" ? "minds every tax dollar" : owner?.spending === "spender" ? "pays to win" : "normal spender");
  const patienceWords = (owner) => (Number(owner?.patience) >= 60 ? "patient" : Number(owner?.patience) < 38 ? "impatient" : "middling patience");
  function ownerLine(owner) {
    if (!owner) return "";
    const names = owner.favourites || [];
    return `<p class="ex-owner">Owner: ${patienceWords(owner)}, ${spendingWords(owner)}${names.length ? ` · Favourite${names.length > 1 ? "s" : ""}: <b>${names.map(esc).join(" and ")}</b>` : ""}</p>`;
  }
  // The January talk: what the owner thinks, then two buttons that carry their terms.
  function talkBlock(talk) {
    if (!talk) return "";
    if (talk.answered) return `<p class="ex-talk-line">The owner: “${esc(talk.line)}”</p>`;
    const button = (side, row) => `<button type="button" class="ex-talk-choice" data-ex-talk="${side}"><b>${esc(row.label)}</b><small>${esc(row.note)}</small></button>`;
    return `<div class="ex-talk"><p class="ex-talk-line">The owner: “${esc(talk.line)}”</p>
      <div class="ex-talk-choices">${button("hold", talk.hold)}${button("ask", talk.ask)}</div></div>`;
  }
  // On Today only the meter shows; the owner's plan and what moved it sit under "Details" (user, 2026-12-09). It starts
  // open while the owner's choice of plan is waiting, and then stays as it was left.
  let detailsPref = null;
  function jobView(inline = false) {
    if (!job) return `${head()}<p class="rb-none">${asking ? "Asking the owner…" : ""}</p>`;
    if (!job.enabled) return `${head()}<p class="rb-none">Owner and job security is off for this save.</p>`;
    if (job.between_jobs) return `${head(`<em class="ex-stage is-fired">Between jobs</em>`)}<div class="rb-cols">${betweenJobs(job)}</div>`;
    const events = (job.events || []).map((row) => {
      const delta = Number(row.delta ?? 0);
      return `<li><b title="${esc(row.date)}">${esc(shortDate(row.date))}</b><span title="${esc(row.reason)}">${esc(row.reason)}</span><em class="${delta > 0 ? "is-up" : delta < 0 ? "is-down" : ""}">${delta > 0 ? "+" : ""}${delta.toFixed(1)}</em></li>`;
    }).join("");
    const ultimatum = job.ultimatum ? `<p class="ex-ultimatum">Ultimatum: ${esc(job.ultimatum.target)} in ${esc(job.ultimatum.season)}, or the owner makes a change.</p>` : "";
    const title = head(`<em class="ex-stage is-${esc(job.stage)}">${esc(STAGES[job.stage] || job.stage)}</em>`, job.protected ? `<small>First season, protected</small>` : "");
    const moved = `<div class="ex-moved"><h3><span>What moved it</span></h3>${events ? `<ul class="ex-events">${events}</ul>` : `<p class="rb-none">Nothing yet.</p>`}</div>`;
    if (inline) {
      const choosing = job.plan && job.plan.chosen_by !== "user" && (!job.plan.choose_by || String(app()?.home?.save?.current_date || "") <= job.plan.choose_by);
      return `${title}<div class="ex-meter-row">${meterBar(job)}${ultimatum}</div>${ownerLine(job.owner)}${talkBlock(job.talk)}
        <details class="ex-details"${(detailsPref ?? Boolean(choosing)) ? " open" : ""}><summary>Details</summary>
          <div class="ex-body"><div class="ex-left">${planBlock(job.plan)}</div>${moved}</div></details>`;
    }
    return `${title}
      <div class="ex-body"><div class="ex-left">${meterBar(job)}${ultimatum}${ownerLine(job.owner)}${talkBlock(job.talk)}${planBlock(job.plan)}</div>${moved}</div>`;
  }

  // Today draws it above the last game (user, 2026-12-08, night): inline, with no wrapper of a page of its own, and
  // nothing at all for a save with the owner feature off.
  function markup(inline = false) {
    const st = app();
    if (!st?.home?.save) return "";
    const key = keyOf(st);
    // Today keeps the last answer on screen while a new day's is asked for, so the block does not blink during a sim.
    const waiting = !data || (!inline && dataKey !== key);
    const failed = failedKey === key;
    if (inline && !waiting && !failed && job && !job.enabled) return "";
    const body = failed ? `${head()}<p class="rb-none" role="alert">This could not be loaded. <button type="button" class="ui-command" data-ex-retry>Try again</button></p>`
      : waiting ? `${head()}<p class="rb-none">${asking || retrying === key ? "Asking the owner…" : ""}</p>` : jobView(inline);
    return inline ? `<div class="ex ex-inline"><section class="front-block ex-job">${body}</section></div>`
      : `<div class="front is-solo ex"><section class="front-block ex-job">${body}</section></div>`;
  }
  // The league's general managers, as a pop-up from the block's heading.
  function leagueBody() {
    if (!data?.enabled) return `<div class="rb ex ex-league is-empty"><p class="rb-none">General managers as people come with the Stage 2 engine.</p></div>`;
    return `<div class="rb ex ex-league">${leagueView()}</div>`;
  }
  function openLeague() {
    const st = app();
    if (!st || !data) return;
    st.modal = {kind: "teamWants", title: "General managers", subtitle: "", body: leagueBody(), exLeague: true, flyFrom: ".ex [data-ex-league]"};
    call("renderModal");
    call("standingsFlight", document.querySelector("#modalRoot .modal-shell"), false, st.modal.flyFrom);
  }
  const paint = () => {
    if (typeof document === "undefined") return;
    for (const panel of document.querySelectorAll(".season-executives-panel")) panel.innerHTML = markup();
    for (const slot of document.querySelectorAll(".ex-home")) slot.innerHTML = markup(true);
    const open = app()?.modal?.exLeague && document.querySelector("#modalRoot .ex-league");
    if (open) { const scroll = open.querySelector(".is-scroll")?.scrollTop || 0; open.outerHTML = leagueBody(); const list = document.querySelector("#modalRoot .ex-league .is-scroll"); if (list) list.scrollTop = scroll; }
  };

  const keyOf = (st) => `${st?.currentSave || ""}|${st?.home?.save?.season || ""}|${st?.home?.save?.phase || ""}|${st?.home?.save?.current_date || ""}`;
  // PASS16-FIXES: a first failure is asked again after two seconds; a second one says so, with a button (it used to
  // leave the block empty until the date changed).
  let retrying = "", missed = "";
  function missedOnce(key) {
    if (missed === key) { failedKey = key; return; }
    missed = retrying = key;
    const again = () => { if (app()?.busy || app()?.simulationRunning || app()?.tutorial) { setTimeout(again, 2000); return; } retrying = ""; refresh(); };
    setTimeout(again, 2000);
  }
  function refresh() {
    const st = app();
    if (typeof document === "undefined" || !st?.home?.save || asking || retrying === keyOf(st) || st.simulationRunning || st.busy || st.tutorial) return;
    const panel = document.querySelector(".ex-home") || document.querySelector(".season-executives-panel");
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
      missed = "";
    }).catch(() => missedOnce(key)).finally(() => { asking = false; paint(); });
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
    // Where the Details box was left stays through the day's redraws (the toggle event does not bubble: capture it).
    document.addEventListener("toggle", (event) => { if (event.target?.matches?.(".ex-details")) detailsPref = event.target.open; }, true);
    document.addEventListener("click", (event) => {
      const hit = (name) => event.target.closest?.(`.ex [${name}]`);
      if (hit("data-ex-league")) { openLeague(); return; }
      if (hit("data-ex-retry")) { failedKey = missed = ""; refresh(); return; }
      const sort = hit("data-ex-sort");
      if (sort) { const [id, key] = sort.dataset.exSort.split(":"); resort(id, key); paint(); return; }
      const person = hit("data-ex-person");
      if (person) { ui.person = person.dataset.exPerson; paint(); return; }
      const send = (name, payload) => Promise.resolve(call("action", name, {...(call("savePayload") || {}), ...payload}))
        .then((result) => { if (result?.reason) call("showToast", result.reason); dataKey = ""; failedKey = ""; refresh(); if (result?.status === "hired" || name === "owner_talk") call("refreshHome"); });
      const plan = hit("data-ex-plan");
      if (plan) { send("owner_choose_plan", {plan_id: plan.dataset.exPlan}); return; }
      const talk = hit("data-ex-talk");
      if (talk) { globalThis.dropOwnerTalkNotice?.(); send("owner_talk", {ask: talk.dataset.exTalk === "ask"}); return; }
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

  if (typeof window !== "undefined") window.Executives = Object.freeze({markup, inline: () => markup(true), paint, refresh, openLeague, ui, TABLES, set: (value, key = "") => { data = value; dataKey = key; }});
})();
