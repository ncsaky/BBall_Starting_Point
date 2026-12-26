# Review fixes, December 24 2026

Progress: 6/6 fixed - done, ready for review

Objective: fix the six confirmed problems in `codex-review-1224-findings.md` on top of `4990c6a9`, a failing test first
for each, nothing beyond them. Uncommitted. Deliverables: `output/review-fixes-1224.patch` (everything) and
`output/review-fix-1-hardcap.patch` (item 1, with item 6's rounding because they share lines).

Boundaries: small screen changes only (draft room, playoff line, trade advice). No servers on 8826, 8846, 8856. Copied
saves live in `output/rf1224/` and are deleted at the end.

## 1. Hard cap in summer (qualifying offers)
- **Failing test:** `tests/test_apron_payroll.py` (14 tests; 10 failed before). Dallas finishes a trade at $221.686M by
  the old count, $228.686M with its $7M offer: allowed before, refused now. Also: offer withdrawn, three teams, the
  mid-level hard cap, a January date, a computer team's roster room, the preview, an offer made, withdrawn or accepted
  while the league is already loaded, and an approved deal refused at settlement with the save unchanged.
- **Fix:** one total, `transactions.team_apron_total` (cap charges, waived money, offers still out), judges every apron
  and hard cap. Ordinary salary matching and the tax line keep the salary total. The refusal names the offer and says
  withdrawing it would fix this only when it would.
- **Also found:** a hard cap triggered while the league was loaded was not refreshed; it is now. A minimum contract
  counts at its cap charge, as in the cap ledger.
- **Check:** the total equals the cap ledger's for all 30 teams on three dates (May 9, June 22, July 2).
- **Speed:** the salary check takes 29.3 microseconds against 30.1 before; gathering the offers takes 0.06 ms each time
  the league is rebuilt.

## 2. Draft offers stuck on "Calling teams"
- **Failing test:** `tests/draft_offers.test.cjs` (3).
- **Fix:** "Couldn't reach the teams. [Try again]". Searches are numbered, so a late failure from an older one is ignored.
- **Seen in the game:** one failed request showed the message; Try again brought three offers.

## 3. "It's close with..."
- **Failing test:** two in `tests/draft_scout.test.cjs`.
- **Fix:** close means expected peak within 1 and floor and ceiling within 2, all on the board. Otherwise both that line
  and "X is the other one" are dropped.
- **Seen in the game:** pick 37 reads "My pick is Caleb Gaskins. The league only has him 28th, so we could be wrong."

## 4. Owner's development goal
- **Failing test:** `DevelopmentYearTests` in `tests/test_owner_job.py` (4).
- **Fix:** the save now keeps games and minutes for each team from a player's first game for a second team
  (`player_season_stats[...]["by_team"]`). The goal counts only what was played here, including by players since traded.
- **Limit:** a player already traded before this update, in a season under way, has no split; his whole season counts for
  his latest team until next season.

## 5. "He is back"
- **Failing test:** in `tests/test_playoff_surprises.py`.
- **Fix:** said only when he missed at least 10 games in a row and has been back 15 games or fewer. In the copied
  2026-27 season, 5 to 9 games out is everyday and 10 or more is a real absence. A player traded for is judged from the
  trade. The with and without records stay.
- **Seen in the game:** Finals line for Oklahoma City. Jalen Williams missed 34 in a row and came back for the last 9.

## 6. Advice rounded the wrong way
- **Failing test:** `test_following_the_advice_always_works` in `tests/test_second_apron.py`, and one in
  `tests/trade_room_redo.test.cjs`.
- **Fix:** amounts a team must send or get under are rounded up to the next $0.1M, in the engine and the live check.
  The $250,000 allowance is unchanged. One older test expected "$0.6M too much" for $625,000; it now expects $0.7M.

## Files and functions touched
- `transactions.py`: new `team_apron_total`, `_uncached_team_apron_total`, `offers_total`, `player_cap_charge`,
  `apron_after_trade`, `apron_issue`, `offer_words`, `_least`; changed `combines_salaries`, `salary_matching_issue`
- `cap_ledger.py`: new `outstanding_offers`
- `save.py`: new `attach_triggered_hard_caps`, `attach_outstanding_offers`, `count_team_split`; changed
  `canonical_with_save`, `refresh_active_runtime_state`, `update_player_stats`
- `cap_consequences.py`: `standing`, `note`
- `trade_payroll.py`: `builder_payroll`
- `multi_team_trades.py`: the second-apron room in the search's player pieces
- `owner.py`: `development_met`
- `playoff_surprises.py`: new `just_back`; changed `returning_star`, `series_line`
- `gui/app-trades.js`: `tradeSalaryFlow`, `tradeSalaryGauge`
- `gui/draft-room.js`: new `draftCloseCall`, `retryDraftOffers`; changed `draftScoutLines`, `draftOffersPanel`,
  `queueDraftOffers`, the click handler
- `gui/index.html`: two cache tags
- Tests: new `test_apron_payroll.py`, `draft_offers.test.cjs`; changed `test_second_apron.py`, `test_owner_job.py`,
  `test_playoff_surprises.py`, `draft_scout.test.cjs`, `trade_room_redo.test.cjs`

## Other places that use the short total (`team_current_salary_total`)
- **Judged an apron or hard cap, now fixed:** `salary_matching_issue` and `combines_salaries` (used by the preview,
  `teams_that_combine`, `hard_cap_combiners`, and settlement for two and more teams), `cap_consequences`,
  `builder_payroll` and the live check, the multi-team search's room.
- **Already right (they use the cap ledger):** `sign_and_trade.quote`, `frozen_picks`, `keep_both`, `payroll_room`,
  `camp`, `two_way`, `cap_ledger.quote`, `app_actions` around line 7502.
- **Tax line or matching only, left alone:** `trade_ownership` 525, `multi_team_trades` 294 and 559, `transactions` 4967,
  `trade_redirect` 292, `trade_targets` 194, `trade_talks` 2805.
- **Left, worth knowing:** `payroll_plan` near 275 (judged at season's end, when offers no longer count),
  `narrative.team_cap_snapshot` (words only), the later-seasons check in `salary_matching_issue`, and displays of room
  under an apron or hard cap (`team_cap_summary`, the payroll chart in `trade-desk.js`), which leave offers out.

## Follow-up, not done
- `sign_and_trade.quote` appears to count the departing player's own qualifying offer against the team sending him, so it
  can be slightly too strict. From reading the code, not reproduced.

## How simulated results change
One copied save (June 22 2027), draft simmed, then to September 20 on the old and the new code, same seed. A repeat of the
old code's last leg gave the same result, so the differences come from the fixes.
- Draft, free agency and every signing and trade through September 5: identical (60 picks, 40 signings, 21 trades by July 4).
- First difference, July 3: Cleveland keeps talking to Phoenix about Oso Ighodaro. It is hard capped at $223.0M. The
  rulebook counts minimum contracts lower than their pay, so it has more room (on September 1: $2.5M, not $1.0M).
- By September 20 both runs have 23 trades, with 16 of about 500 moves different. Old only: Ighodaro to Denver (Sept 6)
  and Deni Avdija to Boston (Sept 14). New only: Jonathan Isaac to the Lakers for three players (Sept 14). The rest are camp
  and two-way signings of fringe players. No deal in either run breaks the new rule: this is one talk's ripple, not
  a refusal.
- In 6,000 random trades on each of three dates, the new rule changed 8 answers, all on May 9 and all from refused to
  allowed (Minnesota, Denver, New York), for the same minimum-contract reason.

## Tests
- Quick tier: 4,610 run, no failures, 81 skipped. **The full suite was not run.**
- The 52 long trade, cap, owner, playoff and draft tests the quick tier leaves out: 41 pass, 11 skipped, no failures.
- Browser tests: 1,281, all pass.
- Skipped because their saved data was cleaned up long ago (also in the main folder): `test_trade_salary_application`,
  `test_trade_redirect` and part of `test_trade_pick_years`.

## Resume state
- Nothing is running. Everything is uncommitted; scratch saves are deleted. Next: the coordinator reviews and commits.
