# TEAM-STRENGTH-1202: the computer teams' sense of team strength from what Stage 2 plays, injuries counted

Progress: 4/7 - built (team_strength.py); validating on Stage 2 season copies while the month-speed runs go

Owner: Claude (side session, branch `claude/jovial-moser-a8f35c`). Coordinator reviews and merges.
User approval: answer 8 in `docs/agents/tasks/overnight-questions-2026-12-02.md`.

## Objective
The AI's team strength (`TeamStrategicState.contention_ceiling`, read by labels, windows, trade and signing decisions)
comes from Stage 2's own projection of how a team plays, with each player's availability counted. Validate against
real 2025-26 results (at least as good as today) and Stage 2 season results (better). No rating changes; AI acceptance
rules unchanged except through the strength input; LeBron exception untouched; no added month time.

## Steps
1. Read code; launch Stage 2 data runs with league copies (opening night, Dec, Feb).
2. Measure today's estimate: real 2025-26, Stage 2 seasons; cost per call.
3. Build the new estimate (fast, deterministic, availability counted).
4. Validate (real 2025-26, Stage 2 seasons, Knicks/Golden State/movers, label changes).
5. Speed: a month before/after.
6. Focused tests; short multi-season Stage 2 check on Azure.
7. Commit; full suite on GitHub; report; board row to review.

## Resume state
- Built: `src/nba_gm_data/team_strength.py` (player value fitted to 22,000 Stage 2 games: 1.40 x card offense + 2.02 x
  card defense from skills, -0.159 per year past 30; season strength rates the coach's current minutes with injured
  players back for their share of the season; trade deltas and key-player worth rate the AI's planned rotation).
  Hooked in `transactions.contention_ceiling` / `view_strength` / `_rotation_strength`, `trade_roster.roster_projection`,
  `roster_forecast.ForecastSnapshot` (values, mode), `save.py` (`_trade_planning_save.meta.game_engine`),
  `coach_review` (healthy=True). Tests `tests/test_team_strength.py` (13).
- Data: `output/ts/games.jsonl.gz` (Stage 2 games), `output/ts/fit.json`; scratch probes in the session scratchpad.
- Azure: `tsc-a`/`tsc-b` (old code = baseline, snapshots), `tsm-speed` (month old/new x2).
- Azure jobs `tsc-a` (seed 20261202) and `tsc-b` (seed 20261203): 4 Stage 2 seasons each with
  `scripts/research/team_strength_census.py`; fetch to `output/tsc-a`, `output/tsc-b`.
