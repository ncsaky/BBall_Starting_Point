# SPEED-1224: everyday clicks, pages and sims

Progress: 8/8 - done; the patch is `output/speed-1224.patch` against `4990c6a9`

Owner: Claude (side session), worktree `speed-1224-edb55c`. Uncommitted by request. The full test suite was NOT run.

## What a player notices (season-one save, February; old = 4990c6a9)
| What | Old | New |
|---|---|---|
| Opening a save again while the game is running: page settled | 4.5 s | 1.1 s |
| ... Home usable / longest freeze | 1.1-1.25 s / 1.0 s | 0.6 s / 0.45-0.5 s |
| Free agents page, page work, first / again | 3.4 s / 2.8-2.9 s | 2.1 s / 1.3-1.8 s |
| Player card, opened again | 0.9 s | 0.5 s |
| Tick Ratings / sort / minutes key | 127 / 259 / 122 ms | 60 / 142 / 47 ms |
| Checking a trade: ratings and record effect, first / again | 7 s / 7 s | 0.35 s / 0.08 s |
| Checking a trade: value and legality | 0.5-1.0 s | 0.09 s, then 0.01 s |
| Trade finder search | 4.2 s | 1.4 s |
| Reply in a trade talk ("best offer") | 1.4 s | 0.7 s |
| A week pressed in the browser: page work during it | 12.0 s | 8.4 s |

## Sims (processor seconds, old then new, back to back; every one of the 12 ends in exactly the same save)
| | Old | New |
|---|---|---|
| February: day / week / month | 5.8 / 9.5 / 33.3 | 5.6 / 9.4 / 31.8 |
| May: day / playoff round | 0.85 / 3.2 | 0.84 / 3.3 |
| Draft night | 19.1 | 13.4 |
| Free agency: day, day, to the end | 23.6 / 21.4 / 18.7 | 21.4 / 18.4 / 15.3 |
| Season eight: day / week / month | 6.9 / 8.3 / 73.7 | 6.5 / 7.9 / 75.2 |

Months were not made faster (the February one a few percent at most) and are still over the 10-20 second budget. An
earlier old-code run gave higher numbers (season-eight month 100) because the laptop was busy: do not compare against it.
No page asks the server for anything while a sim runs (0 requests during a week).

Was the work since `94649fee` to blame? No sign of it: the trade and page requests were as slow there, and a season-eight day,
week and month took 9.6 / 10.6 / 87 s on it and 10.3 / 12.7 / 100 s on 4990c6a9 in the same busy hour. That is one run each on a
loaded laptop, so a small slowdown can't be ruled out. The free agency day was quicker on the newer code (29.4 against 24.6).

## Fixes
Page:
- Style rules with `[class*=...]` inside `:has()`, and `X:has(Y) ... bare tag`, restyled everything on any change: exact class
  names now (glass-clear, card-look, coach-desk, contract-talks, full-pages, extension-window, trade-room, player-strip,
  talks-page, team-identity .css).
- Home was drawn twice on opening (contract promises came late): they come with dashboard_snapshot now.
- card-pages.js: unchanged tables are not measured again; tables are all measured first and written after; the footer button's
  width no longer restyles the whole page (8 x 80 ms in a week's sim).
Server:
- What-if leagues share the trait lookup (save.share_trait_index); trade and fit requests share the league already read;
  player_finder, roster_cutdown, league_leaders, league_traits, extension_room are kept until the save changes.
- The user's trade finder keeps its lookups for one search, as the computer teams' search did.
- Social feed, first opening: 7.2 -> 2.9 s (a plain look before each name's pattern).
Sims:
- Draft night: the league and its boards are prepared once per pick, not several times per team asked
  (draft.held_draft_context, draft.pick_board_order, play.ai_draft_trade_options).
- Free agency: shared searches, no copy of the league per signing weighed, more salary facts kept.
- Trade market day: offers, premium calls and call-backs share one league.

## A fault found on the way, and fixed
A player's kept stat card did not know his position group if the playoff rating asked for it first: he was then a "wing". The
fit map and pairing notes read that group, so which links they drew depended on what was opened first (one extra link for
Anthony Davis and Tre Johnson until the game was restarted). playoff_level.card now passes the group, one line. Games do not
read it. To leave it out, drop that line and `test_a_players_kept_card_has_his_own_position_group_whoever_asks_first`.

## Checks (final code, 25 Dec)
- Quick tier: 4,599 tests, no wrong answers, 3 errors, all from tests with stand-ins and no save file; their setup was adapted
  (test_coach_market, test_trade_offers_nego, test_trade_pick_terms; every assertion unchanged) and the three files pass. The
  quick tier was not run again after that. 90 of the 200 slow tests it leaves out (trades, draft, free agency, contracts,
  prospects, forecasts) were run too: all pass, 6 skip themselves. Browser tests: 1,277 of 1,277. The full suite was not run.
- Draft night, the free agency days, the May day and the playoff round were simulated again on the final code: same saves as the
  old code. The February day and week and the season-eight day too. The two months were compared before the last two small
  engine changes (social feed names, position group).
- Answers of 84 page requests, old and new: 81 identical, the other 3 (Home) only gained the promises and their own save stamp.
  That is with the position-group line put in both; without it in the old code, five fit answers
  differ as described above.
- 20 screens, every element's box, colours, fonts and borders, old against new: identical, apart from the fit link above, an
  added class name on the free agents cells, and one photo still loading.
- The Trade Room and the contract-talk window were timed or opened but not compared element by element.
- tests/test_kept_answers.py (new): kept answers equal fresh ones after a trade, a signing, minutes, a day simulated, an undo,
  another save and another team. tests/style_speed.test.cjs (new).

## What's left
- Opening a season-eight save the first time after starting the game: 19 s, old and new alike. About 40% is working out the
  ratings of ~475 made-up players from nothing. Keeping those on disk beside the save would remove most of it; that is a design
  choice (a new file, and when it is out of date), so not done here.
- First open of a season-one save after starting: about 13 s of work in a fresh process.
- Months: about 40 rebuilds of the league's trade values and the market searches; nothing single and safe is left.
- Seasons ahead: 2.5 s the first time in a quarter, kept after that.

## Tried and dropped
- Python's memory cleanup settings: no measurable gain in four settings.
- A quicker nearest-24 search for made-up players' ratings: exact, but at most 15% of that step. input_estimator.py is unchanged.

## For combining
- save.py: league_events_view, team_identity_report (a wrapper; the body is _team_identity_report), queue_ai_recommendations
  (the follow_up_league part), share_trait_index (new), player_display_attribute_summary.
- ratings_model.py: _install_generated_players, estimate_prospect, _PROSPECT_LAST (new).
- trade_finance_search.py: financial_fact and FINANCIAL_FACT_LIMIT (new).
- transactions.py: find_trade_for_assets (two lines), with_finder_memos (new). None of review-fixes' seven functions.
- index.html: only the `?v=...-sp1` stamps of the 18 changed page files.
- Watch: the user's finder now keeps salary-rule answers per package (`_trade_movement_classes`, `_trade_financial_facts`). If a
  salary rule starts reading something new, the kept answer's key must hold it.
- Files that touch Design-Buddy's screens (small, contained changes to carry over): app-free-agency.js, app-sim.js, card-board.js,
  card-pages.js, card-look.css, full-pages.css, coach-desk.css, player-strip.css, team-identity.css, glass-clear.css.
