# LATE-SEASON-SPEED: months and offseasons that don't slow down as a career ages

Progress: 14/14 - third batch done (quick test tier, cheaper offseason); saves identical, full suite passing

Owner: Claude (coordinator session, worktree `optimistic-elgamal-874c16`, branch `claude/project-priorities-3c0439`).
User request 2026-11-29: fix speed and memory before any more long test runs, because test time is the bottleneck.

## Objective

TEN-SEASON-2 measured a month of games taking 2.2 times as long by season ten as in season one, the offseason four
times as long, and memory in one long process growing from 1.4 GB to 9.9 GB. Find what grows with a career's age and
remove it, with identical seeded results. No cut to what the AI front offices consider.

## Boundaries

Engine, save, history-store and AI front-office code as needed; tests; probe scripts; this file; one board row.
Not `src/nba_gm_data/gui/`, `stage2/`, ratings data. Every change must leave the end-of-month save identical
(`scripts/season_month_probe.py --compare`), unless a change is called out to the user first.

## Steps (M = 7)

1. Read the earlier speed passes and tools. Done.
2. Profile a November at the start of season ten against season one (same seed and team as TEN-SEASON-2).
3. Find what scales with the save's age (growing lists, whole-save copies, history database, caches).
4. Fix the slow parts, exact results only.
5. Find and fix the memory growth.
6. Equality proof and before/after timings, seasons one, five and ten; then the offseason.
7. Focused tests, report, board row.

## Working data

- Season starts from the ten-season run: `output/ten-season-1129/phase_saves/season_NN_rollover.json` (NN = the
  season just finished; `season_09_rollover.json` is the start of season ten, 2035-36).
- Probe: `PYTHONPATH=src:scripts python scripts/season_month_probe.py --folder output/speed3/<label> --save <start>
  --seed 20261126 --team BKN --from 11-01 --to 11-30 [--profile]`; `--compare a b` for the equality check.
- Outputs: `output/speed3/` (git-ignored).

## What the profiles say (2026-11-29/30)

Laptop, one November, same seed: **season one 22 s, season ten 61 s.** cProfile misleads here (it inflates Python-heavy
code several times over); the numbers below are stopwatch totals around chosen functions
(`output/speed3/wall_s1.json`, `wall_s10.json`; whole probe run, 41 days in season one, 60 in season ten).

