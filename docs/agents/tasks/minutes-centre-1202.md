# MINUTES-CENTRE-1202: who plays centre, and fewer 34+ minute players, in later Stage 2 seasons

Progress: 7/7 - done; report written, board row set to review

Owner: Claude (side session, branch `claude/exciting-maxwell-f5d86a`). Do not merge; the coordinator reviews.

## TL;DR

- **Fewer 34+ minute players: fixed at the cause.** In a game, the coach gave the long "star" shifts only to high
  scorers. A heavy-minutes starter who isn't one (most often a drafted, made-up player as the league turns over) sat
  more and fell 3.5 minutes short of a 34+ minute plan (stars 2.3). Real play-by-play shows heavy-minutes starters stay
  out longer whatever they score, so shift length now follows each starter's planned minutes. 34+ minute players,
  seasons 2-8: 10.4 -> 14.9 and 10.7 -> 12.4 a season (real 19); season one 11 -> 14 and 15 -> 17.
- **Who plays centre: fixed in the AI coach's plan.** Once real players' minutes history fades (four seasons in), the
  coach ranked players by overall, shot creation and stamina, which put centres behind guards of the same overall.
  Some teams ended up with almost no centre minutes and others with two centres together. The coach now keeps a team's
  planned centre minutes near the real range. Floor time with no centre, seasons 2-8: 33% -> 27% and 31% -> 26%
  (season one 25-29%); the bottom tenth of teams play 27-28 centre minutes a game instead of 19-24 (real 21).
- Both scorecards level or slightly better; full suite passed; no speed cost. No player's rating changed.

## What I measured

A research hook (`scripts/research/s2_centre_minutes.py`) on every Stage 2 game records, from the in-game coach's
lineup log, each five's tallest player (the de-facto centre) and how many listed centres it holds, and each player's
planned and actual minutes. Eight-season runs on Azure, two seeds (A 20261126, B 20261201), team BKN hands-off, before
(main at 4aba5a7f) and after (both fixes). Data: `output/minutes-centre-1202/` in the main checkout
(`centre_minutes_report.md`, `league_by_season.md`, `runs/`, `scorecards/`).

## 1. Who ends up playing centre

**What was wrong.** The size and skills of whoever plays centre hold up well in every season: the tallest player on
the floor averages 82.7-83.2 inches, with steady offensive-rebound technique, crash habit and rim protection. Made-up
players are drafted in the right position mix (17% centres, like real rosters), and made-up centres are as good
overall as other made-up players. The problem is how centre minutes are spread across teams:

- Real 2025-26 box scores: teams average 41.2 listed-centre minutes a game; middle half of teams 37-49; 10th-90th
  percentile 21-58 (absences included).
- Before, seasons 2-8: bottom tenth of teams 19-24 centre minutes, top tenth 75-79. A third of floor time had no
  listed centre (season one 28-29%). In the season-ten saves of yesterday's runs, a quarter of teams planned under
  8-13 centre minutes.
- Cause: the AI coach's order is a player's real minutes history (fading by a quarter a season) plus .35 x overall +
  .26 x shot creation + .48 x stamina. Centres score 10-20 points lower on creation, so once the history has faded
  they sit behind guards of the same or lower overall (one team played a 63-overall centre 5 minutes behind 54-65
  guards). Fitting real 2025-26 minutes shows ratings alone can't place centres: at equal overall, real centres play
  about 4 minutes less because only one plays at a time. The coach needs to plan by position.

**Fix** (`save.balance_centre_minutes`, called from `ai_coach_workloads` in the monthly AI reassessment only):

- If the plan gives the team's listed centres fewer than 30 or more than 52 minutes, the coach moves them up (or
  down) his order one place at a time until they are inside.
- A centre passes only non-centres who are at most 8 overall points better (a stand-in number).
- The better centre goes first, and the team's best centre is never cut.
- The 30-52 band is the planned (healthy) range; real teams' middle half is 37-49 with absences.

**Before and after, seasons 2-8 averaged (season one in brackets):**

