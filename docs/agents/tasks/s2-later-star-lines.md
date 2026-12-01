# S2-LATER-STAR-LINES: later-season star lines and league habits on Stage 2

Progress: 7/7 - committed on the branch; ready for review

Owner: Claude (side session, branch `claude/s2-later-star-lines-e78a3c`, worktree `s2-later-star-lines-e78a3c`).
Item 1 of the Stage 2 fix order in `ten-season-s2.md` section 4 (recommended; the user had not answered yet).

## TL;DR

- Made-up players were bland: each skill and habit was the average of the 24 most similar real players, so the foul
  magnets, glass crashers and high-usage scorers disappeared as they took over the league.
- Now each made-up player also takes the individual quirks of one similar real player (centred so averages do not
  move). Spread is 2 to 4 times wider; season one and both scorecards are unchanged.
- Five seasons on two seeds: more star seasons (25+ scorers +13%, 10-rebound seasons +26%), free throws hold instead
  of sliding; offensive rebounds still slide because made-up bigs' draft profiles crash less than real bigs (follow-up).

## The fault (from `ten-season-s2.md`)

On Stage 2, seasons one and two look real (11 to 12 players at 25+ points). From season three the star lines thin
out (by seasons six to ten, about 4 players at 25+ against a real 13), and four league habits drift as the league turns
over: free throws per shot 0.275 to 0.245 (real 0.264), fouls per 100 possessions 20.1 to 18.5 (real 19.4), offensive
rebound share 26.2% to 23.9% (real 26.0%), assists per 100 possessions 26.1 to 27.7 (real 26.1). Both seeds agree.

## Trace (no engine change; the two ten-season saves, start and end)

Script and data: `output/s2-later-star-lines/` (`trace.py` reads each player's inputs exactly as Stage 2 reads them;
`compare.py`, `compare2.py`, `compare3.py`; `start_a.json`, `end_a.json`, `end_b.json`).

1. **Not ratings.** The 30 best-rated players at the end of season ten are rated as high as in season one (average
   86.5 and 87.5 against 86.2; tenth best 86.3 and 88.1 against 86.5). Twelve and sixteen of them are made-up players.
2. **Minutes are a small part.** The same top 30 play 30.6 and 31.7 minutes a game against 32.7 and 32.2 in season one.
3. **Shot share is about the same.** Their Stage 2 usage weight averages 0.297 and 0.314 against 0.314; shots per 36
   16.4 against 17.3 to 17.5.
4. **The big drop is free throws.** Free throws per 36 for the top 30: 6.0 in season one, 4.05 and 4.37 in season ten.
   Among players with the highest usage (Stage 2 usage weight 0.32+), free throws per shot: real players in season one
   0.37 and 0.36; made-up players in season ten 0.25 and 0.23. At the same usage, made-up players score 2 to 4 points
   per 36 less than real players did, mostly the missing free throws.
5. **Why: made-up players' skills and habits are averaged.** Every made-up player's input is the weighted average of
   the 24 real players nearest him (ability, the linked part of his draft profile, position), plus a tiny wobble.
   Averaging 24 players keeps the middle and loses the extremes. Same rating band, made-up against real (spread as a
   share of the real spread): foul-drawing craft 26-28%, offensive-rebound technique 42-44%, crashing the offensive
   glass 51-54%, contact seeking 50-59%, shot choice 60-65%, three-point technique 53-56%, assist weight 57-66%.
   Averages are about right; the tails are gone. Real players above 75 foul-drawing craft: 49 on opening day, 7 left
   by season ten. Above 75 offensive-rebound technique: 41, then 13 and 15. Crashers (more than half the time): 86,
   then 33 and 34. Players drawing contact more than half the time: 42, then 14 and 15.
6. **Why that moves league habits.** Fouls, free throws and offensive rebounds come mostly from the extreme players
   (the foul magnets, the bigs who crash), and the engine's foul and rebound chances are curved, so a league of
   average players draws fewer fouls and wins fewer offensive rebounds than a league with the same average and real
   extremes. Assists rise because fewer shots come from players who create for themselves at the line and the rim.
7. **Second, smaller piece: development.** Players who grow into stars gain involvement as their skills grow
   (`ratings_model._involvement_delta`), but contact seeking never changes after the draft (habits are fixed by design)
   and foul-drawing craft grows little. Among season-ten players at 0.30+ usage weight, both real-path and made-up
   players were generated or measured at about 48.5 foul-drawing craft and grew to 52 to 55; season one's real
   high-usage stars sit at 67. So a player who grows into a primary scorer keeps the foul drawing of the role player
   he was. Real careers do the same (see "Development checked" below), so this is not a fault: with real spread in the
   generator, some of the players who become stars will be foul magnets, as in the real league.

## The fix (generator only; no rating moved, no stat pushed)