- **The games don't slow down.** 299 games take 6.9 s in both.
- **Memory collection is not it.** Switching it off saves about 6%.
- **Everything that touches the save grows with its size** (3 MB to 37 MB; 703 players to 1,286, of whom 541 have
  retired or left the league; 12,838 injury events; 8,925 made-up players' ratings; 1,963 waived-salary records):

| Step | Season one | Season ten |
|---|---:|---:|
| Rebuild the league from the save (`canonical_with_save`), each | 0.23 s | 0.9 to 1.1 s, about once a day |
| Daily refresh of save tables (`refresh_active_runtime_state`), each | 0.03 s | 0.15 s, about 2.8 a day |
| Remembering yesterday's league (`_copy_runtime_tree`), each | 0.035 s | 0.10 s |
| Write the save, each (most of it the previous-save backup) | 0.2 s | 7 s |
| Load the save, each | 0.01 s | 0.3 s |
| Home-screen data after an advance, each | 1.3 s | 5 to 9 s |
| Roster-cutdown check, team plans, trade context | | each 2 to 3 times slower |

- The league rebuild is reused by the daily lifecycle on 54 of 60 days, but other callers still rebuild about once a
  day: waivers (10 in 60 days), lifecycle (9), the cutdown check (7), two-way and camp (4), others (`why_s10.json`).
- The previous-save backup copies, hashes and compresses the whole history database (350 MB by season ten) on every
  save write.
- The home screen's weekly efficiency chart reads every archived season's injuries and every archived game log on
  each refresh, and the archive cache holds six seasons, so from season eight it re-reads files every time.

## Done so far (every change leaves the saves identical)

1. `save.py` `advance_save_day`: the daily "before" copy of every contract uses the C copy (`copy_plain`).
2. `save.py` `active_players_for_roster_checks`: copies only the players it returns, in one pass (it copied every
   player ever, one made-up player at a time, twice a day).
3. `play.py` salary-dump search in free agency (`free_agency_cap_dump_candidates`): the league's trade valuations are
   built once for the search. They were rebuilt for every candidate trade: 522 times on one 2036 free-agency day.
4. `release_planning.py` `review_ai_stretches`: its trial copy of the whole save uses the C copy.
5. Headless switch `NBA_GM_HEADLESS=1` (`save_recovery.headless_run`): scripted runs skip the previous-save backup and
   the home-screen data after an advance. The game never sets it. `scripts/s2_multiseason.py run` (and so
   `season_almanac_run.py`) now sets it by default and builds the home screen once a season, so a crash there is
   still caught; `NBA_GM_HEADLESS=0` runs exactly as the game window does.
6. `scripts/season_month_probe.py` reports processor seconds too.
7. Tests: `tests/test_late_season_speed.py` (3). Full suite on Azure 2026-11-30: 2,803 tests, no failures.

## Measured (laptop, old code against new, back to back, 2026-11-30)

| | Old code | New, as the game runs | New, headless (test runs) | Saves |
|---|---:|---:|---:|---|
| November, season one | 19.2 s | 19.0 s | 16.3 s | identical |
| November, season five | 37.4 s | 36.6 s | 33.7 s | identical |
| November, season ten | 48.9 s | 50.9 s | 43.6 s | identical |
| Playoffs and offseason, season ten | 744 s | not run | 540 s | identical |

- Test runs: months 10% to 15% faster, the season-ten playoffs and offseason 27% faster (the 2036 free-agency day
  with the salary-dump search went from 222 s to 43 s).
- The game window: no real change yet in a month. The growth with career age is still there (season ten is 2.5
  times season one).
- Memory: one process playing the season-ten playoffs and offseason peaks at 3.9 to 5.3 GB. Not traced.

## The fix that would flatten it, and why it needs the user's say

Experiment (`output/speed3/tools/drop_departed.py`; no code change): remove retired and departed players from
the live league each time it is rebuilt. A season-ten November drops from 43.6 s to 35.0 s (headless), and the league
rebuild returns to its season-one cost. **But the end-of-month save is not identical** (health records, contracts,
team plans, the trade market and news differ). So some league-wide numbers today depend on retired players still
being in the league's player list. That is arguably a fault in itself, but fixing it changes results from season two
on (season one has no departed players, so the season-one scorecards are untouched).

**Traced 2026-11-30** (`output/speed3/tools/departed_trace.py`, one season-ten save, the league built with and without its 488 retired
players): the trade-value table differs for 736 of 738 current players (value, on-court value, injury risk), and every
team's injury-risk reading with it. Cause: `transactions.build_player_asset_valuations` sets a player's on-court value
(`impact_value.remap_on_court`) and injury-risk score (`injury_model.health_risk_scores`) by his **rank among every
player in the league's list**, and that list still holds retired players. So by season ten a current player is ranked
against a league that is 40% retired players (Asa Newell's trade value 61.4 with them, 62.0 without). Ratings, traits,
contracts and health records of current players are the same either way; only these rank-based numbers move. Taking
retired players out is a correctness fix as well as a speed one.

## Second batch (2026-11-30)

Stopwatch runs of the playoffs and offseason (`output/speed3/tools/off_wall.py`; results
`output/speed3/ow_s1/wall.json` and `ow_s10/wall.json`) showed where a hands-off season's time goes. **The offseason
is the bigger half of a simulated season even in season one** (about 230 s against about 100 s for six months of
games), and three things dominate it:

| | Season one | Season ten |
|---|---:|---:|
| Playoffs and offseason, whole | 227 s | 606 s |
| Rebuilding the league from the save | 73 s (127 times in the playoffs alone) | about 200 s |
| Reading the save back from disk | about 10 s | 65 s |
| The hard-cap check on each AI extension offer | 9 s (26 offers) | 39 s (40 offers) |

Fixed, with identical saves (season-one and season-ten playoffs and offseason, old code against new):

8. **Playoff games share the day's league.** A playoff day ran the daily lifecycle and then rebuilt the whole league
   from the save before every game (91 to 94 times a postseason), and again at the start of every day. While nothing
   a rebuild reads has changed, the league is now refreshed from the save, the same way the regular season reuses
   yesterday's league (`_AdvanceRuntimeState.keep_view` and `take_view`, `advance_lifecycle_to(reuse_view=True)`).
   Play-in and playoffs: season one 45.8 s to 24.9 s, season ten 98.5 s to 61.6 s (processor seconds).
9. **The league is remembered between days without copying every input.** The daily "did anything change?" snapshot
   copied 12 MB of inputs a day by season ten; it now copies only the tables that changed
   (`_AdvanceRuntimeState._remembered_inputs`).

Fixed, not a results question (saves are the same; what changed is how often a file check runs):

10. **The history file's whole-file integrity scan no longer runs after every save write** (`history_store.py`).
    The scan takes 0.1 s in season one and 4 s on a ten-season history (257 MB), and it ran **twice** after every
    write: a reader creates an empty side file on opening, which made the first passed check look stale. Now: an empty
    side file counts as none, and the file exactly as this process's own writer left it (writing from a fully checked
    file) gets the manifest and new-row checks only. The full scan still runs on first open in a session and whenever
    anything else has touched the file; a corrupt row written or planted afterwards is still caught (tests updated in
    `tests/test_history_performance.py`). On a season-ten save the load after a write went from about 5 s (twice) to
    0.6 s. This helps the game window as much as test runs: by season ten every Advance click paid for two scans.

Test suite:

11. `scripts/run_tests_parallel.py` can deal one very large test file out across workers test by test
    (`tests/test_foundation.py` is 215 tests in one class and about 20 minutes, a third of the whole suite), and
    `--shard I/N` runs one of N equal shares of the suite, cut from the tracked `tests/module_seconds.json` so every
    machine agrees. Four Azure machines each running one share should finish the full suite in about a quarter of
    the 69 minutes one machine takes, for the same machine-hours. Checked: the file passes as two shares side by
    side (108 + 107 tests, no failures). Not yet run as four Azure shares (the monthly cap was nearly used up).

## Memory (traced and bounded 2026-11-30)

One season-ten playoffs-and-offseason process held 2.2 GB after the playoffs and 4 to 5 GB by the end, in 4.8 million
dictionaries. The cause is what the game remembers about each player's ratings:

- One player's full set of 94 inputs is a large object: about 360 KB live for a made-up player (each input carries
  an evidence note that repeats the player's whole definition).
- The caches of computed ratings and simulation features are keyed by a player's exact rating state and kept 40,000
  to 50,000 states (`sim._FEATURE_MEMO`, `ratings_model._DERIVED_CACHE`, `spatial._SIGNATURE_BY_INPUTS`) or 8,192
  (`_EFFECTIVE_CACHE`, `_ROUTED_CACHE`). The league has about 1,200 players, so nearly everything kept was a state
  no player is in any more.
- Made-up players' estimated inputs (`ratings_model._GENERATED_CACHE`) were kept for ever, and a new 360 KB record
  is made whenever a player's definition changes (a birthday, a new team): about 770 new records in one season-ten
  offseason, heading for 8,000 records and about 3 GB over ten seasons.

Fixed:

12. The cache limits are near the league's size: 4,096 states (2,048 for the two that hold full copies of a player's
    inputs). They are pure caches, so results cannot change.
