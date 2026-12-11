# JULY-RFA-PRICES: what computer teams pay their own free agents in July, and restricted free agents

Progress: 1/6 - reading the July bidding and restricted free agent code

Owner: Claude (side session, worktree `laughing-germain-36f7a7`, branch `claude/laughing-germain-36f7a7` from `main` at
`50e28ec4`). Commits on this branch only; not pushed, not merged. The coordinator reviews and merges.

## Objective
The two follow-ups of JUNE-RESIGN-PRICES (`docs/agents/tasks/june-resign-prices.md`):
1. July re-signings (a team re-bidding for its own free agent after he reached the market) run above real prices for
   players ranked 61-450. Price them with the same real-data fit as June (rank, minutes, age).
2. Restricted free agents keep the 2026 research file's market figure in later summers. Price them with the same fit,
   for the season, through the qualifying offer's market figure. Keep the restricted free agent rules.

## Boundaries
AI pricing only (the user's team is never limited). No rating changes. Not touched: `max_contracts.py`, the step-down,
`cap_rules.py`. Files: `contract_ai.py`, `save.py`, `play.py` (July bids), `offseason_decisions.py` (restricted free
agents' market figure), new tests, this note, the board row.

## Resume state
- Before run: three seasons, seed 20261126, default engine, Brooklyn hands-off, frozen copy of `50e28ec4` in
  `output/july-rfa/code-before`, Azure job `july-rfa-before` (log `output/july-rfa/before.log`), results to
  `output/july-rfa/code-before/output/july-rfa/before`.
