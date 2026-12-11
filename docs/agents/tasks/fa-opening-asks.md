# FA-OPENING-ASKS: free agents' opening asks start from real prices; June prices read last season's minutes

Progress: 4/7 - two three-season runs (before and after) on the Azure pool

Owner: Claude (side session, worktree `strange-wilbur-6064ba`, branch `claude/strange-wilbur-6064ba` from `main` at
`61d30478`). Commits on this branch only; not pushed, not merged. The coordinator reviews and merges.

## Objective
The two follow-ups at the end of `docs/agents/tasks/july-rfa-prices.md`:
1. Opening asks in the free-agency room for players ranked 61-450 are a median 1.8-2.3 times what real players of
   their rank, minutes and age signed for, and the 2026 research file's asks are reused in later summers. Start them
   from the same fit (`contract_ai.summer_role_price_millions`) with a modest margin. The top 60, All-NBA-level
   players and the max rules stay as they are.
2. The June re-signing pass prices players by projected minutes, which read 0 for a player injured at the season's end
   (Sabonis $4.2M). Use last season's minutes a game (`contract_ai.last_season_minutes`), as July does.

## Plan
1. Read the June and July task files, the ask code (done).
2. Opening ask: `contract_ai` margin argument, `play.opening_market` / `with_standing_ask`, `summer_plans` (done).
3. June minutes in `save.annotate_star_asks` (done).
4. Tests (`tests/test_fa_opening_asks.py`) and focused tests (done); commit; two Azure runs.
5. Quick suite.
6. Measure: asks by band, signed prices, payroll, open-market spending, unsigned rotation players, stars.
7. Report at the top of this file, board row to review.

## Boundaries
Files: `src/nba_gm_data/contract_ai.py`, `src/nba_gm_data/play.py`, `src/nba_gm_data/summer_plans.py`,
`src/nba_gm_data/save.py` (`annotate_star_asks` only), `tests/test_fa_opening_asks.py` (new), this note, the board row.
Not touched: `max_contracts.py`, the step-down, `cap_rules.py`, option and qualifying-offer decisions
(`offseason_decisions.market_values` keeps the old ask: the opt-out rule was fitted on it), extensions. No rating
changes.

## Resume state
- Measuring scripts (git-ignored): `output/fa-asks/scripts/` (`asks_measure.py`, `july_measure.py`, `outcomes.py`,
  `stars.py`, `drift.py`, `ask_static.py`, `june_static.py`, `fa_asks_extract.py`). Real deals: `output/fa-asks/real_rows.json`.
- Runs: `output/fa-asks/code-before` (main at `61d30478`) and `code-after` (this branch), seed 20261126, the default
  engine, Brooklyn hands-off, three seasons, outputs `output/fa-asks/<run>/{snapshots,final}` (fetched from Azure).
