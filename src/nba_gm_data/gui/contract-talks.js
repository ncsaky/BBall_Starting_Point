/* Contract talks: front-end-only mock-up of the negotiation screen (design pass; sample data only).

   WIRING SEAM (what a later pass connects to the server)
   ------------------------------------------------------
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
     calendar: [{label, at 0..100, tone:"today"|"due"|"info"}],   // thin dated strip
     replacement: {name, headshot} | null,  // his stand-in on your roster
     deal:     {rows:[{season, salary}], promises:["28 minutes a game"]},     // once signed
     payroll:  {seasons, rows:[{id, name, salary_by_year}], capByYear, payrollByYear, changedId, colorIds, scaleMaximum} | null,
     assistant: "one short sentence"
   }
   handlers = {open(stance), offer(terms), acceptCounter(), finalOffer(terms), stepAway(), nextDay(), goTo(page)}
   Each handler returns the next `talks` (or a promise of it; goTo may return nothing).
   terms = {aav, years, promises[], minutes}.

   The four-year payroll chart on a signed screen is the game's own salaryHorizonChart (app.js), reached as a global.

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
    const first = (detail?.salary_seasons || []).find((r) => Number(r.salary_millions) > 0);
    const salary = Math.max(2, Number(first?.salary_millions) || 12);
    const caps = detail?.cap_by_year ? Object.entries(detail.cap_by_year).slice(0, 4).map(([season, row]) => ({season, payroll: Number(row.cap_payroll_millions), taxRoom: Number(row.tax_space_millions)})) : [];
    let also = [], comps = [], replacement = null, minutes = 28, payroll = null;
    try {
      const mine = (typeof state !== "undefined" ? state?.data?.dashboard?.rotation : null) || [];
      const agency = agencyFor(id);
      also = mine.filter((p) => p.id !== id && agencyFor(p.id).id === agency.id && p.headshot_url).slice(0, 2).map((p) => ({name: p.name, headshot: p.headshot_url}));
      const pos = detail?.position;
      const yrs = (p) => Object.values(p.salary_by_year || {}).filter((v) => Number(v) > 0).length;
      const first1 = (p) => Number(Object.values(p.salary_by_year || {}).find((v) => Number(v) > 0)) || 0;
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
    const him = t.counter || (t.status === "signed" ? t.lastOffer : t.ask || null);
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
  const face = (who, cls = "") => (who.headshot ? `<img class="ct-face ${cls}" src="${esc(who.headshot)}" alt="${esc(who.name)}" title="${esc(who.name)}">` : `<span class="ct-face ct-face-blank ${cls}" title="${esc(who.name)}" aria-hidden="true">${esc(String(who.name || "?")[0])}</span>`);

  // Leverage: the dot sits left when you hold the upper hand and right when he does; the colour fills from the middle
  // toward whoever has it. The hover list is only what the game really weighs (talks.leverageNotes).
  function leverageSay(lev) { return lev < 0.4 ? "You have the upper hand" : lev > 0.6 ? "He has the upper hand" : "Even"; }
  function leverageMarkup(t, g, p) {
    const side = t.leverage < 0.4 ? "you" : t.leverage > 0.6 ? "him" : "even";
    const notes = (t.leverageNotes || []).map(([text, dir]) => `<li class="${dir > 0 ? "is-him" : "is-you"}"><i aria-hidden="true"></i>${esc(text)}</li>`).join("");
    // UI notes Dec 10, evening: what the bar's marks mean is an "i" note beside the heading; the bar's own hover box
    // lists what is moving it.
    const about = "Who needs this deal more. It moves his price: with the upper hand you can sign him for less, and when he has it he asks for more.";
    const marks = "The white mark is where it stands now. Toward You, the fill is blue: you hold the upper hand. Toward Him, it is orange: he does. The fill runs from the middle out to the mark. Hover the bar for what is moving it.";
    const why = notes ? `<div class="ct-tug-why" role="tooltip"><b>What moves it</b><ul>${notes}</ul></div>` : "";
    return `<div class="ct-tug-wrap" tabindex="0" aria-label="Leverage: ${esc(leverageSay(t.leverage))}. ${esc(about)}">
      <div class="ct-tug-head"><h4 class="ct-h">Leverage${infoMark([["Leverage", about], ["The bar", marks]], "ct-tug-info")}</h4><span class="ct-tug-say">${esc(leverageSay(t.leverage))}</span></div>
      <div class="ct-tug is-${side}" role="img" aria-hidden="true"><span class="ct-tug-l">You</span>
        <span class="ct-tug-track"><i class="ct-tug-mid"></i><i class="ct-tug-you" data-ct-to="left:${g.levFrom.toFixed(2)}%;width:${g.levW.toFixed(2)}%" style="left:${p.levFrom.toFixed(2)}%;width:${p.levW.toFixed(2)}%"></i><b class="ct-tug-dot" data-ct-to="left:${g.leverage.toFixed(2)}%" style="left:${p.leverage.toFixed(2)}%"></b></span>
        <span class="ct-tug-r">Him</span></div>
      ${why}</div>`;
  }

  function readMarkup(t, prev, logo) {
    const g = geometry(t), p = prev ? geometry(prev) : g, animate = Boolean(prev);
    const fills = t.priorities.map((pr) => {
      const was = animate ? p.prio[pr.key] : pr.value, known = pr.value != null;
      const from = was == null ? 0 : was;
      return `<div class="ct-prio${known ? "" : " is-unknown"}" data-ct-prio="${esc(pr.key)}"><span class="ct-prio-name">${esc(pr.label)}</span><span class="ct-prio-bar"><i data-ct-to="width:${known ? pct(pr.value) : "0%"}" style="width:${pct(from)}"></i></span><span class="ct-prio-q${known ? "" : " is-on"}" aria-hidden="${known}">?</span></div>`;
    }).join("");
    const also = t.also?.length ? `<div class="ct-also"><span>Also represents</span>${t.also.map((a) => face(a)).join("")}</div>` : "";
    return `<section class="ct-col ct-read" aria-label="The read">
      <h4 class="ct-h">The read</h4>
      <div class="ct-relrow ct-agencyrow"><span>Agency</span><b class="ct-status" title="${esc(`${t.agency.name}: ${String(t.agency.style || "").toLowerCase()} first`)}">${esc(t.agency.name)}</b></div>
      <div class="ct-relrow"><span>Relationship</span><b class="ct-status is-${REL_TONE[t.relationship] || "accent"}"><i aria-hidden="true"></i>${esc(t.relationship)}</b></div>
      ${also}
      <h4 class="ct-h">What matters to him</h4>
      <div class="ct-prios">${fills}</div>
      ${leverageMarkup(t, g, p)}
      ${suitorsMarkup(t, logo)}
    </section>`;
  }

  function moodMarkup(t, prev) {
    const steps = MOODS.map((m, i) => `<span class="ct-step${i === t.mood ? " is-now" : ""}" style="--tint:${MOOD_COLORS[i]}"><i></i><em>${m}</em></span>`).join("");
    const worse = prev && t.mood > prev.mood;
    return `<div class="ct-patience"><div class="ct-subrow"><h4 class="ct-sub">His patience</h4></div><div class="ct-mood${worse ? " is-worse" : ""}${t.mood >= 3 ? " is-hot" : ""}" style="--now:${MOOD_COLORS[t.mood]}" role="img" aria-label="His patience: ${MOODS[t.mood]}">
      <b class="ct-mood-dot" data-ct-to="left:${moodSpot(t)}" style="left:${moodSpot(prev || t)}"></b>${steps}</div></div>`;
  }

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
  function calendarMarkup(t) {
    const items = [...(t.calendar || [])].sort((a, b) => a.at - b.at);
    if (items.length <= 2) return calendarTable(items);
    const placed = calendarLayout(items, CAL_WIDTH);
    const deepest = Math.max(0, ...placed.map((p) => p.row));
    const dots = items.map((c, i) => `<span class="ct-cal-dot is-${esc(c.tone)}${calClasses(placed[i])}" role="listitem" style="left:${Number(c.at)}%">${c.tone === "today" ? `<u>Today</u>` : ""}<i></i><em>${esc(c.label)}</em></span>`).join("");
    return `<div class="ct-dates"><div class="ct-subrow"><h4 class="ct-sub">Key dates</h4></div><div class="ct-cal${deepest ? ` has-row${deepest}` : ""}" role="list" aria-label="Dates"><span class="ct-cal-line"></span>${dots}</div></div>`;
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

  // Where are we: one plain headline, then the table (you, the gap, him).
  function statusMarkup(t) {
    const head = effectiveHeadline(t);
    if (!head) return "";
    const tb = tableOf(t);
    const until = t.counter && tb.him === t.counter && t.counter.until ? (t.counter.untilDate && t.counter.untilDate === t.date ? "Today only" : `Good until ${t.counter.until}`) : "";
    const since = t.standingBid && tb.you === t.standingBid ? `since ${t.standingBid.since}` : "";
    // What each side's figure is (PASS1-1213): his live counter or his stated ask, your last offer or the one on the
    // table, each with its shape and salaries, how your last one landed with him, and when his counter runs out.
    const youWho = t.status === "signed" ? "You" : t.standingBid && tb.you === t.standingBid ? "Your offer on the table" : "Your last offer";
    const himWho = t.status === "signed" ? "Signed" : tb.him === t.counter ? "His counter" : "His ask";
    const landed = tb.you === t.lastOffer && t.lastOffer?.lands && t.status !== "signed" ? LANDED[t.lastOffer.lands] || "" : "";
    const side = (cls, who, o, extra = "", tone = "") => `<div class="ct-side is-${cls}"><span class="ct-who">${esc(who)}</span>${o ? `<b class="ct-fig">${esc(contract(o.aav, o.years))}</b><span class="ct-terms">${esc(termsLine(t, o))}</span><span class="ct-sidemarks">${marksMarkup(promiseMarks(o))}${o.guaranteed === false ? marksMarkup(["Non-guaranteed"]) : ""}${extra ? `<span class="ct-until${tone ? ` is-${tone}` : ""}">${esc(extra)}</span>` : ""}</span>` : `<b class="ct-fig is-none">—</b>`}</div>`;
    const lapsed = t.lapsed && !t.counter ? `<p class="ct-state-sub ct-lapsed">His counter of ${esc(contract(t.lapsed.aav, t.lapsed.years))} ran out on ${esc(t.lapsed.until)}.</p>` : "";
    const withdraw = t.standingBid && can(t, "withdraw") ? `<button type="button" class="ct-text ct-withdraw" data-ct-act="withdraw" ${dock("more", ["Takes your offer back"])}>Withdraw</button>` : "";
    return `<div class="ct-status-block"><div class="ct-headrow"><h3 class="ct-state-head is-${esc(head.tone)}"><i aria-hidden="true"></i>${esc(head.text)}</h3>${withdraw}</div>
      ${head.sub ? `<p class="ct-state-sub">${esc(head.sub)}</p>` : ""}${lapsed}
      ${tb.you || tb.him ? `<div class="ct-table">${side("you", youWho, tb.you, since || landed, landed && !since ? (t.lastOffer.lands === "below" || t.lastOffer.lands === "low" ? "warn" : "ok") : "")}<div class="ct-gap">${esc(tb.gap)}</div>${side("him", himWho, tb.him, until)}</div>` : ""}</div>`;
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
    const ends = `<span class="ct-end" data-ct-end="low" style="left:${at(pb.l)}" data-ct-to="left:${at(b.l)}">${esc(money(b.low))}</span><span class="ct-end" data-ct-end="high" style="left:${at(pb.l + pb.w)}" data-ct-to="left:${at(b.l + b.w)}">${esc(money(b.high))}</span>`;
    return `<div class="ct-track" style="--rail:${(labels.length ? maxRow + 1 : 0) * 14 + 13}px"><span class="ct-rail"></span><i class="ct-band" data-ct-to="left:${at(b.l)};width:${span(b.w)}" style="left:${at(pb.l)};width:${span(pb.w)}"></i>${ticks}${ends}${o.input || ""}</div>`;
  }

  // "What he'd sign for": a range per contract length on one dollar axis, his salary now, comparable deals as dots.
  function chartMarkup(t) {
    const b = t.brief, rows = b.byYears;
    const lows = rows.map((r) => r.low).filter((v) => v != null), highs = rows.map((r) => r.high).filter((v) => v != null);
    if (!highs.length) { const base = Math.max(1, b.now || t.player?.salary || 5); lows.push(base * 0.8); highs.push(base * 1.2); }
    const rawLo = Math.min(...lows, b.now) * 0.9, rawHi = Math.max(...highs) * 1.04;
    const step = [1, 2, 5, 10, 20, 50].find((n) => (rawHi - rawLo) / n <= 5) || 50;
    const lo = Math.floor(rawLo / step) * step, hi = Math.ceil(rawHi / step) * step;
    const x = (v) => ((v - lo) / (hi - lo)) * 100;
    const ticks = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(v);
    const LAB = 52, pos = (p) => `calc(${LAB}px + (100% - ${LAB}px) * ${(p / 100).toFixed(4)})`;
    let dotCount = 0;
    const rowHtml = rows.map((r) => {
      const label = `${r.years} ${r.years === 1 ? "yr" : "yrs"}`;
      if (r.state === "not_today") return `<div class="ct-crow is-no is-nottoday"><span class="ct-clab">${label}</span><div class="ct-ctrack"><span class="ct-cno" title="${esc(r.reason || "")}">Not today</span></div></div>`;
      if (r.state === "no") return `<div class="ct-crow is-no"><span class="ct-clab">${label}</span><div class="ct-ctrack"><span class="ct-cno">${esc(r.reason || "Not interested")}</span></div></div>`;
      const dots = b.comparables.filter((c) => c.years === r.years && c.aav >= lo && c.aav <= hi).map((c) => (dotCount++, `<i class="ct-cdot" style="left:${x(c.aav).toFixed(2)}%" title="${esc(`${c.name} ${contract(c.aav, c.years)}`)}"></i>`)).join("");
      const l = x(r.low), w = x(r.high) - x(r.low);
      return `<div class="ct-crow is-${r.state}"><span class="ct-clab">${label}</span><div class="ct-ctrack"><i class="ct-cband" title="${esc(`${money(r.low)} to ${money(r.high)}`)}" style="left:${l.toFixed(2)}%;width:${w.toFixed(2)}%"></i>${r.state === "preferred" ? `<em class="ct-pref" style="left:calc(${(l + w).toFixed(2)}% + 8px)">Prefers</em>` : ""}${dots}</div></div>`;
    }).join("");
    const axis = ticks.map((v) => `<span class="${x(v) > 93 ? "is-end" : ""}" style="left:${pos(x(v))}">$${v}M</span>`).join("");
    const grid = ticks.map((v) => `<i class="ct-cgrid" style="left:${pos(x(v))}"></i>`).join("");
    return `<div class="ct-chart"><div class="ct-subrow"><h4 class="ct-sub">What he'd sign for</h4>${dotCount ? `<span class="ct-legend"><i aria-hidden="true"></i>Comparable deals</span>` : ""}</div>
      <div class="ct-cplot">${grid}<span class="ct-cnow" style="left:${pos(x(b.now))}"><em>Now ${esc(money(b.now))}</em></span>${rowHtml}<div class="ct-caxis">${axis}</div></div></div>`;
  }

  // The teams that also want him sit in the left column under Leverage, one under another (user, 2026-12-09).
  // On the open market these are real offers from other teams (UI notes Dec 11: "Show somewhere on here the other active
  // offers"; "Watching" read as no offer at all), each rated by how close it is to what he would take today, never in
  // dollars. Before the market opens the list is the teams that would fit him.
  function suitorsMarkup(t, logo) {
    const market = t.kind === "free_agent", list = market ? (t.rivals || []) : (t.brief?.suitors || []);
    const words = market ? OFFER_STRENGTH : INTEREST;
    const row = (s) => `<span class="ct-suitor">${logo(s.team) ? `<img src="${esc(logo(s.team))}" alt="">` : ""}<span class="ct-suitor-text"><b>${esc(s.team)}</b><span class="ct-interest" role="img" aria-label="${esc(words[s.interest])}">${[1, 2, 3].map((n) => `<i class="${n <= s.interest ? "is-on" : ""}"></i>`).join("")}<em>${esc(words[s.interest])}</em></span></span></span>`;
    if (market) return `<h4 class="ct-h">Other offers</h4>${list.length ? `<div class="ct-suitors">${list.map(row).join("")}</div>` : `<p class="ct-none">None yet</p>`}`;
    return !list.length ? "" : `<h4 class="ct-h">Who else wants him</h4><div class="ct-suitors">${list.map(row).join("")}</div>`;
  }
  function briefMarkup(t) {
    return `<div class="ct-brief">${chartMarkup(t)}</div>`;
  }

  // The whole conversation is in a scrolling box that opens at the latest message (user, 2026-12-07).
  // When his answer comes. Never a date already gone (UI notes Dec 10: "Answer by Sep 4" still showed on Oct 1).
  function answerLine(t) {
    const until = t.waiting?.untilDate, today = t.date;
    if (until && today && until <= today) return "His answer comes today";
    return t.waiting?.until ? `Answer by ${t.waiting.until}` : "Waiting for his answer";
  }
  function threadMarkup(t, prev, logo, view, typing) {
    if (!t.thread.length && t.brief) return briefMarkup(t);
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
    const q = clone(p), row = q.rows.find((r) => r.id === q.changedId);
    if (!row) return p;
    row.salary_by_year = {...row.salary_by_year};
    for (const s of q.seasons) {
      const hit = rows.find((r) => r.season === String(s).slice(2));
      if (!hit) continue;
      const old = Number(row.salary_by_year[s] || 0), now = Number(hit.salary);
      row.salary_by_year[s] = now;
      q.payrollByYear[s] = Math.max(0, Number(q.payrollByYear[s] || 0) - old + now);
    }
    q.scaleMaximum = Math.max(1, ...q.seasons.map((s) => Math.max(q.payrollByYear[s], Number(q.capByYear[s]?.tax_line_millions || 0), Number(q.capByYear[s]?.hard_cap_millions || 0)))) * 1.06;
    return q;
  }

  function payrollMarkup(t) {
    const fn = globalThis.salaryHorizonChart;
    if (typeof fn !== "function" || !t.payroll) return "";
    const p = t.payroll;
    return `<div class="ct-payroll">${fn({seasons: p.seasons, rows: p.rows, capByYear: p.capByYear, payrollByYear: p.payrollByYear, scaleMaximum: p.scaleMaximum, colorPlayerIds: p.colorIds, markIds: {[p.changedId]: "is-new"}})}</div>`;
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

  // A move the page keeps a copy of for the bottom-right action area (talk-dock.js): where it sits there, what it
  // costs or gains (the hover title), and one tiny line under the main one.
  const dock = (kind, hints) => `data-dock="${kind}" data-dock-hint="${esc(hints.join(". "))}" data-dock-sub="${esc(hints[0] || "")}"`;
  function dots(items) {
    return items.map(([tone, text]) => `<span class="ct-fx"><i class="is-${tone}" aria-hidden="true"></i>${esc(text)}</span>`).join("");
  }
  const OPENINGS = [
    {key: "ask", title: "Ask what he wants", fx: [["good", "Learn priorities"], ["warn", "Uses a little patience"]]},
    {key: "offer", title: "Make an offer", fx: [["accent", "You set the number"], ["accent", "He may counter"]]},
    {key: "final", title: "Final offer", fx: [["bad", "No counter"], ["bad", "May end talks"]]},
    {key: "wait", title: "Wait for his call", fx: [["good", "He may come down"], ["bad", "He may feel unwanted"]]},
  ];

  // Free agents: salary path, guarantee, how you pay.
  function pill(attr, value, items, off, extra = "") {
    const k = Math.max(0, items.findIndex(([v]) => String(v) === String(value)));
    return `<div class="ct-long ct-inline-pill ${extra}" style="--n:${items.length};--k:${k}" role="radiogroup"><i class="ct-thumb"></i>${items.map(([v, label]) => `<button type="button" role="radio" ${attr}="${esc(v)}" aria-checked="${String(v) === String(value)}" ${off ? "disabled" : ""}>${esc(label)}</button>`).join("")}</div>`;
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
  // The note beside "How you pay": what the way chosen (or the one Automatic picks today) allows, and the terms it uses.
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
    return `<div class="ct-field ct-inline" data-ct-routefield><label class="ct-label" for="ctRoute">How you pay</label><select id="ctRoute" data-ct-route ${off ? "disabled" : ""}><option value="">${esc(picked ? `Automatic: ${picked}` : "Automatic")}</option>${opts}</select>${routeHelp(ui)}</div>`;
  }
  function faRows(t, ui, off) {
    const d = ui.draft;
    return `<div class="ct-field ct-inline"><span class="ct-label">Salary path</span>${pill("data-ct-path", d.path, [["rising", "Rising"], ["flat", "Flat"], ["declining", "Declining"]], off)}</div>
        <div class="ct-field ct-inline"><span class="ct-label">Guarantee</span>${pill("data-ct-guar", d.guaranteed === false ? "false" : "true", [["true", "Guaranteed"], ["false", "Non-guaranteed"]], off)}</div>
        ${routeField(ui, off)}`;
  }
  // The salary by year from the quote, and what it locks in; or the quote's message when the offer is not legal.
  function schedMarkup(q) {
    if (!q) return "";
    if (q.ok === false) return `<span class="ct-land is-bad ct-qmsg"><i aria-hidden="true"></i><b>${esc(q.message || "No legal way to pay this.")}</b></span>`;
    const rows = (q.schedule || []).map((r) => money(r.salary_millions)).join(", ");
    // What the way of paying uses up is an "i" note beside the salaries, with each exception it names explained.
    const locks = q.locks ? infoMark([["What it uses up", q.locks], ...termsIn(q.locks, [q.route])], "ct-locks-info") : "";
    return rows || locks ? `<span class="ct-sched-line">${rows ? `<span>${esc(rows)}</span>` : ""}${locks}</span>` : "";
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
  // The same, short enough to sit in the How it lands row beside the verdict (the full sentence is its tooltip).
  function termsShort(t, d) {
    const a = askHere(t, d);
    return a ? `${a.what}, ${a.whose} is ${money(a.here)}` : "";
  }
  const termsNoteMarkup = (t, d) => `<span class="ct-termsnote" data-ct-termsnote title="${esc(termsNote(t, d))}"${termsShort(t, d) ? "" : " hidden"}>${esc(termsShort(t, d))}</span>`;
  const sendLabel = (ui, counterOn) => (ui.stance === "final" ? "Send final offer" : counterOn ? "Send new offer" : "Send offer");
  function sendHints(t, ui, counterOn) {
    if (ui.stance === "final") return ["No counter", "May end talks"];
    return counterOn ? ["Judged afresh, not his counter"] : ["He may counter"];
  }

  function moveMarkup(t, prev, ui, logo) {
    const ended = t.status === "signed" || t.status === "on-hold" || t.status === "over";
    const wideTabs = Boolean(ui.real && ui.panels);
    const fa = isFA(t);
    // An extension has no tabs (user, 2026-12-08: no Offer, Cap or Analysis); a free agent keeps Offer, Paid, Cap and Other.
    // "Other ways · 2": the count of open other ways to add him (two-way, camp, sign-and-trade), as the signing page shows it.
    const otherWays = Number(ui.otherCount) > 0 ? `Other ways · ${Number(ui.otherCount)}` : "Other ways";
    const TABS = wideTabs && fa ? [["offer", "Offer"], ["paid", "Paid"], ["cap", "Cap"], ["other", otherWays]] : [["offer", "Offer"]];
    const tabs = ended || TABS.length < 2 ? "" : `<div class="ct-long is-four" data-ct-long="${TABS.length}" style="--n:${TABS.length};--k:${Math.max(0, TABS.findIndex(([k]) => k === ui.tab))}"><i class="ct-thumb"></i>${TABS.map(([k, label]) => `<button type="button" role="tab" data-ct-tab="${k}" aria-selected="${ui.tab === k}">${label}</button>`).join("")}</div>`;
    const head = `<div class="ct-head"><h4 class="ct-h">${t.status === "signed" ? "The deal" : "Your move"}</h4>${tabs}</div>`;
    // UI notes Dec 7 (8th batch): the GM's one-line note is gone; its place in "Your move" holds the talk's buttons
    // (talk-dock.js draws them here instead of the bottom-right action area). UI note Dec 11: above the payroll chart.
    const gm = `<div class="ct-dock-slot" data-talk-dock-slot></div>`;
    const wide = wideTabs && fa && !ended ? `<div class="ct-wide" data-ct-wide hidden></div>` : "";
    // An extension's four-year payroll chart sits in "Your move", with the deal being built in it (fillPayroll).
    const live = wideTabs && !fa && !ended ? `<div class="ct-live" data-ct-live-payroll hidden></div>` : "";
    let offer = "", formless = true;
    if (t.status === "signed") {
      const b = bannerMarkup(t);
      return `<section class="ct-col ct-move">${head}<div class="ct-pane" data-ct-pane="offer"><div class="ct-live is-signed"><div class="ct-subrow"><h4 class="ct-sub">Payroll</h4></div>${payrollMarkup(t)}</div>${b.deal}</div>${gm}</section>`;
    }
    if (t.status === "over" && t.ending === "signed_elsewhere" && t.signedWith) {
      const sw = t.signedWith;
      offer = `<div class="ct-gone">${logo(sw.abbrev) ? `<img src="${esc(logo(sw.abbrev))}" alt="">` : ""}<strong>${esc(sw.name || sw.abbrev || "Another team")}</strong></div>`;
    } else if (t.status === "over") {
      offer = t.comeBack?.length ? `<h4 class="ct-sub">What would bring him back</h4><div class="ct-back">${t.comeBack.map((c, i) => `<div class="ct-back-row${c.met ? " is-met" : ""}" data-ct-back-row="${i}"><span class="ct-back-text"><strong>${esc(c.label)}</strong><span>${esc(c.now)}</span></span>${c.action ? `<button type="button" class="ct-small" data-ct-back="${i}">${esc(c.action.label)}</button>` : ""}</div>`).join("")}</div>` : "";
    } else if (t.status === "on-hold") {
      const ready = can(t, "reopen");
      offer = ui.real ? `<button type="button" class="ct-main" data-ct-act="reopen" ${dock("main", ["Talks start again"])}${ready ? "" : " disabled"}>${ready ? "Reopen talks" : `Reopen on ${esc(t.hold.until)}`}</button>`
        : `<button type="button" class="ct-main" data-ct-act="nextDay" ${dock("main", [])}>Reopen on ${esc(t.hold.until)}</button>`;
    } else if (t.status === "before" && ui.stance === "none") {
      offer = `<p class="ct-blocked" data-ct-blocked hidden></p><div class="ct-open">${OPENINGS.map((o, i) => `<div class="ct-open-row"><button type="button" class="${i === 0 ? "ct-main" : "ct-pill"}" ${dock(i === 0 ? "main" : "more", o.fx.map((x) => x[1]))} data-ct-open="${o.key}"${can(t, "open") && !allOver(t) ? "" : " disabled"}>${o.title}</button><span class="ct-fxs">${dots(o.fx)}</span></div>`).join("")}</div>`;
    } else {
      formless = false;
      const draft = ui.draft, d = domain(t, draft), land = landing(t, draft), waiting = t.status === "waiting";
      const standing = Boolean(t.standingBid), off = waiting || standing;
      const sec = [];
      // Taking his counter signs exactly the terms on the table; a new offer, even on the same terms, is judged afresh.
      const counterOn = Boolean(t.counter && !off && can(t, "accept_counter"));
      if (counterOn) sec.push(`<button type="button" class="ct-text" data-ct-act="accept" data-dock-label="${esc(`Take his ${contract(t.counter.aav, t.counter.years)}${Number(t.counter.years) > 1 ? ` ${String(PATH_WORD[pathOf(t, t.counter)] || "").toLowerCase()}` : ""}`)}" ${dock("more", ["Signs now on exactly his terms", ...(fa && t.counter.untilDate === t.date ? ["Today only"] : [])])}>Take his ${esc(contract(t.counter.aav, t.counter.years))}</button>${fa && t.counter.untilDate === t.date ? `<span class="ct-today">today only</span>` : ""}`);
      if (!off && can(t, "leave_on_table")) sec.push(`<button type="button" class="ct-text" data-ct-act="leave" ${dock("more", ["Your offer stays open"])}>Leave it on the table</button>`);
      if (!off && can(t, "final_offer")) sec.push(`<button type="button" class="ct-text" data-ct-act="final" ${dock("more", ["No counter", "May end talks"])}>Make it final</button>`);
      if (can(t, "step_away")) sec.push(`<button type="button" class="ct-text" data-ct-act="away" ${dock("more", ["Puts the talks on hold"])}>Step away</button>`);
      const maxNow = maxFor(t, draft.years, draft.path);
      const quoteBad = fa && ui.quote && ui.quote.ok === false;
      const blockedSend = allOver(t) || quoteBad || (maxNow != null && draft.aav > maxNow + 1e-9) || !can(t, ui.stance === "final" ? "final_offer" : "offer");
      const input = `<input type="range" min="${d.lo.toFixed(2)}" max="${d.hi.toFixed(2)}" step="0.1" value="${draft.aav.toFixed(1)}" data-ct-range aria-label="Salary per season, in millions" ${waiting ? "disabled" : ""}>`;
      const track = trackMarkup(t, prev, draft.years, [{key: "ask", n: "His ask", v: markAt(t, t.ask, draft)}, {key: "counter", n: "Counter", v: markAt(t, t.counter, draft)}, {key: "last", n: "Your last", v: markAt(t, t.lastOffer, draft)}], {input, gap: 19, draft});
      const mn = t.minutes || {now: 28, min: 10, max: 36, step: 2}, minutesOn = draft.promises.includes("Minutes");
      const toggles = t.promises.filter((pr) => pr !== "Minutes").map((pr) => `<button type="button" class="ct-toggle${draft.promises.includes(pr) ? " is-on" : ""}" data-ct-promise="${esc(pr)}" aria-pressed="${draft.promises.includes(pr)}" ${waiting ? "disabled" : ""}>${esc(pr)}</button>`).join("");
      const yearBtns = [1, 2, 3, 4, 5].map((y) => {
        const e = t.brief?.byYears?.find((x) => x.years === y), no = e?.state === "no", over = !no && overLimit(t, y, draft.path);
        return `<button type="button" role="radio" class="${over ? "is-over" : ""}" data-ct-year="${y}" aria-checked="${draft.years === y}" ${off || no ? "disabled" : ""}${no ? ` title="${esc(e?.reason || "Not interested")}"` : over ? ' title="Over what you can pay"' : ""}>${y}</button>`;
      }).join("");
      offer = `<div class="ct-form${off ? " is-waiting" : ""}${fa ? " is-fa" : ""}" data-ct-form>
        <div class="ct-field">${fa ? "" : `<label class="ct-label" for="ctAav">Salary</label>`}
          <div class="ct-salary">${fa ? `<label class="ct-label" for="ctAav">Salary</label>` : ""}<span class="ct-box"><b>$</b><input id="ctAav" type="number" step="0.1" min="${d.lo.toFixed(1)}" max="${Math.max(d.hi, d.top ?? 0).toFixed(1)}" value="${draft.aav.toFixed(1)}" data-ct-aav ${off ? "disabled" : ""}><b>M</b></span>
          <span class="ct-total" data-ct-total>${esc(contract(draft.aav, draft.years))}</span></div>
          ${fa ? `<div class="ct-sched" data-ct-sched>${schedMarkup(ui.quote)}</div>` : ""}
          ${track}</div>
        ${fa ? faRows(t, ui, off) : ""}
        <div class="ct-field ct-years"><span class="ct-label" id="ctYears">Years</span><div class="ct-long" data-ct-years style="--n:5;--k:${draft.years - 1}" role="radiogroup" aria-labelledby="ctYears"><i class="ct-thumb"></i>${yearBtns}</div></div>
        <div class="ct-field"><span class="ct-label">Promises</span><div class="ct-promises">${toggles}
          <button type="button" class="ct-toggle${minutesOn ? " is-on" : ""}" data-ct-promise="Minutes" aria-pressed="${minutesOn}" ${off ? "disabled" : ""}>Minutes</button>
          <div class="ct-mins"${minutesOn ? "" : " hidden"}><span class="ct-mins-row"><span>At least <b data-ct-mins-val>${draft.minutes}</b> min a game</span>${Number.isFinite(Number(mn.coach)) && mn.coach > 0 ? `<em class="ct-coach">Coach projects ${esc(Math.round(mn.coach))}</em>` : ""}</span><input type="range" min="${mn.min}" max="${mn.max}" step="${mn.step}" value="${draft.minutes}" data-ct-mins aria-label="Minutes a game" ${off ? "disabled" : ""}></div></div></div>
        <div class="ct-lands" data-ct-lands><span class="ct-label">How it lands</span>${termsNoteMarkup(t, draft)}<span class="ct-land is-${land.tone}"><i aria-hidden="true"></i><b>${land.label}</b></span></div>
        <div class="ct-overline" data-ct-over${(maxNow != null && (overLimit(t, draft.years, draft.path) || draft.aav > maxNow + 1e-9)) ? "" : " hidden"}><span class="ct-land is-bad"><i aria-hidden="true"></i><b>Over what you can pay</b></span></div>
        ${standing ? "" : waiting ? (ui.real ? "" : `<button type="button" class="ct-main" data-ct-act="nextDay" ${dock("main", [])}>Wait until ${esc(t.waiting.until)}</button>`) : `<button type="button" class="ct-main" data-ct-act="send" ${dock("main", sendHints(t, ui, counterOn))}${blockedSend ? " disabled" : ""}>${sendLabel(ui, counterOn)}</button>`}
        <p class="ct-blocked" data-ct-blocked hidden></p>
        <div class="ct-secondary">${sec.join("")}</div></div>`;
    }
    // Marks for the action-area layout (contract-talks.css): no offer form on the page, or nothing at all.
    const mark = `${formless ? " is-formless" : ""}${t.status === "on-hold" ? " is-empty" : ""}`;
    return `<section class="ct-col ct-move${mark}">${head}<div class="ct-move-body"><div class="ct-pane" data-ct-pane="offer"${ui.tab !== "offer" ? " hidden" : ""}>${offer}</div>${wide}${(t.status === "over" && (t.comeBack?.length || t.ending === "tests_market" || t.ending === "signed_elsewhere")) || t.status === "on-hold" ? "" : gm}${live}</div></section>`;
  }

  function shell(t, prev, ui, logo, typing) {
    const signed = t.status === "signed" ? bannerMarkup(t) : null;
    // The banner's entrance plays when the deal is struck here, not each time the page is drawn again afterwards.
    if (signed && prev && prev.status !== "signed") signed.centre = signed.centre.replace('class="ct-banner ', 'class="ct-banner is-arriving ');
    const isWide = Boolean(ui.real && ui.panels && ui.tab !== "offer" && !["signed", "on-hold", "over"].includes(t.status));
    return `<div class="ct${isWide ? " is-wide" : ""}" data-ct-status="${esc(t.status)}" data-ct-stage="${esc(t.stage || "")}"${ui.real && !isFA(t) ? " data-ct-nosim" : ""}>
      ${readMarkup(t, prev, logo)}
      <section class="ct-col ct-talks" aria-label="The talks"><div class="ct-title"><h4 class="ct-h">The talks</h4>${isFA(t) ? `<span class="ct-kind" data-ct-kind="${esc(t.kind)}">${esc(t.kindLabel || "")}${t.market?.day ? ` · Day ${esc(t.market.day)} of ${esc(t.market.dayCount)}` : ""}</span>` : ""}</div>
        ${statusMarkup(t)}
        ${signed ? `<div class="ct-signed">${signed.centre}</div>${signed.morale}` : `<div class="ct-thread" data-ct-thread>${threadMarkup(t, prev, logo, ui.view, typing)}</div>${moodMarkup(t, prev)}${calendarMarkup(t)}`}</section>
      ${moveMarkup(t, prev, ui, logo)}</div>`;
  }

  // The thread opens on its newest messages (UI notes Dec 10: the first one was cut in half with nothing to say there
  // was more above). The messages scroll on their own, under a fade while some sit above, and the answer date stays
  // pinned beneath them.
  function scrollThread(root) {
    const body = root?.querySelector?.("[data-ct-thread] .ct-thread-body");
    if (!body) { const box = root?.querySelector?.("[data-ct-thread]"); if (box) box.scrollTop = box.scrollHeight; return; }
    const mark = () => body.classList.toggle("is-cut", body.scrollTop > 2);
    body.scrollTop = body.scrollHeight;
    mark();
    body.onscroll = mark;
  }

  /* ---------- mount ---------- */
  function mount(el, talks, handlers, options = {}) {
    const logo = options.logo || (typeof teamLogoSrc === "function" ? teamLogoSrc : () => "");
    const inst = {talks: null, panels: options.panels || null, ui: {tab: "offer", stance: "none", draft: null, view: "latest", real: Boolean(options.real), panels: Boolean(options.panels), touched: false, quote: null, routes: options.payment?.quote?.routes || []}, busy: false, quoteTimer: 0, quoteKey: ""};
    // The offer the Cap and Analysis panels draw: the builder's draft; before any draft, his preferred length and
    // the middle of the range for it.
    function panelDraft() {
      const t = inst.talks, ui = inst.ui, cand = inst.panels?.candidate || {};
      let years = ui.draft.years, aav = ui.draft.aav;
      if (t.status === "before" && !ui.touched) {
        const open = openYears(t);
        const pref = Number(cand.preferred_years);
        years = open.some((e) => e.years === pref) ? pref : (open[0]?.years ?? years);
        const r = rangeFor(t, years);
        if (r.high > 0) aav = Math.round((r.low + r.high) / 2 * 10) / 10;
      }
      return {years, aav, option: ui.draft.promises.includes("Player option") ? "player" : "none"};
    }
    // Free agents: the Paid, Cap and Other views are the old signing page's own functions, fed by `panels`.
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
      if (ui.tab === "paid") return `<div class="ct-paidgrid">${sect("How It's Paid", g.freeAgencyPayMarkup(preview))}<section class="approved-card-panel fa-offer-cap ext-cap">${g.freeAgencyCapTableMarkup(preview)}</section></div>`;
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
      box.innerHTML = `<div class="player-card-page player-card-page--extension player-card-page--signing clipboard-player-card--extension"><div class="extension-page-impact" data-signing-open="${esc(ui.tab)}">${html}</div></div>`;
      box.hidden = false;
      wireFaPanel(box, cand);
    }
    // An extension's four-year payroll chart, in "Your move": the payroll with the deal being built, his new seasons
    // outlined, and one short line saying which deal that is. Before any offer it assumes his preferred length at the
    // middle of his range (panelDraft). It follows the salary and length as they change (update).
    function fillPayroll() {
      const box = el.querySelector("[data-ct-live-payroll]");
      if (!box) return;
      const t = inst.talks, cand = inst.panels?.candidate;
      let base = null;
      try { base = cand && typeof options.payroll === "function" ? options.payroll(t) : null; } catch { base = null; }
      const start = Number.parseInt(cand?.start_season, 10);
      if (!base || !Number.isFinite(start)) { box.hidden = true; box.innerHTML = ""; return; }
      const d = panelDraft(), p = clone(base);
      let row = p.rows.find((r) => String(r.id) === String(p.changedId));
      if (!row) { row = {id: p.changedId, name: t.player.name, salary_by_year: {}}; p.rows.push(row); }
      row.salary_by_year = {...row.salary_by_year};
      row.option_by_year = {...row.option_by_year};
      p.seasons.forEach((season) => {
        const year = Number.parseInt(season, 10);
        if (!(year >= start && year < start + d.years)) return;
        const old = Number(row.salary_by_year[season] || 0);
        row.salary_by_year[season] = d.aav;
        delete row.option_by_year[season];
        if (d.option === "player" && year === start + d.years - 1) row.option_by_year[season] = "player_option";
        p.payrollByYear[season] = Math.max(0, Number(p.payrollByYear[season] || 0) - old + d.aav);
      });
      p.scaleMaximum = Math.max(1, ...p.seasons.map((x) => Math.max(Number(p.payrollByYear[x] || 0), Number(p.capByYear[x]?.tax_line_millions || 0), Number(p.capByYear[x]?.hard_cap_millions || 0)))) * 1.06;
      box.innerHTML = `<div class="ct-subrow"><h4 class="ct-sub">Payroll</h4><span class="ct-live-note">with ${esc(contract(d.aav, d.years))}</span></div>${payrollMarkup({payroll: p})}`;
      box.hidden = false;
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
      if (sched) sched.innerHTML = schedMarkup(ui.quote);
      const field = el.querySelector("[data-ct-routefield]");
      if (field && !field.contains(document.activeElement)) { const off = el.querySelector("[data-ct-route]")?.disabled; field.outerHTML = routeField(ui, off); }
      const send = el.querySelector('[data-ct-act="send"]');
      if (send && inst.talks) send.disabled = allOver(inst.talks) || ui.quote?.ok === false || !can(inst.talks, ui.stance === "final" ? "final_offer" : "offer");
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

    function paint(t, prev, typing) {
      if (t.status === "signed" && !t.payroll && options.payroll) { try { t.payroll = withSignedDeal(options.payroll(t), t); } catch { /* chart unavailable */ } }
      inst.talks = t;
      if (t.status !== "before" && inst.ui.stance === "none") inst.ui.stance = "offer";
      try { inst.ui.otherCount = isFA(t) && inst.panels?.candidate ? globalThis.freeAgencyOtherWaysCount?.(inst.panels.candidate) ?? null : null; } catch { inst.ui.otherCount = null; }
      el.innerHTML = shell(t, prev, inst.ui, logo, typing);
      scrollThread(el);
      fitCalendar(el);
      el._ctLaid = Boolean(el.offsetParent);   // drawn while hidden: scrolled and fitted again when shown (startReal's check)
      requestAnimationFrame(() => requestAnimationFrame(() => {
        el.querySelectorAll("[data-ct-to]").forEach((n) => { for (const part of n.dataset.ctTo.split(";")) { const [k, v] = part.split(":"); n.style[k] = v; } });
        el.querySelectorAll(".ct-morale b").forEach((b) => b.classList.add("is-grown"));
      }));
      fillWide();
      fillPayroll();
      if (isFA(t) && !inst.ui.quote) requestQuote(true);
    }
    function render(t, prev) {
      if (!prev || t.status === "signed") { paint(t, prev || null, false); return; }
      const added = t.thread.length > prev.thread.length && t.thread.slice(prev.thread.length).some((e) => e.kind === "agent");
      if (added && !reduced()) {
        // Show your message and three dots first, then the reply replaces them.
        const partial = {...t, thread: t.thread.slice(0, t.thread.length - 1)};
        paint(partial, prev, true);
        setTimeout(() => { if (inst.talks === partial) paint(t, partial, false); }, 1000);
        inst.talks = partial;
      } else paint(t, prev, false);
    }
    function say(reason) {
      const n = el.querySelector("[data-ct-blocked]");
      if (n) { n.textContent = reason || ""; n.hidden = !reason; }
      // Talks on hold or over have no offer form to hold the line: the reason goes to the game's message instead, so a
      // move refused because the talks moved (PASS1-1213) never just repaints without a word.
      if (reason && (!n || n.offsetParent === null) && typeof globalThis.showToast === "function") globalThis.showToast(reason);
    }
    async function call(fn, ...args) {
      if (inst.busy || !fn) return;
      if (options.isStale?.()) { say("Checking his latest numbers. One moment."); return; }
      inst.busy = true;
      try {
        let next = await fn(...args);
        if (next && next.response) {
          const res = next;
          // "stale": the talks moved since this window was drawn (a new day, his answer, a lapsed counter). Nothing was
          // sent to him: the window shows the talks as they are now and says why (PASS1-1213).
          if (res.status === "stale" && res.talks) {
            try { options.onTalks?.(res.talks, res.panels, res.payment); } catch { /* the cache is best effort */ }
            const prev = inst.talks;
            if (res.talks.stage !== prev.stage || res.talks.date !== prev.date) { seed(res.talks); inst.ui.view = "latest"; inst.ui.quote = null; inst.quoteKey = ""; }
            paint(res.talks, prev, false);
            say(res.reason || "The talks moved since this window was drawn.");
            return;
          }
          if (res.status === "blocked" || res.status === "not_applied" || !res.talks) { say(res.reason || "That could not be done."); return; }
          // A signing shows at once (the banner's entrance plays), and the app catches up after it (UI notes Dec 7,
          // 9th batch: waiting for the refresh first gave a few seconds of nothing, then the banner just appeared).
          if (res.status === "signed") setTimeout(() => { Promise.resolve().then(() => options.onSigned?.(res)).catch(() => { /* best effort */ }); }, 1600);
          if (res.payment?.quote?.routes) inst.ui.routes = res.payment.quote.routes;
          try { options.onTalks?.(res.talks, res.panels, res.payment); } catch { /* the cache is best effort */ }
          next = res.talks;
        }
        if (next) {
          const prev = inst.talks;
          if (next.stage !== prev.stage) { seed(next); inst.ui.view = "latest"; }
          if (next.status === "signed" && prev.status !== "signed") { try { globalThis.GameSound?.play?.("deal"); } catch { /* quiet */ } }
          render(next, prev);
        }
      } catch (error) { say(error?.message || "That could not be done."); } finally { inst.busy = false; }
    }
    const terms = () => quoteTerms();
    const setLoading = (on) => { el.classList.toggle("is-busy", on); };
    el.addEventListener("click", (ev) => {
      const b = ev.target.closest("button");
      if (!b || !el.contains(b)) return;
      const ui = inst.ui;
      if (b.dataset.ctTab) {
        ui.tab = b.dataset.ctTab;
        const order = [...el.querySelectorAll("[data-ct-tab]")].map((x) => x.dataset.ctTab);
        el.querySelectorAll("[data-ct-pane]").forEach((p) => { p.hidden = p.dataset.ctPane !== ui.tab; });
        el.querySelectorAll("[data-ct-tab]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
        b.closest(".ct-long").style.setProperty("--k", Math.max(0, order.indexOf(ui.tab)));
        if (ui.panels) { el.querySelector(".ct")?.classList.toggle("is-wide", ui.tab !== "offer"); fillWide(); }
        return;
      }
      if (b.dataset.ctEarlier) { ui.view = b.dataset.ctEarlier; paint(inst.talks, inst.talks, false); return; }
      if (b.dataset.ctOpen) {
        const stance = b.dataset.ctOpen;
        if (stance === "offer" || stance === "final") ui.stance = stance;
        call(handlers.open, stance); return;
      }
      if (b.dataset.ctBack != null) {
        const i = Number(b.dataset.ctBack), c = inst.talks.comeBack[i], row = b.closest("[data-ct-back-row]");
        row?.classList.remove("is-flash"); void row?.offsetWidth; row?.classList.add("is-flash");
        if (c?.action?.call === "goTo") handlers.goTo?.(c.action.arg);
        else if (c?.action?.call === "reopen") call(handlers.reopen);
        else if (c?.action?.call === "offer") call(handlers.offer, {aav: c.action.arg.aav, years: c.action.arg.years, path: defaultPath(inst.talks), promises: c.action.arg.promises || [], ...(c.action.arg.minutes ? {minutes: c.action.arg.minutes} : {})}, {stage: inst.talks?.stage, date: inst.talks?.date});
        return;
      }
      if (b.dataset.ctYear) {
        ui.touched = true;
        ui.draft.years = Number(b.dataset.ctYear);
        b.closest(".ct-long").style.setProperty("--k", ui.draft.years - 1);
        el.querySelectorAll("[data-ct-year]").forEach((x) => x.setAttribute("aria-checked", String(x === b)));
        update(true); return;
      }
      if (b.dataset.ctPromise) {
        ui.touched = true;
        const k = b.dataset.ctPromise, on = ui.draft.promises.includes(k);
        ui.draft.promises = on ? ui.draft.promises.filter((x) => x !== k) : [...ui.draft.promises, k];
        // A player option changes what each salary is worth to him: the track is drawn again on the new terms.
        if (k === "Player option") { redrawTerms(`[data-ct-promise="${k}"]`); return; }
        b.classList.toggle("is-on", !on); b.setAttribute("aria-pressed", String(!on));
        if (k === "Minutes") { const m = el.querySelector(".ct-mins"); if (m) m.hidden = on; }
        update(); return;
      }
      if (b.dataset.ctPath || b.dataset.ctGuar) {
        ui.touched = true;
        if (b.dataset.ctPath) ui.draft.path = b.dataset.ctPath; else ui.draft.guaranteed = b.dataset.ctGuar === "true";
        // The salary path and the guarantee change what a salary is worth to him: his range, his ask and the marks
        // move to the new terms (PASS1-1213).
        redrawTerms(b.dataset.ctPath ? `[data-ct-path="${b.dataset.ctPath}"]` : `[data-ct-guar="${b.dataset.ctGuar}"]`);
        return;
      }
      const act = b.dataset.ctAct;
      // Every move carries what this window showed (its stage and day), and taking his counter carries the exact
      // counter shown: the server refuses either when the talks have moved since.
      const seen = {stage: inst.talks?.stage, date: inst.talks?.date};
      if (act === "leave") call(handlers.leaveOnTable, terms(), seen);
      else if (act === "withdraw") call(handlers.withdraw);
      else if (act === "send") call(ui.stance === "final" ? handlers.finalOffer : handlers.offer, terms(), seen);
      else if (act === "final") call(handlers.finalOffer, terms(), seen);
      // His terms, paid the way the window shows ("How you pay"): without it the game used its automatic route
      // (pass 1 review, round 2).
      else if (act === "accept") call(handlers.acceptCounter, inst.talks?.counter, seen, terms().route || null);
      else if (act === "away") call(handlers.stepAway);
      else if (act === "reopen") call(handlers.reopen);
      else if (act === "nextDay") call(handlers.nextDay);
    });
    // Draw the page again on the draft's new terms (the scale follows them), keeping focus on the control used.
    function redrawTerms(focusSelector) {
      const t = inst.talks;
      paint(t, null, false);
      update();
      try { el.querySelector(focusSelector)?.focus?.(); } catch { /* focus is best effort */ }
    }
    function update(moveBand) {
      const t = inst.talks, d = inst.ui.draft;
      const cap = maxFor(t, d.years, d.path);
      if (cap != null && d.aav > cap) d.aav = Math.floor(cap * 10) / 10;
      if (isFA(t)) requestQuote(false);
      const land = landing(t, d);
      const box = el.querySelector("[data-ct-aav]"), range = el.querySelector("[data-ct-range]");
      const over = el.querySelector("[data-ct-over]");
      if (over) over.hidden = !(cap != null && (overLimit(t, d.years, d.path) || d.aav >= cap - 1e-9));
      const send = el.querySelector('[data-ct-act="send"]');
      if (send) send.disabled = allOver(t) || (isFA(t) && inst.ui.quote?.ok === false) || !can(t, inst.ui.stance === "final" ? "final_offer" : "offer");
      if (box && document.activeElement !== box) box.value = d.aav.toFixed(1);
      if (range) range.value = d.aav;
      const total = el.querySelector("[data-ct-total]"); if (total) total.textContent = contract(d.aav, d.years);
      fillPayroll();
      const l = el.querySelector("[data-ct-lands] .ct-land");
      if (l) { l.className = `ct-land is-${land.tone}`; l.querySelector("b").textContent = land.label; }
      const note = el.querySelector("[data-ct-termsnote]");
      if (note) { const text = termsShort(t, d); note.textContent = text; note.title = termsNote(t, d); note.hidden = !text; }
      if (moveBand) {
        // The band follows the chosen length (the transitions on the band and its two values do the sliding).
        const b = bandGeo(t, d.years, d), band = el.querySelector(".ct-band");
        if (band) { band.style.left = at(b.l); band.style.width = span(b.w); }
        const lo = el.querySelector('[data-ct-end="low"]'), hi = el.querySelector('[data-ct-end="high"]');
        if (lo) { lo.style.left = at(b.l); lo.textContent = money(b.low); }
        if (hi) { hi.style.left = at(b.l + b.w); hi.textContent = money(b.high); }
      }
    }
    // Enter in the salary box sends the offer, as the Send button does (which may be in the action area below).
    el.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" || ev.isComposing || !ev.target.matches?.("[data-ct-aav]")) return;
      ev.preventDefault();
      const send = el.querySelector('[data-ct-act="send"]');
      if (send && !send.disabled) send.click();
    });
    el.addEventListener("change", (ev) => {
      const n = ev.target;
      if (n.matches?.("[data-ct-route]")) { inst.ui.touched = true; inst.ui.draft.route = n.value || ""; update(); }
    });
    el.addEventListener("input", (ev) => {
      const n = ev.target;
      if (n.matches?.("[data-ct-aav],[data-ct-range]")) { const v = Number(n.value); if (Number.isFinite(v)) { inst.ui.touched = true; inst.ui.draft.aav = Math.round(v * 10) / 10; update(); } }
      if (n.matches?.("[data-ct-mins]")) { inst.ui.draft.minutes = Number(n.value); const s = el.querySelector("[data-ct-mins-val]"); if (s) s.textContent = n.value; }
    });
    seed(talks);
    paint(talks, null, false);
    return {update(next, panels, payment) { const prev = inst.talks; if (panels) inst.panels = panels; if (payment?.quote?.routes) inst.ui.routes = payment.quote.routes; if (next.stage !== prev.stage) { seed(next); inst.ui.view = "latest"; inst.ui.quote = null; inst.quoteKey = ""; } render(next, prev); }, get talks() { return inst.talks; }, setLoading};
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
    // A free agent's page: talks first, unless he is plainly the old page's (an offer sheet or a restricted player of another team).
    if (options?.signing) { const p = options.signing.player; return Boolean(p) && !p.offer_sheet && !(p.restricted && !p.restricted.yours); }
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
    const seasons = Object.keys(dash.cap_by_year).sort().slice(0, 4);
    if (seasons.length < 4) return null;
    const id = talks.player.id;
    return {seasons, capByYear: dash.cap_by_year, changedId: id, colorIds: dash.rotation.map((p) => String(p.id)).sort(),
      rows: dash.rotation.filter((p) => p.salary_by_year).map((p) => ({id: p.id, name: p.name, salary_by_year: p.salary_by_year, option_by_year: p.id === id ? {} : p.option_by_year || {}})),
      payrollByYear: Object.fromEntries(seasons.map((x) => [x, Number(dash.cap_by_year[x]?.salary_total_millions ?? dash.cap_by_year[x]?.cap_payroll_millions ?? 0)])),
      scaleMaximum: Math.max(1, ...seasons.map((x) => Math.max(Number(dash.cap_by_year[x]?.salary_total_millions || 0), Number(dash.cap_by_year[x]?.tax_line_millions || 0), Number(dash.cap_by_year[x]?.hard_cap_millions || 0)))) * 1.06};
  }
  // After a signing: the app's dashboard takes the new payroll and the player's header shows his new contract.
  async function afterSigning(el, res, playerId) {
    const st = appState();
    if (res.dashboard && st) { st.data.dashboard = res.dashboard; st.data.statusDashboard = res.dashboard; }
    try { globalThis.GameSound?.play?.("deal"); } catch { /* quiet */ }
    try { await globalThis.refreshHome?.(); } catch { /* best effort */ }
    try { await loadPromises(); } catch { /* the marks come with the next refresh */ }
    try {
      if (st && st.playerCardDetails) delete st.playerCardDetails[playerId];
      const detail = await globalThis.loadPlayerCardDetail?.(playerId);
      // A card that is rebuilt later (the signing window list) must carry his new contract, not the one it opened with.
      for (const entry of st?.clipboardPlayerCards || []) if (entry.context && String(entry.context.playerId) === String(playerId) && detail) entry.context.detail = detail;
      const paint = () => {
        const host = document.querySelector(`[data-ct-host][data-ct-player="${playerId}"]`);
        const card = host?.closest("[data-player-pages]");
        if (!detail || !card) return;
        const line = card.querySelector(".approved-profile-name p");
        if (line && !line.querySelector(".ct-promise-mark")) line.insertAdjacentHTML("beforeend", promiseMark(playerId));
        const facts = card.querySelector(".player-header-facts");
        if (facts && typeof globalThis.playerHeaderFacts === "function") facts.outerHTML = globalThis.playerHeaderFacts(detail);
      };
      paint();
      setTimeout(paint, 1500);
    } catch { /* the page keeps its old row */ }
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
    const live = mount(el, res.talks, realHandlers(id), {logo: typeof teamLogoSrc === "function" ? teamLogoSrc : () => "", real: true, panels: res.panels || null, payment: res.payment || null, quote, payroll: payrollFromApp, onTalks: (talks, panels, payment) => roomCache.set(cacheKey(id), stamp({...(roomCache.get(cacheKey(id)) || res), talks, ...(panels ? {panels} : {}), ...(payment ? {payment} : {})})), isStale: () => isStale(id),
      onSigned: (r) => { roomCache.set(cacheKey(id), stamp({...res, talks: r.talks, status: "ok", signedFinal: true})); return afterSigning(el, r, id); }});
    el._ct = live;
    return live;
  }

  async function startReal(el) {
    const id = el.dataset.ctPlayer;
    let live = null, fetching = false;
    // Returns false when it could not ask yet (the app is busy), so the caller tries again on the next tick.
    const refetch = async () => {
      if (fetching || !live) return false;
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
      live = mount(el, fresh, handlers, {logo: ctx.teamLogo});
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

  globalThis.ContractTalks = Object.freeze({worthOf, onTerms, termsNote, termsShort, counterPayload, tableOf, shown(root) { root?.querySelectorAll?.("[data-ct-host]").forEach((host) => host._ctCheck?.()); }, demoEnabled, realFor, interestLevel, interestMarkup, rivalMarkup, promiseMark, promiseWarningMarkup, warningsMarkup, breakLine, loadPromises, afterTrade, setPromises(v) { promiseState = v || {}; }, pageMarkup, attach, mount, states: STATES, sample, landing, agencyFor, context, termsPayload, calendarLayout, calendarMarkup, fitCalendar, answerLine, domain, suitorsMarkup});
})();
