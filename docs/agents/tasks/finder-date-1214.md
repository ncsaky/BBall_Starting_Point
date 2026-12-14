# FINDER-DATE-1214: the trade finder reads deals on the league's date

Progress: 6/6 - done, report below; changes uncommitted for the coordinator

Owner: Claude (side session, branch `claude/confident-banach-d72063`). Follow-up of PASS3-1214 worker T3
(`tasks/pass3-1214-T3.md`, "Step 1 findings" cause 1 and "For the coordinator" item 1). User-approved Dec 14.

## Objective

`transactions.find_trade` / `find_trade_for_assets` and their helpers call `evaluate_trade_decision(...,
context_ready=True)` without a date, so the trade rules read every contract on July 28 2026 (the schema's start
date). Players signed since then read as "signed recently, cannot be traded yet", and the finder's salary year is
2026-27 in every season. Fix: pass `date=transaction_reference_date(canonical)` at the 10 finder call sites and in
`trade_near_legal` (T3's `output/pass3-1214/T3/finder_date.patch`). Leave `draft.py` ~1025 alone.

## Boundaries

- Files: `src/nba_gm_data/transactions.py` (the 10 finder trade checks only), `src/nba_gm_data/trade_near_legal.py`
  (one line), this file, the board row. No trade rule, value or acceptance change. LeBron's fixed exception untouched.
- Leave changes uncommitted (the coordinator commits with the user's approval).

## Steps

1. Bring the branch up to Pass 3 (done: fast-forward to 69dc0aaa), apply the patch.
2. Focused tests: trade/finder modules, `test_trade_talks`, `test_trade_talks_1214`, anything-else, talk reply speed,
   trusted calls.
3. Same-seed AI-trade comparison, old code against new.
4. Rerun `scripts/research/trade_talk_paths_1214.py` on a fresh copy of `output/pass3-1214/base/jan31/`
   ("Anything else?" should find about 21 of 75).
5. Short betting-odds check (`validate-season-probabilities`).
6. Report, board row to review.

## Resume state

- Patch applied in this worktree (11 lines, 2 files). Azure pool refuses new starts (December ledger CA$85.70 of the
  CA$75 cap); not forced (the user's money). Long runs kept laptop-sized, one heavy job at a time.
- Which AI paths reach the patched lines: the in-season AI market (`simulate_ai_trades`) already passes its date and
  does not call the finder. The only AI caller is the offseason free-agency fallback
  (`play.free_agency_fallback_trade_candidates`, after each free-agency day's signings). Everything else is the user's
  finder, talks, the Trade Room's "Anything else?" and near-legal offers.
- Focused tests (54 modules: every `test_*trade*`/finder module, anything-else everywhere, talk reply speed, trusted
  calls): 656 ran, 0 failures, 12 skipped (fixture saves `output/pass2-1213/base/feb05` and the transaction-realism
  audit no longer exist on this laptop, or a toy league has no case; they skip the same way without the patch).
- New saves start at the 2026 preseason (Oct 20), so a one-year run's only free agency is July 2027.
- Same-seed runs (`output/finder-date/`, git-ignored): `drive.py` plays a hands-off BKN league (seed 20261214) from a
  new save to 2027-09-01 with `trees/old` (HEAD) or `trees/new` (HEAD + patch), counting finder trade checks and the
  free-agency fallback's choices; `compare.py` diffs two results. Runs: `runs/old_year`, `runs/new_year`.
- T3 research rerun with the real patch (`output/finder-date/paths_with_patch.*`, fresh Jan 31 copy): shopping calls
  with no price 7 of 14, your calls with a price 8 of 21 (both as T3's date-fix run); "Anything else?" 20 of 75 found
  (T3: 21). The one difference: CLE's price for Meleek Thomas, asking about CJ Rosser; T3's run offered Collin
  Gillespie, ours says nothing else, though the script's own direct check finds that swap legal and accepted.
  Rerun with T3's in-memory fix on top (`paths_patch_plus_t3fix.*`): 15 of 74. T3's wrapper also rewrites trade
  checks that pass no date at all (their rules already fall back to the league's date), which changes the deal's
  internal id and so its random draws; borderline asks flip either way. T3's 21 was that wrapper on pre-review code.
  A source scan finds no trade check without a date left except `draft.py` 1025 (left alone) and the retired CLI.
- Year one (new save -> 2027-09-01, old 442 s, new 472 s): 45 trades each, byte-identical lists (18 to the deadline,
  10 at the draft, 17 in free agency). The patched lines ran 703 times, all in July 2027 free agency, all from the
  free-agency fallback (old: read on July 28 2026; new: the league's date); 5 fallback searches, 0 deals in both. No
  finder use in the season or at the deadline. LeBron in no trade.
- Year two (both from year one's 2027-09-01 save to 2028-09-01; old 694 s, new 692 s): 103 trades each, identical
  (78 to the 2028 deadline, 11 at the draft, 14 in free agency). Patched lines: 1,749 checks old, 1,838 new (more
  packages read as legal), all in July 2028 free agency; 5 fallback searches, 0 deals in both. LeBron in no trade (he
  moved once, as a free agent signing with Detroit in July 2027, in both runs).
- Odds (`odds.py`, default engine stage2, first 150 games, 20 runs each): old and new identical to the last game
  report; Brier 0.2102 (market 0.2217), log loss 0.6014 (market 0.627); zero trade checks of any kind.
- Trade Finder on the Jan 31 2033 save (`finder_demo.py`), Washington's 7 players signed since the save began and
  tradeable today: old code 0 deals for all 7; new code deals the buyer accepts for 5 (Jakucionis 8, Gonzalez 3,
  Haliburton 3, Wallace 1-3 between two runs, Kalkbrenner 1; Markovic and Gillespie, tradeable since Dec 15, none).
  Same time per search.
- Cleanup: deleted the Jan 31 copy, the code copies, league caches, live run saves and the new runs' snapshots;
  kept results, logs, scripts and `runs/old_year/snaps`, `runs/old_y2/snaps` (full exports, for replays). To rebuild a
  code copy: `git archive HEAD src scripts pyproject.toml | tar -x -C trees/old`, link `data` and the root data
  folders (`NBA Schedule`, `Player Stats`, ...) from the main checkout, and for `trees/new` apply the patch.

## Report (Dec 14)

**TL;DR:** the Trade Finder now reads contracts on the league's date, not July 28 2026. Players signed since the save
began can be shopped and asked for again: on the Jan 31 2033 Washington save, the finder had no deal for any of 7
recent signings and now has deals the other team accepts for 5. AI trades did not change in two same-seed seasons
(45 and 103 trades, identical lists), and the betting-odds scorecard is identical.

**What changed:** `transactions.py` (10 trade checks in the finder: `find_trade_for_assets`, `finder_buy_adjusted`,
`finder_give_away`, `finder_sweetened`, `find_selling_candidates`, `star_price_candidates`,
`find_buying_candidates`) and `trade_near_legal.py` (1) now pass `date=transaction_reference_date(canonical)`, T3's
patch as written. No rule, value or acceptance change; LeBron's exception and the cornerstone rules are untouched.
`draft.py` 1025 is left as asked. After the patch the only trade checks with no date are that one and the retired
text CLI's `evaluate-trade` command.

**Who uses the finder:** your Trade Finder, trade talks (their price ladder and "Anything else?"), the Trade Room's
"Anything else?" and near-legal offers; and one AI path, the free-agency fallback (a team that lost a free agent
looks for a similar player by trade). The in-season AI market and deadline already used the right date and never
call the finder.

**Same-seed comparison (laptop; the Azure pool refuses new starts this month, CA$85.70 of its CA$75 cap, and I did
not force it):**

| | Old code | New code |
|---|---|---|
| Season 1 (new save, Oct 2026 -> Sep 2027) | 45 trades | 45 trades, the same list |
| Season 2 (Sep 2027 -> Sep 2028) | 103 trades | 103 trades, the same list |
| Free-agency fallback, both summers | 10 searches, 0 deals | 10 searches, 0 deals |
| Finder trade checks in the AI's summers | 2,452, all read on July 28 2026 | 2,541, all on the league's date |
| Trades with LeBron James | 0 | 0 |

No AI trade changed, so none can look wrong and no cornerstone moved because of this. The fallback now sees more
legal packages (89 more checks in 2028) but found none its team accepts in either summer; in a longer career it may
make an occasional summer trade it could not make before. Run time was the same (692 vs 694 s for season two).

**"Anything else?" and talks (T3's script on a fresh Jan 31 copy, with the real patch):** shopping calls that end
with no price 7 of 14 (11 before the fix), your calls that get a price 8 of 21 (5 before), "Anything else?" finds 20
of 75 asks (T3's in-memory estimate was 21; the one ask that differs flips on the deal's random draw, not the date:
details in the resume state).

**Tests:** 656 tests in 54 trade, finder and talk modules pass (12 skipped: fixture saves that no longer exist on
this laptop, or a toy league without the case; same without the patch). Full suite not run.

**Betting odds:** a short run (150 games, 20 runs each) is identical old and new, and makes no trade checks.

**Not verified:** in the live game window (the finder was exercised directly on the save, not through the browser);
a full suite run; seasons beyond 2028.

**Notes for the coordinator:** T3's other items (first-offer wording in `app-trades.js`, NOP's offer the team's own
check refuses, the "a 2034 second-round pick and a 2034 second-round pick" wording) are untouched.
