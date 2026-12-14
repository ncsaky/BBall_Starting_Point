# SAVE-WAIT (Dec 14): shorten the wait between "saved" and the page's new data at the end of a sim

Progress: 7/7 - done, in review (uncommitted)

Brief: from the Pass 3 coordinator (`tasks/pass3-1214.md`, "Not done" in `PASS3_REPORT_2026_12_14.md`), approved by the
user on Dec 14. Side session in worktree `.claude/worktrees/keen-robinson-a6ad67` (branch `claude/keen-robinson-a6ad67`,
from 69dc0aaa). Changes stay uncommitted; the coordinator reviews and commits.

## Boundaries

- Files: `save_recovery.py` (checkpoint hold), `app_server.py` (`stream_simulation` only), `app_actions.py`
  (`advance_action`'s end, the read context), tests for those. No game rules, no seeded randomness.
- Ports 8804-8808 only (8800/8801 are the Pass 3 coordinator's; never 8765/8766/8781/8796/8797).
- One heavy job at a time on the laptop (another side session is running).
- Fixture: copies of `output/pass3-1214/base/dec27/` made with `cp -c`, in `output/pass3-1214/W/`.

## Steps

1. Profile the end of a week's sim (stopwatch wrappers, processor seconds) - done
2. Delay the checkpoint zip until the sim's result is sent - done (tests pass)
3. Reuse in-memory state in the rebuild - done (one read of the new save; the trends chart's injury notes read one team's games)
4. Compare the result payloads before and after on the same save - done: 3 weeks identical apart from the file stamp
5. Measure with `output/pass3-1214/tools/run3.sh` (week, stop_playback; 1440x900), before and after - done (one clean pair)
6. Focused tests - done
7. Report, board row - done

## Resume state

- Tools in `output/pass3-1214/W/tools/` (`end_prof.py`: one-week sims on a fresh copy, every step after the save
  timed, `--dump <dir>` writes each week's result for comparison, `--cprofile` profiles after "saved").
- Before (old code, `W/prof-before.log`): after "saved" 5.1 s in week 1 (checkpoint zip running, and the month
  changed, so the draft scouting rebuilt: 1.6 s), 2.9 s and 3.5 s in weeks 2-3. Steady state: re-reading the new save
  0.44 s, then the snapshot 2.2-2.9 s (read context 0.3, trade valuations 0.3, Home 0.2, team pages 0.45 + 0.16,
  leaders 0.3, trends 0.3), storylines and market 0.04 s.
- Garbage collection: 0.64 s in week 1 after the save, about 0 in week 2. Not a steady cost; left alone.
- Step 2 done: `save_recovery.checkpoints_after()` holds zips; `app_server.stream_simulation` wraps the sim and the
  sending of its result. Tests added in `test_previous_save_snapshot.py` and `test_api_security.py`.
- Step 3 done: the lottery check after a sim uses Home's read of the new save (`dashboard_read_context`) instead of
  its own; `weekly_efficiency_events` asks the history database for one team's game logs (`load_history_records(...,
  team_id=)`), 0.40 s -> 0.02 s on the fixture, the same rows for all 30 teams. Not taken (see the report): reusing the
  sim's own league or trade valuations (not provably identical), the save document from memory (key order differs from
  the file), garbage-collection tuning (not a steady cost), the monthly prospect re-estimate (real work, once a month).
- Step 4: `W/payload-before` vs `W/payload-after2` (3 weeks, `tools/compare_payloads.py`): identical apart from
  `dashboard_snapshot.revision` (the file's write stamp).
- Step 5: harness labels `w-before-1` (main checkout src, port 8804) and `w-after-1` (worktree src, port 8805, launched
  with `W/tools/run3w.sh`, which also lists the checkpoints kept). Logs `W/harness-*.log`, rows `runs/w-*.jsonl`.

## Report (Dec 14)

TL;DR: after a sim saves, Home's new data now arrives about 0.25-0.45 s sooner every time, and about 1 s sooner when a
backup zip is due (at most once every 10 minutes of play). The zip still gets made, with the same contents and name; it
just starts once the page has its data. Home's data is identical before and after; game results are untouched.

What changed:
- The backup zip of the previous save waits until the sim's result has been sent to the page (at most 60 s; it goes
  ahead at once if the game is quitting). The 10-minute spacing, the zip's contents and its name are unchanged: it is
  made from the private copy taken at the save, and no second backup can start while one is waiting.
- The injury notes on Home's trends chart ask the history database for the user's team's archived games instead of
  decoding all 30 teams' (0.30-0.39 s -> 0.04-0.08 s a Home build by midseason; same rows for all 30 teams on the
  fixture).
- The draft-lottery check after a sim uses the same read of the new save that Home is built from, instead of its own
  (small: about 0.05 s in most weeks, 0.4 s in one).

Measurements (copy of the Dec 27 fixture):
- Stopwatch, three one-week sims, time from "saved" to Home's data ready (this script skips the server, so no zip
  hold): week 2 2.89 -> 2.64 s, week 3 3.45 -> 3.01 s. Week 1 (month change, zip running) 5.12 -> 5.68 s, but the
  draft-prospect step I did not touch also went 1.6 -> 2.4 s there, so the laptop was busier.
- In the game (Pass 3 harness, 1440x900), saved -> page:

  | Run | Week's sim | Stop during playback |
  |---|---|---|
  | Before | 5.33 s | 3.44 s |
  | After | 4.29 s | 2.67 s |

  A second pair is not usable: it overlapped another session's two year-long sims (load average 12-15); there the
  after run was 6.11 / 3.51 s against 5.94 / 3.73 s, and every server step ran 3-5 s slower than in the first pair.
  Run-to-run spread on this harness is about 1 s (Pass 3's own run of the unchanged code gave 4.39 / 2.77 s), so the
  first pair's 1 s gain is a single sample, not a firm number. Both after-runs still wrote the backup zip (37.7 MB).
- Same-save comparison of the whole sim result (three weeks, before vs after): identical apart from the file's write
  stamp.

Tests: `test_save_recovery`, `test_previous_save_snapshot`, `test_save_versions`, `test_api_security`,
`test_history_performance`, `test_lottery_event`, `test_postseason_calendar`, `test_simulation_consistency`,
`test_gui_concept74`, `test_save_persistence`, `test_development_coverage`, `test_trade_year_audit` all pass. New tests:
a backup due during a sim is zipped after the answer is sent; a hold never let go still keeps the backup; the sim stream
holds backups only while it runs (success and error); a one-team history read equals the full read filtered to that
team. `test_lottery_event` needed one stand-in added (it fakes every save read; the check now reads through Home's read).
The quick and full suites were not run (the laptop was at its two-heavy-job limit from another session).

Not done (candidates for later):
- The first sim of each month re-estimates the draft prospects' scouting (about 1.5 s). Real work, once a month.
- The team identity report is built three times per Home rebuild (about 0.2 s).
- The rating tiers for display (about 0.25 s).
- Reading the new save back (0.44 s) can't be reused from memory without changing results: the file is written with
  sorted keys, so the save in memory has a different key order.
- The "Saving..." step itself (about 0.9 s).
- Already like this before: backup zips hold save.json and the history database, but not the season archive files.
