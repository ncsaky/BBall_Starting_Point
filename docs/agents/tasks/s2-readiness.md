# S2-READINESS: get Stage 2 ready to be the main engine

Progress: 8/8 - done and merged; waiting for the user's playtest before the default changes

Owner: Claude (coordinator session, worktree `zealous-sammet-f61df1`, branch `claude/stage-2-engine-readiness-8442ea`).
Started 2026-11-29 on the user's go-ahead ("Yes, start it"). The user is ready for Stage 2 to become the main engine;
this pass closes the gaps found in the readiness review first. The default is NOT flipped in this task: the user
playtests on the preview copy, then decides.

## TL;DR (report)
- **Stage 2 is ready for a playtest, not yet switched on.** Five hands-off seasons ran with no crash on either
  engine. Stage 2 stays closer to the real league every season: scoring 112-113 per 100 possessions (real 112.7;
  today's engine 115.4-116.0), effective shooting .544 (real .546; today .56), overtime 4-5% of games (real 4.4%;
  today 2.4-3.3%), 131-161 players with 70+ games (real 117; today 215-236).
- **Three-point slide: about half gone.** Share of shots from three by season .407 / .408 / .401 / .398 / .396
  (before: .407 / .406 / .394 / .389). The cause was not in Stage 2's code: a player's shot habits never changed with
  age, and drafted players copied veterans' habits. Two rules from real data now apply in Stage 2 saves. What is left
  is today's 23-25 year olds, who shoot fewer threes and take more shots as they develop.
- **Also done:** coaches' playoff edge in Stage 2; the engine choice is stored in the save (one line makes Stage 2 the
  default); forecasts corrected to Stage 2's levels (a true Stage 2 forecast is a follow-up); a guard for a
  trade-deadline crash found on the way (today's game too).
- **Open:** Oklahoma City went 76-6 in Stage 2's first season (63-19 on today's engine); the forecast follows Stage
  2's team order only loosely; no in-game control for the engine choice yet.

## To playtest Stage 2
Merged into main and `codex/immersive-franchise-journey` on 2026-11-29 (user: "Yes, merge it"; 140 focused tests pass
on the merged code). The default is still today's engine.

Start the launch entry **`game-stage2`** (port 8768; it sets `NBA_GM_SAVE_ENGINE=stage2` and keeps its saves in
`output/ui-workbench/stage2_saves`, apart from the main game's). The entry lives in the main checkout's local
`.claude/launch.json`, which is not committed. A save created there records Stage 2 and keeps it wherever it is
opened. Checked 2026-11-29: a save made through the New Save screen recorded Stage 2, and a copy of it played a week
(53 games) on Stage 2 with the environment switch off. Do not open main-game saves on that server: the environment
switch wins over a save's own record, so they would play Stage 2 games there.

## Five seasons, both engines (seed 20261125, hands-off Miami; `output/s2r/comparison.md`)

| | Today's engine, seasons 1-5 | Stage 2, seasons 1-5 | Real 2025-26 |
|---|---|---|---|
| Points per 100 possessions | 115.4 115.5 115.7 115.9 116.0 | 112.9 113.4 112.5 112.4 111.8 | 112.7 |
| Share of shots from three | .426 .439 .435 .434 .422 | .407 .408 .401 .398 .396 | .415 |
| Effective shooting | .558 .560 .562 .562 .561 | .544 .545 .544 .544 .543 | .546 |
| Turnovers per 100 | 14.3 14.8 14.9 15.0 14.6 | 13.9 13.7 13.9 13.8 14.0 | 14.1 |
| Assists per 100 | 27.1 27.5 27.5 27.5 27.3 | 26.4 26.6 26.6 26.6 26.5 | 26.1 |
| Games to overtime | 3.3% 2.4% 2.7% 2.5% 2.8% | 3.9% 4.0% 4.7% 5.0% 5.0% | 4.4% |
| Wins by 20 or more | 19.6% 21.8% 21.0% 19.4% 20.9% | 18.5% 17.7% 18.2% 19.8% 15.8% | 22.8% |
| Best record | 63 59 67 61 62 | 76 61 66 59 56 | 64 |
| Spread of team wins | 10.5 11.3 10.2 10.8 12.1 | 11.5 10.4 12.3 11.8 9.9 | 13.6 |
| Players at 34+ minutes | 26 17 25 25 23 | 18 20 17 19 17 | 19 |
| Players with 70+ games | 227 229 236 219 215 | 161 154 148 131 147 | 117 |
| Champion | OKC OKC SAS WAS CHA | OKC TOR OKC NOP GSW | |

Notes: Miami's 5 to 18 wins in later seasons is the runner (a hands-off user team with a fixed nine-man plan and no
staff hires), the same on both engines. Stage 2's scoring eases about a point over five seasons and overtime creeps
up; both are worth watching in a longer run. Month speed is the same on both engines (24 s in season 1, 41-46 s
later; the season loop, not the games).

