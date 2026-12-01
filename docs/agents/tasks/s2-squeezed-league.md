# S2-SQUEEZED-LEAGUE: too few bad teams and too few blowouts in Stage 2

Progress: 2/6 - measuring what squeezes season one (engine part)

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
