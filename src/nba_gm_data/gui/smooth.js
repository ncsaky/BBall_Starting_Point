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
   sim display and the server is busy with it. */
(function () {
  "use strict";
  const SAVE_CHANGING = new Set([
    "owner_choose_plan", "job_offer_answer", "job_skip_ahead", "advance_save", "advance_re_signing", "advance_free_agency",
    "apply_contract", "submit_extension_offer", "contract_talks_act", "player_talk_answer", "apply_trade", "apply_trade_candidate",
    "draft_apply_current", "draft_reveal_lottery", "draft_sim_all", "draft_sim_to_user", "fantasy_draft_pick", "fantasy_draft_sim_one",
    "fantasy_draft_sim_all", "fantasy_draft_sim_to_user", "fantasy_draft_watchlist", "fire_staff", "hire_staff", "negotiate_staff",
    "process_ai_actions", "respond_user_trade_offer", "resolve_staff_retention", "waive_player", "buyout_player", "claim_waiver",
    "set_rotation_minutes", "set_minutes_plan", "set_player_rest", "set_rest_override", "set_team_block", "set_team_wants", "acknowledge_team_wants",
    "set_starting_five", "set_pair_preference", "simulate_playoff_all", "simulate_playoff_game", "simulate_playoff_round", "submit_free_agent_offer",
    "renounce_cap_hold", "decide_option", "qualifying_offer", "offer_sheet_decision", "update_game_settings", "season_slideshow",
    "season_slideshow_seen", "create_save", "restore_save", "recover_save",
  ]);
  // Save-changing, but nothing the league or a contract room shows depends on them.
  const SETTINGS_ONLY = new Set(["set_pair_preference", "update_game_settings", "season_slideshow", "season_slideshow_seen", "acknowledge_team_wants", "set_team_wants", "set_team_block", "fantasy_draft_watchlist"]);

  let tail = Promise.resolve();
  let tick = 0;
  let lastButton = null, lastButtonAt = 0;

  const changesSave = (name) => SAVE_CHANGING.has(String(name || "").replace(/-/g, "_"));
  const affectsLeague = (name) => changesSave(name) && !SETTINGS_ONLY.has(String(name || "").replace(/-/g, "_"));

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
      const button = event.target.closest?.("button");
      if (button?.dataset.working === "true") { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); return; }
      if (button) { lastButton = button; lastButtonAt = performance.now(); }
    }, true);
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
  function finished(name) { if (affectsLeague(name)) tick += 1; }

  globalThis.Smooth = Object.freeze({changesSave, enter, finished, get tick() { return tick; }, trigger});
})();
