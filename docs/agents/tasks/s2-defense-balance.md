# S2-DEFENSE-BALANCE: team steals, and defenses' hold on threes against twos (Stage 2)

Progress: 6/6 - done: fitted, checked on both scorecards, Oklahoma City replayed, merged

Owner: Claude (coordinator session, worktree `zealous-sammet-f61df1`, branch `claude/stage-2-engine-readiness-8442ea`).
Started 2026-11-29 on the user's "Yes, tune it", after the look into Oklahoma City's 76-6 Stage 2 season
(`docs/agents/tasks/s2-readiness.md`, section "Why Oklahoma City went 76-6").

## TL;DR
- **Stage 2 defenses now spread out the way real ones do.** How much they hold down threes is now a small, mostly
  luck-driven difference between teams (as in real seasons), how much they hold down twos is a big one, and team steals
  no longer run about 1.4 times as wide as real.
- **Both scorecards held.** Betting test level to slightly better on winners and point spreads, slightly worse on totals,
  all inside the run-to-run swing. Real-stat targets 21 of 21 before and after.
- **Oklahoma City is no weaker overall.** The same save season went 70-12 instead of 76-6, but their scoring margin is
  unchanged (+14.9 per 100). What changed is how they get there: league-average against threes instead of best in the
  league, even stingier on twos (which is what the real Thunder do), and fewer steals.

## Objective
Two league-wide Stage 2 findings from that look, fixed as one bounded piece and judged on both scorecards:
1. **Team steals.** Stage 2 spreads teams' steals about 1.3 times as wide as real, while forced turnovers are about
   right: a good stealing lineup forces more turnovers AND turns more of them into steals.
2. **Threes against twos.** Stage 2 gives defenses as much steady spread in opponents' three-point % as real seasons
   show in total (most of the real spread is luck), and only about half the real spread in opponents' two-point %.

## Boundaries
- Stage 2 only (`src/nba_gm_data/stage2/game.py` settings and the make-chance terms). Today's engine untouched.
- Stage 2's games change on purpose. No rating or input changes. The default engine is not flipped.
- Judged by: teams' real numbers (level, spread, order), the betting test (winners, spreads, totals), the real-stat
  targets (all in range), elite stealers' own numbers, speed.

## Findings

### Real teams: skill against luck (`scripts/research/s2_defense_balance.py real`)
Every 2025-26 game, 30 teams. Each team's season is cut into random halves 300 times; the part of the spread across
teams that repeats between halves is skill, the rest is luck. An engine's own steady spread (what repeats between
independent runs) should match the repeatable part.

| Number | Real spread across teams | Repeatable (skill) | Stage 2 steady spread before |
|---|---|---|---|
| Opponents' three-point % | 0.96 | 0.45 (22% skill) | 1.06 |
| Opponents' two-point % | 2.21 | 2.07 | 1.50 |
| Opponents' effective shooting | 1.50 | 1.34 | 1.43 |
| Forced turnovers per 100 | 1.24 | 1.18 | 1.12 |
| Steals per 100 | 0.83 | 0.77 | 1.07 |
| Steals as a share of forced turnovers | 2.48 | 2.00 | 2.98 |
| Blocks per 100 | 0.61 | 0.56 | 0.65 |
| Defensive rating | 3.39 | 3.16 | 3.51 |

Stage 2 before (4 replays of every game, seed 7001): team net rating slope on real .90, average miss 1.87; Oklahoma
City +14.0 (real +11.4); real top 20 stealers 2.37 per 36 real, 2.34 in Stage 2; 365 players' steals miss .173.

