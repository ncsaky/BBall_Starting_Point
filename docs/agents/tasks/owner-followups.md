# OWNER-FOLLOWUPS: the user's follow-ups to the owner, job and reputation feature

Progress: 1/8 - reading the feature and starting the research

Owner: Claude (side session, branch `claude/owner-followups-e90bed`). Started 2026-12-01 from the user's answers to
item 11 in `overnight-questions-2026-12-01.md`. Stage 2 saves only. Not merged; the coordinator reviews.

## Objective

1. (11b) Remove the press conference feature for now.
2. (11b) Relabel the owner meter; propose grounded starting values (flagged for the user).
3. (11d) Real start years for Koby Altman, Lawrence Frank and Tim Connelly.
4. (11e) Rare in-season firings of AI general managers, calibrated to real front-office changes (rate, timing and
   tenure spread), measured with a multi-season run on the Azure pool.

## Boundaries

- `owner.py`, `general_managers.py`, `job_market.py`, `save.py` (press-conference gates, meter start), `app_actions.py`
  (settings), `gui/home-front.js`, `gui/app-season-cards.js`, `gui/app-league-modals.js`, `gui/app-modal.js`,
  `gui/executives.js`, tests, `scripts/probe_gm_turnover.py`, `data/research/front_office_*`.
- Not the new-save screen (a parallel chat unhides its fields), beyond the meter's name if it names it.

## Steps

1. Read the feature, start the research.
2. Remove press conferences.
3. Relabel the meter; starting values.
4. Start years.
5. Research numbers (real changes per season, in-season share, tenures).
6. In-season firings; calibrate offline.
7. Multi-season Stage 2 run on Azure; sim against real.
8. Tests, GUI check, report, board row.

## Resume state

- 2026-12-01: started. Research subagent building `data/research/front_office_changes_2006_2026.csv`.
