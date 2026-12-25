/* home-depth.js: your team on Home's sideways page (user, 2026-12-07). One picture of the roster in place of the player
   tables: the starting five as large tiles, the rest as a depth chart (guards, wings, bigs, most minutes first; the
   injured keep their place with one red line saying what is wrong), and the two-way players folded away under a
   button below it (rows like the bench's). The buttons are checkboxes: each adds its line to every
   player (minutes, ratings and roles, contracts, this season's stats, morale). Every player carries every line; the
   panel's data-depth-views shows the checked ones (home-depth.css), so ticking one redraws nothing. With two or more
   ticked the chart keeps its shape and the rows grow, each line under the name (data-depth-stacked).
   Minute changes made here wait for "Set minutes" (user, 2026-12-07): then they are saved, a starter who now plays
   less than a reserve at his position gives him the spot, and both slide to their new places. Leaving the chart or
   simming first asks you to save or discard them.
   The right of the heading holds the minutes rule (user, 2026-12-07; minutes_rule.py): tick "Auto minutes" and slide
   between "Win now" and "Youth". The chart shows what the rule would do, and nothing changes until "Set minutes".
   Unticking brings your own minutes back; "Reset" hands them back to the coach.
   "Roster moves" (user, 2026-12-08: it replaced the Opening Roster page) is there only while your roster can be changed:
   each player's guarantee, cost to release and Keep / Waive / Buy out, the two-way places' buttons, and the bar that
   applies them (app-cutdown.js has the figures and the actions). "Payroll" opens the four-season chart.
   Since Dec 23 2026 your own team is drawn by team-floor.js (starter cards over one bench table, chosen by the user with
   Palate); everything it does is still here. Another team's page is drawn by it too, read-only; the tiles and the three
   columns below are only for when team-floor.js is missing. */
