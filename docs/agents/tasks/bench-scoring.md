# BENCH-SCORING: why bench players scored so little, and the sixth-man fix

Progress: 5/5 - built and measured; uncommitted, ready for review

Owner: Claude side session, 2026-12-08. Built after the user's "Yes, build it". No rating, input or minutes plan
changed. Nothing committed.

## Built: computer coaches now have a sixth man

**TL;DR**
- Bench scoring at the top now matches real 2025-26 closely. Team totals and both scorecards are unchanged.
- Each computer team keeps a starting five for the season; about 6 in 10 coaches hold a scorer back for the bench.
- Your own team's five behaves as before.

| Two seeds, two seasons each | Real 2025-26 | Before (season one / two) | After (four seasons) |
|---|---:|---:|---:|
| Best bench scorer, points | 17.6 | 14.7 / 16.8 | 18.3-19.8 |
| Ten best bench scorers, points | 14.7 | 12.7 / 12.9 | 14.6-15.5 |
| Their minutes | 26.2 | 22.9 / 22.9 | 25.9-27.7 |
| Bench players at 12+ points | 20 | 7 / 6 | 12-23 |
| Players at 26+ minutes mostly off the bench | 9 | 1 / 2 | 13-17 |
| Team bench minutes | 92.2 | 87.7 / 85.9 | 89.5-91.3 |
| Team bench points | 37.8 | 36.5 / 36.4 | 37.4-38.6 |

**One thing now overshoots:** more players average 26+ minutes off the bench than in real life (13-17 against 9).
Lowering the share of coaches who use a sixth man (`SIXTH_MAN_SHARE`, 0.6) would trim it, but would also lower the
12+ point count, which is already at or under real in most seasons. I left it.

**The rules** (`src/nba_gm_data/coach_lineups.py`)
- The five fits the positions, picked as if everyone were healthy, and nobody planned under 18 minutes starts just to
  fill a spot.
- Stars always start: the three biggest minutes plans, the three best rotation players, and anyone who plays more than
  a starter while being clearly better.
- A coach who likes a sixth man benches the best shot creator among the other regulars, only if whoever starts instead
  is no more than 6 overall points worse.
- The five is picked again for a new season, when a starter or the sixth man leaves, when an arrival plans for starter
  minutes, or when a monthly check finds a starter has lost his place.
- **Injured fill-in: the problem was real** (reproduced) and is fixed for computer teams. A fill-in now lasts only while
  the starter is out. Your own team's automatic five still keeps the fill-in, because it was to behave as it does now.

**Checks**
- Betting odds (20 runs, seed 1001, all games) and real-stat targets: identical before and after. Neither uses a save's
  starting fives, so they could not move; the season runs are the real test.
- Season one, same seed, team averages: points 114.4 -> 114.3, shots, threes, free throws, turnovers and assists all
  within 0.25. 34+ minute players 17 -> 17. 20-point scorers 39 -> 35 (the other after-change seed had 37).
- Speed: a simulated month on the Azure machines took 67.5 s before and 64.9-67.2 s after (no cost).
- Quick suite: 3,482 tests, no failures. New `tests/test_coach_lineups.py` (7 tests). **The full suite has not been
  run** (it needs a commit for GitHub Actions).
- The season runs log "award audit" issues both before and after. One after-change seed also logged a missing coaching
  staff slot on the unattended user team; I did not look into either.

**Files:** new `coach_lineups.py` and `tests/test_coach_lineups.py`; small edits in `save.py`, `sim.py`,
`stage2/engine.py`. Run output: `output/bench-scoring/after-*`, `sc-base`, `sc-after`.

---

# The investigation (before the fix)

## TL;DR

- **Cause: who starts.** The computer teams have no coach's starting five. Each night they start the five players with
  the most planned minutes (`sim.game_starters`; only the user's team had a stored five in the saved run I checked).
  So a heavy-minutes sixth man cannot exist: the moment a player earns big minutes, he starts.
- **It is the top of the bench that is missing, not bench scoring overall.** Team bench points are 36-37 a game (real
  37.8) and bench points per 36 minutes match (15.1-15.9, real 15.7). But in season one the ten best bench scorers
  average about 12-13 points (real 14.7).
- **Fix (since built, see above):** give the computer coach a real sixth man. Minutes plans and ratings stay as they are.

## Numbers

"Bench player" = 35+ games, more off the bench than started. Real = 2025-26 box scores
(`data/research/game_boxscores_2025_26.json`).

| Season one | Real | Dec 1-2 runs (3) | Current code | Test: sixth man benched |
|---|---:|---:|---:|---:|
| Best bench scorer, points | 17.6 | 13.1-15.5 | 14.7 | 22.4 |
| Ten best bench scorers, points | 14.7 | 11.6-12.7 | 12.7 | 15.5 |
| Their minutes | 26.2 | 22.3-23.5 | 22.9 | 26.3 |
| Bench players at 12+ points | 20 | 3-6 | 7 | 17 |
| Players at 26+ minutes mostly off the bench | 9 | 0 | 1 | 8 |
| Team bench minutes | 92 | 88-89 | 88 | 91 |
| Team bench points | 37.8 | 36.1-37.0 | 36.5 | 40.6 |

- The real best 2025-26 bench scorer was 17.6, so "18-20" is a high-end year, not the usual bar.
- Later seasons: the two long eight-season runs and the ten-season run drift up (best 14-21.5, ten best 12.6-15.1).
  The new two-season run stays low in season two (best 16.8, ten best 12.9).
- The real top 20 bench scorers usually become starters in simulated season one (83% of the time across three runs
  they started more than half their games): Sexton 79-95% of games, Naz Reid 66-87%, Keldon Johnson 74-84%. Some
  changed teams in the offseason, so not all of these are wrong.

## The test

`bench_sixth_experiment.py` (kept in the side-session notes folder, not in the repo) changed only who starts on teams
without a stored five: of the 4th to 6th biggest minute plans, the best shot creator comes off the bench. Same seed as
the current-code run. The in-game coach already has a "sixth man" role (`stage2/coach.py` `roles_for`), so the minutes
and scoring followed by themselves. The rule is too blunt to ship: it benched Kyrie Irving (22.4 points) and pushed
team bench points above real.

## Recommended fix (as proposed)

1. The computer coach picks a five and keeps it for the season (`auto_starting_five` already exists), instead of
   re-ranking by tonight's minutes.
2. When choosing it, some teams keep one scorer for the second unit even though their minutes plan is 5th or 6th
   highest. Never a star: only a player whose overall is close to the starter he would replace. How often should be set
   from the real figures above (about 9 players at 26+ minutes, ten best near 14.7).
3. Judge it with both scorecards (betting odds and real-stat targets) plus this table.

## Smaller things found

- **Scorers in the 12-18 point range score about 1.8 points per 36 less than their real 2025-26 line** in season one,
  starters and bench alike. Not a bench problem. Some of it is expected (players picked for a good year come back
  down); the rest matches the open usage questions in `s2-usage.md`.
- **From reading the code, not tested:** an automatic starting five that fills in for an injured starter is saved with
  the fill-in (`save.starting_lineup_slots`), so the returning player may not get the job back. Fix with step 1, or a
  season-long five would make this worse.
- Real usage could not be taken from the box-score file: its field-goal attempts are all zero.

## Data

`output/bench-scoring/` (`run-20261208` two seasons on current code, `exp-20261208` the test). Earlier runs:
`output/minutes-centre-1202/runs/mc-fix-a|b`, `output/s2-ten-1201a`.
