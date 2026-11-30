# TRADE-REGRADES: reporter trade grades, yearly re-grades, re-drafts

Progress: 7/8 - quick test run (waiting for the laptop's other test runs to finish)

Owner: Claude (side session started by the coordinator), branch `claude/nice-elgamal-07c68e`.

## Objective
Part of board "Next up" item 4 ("A game that remembers"):
1. A reporter's letter grade for each team in every trade (AI or user), with one plain reason, shown on the trade's News post.
2. At each season rollover, re-grade every recent trade by what each side actually got (production, and what traded picks became), stored in the save, with a running trade record (good / fair / bad deals) for each front office.
3. Three seasons after each draft, re-draft the class by what the players did (original pick against re-draft place: steals and busts).
4. A small League > Trades tab to show it.

## Boundaries
- New: `src/nba_gm_data/trade_report_cards.py`, `tests/test_trade_report_cards.py`, `gui/trade-history.js`, `gui/trade-history.css`.
- One-line hooks only: `save.py` (`complete_offseason_and_rollover`), `app_actions.py` (News comments; `trade_history` request), `gui/app.js`, `gui/card-board.js`, `gui/card-pages.js`, `gui/index.html`.
- Read only: `transactions.py`, `contract_ai.py`, `sim.py` (other chats own them).
- No new random draws; wording variety hashes from ids.

## Design
- Grade at the time: from the two valuations stored on every trade log (each team's own view of what it got and gave, plus the "team direction" adjustment: tax savings, contender fit, rebuild fit). A neutral value of each package is the average of the receiver's and the giver's view. Cheap: no new valuation is run.
- Production: box-score game score (points, shooting, rebounds, assists, steals, blocks, turnovers) above a bench-level player (0.33 a minute), turned into rough wins (0.0127 wins a point; Giannis's 2026-27 is about 15 wins). Regular season from game logs by team and date, playoffs credited to the team he finished with.
- Re-grade: each side's wins from the players it received while they were on its roster after the trade, plus the drafted player a received pick became. Picks still to come are listed as such. Re-graded each rollover for up to six seasons, then final.
- Re-draft: each class's wins over its first three seasons in the game (the real 2025-26 season counts for the 2024 and 2025 classes, from its box scores).

## Report (2026-11-30)

**TL;DR:** every trade now gets a reporter's letter grade for each team, with one plain reason, as the first lines of
its News post. At each season rollover every trade is graded again by what it actually brought each side, and each
front office builds a trade record. Three seasons after a draft, the class is re-drafted. A new League > Trades tab
shows all three. No game result changes; no random draws; the rollover look-back takes under a tenth of a second.

**What the user sees**
- League > News: a trade post now opens with "Grade for the Charlotte Hornets: A+. A team on the rise brings in Josh
  Hart, a starter, for Moussa Diabaté and the 2027 second-round pick (MEM)." and the same for the other side.
- League > Trades, three views:
  - *Front offices*: each team's trades, how many look good, fair or bad a season or more on, the wins its trades
    brought beyond its partners, and its reporters' average grade on the day. Every heading sorts; your team is marked.
  - *Trades*: every trade, newest first, with each side's grade on the day and now; pick one to see the reasons and
    what each piece brought (wins with the team, or the player a pick became, "still to come", "traded on").
  - *Re-drafts*: each class ranked by its first three seasons, with steals and busts; younger classes show "so far".
- At each rollover two headlines: the best trade of the season graded again, and the class re-drafted that year.

**How grades are made**
- On the day: from the two valuations the game already stores on every trade (each team's view of what it got and
  gave, plus its direction adjustment: tax savings, a contender's or a rebuilder's fit). A neutral value of each
  package averages the receiver's and the giver's view; 60% of the direction adjustment counts. Graded against the
  size of the deal (A+ to F). Wording variety comes from the trade's id.
- Looking back: production is a box-score game score above a bench-level player, turned into rough wins (Giannis's
  2026-27 is about 15). Each side counts its received players' games for it after the trade (playoffs included), and
  the player a received pick became. A trade made after the regular season (draft night, summer) waits for a season
  it played in. Re-graded at six rollovers, then final.
- Re-draft: wins over the class's first three seasons. The real 2025-26 season counts for the 2024 and 2025 classes
  (two-point attempts estimated at the league rate: the real box scores lack them), so the first re-draft, of the
  2024 class, appears at the first rollover.

**Checked on the real save** (a copy of `pages_newleague`, June 24 2027, after the 2027 draft):
- Charlotte got Josh Hart from New York for Moussa Diabaté and a second-rounder: A+ for Charlotte, B for New York
  ("A money move: saves about $48M in luxury tax"). Looking back: Charlotte B+ (1.7 wins from Hart), New York B-
  (0.9 from Diabaté; their second-rounder became Adam Atamna at 50).
- Philadelphia gave up Kentavious Caldwell-Pope for Ben Simmons: F on the day; a fair B looking back (neither played much).
- Indiana sent Obi Toppin to Charlotte for Sion James to save $28M of tax: C- on the day; looking back Charlotte A-
  (1.3 wins), Indiana C+. This was the season's best trade in the rollover headline.
- Front offices after one season: Charlotte leads (2 good, 3 fair, +3.4 wins over partners); Indiana last (-2.0).
- 2024 re-draft: Stephon Castle (picked 4) first, then Alex Sarr and Zach Edey; Cam Spencer (picked 53) the biggest
  steal at 7; Kyle Filipowski (32) and Ajay Mitchell (38) into the top six.
- Draft-pick tracking: Cleveland's Dallas first became Hugo Yimga-Moukouri at 12 (the draft order's slots are the
  reliable source; a selection's own id can carry a pre-lottery pick id).

**Speed:** nothing runs when a trade happens. The News feed grades its trade posts as it is read (microseconds a
post). The rollover look-back took 0.08 s. The Trades tab asks once a game day; about 0.7 s on a quiet machine (most
of it reading the save file).

**Not done / limits**
- No end-to-end rollover was run (the laptop was at its load limit with other chats' test runs); the look-back was run
  directly on the save at the same point, and a test checks the rollover calls it.
- The Re-drafts view was not seen in the game (the preview stalled under load); its page test passes.
- A player traded on stops counting for the team that got him; the chain is not followed.
- General managers are not people yet (board item 3), so the trade record belongs to the team's front office.

**Files:** new `trade_report_cards.py`, `gui/trade-history.js` + `.css`, `tests/test_trade_report_cards.py`,
`tests/trade_history.test.cjs`. One-line hooks: `save.py` (rollover), `app_actions.py` (News comments; the
`trade_history` request), `gui/app.js`, `gui/card-board.js`, `gui/card-pages.js`, `gui/index.html`.

## Resume state
- Built and checked; focused tests pass (14 Python, 4 page). Waiting for the quick test run, then commit on the branch.