13. Made-up players' estimated inputs: the 2,048 most recently used records stay live and older ones are packed
    (19 KB instead of 360 KB) and unpacked if a league asks for them again (`ratings_model._PackedStore`). A league
    looks these up by key for as long as it exists, so nothing is ever dropped.

14. A made-up player's estimate is no longer redone when nothing it reads has changed. The estimator reads 14
    fixed fields of his record (`input_estimator.GENERATED_DEFINITION_KEYS`), but the store was keyed on the whole
    record, so every birthday, change of team or new minutes projection re-estimated him to the identical result and
    stored another 360 KB copy (all 475 made-up players between seasons nine and ten: 475 new records, not one
    estimated value different). The store is now keyed on the fields the estimate reads. The first day of a
    season-ten offseason went from 20.8 s to 10.3 s, and the store stops growing.

Proof that results do not depend on any of this: a season-ten November with every cache squeezed far below the
league's size (300 states, 100 live records, 505 packed and unpacked on demand) gives the identical save; it takes
104 s instead of 36 s, which is what the caches are for.

## Measured, whole batch against the commit before it (2026-11-30, laptop, test-run mode)

| | Before | After | Saves |
|---|---:|---:|---|
| November, season one | 17.9 s | 18.1 s | identical |
| November, season ten | 43.2 s | 35.8 s | identical |
| Playoffs and offseason, season one | 253 s | 195 s | identical |
| Playoffs and offseason, season ten | 585 s | 525 s | identical |
| Peak memory, season-ten playoffs and offseason | 4.7 GB | 3.3 GB | |
| Peak memory, season-one playoffs and offseason | 3.2 GB | 2.5 GB | |

