# S2-SQUEEZED-LEAGUE: too few bad teams and too few blowouts in Stage 2

Progress: 4/6 - engine fix in; scorecards and Azure season runs (queued) pending

Owner: Claude Code (side session, branch `claude/s2-squeezed-league-cab0a9`). Started 2026-12-01.

## Objective
Item 2 of the Stage 2 ten-season review (`ten-season-s2.md`, sections 2-4): the league is squeezed toward the middle.
1. Engine: does Stage 2 compress margins between unequal teams? (season one, real rosters)
2. League shape: do AI front offices never strip down to a real tank? (later seasons)

## Boundaries
- Stage 2 engine and coach numbers (`stage2/game.py`, `stage2/coach.py`, `stage2/engine.py`), AI front-office
  behaviour if part 2 needs it. Not the MVP vote or injury model (branch `s2-mvp-injuries`).
- No rating changes. Both scorecards before and after. Speed budget.

## Resume state
- Research script: `scripts/research/s2_margin_shape.py` (collect/report; outputs in `output/s2-squeezed/`).
- Season one from the ten-season runs (seed A / B / real): team strength spread 4.91 / 4.28 / 5.89; game swing around
  team strengths 13.37 / 12.92 / 14.20; 20+ games 18.5% / 15.8% / 22.8%.
- Engine cause found: the score effect `LOOP["k_lead"]` (.007, fitted before the in-game coach) double counts garbage
  time in generated games. Fix: `k_lead_generated` .004 (generated games only); replays unchanged (checked identical on
  all 1,231 games). Commit 972d99fd (WIP) on the branch.
- Azure jobs `sq-before-a/b`, `sq-after-a/b` (4 seasons, Stage 2, seeds 20261126 / 20261201) run from the frozen copy
  `.claude/worktrees/s2-squeezed-frozen` (outputs land in its `output/sq-*`). Logs in `output/s2-squeezed/azure-sq-*.log`.
- Part 2 so far: trades go the right way (rebuilders sell); AI rotations have no youth term for rebuilding teams
  (`save._team_rotation_projection`); young players' minutes are spread across the whole league in later seasons.