(() => {
  "use strict";

  const VIEWS = [["minutes", "Minutes"], ["ratings", "Ratings"], ["roles", "Roles"], ["fit", "Fit"], ["coaching", "Coaching"], ["contracts", "Contracts"], ["stats", "Stats"], ["morale", "Morale"], ["outlook", "Outlook"], ["injury", "Injury risk"], ["moves", "Roster moves"]];
  const GROUPS = [["Guards", ["PG", "SG", "G"]], ["Wings", ["SF", "GF", "F", "SG-SF", "G-F"]], ["Bigs", ["PF", "C", "FC", "F-C"]]];
  const SLOTS = ["PG", "SG", "SF", "PF", "C"];
  const esc = (value) => escapeHtml(value ?? "");
  // Another team's page (team-page.js) draws the same chart for a team that is not yours: read-only, with its own rows,
  // morale, and none of your roster moves, minutes rule or payroll.
  let foreign = null;   // {rows, morale}
  const offered = () => VIEWS.filter(([id]) => (id !== "coaching" || (!foreign && globalThis.CoachDesk && mine() && state.data.dashboard?.coach_note && !offHealthy())) && (id !== "moves" || (!foreign && movesOpen())) && (id !== "fit" || (!foreign && Boolean(globalThis.FitMap))));
  // What is ticked, shown or not: a view this tab does not offer stays ticked for the tab that does.
  const ticked = () => state.depthViews || ["minutes"];
  // On the Next game and saved-plan tabs the coach's full-strength plan does not apply, so Coaching is not offered there.
  // (Not shareMode: that asks current(), which asks this.)
  const offHealthy = () => ticked().includes("minutes") && !plan() && Boolean(nextPlan() || planList().length) && mine() && scope() !== "healthy";
  // Who to keep (UI notes Dec 11: the Who-to-keep page is gone; its decisions are made here, in the Roster moves line):
  // keep or decline a team option, send a qualifying offer (two-way or standard) or not, re-sign or renounce your own
  // free agents. The items are the game's offseason checklist (June) and Set The Roster (preseason).
  const DECISION_KINDS = ["team_option", "rookie_option", "qualifying_offer", "two_way_qualifying_offer", "own_free_agent"];
  const decisionItems = () => mine() ? [...(state.data.freeagency?.offseason_checklist?.items || []), ...(state.data.setRoster?.items || [])]
    .filter((item) => item.player_id && DECISION_KINDS.includes(item.kind)) : [];
  function decidable(item) {
    const due = String(state.home?.save?.current_date || "") <= String(item.deadline || "9999");
    if (item.kind === "team_option" || item.kind === "rookie_option") return item.status === "pending";
    if (item.kind === "qualifying_offer") return item.status === "tendered" || (["pending", "not_tendered"].includes(item.status) && due);
    if (item.kind === "two_way_qualifying_offer") return ["pending", "not_tendered", "tendered"].includes(item.status) && due;
    return !["signed", "accepted", "done", "withdrawn"].includes(item.status);
  }
  const openDecisions = () => decisionItems().filter(decidable);
  const decisionFor = (id) => openDecisions().find((item) => String(item.player_id) === String(id)) || null;
  // Players with a decision who are not on the roster list (two-way players and your own free agents, whose deals ended).
  const decisionRows = () => {
    const onRoster = new Set(rosterNow().map((row) => String(row.id)));
    const seen = new Set();
    return openDecisions().filter((item) => !onRoster.has(String(item.player_id)) && !seen.has(String(item.player_id)) && seen.add(String(item.player_id)))
      .map((item) => ({...(item.asset || {}), id: item.player_id, player_id: item.player_id, name: item.name, headshot_url: item.headshot_url || item.asset?.headshot_url, overall: item.overall}));
  };
  const current = () => offered().map(([id]) => id).filter((id) => (state.depthViews || ["minutes"]).includes(id));
  // The preseason and the season, plus any time a cut or a signing is holding up the games.
  const movesOpen = () => cutdownOpen() || openDecisions().length > 0;
  const cutdownOpen = () => mine() && ((typeof preseasonRosterViewOpen === "function" && preseasonRosterViewOpen())
    || Number(state.home?.save?.pending_counts?.cutdowns || 0) > 0 || Number(state.home?.save?.pending_counts?.roster_minimum || 0) > 0);
  const stacked = (shown) => shown.length > 1 || shown.includes("moves");
  let held = false;   // the chart has been clicked, so the wheel scrolls it
  let activateImpl = null;   // set where the chart's wiring lives (it needs `hold`)

  const today = () => state.data.dashboard?.current_date || "";
  // "Tonight" from the game's date and the page's date (a sim moves the date without a new next-game summary).
  const isTonight = (game) => Boolean(game) && (game.date ? game.date === (state.home?.save?.current_date || today()) : Boolean(game.tonight));
  // A change of rule that is on screen but not yet set. A new day drops it.
  const plan = () => !foreign && state.depthPlan && state.depthPlan.date === today() ? state.depthPlan : null;

  // ---- PASS2-1213 (worker R): tabs in the Minutes chart. Healthy: the usual rotation with everyone available (what
  // Set minutes keeps for good). Next game ("Tonight" when the team plays today): the game's own plan before tip-off
  // (rows' next_minutes / next_parts / next_out / next_base / next_cap from rotation_plans.pregame, the same steps
  // the game runs), so a row's number is what the coach plans for him and whoever misses it sits below with the
  // reason. A plan ("Without Poole"): the minutes for when those players are out; the game uses it by itself when they
  // are. On Next game and on a plan, a slider you move keeps your number and the others share the rest in proportion
  // to the coach's plan, nobody passing his cap (shareMinutes: the same rule as rotation_plans.share_minutes).
  const nextPlan = () => foreign ? null : state.data.dashboard?.next_game_plan || null;
  const planList = () => foreign ? [] : state.data.dashboard?.rotation_plan_list || [];
  const nextOut = (row) => Boolean(row.next_out) && row.next_out !== "contract_only";
  const scopeKey = () => `${state.currentSave || ""}|${today()}`;
  const planOf = (key) => planList().find((item) => `plan:${item.id}` === key) || null;
  // Opening on a new day: Next game when someone who plays is out, else Healthy. Never under the pointer or mid-sim.
  function scope() {
    if (foreign || !mine()) return "healthy";
    if (state.rotationScopeKey !== scopeKey() && !state.simulationRunning && !(typeof document !== "undefined" && document.querySelector?.(".season-depth-panel .depth:hover"))) {
      state.rotationScopeKey = scopeKey();
      state.rotationScope = nextPlan() && rosterNow().some((row) => nextOut(row) && savedMinutes(row) > 0) ? "next" : "healthy";
      state.sharePins = null;
    }
    const chosen = String(state.rotationScope || "healthy");
    if (chosen === "next") return nextPlan() ? "next" : "healthy";
    if (chosen.startsWith("plan:")) return planOf(chosen) ? chosen : "healthy";
    return "healthy";
  }
  const scopedPlan = () => planOf(scope());
  // Tabs only when there is something to show besides Healthy (a next game or a saved plan), and only for your team.
  const tabsOn = () => !foreign && current().includes("minutes") && !plan() && Boolean(nextPlan() || planList().length) && mine();
  const shareMode = () => tabsOn() && scope() !== "healthy";
  const nextMode = () => tabsOn() && scope() === "next";
  const planMode = () => tabsOn() && Boolean(scopedPlan());
  const awayInPlan = (row) => Boolean(scopedPlan()?.without?.some((item) => String(item.id) === String(row.id)));

  // rotation_plans.share_minutes, line for line (keep them in step).
  function shareMinutes(base, pins, caps = {}) {
    const ids = Object.keys(base);
    const fixed = {};
    for (const id of ids) if (pins[id] !== undefined) fixed[id] = Math.max(0, Math.min(48, Number(pins[id])));
    let room = 240 - Object.values(fixed).reduce((sum, value) => sum + value, 0);
    const free = ids.filter((id) => fixed[id] === undefined);
    const alloc = Object.fromEntries(free.map((id) => [id, 0]));
    const cap = (id) => Math.min(48, caps[id] ?? 48);
    let active = free.filter((id) => Number(base[id]) > 0 && cap(id) > 0);
    while (room > 1e-9 && active.length) {
      const weight = active.reduce((sum, id) => sum + Number(base[id]), 0);
      const give = Object.fromEntries(active.map((id) => [id, room * Number(base[id]) / weight]));
      const capped = active.filter((id) => alloc[id] + give[id] >= cap(id) - 1e-9);
      if (!capped.length) {
        for (const id of active) alloc[id] += give[id];
        room = 0;
        break;
      }
      for (const id of capped) { room -= cap(id) - alloc[id]; alloc[id] = cap(id); }
      active = active.filter((id) => !capped.includes(id));
    }
    const minutes = Object.fromEntries(ids.map((id) => [id, fixed[id] !== undefined ? fixed[id] : alloc[id]]));
    return {minutes, over: Math.max(0, -room), short: Math.max(0, room)};
  }
  // rotation_plans.whole_minutes: whole minutes adding up to the total, largest remainders first.
  function wholeMinutes(values, total) {
    const ids = Object.keys(values);
    const floors = Object.fromEntries(ids.map((id) => [id, Math.floor(values[id] + 1e-9)]));
    let left = total - Object.values(floors).reduce((sum, value) => sum + value, 0);
    const order = [...ids].sort((a, b) => ((values[b] - floors[b]) - (values[a] - floors[a])) || (values[b] - values[a]) || (a < b ? -1 : a > b ? 1 : 0));
    for (const id of order) { if (left <= 0) break; floors[id] += 1; left -= 1; }
    return floors;
  }
  function shareSource() {
    const rows = rosterNow();
    if (scope() === "next") {
      const base = {}, caps = {};
      for (const row of rows) {
        if (row.next_base === null || row.next_base === undefined || nextOut(row)) continue;
        base[row.id] = Number(row.next_base);
        if (row.next_cap !== null && row.next_cap !== undefined) caps[row.id] = Number(row.next_cap);
      }
      return {base, caps, saved: {...(nextPlan()?.pins || {})}};
    }
    const item = scopedPlan();
    if (!item) return {base: {}, caps: {}, saved: {}};
    const away = new Set(item.without.map((who) => String(who.id)));
    const here = new Set(rows.map((row) => String(row.id)));
    const base = {};
    for (const [id, minutes] of Object.entries(item.minutes || {})) if (!away.has(id) && here.has(id)) base[id] = Number(minutes);
    return {base, caps: {}, saved: {}};
  }
  const sharePins = () => state.sharePins || shareSource().saved;
  const samePins = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
  const shareWaiting = () => shareMode() && !samePins(sharePins(), shareSource().saved);
  function shareDraft() {
    const source = shareSource();
    const result = shareMinutes(source.base, sharePins(), source.caps);
    const minutes = result.over > 1e-6 || result.short > 1e-6
      ? Object.fromEntries(Object.entries(result.minutes).map(([id, value]) => [id, Math.round(value)]))
      : wholeMinutes(result.minutes, 240);
    return {minutes, over: result.over, short: result.short};
  }
  let drawn = null;   // the draft the chart was drawn with (one share per drawing, not one a row)
  const shareValue = (row) => Number((drawn || shareDraft()).minutes[row.id] ?? 0);
  const PART_WORDS = {usual: "usual", covering: "covering injuries", matchup: "tonight's matchup", returning: "back from injury", yours: "from your numbers"};
  function partsText(parts, planName) {
    if (!parts) return "";
    return Object.entries(PART_WORDS).filter(([key]) => Number(parts[key])).map(([key, word]) => {
      const value = Number(parts[key]);
      if (key === "usual") return `${value} ${planName ? `in ${planName}` : word}`;
      return `${value > 0 ? "+" : "−"}${Math.abs(value)} ${word}`;
    }).join(" · ");
  }
  const NEXT_OUT_WORDS = {injury: "Injured", gm_rest: "Resting · your call", rest: "Rested · coach's call", shutdown: "Shut down · coach's call"};
  function nextOutLine(row) {
    if (planMode()) return {kind: "rest", text: "Out in this plan"};
    const health = row.health || {};
    if (row.next_out === "injury") {
      const raw = String(health.diagnosis || health.body_part || "Injured");
      const games = injuryGamesRemaining(row);
      const back = games === null ? backWords(row) : "";
      return {kind: "injury", text: `${raw.charAt(0).toUpperCase() + raw.slice(1)}${games ? ` · out ${plural(games, "game")}` : back ? ` · ${back}` : ""}`};
    }
    return {kind: "rest", text: NEXT_OUT_WORDS[row.next_out] || "Out"};
  }
  // Back from injury: his minutes are eased in (the coach's call: a cap the sharing respects) and, apart from that,
  // rust lowers his play for a few games.
  function nextNote(row) {
    if (!nextMode() || nextOut(row)) return "";
    const share = Number(nextPlan()?.limited?.[row.id] || 0);
    const rust = Number(nextPlan()?.rust?.[row.id] || 0);
    const bits = [];
    if (share && share < 1) bits.push(`<span title="${escapeAttr(`Back from injury: the coach plays him about ${Math.round(share * 100)}% of his usual minutes, and no more when you move others`)}">Minutes eased in</span>`);
    if (rust) bits.push(`<span title="${escapeAttr("Rusty: he plays a little below his ratings until it wears off")}">Rusty · ${plural(Math.max(1, Math.ceil(rust / 7.5)), "game")}</span>`);
    return bits.length ? `<span class="depth-line depth-injury depth-away is-limited" data-depth-label="Return" style="color:${AWAY_INK.limited} !important">${bits.join(" · ")}</span>` : "";
  }
  // One number per row. The track shows how it is made: solid, his usual minutes; light, what he adds over them;
  // hollow, what he gives up.
  function shareSlider(row, editable) {
    const value = Math.max(0, Math.min(48, shareValue(row)));
    const usual = Math.max(0, Math.min(48, savedMinutes(row)));
    const pins = sharePins();
    const pinned = pins[row.id] !== undefined;
    const moved = !samePins(pins, shareSource().saved);
    const item = scopedPlan();
    // Next game: a player the game has no minutes for (not dressed for it) cannot be given a number (the server
    // would refuse it), so his slider is shown but not offered.
    const undressed = !item && (row.next_base === null || row.next_base === undefined);
    if (undressed) editable = false;
    const why = undressed ? "Not in this game's rotation"
      : pinned ? `${value} minutes, your number ${item ? "in this plan" : "for this game"}`
      : item ? `${value} in ${item.name} · ${usual} usual`
      : moved ? `${value} minutes, sharing what your numbers leave`
      : partsText(row.next_parts, nextPlan()?.plan?.name) || `${value} minutes`;
    const low = Math.min(usual, value), high = Math.max(usual, value);
    const pct = (minutes) => (minutes / 48 * 100).toFixed(2);
    const extra = `<b class="depth-next-extra${value < usual ? " is-less" : ""}" style="left:${pct(low)}%;width:${pct(pinned ? 0 : high - low)}%"></b>`;
    const release = item ? `Back to the plan's number for ${row.name || "him"}` : `Give ${row.name || "him"} back to the coach for this game`;
    return `<span class="season-minute-control depth-minutes" title="${escapeAttr(why)}"><label class="season-minute-slider${pinned ? " user-locked" : ""}"><i><b class="season-minute-fill" style="width:${pct(pinned ? value : low)}%"></b>${extra}</i><input type="range" min="0" max="48" step="1" value="${value}" data-share-player="${escapeAttr(row.id)}" aria-label="Minutes ${item ? `in ${escapeAttr(item.name)}` : "next game"} for ${escapeAttr(row.name || "player")}" aria-valuetext="${escapeAttr(why)}" ${editable ? "" : "disabled"} /></label><output data-share-output="${escapeAttr(row.id)}" data-v="${value}" aria-live="off"></output><button type="button" class="depth-release" data-share-release="${escapeAttr(row.id)}" aria-label="${escapeAttr(release)}" title="${escapeAttr(release)}"${pinned ? "" : " hidden"}${editable ? "" : " disabled"}>×</button></span>`;
  }
  const coachButton = () => mine() && !foreign && globalThis.CoachDesk ? globalThis.CoachDesk.button() : "";
  function scopeBar(editable, desk = coachButton()) {
    if (!tabsOn()) return desk ? `<div class="depth-scope-bar">${desk}</div>` : "";
    const game = nextPlan()?.game;
    const now = scope();
    const lock = editable ? "" : " disabled";
    const tab = (id, label, title, extra = "") => `<button type="button" role="tab" data-depth-scope="${escapeAttr(id)}" aria-selected="${now === id}" title="${escapeAttr(title)}"${extra}${lock}>${label}</button>`;
    const when = game ? (isTonight(game) ? "Tonight" : "Next game") : "";
    const teamLogo = (team) => (typeof teamLogoSrc === "function" && teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="">` : "");
    const logo = game ? teamLogo(game.opponent) : "";
    // In the playoffs before your next opponent is known: whom it can be.
    const waiting = game?.waiting || null;
    const who = (item) => item.without.map((p) => p.name).join(" and ");
    // A plan naming a player who has left never applies again: it says so until the GM deletes it (server plan_list "left").
    const plans = planList().map((item) => item.left
      ? tab(`plan:${item.id}`, `<span class="depth-scope-name">${esc(item.name)}</span>`, item.left, " data-depth-plan-left")
      : tab(`plan:${item.id}`, `<span class="depth-scope-name">${esc(item.name)}</span>`, `Used when ${who(item)} ${item.without.length > 1 ? "are" : "is"} out`)).join("");
    return `<div class="depth-scope-bar"><div class="depth-scope" role="tablist" aria-label="Minutes for">${tab("healthy", "Healthy", "Your usual rotation with everyone available")}${game
      ? (waiting
        ? tab("next", `Next series ${waiting.slice(0, 2).map(teamLogo).join("")}`, `Your next series' first game: you play ${waiting.join(" or ")}`)
        : tab("next", `${when} <small>${game.home ? "vs" : "at"}</small>${logo}<small>${esc(game.opponent)}</small>`, `${when === "Tonight" ? "Tonight's" : "The next"} game: who plays and for how long before tip-off`)) : ""}${plans}</div><button type="button" class="depth-scope-add" data-depth-plan-new title="A plan for when players are out" aria-label="New plan for when players are out"${lock}>+</button>${scopeTools(lock)}${desk}</div>`;
  }
  function scopeTools(lock) {
    if (scope() === "next") {
      const info = nextPlan() || {};
      const auto = info.picked ? "" : " selected";
      const options = [`<option value=""${auto}>Best fit · ${esc(info.picked ? "automatic" : info.plan?.name || "Healthy")}</option>`,
        `<option value="healthy"${info.picked === "healthy" ? " selected" : ""}>Healthy</option>`,
        ...(info.choices || []).map((item) => `<option value="${escapeAttr(item.id)}"${info.picked === item.id ? " selected" : ""}>${esc(item.name)}</option>`)];
      const picker = (info.choices || []).length ? `<label class="depth-plan-pick" title="The plan this game starts from">Plan <select data-depth-plan-pick${lock}>${options.join("")}</select></label>` : "";
      const away = rosterNow().some((row) => nextOut(row) && savedMinutes(row) > 0);
      return picker + (away ? `<button type="button" class="depth-scope-tool" data-depth-plan-keep title="Keep this game's minutes as a plan for whenever the same players are out"${lock}>Save as plan</button>` : "");
    }
    const left = scopedPlan()?.left ? `<span class="depth-plan-left" role="note">${esc(scopedPlan().left)}</span>` : "";
    if (scopedPlan()) return `${left}<button type="button" class="depth-scope-tool" data-depth-plan-rename${lock}>Rename</button><button type="button" class="depth-scope-tool" data-depth-plan-delete${lock}>Delete plan</button>`;
    return "";
  }
  // Starting next game (or in a plan): the five the game will start, and whom each stand-in replaces in your usual five.
  function nextStandIns(rows, shown = nextPlan()?.five) {
    const usual = (state.data.dashboard?.starting_five || []).map((item) => String(item.in_for || item.player_id));
    const five = (shown || []).map(String);
    const ids = new Set(rows.map((row) => String(row.id)));
    const missing = usual.filter((id) => !five.includes(id) && ids.has(id));
    const pairs = {};
    five.forEach((id, index) => {
      if (usual.includes(id)) return;
      const own = usual[index] && missing.includes(usual[index]) && !Object.values(pairs).includes(usual[index]) ? usual[index] : missing.find((other) => !Object.values(pairs).includes(other));
      if (own) pairs[id] = own;
    });
    return pairs;
  }
  // A minutes change answers with the chart's own fields (save.rotation_slice): merged into the rows by id.
  function mergeSlice(slice) {
    const dash = state.data.dashboard;
    if (!dash || !slice) return;
    for (const row of rosterRows(dash)) if (slice.rows?.[row.id]) Object.assign(row, slice.rows[row.id]);
    for (const key of ["starting_five", "minutes_rule", "minutes_set_by_you", "next_game_plan", "rotation_plan_list"]) if (key in slice) dash[key] = slice[key];
    if (state.data.statusDashboard && state.data.statusDashboard !== dash && state.data.statusDashboard.team?.id === dash.team?.id) {
      for (const row of rosterRows(state.data.statusDashboard)) if (slice.rows?.[row.id]) Object.assign(row, slice.rows[row.id]);
    }
  }
  // During a sim (app-sim's live event): on a day the next game or a player's availability changed, the server sends
  // each row's next-game fields and the next game and plans; the chart then moves on to the new next game in place
  // (refresh draws only what changed). Other days carry none of these and nothing is touched.
  const NEXT_KEYS = ["next_minutes", "next_parts", "next_out", "next_base", "next_cap"];
  function live(event) {
    const dash = state.data.dashboard;
    if (!dash || foreign || !event || !("next_game_plan" in event)) return false;
    const rows = {};
    for (const update of event.rotation || []) {
      rows[update.id] = Object.fromEntries(NEXT_KEYS.map((key) => [key, update[key] === undefined ? null : update[key]]));
    }
    mergeSlice({rows, next_game_plan: event.next_game_plan, rotation_plan_list: event.rotation_plan_list || []});
    return true;
  }
  // Minute saves go one at a time in the order they were made: a late answer never overwrites a newer change.
  let queue = Promise.resolve();
  let inFlight = 0;
  function inOrder(work) {
    inFlight += 1;
    const run = queue.then(work, work);
    queue = run.then(() => { inFlight -= 1; }, () => { inFlight -= 1; });
    return run;
  }
  function setSaving(on) {
    document.querySelectorAll(".season-depth-panel .depth").forEach((chart) => chart.toggleAttribute("data-saving", on));
    document.querySelectorAll(".season-depth-panel [data-depth-minutes='save']").forEach((button) => {
      button.disabled = on;
      button.textContent = on ? "Saving…" : setLabel();
    });
  }
  async function planAction(payload) {
    const result = await action("rotation_plan", {...savePayload(), team: userTeam(), light: true, ...payload});
    if (result.status === "blocked") {
      // The game being edited tipped off meanwhile: nothing was saved, and the chart moves on to the new next game.
      const error = new Error(result.reason || "Nothing was changed.");
      if (result.stale_game) { mergeSlice(result.rotation); state.sharePins = null; error.staleGame = true; }
      throw error;
    }
    mergeSlice(result.rotation);
    return result;
  }
  // The game the Next game tab shows: its changes are saved for that game only, never for whichever game is next by then.
  const nextGameId = () => nextPlan()?.game?.id ?? null;
  const savedRule = () => foreign ? null : state.data.dashboard?.minutes_rule || null;
  const DEFAULT_YOUTH = 50;
  // His team plays today and has not played yet (next_games lists only unplayed games).
  const gameToday = () => !foreign && (state.data.dashboard?.next_games?.[0]?.date || "") === today();
  // The coach rests him for tonight's game. The coach decides on the morning of a game day; once that game is played the
  // note is over even though the save keeps it until his next game day (save.rotation_out_reason), so it is shown
  // only while today's game is still to come.
  const coachRests = (row) => row.out_reason === "rest" && gameToday() && !isPlayerInjured(row.health) && !playerIsResting(row) && !playerShutDown(row);
  // Out tonight: injured, rested (by you or the coach), or shut down by the coach. He keeps his minutes in the plan
  // (rotationPlanMinutes).
  const out = (row) => isPlayerInjured(row.health) || playerIsResting(row) || playerShutDown(row) || coachRests(row);
  const minutes = (row) => rotationOffPlan(row) ? 0 : Number(state.rotationDraft?.[row.id] ?? rotationPlanMinutes(row));
  // What is saved: the chart's order follows this, so nobody moves until the change is set.
  const savedMinutes = (row) => rotationOffPlan(row) ? 0 : Math.round(rotationPlanMinutes(row));
  // The chart is ordered by what is saved, or by the previewed rule so its five and bench can be seen.
  const orderMinutes = (row) => plan()?.minutes ? (rotationOffPlan(row) ? 0 : Number(plan().minutes[row.id] || 0)) : savedMinutes(row);
  const groupOf = (row) => {
    const first = String(row.position || "").toUpperCase().split(/[^A-Z]+/).filter(Boolean)[0] || "F";
    return Math.max(0, GROUPS.findIndex(([, list]) => list.includes(first)));
  };

  // Ratings are the overall with offense and defense beside it; roles are a line of their own (user, 2026-12-08).
  // The overall keeps the rating colours in bold; offense and defense take the same colours in regular weight.
  function ratingsLine(row) {
    const part = (label, key) => {
      const value = Number(rating(row, key));
      // The same colour scale as the overall's number (its --rating-ink), in regular weight: the overall is the strong one.
      return `<span class="depth-rate"><small>${label}</small>${Number.isFinite(value) && value > 0 ? `<b style="${playerRatingBarStyle(value)}">${value.toFixed(0)}</b>` : `<b>—</b>`}</span>`;
    };
    return `<span class="depth-rate is-overall"><small>OVR</small>${seasonMinuteOverall(row) || "<b>—</b>"}</span>${part("OFF", "offense")}${part("DEF", "defense")}`;
  }
  const rolesLine = (row) => seasonMinuteRoleLine(row) || `<small>—</small>`;
  // Minutes are set here with the same sliders as the full table (user, 2026-12-07: the depth chart is to replace it):
  // app-dashboard-blocks.js wires every [data-minute-player] on the page and keeps their values in step.
  // UI notes Dec 7 (9th batch): with each slider, his fatigue meter and the blue zZ that rests him (as in the full table).
  // A player who is out keeps his slider: the minutes he gets when he is back (UI notes Dec 11). Where the fatigue meter
  // sits, a word says when those minutes apply ("22 on return"), so his slider lines up with everyone's; a player the
  // coach shut down is brought back from his zZ menu. An injured player has no zZ: a hidden one holds its place.
  function minutesLine(row, editable) {
    if (rotationOffPlan(row)) return `<b class="depth-out">Out</b>`;
    if (shareMode()) {
      if (planMode() && awayInPlan(row)) return `<b class="depth-out">Out in this plan</b>`;
      return `${shareSlider(row, editable)}${seasonFatigueCell(row)}${playerRestButtonMarkup(row, editable)}`;
    }
    const away = scope() === "healthy" && nextPlan() && !plan() ? null : absence(row);
    if (away?.when) {
      const word = `<b class="depth-out" style="color:${AWAY_INK[away.kind]}" title="${escapeAttr(away.title)}">${esc(away.when)}</b>`;
      const zz = isPlayerInjured(row.health)
        ? `<button type="button" class="season-minute-rest depth-rest-slot" tabindex="-1" aria-hidden="true" disabled>zZ</button>`
        : playerRestButtonMarkup(row, editable);
      return `${minutesSlider(row, editable)}${word}${zz}`;
    }
    return `${minutesSlider(row, editable)}${seasonFatigueCell(row)}${playerRestButtonMarkup(row, editable)}`;
  }
  // Pass 1, Dec 13 (minutes and absences): three facts told apart. What you saved is the slider (his minutes when he
  // plays); who decides them is the slider's mark (yours carry the ×; the Auto minutes rule is ticked above); what
  // applies tonight is one line under him. One colour for one meaning across the chart: red, injured and out; blue,
  // resting (your call or the coach's, a shutdown included); amber, playing but held back (back from injury); grey,
  // injured today but back for the next game.
  const AWAY_INK = {injury: "var(--gm-bad)", rest: "var(--gm-accent)", limited: "var(--gm-warn)", back: "var(--gm-ink-2)"};
  const AWAY_LABEL = {injury: "Injury", rest: "Rest", limited: "Return", back: "Injury"};
  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  // "tonight" only when his team plays today; otherwise the next game (another team's chart: its next game is unknown).
  // Pass 4: with no game left on his team's schedule (the summer) his next game is next season's first.
  // Pass 4 review: the schedule list holds regular-season games only, so it is also empty in the play-in and playoffs;
  // "next season" needs a summer phase as well (as save.injury_timeline's SUMMER_PHASES).
  const SUMMER_PHASES = new Set(["re_signing", "draft", "free_agency", "offseason", "training_camp"]);
  const noGamesAhead = () => !foreign && SUMMER_PHASES.has(String(state.home?.save?.phase || ""))
    && Array.isArray(state.data.dashboard?.next_games) && !state.data.dashboard.next_games.length;
  const night = () => gameToday() ? "tonight" : "next game";
  const firstGame = () => noGamesAhead() ? "in next season's first game" : night();
  // When an injured player is back, for when no games can be counted (the summer): "back around Feb 2".
  const backWords = (row) => typeof injuryReturnWords === "function" ? injuryReturnWords(row) : "";
  // Whose minutes the slider holds.
  const whose = (row) => savedRule() ? "the Auto minutes rule's" : row.rotation_user_set ? "your" : "the coach's";
  function absence(row) {
    if (rotationOffPlan(row)) return null;
    const health = row.health || {};
    const saved = savedMinutes(row);
    const planned = `${saved} minutes, ${whose(row)} plan`;
    const starts = startsWhenBack(row) ? " He starts again when he is back." : "";
    if (isPlayerInjured(health)) {
      const games = injuryGamesRemaining(row);
      const raw = String(health.diagnosis || health.body_part || "injured");
      const what = raw.charAt(0).toUpperCase() + raw.slice(1);
      if (games === 0) {
        return {kind: "back", when: "next game", line: `Back next game · ${what}`,
          title: `${what}: back for the next game with ${planned}.${starts}`};
      }
      if (games === null && health.schedule === "unknown") {
        // Pass 4: no games to count (the summer): the recovery timeline, never "back next game".
        const back = backWords(row);
        return {kind: "injury", when: "on return", line: `Out · ${what}${back ? ` · ${back}` : ""}`,
          title: `Out (${raw.toLowerCase()})${back ? `, ${back}` : ""}. When he is back: ${planned}.${starts}`};
      }
      const span = games > 1 ? plural(games, "game") : games === 1 ? night() : "";
      return {kind: "injury", when: "on return", line: `Out${span ? ` ${span}` : ""} · ${what}`,
        title: `Out${games ? ` for about ${plural(games, "game")}` : ""} (${raw.toLowerCase()}). When he is back: ${planned}.${starts}`};
    }
    if (playerIsResting(row)) {
      const left = Number(health.user_rest?.games_left || 0);
      const span = left > 1 ? plural(left, "game") : night();
      return {kind: "rest", when: "after rest", line: `Resting ${span} · your call`,
        title: `You are resting him for the ${left > 1 ? `next ${plural(left, "game")}` : night()}. Then: ${planned}.${starts}`};
    }
    if (playerShutDown(row)) {
      return {kind: "rest", when: "if recalled", line: "Shut down for the season · coach's call",
        title: `The coach has shut him down for the season; bring him back from his zZ menu. Back: ${planned}.`};
    }
    if (coachRests(row)) {
      return {kind: "rest", when: "after rest", line: "Rested tonight · coach's call",
        title: `The coach rests him tonight. After that: ${planned}.${starts}`};
    }
    // Back from injury and playing: the coach eases his minutes back in, and rust lowers his play for a few games.
    const share = Number(health.minutes_limit_pct || 0);
    const rust = Number(health.rust_penalty || 0) >= 0.1
      ? ` Rust: ${Number(health.rust_penalty).toFixed(1)} rating points lower for ${plural(Number(health.rust_games || 1), "game")}.` : "";
    if (share > 0 && share < 100) {
      const tonight = Math.round(Number(row.rotation_target_minutes ?? saved) * share / 100);
      const left = Number(health.minutes_limit_games || 1);
      return {kind: "limited", when: null, line: `Easing back · about ${tonight} min ${firstGame()}`,
        title: `Back from injury: the coach plays him about ${share}% of his minutes for ${plural(left, "more game")}, then ${planned}.${rust}`};
    }
    if (rust) {
      return {kind: "limited", when: null, line: `Back from injury · rusty for ${plural(Number(health.rust_games || 1), "game")}`,
        title: `He plays his minutes (${planned}).${rust}`};
    }
    return null;
  }
  // The five that starts tonight names whom each stand-in replaces (save.starting_five_rows "in_for"). Not while an
  // Auto minutes rule is previewed: its five is not the saved one.
  const tonightFive = () => foreign || plan() ? [] : state.data.dashboard?.starting_five || [];
  const startsWhenBack = (row) => tonightFive().some((item) => String(item.in_for) === String(row.id));
  const standsInFor = (row) => {
    const missing = tonightFive().find((item) => String(item.player_id) === String(row.id))?.in_for;
    return missing ? rosterNow().find((other) => String(other.id) === String(missing)) || null : null;
  };
  // Keep the saved point on the track. The signed change always compares with the
  // saved plan, even after several edits. No row moves until Set minutes.
  function markMinutes(input, value) {
    const control = input.closest(".depth-minutes");
    if (!control) return;
    markRole(input, value);
    const saved = Number(input.dataset.minuteSaved), delta = value - saved;
    const change = delta ? (delta > 0 ? "+" : "−") + Math.abs(delta) : "";
    if ((control.dataset.change || "") === change) return;
    if (delta) {
      if (control.title) {
        control.dataset.tonight = control.title;
        control.removeAttribute("title");
      }
      control.dataset.change = change;
      control.style.setProperty("--minute-left", Math.min(saved, value) * 100 / 48 + "%");
      control.style.setProperty("--minute-width", Math.abs(delta) * 100 / 48 + "%");
      input.setAttribute("aria-valuetext", `${value} minutes, ${Math.abs(delta)} ${delta > 0 ? "more" : "fewer"} than saved`);
    } else {
      delete control.dataset.change;
      if (control.dataset.tonight) {
        control.title = control.dataset.tonight;
        delete control.dataset.tonight;
      }
      input.removeAttribute("aria-valuetext");
    }
  }

  // A short substitution graphic for this drag. Keep the portraits mounted as the
  // numbers change. The only geometry read is when the slider first moves.
  let exchange = null, fade = 0;
  function endExchange(now = false) {
    clearTimeout(fade);
    if (!exchange) return;
    if (!now) { fade = setTimeout(() => endExchange(true), 950); return; }
    exchange.node.remove();
    exchange = null;
  }
  function exchangeSides(rows, start, draft) {
    const sides = [[], []];
    let total = 0;
    for (const row of rows) {
      if (!row.id || row.__summaryEmpty || rotationOffPlan(row)) continue;
      const before = Number(start.draft[row.id] || 0), after = Number(draft[row.id] || 0);
      const delta = after - before;
      if (!delta) continue;
      total += delta;
      sides[delta > 0 ? 1 : 0].push({row, before, after, delta});
    }
    // A roster change can leave the saved plan short of 240 or over it.
    if (total) sides[total > 0 ? 0 : 1].push({label: total > 0 ? "Unassigned" : "Over 240", delta: -total});
    return sides.map(side => {
      side.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
      if (side.length <= 2) return side;
      return [side[0], {label: `${side.length - 1} others`, delta: side.slice(1).reduce((sum, item) => sum + item.delta, 0)}];
    });
  }
  function showExchange(input, start, rows) {
    clearTimeout(fade);
    const sides = exchangeSides(rows, start, state.rotationDraft);
    if (!sides[0].length || !sides[1].length) { endExchange(true); return; }
    if (exchange?.input !== input) {
      endExchange(true);
      const box = input.getBoundingClientRect();
      const node = document.createElement("div");
      node.className = "depth-exchange";
      node.setAttribute("aria-hidden", "true");
      node.style.setProperty("--anchor", `${box.left + box.width / 2}px`);
      if (box.top > 135) node.style.bottom = `${window.innerHeight - box.top + 12}px`;
      else node.style.top = `${box.bottom + 12}px`;
      document.body.append(node);
      exchange = {input, node};
    }
    const key = JSON.stringify(sides.map(side => side.map(item => item.row?.id || item.label)));
    const {node} = exchange;
    if (exchange.key !== key) {
      exchange.key = key;
      const tile = ({row, label}) => `<div>${row ? playerHeadshotMarkup(row, "depth-sub-face") : ""}
        <span><strong>${esc(row?.name || label)}</strong><small></small><em data-text=""></em></span><b></b></div>`;
      const arrow = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M2 10h15m-6-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      node.innerHTML = sides.map(side => `<div>${side.map(tile).join("")}</div>`).join(arrow);
      exchange.values = [...node.querySelectorAll("b")];
      exchange.totals = [...node.querySelectorAll("small")];
      exchange.moods = [...node.querySelectorAll("em")];
    }
    sides.flat().forEach(({row, before, after, delta}, i) => {
      exchange.values[i].dataset.text = (delta > 0 ? "+" : "−") + Math.abs(delta);
      exchange.totals[i].dataset.text = row ? `${before} → ${after} min` : "minutes";
      // ROLE-FEEL: how he takes it, when he would say something (or an old complaint eases).
      const role = row ? roleOf(row.id) : null;
      const read = role ? roleTone(role, after) : null;
      const mood = exchange.moods[i], text = read ? rolePhrase(read.forecast) : "";
      if (mood.dataset.text !== text) mood.dataset.text = text;
      const tone = read?.tone || "";
      if ((mood.dataset.tone || "") !== tone) mood.dataset.tone = tone;
    });
    // A keyboard change also ends without a pointer event.
    if (!input.matches(":active")) endExchange();
  }

  // ROLE-FEEL: minutes are people decisions. Each of your players expects the minutes his level earns on an average
  // team, and his role mood moves a step toward what his minutes mean every game; under his line for long enough, he
  // says so (player_people.py). The morale report sends each player's numbers and the rules; roleForecast runs them
  // forward one monthly check at a time, the same steps as player_people.role_forecast (tests/role_feel.test.cjs).
  // Your own players only: other teams' moods stay private.
  const ROLE_WORDS = {restless: "Agent calls", unhappy: "Goes public", wants_out: "Asks out"};
  const ROLE_STAGES = ["content", "restless", "unhappy", "wants_out"];
  const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let roleCache = {source: null, rows: new Map()};
  function roleOf(playerId) {
    const book = foreign ? null : state.data.dashboardMorale;
    if (!book?.role_rules || typeof mine !== "function" || !mine()) return null;
    if (roleCache.source !== book) {
      roleCache = {source: book, rows: new Map((book.players || []).filter((item) => item.role).map((item) => [String(item.player?.id), item.role]))};
    }
    const outlook = roleCache.rows.get(String(playerId));
    return outlook ? {outlook, book} : null;
  }
  function roleChecks(today, end) {
    const out = [];
    if (String(today || "").length < 7 || !end) return out;
    let year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
    for (;;) {
      [year, month] = month === 12 ? [year + 1, 1] : [year, month + 1];
      const label = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
      if (`${label}-01` > end) return out;
      out.push(label);
    }
  }
  function roleForecast(outlook, minutes, book) {
    const rules = book.role_rules, expected = Number(outlook.expects), now = Number(outlook.now), line = Number(outlook.line);
    const gap = Number(minutes) - expected;
    const raw = rules.at_par + gap * (gap >= 0 ? rules.over : rules.short);
    const target = Math.round(Math.min(rules.ceiling, Math.max(rules.floor, raw)) * 100) / 100;
    const out = {target, kind: "fine", next: null, month: null};
    const index = Math.max(0, ROLE_STAGES.indexOf(outlook.stage || "content"));
    const top = Number(outlook.top), wait = Number(outlook.wait);
    let months = Number(outlook.months || 0);
    const dates = book.role_dates || [];
    for (const label of roleChecks(book.role_today, book.role_season_end)) {
      const first = `${label}-01`;
      let played = 0;
      for (const day of dates) if (day < first) played += 1;
      const mood = target + (now - target) * (1 - rules.step) ** played;
      const under = line - mood;
      if (index > 0 && -under >= rules.calm && [undefined, null, "role"].includes(outlook.about)) return {...out, kind: "calmer", month: label};
      if (under <= 0) { months = 0; continue; }
      months += 1;
      if (months >= wait && index < top && (index === 0 || under >= rules.deep)) {
        return outlook.speaks === false ? out : {...out, kind: "word", next: ROLE_STAGES[index + 1], month: label};
      }
    }
    return out;
  }
  const roleMonth = (label) => MONTH_SHORT[Number(String(label).slice(5, 7)) - 1] || "";
  function rolePhrase(forecast) {
    if (forecast.kind === "word") return `${ROLE_WORDS[forecast.next]} in ${roleMonth(forecast.month)}`;
    if (forecast.kind === "calmer") return `Settles in ${roleMonth(forecast.month)}`;
    return "";
  }
  // warn: he will say something at these minutes. calm: his complaint about minutes eases. upset: he has one already.
  function roleTone(role, minutes) {
    const forecast = roleForecast(role.outlook, minutes, role.book);
    const upset = (role.outlook.stage || "content") !== "content" && role.outlook.about === "role";
    const tone = forecast.kind === "word" ? "warn" : forecast.kind === "calmer" ? "calm" : upset ? "upset" : "";
    return {forecast, tone};
  }
  function roleTitle(role, minutes, forecast) {
    const phrase = rolePhrase(forecast);
    return `Expects about ${Math.round(Number(role.outlook.expects))} minutes, what his level earns on an average team${phrase ? `. At ${minutes}: ${phrase[0].toLowerCase()}${phrase.slice(1)}` : ""}`;
  }
  function markRole(input, value) {
    const control = input.closest(".depth-minutes");
    const role = control && roleOf(input.dataset.minutePlayer);
    if (!role) return;
    const {forecast, tone} = roleTone(role, value);
    if ((control.dataset.role || "") !== tone) { if (tone) control.dataset.role = tone; else delete control.dataset.role; }
    const title = roleTitle(role, value, forecast);
    if (input.title !== title) input.title = title;
  }

  function minutesSlider(row, editable) {
    const value = Math.max(0, Math.min(48, Math.round(minutes(row))));
    // While changes wait, only the draft says who is held: a released player is still "user set" in the save.
    const locked = Boolean(state.rotationLockedPlayerIds?.has?.(row.id) || (!state.depthMinutesPending && row.rotation_user_set));
    const release = `Take back your minutes for ${row.name || "player"}: the coach sets them`;
    // The slider is the plan; tonight the coach adds the minutes of anyone who is out (said on hover, not on the chart).
    const tonight = Math.round(Number(row.rotation_target_minutes ?? value));
    const hint = !out(row) && !state.depthMinutesPending && !plan() && tonight !== value
      ? ` title="${escapeAttr(tonight > value ? `Tonight: ${tonight} minutes, covering for players who are out` : `Tonight: ${tonight} minutes`)}"` : "";
    // ROLE-FEEL: a notch where his expected minutes sit, coloured by how he would take tonight's value.
    const role = roleOf(row.id);
    const read = role ? roleTone(role, value) : null;
    const expect = role ? `<u class="depth-expect" style="left:${(Math.min(48, Number(role.outlook.expects)) / 48 * 100).toFixed(2)}%" aria-hidden="true"></u>` : "";
    const tone = read?.tone ? ` data-role="${read.tone}"` : "";
    const roleHint = role ? ` title="${escapeAttr(roleTitle(role, value, read.forecast))}"` : "";
    return `<span class="season-minute-control depth-minutes"${hint}${tone}><label class="season-minute-slider${locked ? " user-locked" : ""}"><i><b class="season-minute-fill" style="width:${(value / 48 * 100).toFixed(2)}%"></b></i>${expect}<input type="range" min="0" max="48" step="1" value="${value}" data-minute-player="${escapeAttr(row.id)}"${editable ? ` data-minute-saved="${savedMinutes(row)}"` : ""} aria-label="Minutes for ${escapeAttr(row.name || "player")}"${roleHint} ${editable ? "" : "disabled"} /></label><output data-minute-output="${escapeAttr(row.id)}" data-v="${value}" aria-live="off"></output><button type="button" class="depth-release" data-minute-reset-player="${escapeAttr(row.id)}" aria-label="${escapeAttr(release)}" title="${escapeAttr(release)}"${locked ? "" : " hidden"}${editable ? "" : " disabled"}>×</button></span>`;
  }
  // The contract line is plain text. When something can be done about the deal (a team option to keep or decline, or an
  // extension), the text is one button with a small arrow that opens a little card of those choices (user,
  // 2026-12-08, night: "make the text clickable... smaller icon"), not a pill button on a second line.
  const mine = () => {   // false when the team can't be known (a page without the shell, a test)
    if (foreign || typeof userTeam !== "function" || typeof teamLabel !== "function") return false;
    try { return teamLabel(state.data.dashboard?.team || userTeam()) === userTeam(); } catch { return false; }
  };
  const pendingOption = (row) => mine() ? [...(state.data.setRoster?.option_decisions?.yours || []), ...(state.data.freeagency?.offseason_checklist?.option_decisions?.yours || [])].find((item) => String(item.player_id) === String(row.id)
    && item.status === "pending" && ["team_option", "rookie_option"].includes(item.kind)) || null : null;
  const canExtend = (row) => Boolean(row.extension_eligible && state.data.dashboard?.extension_window_open && mine());
  function contractLine(row, seasons, optionTag = null) {
    // From the contract season counted today (Pass 4: in June the chart's first season is the one just finished).
    const from = (typeof contractSeasonNow === "function" && contractSeasonNow()) || seasons[0];
    const paid = Object.entries(row.salary_by_year || {}).filter(([season, value]) => season >= from && Number(value) > 0).sort();
    if (!paid.length) return `<small>No contract</small>`;
    const options = paid.map(([season]) => contractOptionFor(row, season)).filter(Boolean);
    const span = contractSpan(row, from);
    // Option years in a row are one word ("TO 27-29", not "TO 27-28 TO 28-29"), so the line fits a starter's tile.
    const spans = [];
    for (const option of options) {
      const last = spans[spans.length - 1];
      if (last && last.kind === option.kind && paid.findIndex(([season]) => season === option.season) === paid.findIndex(([season]) => season === last.end.season) + 1) last.end = option;
      else spans.push({kind: option.kind, who: option.who, start: option, end: option});
    }
    const optionText = spans.map((span) => {
      const label = span.start === span.end ? shortSeasonLabel(span.start.season) : `${shortSeasonLabel(span.start.season).split("-")[0]}-${shortSeasonLabel(span.end.season).split("-")[1]}`;
      const meaning = options.filter((option) => option.kind === span.kind && option.season >= span.start.season && option.season <= span.end.season)
        .map((option) => contractOptionMeaning(option, row.salary_by_year?.[option.season])).join(" ");
      if (optionTag) return optionTag(span.who, label, meaning);
      return `<span class="contract-option-words is-${span.who}-option" title="${escapeAttr(meaning)}">${span.who === "player" ? "PO" : "TO"} ${esc(label)}</span>`;
    }).join("");
    // Signed seasons split where an extension begins ("$43.7M × 1 $56.4M × 2"), as every contract line reads; each
    // season's salary on hover.
    const signedText = span.deals.length ? span.deals.map((deal) => `<b title="${escapeAttr(span.title)}">${esc(money(deal.salary))}</b><small>× ${deal.years}</small>`).join("")
      : `<b title="${escapeAttr(span.title)}">${esc(money(paid[0][1]))}</b>`;
    const text = `${signedText}${optionText}`;
    const waiting = pendingOption(row), extend = canExtend(row);
    if (!waiting && !extend) return text;
    // Talks (Pass 4): a dot while talks are under way; a small word only when he won't talk now ("On hold",
    // "Talks over"). The extension look itself is unchanged.
    const talks = extend && mine() ? row.talks : null;
    const talkMark = talks?.state === "talks" ? `<i class="depth-talks-dot" aria-hidden="true"></i>`
      : talks?.state === "closed" ? `<small class="depth-talks-word">${esc(talks.word || "")}</small>` : "";
    const talkNote = talks?.title ? ` · ${talks.title}` : "";
    const title = (waiting ? `${row.name || "He"}: keep or decline his ${shortSeasonLabel(waiting.season || "")} option${extend ? ", or extend him" : ""}` : `Negotiate an extension with ${row.name || "this player"}`) + talkNote;
    return `<button type="button" class="depth-deal${waiting ? " is-waiting" : ""}${talks ? ` is-talks-${talks.state}` : ""}" data-depth-deal="${escapeAttr(row.id)}" aria-haspopup="dialog" title="${escapeAttr(title)}">${text}${talkMark}<svg class="depth-deal-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6.5 8 10.5l4-4"/></svg></button>`;
  }
  const closeDeal = () => document.querySelector(".depth-deal-pop")?.remove();
  function openDeal(button) {
    const row = rosterNow().find((item) => String(item.id) === String(button.dataset.depthDeal));
    if (!row) return;
    const waiting = pendingOption(row), extend = canExtend(row);
    if (!waiting && !extend) return;
    closeDeal();
    const id = escapeAttr(row.id);
    const view = state.data.setRoster?.option_decisions || state.data.freeagency?.offseason_checklist?.option_decisions || {};
    const season = shortSeasonLabel(waiting?.season || view.season || "");
    const kind = waiting ? (waiting.kind === "rookie_option" ? "Rookie option" : "Team option") : "";
    const terms = waiting ? optionTermsText({...waiting, season: waiting.season || view.season}) : "";
    const keep = waiting ? `Keep him: ${season} is guaranteed at ${money(waiting.salary_millions)}.` : "";
    const decline = terms.match(/Decline: [^.]*\./)?.[0] || "";
    const pop = document.createElement("div");
    pop.className = "depth-deal-pop";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", `${row.name || "Player"}'s contract`);
    pop.innerHTML = `<b class="depth-deal-name">${esc(row.name || "Player")}</b>
      ${waiting ? `<p class="depth-deal-what"><span>${esc(kind)} · ${esc(season)}</span><b>${esc(money(waiting.salary_millions))}</b>${waiting.deadline ? `<small>by ${esc(shortDate(waiting.deadline))}</small>` : ""}</p>
        <span class="depth-deal-buttons"><button type="button" class="ui-command" data-depth-option="keep" data-player-id="${id}" title="${escapeAttr(keep)}">Keep him</button>
        <button type="button" data-depth-option="decline" data-player-id="${id}" title="${escapeAttr(decline)}">Decline</button></span>` : ""}
      ${extend ? `<span class="depth-deal-buttons"><button type="button"${waiting ? "" : ' class="ui-command"'} data-depth-extend="${id}" title="Negotiate an extension with ${escapeAttr(row.name || "this player")}">Extend…</button></span>` : ""}`;
    document.body.append(pop);
    const at = button.getBoundingClientRect(), box = pop.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - box.width - 8, at.left))}px`;
    pop.style.top = `${at.bottom + box.height + 12 > window.innerHeight ? Math.max(8, at.top - box.height - 6) : at.bottom + 6}px`;
    requestAnimationFrame(() => pop.classList.add("is-open"));
    pop.querySelector("button")?.focus({preventScroll: true});
  }
  // ---- Roster moves.
  const room = () => state.data.cutdown || null;
  // The home screen is reloaded without it after a move (and in some phases never has it): ask when it is missing.
  let roomLoading = false;
  function loadRoom() {
    if (roomLoading || !cutdownOpen() || room() || state.hydrating || state.simulationRunning) return;
    roomLoading = true;
    const save = state.currentSave;
    action("roster_cutdown", savePayload())
      .then((result) => { if (result && state.currentSave === save) { state.data.cutdown = result; refresh(); } })
      .catch((error) => showToast(error.message || "Could not load the roster.", true))
      .finally(() => { roomLoading = false; });
  }
  const movable = () => !state.hydrating && !state.simulationRunning;
  function decisionLine(item) {
    const label = (typeof OFFSEASON_ITEM_LABELS === "object" && OFFSEASON_ITEM_LABELS[item.kind]) || "Decision";
    const season = ["team_option", "rookie_option"].includes(item.kind) && item.season ? ` · ${shortSeasonLabel(item.season)}` : "";
    const amount = typeof offseasonItemMoney === "function" ? offseasonItemMoney(item) : "";
    const status = item.status === "pending" || item.status === "free_agent" ? "" : (typeof offseasonItemStatus === "function" ? offseasonItemStatus(item) : "");
    const tip = [item.text, item.status === "pending" ? item.default : ""].filter(Boolean).join(" ");
    const buttons = movable() && typeof offseasonItemActions === "function" ? offseasonItemActions(item, true) : "";
    return `<span class="depth-decide" data-depth-decide="${escapeAttr(item.kind)}"${tip ? ` title="${escapeAttr(tip)}"` : ""}>`
      + `<span class="depth-move-fact"><small>${esc(label + season)}${globalThis.Manual?.hintForKind?.(item.kind) || ""}</small>${amount && amount !== "—" ? `<b>${amount}</b>` : ""}</span>`
      + (item.deadline && item.kind !== "own_free_agent" ? `<span class="depth-move-fact"><small>Due</small>${esc(shortDate(item.deadline))}</span>` : "")
      + (status ? `<span class="depth-move-fact"><small>Now</small>${esc(status)}</span>` : "")
      + `<span class="depth-decide-buttons">${buttons}</span></span>`;
  }
  function moveLine(row) {
    const decision = decisionFor(row.id);
    const decided = decision ? decisionLine(decision) : "";
    if (!cutdownOpen()) return decided;
    const found = (room()?.players || []).find((item) => String(item.player_id) === String(row.id));
    if (!found) return decided || `<small>${room() ? "—" : "…"}</small>`;
    const choices = cutdownChoicesFor(room());
    const choice = choices[String(found.player_id)] || "keep";
    // The Keep / Waive / Buy out control beside its label, then the two facts it turns on: what is guaranteed and
    // what a release costs (after the control where there is room, under it in a narrow tile).
    return decided + (movable() ? cutdownDecisionCell(found, choices) : "")
      + `<span class="depth-move-facts"><span class="depth-move-fact" title="This season's guarantee"><small>Guaranteed</small>${cutdownGuaranteeText(found)}</span>`
      + `<span class="depth-move-fact" title="What releasing him costs"><small>Release</small>${cutdownReleaseText(found, choice)}</span></span>`;
  }
  // The bar (count, rules, "Roster set") shows with the "Roster moves" box ticked, and by itself while the roster needs
  // you: over a limit, short of players, a move marked, or the opening roster still to be set (user, 2026-12-08).
  function needsAttention(found) {
    if (found.status === "short") return true;
    const summary = cutdownSelectionSummary(found, cutdownChoicesFor(found));
    const view = found.roster || {};
    return summary.required > 0 || summary.releasing > 0 || summary.moving > 0
      || (view.in_season_limits === false && found.phase === "preseason" && !view.submitted);
  }
  // The two-way group sits below the chart, off a short screen: when a place is open and someone could fill it, the bar
  // says so and its button opens the group (Pass 1, Dec 13).
  function twoWayJump() {
    const view = room()?.roster || {};
    const places = Math.max(0, Number(view.two_way_limit || 3) - Number(view.two_way_count ?? (view.two_ways || []).length));
    if (!places || !(room()?.two_way_candidates || []).length || !movable()) return "";
    return `<button type="button" class="ui-command cutdown-confirm" data-depth-two-jump title="Free agents who could take an open two-way place: outside the cap and your 15 spots">${places} two-way place${places === 1 ? "" : "s"} open</button>`;
  }
  const movesBar = () => cutdownOpen() && room() ? `<div class="cutdown-workspace depth-cuts"${needsAttention(room()) ? " data-attention" : ""}>${cutdownFootMarkup(room()).replace('<details class="cutdown-details is-foot">', `${twoWayJump()}<details class="cutdown-details is-foot">`)}</div>` : "";
  const one = (value) => Number.isFinite(Number(value)) ? Number(value).toFixed(1) : "—";
  const statsLine = (row) => Number(row.games) > 0
    ? `<b>${one(row.points_per_game)}</b><small>pts</small><b>${one(row.rebounds_per_game)}</b><small>reb</small><b>${one(row.assists_per_game)}</b><small>ast</small>`
    : `<small>No games yet</small>`;

  // Morale (user, 2026-12-07): a face from angry (red) to beaming (green), a word when something is wrong, and who he is
  // at odds with. The number is player_people.mood_score.
  const FACES = [
    [30, "angry", "Angry", "M7.5 17q4.500-4 9 0", "M6.500 7.500l4 2M17.500 7.500l-4 2"],
    [45, "down", "Unhappy", "M8 16.500q4-3 8 0", ""],
    [60, "flat", "So-so", "M8 15.500h8", ""],
    [75, "good", "Content", "M8 14.500q4 3 8 0", ""],
    [Infinity, "great", "Happy", "M7 13.500q5 7 10 0z", ""],
  ];
  function moraleFace(value) {
    const [, kind, word, mouth, brows] = FACES.find(([below]) => value < below);
    const label = `${word}: morale ${Math.round(value)} out of 100`;
    return `<span class="depth-face is-${kind}" role="img" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11"/><path d="M8.500 10v.5M15.500 10v.5${brows}${mouth}"/></svg></span>`;
  }
  function moraleLine(row) {
    const found = ((foreign ? foreign.morale : state.data.dashboardMorale)?.players || []).find((item) => String(item.player?.id) === String(row.id));
    const value = Number(found?.morale?.overall);
    const mood = row.mood && row.mood.stage && row.mood.stage !== "content" ? row.mood : null;
    const number = Number.isFinite(value) ? moraleFace(Math.round(value)) : "";
    const word = mood ? `<span class="depth-mood is-${escapeAttr(mood.stage)}" title="${escapeAttr([mood.word, mood.reason].filter(Boolean).join(": "))}">${esc(mood.word)}</span>` : "";
    const ties = (row.ties || []).map((tie) => `<span class="depth-tie is-${tie.kind === "good" ? "good" : "bad"}">${globalThis.playerTiesMarkup?.([tie]) || ""}${esc(String(tie.other || "").split(" ").slice(1).join(" ") || tie.other)}</span>`).join("");
    return `${number}${word}${ties}` || `<small>—</small>`;
  }

  // Where each player is headed (user, 2026-12-07): the trade builder's forecast, kept per save and day by player, and
  // asked for only for whoever is still missing (the two-way free agents arrive after the roster: UI notes Dec 11).
  let forecast = {key: "", players: {}, asking: null};
  // The two-way players, and the free agents listed for an open two-way place (their rows take the Outlook box too).
  const twoWayRows = () => [...(state.data.cutdown?.roster?.two_ways || []), ...(movesOpen() ? room()?.two_way_candidates || [] : [])]
    .map((row) => ({...row, id: row.player_id}));
  const forecastKey = () => `${state.currentSave || ""}|${today()}`;
  function loadForecast() {
    const key = forecastKey();
    if (forecast.key !== key) forecast = {key, players: {}, asking: null};
    const mine = forecast;
    // One request at a time: each waits for the last, then asks for whoever is still missing.
    mine.asking = (mine.asking || Promise.resolve()).then(() => {
      const missing = [...new Set([...rosterNow(), ...twoWayRows(), ...decisionRows()].map((row) => row.id))].filter((id) => !(id in mine.players));
      if (!missing.length) return mine.players;
      return action("team_outlook", {...savePayload(), player_ids: missing})
        .then((result) => { for (const id of missing) mine.players[id] = result.players?.[id] || []; return mine.players; })
        .catch(() => mine.players);
    });
    return mine.asking;
  }
  const rated = (value) => `<b style="color:${ratingInkColor(Math.max(0, Math.min(100, (value - 60) / 38 * 100)))}">${Number(value).toFixed(1)}</b>`;
  function outlookLine(row) {
    const path = forecast.key === forecastKey() ? forecast.players[row.id] : undefined;
    const ahead = path?.length ? tradeOutlookSummary(path) : null;
    if (!ahead) return `<small>${path ? "—" : "…"}</small>`;
    // The game's one reading of a forecast (tradeOutlookSummary), so these match his page's numbers.
    return [["Now", ahead.now, "now"], ["Peak", ahead.peak, "peak"], ["Floor", ahead.low, "low"], ["Ceiling", ahead.high, "high"]]
      .map(([label, value, field]) => [label, value, outlookFieldTitle(field, ahead)])
      .map(([label, value, title]) => `<span class="depth-forecast" title="${escapeAttr(title)}"><small>${label}</small>${rated(value)}</span>`).join("");
  }
  // Injury risk (UI notes Dec 11): his body map from the injury model the sim uses, as on his card: games a season he
  // is expected to lose to injury, a typical rotation player's, and the part most at risk. Asked for when ticked.
  let injuryRisk = {key: "", players: {}, asking: null};
  function loadInjuryRisk() {
    const key = forecastKey();
    if (injuryRisk.key !== key) injuryRisk = {key, players: {}, asking: null};
    const mine = injuryRisk;
    mine.asking = (mine.asking || Promise.resolve()).then(() => {
      const missing = [...new Set([...rosterNow(), ...twoWayRows(), ...decisionRows()].map((row) => row.id))].filter((id) => !(id in mine.players));
      if (!missing.length) return mine.players;
      return action("team_injury_risk", {...savePayload(), player_ids: missing})
        .then((result) => { for (const id of missing) mine.players[id] = result.players?.[id] || null; return mine.players; })
        .catch(() => mine.players);
    });
    return mine.asking;
  }
  function injuryRiskLine(row) {
    const risk = injuryRisk.key === forecastKey() ? injuryRisk.players[row.id] : undefined;
    if (!risk) return `<small>${risk === null ? "—" : "…"}</small>`;
    const games = Number(risk.games), typical = Number(risk.typical);
    // Warm when a quarter above a typical rotation player, green when a fifth below (the free-agent list's reading).
    // Typical is the same for everyone, so each row says how far he is from it rather than repeating it.
    // The colour is set on the figure itself, as Outlook's are: the clear-glass look resets class colours.
    const tone = typical > 0 && games > typical * 1.25 ? " is-warn" : typical > 0 && games < typical * 0.8 ? " is-good" : "";
    const ink = {" is-warn": "rgb(255, 170, 120)", " is-good": "rgb(191, 229, 140)"}[tone];
    const cell = (label, value, title, extra = "") => `<span class="depth-forecast${extra}" title="${escapeAttr(title)}"><small>${label}</small><b${extra.includes("depth-risk") && ink ? ` style="color:${ink}"` : ""}>${value}</b></span>`;
    const gap = Math.round(games - typical), part = Number(risk.part_relative);
    return cell("Games lost", games.toFixed(0), "Games a season he is expected to miss injured, at his usual minutes", ` depth-risk${tone}`)
      + (typical > 0 ? cell("Vs typical", gap > 0 ? `+${gap}` : gap < 0 ? `−${-gap}` : "even", `A typical rotation player loses ${typical.toFixed(0)} games a season`, ` depth-risk${tone}`) : "")
      + (risk.part ? cell("Most at risk", esc(risk.part), Number.isFinite(part) ? `${part.toFixed(1)}× a typical player's risk there` : "") : "")
      + (risk.current ? cell("Out now", esc(risk.current), "His current injury") : "");
  }
  // Your page and another team's (team-floor.js) write their own cells once an answer is in.
  const floor = () => globalThis.TeamFloor || null;
  const side = () => foreign ? "away" : "home";
  function fillInjuryRisk() {
    if (!current().includes("injury")) return;
    if (floor()) { const whose = side(); loadInjuryRisk().then(() => floor()?.fill("injury", whose)); return; }
    loadInjuryRisk().then(() => document.querySelectorAll('.depth .depth-line[data-depth-show="injury"]').forEach((line) => {
      line.innerHTML = injuryRiskLine({id: line.closest("[data-depth-id]")?.dataset.depthId});
    }));
  }
  function fillOutlook() {
    if (!current().includes("outlook")) return;
    if (floor()) { const whose = side(); loadForecast().then(() => floor()?.fill("outlook", whose)); return; }
    loadForecast().then(() => document.querySelectorAll('.depth .depth-line[data-depth-show="outlook"]').forEach((line) => {
      line.innerHTML = outlookLine({id: line.closest("[data-depth-id]")?.dataset.depthId});
    }));
  }

  // The preseason slide's seasons-ahead chart, for your team alone, as a pop-up (user, 2026-12-07).
  function openAhead() {
    state.modal = {kind: "teamOutlook", title: "Seasons ahead", subtitle: "", flyFrom: ".depth-ahead-open",
      body: `<div class="depth-seasons"><div class="ss-spread"></div></div><p class="depth-seasons-note">Shading: how far better or worse minutes, coaching and health could take each player. Point at a name to pick him out.</p>`};
    renderModal();
    standingsFlight(els.modalRoot?.querySelector(".modal-shell"), false, state.modal.flyFrom);
  }
  function drawAhead(root) {
    const el = root?.querySelector(".depth-seasons .ss-spread");
    if (!el) return;
    el.classList.add("is-waiting");
    loadForecast().then((found) => {
      if (!el.isConnected) return;
      const first = Number(String(state.home?.save?.season || "").slice(0, 4));
      const seasons = [0, 1, 2, 3].map((year) => `${first + year}-${String(first + year + 1).slice(2)}`);
      const rows = rosterNow().filter((row) => (found?.[row.id]?.length || 0) >= seasons.length);
      el.classList.remove("is-waiting");
      if (!rows.length) { el.textContent = "The forecast could not be worked out."; return; }
      const team = Object.fromEntries(rows.map((row) => [row.id, found[row.id].slice(0, seasons.length).map(({low, overall, high}) => ({low, overall, high}))]));
      const paths = Object.fromEntries(rows.map((row) => [row.id, team[row.id].map((year) => year.overall)]));
      const slide = {players: rows.map((row) => ({id: row.id, name: row.name, headshot_url: row.headshot_url, overall: paths[row.id][0]})),
        mine: [], span: Object.values(team).flatMap((years) => years.flatMap((year) => [year.low, year.high]))};
      const chart = RatingSpread.mount(el, slide, {color: (value) => ratingInkColor(Math.max(0, Math.min(100, (value - 60) / 38 * 100)))});
      chart.outlook({seasons, paths, team}, "team", {animate: false});
      chart.outlook(null, "ranges", {animate: true});
    });
  }

  // The four-season payroll chart and this season's figures, as a pop-up (user, 2026-12-08: it was a page).
  function openPayroll() {
    const dash = state.data.dashboard || {}, rows = rosterNow(), seasons = contractSeasons(rows).slice(0, 4);
    if (!rows.length) return;
    globalThis.KeepBoth?.reset();   // a newly opened window has nothing ticked (pass 11)
    state.modal = {kind: "teamPayroll", title: "Payroll", subtitle: "", flyFrom: ".depth-payroll-open",
      body: `<div class="depth-payroll">${summaryContractChart(rows, seasons, dash)}${payrollFiguresTable(dash, seasons)}${globalThis.PayrollRoom ? "<div data-payroll-room></div>" : ""}</div>`};
    renderModal();
    standingsFlight(els.modalRoot?.querySelector(".modal-shell"), false, state.modal.flyFrom);
  }

  // The Payroll window's chart with ticked next deals in it (keep-both.js, pass 11): the same chart, each player's
  // salaries from his new deal's first season replaced, and the season totals moved by the difference.
  function payrollWith(deals) {
    const holder = els.modalRoot?.querySelector(".depth-payroll");
    const old = holder?.querySelector(":scope > .salary-horizon-chart");
    if (!old) return;
    const dash = state.data.dashboard || {}, rows = rosterNow().map((row) => ({...row})), seasons = contractSeasons(rows).slice(0, 4);
    const capByYear = Object.fromEntries(Object.entries(dash.cap_by_year || {}).map(([season, cap]) => [season, {...cap}]));
    (deals || []).forEach((deal) => {
      let row = rows.find((r) => String(r.id || r.player_id) === String(deal.player_id));
      if (!row) { row = {id: deal.player_id, name: deal.name, salary_by_year: {}}; rows.push(row); }
      const paid = {...(row.salary_by_year || {})}, options = {...(row.option_by_year || {})};
      const next = Object.fromEntries((deal.seasons || []).map((s) => [s.season, s]));
      seasons.filter((season) => season >= deal.start_season).forEach((season) => {
        const now = Number(next[season]?.salary_millions || 0), was = Number(paid[season] || 0);
        paid[season] = now;
        if (next[season]?.option) options[season] = next[season].option === "Player option" ? "player_option" : "team_option";
        else delete options[season];
        if (Number(capByYear[season]?.salary_total_millions) >= 0) capByYear[season].salary_total_millions = Number(capByYear[season].salary_total_millions) + now - was;
      });
      Object.assign(row, {salary_by_year: paid, option_by_year: options});
    });
    old.outerHTML = summaryContractChart(rows, seasons, {...dash, cap_by_year: capByYear});
    (deals || []).forEach((deal) => holder.querySelectorAll(`.salary-segment[data-player-id="${CSS.escape(String(deal.player_id))}"]`)
      .forEach((block) => block.classList.add("is-new")));
  }

  // Each line carries its name: with two or more ticked the cell reads as labelled rows (home-pass.css).
  // A two-way player is not in the rotation, so he has no Minutes line.
  function lines(row, seasons, editable, noMinutes = false, moves) {
    const line = (id, label, body) => `<span class="depth-line" data-depth-show="${id}" data-depth-label="${label}">${body}</span>`;
    return (noMinutes ? "" : line("minutes", "Minutes", minutesLine(row, editable)))
      + line("ratings", "Ratings", ratingsLine(row))
      + line("roles", "Roles", rolesLine(row))
      + (foreign || !globalThis.FitMap ? "" : line("fit", "Fit", `<span class="fx-slot" data-fx-slot="${escapeAttr(row.id)}">${fitLineHtml(row.id)}</span>`))
      + (foreign || noMinutes || offHealthy() || !globalThis.CoachDesk ? "" : line("coaching", "Coach", globalThis.CoachDesk.comparison(row)))
      + line("contracts", "Contract", contractLine(row, seasons))
      + line("stats", "Stats", statsLine(row))
      + line("morale", "Morale", moraleLine(row))
      + line("outlook", "Outlook", outlookLine(row))
      + line("injury", "Risk", injuryRiskLine(row))
      + movesLineFor(row, line, moves);
  }
  // Only the June decisions open the line (no cut-down): a player with nothing to decide gets no line.
  function movesLineFor(row, line, moves) {
    if (!movesOpen()) return "";
    const body = moves ?? moveLine(row);
    return body ? line("moves", cutdownOpen() ? "Roster" : "Decision", body) : "";
  }
  // Whole-year age and height as the player card shows them, for the line under a name ("SF · 27 · 6'8\"").
  function facts(row, withPosition = true) {
    const age = Number(row.age) > 0 ? String(Math.floor(Number(row.age))) : "";
    const pos = withPosition ? (typeof compactPos === "function" ? compactPos(row.position) : String(row.position || "")) : "";
    return [pos, age, typeof heightFromRow === "function" ? heightFromRow(row) : ""].filter(Boolean).join(" · ");
  }
  // On Next game a player who plays in it has no injury mark: he is back by then.
  // Next game and a plan say who plays: a player who plays there carries no injury mark (a plan is for when he is fit).
  const name = (row) => `<span class="depth-name">${esc(row.name || "Unknown")}${(nextMode() && !nextOut(row)) || (planMode() && !awayInPlan(row)) ? "" : playerInjuryStatusMarkup(row)}</span>`;
  // An injured player stays in his place in the chart with a cell like everyone else's: the red cross by his name, and
  // what is wrong and for how long as one more red line at the bottom (UI notes Dec 9: no separate Injured table).
  // Pass 1, Dec 13: the same line says why anyone misses tonight (resting, shut down) or is held back (back from
  // injury), each in its colour (AWAY_INK; the inline colour beats the stylesheet's red for this line).
  function injuryLine(row) {
    if (shareMode()) return nextNote(row);
    // Healthy is the rotation with everyone available: an injury is the red cross by his name, nothing more.
    if (tabsOn() && scope() === "healthy" && nextPlan()) return "";
    const away = absence(row);
    if (!away) return "";
    return `<span class="depth-line depth-injury depth-away is-${away.kind}" data-depth-label="${AWAY_LABEL[away.kind]}" style="color:${AWAY_INK[away.kind]} !important" title="${escapeAttr(away.title)}">${esc(away.line)}</span>`;
  }

  // FIT (user, 2026-12-13; PASS 5, 2026-12-15): Fit is one of the chart's checkboxes. Ticked, each player gets a Fit
  // line: his links with teammates as the four-colour icons (fit-map.js, from the game's own rules for the five as
  // shown). Tapping a player's icons picks him: each teammate then shows the icons between the two (detail on hover,
  // focus or tap), what happened in played games, and Auto / Together / Stagger for the coach's rotation (pair-fit.js).
  // The bar holds the colour key, the picked player's role (a scouting read) and the Fit map (the constellation).
  // state.fitRead holds the read for the chart as shown {key, data, save}; state.pairFit the pick {id, name, data,
  // save, date}. Other teams' charts have no Fit line.
  const fitView = () => !foreign && Boolean(globalThis.FitMap) && current().includes("fit");
  const fitOn = () => fitView() && globalThis.PairFit && state.pairFit && state.pairFit.save === state.currentSave ? state.pairFit : null;
  const fitRead = () => !foreign && state.fitRead && state.fitRead.save === state.currentSave ? state.fitRead.data : null;
  const fitEditable = () => Boolean(fitOn()?.data?.editable) && !state.simulationRunning;
  // Under a picked player's teammate: the played-games line, the friend heart and the rotation control. An ordinary
  // pair (Auto, no friend) keeps the control out of sight until the row is pointed at (pair-fit.css).
  function fitExtras(id) {
    const fit = fitOn(), mate = fit?.data?.teammates?.find((m) => String(m.player_id) === String(id));
    if (!mate || String(fit.id) === String(id)) return "";
    const quiet = !(mate.friend || (mate.mode && mate.mode !== "auto"));
    const P = globalThis.PairFit;
    return `<span class="fx-extra${quiet ? " is-quiet" : ""}">${P.modeControl(mate, fit.id, fitEditable(), quiet ? [P.observedText(mate.observed), P.observedTitle(mate.observed)].filter(Boolean).join(". ") : "")}${quiet ? "" : P.observedLine(mate.observed)}${P.friendMark(mate.friend)}${P.holdNote(mate)}</span>`;
  }
  function fitLineHtml(id) {
    if (!fitView()) return "";
    return globalThis.FitMap.slot(fitRead(), id, fitOn()?.id) + fitExtras(id);
  }
  const fitClass = (row) => String(fitOn()?.id) === String(row.id) ? " is-fit-self" : "";
  function fitBarHtml() {
    const fit = fitOn(), roles = fit ? globalThis.FitMap.roleText(fitRead(), fit.id) : "";
    return `${globalThis.FitMap.key()}${fit ? `<span class="fx-bar-who"><b>${esc(fit.name)}</b>${roles ? `<small title="A scouting read of his ratings and habits">${esc(roles)}</small>` : ""}</span><button type="button" class="pf-clear" data-pf-clear>Clear</button>` : `<span class="fx-bar-who"><small>Tap a player's icons to see who he connects with.</small></span>`}<button type="button" class="depth-ahead-open fx-open" data-fx-open${fitRead() ? "" : " disabled"} title="All of this five's links at once, with bench previews">Fit map<i aria-hidden="true">↗</i></button>`;
  }
  const fitBar = () => globalThis.FitMap && !foreign ? `<div class="pf-bar fx-bar" data-pf-bar${fitView() ? "" : " hidden"}>${fitView() ? fitBarHtml() : ""}</div>` : "";
  // Update the chart in place (no redraw, so sliders and scroll stay put).
  function paintFit() {
    const panel = document.querySelector(".season-depth-panel .depth");
    if (!panel) return;
    const fit = fitOn(), focus = document.activeElement?.closest?.("[data-pf-mode], [data-fx-pick]");
    const keep = focus?.dataset.pfMode ? `[data-pf-owner="${CSS.escape(focus.dataset.pfOwner)}"][data-pf-partner="${CSS.escape(focus.dataset.pfPartner)}"][data-pf-mode="${focus.dataset.pfMode}"]`
      : focus?.dataset.fxPick ? `[data-fx-pick="${CSS.escape(focus.dataset.fxPick)}"]` : "";
    panel.toggleAttribute("data-fit", Boolean(fit));
    const bar = panel.querySelector("[data-pf-bar]");
    if (bar) { const shown = floor() ? Boolean(fit) : fitView(); bar.hidden = !shown; bar.innerHTML = shown ? fitBarHtml() : ""; }
    panel.querySelectorAll("[data-depth-id]").forEach((node) => {
      const id = node.dataset.depthId;
      node.classList.toggle("is-fit-self", Boolean(fit) && String(fit.id) === id);
      const slot = node.querySelector("[data-fx-slot]");
      if (slot) slot.innerHTML = fitLineHtml(id);
    });
    globalThis.FitMap?.hideTip();
    if (keep) panel.querySelector(keep)?.focus({preventScroll: true});
  }
  function clearFit() {
    if (!state.pairFit) return;
    state.pairFit = null;
    paintFit();
  }
  async function loadFit(id) {
    const fit = fitOn();
    if (!fit || state.simulationRunning) return;
    const save = fit.save;
    fit.date = today();
    try {
      const data = await globalThis.PairFit.load(id);
      if (data && state.pairFit === fit && fit.save === save) { fit.data = data; paintFit(); }
    } catch (error) {
      if (state.pairFit === fit) { state.pairFit = null; paintFit(); }
      showToast(error.message || "Could not load how players fit.", true);
    }
  }
  function selectFit(id, who) {
    if (foreign || state.simulationRunning) return;
    if (String(fitOn()?.id) === String(id)) { clearFit(); return; }
    if (!current().includes("fit")) choose("fit");
    state.pairFit = {id, name: who, data: null, save: state.currentSave, date: today()};
    paintFit();
    loadFit(id);
  }

  // The chart as shown: its five (in slot order), everyone else who can play on it (on Next game and on a plan, not
  // those who miss it), and each one's minutes from his slider. A changed slider is read too, before it is set.
  function chartShown(panel) {
    const ids = [], minutes = {};
    const five = [...panel.querySelectorAll(".depth .depth-starters [data-depth-id]")].map((node) => node.dataset.depthId);
    panel.querySelectorAll(".depth .depth-starters [data-depth-id], .depth tr[data-team-rotation], .depth .depth-groups > .depth-group:not(.depth-missing):not(.depth-two):not(.depth-decisions) [data-depth-id]").forEach((node) => {
      const id = node.dataset.depthId;
      if (ids.includes(id)) return;
      const input = node.querySelector("input[type=range]");
      if (!input && !five.includes(id)) return;   // two-way players and decision rows have no minutes here
      ids.push(id);
      minutes[id] = input ? Number(input.value) || 0 : 0;
    });
    return {five, ids, minutes};
  }
  let fitTimer = 0;
  function fitSoon() { clearTimeout(fitTimer); fitTimer = setTimeout(() => loadFitRead(), 400); }
  async function loadFitRead(asked = false) {
    if ((!fitView() && asked !== true) || state.simulationRunning || typeof document === "undefined") return;
    const panel = document.querySelector(".season-depth-panel");
    if (!panel) return;
    const shown = chartShown(panel);
    if (shown.five.length !== 5) return;
    const key = JSON.stringify([state.currentSave, today(), shown]);
    if (state.fitRead?.key === key) { paintFit(); return; }
    const save = state.currentSave;
    state.fitRead = {key, data: state.fitRead?.save === save ? state.fitRead.data : null, save, shown};
    paintFit();
    try {
      const data = await globalThis.FitMap.load(shown);
      if (data && state.fitRead?.key === key) { state.fitRead.data = data; paintFit(); }
    } catch (error) {
      if (state.fitRead?.key === key) state.fitRead.key = "";
      showToast(error.message || "Could not read how this five fits.", true);
    }
  }
  // The Fit map opens whether or not Fit is ticked: the five is read first when it has not been.
  async function openFitMap() {
    if (floor() && !foreign) await loadFitRead(true);
    const read = fitRead(), shown = state.fitRead?.shown;
    if (!read || !shown) return;
    const rows = Object.fromEntries(rosterNow().map((row) => [String(row.id), row]));
    // PASS 6.1: `request` is how a group (more or fewer than five on the map) is read; `team` and `layout` keep where
    // the GM puts each player for this team's map.
    globalThis.FitMap.open({read, rows, five: shown.five, ids: shown.ids, flyFrom: ".fx-open", team: read.team_id, layout: "home",
      request: {ids: shown.ids, minutes: shown.minutes, five: shown.five, base: shown.five},
      fetch: (five) => globalThis.FitMap.load({five, ids: shown.ids, minutes: shown.minutes, base: shown.five})});
    if (typeof standingsFlight === "function") standingsFlight(els.modalRoot?.querySelector(".modal-shell"), false, ".fx-open");
  }
  async function setPair(owner, partner, mode) {
    const fit = fitOn();
    if (!fit || !fit.data || state.simulationRunning || String(fit.id) !== String(owner)) return;
    const mate = fit.data.teammates.find((m) => String(m.player_id) === String(partner));
    if (!mate || mate.mode === mode) return;
    const before = mate.mode;
    mate.mode = mode;
    paintFit();
    try {
      const data = await globalThis.PairFit.setMode(owner, partner, mode);
      const note = state.data.dashboard?.coach_note;
      if (data?.status === "updated" && note?.ids?.includes(owner) && note.ids.includes(partner)) {
        note.mode = mode;
        globalThis.CoachDesk?.refresh();
      }
      if (state.pairFit === fit && data?.teammates) { fit.data = data; paintFit(); }
    } catch (error) {
      mate.mode = before;
      if (state.pairFit === fit) paintFit();
      showToast(error.message || "Could not save that choice.", true);
    }
  }

  // A slider can't sit inside a button, so the button is the face and the name; the line for the view sits under it.
  // A stand-in tonight says whom he replaces: your saved five is still the five, and that starter is back in it when
  // he returns (Pass 1, Dec 13).
  function standIn(row) {
    const shown = nextMode() ? nextPlan()?.five : planMode() ? scopedPlan()?.five : null;
    const missing = shown ? rosterNow().find((other) => String(other.id) === String(nextStandIns(rosterNow(), shown)[row.id])) || null
      : tabsOn() ? null : standsInFor(row);   // Healthy shows your usual five
    if (!missing) return "";
    const last = String(missing.name || "").split(" ").slice(1).join(" ") || missing.name || "";
    return `<small title="${escapeAttr(`Starting tonight for ${missing.name || "a starter"}, who is out; he starts again when he is back`)}"> · in for ${esc(last)}</small>`;
  }
  function starterTile(row, index, seasons, editable) {
    return `<li class="depth-starter-tile${fitClass(row)}" data-depth-id="${escapeAttr(row.id)}" data-depth-out="${out(row) ? 1 : 0}"><button type="button" class="depth-starter" data-dashboard-player-card="${escapeAttr(row.id)}">
      <span class="depth-slot">${SLOTS[index] || esc(row.position)}${standIn(row) || (facts(row, false) ? `<small> · ${esc(facts(row, false))}</small>` : "")}</span>
      <span class="depth-photo">${playerHeadshotMarkup(row, "depth-headshot")}</span>
      ${name(row)}</button><span class="depth-lines">${lines(row, seasons, editable)}</span>${injuryLine(row)}</li>`;
  }
  // A bench row: face, name and "SF · 27 · 6'8"" at the left, the view's line at the right, both centred on the row.
  // With two or more boxes ticked every box is a labelled row under the name, Ratings included.
  const benchRow = (row, seasons, editable) => `<li class="depth-row${fitClass(row)}" data-depth-id="${escapeAttr(row.id)}" data-depth-out="${out(row) ? 1 : 0}"><button type="button" class="depth-player" data-dashboard-player-card="${escapeAttr(row.id)}">
      ${playerHeadshotMarkup(row, "depth-headshot")}<span class="depth-who">${name(row)}${facts(row) ? `<small class="depth-sub">${esc(facts(row))}</small>` : ""}</span></button><span class="depth-lines">${lines(row, seasons, editable)}</span>${injuryLine(row)}</li>`;

  // The two-way players are rows like the bench's (user, 2026-12-08), in a closed drop-down under the bench (user,
  // 2026-12-09): face, name, his overall in the
  // rating colour, and his games and pay as small facts. Two-way players come from the roster screen's data (players-table.js
  // loads it in season). With "Roster moves" ticked each row gets Make standard / Release, and who could be signed into an
  // open place is listed too.
  const face = (row) => playerHeadshotMarkup(row, "depth-headshot") || playerHeadshotMarkup({is_prospect: true}, "depth-headshot");
  const overallOf = (value) => Number.isFinite(value) ? `<span class="depth-rate is-overall"><small>OVR</small>${overallTodayMarkup({healthy: value, drop: 0, out: false, today: value}, "season-minute-ovr")}</span>` : "";
  function twoWayGroup(list) {
    const moves = movesOpen();
    const limit = Number(room()?.roster?.two_way_limit || 3);
    const candidates = moves && list.length < limit ? room()?.two_way_candidates || [] : [];
    if (!list.length && !candidates.length) return "";
    const button = (attr, id, label, title, off = false) => `<button type="button" data-two-way-${attr}="${escapeAttr(id)}" title="${escapeAttr(title)}"${off ? " disabled" : ""}>${label}</button>`;
    const rowOf = (row, subtext, buttons, candidate) => {
      const who = `<span class="depth-who"><span class="depth-name">${esc(row.name || "Unknown")}</span>${subtext ? `<small class="depth-sub">${esc(subtext)}</small>` : ""}</span>`;
      const head = `<button type="button" class="depth-player" data-dashboard-player-card="${escapeAttr(row.player_id)}">${face(row)}${who}</button>`;
      const buttonsLine = `<span class="depth-tw-move">${movable() ? buttons : ""}</span>`;
      // A two-way player gets every box the others get, bar Minutes (he is not in the rotation): the boxes ticked above
      // show for him too (user, 2026-12-09). So does a free agent who could fill the place (UI notes Dec 11: the boxes
      // skipped him); he keeps his overall beside his name, as the only box shown with his rows is Roster moves.
      const body = `<span class="depth-lines">${lines({...row, id: row.player_id}, contractSeasons(rosterNow()), false, true, buttonsLine)}</span>`;
      if (!candidate) return `<li class="depth-row is-two-way" data-depth-id="${escapeAttr(row.player_id)}" data-depth-out="0">${head}${body}</li>`;
      return `<li class="depth-row is-two-way is-candidate" data-depth-id="${escapeAttr(row.player_id)}" data-depth-out="0">${head}${overallOf(Number(row.overall))}${body}</li>`;
    };
    const filled = list.map((row) => {
      const pay = (row.seasons || [])[0];
      const games = Number(row.active_limit) ? `${Number(row.active_games) || 0} of ${Number(row.active_limit)} NBA games` : "";
      const convert = row.convert || {};
      return rowOf(row, [games, pay ? money(pay.salary_millions) : ""].filter(Boolean).join(" · "),
        button("convert", row.player_id, "Make standard", convert.ok ? `Convert to a standard minimum contract (${money(convert.salary_millions)} this season): he can play every game and in the playoffs.` : (convert.reason || ""), !convert.ok)
        + button("release", row.player_id, "Release", "Two-way pay sits outside the cap: releasing him costs nothing and opens the place."), false);
    }).join("");
    const open = candidates.map((row) => rowOf(row, `Free agent · ${money(row.pay_millions)}`,
      button("sign", row.player_id, "Sign two-way", `Sign ${row.name || "him"} to a one-season two-way contract: outside the cap and your 15 spots, up to 50 NBA games`), true)).join("");
    // Folded away until its button is pressed, centred under the chart (UI notes Dec 9). It stays open or shut across redraws.
    // The open places are named on the closed bar, so a free place is not hidden inside the group (Pass 1, Dec 13).
    const places = Math.max(0, limit - list.length);
    const count = (list.length ? `<b>${list.length}</b>` : "") + (candidates.length && places ? `<small class="depth-two-open">${places} open</small>` : "");
    return `<details class="depth-two${list.length ? "" : " is-only-candidates"}"${state.depthTwoOpen ? " open" : ""}><summary><span class="depth-two-toggle">Two-way${count}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6.5 8 10.5l4-4"/></svg></span></summary><ol>${filled}${open}</ol></details>`;
  }

  // Your free agents and expiring two-way players (UI notes Dec 11): rows like the two-way players', open while a
  // decision waits, each with its decision in the Roster moves line.
  function decisionGroup() {
    const list = decisionRows();
    if (!list.length) return "";
    const seasons = contractSeasons(rosterNow());
    const rows = list.map((row) => {
      const item = decisionFor(row.id);
      const sub = item?.kind === "two_way_qualifying_offer" ? "Two-way · contract ended" : item?.kind === "qualifying_offer" ? "Restricted free agent" : "Free agent";
      const overall = Number(row.overall);
      const who = `<span class="depth-who"><span class="depth-name">${esc(row.name || "Unknown")}</span><small class="depth-sub">${esc([sub, facts(row, false), Number.isFinite(overall) && overall > 0 ? `OVR ${overall.toFixed(0)}` : ""].filter(Boolean).join(" · "))}</small></span>`;
      const head = `<button type="button" class="depth-player" data-dashboard-player-card="${escapeAttr(row.id)}">${face(row)}${who}</button>`;
      return `<li class="depth-row is-two-way is-decision" data-depth-id="${escapeAttr(row.id)}" data-depth-out="0">${head}<span class="depth-lines">${lines(row, seasons, false, true)}</span></li>`;
    }).join("");
    return `<details class="depth-two depth-decisions"${state.depthDecisionsOpen === false ? "" : " open"}><summary><span class="depth-two-toggle">Your free agents<b>${list.length}</b><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6.5 8 10.5l4-4"/></svg></span></summary><ol>${rows}</ol></details>`;
  }

  function ruleControls(editable) {
    // A game server started before the rule existed sends no "minutes_rule": show nothing it cannot do.
    if (foreign || state.data.dashboard?.minutes_rule === undefined) return "";
    const waiting = plan();
    const saved = savedRule();
    const on = waiting ? waiting.mode === "rule" : Boolean(saved) && !pending();
    const youth = Number(waiting?.youth ?? saved?.youth ?? state.depthYouth ?? DEFAULT_YOUTH);
    const canReset = editable && !waiting && (saved || state.data.dashboard?.minutes_set_by_you);
    return `<span class="depth-rule${on ? " is-on" : ""}">
        ${canReset ? `<button type="button" class="depth-reset" data-depth-reset title="Hand your minutes and starting five back to the coach.">Reset</button>` : ""}
        <label class="depth-rule-switch" title="Let a rule set the minutes and the starting five. Untick it to get your own back."><input type="checkbox" data-depth-rule-on${on ? " checked" : ""}${editable ? "" : " disabled"}> Auto minutes</label>
        <span class="depth-rule-scale" title="Left: the best players today. Right: the young players, by where they are headed."><small>Win now</small><input type="range" min="0" max="100" step="5" value="${youth}" data-depth-rule aria-label="Win now to youth"${on && editable ? "" : " disabled"}><small>Youth</small></span>
      </span>`;
  }

  // The Set button names what it changes: the usual rotation, or the next game only.
  function setLabel() {
    const clash = shareMode() ? (drawn || shareDraft()) : null;
    if (clash && clash.over > 1e-6) return `${Math.round(clash.over)} over 240`;
    if (clash && clash.short > 1e-6) return `${Math.round(clash.short)} left over`;
    if (planMode()) return "Set plan";
    if (!nextMode()) return tabsOn() && (nextPlan() || planList().length) ? "Set Healthy" : "Set minutes";
    return isTonight(nextPlan()?.game) ? "Set for tonight" : "Set for next game";
  }
  // Out for the next game: below the rotation, each with why, and no minutes.
  function outGroup(list) {
    const row = (item) => {
      const why = nextOutLine(item);
      return `<li class="depth-row" data-depth-id="${escapeAttr(item.id)}" data-depth-out="1"><button type="button" class="depth-player" data-dashboard-player-card="${escapeAttr(item.id)}">
      ${playerHeadshotMarkup(item, "depth-headshot")}<span class="depth-who">${name(item)}${facts(item) ? `<small class="depth-sub">${esc(facts(item))}</small>` : ""}</span></button><span class="depth-out-why is-${why.kind}">${esc(why.text)}</span></li>`;
    };
    return `<section class="depth-group depth-missing"><h3>Out</h3><ol>${list.map(row).join("")}</ol></section>`;
  }
  // What team-floor.js draws with: each piece is the one the chart below uses, so both always say the same thing.
  const roleNames = (row) => [row.primary_off_role, row.primary_def_role].map((role) => role ? ((typeof PLAYER_ROLE_CHIPS === "object" && PLAYER_ROLE_CHIPS[role]) || [String(role)])[0] : "");
  const moraleOf = (row) => { const value = Number((state.data.dashboardMorale?.players || []).find((item) => String(item.player?.id) === String(row.id))?.morale?.overall); return Number.isFinite(value) ? value : null; };
  // Why he misses the next game, is held back or is rusty: {kind, text, title}, or null.
  function noteOf(row) {
    if (shareMode()) {
      const found = nextNote(row).match(/^<span[^>]*>([\s\S]*)<\/span>$/);
      return found ? {kind: "limited", text: found[1], title: ""} : null;
    }
    if (tabsOn() && scope() === "healthy" && nextPlan()) return null;
    const away = absence(row);
    return away ? {kind: away.kind, text: esc(away.line), title: away.title} : null;
  }
  function moveParts(row) {
    const decision = decisionFor(row.id), decide = decision ? decisionLine(decision) : "";
    const found = cutdownOpen() ? (room()?.players || []).find((item) => String(item.player_id) === String(row.id)) : null;
    if (!found) return {decide, choice: cutdownOpen() && !room() ? `<small>…</small>` : "", guarantee: "", release: ""};
    const choices = cutdownChoicesFor(room()), choice = choices[String(found.player_id)] || "keep";
    const quote = choice === "buyout" ? found.buyout : found.waiver;
    return {decide, choice: movable() ? cutdownDecisionCell(found, choices) : "", kind: choice, guaranteeKind: found.guarantee?.kind || "unknown",
      guarantee: cutdownGuaranteeText(found), release: cutdownReleaseText(found, choice),
      cost: quote ? Number(choice === "buyout" ? quote.payout_millions : quote.remaining_cost_millions) || 0 : null};
  }
  const twoWayButton = (kind, id, label, title, off = false) => `<button type="button" data-two-way-${kind}="${escapeAttr(id)}" title="${escapeAttr(title)}"${off ? " disabled" : ""}>${label}</button>`;
  function twoWayMove(row, candidate = false) {
    const convert = row.convert || {};
    const buttons = !movable() ? "" : candidate
      ? twoWayButton("sign", row.player_id, "Sign two-way", `Sign ${row.name || "him"} to a one-season two-way contract: outside the cap and your 15 spots, up to 50 NBA games`)
      : twoWayButton("convert", row.player_id, "Make standard", convert.ok ? `Convert to a standard minimum contract (${money(convert.salary_millions)} this season): he can play every game and in the playoffs.` : (convert.reason || ""), !convert.ok)
        + twoWayButton("release", row.player_id, "Release", "Two-way pay sits outside the cap: releasing him costs nothing and opens the place.");
    return {decide: "", choice: buttons ? `<span class="depth-tw-move">${buttons}</span>` : "", guarantee: "", release: ""};
  }
  const floorKit = {
    rating: (row, key) => rating(row, key), money: (value) => money(value), ink: (value) => ratingInkColor(Math.max(0, Math.min(100, (value - 60) / 38 * 100))),
    overall: (row) => seasonMinuteOverall(row) || overallOf(Number(row.overall ?? NaN)), roles: roleNames,
    facts: (row) => ({pos: typeof compactPos === "function" ? compactPos(row.position) : String(row.position || ""),
      age: Number(row.age) > 0 ? String(Math.floor(Number(row.age))) : "", height: typeof heightFromRow === "function" ? heightFromRow(row) : ""}),
    name: (row) => name(row), face: (row) => face(row), photo: (row) => face(row).replace(' loading="lazy"', ""), standIn, out, groupOf, outWhy: (row) => nextOutLine(row), note: noteOf, fitClass,
    minutes: minutesLine, minuteValue: (row) => shareMode() ? shareValue(row) : minutes(row),
    fit: (row) => `<span class="fx-slot" data-fx-slot="${escapeAttr(row.id)}">${fitLineHtml(row.id)}</span>`,
    fitCount: (row) => fitRead() ? (globalThis.FitMap.slot(fitRead(), String(row.id)).match(/fx-dot/g) || []).length : null,
    coach: (row) => globalThis.CoachDesk?.comparison(row) || "",
    contract: (row, seasons) => contractLine(row, seasons, (who, label, meaning) => `<sup class="is-${who}" title="${escapeAttr(`${who === "player" ? "Player" : "Team"} option ${label}. ${meaning}`)}">+${who === "player" ? "PO" : "TO"}</sup>`),
    salary: (row) => { const from = (typeof contractSeasonNow === "function" && contractSeasonNow()) || ""; const paid = Object.entries(row.salary_by_year || {}).filter(([season, value]) => season >= from && Number(value) > 0).sort(); return paid.length ? Number(paid[0][1]) : null; },
    morale: moraleLine, moraleValue: moraleOf,
    outlook: (row) => { const path = forecast.key === forecastKey() ? forecast.players[row.id] : undefined; return path === undefined ? undefined : (path?.length ? tradeOutlookSummary(path) : null) || null; },
    outlookTitle: (field, ahead) => outlookFieldTitle(field, ahead),
    risk: (row) => injuryRisk.key === forecastKey() ? injuryRisk.players[row.id] : undefined,
    move: moveParts, twoWayMove,
    decisionWord: (row) => { const item = decisionFor(row.id); return item?.kind === "two_way_qualifying_offer" ? "Two-way · contract ended" : item?.kind === "qualifying_offer" ? "Restricted free agent" : "Free agent"; },
    coachButton, scopeBar: (editable) => scopeBar(editable, ""), setLabel, ruleControls,
    fitBar: () => globalThis.FitMap ? `<div class="pf-bar fx-bar" data-pf-bar${fitOn() ? "" : " hidden"}>${fitOn() ? fitBarHtml() : ""}</div>` : "", movesBar,
    refresh: () => refresh(),
  };
  // Another team's page (team-floor.js): the same pieces with none of your moves or fit, and its own sorting.
  const awayKit = {...floorKit, fitClass: () => "", move: () => ({}), decisionWord: () => "", coachButton: () => "", scopeBar: () => "", ruleControls: () => "",
    fitBar: () => "", movesBar: () => "", refresh: () => foreign?.redraw?.(), sortGet: () => foreign?.sortGet?.(), sortSet: (value) => foreign?.sortSet?.(value)};
  function markup(rows, editable = false) {
    if (!rows?.length) return `<div class="empty">No roster loaded.</div>`;
    const seasons = contractSeasons(rows);
    const preview = plan()?.five;
    const next = nextMode();
    const inPlan = planMode();
    drawn = shareMode() ? shareDraft() : null;
    const healthyTab = !next && tabsOn() && (Boolean(nextPlan()) || inPlan);
    const byId = (id) => rows.find((row) => String(row.id) === String(id));
    // Healthy shows your usual five (the stand-ins' places go back to the starters they replace); Next game and each
    // plan the five the game will start (server: rotation_plans.five_without, one choice for both).
    const usualFive = (state.data.dashboard?.starting_five || []).map((item) => byId(item.in_for || item.player_id)).filter(Boolean);
    const bySlot = preview
      ? Object.keys(preview).sort().map((slot) => byId(preview[slot])).filter(Boolean)
      : next ? (nextPlan()?.five || []).map(byId).filter(Boolean)
      : inPlan && (scopedPlan()?.five || []).length === 5 ? scopedPlan().five.map(byId).filter(Boolean)
      : healthyTab && usualFive.length === 5 ? usualFive
      : rows.filter((row) => row.is_starting_five).sort((a, b) => Number(a.starting_slot || 9) - Number(b.starting_slot || 9));
    // Nobody moves until the change is set: Next game is ordered by the coach's plan for it, a plan by its minutes.
    const order = next ? (row) => nextOut(row) ? -1 : Number(row.next_minutes || 0)
      : inPlan ? (row) => awayInPlan(row) ? -1 : Number(scopedPlan()?.minutes?.[row.id] || 0) : orderMinutes;
    const byMinutes = [...rows].sort((a, b) => order(b) - order(a) || Number(rating(b, "overall") || 0) - Number(rating(a, "overall") || 0));
    const starters = bySlot.length >= 5 ? bySlot.slice(0, 5) : byMinutes.filter((row) => !out(row)).slice(0, 5);
    // The injured keep their place at their position (UI notes Dec 9); with no minutes they sit at the foot of it. On
    // Next game whoever misses it sits below the rotation, with the reason and no minutes.
    const bench = byMinutes.filter((row) => !starters.includes(row) && !(next && nextOut(row)) && !(inPlan && awayInPlan(row)));
    const missing = next ? byMinutes.filter((row) => nextOut(row)) : inPlan ? byMinutes.filter((row) => awayInPlan(row) && !starters.includes(row)) : [];
    const twoWays = foreign ? [] : state.data.cutdown?.roster?.two_ways || [];
    // Decisions waiting (June's options and qualifying offers): Roster moves is ticked once a phase, so they are in view.
    const decideKey = `${state.currentSave || ""}|${state.home?.save?.phase || ""}`;
    if (!foreign && openDecisions().length && state.depthDecideShown !== decideKey) {
      state.depthDecideShown = decideKey;
      if (!current().includes("moves")) state.depthViews = [...ticked(), "moves"];
    }
    const shown = current();
    if (state.pairFit && !rows.some((row) => String(row.id) === String(state.pairFit.id))) state.pairFit = null;   // traded or released
    if (fitOn() && fitOn().data && fitOn().date !== today() && !state.simulationRunning && typeof setTimeout === "function") setTimeout(() => loadFit(fitOn()?.id), 0);
    if (shown.includes("outlook") && typeof setTimeout === "function") setTimeout(fillOutlook, 0);
    if (shown.includes("injury") && typeof setTimeout === "function") setTimeout(fillInjuryRisk, 0);
    if (!room() && typeof setTimeout === "function") setTimeout(loadRoom, 0);
    // The minute sliders are held while a rule is being previewed.
    const slidable = editable && !plan();
    if (floor() && foreign) {
      return floor().markup({foreign: true, title: foreign.title || "Roster", team: foreign.team || "", starters, bench, missing, seasons, editable: false, slidable: false, shown, offered: offered(),
        pending: false, moves: false, cutdown: false, fit: false, coaching: false, twoWays: [], decisions: [], candidates: [], flags: ""}, awayKit);
    }
    if (floor()) {
      const open = Math.max(0, Number(room()?.roster?.two_way_limit || 3) - twoWays.length);
      return floor().markup({starters, bench, missing, seasons, editable, slidable, shown, offered: offered(), pending: pending(), moves: movesOpen(), cutdown: Boolean(cutdownOpen()),
        fit: Boolean(globalThis.FitMap), coaching: Boolean(globalThis.CoachDesk) && !offHealthy(), team: typeof userTeam === "function" ? userTeam() : "",
        twoWays: twoWays.map((row) => ({...row, id: row.player_id})), decisions: decisionRows(),
        candidates: movesOpen() && open ? (room()?.two_way_candidates || []).map((row) => ({...row, id: row.player_id})) : [],
        flags: `${fitOn() ? " data-fit" : ""}${pending() ? " data-editing" : ""}${held ? " data-scrolling" : ""}`}, floorKit);
    }
    // Two-way sits under the three columns, in the middle one's width, so it is centred on the chart (UI notes Dec 9).
    const columns = GROUPS.map(([label], index) => {
      const list = bench.filter((row) => groupOf(row) === index);
      return `<section class="depth-group"><h3>${label}</h3><ol>${list.map((row) => benchRow(row, seasons, slidable)).join("") || `<li class="depth-none">—</li>`}</ol></section>`;
    }).join("") + (missing.length ? outGroup(missing) : "") + twoWayGroup(twoWays) + (foreign ? "" : decisionGroup());
    return `<div class="depth" data-depth-views="${shown.join(" ")}" data-depth-count="${shown.length}"${stacked(shown) ? " data-depth-stacked" : ""}${fitOn() ? " data-fit" : ""}${pending() ? " data-editing" : ""}${held ? " data-scrolling" : ""}>
      <header class="depth-head"><h2><span>${foreign ? esc(foreign.title || "Roster") : "Your team"}</span></h2>
        <div class="depth-views" role="group" aria-label="Show with each player">${offered().map(([id, label]) => `<button type="button" data-depth-view-go="${id}" aria-pressed="${shown.includes(id)}">${label}</button>`).join("")}</div>
        ${foreign ? "" : `<button type="button" class="depth-ahead-open" data-depth-ahead title="Open a chart of your players over this season and the next three"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 13 6 8l3 2 5-7"/></svg>Seasons ahead<i aria-hidden="true">↗</i></button>`}
        ${mine() ? `<button type="button" class="depth-ahead-open" data-depth-scout title="Compare players around the league with someone on your roster"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="6.5" cy="6.5" r="4.5"/><path d="m10 10 4 4"/></svg>Scout upgrades<i aria-hidden="true">↗</i></button>` : ""}
        ${mine() ? `<button type="button" class="depth-ahead-open depth-payroll-open" data-depth-payroll title="Open your payroll for this season and the next three"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 14V8M8 14V3M13 14v-4"/></svg>Payroll<i aria-hidden="true">↗</i></button>` : ""}
        <span class="depth-pending"${pending() ? "" : " hidden"}><button type="button" data-depth-minutes="discard">Discard</button><button type="button" data-depth-minutes="save">${esc(setLabel())}</button></span>
        ${ruleControls(editable)}
      </header>
      ${fitBar()}
      ${scopeBar(editable)}
      <div class="depth-body">
      <ol class="depth-starters">${starters.map((row, index) => starterTile(row, index, seasons, slidable)).join("")}</ol>
      <div class="depth-groups">${columns}</div>
      </div>
      ${foreign ? "" : globalThis.TeamIdentity?.homeStrip?.() || ""}
      ${movesBar()}
    </div>`;
  }

  // ---- Today's small rotation (user, 2026-12-08: "a smaller version of just assigning minutes and seeing injuries",
  // with some stats). The same sliders as the chart, so a change here waits for "Set minutes" too; the injured sit at
  // the bottom with what is wrong and how long.
  function mini(rows, editable = false) {
    if (!rows?.length) return "";
    const slidable = editable && !plan();
    const order = [...rows].sort((a, b) => Number(isPlayerInjured(b.health) ? 0 : 1) - Number(isPlayerInjured(a.health) ? 0 : 1)
      || orderMinutes(b) - orderMinutes(a) || Number(rating(b, "overall") || 0) - Number(rating(a, "overall") || 0));
    const stat = (row, key) => Number(row.games) > 0 ? one(row[key]) : "—";
    const body = order.map((row) => {
      const hurt = isPlayerInjured(row.health);
      const games = hurt ? injuryGamesRemaining(row) : 0;
      const injury = hurt ? String(row.health?.diagnosis || row.health?.body_part || "Injured") : "";
      const back = hurt && games === null ? backWords(row) : "";
      const note = hurt ? `${injury.charAt(0).toUpperCase() + injury.slice(1)}: ${games ? `about ${games} game${games === 1 ? "" : "s"}` : back || "day to day"}` : "";
      // The same words and colours as the chart's absence line: red out injured, blue resting (yours or the coach's).
      const away = absence(row);
      const min = hurt && away?.kind === "back" ? `<b class="depth-out" style="color:${AWAY_INK.back} !important" title="${escapeAttr(away.title)}">Back</b>`
        : hurt ? `<b class="depth-out" title="${escapeAttr(away?.title || note)}">Out</b>`
        : playerIsResting(row) || coachRests(row) ? `<b class="depth-out is-rest" title="${escapeAttr(away?.title || "")}">Rest</b>`
        : playerShutDown(row) ? `<b class="depth-out is-rest" title="Shut down by the coach for the season">Shut down</b>` : minutesSlider(row, slidable);
      return `<div class="front-rot-row${hurt ? " is-out" : ""}${row.is_starting_five && !hurt ? " is-starter" : ""}" role="row" data-rot-id="${escapeAttr(row.id)}">
        <button type="button" class="front-rot-name" data-dashboard-player-card="${escapeAttr(row.id)}"${note ? ` title="${escapeAttr(note)}"` : ""}>${name(row)}</button>
        <span class="front-rot-pos">${esc(String(row.position || "").split(/[^A-Za-z]+/)[0] || "")}</span>
        <span class="front-rot-min">${min}</span>
        <span>${stat(row, "points_per_game")}</span><span>${stat(row, "rebounds_per_game")}</span><span>${stat(row, "assists_per_game")}</span></div>`;
    }).join("");
    return `<section class="front-block front-rot" data-depth-mini><h2><button type="button" data-home-jump="depth">Rotation</button>
        <span class="depth-pending front-rot-pending"${pending() ? "" : " hidden"}><button type="button" data-depth-minutes="discard">Discard</button><button type="button" data-depth-minutes="save">Set minutes</button></span></h2>
      <div class="front-rot-cols" role="row"><span>Player</span><span>Pos</span><span>Min</span><span>PTS</span><span>REB</span><span>AST</span></div>
      <div class="front-rot-rows">${body}</div></section>`;
  }
  // Redraw it in place (after minutes are set or discarded, and each sim day).
  function refreshMini() {
    if (typeof document === "undefined" || foreign) return;
    const section = document.querySelector(".season-front-panel [data-depth-mini]");
    const rows = rosterNow();
    if (!section || !rows.length) return;
    const editable = !state.simulationRunning && mine();
    const top = section.querySelector(".front-rot-rows")?.scrollTop || 0;
    section.outerHTML = mini(rows, editable);
    const next = document.querySelector(".season-front-panel [data-depth-mini]");
    if (!next) return;
    next.querySelector(".front-rot-rows").scrollTop = top;
    if (typeof wireRotationMinuteInputs === "function") wireRotationMinuteInputs(next);
  }

  const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // Inside each player's cell, the pieces that move when the lines change (UI notes Dec 10 night: the face and name used
  // to jump in the starting five): read where each sits in its cell, so it can slide to its new place too.
  const PIECES = ".depth-slot, .depth-photo, .depth-starter > .depth-name, .depth-player > .player-headshot-frame, .depth-who, .depth-line";
  const places = (panel) => {
    const map = new Map([...panel.querySelectorAll("[data-depth-id]")].map((node) => [node.dataset.depthId, {box: node.getBoundingClientRect(), out: node.dataset.depthOut}]));
    map.pieces = new Map();
    for (const cell of panel.querySelectorAll("[data-depth-id]")) {
      if (cell.tagName === "TR") continue;   // a table row slides whole; its cells keep to their columns
      const at = cell.getBoundingClientRect();
      for (const piece of cell.querySelectorAll(PIECES)) {
        const box = piece.getBoundingClientRect();
        if (box.width || box.height) map.pieces.set(piece, {left: box.left - at.left, top: box.top - at.top, width: box.width});
      }
    }
    return map;
  };
  // Slide each player from where he was to where he is now. The chart may be drawn scaled, so distances are divided back.
  function glide(panel, before) {
    if (still()) return;
    const chart = panel.querySelector(".depth") || panel;
    let moved = false;
    // Every place is read before any slide starts, so the chart is laid out once, not once a player.
    const nodes = [...panel.querySelectorAll("[data-depth-id]")].filter((node) => before.get(node.dataset.depthId)?.box && node.animate);
    const now = nodes.map((node) => ({node, box: node.getBoundingClientRect(), width: node.offsetWidth}));
    const ease = {duration: 700, easing: "cubic-bezier(.2, .8, .2, 1)"};
    // The pieces inside each cell: where each is now in its cell, all read before anything starts to move.
    const pieces = [];
    for (const {node, box} of now) {
      for (const piece of node.querySelectorAll(PIECES)) {
        const was = before.pieces?.get(piece);
        const at = piece.getBoundingClientRect();
        if (was && (at.width || at.height) && piece.animate) pieces.push({piece, was, left: at.left - box.left, top: at.top - box.top, width: at.width});
      }
    }
    for (const {node, box, width} of now) {
      const was = before.get(node.dataset.depthId);
      const scale = width ? box.width / width : 1;
      const dx = (was.box.left - box.left) / scale, dy = (was.box.top - box.top) / scale;
      // A cell that grows opens downward from its old height instead of snapping (a shrinking one has already faded
      // the lines that leave).
      const grow = (box.height - was.box.height) / scale;
      if (grow > 1) {
        moved = true;
        node.animate([{clipPath: `inset(0 0 ${grow.toFixed(1)}px 0 round 12px)`}, {clipPath: "inset(0 0 0 0 round 12px)"}], ease);
      }
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) continue;
      moved = true;
      node.animate([{transform: `translate(${dx}px, ${dy}px)`, zIndex: 3}, {transform: "none", zIndex: 3}], ease);
    }
    for (const {piece, was, left, top, width} of pieces) {
      const scale = piece.offsetWidth ? width / piece.offsetWidth : 1;
      const dx = (was.left - left) / (scale || 1), dy = (was.top - top) / (scale || 1);
      // A face that changes size (big in the starting five's one-line tiles, small beside the labelled rows) grows or
      // shrinks on the way instead of jumping.
      const grow = piece.matches(".depth-photo, .player-headshot-frame") && width ? was.width / width : 1;
      const sized = Math.abs(grow - 1) > .04;
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && !sized) continue;
      moved = true;
      piece.animate([{transform: `translate(${dx}px, ${dy}px)${sized ? ` scale(${grow.toFixed(3)})` : ""}`, transformOrigin: "0 0"}, {transform: "none", transformOrigin: "0 0"}], ease);
    }
    if (!moved) return;
    chart.classList.add("is-moving");
    setTimeout(() => chart.classList.remove("is-moving"), 750);
  }

  // Tick or untick one view: its line fades in or out and everyone slides to make room.
  function choose(view) {
    if (!offered().some(([id]) => id === view)) return;
    const shown = current();
    const adding = !shown.includes(view);
    const kept = ticked().filter((id) => id !== view);
    state.depthViews = adding ? [...kept, view] : kept;
    if (adding && view === "outlook") fillOutlook();
    if (adding && view === "injury") fillInjuryRisk();
    if (adding && view === "moves") loadRoom();
    if (view === "fit") { if (adding) setTimeout(() => loadFitRead(), 0); else clearFit(); paintFit(); }
    const apply = () => document.querySelectorAll(".depth").forEach((chart) => {
      const panel = chart.parentElement;
      const before = places(panel);
      const list = current();
      chart.dataset.depthViews = list.join(" ");
      chart.dataset.depthCount = String(list.length);
      chart.toggleAttribute("data-depth-stacked", stacked(list));
      glide(panel, before);
    });
    document.querySelectorAll("[data-depth-view-go]").forEach((button) => button.setAttribute("aria-pressed", String(current().includes(button.dataset.depthViewGo))));
    const leaving = adding || still() ? [] : [...document.querySelectorAll(`.depth .depth-line[data-depth-show="${view}"]`)].filter((line) => line.animate);
    if (!leaving.length) { apply(); return; }
    const fades = leaving.map((line) => line.animate([{opacity: 1}, {opacity: 0}], {duration: 140, fill: "forwards"}));
    setTimeout(() => { apply(); fades.forEach((fade) => fade.cancel()); }, 140);
  }

  // A link to your players asks for one line: tick it if it isn't.
  const show = (view) => { if (!current().includes(view)) choose(view); };

  // ---- Minute changes waiting to be set.
  const rosterNow = () => foreign ? foreign.rows : (typeof rosterRows === "function" ? rosterRows(state.data.dashboard || {}) : []);
  function pending() {
    if (plan()) return true;
    if (shareMode()) return shareWaiting();
    if (!state.depthMinutesPending) return false;
    return rosterNow().some((row) => (state.rotationDraft?.[row.id] !== undefined && Math.round(state.rotationDraft[row.id]) !== savedMinutes(row))
      || (row.rotation_user_set && !rotationOffPlan(row) && state.rotationLockedPlayerIds && !state.rotationLockedPlayerIds.has(row.id)));
  }
  const syncPending = () => {
    const waiting = pending();
    document.querySelectorAll(".depth-pending").forEach((node) => { node.hidden = !waiting; });
    // PASS2-1213: Auto minutes stays on while you move sliders (the players you move are pinned; the rule shares the
    // rest when you set them), so its tick and its Win now ↔ Youth scale stay as they are.
    // The day clock does not redraw or tick over a change that is being made.
    document.querySelectorAll(".depth").forEach((chart) => chart.toggleAttribute("data-editing", waiting));
  };
  function discard() {
    endExchange(true);
    clearTimeout(autoTimer);
    state.sharePins = null;
    state.depthPlan = null;
    state.depthMinutesPending = false;
    state.rotationDraft = {};
    state.rotationLockedPlayerIds.clear();
    ensureRotationDraft(rosterNow());
    refresh();
  }
  // A slider was let go (app-dashboard-blocks.js): the sliders elsewhere on the page catch up once.
  function touched() {
    if (typeof syncRotationInputs === "function") setTimeout(() => syncRotationInputs(), 0);
    state.depthMinutesPending = true;
    if (!pending()) {
      state.depthMinutesPending = false;
      state.rotationDraft = {};
      state.rotationLockedPlayerIds.clear();
      ensureRotationDraft(rosterNow());
      if (autoOn()) cancelAutoPreview();
    } else if (autoOn()) previewAutoPins();
    syncPending();
  }
  // The × beside a slider: that player goes back to the coach, and like any change here it waits for "Set minutes".
  function release(playerId) {
    if (state.simulationRunning || plan()) return;
    const rows = rosterNow();
    ensureRotationDraft(rows);
    if (!state.rotationLockedPlayerIds.delete(String(playerId))) return;
    endExchange(true);
    if (autoOn()) {
      // Auto minutes: he goes back to the rule, and the chart shows the rule worked out again around the players
      // still set, as Set will save it (never the coach's own split, which Set does not use).
      const locks = state.rotationLockedPlayerIds;
      const saved = rows.filter((row) => row.rotation_user_set && !rotationOffPlan(row)).map((row) => String(row.id));
      const asSaved = saved.length === locks.size && saved.every((id) => locks.has(id))
        && Object.entries(autoPins()).every(([id, value]) => value === savedMinutes(rows.find((row) => String(row.id) === id) || {}));
      if (asSaved) { discard(); return; }
      state.depthMinutesPending = true;
      if (state.rotationEdited) state.rotationEdited.last = null;
      syncPending();
      previewAutoPins();
      return;
    }
    const edited = typeof rotationEditedIds === "function" ? rotationEditedIds() : new Set();
    edited.delete(String(playerId));
    // Only his unsaved drag is being undone (no other slider was moved by you): everyone goes back to the saved minutes,
    // including what that drag took from the others. Any other change you made stays (UI notes Dec 11: the × used to
    // throw those away as well, when the same players were marked as yours).
    const saved = rows.filter((row) => row.rotation_user_set && !rotationOffPlan(row)).map((row) => String(row.id));
    const locks = state.rotationLockedPlayerIds;
    if (!edited.size && saved.length === locks.size && saved.every((id) => locks.has(id))) { discard(); return; }
    const last = state.rotationEdited?.last;
    if (last?.playerId === playerId && !last.locked.has(playerId)) {
      // Undo just this substitution, including the exact minutes it displaced.
      Object.assign(state.rotationDraft, last.draft);
    } else if (locks.size && typeof adjustRotationMinutes === "function") {
      const row = rows.find(r => r.id === playerId);
      if (!row) return;
      const goal = row.rotation_user_set ? Number(row.coach_plan_minutes ?? savedMinutes(row)) : savedMinutes(row);
      adjustRotationMinutes(playerId, goal, {draft: {...state.rotationDraft}, locked: new Set(locks)}, rows);
      locks.delete(playerId);
      edited.delete(playerId);
    } else autofillRotationDraft(rows);
    if (state.rotationEdited) state.rotationEdited.last = null;
    const panel = document.querySelector(".season-depth-panel");
    if (panel) syncRotationInputs(panel);
    touched();
  }
  // Show what a rule (or "off", or "reset") would do. Only the latest request is drawn.
  let asked = 0;
  // Auto minutes on: a slider let go or a × shows what Set will save, the rule worked out again around the players you
  // set (the server's preview, as Win now ↔ Youth asks it), about 250 ms after the last change. The chart is busy
  // meanwhile; only the latest answer is drawn; the players you set keep exactly your numbers.
  const autoOn = () => Boolean(savedRule()) && !plan() && !shareMode();
  let autoTimer = null;
  function cancelAutoPreview() {
    clearTimeout(autoTimer);
    asked += 1;
    if (typeof document !== "undefined") document.querySelectorAll(".depth").forEach((chart) => chart.removeAttribute("data-busy"));
  }
  function previewAutoPins() {
    clearTimeout(autoTimer);
    const mine = ++asked;
    document.querySelectorAll(".depth").forEach((chart) => chart.setAttribute("data-busy", ""));
    autoTimer = setTimeout(async () => {
      if (mine !== asked) return;
      const pins = autoPins();
      let result;
      try {
        result = await action("preview_minutes_plan", {...savePayload(), team: userTeam(), mode: "rule", youth: savedRule().youth, pins});
        if (result.status === "blocked") throw new Error(result.reason);
      } catch (error) {
        if (mine !== asked) return;
        cancelAutoPreview();
        showToast(`Could not work out the minutes. ${error.message || String(error)}`, true);
        return;
      }
      if (mine !== asked) return;
      state.rotationDraft = {...state.rotationDraft, ...(result.plan_minutes || result.minutes || {}), ...pins};
      state.depthMinutesPending = true;
      document.querySelectorAll(".depth").forEach((chart) => chart.removeAttribute("data-busy"));
      refresh();
      syncPending();
    }, 250);
  }
  async function previewPlan(mode, youth) {
    const mine = ++asked;
    const date = today();
    // Moving Win now ↔ Youth with Auto on keeps the players you pinned (and any you moved since), across every move
    // until Set or Discard: the first answer redraws the sliders, so the pins are held on the preview itself.
    const held = plan()?.pins;
    const pins = mode === "rule" && savedRule() ? (held || autoPins()) : undefined;
    state.depthPlan = {mode, youth, date, minutes: plan()?.minutes, five: plan()?.five, pins};
    state.depthMinutesPending = false;
    document.querySelectorAll(".depth").forEach((chart) => chart.setAttribute("data-busy", ""));
    syncPending();
    let result;
    try {
      result = await action("preview_minutes_plan", {...savePayload(), team: userTeam(), mode, youth, ...(pins ? {pins} : {})});
      if (result.status === "blocked") throw new Error(result.reason);
    } catch (error) {
      if (mine !== asked) return;
      showToast(`Could not work out the minutes. ${error.message || String(error)}`, true);
      discard();
      return;
    }
    if (mine !== asked || !plan()) return;
    const minutes = result.plan_minutes || result.minutes;
    state.depthPlan = {mode, youth, date, minutes, five: result.starting_five, pins};
    state.rotationDraft = {...minutes, ...(pins || {})};
    state.rotationLockedPlayerIds.clear();
    for (const id of Object.keys(pins || {})) state.rotationLockedPlayerIds.add(id);   // still yours: drawn as set
    refresh();
  }
  function switchRule(on) {
    const youth = Number(savedRule()?.youth ?? state.depthYouth ?? DEFAULT_YOUTH);
    if (on) return previewPlan("rule", youth);
    if (savedRule()) return previewPlan("off", youth);
    asked += 1;
    discard();   // it was only being looked at
  }
  async function savePlan(waiting) {
    try {
      const result = await inOrder(() => action("set_minutes_plan", {...savePayload(), team: userTeam(), mode: waiting.mode, youth: waiting.youth,
        light: true, ...(waiting.pins ? {pins: waiting.pins} : {})}));
      if (result.status === "blocked") throw new Error(result.reason);
      if (result.rotation) mergeSlice(result.rotation);
      else { state.data.dashboard = result.dashboard; state.data.statusDashboard = result.dashboard; }
    } catch (error) {
      showToast(`Minutes were not saved. ${error.message || String(error)}`, true);
      return false;
    }
    endExchange(true);
    state.depthPlan = null;
    state.depthMinutesPending = false;
    state.rotationDraft = {};
    state.rotationLockedPlayerIds.clear();
    ensureRotationDraft(rosterNow());
    state.depthStartersMoved = true;
    refresh();
    return true;
  }
  async function save() {
    endExchange(true);
    if (shareMode()) return saveShare();
    if (savedRule() && !plan()) return saveAutoPins();
    const waiting = plan();
    if (waiting) return waiting.minutes ? savePlan(waiting) : false;
    const five = () => rosterNow().filter((row) => row.is_starting_five).map((row) => `${row.starting_slot}:${row.id}`).sort().join();
    const before = five();
    setSaving(true);
    try {
      await saveRotationMinutes({quiet: true, light: true, starters: true});
    } catch (error) {
      setSaving(false);   // your numbers stay on the chart
      showToast(`Minutes were not saved. ${error.message || String(error)}`, true);
      return false;
    }
    setSaving(false);
    state.depthMinutesPending = false;
    // A new starting five also belongs on the other pages: they are drawn again when you leave this one.
    if (five() !== before) state.depthStartersMoved = true;
    syncPending();
    refreshMini();
    return true;
  }
  // ---- Next game and plan edits: a slider you move keeps your number; the rest share what is left (shareMinutes).
  function paintShare() {
    const draft = shareDraft();
    drawn = draft;
    const pins = sharePins();
    document.querySelectorAll(".season-depth-panel [data-share-player]").forEach((input) => {
      const id = input.dataset.sharePlayer, value = Number(draft.minutes[id] ?? 0);
      if (Number(input.value) !== value) input.value = String(value);
      const control = input.closest(".depth-minutes");
      const output = control?.querySelector("[data-share-output]");
      if (output && output.dataset.v !== String(value)) output.dataset.v = String(value);
      const fill = control?.querySelector(".season-minute-fill");
      const mineNow = pins[id] !== undefined;
      if (fill) fill.style.width = `${(value / 48 * 100).toFixed(2)}%`;
      const extra = control?.querySelector(".depth-next-extra");
      if (extra) extra.style.width = "0%";
      control?.querySelector(".season-minute-slider")?.classList.toggle("user-locked", mineNow);
      const release = control?.querySelector("[data-share-release]");
      if (release && release.hidden === mineNow) release.hidden = !mineNow;
    });
    // Numbers that cannot fit are shown on the Set button, which waits until they do (nothing is moved for you).
    const clash = draft.over > 1e-6 || draft.short > 1e-6;
    document.querySelectorAll(".season-depth-panel .depth").forEach((chart) => chart.toggleAttribute("data-over", clash));
    document.querySelectorAll(".season-depth-panel [data-depth-minutes='save']").forEach((button) => {
      button.textContent = setLabel();
      button.disabled = clash;
    });
  }
  function shareInput(input) {
    state.sharePins = {...sharePins(), [input.dataset.sharePlayer]: Number(input.value)};
    state.shareEdit = (state.shareEdit || 0) + 1;
    paintShare();
  }
  function shareRelease(id) {
    const pins = {...sharePins()};
    delete pins[id];
    state.sharePins = pins;
    state.shareEdit = (state.shareEdit || 0) + 1;
    paintShare();
    syncPending();
  }
  // Set: the chart already shows the numbers; the button says "Saving…" until the server confirms. A failed save keeps
  // your numbers on screen and says why.
  async function saveShare() {
    const draft = shareDraft();
    if (draft.over > 1e-6 || draft.short > 1e-6) {
      showToast(draft.over > 1e-6 ? `Your numbers add up to ${Math.round(draft.over)} more than 240.` : `${Math.round(draft.short)} minutes are left that nobody else can take.`, true);
      return false;
    }
    const item = scopedPlan();
    const edit = state.shareEdit || 0;
    const payload = item
      ? {op: "update", plan: item.id, minutes: {...Object.fromEntries(Object.keys(item.minutes || {}).map((id) => [id, 0])), ...draft.minutes}}
      : {op: "next_minutes", pins: {...sharePins()}, game_id: nextGameId()};
    setSaving(true);
    try {
      await inOrder(() => planAction(payload));
    } catch (error) {
      setSaving(false);
      showToast(`Minutes were not saved. ${error.message || String(error)}`, true);
      if (error.staleGame) refresh();   // the game moved on: draw the new next game
      return false;
    }
    setSaving(false);
    if ((state.shareEdit || 0) === edit) state.sharePins = null;   // nothing moved since: the saved numbers are shown
    refresh();
    return true;
  }
  // Auto minutes stays on when you move a slider: the players you moved keep their numbers (pins) and the rule
  // shares the rest; × hands a player back to the rule.
  const autoPins = () => Object.fromEntries([...(state.rotationLockedPlayerIds || [])].map((id) => [id, Math.round(Number(state.rotationDraft?.[id] ?? 0))]));
  async function saveAutoPins() {
    cancelAutoPreview();   // Set sends the same pins the preview asked about; a late preview is not drawn over it
    const pins = autoPins();
    setSaving(true);
    try {
      const result = await inOrder(() => action("set_minutes_plan", {...savePayload(), team: userTeam(), mode: "rule", youth: savedRule().youth, pins, light: true}));
      if (result.status === "blocked") throw new Error(result.reason);
      if (result.rotation) mergeSlice(result.rotation);
      else if (result.dashboard) { state.data.dashboard = result.dashboard; state.data.statusDashboard = result.dashboard; }
    } catch (error) {
      setSaving(false);
      showToast(`Minutes were not saved. ${error.message || String(error)}`, true);
      return false;
    }
    setSaving(false);
    state.depthMinutesPending = false;
    state.rotationDraft = {};
    state.rotationLockedPlayerIds.clear();
    ensureRotationDraft(rosterNow());
    refresh();
    return true;
  }
  // A plan: "+" (who it is for, today's absences ticked), "Save as plan" (this game's minutes), Rename, Delete.
  function planPop(anchor, body, onOk) {
    document.querySelector(".depth-plan-pop")?.remove();
    const pop = document.createElement("div");
    pop.className = "depth-plan-pop";
    pop.setAttribute("role", "dialog");
    pop.innerHTML = `${body}<footer><button type="button" class="ui-command" data-pop="cancel">Cancel</button><button type="button" class="ui-command ask-confirm-ok" data-pop="ok">OK</button></footer>`;
    const box = anchor.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(innerWidth - 300, box.left))}px`;
    pop.style.top = `${Math.min(innerHeight - 40, box.bottom + 6)}px`;
    const close = () => { pop.remove(); document.removeEventListener("keydown", onKey, true); document.removeEventListener("pointerdown", outside, true); };
    const onKey = (event) => { if (event.key === "Escape") { event.preventDefault(); close(); } if (event.key === "Enter" && event.target.matches?.("input[type=text]")) { event.preventDefault(); pop.querySelector("[data-pop=ok]").click(); } };
    const outside = (event) => { if (!pop.contains(event.target)) close(); };
    pop.addEventListener("click", async (event) => {
      const which = event.target.closest("[data-pop]")?.dataset.pop;
      if (which === "cancel") close();
      if (which === "ok") {
        event.target.disabled = true;
        try { await onOk(pop); close(); } catch (error) {
          event.target.disabled = false;
          showToast(error.message || String(error), true);
          if (error.staleGame) { close(); refresh(); }   // the game moved on: nothing was saved, the chart shows the next one
        }
      }
    });
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", outside, true);
    document.body.appendChild(pop);
    // Focused where it stands: a plain focus scrolled Home's sideways page to bring the pop-up into view, sliding the
    // whole screen over (pass 2 playtest, 2026-12-14).
    (pop.querySelector("input[type=text]") || pop.querySelector("[data-pop=ok]")).focus({preventScroll: true});
  }
  function newPlan(anchor) {
    const rows = rosterNow().filter((row) => savedMinutes(row) > 0 || nextOut(row)).sort((a, b) => savedMinutes(b) - savedMinutes(a));
    const ticked = (row) => nextOut(row) && savedMinutes(row) > 0;
    const body = `<h3>New plan</h3><p>Who is out?</p><div class="depth-plan-who">${rows.map((row) => `<label><input type="checkbox" value="${escapeAttr(row.id)}"${ticked(row) ? " checked" : ""}> ${esc(row.name)} <small>${savedMinutes(row)}</small></label>`).join("")}</div><label class="depth-plan-name">Name <input type="text" maxlength="40" placeholder="Without …"></label>`;
    planPop(anchor, body, async (pop) => {
      const without = [...pop.querySelectorAll(".depth-plan-who input:checked")].map((box) => box.value);
      if (!without.length) throw new Error("Tick who is out.");
      const result = await inOrder(() => planAction({op: "create", without, name: pop.querySelector(".depth-plan-name input").value}));
      state.rotationScope = `plan:${result.plan.id}`;
      state.sharePins = null;
      refresh();
    });
  }
  async function keepAsPlan(anchor) {
    if (shareWaiting() && !(await saveShare())) return;
    planPop(anchor, `<h3>Save as plan</h3><p>This game's minutes, used whenever the same players are out.</p><label class="depth-plan-name">Name <input type="text" maxlength="40" placeholder="Without …"></label>`, async (pop) => {
      const result = await inOrder(() => planAction({op: "save_next", name: pop.querySelector(".depth-plan-name input").value, game_id: nextGameId()}));
      state.rotationScope = `plan:${result.plan.id}`;
      state.sharePins = null;
      refresh();
    });
  }
  function renamePlan(anchor) {
    const item = scopedPlan();
    if (!item) return;
    planPop(anchor, `<h3>Rename plan</h3><label class="depth-plan-name">Name <input type="text" maxlength="40" value="${escapeAttr(item.name)}"></label>`, async (pop) => {
      await inOrder(() => planAction({op: "rename", plan: item.id, name: pop.querySelector(".depth-plan-name input").value}));
      refresh();
    });
  }
  function deletePlan(anchor) {
    const item = scopedPlan();
    if (!item) return;
    planPop(anchor, `<h3>Delete ${esc(item.name)}?</h3><p>Your Healthy minutes and the coach cover these absences again.</p>`, async () => {
      await inOrder(() => planAction({op: "remove", plan: item.id}));
      state.rotationScope = "healthy";
      state.sharePins = null;
      refresh();
    });
  }
  async function pickPlan(choice) {
    try {
      await inOrder(() => planAction({op: "pick", plan: choice, game_id: nextGameId()}));
    } catch (error) {
      showToast(`The plan was not changed. ${error.message || String(error)}`, true);
    }
    state.sharePins = null;
    refresh();
  }
  // A sim or a page change waits for minute saves still on their way (never simulate on numbers not yet saved).
  const whenSaved = () => inFlight ? queue.then(() => whenSaved()) : Promise.resolve(true);
  let asking = null;
  function ask() {
    if (asking) return asking;
    asking = new Promise((resolve) => {
      const root = document.createElement("div");
      root.className = "ask-confirm-root depth-ask";
      root.innerHTML = `<div class="ask-confirm" role="alertdialog" aria-modal="true" aria-labelledby="depthAskTitle">
          <header><h3 id="depthAskTitle">Unsaved minute changes</h3></header>
          <p>Save them or discard them before you move on.</p>
          <footer><button type="button" class="ui-command" data-answer="discard">Discard</button><button type="button" class="ui-command ask-confirm-ok" data-answer="save">Save</button></footer>
        </div>`;
      const finish = (answer) => {
        document.removeEventListener("keydown", onKey, true);
        root.remove();
        asking = null;
        resolve(answer);
      };
      // Escape or a click outside stays on the chart with the changes still waiting.
      const onKey = (event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); finish(""); } };
      root.addEventListener("click", (event) => {
        const button = event.target.closest("[data-answer]");
        if (button) finish(button.dataset.answer);
        else if (event.target === root) finish("");
      });
      root.addEventListener("wheel", (event) => event.preventDefault(), {passive: false});
      document.addEventListener("keydown", onKey, true);
      document.body.appendChild(root);
      root.querySelector(".ask-confirm-ok").focus({preventScroll: true});
    });
    return asking;
  }
  // True when there is nothing waiting, or once it has been saved or discarded.
  async function guard() {
    await whenSaved();
    if (!pending()) return true;
    const answer = await ask();
    if (answer === "save") return save();
    if (answer === "discard") { discard(); return true; }
    return false;
  }

  // How far a swipe or wheel must travel before it counts as leaving: a brush of the trackpad stays well under it.
  const LEAVE_AFTER = 320;
  let travel = 0, lastWheel = 0;
  // Your Team's rows go back to the top once the sideways strip has carried the whole chart out of view (the reader left on
  // purpose). Opening a player's page, coming back, or doing something in the chart leaves the strip where it is, so the
  // place in the list stays (user, Dec 15).
  const chartLeft = (panel, holder) => {
    if (!panel || !holder || !panel.getClientRects?.().length || !holder.getClientRects?.().length) return false;
    const mine = panel.getBoundingClientRect(), view = holder.getBoundingClientRect();
    return mine.width > 0 && view.width > 0 && (mine.right <= view.left + 1 || mine.left >= view.right - 1);
  };

  if (typeof document !== "undefined") {
    document.addEventListener("scroll", () => { if (exchange) endExchange(true); }, true);
    document.addEventListener("click", (event) => {
      const pick = event.target.closest?.("[data-fx-pick]");
      if (pick) { selectFit(pick.dataset.fxPick, fitRead()?.players?.[pick.dataset.fxPick]?.name || ""); return; }
      if (event.target.closest?.("[data-fx-open]")) { openFitMap(); return; }
      if (event.target.closest?.("[data-pf-clear]")) { clearFit(); return; }
      const modeButton = event.target.closest?.("[data-pf-mode]");
      if (modeButton) { setPair(modeButton.dataset.pfOwner, modeButton.dataset.pfPartner, modeButton.dataset.pfMode); return; }
      if (event.target.closest?.("[data-coach-desk]")) { globalThis.CoachDesk.open(); return; }
      const view = event.target.closest?.("[data-depth-view-go]");
      if (view) { choose(view.dataset.depthViewGo); return; }
      if (event.target.closest?.("[data-depth-scout]")) { openPlayerFinderModal({scouting: true}).catch(error => showToast(error.message, true)); return; }
      if (event.target.closest?.("[data-depth-ahead]")) { openAhead(); return; }
      if (event.target.closest?.("[data-depth-payroll]")) { openPayroll(); return; }
      const deal = event.target.closest?.("[data-depth-deal]");
      if (deal) { const wasOpen = document.querySelector(".depth-deal-pop"); closeDeal(); if (!wasOpen || wasOpen.dataset.for !== deal.dataset.depthDeal) { openDeal(deal); document.querySelector(".depth-deal-pop")?.setAttribute("data-for", deal.dataset.depthDeal); } return; }
      const extend = event.target.closest?.("[data-depth-extend]");
      if (extend) { closeDeal(); openExtensionNegotiation(extend.dataset.depthExtend); return; }
      const decide = event.target.closest?.(".depth [data-offseason-option], .depth [data-offseason-qo], .depth [data-offseason-twqo], .depth [data-offseason-negotiate], .depth [data-fa-renounce], .depth [data-offseason-extend]");
      if (decide) {
        const d = decide.dataset, id = d.playerId || d.offseasonNegotiate || d.faRenounce || d.offseasonExtend || "";
        if (d.offseasonOption) decideOffseasonOption(id, d.offseasonOption === "exercise");
        else if (d.offseasonQo) decideQualifyingOffer(id, d.offseasonQo);
        else if (d.offseasonTwqo) decideTwoWayQualifyingOffer(id, d.offseasonTwqo === "tender");
        else if (d.offseasonNegotiate) openFreeAgentNegotiation(id);
        else if (d.faRenounce) renounceCapHold(id);
        else if (d.offseasonExtend) openExtensionNegotiation(id);
        return;
      }
      const option = event.target.closest?.("[data-depth-option]");
      if (option) { closeDeal(); decideOffseasonOption(option.dataset.playerId, option.dataset.depthOption === "keep"); return; }
      if (!event.target.closest?.(".depth-deal-pop")) closeDeal();
      if (event.target.closest?.("[data-depth-reset]")) { previewPlan("reset", Number(state.depthYouth ?? DEFAULT_YOUTH)); return; }
      if (event.target.closest?.("[data-depth-two-jump]")) {
        state.depthTwoOpen = true;
        const first = document.querySelector('.depth [data-team-group^="Two-way"]');
        if (first) { const view = first.closest(".depth-body"); view.scrollTop += first.getBoundingClientRect().top - view.getBoundingClientRect().top - 34; return; }
        const group = document.querySelector(".depth details.depth-two");
        const body = group?.closest(".depth-body");
        if (group) { group.open = true; if (body) body.scrollTop += group.getBoundingClientRect().top - body.getBoundingClientRect().top - 8; }
        return;
      }
      const tab = event.target.closest?.("[data-depth-scope]");
      if (tab) {
        if (tab.dataset.depthScope === scope()) return;
        guard().then((clear) => {
          if (!clear) return;
          state.rotationScope = tab.dataset.depthScope;
          state.rotationScopeKey = scopeKey();
          state.sharePins = null;
          refresh();
        });
        return;
      }
      const unpin = event.target.closest?.("[data-share-release]");
      if (unpin) { shareRelease(unpin.dataset.shareRelease); return; }
      const planButton = event.target.closest?.("[data-depth-plan-new], [data-depth-plan-keep], [data-depth-plan-rename], [data-depth-plan-delete]");
      if (planButton && !state.simulationRunning) {
        const d = planButton.dataset;
        if (d.depthPlanNew !== undefined) guard().then((clear) => clear && newPlan(planButton));
        else if (d.depthPlanKeep !== undefined) keepAsPlan(planButton);
        else if (d.depthPlanRename !== undefined) renamePlan(planButton);
        else deletePlan(planButton);
        return;
      }
      const answer = event.target.closest?.("[data-depth-minutes]");
      if (answer) { if (answer.dataset.depthMinutes === "save") save(); else discard(); return; }
      if (event.target.closest?.("[data-hstaff-go]") && typeof openStaffRoomModal === "function") openStaffRoomModal();
    });
    // The two-way section remembers whether it was opened, so a redraw does not fold it away again.
    document.addEventListener("toggle", (event) => {
      if (event.target.matches?.(".depth details.depth-decisions")) state.depthDecisionsOpen = event.target.open;
      else if (event.target.matches?.(".depth details.depth-two")) state.depthTwoOpen = event.target.open;
    }, true);
    // The rule's checkbox and slider; the slider asks once it is let go.
    document.addEventListener("input", (event) => { if (event.target.matches?.("[data-share-player]")) shareInput(event.target); });
    document.addEventListener("change", (event) => {
      if (event.target.matches?.(".season-depth-panel input[type=range]") && fitView()) fitSoon();
      if (event.target.matches?.("[data-share-player]")) { shareInput(event.target); syncPending(); return; }
      if (event.target.matches?.("[data-depth-plan-pick]")) { pickPlan(event.target.value); return; }
      if (event.target.matches?.("[data-depth-rule-on]")) switchRule(event.target.checked);
      else if (event.target.matches?.("[data-depth-rule]")) {
        state.depthYouth = Number(event.target.value);
        previewPlan("rule", state.depthYouth);
      }
    });
    // Another page: ask first.
    window.addEventListener("click", (event) => {
      const away = event.target.closest?.("[data-pages-go], [data-pages-slideshows], [data-pages-trade], [data-pages-leaders]");
      if (!away) return;
      if (pending()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        guard().then((clear) => { if (clear) away.click(); });
      } else if (state.depthStartersMoved) {
        state.depthStartersMoved = false;
        setTimeout(() => { if (state.view === "dashboard") renderDashboard(); }, 0);
      }
    }, true);
    // The wheel moves the sideways strip until you click the chart (user, 2026-12-07). Then it only scrolls the chart up
    // and down, and nothing slides sideways, until Escape or a click elsewhere.
    const hold = (on) => {
      held = on;
      document.querySelectorAll(".depth").forEach((chart) => chart.toggleAttribute("data-scrolling", on));
    };
    // A deliberate press elsewhere that opens the chart (a to-do row) takes the wheel for it exactly as a press on its
    // body would: its whole screen is lined up and it holds the wheel until Escape or a click elsewhere.
    activateImpl = () => {
      const body = [...document.querySelectorAll(".season-depth-panel .depth-body")].find((node) => node.getClientRects?.().length);
      if (!body) return false;
      if (held) return true;
      globalThis.HomeDesk?.snapTo?.(body.closest(".depth"));
      hold(true);
      return true;
    };
    window.addEventListener("pointerdown", (event) => {
      // A pop-up or menu opened from the chart is not "elsewhere", and neither is a player's page opened from it: its
      // clicks and its Back button leave the chart still holding the wheel when you return (UI notes Dec 11).
      if (event.target.closest?.("#modalRoot, [role='menu'], .ask-confirm-root")) return;
      if (document.querySelector(".pages-shell.is-detail")) return;
      const chart = event.target.closest?.(".season-depth-panel .depth");
      // Taking the wheel brings the chart's whole screen into view (UI notes Dec 11: no half-scrolled strip). Not when
      // the press is on a slider, a box or a contract figure: it acts on this click, and sliding the strip now would
      // move it out from under the pointer and lose the click (pass 1, Dec 13). A name's first click only takes the
      // wheel (the Dec 7 rule, restored Dec 13), so its press lines the screen up. Same list as card-pages.js DIRECT.
      const control = event.target.closest?.("input, select, label, summary, .season-minute-rest, .depth-release, .depth-deal, [data-fa-edge] button, [data-fa-renounce]");
      // The header, the tabs and the footers outside the scrolling part act on their own first press, so they never slide
      // the strip on the press either (Pass 3). Under the veil the scrolling part ignores the pointer, so the press
      // lands on the chart: it is in the body when the point is inside the body's box.
      const body = chart?.querySelector(".depth-body");
      const box = body?.getBoundingClientRect();
      const inBody = Boolean(event.target.closest?.(".depth-body")) || Boolean(box && event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom);
      // A drop-down lines the strip up once its click has opened it (review, round 2). Other controls never slide it:
      // a contract card or menu they open closes on any scroll (review, round 3).
      if (chart && !held) {
        if (!control && inBody) globalThis.HomeDesk?.snapTo?.(chart);
        else if (control?.matches("summary")) globalThis.HomeDesk?.snapAfterPress?.(control, chart);
        else lineUpAfterPress();
      }
      hold(Boolean(chart));
    }, true);
    // The contract card closes with Escape or when the chart scrolls away from it.
    document.addEventListener("keydown", (event) => { if (event.key === "Escape") { closeDeal(); if (state.pairFit && !state.modal) clearFit(); } });
    document.addEventListener("scroll", (event) => { if (!event.target.closest?.(".depth-deal-pop")) closeDeal(); }, true);
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !held || state.modal) return;
      // An open menu or card gets this Escape first (it closes itself); the next one lets go of the chart.
      if (document.querySelector("[role='menu'], .depth-deal-pop, .depth-plan-pop, .ask-confirm-root")) return;
      event.preventDefault();
      hold(false);
      // Letting go returns the rows to the top, as the chart looks when nothing holds it.
      const body = document.querySelector(".season-depth-panel .depth-body");
      if (body?.scrollTop > 0) body.scrollTo({top: 0, behavior: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
    }, true);
    // While the chart holds the wheel it keeps every wheel event over the strip, wherever the pointer is and whether or not
    // the chart has anything to scroll: a sideways or diagonal swipe, and the long tail of small pushes after the finger
    // lifts, never move the strip (Pass 3). Up and down moves the chart's own body.
    let lock = null;
    window.addEventListener("wheel", (event) => {
      if (!held || !globalThis.RotationHold) return;
      if (!event.target.closest?.(".pages-full-holder.is-strip") || event.target.closest?.("#modalRoot, [role='menu'], .ask-confirm-root, .depth-plan-pop, .depth-deal-pop")) return;
      if (document.querySelector(".pages-shell.is-detail")) return;
      const body = document.querySelector(".season-depth-panel .depth-body");
      if (!body) return;
      // A bench table wider than the page takes a sideways swipe itself.
      const wide = event.target.closest?.(".yt-bench");
      if (wide && wide.scrollWidth > wide.clientWidth + 1 && Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        wide.scrollLeft += event.deltaX;
        return;
      }
      const plan = globalThis.RotationHold.wheelPlan({held, overBody: body.contains(event.target), fits: body.scrollHeight <= body.clientHeight + 1,
        dx: event.deltaX, dy: event.deltaY, lock, now: event.timeStamp, zoom: event.ctrlKey});
      lock = plan.lock;
      if (!plan.handle) return;
      event.stopImmediatePropagation();
      if (plan.prevent) event.preventDefault();
      if (plan.scrollBy) body.scrollTop += plan.scrollBy;
    }, {capture: true, passive: false});
    window.addEventListener("resize", () => { if (held) setTimeout(() => keepLined(), 60); });
    let leaveTimer = 0;
    document.addEventListener("scroll", (event) => {
      const holder = event.target?.closest?.(".pages-full-holder.is-strip");
      if (!holder || event.target !== holder) return;
      clearTimeout(leaveTimer);
      leaveTimer = setTimeout(() => {
        if (document.querySelector(".pages-shell.is-detail")) return;
        const panel = holder.querySelector(".season-depth-panel");
        const body = panel?.querySelector(".depth-body");
        if (body?.scrollTop > 0 && chartLeft(panel, holder)) { body.scrollTop = 0; if (held) hold(false); }
      }, 140);
    }, true);
    // The sideways strip holds still while changes wait; a real swipe away asks.
    window.addEventListener("wheel", (event) => {
      const holder = event.target.closest?.(".pages-full-holder.is-strip");
      if (!holder?.querySelector(".season-depth-panel") || !pending()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const now = performance.now();
      if (now - lastWheel > 250) travel = 0;
      lastWheel = now;
      travel += Math.abs(Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY);
      if (travel > LEAVE_AFTER) { travel = 0; guard(); }
    }, {capture: true, passive: false});
  }

  // The roster-move buttons, wired after every draw of the chart.
  function wire(root = document) {
    if (fitView() && typeof setTimeout === "function") setTimeout(() => loadFitRead(), 0);
    const panel = root.querySelector?.(".season-depth-panel");
    if (panel) floor()?.watch(panel);
    if (!panel || typeof wireCutdownControls !== "function") return;
    wireCutdownControls(panel, (focus, slide) => {
      const top = panel.querySelector(".depth-body")?.scrollTop || 0;
      refresh();
      const body = panel.querySelector(".depth-body");
      if (body) body.scrollTop = top;
      if (focus) panel.querySelector(focus)?.focus({preventScroll: true});
      slideCutdownThumb(panel, slide);
    });
  }

  // During a sim (app-sim.js hands over each day's minutes and health): redraw the chart, slide each player from where
  // he was to where he is now, and sweep a red band across a player who just got hurt, a green one across a player
  // who is back (user, 2026-12-07).
  // Mostly out of view (Home is on another screen, or the card is held off the page): it is redrawn without the slide,
  // which would measure every player twice for nothing to see (the speed pass, 2026-12-10).
  function inView(panel) {
    if (panel.closest("[hidden]")) return false;
    const box = panel.getBoundingClientRect();
    const seen = Math.min(box.right, window.innerWidth) - Math.max(box.left, 0);
    return box.width > 0 && seen > box.width * .4 && box.bottom > 0 && box.top < window.innerHeight;
  }
  // The minute sliders' listeners, attached once per slider: a slider kept by Morph is marked (an attribute ending in
  // "wired", which Morph keeps) and skipped. Its role notch is drawn again (markMinutes), as Morph leaves only what
  // the markup carries.
  function wireNew(panel) {
    if (typeof wireRotationMinuteInputs !== "function") return;
    const done = [...panel.querySelectorAll("[data-minute-player][data-minutewired]")];
    done.forEach((input) => { input.dataset.minuteHold = input.dataset.minutePlayer; input.removeAttribute("data-minute-player"); });
    try {
      wireRotationMinuteInputs(panel);
    } finally {
      done.forEach((input) => { input.setAttribute("data-minute-player", input.dataset.minuteHold); delete input.dataset.minuteHold; });
    }
    panel.querySelectorAll("[data-minute-player]").forEach((input) => {
      if (!input.hasAttribute("data-minutewired")) input.setAttribute("data-minutewired", "");
      else if (input.dataset.minuteSaved !== undefined) markMinutes(input, Number(input.value));
    });
  }
  // Pass 3: while the chart holds the wheel its screen stays lined up, whatever happens to the chart. A tick that makes
  // the chart longer or shorter, a tab, a redraw or a smaller window never leaves it half off the screen with the
  // wheel still held. Instant (the strip is already close), and only when it is out of place.
  function keepLined({smooth = false} = {}) {
    if (!held || typeof document === "undefined") return false;
    const chart = document.querySelector(".season-depth-panel .depth");
    const screen = chart?.closest?.("[data-home-screen]");
    const holder = chart?.closest?.(".pages-full-holder.is-strip");
    if (!screen || !holder || document.querySelector(".pages-shell.is-detail") || screen.closest("[hidden]")) return false;
    const box = holder.getBoundingClientRect();
    if (!box.width || Math.abs(screen.getBoundingClientRect().left - box.left) < 2) return false;
    return Boolean(globalThis.HomeDesk?.jump?.(screen.dataset.homeScreen, {smooth}));
  }
  // A press on the header, the tabs or a footer acts at once and never moves the strip under the pointer; the screen
  // lines up when the press is over.
  function lineUpAfterPress() {
    const up = () => { window.removeEventListener("pointercancel", cancel, true); setTimeout(() => keepLined({smooth: true}), 0); };
    const cancel = () => window.removeEventListener("pointerup", up, true);
    window.addEventListener("pointerup", up, {once: true, capture: true});
    window.addEventListener("pointercancel", cancel, {once: true, capture: true});
  }
  // Many saved plans wrap onto two lines at most; the selected one is always scrolled into view in its box.
  function showSelectedTab(panel) {
    const list = panel.querySelector(".depth-scope");
    const tab = list?.querySelector('[aria-selected="true"]');
    if (!list || !tab || list.scrollHeight <= list.clientHeight + 1) return;
    const top = tab.offsetTop - list.offsetTop;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + tab.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + tab.offsetHeight - list.clientHeight;
  }
  function refresh() {
    if (typeof document === "undefined" || foreign) return;
    const panel = document.querySelector(".season-depth-panel");
    const rows = typeof rosterRows === "function" ? rosterRows(state.data.dashboard || {}) : [];
    if (!panel || !rows.length) return;
    const editable = !state.simulationRunning && typeof userTeam === "function" && typeof teamLabel === "function" && teamLabel(state.data.dashboard?.team || userTeam()) === userTeam();
    const html = markup(rows, editable);
    // PASS2-1213: the chart is changed in place (morph.js) once it is drawn: kept elements are not rebuilt, so no
    // slider or number blinks (a week's sim used to blank them for a frame seven times). During a sim nothing is
    // touched unless something the chart shows changed. Pass 3: the roster moves' controls are wired once each
    // (app-cutdown.js), so they are changed in place too; with a roster spot open the whole chart was rebuilt twice
    // about two seconds after every sim, under the pointer.
    const inPlace = Boolean(globalThis.Morph?.update) && Boolean(panel.querySelector(".depth"));
    if (inPlace && state.simulationRunning && panel._depthHtml === html) return;
    const before = inView(panel) ? places(panel) : new Map([...panel.querySelectorAll("[data-depth-id]")].map((node) => [node.dataset.depthId, {box: null, out: node.dataset.depthOut}]));
    panel._depthHtml = html;
    if (inPlace) {
      if (!globalThis.Morph.update(panel, html)) return;
      wireNew(panel);
      wire(panel.parentElement || document);
    } else {
      panel.innerHTML = html;
      wireNew(panel);
      wire(panel.parentElement || document);
    }
    if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(panel);   // the redrawn names open their cards
    refreshMini();
    glide(panel, before);
    for (const node of panel.querySelectorAll("[data-depth-id]")) {
      const was = before.get(node.dataset.depthId);
      if (was && was.out !== node.dataset.depthOut) {
        const hurt = node.dataset.depthOut === "1";
        const band = document.createElement("span");
        band.className = `depth-flash ${hurt ? "is-hurt" : "is-healed"}`;
        band.innerHTML = `<b>${hurt ? "Injured" : "Back"}</b>`;
        band.setAttribute("aria-hidden", "true");
        node.append(band);
        setTimeout(() => band.remove(), 2600);
      }
    }
    // Measured after the page's own layout (a read here laid the whole page out again at the end of every sim), and
    // the chart's size only while it holds the wheel.
    requestAnimationFrame(() => {
      if (!panel.isConnected) return;
      showSelectedTab(panel);
      if (!held) { panel._depthFit = undefined; return; }
      const body = panel.querySelector(".depth-body");
      const fit = body ? `${body.scrollHeight}x${body.clientHeight}` : "";
      if (panel._depthFit !== undefined && panel._depthFit !== fit) keepLined();
      panel._depthFit = fit;
    });
  }

  // A contract that changes under you (an option kept, an extension signed) lights up on the chart the first time you
  // see it, so the new years don't slip in unnoticed (UI notes Dec 10 night). snapshot() before the change,
  // flashChanged(snapshot) after the chart is drawn again.
  function contractTexts() {
    const texts = new Map();
    document.querySelectorAll('.depth [data-depth-id]').forEach((row) => {
      const line = row.querySelector('.depth-line[data-depth-show="contracts"]');
      if (line) texts.set(row.dataset.depthId, line.textContent.replace(/\s+/g, " ").trim());
    });
    return texts;
  }
  function flashChanged(before) {
    if (!(before instanceof Map) || !before.size) return;
    const quiet = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const play = (line) => {
      line.classList.remove("is-updated");
      void line.offsetWidth;
      line.classList.add("is-updated");
      if (!quiet) line.animate?.([{opacity: 0, transform: "translateY(-6px)"}, {opacity: 1, transform: "none"}], {duration: 480, easing: "cubic-bezier(.2, .7, .2, 1)"});
      setTimeout(() => line.classList.remove("is-updated"), 2000);
    };
    contractTexts().forEach((text, id) => {
      if (!before.has(id) || before.get(id) === text) return;
      const line = document.querySelector(`.depth [data-depth-id="${CSS.escape(id)}"] .depth-line[data-depth-show="contracts"]`);
      if (!line) return;
      // Drawn behind a player's page: it plays when the chart comes into view.
      if (typeof IntersectionObserver !== "function") { play(line); return; }
      const watch = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        watch.disconnect();
        play(line);
      });
      watch.observe(line);
    });
  }

  // Another team's page (team-page.js) sets who is on show while it is open, and clears it when it closes.
  const setForeign = (info) => { foreign = info || null; };
  globalThis.HomeDepth = Object.freeze({chartLeft, activate: () => (activateImpl ? activateImpl() : false), roleForecast, rolePhrase, markMinutes, exchangeSides, showExchange, endExchange, setForeign, markup, choose, current, refresh, VIEWS, pending, touched, release, guard, drawAhead, show, openPayroll, payrollWith, openAhead, wire, mini, refreshMini, snapshot: contractTexts, flashChanged, clearFit, selectFit, moraleMarkup: moraleLine,
    mergeSlice, live, whenSaved, inOrder, setSaving, shareMinutes, wholeMinutes, scope, save});
})();