| | Real 2025-26 | Before A | After A | Before B | After B |
|---|---:|---:|---:|---:|---:|
| Floor time with no listed centre | - | 33% (29%) | 27% (25%) | 31% (28%) | 26% (26%) |
| Floor time with two or more | - | 21% | 21% | 23% | 20% |
| Team centre minutes, mean | 41.2 | 44.0 | 46.3 | 46.5 | 46.3 |
| ... bottom tenth of teams | 20.8 | 18.7 | 27.5 | 23.7 | 27.4 |
| ... bottom quarter | 37.3 | 30.3 | 34.3 | 31.5 | 34.2 |
| ... top quarter | 48.5 | 57.0 | 57.1 | 59.5 | 55.5 |
| ... top tenth | 57.9 | 75.0 | 69.4 | 78.6 | 70.5 |
| Height of the tallest player on the floor (in) | - | 82.9 | 83.1 | 83.0 | 83.1 |

The bottom of the range is fixed. The top is better but still above real: some AI rosters carry 5-7 listed centres
over a season, and with that many decent centres the coach has no one within 8 overall points to play instead. That
is roster building by the AI front offices, not the coach (follow-up below). Offensive-rebound share, seasons 2-8:
25.4% -> 25.6% (A) and 25.3% -> 25.3% (B), real 26.0%; 10-rebound seasons 22 -> 33 and 24 -> 35 over the seven seasons.

## 2. Fewer players at 34+ minutes

**What was wrong.** The hook shows each team's leader is planned for about 35.5-36 minutes in every season. The coach
did not plan less; the minutes were lost during games. Made-up leaders lost more: planned 34.2-35.1 and played
32.1-32.7, against real leaders' 35.9-36.2 planned and about 34.0 played (season three). The in-game coach gives the
"star" rhythm (stints of about 9.5 minutes, short rests) only to starters planned 30+ minutes with usage .27+ (about
22 points a game); everyone else gets the starter rhythm (about 7.5-minute stints). Players planned for 34+ minutes:

| Coach's rhythm | Planned | Played | Short by |
|---|---:|---:|---:|
| Star (real players) | 36.3 | 33.9 | 2.4 |
| Star (made-up) | 35.1 | 32.9 | 2.2 |
| Starter (real) | 35.6 | 31.9 | 3.7 |
| Starter (made-up) | 35.2 | 31.9 | 3.3 |

Real or made-up makes no difference once the rhythm is fixed. Made-up leaders score less and get the star rhythm in
27-68% of their games (real leaders 78-86%), so the 34+ count falls as they take over. Conditioning is not the main
cause: made-up leaders' conditioning is about 2 points lower, worth well under a minute, which is why yesterday's
"conditioning follows workload" try did not help.

**Fix** (`stage2/coach.py`, COACH `k_load` .65, `load_ref_starter` 29.8, `load_ref_star` 34.5): a starter's or star's
typical stint scales with tonight's planned minutes, centred on the role's real average, so the fitted role stints keep
their means. Evidence, the real 2023-26 play-by-play study: starters averaging 32+ minutes stay out 482 s on their first
stint against 438 s for other starters (32.3 against 28.0 minutes that night), elasticity .63-.67 across rest days;
stars .6-.8. Worked out once per player per game (game speed unchanged, 16.6 ms a game).

**One-season check against the real rotation study** (real rosters, seed 17; `scorecards/coach_check_report.txt`):

| | Real 2025-26 | Before | After |
|---|---:|---:|---:|
| Players at 34+ minutes per team | 0.6 | 0.4 | 0.6 |
| Players at 36+ per team | 0.1 | 0.03 | 0.07 |
| Top-30 players' minutes | 34.6 | 33.9 | 34.35 |
| Star stint, mean (s) | 586 | 550 | 564 |
| Star first stint, mean (s) | 543 | 538 | 548 |
| Starter stint, mean (s) | 465 | 441 | 442 |
| Players used (1+ minute) | 10.8 | 11.1 | 11.0 |

Rests, minutes by quarter, close finishes, garbage time and foul-outs are all within a few seconds or hundredths of
before.

**Before and after by season** (34+ minute players, 20+ games; real 19):

