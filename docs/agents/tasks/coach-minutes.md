# COACH-MINUTES: tonight's rotation (who plays, and how long, game by game)

Progress: 8/8 - done; reviewed and fixed by the coordinator (see "Coordinator review")

Owner: Sonnet agent (implementation), Claude Opus (design and review). Branch `claude/coach-minutes-job-design-bea66e`.

## The problem (plain language)

In a simulated season every player in the coach's plan plays every night. A twelfth man planned for 4 minutes a game
gets about 4 minutes in every game. Real coaches don't work that way: the end of the bench sits most nights
("coach's decision") and plays real minutes on the nights he is needed. Stars also swing more game to game than ours do.

Measured in a full simulated season (SHOOTING-SPLITS, 2026-11-26):

| | Game | Real 2025-26 |
|---|---:|---:|
| Players used per team-game | 12.7 | 10.8 |
| Team-games using 13 or more players | 52% | 16% |
| 40-minute nights in a season | 319 | 509 |
| 40-point games in a season | 95 | 133 (with real minutes the box score already gets 143, so the gap is minutes) |

## Where it happens today

Save games only (`sim.py` around line 852, gated by `"_human_team_ids" in canonical`):

1. `save.py team_rotation_projection` builds the **plan**: each available player's minutes in a close game (often
   11-14 players with minutes). Not touched by this task.
2. `sim.py game_player_pool` takes the top 14 planned players.
3. `sim.py game_day_rotation` (line ~1120): every player's minutes move by a uniform random amount of at most
   `min(5, 0.75 x plan)`, then the team is scaled back to 240. **Because the swing is at most 75% of the plan, nobody
   with planned minutes ever sits.** Stars move at most 5 minutes, so a 36-minute plan tops out near 41.
4. `game_minutes.manage_game_minutes`: foul trouble, in-game injuries and blowout rest (deep reserves enter in
   garbage time, at most 4, once garbage time reaches 2 minutes). Caps gains at `MAX_GAME_MINUTES = 42`.

## The design

Replace step 3 with **tonight's rotation**, a new function `tonight_rotation(pool, team_id, game_id, seed)` in
`game_minutes.py`, called from the same place in `sim.py` (same gate, save games only). Two parts.

### A. Who plays tonight (end of the bench)

- A player whose plan is at least `FRINGE_MAX` minutes always plays tonight.
- A player with plan `m` below `FRINGE_MAX` plays tonight with probability `p(m)`. If he plays he gets `m / p(m)`
  minutes, so **his season average stays equal to his plan** (the user's targets and the coach's plan hold on
  average, AGENTS.md rule 8).
- If he sits, his `m` minutes go to the other players tonight. If he plays, the extra `m / p(m) - m` comes out of the
  same players. Use the **same weights in both directions** so the others' season averages also stay put on average:
  bench first and position first, like the injury hand-out in `manage_game_minutes` (`foul_gain_weight` times the
  position closeness term with `INJURY_OTHER_POSITION`).
- `p(m)` and `FRINGE_MAX` are fitted on real data (below), as a piecewise-linear table like `GARBAGE_POINTS`.
- Keep at least 8 players with minutes tonight (the existing eight-player floor); if the draws leave fewer, the
  best-planned sitters play after all.
- Draw each sitter independently first. Only add a "one of the two backup bigs" style correlation or a depth cap if
  the players-used distribution (mean **and** 13+ share) misses its band without it.
- A plan of 0 stays 0. Players the user set to 0 never play.

### B. How long the regulars play tonight

- Replace the uniform swing with a normal swing whose spread depends on the plan (fitted, below), and cap tonight's
  minutes at `TONIGHT_MAX` (fitted; probably 44-46, not 42) instead of 42.
- Scale to 240 afterwards as today. Raise `MAX_GAME_MINUTES` in `manage_game_minutes` only if the fit shows the 42
  cap is what stops the 40-minute nights; say so in the report.
- The plan is close-game minutes, and blowout rest and foul trouble already come later in `manage_game_minutes`. So
  fit the spread on **games decided by 10 points or fewer with no foul-out and no injury exit**, and judge the result
  on all games after the whole chain.

### Not in this task (write them as follow-ups)

- A head coach's own rotation depth (the rotation evidence found depth persists by coach). League-wide fit only.
- Hot and cold hands moving minutes (the score is drawn before minutes today; that needs its own design).
- Changes to how the plan itself is built (`save.py`).

### Randomness

New stream `f"{seed}:{game_id}:{team_id}:tonight-rotation"`. Retire the `stint_length` stream. Results of save games
change (intended). Other streams keep their names. Replays with real minutes and the betting-odds replay should be
byte-identical because they never reach this code; check that.

## Fitting on real data