## Objective
1. Three-point share slides each season in Stage 2 (.405 -> .389 over four seasons; real .415). Find the cause in
   Stage 2's usage and minutes code and fix it.
2. Playoff coaching: today's engine applies the coach's playoff modifier; check whether Stage 2 does, and fix.
3. The engine choice becomes a real setting stored in the save (today's engine stays selectable). The environment
   variable keeps working for research runs.
4. Forecast screens (trade four factors, team strength) should agree with what Stage 2 plays.
5. Five seasons, both engines, on current code (Azure).
6. Full test suite with Stage 2 switched on.

## Boundaries
- Normal play stays on today's engine and byte-identical until the user says to flip the default.
- No rating or input changes (ratings-first rule). Rating questions go in the report.
- Files: `src/nba_gm_data/stage2/`, the engine switch in `sim.py` / `save.py`, `four_factor_projection.py` (Stage 2
  path only), scripts, tests, this file, the board row.

## Findings

### Three-point slide (rules built; check run playing)
Baseline: `output/s2r/base-stage2` (4 seasons, seed 20261125, Miami, code 215b1271, played from a frozen copy of the
code). League three share .407 / .406 / .394 / .389 (real .415). Breakdown: `scripts/research/s2_three_by_age.py`.

**What the breakdown shows**
- The slide is inside every position (C -2.0 points, PF -0.7, SF -0.7, SG -3.5, PG -1.7 from season 1 to 4); the
  position mix barely moves. Generated players match opening-day players of their position except shooting guards
  (.429 vs .473).
- Opening-day players (70% of shots by season 4): their shot-weighted opening-day habit falls .397 -> .385. Habits are
  fixed for a career (`ratings_model.route_trait_deltas`), older players shoot more threes than young ones (habit by
  age: 19-25 about .396, 26-28 .413, 29+ about .425), and shots pass from the old to the young.
- Generated players (30% of shots by season 4; real first-three-season players take 29-32%, so turnover is right)
  shoot .375 against opening-day players' .395. Real newcomers are the other way round: first-three-season players
  shot .398 / .427 / .423 from three in 2023-24 / 2024-25 / 2025-26 against .385 / .415 / .411 for everyone else.
- Also seen, not changed here: even in season 1 Stage 2 gives shooters slightly fewer shots than real life (inside
  every age band the habit weighted by Stage 2's shots is 1-2 points below the habit weighted by real 2025-26 shots),
  which is the league starting at .407 against the real .415. That is the per-player scoring split already on the
  list for the ratings (involvement habit).

**Real evidence for the rules** (`data/research/player_career_stats.json`)
- 1,259 pairs of back-to-back seasons since 2018-19 (250+ shots in each), change in a player's three share less the
  league's change that year, weighted by shots: +0.23 points a year (about 1.6 standard errors from zero). By age:
  19-21 -0.1, 22-23 +0.2, 24-25 +0.4, 26-27 +0.3, 28-29 +0.4, 30-31 -1.0 (91 pairs), 32-34 +1.0, 35+ +1.6; ages 22 and
  up pooled +0.29. The age bands are too noisy to use one by one.
- Newcomers: +1.2 points over everyone else in each of the last three seasons (within position +1.1 on 2025-26).

**Rules built (Stage 2 saves only; today's engine's saves byte-identical)**
- `ratings_model.three_share_shift`: nothing before 22, +0.3 points of three share a year from 22; generated players
  +1.2 points on arrival. Applied on the log-odds scale at the league share, so non-shooters stay non-shooters; the
  other regions keep their proportions. Stored as an input delta (`T02.three`), so the player card shows it and
  Stage 2 uses it. Set in `save.apply_stage2_habit_aging` each time the league is rebuilt from the save.
- Expected from the arithmetic: about half the slide (season 4 near .398). The rest is the opening-day cohort (today's
  23-25 year olds are low on threes and take more shots as they develop), which is the ratings, not a defect.
- Tests: `tests/test_stage2_habit_aging.py` (9).

### Playoff coaching (done)
Stage 2 had no playoff term. Added `stage2/engine.playoff_coach_edge`: half the gap between the two coaches' playoff
modifiers, in points per 100, in the play-in and playoffs only (the value today's engine uses in
`sim.mean_off_rating`). Regular-season games are unchanged (the term is exactly 0.0).

### Engine choice in the save (done)
`sim.save_game_engine(save)`: the environment variable `NBA_GM_SAVE_ENGINE` wins (research runs, playtest servers),
then the save's `meta.game_engine`, then today's engine. A new save records `sim.NEW_SAVE_ENGINE` (or the
environment's choice) only when it is not today's engine, so today's saves are byte-for-byte as before. Making
Stage 2 the main engine is one line: `NEW_SAVE_ENGINE = "stage2"`. No GUI control yet (Codex is in `gui/app.js`).

### Forecast screens (interim correction built; real fix is a follow-up)
`four_factor_projection.py` mirrors today's engine's box-score maths. Against what Stage 2 then played (baseline run,
three seasons, 90 team-seasons, `scripts/research/s2_forecast_check.py`): 2.5 points of eFG% and 3.4 points per 100 too
high, and only a loose match on team order (correlation eFG% .64, turnover % .31, offensive rebound % .74, free-throw
rate .73, offensive rating .46, defensive rating .77; opponents' rebounding and free-throw rate about zero). For Stage
2 saves each number now goes onto the straight line that best predicted Stage 2 (`STAGE2_LINES`); average miss eFG%
.026 -> .008, offensive rating 3.9 -> 2.0. This fixes the level; a trade's projected effect is still only as good as
those correlations. **Follow-up:** Stage 2 needs its own expected box score (a task of its own) before the trade room
shows these numbers.

### Check run and a crash found on the way
`output/s2r/fix1-stage2` (rules on) stopped in February of season 3. Up to there: three share .407 / .4085 / .401
(first half of season 3) against the baseline's .407 / .406 / .395, season 1 identical game for game. About half the
slide gone, as the arithmetic said.

**Crash (today's game too, not Stage 2):** on trade-deadline day the AI trade search stopped the day with
`No pick swap found with id 'ai_pick_swap_...'` (`transactions.normalize_assets`, reached from
`save.late_deadline_trade_pass`). A kept offer that grants a new pick swap is priced again at the end of the search
against the league stored for it; offers changed after first pricing (a salary leg added, a counter, a deal completed
from a near miss) are stored with the plain league, which does not hold the new swap. It did not replay from the save
(two tries, including the runner's exact step), so it depends on trade talks built up earlier in the same process.
Guard added: `transactions.offer_evaluation_league` rebuilds the league from the offer's own pick terms, and
`prepare_retained_offers` drops and counts (`unpriced_swap_offers`) an offer nobody can price. Same behaviour
whenever the swap is found. Tests: `tests/test_offer_evaluation_league.py` (5). Not reproduced, so not proven fixed:
the five-season runs are the check.

### Checks
- **Today's engine unchanged:** one month through the GUI's own advance action (`scripts/check_month_parity.py`,
  scenario nov-inputs, 222 games), this code against commit 215b1271: IDENTICAL, 25.0 s against 24.9 s.
- **Full suite with Stage 2 switched on** (`NBA_GM_SAVE_ENGINE=stage2`, Azure, two workers): 2,847 tests, 0 failures,
  0 errors, 70 skipped, 67 minutes. A first single-process try was killed for memory after 983 tests (none failing).
- **Focused tests** (27 modules: the engine switch, Stage 2, trades, pick terms, forecasts, ratings and development):
  249 tests, all pass after one test was rewritten for the new rule (`tests/test_stage2_seam.py`: only the save's
  recorded engine selects Stage 2, and new saves still record today's).
- **New tests:** `tests/test_stage2_habit_aging.py` (10), `tests/test_offer_evaluation_league.py` (5), four added to
  `tests/test_save_engine_switch.py`.

### Why Oklahoma City went 76-6 in Stage 2's first season (looked into 2026-11-29)
Not one defect. Three things stack; none is a general "top teams too strong" problem (Stage 2's team spread is 0.89
of real; San Antonio, Detroit, New York and Denver come out below their real level).

1. **Both engines rate the 2026-27 Thunder about 2-3 points above the real 2025-26 team.** Net rating against the
   league: real 2025-26 +11.4. Real season replayed with real minutes (`scripts/research/s2_team_replay.py`, every
   game, 4 runs): today's +14.4, Stage 2 +13.3. The game's own rotations on the opening 2026-27 rosters, everyone
   healthy (`--mode sandbox-sim`, 3 runs): today's +13.3, Stage 2 +14.3. Stage 2's save season: +14.9.
2. **Stage 2 does not punish Oklahoma City's injuries; today's engine does.** Holmgren missed 45 games and Jalen
   Williams 23. Stage 2: 41-4 and +11.4 without Holmgren (+19.1 and 35-2 with him), 15-1 with both out. Today's: +6.8
   without Holmgren, +5.8 with both out (its defense does not move at all with who plays: 107.8 to 108.4 in every
   split). The real team supports Stage 2 here: 68-14 with Holmgren missing 50 games in 2024-25, and +11.4 last
   season with Jalen Williams missing most of it.
3. **About four wins of luck.** A +14.9 team wins about 72.

**Where Stage 2 is high on this team** (against the league; real / Stage 2 replay / Stage 2 own rotations):
- Steals per 100: +1.2 / +2.5 / +2.8, while forced turnovers are about right (+2.1 / +2.5 / +3.1). League-wide Stage
  2 spreads team steals 1.3 times as wide as real. A steal starts a fast break 60% of the time, so this is offense too.
- Opponents' three-point %: +0.9 (worse than average) / -1.9 / -2.6 (best in the league). League-wide, Stage 2 gives
  defenses as much spread in opponents' three-point % as real seasons show (1.09 against .96), but follows the real
  order at only .24: most of the real spread is luck, so the engine's steady part is too large. The other way round
  on twos: Stage 2's spread is .56 of real (Oklahoma City -2.6 against a real -5.8). The two roughly cancel for this
  team's defense in the replay (-7.1 against a real -7.9).
- Offensive rebounding: -3.7 / -0.7 / +1.6. The real Thunder choose not to crash. The 2026-27 roster also plays two
  bigs nearly all game (bigs take 40% of its minutes against 25% for the real team: Hartenstein healthy, rookie Aday
  Mara at 24 minutes), which lifts rebounds and free throws. Player free-throw rates themselves are right
  (Gilgeous-Alexander .443 per shot against a real .465).
- Not it: coaching (effects of +/-0.4 points, the same in the save and the replay); the players' defensive numbers
  (the save's rotation is within 0.2 team spreads of the real rotation on each).

**Options:** (a) leave it; (b) one bounded Stage 2 tuning piece on the two league-wide findings (team steal spread;
defenses' hold on opponents' threes against twos), judged on both scorecards; (c) ratings look at prior-based rookie
bigs who get rotation minutes on contenders (Mara), with independent evidence. No rating was changed.

### Run audit notes
The old soak audit reports the same things each season on both engines (known Miami pick protection bug, players "not
rostered" by the audit's own definition, Miami staff slots empty under the hands-off GM, 1-4 award audit issues).

### For the coordinator / next steps
1. **Oklahoma City 76-6 in Stage 2's season 1** (+15.3 a game; real record is 73 wins, today's engine gives 63-19).
   One seed, but the top of the league may be too far ahead in Stage 2; later seasons look normal (61, 66, 59).
2. **Stage 2 forecast:** build Stage 2's own expected box score before the trade room shows forecasts.
3. **Engine choice in the game:** a New Game option or a Settings entry (waits for Codex to leave `gui/app.js`).
4. **Remaining three-point drift** (-0.3 points a season): a ratings question about today's 23-25 year olds and the
   involvement habit, with the per-player scoring split.
5. `scripts/s2_multiseason.py compare` shows one column twice when both runs use the same engine (labels by engine).

## Resume state
- [x] Task file and board row.
- [x] Three-point slide: rules and tests in; partial check run `output/s2r/fix1-stage2` confirms about half the slide gone.
- [x] Playoff coaching (`stage2/engine.py`, test in `tests/test_save_engine_switch.py`).
- [x] Engine choice in the save (`sim.py`, `save.py`, tests; 18 focused tests pass).
- [x] Forecasts: interim correction for Stage 2 saves (`four_factor_projection.py`); follow-up task to propose.
- [x] Five-season run: Stage 2 on the laptop -> `output/s2r/fix2-stage2` (frozen code copy `run-src` in the scratchpad, log `fix2-stage2.log` there); today's engine on Azure job `s2r-current-5` -> `output/s2r/az-current`. Then `scripts/s2_multiseason.py compare output/s2r/az-current output/s2r/fix2-stage2 --out output/s2r/comparison.md` and `s2_three_by_age.py`.
- [x] Full tests with Stage 2 on: 2,847 pass (`output/s2r/suite-stage2b/summary.txt`).
- [x] Report (top of this file). Next: the user's playtest, then `NEW_SAVE_ENGINE = "stage2"` in `sim.py` on their word.
