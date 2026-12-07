# Option years shown as options (CONTRACT-OPTIONS-1206)

Progress: 6/6 - committed 2026-12-06 (user: "Yes, commit")

Owner: Coordinator (Claude Code), UI playtest worktree, uncommitted. Started 2026-12-06 from the user's note.

## The note

New Philadelphia save, Set The Roster: VJ Edgecombe's cap-chart blocks ran through 2026-27, 27-28 and 28-29 like a signed
three-year deal, while the option row said "$11.7M × 1" and asked about one more year. The user asked that every screen
make clear whether a year is signed or an option, and whether the team or the player holds the option.

## What the data said

Rookie-scale deal, 2026-27 signed ($11.7M), 2027-28 ($12.2M) and 2028-29 ($15.4M) team options (from the contract evidence
the save applies). Salary lists (`player_salary_table`) list option years like any other, so every chart and table counted
them as signed. The cost-to-release figures already left team options out and keep player options in.

## What changed

- Server: `save.player_option_table` (undecided option years by kind; `kept=True` for exercised ones). Sent as
  `option_by_year` with every `salary_by_year` (dashboard roster rows, team assets, cut-down rows, player finder, trade
  assets, the Welcome payroll slide) and as `option` on the player card's seasons; `kept_option_by_year` on roster rows.
- Shared GUI helpers (`app-dashboard-blocks.js`): `contractOptionFor`, `contractOptionMeaning`, `contractSpan`,
  `contractSpanMarkup`. Colours and stripes in `gui/contract-options.css`: team options blue, player options pink (orange
  already meant an expiring contract).
- Screens: payroll charts (stripes and legend keys), Opening Roster contract column, Set The Roster option row (current
  deal, option year "for 27-28", what keeping and declining mean, later options), Team players table contracts view,
  player card header, salary ledger and chart, trade tiles, contract talks payroll, Home's "can be extended" years,
  the player page's "things to watch".
- `offseason_decisions.py`: the pending rookie option's sentence names the seasons; it had said the deal would end
  "after next season", one year late.

## Checks

- Seen on a copy of the user's save (port 8774, `output/option-marks-test/`, throwaway): Set The Roster before and after
  the decision, Opening Roster, Team players contracts view, Edgecombe's option page.
- Browser tests: 685 pass (new `tests/contract_options.test.cjs`; `offseason_checklist` and `player_pages` updated).
- Quick Python suite (two workers): 3,392 tests, 1 failure, `test_contract_import_separation` (players data). It passes on
  the last commit with this task's server files added; it fails only with STAR-DEFENSE-1206's in-progress data and estimator
  edits in the same folder. The full suite has not been run.

## Resume state

- Committed 2026-12-06 as this task's changes fitted onto the last commit (other sessions' uncommitted edits in the same files
  left out; checked on a clean copy: 668 browser tests and the touched Python tests pass). The Set The Roster "Current deal"
  column and the pending option's "for 27-28" money (first drafted by the Sonnet UI session for the same note) went in with it.
  Still uncommitted: the Team players table marks in `players-table.js` (that whole file belongs to the Players-table round).
  The user's game server (port 8766) needs a restart to send the option data.
