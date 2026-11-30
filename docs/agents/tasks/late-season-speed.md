# LATE-SEASON-SPEED: months and offseasons that don't slow down as a career ages

Progress: 7/7 - second batch proven and tested (playoff rebuilds, the history-file scan, memory bounded, test-suite shares); the structural fix waits for the user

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

## Not done yet

- **The structural fix** (retired players leave the live league): pending the user's decision. It is the one change
  that brings months back toward season-one speed, and it fixes the diluted trade values traced above.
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
