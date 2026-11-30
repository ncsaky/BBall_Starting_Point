# LATE-SEASON-SPEED: months and offseasons that don't slow down as a career ages

Progress: 5/7 - first batch committed (full suite green); now the remaining league rebuilds and memory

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

Experiment (`drop_departed.py` in the session scratchpad; no code change): remove retired and departed players from
the live league each time it is rebuilt. A season-ten November drops from 43.6 s to 35.0 s (headless), and the league
rebuild returns to its season-one cost. **But the end-of-month save is not identical** (health records, contracts,
team plans, the trade market and news differ). So some league-wide numbers today depend on retired players still
being in the league's player list. That is arguably a fault in itself, but fixing it changes results from season two
on (season one has no departed players, so the season-one scorecards are untouched). Not traced yet to the exact
places.

## Not done yet

- The structural fix above (pending the user's decision).
- Other callers that rebuild the league about once a day (waivers, two-way and camp checks, the extension hard-cap
  check, which copies the whole save and rebuilds the league for each of about 40 offers a summer).
- Draft night (53 s in season ten): AI draft-trade search before each pick.
- For the game window: a cheaper previous-save backup (it copies, hashes and compresses the whole history database,
  350 MB by season ten, on every write: about 5 s), and a home screen that reads only the current season (the weekly
  efficiency chart reads every archived season each time).
- Memory growth.

## Resume state

- 2026-11-30: full suite green on Azure (job `speed3-suite`); first batch committed.
- Back-to-back
  runner: `output/speed3/run.sh <label> <new|base> <s1|s5|s10> [headless]`; unchanged code in `output/speed3/base_code`.