Processor seconds, which swing by about 10% with whatever else the laptop is doing. The times are from the run
before fix 14 went in; the run with it was identical in every save and gave the memory rows, but shared the laptop
with the full test suite, so its times are not comparable. Memory held between steps now stays around 1.5 to 2.7 GB
through a season-ten offseason instead of climbing to 5 GB. Against the code before
LATE-SEASON-SPEED started, a season-ten November in test-run mode has gone from about 49 s to about 36 s and the
season-ten playoffs and offseason from 744 s to about 525 s. Season one is unchanged in-season; the growth with career age
is smaller but still there (a season-ten month is twice a season-one month, down from 2.5 times).

## Retired players leave the live league (2026-11-30, user: "Yes, do it")

**What changed.** A league rebuilt from a save no longer lists players who retired or left the league. They are
taken out at the end of `canonical_with_save` (`_set_retired_players_aside`): out of `players` and out of the
per-player tables (ratings rows, contracts, roster slots, health profiles and states). Their records stay beside the
league in `retired_players` and `retired_traits` for pages that name past players.

**Why last, not first.** The ratings fit and the role estimates for made-up players read the opening-day veterans,
retired or not. Removing them before the ratings are installed would shift every current player's ratings. They are
removed after, and a test holds that a retirement moves nobody else's ratings or roles.

