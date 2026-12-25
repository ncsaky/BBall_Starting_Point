/* The main progress screen (UI polish pass, Stage B, 2026-11-25).

   Home answers three things at a glance: where you are in the year, what needs doing, and the one button that moves
   time. This module works those three out from the save (never from display-only numbers) and draws them; card-pages.js
   places them on Home and in the footer.

   One rule table (PHASES) says, for every phase of the game year, which step of the year strip it is and whether
   games are being played. Whether an action is open comes from the save's own legal_actions, so the list can never
   disagree with what the game will accept.

   The bottom-right button only moves time. When a job blocks it, the button names the job and opens it. */
(() => {
  "use strict";

  const app = () => (typeof state !== "undefined" ? state : null);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const day = (iso) => { const [, m, d] = String(iso || "").slice(0, 10).split("-").map(Number); return m && d ? `${MONTHS[m - 1]} ${d}` : ""; };
  const weekday = (iso) => { const date = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`); return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-US", {weekday: "long", timeZone: "UTC"}); };
  const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;
  const ordinal = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

  // The seven steps of the year strip, and the phase of the save that belongs to each.
  const YEAR = ["Preseason", "Season", "Playoffs", "Who to keep", "Free agency", "Summer", "Camp"];
  const PHASES = {
    fantasy_draft: {step: 0, title: "Fantasy draft", games: false},
    preseason: {step: 0, title: "Preseason", games: true},
    regular_season: {step: 1, title: "Regular season", games: true},
    play_in: {step: 2, title: "Play-in", games: true},
    playoffs: {step: 2, title: "Playoffs", games: true},
    draft_lottery: {step: 3, title: "Draft lottery", games: false},
    draft: {step: 3, title: "Draft night", games: false},
    re_signing: {step: 3, title: "Decide who to keep", games: false},
    free_agency: {step: 4, title: "Free agency", games: false},
    offseason: {step: 5, title: "Late summer", games: false},
    training_camp: {step: 6, title: "Training camp", games: false},
  };
  const rule = (phase) => PHASES[phase] || {step: 1, title: "Season", games: true};

  function context() {
    const st = app();
    const save = st?.home?.save;
    if (!st || !save) return null;
    const data = st.data || {};
    const dash = data.statusDashboard || data.dashboard || {};
    const viewed = typeof teamLabel === "function" && typeof userTeam === "function" ? teamLabel((data.dashboard || {}).team || st.dashboardTeam || userTeam()) : "";
    return {
      st, save, data, dash,
      phase: String(save.phase || ""),
      today: String(save.current_date || "").slice(0, 10),
      kind: typeof dashboardPhaseKind === "function" ? dashboardPhaseKind() : "",
      required: typeof requiredClipboardDecision === "function" ? requiredClipboardDecision() : "",
      pending: save.pending_counts || {},
      legal: new Set(save.legal_actions || dash.legal_actions || []),
      dates: typeof offseasonCalendar === "function" ? offseasonCalendar() : {},
      deadline: typeof tradeDeadlineDate === "function" ? tradeDeadlineDate() : "",
      mine: !st.hydrating && (typeof userTeam !== "function" || !viewed || viewed === userTeam()),
      offers: Math.max((data.dashboardOffers?.offers || []).length, Number(save.pending_counts?.user_trade_offers || 0)),
    };
  }

  // ---- Where you are: the phase in a few words, and one line under it.
  function heading(c) {
    const info = rule(c.phase);
    let title = info.title, sub = "";
    if (c.phase === "preseason") {
      const opening = c.data.setRoster?.calendar?.opening_night || c.save.next_event_date;
      if (opening) sub = `Opening night is ${weekday(opening)}`;
    } else if (c.phase === "regular_season") {
      const record = c.save.user_team_record || c.dash.record || {};
      const parts = [`${Number(record.wins || 0)} – ${Number(record.losses || 0)}`];
      const seed = conferenceSeed(c);
      if (seed) parts.push(`${ordinal(seed.seed)} in the ${seed.conference}`);
      sub = parts.join(" · ");
      if (c.today === c.deadline) { title = "Trade deadline"; sub = "Trading closes when you sim"; }
    } else if (c.phase === "play_in" || c.phase === "playoffs") {
      const champion = c.save.postseason_exit_required && typeof teamLabel === "function" ? teamLabel(c.data.playoffs?.champion || c.save.playoff_champion_team_id) : "";
      sub = champion ? `${champion} are champions` : String(c.save.playoff_round || "").replaceAll("_", " ").replace(/^\w/, (ch) => ch.toUpperCase());
      if (sub.toLowerCase().replace(/[- ]/g, "") === title.toLowerCase().replace(/[- ]/g, "")) sub = "";
    } else if (c.phase === "re_signing") {
      if (c.dates.decisions_deadline) sub = `Decisions lock on ${day(c.dates.decisions_deadline)}`;
    } else if (c.phase === "draft" || c.phase === "draft_lottery") {
      const draft = c.data.draft || {};
      const current = draft.current_selection?.selection;
      if (["odds", "reveal"].includes(c.st.draftPresentationStage)) { title = "Draft lottery"; }
      else if (current && draft.current_pick_is_user_owned) sub = `You are on the clock · pick ${Number(current.overall_pick)}`;
      else if (current) sub = `Pick ${Number(current.overall_pick)} is up`;
      else if ((draft.draft_timeline || []).length) sub = "The draft is complete";
    } else if (c.phase === "free_agency") {
      const fa = c.data.freeagency?.state || {};
      if (fa.status === "completed") sub = "The market days are over";
      else if (fa.day && fa.day_count) sub = `Market day ${Number(fa.day)} of ${Number(fa.day_count)}`;
    } else if (c.phase === "offseason") {
      if (c.dates.camp) sub = `Training camp opens ${day(c.dates.camp)}`;
    } else if (c.phase === "training_camp") {
      sub = "The preseason is next";
    }
    return {title, sub, step: info.step};
  }

  // The seed the Standings card shows (same rows, same order).
  function conferenceSeed(c) {
    if (typeof standingsRows !== "function" || typeof userTeam !== "function") return null;
    const rows = standingsRows(c.data.dashboardStandings) || [];
    const team = userTeam();
    const mine = rows.find((row) => teamLabel(row.team) === team);
    const conference = mine?.team?.conference;
    if (!conference) return null;
    const seed = rows.filter((row) => row.team?.conference === conference).indexOf(mine) + 1;
    return seed > 0 ? {seed, conference} : null;
  }

  // ---- What needs doing. kind: "must" blocks the button, "warn" is today's deadline, "done", "open", "shut".
  // go: {page} opens a page of the sidebar or a step screen, {run} is handled below, {card} flashes a section of Home.
  function jobs(c) {
    const list = [];
    const add = (kind, label, detail, go) => list.push({kind, label, detail: detail || "", go: go || null});
    const pending = c.pending;

    // Required first: these stop the clock.
    if (Number(pending.staff || 0) > 0) add("must", "Keep or replace your coach", plural(Number(pending.staff), "decision"), {page: "staff-retention"});
    // The pending figure counts cut-downs (one per team), not players: how many must go comes from the roster itself
    // (UI notes Dec 9: 17 of 15 read "Release 1 player").
    if (Number(pending.cutdowns || 0) > 0) add("must", `Release ${plural(playersToCut(c), "player")}`, rosterCount(c), {page: "roster-moves", cut: true});
    // The game's pending figure only says the roster is short (1 or 0); how many short comes from the roster itself.
    // PLAYERS-AS-PEOPLE: a trade request must be answered before the season goes on.
    if (Number(pending.trade_requests || 0) > 0) add("must", Number(pending.trade_requests) === 1 ? "Answer a trade request" : `Answer ${Number(pending.trade_requests)} trade requests`, "", {run: "locker-room"});
    if (Number(pending.owner_talk || 0) > 0) add("open", "Answer the owner", "by Jan 25", {page: "home"});
    if (Number(pending.roster_minimum || 0) > 0) {
      const short = c.data.cutdown?.short;
      const need = Number(short?.minimum) - Number(short?.count);
      add("must", need > 0 ? `Sign ${plural(need, "more player", "more players")}` : "Sign more players", rosterCount(c), {page: "roster-moves"});
    }

    if (c.phase === "fantasy_draft") add("open", "Fantasy draft", "", {page: "fantasy-draft"});

    if (c.phase === "preseason" || c.phase === "regular_season") {
      const rosterItems = c.data.setRoster?.items || [];
      for (const item of rosterItems) {
        // After opening night only the rookie-option jobs (due Nov 2) are still on this list.
        if (c.phase !== "preseason" && item.kind !== "rookie_option") continue;
        const count = item.count != null && item.target != null ? `${item.count} of ${item.target}` : "";
        if (item.kind === "roster") {
          if (Number(pending.cutdowns || 0) > 0 || Number(pending.roster_minimum || 0) > 0) continue;   // already the red row
          add(item.status === "pending" ? "must" : item.status === "done" || item.count === item.target ? "done" : "open", "Opening roster", count, {page: "roster-moves"});
        } else if (item.kind === "two_way_places") {
          // Both open the same screen: the two-way places are a line under the opening roster, not a row of their own.
          const kind = item.status === "done" ? "done" : "open";
          const roster = list.find((job) => job.label === "Opening roster");
          if (!roster) { add(kind, "Two-way places", count, {page: "roster-moves"}); continue; }
          roster.sub = {kind: item.status === "done" ? "done" : item.status === "pending" ? "must" : "warn", text: `Two-way places ${count}`.trim()};
          if (roster.kind === "done" && kind === "open") roster.kind = "open";
        }
        else if (item.kind === "rookie_option" || item.kind === "rookie_extension") {
          const group = rosterItems.filter(row => row.kind === item.kind);
          if (item !== group[0]) continue;
          const option = item.kind === "rookie_option";
          const open = group.filter(row => row.status === "pending" || (!option && row.status === "open"));
          const deadlines = [...new Set(open.map(row => row.deadline).filter(Boolean))].sort();
          const [deadline] = deadlines;
          const due = !deadline ? "" : deadline === c.today ? "due today" : `${deadlines.length > 1 ? "next due" : "by"} ${day(deadline)}`;
          const total = open.length || group.length;
          const label = option ? "Rookie option" : "Rookie extension";
          // Neither stops the season: options are due Nov 2 and the sim stops only when that day arrives (a warning
          // then); extensions are optional.
          // A rookie extension row points at the players it is about once the page is open (PASS1-1213).
          add(open.length ? (option && deadline && deadline <= c.today ? "warn" : "open") : "done", `${label}${total === 1 ? "" : "s"}: ${total}`, due,
            {page: "contracts", find: option ? null : open.map((row) => row.player_id).filter(Boolean)});
        }
      }
    }

    if (c.phase === "re_signing" || c.phase === "free_agency") {
      const room = c.data.freeagency || {};
      const sheets = (room.offer_sheets?.for_you || []).length;
      if (sheets) add("must", "Match or pass", plural(sheets, "offer sheet"), {page: "free-agency"});
      const items = room.offseason_checklist?.items || [];
      const group = (kinds, label) => {
        const rows = items.filter((item) => kinds.includes(item.kind));
        if (!rows.length) return;
        const waiting = rows.filter((item) => item.status === "pending").length;
        // The row lands on the players it is about, ready to act (PASS4-1214: no veil to click through first).
        const ids = rows.filter((item) => item.status === "pending").map((item) => item.player_id).filter(Boolean);
        add(waiting ? "open" : "done", label, waiting ? `${waiting} to decide` : "", {page: "roster-moves", find: ids});
      };
      group(["team_option", "rookie_option"], "Team options");
      group(["qualifying_offer", "two_way_qualifying_offer"], "Qualifying offers");
      const own = items.filter((item) => item.kind === "own_free_agent").length;
      if (own) add("open", "Your free agents", `${own} unsigned`, {page: "roster-moves"});
      if (c.phase === "free_agency") {
        const closed = room.state?.status === "completed" || !c.legal.has("free_agent_signings");
        add(closed ? "shut" : "open", "Free-agent market", closed ? "closed" : "", closed ? null : {page: "free-agency"});
      } else add("shut", "Other teams' free agents", c.dates.market_opens ? `from ${day(c.dates.market_opens)}` : "closed");
    }

    if (c.phase === "draft" || c.phase === "draft_lottery") {
      const draft = c.data.draft || {};
      const current = draft.current_selection?.selection;
      const next = draft.next_user_selection?.selection || draft.next_user_selection;
      if (current && draft.current_pick_is_user_owned) add("must", "Your pick", "on the clock", {page: "draft-room"});
      else if (current && next?.overall_pick) add("open", "Your next pick", `pick ${Number(next.overall_pick)}`, {page: "draft-room"});
      else add("open", ["odds", "reveal"].includes(c.st.draftPresentationStage) ? "Draft lottery" : current ? "Draft board" : "Draft results", "", {page: "draft-room"});
    }

    // Open all year where the game allows it; shown as closed where it does not.
    const trading = c.legal.has("trades") || c.legal.has("draft_trades");
    if (c.phase === "regular_season" && c.deadline && c.today === c.deadline) add("warn", "Trade deadline", "today", {run: "builder"});
    if (trading) add("open", "Trade offers", c.offers ? `${c.offers} waiting` : "none", c.offers ? {run: "offers"} : {run: "builder"});
    else add("shut", "Trades", c.phase === "regular_season" ? "closed after the deadline" : "closed");
    if (c.legal.has("extensions") && c.dash.extension_window_open) {
      const eligible = (typeof rosterRows === "function" ? rosterRows(c.dash) : []).filter((row) => row.extension_eligible);
      // The row lands on Home's depth chart with its Contracts line ticked, then finds the eligible players (PASS1-1213).
      // OFFER-PROTO-1215: the ones you can negotiate now counted apart from those known not to talk (waiting for free
      // agency, on hold, talks over: stored talks only, so a refusal counts once his talks page has been opened).
      const open = eligible.filter((row) => row.talks?.state !== "closed");
      const label = !eligible.length ? "none" : open.length === eligible.length ? `${eligible.length} eligible` : `${open.length} open · ${eligible.length} eligible`;
      add("open", "Extensions", label, {page: "contracts", find: (open.length ? open : eligible).map((row) => row.id).filter(Boolean)});
    }
    else if (c.phase !== "fantasy_draft") add("shut", "Extensions", c.dates.league_year && c.today < c.dates.league_year && ["re_signing", "free_agency", "draft"].includes(c.phase) ? "closed for now" : "closed");
    if (["offseason", "training_camp"].includes(c.phase)) add("open", "Roster", rosterCount(c), {page: "roster"});
    // PLAYERS-AS-PEOPLE: players of yours who have said something (their mood word is on the roster).
    const speaking = Number(c.dash.locker_room_open || 0);
    if (speaking > 0) add("open", "Locker room", `${plural(speaking, "player")} unhappy`, (c.dash.locker_room_waiting || []).length ? {run: "locker-room"} : {page: "morale"});
    // PASS7: a dispute you have answered is still going on (answering is not the end of it) but is not a job: one quiet line, not two unhappy players.
    const surname = (name) => String(name || "").replace(/\s+(Jr\.?|Sr\.?|II|III|IV)$/i, "").split(" ").pop();
    (c.dash.locker_room_disputes || []).filter((dispute) => dispute.answered).slice(0, 2).forEach((dispute) => add("done", "Teammate dispute", `${surname(dispute.a_name)} and ${surname(dispute.b_name)} still at odds`, {page: "morale"}));
    if (["play_in", "playoffs"].includes(c.phase)) add("shut", "Signings", "closed until the offseason");
    if (["draft", "draft_lottery"].includes(c.phase)) add("shut", "Signings", c.dates.market_opens && c.today < c.dates.market_opens ? `from ${day(c.dates.market_opens)}` : "closed");

    const order = {must: 0, warn: 1, open: 2, done: 3, shut: 4};
    return list.map((job, index) => ({...job, index})).sort((a, b) => order[a.kind] - order[b.kind] || a.index - b.index);
  }

  const versus = (game) => (game?.opponent_team ? `${game.is_home ? "vs" : "at"} ${game.opponent_team}` : "");

  function playersToCut(c) {
    const cut = c.data.cutdown;
    const over = Number(cut?.current_count) - Number(cut?.target_count);
    if (Number.isFinite(over) && over > 0) return over;
    return Math.max(1, Number(c.pending.cutdown_players || 0), Number(c.pending.cutdowns || 0));
  }

  function rosterCount(c) {
    const cut = c.data.cutdown;
    if (cut?.short?.count != null && cut.short.minimum != null) return `${cut.short.count} of ${cut.short.minimum}`;
    if (cut?.current_count != null && cut.target_count != null) return `${cut.current_count} of ${cut.target_count}`;
    const rows = typeof rosterRows === "function" ? rosterRows(c.dash) : [];
    return rows.length ? `${rows.length} of 15` : "";
  }

  // ---- The one button. main: {label, sub, attrs, blocked}; more: plain buttons beside it. attrs keep the ids and
  // commands the rest of the game already listens for (keyboard shortcuts included).
  function dock(c) {
    const off = c.mine ? "" : " disabled";
    const main = (label, sub, attrs, blocked = false) => ({label, sub: sub || "", attrs: `${attrs}${off}`, blocked});
    const side = (label, attrs) => ({label, attrs: `${attrs}${off}`});
    const next = c.save.next_event_date ? `to ${day(c.save.next_event_date)}` : "";
    const first = jobs(c).find((job) => job.kind === "must");
    // Late summer, camp and the preseason (UI notes Dec 10 night: "no way to sim to Sep 4 without clicking the sim
    // preseason button and clicking stop and hoping"): a few days at a time, at most up to the roster deadline.
    const days = () => {
      // The summer's rooms carry the calendar; in late summer and camp nothing is loaded, so the save's own date.
      const until = c.dates.roster_deadline || c.save.roster_deadline || c.dates.opening_night;
      const left = until && c.today ? Math.round((Date.parse(until) - Date.parse(c.today)) / 864e5) : 0;
      if (left < 1) return [];
      const count = Math.min(left, Math.max(1, Math.round(Number(c.st.simDaysCount) || 1)));
      const unit = (n) => (n === 1 ? "day" : "days");
      return [{html: `<span class="progress-days" data-sim-days-max="${left}" title="Sim a few days at a time, up to ${esc(day(until))}">`
        + `<button type="button" class="ui-command progress-more progress-days-go" data-sim-days-go${off}>Sim <b data-sim-days-label>${count} ${unit(count)}</b></button>`
        + `<span class="progress-days-step"><button type="button" data-sim-days-step="-1" aria-label="One day fewer"${count <= 1 ? " disabled" : off}>−</button>`
        + `<input type="number" inputmode="numeric" min="1" max="${left}" step="1" value="${count}" aria-label="Days to sim" data-sim-days-count${off}>`
        + `<button type="button" data-sim-days-step="1" aria-label="One day more"${count >= left ? " disabled" : off}>+</button></span></span>`}];
    };

    // A job that stops the clock: the button names it and opens it. (On draft night your pick is the job, and the
    // button is the pick itself: handled below.)
    const blocked = () => ({main: main(first.label, first.detail, `data-pages-go="${first.go.page}" data-progress-blocked`, true), more: []});
    // A cut is made with the chart's own Apply button, and the to-do list names it: no second, blocked button here
    // (UI notes Dec 11: "This button is redundant when we have ... Apply move above. Just remove this").
    if (c.required && first?.go?.cut) return {main: null, more: [], none: true};
    if (c.required && first?.go?.page) return blocked();
    // PLAYERS-AS-PEOPLE: a trade request stops the clock too; the button opens his talk.
    if (first?.go?.run === "locker-room") return {main: main(first.label, "", 'data-progress-run="locker-room" data-progress-blocked', true), more: []};
    if (c.save.postseason_exit_required) return {main: main("Start the offseason", c.dates.offseason_opens ? `to ${day(c.dates.offseason_opens)}` : next, 'id="postseasonAdvance" data-phase-command="postseason-exit"'), more: []};
    // The fantasy draft: the footer picks and sims, as it does on rookie draft night.
    if (c.kind === "fantasy_draft") {
      const room = c.data.fantasyDraft;
      if (!room || room.status !== "in_progress") return {main: null, more: []};
      const pick = `pick ${Number(room.pick_number || 0)}`;
      const online = c.st.multiplayer?.league?.status === "active";
      // The rest of the draft in one press, yours included (it asks first). Not in a shared league.
      const rest = online ? [] : [side("Finish draft", 'data-phase-command="fantasy-all"')];
      if (room.is_viewer_turn) {
        const chosen = (room.available_players || []).find((row) => row.player_id === c.st.selectedFantasyPlayer);
        return chosen
          ? {main: main(`Draft ${chosen.name}`, pick, 'data-phase-command="fantasy-pick"'), more: rest}
          : {main: main("Choose a player", pick, 'data-pages-go="fantasy-draft" data-progress-blocked', true), more: rest};
      }
      if (online) return {main: null, more: []};
      return {main: main("Sim to my pick", pick, 'data-phase-command="fantasy-user"'), more: [...rest, side("Sim one pick", 'data-phase-command="fantasy-one"')]};
    }

    if (c.kind === "free_agency") {
      const room = c.data.freeagency;
      if (!room) return {main: null, more: []};
      if (first?.go?.page) return blocked();
      if (room.phase === "re_signing") {
        const beforeDraft = c.dates.draft_round_one && c.today < c.dates.draft_round_one;
        return beforeDraft
          ? {main: main("Go to draft night", `to ${day(c.dates.draft_round_one)}`, 'id="reSignToDraft" data-phase-command="resign-day"'), more: []}
          : {main: main("Open free agency", c.dates.market_opens ? `to ${day(c.dates.market_opens)}` : "", 'id="reSignOpenMarket" data-phase-command="resign-open"'), more: []};
      }
      if (room.state?.status === "completed") return {main: main("Go to late summer", "", 'id="faAdvanceStage" data-phase-command="fa-next"'), more: []};
      // UI notes Dec 10: "Finish first wave" meant nothing to a new player, and then "what does Jul 4 represent?". The
      // button says where it stops: the end of free agency's market days (the market card then reads "Free agency is
      // over"), the step before Summer on the phase strip. The date and what happens on the way are on hover.
      const ends = c.dates.market_wave_ends;
      const rest = `Plays every market day left${ends ? `, through ${day(ends)},` : ""} in one go: teams keep bidding and players keep choosing each day. It stops early if a rival's offer sheet needs your answer. Then free agency is over and the game goes on to late summer, where free agents still unsigned can sign.`;
      // UI notes Dec 10, evening: the button says which market day it sims to, so nobody is off by one; on the last day
      // it plays that day out and the market closes.
      const today = Number(room.state?.day || 0), days = Number(room.state?.day_count || 0);
      const next = today && days ? (today >= days ? "Sim final market day" : `Sim to market day ${today + 1}/${days}`) : "Next market day";
      return {main: main(next, "", 'id="faAdvanceDay" data-phase-command="fa-day"'), more: [side("Sim to end of free agency", `id="faAdvanceEnd" data-phase-command="fa-end" title="${esc(rest)}"`)]};
    }

    if (c.kind === "draft") {
      const draft = c.data.draft || {};
      const stage = c.st.draftPresentationStage;
      if (stage === "odds") return {main: main("Reveal the lottery", "", 'id="draftRevealLottery" data-phase-command="lottery-reveal"'), more: []};
      if (stage === "reveal") {
        if (c.st.lotteryRevealRunning) return {main: main("Skip the reveal", "", 'id="draftSkipReveal" data-phase-command="lottery-skip"'), more: []};
        const shown = typeof lotteryRevealCount === "function" ? lotteryRevealCount(draft) : 0;
        if (shown < (draft.lottery?.reveal || []).length) return {main: main("Continue the reveal", "", 'id="draftRevealLottery" data-phase-command="lottery-reveal"'), more: []};
        return {main: main("Go to draft night", "", 'id="draftEnterNight" data-phase-command="draft-enter"'), more: []};
      }
      const current = draft.current_selection?.selection;
      if (!current) return {main: main("Leave the draft", "", 'id="draftAdvanceStage" data-phase-command="draft-next"'), more: []};
      // Finish Draft also makes your remaining picks, so it says so while you have any (pass 10).
      const mineLeft = draft.current_pick_is_user_owned || draft.next_user_selection;
      const finish = side(mineLeft ? "Finish draft, auto-pick mine" : "Finish draft", 'id="draftAll" data-phase-command="draft-all"');
      if (draft.current_pick_is_user_owned) {
        const rows = typeof draftBoardRows === "function" ? draftBoardRows(draft.draft_board) : [];
        const picked = rows.find((row) => row.id === c.st.selectedDraftProspect);
        return picked
          ? {main: main(`Draft ${picked.name}`, `pick ${Number(current.overall_pick)}`, 'id="draftApply" data-phase-command="draft-apply"'), more: [finish]}
          : {main: main("Choose a prospect", `pick ${Number(current.overall_pick)}`, 'data-pages-go="draft-room" data-progress-blocked', true), more: [finish]};
      }
      const one = `Sim pick ${Number(current.overall_pick)}`;
      const trade = side("Trade for this pick", 'id="draftTradePick" data-phase-command="draft-trade"');
      const mine = draft.next_user_selection?.selection || draft.next_user_selection;
      return mine?.overall_pick
        ? {main: main("Sim to my pick", `pick ${Number(mine.overall_pick)}`, 'id="draftToUser" data-phase-command="draft-user"'), more: [trade, side(one, 'id="draftSimCurrent" data-phase-command="draft-one"'), finish]}
        : {main: main(one, "", 'id="draftSimCurrent" data-phase-command="draft-one"'), more: [trade, finish]};
    }

    if (c.kind === "playoffs") return {main: main("Sim one game per series", next, 'data-advance="next-event"'), more: [side("Full series", 'data-advance="week"'), side("Finish playoffs", 'data-advance="month"')]};

    if (c.phase === "preseason") {
      const list = c.data.setRoster;
      if (!list) return {main: null, more: []};
      if (first?.go?.page) return blocked();
      const waiting = (list.items || []).filter((item) => item.status === "pending" && item.kind !== "rookie_option").length;
      if (waiting) return {main: main("Finish the roster", `${plural(waiting, "decision")} left`, 'id="presetSetRoster" data-phase-command="preseason-roster" data-progress-blocked', true), more: days()};
      return {main: main("Start the season", list.calendar?.opening_night ? `to ${day(list.calendar.opening_night)}` : next, 'id="presetStartSeason" data-phase-command="preseason-start"'), more: days()};
    }

    if (["offseason", "training_camp"].includes(c.phase)) {
      const toCamp = c.dates.camp && c.today < c.dates.camp;
      return {main: main(toCamp ? "Go to training camp" : "Go to the preseason", toCamp ? `to ${day(c.dates.camp)}` : next, 'id="offseasonNextStop" data-phase-command="offseason-next"'), more: days()};
    }

    // The season: the next game, with a week or a month beside it.
    const game = (c.dash.next_games || [])[0];
    const opponent = versus(game);
    const deadlineDay = c.phase === "regular_season" && c.today === c.deadline;
    // The button goes where its words say: through your next game. "next-event" is the league's next day, which took
    // two or three presses to reach the game named under it.
    const toGame = !deadlineDay && String(game?.date || "") > String(c.today || "");
    return {
      main: main(deadlineDay ? "Sim past the deadline" : "Sim to next game", deadlineDay ? "closes trading" : [game?.date ? `to ${day(game.date)}` : next, opponent].filter(Boolean).join(" · "),
        toGame ? `data-advance="next-game" data-advance-date="${esc(String(game.date).slice(0, 10))}"` : 'data-advance="next-event"'),
      more: [side("Week", 'data-advance="week"'), side("Month", 'data-advance="month"')],
    };
  }

  // The footer's buttons, as markup card-board.js places where the Sim menu was. Quieter buttons first, the main one
  // last, so it always sits at the far right.
  function dockMarkup() {
    const c = context();
    if (!c) return "";
    const {main, more, none} = dock(c);
    // Not "": the board would fall back to the old phase buttons (assets-desktop.js: dockMarkup() || clipboardPhaseCommands()).
    if (none) return '<span class="progress-dock-none" hidden></span>';
    if (!main) return typeof clipboardPhaseCommands === "function" ? clipboardPhaseCommands() : "";
    return more.map((button) => button.html || `<button type="button" class="ui-command progress-more" ${button.attrs}>${esc(button.label)}</button>`).join("")
      + `<button type="button" class="ui-command progress-go${main.blocked ? " is-blocked" : ""}" ${main.attrs}><b>${esc(main.label)}</b>${main.sub ? `<small>${esc(main.sub)}</small>` : ""}</button>`;
  }

  // ---- Home's own parts: the phase and the year strip across the top, the list down the left.
  // The sidebar's phase heading.
  function topMarkup() {
    const c = context();
    if (!c) return "";
    const head = heading(c);
    return `<div class="progress-phase"><h2>${esc(head.title)}</h2>${head.sub ? `<p>${esc(head.sub)}</p>` : ""}</div>`;
  }

  // Under the sidebar's date while the free-agent market is open: which market day it is (UI notes Dec 10, evening: it
  // was small print over the market table).
  function dateNote() {
    const c = context();
    if (!c || c.phase !== "free_agency") return "";
    const fa = c.data.freeagency?.state || {};
    return fa.status !== "completed" && fa.day && fa.day_count ? `Market day ${Number(fa.day)} of ${Number(fa.day_count)}` : "";
  }

  // The year strip across the top of the page (user, 2026-11-26): each segment as long as its part of the league
  // year, and filled only as far as today. The segment that is current comes from the save's phase; how far through
  // it we are comes from today's date between the league calendar's dates for that part of the year (month-day, the
  // end is the next one's start).
  const YEAR_STARTS = ["10-01", "10-21", "04-13", "06-17", "06-30", "07-16", "09-01"];
  const DAY = 86400000;
  const onYear = (monthDay, year) => Date.UTC(year, Number(monthDay.slice(0, 2)) - 1, Number(monthDay.slice(3)));
  function yearSpans(today) {
    const now = /^\d{4}-\d{2}-\d{2}/.test(String(today || "")) ? Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10))) : NaN;
    return YEAR_STARTS.map((start, index) => {
      const next = YEAR_STARTS[(index + 1) % YEAR_STARTS.length];
      const days = Math.round((onYear(next, next < start ? 2001 : 2000) - onYear(start, 2000)) / DAY);
      let through = 0;
      if (Number.isFinite(now)) {
        const year = new Date(now).getUTCFullYear();
        const began = onYear(start, year) <= now ? onYear(start, year) : onYear(start, year - 1);
        through = (now - began) / (days * DAY);
      }
      return {days, through};
    });
  }
  // Only show dates supplied by the save's calendar, grouped when deadlines share a day. The extension window's two
  // edges come with Home all year (app_actions.extension_window_marks, UI notes Dec 11): the last day before the
  // summer break, when a player in his deal's last season can still extend, and the day the window opens again.
  function yearDeadlines(c, spans) {
    const dates = c.dates || {};
    const extension = app()?.home?.extension_window || {};
    const entries = [
      ["Trade deadline", c.deadline],
      ["Opening roster deadline", dates.roster_deadline],
      ["Extension deadline: rookie deals and deals with 2+ seasons left", dates.rookie_extension_deadline],
      ...(extension.closes || []).map((value) => ["Extension window closes", value, "window"]),
      ...(extension.opens || []).map((value) => ["Extension window opens", value, "window"]),
      ["Rookie option deadline", dates.rookie_option_deadline],
      ["Options and qualifying offers deadline", dates.decisions_deadline],
      ["Qualifying offer withdrawal deadline", dates.qualifying_offer_withdrawal],
      ["Qualifying offers expire", dates.qualifying_offers_expire],
    ];
    const today = new Date(`${c.today}T00:00:00Z`);
    if (!Number.isFinite(today.getTime())) return [];
    const year = today.getUTCFullYear() - (today.getUTCMonth() < 9 ? 1 : 0);
    const start = onYear(YEAR_STARTS[0], year), end = onYear(YEAR_STARTS[0], year + 1);
    const groups = new Map();
    for (const [label, value, kind = "deadline"] of entries) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) continue;
      const when = Date.parse(`${value}T00:00:00Z`);
      if (!Number.isFinite(when) || when < start || when >= end) continue;
      let index = YEAR_STARTS.length - 1;
      for (let i = 0; i < YEAR_STARTS.length - 1; i++) {
        const a = onYear(YEAR_STARTS[i], i === 0 ? year : (YEAR_STARTS[i] < YEAR_STARTS[0] ? year + 1 : year));
        const b = a + spans[i].days * DAY;
        if (when >= a && when < b) { index = i; break; }
      }
      const begins = onYear(YEAR_STARTS[index], YEAR_STARTS[index] < YEAR_STARTS[0] ? year + 1 : year);
      const position = Math.max(1, Math.min(99, (when - begins) / (spans[index].days * DAY) * 100));
      const key = `${index}:${value}`;
      if (!groups.has(key)) groups.set(key, {index, position, date: value, labels: [], kinds: new Set()});
      groups.get(key).labels.push(label);
      groups.get(key).kinds.add(kind);
    }
    return [...groups.values()];
  }
  function yearMarkup(className = "progress-year") {
    const c = context();
    if (!c) return "";
    const step = heading(c).step, spans = yearSpans(c.today), deadlines = yearDeadlines(c, spans);
    return `<ol class="${className}" aria-label="The year">${YEAR.map((name, index) => {
      const fill = index < step ? 1 : index > step ? 0 : Math.max(.04, Math.min(1, spans[index].through));
      const marks = deadlines.filter((mark) => mark.index === index).map((mark) => {
        const label = `${mark.labels.join(" · ")} · ${day(mark.date)}`;
        // The extension window's edges are blue; a deadline is amber.
        return `<span class="progress-deadline${mark.kinds?.size === 1 && mark.kinds.has("window") ? " is-window" : ""}" tabindex="0" aria-label="${esc(label)}" data-tip="${esc(label)}" style="left:${mark.position.toFixed(1)}%"></span>`;
      }).join("");
      return `<li class="${index === step ? "is-now" : index < step ? "is-past" : ""}" style="flex-grow:${spans[index].days}"${index === step ? ' aria-current="step"' : ""}><i><u style="width:${(fill * 100).toFixed(1)}%"></u></i>${marks}<b>${esc(name)}</b></li>`;
    }).join("")}</ol>`;
  }

  // During a sim the strip is moved, not redrawn, so each part glides to its new length (progress.css).
  function moveYear(date) {
    const c = context();
    if (!c || typeof document === "undefined") return;
    const step = heading(c).step, spans = yearSpans(date);
    for (const list of document.querySelectorAll(".pages-year .progress-year")) {
      const fill = list.children[step]?.querySelector("u");
      if (fill) fill.style.width = `${(Math.max(.04, Math.min(1, spans[step].through)) * 100).toFixed(1)}%`;
    }
  }

  const MARK = {must: "Required", warn: "Today", done: "Done", open: "", shut: "Closed"};
  function listMarkup(pageAvailable = () => true) {
    const c = context();
    if (!c) return "";
    // A finished job leaves the list (UI notes Dec 10, evening: "once these are already complete they shouldn't appear").
    const rows = jobs(c).filter((job) => job.kind !== "done").map((job) => {
      const go = job.go || {};
      const reachable = go.run || go.card || (go.page && pageAvailable(go.page));
      const find = go.page && Array.isArray(go.find) && go.find.length ? ` data-progress-find="${esc(go.find.join(" "))}"` : "";
      const attrs = !reachable ? "" : go.page ? ` data-pages-go="${esc(go.page)}"${find}` : go.run ? ` data-progress-run="${esc(go.run)}"` : ` data-progress-card="${esc(go.card)}"`;
      const long = String(job.label).length > 20 ? " is-long" : "";   // too long for one line beside its circle
      const inner = `<i class="progress-dot" aria-hidden="true"></i><b>${esc(job.label)}</b><span>${esc(job.detail)}</span>${MARK[job.kind] ? `<span class="progress-sr">${MARK[job.kind]}</span>` : ""}${reachable ? `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>` : "<em></em>"}`;
      const second = job.sub ? `<small class="progress-sub is-${job.sub.kind}"><i aria-hidden="true"></i>${esc(job.sub.text)}${MARK[job.sub.kind] ? `<span class="progress-sr">${MARK[job.sub.kind]}</span>` : ""}</small>` : "";
      return reachable
        ? `<button type="button" class="progress-job is-${job.kind}${long}"${attrs}>${inner}${second}</button>`
        : `<div class="progress-job is-${job.kind}${long}">${inner}${second}</div>`;
    }).join("");
    return `<h3>To do</h3><div class="progress-todo">${rows}</div>`;
  }

  // The players a to-do row is about (PASS1-1213: "Extensions: 2 eligible" opened the depth chart and left you to find
  // them). The page itself opens first (card-pages.js: Home's depth chart, its Contracts line ticked if it was off);
  // then the first of them is scrolled into view and each one's tile glows for a moment, its contract line brightest.
  // An explicit press on a to-do row activates the chart it opens (the Dec 7 rule: only hovering an inactive area waits for
  // a first click). The chart takes the wheel the way a press on it would, so its buttons act on the first click.
  function activateChart() {
    if (typeof document === "undefined" || typeof document.querySelector !== "function") return false;
    const body = [...document.querySelectorAll(".season-depth-panel .depth-body")].find((node) => node.getClientRects?.().length);
    if (!body || body.closest(".depth")?.hasAttribute("data-scrolling")) return Boolean(body);
    if (globalThis.HomeDepth?.activate) return globalThis.HomeDepth.activate();
    const Press = typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
    body.dispatchEvent(new Press("pointerdown", {bubbles: true, cancelable: true, composed: true}));
    return true;
  }
  function pointAt(ids) {
    if (!ids.length || typeof document === "undefined" || typeof document.querySelectorAll !== "function") return;
    const esc2 = (id) => (typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : String(id).replace(/["\\]/g, "\\$&"));
    const shown = (node) => Boolean(node.getClientRects?.().length);
    const rowsFor = () => ids.map((id) => [...document.querySelectorAll(`.depth [data-depth-id="${esc2(id)}"]`)].find(shown)).filter(Boolean);
    let tries = 0;
    const go = () => {
      const rows = rowsFor();
      // Wait out the chart's slide as the Contracts line comes in (home-depth.js marks it is-moving).
      if ((!rows.length || document.querySelector(".depth.is-moving")) && ++tries < 12) { setTimeout(go, 120); return; }
      if (!rows.length) return;
      const quiet = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
      rows[0].scrollIntoView?.({block: "center", inline: "nearest", behavior: quiet ? "auto" : "smooth"});
      const accent = (getComputedStyle(document.documentElement).getPropertyValue("--gm-accent") || "").trim() || "#7cc4ff";
      // An outline ring: the unified look forces box-shadow and the chart's button backgrounds with !important, so an
      // animation of those would not show.
      const ring = (width, inset) => [{outlineColor: "transparent"}, {outlineColor: accent, offset: 0.15}, {outlineColor: accent, offset: 0.85}, {outlineColor: "transparent"}]
        .map((frame) => ({...frame, outlineStyle: "solid", outlineWidth: `${width}px`, outlineOffset: `${inset}px`}));
      for (const row of rows) {
        row.animate?.(ring(2, -2), {duration: 2800, easing: "ease-in-out"});
        const deal = row.querySelector('.depth-line[data-depth-show="contracts"] .depth-deal') || row.querySelector('.depth-line[data-depth-show="contracts"]');
        deal?.animate?.(ring(2, 1), {duration: 2800, easing: "ease-in-out"});
      }
    };
    setTimeout(go, 120);
  }

  // What the list's rows that are not pages do.
  document.addEventListener("click", (event) => {
    const finder = event.target.closest?.("[data-progress-find]");
    if (finder) {
      pointAt(String(finder.dataset.progressFind || "").split(/\s+/).filter(Boolean));
      // The page is switched by the press itself: the chart is on screen one turn later.
      setTimeout(activateChart, 0);
    }
    const run = event.target.closest?.("[data-progress-run]");
    if (run) {
      if (run.dataset.progressRun === "offers" && typeof openTradeOffersModal === "function") openTradeOffersModal();
      if (run.dataset.progressRun === "locker-room") globalThis.PlayerTalk?.openNext?.();   // PLAYERS-AS-PEOPLE
      // With no offers waiting, the row opens the Trade Builder, the sidebar tool of the same name (user, 2026-12-08, night).
      if (run.dataset.progressRun === "builder") document.querySelector('[data-pages-trade="builder"]:not(:disabled)')?.click();
      return;
    }
    const card = event.target.closest?.("[data-progress-card]");
    if (card) window.CardBoard?.open?.(card.dataset.progressCard);
  });

  // A signature of what stops the clock: when it changes, Home is where you land.
  function blockingKey() {
    const c = context();
    if (!c) return "";
    return jobs(c).filter((job) => job.kind === "must").map((job) => job.label).join("|");
  }

  // The days stepper: − and + (or typing) change the count in place; Sim plays that many days.
  if (typeof document !== "undefined" && document.addEventListener) {
    const setCount = (box, value) => {
      const max = Number(box.dataset.simDaysMax) || 1;
      const count = Math.min(max, Math.max(1, Math.round(Number(value) || 1)));
      const st = app();
      if (st) st.simDaysCount = count;
      const input = box.querySelector("[data-sim-days-count]");
      if (input && Number(input.value) !== count) input.value = String(count);
      const label = box.querySelector("[data-sim-days-label]");
      if (label) label.textContent = `${count} ${count === 1 ? "day" : "days"}`;
      box.querySelector('[data-sim-days-step="-1"]')?.toggleAttribute("disabled", count <= 1);
      box.querySelector('[data-sim-days-step="1"]')?.toggleAttribute("disabled", count >= max);
      return count;
    };
    document.addEventListener("click", (event) => {
      const step = event.target.closest?.("[data-sim-days-step]");
      const go = event.target.closest?.("[data-sim-days-go]");
      const box = (step || go)?.closest(".progress-days");
      if (!box) return;
      event.preventDefault();
      const count = setCount(box, Number(box.querySelector("[data-sim-days-count]")?.value) + (step ? Number(step.dataset.simDaysStep) : 0));
      if (go && typeof advance === "function") Promise.resolve(advance({days: count, checkpoint_days: count})).catch((error) => typeof showToast === "function" && showToast(error?.message || String(error), true));
    });
    document.addEventListener("change", (event) => {
      const input = event.target.closest?.("[data-sim-days-count]");
      if (input) setCount(input.closest(".progress-days"), input.value);
    });
    document.addEventListener("keydown", (event) => {
      const input = event.target.closest?.("[data-sim-days-count]");
      if (input && event.key === "Enter") { event.preventDefault(); setCount(input.closest(".progress-days"), input.value); }
    });
  }

  window.GameProgress = Object.freeze({YEAR, PHASES, pointAt, context, heading, jobs, dock, dockMarkup, topMarkup, dateNote, yearMarkup, moveYear, yearSpans, listMarkup, blockingKey, activateChart, gamesOn: () => rule(String(app()?.home?.save?.phase || "")).games});
})();
