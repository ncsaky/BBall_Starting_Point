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
   through the main button; Escape closes More. Horizontal swipes navigate the player pages. Vertical input scrolls long columns (columnWheel).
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
  // OFFER-PROTO-1215: an extension offers the three shapes too when the server sends limits for them (each shape has
  // its own first-year limit under the hard cap, its own worth to him, and signs on that path: contract_ai
  // offer_contract_seasons). A season rises or falls by maxRaise of year one.
  const choosesPath = (t) => isFA(t) || ["rising", "declining"].some((p) => Object.keys(t.maxAavByPath?.[p] || {}).length > 0);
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
    const open = openYears(t), paths = choosesPath(t) ? ["rising", "flat", "declining"] : [defaultPath(t)];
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
    const head = effectiveHeadline(t) || (t.status === "before" ? {text: "Before your first conversation", tone: "accent"} : null);
    if (!head) return "";
    const tb = tableOf(t);
    const until = t.counter && tb.him === t.counter && t.counter.until ? (t.counter.untilDate && t.counter.untilDate === t.date ? "Today only" : `Good until ${t.counter.until}`) : "";
    const since = t.standingBid && tb.you === t.standingBid ? `since ${t.standingBid.since}` : "";
    // What each side's figure is (PASS1-1213): his live counter or his stated ask, your last offer or the one on the
    // table, each with its shape and salaries, how your last one landed with him, and when his counter runs out.
    const youWho = t.status === "signed" ? "You" : t.standingBid && tb.you === t.standingBid ? "Your offer on the table" : tb.you ? "Your last offer" : "Your offer";
    const himWho = t.status === "signed" ? "Signed" : t.counter && tb.him === t.counter ? "His counter" : t.marketAsk && tb.him === t.marketAsk ? "Market ask" : "His ask";
    const landed = tb.you === t.lastOffer && t.lastOffer?.lands && t.status !== "signed" ? LANDED[t.lastOffer.lands] || "" : "";
    // His counter can be put into the form with one press; the main button then takes it.
    const use = t.counter && tb.him === t.counter && can(t, "accept_counter") && !t.standingBid && t.status !== "waiting" && ui && !isCounterDraft(t, ui.draft)
      ? chip("data-ct-useterms", "Use his terms", "cx-use") : "";
    const market = (o) => Boolean(o) && o === t.marketAsk;
    const none = (cls) => (cls === "you" ? "None yet" : "Not asked yet");
    const side = (cls, who, o, extra = "", tone = "") => `<div class="ct-side is-${cls}"><span class="ct-who">${esc(who)}</span>${o ? `<b class="ct-fig"${market(o) ? ` title="His market ask, as the free-agent table shows it: what rival teams bid against. It moves each day; ask him what he wants from you."` : ""}>${esc(contract(o.aav, o.years))}</b><span class="ct-terms">${esc(market(o) ? "League-wide" : termsLine(t, o))}</span><span class="ct-sidemarks">${marksMarkup(promiseMarks(o))}${o.guaranteed === false ? marksMarkup(["Non-guaranteed"]) : ""}${extra ? `<span class="ct-until${tone ? ` is-${tone}` : ""}">${esc(extra)}</span>` : ""}</span>` : `<b class="ct-fig is-none">—</b><span class="ct-terms">${none(cls)}</span>`}</div>`;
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

  // The form starts from your own last offer (or the one on the table) and is otherwise empty (OFFER-PROTO-1215: no
  // salary or length comes from his range or his preferred length; his counter goes in only with "Use his terms").
  function initialDraft(t) {
    const o = t.standingBid || t.lastOffer || null;
    const path = o?.salary_path || o?.path || defaultPath(t);
    const mn = t.minutes || {};
    const minutes = o?.minutes ?? (Number.isFinite(Number(mn.now)) ? Math.max(mn.min ?? 10, Math.min(mn.max ?? 36, Math.round(mn.now / (mn.step || 2)) * (mn.step || 2))) : 28);
    return {aav: o ? Number(o.aav) : null, years: o ? Number(o.years) : null, promises: [...(o?.promises || [])], minutes, path, guaranteed: o ? o.guaranteed !== false : true, route: ""};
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
    return `<div class="ct-payroll set-roster-chart">${fn({seasons: p.seasons, rows: p.rows, capByYear: p.capByYear, payrollByYear: p.payrollByYear, scaleMaximum: p.scaleMaximum, colorPlayerIds: p.colorIds, markIds: {[p.changedId]: "is-new"}, room: true, fitRoom: true})}</div>`;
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
    const caps = globalThis.capNoteMarkup?.(q.cap_note) || "";   // PASS16
    return rows || locks ? `<span class="ct-sched-line">${rows}${locks}</span>${caps}` : caps;
  }
  const shortSeason = (s) => String(s || "").replace(/^\d{2}(\d{2})-(\d{2})$/, "$1-$2");
  // An extension's salary by year, worked out here (it is paid one way: his talks' path, flat for most). Seasons from
  // the season his new deal starts.
  // An extension's salaries by year, as the game writes them when he signs (cap_ledger.raise_schedule: each season
  // adds or loses the raise as a share of year one, rounded to the dollar).
  function localSched(t, d, start) {
    if (!Number.isFinite(start) || !(Number(d?.years) > 0)) return null;
    const raise = Number.isFinite(Number(t.maxRaise)) ? Number(t.maxRaise) : 0.08;
    const rate = {rising: raise, flat: 0, declining: -raise}[pathOf(t, d)] ?? 0;
    return {ok: true, schedule: Array.from({length: Number(d.years)}, (_, i) => ({season: `${start + i}-${String(start + i + 1).slice(2)}`,
      salary_millions: Math.round(Number(d.aav) * 1e6 * (1 + rate * i)) / 1e6}))};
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
  // The bar's button: send the offer (final when ticked). Pass 6.1: taking his counter is its own button beside his
  // counter (sides3), never this one; while his counter stands, sending is the quieter move, and a draft that is exactly
  // his counter is not sent as a new offer (it would be judged afresh): accept it instead.
  function mainMove(t, ui) {
    const waiting = t.status === "waiting", standing = Boolean(t.standingBid);
    if (waiting || standing) return {act: "send", label: ui.stance === "final" ? "Send final offer" : "Send offer", off: true};
    const d = ui.draft, cap = maxFor(t, d.years, d.path);
    const counter = acceptable(t), same = counter && isCounterDraft(t, d);
    const off = !hasDraft(d) || same || allOver(t) || (isFA(t) && ui.quote?.ok === false) || (cap != null && d.aav > cap + 1e-9) || !can(t, ui.stance === "final" ? "final_offer" : "offer");
    // With his counter standing, sending is a new offer judged afresh, not his counter (PASS1-1213 C2).
    return {act: "send", label: ui.stance === "final" ? "Send final offer" : counter ? "Send new offer" : "Send offer", off, counter, same};
  }
  const mainHint = (m) => (m.same ? "This is his counter: accept it beside his figure" : m.counter ? "Judged afresh, not his counter" : "");
  // More: the quieter moves of the moment, in a small menu.
  function moreItems(t, ui) {
    const items = [];
    const waiting = t.status === "waiting", standing = Boolean(t.standingBid);
    if (t.status === "before" && can(t, "open") && !allOver(t)) {
      items.push([`data-ct-open="ask" data-ct-cost title="${esc(ASK_COST_WORDS)}"`, "Ask his price"], ['data-ct-open="wait"', "Wait for his call"]);
    }
    // Pass 6.1: once talks are open, his price can be asked again (after his counter ran out, or a first time).
    if (canAskAgain(t)) items.push([`data-ct-act="ask" data-ct-cost title="${esc(ASK_COST_WORDS)}"`, t.ask || t.lapsed ? "Ask his price again" : "Ask his price"]);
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
      return `<section class="ct-col cx-offer is-signed" aria-label="The deal">${title("The deal")}<div class="cx-offer-body" data-ct-scroll>${b.deal}<div class="cx-row cx-payrow"><span class="cx-label">Payroll</span><div class="cx-field">${payrollMarkup(t)}</div></div></div></section>`;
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
    return `<section class="ct-col cx-offer${body ? "" : " is-empty"}" aria-label="Your offer">${title(t.status === "over" ? "Your move" : t.status === "before" ? "Draft offer" : "Your offer")}<div class="cx-offer-body" data-ct-scroll>${body}</div>${wide}${blocked}${bar}</section>`;
  }
  // The season his new deal starts: an extension's from his room, a free agent's the season being signed for.
  function startSeason(t, ui) {
    const raw = ui.startSeason || t.startSeason || "";
    const n = Number.parseInt(String(raw), 10);
    return Number.isFinite(n) ? n : NaN;
  }

  /* ---------- OFFER-PROTO-1215: the negotiation, laid out again ----------
     Left, the talks: one status line, relationship and patience, the two sides' figures and his latest words, then ONE
     area that holds the comparable contracts at the start and the offer editor once you have chosen how to open (a
     long-pill switch goes back and forth, with the conversation as a third view), and the action bar at its foot.
     Right, the consequences: the team's four-season payroll at full height (380 px), whose contracts end each season,
     then other offers and leverage. Nothing on screen comes from his private number: no range band, no preferred-length
     marks, no pre-filled salary or length, no live verdict. What he has actually said (his ask, his counter) is shown
     and plotted, and so is the largest amount the rules allow, with the rule. */
  // Pass 6.1: one view. The comparables and the offer are one panel (salary is set on the comparables plot), so the
  // switch only goes between the offer and the conversation, and shows only once something has been said.
  const O3_PANELS = [["offer", "Offer"], ["talk", "Conversation"]];
  const hasDraft = (d) => Number(d?.aav) > 0 && Number(d?.years) > 0;
  const meanOf = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
  // A contract's average a season (his rising ask is compared with signed deals by its average, never its first year).
  const avgOf = (o) => meanOf((o?.salaries || []).map(Number).filter((v) => Number.isFinite(v) && v > 0)) ?? (Number(o?.aav) || null);
  const lastName = (name) => { const parts = String(name || "").split(" ").filter(Boolean); const tail = parts.slice(-1)[0] || ""; return /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(tail) && parts.length > 1 ? parts.slice(-2).join(" ") : tail; };
  const seasonNext = (s) => { const y = Number.parseInt(String(s), 10); return Number.isFinite(y) ? `${y + 1}-${String(y + 2).slice(2)}` : ""; };
  const yearsOpen = (t, path) => Object.keys(t.maxAavByPath?.[path || defaultPath(t)] || {}).map(Number).filter(Number.isFinite);
  const entryState = (t, ui) => t.status === "before" && !ui.chosen;

  // The largest legal first-year salary and the rule that sets it: an extension's from the server's own sentence; a
  // free agent's from the way the game would pay that amount (a quote at the ceiling, asked once).
  function legalCeiling(t, ui) {
    const d = ui.draft || {}, years = Number(d.years) || null, path = d.path || defaultPath(t);
    const exact = (years ? maxFor(t, years, path) : null) ?? legalTop(t);
    if (!(exact > 0)) return null;
    // To the $0.1M step below (a $104.26M limit is $104.2M: the box and the server take no more, so it never reads $104.3M).
    const top = Math.floor(Number(exact) * 10 + 1e-6) / 10;
    const m = /:\s*(.+?)\.?$/.exec(String(t.limitNote || ""));
    const rule = m ? m[1] : isFA(t) ? String(ui.ceilingRule || "") : "";
    return {top, rule};
  }

  // His patience: five steps from Patient to Done; the mark sits where the server's coarse position puts it. Asking his
  // price costs 4 of his 100 points (contract_talks.ASK_COST): the meter shows that much while Ask is pointed at.
  function patience3(t) {
    const m = Math.max(0, Math.min(4, Number(t.mood) || 0));
    const spot = Number.isFinite(Number(t.moodAt)) ? Number(t.moodAt) : m * 20 + 10;
    const steps = MOODS.map((w, i) => `<i class="${i < m ? "is-used" : ""}${i === m ? " is-now" : ""}"></i>`).join("");
    return `<span class="o3-pat" role="img" aria-label="His patience: ${esc(MOODS[m])}, step ${m + 1} of 5"><span class="o3-pat-track">${steps}<em class="o3-pat-cost" style="left:${spot.toFixed(1)}%;--at:${spot.toFixed(1)}%"></em><b class="o3-pat-mark" style="left:${spot.toFixed(1)}%;--at:${spot.toFixed(1)}%"></b></span><b class="o3-pat-word" style="color:${MOOD_TEXT[m]}">${esc(MOODS[m])}</b></span>`;
  }
  // One row of standing facts: relationship (his agency on hover), patience, what he has told you matters most, other
  // teams' offers or interest and leverage. Labels in the small grey, values in the row size, no boxes.
  function facts3(t, logo) {
    const live = !(t.status === "signed" || (t.status === "over" && !(t.comeBack || []).length));
    const rel = t.relationship ? `<div class="o3-fact"${t.agency?.name ? ` title="${esc(`Represented by ${t.agency.name}`)}"` : ""}><span>Relationship</span><b><i class="o3-dot is-${REL_TONE[t.relationship] || "accent"}" aria-hidden="true"></i>${esc(t.relationship)}</b></div>` : "";
    const pat = live ? `<div class="o3-fact o3-fact--pat"><span>Patience</span>${patience3(t)}</div>` : "";
    // Only what he has said, strongest first, in words (never bars or the weights behind them).
    const known = (t.priorities || []).filter((p) => p.value != null).sort((a, b) => b.value - a.value);
    const told = known.length ? `<div class="o3-fact" title="He has told you these matter most to him, in that order"><span>Cares most about</span><b>${known.map((p) => esc(p.label)).join(", ")}</b></div>` : "";
    const context = live && !ended(t) && logo ? `${leverageMeter(t, null)}${othersMeter(t, logo)}` : "";
    // PASS14: one line saying why patience, the relationship or his price is not the usual one (only when it is stored).
    const why = t.why ? `<p class="o3-why">${esc(t.why)}</p>` : "";
    return rel || pat || told || context ? `<div class="o3-facts">${rel}${pat}${context}${told}</div>${why}` : why;
  }
  // One line: what is happening (only when there is something to say) and the next date.
  function status3(t) {
    const head = effectiveHeadline(t);
    const day = isFA(t) && t.market?.day ? `Market day ${t.market.day} of ${t.market.dayCount}` : "";
    // A signed deal has nothing left to wait for: no deadline under "Signed" (it read "Oct 20 window closes" after he
    // signed). Talks that are over keep theirs only while he may come back.
    const settled = t.status === "signed" || (t.status === "over" && !(t.comeBack || []).length);
    const when = settled ? "" : [day, whenLine(t)].filter(Boolean).join(" · ");
    const title = head ? `<h3 class="o3-state is-${esc(head.tone)}"><i aria-hidden="true"></i>${esc(head.text)}</h3>`
      : `<h3 class="o3-state is-quiet">${esc(t.kindLabel || (isFA(t) ? "Free agent" : "Extension"))}</h3>`;
    // The headline's own second sentence when it has one (the rule that blocks every length, "You keep his Bird rights").
    const sub = head?.sub ? `<p class="o3-sub o3-headsub">${esc(head.sub)}</p>` : "";
    return `<div class="o3-status">${title}${when ? `<span class="o3-when">${esc(when)}</span>` : ""}</div>${sub}`;
  }
  // His counter can be taken now: it stands, the server allows it, and no offer of yours is waiting for an answer.
  const acceptable = (t) => Boolean(t.counter) && can(t, "accept_counter") && !t.standingBid && t.status !== "waiting" && t.status !== "before";
  const ACCEPT_BUTTON = `<button type="button" class="ct-main cx-main o3-accept" data-ct-act="accept" title="Signs now on exactly his terms">Accept his counter</button>`;
  // Asking his price once talks are open (contract_talks.ask_allowed): only when the server offers the move.
  const canAskAgain = (t) => t.status === "open" && (t.moves || []).includes("ask") && !t.standingBid && !t.counter;
  const ASK_COST_WORDS = "Costs a little patience";
  // Where it stands: your offer and his figure, each with its terms, only once either exists. A free agent's market
  // ask (the free-agent table's, what rival teams bid against) is labelled as that, never as his own terms.
  function sides3(t, ui) {
    const tb = tableOf(t);
    // A counter that ran out: asking his price again is the way back to a figure (it costs the same patience as asking).
    // The line stands even with nothing else on the table (his own call's figure ran out before any offer of yours).
    const again = canAskAgain(t) ? chip(`data-ct-act="ask" data-ct-cost title="${esc(ASK_COST_WORDS)}"`, "Ask his price again", "o3-askagain") : "";
    const lapsed = t.lapsed && !t.counter ? `<p class="o3-sub o3-lapsed"><span>His counter of ${esc(contract(t.lapsed.aav, t.lapsed.years))} ran out on ${esc(t.lapsed.until)}.</span>${again}</p>` : "";
    if (!tb.you && !tb.him) return lapsed;
    const until = t.counter && tb.him === t.counter && t.counter.until ? (t.counter.untilDate && t.counter.untilDate === t.date ? "Today only" : `Good until ${t.counter.until}`) : "";
    const since = t.standingBid && tb.you === t.standingBid ? `On the table since ${t.standingBid.since}` : "";
    // No verdict on where your offer landed (OFFER-OPEN-1215: no hot/cold words; "lands" places it in his range).
    const landed = "";
    const youWho = t.status === "signed" ? "You" : t.standingBid && tb.you === t.standingBid ? "Your offer" : tb.you ? "Your last offer" : "Your offer";
    const market = Boolean(tb.him) && tb.him === t.marketAsk;
    const himWho = t.status === "signed" ? "Signed" : t.counter && tb.him === t.counter ? "His counter" : market ? "Market ask" : "His ask";
    // Pass 6.1: taking his counter is the page's one primary move while it stands, labelled the same in every kind of
    // talks (extension, his own free agency, the open market) and standing beside his counter's figure and terms.
    const use = acceptable(t) ? ACCEPT_BUTTON : "";
    const side = (cls, who, o, extra, tone = "") => `<div class="o3-side is-${cls}"><span class="o3-who">${esc(who)}</span>${o
      ? `<b class="o3-fig">${esc(contract(o.aav, o.years))}</b><span class="o3-terms">${esc(market && cls === "him" ? "What teams bid against, league-wide" : termsLine(t, o) || (Number(o.years) === 1 ? "One season" : ""))}</span>${marksMarkup([...promiseMarks(o), ...(o.guaranteed === false ? ["Non-guaranteed"] : [])])}${extra ? `<span class="o3-until${tone ? ` is-${tone}` : ""}">${esc(extra)}</span>` : ""}`
      : `<b class="o3-fig is-none">—</b><span class="o3-terms">${cls === "you" ? "None yet" : "Not asked yet"}</span>`}</div>`;
    return `<div class="o3-sides">${side("you", youWho, tb.you, since || landed, landed && !since ? (t.lastOffer.lands === "below" || t.lastOffer.lands === "low" ? "warn" : "ok") : "")}<div class="o3-gap">${tb.gap ? `<span>${esc(tb.gap)}</span>` : ""}${use}</div>${side("him", himWho, tb.him, until)}</div>${lapsed}`;
  }
  // His latest words, under the figures (the whole conversation is one press away).
  function quote3(t, ui) {
    if (ui.panel === "talk") return "";
    const last = [...(t.thread || [])].reverse().find((e) => e.kind === "agent" && e.text);
    return last ? `<p class="o3-quote">${esc(last.text)}</p>` : "";
  }
  // What he cares about: only what he has told you, strongest first, in words (never six bars, never the formula).
  function told3(t) {
    const known = (t.priorities || []).filter((p) => p.value != null).sort((a, b) => b.value - a.value);
    return known.length ? `<div class="o3-told"><span>He has told you</span><b>${known.map((p) => esc(p.label)).join(", ")}</b><em>matter most, in that order</em></div>` : "";
  }
  function tabs3(t, ui, offerLabel = "Offer") {
    const items = O3_PANELS.filter(([k]) => k !== "talk" || (t.thread || []).length).map(([k, label]) => [k, k === "offer" ? offerLabel : label]);
    if (items.length < 2) return "";
    const k = Math.max(0, items.findIndex(([key]) => key === ui.panel));
    const said = (t.thread || []).filter((e) => e.kind === "agent" || e.kind === "you").length;
    return `<div class="o3-tabs cx-seg ct-long" role="tablist" aria-label="Show" style="--n:${items.length};--k:${k}"><i class="ct-thumb"></i>${items.map(([key, label]) => `<button type="button" role="tab" data-ct-panel="${key}" aria-selected="${ui.panel === key}" tabindex="${ui.panel === key ? 0 : -1}">${esc(label)}${key === "talk" && said ? `<em>${said}</em>` : ""}</button>`).join("")}</div>`;
  }

  /* The offer editor (Pass 6.1, one view): the first-year salary typed exactly with the largest legal first year and
     its rule beside it, the comparables plot under it (the salary is set there too: click or drag along his row, or the
     arrow keys on your draft's mark), then years, salaries by year, raises and promises. Starts empty: no salary or
     length comes from his private numbers. */
  function domain3(t, ui) {
    const c = legalCeiling(t, ui);
    const lo = Math.max(0.5, Number(ui.payment?.salary?.min_millions) || 1);
    const seen = [c?.top, avgOf(t.ask), avgOf(t.counter), avgOf(t.lastOffer), Number(t.player?.salary), Number(ui.draft?.aav)].filter((v) => v > 0);
    const hi = Math.max(lo + 1, c?.top || 0, ...seen.map((v) => v * 1.08));
    return {lo, hi, at: (v) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)))};
  }
  function salary3(t, ui, off) {
    const d = ui.draft, dom = domain3(t, ui), c = legalCeiling(t, ui), has = Number(d.aav) > 0;
    const ceiling = c ? `<span class="o3-ceiling"><span>Largest legal</span> <b>${esc(money(c.top))}</b>${c.rule ? ` <em>${esc(c.rule.replace(/ of his current salary$/, " of now").replace(/ of the league's average salary$/, " of the league average"))}</em>` : ""}</span>` : "";
    return `<div class="o3-row o3-salary"><label class="o3-label" for="ctAav">First-year salary</label><div class="o3-field">
        <div class="o3-line"><span class="ct-box"><b>$</b><input id="ctAav" type="number" inputmode="decimal" step="0.1" min="${dom.lo.toFixed(1)}" max="${(c?.top ?? dom.hi).toFixed(1)}" value="${has ? Number(d.aav).toFixed(1) : ""}" placeholder="—" data-ct-aav ${off ? "disabled" : ""}><b>M</b></span>${ceiling}</div></div></div>`;
  }
  function years3(t, ui, off) {
    const d = ui.draft, open = yearsOpen(t, d.path);
    const most = open.length ? Math.max(...open) : 5;
    const buttons = [1, 2, 3, 4, 5].map((y) => {
      const legal = !open.length || open.includes(y), on = Number(d.years) === y;
      return `<button type="button" role="radio" data-ct-year="${y}" aria-checked="${on}" tabindex="${on || (!d.years && y === 1) ? 0 : -1}" ${off || !legal ? "disabled" : ""}${legal ? "" : ` title="${esc(`The rules allow at most ${most} ${most === 1 ? "season" : "seasons"} here`)}"`}>${y}</button>`;
    }).join("");
    return `<div class="o3-row"><span class="o3-label" id="ctYears">Years</span><div class="o3-field"><div class="ct-long cx-seg o3-years${d.years ? "" : " is-unset"}" data-ct-years style="--n:5;--k:${Math.max(0, (Number(d.years) || 1) - 1)}" role="radiogroup" aria-labelledby="ctYears"><i class="ct-thumb"></i>${buttons}</div>
        <label class="cx-check"><input type="checkbox" data-ct-guarcheck${d.guaranteed === false ? "" : " checked"} ${off ? "disabled" : ""}><span>Fully guaranteed</span></label></div></div>`;
  }
  // Raises: rising, flat or declining. A free agent's salaries come from the server's quote; an extension's follow the
  // extension raise (localSched), when the server sends a limit for each shape (choosesPath).
  function raises3(t, ui, off) {
    if (!choosesPath(t)) return `<div class="o3-row"><span class="o3-label">Raises</span><div class="o3-field"><span class="o3-plain">None: the same salary each season</span></div></div>`;
    const path = pathOf(t, ui.draft);
    const k = ["rising", "flat", "declining"].indexOf(path);
    return `<div class="o3-row"><span class="o3-label" id="ctRaises">Raises</span><div class="o3-field o3-paid"><div class="ct-long cx-seg o3-path" style="--n:3;--k:${Math.max(0, k)}" role="radiogroup" aria-labelledby="ctRaises"><i class="ct-thumb"></i>${[["rising", "Rising"], ["flat", "Flat"], ["declining", "Declining"]].map(([v, label]) => `<button type="button" role="radio" data-ct-path="${v}" aria-checked="${v === path}" tabindex="${v === path ? 0 : -1}" ${off ? "disabled" : ""}>${label}</button>`).join("")}</div>${isFA(t) ? routeField(ui, off) : ""}</div></div>`;
  }
  function promises3(t, d, off) {
    if (!(t.promises || []).length) return "";
    const mn = t.minutes || {now: 28, min: 10, max: 36, step: 2}, minutesOn = d.promises.includes("Minutes");
    const boxes = t.promises.map((pr) => `<label class="cx-check"><input type="checkbox" data-ct-promise="${esc(pr)}"${d.promises.includes(pr) ? " checked" : ""} ${off ? "disabled" : ""}><span>${esc(PROMISE_SHORT[pr] || pr)}</span></label>`).join("");
    const coach = Number.isFinite(Number(mn.coach)) && mn.coach > 0 ? ` title="The coach projects ${esc(Math.round(mn.coach))} minutes"` : "";
    const mins = t.promises.includes("Minutes") ? `<span class="cx-mins"${minutesOn ? "" : " hidden"}${coach}><input type="number" min="${mn.min}" max="${mn.max}" step="${mn.step}" value="${d.minutes}" data-ct-mins aria-label="Minutes a game promised" ${off ? "disabled" : ""}><span>min</span></span>` : "";
    return `<div class="o3-row"><span class="o3-label">Promises</span><div class="o3-field cx-promises">${boxes}${mins}</div></div>`;
  }
  const total3 = (d, sched) => {
    if (!hasDraft(d)) return "";
    const sum = sched?.ok && (sched.schedule || []).length === Number(d.years) ? sched.schedule.reduce((a, r) => a + Number(r.salary_millions || 0), 0) : d.aav * d.years;
    return `Total ${money(sum)}`;
  };
  function editor3(t, ui) {
    const d = ui.draft, off = t.status === "waiting" || Boolean(t.standingBid);
    const start = startSeason(t, ui);
    const q = isFA(t) ? ui.quote : localSched(t, d, start);
    const sched = hasDraft(d) ? schedMarkup(q) : "";
    return `<div class="o3-form${off ? " is-waiting" : ""}" data-ct-form>
      ${salary3(t, ui, off)}
      ${compare3()}
      ${years3(t, ui, off)}
      <div class="o3-row o3-byyear"><span class="o3-label">By year</span><div class="o3-field"><span class="ct-sched" data-ct-sched>${sched || `<span class="o3-plain is-dim">Choose a salary and a length</span>`}</span><span class="o3-total" data-ct-total>${esc(total3(d, q))}</span></div></div>
      ${raises3(t, ui, off)}
      ${promises3(t, d, off)}</div>`;
  }

  /* The comparables plot (Pass 6.1, one view): signed deals of players like him, average salary a season across and
     current OVR up. His own row, at his OVR, holds what he is paid now (or was, as a free agent), his ask or counter,
     your last offer, the largest legal salary (a dashed line) and your draft. Clicking the plot or dragging along his
     row sets your draft's salary (the arrow keys move it too): the salary moves, his OVR does not. Every mark is public:
     signed deals, what he has said, what you have offered, the rules. No band, no suggested salary. */
  function compare3() { return `<div class="o3-compare" data-o3-compare><div class="ct-loading" role="status"><i aria-hidden="true"></i><span>Finding signed deals like his</span></div></div>`; }
  function niceStep(span) { const raw = span / 4, mag = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw; }
  // The draft's first-year salary over its average a season (1 for one season or a flat deal; a rising or declining
  // deal moves by the talks' raise each season, as localSched and the server's schedule do). The plot is in averages
  // (signed deals are compared by their average), the box in first-year salary.
  function shapeRatio(t, d) {
    const years = Number(d?.years) || 0;
    const raise = Number.isFinite(Number(t.maxRaise)) ? Number(t.maxRaise) : 0.08;
    const rate = {rising: raise, flat: 0, declining: -raise}[pathOf(t, d)] ?? 0;
    return years < 2 || !rate ? 1 : 1 / meanOf(Array.from({length: years}, (_, i) => 1 + rate * i));
  }
  const PLOT = {L: 38, R: 14, T: 20, B: 22, SPAN: 8.5, HMAX: 360};
  const LANE_Y = {a1: -9, a2: -22, b1: 18, b2: 31};
  // Where everything on the plot sits, in the plot's own units (the drawing and the pointer read the same numbers).
  function plotModel(t, ui, data, width, height) {
    const rows = data?.comparables || [];
    const {L, R, T, B} = PLOT;
    const W = Math.max(280, Math.round(width || 440)), H = Math.max(96, Math.min(PLOT.HMAX, Math.round(height || 214)));
    const his = Number(data?.overall) || 0, y0 = his - PLOT.SPAN, y1 = his + PLOT.SPAN;
    const d = ui.draft || {}, c = legalCeiling(t, ui), ratio = shapeRatio(t, d), dom = domain3(t, ui);
    const off = t.status === "waiting" || Boolean(t.standingBid);
    const edit = !off && !ended(t);
    const tb = tableOf(t);
    const marks = [];
    const now = Number(t.player?.salary) || 0;
    if (now > 0) marks.push({k: "now", n: isFA(t) ? "Last deal" : "Now", v: now});
    if (tb.him) {
      const counter = Boolean(t.counter) && tb.him === t.counter;
      marks.push({k: counter ? "counter" : "ask", n: counter ? "His counter" : tb.him === t.marketAsk ? "Market ask" : "His ask", v: avgOf(tb.him), o: tb.him});
    }
    if (tb.you) marks.push({k: "last", n: t.standingBid && tb.you === t.standingBid ? "Your offer" : "Your last", v: avgOf(tb.you), o: tb.you});
    const draftV = edit && Number(d.aav) > 0 ? Number(d.aav) / ratio : null;
    const top = c ? c.top / ratio : null;
    // The scale follows the bulk of the deals (up to the 90th percentile), the legal maximum and the marks: never his
    // private numbers. A deal past it sits on the right edge as a small arrow, its figure in its hover.
    const pays = rows.map((r) => Number(r.annual_salary)).filter((v) => v > 0).sort((a, b) => a - b);
    const bulk = pays.length ? pays[Math.min(pays.length - 1, Math.floor(pays.length * 0.9))] : 0;
    const reach = Math.max(10, bulk, top || 0, draftV || 0, ...marks.map((m) => m.v || 0)) * 1.08;
    const step = niceStep(reach), xMax = Math.ceil(reach / step - 1e-9) * step;
    const X = (v) => L + (Math.max(0, Math.min(xMax, v)) / xMax) * (W - L - R);
    const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    const rowY = Y(his);
    const pts = rows.map((r, i) => { const v = Number(r.annual_salary); return {i, r, over: v > xMax, x: v > xMax ? W - R - 3 : X(v), y: Y(Number(r.overall))}; });
    // Labels on his row in lanes above and below it, never over one another: your draft's under its mark, his name at
    // the row's left end, the rest above (a second lane when two are close, then under).
    const lanes = {};
    const place = (text, x, order, align = "mid") => {
      const w = String(text).length * 6.4 + 4;
      const left = Math.max(L + 2, Math.min(W - R - w, align === "start" ? x : x - w / 2));
      for (const lane of order) {
        const used = lanes[lane] ||= [];
        if (!used.some(([a, b]) => left < b + 6 && left + w > a - 6)) { used.push([left, left + w]); return {lane, left, w, y: rowY + LANE_Y[lane]}; }
      }
      return null;   // no free lane: the mark goes unlabelled (its hover still names it) rather than printed over another
    };
    // The largest-legal line is named over its top end, in the strip above the deals (beside the OVR word), so no label
    // on his row can run into it; the click hint (right end, under his row) holds its place in its lane.
    let ceilLab = null;
    if (top != null && top <= xMax + 1e-9) {
      const x = X(top), w = 13 * 6.2;
      ceilLab = {x, w, left: Math.max(L, Math.min(W - R - w, x - w / 2)), y: 12};
    }
    // The click hint stands clear of the legal line: left of it when the line runs through its place.
    const hintW = 21 * 6.2, hintX = ceilLab && ceilLab.x > W - R - 10 - hintW ? Math.max(L + hintW + 8, ceilLab.x - 9) : W - R - 4;
    if (edit && !draftV) (lanes.b1 ||= []).push([hintX - hintW, hintX]);
    const shown = marks.filter((m) => m.v > 0).map((m) => ({...m, x: X(m.v)}));
    const draft = draftV ? {k: "draft", n: "Your draft", v: draftV, x: X(draftV)} : null;
    if (draft) draft.label = place(draft.n, draft.x, ["b1"]);
    const name = lastName(t.player?.name) || "Him";
    const nameLab = place(name, L + 4, ["a1", "b1"], "start");
    // His figure first, then his last salary, then your last offer (also in the figures above the plot); your last offer
    // under your draft's own mark goes unlabelled, the draft's label standing for both.
    const order = {counter: 0, ask: 0, now: 1, last: 2};
    [...shown].sort((a, b) => order[a.k] - order[b.k]).forEach((m) => {
      m.label = m.k === "last" && draft && Math.abs(m.x - draft.x) < 6 ? null : place(m.n, m.x, ["a1", "a2", "b1", "b2"]);
    });
    // The draft's legal range in the plot's unit; a drag never leaves the plot.
    const lo = dom.lo / ratio, hi = Math.min(top ?? dom.hi / ratio, xMax);
    return {W, H, L, R, T, B, his, y0, y1, xMax, step, X, Y, rowY, pts, marks: shown, draft, name, nameLab, top, ceilLab, ratio, lo, hi, edit, hintX, rule: c?.rule || "", topFirst: c?.top ?? null};
  }
  function plotSvg(t, ui, data, m) {
    const {W, H, L, R, T, B, X, Y, rowY} = m;
    const grid = [`<text class="o3-xlab" x="${L}" y="${H - 6}">$0</text>`];
    for (let v = m.step; v <= m.xMax + 1e-9; v += m.step) {
      const x = X(v), edge = x > W - R - 14;   // the last figure ends at the plot's edge instead of running past it
      grid.push(`<line class="o3-grid" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${T}" y2="${H - B}"/><text class="o3-xlab${edge ? " is-end" : ""}" x="${(edge ? W - 1 : x).toFixed(1)}" y="${H - 6}">$${Number(v.toFixed(1))}M</text>`);
    }
    const ys = [];
    // OVR figures every 2 points, every 4 on a short plot, never crowding his own row's figure.
    const every = ((H - T - B) / (m.y1 - m.y0)) * 2 < 15 ? 4 : 2;
    for (let v = Math.ceil(m.y0); v <= Math.floor(m.y1); v += 1) if (Math.round(v - m.his) % every === 0 && Math.abs(v - m.his) >= 1) ys.push(`<text class="o3-ylab" x="${L - 6}" y="${(Y(v) + 3.5).toFixed(1)}">${v}</text>`);
    ys.push(`<text class="o3-ylab is-his" x="${L - 6}" y="${(rowY + 3.5).toFixed(1)}">${esc(m.his.toFixed(1))}</text><text class="o3-axis" x="${L - 6}" y="12">OVR</text>`);
    const pts = m.pts.map((p) => {
      const r = p.r, label = esc(`${r.name}, ${r.team || ""}, age ${r.age}, ${r.overall} OVR, ${money(r.annual_salary)} a season, ${r.years_left} left`);
      const attrs = `tabindex="${p.i === 0 ? 0 : -1}" role="button" data-o3-pt="${p.i}" aria-label="${label}. Opens his card."`;
      if (p.over) return `<path class="o3-pt is-over${r.close ? " is-close" : ""}" d="M${(p.x - 4).toFixed(1)} ${(p.y - 4.5).toFixed(1)} l7 4.5 l-7 4.5 z" ${attrs}/>`;
      return `<circle class="o3-pt${r.close ? " is-close" : ""}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.2" ${attrs}/>`;
    }).join("");
    const lab = (cls, text, l) => (l ? `<text class="o3-lab ${cls}" x="${l.left.toFixed(1)}" y="${l.y.toFixed(1)}">${esc(text)}</text>` : "");
    const row = `<line class="o3-row-line" x1="${L}" x2="${W - R}" y1="${rowY.toFixed(1)}" y2="${rowY.toFixed(1)}"/>${lab("is-name", m.name, m.nameLab)}`;
    let ceil = "";
    if (m.ceilLab) {
      const {x, left, y} = m.ceilLab;
      ceil = `<line class="o3-ceil" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${T - 4}" y2="${H - B}"/><text class="o3-ceil-lab" x="${left.toFixed(1)}" y="${y}">Largest legal</text>`;
    }
    const qs = m.marks.map((k) => {
      const shape = k.k === "now" ? `<line x1="${k.x.toFixed(1)}" x2="${k.x.toFixed(1)}" y1="${(rowY - 6).toFixed(1)}" y2="${(rowY + 6).toFixed(1)}"/>` : `<circle cx="${k.x.toFixed(1)}" cy="${rowY.toFixed(1)}" r="5.5"/>`;
      return `<g class="o3-q is-${k.k}" data-o3-mark="${k.k}">${shape}</g>${lab(`is-${k.k}`, k.n, k.label)}`;
    }).join("");
    let handle = "", ghost = "";
    if (m.edit) {
      ghost = `<circle class="o3-ghost" cx="-40" cy="${rowY.toFixed(1)}" r="6.5" aria-hidden="true"/><text class="o3-ghost-lab" x="-40" y="${(rowY - 11).toFixed(1)}" aria-hidden="true"></text>`;
      if (m.draft) {
        const dv = m.draft, first = Number(ui.draft.aav);
        const text = Math.abs(dv.v - first) >= 0.05 ? `${money(first)} first year, ${money(dv.v)} a season on average` : `${money(first)} a season`;
        handle = `<g class="o3-q is-draft is-drag" data-o3-drag tabindex="0" role="slider" aria-orientation="horizontal" aria-label="Your draft's first-year salary, in millions" aria-valuemin="${(m.lo * m.ratio).toFixed(1)}" aria-valuemax="${(m.hi * m.ratio).toFixed(1)}" aria-valuenow="${first.toFixed(1)}" aria-valuetext="${esc(text)}"><circle class="o3-hit" cx="${dv.x.toFixed(1)}" cy="${rowY.toFixed(1)}" r="13"/><circle class="o3-grip" cx="${dv.x.toFixed(1)}" cy="${rowY.toFixed(1)}" r="6.5"/></g>${lab("is-draft", dv.n, dv.label)}`;
      }
    }
    const hint = m.edit && !m.draft ? `<text class="o3-hint" x="${m.hintX.toFixed(1)}" y="${(rowY + LANE_Y.b1).toFixed(1)}">Click to set a salary</text>` : "";
    const said = m.edit ? "Your draft sits on his row: click the plot or drag along his row to set its salary." : "";
    const geo = `data-ratio="${m.ratio.toFixed(4)}" data-lo="${m.lo.toFixed(2)}" data-hi="${m.hi.toFixed(2)}" data-xmax="${m.xMax}"${m.edit ? ' data-edit="1"' : ""}`;
    return `<svg class="o3-plot${m.edit ? " is-edit" : ""}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${geo} role="group" aria-label="${esc(`Signed contracts of players like him: average salary a season across, current OVR up. ${said}`.trim())}"><rect class="o3-hitbg" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}"/>${grid.join("")}${ys.join("")}${ceil}${row}${pts}${qs}${hint}${ghost}${handle}</svg>`;
  }
  function compsSvg(t, ui, data, width, height) { return plotSvg(t, ui, data, plotModel(t, ui, data, width, height)); }
  // One line over the plot (Pass 6.1): which deals these are, how they were chosen (the i), and the dots' key. Across is
  // the average salary a season at the coming season's cap: said in the i and in the plot's own label.
  const axisWords = (data) => `Across: each deal's average salary a season, adjusted to the ${shortSeason(data.start_season)} cap`;
  function compsHead(data) {
    const rows = data.comparables || [];
    const basis = infoMark([...(data.basis || []), axisWords(data)].map((line) => [null, line]), "o3-basis-info");
    const few = data.close_count < 3 ? `<span class="o3-few">${data.close_count ? `Only ${data.close_count} within 4 OVR of him` : "None within 4 OVR of him"}</span>` : "";
    const keys = rows.length ? `<span class="o3-legend"><span><i class="o3-key is-close"></i>Within 4 OVR</span><span><i class="o3-key"></i>Others</span></span>` : "";
    return `<div class="o3-compare-head"><span>${rows.length ? `${rows.length} signed ${rows.length === 1 ? "deal" : "deals"}: ${esc(String(data.position_group || "").toLowerCase())}, ages ${data.age - 3}–${data.age + 3}, last three seasons` : "No signed deals like his in the last three seasons"}</span>${few}${basis}${keys}</div>`;
  }
  // The whole comparables area as markup (the page draws the plot after measuring the room it has: fillCompare).
  function compsMarkup(t, ui, data, width, height) {
    if (!data) return compare3();
    return `${compsHead(data)}<div class="o3-plotbox">${compsSvg(t, ui, data, width, height)}</div>`;
  }
  // Hover words (one floating tip over the page, so no column edge clips them): a signed deal, or a mark on his row.
  function tipMarkup(r, data) {
    const role = r.minutes >= 28 ? "Starter minutes" : r.minutes >= 18 ? "Rotation minutes" : "Bench minutes";
    return `<b>${esc(r.name)}</b><span>${esc([r.team, `age ${r.age}`, `${r.overall} OVR`].filter(Boolean).join(" · "))}</span><span>${esc(`${role}, ${Math.round(r.minutes)} a game`)}</span><span>${esc(`${money(r.annual_salary)} a season, ${r.years_left} ${r.years_left === 1 ? "season" : "seasons"} left`)}</span><em>${esc(`Signed ${shortSeason(r.signed_season)}; the mean of its remaining salaries at the ${shortSeason(data.start_season)} cap`)}</em><span class="o3-tip-open">Click to open his card</span>`;
  }
  function markTip(t, ui, k, ratio = 1) {
    const d = ui.draft || {};
    const shape = (o) => [contract(o.aav, o.years), Number(o.years) > 1 ? String(PATH_WORD[pathOf(t, o)] || "").toLowerCase() : ""].filter(Boolean).join(" ");
    const avg = (v, first) => (Math.abs(Number(v) - Number(first)) >= 0.05 ? `<span>${esc(`${money(v)} a season on average`)}</span>` : "");
    if (k.k === "now") return `<b>${esc(k.n)}</b><span>${esc(isFA(t) ? `${money(k.v)} in his last season` : `${money(k.v)} this season`)}</span>`;
    if (k.k === "legal") {
      const c = legalCeiling(t, ui);
      return c ? `<b>Largest legal</b><span>${esc(`${money(c.top)} in the first year`)}</span>${avg(c.top / ratio, c.top)}${c.rule ? `<em>${esc(c.rule)}</em>` : ""}` : "";
    }
    if (k.k === "draft") return `<b>Your draft</b><span>${esc(Number(d.years) > 0 ? shape({aav: d.aav, years: d.years, path: d.path}) : `${money(d.aav)} in the first year`)}</span>${avg(k.v, d.aav)}${Number(d.years) > 0 ? "" : `<em>Choose a length below</em>`}`;
    if (k.k === "set") return `<b>${esc(`${money(k.first)} first-year salary`)}</b>${avg(k.v, k.first)}<em>Click to set your draft here</em>`;
    // His ask or counter, or your last offer: its own terms, its average, and (PASS1-1213, Noah Penda) the salary on
    // your draft's terms worth the same to him (a flat $16.7M is his rising $15.5M).
    const o = k.o;
    let here = "";
    if (o && hasDraft(d)) {
      const v = markAt(t, o, d);
      if (v != null && Math.abs(v - Number(o.aav)) >= 0.05) here = `<em>${esc(`On your draft's terms that is ${money(v)} ${pathOf(t, d) === "flat" ? "a season" : "in the first year"}.`)}</em>`;
    }
    return `<b>${esc(k.n)}</b><span>${esc(shape(o))}</span>${avg(k.v, o.aav)}${here}`;
  }

  // The plot's one floating tip (Pass 6.1): fixed over the page and kept inside the window, so neither the column's
  // edge nor the page's clips it; above the spot when there is room, else under it.
  let plotTipEl = null;
  function showPlotTip(html, at) {
    if (typeof document === "undefined" || !document.body || !html || !at) return;
    if (!plotTipEl || !plotTipEl.isConnected) {
      plotTipEl = document.createElement("div");
      plotTipEl.className = "ct-plot-tip";
      plotTipEl.setAttribute("role", "tooltip");
      document.body.appendChild(plotTipEl);
    }
    plotTipEl.innerHTML = html;
    plotTipEl.hidden = false;
    const w = plotTipEl.offsetWidth, h = plotTipEl.offsetHeight, pad = 10;
    const vw = globalThis.innerWidth || 1280, vh = globalThis.innerHeight || 720;
    const left = Math.max(pad, Math.min(vw - w - pad, (at.left + at.right) / 2 - w / 2));
    let top = at.top - h - 8;
    if (top < pad) top = Math.max(pad, Math.min(vh - h - pad, at.bottom + 8));
    plotTipEl.style.left = `${Math.round(left)}px`;
    plotTipEl.style.top = `${Math.round(top)}px`;
  }
  function hidePlotTip() { if (plotTipEl) plotTipEl.hidden = true; }
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("wheel", hidePlotTip, {passive: true, capture: true});

  // An extension he will not sign now: the rule's ceiling and the reason where the decision is made, the dates that
  // matter (never "next summer" for a player whose contract runs longer), and the moves left: wait, or explore a trade.
  function waitPanel3(t, ui) {
    const c = legalCeiling(t, ui);
    const cal = [...(t.calendar || [])].filter((x) => x.tone !== "today").sort((a, b) => a.at - b.at);
    const parse = (label) => { const m = /^([A-Z][a-z]{2} \d{1,2}(?:, \d{4})?)\s*(.*)$/.exec(String(label || "")); return m ? {date: m[1], what: m[2]} : {date: "", what: String(label || "")}; };
    const closes = cal.map((x) => parse(x.label)).find((x) => /window closes/i.test(x.what));
    const freeAgent = cal.map((x) => parse(x.label)).find((x) => /free agent/i.test(x.what));
    const start = ui.startSeason ? String(ui.startSeason) : "";
    const row = (label, value, note = "") => `<div class="o3-wrow"><span>${esc(label)}</span><b>${value}</b>${note ? `<em>${esc(note)}</em>` : ""}</div>`;
    const rows = [
      c ? row("Extension, signed today", `Up to ${esc(money(c.top))} a season`, c.rule) : "",
      birdRow(t, row),
      row("He expects", "More as a free agent", "He has not named a figure"),
      closes ? row("Extension window", `Closes ${esc(closes.date)}`, "") : "",
      freeAgent ? row("Free agent", esc(freeAgent.date), start ? `A new deal would start in ${shortSeason(start)}` : "") : "",
    ].join("");
    return `<div class="o3-wait">${rows}</div>`;
  }
  // PASS62: the other ceiling, beside the extension's: what his Bird rights allow once he is your free agent.
  function birdRow(t, row) {
    const b = t.birdNext;
    if (!b || !(Number(b.most) > 0)) return "";
    const rights = b.level === "full" ? "Full Bird rights" : b.level === "early" ? "Early Bird rights" : "Non-Bird rights";
    return row("Re-signed as your free agent", `Up to ${esc(money(b.most))} a season`, `${rights}, from ${shortSeason(b.season)}, unless a hard cap stops it`);
  }
  function over3(t, logo) {
    if (t.ending === "signed_elsewhere" && t.signedWith) {
      const sw = t.signedWith;
      return `<div class="ct-gone">${logo(sw.abbrev) ? `<img src="${esc(logo(sw.abbrev))}" alt="">` : ""}<strong>${esc(sw.name || sw.abbrev || "Another team")}</strong></div>`;
    }
    return t.comeBack?.length ? `<h4 class="o3-h">What would bring him back</h4><div class="ct-back">${t.comeBack.map((c, i) => `<div class="ct-back-row${c.met ? " is-met" : ""}" data-ct-back-row="${i}"><span class="ct-back-text"><strong>${esc(c.label)}</strong><span>${esc(c.now)}</span></span>${c.action ? chip(`data-ct-back="${i}"`, c.action.label) : ""}</div>`).join("")}</div>` : "";
  }

  // The action bar. At the start: the two ways to open, side by side, and waiting for his call as the quiet third.
  function bar3(t, ui) {
    const waitOnly = t.status === "over" && t.waitsForFreeAgency;
    if (waitOnly) return `<div class="cx-bar o3-bar" data-ct-bar><span class="cx-gap"></span><button type="button" class="ui-command cx-chip" data-o3-trade>Explore a trade</button></div>`;
    if (t.status === "over" || t.status === "signed") return "";
    if (t.status === "on-hold") {
      const ready = can(t, "reopen");
      return `<div class="cx-bar o3-bar" data-ct-bar><span class="cx-gap"></span>${ui.real ? `<button type="button" class="ct-main cx-main" data-ct-act="reopen" data-ct-main${ready ? "" : " disabled"}>${ready ? "Reopen talks" : `Reopen on ${esc(t.hold.until)}`}</button>`
        : `<button type="button" class="ct-main cx-main" data-ct-act="nextDay" data-ct-main>Reopen on ${esc(t.hold.until)}</button>`}</div>`;
    }
    if (entryState(t, ui)) {
      const opening = can(t, "open") && !allOver(t);
      const ask = opening ? `<button type="button" class="ct-main cx-main o3-ask" data-ct-open="ask"><span>Ask his price</span><em>costs patience</em></button>` : "";
      const wait = opening ? `<button type="button" class="ui-command cx-chip o3-waitbtn" data-ct-open="wait">Wait for his call</button>` : "";
      return `<div class="cx-bar o3-bar is-entry" data-ct-bar>${wait}<span class="cx-gap"></span>${ask}<button type="button" class="ct-main cx-main o3-first" data-ct-first${can(t, "offer") && !allOver(t) ? "" : " disabled"}><span>Make the first offer</span><em>before his</em></button></div>`;
    }
    // Pass 6.1: before talks, once you start a draft, asking his price and waiting for his call stay under More.
    const move = mainMove(t, ui), items = moreItems(t, ui);
    const off = t.status === "waiting" || Boolean(t.standingBid);
    const finalBox = can(t, "final_offer") && !off ? `<label class="cx-check cx-final"><input type="checkbox" data-ct-final${ui.stance === "final" ? " checked" : ""}><span>Make it final</span></label>` : "";
    const more = items.length ? `<div class="cx-more"><button type="button" class="ui-command cx-chip cx-morebtn" data-ct-more aria-haspopup="menu" aria-expanded="false">More<svg class="cx-chev" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="cx-menu" role="menu" hidden>${items.map(([attrs, label]) => `<button type="button" role="menuitem" class="cx-item" ${attrs}>${esc(label)}</button>`).join("")}</div></div>` : "";
    const note = off ? `<span class="o3-legal is-wait" data-o3-legal role="status">${esc(t.standingBid ? "Your offer is on the table" : answerLine(t))}</span>` : `<span class="o3-legal" data-o3-legal role="status">${esc(legal3(t, ui))}</span>`;
    const hint = mainHint(move);
    // While his counter stands, accepting it (beside his figure) is the primary move; sending a new offer is the quieter one.
    const cls = move.counter ? "ui-command cx-chip o3-send" : "ct-main cx-main";
    return `<div class="cx-bar o3-bar" data-ct-bar>${note}<span class="cx-gap"></span>${finalBox}${more}<button type="button" class="${cls}" data-ct-act="${move.act}" data-ct-main${move.off ? " disabled" : ""}${hint ? ` title="${esc(hint)}"` : ""}>${esc(move.label)}</button></div>`;
  }
  // Only what makes an offer impossible to send, never how he would take it.
  function legal3(t, ui) {
    const d = ui.draft;
    if (!hasDraft(d)) return "";
    const cap = maxFor(t, d.years, d.path);
    if (isFA(t) && ui.quote && ui.quote.ok === false) return ui.quote.message || "No legal way to pay this";
    if (cap != null && Number(d.aav) > cap + 1e-9) return `Over the largest legal first year (${money(cap)})`;
    return "";
  }

  function talks3(t, prev, ui, logo, typing, signed) {
    if (signed) {
      return `<section class="ct-col o3-talks is-signed" aria-label="The deal">${status3(t)}<div class="o3-body" data-ct-scroll><div class="ct-signed">${signed.centre}</div>${signed.morale}${signed.deal}</div></section>`;
    }
    const waitOnly = t.status === "over" && t.waitsForFreeAgency;
    const entry = entryState(t, ui);
    // Pass 6.1: one view. The offer and the comparables are one panel; the conversation is the other.
    const panel = !entry && ui.panel === "talk" ? "talk" : "offer";
    let body;
    if (panel === "talk") body = `<div class="ct-thread o3-thread" data-ct-thread>${threadMarkup(t, prev, logo, ui.view, typing) || `<p class="o3-plain is-dim">Nothing said yet.</p>`}</div>`;
    // Talks with no offer to make keep the comparables in view under what stands (read-only: no draft to set).
    else if (waitOnly) body = `${waitPanel3(t, ui)}${compare3()}`;
    else if (t.status === "over") body = `${over3(t, logo)}${compare3()}`;
    else if (t.status === "on-hold") {
      // The hold's reason is a stored key (stepped_away, patience), never shown as is (overnight check, Dec 15).
      const until = t.hold?.until ? ` until ${t.hold.until}` : " for now";
      const said = {stepped_away: "You stepped away. You can reopen talks any day.", patience: `He has stepped back from talks${until}.`}[t.hold?.reason];
      body = `<p class="o3-plain">${esc(said || "He has stepped back from talks for now.")}</p>${compare3()}`;
    }
    else body = editor3(t, ui);
    const tabs = entry ? "" : tabs3(t, {...ui, panel}, waitOnly || t.status === "over" ? "Decision" : t.status === "on-hold" ? "Status" : "Offer");
    const sub = "";
    return `<section class="ct-col o3-talks${entry ? " is-entry" : ""}" aria-label="The talks">
      ${status3(t)}${sub}${facts3(t, logo)}${sides3(t, ui)}${quote3(t, ui) || tabs ? `<div class="o3-said">${quote3(t, ui)}${tabs}</div>` : ""}
      <div class="o3-body o3-panel--${esc(panel)}" data-ct-scroll>${body}</div>
      <p class="ct-blocked cx-blocked" data-ct-blocked role="alert" hidden></p>${bar3(t, ui)}</section>`;
  }
  // The reason he waits, in the game's terms and with the ceiling, without implying when he leaves.
  function waitReason(t, ui) {
    const c = legalCeiling(t, ui);
    return c ? `The most an extension can pay him is ${money(c.top)} a season. He expects more as a free agent, so he will not extend now.` : String(t.assistant || "");
  }

  // Right column: the payroll for the four seasons from his new deal's first, at full height, then whose deals end.
  function pay3(t, ui, logo) {
    const fa = isFA(t) && ui.panels && !ended(t);
    const links = fa ? `<div class="o3-links">${chip('data-ct-tab="cap"', "Cap sheet")}${chip('data-ct-tab="other" title="Other ways to add him"', Number(ui.otherCount) > 0 ? `Other ways ${Number(ui.otherCount)}` : "Other ways")}</div>` : "";
    const chart = t.status === "signed" ? payBars(t.payroll) : "";
    return `<section class="ct-col o3-pay" aria-label="Payroll"><div class="o3-head"><h4 class="o3-h">${esc(`${myTeam()} payroll`.trim().replace(/^p/, "P"))}</h4>${links}</div>
      <div class="o3-pay-body" data-ct-scroll><div class="cx-payrow o3-payrow"${t.status === "signed" ? "" : " data-ct-live-payroll"}>${chart}</div><div class="o3-ends" data-o3-ends></div></div></section>
      <section class="ct-col o3-next" aria-label="Deals coming up" data-ct-scroll><div class="o3-room" data-payroll-room></div></section>`;
  }
  const myTeam = () => { try { return typeof userTeam === "function" ? String(userTeam() || "") : ""; } catch { return ""; } };
  const myColor = () => { try { return globalThis.PlayerStrip?.teamColor?.(myTeam()) || ""; } catch { return ""; } };
  // Whose contracts end each season (his own when the draft or deal ends there), options marked.
  function endsMarkup(p) {
    if (!p?.seasons?.length) return "";
    const cells = p.seasons.slice(0, 4).map((s) => {
      const next = seasonNext(s);
      const ending = p.rows.filter((r) => Number(r.salary_by_year?.[s]) > 0 && !(Number(r.salary_by_year?.[next]) > 0))
        .sort((a, b) => Number(b.salary_by_year[s]) - Number(a.salary_by_year[s]));
      const names = ending.map((r) => {
        const opt = String(r.option_by_year?.[s] || "");
        const mark = opt.includes("player") ? '<sup class="is-player">PO</sup>' : opt.includes("team") ? '<sup class="is-team">TO</sup>' : "";
        const words = opt ? ` (${opt.split("_").join(" ")})` : "";
        const title = `${r.name}: ${money(r.salary_by_year[s])} in ${s}, his last season${words}`;
        const cls = String(r.id) === String(p.changedId) ? ' class="is-him"' : "";
        return `<span${cls} data-tk-who="${esc(r.id)}" title="${esc(title)}">${esc(lastName(r.name))}${mark}</span>`;
      });
      // One name a line, in full; past six players the rest are counted in words and named on hover.
      const k = names.length > 6 ? 5 : names.length;
      const all = ending.map((r) => lastName(r.name)).join(", ");
      const rest = ending.slice(k).map((r) => lastName(r.name));
      const shown = names.slice(0, k).join(""), more = rest.length ? `<em title="${esc(`Also ending: ${rest.join(", ")}`)}">and ${rest.length} more</em>` : "";
      return `<div class="o3-end"${all ? ` title="${esc(`Last season under contract: ${all}`)}"` : ""}>${shown || `<i>—</i>`}${more}</div>`;
    }).join("");
    return `<div class="o3-ends-row" aria-label="Contracts in their last season"><span class="o3-ends-lab">Deals ending</span>${cells}</div>`;
  }

  function shell(t, prev, ui, logo, typing) {
    const signed = t.status === "signed" ? bannerMarkup(t) : null;
    // The banner's entrance plays when the deal is struck here, not each time the page is drawn again afterwards.
    if (signed && prev && prev.status !== "signed") signed.centre = signed.centre.replace('class="ct-banner ', 'class="ct-banner is-arriving ');
    const isWide = Boolean(ui.real && ui.panels && ui.tab !== "offer" && !ended(t));
    const wide = isFA(t) && ui.panels && !ended(t) ? `<div class="ct-wide cx-wide" data-ct-wide hidden></div>` : "";
    return `<div class="ct ct2 ct3 tk${isWide ? " is-wide" : ""}"${myColor() ? ` style="--t:${esc(myColor())}"` : ""} data-ct-status="${esc(t.status)}" data-ct-stage="${esc(t.stage || "")}"${ui.real && !isFA(t) ? " data-ct-nosim" : ""}>
      ${talks3(t, prev, ui, logo, typing, signed)}
      ${pay3(t, ui, logo)}${wide}</div>`;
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
  // OFFER-PROTO-1215: drafts and views kept across redraws of the page, and the comparables read once per player and day.
  const draftStore = new Map();
  const compsCache = new Map();
  const compsKey = (id, start, date) => `${flightKey(id)}:${start || ""}:${date || ""}`;
  const EMPTY_SCHED = `<span class="o3-plain is-dim">Choose a salary and a length</span>`;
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
    ask: {label: "Asking his price"},
  };

  /* ---------- mount ---------- */
  // Both the signing page (document capture) and talks (local bubble) sit inside
  // CardPages.wireStrip. Let that strip handle swipes and the wheel over short
  // columns. A long column keeps vertical input even at its ends, so momentum
  // after reaching the bottom of payroll can't turn the page.
  const SCROLLERS = "[data-ct-scroll], .ct-thread-body, .cx-wide, .cx-menu, [data-signing-view]";
  function columnWheel(ev, root) {
    if (ev.ctrlKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return false;
    const dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaMode === 2 ? ev.deltaY * 400 : ev.deltaY;
    let handled = false;
    for (let n = ev.target; n && n !== root; n = n.parentElement) {
      if (!n.matches?.(SCROLLERS) || n.scrollHeight <= n.clientHeight + 1) continue;
      if (!handled) {
        ev.stopPropagation();
        ev.preventDefault();
        handled = true;
      }
      const before = n.scrollTop;
      n.scrollTop = before + dy;
      if (n.scrollTop !== before) break;
    }
    return handled;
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
    document.addEventListener("wheel", (ev) => { const root = ev.target?.closest?.(".cx-sign"); if (root && columnWheel(ev, root)) markColumns(root); }, {passive: false, capture: true});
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
    const inst = {talks: null, panels: options.panels || null, ui: {tab: "offer", stance: "none", draft: null, view: "latest", real: Boolean(options.real), panels: Boolean(options.panels), touched: false, quote: null, routes: options.payment?.quote?.routes || [], startSeason: startOf(options.panels), panel: "offer", chosen: false, payment: options.payment || null, comps: null, ceilingRule: ""}, busy: false, quoteTimer: 0, quoteKey: "", sending: null};
    // The offer the payroll chart and the Cap and Other panels draw: the form's own terms (pass 4: the form is on screen
    // before the talks open too, so there is no separate guess at his preferred length).
    function panelDraft() {
      const d = inst.ui.draft;
      return {years: Number(d.years) || 1, aav: Number(d.aav) || 0, option: d.promises.includes("Player option") ? "player" : "none"};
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
      const ends = el.querySelector("[data-o3-ends]"), box = el.querySelector("[data-ct-live-payroll]"), room = el.querySelector("[data-payroll-room]");
      const t = inst.talks, id = options.id || t?.player?.id;
      if (!box) { if (ends) ends.innerHTML = t?.payroll ? endsMarkup(t.payroll) : ""; if (room) globalThis.PayrollRoom?.follow(room, {playerId: id, draft: null}); return; }
      let base = null;
      try { base = typeof options.payroll === "function" ? options.payroll(t) : null; } catch { base = null; }
      const start = Number.parseInt(String(inst.ui.startSeason || base?.seasons?.[0] || ""), 10);
      if (!base || !Number.isFinite(start)) { box.hidden = true; box.innerHTML = ""; if (ends) ends.innerHTML = ""; return; }
      box.hidden = false;
      // No draft yet: the payroll as it stands. A draft goes in on its own terms (a free agent's salaries come from the
      // quote when it is for these terms: rising, flat or declining).
      const d = panelDraft(), q = inst.ui.quote, drafted = hasDraft(inst.ui.draft);
      const sched = isFA(t) ? (q?.ok && (q.schedule || []).length === d.years ? q.schedule : null)
        : drafted ? localSched(t, {...inst.ui.draft, aav: d.aav, years: d.years}, start)?.schedule || null : null;
      const shown = drafted ? withDeal(base, {name: t.player.name, start, years: d.years, aav: d.aav, schedule: sched, option: d.option}) : base;
      box.innerHTML = payBars(shown, drafted ? base : null);
      if (ends) ends.innerHTML = endsMarkup(shown);
      // What this draft leaves for the next contract (PASS61-MONEY), drawn beside the payroll by payroll-room.js.
      globalThis.PayrollRoom?.follow(el.querySelector("[data-payroll-room]"), {playerId: id, draft: drafted ? {aav: d.aav, years: d.years, salary_path: inst.ui.draft.path || "", option: d.option} : null});
    }
    // One player's money through the four seasons: pointing at a block, or at his name under the chart, dims the rest.
    function lightPay(ev) {
      const pay = el.querySelector(".o3-pay");
      if (!pay) return;
      const who = ev.type === "pointerleave" ? null : ev.target?.closest?.(".o3-pay [data-tk-who]")?.dataset.tkWho || null;
      if ((pay.dataset.lit || null) === who) return;
      if (who) pay.dataset.lit = who; else delete pay.dataset.lit;
      pay.querySelectorAll("[data-tk-who]").forEach((n) => n.classList.toggle("is-lit", n.dataset.tkWho === who));
    }
    // The comparables plot, drawn when its data is here (read once per player and day) in the room the column leaves it:
    // its line above and its key below are laid out first, then the plot fills what is left (Pass 6.1, one view). Your
    // draft's mark follows the form.
    function fillCompare() {
      const box = el.querySelector("[data-o3-compare]");
      if (!box) return;
      const key = compsKey(options.id || inst.talks?.player?.id, inst.ui.startSeason, inst.talks?.date);
      // The deals shown belong to one key (player, first season, date): a new first season looks them up again.
      if (inst.ui.comps && inst.ui.compsKey !== key) inst.ui.comps = null;
      if (!inst.ui.comps && compsCache.has(key)) { inst.ui.comps = compsCache.get(key); inst.ui.compsKey = key; }
      if (!inst.ui.comps) {
        if (inst.compsFailed === key) { box.innerHTML = `<p class="o3-plain is-dim">Comparable deals could not be loaded.</p>`; return; }
        loadComps(key); return;
      }
      // While your draft's mark is being dragged the plot is not drawn again under the pointer; the mark moves itself.
      if (inst.dragging) return;
      hidePlotTip();
      const t = inst.talks, ui = inst.ui, data = ui.comps;
      box.innerHTML = `${compsHead(data)}<div class="o3-plotbox"></div>`;
      const pb = box.querySelector(".o3-plotbox");
      const w = pb?.clientWidth || box.clientWidth || 440, h = pb?.clientHeight || 180;
      const model = plotModel(t, ui, data, w, h);
      if (pb) pb.innerHTML = plotSvg(t, ui, data, model);
      box._plot = {model, w, h};
      watchPlot(box);
      if (inst.refocusDrag) { inst.refocusDrag = false; box.querySelector("[data-o3-drag]")?.focus({preventScroll: true}); }
    }
    // The plot is drawn again when its room changes (the window, a line above it coming or going).
    function watchPlot(box) {
      if (typeof ResizeObserver !== "function" || inst.plotBox === box) return;
      inst.plotRO?.disconnect();
      inst.plotBox = box;
      inst.plotRO = new ResizeObserver(() => {
        const pb = box.querySelector(".o3-plotbox"), was = box._plot;
        if (!pb || !was || inst.dragging || !box.isConnected || !pb.clientWidth) return;
        if (Math.abs(pb.clientWidth - was.w) > 2 || Math.abs(pb.clientHeight - was.h) > 2) requestAnimationFrame(() => { if (box.isConnected && !inst.dragging) fillCompare(); });
      });
      inst.plotRO.observe(box);
    }
    // The plot as drawn now, and a pointer in its own units.
    const curPlot = () => { const box = el.querySelector("[data-o3-compare]"), svg = box?.querySelector("svg.o3-plot"); return svg && box._plot ? {box, svg, m: box._plot.model} : null; };
    function pointerIn(p, ev) {
      const r = p.svg.getBoundingClientRect?.();
      if (!r?.width || !r?.height) return null;
      return {...p, r, x: (ev.clientX - r.left) * (p.m.W / r.width), y: (ev.clientY - r.top) * (p.m.H / r.height)};
    }
    // A spot in the plot, as a box on the screen (for the floating tip).
    const screenBox = (p, x, y, pad = 6) => { const kx = p.r.width / p.m.W, ky = p.r.height / p.m.H; return {left: p.r.left + x * kx - pad, right: p.r.left + x * kx + pad, top: p.r.top + y * ky - pad, bottom: p.r.top + y * ky + pad}; };
    // The deals under the pointer: the nearest within 7 px, with any drawn within 3 px of it (they share the tip).
    function dealsAt(m, x, y) {
      const near = m.pts.map((q) => ({q, d: Math.hypot(q.x - x, q.y - y)})).filter((h) => h.d <= 7).sort((a, b) => a.d - b.d);
      if (!near.length) return [];
      const first = near[0].q;
      return [first, ...m.pts.filter((q) => q !== first && Math.hypot(q.x - first.x, q.y - first.y) <= 3)];
    }
    // A mark on his row under the pointer, or the legal line.
    function markUnder(m, x, y) {
      if (m.draft && Math.abs(m.draft.x - x) <= 9 && Math.abs(m.rowY - y) <= 10) return m.draft;
      const hit = m.marks.filter((k) => Math.abs(k.x - x) <= 7 && Math.abs(m.rowY - y) <= 9).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
      if (hit) return hit;
      if (m.top != null && m.top <= m.xMax && Math.abs(m.X(m.top) - x) <= 4 && y >= m.T && y <= m.H - m.B) return {k: "legal", n: "Largest legal", v: m.top, x: m.X(m.top)};
      return null;
    }
    const plotValue = (m, x) => ((Math.max(m.L, Math.min(m.W - m.R, x)) - m.L) / (m.W - m.L - m.R)) * m.xMax;
    const inArea = (m, x, y) => x >= m.L - 6 && x <= m.W - m.R + 6 && y >= m.T - 6 && y <= m.H - m.B + 6;
    function dealTip(deals) {
      const data = inst.ui.comps, first = deals[0];
      const more = deals.slice(1, 4).map((q) => `${q.r.name} (${money(q.r.annual_salary)}, ${q.r.overall} OVR)`);
      return `${tipMarkup(first.r, data)}${more.length ? `<span class="o3-tip-more">${esc(`Also here: ${more.join("; ")}${deals.length > 4 ? `; ${deals.length - 4} more` : ""}`)}</span>` : ""}`;
    }
    // The deal the tip speaks of is lit (the nearest within reach, not only the one exactly under the pointer).
    function lightDeal(svg, q) {
      svg.querySelectorAll(".o3-pt.is-on").forEach((n) => { if (!q || n.dataset.o3Pt !== String(q.i)) n.classList.remove("is-on"); });
      if (q) svg.querySelector(`[data-o3-pt="${q.i}"]`)?.classList.add("is-on");
    }
    function ghostAt(svg, m, v) {
      const g = svg.querySelector(".o3-ghost"), lab = svg.querySelector(".o3-ghost-lab");
      if (!g) return;
      if (v == null) { g.classList.remove("is-on"); lab?.classList.remove("is-on"); return; }
      const x = m.X(v);
      g.setAttribute("cx", x.toFixed(1)); g.classList.add("is-on");
      if (lab) { lab.textContent = money(Math.round(v * m.ratio * 10) / 10); lab.setAttribute("x", x.toFixed(1)); lab.classList.add("is-on"); }
    }
    // Hover: a deal's words, a mark's words, or (where a click would set your draft) a ghost of the mark with its salary.
    function plotHover(ev) {
      if (inst.dragging || !ev.target?.closest?.("svg.o3-plot")) return;
      const q = curPlot(), p = q && pointerIn(q, ev);
      if (!p) return;
      const {m} = p, deals = dealsAt(m, p.x, p.y);
      p.svg.classList.toggle("is-on-deal", deals.length > 0);
      lightDeal(p.svg, deals[0]);
      if (deals.length) { ghostAt(p.svg, m, null); showPlotTip(dealTip(deals), screenBox(p, deals[0].x, deals[0].y)); return; }
      const mark = markUnder(m, p.x, p.y);
      if (mark) { ghostAt(p.svg, m, null); showPlotTip(markTip(inst.talks, inst.ui, mark, m.ratio), screenBox(p, mark.x, mark.k === "legal" ? p.y : m.rowY)); return; }
      hidePlotTip();
      ghostAt(p.svg, m, m.edit && !inst.sending && inArea(m, p.x, p.y) ? Math.max(m.lo, Math.min(m.hi, plotValue(m, p.x))) : null);
    }
    function openDeal(i) {
      const r = inst.ui.comps?.comparables?.[i];
      if (!r?.player_id) return;
      hidePlotTip();
      saveDraft();
      Promise.resolve().then(() => globalThis.dashboardPlayerCard?.(r.player_id)).catch((e) => say(e?.message || "His card could not open."));
    }
    // Your draft's salary from the plot (a value in its unit: the average a season), to the $0.1M first-year salary the
    // box holds, inside the legal range. While dragging, the mark moves at once and the rest follows once a frame.
    function setPlotSalary(v) {
      const q = curPlot(), d = inst.ui.draft;
      if (!q || !d || !q.m.edit || inst.sending || ended(inst.talks)) return;
      const {m} = q, x = Math.max(m.lo, Math.min(m.hi, v));
      d.aav = Math.round(x * m.ratio * 10) / 10;
      inst.ui.touched = true;
      if (!inst.dragging) { update(); return; }
      placeDraft(q, d.aav / m.ratio);
      scheduleUpdate();
    }
    function placeDraft(q, v) {
      const {svg, m} = q, x = m.X(v), g = svg.querySelector("[data-o3-drag]"), first = Number(inst.ui.draft.aav);
      g?.querySelectorAll("circle").forEach((c) => c.setAttribute("cx", x.toFixed(1)));
      const lab = svg.querySelector(".o3-lab.is-draft");
      if (lab && m.draft?.label) lab.setAttribute("x", Math.max(m.L + 2, Math.min(m.W - m.R - m.draft.label.w, x - m.draft.label.w / 2)).toFixed(1));
      g?.setAttribute("aria-valuenow", first.toFixed(1));
      g?.setAttribute("aria-valuetext", Math.abs(v - first) >= 0.05 ? `${money(first)} first year, ${money(v)} a season on average` : `${money(first)} a season`);
    }
    function scheduleUpdate() {
      if (inst.updateFrame) return;
      inst.updateFrame = -1;
      const run = () => { inst.updateFrame = 0; update(); };
      const id = typeof requestAnimationFrame === "function" ? requestAnimationFrame(run) : (run(), 0);
      if (inst.updateFrame === -1) inst.updateFrame = id;
    }
    // Press on the plot: on a deal, its card opens on release (click); anywhere else in an editable plot, your draft
    // goes there and follows the pointer until release. Only the salary moves: the mark stays on his row.
    function plotPress(ev) {
      if (ev.button > 0 || !ev.target?.closest?.("svg.o3-plot")) return;
      const q = curPlot(), p = q && pointerIn(q, ev);
      inst.press = null;
      if (!p) return;
      if (dealsAt(p.m, p.x, p.y).length) { inst.press = "deal"; return; }
      if (!p.m.edit || inst.sending || !inArea(p.m, p.x, p.y)) return;
      ev.preventDefault();
      inst.press = "drag";
      hidePlotTip();
      setPlotSalary(plotValue(p.m, p.x));   // drawn again with your mark where you pressed
      inst.dragging = true;
      el.querySelector("svg.o3-plot")?.classList.add("is-dragging");
      const follow = (e) => { const c = curPlot(), pp = c && pointerIn(c, e); if (pp) setPlotSalary(plotValue(pp.m, pp.x)); };
      const end = () => {
        globalThis.removeEventListener?.("pointermove", follow);
        globalThis.removeEventListener?.("pointerup", end);
        globalThis.removeEventListener?.("pointercancel", end);
        if (!inst.dragging) return;
        inst.dragging = false;
        update();   // the form, the payroll and the plot settle on the figure the form really holds
      };
      globalThis.addEventListener?.("pointermove", follow);
      globalThis.addEventListener?.("pointerup", end);
      globalThis.addEventListener?.("pointercancel", end);
    }
    // Keys: your draft's mark moves by $0.1M (Shift or the Page keys $1M; Home and End the ends of its legal range);
    // a deal opens with Enter, and the arrows go from deal to deal (one stop in the tab order for all of them).
    function plotKey(ev) {
      const handle = ev.target?.closest?.("[data-o3-drag]");
      if (handle) {
        const step = {ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1, PageUp: 1, PageDown: -1}[ev.key];
        if (step == null && ev.key !== "Home" && ev.key !== "End") return false;
        ev.preventDefault();
        const q = curPlot();
        if (!q) return true;
        const {m} = q, held = Number(inst.ui.draft?.aav) || 0;
        const first = ev.key === "Home" ? m.lo * m.ratio : ev.key === "End" ? m.hi * m.ratio : held + step * (ev.shiftKey && Math.abs(step) < 1 ? 10 : 1);
        // The handle keeps the focus through the redraw, only when the salary really moved (a sent or ended talk does not).
        const before = Number(inst.ui.draft?.aav);
        inst.refocusDrag = true;
        setPlotSalary(first / m.ratio);
        if (Number(inst.ui.draft?.aav) === before) inst.refocusDrag = false;
        return true;
      }
      const pt = ev.target?.closest?.("[data-o3-pt]");
      if (!pt) return false;
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openDeal(Number(pt.dataset.o3Pt)); return true; }
      const dir = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[ev.key];
      if (!dir && ev.key !== "Home" && ev.key !== "End") return false;
      ev.preventDefault();
      const all = [...(pt.ownerSVGElement || pt.parentNode).querySelectorAll("[data-o3-pt]")];
      let i = all.indexOf(pt);
      i = ev.key === "Home" ? 0 : ev.key === "End" ? all.length - 1 : Math.max(0, Math.min(all.length - 1, i + dir));
      all.forEach((n, j) => n.setAttribute("tabindex", j === i ? "0" : "-1"));
      all[i]?.focus();
      return true;
    }
    function plotFocus(ev) {
      const q = curPlot();
      if (!q) return;
      const pt = ev.target?.closest?.("[data-o3-pt]");
      if (pt) { const p = q.m.pts[Number(pt.dataset.o3Pt)]; if (p) showPlotTip(dealTip([p]), pt.getBoundingClientRect()); return; }
      const h = ev.target?.closest?.("[data-o3-drag]");
      if (h && q.m.draft) showPlotTip(markTip(inst.talks, inst.ui, {...q.m.draft, v: Number(inst.ui.draft.aav) / q.m.ratio}, q.m.ratio), (h.querySelector(".o3-grip") || h).getBoundingClientRect());
    }
    async function loadComps(key) {
      if (inst.compsAsked === key || typeof options.comparables !== "function") {
        if (typeof options.comparables !== "function") { const box = el.querySelector("[data-o3-compare]"); if (box) box.innerHTML = `<p class="o3-plain is-dim">Comparable deals show in the game.</p>`; }
        return;
      }
      inst.compsAsked = key;   // one request per key; a blocked or failed answer says so instead of spinning on
      let data = null;
      try { data = await options.comparables(inst.ui.startSeason); } catch { data = null; }
      if (data && data.status !== "blocked") {
        compsCache.set(key, data);
        const now = compsKey(options.id || inst.talks?.player?.id, inst.ui.startSeason, inst.talks?.date);
        if (now === key) { inst.ui.comps = data; inst.ui.compsKey = key; }
      } else {
        inst.compsFailed = key;
      }
      if (inst.compsAsked === key) inst.compsAsked = null;
      fillCompare();
    }
    // A free agent's ceiling is named by the way the game would pay it: one quote at the ceiling, asked once.
    async function ensureCeiling() {
      const t = inst.talks;
      if (!t || !isFA(t) || inst.ui.ceilingRule || inst.ceilingAsked || !options.quote) return;
      const top = legalTop(t);
      if (!(top > 0)) return;
      inst.ceilingAsked = true;
      const years = Math.min(...(yearsOpen(t, defaultPath(t)).length ? yearsOpen(t, defaultPath(t)) : [1]));
      try {
        const q = await options.quote({aav: top, years, promises: [], path: defaultPath(t), guaranteed: true, route: ""});
        if (q?.ok && q.label) {
          inst.ui.ceilingRule = q.label;
          const c = el.querySelector(".o3-ceiling");
          if (c && !c.querySelector("em")) c.insertAdjacentHTML("beforeend", ` <em>${esc(q.label)}</em>`);
        }
      } catch { /* the amount shows without its rule */ }
    }
    // The draft and the chosen view survive a redraw of the page (Home's refresh rebuilds it): kept per player, stage and day.
    const draftKey = (t) => `${flightKey(options.id || t?.player?.id || "")}:${t?.stage || ""}:${t?.date || ""}`;
    function saveDraft() {
      const t = inst.talks;
      if (t) draftStore.set(draftKey(t), clone({draft: inst.ui.draft, chosen: inst.ui.chosen, panel: inst.ui.panel, stance: inst.ui.stance}));
    }
    function restoreDraft(t) {
      const kept = draftStore.get(draftKey(t));
      if (kept) Object.assign(inst.ui, clone(kept));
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
      g.freeAgencyWireSignAndTradeTerms?.(box);
      box.querySelector("[data-fa-snt-check]")?.addEventListener("click", after(() => g.freeAgencySignAndTrade?.(cand, "check")));
      box.querySelector("[data-fa-snt-submit]")?.addEventListener("click", after(() => g.freeAgencySignAndTrade?.(cand, "submit")));
    }
    // Pricing the draft: the quote says what is legal and how it is paid, never whether he accepts. Debounced.
    function quoteTerms() { const d = inst.ui.draft; return {aav: d.aav, years: d.years, promises: [...d.promises], path: d.path, guaranteed: d.guaranteed, route: d.route, ...(d.promises.includes("Minutes") ? {minutes: d.minutes} : {})}; }
    function paintQuote() {
      const ui = inst.ui;
      const sched = el.querySelector("[data-ct-sched]");
      if (sched && isFA(inst.talks)) sched.innerHTML = hasDraft(ui.draft) ? schedMarkup(ui.quote) || EMPTY_SCHED : EMPTY_SCHED;
      const total = el.querySelector("[data-ct-total]"); if (total && isFA(inst.talks)) total.textContent = total3(ui.draft, ui.quote);
      const field = el.querySelector("[data-ct-routefield]");
      if (field && !field.contains(document.activeElement)) { const off = el.querySelector("[data-ct-route]")?.disabled; field.outerHTML = routeField(ui, off); }
      refreshBar();
      fillPayroll();
      if (ui.panels && ui.tab !== "offer") fillWide();
      fillCompare();
    }
    function requestQuote(now) {
      if (!options.quote || !inst.talks || !isFA(inst.talks)) return;
      clearTimeout(inst.quoteTimer);
      if (!hasDraft(inst.ui.draft)) { inst.ui.quote = null; inst.quoteKey = ""; return; }
      const run = async () => {
        const terms = quoteTerms(), key = JSON.stringify(terms);
        if (key === inst.quoteKey && inst.ui.quote) return;
        inst.quoteKey = key;
        try {
          const q = await options.quote(terms);
          if (q && key === inst.quoteKey) { inst.ui.quote = q; if (q.routes?.length) inst.ui.routes = q.routes; paintQuote(); el.querySelector(".o3-byyear")?.classList.remove("is-pending"); }
        } catch { /* the schedule line stays as it was */ }
      };
      if (now) run(); else inst.quoteTimer = setTimeout(run, 250);
    }
    const seed = (t) => {
      inst.ui.draft = initialDraft(t);
      inst.ui.stance = t.status === "before" ? "none" : "offer";
      inst.ui.chosen = t.status !== "before";
      inst.ui.panel = "offer";
      restoreDraft(t);
      if (inst.ui.panel !== "talk") inst.ui.panel = "offer";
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
      fillCompare();
      markScrollers();
      ensureCeiling();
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
      ct.querySelectorAll(".o3-form input, .o3-form select, .o3-form button, .o3-bar button, .o3-sides button, .o3-lapsed button, [data-ct-open], [data-ct-first]").forEach((n) => { if (!n.disabled) { n.disabled = true; held.push(n); } });
      // The main button says what was sent (a move from More too, whose menu has closed); accepting his counter shows on
      // its own button beside his figure, and an opening on its own button.
      const main = ct.querySelector("[data-ct-main]");
      const btn = f.act === "accept" ? (ct.querySelector('.o3-sides [data-ct-act="accept"]') || main) : f.act ? (main || ct.querySelector(`[data-ct-act="${f.act}"]`)) : f.open ? ct.querySelector(`[data-ct-open="${f.open}"]`) : null;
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
      inst.carry = null;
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
      inst.carry = null;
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
      if (payment) inst.ui.payment = payment;
      if (next.stage !== prev.stage) {
        const final = prev.status === "before" && inst.ui.stance === "final";
        seed(next);
        if (final && can(next, "final_offer")) inst.ui.stance = "final";
        inst.ui.view = "latest";
        if (fresh) { inst.ui.quote = null; inst.quoteKey = ""; }
        // Pass 6.1: asking his price (or opening talks) keeps the draft you were writing; it is still yours to send.
        if (inst.carry && next.status === "open" && !next.standingBid) { inst.ui.draft = inst.carry; inst.ui.touched = true; saveDraft(); }
      }
      inst.carry = null;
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
      redrawTerms(`[data-ct-year="${ui.draft.years}"]`);
    }
    el.addEventListener("click", (ev) => {
      // A press that began on a comparable deal opens his card on release.
      const press = inst.press;
      inst.press = null;
      if (press === "deal" && ev.target?.closest?.("svg.o3-plot")) { const q = curPlot(), p = q && pointerIn(q, ev), deals = p ? dealsAt(p.m, p.x, p.y) : []; if (deals.length) openDeal(deals[0].i); return; }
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
      if (b.dataset.ctPanel) {
        ui.panel = b.dataset.ctPanel;
        paint(inst.talks, null, false);
        // A move still on its way stays shown as sent on the tab you open (the conversation shows it going, the button
        // keeps "Offer sent" and rests); the redraw had put an idle "Send offer" back (overnight review, Dec 15).
        const flying = options.id ? flights.get(flightKey(options.id)) : null;
        if (flying && inst.busy) showSending(flying.f);
        saveDraft(); el.querySelector(`[data-ct-panel="${ui.panel}"]`)?.focus(); return;
      }
      if (b.dataset.ctFirst != null) { ui.chosen = true; ui.panel = "offer"; paint(inst.talks, null, false); saveDraft(); el.querySelector("[data-ct-aav]")?.focus(); return; }
      if (b.dataset.ctPath) { ui.touched = true; ui.draft.path = b.dataset.ctPath; redrawTerms(`[data-ct-path="${b.dataset.ctPath}"]`); return; }
      if (b.dataset.o3Trade != null) {
        const id = inst.talks?.player?.id;
        Promise.resolve().then(() => globalThis.openTradeRoomModal?.("finder", {targetPlayerId: id})).catch((e) => say(e?.message || "Trades are closed now."));
        return;
      }
      if (b.dataset.ctOpen) {
        const stance = b.dataset.ctOpen;
        if (stance === "offer" || stance === "final") ui.stance = stance;
        inst.carry = ui.touched && (Number(ui.draft?.aav) > 0 || Number(ui.draft?.years) > 0) ? clone(ui.draft) : null;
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
      else if (act === "ask") { inst.carry = ui.touched && (Number(ui.draft?.aav) > 0 || Number(ui.draft?.years) > 0) ? clone(ui.draft) : null; move({act}, handlers.ask, seen); }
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
    // The legal line and the main button follow the form.
    function refreshBar() {
      const t = inst.talks, ui = inst.ui;
      if (!t || inst.sending || ended(t)) return;
      const bar = el.querySelector("[data-ct-bar]");
      if (!bar || t.status === "waiting" || t.standingBid) return;
      const l = bar.querySelector("[data-o3-legal]");
      if (l) l.textContent = legal3(t, ui);
      const main = bar.querySelector("[data-ct-main]");
      if (main && main.dataset.ctAct === "send") { const m = mainMove(t, ui); main.textContent = m.label; main.disabled = m.off; main.title = mainHint(m); }
    }
    // A salary or a length chosen before talks: the bar leaves its three ways in for the offer's own bar (send, with
    // asking his price and waiting for his call under More). Nothing else on the page changes.
    function leaveEntry() {
      const t = inst.talks, ui = inst.ui, d = ui.draft || {};
      if (!t || !entryState(t, ui) || !(Number(d.aav) > 0 || Number(d.years) > 0)) return;
      ui.chosen = true;
      const bar = el.querySelector("[data-ct-bar]");
      if (bar) bar.outerHTML = bar3(t, ui);
      el.querySelector(".o3-talks")?.classList.remove("is-entry");
    }
    function update() {
      const t = inst.talks, d = inst.ui.draft;
      const cap = maxFor(t, d.years, d.path);
      if (cap != null && Number(d.aav) > cap) d.aav = Math.floor(cap * 10) / 10;
      if (isFA(t)) requestQuote(false);
      // A free agent's salaries by year come from the server's quote (his raises depend on his Bird rights): until the
      // quote for these terms is back, the line shows the last terms, dimmed, not as if they were these.
      if (isFA(t)) el.querySelector(".o3-byyear")?.classList.toggle("is-pending", hasDraft(d) && JSON.stringify(quoteTerms()) !== inst.quoteKey);
      const has = Number(d.aav) > 0;
      const box = el.querySelector("[data-ct-aav]");
      if (box && document.activeElement !== box) box.value = has ? Number(d.aav).toFixed(1) : "";
      leaveEntry();
      const local = isFA(t) ? null : localSched(t, d, startSeason(t, inst.ui));
      const total = el.querySelector("[data-ct-total]"); if (total) total.textContent = total3(d, isFA(t) ? inst.ui.quote : local);
      if (!isFA(t)) { const s = el.querySelector("[data-ct-sched]"); if (s) s.innerHTML = hasDraft(d) ? schedMarkup(local) || EMPTY_SCHED : EMPTY_SCHED; }
      fillPayroll();
      fillCompare();
      refreshBar();
      saveDraft();
    }
    // Enter in the salary box sends the offer through the same main button (a deliberate earlier choice, kept).
    el.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" || ev.isComposing || !ev.target.matches?.("[data-ct-aav]")) return;
      ev.preventDefault();
      const send = el.querySelector('[data-ct-main], [data-ct-act="send"]');
      if (send && !send.disabled) send.click();
    });
    el.addEventListener("keydown", (ev) => {
      if (plotKey(ev)) return;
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
      if (n.matches?.("[data-ct-aav]")) { const v = Number(n.value); if (Number.isFinite(v)) { inst.ui.touched = true; inst.ui.draft.aav = Math.round(v * 10) / 10; update(); } }
      if (n.matches?.("[data-ct-mins]")) { const v = Number(n.value); if (Number.isFinite(v)) inst.ui.draft.minutes = v; }
    });
    el.addEventListener("wheel", (ev) => columnWheel(ev, el), {passive: false});
    // The comparables plot (Pass 6.1): hover words, setting your draft's salary by pointer or keys, opening a deal's card.
    // (A click on a deal and the plot's keys are handled by the page's own click and keydown listeners.)
    el.addEventListener("pointermove", plotHover);
    el.addEventListener("pointerover", lightPay);
    el.addEventListener("pointerleave", lightPay);
    el.addEventListener("pointerdown", plotPress);
    el.addEventListener("pointerout", (ev) => { const svg = ev.target?.closest?.("svg.o3-plot"); if (!svg || inst.dragging || svg.contains(ev.relatedTarget)) return; hidePlotTip(); lightDeal(svg, null); const q = curPlot(); if (q) ghostAt(q.svg, q.m, null); });
    el.addEventListener("focusout", (ev) => { if (ev.target?.closest?.("[data-o3-pt], [data-o3-drag]")) hidePlotTip(); });
    const markScrollers = () => markColumns(el);
    el.addEventListener("focusin", (ev) => { requestAnimationFrame(markScrollers); plotFocus(ev); });
    seed(talks);
    paint(talks, null, false);
    // A free agent's page opened on a kept draft prices it at once, so "By year" shows his salaries, not a prompt to
    // choose terms already chosen.
    if (isFA(talks) && !ended(talks) && hasDraft(inst.ui.draft)) requestQuote(true);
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
      // OFFER-PROTO-1215: a player who asks for about his minimum keeps the talks layout too (fixedPage: the room says
      // "use the signing page" and the fixed-price page draws instead, with the same one-press signing).
      return true;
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
      // Pass 6.1: his price asked again once talks are open (after his counter ran out); costs the same patience as asking.
      ask: (seen) => act("ask", seenOf(seen)),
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
  // The payroll as the talks page draws it (the picture the user chose, Dec 2026): four true-to-scale columns, one
  // block a player, always at the same place, his white and your offer in the club's colour, option years hatched, the
  // tax line and the hard cap across. `before` is the payroll without the offer. Pointing at a block, or at a name under
  // the chart, lights that player's seasons (wirePayroll). A height goes in as --h: the page clears plain inline styles.
  function payBars(p, before = null) {
    if (!p?.seasons?.length) return "";
    const scale = Number(p.scaleMaximum) || 1, pct = (v) => `${Math.max(0, Math.min(100, (Number(v) || 0) / scale * 100)).toFixed(2)}%`;
    // Biggest deal at the bottom, the same order in every season, and nobody moves while an offer is being written.
    const worth = (r) => p.seasons.reduce((sum, s) => sum + Number(r?.salary_by_year?.[s] || 0), 0);
    const total = new Map(p.rows.map((r) => [String(r.id), worth(before?.rows.find((x) => String(x.id) === String(r.id))) || worth(r)]));
    const rows = [...p.rows].sort((a, b) => total.get(String(a.id)) - total.get(String(b.id)) || String(b.id).localeCompare(String(a.id)));
    const him = String(p.changedId), old = before?.rows.find((r) => String(r.id) === him);
    const cols = p.seasons.slice(0, 4).map((s) => {
      const cap = p.capByYear?.[s] || {}, tax = Number(cap.tax_line_millions) || 0, hard = Number(cap.hard_cap_millions) || 0;
      const blocks = rows.map((r) => ({r, v: Number(r.salary_by_year?.[s] || 0)})).filter((x) => x.v > 0);
      const known = blocks.reduce((sum, x) => sum + x.v, 0), sum = Math.max(known, Number(p.payrollByYear?.[s] ?? known));
      const block = ({r, v}) => {
        const mine = String(r.id) === him, fresh = mine && before && Math.abs(v - Number(old?.salary_by_year?.[s] || 0)) > 0.005;
        const opt = String(r.option_by_year?.[s] || ""), kind = opt.includes("player") ? "player option" : opt.includes("team") ? "team option" : opt ? "option" : "";
        const words = `${fresh ? "Your offer" : r.name}: ${money(v)} in ${shortSeason(s)}${kind ? `, ${kind}` : ""}`;
        return `<span class="tk-b${mine ? fresh ? " is-offer" : " is-him" : ""}${kind ? " is-option" : ""}" data-tk-who="${esc(r.id)}" style="--h:${pct(v)}" title="${esc(words)}"><span>${esc(lastName(r.name))}</span></span>`;
      };
      // Waived, bought-out and stretched money, a block a contract, and anything the rows do not account for.
      const rest = sum - known, waived = typeof waivedSegments === "function" && rest > 0.005 ? waivedSegments(cap, Math.min(rest, Number(cap.waived_salary_millions || 0))) : [];
      const other = rest - waived.reduce((a, w) => a + w.salary, 0);
      const dead = [...waived.map((w) => [w.name, w.salary]), ...(other > 0.05 ? [["Other salary", other]] : [])]
        .map(([name, v]) => `<span class="tk-b is-dead" style="--h:${pct(v)}" title="${esc(`${name}: ${money(v)} in ${shortSeason(s)}`)}"></span>`).join("");
      const line = (v, cls, name) => (v > 0 ? `<i class="tk-line${cls}" style="--y:${pct(v)}" title="${esc(`${name} ${money(v)}`)}"></i>` : "");
      // The room left, written in the space it measures: up to the tax line, and up to the hard cap above it.
      const room = (from, to, v, name) => (to - from > 0.05 ? `<span class="tk-room" style="--y:${pct(from)};--h:${pct(to - from)}" title="${esc(`${money(v)} under ${name}`)}"><b>${esc(money(v))}</b></span>` : "");
      const was = before ? Number(before.payrollByYear?.[s] ?? 0) : sum, move = sum - was;
      return {head: `<div class="tk-sum"><b class="${hard > 0 && sum > hard ? "is-hard" : tax > 0 && sum > tax ? "is-tax" : ""}">${esc(money(sum))}</b>${before ? `<em class="${Math.abs(move) < 0.05 ? "" : move > 0 ? "is-up" : "is-down"}">${Math.abs(move) < 0.05 ? "no change" : `${move > 0 ? "+" : "−"}${Math.abs(move).toFixed(1)}`}</em>` : ""}</div>`,
        col: `<div class="tk-col" data-tk-season="${esc(s)}" role="group" aria-label="${esc(`${s} payroll ${money(sum)}, tax line ${money(tax)}, hard cap ${money(hard)}`)}">${dead}${blocks.map(block).join("")}${room(sum, tax, tax - sum, "the tax line")}${room(Math.max(sum, tax), hard, hard - sum, "the hard cap")}${line(tax, "", "Tax line")}${line(hard, " is-hard", "Hard cap")}</div>`,
        foot: `<span class="tk-yr">${esc(shortSeason(s))}</span>`};
    });
    const option = p.rows.some((r) => p.seasons.some((s) => r.option_by_year?.[s] && Number(r.salary_by_year?.[s]) > 0));
    return `<div class="tk-bars">${cols.map((c) => c.head).join("")}${cols.map((c) => c.col).join("")}${cols.map((c) => c.foot).join("")}</div>
      <div class="tk-key"><span><i></i>Tax</span><span><i class="is-hard"></i>Hard cap</span>${option ? '<span><i class="is-option"></i>Option</span>' : ""}</div>`;
  }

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
  // OFFER-PROTO-1215: a known fixed price (he asks for about his minimum). The talks layout stays and the constraint is
  // said once; there is no negotiation to fake, so the only choices are the length and the guarantee. Signing goes
  // through the game's own signing call (submitFreeAgentOffer: its confirmation, the automatic way to pay him and the
  // same save change as the signing page). Anything it cannot read falls back to the signing page.
  function fixedPage(el, id, res) {
    const g = globalThis, room = appState()?.data?.freeagency, player = g.freeAgencyCandidate?.(id);
    const ready = ["freeAgencyOfferDraft", "freeAgencyPlayerMinimum", "freeAgencyOfferPreview", "submitFreeAgentOffer"].every((f) => typeof g[f] === "function");
    if (!/minimum/i.test(String(res?.eligibility_reason || "")) || !room || !player || !ready || player.offer_sheet) return false;
    const draft = g.freeAgencyOfferDraft(player, room), min = g.freeAgencyPlayerMinimum(player, room);
    const most = Math.max(1, Math.min(2, Number(g.freeAgencyOfferPreview(player, room, draft)?.maxYears) || 2));
    const ui = {years: Math.min(most, Math.max(1, Number(draft.years) || 1)), guaranteed: draft.guaranteed !== false};
    const base = payrollFromApp({player: {id, name: player.name}});
    const start = base?.seasons?.[0] || "";
    const svc = player.legal?.years_of_service;
    const logo = typeof teamLogoSrc === "function" ? teamLogoSrc : () => "";
    const bids = (room.active_offers || []).filter((o) => String(o.player_id || "") === String(id));
    const others = bids.length ? `${logo(bids[0].team_abbrev || bids[0].team_id) ? `<img src="${esc(logo(bids[0].team_abbrev || bids[0].team_id))}" alt="">` : ""}<b>${esc(bids[0].team_abbrev || bids[0].team_id || "")}</b>${bids.length > 1 ? `<span>+${bids.length - 1}</span>` : ""}` : `<span class="cx-mnone">None yet</span>`;
    const seasons = () => Array.from({length: ui.years}, (_, i) => seasonPlus(start, i));
    const draw = () => {
      const sched = seasons().map((s) => `<span><em>${esc(shortSeason(s))}</em> <b>${esc(money(min))}</b></span>`).join("");
      const years = [1, 2].map((y) => `<button type="button" role="radio" data-fx-year="${y}" aria-checked="${ui.years === y}" tabindex="${ui.years === y ? 0 : -1}"${y > most ? " disabled" : ""}>${y}</button>`).join("");
      el.innerHTML = `<div class="ct ct2 ct3 is-fixed" data-ct-status="fixed">
        <section class="ct-col o3-talks" aria-label="The signing">
          <div class="o3-status"><h3 class="o3-state is-good"><i aria-hidden="true"></i>${ui.signed ? `Signed · ${esc(contract(ui.signed.aav_millions, ui.signed.years))}` : "Minimum contract"}</h3></div>
          <p class="o3-sub">He asks for about his minimum: ${esc(money(min))} a season${Number.isFinite(Number(svc)) ? ` for a player with ${esc(svc)} ${Number(svc) === 1 ? "season" : "seasons"} in the league` : ""}. There is nothing to negotiate.</p>
          <div class="o3-facts"><div class="cx-meter cx-others"><span class="cx-mlabel">Other offers</span><span class="cx-mval">${others}</span></div></div>
          <div class="o3-body" data-ct-scroll><div class="o3-form">
            <div class="o3-row"><span class="o3-label">Salary</span><div class="o3-field"><span class="o3-plain"><b>${esc(money(min))}</b> a season, his minimum</span></div></div>
            <div class="o3-row"><span class="o3-label" id="fxYears">Years</span><div class="o3-field"><div class="ct-long cx-seg o3-years" style="--n:2;--k:${ui.years - 1}" role="radiogroup" aria-labelledby="fxYears"><i class="ct-thumb"></i>${years}</div>
              <label class="cx-check"><input type="checkbox" data-fx-guar${ui.guaranteed ? " checked" : ""}><span>Fully guaranteed</span></label></div></div>
            <div class="o3-row o3-byyear"><span class="o3-label">By year</span><div class="o3-field"><span class="ct-sched"><span class="ct-sched-line">${sched}</span></span><span class="o3-total">${esc(`${money(min * ui.years)} over ${ui.years} ${ui.years === 1 ? "season" : "seasons"}`)}</span></div></div>
          </div></div>
          ${ui.signed ? "" : `<div class="cx-bar o3-bar"><span class="cx-gap"></span><button type="button" class="ct-main cx-main" data-fx-sign>Sign for the minimum</button></div>`}
        </section>
        <section class="ct-col o3-pay" aria-label="Payroll"><div class="o3-head"><h4 class="o3-h">Payroll</h4></div>
          <div class="o3-pay-body" data-ct-scroll><div class="cx-payrow o3-payrow"><div class="cx-payroll" data-fx-payroll></div></div><div class="o3-ends" data-o3-ends></div></div></section></div>`;
      const box = el.querySelector("[data-fx-payroll]"), ends = el.querySelector("[data-o3-ends]");
      if (base && box) {
        const shown = withDeal(base, {name: player.name, start: Number.parseInt(start, 10), years: ui.years, aav: min});
        box.innerHTML = payrollMarkup({payroll: shown});
        if (ends) ends.innerHTML = endsMarkup(shown);
      }
    };
    draw();
    el.onclick = async (ev) => {
      const b = ev.target.closest("button");
      if (!b || !el.contains(b)) return;
      if (b.dataset.fxYear) { ui.years = Number(b.dataset.fxYear); draw(); el.querySelector(`[data-fx-year="${ui.years}"]`)?.focus(); return; }
      if (b.dataset.fxSign != null) {
        Object.assign(draft, {aav: min, years: ui.years, guaranteed: ui.guaranteed, route: "", path: "flat", option: "none"});
        b.disabled = true;
        try { await g.submitFreeAgentOffer(id); } finally { if (b.isConnected) b.disabled = false; }
        const done = appState()?.freeAgentOfferResults?.[`${appState()?.currentSave || ""}:${id}`];
        if (done?.accepted && el.isConnected) { ui.signed = done; ui.years = Number(done.years) || ui.years; draw(); }
      }
    };
    el.onchange = (ev) => { if (ev.target.matches?.("[data-fx-guar]")) ui.guaranteed = ev.target.checked; };
    el._ct = null; el._signingPage = false;
    return true;
  }
  const seasonPlus = (s, n) => { const y = Number.parseInt(String(s), 10) + n; return Number.isFinite(y) ? `${y}-${String(y + 1).slice(2)}` : ""; };
  function mountRoom(el, id, res) {
    const quote = async (terms) => (await callAction("contract_talks_quote", {player_id: id, terms: termsPayload(terms)}))?.quote;
    el.innerHTML = "";
    const comparables = (start) => callAction("contract_comparables", {player_id: id, start_season: start || ""});
    const live = mount(el, res.talks, realHandlers(id), {id, logo: typeof teamLogoSrc === "function" ? teamLogoSrc : () => "", real: true, panels: res.panels || null, payment: res.payment || null, quote, comparables, payroll: payrollFromApp, onTalks: (talks, panels, payment) => roomCache.set(cacheKey(id), stamp({...(roomCache.get(cacheKey(id)) || res), talks, ...(panels ? {panels} : {}), ...(payment ? {payment} : {})})), isStale: () => isStale(id),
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
        if (res?.use_signing_page && (fixedPage(el, id, res) || swapToSigningPage(el, id))) { live = null; return true; }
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
        if (res?.use_signing_page && (fixedPage(el, id, res) || swapToSigningPage(el, id))) return;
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
  // PASS 12: the owner's favourite going out. Before the deal is checked the line goes by the names ticked; once
  // checked, by the check's own judgement (a strong enough return takes the line away).
  let favouriteState = [];
  function favouriteWarningMarkup(assets, all, checked) {
    const names = new Map(favouriteState.map((f) => [f.player_id, f.name]));
    const judged = checked?.owner_warnings ? new Set(checked.owner_warnings.map((w) => w.player_id)) : null;
    const going = (list) => (list || []).filter((a) => a?.kind === "player" && names.has(a.id) && (!judged || judged.has(a.id)));
    const words = (a) => `${names.get(a.id)} is the owner's favourite. Trading them costs job security unless the return is clearly strong.`;
    const mine = going(assets);
    if (mine.length) return mine.map((a) => warningLine(words(a))).join("");
    // The other side keeps an unseen copy of the line, so the two panels' payroll lines stay level.
    const other = (all || []).flatMap(going);
    return other.length ? `<p class="ct-promise-warning is-spacer" aria-hidden="true"><b>◆</b><span>${esc(words(other[0]))}</span></p>` : "";
  }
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
  // The promises that came with Home's snapshot: kept without a redraw (Home is about to be drawn). True when taken.
  function takePromises(res) {
    if (!res?.promises) return false;
    promiseState = res.promises;
    favouriteState = res.owner_favourites || [];
    return true;
  }
  function loadPromises() {
    const st = appState();
    if (promiseRun) return promiseRun;
    if (typeof globalThis.action !== "function" || !st?.currentSave || st.simulationRunning) return Promise.resolve();
    promiseRun = (async () => {
      try {
        const team = typeof globalThis.userTeam === "function" ? globalThis.userTeam() : undefined;
        const res = await globalThis.action("contract_promises", {...globalThis.savePayload(), team});
        const next = res?.promises || {}, favourites = res?.owner_favourites || [];
        if (JSON.stringify(next) !== JSON.stringify(promiseState) || JSON.stringify(favourites) !== JSON.stringify(favouriteState)) {
          promiseState = next;
          favouriteState = favourites;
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

  globalThis.ContractTalks = Object.freeze({compsMarkup, plotModel, markTip, shapeRatio, mainMove, moreItems, worthOf, onTerms, termsNote, termsShort, counterPayload, tableOf, shown(root) { root?.querySelectorAll?.("[data-ct-host]").forEach((host) => host._ctCheck?.()); }, demoEnabled, realFor, interestLevel, interestMarkup, rivalMarkup, promiseMark, promiseWarningMarkup, favouriteWarningMarkup, warningsMarkup, breakLine, loadPromises, takePromises, afterTrade, setPromises(v) { promiseState = v || {}; }, pageMarkup, attach, mount, states: STATES, sample, landing, agencyFor, context, termsPayload, calendarLayout, calendarTable, fitCalendar, answerLine, domain, isCounterDraft, verdictOf, payrollChart, payBars, columnWheel, othersMeter, infoMark});
})();
