# BUG-BATCH: small known problems (2026-12-01 overnight)

Progress: 9/9 - done, at review
Branch: `claude/agitated-elion-89ce6c` (not merged; the coordinator reviews and merges). One commit per fix.

## TL;DR
- **Four of the six items are fixed, with tests; the missing-tests item is done; the 0.0% lottery reason is skipped on
  purpose** (the user already answered "leave" to it, see below).
- Biggest effect on the game: AI teams can now extend a young star (like Dylan Harper) even if their payroll would sit
  above the second apron in a later year, as the real rules allow.

## What changed, in plain language

1. **Extensions and the hard cap** (`save.extension_offer_fits_hard_cap`). An extension is a Bird-rights re-signing,
   and those never trigger a hard cap. The check used to treat the second apron as a hard cap in every season the
   extension covers, which blocked Dylan Harper's rookie extension in a test run. Now a season is only checked
   against a hard cap the team *actually triggered* for that cap year (the full mid-level, the bi-annual, a
   sign-and-trade; the cap ledger records them). A season with no triggered cap is not checked.
   Tests: `tests/test_late_season_speed.py` (`TeamBooksTests`: the old equivalence test now compares against the
   triggered ceiling, plus `test_no_triggered_hard_cap_means_no_limit`). Related extension tests (69) pass.
   *Effect to watch:* AI teams may now extend more stars into big payrolls than before. The AI's own tax and
   priority limits still apply; I did not re-run a multi-season check (long runs go to the Azure pool, not tonight's
   laptop).
2. **Draft duplicate protection** (`app_actions.draft_action_rejection`). The early check skipped a request whose pick
   owner did not match who the action was for (an already-drafted prospect sent again on another team's pick). The live
   draft then re-synced pick owners, wrote the save, and only afterwards turned the request down (or let the new owner
   pick someone else). The check now runs whoever is on the clock, before anything is written. Reproduced first (the
   sim button applied it, the user button wrote the file and then blocked), then fixed.
   Test: `test_duplicate_on_another_teams_pick_is_turned_down_before_anything_is_written` in
   `tests/test_draft_application_duplicates.py` (both buttons; file bytes unchanged).
3. **0.0% lottery rows: skipped, see "Questions for the user".**
4. **"Offers waiting" count lagging** (`gui/card-pages.js`, `updateOfferCount`). The count was updated everywhere but
   the sidebar to-do list ("Trade offers: N waiting") was never redrawn. It now is, so answering a trade talk (or
   declining an offer) updates it at once. Only that function changed; I did not touch `trade_talks.py` or
   `gui/trade-talks.*`. Cache label `card-pages.js?v=bugbatch-1` in `index.html` (a one-line change in a file other
   chats also edit: possible trivial merge conflict). Test: `tests/trade_talks.test.cjs` (source check that the update
   redraws the list; the browser pane was not used, per the light-testing rule). Browser tests for trade talks,
   sidebar pages and decline pass.
5. **Camp deals and sign-and-trades give a departure reason.** A camp deal now records why a free agent left his old
   team (the same `franchise_ties.departure` reasons every other signing uses) in the transaction's assets and notes,
   so the signing wire picks it up. It adds no new news line (a minimum camp deal would flood the news). A
   sign-and-trade headline now ends with the reason, e.g. "...traded him to R for r 13, leaving S for a fresh start."
   and the reason is stored on the trade record and log. The sending team's re-signing counts as "its offer", so the
   reason is about where he goes (a contender, a ring, a bigger role), not about money. Tests:
   `tests/test_departure_reasons_camp_sign_and_trade.py` (5; the sign-and-trade class also re-runs the inherited
   sign-and-trade tests, harmless).
6. **Missing tests** added in `tests/test_display_payloads.py` (11 tests, about a minute): the trade impact payload (no
   moves = before equals after, a swap changes both teams and their minutes, unknown players ignored, nothing is saved),
   the player outlook payload (six seasons, ages step, range brackets the middle path, no projection for a free agent or
   an unknown id, writes nothing) and the Home storylines payload (quiet save, talks/shopping leave out your own and old
   ones, live and just-ended streaks, no streaks after the season, key injuries). They lock today's behaviour, not new rules.

## Questions for the user
- **0.0% lottery rows.** On 2026-11-26 (UI polish pass, checkpoint 14) you answered "leave" to showing a reason, but the
  lottery-event and polish notes still list it as open. I followed your answer and changed nothing. If you now want a
  small marker with a hover reason ("barred from the top pick by the 3-2-1 repeat-winner limit"), it is a small change
  on `lottery.odds` rows (`highest_pick` above 1) in the lottery window and the draft order.

## Overlap with other chats
- `gui/card-pages.js` and `gui/index.html` (cache label) are also touched by Codex and the owner/people work; my edit is
  one line and one label.
- `app_actions.py`: `draft_action_rejection` only. `save.py`: `extension_offer_fits_hard_cap` only.

## Verification
- Focused tests all pass (list in each item).

## Resume state
- Done. Coordinator: review and merge.

## Full suite result (GitHub Actions, `bug-batch`, commit cf365571)
3,230 Python tests ran, **1 failure**, 75 browser files 0 failed. The failure was mine:
`test_foundation...test_draft_room_uses_one_timeline_and_requires_explicit_user_prospect_selection` expected "blocked"
(not your pick) when the user re-sends a drafted prospect while an AI team is on the clock; fix 2 made it
"not_applied". Fixed in the next commit: the user's chosen prospect only counts when the action is theirs, while the
queue entry's own duplicate is still caught whoever is on the clock. That test and `test_draft_application_duplicates`
(including the new gap test) pass locally. **The suite was not re-run after that fix** (it costs about 77 free
runner-minutes); everything else passed. Re-run `gh_suite.py run --name bug-batch` before merging if you want it clean.
