# A steeper trade-value scale: stars worth far more than depth and picks (TRADE-VALUE-SCALE)

Progress: 8/8 - merged 2026-12-06 (user: "Merge it when the full suite is clean"; full suite on the merged files: 3,574 tests and 86 browser test files, 0 failures; 3,580 after the finder's closest-offers change, also merged)

Owner: Claude side session (UI playtest worktree `BBall_codex_ui_playtest_1202`), started by the coordinator
2026-12-06. Builds on TRADE-USER-FREEDOM-1205 (`trade_stars.py`, `trade_star_offers.py`), committed as 1fbce372 before the build
started. The user's go-ahead: "Yes, build it" (2026-12-06), on the proposal and the audit below.

## Objective

Trades are judged by adding prices up. Today the best player is priced 113.6, the tenth about 88, the sixtieth 73, and
a typical first-round pick 61.5, so three ordinary firsts out-value Anthony Edwards and three role players out-value a
star. The refusal rules in `trade_stars.py` stop the bad sales; they do not make teams want stars. This task makes
the scale itself steep, the way real teams price players.

Targets: the real reference trades (Paul George, Gobert, Mikal Bridges, Bane, Mitchell, Durant) score near even; a
top-ten player is worth more than any realistic pile of picks; two or three good role players do not add up to a
star. No rating changes (ratings-first rule), nothing clipped at a ceiling, and the trade screen shows what the
engine uses.

## Steps

All eight steps done except the final season read (see "Resume state").

## What the probe measured (fresh save, 2026-10-20, user New York hands-off)

Run: `PYTHONPATH=src .venv/bin/python scripts/trade_value_scale_probe.py --save <save> [--json-out file]`.

- Player price by rank: 113.6 (1st), 95.0 (5th), 88.0 (10th), 82.8 (20th), 79.8 (30th), 73.2 (60th), 60.0 (150th).
- First-round picks: middle 61.5, quarters 51.4 and 71.4, highest 98.3. A good team's unprotected first: 41 next
  year, about 50 five to seven years out. A known No. 1 pick 126, No. 14 74.6, No. 30 31.5. Second-round pick 17.4.
- The six real trades, with today's players and picks standing in: every package scores 4.4 to 4.9 times the star's
  price (Paul George 4.81, Gobert 4.75, Bridges 4.52, Bane 4.87, Mitchell 4.47, Durant 4.41).
- The largest pile of firsts one team holds (Memphis's best seven) is priced 556; the tenth-best player on court
  (Tatum) 74.5. Three good role players sum to 196.

Why it is flat: "how good he is on court" (the number the ratings produce) runs from 81.7 (Wembanyama) to 72.8
(tenth), 69.5 (thirtieth), about 66 (sixtieth), about 60 (150th). The price adds a few points for age, contract and
upside to that number, so ten points separate the best player from the thirtieth, while a cheap contract adds up to
14 and a top draft slot sets a floor of 88. Donovan Clingan (85.6) is priced above Anthony Edwards (84.1) and Jayson
Tatum (74.5). Stretching the final price would stretch those mistakes; the stretch has to follow how good the player
is. The older "superstar floors" (prices of 94 and up for a handful of players) were patches for the same problem.

## What was built

**The rule in one line:** a player's price is his ordinary price (as before) plus a star premium that is zero at or
below 62 on court (about the 130th-best player) and roughly doubles every four points above it. Picks and about 320
of 450 players keep their prices.

1. **Star premium** (`trade_value_scale.py`, new; used by `transactions.market_trade_target_value`, now
   `ordinary_market_value` + `market_star_premium`): `69 x (e^((quality - 62) / 6) - 1)`. Quality is the on-court value
   nudged by at most 1.5 for playoff value. A young player's premium is the average over the next eight seasons of
   the game's own development forecast, each later season counting 85% of the one before. Age keeps 100% to 27,
   80% at 30, 50% at 33, 25% at 36, 15% from 38. A role under 28 minutes shrinks it. The old "superstar floors"
   (94 and up) and the price ceilings of 99/112/118/124 are gone; nothing is capped. LeBron's fixed 112 is untouched.
2. **Top of the draft:** a top-five pick is priced as at least a borderline star for his first three seasons
   (Dybantsa 281), tapering over picks six to ten so there is no cliff. A *known* top-ten slot in the coming draft
   carries the same premium (a known first pick 319, fifth 169, tenth 97; the eleventh and later, and every forecast
   pick, are unchanged), so the pick and the player it becomes are priced alike. The draft-night trade-up builder
   (`play.draft_trade_offer_assets`) keeps its seller's margin in pick-table points.
3. **Pile discount** (`trade_value_scale.pile_adjustment`, in `package_value_components` and the trade screen's
   "Package adjustment" line through `package_value_breakdown`): the two best firsts or swap rights in one package
   count in full, then 80%, 65%, 50%, 40%, 30%.
4. **Deal scale:** every margin written in points (a side may be 9 short, a counter closes a gap of 20, the finder's
   -18 to +28 window, zone and near-miss tolerances, talk gaps) is multiplied by how much the premium raised the
   price of the deal's dearest player (his price over his ordinary price). A deal of ordinary players has a scale
   of exactly 1. Each trade evaluation carries it (`TradeEvaluation.deal_scale`), each player row in
   `trade_targets.player_rows` carries `scale`. Files: `transactions.py`, `trade_counters.py`,
   `multi_team_trades.py`, `trade_targets.py`, `trade_user_offers.py`, `trade_market.py`, `trade_talks.py`.
   (First built as "deals over 100 points"; changed because players lifted from about 58 to 81 got a tighter
   tolerance than before, and the finder stopped returning offers for them.)
5. **Rules re-based:** "untouchable" prices 94 and 82 are now 600 and 300 (the same standings: the five or six
   highest prices; Kawhi Leonard at 35 on a contender). `trade_stars`: `STAR_YOUNG_PRICE` 80 -> 280 (still about
   the 27th-highest price), comparable-player price share 0.8 -> 0.5, young-centerpiece share 0.6 -> 0.35;
   `trade_star_offers.YOUNG_PIECE_SHARE` 0.5 -> 0.3; `STAR_PRESCREEN_MARGIN` scales with the deal.
   `COUNTED_FIRST_VALUE`, `HISTORIC_ICON_MIN_OVERPAY` and the 30% icon overpay are unchanged (picks did not move;
   the overpay was already a share). `premium_return_issue` measures "substantive first-round compensation"
   against the ordinary price, as before (120 for a premium anchor, what the old floors came to).
6. **Package search** (`buyer_offer_packages_for_value`): for a target priced 150 or more it also tries groups of
   three, four and five firsts and allows seven assets. Searches below 150 return exactly what they did.
7. **Trade finder for the user's own players** (`find_trade_for_assets`): two additions, because buyers now want
   stars but the search did not ask them for enough. A buyer whose offers all overshot what it would pay gets one
   lower-aimed search; a buyer that accepted an offer too low to show is asked to add its own picks until the
   offer reaches the window or it says no. On a fresh save Brunson draws two offers where he drew none (San
   Antonio: Vassell, Kornet, four firsts, three seconds; Denver: Aaron Gordon, two reserves, three firsts, two
   seconds); Mikal Bridges one (a first and three role players); Towns and Anunoby still none.
8. **Roster page** (`save.py`): its "trade value" was the raw asset value; it now sends the market price, the same
   number the trade pages show.
9. **Acceptance meter** (`trade_evaluation_payload`): the gap is divided by the deal scale, so the dial does not
   pin on a star deal.

Not changed: player ratings; forecast pick prices; GUI files; the command-line game's bars and difficulty filter.

## Results

Probe on the fresh save (`output/trade-value-scale/before.json`, `after.json`):

| Check (package / star price; 1.0 is even) | Before | After |
|---|---|---|
| Paul George | 4.81 | 0.90 |
| Gobert | 4.75 | 1.00 |
| Mitchell | 4.47 | 0.92 |
| Durant | 4.41 | 1.14 |
| Mikal Bridges | 4.52 | 1.70 |
| Bane | 4.87 | 1.76 |
| Largest pile of firsts one team holds (Memphis's best seven) vs the tenth-best player (Tatum) | 556 vs 74.5 | 384 vs 436 |
| A good team's five firsts and two swaps vs Tatum | 258 vs 74.5 | 198 vs 436 |
| Three good role players vs Tatum | 196 vs 74.5 | 210 vs 436 |

| Player (age) | Before (rank) | After (rank) |
|---|---|---|
| Wembanyama (22) | 95.6 (4) | 2,543 (1) |
| Gilgeous-Alexander (28) | 113.6 (1) | 1,517 (2) |
| Jokić (31) | 109.0 (3) | 1,171 (3) |
| Dončić (27) | 95.0 (5) | 919 (4) |
| Cunningham (25) | 90.0 (6) | 673 (5) |
| Antetokounmpo (31) | 87.6 (11) | 637 (6) |
| Haliburton (26) | 79.9 (29) | 540 (7) |
| Edwards (25) | 84.1 (18) | 527 (8) |
| Flagg (19) | 89.3 (7) | 451 (10) |
| Tatum (28) | 74.5 (56) | 436 (11) |
| Mobley (25) | 79.5 (33) | 391 (13) |
| Holmgren (24) | 80.3 (27) | 378 (14) |
| Mitchell (30) | 79.6 (32) | 364 (17) |
| Banchero (23) | 79.8 (31) | 315 (24) |
| Amen Thompson (23) | 84.8 (16) | 305 (27) |
| Brunson (30) | 80.7 (26) | 289 (29) |
| Dybantsa (19) | 88.0 (9) | 281 (30) |
| Clingan (22) | 85.6 (13) | 275 (32) |
| Curry (38) | 71.3 (71) | 123 (66) |
| Bane (28) | 67.9 (97) | 122 (67) |
| Durant (38) | 72.6 (65) | 107 (80) |
| Mikal Bridges (30) | 69.9 (82) | 87 (95) |
| Gobert (34) | 64.9 (111) | 85 (99) |
| Aldama (25), McBride (26) | 65.2, 63.4 | unchanged |
| Typical first / a good team's first / second-round pick | 61.5 / 41-52 / 17.4 | unchanged |
| A known No. 1 / No. 5 / No. 10 / No. 14 pick | 126 / 103.5 / 84 / 74.6 | 319 / 169 / 97 / 74.6 |

Hand-built deals through the real evaluation (fresh save): Minnesota refuses three firsts and two role players for
Edwards on value alone (548 short); Cleveland is 27 short on Bane and four firsts for Mitchell, inside its tolerance,
while Orlando is not.

Season runs (hands-off New York, seed 20261126, Azure; saves in `output/tvs/`; baseline `output/tuf1206/floor`):

| Run | In-season trades | Summer trades | Firsts moved (season / summer) | 30-minute players traded | Franchise players traded |
|---|---|---|---|---|---|
| Baseline | 22 (1, 9, 12 by month) | 24 | 2 / 15 | 5 / 4 | 0 |
| `run1` (first build, margins by deal size) | 22 (1, 9, 12) | 24 | 2 / 22 | 2 / 2 | 0 |
| `run2` (margins by the premium; fit still in fixed points) | 22 (1, 9, 12) | 24 | 2 / 22 | 2 / 2 | 0 |
| **`run3` (final code: fit grows with the player's price)** | **23 (1, 9, 13)** | **24** | **3 / 20** | **2 / 6** | **0** |
| `run4` (the four review fixes, before the flatter top) | 21 (1, 9, 11) | 25 | 2 / 21 | 1 / 4 | 0 |
| **`run5` (final code: review fixes and the flatter top)** | **21 (1, 9, 11)** | **25** | **2 / 21** | **1 / 4** | **0** |
| `three` (the code of `run2`, three seasons) | 22, 27, 27 | 24, 32, 30 | 2, 2, 7 / 22, 24, 23 | 2, 1, 2 / 2, 5, 1 | 0 in three seasons |

`run2` made the same deals as `run1` but for the pieces of one (Tyler Herro to Atlanta), so the change to how margins
scale did not move computer-to-computer trading. The starters who moved in the baseline and not here were
swaps of similar players (Zubac for Newell and Okongwu, Dillon Brooks for Harden, Miles Bridges for
Mamukelashvili, Quickley for Dejounte Murray and a second); the ones who still moved brought back a first-round
pick (Trey Murphy, Herro, Gillespie) or were a salary swap (Randle for Paul George).

Three seasons (`output/tvs/three`; the final copy-back dropped its connection, the phase saves arrived, and
`runs/tvs-three` is still on the `canada` worker): volume stays healthy against the earlier three-season baseline
(22, 19, 26 in season and 27, 33, 25 in summer). **A star was bought at a star's price:** in January 2029 contending
Memphis took Deni Avdija from rebuilding Portland for GG Jackson, Oscar Tshiebwe, Aamir Vaughn and four first-round
picks (Portland's own price for him 409, Memphis's value 402). Also: Josh Giddey to Atlanta for Tyler Herro, Jared
McCain, two firsts and a second; Darius Garland to Houston for Reed Sheppard and a top-4 protected first; Santi
Aldama to Boston for three players and a first.

`run5` made the same deals as `run4`: flattening the top did not move computer-to-computer trading (no deal
involved the top six). Against `run3`, five 30-minute players moved over the year (six with Trae Young, 29 minutes,
who went to Sacramento for Keegan Murray, De'Andre Hunter and a reserve) where eight had: Harden for Dejounte
Murray and Young for Murray are still there; the Randle for Paul George swap and Miles Bridges to the Lakers are not.
The review's pick fix is the likely cause (bad teams' next firsts are dearer, which reorders the deals), but with
one seed the difference between five, six and eight is within what a single changed deal does to a season.

Sim time for the season: 13.6 minutes baseline, 14.4 minutes `run1`, 13.8 minutes `run2` (different Azure machines;
not a controlled comparison, but no sign of a slowdown); 13.9 minutes `run3`; 14.6 `run4`; 14.0 `run5`.

Tests: **the whole Python suite, slow tests included, passes on the final code: 3,580 tests, 0 failures**
(2026-12-06, locally, `run_tests_parallel.py --all`, 31 minutes on two workers; run again after the finder's
closest-offers change). Browser tests not run here (no GUI
file changed; the coordinator's GitHub run of an earlier snapshot had 90 browser files, 0 failures). New:
`tests/test_trade_value_scale.py` (24 tests). Updated for the new prices: `test_real_draftee_floor`,
`test_star_returns`, `test_star_market_value`, `test_trade_package_search`, `test_trade_wants`, `test_foundation`
(draft trade-up; in the finder test, the four-asset bound for a star's offers and the fixed -18 window), and the toy
leagues of `test_multi_team_trades` and `test_trade_step4` (their two best players re-rated into the ordinary range
so their hand-built deals still balance; skills unchanged).

**Fit grows with the player's price** (user, 2026-12-06: "situation bonuses should scale with the player's value";
`transactions.scaled_team_fit`, the contender need bonus in `strategic_fit_adjustment`, the wants credit and its cap
in `trade_wants.package_preference`, the fit take-back in `trade_roster`). Tax savings do not scale: money saved is
worth the same whoever the player is, and it was sized against picks, whose prices did not change. With it (`run3`)
eight players of 30 or more minutes moved over the year (baseline nine, `run2` four): Harden for Dejounte Murray,
Trae Young for Keegan Murray, De'Andre Hunter and Achiuwa, Miles Bridges to the Lakers, Gillespie to Atlanta,
Quinten Post to Memphis for a first and a player. One seed, so read it as "the swaps are back", not as a tuned
rate. The user will watch in the playtest for deals that give up too much value for fit.

## Coordinator review, 2026-12-06: four fixes and a flatter top

The coordinator ran the full suite on GitHub (one failure, in a slow test the quick suite skips), priced the league
and hand-built 14 trades, and sent four problems back. All four are fixed here; nothing committed.

1. **The finder returned nothing for the user's Stephen Curry** (`test_trade_finder_preserves_untouchables_and_
   bounded_multi_asset_packages`, a slow test). `find_trade` (one player) is a different path from
   `find_trade_for_assets` and had not been given the lower-aimed retry and the ask-for-more step
   (`find_selling_candidates` now has both). Two other assertions in that test were bounds on the old scale and were
   updated: offers for a star held "at most four assets" (now `FINDER_MAX_PACKAGE_ASSETS`, ten), and the finder's
   window was "-18" (now -18 times the deal scale, as the engine applies it). The assertion the review named (Curry
   draws offers) is untouched and passes.
2. **Lottery picks no longer jump when the slot becomes known** (`pick_asset_value`,
   `trade_value_scale.expected_slot_premium`, `forecast_taper`). A forecast first carries the slot premium by the
   odds of each slot (`pick_position_odds`), in full for the coming draft and 60% as much for each draft beyond it;
   bundled "better of" picks get the same. A pick with no forecast odds uses its projected slot. Pick ceilings of
   128 are now 400 (nothing reaches it).

| Next first (2027 draft) | Before the fix | After |
|---|---|---|
| Sacramento (forecast finish 4th worst) | 94.5 | 146.0 |
| Brooklyn (5th worst) | 94.7 | 147.7 |
| Utah (6th worst; protected) | 61.5 | 63.1 |
| Washington (7th worst) | 93.9 | 144.9 |
| Milwaukee (7th worst) | 94.3 | 148.1 |
| Indiana (15th, mid-table) | 78.8 | 104.2 |
| Philadelphia (16th, mid-table) | 75.1 | 95.5 |
| Detroit (27th, good team) | 39.4 | 39.4 |
| Oklahoma City (29th, good team) | 37.1 | 37.1 |

   Once the slot is known: No. 1 319, No. 3 231, No. 5 169, No. 6 141, No. 8 117, No. 10 97, No. 11 84 (as before
   the fix), so a bad team's pick at about 146 now moves both ways at the lottery instead of only up. Mid-table
   picks do move (about +25): under the 3-2-1 lottery every team that misses the playoffs, and the play-in losers,
   has a real chance at a top-four pick. Later drafts: 2028: highest 98 -> 141, middle 66 -> 76, lowest 38 -> 38; 2029: highest 93 -> 115, middle 69 -> 78, lowest 41 -> 41; 2031: highest 70 -> 74, middle 61 -> 63, lowest 46 -> 47.
   All first-round picks: middle 61.5 -> 63.9, three quarters 71.4 -> 78.0, highest 98.3 -> 148.1. Swap rights are
   priced as before (not asked for; a swap into the lottery is a little under-priced next to the picks).
   Reference trades: Paul George 0.90 -> 0.91, Gobert 1.00 -> 1.01, Mitchell 0.92 -> 0.93, Durant 1.14 -> 1.15,
   Bridges 1.70 -> 1.73, Bane 1.76 -> 1.78 (a good team's picks barely move). Pile checks: a good team's five
   firsts and two swaps 198 -> 202; **the largest hoard is now Brooklyn's best seven at 499 (was Memphis's at 384),
   above the tenth-best player (Tatum, 436)** and below the eighth (Edwards, 527): two of Brooklyn's picks are
   likely lottery picks in the next two drafts. Three good role players vs Tatum: unchanged, 210 vs 436.
3. **The draft-slot floor gives way to what the player has shown** (`trade_value_scale.draft_slot_premium`): whole
   in his draft season, half in his second, none after (it lasted three seasons, one quality point less each).

| Player | Before the fix | After |
|---|---|---|
| Zaccharie Risacher (No. 1, 2024; 49.9 on court) | 186.6 | 68.1 |
| Alex Sarr (No. 2, 2024; 56.7 on court) | 159.7 | 92.7 |
| Reed Sheppard (No. 3, 2024; 58.2 on court) | 131.2 | 65.8 |
| Stephon Castle (No. 4, 2024; 67.7 on court) | 311.1 | 311.1 |
| Donovan Clingan (No. 7, 2024; 68.5 on court) | 274.6 | 274.6 |
| Cooper Flagg (No. 1, 2025; 65.1 on court) | 451.0 | 451.0 |
| Dylan Harper (No. 2, 2025; 67.3 on court) | 351.2 | 351.2 |
| AJ Dybantsa (No. 1, 2026; 50.0 on court) | 280.8 | 280.8 |
| Cameron Boozer (No. 3, 2026; 62.4 on court) | 414.3 | 414.3 |
| Darryn Peterson (No. 2, 2026; 55.8 on court) | 240.6 | 240.6 |
| VJ Edgecombe (No. 3, 2025; 63.1 on court) | 167.8 | 150.0 |
| Kon Knueppel (No. 4, 2025; 65.5 on court) | 210.2 | 210.2 |
| Caleb Wilson (No. 4, 2026; 57.3 on court) | 174.4 | 174.4 |
| Keaton Wagler (No. 5, 2026; 53.5 on court) | 165.4 | 165.4 |

   The players whose price is earned on court (Castle, Clingan, Flagg, Harper, Knueppel) and the 2026 picks who have
   not played (Dybantsa, Peterson, Boozer, Wilson, Wagler) keep their prices.
4. **The finder shows a buyer's best offer, not its first acceptable one** (`finder_sweetened`): it keeps asking
   for the buyer's picks while the buyer still accepts and the user is still short of even, within four added
   picks, eight full checks and ten assets, and the improved offer replaces the one it grew from. For the user's
   Brunson: San Antonio 58 short -> 40 short (Vassell, Kornet, four firsts, four seconds: ten assets, the cap);
   Denver 48 short -> 32. A full package trades a small pick up for a bigger one, and a pick that would overshoot the
   top of the window is skipped for a smaller one. Buyers that found no legal package at all (a salary only
   low-value packages can match: Stephen Curry at 38, $62.6M) get searches aimed at the user's own value of the
   player; on a save where the user owns Curry he draws an offer again (Boston: Paul George, two reserves, a first
   and a second; the user 28 ahead), where the first build of this task returned none.

5. **The top of the curve is flattened above Edwards's level** (user, through the coordinator, 2026-12-06: "Yes,
   flatten it"; `trade_value_scale.flatten_top`). A finished premium above that of on-court quality 74 (441 points,
   Edwards's level) counts `441 + 128 x ln(1 + (premium - 441) / 128)`: slope 1 at the knee (no kink), always
   rising, no ceiling. Applied to the finished premium, so the order of the players is the same as before. Nobody
   at or below Edwards moves, so the reference trades, the young players (Flagg 451, Boozer 414, Harper 351, Duren
   503) and the pile checks are unchanged. `UNTOUCHABLE_PRICE` 600 -> 570 (the same six players: the sixth is 604,
   the seventh 539); the deal scale of the top six falls with their price.

| | Player (age) | Before this task | Steep curve | Flattened |
|---|---|---|---|---|
| 1 | Victor Wembanyama (22) | 95.57 | 2,543 | 896 |
| 2 | Shai Gilgeous-Alexander (28) | 113.56 | 1,517 | 812 |
| 3 | Nikola Jokić (31) | 108.99 | 1,171 | 759 |
| 4 | Luka Dončić (27) | 94.97 | 919 | 706 |
| 5 | Cade Cunningham (25) | 89.97 | 673 | 625 |
| 6 | Giannis Antetokounmpo (31) | 87.62 | 637 | 604 |
| 7 | Tyrese Haliburton (26) | 79.92 | 540 | 539 |
| 8 | Anthony Edwards (25) | 84.13 | 527 | 527 |
| 9 | Jalen Duren (22) | 86.85 | 503 | 503 |
| 10 | Cooper Flagg (19) | 89.35 | 451 | 451 |
| 11 | Jayson Tatum (28) | 74.52 | 436 | 436 |
| 12 | Cameron Boozer (19) | 87.99 | 414 | 414 |
| 13 | Evan Mobley (25) | 79.54 | 391 | 391 |
| 14 | Chet Holmgren (24) | 80.33 | 378 | 378 |
| 15 | Jalen Williams (25) | 79.93 | 372 | 372 |

   Wembanyama is now about 15 ordinary firsts (897 / 61.5), 1.7 times Edwards.
   **Finder offers for an owner of the top four** (saves where the user owns the player; for Dončić the New York
   save with Los Angeles set as the user's team): Dončić one (Charlotte: Coby
   White, Grayson Allen and eight first-round picks; the user 100 short of their own value of him, inside the
   window); **Wembanyama, Gilgeous-Alexander and Jokić none.** Buyers do make offers (Milwaukee for Wembanyama:
   Kel'el Ware, Ryan Rollins, a third player and four firsts, leaving Milwaukee 517 ahead), but the best is about 800
   short of the owner's own value of him (about 1,100 with his role) and no team holds 900 points of assets it will
   part with, so the finder hides them as lowball offers (the star-price rule and the window). The finder is not
   blocking these players; the league cannot pay for them.

## The finder always shows the closest offers (user, 2026-12-06, after the review)

User: "when the user uses the trade finder we can still show the user offers that are too low. Just show the best
offers they can muster if there's nothing close. Let's say minimum 3 offers ... when the user is selling an asset
... The downside is then it might get too easy to get rid of bad assets/contracts, so make sure that isn't the case."

- `transactions.finder_shown_offers` (used by `find_trade` and `find_trade_for_assets`): first the offers inside the
  window that meet a star's price, as before; when the user is selling and fewer than three exist, the closest
  offers below the window fill the list, the best one from each buyer first, each marked `below_asking: true` in the
  payload (the GUI does not label them yet: UI session's files). `finder_sweetened` now keeps its closest version
  even when it stays below the window. `user_facing_trade_candidate_issue` says why an offer is hidden.
- On saves where the user owns the player: Wembanyama three offers (Milwaukee: Kel'el Ware, Brayden Burries, Ryan
  Rollins, five firsts and two seconds, the user 750 short of their own value of him; Washington; Sacramento),
  Gilgeous-Alexander three (Detroit: Jalen Duren, a reserve and two firsts, 308 short; Charlotte; Sacramento), Jokić
  three (Cleveland: Evan Mobley, two reserves and a first, 384 short; Boston twice). They drew none before.
- **Bad contracts are no easier to shed.** Every offer shown is one the other team accepted on its own values, so no
  buyer agrees to anything it refused before, and the only offers added are worse for the user than the window
  allows; offers hidden for being too good for the user stay hidden. Checked on the ten worst contracts in a fresh
  league (`output/trade-value-scale/finder_bad_contracts.py`: LaVine, Jerami Grant, Poole, Sabonis, Paul George,
  Beal, Jalen Green, Ingram, Trae Young, Jaren Jackson Jr.): the new list adds no offer for any of them (six draw
  no offer at all, as before). The same low offers could always be proposed by hand in the trade builder; the
  finder now shows them.
- Tests: `tests/test_trade_value_scale.FinderListTests` (four), and `test_foundation`'s finder test allows
  below-asking offers outside the window.

## Open, for the user

- **Value bars in the game stop at 100 to 120** (`gui/app-trade-tiles.js` `TRADE_VALUE_SCALE` and the colour scale of
  90; `gui/assets-desktop.js` `blockValueBar`; the "Trade Value" ring on the player card). The numbers are right;
  every star's bar is full. UI session's files, not touched here.
- **Bridges and Bane read as overpays of about 1.7 times**, as proposed.
- **The largest hoard of firsts now out-values the tenth-best player** (Brooklyn's best seven 499 against Tatum
  436), since bad teams' coming firsts carry the top-of-draft premium by their odds. A good team's five firsts and
  two swaps are 202. A stronger pile discount would restore the check; not done without a decision.
- **Mid-table teams' next first rose by about 25** with the same fix (their real chance at a top-four pick).
- **Starters moved:** five or six in the final-code season against eight before the review fixes and nine in the
  baseline; one seed.
- **The GUI does not yet mark a below-asking offer** (the payload carries `below_asking`); in the finder it looks
  like any other offer, with its true numbers.
- **Swap rights** are priced as before; a swap into the lottery is now a little cheap next to the picks.
- **Fit against value:** fit, need and wants bonuses now grow with the player's price (see above). Watch in the
  playtest for trades that give up too much value for fit; tax savings, personality and roster-space bonuses are
  still fixed points.
- **Stars bought:** none in the one-season runs (none in the baseline either); one in the three-season run
  (Avdija for three players and four firsts, see "Results").
- **The finder's two additions** apply to every sale by the user, not only stars: more offers may appear than before
  for ordinary players too.
- **Trade-talk wording** ("less than a second-round pick more") understates gaps on star deals.
- **Saved numbers on the old scale** (bids, refused prices, logged evaluations): start the playtest from a new save.

## Audit: what else assumes the old top of the scale (helper agent, 2026-12-06)

About 150 places across the trade code read a price next to a fixed number. The seven marked "checked" were read
again by hand; the rest is the helper's list and should be confirmed line by line during the build. The build is
therefore larger than "add a premium and re-base four constants". The groups, most consequential first:

1. **Fixed margins on the gap between two packages** (checked). A computer-to-computer deal goes through when
   neither side is more than 9 points short and the two together are no more than 2 short
   (`transactions.ai_trade_candidate_accepted`, `trade_counters.AI_NEGOTIATION_FLOOR/SUM`, `multi_team_trades`,
   `trade_targets.ranked_packages`); counters need a gap of at most 20 and may overshoot by 15
   (`trade_counters`); the finder shows the user offers between -18 and +28 (`user_facing_trade_candidate_ok`);
   pairings survive a zone of -4 or -44 (`trade_targets`, `trade_user_offers`); talks use 5, 6, 8, 10, 20, 24
   (`trade_market`, `trade_talks`). In a deal for a player priced 500 these are a rounding error, so star deals
   would need both sides almost exactly even. They need to grow with the size of the deal (for example the larger
   of today's number and a share of the bigger package).
2. **The package search cannot build a star's price** (checked). `buyer_offer_packages_for_value` keeps packages
   worth 34% to 148% of the target with at most four assets, and at most two firsts per pick group; picks-only
   offers need 38%. Four ordinary assets do not reach 34% of 500. The star-sized package builder from
   TRADE-USER-FREEDOM (`trade_star_offers.star_price_packages`) would have to serve computer buyers too.
3. **"Untouchable" by price** (checked). `untouchable_standing` uses prices of 82 and 94. With the premium about
   80 players pass 94 (five do today), and they would drop out of every search. Re-base to the new scale (today 94 is about the
   fifth-highest price; the same standing is about 650).
4. **Rules that compare a pick or a young player with a share of the star's price** (checked):
   `premium_return_issue` (firsts worth 25% and 50% of the price), `trade_stars.young_centerpiece` (60%),
   `comparable_star` (80%), `trade_star_offers._young_piece` (50%), `STAR_YOUNG_PRICE` 80,
   `HISTORIC_ICON_MIN_OVERPAY` 30 and the 30% icon overpay, `STAR_PRESCREEN_MARGIN` 20. On a steep scale the same
   shares mean a much smaller gap in quality, so each needs a new number or a count-based test.
5. **Raw value screened against the target's price** in the package search (`value >= 72 and target_value < 70`,
   `value > target_value * 1.08`): with a target of 1,000 they stop protecting the buyer's own good players.
6. **Small bonuses in points** (team fit up to about 20, tax savings capped at 60, personality capped at 10, wants
   capped at 4, concentration bonus 3): they stop mattering in star deals. Mostly acceptable; the own-player
   premium is a share of the price (up to 30%) and now dwarfs them, which widens the gap between what a seller
   asks and a buyer pays for a star.
7. **Rookie floors against pick prices:** the helper flags the same draft-night jump as open question 5.
8. **Numbers stored in saves on the old scale:** bids in the negotiation ledger, refused prices in trade talks,
   package values in player tenure, logged trade evaluations (report cards, the season slideshow's biggest
   trades). Old saves do not matter (rule 5), but a season run must start from a fresh save.
9. **Display** (UI session's files): `TRADE_VALUE_SCALE` 120 and the colour scale of 90 in
   `gui/app-trade-tiles.js` (checked), the block bar and the player card ring out of 100, the acceptance dial
   (pins once the gap passes about 11). The command-line game has the same bars and a difficulty filter of 12 to
   34 points; it is retired, so left alone.
10. **Two meanings of "trade value":** the roster page sends the raw value (`save.py`, about line 5670) while the
    trade pages send the market price under the same name. After the change the two differ by hundreds for stars.

What this means for the plan: steps 4 and 5 become one larger step. Order: the premium and pile discount; margins
that grow with deal size; untouchable and star-rule numbers; the package search for star targets; then season runs.
Trade volume for ordinary players should hold (their prices and margins do not move); deals for the top 130 players
are where behaviour changes, and where the Azure runs must be read closely.

## Resume state

At review again after the coordinator's four fixes and the flatter top; nothing committed. All runs read
(`output/tvs/run1` to `run5`, `three`); the whole Python suite passes on the final code. Helper scripts and before/after
files for the review numbers: `output/trade-value-scale/` (`review_prices.py`, `review_before.json`,
`review_after.json`, `finder_top.py`, `finder_diag.py`, `after2.json` steep curve, `after3.json` flattened).
Next: the coordinator's review and full-suite run on GitHub (browser tests), the user's playtest.
