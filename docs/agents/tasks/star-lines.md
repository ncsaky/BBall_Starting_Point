# STAR-LINES: stars who put up star numbers

Progress: 6/6 - merged

Owner: Claude (coordinator session, worktree `optimistic-elgamal-874c16`, branch `claude/project-priorities-3c0439`).
User, 2026-11-30: "Move on to star stat lines next" (TEN-SEASON-2 finding 1, second in the agreed fix order).

## The fault

Ten hands-off seasons: 6 players at 25+ points in season one against a real 12, falling to 1; 27 at 20+ against 38;
no 10-rebound or 8-assist seasons by the end; the best-rated drafted player never above 24.6 points.

## Trace (all from saved data: every box score of the ten-season run, the real 2025-26 lines, the scorecard)

1. **It is not minutes.** Players at 34+ minutes a game: 15 to 19 a season (real 17). The league's minutes are
   spread like the real league's (top 60 players hold 24.7% of minutes, real 24.5%).
2. **It is not efficiency.** The 30 biggest real scorers shoot as well in season one as in real life (+0.009 true
   shooting).
3. **It is shot volume.** Those 30 take 2.1 fewer shots per 36. Across 242 regulars, shots per 36 in the sim rise
   0.76 for every 1.0 in real life; the 20+ shots-per-36 group goes from 21.1 to 18.3 while low-volume players gain a
   little. Rebounds and assists are flattened the same way (0.85).
4. **The fitted rates are right.** Each player's fitted points per 36 matches his real rate: same spread (5.16
   against 5.19), 0.96 for 1.0. The projection into 2026-27 does not lower stars either (26+ scorers: real 29.3,
   fitted 28.7).
5. **The box score scales them down.** A team's points are shared in proportion to fitted rate times minutes, then
   scaled to what the team scored. In the engine's own same-season test the rotation's fitted scoring adds up to
   about 100% of the team's points, so little is lost (26+ scorers 28.0 real, 26.9 in the box score). **In a live
   season it adds up to 106% in season one and 109 to 110% from season four on**, so everyone is scaled down, and a
   proportional cut takes the most points from the biggest scorers (28.4 fitted, 25.6 in the box score).
6. **Why it adds up to more.** The real 2025-26 league was missing stars for most of the year (Tatum, Haliburton,
   Lillard, Irving) and the sim's 2026-27 has them back, plus a rookie class fitted at 21 to 24 points per 36. Later
   the league fills with made-up players whose fitted rate averages 18.4 to 19.2 per 36 against the 17.4 a league
   of 116-point teams can hold. Rebounds: fitted exceeds actual by 6% in every season checked.
7. **Second effect, later seasons.** The 30 most-played players' fitted rate falls from 23.4 (season one) to about
   20.5: made-up players include fewer extreme scorers than the real league. Not traced further yet.

So the engine hands out a fixed number of points per team and, when the players on the floor are worth more than
that, cuts everyone by the same share. Real teams do not: the offense runs through the best scorer and the shots
that disappear come mostly from the bottom of the rotation.

## What the fitted rates say before any scaling

Fitted rate times the sim's own minutes, season one, players with 50+ games: 11 at 25+ points, 42 at 20+, leader
31.7, tenth 25.2, thirtieth 21.5. Real 2025-26: 13, 38, 33.5, 26.0, 20.8. So the players and the minutes already
describe a real-looking league; the box score's scaling is what turns it into 6 and 27.

## The correction

`sim.shared_scoring_expectations` (used by `distribute_player_lines`), with `SCORING_CUT_POWER = 2.0`:

- When the rates on the floor add up to more than the team scores, each player gives up a number of points per
  minute proportional to (league rate / his rate) squared, sized so the team total comes out exact. A 28-per-36
  scorer gives up about a third of what an average scorer does per minute, a 12-per-36 player about twice as much.
- When they add up to less (a short-handed night), everyone is scaled up in plain proportion, as before.
- Nobody is cut below a quarter of his own rate. No rating changes, no cap, team scores untouched.

Tried and set aside: raising every rate to a power (`SCORING_SHARE_POWER`, left at 1.0). It lifts stars above their
own fitted rate when a team is not over-stocked, so it overshoots the same-season scorecard (1.17 for 1.0 at power
1.3) before it fixes a live season.

**Same-season scorecard** (1,230 replayed 2025-26 games, real minutes; 150 players):

| | Sim points per 1.0 real | Under 14 per 36 (real 12.0) | 14 to 20 (17.2) | 20 to 25 (22.3) | 25+ (28.0) | Mean miss, points per 36 | 40-point games (real 133) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Before | 0.90 | 12.5 | 16.8 | 21.4 | 26.8 | 1.30 | 146 |
| Cut power 2 | 1.01 | 11.8 | 16.8 | 21.9 | 28.1 | 1.36 | 171 |
| Cut power 3 | 1.03 | 11.7 | 16.8 | 22.1 | 28.1 | 1.40 | 173 |

All 21 league metrics stay in band in every row (team totals do not change).

**A live season-one month** (598 team-games), points per 36 by fitted rate: fitted, then the box score before and
after:

| Fitted rate | Players | Fitted | Before | After |
|---|---:|---:|---:|---:|
| 25+ | 27 | 28.4 | 25.6 | 27.6 |
| 20 to 25 | 55 | 22.2 | 20.9 | 21.8 |
| 16 to 20 | 84 | 17.9 | 17.0 | 16.9 |
| 12 to 16 | 84 | 14.2 | 13.5 | 12.7 |
| Under 12 | 13 | 10.9 | 10.8 | 9.1 |

**A full live season one** (every box score; players with 50+ games):

| | Real 2025-26 | Before | Same cut per minute (power 1) | Chosen (power 2) | Stage 2 engine |
|---|---:|---:|---:|---:|---:|
| Players at 25+ points | 13 | 6 | 8 | 9 | 10 |
| Players at 20+ points | 38 | 24 | 31 | 35 | 40 |
| Scoring leader | 33.5 | 29.2 | 30.8 | 31.4 | 34.5 |
| 10th / 30th / 60th scorer | 26.0 / 20.8 / 16.5 | 23.5 / 19.5 / 16.6 | 24.2 / 20.6 / 16.9 | 24.2 / 20.3 / 17.1 | 25.0 / 21.0 / 16.5 |
| Players at 20+ shots per 36 | 14 | 4 | 9 | 9 | 7 |
| 40-point games | 133 | 93 | 120 | 134 | 166 |
| 10-rebound seasons | 8 | 5 | 5 | 6 | 7 |
| 8-assist seasons | 4 | 2 | 2 | 2 | 3 |
| Triple-doubles | 136 | 59 | 60 | 62 | 65 |
| League points per team game | 115.6 | 116.0 | 116.0 | 116.0 | 114.6 |

**The betting-odds test** (`validate-season-probabilities`, 60 runs, 200 games, 40 with market odds): game-level Brier
0.1979 and log loss 0.584 are identical at every setting (team scores do not change). Player points lines (117):

| | Before | Power 1 | Power 2 |
|---|---:|---:|---:|
| Sim minus the market line, all | +0.15 | +0.38 | +0.49 |
| Lines of 24+ points (15) | -1.10 | -0.16 | +0.11 |
| Lines of 18 to 24 (23) | -0.20 | +0.51 | +0.68 |
| Lines under 12 (34) | +1.06 | +0.77 | +0.76 |
| Average miss against the line | 2.37 | 2.49 | 2.56 |

**The trade-off, and the choice.** Power 2 is the better fit to the season (group averages on the scorecard, star
counts, 40-point games on the real number) and takes the bias out of the stars' points lines. It makes single
players a little less exact: the average miss against real per-36 scoring goes from 1.31 to 1.37 and against market
points lines from 2.37 to 2.56 (15 star lines; small sample). Power 1 costs less of that (1.33 and 2.49) and gives
back less (8 and 31). Chosen: 2, because the fault being fixed is the season's star lines.

## Stage 2 does not have this fault

The user has said Stage 2 is the engine that matters from here. It decides who shoots possession by possession
with its own usage rule (`stage2/game.py`, `usage_power` 1.3), so `distribute_player_lines` is not in its path.
Checked directly: the same-season scorecard on Stage 2 gives 25+ scorers 28.0 real against 28.3, and one live Stage 2
season gives the last column above (10 at 25+, 40 at 20+, leader 34.5). The ten-season finding came from today's
engine. What Stage 2 still needs is the later-seasons check (below), which is in the queue as a two-seed ten-season
Stage 2 run once the Azure hours reset.

## Not fixed by this

- **Later seasons.** Made-up players include fewer extreme scorers than the real league (the 30 most-played
  players' fitted rate falls from 23.4 to about 20.5), so even with stars keeping their rate there are fewer star
  lines to keep. That is in how made-up players' habits are generated.
- **Rebounds and assists** are flattened by the same kind of scaling (fitted rebounds exceed the league's actual
  rebounds by 6% in every season). Not changed here.

## Resume state

- 2026-11-30: rule on (`sim.SCORING_CUT_POWER = 2.0`); quick test run passes (2,735); full suite running before the commit. Scripts and data in
  `output/star-lines/` (git-ignored): `decompose.py` and `lines.json` (per-player season lines from every box
  score), `stages.py`, `live_stages.py`, `levels.py`, `excess_by_season.py`, `try_power.py`, `live_power.py`, `almanac_cut.py`, `props_cut.py`, `counts.py`, and the per-player season lines of each trial (`lines_cut0/1/2.json`, `lines_stage2.json`).
- 2026-11-30 (after the laptop crash): full suite rerun: 2,925 tests, one failure, `test_trade_forecasts` (forecast vs
  engine league shooting average 0.503 against a 0.5 limit; 0.352 before). Cause: `four_factor_projection` copied the
  old proportional sharing. It now calls `sim.shared_scoring_expectations`, so the forecast page follows the engine:
  shooting gap 0.457, free-throw-rate gap 0.29 -> 0.04. Forecast-related modules (57 tests) pass. Committed and merged.