### Controls added (identical games at the old values)
`stage2/game.py` settings: `three_d` and `two_d` (the share of the defense's make terms that reaches three-point and
two-point shots), `steal_credit_pow` (who in the five is credited with a steal), next to the existing
`k_steal_level` (how much a five's steal weight raises the steal share of turnovers).

### Fitted values (now Stage 2's defaults)
`three_d` .42, `two_d` 1.38, `k_steal_level` .5 -> .2, `steal_credit_pow` 1.1. Steady spreads from 4 replays of every
2025-26 game (seed 7001 while fitting, seed 9001 as the fresh check):

| Number | Real repeatable | Before | After (fresh seed) |
|---|---|---|---|
| Opponents' three-point % | 0.45 | 1.06 | 0.46 |
| Opponents' two-point % | 2.07 | 1.50 | 2.14 |
| Opponents' effective shooting | 1.34 | 1.43 | 1.44 |
| Forced turnovers per 100 | 1.18 | 1.12 | 1.13 |
| Steals per 100 | 0.77 | 1.07 | 0.79 |
| Steals as a share of forced turnovers | 2.00 | 2.98 | 1.02 |
| Blocks per 100 | 0.56 | 0.65 | 0.74 |
| Defensive rating | 3.16 | 3.51 | 3.51 |

- Players' steals per 36 (365 players with 500+ real minutes): average miss .173 -> .162, correlation .885 -> .895;
  the real top 20 stealers 2.37 real, 2.34 -> 2.28 in Stage 2.
- The steal share of turnovers now varies less than real (1.02 against 2.00). Real teams' share does vary, but not
  along the players' steal ratings (correlation .4-.6), and tying it to them is what made steals too wide. Left as is.
- Blocks' spread rose a little (0.65 -> 0.74 against 0.56): more two-point misses in front of good rim protection.
  Worth a look next time blocks are touched.
- Team net ratings against real: slope .90 -> .87-.88, average miss about the same (1.87 at seed 7001 before; 1.78-1.83
  with the new shot settings at the same seed; 1.99 at seed 9001).

### Scorecards
**Betting test** (20 runs of every game, 1,018 with market odds; seeds 1001 and 2001 are the ones earlier pieces were
tuned on, 3001 and 4001 are fresh):

| | 1001 | 2001 | 3001 | 4001 | Average |
|---|---|---|---|---|---|
| Winner score (market .1962) | .1975 -> .1995 | .1970 -> .1974 | .1966 -> .1929 | .1964 -> .1958 | .1969 -> .1964 |
| Log loss (market .5740) | .5829 -> .5869 | .5786 -> .5808 | .5812 -> .5710 | .5804 -> .5762 | .5808 -> .5787 |
| Spread miss | 4.19 -> 4.08 | 4.04 -> 4.07 | 4.05 -> 4.07 | 4.21 -> 4.10 | 4.12 -> 4.08 |
| Totals miss | 5.98 -> 5.95 | 5.78 -> 5.90 | 5.96 -> 5.93 | 5.76 -> 5.94 | 5.87 -> 5.93 |

Winners and spreads level or slightly better, totals slightly worse; every move is inside the seed-to-seed swing.
**Real-stat targets** (150 generated games, seed 1): 21 of 21 league numbers in range before and after.
**Tests:** all 109 Stage 2 tests pass (4 new in `tests/test_stage2_defense_balance.py`; `test_stage2_tenth` updated
for the new steal value). Today's engine is not touched.

### Oklahoma City afterwards
Three views, before -> after. The real 2025-26 Thunder were +11.4 per 100 possessions.

| View | Before | After |
|---|---|---|
| The same save season (same seed, Miami save): record | 76-6 | 70-12 |
| The same save season: margin per 100 | +14.9 | +14.95 |
| Healthy 2026-27 rosters, 3 generated seasons: margin against the league | +14.3 | +13.0 |
| Every real 2025-26 game replayed with real minutes | +14.0 | +14.4 |

- **Overall strength did not come down.** The six fewer wins in the save season are luck: the margin behind them is the
  same. Across the three views the change is between -1.3 and +0.4. Both engines still rate this roster 2 to 3 points
  above the real team, as the readiness report found; that is a ratings question, not something this piece touches.
- **The shape is much closer to the real team.** Save season: opponents' three-point % 33.0 (1st) -> 35.1 (16th, the
  league average); opponents' two-point % 51.6 -> 50.3 (still 1st); steals per 100 11.1 -> 10.4 (league 8.2).
  Healthy rosters, against the league (real in brackets): opponents' threes -2.6 -> -0.2 (+0.9), opponents' twos
  -2.6 -> -5.4 (-5.8), steals +2.8 -> +1.9 (+1.2), forced turnovers +3.1 -> +2.7 (+2.1).
- **Why the total did not move:** the real Thunder's edge is on twos, and it is bigger than Stage 2 had it. Taking away
  the three-point edge they should not have had and giving twos their real weight roughly cancel for them.
- **What is still high for them** (healthy rosters, against the league, real in brackets): free-throw tries per shot
  +4.5 (-0.3), offensive rebounding +1.6 (-3.7), blocks +1.9 (+0.6). Today's engine shows the same first two (+4.0 and
  +0.7), so they come from the ratings both engines share.
- The season audit listed the same bookkeeping notes as every earlier run (unassigned inactive players, one award
  note). Nothing new, no crash.

## Resume state
- [x] Task file and board row.
- [x] Real targets (split-half: skill against luck).
- [x] Controls added (identical games at the old values). First try three_d .42, two_d 1.38, k_steal_level .34: threes .44, twos 2.02, steals .93 (still wide), top 20 stealers 2.30.
- [x] Fit on replayed seasons.
- [x] Scorecards and player steals.
- [x] Oklahoma City replayed (save season and healthy rosters).
- [x] Tests, report, commit.