**A second fault found on the way, fixed with it.** The hidden overall / offense / defense tables were filled by
whichever league a session built first. A session that started a career used the 691 opening-day players; a session
that reopened a season-ten save used that save's 1,226 (retired and made-up players included). The same player's
hidden overall and trade value then differed between the two sessions (726 of 738 players on the season-ten save; Asa
Newell's hidden overall 57.5 against 57.1). `install_inputs_model` now builds those tables from the untouched starting
universe first, so every session uses the opening-day tables. The numbers a continuous session gave are unchanged.

**What moves, and from when.**
- Season one through its playoffs: nothing. A season-one November gives an identical save on old and new code, and a
  reopened end-of-season-one save has identical ratings, roles and trade values (0 of 691 players differ).
- From the first summer's retirements on: trade value, on-court value and injury risk are ranked among current
  players and free agents only, so results differ from there (a different but equally seeded league history).
- Shown to the user: the league-average and quartile markers on a player's page were dragged down by retired players
  (league-average athleticism 52 with them, 59 without, on the season-ten save); they now describe the current
  league. The free-agent list no longer carries retired players (896 rows to 408 on that save).

**History pages.** Swept by a read-only agent and by running every main page on a season-ten save on old and new
code. Fixed: a retired player's own page (it builds a league that still lists him, once per save state), old trades
and signings on the league wire (he showed as "Draft pick" or dropped out), weekly injury events (raw ids), the
preseason "Lost X" notes (a retired star scored zero), news text that names a past player, trade wants, contract
comparables, home storylines and drafted prospects' cards. `player_past_or_present`, `league_holding` and
`past_players_view` in `save.py` are the helpers; gameplay still reads `players` only.

**Measured (laptop, test-run mode, processor seconds, one run each, back to back).**

| | Before | After |
|---|---:|---:|
| November, season one | 17.4 s | 18.2 s (identical save) |
| November, season ten | 33.9 s | 29.0 s |
| Playoffs and offseason, season ten | 441 s | 434 s |
| League rebuild, season ten | 304 ms | about the same (everyone is still built, then set aside) |

So this is a correctness fix that also takes about 15% off a late-career month. It does **not** speed up the
offseason: that time is league rebuilds and searches, and a rebuild still installs ratings for everyone before the
departed are set aside. A season-ten month is now 1.6 times a season-one month (it was 2.5 times when the task began).

**Memory, corrected.** This change does not move memory: one built season-ten league with its trade values holds
132 MB before and 129 MB after (Python-allocated, measured with `tracemalloc`; the departed are kept beside the league,
so little is freed). Whole-process peaks cannot show a difference this small: the same deterministic season-ten
offseason read 4.3 GB and then 2.9 GB on the old code, and 4.8 GB and 4.1 GB on the new, depending on what else the
laptop was doing. So the "4.7 to 3.3 GB" row above overstated what the caches bought; what is solid from that batch is
that memory no longer builds up season after season. Use allocated memory at fixed points, not process peaks.

**Seasons two and three, before and after** (`scripts/season_almanac_run.py --seasons 3`, seed 20261126, Brooklyn
as the empty chair, old code against new; summaries by `output/speed3/tools/arm_summary.py`):

| | Old | New |
|---|---|---|
| Season one, every count and number through the regular season | | identical |
| First summer: trades / free-agent signings (average salary) / extensions | 27 / 48 ($11.6M) / 26 | 27 / 48 ($11.6M) / 26 |
| Players in the live league at the start of seasons two, three, four | 751, 811, 870 | 694, 705, 732 |
| Season two: best and worst record, trades | 71 and 17 wins, 52 | 72 and 17 wins, 50 |
| Season three: best and worst record, trades | 61 and 12 wins, 60 | 62 and 12 wins, 59 |
| Second summer: extensions / free-agent signings (average salary) | 22 / 53 ($12.5M) | 18 / 54 ($12.2M) |
| Third summer: extensions / free-agent signings (average salary) | 30 / 63 ($10.1M) | 29 / 65 ($10.5M) |
| Rostered players' shown overall: median, top tenth | 75.4, 81.3 | 75.4, 81.3 |
| Rostered players' injury-risk score, median (start of season four) | 2.11 | 1.75 |
| Retired or gone after three seasons | 140 | 138 |

The champions differ from season two on (Lakers and Hornets on old code, Raptors and Spurs on new): a different,
equally seeded history, as expected once any number moves. The league's shape is the same. The one direct effect
visible in the totals is the injury-risk score reading lower, because players are no longer ranked against a crowd of
retired players with high risk. The run's own audit lists the same findings on both sides (they are older issues).
The two runs' clock times are not comparable (the new one shared the laptop with the test suite).

**Tests.** Full suite on the laptop: 2,898 tests, one failure and one error. The failure was a test that counted
players as a stand-in for "a mature league" (fixed: it now checks for players drafted since the start and for retired
players set aside). The error is the worktree-only one (a test that starts `.venv/bin/python`). New:
`tests/test_retired_players_aside.py` (5 tests).

**Seen in passing, not fixed.** The league-average markers on a player's page depend slightly on which pages were
opened before it in the same session (52.2 against 52.7 for one rating on old code): an earlier page re-projects
minutes on the shared league the averages are read from.

## Third batch: waiting time (2026-11-30, after the user's steer)

User, 2026-11-30: the real complaint is hours spent waiting on tests and season runs; a small change in results is
acceptable for speed if they are told. Everything in this batch still leaves the saves identical.

**The test suite.**
- `scripts/run_tests_parallel.py --quick`: every test except the 190 listed in `tests/slow_tests.json` (the long
  simulations: 7% of the tests, 93% of the suite's time). **2,717 tests in about 3 minutes** on three workers.
  The full suite stays the rule before merging shared engine or save changes (`AGENTS.md` section 5).
- Test workers leave at once when done. Python was taking each worker's whole heap apart at exit, which took as long
  as the tests in a quick run (342 s to 179 s).
- The runner works from a git worktree (it falls back to the Python running it), and the one test that started
  `.venv/bin/python` does the same, so worktree runs no longer end in a known false error.
- Every run writes each test's own time to `output/test_seconds.json`; `--all --save-slow-list` rewrites the list.

**The offseason** (stopwatch runs with `output/speed3/tools/off_wall.py`, `step_wall.py`, `draft_wall.py`):
1. The hard-cap check on an AI extension offer reads one team's books (`save.team_books_with`) instead of copying
   the whole save and rebuilding the league for every offer: 47 s of a tenth summer, 9 s of a first.
2. History rows are handed to a league, not copied into it (`save._history_rows`: injuries, transactions, waived
   salary, development events). By season ten that was 22,000 rows copied at every rebuild and refresh, close to half
   of a rebuild. League code reads those rows and adds to its own list; `NBA_GM_RUNTIME_AUDIT=1` hands out rows that
   refuse edits.
3. Paid-off waived-salary records are dropped at each rollover (`prune_paid_waived_salary`): 1,766 of 2,066 by a
   tenth season, none still owing money.
4. The summer review of waived contracts builds the league only when a record gets past the cheap tests, works out
   each team's cap answer once, and runs its whole-save trial last, after the tests that need no trial.
5. Draft-night trades between two teams use the universe the draft already has. They used to pass none, so each
   one reloaded the starting universe from disk and rebuilt the draft class (about 10 s of a draft night).
6. Settling a trade gives the rebuild a private copy of the five save fields a rebuild writes, not of the whole
   career.
7. Scripted runs (`NBA_GM_HEADLESS=1`) skip the draft-room and free-agency-room pages that the game window shows
   after each step.

**Measured** (laptop, test-run mode, processor seconds, old and new side by side; the two runs of a pair share the
laptop, so read the ratio, not the absolute numbers):

| | Before | After | Final save |
|---|---:|---:|---|
| Playoffs and offseason, season ten | 509 s | 363 s | identical, apart from the dropped paid-off records |
| Playoffs and offseason, season one | 256 s | 219 s | identical |
| Draft night alone, season ten / season one | 56 s / 36 s | 41 s / 24 s | |
| November, season ten (before items 5 and 6) | 31.2 s | 26.6 s | identical |
| November, season one (before items 5 and 6) | 16.7 s | 16.3 s | identical |

Since LATE-SEASON-SPEED began, the season-ten playoffs and offseason have gone from 744 s to about 360 s and a
season-ten November from about 49 s to about 27 s; a season-ten month is now about 1.6 times a season-one month.

**Where the time still is** (season one offseason, about 200 s): free agency's five days and the weeks after them,
about half; draft night about 30 s; the play-in and playoffs about 24 s; camp about 22 s. Inside a free-agency day
the AI's trade search is the bulk and it is spread thin across valuation, forecasts and planning: no single waste
found. League rebuilds are still about 270 a summer.

## Not done yet

- **Offseason rebuild cost**: a rebuild still copies and rates every player ever, then sets the departed aside. Not
  carrying departed made-up players through the build at all would cut it, but their records and ratings would then
  have to be fetched another way for history pages.
- **The save file itself keeps growing** (37 MB by season ten: 12,840 injury events, 8,925 made-up players' ratings,
  2,000 waived-salary records, 2 MB of finished staff talks). Every load, write, copy and rebuild pays for it. Moving
  finished history out of the live save is a design change of its own.
- The hard-cap check on each AI extension offer copies the whole save and rebuilds the league (9 s a summer in
  season one, 39 s in season ten).
- Draft night (35 s in season one, 55 s in season ten): league rebuilds and trade valuations rebuilt for each trade.
- The summer "stretch a waived contract to fund a bid" review (33 s in season ten, under 1 s in season one): it walks
  every waived-salary record ever and rebuilds the league for each candidate.
- For the game window: the previous-save backup copies, hashes and compresses the whole history file on every write
  (about 4 s by season ten), and the home screen re-reads every past season.

## Resume state

- 2026-11-30 (third batch): everything above is in. Full suite on the code before items 5 and 6: 2,912 tests, all
  passed; rerun on the final code before the commit. Parked saves for step timing: `output/speed3/at_draft_s1`,
  `output/speed3/at_fa_s1` (made by `tools/to_phase.py`); final-save comparison `tools/compare_final.py`.

- 2026-11-30 (later): retired players set aside (section above). Full suite 2,898 tests, no failures after one test
  was updated; the one error is the worktree's own. The run folders were deleted afterwards; the three-season
  summaries are `output/speed3/three_old_summary.json` and `three_new_summary.json`, and the page-by-page comparison
  (`pages.py`, `pagediff.py`), the allocated-memory check (`alloc.py`) and the session-order check
  (`table_order3.py`) are in `output/speed3/tools/`. The commit before this change is `9595a8c6`.

- 2026-11-30: second batch written and proven (see above). Full suite on the laptop, two workers with
  `test_foundation` dealt across them: 2,891 tests, no failures; the one error is the worktree's own (a test that
  starts `.venv/bin/python`, which worktrees don't have; it passed on Azure the night before). Fix 14 went in after
  that run and has its own tests and the ratings-related tests.
- The ten-season memory total is not re-measured (needs a long Azure run; the monthly cap was at 298.5 of 300
  hours). The cache limits could halve once retired players leave the live league.
- Tools (git-ignored, in this worktree): `output/speed3/tools/` holds the stopwatch and memory scripts
  (`off_wall.py`, `off_mem.py`, `wall2.py`, `callers.py`), the cache-squeeze proof (`tiny_caches.py`), the
  retired-players trace (`departed_trace.py`) and the offseason driver; `output/speed3/off.sh <label> <code
  folder|live> <s1|s10>` and `run.sh` run the before/after pairs. The old-code copy they compare against was
  deleted with the 12 GB of run folders: remake it with `git archive <commit> | tar -x -C output/speed3/base_head`
  and link `src/nba_gm_data/gui/assets` into it.
