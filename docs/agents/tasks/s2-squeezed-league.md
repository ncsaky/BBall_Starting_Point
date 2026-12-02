# S2-SQUEEZED-LEAGUE: too few bad teams and too few blowouts in Stage 2

Progress: 7/7 - done, at review

Owner: Claude Code (side session, branch `claude/s2-squeezed-league-cab0a9`). Started 2026-12-01.

## TL;DR

- **Blowouts and margins fixed (engine).** One Stage 2 number, the "score effect" (a leading team's shots get a little
  harder as the lead grows), counted garbage time twice in the save's games: it was set before Stage 2 had an in-game
  coach, as a stand-in for bench lineups in blowouts, and the coach now plays those lineups for real. Lowered in
  generated games only (.007 to .004). Over four seasons and two seeds: games won by 20+ 18.1% -> 23.2% (real 22.8%),
  average margin 11.9 -> 13.3 (real 13.3), gap between teams 4.5 -> 5.0 points (real 5.9).
- **Rookies on good teams (front offices).** AI coaches on middle and contending teams now bring first-round rookies
  along slowly, as real ones do (top-10 picks on contenders: about +5 minutes over an equal veteran before, +1.7 now,
  real +1.4). Bad teams already played their young players at the real rate.
- **Not fixed: the count of truly bad teams** (still about 2 a season at 25 wins or fewer; real about 5-6). Neither
  change can move it: wins depend on how far apart teams are compared with single-game luck, and both grew together.
  The league's talent also flattens over the seasons (gap 5.5 -> 4.4 in four seasons). Next task proposed in section 5.
- **Both scorecards level:** betting-odds test byte-identical (Brier 0.1943, log loss 0.5734); real-stat report 21/21
  with slightly smaller per-player errors. Full suite on GitHub Actions: see Tests.

## 1. Is it the engine? Season one, real rosters

Method (`scripts/research/s2_margin_shape.py`): every 2025-26 regular-season game, played by Stage 2 on the 2026
offseason rosters with the game's own coach and rotations (the save's path, called generated games), two runs. A
least-squares team rating from each run's results splits each season into **team strength spread** (how far apart the
teams are) and **game swing** (how far single games land from what the two teams' strengths say). The real season is
measured the same way. Reading the ten-season runs' first seasons the same way gives the same picture (strength 4.84 and
4.17, swing 13.4 and 12.9), so this test reproduces the save.

| Generated games, 2026 offseason rosters | Real 2025-26 | Before (.007) | .005 | **.004 (new)** | .003 | .002 | 0 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Team strength spread (points) | 5.90 | 4.76 | 5.16 | **5.44** | 5.71 | 5.94 | 6.54 |
| Game swing around team strength (points) | 14.22 | 12.92 | 13.88 | **14.44** | 14.87 | 15.53 | 16.80 |
| Games won by 20+ | 22.8% | 17.4% | 20.7% | **22.0%** | 24.5% | 27.1% | 30.5% |
| Average final margin | 13.27 | 11.69 | 12.60 | **13.07** | 13.57 | 14.19 | 15.37 |
| Home margin (not fitted) | 1.75 | 1.38 | 1.50 | **1.73** | 2.03 | 2.24 | 2.24 |
| Spread of team wins | 13.6 | 12.2 | 12.0 | 12.3 | 12.6 | 12.5 | 12.6 |

**Cause.** `LOOP["k_lead"]` in `stage2/game.py`: per point of lead (up to 25), the leading team's shots lose .007 of make
log-odds and the trailing team's gain the same. It was fitted in the first possession loop (S2-POSSESSION-LOOP), before
the in-game coach, as "one number standing in for effort, garbage time and urgency". S2-COACH then added real
garbage time to generated games (starters leave for good at the rotation study's per-minute rate for the score and
clock, spot players and reserves come in), fitted to the real study. In generated games both now act on a blowout, so
leads were cut twice. The pull is toward a tied game, not toward the teams' true gap, so it also pulled unequal teams
together over a season (strength 4.8 against a real 5.9).

