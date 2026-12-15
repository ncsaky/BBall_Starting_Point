# PASS6-CALL · A player's offer never lapses unseen (Pass 6 worker, Opus)

Progress: 7/7 - done: report below, ready for review

## Report (PASS6-CALL, ready for review)

**TL;DR.** When one of your players (or a free agent) makes you an offer, the game now tells you and gives you time to
answer: a news line with who, the terms and the last day; a notice with an "Open talks" button; and a sim you are
watching stops at the end of that day. The Jakučionis case is fixed: "Go to the preseason" from September 1 now stops
on September 7 with "Kasparas Jakučionis's agent called: $29.7M × 2, open through Sep 14."

**What changed for the player**
- His call, his answer to your offer when it comes on a later day (with a counter), a free agent calling back, and a
  player reopening talks himself each give a news line ("Jabari Walker's agent called: $8.4M × 4, open through Oct 31.")
  and a notice at the top right with his photo, the terms, the last day and an "Open talks" button.
- A week or month sim you are watching stops at the end of the day the offer arrives ("Stopped Oct 22: Jabari Walker's
  agent called."). The day-by-day clock pauses there too. The notice stays up while the sim runs and for 20 seconds after
  it stops (other notices: 9 seconds); the button opens his talks (an extension opens the extension talks, a free agent
  his signing talks).
- September: "Go to the preseason" goes day by day to a call or counter that is due before October 1 and stops there
  (the same path "Sim N days" takes). Click again and it carries on.
- Calendar jumps that cannot stop (the October 1 rollover for anything that only turns up while its days are replayed,
  the free-agency jump to September 1, a scripted run): the offer keeps its own date in the conversation but stands
  for its full time counted from the jump's end, and the news line says when it came ("called on Sep 7: ... open
  through Oct 8"). An offer can no longer come and go inside a jump.
- Free agency: "Sim to end" stops after the market day on which an agent calls you ("Jabari Walker's agent called.
  Answer before the next market day."). His offer is good for that day, which is the day you are looking at, and it can
  be accepted then. On the market's last day the end-of-market roster fill still runs before the stop.
- Scripted runs (probes, the automated GM, tests: no Stop button, or the headless switch) never stop and play the same.
  No random-number streams changed; the AI is unchanged.

**How each case in the brief is handled**
- (a) Watched daily sim: `contract_talks.offer_waiting` writes the news line and an alert (kept in the talks book,
  last 30), and `sim_watch.watch_talk_offer` sends a live "talks" progress event and asks the sim to stop at the end of
  the day. `advance_action` returns `talk_stops`. Tests: `HisCallTests`, `LiveSimTests` (new Philadelphia save).
- (b) September: done as a real stop, not a jump-end delivery. `save.september_talks_stop` picks the first due call or
  counter before October 1 (`contract_talks.next_offer_date`) when the sim is watched. Unit tests in `CalendarJumpTests`;
  shown on the Washington copy below (a September save cannot be made quickly in a test).
- (c) Offers that come inside a jump: dated on their own day, standing from the jump's end (`_record_day(now=...)`).
  `finish_free_agency_phase` now plays the extension talks' days up to September 1 at its end (it used to leave them
  for the next daily step). Tests: `CalendarJumpTests` here, and two updated tests in `test_contract_talks.py`
  (they used to assert the old "lapses inside the jump" behaviour).
- (d) Free agency: `simulate_free_agency_to_end(stop_for_calls=True)` returns status `talk_call`;
  `advance_free_agency_action` passes it only for the game's own buttons (`interactive: true`) and never when headless.
  Tests: `FreeAgencyTests` (stop, accept that day, last-day roster fill, only the game's own button stops).
- (e) His counter after a delayed answer stops a watched sim: `CounterAnswerTests`.
- (f) Headless: `test_scripted_runs_never_stop_and_play_the_talks_the_same`, and the live test plays the same week
  stopped-then-continued and straight through with the headless switch: identical game results, talks and alerts.

**Washington reproduction** (copy of `pristine/was_sep01.json`, his extension talks opened on the copy with "wait for
his call"; on this file his leverage stays above the call line through September, so the copy's call was set to Sep 7
by hand, matching the playtest; the playtest's call came from September league events). Watched "Go to the preseason":
stopped on Sep 7 (44 s), notice and news "Kasparas Jakučionis's agent called: $29.7M × 2, open through Sep 14."
Unwatched jump: rolled to Oct 1 (73 s); the call is dated Sep 7 in the conversation, his offer stands through Oct 8,
news on Oct 1 "called on Sep 7: $29.7M × 2, open through Oct 8." Copies deleted. In the game (test save on port 8801):
a week sim stopped on the call day, the notice showed and "Open talks" opened his talks with "Good until".

**Trade offers (checked, not changed: other workers own the trade files).** In a watched sim every incoming trade offer
is shown live before it can lapse. One gap: trade offers sent to you on the July market days stay pending through the
jump from free agency to September 1 and all lapse on the first September day (the idle limit of 14 days counts the
jump's days). You see them in the inbox count during free agency, but get no real window after the jump. The fix
belongs in `trade_talks.lapse_idle_talks` (count idle days from the jump's end). The old "advance stage" button in the
retired free-agency panel would also sim July to September unwatched, but that panel is not reachable now.

**Files:** `contract_talks.py`, `contract_talks_fa.py`, `sim_watch.py`, `simulation_progress.py`, `save.py`
(`advance_save` September redirect, new `september_talks_stop`), `play.py` (`advance_free_agency_day`,
`simulate_free_agency_to_end`, `finish_free_agency_phase`), `app_actions.py` (`advance_action`,
`advance_free_agency_action`), `gui/app-sim-watch.js`, `gui/app-sim.js`, `gui/app-player-card.js` (outside the listed
files: `advanceFreeAgency` lives there, not in `app-free-agency.js`), `gui/index.html` (cache tags); tests: new
`tests/test_talk_offer_waiting.py`, updated `tests/test_contract_talks.py` (two jump tests), `tests/sim_recap.test.cjs`
(3 new), `tests/ui_notes_1210d.test.cjs` (pinned source line).

**Tests run:** 12 focused Python modules (contract talks, free-agent talks, sim watch, the new module, simulation
progress, talks callback / you call / player talks / exact terms / limit note, offer sheets, free-agency room): 202
tests, all passed. All 154 browser test files: 1,049 tests, all passed (one pinned-source check updated). The full suite
has not been run.

**Left open / for the coordinator**
- The trade-offer gap above (trade files).
- After the notice leaves, the call lives in the news line and his talks page; Home's to-do list does not name it.
  A to-do line ("Jabari Walker's agent called: open through Oct 31") would be a small follow-up in the Home files.
- When a call is due in September, the watched "Go to the preseason" plays those September days one at a time, so the
  league's September moves for those days come from the daily path (as with "Sim N days"), not the one-shot rollover.

## Objective
The user must always get a genuine chance to answer an offer from his own player or a free agent: a call, a callback, an
answer that arrives on a later day, or a counter. Verified defect (Washington playtest copy): Kasparas Jakučionis called
on Sep 7, 2034 with $29.3M × 2 (open through Sep 14, lapsed Sep 15); no news, no notice, no stop.

## Cause (found by the coordinator; confirm it)
- `contract_talks._his_call` (and the free-agent `he_called`/`dried_up` path in `contract_talks_fa.market_day`, and the
  injury reopen in `_record_day`) only write the talks thread: no news, no sim notice, no sim stop.
- `save.complete_offseason_and_rollover` (September "next event" / "next season", `advance_save` when `target is None`)
  jumps to Oct 1 and replays talk days afterwards with `contract_talks.catch_up`, so a call and its lapse can both
  happen inside one jump. `play.finish_free_agency_phase` (July 15 to Sep 1) also skips talk days.
- A free agent's call is "good for today" (`contract_talks_fa.market_day` -> `ct._his_call`); `play.simulate_free_agency_to_end`
  runs several market days in one click.
- An answer due on a later day (`pending.due`, 0-3 days) posts only a news line; its counter (`COUNTER_DAYS`) can lapse
  during a month sim.
- Check `trade_talks` callbacks and inbound AI trade offers too (`sim_watch.report_new_offers` shows them live): can one
  expire before the user has ever been shown it? Report; fix only that case (no sim stops for ordinary trade offers).

## What to build
1. One notion in `contract_talks.py`: "an offer is waiting for the user" (his call, a counter after a delayed answer, a
   free agent's callback, a reopened talk with an offer). When one appears: a news line with who, the terms and the last
   day it stands ("Kasparas Jakučionis's agent called: $29.3M × 2, open through Sep 14"), and an alert the sim watch can read.
2. A watched sim (one with a Stop button: `simulation_can_stop()`) stops at the end of the day such an offer arrives,
   like a watched injury (`sim_watch.watch_new_injuries`). `advance_action` returns the stops (e.g. `talk_stops`) and the
   GUI shows them like `injury_stops` (`gui/app-sim-watch.js` notices, `gui/app-sim.js` sim-end handling), with a button
   that opens his talks. Live progress notice during the sim as well.
3. Calendar jumps: a scheduled call or answer date inside a jump (`call_wait.calls_on`, `pending.due`) stops the
   calendar on that date when the jump can stop there (September before the rollover can be advanced day by day: go
   day by day to that date instead of jumping). For anything a jump cannot stop for (an event that only appears while the
   jump's days are replayed, or the atomic July 15 -> Sep 1 jump), the offer is delivered when the jump ends: dated on
   its own day in the thread, but it stands for its full normal period counted from the jump's end, with the news line
   and a notice. Never let an offer lapse inside a jump the user could not see.
4. Free agency: `simulate_free_agency_to_end` stops after the market day on which a free agent calls the user (return a
   status the room handles, like `decision_needed`), so the user can answer that day. Check what "good for today"
   means against the day the user then sees, and make sure he can still accept.
5. Headless runs (probes, the automated GM, tests: `simulation_can_stop()` false or `save_recovery.headless_run()`) never
   stop and never change outcomes. No RNG streams change. AI behaviour unchanged.

## Boundaries
- Worktree `.claude/worktrees/p6-call` (branch `claude/p6-call`, from the Pass 5 merge). Leave changes uncommitted
  until the coordinator says otherwise, but commit a WIP checkpoint on your branch after each meaningful step.
- Files: `contract_talks.py`, `contract_talks_fa.py`, `sim_watch.py`, `save.py` (advance loop, rollover, catch-up only),
  `play.py` (`simulate_free_agency_to_end`, `finish_free_agency_phase`, `advance_free_agency_day` only), `app_actions.py`
  (`advance_action`, `rookie_option_stop` area, `advance_free_agency_action` only), `simulation_progress.py`,
  `gui/app-sim.js`, `gui/app-sim-watch.js`, `gui/app-free-agency.js` (the FA "end" stop message only), `gui/index.html`
  (cache tags), new tests. Other Pass 6 workers own the trade files; don't touch them.
- No basketball engine or rating changes. Don't modify any live career or the user's playtest saves
  (`.claude/worktrees/offer-proto-1215/output/offer-proto/saves/was_jul01*`). For saves, copy with
  `nba_gm_data.save_copy` (Pass 5; it gives the copy its own history file) into your own folder under
  `output/p6-call/`, and check the copy's `history_store.path` names its own file before using it.
- Laptop: 16 GB RAM, other workers run beside you. Focused test modules only (`PYTHONPATH=src` with the main checkout's
  `.venv/bin/python -m unittest ...`, or `scripts/run_tests_parallel.py --workers 1 --match ...`). No full suite. At most
  one game server, only for a short final check, on port 8801, stopped right after. `nice -n 10` for anything long.

## Acceptance
- Regression tests: (a) a watched daily sim stops on the day his call arrives, with news and a returned stop; (b) from
  Sep 1 with a call scheduled for Sep 7, "next season" stops on Sep 7 instead of jumping (or, if that cannot be done
  cleanly, the call is delivered at the jump's end with a full validity period: say which and why); (c) a call that
  appears only during a replayed jump stands for its full period after the jump; (d) a free agent's callback stops
  `simulate_free_agency_to_end` and can still be accepted; (e) an answer with a counter arriving mid-sim stops a watched
  sim; (f) a headless sim of the same days does not stop and produces the same league results as before.
- Reproduce the Jakučionis case on a copy of `pristine/was_sep01.json` (or the nearest save with his talks open and a
  scheduled call) and show the user would now be stopped/notified.
- Focused Python tests and the browser tests you touch pass (`node --test tests/<file>.test.cjs`).
- Report at the top of this file: plain-language summary first, then details, then anything left open. Then stop.