| Season | Before A | After A | Before B | After B |
|---|---:|---:|---:|---:|
| 2026-27 | 11 | 14 | 15 | 17 |
| 2027-28 | 17 | 18 | 15 | 20 |
| 2028-29 | 14 | 13 | 14 | 11 |
| 2029-30 | 11 | 15 | 12 | 13 |
| 2030-31 | 8 | 17 | 9 | 14 |
| 2031-32 | 5 | 9 | 9 | 12 |
| 2032-33 | 9 | 17 | 11 | 11 |
| 2033-34 | 9 | 15 | 5 | 6 |
| Seasons 2-8 average | 10.4 | 14.9 | 10.7 | 12.4 |

Team leaders' minutes, seasons 2-8: 33.3 -> 33.8 (A), 33.3 -> 33.6 (B); real 33.8. Over the seven seasons, 25+ point
scorers 34 -> 38 (A) and 39 -> 42 (B); 20+ point scorers 165 -> 177 and 176 -> 186. Points a game, assists and fouls
unchanged within noise. The count still drifts down in the last seasons (seed B season eight: 6), as season-to-season
swings of 5-20 are normal within one run. Seed A holds up better than seed B.

## 3. Both scorecards (local, niced; same commands as the overnight chat)

- Real-stat report (Stage 2, 1,230 games): 21/21 league metrics in band before and after. Most moved slightly closer:
  fouls per 100 20.06 -> 19.85 (target 19.37), free throws per 100 23.8 -> 23.7 (22.9). Three-point percentage .357 ->
  .356 (.360). Player per-36 averages: biases slightly smaller (points -1.43 -> -1.34) and average misses within a
  tenth (points 2.12 -> 2.22). Box-score texture 2/6 in band both times (sandbox games use flat projected minutes).
- Betting-odds test (Stage 2, 40 runs x 300 replayed games, 89 with market odds): Brier .1943 -> .1932, log loss
  .5734 -> .5654 (market .2077 / .5977); spread error against the market 4.17 -> 4.01 points, total 5.71 -> 5.51. The
  before numbers match the overnight chat's exactly. Replayed games keep real minutes; the change is when players sit.

## 4. Tests

- New: `tests/test_centre_minutes.py` (7 tests: no centres unchanged, centres moved into the band, a much weaker
  centre not forced in, the better centre first, too many centre minutes cut with the best centre kept, a plan inside
  the band untouched, listed centres passed through).
- Added to `tests/test_stage2_coach.py`: starters' and stars' stints follow tonight's plan.
- Focused locally: `test_centre_minutes`, `test_ai_roles`, `test_stage2_coach`, `test_coach_depth`,
  `test_advance_runtime_reuse`, `test_month_speed_2_exact`, `test_sim_speed_2`, `test_released_fa_opportunity`,
  `test_roster_retention`: all pass.
- **Full suite on GitHub Actions (commit 9bbd53cb): 3,400 tests, 0 failures, 0 errors, 86 skipped; 77 browser test
  files, 0 failed.** The later commit only adds a report table to the research script.

## Overlaps with today's other chats

- Speed: no cost. The centre step runs in the monthly AI reassessment, about 0.1 s for 30 teams; the stint factor is
  worked out once per player per game. Eight-season runs took the same time before and after (3.2-3.3 hours).
- Team strength and talent flow: the coach's plan now gives centres more minutes on teams with few good guards. Any
  AI team-strength estimate built from planned minutes moves a little.
- Results change for the same seed in every Stage 2 game (generated and replayed), because players sit at different
  times.

## Left for the coordinator

- Follow-up (AI front offices): some AI rosters carry 5-7 listed centres over a season, which keeps the top tenth of
  teams at about 70 centre minutes (real 58). Roster building should weigh position need.
- The 34+ count still sits below real (12-15 against 19) and drifts down by season eight in seed B. The rest of the
  gap is in-game minutes common to real and made-up leaders (planned 35.5-36, played 33.5-34).

## Objective

User's answers 2026-12-02 (`overnight-questions-2026-12-02.md`, item 10): (a) look at who ends up playing centre in
later seasons; (b) fewer players reach 34+ minutes in later seasons (about 17-18 early, 14 later): investigate, probably
worth fixing. Fix causes without changing real players' ratings (rule 1); the coach still decides playing time game by
game around targets (rule 8). Both scorecards level.

## Boundaries

