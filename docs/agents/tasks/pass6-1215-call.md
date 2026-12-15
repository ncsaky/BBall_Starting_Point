# PASS6-CALL · A player's offer never lapses unseen (Pass 6 worker, Opus)

Progress: 2/7 - building "an offer is waiting for you" in the talks engine (news line, alert, full validity after a jump)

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
