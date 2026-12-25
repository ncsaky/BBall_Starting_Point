/* smooth.js: keeps the game from turning its buttons off (user playtest round 5, 2026-12-04).
   Before: every request the page made (opening a card, a tab, a popup) greyed every button until it came back, so the
   screen flickered all day. Now:
   - Only requests that CHANGE THE SAVE count as work (the list below mirrors MUTATING_ACTIONS in app_actions.py).
     Looking things up never touches a button.
   - Save-changing requests run one at a time, in the order they were asked. A second one waits its turn behind the first
     (it is not refused), and the button you pressed shows a small "working" mark until its own request is done.
   - A button that is already working ignores a second press, so nothing is sent twice.
   - `tick` counts finished save-changing requests (the real-time clock's days included): a page that cached something
     (contract talks) knows from it whether its numbers could be out of date.
   The full-screen lock stays only for a simulation the user started (app-helpers.js setBusy): that screen has its own
   sim display and the server is busy with it.
   Clicks first (pass 1, 2026-12-13). The game's server works on one thing at a time at full speed, and after each sim day
   the Home widgets asked it for a dozen refreshes at once (most of them for screens out of sight): a player card clicked
   then waited 5.9 s behind them. Now:
   - Refreshes nobody clicked for (the list below, asked more than a moment after the last press) go in the BACKGROUND
     lane: at most two leave the page at once, and the server holds them while anything the user asked for is running
     (request_lanes.py). Anything asked straight after a press, and every other request, goes first.
   - A button whose look-up is on its way pulses (data-looking) until its answer is back, so a press is never silent;
     save-changing requests keep their own spinner (data-working). */