- Measuring tool: `scripts/research/s2_centre_minutes.py` (wraps `season_almanac_run.py`, records per Stage 2 game the
  tallest player of each five on the floor, listed bigs on the floor, and each player's planned vs actual minutes).
- Likely fix sites: `save.py` AI coach minutes (`ai_coach_workloads`, `ai_role_targets`), `draft.py` made-up sizes,
  `stage2/coach.py`. Overlaps today: speed chat (no added per-game cost), team-strength, ratings at the base, talent flow.

## Resume state

- 2026-12-02 ~11:50: before runs on Azure from frozen copy `scratchpad/base` (commit 4aba5a7f): `mc-base-a` (seed
  20261126), `mc-base-b` (seed 20261201), eight seasons, Stage 2, `--no-snapshots`, team BKN; logs
  `output/azure-mc-base-*.log` in the main checkout; results fetched into the frozen copy's `output/`.
- Lead: made-up heights by position (draft.generated_height) run short of real: C 82.0 vs 82.9 in, SF 78 vs 79.1,
  PF 80 vs 80.4, SG 76 vs 76.3, PG 74 vs 74.7.
- 2026-12-02 ~12:00 (centre): yesterday's ten-season saves (`output/s2-ten-1201a/b`): listed centres' share of minutes
  18.5% -> 13.8% by season ten (real 17.7%); per team, real 2025-26 averages 41.2 centre minutes a game (middle half
  37-49), the sim's later seasons spread to a quarter of teams under 20-25 and some over 70. Cause: the AI coach's order
  (`ai_coach_workloads`) = real minutes history (fades by a quarter a season) + .35 overall + .26 creation + .48
  stamina; once the history fades, creation and stamina put centres behind guards of the same overall. Made-up
  position mix is right (17% centres). Fit on real 2025-26: at equal overall, real centres play ~4 minutes less (one on
  the floor at a time), so ratings alone can't place them: the coach needs positional need.
- Fix: `save.balance_centre_minutes` (band `CENTRE_MINUTES_BAND` 30-52 planned minutes, `CENTRE_OVERALL_MARGIN` 8;
  best centre never cut), called from `ai_coach_workloads(centres=...)` (only the monthly reassessment path).
  Season-ten saves re-planned: per-team planned centre minutes p10/p25/p50 4/13/28 -> 25/28/31 and 5/8/27 -> 26/28/31;
  season one 25/31/34 -> 31/33/34. Tests `tests/test_centre_minutes.py`.
- After runs `mc-fixc-a/b` queued on Azure from frozen copy `scratchpad/fixc`.
- 34+ minutes (yesterday's logs): team #1's close-game minutes 35.6-36.0 in season one, ~35.1 later; short nights
  (< 26 min) ~9.7% -> ~11.5%; coaches' star-workload habit keeps its spread (sd 1.43 -> 1.45/1.41). Waiting for the
  hook's planned-vs-actual minutes by season.
- 2026-12-02 ~13:00 (34+ minutes), hook data seasons 1-3: made-up team leaders plan 34.2-35.1 (real 35.9-36.2) and
  play 32.1-32.7 (real 34.0). The in-game coach's "star" rhythm (stints 560 s) needs usage .27+; made-up leaders get it
  in 27-68% of games (real 78-86%) and otherwise the starter rhythm (460 s). Players planned 34+: starter rhythm falls
  3.3-3.7 minutes short, star rhythm 2.2-2.4; real or made-up makes no difference once the role is fixed. Real study
  (schedule_first_stint_seconds): starters averaging 32+ minutes stay out 482 s vs 438 s (32.3 vs 28.0 minutes),
  elasticity .63-.67; stars .6-.8. Fix: `stage2/coach.py` COACH `k_load` .65, `load_ref_starter` 29.8, `load_ref_star`
  34.5 (stints scale with tonight's plan around the role's real average). Test in `tests/test_stage2_coach.py`.
- Azure queue (frozen copy `scratchpad/load` = both fixes): `mc-coachload` (one-season coach check vs the real study,
  k_load 0 vs .65, seeds 17/29; report `output/s2coach/report_load.txt`), `mc-fix-a/b` (eight seasons),
  `mc-sc-fix` (scorecards). Before: `mc-base-a/b`, `mc-sc-base` (frozen `scratchpad/base`). Centre-only runs
  `mc-fixc-*` aborted before starting.
