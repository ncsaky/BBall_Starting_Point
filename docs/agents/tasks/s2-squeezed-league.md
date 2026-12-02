# S2-SQUEEZED-LEAGUE: too few bad teams and too few blowouts in Stage 2

Progress: 5/6 - engine fix done and scored; waiting for the Azure season runs (queued behind other chats' jobs)

Owner: Claude Code (side session, branch `claude/s2-squeezed-league-cab0a9`). Started 2026-12-01.

## TL;DR

- **Engine (fixed):** one Stage 2 number, the "score effect" (a leading team's shots get a little harder as the lead
  grows), was counting garbage time twice in the save's games. It was set before Stage 2 had an in-game coach, to stand
  in for bench lineups in blowouts; the coach now plays those bench lineups for real. Lowering it in generated games
  only (.007 to .004) puts blowouts, average margins and the spread of team strength back near the real season.
- **Both scorecards:** the betting-odds test is byte-identical (replayed games keep the old number); the real-stat
  report stays 21 of 21 in range, with per-player errors slightly smaller.
- **Front offices (diagnosed, not changed):** AI trades already move the right way (rebuilding teams sell, contenders
  buy). What is missing is deployment: real bad teams give 37% of their minutes to players 22 or younger, AI
  rotations have no youth term, and young players' minutes are spread evenly across the league in later seasons.
  Proposed as its own task (below).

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
- **Determinism:** generated Stage 2 games change on purpose (new scores from the same seeds). Replays, today's engine
  and normal play on today's engine are unchanged.

## 3. Multi-season runs (Azure)

_Pending: jobs `sq-before-a/b` (old number via `scripts/research/s2_loop_override.py k_lead_generated=.007`) and
`sq-after-a/b`, four seasons, Stage 2, seeds 20261126 / 20261201, Brooklyn as the empty chair._

## 4. Front offices: do bad teams strip down? (diagnosis)

From the ten-season Stage 2 runs (`output/s2-ten-1201a/`, `...b/`; Brooklyn left out):

- **The squeeze is mostly there from season one.** Team strength spread by season: seed A 4.84, 4.99, 4.60, then
  3.9-4.1 from season four; seed B 4.17, 3.88, 4.45, then 3.6-4.3. So front offices narrow the league a little in one
  seed (about 0.8 points) and not in the other; the engine part above is larger.
- **Trades go the right way.** Over ten seasons (about 490 trades a seed), a rebuilding team's side of a trade lowers
  its roster strength (-0.20 and -0.17 on the AI's own scale), brings in 0.7 picks and sends out 0.4, and sends out
  more rotation minutes than it gets (8.1 vs 4.8; 6.5 vs 4.7). Contenders ("peak") do the opposite.
- **Deployment does not.** Real 2025-26: the six worst teams gave 37% of their minutes to players 22 or younger
  (middle teams 17%, the best six 13%). Simulated: season one's six worst AI teams 25-28%; later seasons 25-39%, but
  middle teams 20-34% and the best six 15-38%, so youth is spread across the whole league instead of concentrated on
  bad teams. AI rotations (`save._team_rotation_projection`) rank players by baseline minutes and overall with an
  age-32+ penalty; nothing gives a rebuilding team's young players minutes over its veterans.
- **Free agency** was not traced here.

**Proposed next task (not built):** (a) rebuilding AI teams play their young players: a youth term in the AI rotation
for teams whose window label is rebuilding, sized from the real 37% / 17% / 13% split; this is shared save code, so
it also changes today's engine. (b) Check why the best AI teams play so many 22-and-unders in later seasons (made-up
draftees good too early, or contenders collecting young talent). Judge both on the spread of team wins and teams at 25
wins or fewer over five seasons.

## Files

- `src/nba_gm_data/stage2/game.py`: `LOOP["k_lead_generated"]`, `Game.k_lead` (generated vs replayed games).
- `tests/test_stage2_squeezed_league.py` (2 tests).
- `scripts/research/s2_margin_shape.py` (collect / report / seasons), `scripts/research/s2_loop_override.py` (run any
  script with Stage 2 numbers overridden; used for the before runs).

## Tests

- Focused: `tests.test_stage2_squeezed_league` OK.
- **Full suite on GitHub Actions** (branch merged with origin/main at 38c4850f, where Stage 2 is the default engine;
  run `s2-squeezed`, commit 99b0e638): 3,184 Python tests, 0 failures, 0 errors, 86 skipped (the usual local-only
  files); 75 browser test files, 0 failed. Result in `output/gh-suite/s2-squeezed.md`.