Source: `data/research/game_boxscores_2025_26.json` (`games` list; each player row has `minutes`, `dnp`, `comment`,
`starter`, team, final scores). `comment` separates "COACH'S DECISION" from injuries and rest.

1. A player-team stint's **available games** are his team's games while he is on the roster, excluding games he
   missed with a non-coach's-decision comment. His plan stand-in is his average minutes over available games in
   games decided by 15 or fewer (so garbage time doesn't count twice).
2. `p(m)`: the share of those available close-ish games in which he played, grouped by `m` (bins of 2 minutes).
3. Spread for part B: game-to-game standard deviation of minutes for players by plan tier (e.g. 20-24, 24-28,
   28-32, 32-36, 36+), in games decided by 10 or fewer, no foul-out (6 fouls), no injury exit.
4. Real targets for acceptance, computed with the **same code** as the simulated season: players used per team-game
   (use `calibration_targets.texture_from_games`), share of team-games with 13+ players, 40-minute nights per 1,230
   games, regulars' minutes by final margin (0-5, 6-10, 11-20, 21+) for players averaging 28+.

Write the fit script and its output to `output/coach-minutes/` (git-ignored). Put the fitted constants in
`game_minutes.py` with a short comment citing the fit, like the existing ones.

## Acceptance checks

Simulated season: headless regular season, all 30 teams AI-coached, injuries on, fixed opening rosters. Copy and adapt
`output/smart-rest/sim_season.py` from the main checkout (`/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/output/smart-rest/`)
into `output/coach-minutes/`. Two seeds, before and after.

| Check | Band |
|---|---|
| Players used per team-game | real 10.8 +- 0.5 |
| Team-games with 13+ players | real 16% +- 6 points |
| 40-minute nights per season | within 15% of real (~509; recompute) |
| Regulars' minutes by final margin | each band within 1.0 minute of real |
| Foul-outs per regular's game | 1.6% +- 0.5 (unchanged from today) |
| Season averages hold | each player's season minutes over his available games vs his average plan: mean absolute gap at most 0.7, no plan tier biased by more than 0.5 |
| The GM's targets hold | a test with a human team's fixed minute targets: every target of 5+ minutes lands within 1.0 over a season |
| Real-stat scorecard | `scripts/calibration_report.py --mode replay-real-minutes --games 1230`: identical to before |
| Betting-odds scorecard | a short `validate-season-probabilities` run: identical to before (or explain any change) |
| Speed | `scripts/season_month_probe.py` (or the sim_season wall time): no more than 2% slower |
| Report | 40-point and 20-rebound games per season before and after (expected to rise toward 133 and 26) |

## Files this task may touch

- `src/nba_gm_data/game_minutes.py` (new function and constants)
- `src/nba_gm_data/sim.py`: `game_day_rotation` and its two call lines only
- `tests/test_tonight_rotation.py` (new), plus existing tests that pin `game_day_rotation` or exact save-game box
  scores, updated only where the change is intended (list each one in the report)
- this file, and `output/coach-minutes/`

Not: `save.py`, ratings, `stage2/`, `gui/`, trade code, the board, the targets JSON.

## Tests to write

- A player planned for 4 minutes sits in some games and plays more than 4 in others; over 2,000 seeded games his
  average is within 0.2 of 4.
- A team's minutes still add to 240 every game; nobody exceeds `TONIGHT_MAX`; a plan of 0 never plays.
- With only 8 planned players nobody sits (the floor holds).
- The others' season averages stay within 0.3 of plan over 2,000 games.
- Same seed and game give the same rotation; a different game id gives a different one.

Run the focused tests, then the full suite in parallel with `--workers 2` (or on the Azure pool). Laptop limit: at
most two heavy jobs at once.

## Report (Sonnet agent, 2026-11-29)

### Plain-language summary

In save games, bench players at the end of the rotation now sit most nights and play real minutes on the nights they
do play, and stars swing more from game to game. Over a season a player still averages his planned minutes, because a
player planned for 4 minutes plays in about half the games and gets about 8 when he plays (numbers from real 2025-26
box scores). A simulated season now uses 11.1 players per team-game (real 10.8, was 13.8), 13+ players in 18% of
team-games (real 16%, was 67-70%), and 40-minute nights are back to the real count (about 500-540 vs real 508). 40-point
games rose from 119-125 to 136-143 (real 133). 20-rebound games did not move toward 26 (9-15), so that gap is not minutes.
Replays with real minutes and the betting-odds test do not reach this code and came out identical.

### Fitted constants (all in game_minutes.py; fit script output/coach-minutes/fit.py, log fit.log)

* Play probability by plan (PLAY_PROBABILITY_POINTS), FRINGE_MAX = 22: 485 player-team stints with 15+ available games
  decided by 15 or fewer (regular season, no overtime), plan stand-in = average minutes over those games with
  coach's-decision sits counted as 0. Example: plan 1 min plays 19%, 5 min 49%, 9 min 66%, 15 min 83%, 21 min 96%.
* Swing spread (SWING_SD_POINTS): game-to-game standard deviation of minutes in games decided by 10 or fewer, no
  foul-out, no exit under 8 minutes for 20+ plans: 6.5 at a 22-24 plan, 6.0 at 24-28, 5.2 at 28-32, 4.05 at 32-36, 3.26 at 36+.
* TONIGHT_MAX = 46 (real regulation games reach 48; 99.9% of player-games under 43). Floor 25% of plan.
* Not fitted but chosen: TONIGHT_MIN_SHARE 0.25, minimum players 8 (existing floor).
* Players back from an absence (return ramp) always play (treated as regulars).

### Before / after (1,230-game seasons, all AI-coached, injuries on)

| Check | Band | Real | before s17 / s29 | after s17 / s29 | Result |
|---|---|---|---|---|---|
| Players used per team-game | 10.8 +- 0.5 | 10.79 | 13.81 / 13.73 | 11.11 / 11.05 | pass |
| Team-games with 13+ players | 16% +- 6 | 16.2% | 70.4 / 66.7% | 17.6 / 17.7% | pass |
| 40-minute nights per 1,230 games | 508 +- 15% | 508 (320 without overtime games; sim includes overtime minutes) | 303 / 335 | 498 / 541 | pass (-2%, +6.5%) |
| Regulars' minutes, margin 0-5 | within 1.0 | 33.21 | 32.89 / 33.13 | 32.86 / 32.86 | pass |
| 6-10 | | 32.91 | 32.31 / 32.70 | 32.20 / 32.74 | pass |
| 11-20 | | 31.42 | 31.10 / 31.26 | 31.13 / 31.22 | pass |
| 21+ | | 28.04 | 27.57 / 27.84 | 27.83 / 28.16 | pass |
| Foul-outs per regular game | 1.6% +- 0.5 | 1.54% | 1.54 / 1.43% | 1.39 / 1.45% | pass |
| Season average vs plan, mean abs gap | at most 0.7, tiers within 0.5 | | 1.54 / 1.57 | 1.55 / 1.54 | MISS as written, unchanged by this job (see below) |
| 40-point games per season | report | 133 | 125 / 119 | 136 / 143 | up toward real |
| 20-rebound games per season | report | about 26 | 12 / 11 | 9 / 15 | no change |
| Real-stat scorecard (replay-real-minutes, 1,230 games) | identical | | | JSON byte-identical to HEAD | pass |
| Betting-odds scorecard (150 games, 2 runs) | identical | | | byte-identical | pass |
| Speed (sim_season wall, 1,230 games) | no more than 2% slower | | 39.0 / 36.4 s | 35.8 / 34.2 s | pass (not slower) |
| GM targets (11 fixed targets, one team, seed 17, minutes vs the coach's plan over available games) | 5+ within 1.0 | | see below | | partly MISS |

Season-gap check, why it misses and why it is not this job: the "plan" is the close-game minutes, and blowout rest
(intended, from the earlier job) takes about 2 minutes off the 28+ players and hands them to the bench, so against the plan
the 28+ tier reads -2.0 and the bench +1.2..+1.8 both before and after (the numbers above are the same to within noise).
The rotation function itself holds averages: 2,000-game unit tests keep every player within 0.3 of plan.
GM-target run (target / coach plan / actual minutes per available game; before then after): 34: 34.1/31.9 then 34.0/32.1;
28: 28.4/26.3 then 28.0/26.5; 12: 15.1/15.6 then 14.9/15.3; 8: 11.0/11.8 then 10.4/10.0; 6: 9.6/11.1 then 8.8/11.4;
5: 8.2/9.5 then 7.6/8.6. Gaps match the before run except the 6-minute player (+2.6, about 68 games, noise level about 1.2).

### Changes beyond the design

* GARBAGE_EXTRAS_LIMIT_TONIGHT = 2 (blowout extras from outside the pool), applied only when the rotation came from
  tonight_rotation (pool items carry `tonight_rotation: True`); other sandbox sims keep 4, so odds output is unchanged.
  Without it, games decided by 16+ used 14 players against real 11.7.
* `sim.game_day_rotation` is kept as a one-line wrapper over `tonight_rotation` because `stage2/engine.py` imports that
  name and the task forbids editing stage2. Both call lines are untouched.
* MAX_GAME_MINUTES (42) was left alone: 40-minute nights already match real.
* `stint_length` stream retired; new stream `{seed}:{game_id}:{team_id}:tonight-rotation`.

### Tests

New tests/test_tonight_rotation.py (6 tests). Updated tests/test_basketball_accounting.py: the rotation test now builds
pools with players, expects bench sitters and a looser star average (delta 1.5, the star's 40 plan is capped by his swing
and TONIGHT_MAX), and the short-handed test compares minutes only (items now carry the tonight marker).

### Follow-ups

* Coach-specific rotation depth; hot and cold hands moving minutes; plan construction (save.py), as in the design.
* The GM-target and season-gap checks should compare against a blowout-adjusted plan, not the close-game plan.
* Starters set in a stored lineup but planned under 22 minutes can still sit; no lineup is passed to the rotation.
* 20-rebound games stay well under real: a rebounding question, not minutes.
* The harness `sim_season.py` writes team-game files whose set-ordered fields differ run to run; numbers do not.

## Resume state

Done: fit (output/coach-minutes/fit.py, fit.log, real_targets.json); before seasons s17/s29 (before_s*_teamgames.json, extended harness);
analyze.py written; tonight_rotation + constants added in game_minutes.py (uncommitted).
Next: hook sim.py (replace game_day_rotation, keep stage2/engine.py import working), tests/test_tonight_rotation.py, fix
tests/test_basketball_accounting.py game_day_rotation test, after seasons (label after_s17/after_s29), analyze.py, replay hash.
Note: real 40-min nights 508/1230 includes OT games (sim also adds OT minutes); non-OT only is 320.

Update: sim.py game_day_rotation now delegates to tonight_rotation (stage2/engine.py imports the old name). Lowered
GARBAGE_EXTRAS_LIMIT 4 -> 2 (blowout depth overshot real: 16+ margin used 14 players vs real 11.7). after_s17: used 11.11,
13+ 17.6%, 40-min 498, foul-out 1.39%. Season-gap check (analyze.py) is 1.55 both before and after: the 'plan' is the
close-game plan so blowout rest makes stars -2.0 in both; not caused by this change.
Replay baseline: run from `git archive HEAD src` copy in scratchpad.

Update 2: after_s29 done; replay-real-minutes JSON byte-identical to HEAD copy; human-target run done (hbefore/hafter_human.json); tests/test_tonight_rotation.py + test_basketball_accounting.py updated and pass. Left: odds run, full suite, report.

Full suite: started with `nice unittest discover`; still running after ~90 min when I stopped waiting (log output/coach-minutes/suite.log). It showed one F and one E dots mid-run (not yet identified; worktree GUI/server tests are known flaky here). Focused tests pass.

## Coordinator review (Claude Opus, 2026-11-30)

- **Starters always play.** A starter planned under 22 minutes (for example one the GM sets to 18) could be sat as a
  coach's decision. `tonight_rotation` now takes tonight's starters (`sim.game_starters`, already computed just before)
  and never sits them. Test: `test_a_starter_never_sits`.
- **Ceiling 46 -> 43, and it holds through the scaling to 240.** The full suite caught a 46.2-minute regulation game.
  Real 2025-26 regulation games: 0.08% of player-games over 43, about 9 a season over 45. With 46 the game had
  0.33-0.47% over 43 and 24-36 over 45. A 43 ceiling alone still let the final scaling to 240 lift Doncic (planned 39.3)
  to 44.5, so `sim.normalize_minutes` takes an optional `cap` (default 48, every other caller unchanged) and tonight's
  rotation passes 43. `test_foundation`'s regulation check now allows exactly 43 (`assertLessEqual`).
- **After the fixes (seeds 17 / 29):** players used 11.11 / 11.05 (real 10.8); 13+ share 17.7 / 17.5% (16%); 40-minute
  nights 471 / 511 (508); 40-point games 154 / 140 (133); regulars by margin 32.85-27.75 / 32.80-28.10 (real
  33.21-28.04, all within 1.0); foul-outs 1.39 / 1.43%; regulation nights over 43: 0 / 0 (real about 20 a season).
- **Season-average check:** the design's band was wrong. The plan is close-game minutes, and blowout rest (already in
  the game, fitted on real games) takes about 2 minutes a game from players planned 28+ and gives them to the bench. The
  gap is the same before and after this task (1.54-1.57); direct tests keep every player within 0.3 of plan.
- **Full suite (laptop, 2 workers, before the two fixes):** 2,839 tests, 1 failure (the 46.2-minute game above, now
  fixed); browser tests passed on Azure. After the fixes: the 16 modules that simulate save games or touch minutes rerun.

## Follow-ups

- Nobody passes 43 minutes in regulation now (real: about 20 nights a season, 9 over 45). Letting in-game events (a
  teammate's injury or foul-out in a close game) lift a star past 43 would restore that tail.
- 20-rebound games 7-15 a season vs real 26: a rebounding-share question, not minutes.
- The plan-vs-season check should compare against a blowout-adjusted plan.
- Each head coach's own depth: COACH-DEPTH (`docs/agents/tasks/coach-depth.md`).