(function () {
  "use strict";
  const SAVE_CHANGING = new Set([
    "owner_choose_plan", "owner_talk", "job_offer_answer", "job_skip_ahead", "advance_save", "advance_re_signing", "advance_free_agency",
    "apply_contract", "submit_extension_offer", "contract_talks_act", "player_talk_answer", "apply_trade", "apply_trade_candidate",
    "draft_apply_current", "draft_accept_offer", "draft_sim_current", "draft_reveal_lottery", "draft_sim_all", "draft_sim_to_user", "fantasy_draft_pick", "fantasy_draft_sim_one",
    "fantasy_draft_sim_all", "fantasy_draft_sim_to_user", "fantasy_draft_watchlist", "fire_staff", "hire_staff", "negotiate_staff", "set_training_focus",
    "process_ai_actions", "respond_user_trade_offer", "resolve_staff_retention", "waive_player", "buyout_player", "claim_waiver",
    "set_rotation_minutes", "set_minutes_plan", "rotation_plan", "coach_handover", "set_player_rest", "set_rest_override", "set_team_block", "set_team_wants", "acknowledge_team_wants",
    "set_starting_five", "set_pair_preference", "simulate_playoff_all", "simulate_playoff_game", "simulate_playoff_round", "submit_free_agent_offer",
    "renounce_cap_hold", "decide_option", "qualifying_offer", "offer_sheet_decision", "update_game_settings", "season_slideshow",
    "season_slideshow_seen", "create_save", "restore_save", "recover_save",
    // Not on the server's mutating list (it keeps its league for the next reply) but every move writes the save, and
    // Make the trade changes the league (pass 1, 2026-12-13). A call you place writes the save too.
    "trade_talk", "trade_call",
  ]);
  // Talk moves change only the talk; one that makes a trade says so itself (leagueChanged), so a contract room is not
  // fetched again after every ask (pass 1 review).
  const TALK_MOVES = new Set(["trade_talk", "trade_call"]);
  // Save-changing, but nothing the league or a contract room shows depends on them.
  const SETTINGS_ONLY = new Set(["set_pair_preference", "update_game_settings", "season_slideshow", "season_slideshow_seen", "acknowledge_team_wants", "set_team_wants", "set_team_block", "fantasy_draft_watchlist"]);

  // Home's own refreshes (widgets that redraw themselves after each sim day). Asked for within a moment of a press
  // they count as the user's: opening the draft room or the calendar is a click.
  const BACKGROUND_READS = new Set([
    "home_storylines", "box_score", "player_finder", "team_identity", "general_managers", "owner_job", "draft_room",
    "team_wants", "roster_cutdown", "trade_market", "calendar", "contract_promises",
  ]);
  const USER_LED_MS = 700;      // a request asked this soon after a press or key is the user's
  const REFRESH_MS = 2500;      // after a save change (a sim day, a trade) Home redraws itself: its look-ups are background
  const BACKGROUND_AT_ONCE = 2; // the browser allows six requests at a time: background never takes more than two
  const LOOK_MS = 450;          // a look-up started this soon after a button press marks that button

  let tail = Promise.resolve();
  let tick = 0;
  let lastButton = null, lastButtonAt = 0;
  let lastInput = -Infinity;
  let refreshUntil = -Infinity;
  let changedAt = -Infinity;
  let backgroundRunning = 0;
  const backgroundWaiting = [];
  const lookCount = new Map();

  const changesSave = (name) => SAVE_CHANGING.has(plain(name));
  const affectsLeague = (name) => changesSave(name) && !SETTINGS_ONLY.has(plain(name)) && !TALK_MOVES.has(plain(name));

  // The button the user just pressed: the last click (a button is not always focused when clicked), else the focused one.
  function trigger() {
    let button = null;
    if (lastButton?.isConnected && performance.now() - lastButtonAt < 1500) button = lastButton;
    else if (document.activeElement?.matches?.("button")) button = document.activeElement;
    return button && !button.closest("#seasonSlideshow") ? button : null;
  }
  function mark(button, on) {
    if (!button) return;
    if (on) { button.dataset.working = "true"; button.setAttribute("aria-busy", "true"); }
    else { delete button.dataset.working; button.removeAttribute("aria-busy"); }
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      lastInput = performance.now();
      const button = event.target.closest?.("button");
      if (button?.dataset.working === "true") { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); return; }
      if (button) { lastButton = button; lastButtonAt = performance.now(); }
    }, true);
    const pressed = () => { lastInput = performance.now(); };
    document.addEventListener("pointerdown", pressed, true);
    document.addEventListener("keydown", pressed, true);
  }

  const plain = (name) => String(name || "").replace(/-/g, "_");
  // "background" for a widget's own refresh nobody just asked for; "user" for everything else.
  // Asked inside the handler of a real press or key, a look-up is always the user's. Just after a save change, when
  // Home redraws itself, only that counts: a click that happened to land as a sim ended made every refresh asked in
  // the same moment look like the user's (measured: the card then waited behind them).
  const INPUT_EVENTS = new Set(["click", "dblclick", "pointerdown", "pointerup", "mousedown", "mouseup", "keydown", "keyup", "change", "input", "submit"]);
  function lane(name, options = {}) {
    if (options.lane === "background" || options.lane === "user") return options.lane;
    if (!BACKGROUND_READS.has(plain(name))) return "user";
    const event = globalThis.event;
    if (event?.isTrusted && INPUT_EVENTS.has(event.type)) return "user";
    const now = performance.now();
    const pressedJustNow = now - lastInput < USER_LED_MS;
    // Just after a save change only a press made since then counts (one asked after an await in its handler included).
    if (now < refreshUntil) return pressedJustNow && lastInput > changedAt ? "user" : "background";
    return pressedJustNow ? "user" : "background";
  }
  // A background request waits here for one of its two places; the returned function gives the place back.
  async function backgroundTurn() {
    if (backgroundRunning >= BACKGROUND_AT_ONCE) await new Promise((resolve) => backgroundWaiting.push(resolve));
    backgroundRunning += 1;
    let given = false;
    return () => {
      if (given) return;
      given = true;
      backgroundRunning -= 1;
      backgroundWaiting.shift()?.();
    };
  }
  // The button pressed a moment ago pulses while its look-up is on its way (several look-ups from one press count once).
  function looking() {
    const button = lastButton;
    if (!button?.isConnected || performance.now() - lastButtonAt > LOOK_MS || button.closest?.("#seasonSlideshow")) return null;
    lookCount.set(button, (lookCount.get(button) || 0) + 1);
    button.dataset.looking = "true";
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const left = (lookCount.get(button) || 1) - 1;
      if (left > 0) { lookCount.set(button, left); return; }
      lookCount.delete(button);
      delete button.dataset.looking;
    };
  }

  // Wait for every earlier save-changing request, then run. `release()` must be called when this one is finished.
  async function enter(name, options = {}) {
    if (options.quiet || !changesSave(name)) return null;
    const button = trigger();
    mark(button, true);
    const before = tail;
    let done;
    tail = new Promise((resolve) => { done = resolve; });
    await before;
    return () => { mark(button, false); done(); };
  }
  // Every finished save-changing request, settings included: a page that keeps a look-up (the Trade Room's assets)
  // knows from it whether anything at all could have changed since (pass 2, 2026-12-13).
  let changes = 0;
  function finished(name) {
    if (affectsLeague(name)) tick += 1;
    if (changesSave(name)) { changes += 1; changedAt = performance.now(); refreshUntil = changedAt + REFRESH_MS; }
  }
  function leagueChanged() { tick += 1; }

  globalThis.Smooth = Object.freeze({changesSave, enter, finished, leagueChanged, get tick() { return tick; }, get changes() { return changes; }, trigger, lane, backgroundTurn, looking});
})();