**Fix.** A second number, `LOOP["k_lead_generated"]` = .004, used when both coaches run the full in-game coach
(generated games). It is fitted to the real game swing (14.2; .004 gives 14.4) and lands the other measures without
aiming at them: 22.0% of games by 20+ (real 22.8%), average margin 13.1 (13.3), home margin 1.73 (1.75). Replayed games
(the betting test, real minutes, the coach keeps to them) and the old rotation keep .007.

**What it does not fix: the spread of wins.** Team wins spread 12.3 after (real 13.6) and the count of teams at 25 wins
or fewer barely moves, because strength and game swing grow together and wins depend on the ratio of the two (real
0.415; before 0.368; after 0.377). In replays with real minutes the ratio is already real (0.414 at .004), so the rest
of the gap is who plays: the AI coaches' rotations on the 2026 rosters against real teams' deployment (part 2).

**Replays are also a bit tight (not changed).** At .007 the replayed season follows the market's spreads at 0.89 points
per market point (1.00 at .004) and swings 13.3 around the market line (real 14.1, which includes the market's own
miss). But the betting test scores win probabilities, and the engine was found over-confident before (log-odds spread
1.28 against the market's 1.07), so a smaller number there may cost Brier. Worth one paired betting-test run as a
follow-up; left alone here so the betting test cannot get worse.

## 2. Both scorecards

- **Betting-odds test** (`validate-season-probabilities --engine stage2 --runs 40 --limit 300`, the S2-LATER-STAR-LINES
  setting): byte-identical before (main at 6d655c9f) and after. Brier 0.1943, log loss 0.5734 (market 0.2077 / 0.5977
  on these games), spread miss 4.17, totals miss 5.71. Also checked: every 2025-26 replayed game (1,231 x 2 runs)
  scores the same before and after.
- **Real-stat targets** (`calibration_report.py --engine stage2 --games 1230`, generated games): 21/21 league measures
  in range before and after. Per-player average miss: points per 36 2.23 -> 2.12, field-goal attempts 1.54 -> 1.52,
  rebounds 0.70 -> 0.66, assists 0.58 -> 0.57. Box-score texture 2/6 both (judged on seasons, not this mode). Outputs
  `output/s2-squeezed/scorecards/`.
- **Speed:** unchanged (12 ms a game either way).
- **Part 2 (rookie minutes)** does not touch either scorecard: the betting test replays real minutes and the real-stat
  report plays fixed minute plans. Both re-run on the final branch: byte-identical to the engine-fix numbers above.
- **Determinism:** generated Stage 2 games change on purpose (new scores from the same seeds). Replays, today's engine
  and normal play on today's engine are unchanged.

## 3. Multi-season runs (Azure), engine fix only

Four seasons each, Stage 2, Brooklyn as the empty chair (left out of the team numbers), seeds 20261126 (A) and 20261201
(B). Before = the same code with the old number (`scripts/research/s2_loop_override.py k_lead_generated=.007`). Jobs
`sq-before-a/b`, `sq-after-a`, `sq-after-b2`; outputs copied to the main checkout's `output/s2-squeezed/runs/sq-*`. Read with `s2_margin_shape.py seasons`.

| Season | Seed | Strength spread before / after | Game swing | Won by 20+ | Average margin | Wins spread | At 25 wins or fewer |
|---|---|---|---|---|---|---|---|
| 2026-27 | A | 4.60 / 5.56 | 13.5 / 14.7 | 16.7% / 22.4% | 12.0 / 13.4 | 11.6 / 12.8 | 4 / 3 |
| 2027-28 | A | 5.04 / 5.35 | 13.1 / 14.6 | 18.7% / 22.8% | 12.3 / 13.4 | 12.4 / 12.0 | 3 / 3 |
| 2028-29 | A | 4.57 / 4.86 | 13.3 / 15.1 | 19.0% / 24.6% | 12.1 / 13.6 | 10.5 / 11.1 | 2 / 1 |
| 2029-30 | A | 4.88 / 4.56 | 13.4 / 14.9 | 19.1% / 22.6% | 12.1 / 13.1 | 11.8 / 9.1 | 2 / 0 |
| 2026-27 | B | 4.67 / 5.40 | 12.9 / 14.8 | 17.6% / 23.0% | 11.6 / 13.3 | 12.3 / 12.2 | 2 / 4 |
| 2027-28 | B | 4.86 / 4.85 | 12.6 / 14.9 | 17.9% / 21.3% | 11.8 / 13.1 | 11.6 / 10.1 | 3 / 3 |
| 2028-29 | B | 3.79 / 4.94 | 13.0 / 15.1 | 16.9% / 25.9% | 11.6 / 13.7 | 9.7 / 10.3 | 1 / 2 |
| 2029-30 | B | 3.92 / 4.35 | 13.3 / 14.5 | 18.6% / 22.6% | 12.1 / 12.9 | 9.1 / 10.1 | 0 / 1 |
| **Average** | | **4.54 / 4.98** | **13.1 / 14.8** | **18.1% / 23.2%** | **11.9 / 13.3** | **11.1 / 11.0** | **2.1 / 2.1** |
| Real 2025-26 | | 5.90 | 14.2 | 22.8% | 13.3 | 13.6 | 6 |

Reading it: blowouts and the average margin land on the real season in every season of both seeds; the gap between
teams widens by about half a point. The swing of single games is now 0.6 above real in seasons (injuries and rest
nights add variety the season-one test did not have); the blowout share and average margin, which the user sees, are
on target, so the number stays at .004. As predicted in section 1, the spread of wins and the count of truly bad teams
do not move: that is the front-office and deployment side (section 4). The strength spread still drifts down over the
four seasons in both seeds (5.56 to 4.56 and 5.40 to 4.35).

## 4. Front offices and deployment

### What the AI already does right (ten-season runs and the runs above; Brooklyn left out)

- **Trades go the right way.** About 490 trades a seed over ten seasons; a rebuilding team's side lowers its roster
  strength (-0.20 and -0.17 on the AI's own scale), brings in 0.7 picks and sends out 0.4, and sends out more rotation
  minutes than it gets (8.1 vs 4.8; 6.5 vs 4.7). Contenders do the opposite.
- **Labels are right.** At each season's end the worst seven or eight AI teams are labelled rebuilding.
- **Bad teams play their young players** at about the real rate, from season two: young (22 and under) players' share
  of minutes over their share of rotation spots on the six worst teams 1.2-1.4x (real 1.23x). Season one has no such
  lean because real players' carried-over minutes already hold their real coach's choices, and the six worst AI teams
  of 2026-27 simply have few young rotation players (16-28%, against 31% on the real 2025-26 bottom six).
- **Free agency:** rebuilding teams add $11-15M of new salary a summer, about half of it on players 28 and over, about
  what other teams add. No real comparison was built; nothing stands out.

### What was wrong: good teams started rookies

Real 2015-16 to 2025-26 (`data/research/rookie_dev_minutes.json`; minutes a game over a veteran of the same team rank
and impact): first-round picks in their first two seasons get +6.8 on bad teams, +2.2 on middle teams, +1.4 on
contenders. Simulated (`scripts/research/rookie_dev_minutes_sim.py` on these runs' saves at each season's end):

| Top-10 picks, years 1-2 | Bad teams | Middle | Contending |
|---|---:|---:|---:|
| Real | +6.8 | +2.2 | +1.4 |
| Before (three seasons, seed A) | +7.0 | +5.0 | +4.2 |
| Engine fix only (three seasons, seeds A and B) | +6.7 | +4.0 | +5.8 |
| **With the change (three seasons, seeds A and B)** | **+6.8** | **+3.4** | **+1.7** |

By draft band, first-year picks on teams that are not rebuilding (real / before / now): picks 1-10 +1.1 / +5.4 / +2.4;
picks 11-20 -3.5 / +4.9 / +0.7; picks 21-30 -4.8 / -2.2 / -4.0.

**Change** (`save.py`, `VETERAN_TRUST_ROOKIES`, inside `development_minutes_priority`, the same place as the existing
rebuilding-team bonus): a first-round pick on a team labelled peak, entering, exiting or middle loses 5 workload minutes
of coach priority in his first season and 1.5 in his second. Calibrated without simulating: every AI team's rotation
rebuilt on two saved leagues with and without it (about -5.5 / -7 / -2 planned minutes for picks 1-10 / 11-20 / 21-30;
real gaps -4 / -8 / -3). Real players drafted before the save began are untouched (their own minutes already carry
their coach's choice). This is shared save code, so it applies to today's engine as well.

**Effect on the standings: none measurable**, as expected (giving minutes to a veteran of the same impact does not
change a team's strength much):

| Four seasons x two seeds, average | Engine fix only | Engine fix + rookie change | Real |
|---|---:|---:|---:|
| Gap between teams (strength spread) | 4.98 | 4.96 | 5.90 |
| Game swing | 14.8 | 14.8 | 14.2 |
| Won by 20+ | 23.2% | 23.2% | 22.8% |
| Spread of wins | 11.0 | 11.1 | 13.6 |
| Teams at 25 wins or fewer (total over 8 seasons) | 17 | 17 | about 45 (5-6 a season) |

Per season with the change (seed A, then B): strength 5.10 5.66 4.39 4.85 / 5.44 4.84 4.47 4.90; teams at 25 or
fewer 3 2 2 3 / 2 2 2 1. Jobs `sq-part2-a/b` on the engine-fix base plus this change; outputs in
the main checkout's `output/s2-squeezed/runs/sq-part2-*`.

## 5. Why there are still too few bad teams, and what to do next

1. **Wins follow the gap between teams relative to single-game luck.** Real: 5.9 / 14.2 = 0.415. Generated season one
   on the 2026 rosters: 0.377; seasons after the fix: about 0.34 (5.0 / 14.8). Replaying 2025-26 with the real
   minutes gives the real ratio (0.414), so the engine turns rosters into results correctly; the save has less
   difference between rosters than the real league did.
2. **Part of that is the real league's 2025-26 tanking**: real bad teams were bad partly by choice and by injury
   (stars out for the season), which the replay contains and a fresh season on the 2026 rosters does not.
3. **The rest is that the save's talent flattens over the seasons**: the gap between teams falls from 5.4-5.6 in
   season one to 4.4-4.6 by season four on both seeds, with the engine fixed. Trades, labels and deployment look right,
   so the next place to look is where talent is made and spread: draft-lottery prospects' development on bad teams,
   aging of contenders' stars, and how evenly free agents spread.

**Proposed next task:** "Why does the save's talent even out over seasons?" Measure, per season, each team's summed
player value (the AI's own scale) and where its gains and losses come from (draft, development, aging, trades, free
agency), against the real league's year-to-year spread of team quality. No tuning of deployment or ratings to hit a
win count.

## Files

- `src/nba_gm_data/stage2/game.py`: `LOOP["k_lead_generated"]`, `Game.k_lead` (generated vs replayed games).
- `src/nba_gm_data/save.py`: `VETERAN_TRUST_ROOKIES`, `VETERAN_TRUST_PHASES`, `development_minutes_priority`.
- `tests/test_stage2_squeezed_league.py` (2 tests); `tests/test_rookie_season.py` (one test changed, one added).
- `scripts/research/s2_margin_shape.py` (collect / report / seasons), `scripts/research/s2_loop_override.py` (run any
  script with Stage 2 numbers overridden; used for the before runs).

## Tests

- Focused: `tests.test_stage2_squeezed_league`, `tests.test_rookie_season` OK.
- **Full suite on GitHub Actions, final** (branch merged with origin/main at 0ddf21dc; run `s2-squeezed-final`, commit
  beb758e5): 3,317 Python tests, 0 failures, 0 errors, 86 skipped (the usual local-only files); 77 browser test
  files, 0 failed. Result in `output/gh-suite/s2-squeezed-final.md`. (An earlier run after the engine fix alone,
  `s2-squeezed`, also passed: 3,184 tests.)
