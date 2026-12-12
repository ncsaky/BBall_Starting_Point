# CONTRACT-TERM-GUESS: the contract model's own guess at a deal's length

Progress: 1/7 - reading the code paths the term guess feeds

Owner: Claude (side session, worktree `musing-morse-f5a86f`, branch `claude/musing-morse-f5a86f`). Commits on this
branch only; not pushed, not merged. The coordinator merges.

## Objective
The follow-up named at the end of `docs/agents/tasks/fa-contract-years.md`. `contract_ai.model_term_guess`, the
length the contract model prices an unresearched rotation or depth player at (`free_agent_salary_fit_millions`),
still uses the old fixed-dollar rule (a two-year price of $18M+: 4 years, $8M+: 3, else 2). Make it consistent with
the real-deal years fit (`CONTRACT_YEARS_FIT`), check what moves downstream against real data (extension prices,
player-option opt-outs, team and rookie options, qualifying offers, open-market values), and refit or re-anchor
anything fitted on the old figures. Keep the old guess where the evidence says it is better.

## Boundaries
- Mine: `contract_ai.py` (`model_term_guess`, `free_agent_salary_fit_millions`, whatever is re-anchored there),
  `offseason_decisions.py` `RULES` thresholds if they need re-anchoring, tests, this file, the board row.
- Not mine: `play.py` free agency and `contract_protection.roster_signing_plan` (session `ai-over-signing`).
- AI pricing only; the user's decisions are never limited. Ratings untouched.
- One cloud run only (after), compared with the coordinator's shared baseline
  (`/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/output/evening-base/before`, code a0623c1e).

## Plan
1. Read the code paths (done).
2. Static measurement on snapshots: who moves, extension prices, option decisions, opening asks.
3. Change the guess; refit or re-anchor what needs it.
4. Unit tests.
5. Quick suite.
6. One cloud run after; measure against the baseline.
7. Report, board row at review, commit.

## Resume state
- Code paths found (step 1): see section "Where the guess flows" once written.