`input_estimator._generated_definition_inputs`: each made-up player now also takes ONE real "template" player, a
stable weighted draw from the 24 real players nearest his ability, whole draft profile and position, and every input
gets that template's deviation from the template's own neighbours' average (log-odds for grades and habits, log for
mix shares, centimetres for vertical). The centre is the same neighbour average as before, so averages do not move; the
spread, and the way habits go together, come from a real player. The involvement profile tilt is dropped when a
template is present (the template carries it; keeping both gave 2 to 3 times the real number of 35%-usage players).
Fallback to the old wobble when the template has no value for an input. `TEMPLATE_SCALE = 1.0` (0 = old rule).

**Centred (second version).** The first version used the template's raw deviation. The draw favours some real players
over others, so the deviations did not average to zero: on 300 freshly generated prospects, foul-drawing craft came
out +1.1 and contact seeking +0.011 on average, and in the five-season runs made-up rookies took 0.32 free throws per
shot (real players in the same runs 0.27). Now each deviation has the weighted mean deviation of all 24 candidates
subtracted, so a made-up player's expected deviation is exactly zero. On 1,500 generated prospects the averages then
match the old rule (foul-drawing craft 49.6 vs 49.7, contact seeking 0.414 vs 0.412, offensive-rebound technique 52.7
vs 52.4, three-point technique 46.6 vs 46.7) with 2 to 4 times the spread. Involvement is 0.416 against 0.404: that is
the dropped profile tilt; usage is a share within the lineup, so a common shift mostly washes out. Cost: about 7 ms more
per generated player (1,500 prospects: 28 s to 35 s of processor time).

The real league itself says this is the right size: among the 256 real players the generator learns from, the
draft-profile neighbours explain little of the individual spread (three-point technique: 11.2 of 13.0 points of spread
is individual; foul-drawing craft 14.4 of 14.7; offensive-rebound technique 12.0 of 13.9).

**Same made-up players, re-generated (the season-ten saves, development kept):** spread as a share of real at 74+
rating: foul-drawing craft 0.28 to 0.78, offensive-rebound technique 0.44 to 0.81, crashing 0.51 to 0.75, contact
seeking 0.50 to 0.90, shot choice 0.65 to 0.91, three-point technique 0.53 to 0.83, usage 0.67 to 0.84. Still under
real, never over. Players above 75 foul-drawing craft: 25 and 43 (real league 49); above 75 offensive-rebound technique
44 and 42 (real 41); crashers 62 and 59 (real 86); usage weight above 0.35: 7 and 13 (real 12), none above 0.40 (real
none).

Side effect: a single "movement shooter" prospect can now come out a weaker shooter than a single "lead creator", as
happens among real players with those profiles; on average the profile still sets the shape. The game does not show
player archetypes.

## Both scorecards (Stage 2, same-season replays of 2025-26)

Season one has no made-up players, so neither scorecard can move, and neither did: byte-identical output before and
after for `scripts/calibration_report.py --engine stage2 --games 1230` and for `validate-season-probabilities --engine
stage2 --runs 40 --limit 300` (Brier 0.1943, log loss 0.5734, market 0.2077 / 0.5977; 300 games, 89 with market odds).
Outputs in `output/s2-later-star-lines/scorecards/`.

## Before and after (Stage 2, five seasons, two seeds)

Azure jobs `s2lsl-base-a/b` (main at `ddfe4596`), `s2lsl-fix-a/b` (first version) and `s2lsl-fix2-a/b` (centred),
seeds 20261126 (A) and 20261201 (B), `season_almanac_run.py --engine stage2 --no-snapshots --seasons 5`. Table script
`output/s2-later-star-lines/runstats.py`; first-version table `output/s2-later-star-lines/runs_table.md`.

**Season one is byte-identical before and after on both seeds** (no made-up player plays in season one).

First version, seasons two to five (sum over the four seasons, before -> after): 20+ scorers 99 -> 114 (A) and
113 -> 114 (B); 25+ scorers 27 -> 30 and 26 -> 23; 10-rebound seasons 16 -> 24 and 15 -> 21; 40-point games 367 -> 403
and 397 -> 385. Free throws per shot rose instead of sliding: average 0.272 -> 0.277 (A) and 0.270 -> 0.282 (B), one
season at 0.293 (real 0.264). By player group: made-up players 0.27 falling to 0.255 before, 0.27 to 0.32 after; real
players about 0.275 throughout. That overshoot is what the centring fixes.

**Centred version (the one committed), seasons two to five, sum of the four seasons, before -> after** (full
per-season table: `output/s2-later-star-lines/runs_table2.md`):

