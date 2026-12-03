# ROOKIE-EVIDENCE-1203: are rookies rated fairly, in this class and in future ones?

Progress: 6/6 - done, full suite before merging

## Summary
- **The real 2026 class is rated fairly.** Only a refresh with games through 2026-12-03 was needed; nobody moved more than 0.8 overall.
- **Made-up and future classes entered too strong** in the first round, by about 0.3-0.6 points per 100 possessions. Fixed in the generator.
- Not run: the two scorecards and a long multi-season simulation.

## Real classes
- Backtest on 518 rookies 2009-2025 (`rookie_backtest_bias.py`): mean miss -0.01; no clear bias by age, usage, production, pick or minutes.
  Older first-rounders are over-rated if anything (-0.30 +- 0.15).
- Weight of real games stays minutes / (minutes + 1500). A first attempt fitted 550 against impact from the same season's games, so the
  same luck sat on both sides. Predicting the NEXT season (`rookie_blend_holdout.py`) gives 1500 (80% range 1200-1800).
- Only the 50 projected 2026 rookies were copied into the tracked inputs (`transplant_inputs.py --draft-year 2026`); a full rebuild also
  shifts veterans. Lendeborg 75.7 -> 75.6 (21 games, 674 minutes, box plus-minus +0.3).

## Made-up and future classes
- `rookie_class_levels.py` compares day-one ability by pick range. The scale was checked on the 2026 class: offset under 0.1.
- Cause: `draft.py` PROFILE_CURRENT was anchored to the 2026 class before that class was re-rated on 2026-11-22, and was never redone.
- Four years on (5 classes x 3 seeds, starter or better / out of the league). Not used to set the new levels:

| Picks | Real | Before | After |
| --- | --- | --- | --- |
| 1-3 | 73% / 7% | 71% / 4% | 71% / 7% |
| 4-10 | 29% / 23% | 64% / 8% | 46% / 13% |
| 11-20 | 10% / 40-50% | 37% / 13% | 25% / 28% |
| 21-30 | 0-10% / 30-60% | 26% / 28% | 12% / 45% |
| 31-60 | 4-7% / 68% | 4% / 60% | 3% / 68% |

- Also fixed: made-up players took their reference ratings from an old unpacked file when one was on disk (`_real_reference_players`);
  they now use the same copy as the league.
- The position-shape table (`PROSPECT_POSITION_SHAPE`) was refitted at the new levels.
- Existing quirk, not new: re-running an already-finished day can move saved coach minutes by up to about 0.25 (also seen with the old
  levels, seed 20). `test_draft_year_gate` allows for it.
