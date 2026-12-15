/* Contract talks: the negotiation screen for extensions, your own free agents in June and the open market (demo
   samples with ?talksdemo=1; the server's talks otherwise, see REAL MODE below).

   LAYOUT (pass 4, phase 2): two columns. Left, "Where it stands": the status and its date, relationship and agency,
   the two sides' figures with the gap, what matters to him (only what he has told you, "N not learned" with Ask), the
   conversation, and three labelled meters (his patience, leverage with its "i", other teams or offers). Right, "Your
   offer": one form (Salary with its track and his current salary, Years, Paid as, By year, Promises, Payroll: the
   game's four-year payroll chart with this deal in it). A bar pinned under the form holds the verdict (a word, never
   a number), "Make it final", More (the quieter moves) and the one main button. The moves stay in the page: none are
   handed to the app's action area (talk-dock.js), which only hides the sim buttons for an extension (data-ct-nosim).
   Keyboard: Tab runs the form in order; arrows move within Years and the More menu; Enter in the salary box sends
   through the main button; Escape closes More. The mouse wheel over a column scrolls that column only (columnWheel).
   The signing page (app-free-agency.js) uses the same layout and these helpers (payrollChart, columnWheel).

   WIRING SEAM
   -----------
   ContractTalks.demoEnabled()          true with ?talksdemo=1 or localStorage.nbaGmTalksDemo === "1".
   ContractTalks.pageMarkup(detail)     markup for the player page's "Contract talks" tab. It builds sample `talks` from
                                        the open player (name, headshot, age, current contract) and renders them.
   ContractTalks.attach(rootEl)         called after the page is in the DOM: finds each [data-ct-host] and mounts it with
                                        the demo handlers. Safe to call again.
   ContractTalks.mount(el, talks, handlers)
                                        renders ONE plain `talks` object into el and wires the buttons to `handlers`.
                                        Returns {update(nextTalks)}. Rendering reads only from `talks`.

   talks = {
     id, stage,                 // stage is a free label for the demo; the screen reads `status`
     player:   {id, name, headshot, age, salary, years, team},
     agency:   {id, name, style, mono, accent},
     relationship: "New" | "Good" | "Strained",
     also:     [{name, headshot}],          // other clients on the user's team (may be empty)
     range:    {low, high},                 // the assistant GM's range for the length he prefers, millions
     ask:      {aav, years} | null,         // his stated ask
     counter:  {aav, years, promises[], minutes?} | null,
     lastOffer:{aav, years, promises[], minutes?} | null,
     minutes:  {now, min, max, step},       // his current minutes, and the limits of a minutes promise
     priorities: [{key, label, value 0..1 | null}],   // null = not learned yet
     leverage: 0..1,            // 0 = all with you, 1 = all with him
     interested: ["MIA"],       // team abbreviations (logos)
     mood: 0..4,                // his patience: Patient, Open, Cooling, Short, Done
     headline: {text, tone},    // "Your turn", "Waiting for his answer", ... (tone: accent|warn|good|bad)
     thread: [{kind:"day", label} | {kind:"agent"|"you", text, offer?:{aav,years,promises[],minutes?}, moodChange?:{dir:"up"|"down", mood}} | {kind:"wire", text, team}],
     status: "before"|"open"|"waiting"|"on-hold"|"signed"|"over",
     waiting:  {until} | null,  hold: {until} | null,
     outcome:  null | {kind:"happy"|"grudging", headline, line, quote, morale:{player, locker}, fuse},
     promises: ["No-trade this season", "Player option", "Minutes"],
     capRows:  [{season, payroll, salary, taxRoom}],
     comeBack: [{label, now, action: {label, call:"goTo"|"offer", arg} | null}],   // when status is "over"
     brief:    {years, now, ask:{aav,years},
                byYears:[{years, low, high, state:"open"|"preferred"|"no"}],
                suitors:[{team, interest 1..3}], comparables:[{name, headshot, aav, years}]},
     calendar: [{label, at 0..100, tone:"today"|"due"|"info"}],   // Key dates (a small table before talks)
     replacement: {name, headshot} | null,  // his stand-in on your roster
     deal:     {rows:[{season, salary}], promises:["28 minutes a game"]},     // once signed
     payroll:  {seasons, rows:[{id, name, salary_by_year}], capByYear, payrollByYear, changedId, colorIds, scaleMaximum} | null,
     assistant: "one short sentence"
   }
   handlers = {open(stance), offer(terms), acceptCounter(), finalOffer(terms), stepAway(), nextDay(), goTo(page)}
   Each handler returns the next `talks` (or a promise of it; goTo may return nothing).
   terms = {aav, years, promises[], minutes}.

   The four-year payroll chart (offer form and signed view) is the game's own salaryHorizonChart, reached as a global:
   signed salaries and dead money as the cap sheet and the tax and apron checks count them, no cap holds.

   REAL MODE (flag off): realFor(detail, options) says whether a player's page gets the talks tab as its first tab
   (extension-eligible player on the user's team; it replaces the Contract Extension tab). The page then loads
   contract_talks_room through the app's own action() helper and every handler calls contract_talks_act. The
   server's `talks` object is rendered as it is. Extra fields it adds: date, range.years, counter.until/untilDate,
   waiting.untilDate, hold.untilDate/reason, waitingCall, minutes.coach, brief.byYears[].reason, comeBack[].met,
   thread[].tag, deadline, moves (the moves allowed now), maxAavByPath (legal first-year maximum), ending.
   In real mode the room also returns `panels` = {candidate, offer_rules, deadline}: the old Contract Extension tab's
   row. An extension draws no tabs (user, 2026-12-08): its four-year payroll chart sits in "Your move" with the offer
   in the builder (fillPayroll); the candidate's start_season says where the new seasons begin. A free agent's Paid,
   Cap and Other tabs draw the game's own signing functions from `panels`. No price fields are sent or read.
   FREE AGENTS: the same room answers for your own free agents in the June window (kind "re_signing") and for
   unrestricted free agents on the open market (kind "free_agent"); `use_signing_page` means the game's old signing page
   keeps him (it is swapped in place). Extra talks fields: kind, kindLabel, rivals [{team, interest}], notToday,
   standingBid, market {day, dayCount, waveEnds}, signedWith {id, abbrev, name}. The room also returns `payment` (the
   legal routes, schedule and limits). Moves: open, offer, accept_counter, final_offer, leave_on_table, withdraw,
   step_away, reopen; terms carry route, salary_path and guaranteed. Draft changes are priced through
   contract_talks_quote (debounced). The Paid, Cap and Other views are drawn by the game's own signing-page functions.
   A handler may return the server response wrapped as {response: true, status, talks, reason, dashboard}; a
   "blocked" response only shows its reason and changes nothing else.
*/
(function () {
  "use strict";

  const STATES = ["before", "asked", "waiting", "counter", "rival", "warning", "signed-happy", "signed-grudging", "on-hold", "over"];
  const MOODS = ["Patient", "Open", "Cooling", "Short", "Done"];
  const MOOD_COLORS = ["#f3e3a0", "#f2c46d", "#ee9a55", "#e0614d", "#a82b2b"];
  const MOOD_TEXT = ["#f3e3a0", "#f2c46d", "#ee9a55", "#ff7a6b", "#ff8f8f"];
  const REL_TONE = {Good: "good", New: "accent", Strained: "warn", Broken: "bad"};
  const INTEREST = {3: "Strong", 2: "Some", 1: "Watching"};
  // A rival's offer against what he would take today (contract_talks_fa.rival_rows): at it, close to it, or short of it.
  const OFFER_STRENGTH = {3: "Strong", 2: "Close", 1: "Low"};
  const AGENCIES = [
    {id: "apex", name: "Apex Sports Group", style: "Top dollar", mono: "A", accent: "#ff8a5c"},
    {id: "marquee", name: "Marquee Management", style: "Big markets", mono: "M", accent: "#c79bff"},
    {id: "banner", name: "Banner Basketball", style: "Winning first", mono: "B", accent: "#86e0a2"},
    {id: "cornerstone", name: "Cornerstone Sports", style: "Security", mono: "C", accent: "#7cc0ff"},
  ];
  const PROMISES = ["No-trade this season", "Player option", "Minutes"];
  const PRIORITY_LABELS = [["money", "Money"], ["role", "Role"], ["winning", "Winning"], ["security", "Security"], ["loyalty", "Loyalty"], ["market", "Market"]];
  const LANDS = [
    {key: "below", label: "Below his range", tone: "bad"},
    {key: "low", label: "Low", tone: "warn"},
    {key: "fair", label: "Fair", tone: "accent"},
    {key: "strong", label: "Strong", tone: "good"},
  ];

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const money = (v) => `$${Number(v).toFixed(1)}M`;
  const contract = (aav, years) => `${money(aav)} × ${years}`;
  const pct = (v) => `${(Math.max(0, Math.min(1, v)) * 100).toFixed(2)}%`;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const reduced = () => { try { return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };

  function demoEnabled() {
    try { if (/[?&]talksdemo=1\b/.test(globalThis.location?.search || "")) return true; } catch { /* no location */ }
    try { return globalThis.localStorage?.getItem("nbaGmTalksDemo") === "1"; } catch { return false; }
  }
  function requestedState() {
    try { const m = /[?&]talks=([\w-]+)/.exec(globalThis.location?.search || ""); return m && STATES.includes(m[1]) ? m[1] : "before"; } catch { return "before"; }
  }
  function hashOf(text) { let h = 2166136261; for (const c of String(text)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  const agencyFor = (id) => AGENCIES[hashOf(id) % AGENCIES.length];

  // The small marks under an offer: what was promised ("28 min", "No-trade", "Player option").
  function promiseMarks(o) {
    return (o?.promises || []).map((p) => (p === "Minutes" ? `${o.minutes} min` : p === "No-trade this season" ? "No-trade" : p));
  }

  /* ---------- sample data (all numbers scaled from the open player's current salary) ---------- */
  function context(detail) {
    const id = detail?.player_id || detail?.id || detail?.name || "player";
    // Contracts count from the season the game counts in today (it moves on June 17, before the save's own season
    // label): a finished season is not part of a deal (pass 4, from worker K's review).
    const now = (() => { try { const sv = typeof state !== "undefined" ? state?.home?.save || {} : {}; return String(sv.contract_season || sv.season || ""); } catch { return ""; } })();
    const live = (season) => !now || String(season) >= now;
    const first = (detail?.salary_seasons || []).find((r) => Number(r.salary_millions) > 0 && live(r.season)) || (detail?.salary_seasons || []).find((r) => Number(r.salary_millions) > 0);
    const salary = Math.max(2, Number(first?.salary_millions) || 12);
    const caps = detail?.cap_by_year ? Object.entries(detail.cap_by_year).slice(0, 4).map(([season, row]) => ({season, payroll: Number(row.cap_payroll_millions), taxRoom: Number(row.tax_space_millions)})) : [];
    let also = [], comps = [], replacement = null, minutes = 28, payroll = null;
    try {
      const mine = (typeof state !== "undefined" ? state?.data?.dashboard?.rotation : null) || [];
      const agency = agencyFor(id);
      also = mine.filter((p) => p.id !== id && agencyFor(p.id).id === agency.id && p.headshot_url).slice(0, 2).map((p) => ({name: p.name, headshot: p.headshot_url}));
      const pos = detail?.position;
      const ahead = (p) => Object.entries(p.salary_by_year || {}).filter(([season, v]) => live(season) && Number(v) > 0).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => Number(v));
      const yrs = (p) => ahead(p).length;
      const first1 = (p) => ahead(p)[0] || 0;
      comps = mine.filter((p) => p.id !== id && p.headshot_url && Math.abs(first1(p) - salary) <= salary * 0.3 && first1(p) > 0).slice(0, 3)
        .map((p) => ({name: p.name, headshot: p.headshot_url, aav: first1(p), years: Math.max(1, yrs(p))}));
      const rep = mine.find((p) => p.id !== id && p.position === pos && p.headshot_url) || mine.find((p) => p.id !== id && p.headshot_url && String(p.position || "")[0] === String(pos || "")[0]);
      replacement = rep ? {name: rep.name, headshot: rep.headshot_url} : null;
      const me = mine.find((p) => p.id === id);
      const m = Number(me?.display_mpg || me?.minutes_projection || me?.rotation_target_minutes);
      if (Number.isFinite(m) && m > 0) minutes = Math.max(10, Math.min(36, Math.round(m / 2) * 2));
      const seasons = Object.keys(detail?.cap_by_year || {}).sort().slice(0, 4);
      if (seasons.length === 4 && mine.length) {
        payroll = {seasons, capByYear: detail.cap_by_year, changedId: id, colorIds: mine.map((p) => String(p.id)).sort(),
          // Other players' option years stay striped; his own years are the deal being talked about.
          rows: mine.filter((p) => p.salary_by_year).map((p) => ({id: p.id, name: p.name, salary_by_year: {...p.salary_by_year}, option_by_year: p.id === id ? {} : p.option_by_year || {}})),
          payrollByYear: Object.fromEntries(seasons.map((s) => [s, Number(detail.cap_by_year[s]?.salary_total_millions ?? detail.cap_by_year[s]?.cap_payroll_millions ?? 0)]))};
      }
    } catch { /* roster not reachable */ }
    return {
      id, salary, caps, also, comps, replacement, minutes, payroll, agency: agencyFor(id),
      player: {id, name: detail?.name || "Player", headshot: detail?.headshot_url || "", age: detail?.age ?? null, salary, years: Number(detail?.contract_years) || 2, team: detail?.team?.abbrev || ""},
      teamLogo: typeof teamLogoSrc === "function" ? teamLogoSrc : () => "",
    };
  }

  function sample(name, ctx) {
    const f = ctx.salary / 20, r1 = (v) => Math.round(v * f * 10) / 10;
    const M = ctx.minutes;
    const P = (key, value) => ({key, label: PRIORITY_LABELS.find((p) => p[0] === key)[1], value});
    const prio = (known) => PRIORITY_LABELS.map(([key]) => P(key, known[key] ?? null));
    const seasons = ctx.caps.length ? ctx.caps : ["26-27", "27-28", "28-29", "29-30"].map((season, i) => ({season, payroll: [222.4, 218.7, 142.0, 48.2][i], taxRoom: [-22.0, -11.2, 72.7, 174.1][i]}));
    const short = (s) => String(s).replace(/^\d{2}(\d{2})-(\d{2})$/, "$1-$2");
    const t = {
      id: `${ctx.id}:${name}`, stage: name, player: ctx.player, agency: ctx.agency, also: ctx.also, interested: [],
      relationship: "New", range: {low: r1(17), high: r1(23.2)}, ask: null, counter: null, lastOffer: null, minutes: {now: M, min: 10, max: 36, step: 2},
      priorities: prio({money: 0.6}), leverage: 0.5, mood: 0, thread: [{kind: "day", label: "Oct 20"}], status: "open",
      headline: {text: "Your turn", tone: "accent"},
      waiting: null, hold: null, outcome: null, promises: PROMISES, assistant: "", capRows: [], replacement: ctx.replacement, calendar: [], deal: null, payroll: null,
      comeBack: [
        {label: "A bigger role", now: `${M} min now, wants ${Math.min(36, M + 4)}`, action: {label: "Minutes", call: "goTo", arg: "minutes"}},
        {label: "A deeper playoff run", now: "Decided in May", action: null},
        {label: "A clear overpay", now: `${money(r1(25))} or more`, action: {label: "Make that offer", call: "offer", arg: {aav: r1(25), years: 4, promises: [], minutes: M}}},
      ],
      brief: {years: 4, now: ctx.salary, ask: {aav: r1(21.8), years: 4},
        byYears: [
          {years: 1, low: r1(22.8), high: r1(25.2), state: "open"}, {years: 2, low: r1(20.8), high: r1(24.6), state: "open"},
          {years: 3, low: r1(19), high: r1(23.6), state: "open"}, {years: 4, low: r1(17), high: r1(23.2), state: "preferred"},
          {years: 5, low: null, high: null, state: "no"}],
        suitors: [{team: "CHI", interest: 3}, {team: "PHX", interest: 2}, {team: "DEN", interest: 1}],
        comparables: (ctx.comps.length >= 3 ? ctx.comps.map((c) => ({...c})) : [
          {name: "D. Whitfield", headshot: "", aav: r1(21), years: 4}, {name: "R. Okafor", headshot: "", aav: r1(19.5), years: 3}, {name: "T. Lindqvist", headshot: "", aav: r1(23.4), years: 2}])},
    };
    t.interested = t.brief.suitors.map((x) => x.team);
    const cal = (...items) => items.map(([label, at, tone]) => ({label, at, tone}));
    const DEAD = ["Oct 31 deadline", 56, "due"], FA = ["Jun 30 free agent", 97, "info"];
    const day = (label) => ({kind: "day", label});
    const offerOf = (aav, years, promises = [], minutes = null) => ({aav: r1(aav), years, promises, ...(promises.includes("Minutes") ? {minutes: minutes ?? M} : {})});
    const you = (text, aav, years, promises = [], minutes = null) => ({kind: "you", text, offer: offerOf(aav, years, promises, minutes)});
    const agent = (text, offer) => ({kind: "agent", text, ...(offer ? {offer: offerOf(...offer)} : {})});
    const asked = {money: 0.6, role: 0.92, security: 0.8};
    const askLine = agent("He wants real minutes, and he wants four years. Money is third.");
    const finish = () => {
      const deal = t.counter || t.lastOffer || t.ask || {aav: r1(20), years: 4};
      t.capRows = seasons.map((row, i) => ({season: short(row.season), payroll: row.payroll, taxRoom: row.taxRoom, salary: i < 2 ? (i === 0 ? ctx.salary : ctx.salary * 1.07) : (t.status === "signed" && t.outcome ? deal.aav : null)}));
      return t;
    };
    switch (name) {
      case "before":
        t.status = "before"; t.headline = null;
        t.assistant = "I would start by asking him what he wants.";
        t.thread = [];
        t.calendar = cal(["Oct 20", 3, "today"], DEAD, FA);
        break;
      case "asked":
        t.priorities = prio(asked); t.range = {low: r1(17.5), high: r1(22.5)}; t.ask = {aav: r1(21.8), years: 4}; t.mood = 0; t.relationship = "Good";
        t.thread = [day("Oct 20"), {kind: "you", text: "What does he want?"}, {...askLine, moodChange: {dir: "up", mood: 0}}];
        t.calendar = cal(["Oct 20", 3, "today"], DEAD, FA);
        t.assistant = "A fourth year costs less than more money.";
        break;
      case "waiting":
        t.priorities = prio(asked); t.range = {low: r1(17.8), high: r1(22.2)}; t.ask = {aav: r1(21.8), years: 4}; t.lastOffer = offerOf(18, 3); t.mood = 1; t.leverage = 0.46; t.relationship = "Good";
        t.status = "waiting"; t.waiting = {until: "Oct 22"}; t.headline = {text: "Waiting for his answer", tone: "warn"};
        t.thread = [day("Oct 20"), {kind: "you", text: "What does he want?"}, askLine, you("Our offer.", 18, 3), agent("Three years doesn't work. We'll come back to you.")];
        t.calendar = cal(["Oct 20", 3, "today"], ["Oct 22 answer", 27, "due"], DEAD, FA);
        t.assistant = "Nothing to do until he answers.";
        break;
      case "counter":
        t.priorities = prio(asked); t.range = {low: r1(18.8), high: r1(22)}; t.ask = {aav: r1(21.8), years: 4}; t.lastOffer = offerOf(18, 3);
        t.counter = offerOf(21.5, 4, ["Minutes"], M + 2); t.mood = 2; t.leverage = 0.52; t.relationship = "Good";
        t.headline = {text: "His counter is on the table", tone: "accent"};
        t.thread = [day("Oct 20"), you("Our offer.", 18, 3), agent("Three years doesn't work. We'll come back to you."), day("Oct 22"), {kind: "wire", text: "A comparable forward signed for $21.0M × 4", team: "CHI"},
          {kind: "agent", text: `${contract(t.counter.aav, 4)}, and ${M + 2} minutes a game.`, moodChange: {dir: "down", mood: 2}}];
        t.calendar = cal(["Oct 22", 20, "today"], DEAD, FA);
        t.assistant = "His number is within reach if he gets the minutes.";
        break;
      case "rival":
        t.priorities = prio(asked); t.range = {low: r1(19.4), high: r1(21.8)}; t.ask = {aav: r1(21.8), years: 4}; t.lastOffer = offerOf(19.5, 4, ["Minutes"], M);
        t.counter = offerOf(20.4, 4); t.mood = 1; t.leverage = 0.68; t.interested = [...t.interested, "MIA"]; t.relationship = "Good";
        t.headline = {text: "His counter is on the table", tone: "accent"};
        t.calendar = cal(["Oct 22", 20, "today"], DEAD, FA);
        t.thread = [day("Oct 22"), {kind: "agent", text: `${contract(r1(21.5), 4)}, and ${M + 2} minutes a game.`}, you("Our offer.", 19.5, 4, ["Minutes"], M), {...agent("Closer. The promise helps.", [20.4, 4]), moodChange: {dir: "up", mood: 1}}, {kind: "wire", text: "Miami has asked about him", team: "MIA"}];
        t.assistant = "Miami is circling. Closer now than later.";
        break;
      case "warning":
        t.priorities = prio(asked); t.range = {low: r1(19.4), high: r1(21.8)}; t.ask = {aav: r1(21.8), years: 4}; t.lastOffer = offerOf(14.2, 2);
        t.mood = 3; t.leverage = 0.6; t.relationship = "Strained"; t.headline = {text: "Final warning", tone: "bad"};
        t.thread = [day("Oct 22"), you("Our offer.", 14.2, 2), {...agent("That's not serious. One more like that and he waits for July."), moodChange: {dir: "down", mood: 3}}];
        t.calendar = cal(["Oct 22", 20, "today"], DEAD, FA);
        t.assistant = "Another low offer will end the talks.";
        break;
      case "signed-happy":
      case "signed-grudging": {
        const happy = name === "signed-happy";
        t.priorities = prio(asked); t.status = "signed"; t.ask = {aav: r1(21.8), years: 4}; t.range = {low: r1(19.4), high: r1(21.8)};
        t.lastOffer = happy ? offerOf(20, 4, ["Minutes"], M) : offerOf(20.4, 4);
        t.mood = happy ? 0 : 2; t.relationship = "Good"; t.leverage = happy ? 0.4 : 0.7; t.headline = {text: "Signed", tone: "good"};
        if (!happy) t.interested = [...t.interested, "MIA"];
        t.calendar = cal(["Oct 24 signed", 30, "today"], ["Oct 31 deadline", 70, "info"]);
        const startY = Number(String(ctx.caps[0]?.season || "2026").slice(0, 4)) + 2 || 2028;
        t.deal = {rows: [0, 1, 2, 3].map((i) => ({season: `${String(startY + i).slice(2)}-${String(startY + i + 1).slice(2)}`, salary: t.lastOffer.aav})), promises: happy ? [`${M} minutes a game`] : []};
        t.outcome = {kind: happy ? "happy" : "grudging", headline: "EXTENSION SIGNED", line: `${contract(t.lastOffer.aav, 4)}${happy ? ` · ${M} minutes promised` : ""}`,
          quote: happy ? "This is where I want to be." : "He signs. He thinks he left money on the table.", morale: happy ? {player: 0.7, locker: 0.25} : {player: -0.25, locker: 0}, fuse: !happy};
        t.thread = [day("Oct 24"), agent(happy ? "We have a deal." : "We will take it.", [t.lastOffer.aav / f, 4, t.lastOffer.promises, t.lastOffer.minutes])];
        t.assistant = happy ? "That is a good deal for both sides." : "He may remember this at the next one.";
        if (ctx.payroll) {
          const p = clone(ctx.payroll), row = p.rows.find((r) => r.id === p.changedId);
          p.seasons.forEach((s, i) => {
            const old = Number(row?.salary_by_year?.[s] || 0), now = i >= 2 ? t.lastOffer.aav : old;
            if (row) row.salary_by_year[s] = now;
            p.payrollByYear[s] = Math.max(0, p.payrollByYear[s] - old + now);
          });
          p.scaleMaximum = Math.max(1, ...p.seasons.map((s) => Math.max(p.payrollByYear[s], Number(p.capByYear[s]?.tax_line_millions || 0), Number(p.capByYear[s]?.hard_cap_millions || 0)))) * 1.06;
          t.payroll = p;
        }
        break;
      }
      case "on-hold":
        t.priorities = prio(asked); t.status = "on-hold"; t.hold = {until: "Jan 15"}; t.mood = 3; t.relationship = "Strained"; t.ask = {aav: r1(21.8), years: 4}; t.lastOffer = offerOf(17.4, 3);
        t.headline = {text: "On hold until Jan 15", tone: "warn"};
        t.thread = [day("Oct 22"), you("Our offer.", 17.4, 3), agent("We'll step back. Call us after the new year.")];
        t.calendar = cal(["Oct 22", 12, "today"], ["Jan 15 reopen", 55, "due"], FA);
        t.assistant = "He will pick this up again in January.";
        break;
      case "over":
        t.priorities = prio(asked); t.status = "over"; t.mood = 4; t.relationship = "Strained"; t.leverage = 0.8; t.ask = {aav: r1(21.8), years: 4}; t.lastOffer = offerOf(14.8, 2);
        t.headline = {text: "Talks are over", tone: "bad"};
        t.thread = [day("Oct 22"), you("Our offer.", 14.2, 2), agent("That's not serious. One more like that and he waits for July."), day("Oct 24"), you("Our offer.", 14.8, 2), {...agent("We're done."), moodChange: {dir: "down", mood: 4}}];
        t.calendar = cal(["Oct 24", 12, "today"], ["Oct 31 deadline", 45, "info"], ["Jun 30 free agent", 97, "due"]);
        t.assistant = "He will test the market in July.";
        break;
      default: break;
    }
    t.capRows = [];
    return finish();
  }

  /* ---------- derived reads ---------- */
  // The range for a contract length: the preferred length follows the live estimate, the others his table.
  function rangeFor(t, years) {
    const e = t.brief?.byYears?.find((x) => x.years === years);
    const base = t.range && t.range.low != null ? t.range : null;
    if (!e || e.state === "no" || e.low == null) return base || {low: 0, high: 0};
    if (e.state === "preferred" && base && (t.range.years == null || t.range.years === years)) return base;
    return {low: e.low, high: e.high};
  }
  // The salary scale: his ranges with room either side, reaching the most you may legally pay when that is within
  // reach of them (UI notes Dec 11: a player who "won't choose today" has no range, so the scale was his old salary
  // ±20% and the box stopped at $3.2M with $23.6M of cap room). The box itself always takes up to the legal maximum.
  // With a draft `d`, every range is shown on the draft's terms (onTerms), so the scale follows the salary path.
  function domain(talks, d) {
    const entries = (talks.brief?.byYears || []).filter((e) => e.low != null);
    const on = (v, years) => (d && v != null ? onTerms(talks, Number(v), d, years || d.years) : v);
    const nums = [on(talks.range?.low, talks.range?.years), on(talks.range?.high, talks.range?.years), ...entries.flatMap((e) => [on(e.low, e.years), on(e.high, e.years)])].filter((v) => Number.isFinite(Number(v)) && v != null).map(Number);
    const top = legalTop(talks);
    if (!nums.length) {
      const base = Number(talks.player?.salary) || 10;
      const lo = Math.max(0.5, Math.min(base, top ?? base) * 0.8), hi = top != null && top > lo ? top : base * 1.2;
      return {lo, hi, top, at: (v) => (v - lo) / (hi - lo)};
    }
    const lo = Math.max(0.5, Math.min(...nums) * 0.8), widest = Math.max(...nums);
    const hi = top != null && top > widest * 1.06 && top <= widest * LEGAL_TOP_REACH ? top : widest * 1.06;
    return {lo, hi, top, at: (v) => (v - lo) / (hi - lo)};
  }
  const LEGAL_TOP_REACH = 2.5;   // the scale runs to the legal maximum when it is at most this many times his top
  // The most any first season may pay him here, over every length and salary path (the server's maxAavByPath).
  function legalTop(t) {
    const all = Object.values(t.maxAavByPath || {}).flatMap((byYears) => Object.values(byYears || {})).map(Number).filter(Number.isFinite);
    return all.length ? Math.max(...all) : null;
  }
  // The most you can pay a first season of that length (flat), from the server; null when it does not say.
  const isFA = (t) => t.kind === "free_agent" || t.kind === "re_signing";
  const defaultPath = (t) => t.defaultPath || (isFA(t) ? "rising" : "flat");
  // His ask, his range and "What he'd sign for" are his worth: the first season of a deal on the talks' own path
  // (defaultPath: rising for free agents, flat for most extensions), no option, guaranteed. The server values an offer
  // the same way (contract_talks.offer_worth; a promise's value is hidden and only ever adds). An offer on another path,
  // with a player option or without the guarantee is worth more or less a season to him, so the window converts before
  // it compares (PASS1-1213, Noah Penda: his ask read "$15.5M × 3", a flat $15.5M × 3 sat at "Strong", and to him it
  // was worth $14.4M a season, under his number; he walked).
  const PATH_WORD = {rising: "Rising", flat: "Flat", declining: "Declining"};
  const pathOf = (t, o) => o?.path || o?.salary_path || defaultPath(t);
  const optionOf = (o) => (o?.option === "player" || (o?.promises || []).includes("Player option") ? "player" : "none");
  function factorOf(t, o, years = o?.years) {
    const f = Number(t.termsFactors?.[pathOf(t, o)]?.[optionOf(o)]?.[String(years)]);
    const guarantee = o?.guaranteed === false ? 1 + (Number(t.securityPct) || 0) / 100 : 1;
    return (f > 0 ? f : 1) / guarantee;
  }
  const worthOf = (t, o) => (o && o.aav != null ? Number(o.aav) * factorOf(t, o) : null);
  // A worth as the first-season salary on the draft's terms for `years` seasons.
  const onTerms = (t, worth, d, years = d?.years) => (worth == null ? null : Number(worth) / factorOf(t, d, years));
  const sameAsReference = (t, d, years) => Math.abs(factorOf(t, d, years) - 1) < 0.003;
  function maxFor(t, years, path) {
    const v = t.maxAavByPath?.[path || defaultPath(t)]?.[String(years)];
    return v != null && Number.isFinite(Number(v)) ? Number(v) : null;
  }
  const openYears = (t) => (t.brief?.byYears || []).filter((e) => e.state !== "no" && e.low != null);
  // What the best legal offer at this length on this path is worth to him: the most its first season may pay, with
  // the option he values most when the talks offer one (his range is in that worth: contract_talks.offer_worth).
  function bestWorth(t, years, path) {
    const p = path || defaultPath(t), m = maxFor(t, years, p);
    if (m == null) return null;
    const f = t.termsFactors?.[p] || {}, options = years >= 2 && (t.promises || []).includes("Player option") ? ["none", "player"] : ["none"];
    const factor = Math.max(...options.map((o) => Number(f[o]?.[String(years)]) || (o === "none" ? 1 : 0)));
    return m * factor;
  }
  // UI note Dec 11: a length is over what you can pay only when even that best offer is under the bottom of his range.
  // Before, any range whose top passed the first-year maximum counted, so a player who would sign at the maximum
  // (Noah Penda: $22.4M for two or three seasons) read "You can't afford his number" and the talks would not open.
  function overLimit(t, years, path) {
    const best = bestWorth(t, years, path), r = rangeFor(t, years);
    return best != null && r.low > 0 && best < r.low - 1e-9;
  }
  // Every open length out of reach on every salary path the talks let you choose (free agents choose one).
  function allOver(t) {
    const open = openYears(t), paths = isFA(t) ? ["rising", "flat", "declining"] : [defaultPath(t)];
    return t.status !== "signed" && open.length > 0 && open.every((e) => paths.every((p) => overLimit(t, e.years, p)));
  }
  const can = (t, move) => !t.moves || t.moves.includes(move);
  function effectiveHeadline(t) {
    if (isFA(t) && t.notToday && !t.standingBid && (t.status === "before" || t.status === "open")) return {text: "He won't choose today", tone: "warn", sub: t.notToday};
    if (allOver(t) && !t.standingBid && (t.status === "before" || t.status === "open")) return {text: "He wants more than you can pay", tone: "bad", sub: t.limitNote || null};
    if (t.status === "over" && t.ending === "tests_market") return {text: "He will test the market", tone: "warn", sub: "You keep his Bird rights and can bid when it opens."};
    return t.headline;
  }
  // How it lands comes from the shown range only: where the offer's worth to him sits in the range for the chosen
  // length (on the range's own terms, so a flat or declining deal needs a higher salary to land the same).
  function landing(talks, terms) {
    const {low, high} = rangeFor(talks, terms.years);
    const v = worthOf(talks, terms);
    if (!(high > 0)) return {key: "none", label: "No price today", tone: "warn"};
    if (v < low) return LANDS[0];
    if (v < low + (high - low) * 0.4) return LANDS[1];
    if (v < high * 0.985) return LANDS[2];
    return LANDS[3];
  }
  // With a draft `dr`, the marks (his ask, his counter, your last offer) sit where each is worth the same on the
  // draft's terms: on a flat draft his rising ask sits at the flat salary that matches it.
  function markAt(talks, o, dr) {
    if (!o) return null;
    return dr ? onTerms(talks, worthOf(talks, o), dr, o.years) : Number(o.aav);
  }
  function geometry(talks, dr) {
    const d = domain(talks, dr), g = {};
    const on = (v) => (dr && v != null ? onTerms(talks, v, dr, talks.range?.years || dr.years) : v);
    g.bandL = d.at(on(talks.range.low)) * 100; g.bandW = (d.at(on(talks.range.high)) - d.at(on(talks.range.low))) * 100;
    g.leverage = talks.leverage * 100; g.levFrom = Math.min(50, g.leverage); g.levW = Math.abs(g.leverage - 50); g.mood = talks.mood;
    g.prio = Object.fromEntries(talks.priorities.map((p) => [p.key, p.value]));
    const c = (o) => (o ? Math.max(0, Math.min(100, d.at(markAt(talks, o, dr)) * 100)) : null);
    g.marks = {ask: c(talks.ask), counter: c(talks.counter), last: c(talks.lastOffer)};
    return g;
  }
  function bandGeo(t, years, dr) {
    const d = domain(t, dr), r = rangeFor(t, years);
    const low = dr ? onTerms(t, r.low, dr, years) : r.low, high = dr ? onTerms(t, r.high, dr, years) : r.high;
    return {l: d.at(low) * 100, w: (d.at(high) - d.at(low)) * 100, low, high};
  }
  // The table: where you stand and where he stands, each with its exact terms. The gap is in what each is worth to
  // him a season (a flat $15.5M is not his rising $15.5M).
  function tableOf(t) {
    const you = t.standingBid || t.lastOffer || null;
    // Before he states what he wants from you, a free agent's market ask (the free-agent table's) stands as his ask.
    const him = t.counter || (t.status === "signed" ? t.lastOffer : t.ask || t.marketAsk || null);
    let gap = "";
    if (you && him) {
      const d = Math.abs(worthOf(t, him) - worthOf(t, you));
      gap = d < 0.05 && him.years === you.years ? "Agreed" : `${money(d)} apart`;
    }
    return {you, him, gap};
  }
  // "Rising: $15.5M, $16.7M, $18.0M" / "Flat: $17.0M a season": the deal's shape and its salaries, from the server.
  function termsLine(t, o) {
    const word = PATH_WORD[pathOf(t, o)] || "Flat", list = (o?.salaries || []).map(Number).filter(Number.isFinite);
    if (!list.length || Number(o.years) <= 1) return Number(o?.years) > 1 ? word : "";
    if (list.every((v) => Math.abs(v - list[0]) < 0.05)) return `${word}: ${money(list[0])} a season`;
    return `${word}: ${list.map(money).join(", ")}`;
  }
  const LANDED = {below: "Landed below his range", low: "Landed low", fair: "Landed fair", strong: "Landed strong"};

  /* ---------- markup (reads only from `talks`) ---------- */
  const moodMarker = (m) => `${(m * 20 + 10).toFixed(1)}%`;
  // The marker slides inside its word's fifth as his patience wears (coarse steps from the server), so each round shows.
  const moodSpot = (t) => (Number.isFinite(t?.moodAt) ? `${Number(t.moodAt).toFixed(1)}%` : moodMarker(t?.mood ?? 0));
  // Positions on a track whose rail is inset 8px each side (so they line up with a native slider's thumb).
  const at = (p) => `calc(8px + (100% - 16px) * ${(p / 100).toFixed(4)})`;
  const span = (w) => `calc((100% - 16px) * ${(w / 100).toFixed(4)})`;
  // No agency logos (user, 2026-12-01: the letter badges looked bad): the agency is plain text on the Relationship row's
  // pattern, and an agent's message is just a left-hand bubble.
  function marksMarkup(marks) { return (marks || []).map((m) => `<span class="ct-mark"><i aria-hidden="true"></i>${esc(m)}</span>`).join(""); }
  function offerLine(o) { return `<span class="ct-offer"><b>${esc(contract(o.aav, o.years))}</b>${marksMarkup(promiseMarks(o))}</span>`; }

  // Key dates (UI notes Dec 10: "Sep 4 answer", "Oct 1" and "Oct 20 window closes" piled up under one another). Each
  // label is centred on its dot, or starts or ends at it near the strip's edges; one that would touch the label before
  // it on a row drops to the next row. Rows come from the labels' widths, not from how close the dates are: estimated
  // from the text when the markup is built, measured once the page is drawn (fitCalendar).
  const CAL_GAP = 10, CAL_ROWS = 3, CAL_WIDTH = 480;
  const calLabelWidth = (c) => String(c.label || "").length * (c.tone === "info" ? 5.6 : 6.6) + 2;
  function calendarLayout(items, width, widthOf = calLabelWidth) {
    const ends = [];                                   // where the last label on each row ends
    return items.map((c, i) => {
      const x = Math.max(0, Math.min(100, Number(c.at) || 0)) / 100 * width, w = widthOf(c, i);
      const align = x - w / 2 < 0 ? "start" : x + w / 2 > width ? "end" : "middle";
      const left = align === "start" ? x - 6 : align === "end" ? x + 6 - w : x - w / 2;
      let row = ends.findIndex((end) => left >= end + CAL_GAP);
      if (row < 0) row = ends.length < CAL_ROWS ? ends.length : ends.indexOf(Math.min(...ends));
      ends[row] = Math.max(ends[row] ?? -Infinity, left + w);
      return {align, row, left, right: left + w};
    });
  }
  const calClasses = (p) => `${p.align === "start" ? " is-first" : p.align === "end" ? " is-last" : ""}${p.row ? ` is-row${p.row}` : ""}`;
  // Two dates (today and one more) have nothing between them to place: a small table says it plainly (UI notes Dec 11:
  // "This bar has no other markers it might as well just be a table").
  const CAL_DATE = /^([A-Z][a-z]{2} \d{1,2})\b\s*(.*)$/;
  function calendarTable(items) {
    const rows = items.map((c) => {
      const m = CAL_DATE.exec(String(c.label || "")), date = m ? m[1] : String(c.label || ""), what = (m ? m[2] : "") || (c.tone === "today" ? "Today" : "");
      return `<div class="ct-date-row is-${esc(c.tone)}" role="row"><b role="cell">${esc(date)}</b><span role="cell">${esc(what.charAt(0).toUpperCase() + what.slice(1))}</span></div>`;
    }).join("");
    return `<div class="ct-dates"><div class="ct-subrow"><h4 class="ct-sub">Key dates</h4></div><div class="ct-date-table" role="table" aria-label="Dates">${rows}</div></div>`;
  }
  // The same layout with the labels' drawn widths and the strip's own width (a page drawn hidden keeps the estimate).
  function fitCalendar(root) {
    const cal = root?.querySelector?.(".ct-cal");
    const width = cal?.clientWidth || 0;
    const dots = width ? [...cal.querySelectorAll(".ct-cal-dot")] : [];
    const widths = dots.map((d) => d.querySelector("em")?.offsetWidth || 0);
    if (!dots.length || widths.some((w) => !w)) return;
    const placed = calendarLayout(dots.map((d) => ({at: Number.parseFloat(d.style.left) || 0})), width, (c, i) => widths[i]);
    dots.forEach((d, i) => {
      d.classList.remove("is-first", "is-last", "is-row1", "is-row2");
      const extra = calClasses(placed[i]).trim();
      if (extra) d.classList.add(...extra.split(/\s+/));
    });
    const deepest = Math.max(0, ...placed.map((p) => p.row));
    cal.classList.remove("has-row1", "has-row2");
    if (deepest) cal.classList.add(`has-row${deepest}`);
  }

  // Where are we: one plain headline with its date, then the table (you, the gap, him).
  function statusMarkup(t, ui) {
    const head = effectiveHeadline(t) || (t.status === "before" ? {text: "Talks not started", tone: "accent"} : null);
    if (!head) return "";
    const tb = tableOf(t);
    const until = t.counter && tb.him === t.counter && t.counter.until ? (t.counter.untilDate && t.counter.untilDate === t.date ? "Today only" : `Good until ${t.counter.until}`) : "";
    const since = t.standingBid && tb.you === t.standingBid ? `since ${t.standingBid.since}` : "";
    // What each side's figure is (PASS1-1213): his live counter or his stated ask, your last offer or the one on the
    // table, each with its shape and salaries, how your last one landed with him, and when his counter runs out.
    const youWho = t.status === "signed" ? "You" : t.standingBid && tb.you === t.standingBid ? "Your offer on the table" : tb.you ? "Your last offer" : "Your offer";
    const himWho = t.status === "signed" ? "Signed" : tb.him === t.counter ? "His counter" : "His ask";
    const landed = tb.you === t.lastOffer && t.lastOffer?.lands && t.status !== "signed" ? LANDED[t.lastOffer.lands] || "" : "";
    // His counter can be put into the form with one press; the main button then takes it.
    const use = t.counter && tb.him === t.counter && can(t, "accept_counter") && !t.standingBid && t.status !== "waiting" && ui && !isCounterDraft(t, ui.draft)
      ? chip("data-ct-useterms", "Use his terms", "cx-use") : "";
    const market = (o) => Boolean(o) && o === t.marketAsk;
    const none = (cls) => (cls === "you" ? "None yet" : "Not asked yet");
    const side = (cls, who, o, extra = "", tone = "") => `<div class="ct-side is-${cls}"><span class="ct-who">${esc(who)}</span>${o ? `<b class="ct-fig"${market(o) ? ` title="His market ask, as the free-agent table shows it: what rival teams bid against. It moves each day; ask him what he wants from you."` : ""}>${esc(contract(o.aav, o.years))}</b><span class="ct-terms">${esc(market(o) ? "Market ask" : termsLine(t, o))}</span><span class="ct-sidemarks">${marksMarkup(promiseMarks(o))}${o.guaranteed === false ? marksMarkup(["Non-guaranteed"]) : ""}${extra ? `<span class="ct-until${tone ? ` is-${tone}` : ""}">${esc(extra)}</span>` : ""}</span>` : `<b class="ct-fig is-none">—</b><span class="ct-terms">${none(cls)}</span>`}</div>`;
    const lapsed = t.lapsed && !t.counter ? `<p class="ct-state-sub ct-lapsed">His counter of ${esc(contract(t.lapsed.aav, t.lapsed.years))} ran out on ${esc(t.lapsed.until)}.</p>` : "";
    const when = whenLine(t);
    // Who he is to you: the relationship, and his agency in plain text (user, 2026-12-01: no logos).
    const rel = t.relationship ? `<div class="ct-relrow"><span>Relationship</span><b class="ct-status is-${REL_TONE[t.relationship] || "accent"}"><i aria-hidden="true"></i>${esc(t.relationship)}</b></div>` : "";
    const agency = t.agency?.name ? `<div class="ct-relrow ct-agencyrow"><span>Agency</span><b class="ct-status" title="${esc(`${t.agency.name}: ${String(t.agency.style || "").toLowerCase()} first`)}">${esc(t.agency.name)}</b></div>` : "";
    const facts = rel || agency ? `<div class="cx-facts">${rel}${agency}</div>` : "";
    return `<div class="ct-status-block"><div class="ct-headrow"><h3 class="ct-state-head is-${esc(head.tone)}"><i aria-hidden="true"></i>${esc(head.text)}</h3>${when ? `<span class="cx-when">${esc(when)}</span>` : ""}</div>
      ${facts}${head.sub ? `<p class="ct-state-sub">${esc(head.sub)}</p>` : ""}${lapsed}
      ${tb.you || tb.him || t.status === "before" ? `<div class="ct-table">${side("you", youWho, tb.you, since || landed, landed && !since ? (t.lastOffer.lands === "below" || t.lastOffer.lands === "low" ? "warn" : "ok") : "")}<div class="ct-gap"><span>${esc(tb.gap)}</span>${use}</div>${side("him", himWho, tb.him, until)}</div>` : ""}</div>`;
  }

  function entryMarkup(e, t, logo, i, fresh) {
    const cls = `ct-e${fresh ? " is-new" : ""}`, st = `style="--i:${i}"`;
    if (e.kind === "day") return `<div class="${cls} ct-day" ${st}><span>${esc(e.label)}</span><i></i></div>`;
    if (e.kind === "wire") return `<div class="${cls} ct-wire" ${st}>${logo(e.team) ? `<img src="${esc(logo(e.team))}" alt="${esc(e.team)}">` : `<i class="ct-pause" aria-hidden="true"></i>`}<span>${esc(e.text)}</span></div>`;
    const mc = e.moodChange ? `<span class="ct-moodmark" style="color:${MOOD_TEXT[e.moodChange.mood]}"><b aria-hidden="true">${e.moodChange.dir === "down" ? "▼" : "▲"}</b>${MOODS[e.moodChange.mood]}</span>` : "";
    const body = `${e.text ? `<p>${esc(e.text)}</p>` : ""}${e.offer ? offerLine(e.offer) : ""}${mc}`;
    if (e.kind === "you") return `<div class="${cls} ct-msg is-you" ${st}><div class="ct-bubble">${body}</div>${logo(t.player.team) ? `<img class="ct-me" src="${esc(logo(t.player.team))}" alt="">` : ""}</div>`;
    return `<div class="${cls} ct-msg is-agent" ${st}><div class="ct-bubble">${body}</div></div>`;
  }
  function typingMarkup(t) { return `<div class="ct-e is-new ct-msg is-agent ct-typing" style="--i:0"><div class="ct-bubble"><span class="ct-dots" aria-label="Typing"><i></i><i></i><i></i></span></div></div>`; }

  function initialDraft(t) {
    const o = t.lastOffer || t.counter;
    let years = o?.years || t.ask?.years || t.range?.years || 3;
    const open = openYears(t);
    if (open.length && !open.some((e) => e.years === years)) years = open[0].years;
    const r = rangeFor(t, years);
    const path = o?.salary_path || defaultPath(t);
    let aav = o ? o.aav : (r.high > 0 ? Math.round((r.low + r.high) / 2 * 10) / 10 : Math.round(Math.max(1, t.ask?.aav || t.brief?.now || 1) * 10) / 10);
    const m = maxFor(t, years, path);
    if (m != null && aav > m) aav = Math.floor(m * 10) / 10;
    const mn = t.minutes || {};
    const minutes = t.lastOffer?.minutes ?? (Number.isFinite(Number(mn.now)) ? Math.max(mn.min ?? 10, Math.min(mn.max ?? 36, Math.round(mn.now / (mn.step || 2)) * (mn.step || 2))) : 28);
    return {aav, years, promises: [...(t.lastOffer?.promises || [])], minutes, path, guaranteed: true, route: ""};
  }

  // A track with the range band, dated marks above it (a label moves to another row when it is within `gap`% of
  // the one before) and, when `ends` is set, the band's low and high values under it.
  function labelsRows(marks, gap) {
    const rows = [-99, -99, -99];
    return marks.filter((m) => m.v != null).sort((a, b) => a.v - b.v).map((m) => {
      let r = rows.findIndex((last) => m.v - last >= gap);
      if (r < 0) r = 2;
      rows[r] = m.v;
      return {...m, row: r};
    });
  }
  function trackMarkup(t, prev, years, marks, o = {}) {
    const g = geometry(t, o.draft), p = prev ? geometry(prev, o.draft) : g, d = domain(t, o.draft);
    const b = bandGeo(t, years, o.draft), pb = prev ? bandGeo(prev, years, o.draft) : b;
    const labels = labelsRows(marks.map((m) => ({...m, v: m.v == null ? null : Math.max(0, Math.min(100, d.at(m.v) * 100))})), o.gap || 18);
    const was = (k) => (prev && p.marks[k] != null ? p.marks[k] : null);
    // A label under a higher label's line leans away from it, so no line runs through any text.
    const near = (a, c) => Math.abs(a.v - c.v) < (o.gap || 18);
    const maxRow = labels.length ? Math.max(...labels.map((m) => m.row)) : 0;
    const ticks = labels.map((m) => {
      const rightHigher = labels.some((x) => x !== m && x.v >= m.v && x.row > m.row && near(x, m));
      const leftHigher = labels.some((x) => x !== m && x.v < m.v && x.row > m.row && near(x, m));
      const lean = m.v < 12 ? " is-lean-right" : m.v > 88 ? " is-lean-left" : rightHigher && !leftHigher ? " is-lean-left" : leftHigher && !rightHigher ? " is-lean-right" : "";
      const from = was(m.key) ?? m.v;
      return `<span class="ct-tick is-${m.key}${lean}" style="--lt:${(maxRow - m.row) * 14}px;left:${at(from)}" data-ct-to="left:${at(m.v)}"><i></i><em>${esc(m.n)}</em></span>`;
    }).join("");
    // His range's two ends under the band; one "low to high" label in its middle when the band is too narrow for two
    // (pass 4: "$26 $30.7M" ran together). No band and no ends when he has no range today.
    const none = !(b.high > 0), narrow = b.w < 16;
    const ends = none ? "" : `<span class="ct-end" data-ct-end="low" style="left:${at(pb.l)}" data-ct-to="left:${at(b.l)}"${narrow ? " hidden" : ""}>${esc(money(b.low))}</span><span class="ct-end" data-ct-end="high" style="left:${at(pb.l + pb.w)}" data-ct-to="left:${at(b.l + b.w)}"${narrow ? " hidden" : ""}>${esc(money(b.high))}</span><span class="ct-end" data-ct-end="both" style="left:${at(b.l + b.w / 2)}"${narrow ? "" : " hidden"}>${esc(`${money(b.low)} to ${money(b.high)}`)}</span>`;
    return `<div class="ct-track" style="--rail:${(labels.length ? maxRow + 1 : 0) * 14 + 13}px"><span class="ct-rail"></span>${none ? "" : `<i class="ct-band" data-ct-to="left:${at(b.l)};width:${span(b.w)}" style="left:${at(pb.l)};width:${span(pb.w)}"></i>`}${ticks}${ends}${o.input || ""}</div>`;
  }

  // The whole conversation is in a scrolling box that opens at the latest message (user, 2026-12-07).
  // When his answer comes. Never a date already gone (UI notes Dec 10: "Answer by Sep 4" still showed on Oct 1).
  function answerLine(t) {
    const until = t.waiting?.untilDate, today = t.date;
    if (until && today && until <= today) return "His answer comes today";
    return t.waiting?.until ? `Answer by ${t.waiting.until}` : "Waiting for his answer";
  }
  function threadMarkup(t, prev, logo, view, typing) {
    if (!t.thread.length && !typing) return "";
    const firstShown = 0;
    const showing = t.thread;
    const oldLen = prev ? prev.thread.length : t.thread.length;
    let fresh = 0;
    const items = showing.map((e, k) => {
      const absolute = firstShown + k;
      const isNew = prev && absolute >= oldLen;
      return entryMarkup(e, t, logo, isNew ? fresh++ : 0, isNew);
    });
    let foot = "";
    if (t.status === "waiting" && t.waiting) foot = `<div class="ct-e ct-wait ${prev ? "is-new" : ""}"><i aria-hidden="true"></i><span>${esc(answerLine(t))}</span></div>`;
    return `<div class="ct-thread-body${t.status === "on-hold" || t.status === "over" ? " is-dim" : ""}">${items.join("")}${typing ? typingMarkup(t) : ""}</div>${foot}`;
  }

  // The app's payroll catches up with a signing a moment after the signed page shows (afterSigning), so the chart puts
  // the new years in itself: a season the deal covers takes the deal's salary (a no-op once the app has it).
  function withSignedDeal(p, t) {
    const rows = t?.deal?.rows;
    if (!p || !rows?.length) return p;
    // His new seasons in place of what he was paid there (pass 4, phase 2: a free agent signed from the market is not
    // on the roster the page read yet, so his row is added rather than the chart drawn without him).
    const full = (s) => Number.parseInt(`20${String(s).slice(0, 2)}`, 10);
    return withDeal(p, {name: t.player?.name || "", start: full(rows[0].season), years: rows.length, aav: Number(rows[0].salary),
      schedule: rows.map((r) => ({salary_millions: Number(r.salary)})), option: t.lastOffer?.option || "none"});
  }
  // The payroll with a deal in it: his salaries in the seasons it covers (replacing what he is paid there now), the
  // season totals moved by the difference, the scale refit.
  function withDeal(base, {name = "", start, years, aav, schedule = null, option = "none"}) {
    const p = clone(base);
    let row = p.rows.find((r) => String(r.id) === String(p.changedId));
    if (!row) { row = {id: p.changedId, name, salary_by_year: {}}; p.rows.push(row); }
    row.salary_by_year = {...row.salary_by_year};
    row.option_by_year = {...row.option_by_year};
    p.seasons.forEach((season) => {
      const year = Number.parseInt(season, 10);
      if (!(year >= start && year < start + years)) return;
      const old = Number(row.salary_by_year[season] || 0), now = schedule ? Number(schedule[year - start]?.salary_millions ?? aav) : aav;
      row.salary_by_year[season] = now;
      delete row.option_by_year[season];
      if (option === "player" && year === start + years - 1) row.option_by_year[season] = "player_option";
      p.payrollByYear[season] = Math.max(0, Number(p.payrollByYear[season] || 0) - old + now);
    });
    p.scaleMaximum = Math.max(1, ...p.seasons.map((x) => Math.max(Number(p.payrollByYear[x] || 0), Number(p.capByYear[x]?.tax_line_millions || 0), Number(p.capByYear[x]?.hard_cap_millions || 0)))) * 1.06;
    return p;
  }
  // The same chart for the signing page: the team's payroll from the app's data with this offer in it ("" without data).
  function payrollChart({playerId, name = "", startSeason = "", years = 1, aav = 0, schedule = null, option = "none"} = {}) {
    let base = null;
    try { base = payrollFromApp({player: {id: playerId}}); } catch { base = null; }
    const start = Number.parseInt(String(startSeason || base?.seasons?.[0] || ""), 10);
    if (!base || !Number.isFinite(start) || !(aav > 0)) return "";
    const sched = (schedule || []).length === years ? schedule : null;
    return payrollMarkup({payroll: withDeal(base, {name, start, years, aav, schedule: sched, option})});
  }

  function payrollMarkup(t) {
    const fn = globalThis.salaryHorizonChart;
    if (typeof fn !== "function" || !t.payroll) return "";
    const p = t.payroll;
    // The game's four-year team payroll chart, in the look it has on Home and the cap pages (set-roster-chart), with the
    // room under the tax line and the hard cap outlined; his seasons in this deal are outlined too.
    return `<div class="ct-payroll set-roster-chart">${fn({seasons: p.seasons, rows: p.rows, capByYear: p.capByYear, payrollByYear: p.payrollByYear, scaleMaximum: p.scaleMaximum, colorPlayerIds: p.colorIds, markIds: {[p.changedId]: "is-new"}, room: true})}</div>`;
  }

  function bannerMarkup(t) {
    const o = t.outcome, m = o.morale;
    const bar = (label, v) => `<div class="ct-morale-row"><span>${label}</span><span class="ct-div"><i class="ct-div-mid"></i><b class="${v < 0 ? "is-down" : v > 0 ? "is-up" : ""}" style="--v:${Math.abs(v)};--side:${v < 0 ? -1 : 1}"></b></span></div>`;
    const deal = t.deal || {rows: [], promises: []};
    return {
      centre: `<div class="ct-banner is-${o.kind}"><div class="ct-photo">${t.player.headshot ? `<img src="${esc(t.player.headshot)}" alt="${esc(t.player.name)}">` : ""}</div>
        <div class="ct-headline"><strong>${esc(o.headline)}</strong><span>${esc(o.line)}</span></div></div><p class="ct-quote">${esc(o.quote)}</p>`,
      deal: `<div class="ct-deal">${deal.rows.map((r) => `<div class="ct-deal-row"><span>${esc(r.season)}</span><b>${esc(money(r.salary))}</b></div>`).join("")}</div>${deal.promises.length ? `<div class="ct-kept">${deal.promises.map((x) => `<span><b aria-hidden="true">✓</b>${esc(x)}</span>`).join("")}</div>` : ""}`,
      morale: `<div class="ct-morale-col"><h4 class="ct-sub">Morale</h4><div class="ct-morale">${bar("His morale", m.player)}${bar("Locker room", m.locker)}</div>${o.fuse ? `<div class="ct-fuse"><i aria-hidden="true"></i>Shorter fuse next time</div>` : ""}</div>`,
    };
  }

  // An "i" note in place of a paragraph (UI notes Dec 10, evening: "maybe some information blurbs rather than these mini
  // paragraphs"): one line per row, a bold name where the row has one.
  function infoMark(rows, cls = "") {
    const list = rows.filter(Boolean);
    if (!list.length) return "";
    const plain = list.map(([name, what]) => (name ? `${name}: ${what}` : what)).join(" ");
    return `<span class="ss-info ct-info${cls ? ` ${cls}` : ""}"><i class="g-info" tabindex="0" aria-label="${esc(plain)}">i</i><span class="ss-info-tip" aria-hidden="true">${list.map(([name, what]) => `<span>${name ? `<b>${esc(name)}:</b> ` : ""}${esc(what)}</span>`).join("")}</span></span>`;
  }
  // Every exception a sentence names gets its own line, so no term on the screen goes unexplained (exception-help.js).
  const termsIn = (text, skip = []) => (globalThis.ExceptionHelp?.named?.(text, skip) || []).map((row) => [row.name, row.what]);
  // What the empty choice does: cap_ledger.quote takes the first legal way in its ROUTES order (UI notes Dec 10, evening:
  // "what does the computer consider the 'Best legal way'").
  const AUTO_ROUTE = ["Automatic", "The game uses the first way that is legal for these terms, in the order teams use them: Bird rights, cap room, the minimum, then the room mid-level, the full mid-level, the taxpayer mid-level and the bi-annual."];
  // The note beside the way you pay: what the way chosen (or the one Automatic picks today) allows, and the terms it uses.
  function routeHelp(ui) {
    const help = globalThis.ExceptionHelp;
    const route = ui.draft.route || (ui.quote?.ok ? ui.quote.route : "");
    const row = help?.get(route);
    return `<span data-ct-routehelp>${infoMark([ui.draft.route ? null : AUTO_ROUTE, row ? [row.name, row.what] : null, ...(row ? termsIn(row.what, [route]) : [])], "ct-route-info")}</span>`;
  }
  function routeField(ui, off) {
    const routes = ui.quote?.routes || ui.routes || [];
    const opts = routes.map((r) => `<option value="${esc(r.route)}" title="${esc(globalThis.ExceptionHelp?.title(r.route) || "")}"${r.ok ? "" : " disabled"}${ui.draft.route === r.route ? " selected" : ""}>${esc(r.ok ? r.short : `${r.short}: ${r.reason}`)}</option>`).join("");
    // The empty choice names the way it would use today ("Automatic: Cap room"), so it is never a mystery.
    const picked = !ui.draft.route && ui.quote?.ok ? routes.find((r) => r.route === ui.quote.route)?.short || globalThis.ExceptionHelp?.get(ui.quote.route)?.name : "";
    return `<span class="cx-route" data-ct-routefield><select id="ctRoute" data-ct-route aria-label="How you pay" ${off ? "disabled" : ""}><option value="">${esc(picked ? `Automatic: ${picked}` : "Automatic")}</option>${opts}</select>${routeHelp(ui)}</span>`;
  }
  // The salary by year from the quote, and what it locks in; or the quote's message when the offer is not legal.
  function schedMarkup(q) {
    if (!q) return "";
    if (q.ok === false) return `<span class="ct-land is-bad ct-qmsg"><i aria-hidden="true"></i><b>${esc(q.message || "No legal way to pay this.")}</b></span>`;
    const rows = (q.schedule || []).map((r) => `<span><em>${esc(shortSeason(r.season))}</em> <b>${esc(money(r.salary_millions))}</b></span>`).join("");
    // What the way of paying uses up is an "i" note beside the salaries, with each exception it names explained.
    const locks = q.locks ? infoMark([["What it uses up", q.locks], ...termsIn(q.locks, [q.route])], "ct-locks-info") : "";
    return rows || locks ? `<span class="ct-sched-line">${rows}${locks}</span>` : "";
  }
  const shortSeason = (s) => String(s || "").replace(/^\d{2}(\d{2})-(\d{2})$/, "$1-$2");
  // An extension's salary by year, worked out here (it is paid one way: his talks' path, flat for most). Seasons from
  // the season his new deal starts.
  function localSched(t, d, start) {
    if (!Number.isFinite(start) || pathOf(t, d) !== "flat") return null;
    return {ok: true, schedule: Array.from({length: d.years}, (_, i) => ({season: `${start + i}-${String(start + i + 1).slice(2)}`, salary_millions: d.aav}))};
  }

  // One line under the salary when the draft's terms change what a salary is worth to him: his ask on these terms.
  function askHere(t, d) {
    const ask = t.ask;
    if (!ask || sameAsReference(t, d, ask.years)) return null;
    const here = Math.ceil(onTerms(t, worthOf(t, ask), d, ask.years) * 10 - 1e-6) / 10;
    const what = [PATH_WORD[pathOf(t, d)] || "", optionOf(d) === "player" ? "with a player option" : "", d.guaranteed === false ? "non-guaranteed" : ""].filter(Boolean).join(", ");
    // His ask is for his length: say so when the draft is another one, so it is not read as his price for this length.
    const whose = Number(d.years) && Number(d.years) !== Number(ask.years) ? `his ${ask.years}-year ask` : "his ask";
    return {ask, here, what, whose};
  }
  function termsNote(t, d) {
    const a = askHere(t, d);
    return a ? `${a.what}: ${a.whose} is ${money(a.here)} a season (${money(a.ask.aav)} on a ${String(PATH_WORD[pathOf(t, a.ask)] || "").toLowerCase()} deal).` : "";
  }
  // The same, short (the verdict word's hover title carries the full sentence).
  function termsShort(t, d) {
    const a = askHere(t, d);
    return a ? `${a.what}, ${a.whose} is ${money(a.here)}` : "";
  }

  /* ---------- the negotiation, laid out (pass 4, phase 2) ----------
     Two columns and four questions in a fixed order. Left, "Where it stands": where the talks are (a status line, you
     | the gap | him), what matters to him (only what he has told you), the conversation, and three labelled meters
     (his patience, leverage, other teams). Right, "Your offer": salary, years, how it is paid, by year, promises and
     the team's four-year payroll with the deal in it; under them one bar that stays put with the verdict word (never a
     number), "Make it final", More, and the one main button. Every clickable thing is one of the game's buttons. */
  const PROMISE_SHORT = {"No-trade this season": "No-trade"};
  const chip = (attrs, label, cls = "") => `<button type="button" class="ui-command cx-chip${cls ? ` ${cls}` : ""}" ${attrs}>${esc(label)}</button>`;
  const ended = (t) => t.status === "signed" || t.status === "on-hold" || t.status === "over";
  // The one date the status line carries: when his answer comes, or the next date on his calendar.
  function whenLine(t) {
    if (t.status === "waiting") return answerLine(t);
    const next = [...(t.calendar || [])].filter((c) => c.tone !== "today").sort((a, b) => a.at - b.at)[0];
    return next ? String(next.label || "") : "";
  }
  // The draft is exactly his counter: the main button takes it, and the deal signs on exactly his terms.
  function isCounterDraft(t, d) {
    const c = t.counter;
    if (!c || !d) return false;
    const set = (o) => [...(o?.promises || [])].filter((p) => p !== "Player option").sort().join("|");
    return Math.abs(Number(c.aav) - Number(d.aav)) < 0.05 && Number(c.years) === Number(d.years) && pathOf(t, c) === pathOf(t, d)
      && optionOf(c) === optionOf(d) && set(c) === set(d) && (!(c.promises || []).includes("Minutes") || Number(c.minutes) === Number(d.minutes))
      && (c.guaranteed !== false) === (d.guaranteed !== false);
  }
  function draftFromCounter(t, d) {
    const c = t.counter;
    return {...d, aav: Number(c.aav), years: Number(c.years), path: pathOf(t, c), guaranteed: c.guaranteed !== false,
      promises: [...(c.promises || []), ...(optionOf(c) === "player" && !(c.promises || []).includes("Player option") ? ["Player option"] : [])],
      minutes: c.minutes ?? d.minutes};
  }

  // What matters to him: a bar for each priority he has told you about, strongest first; the rest is one line.
  function prioritiesMarkup(t, prev) {
    const was = prev ? Object.fromEntries((prev.priorities || []).map((p) => [p.key, p.value])) : null;
    const known = (t.priorities || []).filter((p) => p.value != null).sort((a, b) => b.value - a.value);
    const hidden = (t.priorities || []).length - known.length;
    const bars = known.map((pr) => {
      const from = was ? (was[pr.key] ?? 0) : pr.value;
      return `<div class="cx-prio" data-ct-prio="${esc(pr.key)}"><span>${esc(pr.label)}</span><span class="ct-prio-bar"><i data-ct-to="width:${pct(pr.value)}" style="width:${pct(from)}"></i></span></div>`;
    }).join("");
    const opening = t.status === "before" && can(t, "open") && !allOver(t);
    const buttons = opening ? `${chip('data-ct-open="ask"', "Ask what he wants")}${chip('data-ct-open="wait"', "Wait for his call")}` : "";
    const count = hidden ? `<span class="cx-count">${hidden} not learned</span>` : "";
    const line = buttons ? `<div class="cx-unknown">${count}${buttons}</div>` : "";
    return `<div class="cx-block cx-matters"><div class="cx-headrow"><h4 class="cx-head">What matters to him</h4>${buttons ? "" : count}</div>${bars ? `<div class="cx-prios">${bars}</div>` : ""}${line}</div>`;
  }

  // His patience: five steps from Patient to Done, the one he is on lit. Leverage: a bar between You and Him with a
  // dot. Other teams: one line. Each has its label; patience is steps and leverage a bar, so they never look alike.
  function patienceMeter(t) {
    const m = Math.max(0, Math.min(4, Number(t.mood) || 0));
    const steps = MOODS.map((word, i) => `<i class="${i === m ? "is-now" : i < m ? "is-past" : ""}" style="--tint:${MOOD_COLORS[i]}"></i>`).join("");
    return `<div class="cx-meter cx-patience"><span class="cx-mlabel">His patience</span><b class="cx-mword" style="color:${MOOD_TEXT[m]}">${esc(MOODS[m])}</b><span class="cx-steps" role="img" aria-label="His patience: ${esc(MOODS[m])}, step ${m + 1} of 5">${steps}</span></div>`;
  }
  function leverageSay(lev) { return lev < 0.4 ? "Yours" : lev > 0.6 ? "His" : "Even"; }
  function leverageMeter(t, prev) {
    const g = geometry(t), p = prev ? geometry(prev) : g;
    const side = t.leverage < 0.4 ? "you" : t.leverage > 0.6 ? "him" : "even";
    const about = "Who needs this deal more. With the upper hand you can sign him for less; when he has it he asks for more. The dot is where it stands: toward You, the fill is blue; toward Him, orange.";
    const notes = (t.leverageNotes || []).map(([text, dir]) => [dir > 0 ? "For him" : "For you", text]);
    const say = leverageSay(t.leverage);
    return `<div class="cx-meter cx-lev"><span class="cx-mlabel">Leverage${infoMark([["Leverage", about], ...notes], "ct-tug-info")}</span><b class="cx-mword">${esc(say)}</b>
      <span class="cx-lev-bar is-${side}" role="img" aria-label="Leverage: ${esc(say === "Even" ? "even" : say === "Yours" ? "you have the upper hand" : "he has the upper hand")}"><em>You</em><span class="cx-lev-track"><i class="cx-lev-mid"></i><i class="cx-lev-fill" data-ct-to="left:${g.levFrom.toFixed(2)}%;width:${g.levW.toFixed(2)}%" style="left:${p.levFrom.toFixed(2)}%;width:${p.levW.toFixed(2)}%"></i><b class="cx-lev-dot" data-ct-to="left:${g.leverage.toFixed(2)}%" style="left:${p.leverage.toFixed(2)}%"></b></span><em>Him</em></span></div>`;
  }
  function othersMeter(t, logo) {
    const img = (team) => (logo(team) ? `<img src="${esc(logo(team))}" alt="">` : "");
    const top = (all, words) => {
      if (!all.length) return {value: `<span class="cx-mnone">None yet</span>`, title: ""};
      const list = [...all].sort((a, b) => (Number(b.interest) || 0) - (Number(a.interest) || 0));   // the strongest first
      const [first] = list;
      return {value: `${img(first.team)}<b>${esc(first.team)}</b><span>${esc(words[first.interest] || "")}</span>${list.length > 1 ? `<span>+${list.length - 1}</span>` : ""}`,
        title: list.map((r) => `${r.team}: ${words[r.interest] || ""}`).join(", ")};
    };
    let shown;
    if (t.kind === "free_agent") shown = top(t.rivals || [], OFFER_STRENGTH);
    else if (t.kind === "re_signing") {
      const opens = (t.calendar || []).find((c) => /market opens/i.test(String(c.label || "")));
      const date = opens ? (CAL_DATE.exec(String(opens.label)) || [])[1] : "";
      shown = {value: `<span>${esc(date ? `Bid from ${date}` : "After your window")}</span>`, title: ""};
    } else shown = top(t.brief?.suitors || [], INTEREST);
    return `<div class="cx-meter cx-others"${shown.title ? ` title="${esc(shown.title)}"` : ""}><span class="cx-mlabel">${t.kind === "free_agent" ? "Other offers" : "Other teams"}</span><span class="cx-mval">${shown.value}</span></div>`;
  }
  function metersMarkup(t, prev, logo) {
    return `<div class="cx-meters">${patienceMeter(t)}${leverageMeter(t, prev)}${othersMeter(t, logo)}</div>`;
  }

  // Left column. A signed deal: the banner, his words and the two morale bars.
  function standMarkup(t, prev, ui, logo, typing, signed) {
    const kind = isFA(t) && t.market?.day ? `<span class="ct-kind" data-ct-kind="${esc(t.kind)}">Day ${esc(t.market.day)} of ${esc(t.market.dayCount)}</span>` : "";
    const head = `<div class="cx-title"><h4 class="ct-h">Where it stands</h4>${kind}</div>`;
    if (signed) return `<section class="ct-col cx-stand is-signed" aria-label="Where it stands">${head}<div class="cx-stand-body"><div class="ct-signed">${signed.centre}</div>${signed.morale}</div></section>`;
    const quiet = !t.thread.length;
    const dates = quiet && (t.calendar || []).length > 1 ? calendarTable([...(t.calendar || [])].sort((a, b) => a.at - b.at)) : "";
    return `<section class="ct-col cx-stand" aria-label="Where it stands">${head}<div class="cx-stand-body" data-ct-scroll>
        ${statusMarkup(t, ui)}
        ${prioritiesMarkup(t, prev)}
        <div class="ct-thread${quiet ? " is-quiet" : ""}" data-ct-thread>${quiet && !typing ? `<div class="ct-thread-body"></div>${dates}` : threadMarkup(t, prev, logo, ui.view, typing)}</div>
      </div>${metersMarkup(t, prev, logo)}</section>`;
  }

  // The verdict word: where the offer lands against his shown range, or why it cannot be sent. Never a number.
  function verdictOf(t, ui) {
    const d = ui.draft, cap = maxFor(t, d.years, d.path);
    // A length he won't decide on today (early in the market): his range for it is not known yet, so it is not judged
    // against it; the offer can still go in and he answers later.
    const later = t.brief?.byYears?.find((x) => x.years === d.years)?.state === "not_today";
    if (isFA(t) && ui.quote && ui.quote.ok === false) return {label: "Can't pay this", tone: "bad"};
    if (cap != null && ((!later && overLimit(t, d.years, d.path)) || d.aav > cap + 1e-9)) return {label: "Over what you can pay", tone: "bad"};
    if (isCounterDraft(t, d) && can(t, "accept_counter")) return {label: "His terms", tone: "good"};
    if (later) return {label: "Not today", tone: "warn"};
    return landing(t, d);
  }
  function verdictMarkup(t, ui) {
    const v = verdictOf(t, ui);
    return `<span class="ct-land cx-verdict is-${esc(v.tone)}" data-ct-lands role="status" title="${esc(termsNote(t, ui.draft))}"><i aria-hidden="true"></i><b>${esc(v.label)}</b></span>`;
  }
  // The main button: send the offer (final when ticked), or take his counter when the form is exactly his terms.
  function mainMove(t, ui) {
    const waiting = t.status === "waiting", standing = Boolean(t.standingBid);
    if (waiting || standing) return {act: "send", label: ui.stance === "final" ? "Send final offer" : "Send offer", off: true};
    if (t.counter && can(t, "accept_counter") && isCounterDraft(t, ui.draft) && ui.stance !== "final") return {act: "accept", label: "Take his counter", off: false};
    const d = ui.draft, cap = maxFor(t, d.years, d.path);
    const off = allOver(t) || (isFA(t) && ui.quote?.ok === false) || (cap != null && d.aav > cap + 1e-9) || !can(t, ui.stance === "final" ? "final_offer" : "offer");
    // With his counter standing, sending is a new offer judged afresh, not his counter (PASS1-1213 C2).
    const fresh = t.counter && can(t, "accept_counter");
    return {act: "send", label: ui.stance === "final" ? "Send final offer" : fresh ? "Send new offer" : "Send offer", off};
  }
  const mainHint = (m) => (m.act === "accept" ? "Signs now on exactly his terms" : m.label === "Send new offer" ? "Judged afresh, not his counter" : "");
  // More: the quieter moves of the moment, in a small menu.
  function moreItems(t, ui) {
    const items = [];
    const waiting = t.status === "waiting", standing = Boolean(t.standingBid);
    if (t.status === "before" && can(t, "open") && !allOver(t)) {
      items.push(['data-ct-open="ask"', "Ask what he wants"], ['data-ct-open="wait"', "Wait for his call"]);
    }
    // His counter by its exact shape ("flat"), so it is not mistaken for his rising ask (PASS1-1213).
    if (t.counter && can(t, "accept_counter") && !waiting && !standing && !isCounterDraft(t, ui.draft)) {
      const shape = Number(t.counter.years) > 1 ? ` ${String(PATH_WORD[pathOf(t, t.counter)] || "").toLowerCase()}` : "";
      items.push(['data-ct-act="accept" title="Signs now on exactly his terms"', `Take his ${contract(t.counter.aav, t.counter.years)}${shape}`]);
    }
    if (!waiting && !standing && can(t, "leave_on_table")) items.push(['data-ct-act="leave"', "Leave it on the table"]);
    if (standing && can(t, "withdraw")) items.push(['data-ct-act="withdraw"', "Withdraw your offer"]);
    if (can(t, "step_away")) items.push(['data-ct-act="away"', "Step away"]);
    return items;
  }
  function barMarkup(t, ui) {
    const move = mainMove(t, ui), items = moreItems(t, ui);
    const off = t.status === "waiting" || Boolean(t.standingBid);
    const finalBox = can(t, "final_offer") && !off ? `<label class="cx-check cx-final"><input type="checkbox" data-ct-final${ui.stance === "final" ? " checked" : ""}><span>Make it final</span></label>` : "";
    const more = items.length ? `<div class="cx-more"><button type="button" class="ui-command cx-chip cx-morebtn" data-ct-more aria-haspopup="menu" aria-expanded="false">More<svg class="cx-chev" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="cx-menu" role="menu" hidden>${items.map(([attrs, label]) => `<button type="button" role="menuitem" class="cx-item" ${attrs}>${esc(label)}</button>`).join("")}</div></div>` : "";
    const verdict = off ? `<span class="ct-land cx-verdict is-warn" data-ct-lands role="status"><i aria-hidden="true"></i><b>${esc(t.standingBid ? "On the table" : "Waiting")}</b></span>` : verdictMarkup(t, ui);
    const hint = mainHint(move);
    return `<div class="cx-bar" data-ct-bar>${verdict}<span class="cx-gap"></span>${finalBox}${more}<button type="button" class="ct-main cx-main" data-ct-act="${move.act}" data-ct-main${move.off ? " disabled" : ""}${hint ? ` title="${esc(hint)}"` : ""}>${esc(move.label)}</button></div>`;
  }

  // The salary row's track: his range for this length, his ask, his counter, your last offer, what he is paid now, and
  // your offer (the slider's own thumb).
  function salaryRow(t, prev, ui, d, off) {
    const dom = domain(t, d);
    const input = `<input type="range" tabindex="-1" min="${dom.lo.toFixed(2)}" max="${dom.hi.toFixed(2)}" step="0.1" value="${d.aav.toFixed(1)}" data-ct-range aria-label="Salary per season, in millions" ${off ? "disabled" : ""}>`;
    const now = Number(t.brief?.now ?? t.player?.salary);
    const marks = [{key: "now", n: "Now", v: Number.isFinite(now) && now > 0 ? now : null}, {key: "ask", n: "His ask", v: markAt(t, t.ask, d)}, {key: "counter", n: "Counter", v: markAt(t, t.counter, d)}, {key: "last", n: "Your last", v: markAt(t, t.lastOffer, d)}];
    const track = trackMarkup(t, prev, d.years, marks, {input, gap: 19, draft: d});
    return `<div class="cx-row cx-salary"><label class="cx-label" for="ctAav">Salary</label><div class="cx-field">
        <div class="cx-salary-line"><span class="ct-box"><b>$</b><input id="ctAav" type="number" step="0.1" min="${dom.lo.toFixed(1)}" max="${Math.max(dom.hi, dom.top ?? 0).toFixed(1)}" value="${d.aav.toFixed(1)}" data-ct-aav ${off ? "disabled" : ""}><b>M</b></span>
        <span class="ct-total" data-ct-total>${esc(totalWords(d))}</span></div>${track}</div></div>`;
  }
  const totalWords = (d) => `${money(d.aav * d.years)} over ${d.years} ${d.years === 1 ? "season" : "seasons"}`;
  function yearsRow(t, d, off) {
    const pref = Number(t.brief?.years || t.ask?.years) || null;
    const buttons = [1, 2, 3, 4, 5].map((y) => {
      const e = t.brief?.byYears?.find((x) => x.years === y), no = e?.state === "no";
      const later = !no && e?.state === "not_today";   // he won't decide on this length today: dim, still open
      const over = !no && !later && overLimit(t, y, d.path);
      const on = d.years === y;
      return `<button type="button" role="radio" class="${over ? "is-over" : ""}${later ? "is-later" : ""}${pref === y ? " is-pref" : ""}" data-ct-year="${y}" aria-checked="${on}" tabindex="${on ? 0 : -1}" ${off || no ? "disabled" : ""}${no ? ` title="${esc(e?.reason || "Not interested")}"` : over ? ' title="Over what you can pay"' : later ? ` title="${esc(`Not today: ${e?.reason || "he won't decide on this length today"}`)}"` : pref === y ? ' title="His preferred length"' : ""}>${y}</button>`;
    }).join("");
    // Fully guaranteed sits beside the lengths it guarantees (pass 4, phase 3: one line each for Years and Paid as, so
    // the payroll chart fits above the bar at 1280 x 720).
    return `<div class="cx-row"><span class="cx-label" id="ctYears">Years</span><div class="cx-field cx-years"><div class="ct-long cx-seg" data-ct-years style="--n:5;--k:${d.years - 1}" role="radiogroup" aria-labelledby="ctYears"><i class="ct-thumb"></i>${buttons}</div>
        <label class="cx-check"><input type="checkbox" data-ct-guarcheck${d.guaranteed === false ? "" : " checked"} ${off ? "disabled" : ""}><span>Fully guaranteed</span></label></div></div>`;
  }
  function paidRow(t, ui, d, off) {
    const path = pathOf(t, d);
    const opts = [["rising", "Rising"], ["flat", "Flat"], ["declining", "Declining"]].map(([v, label]) => `<option value="${v}"${v === path ? " selected" : ""}>${label}</option>`).join("");
    return `<div class="cx-row"><span class="cx-label">Paid as</span><div class="cx-field cx-paid"><select data-ct-pathsel aria-label="Salary path" ${off ? "disabled" : ""}>${opts}</select>${routeField(ui, off)}</div></div>`;
  }
  function promisesRow(t, d, off) {
    const mn = t.minutes || {now: 28, min: 10, max: 36, step: 2}, minutesOn = d.promises.includes("Minutes");
    const boxes = t.promises.map((pr) => `<label class="cx-check"><input type="checkbox" data-ct-promise="${esc(pr)}"${d.promises.includes(pr) ? " checked" : ""} ${off ? "disabled" : ""}><span>${esc(PROMISE_SHORT[pr] || pr)}</span></label>`).join("");
    const coach = Number.isFinite(Number(mn.coach)) && mn.coach > 0 ? ` title="The coach projects ${esc(Math.round(mn.coach))} minutes"` : "";
    const mins = (t.promises || []).includes("Minutes") ? `<span class="cx-mins"${minutesOn ? "" : " hidden"}${coach}><input type="number" min="${mn.min}" max="${mn.max}" step="${mn.step}" value="${d.minutes}" data-ct-mins aria-label="Minutes a game promised" ${off ? "disabled" : ""}><span>min</span></span>` : "";
    return `<div class="cx-row"><span class="cx-label">Promises</span><div class="cx-field cx-promises">${boxes}${mins}</div></div>`;
  }
  function payrollRow(t, ui) {
    const fa = isFA(t) && ui.panels;
    // The two views sit in a column beside the chart (a row under it pushed the chart below the fold at 1280 x 720).
    const links = fa ? `<div class="cx-links">${chip('data-ct-tab="cap"', "Cap sheet")}${chip('data-ct-tab="other" title="Other ways to add him"', Number(ui.otherCount) > 0 ? `Other ways · ${Number(ui.otherCount)}` : "Other ways")}</div>` : "";
    return `<div class="cx-row cx-payrow"><span class="cx-label">Payroll</span><div class="cx-field${links ? " has-links" : ""}"><div class="cx-payroll" data-ct-live-payroll></div>${links}</div></div>`;
  }

  // Right column: the offer form and its bar; the deal once signed; what is left when the talks are on hold or over.
  function offerMarkup(t, prev, ui, logo) {
    const title = (words) => `<div class="cx-title"><h4 class="ct-h">${words}</h4></div>`;
    if (t.status === "signed") {
      const b = bannerMarkup(t);
      return `<section class="ct-col cx-offer is-signed" aria-label="The deal">${title("The deal")}<div class="cx-offer-body">${b.deal}<div class="cx-row cx-payrow"><span class="cx-label">Payroll</span><div class="cx-field">${payrollMarkup(t)}</div></div></div></section>`;
    }
    let body = "", bar = "";
    if (t.status === "over" && t.ending === "signed_elsewhere" && t.signedWith) {
      const sw = t.signedWith;
      body = `<div class="ct-gone">${logo(sw.abbrev) ? `<img src="${esc(logo(sw.abbrev))}" alt="">` : ""}<strong>${esc(sw.name || sw.abbrev || "Another team")}</strong></div>`;
    } else if (t.status === "over") {
      body = t.comeBack?.length ? `<h4 class="cx-head">What would bring him back</h4><div class="ct-back">${t.comeBack.map((c, i) => `<div class="ct-back-row${c.met ? " is-met" : ""}" data-ct-back-row="${i}"><span class="ct-back-text"><strong>${esc(c.label)}</strong><span>${esc(c.now)}</span></span>${c.action ? chip(`data-ct-back="${i}"`, c.action.label) : ""}</div>`).join("")}</div>` : "";
    } else if (t.status === "on-hold") {
      const ready = can(t, "reopen");
      bar = `<div class="cx-bar" data-ct-bar><span class="cx-gap"></span>${ui.real ? `<button type="button" class="ct-main cx-main" data-ct-act="reopen" data-ct-main${ready ? "" : " disabled"}>${ready ? "Reopen talks" : `Reopen on ${esc(t.hold.until)}`}</button>`
        : `<button type="button" class="ct-main cx-main" data-ct-act="nextDay" data-ct-main>Reopen on ${esc(t.hold.until)}</button>`}</div>`;
    } else {
      const d = ui.draft, off = t.status === "waiting" || Boolean(t.standingBid);
      const start = startSeason(t, ui);
      const sched = isFA(t) ? schedMarkup(ui.quote) : schedMarkup(localSched(t, d, start));
      body = `<div class="cx-form${off ? " is-waiting" : ""}" data-ct-form>
        ${salaryRow(t, prev, ui, d, off)}
        ${yearsRow(t, d, off)}
        ${isFA(t) ? paidRow(t, ui, d, off) : ""}
        <div class="cx-row" data-ct-schedrow${sched ? "" : " hidden"}><span class="cx-label">By year</span><div class="cx-field ct-sched" data-ct-sched>${sched}</div></div>
        ${(t.promises || []).length ? promisesRow(t, d, off) : ""}
        ${payrollRow(t, ui)}</div>`;
      bar = barMarkup(t, ui);
    }
    const wide = isFA(t) && ui.panels && !ended(t) ? `<div class="ct-wide cx-wide" data-ct-wide hidden></div>` : "";
    // A refused or failed move says why just above the bar, where it is always in view (not at the foot of the form).
    const blocked = `<p class="ct-blocked cx-blocked" data-ct-blocked role="alert" hidden></p>`;
    return `<section class="ct-col cx-offer${body ? "" : " is-empty"}" aria-label="Your offer">${title(t.status === "over" ? "Your move" : "Your offer")}<div class="cx-offer-body" data-ct-scroll>${body}</div>${wide}${blocked}${bar}</section>`;
  }
  // The season his new deal starts: an extension's from his room, a free agent's the season being signed for.
  function startSeason(t, ui) {
    const raw = ui.startSeason || t.startSeason || "";
    const n = Number.parseInt(String(raw), 10);
    return Number.isFinite(n) ? n : NaN;
  }

  function shell(t, prev, ui, logo, typing) {
    const signed = t.status === "signed" ? bannerMarkup(t) : null;
    // The banner's entrance plays when the deal is struck here, not each time the page is drawn again afterwards.
    if (signed && prev && prev.status !== "signed") signed.centre = signed.centre.replace('class="ct-banner ', 'class="ct-banner is-arriving ');
    const isWide = Boolean(ui.real && ui.panels && ui.tab !== "offer" && !ended(t));
    return `<div class="ct ct2${isWide ? " is-wide" : ""}" data-ct-status="${esc(t.status)}" data-ct-stage="${esc(t.stage || "")}"${ui.real && !isFA(t) ? " data-ct-nosim" : ""}>
      ${standMarkup(t, prev, ui, logo, typing, signed)}
      ${offerMarkup(t, prev, ui, logo)}</div>`;
  }

  // The thread opens on its newest messages (UI notes Dec 10: the first one was cut in half with nothing to say there
  // was more above). The messages scroll on their own, under a fade while some sit above, and the answer date stays
  // pinned beneath them. Pass 4, phase 3: it opens on the latest exchange, your last offer and what came after it,
  // with your offer clear of the fade (scrolled to the bottom, your offer sat under the fade or out of view, its team
  // logo a clipped stray at the column's edge).
  const THREAD_FADE = 32;
  function scrollThread(root) {
    const body = root?.querySelector?.("[data-ct-thread] .ct-thread-body");
    if (!body) { const box = root?.querySelector?.("[data-ct-thread]"); if (box) box.scrollTop = box.scrollHeight; return; }
    const mark = () => body.classList.toggle("is-cut", body.scrollTop > 2);
    const bottom = Math.max(0, body.scrollHeight - body.clientHeight);
    const mine = [...body.querySelectorAll(":scope > .ct-msg.is-you")].pop();
    const at = mine && body.getBoundingClientRect ? mine.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop : null;
    body.scrollTop = at == null ? bottom : Math.min(bottom, Math.max(0, at - THREAD_FADE));
    mark();
    body.onscroll = mark;
  }

  /* ---------- one move at a time, one celebration per deal (pass 4) ---------- */
  // A move on its way, by player: a page drawn again while it travels (Home's refresh rebuilds the open page) shows it
  // as sent and takes no second one, and the answer goes to whichever page of his is showing when it comes.
  const flights = new Map();
  const flightKey = (id) => `${(typeof state !== "undefined" ? state?.currentSave : "") || ""}:${id}`;
  // One "deal" sound for each signing, however many times the signed page is drawn (before: two, 1.6 s apart).
  const celebrated = new Set();
  function celebrate(t) {
    const key = `${(typeof state !== "undefined" ? state?.currentSave : "") || ""}:${t?.player?.id || ""}:${JSON.stringify(t?.deal?.rows || t?.outcome?.line || t?.lastOffer || "")}`;
    if (celebrated.has(key)) return;
    celebrated.add(key);
    try { globalThis.GameSound?.play?.("deal"); } catch { /* quiet */ }
  }
  // What a move looks like the moment it is pressed, before the server answers.
  const SENT = {
    send: {label: "Offer sent"},
    final: {label: "Final offer sent"},
    accept: {label: "Acceptance sent"},
    leave: {label: "Offer left open"},
    away: {label: "Stepping away"},
    withdraw: {label: "Withdrawing"},
    reopen: {label: "Reopening"},
  };

  /* ---------- mount ---------- */
  // The mouse wheel over the talks (and the signing page, which shares this layout) scrolls the column under the
  // pointer and nothing else: the player page's strip never slides sideways under it, and no click is needed first.
  // The columns are overflow: hidden (so the strip's "click to scroll" cover never shows) and move here instead.
  const SCROLLERS = "[data-ct-scroll], .ct-thread-body, .cx-wide, .cx-menu, [data-signing-view]";
  function columnWheel(ev, root) {
    if (ev.ctrlKey) return false;   // pinch zoom
    ev.stopPropagation();
    ev.preventDefault();
    if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return true;
    const dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaMode === 2 ? ev.deltaY * 400 : ev.deltaY;
    for (let n = ev.target; n && n !== root; n = n.parentElement) {
      if (!n.matches?.(SCROLLERS) || n.scrollHeight <= n.clientHeight + 1) continue;
      const before = n.scrollTop;
      n.scrollTop = before + dy;
      if (n.scrollTop !== before) break;
    }
    return true;
  }
  // A column with more above or below shows a soft edge there.
  function markColumns(root) {
    root.querySelectorAll("[data-ct-scroll], .cx-wide").forEach((n) => {
      const mark = () => { n.classList.toggle("has-above", n.scrollTop > 2); n.classList.toggle("has-below", n.scrollTop + n.clientHeight < n.scrollHeight - 2); };
      mark();
      n.onscroll = mark;
    });
  }
  // The signing page is drawn and wired by the free-agency code; its wheel, its soft edges and where the keyboard goes
  // when Cap sheet or Back is pressed are handled here, once, for every copy of it.
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("wheel", (ev) => { const root = ev.target?.closest?.(".cx-sign"); if (root) { columnWheel(ev, root); markColumns(root); } }, {passive: false, capture: true});
    document.addEventListener("pointerover", (ev) => { const root = ev.target?.closest?.(".cx-sign"); if (root && !root.dataset.cxMarked) { root.dataset.cxMarked = "1"; markColumns(root); } }, true);
    document.addEventListener("focusin", (ev) => { const root = ev.target?.closest?.(".cx-sign"); if (root) requestAnimationFrame(() => markColumns(root)); }, true);
    document.addEventListener("click", (ev) => {
      const tab = ev.target?.closest?.(".cx-sign [data-signing-tab]");
      if (!tab) return;
      const root = tab.closest(".cx-sign"), view = tab.dataset.signingTab;
      requestAnimationFrame(() => {
        const shown = root.querySelector(`[data-signing-view="${view}"]`);
        const next = view === "pay" ? root.querySelector(`[data-signing-view="pay"] [data-signing-tab]`) : shown?.querySelector("[data-signing-tab], button, select, input");
        next?.focus?.();
        markColumns(root);
      });
    });
  }

  function mount(el, talks, handlers, options = {}) {
    const logo = options.logo || (typeof teamLogoSrc === "function" ? teamLogoSrc : () => "");
    // The season his new deal starts: an extension's from his room, a free agent's the season being signed for.
    const startOf = (pn) => pn?.candidate?.start_season || pn?.signing_season || "";
    const inst = {talks: null, panels: options.panels || null, ui: {tab: "offer", stance: "none", draft: null, view: "latest", real: Boolean(options.real), panels: Boolean(options.panels), touched: false, quote: null, routes: options.payment?.quote?.routes || [], startSeason: startOf(options.panels)}, busy: false, quoteTimer: 0, quoteKey: "", sending: null};
    // The offer the payroll chart and the Cap and Other panels draw: the form's own terms (pass 4: the form is on screen
    // before the talks open too, so there is no separate guess at his preferred length).
    function panelDraft() {
      const d = inst.ui.draft;
      return {years: d.years, aav: d.aav, option: d.promises.includes("Player option") ? "player" : "none"};
    }
    // Free agents: the Cap sheet and Other ways views are the old signing page's own functions, fed by `panels`.
    function faHtml(g, cand) {
      const pn = inst.panels, st = appState(), d = panelDraft(), ui = inst.ui;
      const room = {offer_rules: pn.offer_rules || {}, cap_ledger: pn.cap_ledger, cap: pn.cap, cap_by_year: pn.cap_by_year, candidates: [cand], phase: pn.phase, signing_season: pn.signing_season};
      const draft = {aav: d.aav, years: d.years, route: ui.draft.route || "", path: ui.draft.path || "rising", option: d.option, guaranteed: ui.draft.guaranteed !== false};
      if (inst.ui.quote && st && typeof g.freeAgencyQuoteKey === "function") {
        const rounded = typeof g.roundOfferTenth === "function" ? g.roundOfferTenth(draft.aav) : draft.aav;
        (st.freeAgentQuotes ||= {})[g.freeAgencyQuoteKey(cand, {...draft, aav: rounded, years: d.years})] = inst.ui.quote;
      }
      const preview = g.freeAgencyOfferPreview(cand, room, draft);
      const sect = (title, body) => `<section class="approved-card-panel extension-analysis signing-more"><header><span>${esc(title)}</span></header><div class="signing-view">${body}</div></section>`;
      if (ui.tab === "cap") return sect("Your Cap Sheet", g.freeAgencyCapSheetMarkup(room));
      return sect("Other Ways To Add Him", g.freeAgencyOtherDealsMarkup(cand, room) || `<p class="fa-muted">Nothing else is open for him.</p>`);
    }
    function fillWide() {
      const box = el.querySelector("[data-ct-wide]");
      if (!box) return;
      const ui = inst.ui;
      if (!ui.panels || ui.tab === "offer" || !isFA(inst.talks)) { box.hidden = true; box.innerHTML = ""; return; }
      const g = globalThis, cand = inst.panels?.candidate;
      let html = "";
      try {
        if (!cand || typeof g.freeAgencyOfferPreview !== "function") throw new Error("These panels are not available.");
        html = faHtml(g, cand);
      } catch (error) { html = `<p class="ct-blocked">${esc(error?.message || "That panel could not be drawn.")}</p>`; }
      box.innerHTML = `<div class="cx-wide-head">${chip('data-ct-tab="offer"', "Back to the offer")}</div><div class="player-card-page player-card-page--extension player-card-page--signing clipboard-player-card--extension"><div class="extension-page-impact" data-signing-open="${esc(ui.tab)}">${html}</div></div>`;
      box.hidden = false;
      wireFaPanel(box, cand);
    }
    // The team's four-year payroll with the deal in it (the game's own chart, as on Home and the cap pages): signed
    // salaries and dead money, the numbers the tax and apron checks use; cap holds are not in the bars, so his own hold
    // is never counted beside his new salary. His new seasons are outlined; they follow the form as it changes.
    function fillPayroll() {
      const box = el.querySelector("[data-ct-live-payroll]");
      if (!box) return;
      const t = inst.talks, row0 = box.closest(".cx-payrow");
      let base = null;
      try { base = typeof options.payroll === "function" ? options.payroll(t) : null; } catch { base = null; }
      const start = Number.parseInt(String(inst.ui.startSeason || base?.seasons?.[0] || ""), 10);
      if (!base || !Number.isFinite(start)) { if (row0) row0.hidden = true; box.innerHTML = ""; return; }
      if (row0) row0.hidden = false;
      const d = panelDraft();
      // A free agent's salaries come from the quote when it is for these terms (rising, flat or declining).
      const q = inst.ui.quote, sched = isFA(t) && q?.ok && (q.schedule || []).length === d.years ? q.schedule : null;
      box.innerHTML = payrollMarkup({payroll: withDeal(base, {name: t.player.name, start, years: d.years, aav: d.aav, schedule: sched, option: d.option})});
    }
    // The Other view's buttons (two-way, camp, sign-and-trade) and the cap sheet's Renounce, through the game's own functions.
    function wireFaPanel(box, cand) {
      const g = globalThis;
      const after = (fn) => async (...a) => { try { await fn(...a); } finally { fillWide(); } };
      box.querySelectorAll("[data-fa-two-way]").forEach((b) => b.addEventListener("click", after(() => g.freeAgencyRosterEdgeSign?.(cand, "two_way", Number(b.dataset.faTwoWay || 1)))));
      box.querySelector("[data-fa-camp-invite]")?.addEventListener("click", after(() => g.freeAgencyRosterEdgeSign?.(cand, "camp")));
      box.querySelector("[data-fa-snt-open]")?.addEventListener("click", after(() => g.freeAgencySignAndTrade?.(cand, "open")));
      box.querySelectorAll("[data-fa-snt-propose]").forEach((b) => b.addEventListener("click", after(() => g.freeAgencySignAndTrade?.(cand, "propose", {receiver: b.dataset.faSntPropose}))));
      box.querySelectorAll("[data-fa-renounce]").forEach((b) => b.addEventListener("click", after(() => g.renounceCapHold?.(b.dataset.faRenounce || ""))));
      box.querySelector("[data-fa-snt-check]")?.addEventListener("click", after(() => g.freeAgencySignAndTrade?.(cand, "check")));
      box.querySelector("[data-fa-snt-submit]")?.addEventListener("click", after(() => g.freeAgencySignAndTrade?.(cand, "submit")));
      box.querySelectorAll("[data-fa-snt-out]").forEach((b) => b.addEventListener("change", () => { const st = appState()?.signAndTrade || {}; const set = new Set(st.outgoing || []); if (b.checked) set.add(b.dataset.faSntOut); else set.delete(b.dataset.faSntOut); st.outgoing = [...set]; }));
    }
    // Pricing the draft: the quote says what is legal and how it is paid, never whether he accepts. Debounced.
    function quoteTerms() { const d = inst.ui.draft; return {aav: d.aav, years: d.years, promises: [...d.promises], path: d.path, guaranteed: d.guaranteed, route: d.route, ...(d.promises.includes("Minutes") ? {minutes: d.minutes} : {})}; }
    function paintQuote() {
      const ui = inst.ui;
      const sched = el.querySelector("[data-ct-sched]");
      if (sched && isFA(inst.talks)) { sched.innerHTML = schedMarkup(ui.quote); sched.parentElement.hidden = !sched.innerHTML; }
      const field = el.querySelector("[data-ct-routefield]");
      if (field && !field.contains(document.activeElement)) { const off = el.querySelector("[data-ct-route]")?.disabled; field.outerHTML = routeField(ui, off); }
      refreshBar();
      fillPayroll();
      if (ui.panels && ui.tab !== "offer") fillWide();
    }
    function requestQuote(now) {
      if (!options.quote || !inst.talks || !isFA(inst.talks)) return;
      clearTimeout(inst.quoteTimer);
      const run = async () => {
        const terms = quoteTerms(), key = JSON.stringify(terms);
        if (key === inst.quoteKey && inst.ui.quote) return;
        inst.quoteKey = key;
        try {
          const q = await options.quote(terms);
          if (q && key === inst.quoteKey) { inst.ui.quote = q; if (q.routes?.length) inst.ui.routes = q.routes; paintQuote(); }
        } catch { /* the schedule line stays as it was */ }
      };
      if (now) run(); else inst.quoteTimer = setTimeout(run, 250);
    }
    const seed = (t) => {
      inst.ui.draft = initialDraft(t);
      inst.ui.stance = t.status === "before" ? "none" : "offer";
    };

    // More's click-away listener (set by openMenu). A redraw with the menu open drops it: the new menu starts closed,
    // and a listener left behind would close every later menu on the press that picks an item (review, Dec 14).
    let menuOff = null;
    function paint(t, prev, typing) {
      menuOff?.(); menuOff = null;
      if (t.status === "signed" && !t.payroll && options.payroll) { try { t.payroll = withSignedDeal(options.payroll(t), t); } catch { /* chart unavailable */ } }
      inst.talks = t;
      inst.sending = null;   // the page below is drawn new: a move shown as sent is answered by now
      if (t.status !== "before" && inst.ui.stance === "none") inst.ui.stance = "offer";
      try { inst.ui.otherCount = isFA(t) && inst.panels?.candidate ? globalThis.freeAgencyOtherWaysCount?.(inst.panels.candidate) ?? null : null; } catch { inst.ui.otherCount = null; }
      el.innerHTML = shell(t, prev, inst.ui, logo, typing);
      // A signed page drawn again (Home's refresh rebuilds the open page) is drawn as it stands: its morale bars do not
      // grow again from nothing. They grow only when the deal is struck here.
      if (t.status === "signed" && !(prev && prev.status !== "signed")) el.querySelectorAll(".ct-morale b").forEach((b) => b.classList.add("is-still", "is-grown"));
      scrollThread(el);
      fitCalendar(el);
      el._ctLaid = Boolean(el.offsetParent);   // drawn while hidden: scrolled and fitted again when shown (startReal's check)
      requestAnimationFrame(() => requestAnimationFrame(() => {
        el.querySelectorAll("[data-ct-to]").forEach((n) => { for (const part of n.dataset.ctTo.split(";")) { const [k, v] = part.split(":"); n.style[k] = v; } });
        el.querySelectorAll(".ct-morale b").forEach((b) => b.classList.add("is-grown"));
      }));
      fillWide();
      fillPayroll();
      markScrollers();
      if (isFA(t) && !inst.ui.quote) requestQuote(true);
    }
    function render(t, prev) {
      if (t.status === "signed" && prev && prev.status !== "signed") celebrate(t);
      if (!prev || t.status === "signed") { paint(t, prev || null, false); return; }
      const added = t.thread.length > prev.thread.length && t.thread.slice(prev.thread.length).some((e) => e.kind === "agent");
      // Your message and his dots already showed while the move was on its way: his reply comes in at once, and your
      // message is not dropped in a second time.
      if (inst.sending?.bubble) {
        const you = t.thread.map((e) => e.kind).lastIndexOf("you");
        paint(t, you >= prev.thread.length ? {...prev, thread: t.thread.slice(0, you + 1)} : prev, false);
        return;
      }
      if (added && !reduced()) {
        // Show your message and three dots first, then the reply replaces them.
        const partial = {...t, thread: t.thread.slice(0, t.thread.length - 1)};
        paint(partial, prev, true);
        setTimeout(() => { if (inst.talks === partial) paint(t, partial, false); }, 1000);
        inst.talks = partial;
      } else paint(t, prev, false);
    }
    // `quiet`: said on the page only. A page the user has left gets no message about the talks having moved (he sees
    // them as they are when he comes back); a move that failed is still said, as the game's message.
    function say(reason, quiet = false) {
      const n = el.querySelector("[data-ct-blocked]");
      if (n) { n.textContent = reason || ""; n.hidden = !reason; }
      const away = el.isConnected === false || el.offsetParent === null;
      if (quiet && away) return;
      // Talks on hold or over have no offer form to hold the line: the reason goes to the game's message instead, so a
      // move refused because the talks moved (PASS1-1213) never just repaints without a word.
      if (reason && (!n || n.offsetParent === null) && typeof globalThis.showToast === "function") globalThis.showToast(reason);
    }
    // The move shows as made the moment it is pressed (pass 4: an extension's answer takes up to ten seconds, and the
    // page showed nothing meanwhile): the form stops taking changes, the pressed button says what was sent, and your
    // offer goes into the conversation with his dots under it. `f`: {act, offer?} or {open}.
    function showSending(f) {
      if (!f || inst.sending) return;
      const ct = el.querySelector(".ct");
      if (!ct) return;
      const held = [];
      closeMenu(false);
      ct.querySelectorAll(".cx-offer input, .cx-offer select, .cx-offer button, [data-ct-open], [data-ct-useterms]").forEach((n) => { if (!n.disabled) { n.disabled = true; held.push(n); } });
      // The main button says what was sent (a move from More too, whose menu has closed); an opening shows on its own button.
      const main = ct.querySelector("[data-ct-main]");
      const btn = f.act ? (main || ct.querySelector(`[data-ct-act="${f.act}"]`)) : f.open ? ct.querySelector(`[data-ct-open="${f.open}"]`) : null;
      const words = f.act === "send" && inst.ui.stance === "final" ? SENT.final : SENT[f.act];
      const was = btn ? {html: btn.innerHTML} : null;
      if (btn) {
        btn.classList.add("is-sent");
        btn.setAttribute("aria-busy", "true");
        if (words) btn.textContent = words.label;
      }
      ct.classList.add("is-sending");
      let bubble = null;
      const body = ct.querySelector("[data-ct-thread] .ct-thread-body");
      if (body && f.offer && inst.talks) {
        body.insertAdjacentHTML("beforeend", entryMarkup({kind: "you", text: "", offer: f.offer}, inst.talks, logo, 0, true).replace('class="ct-e ', 'class="ct-e is-pending ') + typingMarkup(inst.talks));
        bubble = [...body.children].slice(-2);
        body.scrollTop = body.scrollHeight;
      }
      inst.sending = {held, btn, was, bubble, ct};
    }
    // The move did not go (refused, failed): the page is as it was before the press, with the draft kept.
    function unsend() {
      const s = inst.sending;
      if (!s) return;
      inst.sending = null;
      s.held.forEach((n) => { n.disabled = false; });
      if (s.btn && s.was) {
        s.btn.innerHTML = s.was.html;
        s.btn.classList.remove("is-sent");
        s.btn.removeAttribute("aria-busy");
      }
      s.ct.classList.remove("is-sending");
      s.bubble?.forEach((n) => n.remove());
    }
    // The talks as they are now, after the move was refused because they had moved (a new day, his answer, a lapsed
    // counter). Nothing was sent to him: the window shows them and says why (PASS1-1213).
    function showStale(res) {
      const prev = inst.talks;
      if (res.talks.stage !== prev.stage || res.talks.date !== prev.date) { seed(res.talks); inst.ui.view = "latest"; inst.ui.quote = null; inst.quoteKey = ""; }
      paint(res.talks, prev, false);
      say(res.reason || "The talks moved since this window was drawn.", true);
    }
    // His answer, drawn. A "Final offer" chosen to open the talks stays the offer the form sends (pass 4: opening the
    // talks reset it, and the form sent a normal offer he could counter).
    function take(next, panels, payment, fresh = false) {
      const prev = inst.talks;
      if (panels) { inst.panels = panels; inst.ui.startSeason = startOf(panels) || inst.ui.startSeason; }
      if (payment?.quote?.routes) inst.ui.routes = payment.quote.routes;
      if (next.stage !== prev.stage) {
        const final = prev.status === "before" && inst.ui.stance === "final";
        seed(next);
        if (final && can(next, "final_offer")) inst.ui.stance = "final";
        inst.ui.view = "latest";
        if (fresh) { inst.ui.quote = null; inst.quoteKey = ""; }
      }
      render(next, prev);
    }
    // The page that takes the answer: this one, or the one drawn in its place while the move was on its way.
    function here() {
      if (el.isConnected !== false || !options.id || typeof document === "undefined") return api;
      for (const host of document.querySelectorAll?.("[data-ct-host]") || []) {
        if (host !== el && host.dataset?.ctPlayer === String(options.id) && host.isConnected && host._ct?.take) return host._ct;
      }
      return api;
    }
    const call = (fn, ...args) => move(null, fn, ...args);
    async function move(f, fn, ...args) {
      if (inst.busy || !fn) return;
      const key = options.id ? flightKey(options.id) : null;
      if (key && flights.has(key)) return;   // a second press while the first is on its way (a double click) sends nothing
      if (options.isStale?.()) { say("Checking his latest numbers. One moment."); return; }
      inst.busy = true;
      if (key) flights.set(key, {f});
      showSending(f);
      try {
        let next = await fn(...args);
        const to = here();
        if (next && next.response) {
          const res = next;
          if (res.status === "stale" && res.talks) {
            try { options.onTalks?.(res.talks, res.panels, res.payment); } catch { /* the cache is best effort */ }
            to.showStale(res);
            return;
          }
          if (res.status === "blocked" || res.status === "not_applied" || !res.talks) { to.unsend(); to.say(res.reason || "That could not be done."); return; }
          try { options.onTalks?.(res.talks, res.panels, res.payment); } catch { /* the cache is best effort */ }
          to.take(res.talks, null, res.payment);
          // A signing shows at once (the banner's entrance plays) and the app catches up behind it, once.
          if (res.status === "signed") Promise.resolve().then(() => options.onSigned?.(res)).catch(() => { /* best effort */ });
          return;
        }
        if (next) to.take(next);
      } catch (error) {
        const to = here();
        to.unsend();
        to.say(error?.message || "That could not be done.");
      } finally {
        inst.busy = false;
        if (key) flights.delete(key);
      }
    }
    const terms = () => quoteTerms();
    const setLoading = (on) => { el.classList.toggle("is-busy", on); };
    // More: a small menu of the quieter moves. Escape or a click elsewhere closes it, and focus goes back to its button.
    function closeMenu(refocus) {
      const btn = el.querySelector("[data-ct-more]"), menu = el.querySelector(".cx-menu");
      if (!menu || menu.hidden) return false;
      menu.hidden = true;
      btn?.setAttribute("aria-expanded", "false");
      menuOff?.(); menuOff = null;
      if (refocus) btn?.focus();
      return true;
    }
    function openMenu(btn) {
      const menu = btn.parentElement?.querySelector(".cx-menu");
      if (!menu) return;
      menu.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      menu.querySelector("[role=menuitem]:not(:disabled)")?.focus();
      const away = (ev) => { if (!btn.parentElement?.contains(ev.target)) closeMenu(false); };
      document.addEventListener("pointerdown", away, true);
      menuOff = () => document.removeEventListener("pointerdown", away, true);
    }
    function pickYear(b) {
      const ui = inst.ui;
      ui.touched = true;
      ui.draft.years = Number(b.dataset.ctYear);
      b.closest(".ct-long")?.style.setProperty("--k", ui.draft.years - 1);
      el.querySelectorAll("[data-ct-year]").forEach((x) => { x.setAttribute("aria-checked", String(x === b)); x.tabIndex = x === b ? 0 : -1; });
      update(true);
    }
    el.addEventListener("click", (ev) => {
      const b = ev.target.closest("button");
      if (!b || !el.contains(b)) return;
      const ui = inst.ui;
      if (b.dataset.ctMore != null) { if (!closeMenu(false)) openMenu(b); return; }
      if (b.closest(".cx-menu")) closeMenu(false);
      if (b.dataset.ctTab) {
        // The cap sheet and the other ways to add him open over the page, with a button back to the offer.
        const from = ui.tab;
        ui.tab = b.dataset.ctTab;
        el.querySelector(".ct")?.classList.toggle("is-wide", ui.tab !== "offer");
        fillWide();
        if (ui.tab === "offer") el.querySelector(`.cx-links [data-ct-tab="${from}"]`)?.focus();
        else el.querySelector('[data-ct-wide] [data-ct-tab="offer"]')?.focus();
        return;
      }
      if (b.dataset.ctEarlier) { ui.view = b.dataset.ctEarlier; paint(inst.talks, inst.talks, false); return; }
      if (b.dataset.ctUseterms != null) {
        // His counter into the form: the main button then takes it, on exactly his terms.
        ui.touched = true;
        ui.draft = draftFromCounter(inst.talks, ui.draft);
        if (ui.stance === "final") ui.stance = "offer";
        redrawTerms("[data-ct-main]");
        return;
      }
      if (b.dataset.ctOpen) {
        const stance = b.dataset.ctOpen;
        if (stance === "offer" || stance === "final") ui.stance = stance;
        move({open: stance}, handlers.open, stance); return;
      }
      if (b.dataset.ctBack != null) {
        const i = Number(b.dataset.ctBack), c = inst.talks.comeBack[i], row = b.closest("[data-ct-back-row]");
        row?.classList.remove("is-flash"); void row?.offsetWidth; row?.classList.add("is-flash");
        if (c?.action?.call === "goTo") handlers.goTo?.(c.action.arg);
        else if (c?.action?.call === "reopen") call(handlers.reopen);
        else if (c?.action?.call === "offer") call(handlers.offer, {aav: c.action.arg.aav, years: c.action.arg.years, path: defaultPath(inst.talks), promises: c.action.arg.promises || [], ...(c.action.arg.minutes ? {minutes: c.action.arg.minutes} : {})}, {stage: inst.talks?.stage, date: inst.talks?.date});
        return;
      }
      if (b.dataset.ctYear) { pickYear(b); return; }
      const act = b.dataset.ctAct;
      // Every move carries what this window showed (its stage and day), and taking his counter carries the exact
      // counter shown: the server refuses either when the talks have moved since.
      const seen = {stage: inst.talks?.stage, date: inst.talks?.date};
      if (act === "leave") move({act, offer: terms()}, handlers.leaveOnTable, terms(), seen);
      else if (act === "withdraw") move({act}, handlers.withdraw);
      else if (act === "send") move({act, offer: terms()}, ui.stance === "final" ? handlers.finalOffer : handlers.offer, terms(), seen);
      else if (act === "final") move({act, offer: terms()}, handlers.finalOffer, terms(), seen);
      // His terms, paid the way the form shows (the way you pay): without it the game used its automatic route
      // (pass 1 review, round 2).
      else if (act === "accept") move({act, offer: inst.talks?.counter || null}, handlers.acceptCounter, inst.talks?.counter, seen, terms().route || null);
      else if (act === "away") move({act}, handlers.stepAway);
      else if (act === "reopen") move({act}, handlers.reopen);
      else if (act === "nextDay") move({act}, handlers.nextDay);
    });
    // Draw the page again on the draft's new terms (the scale follows them), keeping focus on the control used.
    function redrawTerms(focusSelector) {
      const t = inst.talks;
      paint(t, null, false);
      update();
      try { el.querySelector(focusSelector)?.focus?.(); } catch { /* focus is best effort */ }
    }
    // The verdict word, the main button and "Use his terms" follow the form.
    function refreshBar() {
      const t = inst.talks, ui = inst.ui;
      if (!t || inst.sending || ended(t)) return;
      const use = el.querySelector("[data-ct-useterms]");
      if (use) use.hidden = isCounterDraft(t, ui.draft);
      const bar = el.querySelector("[data-ct-bar]");
      if (!bar || t.status === "waiting" || t.standingBid) return;
      const l = bar.querySelector("[data-ct-lands]");
      if (l) { const v = verdictOf(t, ui); l.className = `ct-land cx-verdict is-${v.tone}`; l.querySelector("b").textContent = v.label; l.title = termsNote(t, ui.draft); }
      const main = bar.querySelector("[data-ct-main]");
      if (main && (main.dataset.ctAct === "send" || main.dataset.ctAct === "accept")) { const m = mainMove(t, ui); main.dataset.ctAct = m.act; main.textContent = m.label; main.disabled = m.off; main.title = mainHint(m); }
    }
    function update(moveBand) {
      const t = inst.talks, d = inst.ui.draft;
      const cap = maxFor(t, d.years, d.path);
      if (cap != null && d.aav > cap) d.aav = Math.floor(cap * 10) / 10;
      if (isFA(t)) requestQuote(false);
      const box = el.querySelector("[data-ct-aav]"), range = el.querySelector("[data-ct-range]");
      if (box && document.activeElement !== box) box.value = d.aav.toFixed(1);
      if (range) range.value = d.aav;
      const total = el.querySelector("[data-ct-total]"); if (total) total.textContent = totalWords(d);
      if (!isFA(t)) { const s = el.querySelector("[data-ct-sched]"); if (s) { s.innerHTML = schedMarkup(localSched(t, d, startSeason(t, inst.ui))); s.parentElement.hidden = !s.innerHTML; } }
      fillPayroll();
      refreshBar();
      if (moveBand) {
        // The band follows the chosen length (the transitions on the band and its two values do the sliding).
        const b = bandGeo(t, d.years, d), band = el.querySelector(".ct-band");
        if (band) { band.style.left = at(b.l); band.style.width = span(b.w); }
        const lo = el.querySelector('[data-ct-end="low"]'), hi = el.querySelector('[data-ct-end="high"]'), both = el.querySelector('[data-ct-end="both"]');
        if (lo) { lo.style.left = at(b.l); lo.textContent = money(b.low); }
        if (hi) { hi.style.left = at(b.l + b.w); hi.textContent = money(b.high); }
        if (both) { both.style.left = at(b.l + b.w / 2); both.textContent = `${money(b.low)} to ${money(b.high)}`; }
        if (lo && hi) { const narrow = b.w < 16; lo.hidden = narrow; hi.hidden = narrow; if (both) both.hidden = !narrow; }
      }
    }
    // Enter in the salary box sends the offer through the same main button (a deliberate earlier choice, kept).
    el.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" || ev.isComposing || !ev.target.matches?.("[data-ct-aav]")) return;
      ev.preventDefault();
      const send = el.querySelector('[data-ct-main], [data-ct-act="send"]');
      if (send && !send.disabled) send.click();
    });
    el.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") { if (closeMenu(true)) { ev.preventDefault(); ev.stopPropagation(); } return; }
      if (ev.key === "Enter" && ev.target.matches?.("[data-ct-mins]")) { ev.preventDefault(); return; }
      // Years is one radio group: the arrows move the choice, Tab leaves it.
      const year = ev.target.closest?.("[data-ct-year]");
      const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[ev.key];
      if (year && (step || ev.key === "Home" || ev.key === "End")) {
        const all = [...el.querySelectorAll("[data-ct-year]")].filter((x) => !x.disabled);
        let i = all.indexOf(year);
        i = ev.key === "Home" ? 0 : ev.key === "End" ? all.length - 1 : Math.max(0, Math.min(all.length - 1, i + step));
        ev.preventDefault();
        if (all[i] && all[i] !== year) { pickYear(all[i]); all[i].focus(); }
        return;
      }
      const item = ev.target.closest?.(".cx-menu [role=menuitem]");
      if (item && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) {
        const all = [...item.parentElement.querySelectorAll("[role=menuitem]:not(:disabled)")];
        const i = all.indexOf(item) + (ev.key === "ArrowDown" ? 1 : -1);
        all[(i + all.length) % all.length]?.focus();
        ev.preventDefault();
      }
    });
    el.addEventListener("change", (ev) => {
      const n = ev.target, ui = inst.ui;
      if (n.matches?.("[data-ct-route]")) { ui.touched = true; ui.draft.route = n.value || ""; update(); return; }
      // The salary path and the guarantee change what a salary is worth to him: his range, his ask and the marks move
      // to the new terms (PASS1-1213).
      if (n.matches?.("[data-ct-pathsel]")) { ui.touched = true; ui.draft.path = n.value; redrawTerms("[data-ct-pathsel]"); return; }
      if (n.matches?.("[data-ct-guarcheck]")) { ui.touched = true; ui.draft.guaranteed = n.checked; redrawTerms("[data-ct-guarcheck]"); return; }
      if (n.matches?.("[data-ct-promise]")) {
        ui.touched = true;
        const k = n.dataset.ctPromise;
        ui.draft.promises = n.checked ? [...new Set([...ui.draft.promises, k])] : ui.draft.promises.filter((x) => x !== k);
        // A player option changes what each salary is worth to him: the track is drawn again on the new terms.
        if (k === "Player option") { redrawTerms(`[data-ct-promise="${k}"]`); return; }
        if (k === "Minutes") { const m = el.querySelector(".cx-mins"); if (m) m.hidden = !n.checked; }
        update(); return;
      }
      if (n.matches?.("[data-ct-final]")) { ui.stance = n.checked ? "final" : (inst.talks.status === "before" ? "none" : "offer"); refreshBar(); return; }
      if (n.matches?.("[data-ct-aav]")) { const v = Number(n.value); if (Number.isFinite(v)) { ui.draft.aav = Math.round(v * 10) / 10; n.value = ui.draft.aav.toFixed(1); update(); } }
    });
    el.addEventListener("input", (ev) => {
      const n = ev.target;
      if (n.matches?.("[data-ct-aav],[data-ct-range]")) { const v = Number(n.value); if (Number.isFinite(v)) { inst.ui.touched = true; inst.ui.draft.aav = Math.round(v * 10) / 10; update(); } }
      if (n.matches?.("[data-ct-mins]")) { const v = Number(n.value); if (Number.isFinite(v)) inst.ui.draft.minutes = v; }
    });
    // The mouse wheel over either column scrolls that column up and down at once, with no click first, and never moves
    // the page sideways (pass 4: the wheel slid the player page unless the column had been clicked). The columns do
    // their own scrolling here (overflow hidden in the stylesheet), so the strip's "Click to scroll" veil never covers them.
    el.addEventListener("wheel", (ev) => columnWheel(ev, el), {passive: false});
    const markScrollers = () => markColumns(el);
    el.addEventListener("focusin", () => requestAnimationFrame(markScrollers));
    seed(talks);
    paint(talks, null, false);
    const api = {update(next, panels, payment) { take(next, panels, payment, true); }, take, unsend, say, showStale, showSending, get talks() { return inst.talks; }, get sending() { return Boolean(inst.sending); }, setLoading};
    // Drawn while one of his moves is still on its way (the page was rebuilt): it shows as sent here too.
    const flying = options.id ? flights.get(flightKey(options.id)) : null;
    if (flying) showSending(flying.f);
    return api;
  }

  /* ---------- demo handlers (sample talks only) ---------- */
  function demoHandlers(ctx, getTalks) {
    const S = (n) => sample(n, ctx);
    const withYou = (t, terms) => {
      const copy = clone(t);
      const idx = copy.thread.map((e) => e.kind).lastIndexOf("you");
      const o = {aav: terms.aav, years: terms.years, promises: terms.promises || [], ...(terms.minutes ? {minutes: terms.minutes} : {})};
      if (idx >= 0 && copy.thread[idx].offer) copy.thread[idx].offer = o;
      copy.lastOffer = o;
      return copy;
    };
    const lands = (t, terms) => landing(t, terms).key;
    const signed = (terms, happy) => {
      const s = S(happy ? "signed-happy" : "signed-grudging");
      s.lastOffer = {aav: terms.aav, years: terms.years, promises: terms.promises || [], ...(terms.minutes ? {minutes: terms.minutes} : {})};
      s.deal.rows = s.deal.rows.map((r) => ({...r, salary: terms.aav}));
      s.deal.promises = (terms.promises || []).includes("Minutes") ? [`${terms.minutes} minutes a game`] : [];
      s.outcome.line = `${contract(terms.aav, terms.years)}${s.deal.promises.length ? ` · ${terms.minutes} minutes promised` : ""}`;
      return s;
    };
    return {
      open(stance) {
        const t = getTalks();
        if (stance === "ask") return S("asked");
        if (stance === "wait") { const w = S("waiting"); w.stage = "waiting"; return w; }
        return {...clone(t), stage: t.stage};
      },
      offer(terms) {
        const t = getTalks(), land = lands(t, terms);
        if (t.status === "over") return t;
        if (land === "below") return t.stage === "warning" ? S("over") : withYou(S("warning"), terms);
        if (t.stage === "before" || t.stage === "asked" || t.stage === "warning") return withYou(S("waiting"), terms);
        if (t.stage === "waiting") return withYou(S("counter"), terms);
        if (t.stage === "counter") return land === "strong" ? signed(terms, true) : withYou(S("rival"), terms);
        if (t.stage === "rival") return land === "strong" || land === "fair" ? signed(terms, true) : withYou(S("rival"), terms);
        return S("counter");
      },
      acceptCounter() { const t = getTalks(); return signed({aav: t.counter.aav, years: t.counter.years, promises: t.counter.promises || [], minutes: t.counter.minutes}, false); },
      finalOffer(terms) { const t = getTalks(); return lands(t, terms) === "below" || lands(t, terms) === "low" ? S("over") : signed(terms, false); },
      stepAway() { return S("on-hold"); },
      nextDay() {
        const t = getTalks();
        if (t.stage === "waiting") return S("counter");
        if (t.stage === "on-hold") return S("before");
        return t;
      },
      goTo() { /* the demo only flashes the row */ },
    };
  }

  /* ---------- real mode: the server's room and moves ---------- */
  const appState = () => (typeof state !== "undefined" ? state : null);
  function userRotation() {
    const st = appState();
    return (st?.data?.statusDashboard || st?.data?.dashboard)?.rotation || [];
  }
  // A player's page gets the talks tab first when talks are real (flag off) and he can be extended by the user's team.
  const signingCtx = new Map();
  const roomCache = new Map();
  const cacheKey = (id) => `${appState()?.currentSave || ""}:${id}`;
  // The count of finished save-changing requests (smooth.js). A cached room remembers the count it was read at: if the
  // count has moved, the room may hold an old price, so it is read again quietly and no move is sent from it meanwhile.
  const tickNow = () => globalThis.Smooth?.tick || 0;
  const stamp = (res, tick = tickNow()) => ({...res, tick});
  const isStale = (id) => { const c = roomCache.get(cacheKey(id)); return !c || (!c.signedFinal && c.tick !== tickNow()); };
  function realFor(detail, options) {
    if (demoEnabled() || !detail || detail.is_prospect) return false;
    if (typeof globalThis.action !== "function") return false;
    // A free agent's page: talks, or the signing page drawn straight away when the server's rules (talks_kind and the
    // minimum rule in app_actions) would send him there anyway (pass 4, phase 2: decided before drawing, so the page
    // no longer opens as talks and swaps). Any case these facts cannot see still swaps when the server says so.
    if (options?.signing) {
      const p = options.signing.player, room = options.signing.room || {};
      if (!p || p.offer_sheet || p.restricted) return false;   // restricted: an offer sheet, or your own restricted free agent
      if ((room.user_talk_ids || []).map(String).includes(String(p.id)) || roomCache.has(cacheKey(p.id))) return true;   // talks under way
      if (String(room.phase || "") === "free_agency" && String(room.state?.status || "") === "completed") return false;   // the market days are over
      if (["offseason", "training_camp", "preseason", "regular_season"].includes(String(room.phase || ""))) return false;
      const ask = Number(p.ask_millions), min = Number(p.legal?.min_millions);
      return !(Number.isFinite(ask) && Number.isFinite(min) && ask <= min + 1.0);   // he asks for about his minimum: one press signs him
    }
    if (options?.extension) return true;
    const id = detail.player_id || detail.id;
    if (id && roomCache.has(cacheKey(id))) return true;
    return Boolean(id) && userRotation().some((p) => p.id === id && p.extension_eligible);
  }
  const callAction = (name, payload) => globalThis.action(name, {...globalThis.savePayload(), ...payload});
  function termsPayload(t) {
    const promises = t.promises || [];
    return {aav_millions: t.aav, years: t.years, salary_path: t.path || "flat", option: promises.includes("Player option") ? "player" : "none", guaranteed: t.guaranteed !== false,
      ...(t.route ? {route: t.route} : {}),
      promises: {minutes: promises.includes("Minutes") && t.minutes ? t.minutes : null, no_trade: promises.includes("No-trade this season")}};
  }
  // The counter the window shows, in the server's terms shape (contract_talks.normalize_terms), for "take exactly this".
  function counterPayload(c) {
    const promises = c.promises || [];
    return {aav_millions: c.aav, years: c.years, salary_path: c.salary_path || "flat", option: c.option || (promises.includes("Player option") ? "player" : "none"),
      guaranteed: c.guaranteed !== false, promises: {minutes: promises.includes("Minutes") && c.minutes ? c.minutes : null, no_trade: promises.includes("No-trade this season")}};
  }
  function realHandlers(playerId) {
    const act = async (move, extra = {}) => {
      const res = await callAction("contract_talks_act", {player_id: playerId, move, ...extra});
      return {response: true, status: res.status, reason: res.reason, talks: res.talks, dashboard: res.dashboard, useSigningPage: Boolean(res.use_signing_page), panels: res.panels, payment: res.payment};
    };
    const seenOf = (seen) => (seen && seen.stage ? {seen: {stage: seen.stage, date: seen.date || null}} : {});
    return {
      open: (stance) => act("open", {stance}),
      offer: (terms, seen) => act("offer", {terms: termsPayload(terms), ...seenOf(seen)}),
      acceptCounter: (counter, seen, route) => act("accept_counter", {...(counter ? {expect: counterPayload(counter)} : {}), ...(route ? {terms: {route}} : {}), ...seenOf(seen)}),
      finalOffer: (terms, seen) => act("final_offer", {terms: termsPayload(terms), ...seenOf(seen)}),
      stepAway: () => act("step_away"),
      reopen: () => act("reopen"),
      leaveOnTable: (terms, seen) => act("leave_on_table", {terms: termsPayload(terms), ...seenOf(seen)}),
      withdraw: () => act("withdraw"),
      goTo(page) { try { document.querySelector(`[data-pages-go="${page}"], [data-progress-card="${page}"]`)?.click(); } catch { /* no page */ } },
    };
  }
  // The four-year payroll chart for a signed screen, from the app's own refreshed data.
  function payrollFromApp(talks) {
    const st = appState();
    const dash = st?.data?.statusDashboard || st?.data?.dashboard;
    if (!dash?.cap_by_year || !dash.rotation) return null;
    // From the contract season counted today (pass 4: on June 17 the season just finished is no longer part of a deal).
    const now = String(st?.home?.save?.contract_season || "");
    const seasons = Object.keys(dash.cap_by_year).sort().filter((x) => !now || x >= now).slice(0, 4);
    if (seasons.length < 3) return null;
    const id = talks.player.id;
    return {seasons, capByYear: dash.cap_by_year, changedId: id, colorIds: dash.rotation.map((p) => String(p.id)).sort(),
      rows: dash.rotation.filter((p) => p.salary_by_year).map((p) => ({id: p.id, name: p.name, salary_by_year: p.salary_by_year, option_by_year: p.id === id ? {} : p.option_by_year || {}})),
      payrollByYear: Object.fromEntries(seasons.map((x) => [x, Number(dash.cap_by_year[x]?.salary_total_millions ?? dash.cap_by_year[x]?.cap_payroll_millions ?? 0)])),
      scaleMaximum: Math.max(1, ...seasons.map((x) => Math.max(Number(dash.cap_by_year[x]?.salary_total_millions || 0), Number(dash.cap_by_year[x]?.tax_line_millions || 0), Number(dash.cap_by_year[x]?.hard_cap_millions || 0)))) * 1.06};
  }
  const hostsOf = (playerId) => (typeof document !== "undefined" && document.querySelectorAll ? [...document.querySelectorAll(`[data-ct-host][data-ct-player="${playerId}"]`)] : []);
  // His page's header with his new contract (and a promise mark if the deal made one), in a page's HTML or on screen.
  function headerWithDeal(root, detail, playerId) {
    if (!root || !detail) return false;
    let changed = false;
    const line = root.querySelector(".approved-profile-name p");
    const mark = promiseMark(playerId);
    if (line && mark && !line.querySelector(".ct-promise-mark")) { line.insertAdjacentHTML("beforeend", mark); changed = true; }
    const facts = root.querySelector(".player-header-facts");
    if (facts && typeof globalThis.playerHeaderFacts === "function") {
      const next = globalThis.playerHeaderFacts(detail);
      if (facts.outerHTML !== next) { facts.outerHTML = next; changed = true; }
    }
    return changed;
  }
  // The live promises, read without drawing anything: Home's refresh right after draws them (loadPromises would draw
  // the whole app once more when they change, and a deal with a promise changes them).
  async function readPromisesQuietly() {
    const st = appState();
    if (typeof globalThis.action !== "function" || !st?.currentSave) return;
    try {
      const team = typeof globalThis.userTeam === "function" ? globalThis.userTeam() : undefined;
      const res = await globalThis.action("contract_promises", {...globalThis.savePayload(), team});
      if (res?.promises) promiseState = res.promises;
    } catch { /* the marks come with the next refresh */ }
  }
  // His card as it will read once the deal is in: the deal's seasons in place of the ones it replaces. Drawn the moment
  // he signs, so his header shows the new contract with the signed page, not seconds later when his card is read again.
  function detailWithDeal(old, t) {
    const rows = t?.deal?.rows || [];
    if (!old || !rows.length) return null;
    const full = (s) => `20${String(s).slice(0, 2)}-${String(s).slice(3, 5)}`;
    const start = full(rows[0].season);
    const fresh = Boolean(old.free_agent);
    const option = t.lastOffer?.option === "player" ? "player_option" : null;
    const kept = fresh ? [] : (old.salary_seasons || []).filter((r) => String(r.season) < start);
    const added = rows.map((r, i) => ({season: full(r.season), salary_millions: Number(r.salary), option: option && i === rows.length - 1 ? option : null}));
    const starts = fresh ? [] : [...new Set([...(old.deal_starts || []).map(String).filter((x) => x < start), ...(kept.length ? [start] : [])])];
    return {...old, free_agent: false, salary_seasons: [...kept, ...added], deal_starts: starts};
  }
  function writeHeader(st, detail, playerId) {
    for (const entry of st.clipboardPlayerCards || []) {
      // A card that is rebuilt from its context (the signing window) carries his new contract...
      if (entry.context && String(entry.context.playerId) === String(playerId)) entry.context.detail = detail;
      // ...and one rebuilt from its saved page (his player page) gets the new header in that page.
      if (typeof entry.body === "string" && String(entry.key || "").endsWith(`:${playerId}`) && typeof document !== "undefined" && document.createElement) {
        const tpl = document.createElement("template");
        tpl.innerHTML = entry.body;
        if (headerWithDeal(tpl.content, detail, playerId)) entry.body = tpl.innerHTML;
      }
    }
    for (const host of hostsOf(playerId)) headerWithDeal(host.closest?.("[data-player-pages]"), detail, playerId);
  }
  // After a signing, once (pass 4). Before, 1.6 s after the signed page: a second "deal" sound, Home's refresh (which
  // draws the open page again with the header it opened with), then his header put right twice, 1.5 s apart. Now his
  // header shows the deal with the signed page; his card and promises are then read and written into every copy of his
  // page, so the one redraw that Home's refresh makes shows the same contract, and scrolled lists keep their place.
  async function afterSigning(el, res, playerId) {
    const st = appState();
    if (!st) return;
    if (res.dashboard) { st.data.dashboard = res.dashboard; st.data.statusDashboard = res.dashboard; }
    const old = st.playerCardDetails?.[playerId] || (st.clipboardPlayerCards || []).find((e) => e.context && String(e.context.playerId) === String(playerId) && e.context.detail)?.context.detail;
    try { const now = detailWithDeal(old, res.talks); if (now) writeHeader(st, now, playerId); } catch { /* his card is read below */ }
    let detail = null;
    try {
      if (st.playerCardDetails) delete st.playerCardDetails[playerId];
      // The promises first: the game answers one request at a time, and they are the short one.
      const promises = readPromisesQuietly();
      [, detail] = await Promise.all([promises, globalThis.loadPlayerCardDetail?.(playerId)]);
    } catch { detail = null; }
    if (detail) {
      writeHeader(st, detail, playerId);
    }
    // Home's refresh draws the screen again (his page, or Home if the user has gone back to it): whatever he had
    // scrolled keeps its place (pass 4: the depth chart went back to the top when the refresh landed).
    // Pass 4 (the June walkthrough): Home's own lists are kept by CardPages.keepScrolls, noted as the old board comes
    // down, so a Back pressed before the refresh lands keeps the depth chart's rows too.
    const keep = globalThis.CardPages?.keepScrolls;
    const restore = scrollPlaces(typeof keep === "function" ? ".pages-page:not(.pages-detail)" : "");
    try { await (typeof keep === "function" ? keep(() => globalThis.refreshHome?.()) : globalThis.refreshHome?.()); } catch { /* best effort */ }
    restore();
  }
  // Every list scrolled on screen now, found again after a redraw by its tag, classes and place among its likes.
  function scrollPlaces(skip = "") {
    if (typeof document === "undefined" || !document.querySelectorAll || typeof CSS === "undefined") return () => {};
    const sel = (n) => `${n.tagName.toLowerCase()}${[...n.classList].filter((c) => !c.startsWith("is-")).map((c) => `.${CSS.escape(c)}`).join("")}`;
    const kept = [];
    for (const n of document.querySelectorAll("body *")) {
      if (n.scrollTop > 0 && n.offsetParent !== null && n.classList.length && !(skip && n.closest?.(skip))) {
        const s = sel(n);
        kept.push({n, s, i: [...document.querySelectorAll(s)].indexOf(n), top: n.scrollTop});
      }
    }
    const put = () => {
      for (const k of kept) {
        if (k.n.isConnected) continue;   // not drawn again: it kept its own place
        const twin = document.querySelectorAll(k.s)[k.i];
        if (twin && twin.scrollTop === 0 && twin.scrollHeight > twin.clientHeight) twin.scrollTop = k.top;
      }
    };
    return () => {
      put();
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => requestAnimationFrame(put));
    };
  }
  function loadingMarkup(text) { return `<div class="ct-loading" role="status"><i aria-hidden="true"></i><span>${esc(text)}</span></div>`; }

  // The old signing page keeps him (small players near their minimum, restricted free agents, players not available):
  // swapped in, in place, where the talks tab was.
  function swapToSigningPage(el, id) {
    const g = globalThis, section = el.closest(".player-card-page--talks");
    const player = g.freeAgencyCandidate?.(id), room = appState()?.data?.freeagency;
    if (!section || !player || !room || typeof g.freeAgencySigningLayout !== "function") return false;
    section.className = "player-card-page player-card-page--extension player-card-page--signing";
    section.dataset.pageTitle = g.freeAgencySigningTitle ? g.freeAgencySigningTitle(player, room) : "Contract Offer";
    section.setAttribute("aria-label", section.dataset.pageTitle);
    section.innerHTML = g.freeAgencySigningLayout(room, player.id);
    try { g.wireFreeAgencyRoom?.(section); } catch { /* the page still shows */ }
    el._ct = null; el._signingPage = true;
    return true;
  }
  function mountRoom(el, id, res) {
    const quote = async (terms) => (await callAction("contract_talks_quote", {player_id: id, terms: termsPayload(terms)}))?.quote;
    el.innerHTML = "";
    const live = mount(el, res.talks, realHandlers(id), {id, logo: typeof teamLogoSrc === "function" ? teamLogoSrc : () => "", real: true, panels: res.panels || null, payment: res.payment || null, quote, payroll: payrollFromApp, onTalks: (talks, panels, payment) => roomCache.set(cacheKey(id), stamp({...(roomCache.get(cacheKey(id)) || res), talks, ...(panels ? {panels} : {}), ...(payment ? {payment} : {})})), isStale: () => isStale(id),
      onSigned: (r) => { roomCache.set(cacheKey(id), stamp({...res, talks: r.talks, status: "ok", signedFinal: true})); return afterSigning(el, r, id); }});
    el._ct = live;
    return live;
  }

  async function startReal(el) {
    const id = el.dataset.ctPlayer;
    let live = null, fetching = false;
    // Returns false when it could not ask yet (the app is busy), so the caller tries again on the next tick.
    const refetch = async () => {
      // Not while one of his moves is on its way: its answer is what this page draws next.
      if (fetching || !live || flights.has(flightKey(id))) return false;
      const st = appState();
      if (st && (st.simulationRunning || st.busy)) return false;
      fetching = true;
      const asked = tickNow();   // anything that changes the save while this is in flight leaves the room stale again
      try {
        const res = await callAction("contract_talks_room", {player_id: id});
        if (res?.use_signing_page && swapToSigningPage(el, id)) { live = null; return true; }
        if (res?.talks) { roomCache.set(cacheKey(id), stamp(res, asked)); live.update(res.talks, res.panels, res.payment); }
        return true;
      } catch { return false; } finally { fetching = false; }
    };
    const cached = roomCache.get(cacheKey(id));
    const dayNow = String(appState()?.home?.save?.current_date || "");
    try {
      // A room read on another day is not drawn: days have passed since, and it would show an answer still to come.
      if (cached?.talks && (!dayNow || !cached.talks.date || cached.talks.date === dayNow)) {
        // Coming back to a room already read: drawn at once from what was read. It is read again behind it only if
        // something changed the save since (isStale), and no move is sent from it until then.
        live = mountRoom(el, id, cached);
      } else {
        const asked = tickNow();
        const res = await callAction("contract_talks_room", {player_id: id});
        if (res?.use_signing_page && swapToSigningPage(el, id)) return;
        if (!res?.talks) { el.innerHTML = `<div class="ct-loading is-note" role="status"><span>${esc(res?.eligibility_reason || "Talks are not open for him.")}</span></div>`; return; }
        roomCache.set(cacheKey(id), stamp(res, asked));
        live = mountRoom(el, id, res);
      }
    } catch (error) {
      el.innerHTML = `<div class="ct-loading is-note" role="status"><span>${esc(error?.message || "Talks could not be loaded.")}</span></div>`;
      return;
    }
    // Time moves with the game's main button: when the date changes or anything changed the save, read the room again
    // (quietly, behind what is shown). Also asked for the moment the page is shown (ContractTalks.shown).
    let seen = String(appState()?.home?.save?.current_date || ""), away = 0;
    const check = async () => {
      if (!el.isConnected) return;
      if (el._signingPage || roomCache.get(cacheKey(id))?.signedFinal) return;
      const stale = isStale(id);
      const today = String(appState()?.home?.save?.current_date || "");
      const visible = el.offsetParent !== null;
      if (visible && !el._ctLaid) { el._ctLaid = true; scrollThread(el); fitCalendar(el); }
      el.classList.toggle("is-stale", stale && visible);
      if (visible && ((today && today !== seen) || stale) && await refetch()) { seen = today; el.classList.toggle("is-stale", isStale(id)); }
    };
    el._ctCheck = check;
    const timer = setInterval(async () => {
      if (!el.isConnected) { if (++away > 600) clearInterval(timer); return; }
      if (el._signingPage || roomCache.get(cacheKey(id))?.signedFinal) { clearInterval(timer); return; }
      away = 0;
      await check();
    }, 1000);
    check();
  }

  /* ---------- rivals: an interest level, never a salary or a score ---------- */
  // At or over today's bar = Strong, within 12 points = Some, else Watching (the same rule the server uses).
  function interestLevel(interest, bar) {
    const i = Number(interest), b = Number(bar);
    if (!Number.isFinite(i)) return {n: 1, word: INTEREST[1]};
    if (!Number.isFinite(b)) return {n: i >= 66 ? 3 : i >= 33 ? 2 : 1, word: INTEREST[i >= 66 ? 3 : i >= 33 ? 2 : 1]};
    const n = i >= b ? 3 : i >= b - 12 ? 2 : 1;
    return {n, word: INTEREST[n]};
  }
  const interestDots = (n) => [1, 2, 3].map((k) => `<i class="${k <= n ? "is-on" : ""}"></i>`).join("");
  function interestMarkup(level) {
    return `<span class="ct-interest" role="img" aria-label="${esc(level.word)}">${interestDots(level.n)}<em>${esc(level.word)}</em></span>`;
  }
  // One rival: logo, abbreviation, interest level.
  function rivalMarkup(team, level, logo) {
    const src = (logo || (typeof teamLogoSrc === "function" ? teamLogoSrc : () => ""))(team);
    return `<span class="ct-rival">${src ? `<img src="${esc(src)}" alt="">` : ""}<b>${esc(team)}</b>${interestMarkup(level)}</span>`;
  }

  /* ---------- promises: the mark beside a name, the trade warning, the break ---------- */
  let promiseState = {};
  function promiseLines(p) {
    const lines = [];
    if (p?.no_trade_until) lines.push("You promised not to trade him this season");
    if (p?.minutes) lines.push(`You promised him ${p.minutes} minutes a game`);
    for (const line of p?.lines || []) lines.push(line);   // promises made talking to an unhappy player
    return lines;
  }
  // One small filled diamond after a name, in the warn colour; the hover title says the promise in plain words.
  function promiseMark(playerId) {
    const lines = promiseLines(promiseState[playerId]);
    if (!lines.length) return "";
    const text = lines.join(". ");
    return `<span class="ct-promise-mark" role="img" aria-label="${esc(text)}" title="${esc(text)}"></span>`;
  }
  const promiseWarningText = (name) => `You promised ${name} you would not trade him this season. Trading him breaks that promise.`;
  const warningLine = (text) => `<p class="ct-promise-warning" role="status"><b aria-hidden="true">◆</b><span>${esc(text)}</span></p>`;
  // The server's own sentences for a trade on screen (evaluate_trade, finder candidates, incoming offers).
  function warningsMarkup(list) {
    return (list || []).filter((w) => w && w.text).map((w) => warningLine(w.text)).join("");
  }
  // The same warning from local state as soon as a promised player is ticked as an asset. The other side of the deal
  // keeps an invisible copy of the line, so the two panels' payroll lines stay level.
  function promiseWarningMarkup(assets, all) {
    const promised = (list) => (list || []).filter((a) => a && a.kind === "player" && promiseState[a.id]?.no_trade_until);
    const mine = promised(assets);
    if (mine.length) return mine.map((a) => warningLine(promiseWarningText(a.name || a.label || "him"))).join("");
    const other = (all || []).flatMap(promised);
    return other.length ? `<p class="ct-promise-warning is-spacer" aria-hidden="true"><b>◆</b><span>${esc(promiseWarningText(other[0].name || "him"))}</span></p>` : "";
  }
  // The confirm box's added line.
  function breakLine(warnings) {
    const list = (warnings || []).filter(Boolean);
    if (!list.length) return "";
    const names = list.map((w) => w.name || "him");
    const agencies = [...new Set(list.map((w) => agencyFor(w.player_id).name))];
    const join = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0]);
    return `This breaks your promise to ${join(names)}. The locker room and ${join(agencies)} will take it badly.`;
  }
  // Load the user's live promises once per dashboard refresh; a change repaints the lists that carry the mark.
  let promiseRun = null;
  function loadPromises() {
    const st = appState();
    if (promiseRun) return promiseRun;
    if (typeof globalThis.action !== "function" || !st?.currentSave || st.simulationRunning) return Promise.resolve();
    promiseRun = (async () => {
      try {
        const team = typeof globalThis.userTeam === "function" ? globalThis.userTeam() : undefined;
        const res = await globalThis.action("contract_promises", {...globalThis.savePayload(), team});
        const next = res?.promises || {};
        if (JSON.stringify(next) !== JSON.stringify(promiseState)) {
          promiseState = next;
          try { globalThis.render?.(); if (st.modal?.kind === "tradeRoom") globalThis.renderTradeRoom?.(); } catch { /* repaint on the next refresh */ }
        }
      } catch { /* marks stay as they were */ } finally { promiseRun = null; }
    })();
    return promiseRun;
  }
  // After a trade is applied: say it when a promise was broken, and refresh the marks.
  function afterTrade(result) {
    const broken = result?.promises_broken || result?.result?.promises_broken;
    if (broken?.length) {
      const names = broken.map((b) => b.name);
      const agencies = [...new Set(broken.map((b) => b.agency_name || agencyFor(b.player_id).name))];
      const join = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0]);
      try { globalThis.showToast?.(`You broke your promise to ${join(names)}. ${join(agencies)} ${agencies.length > 1 ? "have" : "has"} cut off talks with you.`); } catch { /* no toast */ }
    }
    return loadPromises();
  }

  /* ---------- page entry points ---------- */
  const contexts = new Map();
  function pageMarkup(detail, options = {}) {
    if (options.real) {
      const id = detail?.player_id || detail?.id || "";
      if (options.signing) signingCtx.set(id, options.signing);
      return `<div class="ct-host" data-ct-host data-ct-real data-ct-player="${esc(id)}">${loadingMarkup("Opening talks")}</div>`;
    }
    const ctx = context(detail);
    contexts.set(ctx.id, ctx);
    const name = requestedState();
    const talks = sample(name, ctx);
    const ui = {tab: "offer", stance: talks.status === "before" ? "none" : "offer", view: "latest", draft: initialDraft(talks)};
    return `<div class="ct-host" data-ct-host data-ct-player="${esc(ctx.id)}" data-ct-state="${esc(name)}">${shell(talks, null, ui, ctx.teamLogo, false)}</div>`;
  }
  function attach(root) {
    root?.querySelectorAll?.("[data-ct-host]").forEach((el) => {
      if (el._ct || el._starting) return;
      if (el.hasAttribute("data-ct-real")) { el._starting = true; startReal(el); return; }
      const ctx = contexts.get(el.dataset.ctPlayer);
      if (!ctx) return;
      const fresh = sample(el.dataset.ctState || "before", ctx);
      let live;
      const handlers = demoHandlers(ctx, () => live.talks);
      el.innerHTML = "";
      live = mount(el, fresh, handlers, {id: ctx.id, logo: ctx.teamLogo});
      el._ct = live;
    });
  }

  // The page's "i" notes float over everything, beside their "i" and inside the window (the talks columns clip what
  // overflows them): one note at a time, drawn from the note's own hidden copy.
  if (typeof document !== "undefined" && document.addEventListener) {
    let floating = null;
    const hide = () => { floating?.remove(); floating = null; };
    const show = (icon) => {
      hide();
      const tip = icon.parentElement?.querySelector(".ss-info-tip");
      if (!tip) return;
      floating = document.createElement("div");
      floating.className = "ct-float-tip";
      floating.setAttribute("role", "tooltip");
      floating.innerHTML = tip.innerHTML;
      document.body.appendChild(floating);
      const box = icon.getBoundingClientRect(), width = floating.offsetWidth, height = floating.offsetHeight;
      const left = Math.max(12, Math.min(window.innerWidth - width - 12, box.left - 12));
      let top = box.bottom + 8;
      if (top + height > window.innerHeight - 12) top = Math.max(12, box.top - 8 - height);
      Object.assign(floating.style, {left: `${left}px`, top: `${top}px`});
    };
    const icon = (event) => event.target?.closest?.(".ct-info .g-info");
    document.addEventListener("mouseover", (event) => { const hit = icon(event); if (hit) show(hit); }, true);
    document.addEventListener("mouseout", (event) => { if (icon(event)) hide(); }, true);
    document.addEventListener("focusin", (event) => { const hit = icon(event); if (hit) show(hit); }, true);
    document.addEventListener("focusout", (event) => { if (icon(event)) hide(); }, true);
    document.addEventListener("click", hide, true);
  }

  globalThis.ContractTalks = Object.freeze({worthOf, onTerms, termsNote, termsShort, counterPayload, tableOf, shown(root) { root?.querySelectorAll?.("[data-ct-host]").forEach((host) => host._ctCheck?.()); }, demoEnabled, realFor, interestLevel, interestMarkup, rivalMarkup, promiseMark, promiseWarningMarkup, warningsMarkup, breakLine, loadPromises, afterTrade, setPromises(v) { promiseState = v || {}; }, pageMarkup, attach, mount, states: STATES, sample, landing, agencyFor, context, termsPayload, calendarLayout, calendarTable, fitCalendar, answerLine, domain, isCounterDraft, verdictOf, payrollChart, columnWheel, othersMeter, infoMark});
})();