| | Seed A before | Seed A after | Seed B before | Seed B after |
|---|---:|---:|---:|---:|
| Players at 25+ points | 27 | 32 | 26 | 28 |
| Players at 20+ points | 99 | 99 | 113 | 109 |
| 40-point games | 367 | 416 | 397 | 381 |
| 10-rebound seasons | 16 | 20 | 15 | 19 |
| Triple-doubles | 251 | 261 | 276 | 293 |
| Scoring leader, season five | 28.1 | 31.6 | 27.3 | 30.9 |
| Free throws per shot, season five (season one 0.275, real 0.264) | 0.273 | 0.275 | 0.265 | 0.269 |
| Fouls per 100 possessions, average | 19.95 | 20.13 | 19.80 | 19.93 |
| Offensive-rebound share, average | 25.5% | 25.4% | 25.1% | 25.0% |
| Assists per 100 possessions, average | 26.58 | 26.53 | 26.73 | 26.43 |

Reading it: more star seasons at the top (25+ scorers +13% over both seeds, 10-rebound seasons +26%, the season-five
scoring leader back above 30 on both seeds), 20+ scorers flat. Free throws and fouls hold near the season-one level
instead of sliding, and assists drift up less. Offensive-rebound share does not move: that part is the draft-profile
offset below, not spread. Made-up players' own free throws per shot, seasons two to five: before 0.270 / 0.269 /
0.261 / 0.256 (A) and 0.269 / 0.267 / 0.264 / 0.253 (B); after 0.288 / 0.286 / 0.276 / 0.271 and 0.292 / 0.263 /
0.266 / 0.256 (other players 0.27 to 0.28 throughout). Two seeds and five seasons are noisy, and the before runs here
thin out less in five seasons than the ten-season runs did (code merged since); most of the ten-season slide came in
seasons six to ten, which these runs do not reach.

**Today's engine (Stage 1).** It reads the same inputs, so its later seasons change too (made-up players carry real
spread there as well). Its season one cannot change: `calibration_report.py --engine current --games 1230` is
byte-identical before and after.

## Not fixed here: made-up players' draft profiles sit off real players' by position

The template restores spread around each made-up player's neighbour average. The averages themselves follow his draft
profile (the legacy traits the class generator gives him), and those sit off real players of the same ability and
position (the 297 made-up players of one five-season run, profile trait minus ability, made-up against real):
bigs' offensive rebounding +18 vs +33 and rim protection +22 vs +35, bigs' rim pressure +12 vs +5; wings' offensive
rebounding +6 vs +12; guards' and wings' shooting range +3 to +4 vs +9 to +11; guards' rim protection -19 vs 0. That is
why made-up bigs crash the glass less (offensive-rebound share), why made-up bigs attack the rim more than real bigs,
and part of why the very best made-up players are less foul-heavy than real stars. Fixing it means recalibrating the
talent-model class generator (`draft.diverse_prospect_skills` and its archetype levels) against real players by
position: it changes who prospects are on the draft board, so it is its own task (proposed as a follow-up).

## Development checked: no change needed

Should a player who grows into a bigger role also start drawing more fouls? Real careers say no. In 1,551 pairs of
consecutive real seasons (1,000+ minutes each, `data/research/player_career_stats.json`), the change in a player's
shots per 36 and the change in his free throws per shot are unrelated (correlation 0.03; players who added 2+ shots per
36 gained 0.006 free throws per shot). Measured with possessions used instead, the link looks stronger (0.23), but
that is mechanical: possessions used count free throws. So keeping contact seeking fixed after the draft matches real
players, and real stars' high free-throw rates are who they are, not something their role gives them. Nothing to
change in development; no question for the user.

## Resume state

- 2026-12-01 ~02:30: generator fix in `input_estimator.py`; focused tests pass (`test_input_estimator`,
  `test_rookie_threes`, 75 tests, including two new spread tests that fail on the old rule). Season runner gained
  `--engine` and `--no-snapshots`. Four Azure jobs queued (logs `output/azure-s2lsl-*.log`). The "after" jobs run
  from a frozen copy in the session scratchpad (`fix1`), the "before" jobs from `base`.
- 2026-12-01 ~03:05: both scorecards byte-identical; quick suite passed (2,815 tests, workers 2). Full suite queued
  on Azure (`s2lsl-suite`, one worker, frozen copy `suite` in the scratchpad; log `output/azure-s2lsl-suite.log`).
- 2026-12-01 05:42: full suite passed on Azure (3,005 tests, 0 failures). `s2lsl-fix-a` finished (copied to
  `output/s2-later-star-lines/runs/`); the other three runs still queued. Audit warnings match the ten-season run's.
- 2026-12-01 08:20: before runs and first-version runs done; season one identical; free throws overshot (made-up
  rookies 0.32). Centred the template deviations (expected deviation zero); focused tests pass. Centred runs
  `s2lsl-fix2-a/b` queued from frozen copy `fix2`. Draft-profile offsets by position traced (section above).
- 2026-12-01 10:40: centred runs done (table above); Stage 1 same-season scorecard byte-identical. Quick suite on
  the centred code passed (2,815). Full suite on the centred code running on Azure (`s2lsl-suite2`).
- 2026-12-01 11:05: full suite on the final (centred) code passed on Azure (3,005 tests, 0 failures). Committed on the
  branch; board row set to review. Not merged into main.
