# MINUTES-CENTRE-1202: who plays centre, and fewer 34+ minute players, in later Stage 2 seasons

Progress: 5/7 - both fixes built and tested; before/after runs, coach check and scorecards on Azure

Owner: Claude (side session, branch `claude/exciting-maxwell-f5d86a`). Do not merge; the coordinator reviews.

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
