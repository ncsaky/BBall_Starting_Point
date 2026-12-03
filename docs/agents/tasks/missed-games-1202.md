# MISSED-GAMES-1202

Progress: 5/5 - done, at review

## Objective
A: the player card's "games a season expected to be missed" looked too high (20-30 for everyone). Check it against the engine and real data; fix the display if wrong.
B: award-watch races in week one swap leaders too fast; blend in the preseason ranking, fading with games played.

## TL;DR
- The card showed 25-30 games for a typical starter; the season sim actually loses about 22 (mean) / 18-19 (median) for starters, and real all-cause (injury plus rest) is a mean 20 / median 14. The card was too high; fixed (starters now show 22 on average, matching the sim). The engine's injury rate itself is on target (see injury-lengths.md), no retune.
- Award races: preseason ranking now fades out over the first 41 team games.

## Part A findings
- Where: `injury_model.body_risk_map` / `_games_by_part` (player card body map, `expected_games_total`, typical = average rotation player).
- It computed 82 x per-game injury chance x average whole-absence length, as if the player were always available. A hurt player cannot be hurt again, and the figure counts whole absences. Both push it above what the sim loses.
- Numbers (rotation = 15+ projected mpg; starters = 28+ mpg), games per season:
  - Card before: starters mean 30.7 / median 29.2 (p10-p90 21-41); rotation mean 27.4 / median 25.6.
  - Sim (3 one-season health replays, seeds 17/29/41): starters mean 21.8-22.8 / median 18-19 (p10-p90 3-5 to 42-50); rotation mean 16.7-17.3 / median 12-13.
  - Card after: starters mean 22.0 / median 21.5 (p10-p90 17-28); rotation mean 20.2 / median 19.5.
  - Real (docs/agents/tasks/injury-rest.md, all causes incl. rest): 30+ mpg players median 68 games played (14 missed), mean 61.7 (20 missed); 30 best players median 64.5 (17.5 missed), mean 57.3 (25 missed). Games lost to injury a team 187 real vs 187-192 sim (injury-lengths.md).
- Remaining gap: the card is a single average for a player; real seasons are very uneven (median well below the mean, p90 40+), which the card does not show. Not changed.
- Fix: scale each body part's games by the share of the season he is available, 1 / (1 + raw / 82).

## Part B
`dashboard_metrics.py`: `award_preseason_weight` (1.0 at 0 team games, .75 at 7, .5 at 17, .25 at 27, 0 at 41, linear between) and `blend_with_preseason`, applied in `award_watch_payload` and in the previous-week rank used for the arrows. Only the watch list; end-of-season votes untouched.

## Files
src/nba_gm_data/injury_model.py, src/nba_gm_data/dashboard_metrics.py, tests/test_injury_model.py, tests/test_dashboard_metrics.py. Scratch: output/missed/ (copied save, dist.py).

## Tests
tests.test_injury_model (11, OK), tests.test_dashboard_metrics + tests.test_mvp_vote (15, OK). Full suite not run.

## Resume state
Done; nothing pending.
