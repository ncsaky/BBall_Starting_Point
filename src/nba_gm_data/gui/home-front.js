/* Home › Today as a front page (UI polish pass, 2026-11-26; user: "the homepage just shows a couple tables. It should
   show stuff that would be most engaging to a player like the trade market, any ongoing trade rumors, standings,
   things going against expectation, league leaders, winners, the state of your team, injuries, signings, whatever
   deadlines are coming up").

   One page, read top to bottom: your team right now (last result, next game, form, morale, who is out), then three
   columns: the league (headlines, last night's scores), the table (your conference, teams beating or missing what
   their roster suggests) and the market (offers to you, players being shopped, the stat leaders, what is coming up).
   Everything shown is data the game already holds; nothing is invented here:
     state.data.statusDashboard   record, last_games, next_games, health_summary, rotation
     state.data.dashboardStandings, dashboardSummaryLeaders, dashboardMorale, dashboardCalendar, dashboardOffers
     state.data.dashboardTrends.roster_ranks   every team's roster rating rank (team_identity_report)
     state.home.league_events, the trade_market action (loaded once a game day)
   Every line opens the place it summarises (a box score, a player card, a tab, the trade room). */
(() => {
  "use strict";
  const app = () => (typeof state !== "undefined" ? state : null);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  // app.js's functions are declared at the top level of a classic script, so they are reachable as globals.
  const call = (name, ...args) => { try { return typeof globalThis[name] === "function" ? globalThis[name](...args) : undefined; } catch { return undefined; } };
  const abbrevOf = (team) => String(team?.abbrev || team || "").replace(/^team_/, "").toUpperCase();
  const logo = (team) => call("teamLogoSrc", abbrevOf(team)) || "";
  const logoImg = (team, cls = "front-logo") => (logo(team) ? `<img class="${cls}" src="${esc(logo(team))}" alt="" loading="lazy" decoding="async">` : "");
  const shortDate = (iso) => call("formatDashboardShortDate", iso) || String(iso || "");
  const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

  // ---------- The table: seeds, games behind, and where a record stands against the roster's rating.
  function table(st) {
    const rows = (st?.data?.dashboardStandings?.standings || []).map((row) => ({
      abbrev: abbrevOf(row.team_abbrev || row.team), id: row.team_id || row.team?.id || "", conference: row.team?.conference || "",
      wins: Number(row.wins || 0), losses: Number(row.losses || 0), pct: Number(row.win_pct || 0), diff: Number(row.point_diff || 0), games: Number(row.games || 0),
    }));
    const order = (a, b) => b.pct - a.pct || b.diff - a.diff || a.abbrev.localeCompare(b.abbrev);
    const league = [...rows].sort(order);
    league.forEach((row, index) => { row.leagueRank = index + 1; });
    for (const conference of new Set(rows.map((row) => row.conference))) {
      const group = league.filter((row) => row.conference === conference);
      group.forEach((row, index) => { row.seed = index + 1; row.behind = ((group[0].wins - row.wins) + (row.losses - group[0].losses)) / 2; });
    }
    return league;
  }

  // Teams whose record sits furthest from their roster's rating rank (both are league ranks, 1 to 30).
  function surprises(st, league) {
    const rosterRank = new Map((st?.data?.dashboardTrends?.roster_ranks || []).map((row) => [String(row.team_id), Number(row.rank)]));
    const rated = league.filter((row) => row.games >= 10 && rosterRank.get(row.id) > 0).map((row) => ({...row, roster: rosterRank.get(row.id), gap: rosterRank.get(row.id) - row.leagueRank}));
    const over = rated.filter((row) => row.gap >= 4).sort((a, b) => b.gap - a.gap).slice(0, 3);
    const under = rated.filter((row) => row.gap <= -4).sort((a, b) => a.gap - b.gap).slice(0, 3);
    return {over, under};
  }


  // ---------- Health and mood, in one small strip: who is out (face, name, games left), the four team moods as
  // coloured numbers, and any of your players who have spoken up (face, name, a mood dot). Nothing is written out.
  const lastName = (name) => String(name || "").trim().split(/\s+/).slice(1).join(" ") || String(name || "");
  const faceChip = (row) => (row.headshot_url ? `<img src="${esc(row.headshot_url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : "");
  // Injuries, the four moods and who has spoken up are off the front page for now (user, 2026-12-04).
  const STATUS_ON_HOME = false;
  function statusStrip(st, dash) {
    const out = new Set(dash.health_summary?.unavailable_player_ids || []);
    const hurt = (dash.rotation || []).filter((row) => out.has(row.id));
    const chip = (row, tail, tone, title) => `<button type="button" class="front-chip ${tone}" data-front-player="${esc(row.id)}" title="${esc(title)}"><span class="front-chip-face">${faceChip(row)}</span><b>${esc(lastName(row.name))}</b>${tail}</button>`;
    const hurtChips = hurt.slice(0, 4).map((row) => {
      const games = call("injuryGamesRemaining", row);
      return chip(row, `<i>${games ? `${games} game${games === 1 ? "" : "s"}` : "Out"}</i>`, "is-hurt", `${row.name}: ${games ? `out about ${games} game${games === 1 ? "" : "s"}` : "out"}`);
    }).join("") + (hurt.length > 4 ? `<em>+${hurt.length - 4}</em>` : "");
    const injuryLine = `<div class="front-line is-injuries"><span class="front-mark is-hurt" aria-hidden="true">✚</span>${hurtChips || `<em>No injuries</em>`}</div>`;

    const morale = st?.data?.dashboardMorale || {};
    const number = (value) => Number(value?.overall ?? value);
    const players = (morale.players || []).map((item) => number(item.morale)).filter(Number.isFinite);
    const meters = [
      ["Locker room", players.length ? players.reduce((sum, value) => sum + value, 0) / players.length : NaN],
      // The owner's meter is your job security (owner.py); shown only when it moves (Stage 2, owner feature on).
      ["Job security", number(morale.job_security?.value), {secure: "is-good", review: "is-mid", ultimatum: "is-bad"}[morale.job_security?.stage]],
      ["Fans", number(morale.fan_confidence)],
    ].filter(([, value]) => Number.isFinite(value));
    const tone = (value) => (value >= 67 ? "is-good" : value >= 45 ? "is-mid" : "is-bad");
    const meterBlock = meters.length ? `<button type="button" class="front-meters" data-front-go="office" title="Your job and your staff">${meters.map(([label, value, stageTone]) => `<span class="front-meter ${stageTone || tone(value)}"><small>${label}</small><b>${Math.round(value)}</b></span>`).join("")}</button>` : "";
    const upset = (dash.rotation || []).filter((row) => ["restless", "unhappy", "wants_out"].includes(row.mood?.stage));
    const upsetChips = upset.slice(0, 2).map((row) => chip(row, `<u class="front-mood is-${esc(row.mood.stage)}" aria-hidden="true"></u>`, "is-upset", [row.name, row.mood.word, row.mood.reason].filter(Boolean).join(": "))).join("") + (upset.length > 2 ? `<em>+${upset.length - 2}</em>` : "");
    return `<div class="front-status">${injuryLine}<div class="front-line is-mood">${meterBlock}${upsetChips}</div></div>`;
  }

  // ---------- Your team, right now.
  function hero(st, league, mine) {
    const dash = st?.data?.statusDashboard || st?.data?.dashboard || {};
    const strip = STATUS_ON_HOME ? statusStrip(st, dash) : "";
    if (!offseason(st)) return strip ? `<header class="front-hero">${strip}</header>` : "";
    // From the lottery to camp there are no results to lead with: the payroll, the room under the lines and the
    // roster do (the same numbers Front Office > Payroll shows).
    const cap = dash.cap_summary || {};
    const money = (value) => `$${Math.abs(Number(value)).toFixed(1)}M`;
    const has = (value) => value !== null && value !== undefined && Number.isFinite(Number(value));
    const figure = (label, big, foot, tone = "", go = "payroll", title = "") => `<button type="button" class="front-game front-figure" data-front-go="${go}"${title ? ` title="${title}"` : ""}><small>${label}</small><span class="front-score">${big}</span><span class="front-versus ${tone}">${foot}</span></button>`;
    const blocks = [];
    if (has(cap.salary_total_millions)) blocks.push(figure("Payroll", money(cap.salary_total_millions), has(cap.tax_space_millions) ? `${money(cap.tax_space_millions)} ${Number(cap.tax_space_millions) >= 0 ? "under" : "over"} the tax line` : "", Number(cap.tax_space_millions) < 0 ? "front-loss" : ""));
    if (has(cap.cap_room_millions)) blocks.push(figure("Cap room", Number(cap.cap_room_millions) > 0 ? money(cap.cap_room_millions) : "None", has(cap.hard_cap_space_millions) ? `${money(cap.hard_cap_space_millions)} ${Number(cap.hard_cap_space_millions) >= 0 ? "under" : "over"} the hard cap` : "", "", "capspace", "Free agency: who you can sign with it"));
    const roster = (dash.rotation || []).length;
    const open = Number(cap.ledger?.empty_roster_spots);
    // The game's open-spot figure counts places under the minimum of twelve, so none of those is not a full roster.
    if (roster) blocks.push(figure("Roster", `${roster} players`, !Number.isFinite(open) ? "" : open > 0 ? `${open} open spot${open === 1 ? "" : "s"}` : roster >= 15 ? "Full" : "of 15 places", "", "roster-screen", "Your depth chart"));
    return `<header class="front-hero is-offseason">${blocks.join("")}${strip}</header>`;
  }

  // No games are played from the lottery to training camp (progress.js knows the phases).
  function offseason(st) {
    const phase = String(st?.home?.save?.phase || "");
    return Boolean(phase) && typeof window !== "undefined" && window.GameProgress?.PHASES?.[phase]?.games === false;
  }

  // OFFER-PROTO-1215: where talks would stand with each of them if he were asked today (action "extension_board",
  // read-only: a preview is not a refusal and nothing is stored). Read once per save and day, after Today is drawn;
  // no request while a sim runs. The word is short; the reason and the dates are in its hover.
  const extBoard = {key: "", data: null, asking: false, failed: false};
  const EXT_RANK = {offer: -1, willing: 0, talking: 1, on_hold: 2, waits: 3, asked_out: 4, over: 5, signed: 6, unknown: 7, not_yet: 8};
  const EXT_WORD = {offer: "Offer waits", willing: "Will talk", talking: "Talking", waits: "Waits for market", asked_out: "Asked out", over: "Talks over",
    signed: "Signed", unknown: "Unknown", not_yet: "Not yet"};
  const EXT_TONE = {offer: "warn", willing: "good", talking: "accent", on_hold: "warn", waits: "warn", asked_out: "bad", over: "bad", signed: "good", unknown: "quiet", not_yet: "quiet"};
  // An inline colour: the clear-glass look whitens every other text colour (glass-clear.css keeps [style*="color"]).
  const EXT_INK = {good: "var(--gm-good)", accent: "var(--gm-accent)", warn: "var(--gm-warn)", bad: "var(--gm-bad)", quiet: "var(--gm-ink-2)"};
  function extensionBoard(st) {
    // A talks move, a signing or a trade the same day asks again (Smooth.changes counts the requests that changed the save).
    const key = `${st?.currentSave || ""}|${st?.home?.save?.current_date || ""}|${globalThis.Smooth?.changes || 0}`;
    if (extBoard.key !== key) Object.assign(extBoard, {key, data: null, asking: false, failed: false});
    // A failed read is not asked again until the key changes (every Home redraw re-asked: Pass 5 review).
    if (!extBoard.data && !extBoard.asking && !extBoard.failed && !st?.simulationRunning && typeof globalThis.action === "function" && typeof globalThis.savePayload === "function") {
      extBoard.asking = true;
      globalThis.action("extension_board", globalThis.savePayload()).then((data) => {
        if (extBoard.key !== key) return;
        extBoard.data = data || {rows: []};
        repaint();
      }, () => { if (extBoard.key === key) Object.assign(extBoard, {asking: false, failed: true}); });
    }
    return new Map((extBoard.data?.rows || []).map((row) => [String(row.player_id), row]));
  }
  // Your players who can sign an extension now (the same flag the Contracts table marks).
  function eligible(st) {
    const dash = st?.data?.statusDashboard || {};
    const list = (dash.rotation || []).filter((row) => row.extension_eligible);
    // No one can be extended (most of the summer): nothing to ask the server about (review, Dec 15).
    const stance = list.length ? extensionBoard(st) : new Map();
    const rows = list
      .map((row, index) => ({row, index, ext: stance.get(String(row.id))}))
      .sort((a, b) => (EXT_RANK[a.ext?.status] ?? 9) - (EXT_RANK[b.ext?.status] ?? 9) || a.index - b.index).map((item) => item.row);
    if (!rows.length) return "";
    const word = (ext) => ext ? (ext.status === "on_hold" ? ext.word : EXT_WORD[ext.status] || ext.word) : "";
    const mark = (row) => { const ext = stance.get(String(row.id)); const tone = EXT_TONE[ext?.status] || "quiet"; return ext ? `<em class="front-ext is-${tone}" style="color: ${EXT_INK[tone]}" title="${esc(ext.title || "")}">${esc(word(ext))}</em>` : ""; };
    // Signed seasons only: option years are a choice still (user, 2026-12-06). Seasons already paid don't count (Pass 4:
    // all summer the finished season was still "a year left").
    const from = String(st?.home?.save?.contract_season || st?.home?.save?.season || "");
    const left = (row) => Object.entries(row.salary_by_year || {}).filter(([season, value]) => Number(value) > 0 && !row.option_by_year?.[season] && (!from || season >= from)).length;
    return `<section class="front-block front-eligible"><h2><button type="button" data-front-go="contracts">Can be extended</button></h2>
      <div class="front-list front-movelist">${rows.slice(0, 10).map((row) => `<button type="button" class="front-move" data-front-player="${esc(row.id)}">
        <span class="front-face">${row.headshot_url ? `<img src="${esc(row.headshot_url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ""}</span>
        <b><span>${esc(row.name)}</span>${left(row) ? `<small>${left(row)} year${left(row) === 1 ? "" : "s"} left</small>` : ""}</b><i>${mark(row)}</i></button>`).join("")}</div></section>`;
  }

  // The summer's biggest signatures: extensions and free-agent deals, largest first (the same league events as the news).
  function moves(st) {
    const rows = [];
    for (const event of st?.home?.league_events?.events || []) {
      const details = event.details || {};
      const signed = event.kind === "free_agent_signing" || event.kind === "free_agency_signing";
      if (!(signed || (event.kind === "extension" && (details.annual_salary || details.contract)))) continue;
      const subject = (event.activity_groups || []).flatMap((group) => group.subjects || []).find((item) => item.id === (details.player_id || (event.player_ids || [])[0])) || {};
      const yearly = Number(details.aav_millions) || Number(details.annual_salary) / 1e6 || 0;
      const years = Number(details.years || details.contract?.years || 0);
      if (!subject.name || !yearly) continue;
      rows.push({id: subject.id, name: subject.name, face: subject.headshot_url || "", team: abbrevOf(details.team_id || (event.team_ids || [])[0]), kind: signed ? "Signed" : "Extended", yearly, years, date: event.date});
    }
    if (!rows.length) return "";
    rows.sort((a, b) => b.yearly * Math.max(1, b.years) - a.yearly * Math.max(1, a.years));
    return `<section class="front-block front-moves"><h2><span>Biggest deals</span></h2>
      <div class="front-list front-movelist">${rows.slice(0, 14).map((row) => `<button type="button" class="front-move" data-front-player="${esc(row.id)}" title="${esc(`${shortDate(row.date)}: ${row.kind === "Signed" ? "signed with" : "extended by"} ${row.team}`)}">
        <span class="front-face">${row.face ? `<img src="${esc(row.face)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : logoImg(row.team)}</span>
        <b>${esc(row.name)}</b><span title="${esc(`${row.kind === "Signed" ? "Signed with" : "Extended by"} ${row.team}`)}">${logoImg(row.team)}</span><i>$${row.yearly.toFixed(1)}M${row.years ? ` × ${row.years}` : ""}</i></button>`).join("")}</div></section>`;
  }

  // ---------- Storylines (user, 2026-11-26: "it is fun to follow a narrative and see its conclusion ... we have those
  // events happening and panning out, but nothing really watching them"). A storyline is a thread of things the game
  // already recorded about one person or one job, in date order: a player whose extension talks stalled, who asked
  // out, who is being shopped, who was traded or signed; a coach fired and the hire that followed; an award race
  // changing hands; a player of yours who is unhappy right now. Nothing is predicted and no step is invented: every
  // step is a stored league event, a row of the trade market, the award race's weekly ranks or today's morale.
  // A sim empties what was loaded and asks again: until the answers are back, the last ones stand, so storylines do
  // not drop off the page and come back a moment later.
  const kept = {save: "", shopped: null, extra: null};
  function lastLoaded(st) {
    const save = st?.currentSave || "";
    if (kept.save !== save) Object.assign(kept, {save, shopped: null, extra: null});
    kept.shopped = st?.data?.tradeMarket?.shopped || kept.shopped;
    kept.extra = st?.data?.homeStories || kept.extra;
    return kept;
  }
  function storylines(st, mine) {
    const loaded = lastLoaded(st);
    const events = [...(st?.home?.league_events?.events || [])].filter((event) => event && event.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const people = new Map();
    for (const event of events) for (const group of event.activity_groups || []) for (const subject of group.subjects || []) {
      if (subject?.id && !people.has(subject.id)) people.set(subject.id, subject);
    }
    const today = String(st?.home?.save?.current_date || "");
    const threads = new Map();
    const thread = (key, seed) => { if (!threads.has(key)) threads.set(key, {key, steps: [], ...seed}); return threads.get(key); };
    const team = (id) => abbrevOf(id);
    // 1. Players: talks stall or he asks out (the start), the market (the middle), a trade or a signature (the end).
    for (const event of events) {
      const details = event.details || {};
      const id = details.player_id || (event.player_ids || [])[0];
      if (event.kind === "trade_demand" && id) {
        thread(`player:${id}`, {kind: "player", id, team: team(details.team_id || (event.team_ids || [])[0])}).steps.push({type: "demand", date: event.date, text: `Asked out of ${team(details.team_id || (event.team_ids || [])[0])}`});
      } else if (event.kind === "extension" && id && !details.annual_salary && !details.contract) {
        const club = team(details.team_id || (event.team_ids || [])[0]);
        thread(`player:${id}`, {kind: "player", id, team: club}).steps.push({type: "stalled", date: event.date, text: details.team_passed_on_extension ? `${club} passed on an extension` : `Extension talks with ${club} stalled`});
      }
    }
    for (const row of loaded.shopped || []) {
      const id = row.player_id;
      if (!id) continue;
      const entry = thread(`player:${id}`, {kind: "player", id, team: abbrevOf(row.team)});
      entry.name ||= row.player_name; entry.face ||= row.headshot_url; entry.team = abbrevOf(row.team) || entry.team;
      const count = Number(row.interested_count || 0);
      entry.steps.push({type: row.stage === "bidding war" ? "bidding" : "market", date: row.started || "", text: row.stage === "bidding war" ? `Bidding war, ${count} team${count === 1 ? "" : "s"}` : `On the market, ${count} team${count === 1 ? "" : "s"} interested`, until: row.decide_by || ""});
      if (row.stage === "sold") entry.steps.push({type: "traded", date: "", text: `Sold to ${abbrevOf(row.sold_to) || "another team"}`});
    }
    for (const event of events) {
      const details = event.details || {};
      if (event.kind === "trade") {
        const legs = details.transfers || [{from_team_id: details.from_team_id, to_team_id: details.to_team_id, assets: details.from_assets}, {from_team_id: details.to_team_id, to_team_id: details.from_team_id, assets: details.to_assets}];
        for (const leg of legs) for (const asset of leg.assets || []) {
          const entry = asset?.kind === "player" ? threads.get(`player:${asset.id}`) : null;
          if (entry && !entry.steps.some((step) => step.type === "traded" && step.date)) {
            entry.steps = entry.steps.filter((step) => !(step.type === "traded" && !step.date));
            entry.steps.push({type: "traded", date: event.date, text: `Traded to ${team(leg.to_team_id)}`});
          }
        }
      } else if (event.kind === "extension" && (details.annual_salary || details.contract)) {
        const entry = threads.get(`player:${details.player_id || (event.player_ids || [])[0]}`);
        const years = Number(details.years || details.contract?.years || 0);
        if (entry) entry.steps.push({type: "signed", date: event.date, text: `Extended${Number(details.aav_millions) ? ` for $${Number(details.aav_millions).toFixed(1)}M${years ? ` × ${years}` : ""}` : ""}`});
      } else if (event.kind === "free_agent_signing" || event.kind === "free_agency_signing") {
        const entry = threads.get(`player:${details.player_id || (event.player_ids || [])[0]}`);
        if (entry) entry.steps.push({type: "signed", date: event.date, text: `Signed with ${team(details.team_id || (event.team_ids || [])[0])}`});
      }
    }
    // Your own trades are always a storyline, whether or not anything led up to them, and so is every draft-night trade.
    for (const event of events) {
      const groups = event.kind === "trade" ? event.activity_groups || [] : [];
      const got = groups.find((group) => group.team === mine)?.subjects || [];
      const others = groups.filter((group) => group.team !== mine);
      const sent = others.flatMap((group) => group.subjects || []);
      const yours = Boolean(mine) && Boolean(got.length || sent.length) && (event.team_ids || []).map(team).includes(mine);
      if (!yours && !(event.draft_night && groups.some((group) => (group.subjects || []).length))) continue;
      const partners = [...new Set((event.team_ids || []).map(team).filter((club) => club && club !== mine))];
      const words = (subjects) => {
        const names = subjects.map((subject) => (subject.kind === "pick" ? `a ${subject.season} ${Number(subject.round) === 1 ? "first" : "second"}` : subject.name)).filter(Boolean);
        return names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] || "nothing";
      };
      const star = groups.flatMap((group) => group.subjects || []).filter((subject) => subject.kind === "player").sort((a, b) => Number(b.overall || 0) - Number(a.overall || 0))[0];
      const key = `deal:${event.id || `${event.date}:${partners.join("-")}:${star?.id || ""}`}`;
      threads.set(key, {key, kind: "deal", deal: true, name: yours ? `Trade with ${partners.join(" and ")}` : `${partners.length > 2 ? `${partners.slice(0, -1).join(", ")} and ${partners.at(-1)}` : partners.join(" and ")} trade`, team: yours ? mine : partners[0], face: star?.headshot_url || "",
        steps: [{type: "traded", date: event.date, text: yours ? `Got ${words(got)} for ${words(sent)}` : groups.filter((group) => (group.subjects || []).length).map((group) => `${group.team} gets ${words(group.subjects)}`).join("; ")}]});
    }
    // 2. Coaches: a firing, then the hire for the same job.
    for (const event of events) {
      const details = event.details || {};
      const club = team((event.team_ids || [])[0]);
      const job = String(details.slot || "").replace(/_/g, " ");
      if (!club || !job) continue;
      if (event.kind === "staff_fire") {
        const entry = thread(`staff:${club}:${details.slot}`, {kind: "staff", team: club, name: `${club} ${job}`, face: people.get(details.staff_id)?.headshot_url || ""});
        entry.steps.push({type: "fired", date: event.date, text: `Fired ${details.staff_name || "the coach"}${details.reason ? ` (${String(details.reason).replace(/\.$/, "")})` : ""}`});
      } else if (event.kind === "staff_hire" && details.action !== "retain") {
        const entry = threads.get(`staff:${club}:${details.slot}`);
        if (entry && entry.steps.some((step) => step.type === "fired" && step.date <= event.date)) entry.steps.push({type: "hired", date: event.date, text: `Hired ${details.staff_name || "a replacement"}`});
      }
    }
    // 3. An award race that changed hands this week.
    for (const [award, race] of Object.entries(st?.data?.dashboardSummaryLeaders?.award_races || {})) {
      const lead = (race || []).find((row) => Number(row.rank) === 1);
      const passed = (race || []).find((row) => Number(row.previous_week_rank) === 1 && Number(row.rank) > 1);
      if (!lead || !passed || !(Number(lead.previous_week_rank) > 1)) continue;
      threads.set(`award:${award}`, {key: `award:${award}`, kind: "award", id: lead.player_id, name: `${award} race`, face: lead.headshot_url || "", team: abbrevOf(lead.team_abbrev),
        steps: [{type: "lead", date: "", text: `${lead.player_name} took the lead from ${passed.player_name} this week`}]});
    }
    // Your scouting lead's calls for the coming class (PASS86): yours alone, one line on the day with both names.
    for (const made of st?.home?.scout_calls || []) {
      const entry = thread(`call:${made.date}:${made.lead_id}`, {kind: "call", team: mine, name: made.lead_name, face: "", first: made.prospects[0]?.prospect_id, year: made.draft_year});
      entry.steps.push({type: "call", date: made.date, text: `Believes in ${made.prospects.map((row) => row.name).join(" and ")}`, prospects: made.prospects, year: made.draft_year});
    }
    // In-season honors (honors.py): each Player of the Week and Month, on the day it is announced.
    const HONORS = {POTW: "Player of the Week", POTM: "Player of the Month", ROTM: "Rookie of the Month"};
    for (const event of events) {
      const details = event.details || {};
      if (event.kind !== "honor" || !HONORS[details.kind]) continue;
      const entry = thread(`honor:${event.id}`, {kind: "player", id: details.player_id, team: team(details.team_id), honor: HONORS[details.kind]});
      entry.steps.push({type: "honor", date: event.date, text: `${details.conference}: ${Number(details.points).toFixed(1)} points, ${details.wins}-${details.losses}`});
    }
    // 4. Your own room: players who have spoken up (PLAYERS-AS-PEOPLE mood ladder; the same word as the roster mark).
    const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const byDate = (iso) => (iso && iso.length >= 10 ? `${SHORT_MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}` : "");
    for (const row of st?.data?.statusDashboard?.rotation || []) {
      const mood = row.mood;
      if (!row.id || !mood || !mood.stage || mood.stage === "content") continue;
      const entry = thread(`player:${row.id}`, {kind: "player", id: row.id, team: mine});
      entry.name ||= row.name; entry.face ||= row.headshot_url || "";
      const reason = mood.reason ? mood.reason.charAt(0).toUpperCase() + mood.reason.slice(1) : "";
      if (mood.stage === "wants_out") entry.steps.push({type: "demand", date: "", text: `${mood.public ? "Asked for a trade" : "Asked privately for a trade"}${mood.by ? ` by ${byDate(mood.by)}` : ""}${reason ? `. ${reason}` : ""}`});
      else entry.steps.push({type: mood.stage === "restless" ? "restless" : "unhappy", date: "", text: reason || mood.word});
    }
    // 5. From the home_storylines action (asked for once a game day): the trade market's own ledger, this season's
    // results, the injury log and the coaches' review numbers.
    const extra = loaded.extra || {};
    const assets = (labels) => {
      const short = (labels || []).map((label) => String(label).split(/[:;(]/)[0].trim()).filter(Boolean);
      return short.length ? `${short.slice(0, 2).join(" and ")}${short.length > 2 ? ` and ${short.length - 2} more` : ""}` : "a package";
    };
    // Trade talks come out a piece at a time (user, 2026-11-26: "they evolve by getting more and more revealing").
    // The first round is only that two teams are talking; the second hints at who (his position, young or
    // veteran); the third names him; the fourth says what is on the table; then each change of the offer, a final
    // offer, and the end: done, or broken off (user, checkpoint 11: slower, a hint before the name). A player who
    // is already publicly in play (he asked out, he is being shopped) is named from the start.
    const hint = (player) => {
      const spot = String(player?.position || "").toUpperCase();
      const role = spot.startsWith("C") ? "center" : spot.includes("G") ? "guard" : spot.includes("F") ? "forward" : "player";
      const age = Number(player?.age);
      return `a ${age && age <= 23 ? "young " : age >= 31 ? "veteran " : ""}${role}`;
    };
    const suitors = new Map();
    for (const talk of extra.talks || []) if (talk.player?.player_id && (talk.rounds || []).length) suitors.set(talk.player.player_id, (suitors.get(talk.player.player_id) || 0) + 1);
    const outed = new Set((extra.talks || []).filter((talk) => (talk.rounds || []).length >= 3 || (talk.status === "closed" && talk.outcome === "traded")).map((talk) => talk.player?.player_id));
    for (const talk of [...(extra.talks || [])].sort((a, b) => String(a.opened || "").localeCompare(String(b.opened || "")))) {
      const rounds = talk.rounds || [];
      const id = talk.player?.player_id;
      if (!rounds.length || !id || !talk.buyer || !talk.seller) continue;
      const done = talk.status === "closed" && talk.outcome === "traded";
      // Publicly in play already (asked out, shopped), or several teams are after him: the player is no secret.
      const known = threads.has(`player:${id}`) || (outed.has(id) && suitors.get(id) > 1);
      const named = known || outed.has(id);
      const steps = [{type: "talks", date: rounds[0].date || talk.opened || "", text: known ? `${talk.buyer} opened talks with ${talk.seller} about him` : `${talk.buyer} and ${talk.seller} opened trade talks`}];
      if (!known && !done && rounds[1]) steps.push({type: "hint", date: rounds[1].date, text: `The talks are about ${hint(talk.player)} on ${talk.seller}`});
      if (named && !known && !done && rounds[2]) steps.push({type: "target", date: rounds[2].date, text: `It is ${talk.player.name}`});
      else if (known && !done && rounds[1]) steps.push({type: "talks", date: rounds[1].date, text: JSON.stringify(rounds[1].offer?.[talk.buyer] || []) !== JSON.stringify(rounds[0].offer?.[talk.buyer] || []) ? `${talk.buyer} came back with a new offer` : `${talk.buyer} and ${talk.seller} talked again`});
      let shown = "";
      const offersFrom = known ? 2 : 3;   // the offer comes out a round after the name
      rounds.forEach((round, index) => {
        const offered = JSON.stringify(round.offer?.[talk.buyer] || []);
        if (index >= offersFrom && offered !== shown) steps.push({type: "offer", date: round.date, text: `${talk.buyer} ${shown ? "changed its offer:" : "has offered"} ${assets(round.offer?.[talk.buyer])}`});
        if (index >= offersFrom) shown = offered;
        for (const club of round.final_by || []) steps.push({type: "final", date: round.date, text: `${club} made a final offer`});
      });
      if (done) steps.push({type: "traded", date: talk.closed_date || "", text: `Done: ${talk.player.name} to ${talk.buyer}`});
      else if (talk.status === "dead") steps.push({type: "collapsed", date: talk.ended?.date || "", text: talk.ended?.final_by?.length ? `Talks broke off: ${talk.ended.final_by[0]}'s final offer was refused` : talk.ended?.cancelled ? `Talks broke off: ${talk.ended.cancelled}` : "Talks broke off"});
      else if (talk.outcome === "player_moved") steps.push({type: "collapsed", date: talk.closed_date || "", text: "He was traded elsewhere"});
      const entry = named
        ? thread(`player:${id}`, {kind: "player", id, team: talk.seller})
        : thread(`talks:${talk.key}`, {kind: "talks", name: `${talk.buyer} and ${talk.seller}`, team: talk.buyer});
      if (named) { entry.name ||= talk.player.name; entry.face ||= talk.player.headshot_url || ""; }
      entry.overall = Math.max(entry.overall || 0, Number(talk.player.overall) || 0);
      // A step another negotiation already told (he was traded) is not repeated.
      for (const step of steps) if (!entry.steps.some((item) => item.type === step.type && item.date === step.date && item.text === step.text) && !(step.type === "traded" && entry.steps.some((item) => item.type === "traded"))) entry.steps.push(step);
    }
    // A sale in the open: who leads the bidding (first only which conference, then the team and its offer), and the end.
    for (const sale of extra.shopped || []) {
      const id = sale.player?.player_id;
      const active = ["bidding", "sold", "lapsed", "cancelled"].includes(sale.status) || (sale.bids || []).length;
      if (!id || !active) continue;
      const entry = thread(`player:${id}`, {kind: "player", id, team: sale.seller});
      entry.name ||= sale.player.name; entry.face ||= sale.player.headshot_url || ""; entry.overall = Math.max(entry.overall || 0, Number(sale.player.overall) || 0);
      if (!entry.steps.some((step) => step.type === "market" || step.type === "bidding")) entry.steps.push({type: "market", date: sale.started || "", text: `Put on the market by ${sale.seller}`});
      (sale.bids || []).forEach((bid, index) => entry.steps.push({type: "bid", date: bid.date || "", text: index === 0 && sale.status === "bidding" && (sale.bids || []).length === 1
        ? `A team from the ${bid.leader_conference || "league"} leads the bidding` : `${bid.leader} leads, offering ${assets(bid.offer?.[bid.leader])}`}));
      const last = (sale.bids || []).at(-1);
      if (sale.status === "sold" && !entry.steps.some((step) => step.type === "traded" && step.date)) {
        entry.steps = entry.steps.filter((step) => step.type !== "traded");
        entry.steps.push({type: "traded", date: sale.sold_date || "", text: `Sold to ${sale.winner || "another team"}${last && sale.winner ? ` for ${assets(last.offer?.[sale.winner])}` : ""}`});
      } else if (sale.status === "lapsed") entry.steps.push({type: "collapsed", date: sale.decide_by || "", text: `No deal: ${sale.seller} kept him`});
      else if (sale.status === "cancelled") entry.steps.push({type: "collapsed", date: "", text: `The sale was called off${sale.cancel_reason ? `: ${sale.cancel_reason}` : ""}`});
    }
    // Streaks: five or more in a row, or seven or more that ended in the last few days.
    for (const run of extra.streaks || []) {
      const won = run.result === "W";
      const entry = thread(`streak:${run.team}`, {kind: "team", name: call("dashboardTeamName", run.team) || run.team, team: run.team, streak: run.length, won});
      entry.steps.push({type: "streak", date: run.since || "", text: `First of ${run.length} straight ${won ? "wins" : "losses"}`});
      if (run.ended) entry.steps.push({type: "snapped", date: run.ended, text: won ? `Beaten by ${run.ended_by}` : `Ended it against ${run.ended_by}`});
    }
    // Key injuries: when he went down and with what, and when he is due back (or that he is back).
    const seasonEnd = `${Number(String(extra.date || "").slice(0, 4)) + (String(extra.date || "").slice(5, 7) >= "07" ? 1 : 0)}-06-30`;
    for (const injury of extra.injuries || []) {
      const id = injury.player?.player_id;
      if (!id) continue;
      const entry = thread(`player:${id}`, {kind: "player", id, team: injury.player.team});
      entry.name ||= injury.player.name; entry.face ||= injury.player.headshot_url || ""; entry.missed = injury.expected_games_missed; entry.overall = Math.max(entry.overall || 0, Number(injury.player.overall) || 0);
      const season = injury.return_date > seasonEnd;
      entry.steps.push({type: "injured", date: injury.start_date, text: season ? `Out for the season: ${injury.diagnosis}` : `Out: ${injury.diagnosis}, about ${injury.expected_games_missed} games`});
      if (injury.returned) entry.steps.push({type: "returned", date: injury.return_date, text: "Back in the lineup"});
      else if (!season) entry.steps.push({type: "due", date: injury.return_date, text: "Expected back"});
    }
    // Coaches under pressure: the same number the game's own review of a coach uses.
    for (const seat of extra.hot_seats || []) {
      const entry = thread(`staff:${seat.team}:head_coach`, {kind: "staff", team: seat.team, name: `${seat.team} head coach`, face: seat.headshot_url || ""});
      entry.face ||= seat.headshot_url || ""; entry.gap = Math.abs(Number(seat.wins_vs_expected_per_82) || 0);
      if (!entry.steps.some((step) => step.type === "fired")) entry.steps.push({type: "hot", date: "", text: `${seat.name}: on pace for ${entry.gap.toFixed(0)} fewer wins than expected, ${seat.games} games in`});
    }
    // Rivalries (rivalries.py): your top rival coming up, and playoff rematches being played.
    for (const row of extra.rivalries || []) {
      const entry = thread(`rival:${row.key}`, {kind: "team", name: row.name, team: row.team, rivalStatus: row.status, yours: row.mine});
      // Who has had the better of it, from your side.
      const games = row.series || row.last_series;
      const played = games ? ` ${row.series ? "This" : "Last"} season you went ${games[0]}–${games[1]}.` : "";
      entry.steps.push({type: "rival", date: row.date || "", text: `${row.reason}${played ? `.${played}` : ""}`});
      if (row.standing) entry.steps.push({type: "rival", date: "", text: row.standing});
    }
    // Your owner's January talk, once you have answered it.
    if (extra.owner_talk?.line) thread("owner:talk", {kind: "staff", team: mine, name: "The owner"}).steps.push({type: "owner", date: extra.owner_talk.date || "", text: extra.owner_talk.line});
    // General managers: one under pressure, one who lost his job and the man who took it.
    for (const seat of extra.gm_hot_seats || []) {
      const entry = thread(`gm:${seat.team}`, {kind: "staff", team: seat.team, name: `${seat.team} general manager`});
      const gap = Math.abs(Number(seat.wins_vs_expected) || 0);
      entry.gap = gap;
      entry.steps.push({type: "hot", date: seat.since || "", text: `${seat.name}: ${gap.toFixed(0)} wins behind what the roster was expected to do`});
    }
    for (const change of extra.gm_changes || []) {
      const entry = thread(`gm:${change.team}`, {kind: "staff", team: change.team, name: `${change.team} general manager`});
      const reason = change.reason ? ` (${String(change.reason).replace(/\.$/, "")})` : "";
      entry.steps.push({type: "fired", date: change.date, text: change.how === "fired" ? `Fired ${change.name}${reason}` : `${change.name} ${String(change.reason || "steps down").replace(/\.$/, "")}`});
      if (change.hired_name) entry.steps.push({type: "hired", date: change.date, text: `Hired ${change.hired_name}`});
    }
    // Who it is, where it stands, and how much it matters.
    const weight = {owner: 75, rival: 88, demand: 100, final: 92, offer: 86, bidding: 85, bid: 84, target: 82, collapsed: 80, hint: 78, unhappy: 70, restless: 64, talks: 66, snapped: 62, fired: 60, returned: 56, lead: 55, honor: 57, call: 75, streak: 54, hot: 52, market: 50, injured: 48, due: 48, hired: 40, traded: 40, signed: 30, stalled: 15};
    const closing = new Set(["traded", "signed", "hired", "collapsed", "snapped", "returned"]);
    const status = {owner: "Answered", demand: "Wants out", bidding: "Bidding war", bid: "Bidding war", market: "On the market", stalled: "Talks stalled", unhappy: "Unhappy", restless: "Restless", fired: "Job open", lead: "New leader", traded: "Traded", signed: "Signed", hired: "Filled",
      call: "Scouting call", talks: "In talks", hint: "In talks", target: "In talks", offer: "Offer made", final: "Final offer", collapsed: "Fell apart", streak: "Streak", snapped: "Streak over", injured: "Out", due: "Out", returned: "Back", hot: "Hot seat", rival: ""};
    const family = {call: "staff", demand: "trade", bidding: "trade", bid: "trade", market: "trade", stalled: "trade", traded: "trade", signed: "trade", talks: "trade", hint: "trade", target: "trade", offer: "trade", final: "trade", collapsed: "trade",
      owner: "staff", honor: "award", streak: "streak", snapped: "streak", injured: "injury", due: "injury", returned: "injury", hot: "staff", fired: "staff", hired: "staff", lead: "award", unhappy: "room", restless: "room", rival: "rival"};
    const out = [];
    for (const entry of threads.values()) {
      entry.steps.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || (closing.has(a.type) ? 1 : 0) - (closing.has(b.type) ? 1 : 0));
      // Where it stands is its last step that has happened (a return date still ahead is not the state of things).
      const last = entry.steps.filter((step) => step.type !== "due").at(-1) || entry.steps.at(-1);
      if (!last) continue;
      const person = people.get(entry.id) || {};
      entry.name ||= person.name || "";
      entry.face ||= person.headshot_url || "";
      if (!entry.name) continue;
      entry.closed = closing.has(last.type);
      entry.status = entry.rivalStatus || (last.type === "streak" ? `${entry.streak} straight ${entry.won ? "wins" : "losses"}` : last.type === "honor" ? entry.honor : status[last.type] || "");
      entry.mine = Boolean(mine) && (entry.team === mine || Boolean(entry.yours));
      // The last thing that has happened in it; something still going on (a streak, a hot seat, a mood) is today's.
      const ongoing = !entry.closed && ["streak", "hot", "unhappy", "restless", "lead", "rival"].includes(last.type);
      entry.latest = ongoing ? today : entry.steps.map((step) => step.date).filter((date) => date && (!today || date <= today)).sort().at(-1) || "";
      const stale = today && entry.latest ? Math.max(0, daysBetween(entry.latest, today)) : 0;
      const top = Math.max(...entry.steps.map((step) => weight[step.type] || 0));
      const lead = entry.steps.reduce((best, step) => ((weight[step.type] || 0) > (weight[best.type] || 0) ? step : best), entry.steps[0]);
      entry.family = family[lead.type] || "other";
      // A lone "talks stalled" or "on the market" is routine (the market has its own list on this page); it is a
      // storyline once something else happened to him too.
      if (!entry.deal && top <= weight.market && entry.steps.length < 2 && family[last.type] !== "injury") continue;
      // An injury is a storyline when it is long, when he has just come back, or when it is your player.
      if (family[last.type] === "injury" && !entry.mine && !(entry.missed >= 15 || last.type === "returned") && entry.steps.every((step) => family[step.type] === "injury")) continue;
      // More to it when it is long (a streak), costly (an injury) or far off the pace (a coach).
      const size = entry.family === "streak" ? Math.min(30, (entry.streak || 0) * 2) : entry.family === "injury" ? Math.min(30, (entry.missed || 0) / 3) : entry.family === "staff" ? Math.min(20, entry.gap || 0) : 0;
      // A star's story outranks a deep-bench player's (his overall, when the game sent it: 75 is an ordinary starter).
      const star = entry.overall ? Math.max(-12, Math.min(24, (entry.overall - 75) * 1.6)) : 0;
      entry.score = top + size + star + (entry.mine ? 40 : 0) + Math.min(20, entry.steps.length * 5) - (entry.closed ? 25 : 0) - Math.min(45, stale * 1.5);
      out.push(entry);
    }
    return out.sort((a, b) => b.score - a.score || b.latest.localeCompare(a.latest) || a.name.localeCompare(b.name));
  }

  const prospectAttrs = (id, year) => `data-front-prospect="${esc(id)}" data-front-year="${esc(year)}"`;
  const stepText = (step, tag) => step.prospects
    ? `Believes in ${step.prospects.map((row) => `<${tag}${tag === "button" ? ' type="button"' : ""} class="front-prospect" ${prospectAttrs(row.prospect_id, step.year)}>${esc(row.name)}</${tag}>`).join(" and ")}`
    : esc(step.text);

  // A scouting call is one quiet moment in a busy week: for two weeks it stays among the first three (PASS86).
  const PINNED_DAYS = 14;
  function pinCalls(entries, today) {
    const fresh = entries.filter((entry) => entry.kind === "call" && today && daysBetween(entry.steps[0].date, today) <= PINNED_DAYS);
    const list = entries.filter((entry) => !fresh.includes(entry));
    for (const entry of fresh) list.splice(Math.min(entries.indexOf(entry), 2), 0, entry);
    return list;
  }

  // Newest first, each entry once. Entries of one day (and those with no date, which are "now" from the day they
  // first show) put the latest arrival on top.
  const arrivals = {save: "", count: 0, seen: new Map()};
  function newestFirst(st, list, entries, keyOf, dateOf) {
    const save = st?.currentSave || "";
    if (arrivals.save !== save) Object.assign(arrivals, {save, count: 0, seen: new Map()});
    const today = String(st?.home?.save?.current_date || "");
    const unique = [...new Map([...entries].reverse().map((entry) => [keyOf(entry), entry])).values()];
    const rows = unique.map((entry) => {
      const key = `${list}|${keyOf(entry)}`;
      if (!arrivals.seen.has(key)) arrivals.seen.set(key, {order: ++arrivals.count, day: today});
      const first = arrivals.seen.get(key);
      return {entry, date: dateOf(entry) || first.day, order: first.order};
    });
    return rows.sort((a, b) => b.date.localeCompare(a.date) || b.order - a.order).map((row) => row.entry);
  }

  // Home's own filter (League > Storylines keeps its own): the buttons sit under the heading (user, 2026-12-07).
  const homeStories = {filter: "all"};
  function stories(st, mine) {
    const today = String(st?.home?.save?.current_date || "");
    // Its newest step: what counts as news about it, and where it sits in the list.
    const latest = (entry) => entry.steps.filter((step) => step.type !== "due").at(-1) || entry.steps.at(-1);
    const dated = (entry) => entry.steps.map((step) => step.date).filter((date) => date && (!today || date <= today)).sort().at(-1) || "";
    const all = pinCalls(newestFirst(st, "stories", storylines(st, mine), (entry) => entry.key, dated), today);
    const inFilter = (entry, id) => id === "all" || (id === "mine" ? entry.mine : entry.family === id);
    // Home shows the newest half (user, 2026-12-05: half as long); League > Storylines keeps them all. The section is
    // there even when there is nothing to tell yet (user, 2026-12-07).
    const list = all.filter((entry) => inFilter(entry, homeStories.filter)).slice(0, Math.max(1, Math.ceil(all.length / 2)));
    // The kind of story is a drop-down beside the heading (user, 2026-12-10: the card fits the rotation's old place).
    const pick = `<select class="front-story-pick" data-front-filter-pick aria-label="Kind of storyline">${FAMILIES.map(([id, label]) => `<option value="${id}"${id === homeStories.filter ? " selected" : ""}>${label}</option>`).join("")}</select>`;
    // The record book (record-book.js) is a sidebar tool now (user, 2026-12-11), so the heading no longer carries a button.
    const head = `<h2><button type="button" data-front-go="storylines">Storylines</button>${pick}</h2>`;
    // The Awards tab is the award races: a line for each with its leader (home-desk.js).
    if (homeStories.filter === "award" && globalThis.HomeDesk?.awardLinesMarkup) return `<section class="front-block front-stories is-awards">${head}${globalThis.HomeDesk.awardLinesMarkup()}</section>`;
    if (!list.length) return `<section class="front-block front-stories">${head}
      <p class="front-none">${all.length ? "Nothing of this kind right now." : "Nothing yet. Storylines start once the season gets going."}</p></section>`;
    return `<section class="front-block front-stories">${head}
      <div class="front-storylist">${list.map((entry) => {
        const steps = entry.steps.slice(-2).map((step, index, shown) => `<span class="${index === shown.length - 1 ? "is-latest" : ""}"><time>${step.date ? `${esc(shortDate(step.date))}${today && step.date.slice(0, 4) !== today.slice(0, 4) ? `<small>${esc(step.date.slice(0, 4))}</small>` : ""}` : "Now"}</time><span>${stepText(step, "span")}${step.until && step.until >= today && index === shown.length - 1 ? `, decision by ${esc(shortDate(step.until))}` : ""}</span></span>`).join("");
        const action = `data-front-story="${esc(entry.key)}" data-story-news="${esc(`${latest(entry).type}|${latest(entry).date}`)}"`;
        // A scouting call opens the prospect; every other storyline opens its own history.
        const opens = entry.kind === "call" ? action.replace(/^data-front-story="[^"]*"/, prospectAttrs(entry.first, entry.year)) : action;
        return `<button type="button" class="front-story${entry.mine ? " is-mine" : ""}${entry.closed ? " is-closed" : ""}" data-key="${esc(entry.key)}" ${opens}>
          <span class="front-face">${entry.face ? `<img src="${esc(entry.face)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : logoImg(entry.team)}</span>
          <span class="front-story-head"><b>${esc(entry.name)}</b>${entry.kind === "player" && entry.team ? `<span>${logoImg(entry.team)}${esc(entry.team)}</span>` : ""}<em>${esc(entry.status)}</em></span>
          <span class="front-story-steps">${steps}</span></button>`;
      }).join("")}</div></section>`;
  }

  // ---------- League > Storylines: every storyline on the left; the one you pick on the right with its whole
  // history, step by step (user, 2026-11-26: "it is fun to follow a narrative and see its conclusion").
  const board = {filter: "all", key: ""};
  const FAMILIES = [["all", "All"], ["mine", "Your team"], ["trade", "Trades"], ["staff", "Staff"], ["room", "Morale"], ["injury", "Injuries"], ["streak", "Streaks"], ["rival", "Rivals"], ["award", "Awards"]];
  function storiesPage() {
    const st = app();
    if (!st?.home?.save) return "";
    const mine = abbrevOf(st.home.save.user_team?.abbrev || call("userTeam") || "");
    const today = String(st.home.save.current_date || "");
    const all = storylines(st, mine);
    const inFilter = (entry, id) => id === "all" || (id === "mine" ? entry.mine : entry.family === id);
    const filters = FAMILIES.filter(([id]) => id === "all" || all.some((entry) => inFilter(entry, id)));
    if (!filters.some(([id]) => id === board.filter)) board.filter = "all";
    const list = all.filter((entry) => inFilter(entry, board.filter));
    const chosen = list.find((entry) => entry.key === board.key) || list[0];
    const when = (iso) => (iso ? shortDate(iso) + (today && iso.slice(0, 4) !== today.slice(0, 4) ? ` ${iso.slice(0, 4)}` : "") : "Now");
    const face = (entry) => `<span class="front-face">${entry.face ? `<img src="${esc(entry.face)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : logoImg(entry.team)}</span>`;
    const rows = list.map((entry) => {
      const last = entry.steps.filter((step) => step.type !== "due").at(-1) || entry.steps.at(-1);
      return `<button type="button" class="stories-row${entry === chosen ? " is-chosen" : ""}${entry.mine ? " is-mine" : ""}${entry.closed ? " is-closed" : ""}" data-story-key="${esc(entry.key)}" aria-pressed="${entry === chosen}">
        ${face(entry)}<span class="stories-row-head"><b>${esc(entry.name)}</b>${entry.kind === "player" && entry.team ? `<span>${logoImg(entry.team)}${esc(entry.team)}</span>` : ""}<em>${esc(entry.status)}</em></span>
        <span class="stories-row-last"><time>${esc(when(last.date))}</time>${esc(last.text)}</span></button>`;
    }).join("");
    const open = chosen && (chosen.kind === "player" && chosen.id ? `<button type="button" class="stories-open" data-front-player="${esc(chosen.id)}">His page</button>`
      : chosen.kind === "team" ? `<button type="button" class="stories-open" data-front-go="standings">Standings</button>` : "");
    const detail = chosen ? `<header class="stories-detail-head">${face(chosen)}<div><h2>${esc(chosen.name)}</h2><p>${chosen.kind === "player" && chosen.team ? `${logoImg(chosen.team)}<span>${esc(chosen.team)}</span>` : ""}<em class="${chosen.closed ? "is-closed" : ""}">${esc(chosen.status)}</em></p></div>${open}</header>
      <ol class="stories-steps">${chosen.steps.map((step, index) => `<li class="${index === chosen.steps.length - 1 ? "is-latest" : ""}${step.type === "due" ? " is-ahead" : ""}"><time>${esc(when(step.date))}</time><span>${step.prospects ? `<span>${stepText(step, "button")}</span>` : stepText(step, "button")}${step.until && step.until >= today ? `, decision by ${esc(when(step.until))}` : ""}</span></li>`).join("")}</ol>`
      : `<p class="front-none">No storylines right now. They start when something happens: talks open, a streak builds, a coach falls behind his pace.</p>`;
    return `<div class="stories">
      <div class="stories-list">
        <div class="stories-filters" role="tablist" aria-label="Kind of storyline">${filters.map(([id, label]) => `<button type="button" role="tab" data-story-filter="${id}" aria-selected="${id === board.filter}">${label}<small>${all.filter((entry) => inFilter(entry, id)).length}</small></button>`).join("")}</div>
        <div class="stories-rows">${rows || `<p class="front-none">Nothing of this kind right now.</p>`}</div>
      </div>
      <article class="stories-detail" aria-live="polite">${detail}</article>
    </div>`;
  }
  const paintStories = () => { if (typeof document !== "undefined") for (const panel of document.querySelectorAll(".season-stories-panel, #modalRoot .modal-stories")) panel.innerHTML = storiesPage(); };

  // ---------- The box score of your most recent game, both teams (the game's own box_score view, asked for once
  // per game). Standout lines are marked lightly: 30+ points, 15+ rebounds, 12+ assists, 5+ steals or blocks, and
  // any triple-double.
  const box = {key: "", data: null, asking: false, seen: null, shown: null};
  const STAR = [["points", 30, "points"], ["rebounds", 15, "rebounds"], ["assists", 12, "assists"], ["steals", 5, "steals"], ["blocks", 5, "blocks"]];
  function standout(row) {
    const flags = new Set();
    const notes = [];
    for (const [key, floor, label] of STAR) if (Number(row[key]) >= floor) { flags.add(key); notes.push(`${row[key]} ${label}`); }
    const tens = ["points", "rebounds", "assists", "steals", "blocks"].filter((key) => Number(row[key]) >= 10);
    if (tens.length >= 3) { tens.forEach((key) => flags.add(key)); notes.unshift("Triple-double"); }
    return {flags, note: notes.join(", ")};
  }
  const gameKey = (st) => { const id = (st?.data?.statusDashboard?.last_games || [])[0]?.game_id; return id ? `${st.currentSave || ""}|${id}` : ""; };
  // Each team's table keeps its own sort, points first until a heading is clicked.
  const BOX_COLUMNS = [["Player", "player_name"], ["OVR", "overall"], ["MIN", "minutes"], ["PTS", "points"], ["REB", "rebounds"], ["AST", "assists"], ["STL", "steals"], ["BLK", "blocks"], ["TO", "turnovers"], ["FG", "fgm"], ["3PT", "fg3m"], ["FT", "ftm"], ["+/-", "plus_minus"]];
  const boxSort = {};
  const sortOf = (abbrev) => boxSort[abbrev] || {key: "points", direction: "desc"};
  function boxOrder({key, direction}) {
    const flip = direction === "asc" ? 1 : -1;
    return (a, b) => (key === "player_name"
      ? String(a[key] || "").localeCompare(String(b[key] || "")) * flip
      : (Number(a[key] || 0) - Number(b[key] || 0)) * flip) || Number(b.minutes) - Number(a.minutes);
  }
  function sortBox(abbrev, key) {
    const now = sortOf(abbrev), first = key === "player_name" ? "asc" : "desc";
    boxSort[abbrev] = {key, direction: now.key === key ? (now.direction === "asc" ? "desc" : "asc") : first};
  }
  // Overall ratings for the box score, asked for once a game day (the lines themselves don't carry them).
  const ratings = {key: "", save: "", map: new Map(), asking: false};
  const overallOf = (id) => {
    const live = app()?.simulationPlayerRatingsById?.get?.(String(id))?.overall;
    const value = Number(live ?? ratings.map.get(String(id)));
    return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  };
  function overallCell(row) {
    if (row.overall === null) return `<span class="front-box-ovr">–</span>`;
    const color = call("tradeRatingColor", row.overall);   // the 60-98 spread the cards and tables use
    return `<span class="front-box-ovr"><b${color ? ` style="color:${color} !important"` : ""}>${row.overall}</b></span>`;
  }
  // COACH-CALLS: a dot on his minutes when the coach moved them for a reason (foul trouble, a blowout rest, an injury, a
  // cold night); the tip says which (game-night.js callNotes, the same words as the full box score).
  function minutesCell(row) {
    const minutes = Math.round(Number(row.minutes));
    const notes = globalThis.GameNight?.callNotes?.(row) || [];
    if (!notes.length) return `<span>${esc(minutes)}</span>`;
    return `<span class="front-box-min" title="${esc(notes.join("\n"))}" aria-label="${esc(`${minutes} minutes. ${notes.join(". ")}`)}">${esc(minutes)}<i aria-hidden="true"></i></span>`;
  }
  function boxTeam(data, abbrev, mine, gameId = "") {
    const sort = sortOf(abbrev);
    const home = abbrev === abbrevOf(data.home_team);
    const score = home ? data.home_score : data.away_score;
    const other = home ? data.away_score : data.home_score;
    const players = (data.player_lines || []).filter((row) => abbrevOf(row.team_abbrev || row.team_id) === abbrev && Number(row.minutes) > 0)
      .map((row) => ({...row, overall: overallOf(row.player_id)})).sort(boxOrder(sort));
    const made = (a, b) => (a === undefined || a === null ? "–" : `${a}/${b ?? 0}`);
    const rows = players.map((row) => {
      const mark = standout(row);
      const cell = (key, value) => `<span${mark.flags.has(key) ? ' class="is-big"' : ""}>${esc(value ?? 0)}</span>`;
      return `<div class="front-box-row${mark.note ? " is-standout" : ""}" role="row"${mark.note ? ` title="${esc(mark.note)}"` : ""}>
        ${nameButton(row, gameId)}
        ${overallCell(row)}${minutesCell(row)}${cell("points", row.points)}${cell("rebounds", row.rebounds)}${cell("assists", row.assists)}${cell("steals", row.steals)}${cell("blocks", row.blocks)}<span>${esc(row.turnovers ?? 0)}</span>
        <span>${esc(made(row.fgm, row.fga))}</span><span>${esc(made(row.fg3m, row.fg3a))}</span><span>${esc(made(row.ftm, row.fta))}</span><span>${row.plus_minus === null || row.plus_minus === undefined ? "–" : esc(Number(row.plus_minus) > 0 ? `+${row.plus_minus}` : row.plus_minus)}</span></div>`;
    }).join("");
    const heads = BOX_COLUMNS.map(([label, key]) => `<span role="columnheader"${sort.key === key ? ` aria-sort="${sort.direction === "asc" ? "ascending" : "descending"}"` : ""}><button type="button" data-box-sort="${key}" data-box-team="${esc(abbrev)}">${label}</button></span>`).join("");
    const won = Number(score) > Number(other);
    return `<div class="front-box-team${abbrev === mine ? " is-mine" : ""}" style="flex-grow:${players.length + 3}" role="table" aria-label="${esc(abbrev)} box score">
      <div class="front-box-head"><span>${logoImg(abbrev)}<b>${esc(abbrev)}</b></span><strong class="${won ? "front-top" : ""}">${esc(score ?? "–")}</strong></div>
      <div class="front-box-cols" role="row">${heads}</div>
      <div class="front-box-rows">${rows}</div></div>`;
  }
  // While a sim plays, each of your games arrives with its player lines (simulation_progress.py), and Last game moves
  // to it: the same box score, changing places the same way (home-motion.js), not a list of results (user, 2026-12-04).
  const live = {id: "", game: null};
  // Your team is always the top table, win or lose, home or away (user, 2026-12-07).
  function teams(data, mine) {
    const pair = [abbrevOf(data.away_team), abbrevOf(data.home_team)];
    return pair[1] === mine ? pair.reverse() : pair;
  }
  // Before your first game the section is there, empty (user, 2026-12-07).
  function noGameYet() {
    return `<section class="front-block front-box is-empty" data-front-boxid=""><h2><span>Last game</span></h2><p class="front-none">No games yet.</p></section>`;
  }
  function boxSection(data, last, mine, open = true) {
    const heading = `<h2><button type="button"${open ? ` data-front-box="${esc(last.game_id)}"` : ""}>Last game</button> <small>${esc(shortDate(last.date))}${data && Number(data.overtime_periods) ? " · OT" : ""}</small></h2>`;
    box.shown = data;
    return `<section class="front-block front-box" data-front-boxid="${esc(last.game_id)}">${heading}
      <div class="front-box-teams">${teams(data, mine).map((abbrev) => boxTeam(data, abbrev, mine, last.game_id)).join("")}</div></section>`;
  }
  // Returns whether the page now shows the game, so the sim can leave it up long enough to be read.
  function liveGame(event) {
    const st = app(), game = event?.game, user = st?.home?.save?.user_team?.id;
    if (!game?.player_lines || !user || ![game.home_team_id, game.away_team_id].includes(user)) return false;
    const club = (id) => ({abbrev: abbrevOf(id)});
    const data = {home_team: club(game.home_team_id), away_team: club(game.away_team_id), home_score: game.home_score,
      away_score: game.away_score, overtime_periods: game.overtime_periods, player_lines: game.player_lines};
    live.id = st.simulationId;
    live.game = {data, last: {game_id: game.game_id, date: event.date}};
    box.seen = {save: st.currentSave || "", ...live.game};
    const section = document.querySelector(".season-front-panel .front-box");
    if (!section) return false;
    const mine = abbrevOf(st.home.save.user_team?.abbrev || user);
    section.outerHTML = boxSection(data, live.game.last, mine, false);
    return Boolean(document.querySelector(".season-front-panel .front-box")?.getClientRects?.().length);
  }
  function boxScore(st, mine) {
    // The loaded games are the ones from before the sim until it ends: what has been played since comes first.
    if (st?.simulationRunning && live.game && live.id === st.simulationId) return boxSection(live.game.data, live.game.last, mine, false);
    const last = (st?.data?.statusDashboard?.last_games || [])[0];
    if (!last?.game_id) return noGameYet();
    let data = box.key === gameKey(st) ? box.data : null;
    let game = last;
    // A new game's box score takes a moment: the one before stays up until it arrives, then the two change places.
    if (data) box.seen = {save: st.currentSave || "", data, last};
    else if (box.seen?.save === (st.currentSave || "")) ({data, last: game} = box.seen);
    if (!data) {
      const heading = `<h2><button type="button" data-front-box="${esc(last.game_id)}">Last game</button> <small>${esc(shortDate(last.date))}</small></h2>`;
      return `<section class="front-block front-box" data-front-boxid="${esc(last.game_id)}">${heading}
        <div class="front-box-wait"><button type="button" class="front-game" data-front-box="${esc(last.game_id)}"><span class="front-score"><b class="${last.result === "W" ? "front-win" : "front-loss"}">${last.result === "W" ? "Won" : "Lost"}</b> ${Number(last.points)}–${Number(last.opponent_points)}</span>
        <span class="front-versus">${last.is_home ? "vs" : "at"} ${logoImg(last.opponent_team_id)} ${esc(abbrevOf(last.opponent_team_id))}</span></button></div></section>`;
    }
    return boxSection(data, game, mine);
  }

  // ---------- The table: your conference, then who is beating or missing what their roster suggests.
  function standings(league, mine) {
    const me = league.find((row) => row.abbrev === mine);
    const group = league.filter((row) => row.conference === (me?.conference || league[0]?.conference));
    if (!group.length) return "";
    return `<section class="front-block front-table"><h2><button type="button" data-front-go="standings">${esc(me?.conference || "Standings")}</button></h2>
      <div class="front-list front-standings" style="--front-count:${group.length}">${group.map((row) => `<div role="button" tabindex="0" title="Open ${esc(row.abbrev)}'s team page" class="front-standing${row.abbrev === mine ? " is-mine" : ""}${row.seed === 6 || row.seed === 10 ? " is-cut" : ""}" data-key="${esc(row.abbrev)}" data-front-team="${esc(row.abbrev)}" data-front-record="${row.wins}-${row.losses}">
        <i>${row.seed}</i>${logoImg(row.abbrev)}<b>${esc(row.abbrev)}</b><span>${row.wins}–${row.losses}</span><em>${row.behind ? row.behind.toFixed(1).replace(/\.0$/, "") : "–"}</em></div>`).join("")}</div></section>`;
  }

  // ---------- Your month under Storylines and the table (user, 2026-12-07: the calendar on this page; every game of
  // the month; each day big enough for its score; a played game opens its box score; smooth while simming).
  // The month is asked for once (its own request, not the week the sim keeps); games played since come from the
  // sim's calendar and the last games, so nothing is asked for while a sim runs.
  const calendar = {key: "", asking: false, games: [], snap: null, ring: null,
    // PASS6-PLAN: months ahead can be looked at (‹ ›, Today back). Their games are asked for once each; the stops a
    // sim would make and the dates worth marking (deadline, season's end, lottery, draft, free agency, pocketed deals'
    // reminders) come from trade_pocket_calendar, once a save and day. Nothing is asked for while a sim runs.
    offset: 0, viewSave: "", months: new Map(), monthAsking: "", plan: null, planOf: "", planKey: "", planAsking: false};
  function monthOf(st) { return String(st?.home?.save?.current_date || "").slice(0, 7); }
  function addMonths(month, count) {
    const [year, mon] = month.split("-").map(Number);
    const index = year * 12 + (mon - 1) + count;
    return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
  }
  // The last month worth browsing: the latest marked date or stop (free agency opening, in a season), else six ahead.
  function lastMonth(st) {
    const plan = livePlan();
    const dates = [...(plan?.marks || []), ...(plan?.stops || [])].map((row) => String(row.date || "").slice(0, 7)).filter(Boolean);
    return dates.length ? dates.sort().at(-1) : addMonths(monthOf(st), 6);
  }
  // The month on show: this month, or one ahead while not simming (a sim always shows the month it is in).
  function viewMonth(st) {
    const month = monthOf(st);
    if (!month) return month;
    if (st.simulationRunning || calendar.viewSave !== (st.currentSave || "")) { calendar.offset = 0; calendar.viewSave = st.currentSave || ""; }
    const last = lastMonth(st);
    while (calendar.offset > 0 && addMonths(month, calendar.offset) > last) calendar.offset -= 1;
    return addMonths(month, Math.max(0, calendar.offset));
  }
  function stepMonth(step) {
    const st = app();
    if (!st?.home?.save || st.simulationRunning) return;
    const month = monthOf(st);
    const next = step === 0 ? 0 : Math.max(0, calendar.offset + step);
    if (next > 0 && addMonths(month, next) > lastMonth(st)) return;
    calendar.viewSave = st.currentSave || "";
    calendar.offset = next;
    repaint();
    refreshCalendar();
  }
  // What the plan says about one day: the mark to show, and why a sim through it would end early.
  const planKeyOf = (st) => `${st?.currentSave || ""}|${String(st?.home?.save?.current_date || "").slice(0, 10)}`;
  // Only the plan read for this save and day (review, Dec 15: a day's old stops and another save's marks stayed).
  function livePlan() { return calendar.planOf === planKeyOf(app()) ? calendar.plan : null; }
  function planFor(date) {
    const plan = livePlan();
    if (!plan) return {mark: null, stop: null};
    const marks = (plan.marks || []).filter((row) => row.date === date);
    const first = plan.first_stop;
    return {mark: marks.find((row) => row.kind !== "pocket") || marks[0] || null, pocket: marks.filter((row) => row.kind === "pocket"),
      stop: first && date > first.date ? first : null};
  }
  const MARK_TAGS = {trade_deadline: "Deadline", season_end: "Last day", lottery: "Lottery", draft: "Draft", free_agency: "Free agency", rookie_options: "Options"};
  // A pocketed deal was added, changed or removed: the marks are asked for again next time Home draws.
  function planChanged() { calendar.planKey = ""; refreshCalendar(); }
  function refreshPlan(st) {
    const key = planKeyOf(st);
    if (calendar.planKey === key || calendar.planAsking || st.simulationRunning) return;
    calendar.planAsking = true;
    Promise.resolve(call("action", "trade_pocket_calendar", call("savePayload"))).then((plan) => {
      calendar.planKey = key;
      if (planKeyOf(app()) !== key) return;   // the day or the save moved on while it was read
      calendar.plan = plan || null;
      calendar.planOf = key;
      if (!app()?.simulationRunning) repaint();
    }).catch(() => { calendar.planKey = key; calendar.plan = null; calendar.planOf = ""; }).finally(() => { calendar.planAsking = false; });
  }
  const gameId = (game) => String(game.game_id || game.id || `${game.date}|${abbrevOf(game.home || game.home_team)}|${abbrevOf(game.away || game.away_team)}`);
  function monthGames(st, mine, month) {
    const byId = new Map();
    if (month !== monthOf(st)) {   // a month ahead: its own list (nothing played in it yet)
      for (const game of calendar.months.get(`${st.currentSave || ""}|${month}`) || []) {
        const teams = [game.home || game.home_team, game.away || game.away_team].map(abbrevOf);
        if (String(game.date || "").slice(0, 7) === month && teams.includes(mine)) byId.set(gameId(game), game);
      }
      return [...byId.values()];
    }
    const add = (game) => {
      if (String(game.date || "").slice(0, 7) !== month) return;
      const teams = [game.home || game.home_team, game.away || game.away_team].map(abbrevOf);
      if (!teams.includes(mine)) return;
      byId.set(gameId(game), {...byId.get(gameId(game)), ...game});
    };
    calendar.games.forEach(add);
    (st.data?.dashboardCalendar?.games || []).forEach(add);
    // Your last games (status dashboard): their scores, even before the month's list has them.
    for (const last of st.data?.statusDashboard?.last_games || []) {
      if (!last?.game_id || String(last.date || "").slice(0, 7) !== month) continue;
      const known = [...byId.values()].find((game) => gameId(game) === String(last.game_id));
      const rival = abbrevOf(last.opponent_team_id);
      const scores = last.is_home ? {home: mine, away: rival, home_score: last.points, away_score: last.opponent_points} : {home: rival, away: mine, home_score: last.opponent_points, away_score: last.points};
      byId.set(String(last.game_id), {...(known || {}), game_id: last.game_id, date: last.date, ...scores});
    }
    return [...byId.values()];
  }
  function scoreFor(game, mine) {
    const home = abbrevOf(game.home || game.home_team);
    const hs = Number(game.home_score ?? game.home_points), as = Number(game.away_score ?? game.away_points);
    if (!Number.isFinite(hs) || !Number.isFinite(as) || (game.home_score == null && game.home_points == null)) return null;
    const mineHome = home === mine;
    const us = mineHome ? hs : as, them = mineHome ? as : hs;
    return {us, them, result: us > them ? "W" : "L"};
  }
  function miniCalendar(st, mine) {
    const month = viewMonth(st);
    const cells = call("monthCalendarCells", month) || [];
    if (!cells.length) return "";
    const today = String(st.home.save.current_date || "").slice(0, 10);
    const games = monthGames(st, mine, month);
    const deadline = st.home.trade_deadline?.date || "";
    const title = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", {month: "long", timeZone: "UTC"});
    const day = (cell) => {
      if (!cell.date) return `<span class="front-cal-day is-blank"></span>`;
      const game = games.find((g) => String(g.date || "").slice(0, 10) === cell.date);
      const home = game && abbrevOf(game.home || game.home_team), away = game && abbrevOf(game.away || game.away_team);
      const rival = game ? (home === mine ? away : home) : "";
      const score = game && scoreFor(game, mine);
      const plan = planFor(cell.date);
      const mark = cell.date !== deadline && plan.mark && plan.mark.kind !== "pocket" ? plan.mark : null;
      const cls = `front-cal-day${cell.date === today ? " is-today" : ""}${cell.date < today ? " is-past" : ""}${score ? (score.result === "W" ? " is-win" : " is-loss") : ""}${game ? " has-game" : ""}${cell.date === deadline ? " is-deadline" : ""}${mark ? ` is-key is-${mark.kind}` : ""}${plan.stop && cell.date >= today ? " is-beyond" : ""}${plan.pocket?.length ? " has-pocket" : ""}`;
      const where = game ? (home === mine ? "vs" : "at") : "";
      const keyTag = mark ? `<em class="front-cal-key" title="${esc(mark.label)}">${esc(MARK_TAGS[mark.kind] || mark.label)}</em>` : "";
      // A pocketed deal's reminder day: a "Deal" tag, or a dot when the day already has a tag.
      const pocketWords = (plan.pocket || []).map((row) => row.label).join(". ");
      const pocketTag = !plan.pocket?.length ? "" : mark || cell.date === deadline
        ? `<i class="front-cal-pocket" title="${esc(pocketWords)}" aria-label="${esc(pocketWords)}"></i>`
        : `<em class="front-cal-key is-pocket" title="${esc(pocketWords)}">Deal</em>`;
      const inner = `<small>${Number(cell.date.slice(-2))}</small>${rival ? `<span class="front-cal-game">${logoImg(rival)}<span>${where === "at" ? "@" : ""}${esc(rival)}</span></span>` : ""}${score ? `<b>${score.result} ${score.us}–${score.them}</b>` : ""}${cell.date === deadline ? `<em class="front-cal-deadline" title="Trade deadline: the last day to trade">Deadline</em>` : ""}${keyTag}${pocketTag}`;
      const id = game && (game.game_id || game.id);
      if (id && score) return `<button type="button" class="${cls}" data-cal-day="${cell.date}" data-front-box="${esc(id)}" title="${esc(`${where} ${rival}: ${score.result} ${score.us}–${score.them}. Open the box score`)}">${inner}</button>`;
      // A day still ahead offers to sim through it (user, 2026-12-07).
      if (cell.date >= today && !st.simulationRunning) return `<button type="button" class="${cls}" data-cal-day="${cell.date}" data-cal-ask="${cell.date}" title="${esc(`${rival ? `${where} ${rival}. ` : ""}${plan.stop ? `The sim stops on ${shortDate(plan.stop.date)} first` : "Sim through this date"}`)}">${inner}</button>`;
      return `<span class="${cls}" data-cal-day="${cell.date}"${rival ? ` title="${esc(`${where} ${rival}`)}"` : ""}>${inner}</span>`;
    };
    const now = monthOf(st);
    const nav = st.simulationRunning ? "" : `<span class="front-cal-nav">${month !== now ? `<button type="button" class="front-cal-today" data-cal-step="0">Today</button>` : ""}<button type="button" class="front-cal-step" data-cal-step="-1" aria-label="Previous month"${month === now ? " disabled" : ""}>‹</button><button type="button" class="front-cal-step" data-cal-step="1" aria-label="Next month"${month >= lastMonth(st) ? " disabled" : ""}>›</button></span>`;
    return `<section class="front-block front-cal${month !== now ? " is-ahead" : ""}"><h2><span>${esc(title)}</span>${nav}</h2>
      <div class="front-cal-grid">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<i>${d}</i>`).join("")}${cells.map(day).join("")}</div></section>`;
  }
  function refreshCalendar(early = false) {
    const st = app();
    if (!st?.home?.save || st.simulationRunning || calendar.asking || typeof document === "undefined" || (!early && !document.querySelector(".front-cal"))) return;
    refreshPlan(st);
    const shown = viewMonth(st);
    if (shown && shown !== monthOf(st)) {   // a month ahead, asked for once
      const key = `${st.currentSave || ""}|${shown}`;
      if (calendar.months.has(key) || calendar.monthAsking === key) return;
      calendar.monthAsking = key;
      const end = call("monthEndDate", `${shown}-01`) || `${shown}-31`;
      Promise.resolve(call("action", "calendar", {...call("savePayload"), from_date: `${shown}-01`, through_date: end})).then((result) => {
        calendar.months.set(key, result?.games || []);
        if (!app()?.simulationRunning) repaint();
      }).catch(() => {}).finally(() => { if (calendar.monthAsking === key) calendar.monthAsking = ""; });   // a failed ask is asked again next time
      return;
    }
    const month = monthOf(st);
    const key = `${st.currentSave || ""}|${month}`;
    if (!month || calendar.key === key) return;
    calendar.asking = true;
    const end = call("monthEndDate", `${month}-01`) || `${month}-31`;
    Promise.resolve(call("action", "calendar", {...call("savePayload"), from_date: `${month}-01`, through_date: end})).then((result) => {
      if (!result || monthOf(app()) !== month) return;
      calendar.key = key;
      calendar.games = result.games || [];
      if (!app()?.simulationRunning) repaint();
    }).catch(() => { calendar.key = key; }).finally(() => { calendar.asking = false; });
  }
  // What a sim brings stays on the month when it ends (pass 3, 2026-12-14). The end of a sim empties the loaded data,
  // and the month then showed fewer games (a sim into a new month: only the last week's) until its own answer came back
  // a few seconds later. The sim sends the whole month on its first day (takeMonth) and every game it plays
  // (keepSimGames, called just before the data is emptied), so the month is complete the moment the sim ends.
  function takeMonth(month, result) {
    const st = app();
    const games = (result?.games || []).filter((game) => String(game.date || "").slice(0, 7) === month);
    if (!st || !month || !games.length) return;
    calendar.key = `${st.currentSave || ""}|${month}`;
    calendar.games = games;
  }
  function keepSimGames(simCalendar) {
    const st = app(), month = monthOf(st);
    if (!st || !month) return;
    const played = (simCalendar?.games || []).filter((game) => String(game.date || "").slice(0, 7) === month);
    if (!played.length) return;
    const byId = new Map((calendar.key === `${st.currentSave || ""}|${month}` ? calendar.games : []).map((game) => [gameId(game), game]));
    for (const game of played) byId.set(gameId(game), {...byId.get(gameId(game)), ...game});
    calendar.games = [...byId.values()];
  }

  // Smooth while simming: each change is animated from how it looked before: the ring for today slides from yesterday's
  // square, and a new result fades in.
  // Pass 3 (2026-12-14): places are measured inside the month (offsets within the grid), not on the screen, so a page
  // that moved, zoomed or was resized since can't send the ring in from the wrong place. A slide still on its way when
  // the next day comes is carried on from where the ring is (one ring, never a queue of them, never a jump back). A new
  // month is a new page: the ring is simply on its first day.
  function animateCalendar() {
    const grid = typeof document !== "undefined" && document.querySelector(".season-front-panel .front-cal-grid");
    if (!grid) { stopRing(); calendar.snap = null; return; }
    const before = calendar.snap;
    const ring = grid.querySelector(".is-today");
    const now = {grid, today: ring?.dataset.calDay || "", month: grid.querySelector("[data-cal-day]")?.dataset.calDay?.slice(0, 7) || "", cells: new Map()};
    for (const cell of grid.querySelectorAll("[data-cal-day]")) now.cells.set(cell.dataset.calDay, cell.className.replace(/\s*is-arriving/g, ""));
    calendar.snap = now;
    if (!before || !grid.animate || before.month !== now.month) { if (before && before.month !== now.month) stopRing(); return; }
    if (matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) { stopRing(); return; }
    const ease = "cubic-bezier(.2, .8, .2, 1)";
    for (const [date, cls] of now.cells) {
      const was = before.cells.get(date);
      if (was === undefined || was === cls) continue;
      const cell = grid.querySelector(`[data-cal-day="${date}"]`);
      if (/is-(win|loss)/.test(cls) && !/is-(win|loss)/.test(was)) cell.animate([{opacity: .2, transform: "scale(.92)"}, {opacity: 1, transform: "none"}], {duration: 420, easing: ease});
    }
    const from = before.today && before.today !== now.today && grid.querySelector(`[data-cal-day="${before.today}"]`);
    if (!ring || !from) return;
    const to = {x: ring.offsetLeft, y: ring.offsetTop, w: ring.offsetWidth, h: ring.offsetHeight};
    let start = {x: from.offsetLeft, y: from.offsetTop};
    const going = calendar.ring;
    let ghost = null;
    if (going && going.ghost.isConnected && going.ghost.parentElement === grid) {
      ghost = going.ghost;
      const moved = new DOMMatrixReadOnly(getComputedStyle(ghost).transform);
      start = {x: parseFloat(ghost.style.left) + moved.m41, y: parseFloat(ghost.style.top) + moved.m42};
      going.animation.cancel();
      going.cell.classList.remove("is-arriving");
    } else {
      stopRing();
      ghost = document.createElement("i");
      ghost.className = "front-cal-ring";
      ghost.setAttribute("aria-hidden", "true");
      ghost.dataset.morphKeep = "";   // an update in place (morph.js) leaves it to finish
      grid.append(ghost);
    }
    Object.assign(ghost.style, {left: `${to.x}px`, top: `${to.y}px`, width: `${to.w}px`, height: `${to.h}px`});
    ring.classList.add("is-arriving");
    const animation = ghost.animate([{transform: `translate(${start.x - to.x}px, ${start.y - to.y}px)`}, {transform: "none"}], {duration: 320, easing: ease});
    const slide = calendar.ring = {ghost, animation, cell: ring};
    animation.finished.then(() => { if (calendar.ring === slide) stopRing(); }, () => {});
  }
  function stopRing() {
    const slide = calendar.ring;
    if (!slide) return;
    calendar.ring = null;
    slide.animation.cancel();
    slide.ghost.remove();
    slide.cell.classList.remove("is-arriving");
  }

  // The table moves as a sim runs (user, 2026-12-07): each redraw, a team that changed places slides from its old row
  // to its new one, and a new result flashes its record.
  let standingsSnap = null;
  function animateStandings() {
    const list = typeof document !== "undefined" && document.querySelector(".season-front-panel .front-standings");
    if (!list) { standingsSnap = null; return; }
    const before = standingsSnap;
    const rows = [...list.querySelectorAll("[data-front-team]")];
    // The same table as before: nothing to measure (the speed pass, 2026-12-10). A changed one (Today is updated in
    // place now, so the same list with rows moved: pass 3) is measured once, every row read before any row moves.
    const sig = rows.map((row) => `${row.dataset.frontTeam}:${row.dataset.frontRecord}`).join("|");
    if (before && before.list === list && before.sig === sig) return;
    const tops = rows.map((row) => row.offsetTop);
    standingsSnap = {list, sig, rows: new Map(rows.map((row, i) => [row.dataset.frontTeam, {top: tops[i], record: row.dataset.frontRecord}]))};
    if (!before || !list.animate || matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    const ease = "cubic-bezier(.2, .8, .2, 1)";
    for (const [i, row] of rows.entries()) {
      const was = before.rows.get(row.dataset.frontTeam);
      if (!was) continue;
      const shift = was.top - tops[i];
      if (shift) {
        row.style.zIndex = shift > 0 ? "2" : "1";
        row.animate([{transform: `translateY(${shift}px)`}, {transform: "none"}], {duration: 700, easing: ease}).finished.finally(() => { row.style.zIndex = ""; });
      }
      if (was.record !== row.dataset.frontRecord) row.querySelector(":scope > span")?.animate([{opacity: .25}, {opacity: 1}], {duration: 500, easing: ease});
    }
  }

  // A day ahead on the calendar, clicked: the calendar is covered by one question and the button that does it.
  function closeSimAsk() {
    const ask = typeof document !== "undefined" && document.querySelector(".front-cal-ask");
    if (!ask) return;
    ask.classList.remove("is-open");
    setTimeout(() => ask.remove(), 200);
  }
  function askSimThrough(cell) {
    const date = cell.dataset.calAsk;
    const section = cell.closest(".front-cal");
    if (!date || !section) return;
    section.querySelector(".front-cal-ask")?.remove();
    const day = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {weekday: "long", month: "long", day: "numeric", timeZone: "UTC"});
    const today = String(app()?.home?.save?.current_date || "").slice(0, 10);
    const {stop, pocket} = planFor(date);
    const to = stop ? stop.date : date;   // past a stop the sim can't go further in one go: offer the stop's day
    const ask = document.createElement("span");   // a span: the clear-glass sheet empties the backgrounds of divs
    ask.className = "front-cal-ask";
    ask.innerHTML = `<span class="front-cal-ask-card" role="dialog" aria-label="Sim through ${esc(day)}"><b>${stop ? esc(stop.text) : `Sim through ${esc(day)}?`}</b>${pocket?.length ? `<span class="front-cal-ask-why">${esc(pocket.map((row) => row.label).join(". "))}.</span>` : ""}
      <span class="front-cal-ask-buttons"><button type="button" class="front-cal-ask-go" data-advance="next-game" data-advance-date="${esc(to)}">${to === today ? "Sim today" : `Sim through ${esc(shortDate(to))}`}</button>
      <button type="button" class="front-cal-ask-no" data-cal-ask-close>Cancel</button></span></span>`;
    ask.addEventListener("click", (event) => { if (event.target === ask) closeSimAsk(); });
    ask.querySelector(".front-cal-ask-go").addEventListener("click", () => setTimeout(closeSimAsk, 0));
    section.append(ask);
    requestAnimationFrame(() => ask.classList.add("is-open"));
    ask.querySelector(".front-cal-ask-go").focus({preventScroll: true});
  }

  // Trade talk is off Home (user, 2026-12-05); the market is still loaded because its rows are steps of storylines.
  let marketDay = "";
  let marketAsking = false;

  function markup() {
    const st = app();
    if (!st?.home?.save) return "";
    const mine = abbrevOf(st.home.save.user_team?.abbrev || call("userTeam") || "");
    const league = table(st);
    // The standings are this column all season. There is no "Coming up" list (user, 2026-12-07): the calendar
    // already shows the games ahead.
    // Today is the essentials (user, 2026-12-08): the last game, the storylines, the table and the month. The
    // storylines took the small rotation's place (user, 2026-12-10); the rotation lives on the Roster screen's depth chart.
    const summer = offseason(st);
    // Your job sits above the last game (user, 2026-12-08, night); the box score gives up rows, not row sizes.
    const job = `<div class="ex-home">${globalThis.Executives?.inline?.() || ""}</div>`;
    const cols = (!summer
      ? [job + boxScore(st, mine), stories(st, mine), standings(league, mine)]
      : [job + (moves(st) || ""), eligible(st), stories(st, mine)]).filter(Boolean);
    return `<div class="front is-today${summer ? " is-summer" : ""}">
      ${hero(st, league, mine)}
      <div class="front-cols${summer ? "" : " has-box"}" data-front-cols="${cols.length}">${cols.map((col) => `<div class="front-col">${col}</div>`).join("")}${summer ? "" : `<div class="front-col front-col-cal">${miniCalendar(st, mine)}</div>`}</div>
    </div>`;
  }
  // The storylines block on its own, as Today's middle column shows it (it was a column of Home's strip until 2026-12-10).
  function storiesPanel() {
    const st = app();
    if (!st?.home?.save) return "";
    return stories(st, abbrevOf(st.home.save.user_team?.abbrev || call("userTeam") || ""));
  }
  // Draw Today again (an answer arrived: the box score, the ratings, the month, the market; a sim day).
  // In place (pass 3, 2026-12-14): only what differs changes. Drawn afresh each time, Today was rebuilt about five
  // times in the seconds after every sim, as each late answer came in: the "All" picker flashed as a plain box, rows
  // and pictures were made again, and an open menu or a focused row was lost. The ring, the table and the names are
  // settled here too, before the browser paints, so no in-between frame is ever shown.
  function repaint() {
    if (typeof document === "undefined") return;
    const front = document.querySelector(".season-front-panel");
    if (!front) return;
    const next = markup();
    if (globalThis.Morph && front.firstElementChild) { if (!globalThis.Morph.update(front, next)) return; }
    else front.innerHTML = next;
    call("wireDashboardPlayerCards", front);
    settle();
  }
  // What follows any change to Today: the ring and the table glide to their new places, new names are fitted.
  function settle() { animateCalendar(); animateStandings(); fitNames(true); }
  // Replace one block of Today (the storylines on a filter change) in place.
  function swapBlock(section, markupText) {
    const template = document.createElement("template");
    template.innerHTML = markupText.trim();
    const next = template.content.firstElementChild;
    if (!next) return;
    if (globalThis.Morph && next.nodeName === section.nodeName) globalThis.Morph.element(section, next);
    else section.replaceWith(next);
  }

  // The market is its own request: ask once a game day, when the front page is on screen, and fill its list in.
  // A last-game name too long for its row shows its first initial ("J. Champagnie"). When one still does not fit, the
  // whole box score (both teams) goes down to the small size together, every name whole again, then initials, then last
  // names alone, then a touch smaller; never dots or a cut, and never one size here and another there (UI notes Dec 11:
  // "Inconsistent font sizing here is very weird": names were fitted one by one and remembered, so a name first measured
  // while the page was narrower kept its initial and small size in a list where the rest were whole).
  // A box is fitted as one, the first time it is drawn and whenever its name column changes width; all its names are
  // measured in one go (reading one, changing it, then reading the next made the page lay itself out again for every
  // name). Drawn again unchanged (a sort, a repaint), it reuses that fit without measuring (the speed pass, 2026-12-10).
  // A window that changes size, or the game's font arriving after the first measure, fits every box again (2026-12-10:
  // at 1280 wide "B. Carringto" was cut short after the first fit). The size is a custom property (--fit) that the
  // stylesheet turns into the font size: a plain inline font size lost to the table's rules.
  const fitted = new Map();   // game id -> {width, fit, texts: Map(full name -> text)}
  function nameButton(row, gameId = "") {
    const name = row.player_name || "Unknown", box = fitted.get(gameId), text = box?.texts.get(name);
    return `<button type="button" class="front-box-name" data-front-player="${esc(row.player_id)}" title="${esc(name)}"${text ? ` data-fit="1"${box.fit ? ` style="--fit:${box.fit}"` : ""}` : ""}>${esc(text || name)}</button>`;
  }
  // The name column can change width with no change to the window or the box (the page laid out again a moment after
  // the window, the sidebar or the clock): each box is watched, and fitted again when its width changes.
  let boxWatch = null, boxWatchFrame = 0;
  function watchBox(section) {
    if (section.frontFitWatch || typeof ResizeObserver !== "function") return;
    section.frontFitWatch = true;
    boxWatch ||= new ResizeObserver((entries) => {
      for (const entry of entries) if (!entry.target.isConnected) boxWatch.unobserve(entry.target);
      cancelAnimationFrame(boxWatchFrame);
      boxWatchFrame = requestAnimationFrame(() => fitNames());
    });
    boxWatch.observe(section);
  }
  // onlyNew (the pass after any change to the page): only a box with a name not fitted yet is measured. One drawn from a
  // kept fit is left alone: its width is watched (watchBox; a box starts watched with a first report), so a change of
  // width still refits it. Measuring every box after every change anywhere laid the page out an extra time each frame of
  // a sim (3.3 s of a week's sim; pass 2, 2026-12-13).
  function fitNames(onlyNew = false) {
    if (typeof document === "undefined") return;
    for (const section of document.querySelectorAll(".season-front-panel .front-box[data-front-boxid]")) {
      watchBox(section);
      const names = [...section.querySelectorAll(".front-box-name")];
      if (onlyNew === true && (names.every((name) => name.dataset.fit) || section.closest("[hidden]"))) continue;
      // A box not laid out yet (its card held off the page) is fitted when it is.
      const width = names[0]?.clientWidth || 0;
      if (!width) continue;
      const id = section.dataset.frontBoxid || "", box = fitted.get(id);
      if (box && Math.abs(box.width - width) <= 1 && names.every((name) => name.dataset.fit)) continue;
      fitBox(id, names, width);
    }
  }
  function fitBox(id, names, width) {
    const wide = (name) => name.scrollWidth > name.clientWidth + 1;
    const words = (name) => String(name.title || name.textContent).trim().split(/\s+/);
    const initial = (name) => { const parts = words(name); if (parts.length > 1) name.textContent = `${parts[0][0]}. ${parts.slice(1).join(" ")}`; };
    for (const name of names) { name.textContent = name.title || name.textContent; name.style.removeProperty("--fit"); name.dataset.fit = "1"; }
    names.filter(wide).forEach(initial);
    let fit = "";
    if (names.some(wide)) {
      // One size down for the whole box score, every name whole again, so the box reads at one size.
      for (const name of names) { name.textContent = name.title || name.textContent; name.style.setProperty("--fit", "1"); }
      fit = "1";
      names.filter(wide).forEach(initial);
      const bare = names.filter(wide);
      for (const name of bare) { const parts = words(name); if (parts.length > 1) name.textContent = parts.slice(1).join(" "); }
      const tight = bare.filter(wide);
      if (tight.length) {
        fit = Math.min(...tight.map((name) => Math.max(.88, (name.clientWidth - 1) / name.scrollWidth))).toFixed(3);
        for (const name of names) name.style.setProperty("--fit", fit);
      }
    }
    fitted.delete(id);
    fitted.set(id, {width, fit, texts: new Map(names.map((name) => [name.title || name.textContent, name.textContent]))});
    while (fitted.size > 6) fitted.delete(fitted.keys().next().value);
  }
  function refitNames() {
    if (typeof document === "undefined") return;
    fitted.clear();
    for (const name of document.querySelectorAll(".season-front-panel .front-box-name[data-fit]")) {
      name.textContent = name.title || name.textContent;
      name.style.removeProperty("--fit");
      delete name.dataset.fit;
    }
    fitNames();
  }
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    let refitFrame = 0;
    window.addEventListener?.("resize", () => { cancelAnimationFrame(refitFrame); refitFrame = requestAnimationFrame(refitNames); });
    document.fonts?.ready?.then(() => requestAnimationFrame(refitNames));
  }
  function refreshMarket(early = false) {
    const st = app();
    const page = typeof document !== "undefined" ? document.querySelector(".season-front-panel .front") : null;
    if (!st?.home?.save || (!page && !early)) return;
    const day = `${st.currentSave || ""}|${st.home.save.current_date || ""}`;
    // Asked once a day, and again if the answer has since been thrown away: a sim empties the loaded rooms after the
    // question was asked, which left "Checking the market…" on screen until the next day.
    if (marketDay === day && (marketAsking || st.data?.tradeMarket)) return;
    // Not during a sim: asked once as soon as it ends. Asked every few seconds (the speed pass, 2026-12-10), each answer
    // came back 20 s or more later, after the sim had moved on a few days, and was thrown away for its date; the
    // asking took about 22 s of the game's time in a 73 s week's sim (pass 2, 2026-12-13).
    if (st.simulationRunning) return;
    marketDay = day;
    marketAsking = true;
    Promise.resolve(call("action", "home_storylines", call("savePayload"))).then((result) => {
      const now = app();
      if (!result || !now?.data || `${now.currentSave || ""}|${now.home?.save?.current_date || ""}` !== day) return;
      now.data.homeStories = result;
      repaint();
      paintStories();
    }).catch(() => {});
    Promise.resolve(call("loadTradeMarket", true)).then(() => {
      // The market's rows are steps of the storylines too.
      if (app()?.data?.tradeMarket) repaint();
    }).catch(() => { marketDay = ""; }).finally(() => { marketAsking = false; });
  }

  // The box score is its own request: once per game, when the front page is on screen (never during a sim).
  function refreshBox(early = false) {
    const st = app();
    if (!st?.home?.save || st.simulationRunning || typeof document === "undefined" || (!early && !document.querySelector("[data-front-boxid]"))) return;
    const key = gameKey(st);
    if (!key || (box.key === key && (box.asking || box.data))) return;
    box.key = key; box.data = null; box.asking = true;
    const id = key.split("|").slice(1).join("|");
    Promise.resolve(call("action", "box_score", {...call("savePayload"), game_id: id})).then((result) => {
      if (gameKey(app()) !== key || !result) return;
      box.data = result;
      repaint();
    }).catch(() => { box.key = ""; box.seen = null; }).finally(() => { box.asking = false; });
  }

  function refreshRatings(early = false) {
    const st = app();
    if (!st?.home?.save || st.simulationRunning || typeof document === "undefined" || (early ? !gameKey(st) : !document.querySelector("[data-front-boxid]"))) return;
    const key = `${st.currentSave || ""}|${st.home.save.current_date || ""}`;
    if (ratings.key === key || ratings.asking) return;
    if (ratings.save !== (st.currentSave || "")) { ratings.map = new Map(); ratings.save = st.currentSave || ""; }
    ratings.asking = true;
    Promise.resolve(call("action", "player_finder", call("savePayload"))).then((result) => {
      if (!result?.rows || app()?.currentSave !== st.currentSave) return;
      ratings.key = key;
      ratings.map = new Map(result.rows.map((row) => [String(row.id), (row.display_ratings || row.ratings || {}).overall]));
      // Kept for the next sim's live box scores, so a sim never waits for its own copy (app-sim.js).
      const now = app();
      if (now) now.latestPlayerFinder = {saveId: st.currentSave, payload: result};
      repaint();
    }).catch(() => { ratings.key = key; }).finally(() => { ratings.asking = false; });
  }

  if (typeof document !== "undefined") {
    // Moving or redrawing the scores bar restarts its CSS animation, so remember how far it had slid and put it back.
    // A moved or redrawn bar gets a new animation object, caught here before it is painted.
    // It moves at one steady reading speed, however long it is (user, 2026-12-07: a fixed 48 s a pass raced a long
    // bar along at nearly 200 px a second).
    const WIRE_SPEED = 50;   // pixels a second
    const TRACK = ".pages-ticker .season-wire-track";
    let wireOrigin = null, wireTrack = null, wireAnimation = null;
    // It never stops (hover keeps it running, card-board.css), so where it has got to follows from the clock. Nothing is
    // read while it runs: asking for its animation every frame made the page restyle itself every frame, which slowed
    // everything during a sim (the speed pass, 2026-12-10).
    const placeWire = () => {
      const track = document.querySelector(TRACK);
      if (!track) return;
      if (track !== wireTrack && track.scrollWidth) {
        wireTrack = track;
        track.style.animationDuration = `${Math.max(20, Math.round(track.scrollWidth / WIRE_SPEED))}s`;
      }
      const animation = track.getAnimations?.()[0];
      if (!animation || animation === wireAnimation) return;
      wireAnimation = animation;
      const now = performance.now();
      if (wireOrigin === null) wireOrigin = now - (Number(animation.currentTime) || 0);
      else animation.currentTime = now - wireOrigin;
    };
    const holdsWire = (node) => node.nodeType === 1 && Boolean(node.matches?.(".season-wire-track, .pages-ticker") || node.querySelector?.(".season-wire-track"));
    // A bar that is redrawn or moved is caught as it lands, before it is painted; one that restarts another way (shown
    // again after being hidden) is caught when its animation starts.
    new MutationObserver((records) => { if (records.some((record) => [...record.addedNodes].some(holdsWire))) placeWire(); })
      .observe(document.documentElement, {childList: true, subtree: true});
    document.addEventListener("animationstart", (event) => { if (event.target.matches?.(TRACK)) placeWire(); });
    window.requestAnimationFrame?.(placeWire);
    // The scores bar at the bottom of every page: a game in it opens its box score.
    document.addEventListener("click", (event) => {
      const tick = event.target.closest?.("[data-wire-box]");
      if (tick) call("openBoxScore", tick.dataset.wireBox);
    });
    document.addEventListener("change", (event) => {
      const pick = event.target.closest?.(".front [data-front-filter-pick]");
      if (!pick) return;
      homeStories.filter = pick.value;
      const st = app(), section = pick.closest(".front-stories");
      if (st?.home?.save && section) {
        const panel = section.parentElement;
        // In place: the picker (and its glass button, which has the focus) stays as it is.
        swapBlock(section, stories(st, abbrevOf(st.home.save.user_team?.abbrev || call("userTeam") || "")));
        call("wireDashboardPlayerCards", panel);   // the Awards tab's names open their cards
      }
    });
    document.addEventListener("click", (event) => {
      const hit = (name) => event.target.closest?.(`.front [${name}], .stories [${name}]`);
      const homeFilter = hit("data-front-filter");
      if (homeFilter) {
        homeStories.filter = homeFilter.dataset.frontFilter;
        const st = app(), section = homeFilter.closest(".front-stories");
        if (st?.home?.save && section) {
          const panel = section.parentElement;
          swapBlock(section, stories(st, abbrevOf(st.home.save.user_team?.abbrev || call("userTeam") || "")));
          call("wireDashboardPlayerCards", panel);   // the Awards tab's names open their cards
        }
        return;
      }
      const filter = hit("data-story-filter");
      if (filter) { board.filter = filter.dataset.storyFilter; board.key = ""; paintStories(); return; }
      const row = hit("data-story-key");
      if (row) { board.key = row.dataset.storyKey; paintStories(); return; }
      const prospect = hit("data-front-prospect");
      if (prospect) { call("openScoutedProspect", prospect.dataset.frontProspect, prospect.dataset.frontYear); return; }
      const story = hit("data-front-story");
      if (story) { board.filter = "all"; board.key = story.dataset.frontStory; call("openStorylinesModal"); return; }
      const head = hit("data-box-sort");
      const shown = box.shown;
      if (head && shown) {
        const abbrev = head.dataset.boxTeam, key = head.dataset.boxSort;
        const table = head.closest(".front-box-team");
        sortBox(abbrev, key);
        const mine = table.classList.contains("is-mine") ? abbrev : "";
        table.outerHTML = boxTeam(shown, abbrev, mine, table.closest("[data-front-boxid]")?.dataset.frontBoxid || "");
        document.querySelector(`[data-box-team="${abbrev}"][data-box-sort="${key}"]`)?.focus({preventScroll: true});
        return;
      }
      const step = hit("data-cal-step");
      if (step) { if (!step.disabled) stepMonth(Number(step.dataset.calStep)); return; }
      const ask = hit("data-cal-ask");
      if (ask) { askSimThrough(ask); return; }
      if (hit("data-cal-ask-close")) { closeSimAsk(); return; }
      const open = hit("data-front-box");
      if (open) { call("openBoxScore", open.dataset.frontBox, {flyFrom: ".season-front-panel .front-box"}); return; }
      const player = hit("data-front-player");
      if (player) { call("dashboardPlayerCard", player.dataset.frontPlayer); return; }
      const jump = hit("data-home-jump");
      if (jump) { globalThis.HomeDesk?.jump?.(jump.dataset.homeJump); return; }
      const go = hit("data-front-go");
      // A link inside the Storylines pop-up leaves it first.
      if ((go || player) && event.target.closest?.("#modalRoot .modal-stories") && go?.dataset.frontGo !== "storylines") { const st = app(); if (st?.modal) st.modal.leaving = true; call("closeModal"); }
      if (go?.dataset.frontGo === "standings") call("openStandingsModal");
      else if (go?.dataset.frontGo === "storylines") call("openStorylinesModal");
      else if (go?.dataset.frontGo === "office") globalThis.HomeDesk?.jump?.("team");   // the meters: your staff is on the Roster screen
      // Your job's three figures: each goes where its number is worked on, and leaves you a way back (pass 4).
      else if (go?.dataset.frontGo === "payroll") { if (globalThis.HomeDepth?.openPayroll) globalThis.HomeDepth.openPayroll(); else globalThis.CardPages?.go?.("payroll"); }
      else if (go?.dataset.frontGo === "capspace") globalThis.CardPages?.go?.("free-agency");
      else if (go?.dataset.frontGo === "roster-screen") globalThis.HomeDesk?.jumpWithBack?.("team", "Your job");
      else if (go) globalThis.CardPages?.go?.(go.dataset.frontGo);
    });
    let frame = 0;
    // Only a change to Today (or Today arriving) runs these: the scores bar, the clock and the Stop button change many
    // times a second during a sim, and each ran the whole pass (1.7 s of a week's sim; pass 2, 2026-12-13).
    const FRONT = ".season-front-panel";
    const touchesFront = (record) => Boolean(record.target.closest?.(FRONT))
      || [...record.addedNodes].some((node) => node.nodeType === 1 && (node.matches?.(FRONT) || node.querySelector?.(FRONT)));
    const watch = new MutationObserver((records) => { if (!records.some(touchesFront)) return; cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { refreshMarket(); refreshBox(); refreshRatings(); refreshCalendar(); animateCalendar(); animateStandings(); fitNames(true); }); });
    const start = () => watch.observe(document.body, {childList: true, subtree: true});
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }

  // A sim's result carries Today's storylines and the market (app_actions.sim_end_home_answers): kept for the day it
  // ended on, so the page is drawn once with them instead of changing again a second later (pass 3, 2026-12-14).
  function takeAnswers(result) {
    const st = app();
    if (!st?.data || !st.home?.save || !result?.home_storylines || !result?.trade_market) return false;
    st.data.homeStories = result.home_storylines;
    st.data.tradeMarket = result.trade_market;
    marketDay = `${st.currentSave || ""}|${st.home.save.current_date || ""}`;
    return true;
  }

  // A save opening: Today's look-ups go out the moment Home's data arrives, so the game answers them while the page is
  // still drawing (about half a second), not after (LOAD-SPEED). The same questions the drawn page asks; it then finds
  // them answered or on their way.
  function askEarly() { refreshMarket(true); refreshBox(true); refreshRatings(true); refreshCalendar(true); }
  if (typeof window !== "undefined") window.HomeFront = Object.freeze({standings, markup, storiesPanel, repaint, table, surprises, storylines, moves, storiesPage, board, box, boxScore, standout, liveGame, askEarly, takeMonth, keepSimGames, takeAnswers, stepMonth, planChanged, calendarState: calendar});
})();
