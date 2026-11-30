# STAR-FA-PRICES: stars signing for about $16M; one market-based extension price

Progress: 6/6 - round 2 done with its two-summer run, ready for the coordinator's review

Owner: Claude (side session, worktree `sharp-jepsen-3b5c3d`, branch `claude/sharp-jepsen-3b5c3d`). Not pushed to main.

## Round 2 (2026-11-30): starters, injured players, and the team's own limit
The coordinator held the extension price back: it priced from free-agency asks, and plain "starters" still asked
minutes x $0.48M, so good young starters could be locked up for a bench salary. Three changes, rebased onto current
main (the earlier pay-cut commit is gone; the star fix is still on this branch until main has its copy):

1. **Starters get the contract model's price** (`contract_ai.starter_market_ask_millions`): the same formula the star
   labels use (value, label, age, health, asking multiplier, grown with the cap, never above his maximum), for the
   "starter" label and for specialists under 24 minutes. The minutes rule stays as a floor. Free agency
   (`play.with_star_market_ask`) and extensions (`open_market_price_millions`) both use it. **This covers
   TEN-SEASON-2's "free agents rated 60 to 70 all sign for about $15M" finding.**
2. **An injured player is priced at his healthy minutes** (`contract_ai.market_pricing_player`). A player out injured has
   no minutes in that day's coach projection, so the contract model read him as a bench player: Jimmy Butler, Brandon
   Ingram and Dereck Lively in a new save, Kon Knueppel after his April knee surgery. Trade values already read such a
   player at his usual minutes (`transactions.trade_value_role_minutes`); contract prices now do the same.
3. **AI teams respect their own limit** (`save.process_ai_extensions`). Before this, an AI team extended whenever the
   talks produced any offer, even with no agreement. Now it pays at most its walk-away share of his market value
   (the share talks already compute from fit, team phase, financial discipline and star chasing: 0.72 to 1.11). In
   the opening save 37 of the 115 eligible players are on a team whose share is below his price (mostly older
   players on rebuilding or disciplined teams: Anthony Davis, Paul George, Gobert, LaVine).

No ratings changed. The random-number order is unchanged (the team's share comes from its own seeded draw); prices,
who waits and which teams pass change.

**What can still stop an AI extension:** not due yet (the team's timing); the team's "we pass" check (29+, 22+
minutes, ask $12M+, and poor production, a losing record, or 32+ with a $18M+ ask); the season ceiling (9 rookie-scale,
27 veteran); priority below the team's bar; talks that produce no offer; he waits for free agency (his limit under 90%
of market value); the new team limit; and the hard cap.

### Jimmy Butler at 37: how age enters the price and the length
His extension price is $34.3M for one season (market value $36.1M less 5%), against $56.8M this season. How it gets
there:
- **Label:** a player 36 or older who still plays 25+ healthy minutes and is still good (on-court value 62+) is a
  "veteran star" (`contract_role_tier`). Butler: 30 healthy minutes, on-court value 68 (he is injured in the new save,
  so before round 2 he read as a bench player at $12.5M).
- **Price:** the contract model's value-based amount, then three age terms: 7% off from 35 (14% from 38); a heavier pull
  toward his current salary from 34 (37% of the way to $56.8M for a veteran star, against 18% for a regular starter);
  and the health-risk deduction, which is small for him (risk 2.5, the deduction starts at 4). Then the usual 8%
  asking margin and cap growth.
- **Length:** one season from age 36 (`preferred_contract_years`); 33 to 35 get two.
- **Is that intended?** Yes for a 37-year-old who is still a top-60 player: real teams have paid that age bracket on
  one- and two-year deals at or above this level (Curry, Durant, LeBron). The weak spot is the injury itself: the
  health-risk score does not treat his current injury as a risk, so the price does not drop for it. That belongs to
  the health model, not the contract price. In practice his team will not pay it: Golden State's own limit for him
  is the lowest in the league (0.72 of market value, $26.0M), so the AI passes and he plays out his deal.

### AI teams and talks that end without agreement
Round 1 signed an AI extension whenever the talks produced any offer, even with no agreement, because the price was
no longer the talks' number. Round 2 adds the team's side back: the team pays at most its walk-away share of his
market value (the same share the talks use, from fit, team phase, financial discipline and star chasing), and passes
otherwise. A team can no longer be made to pay a market price its own valuation rejects.

### Extension candidates by displayed overall (new 2026 save, seed 7; millions)
| Overall | Players | Contract model ask (median) | Market value before round 2 | Market value now | Now / model ask |
|---|---|---|---|---|---|
| 84+ | 5 | 42.2 | 54.1 | 54.1 | 1.24 |
| 80-84 | 9 | 30.2 | 32.6 | 33.3 | 1.07 |
| 76-80 | 39 | 18.6 | 13.4 | 23.7 | 1.17 |
| 72-76 | 49 | 9.3 | 10.4 | 10.7 | 1.18 |
| under 72 | 13 | 6.0 | 6.1 | 6.1 | 1.07 |

| Player | Overall | Model ask | Before | Now | Real deal |
|---|---|---|---|---|---|
| Domantas Sabonis | 77.5 | 21.1 | 15.6 | 22.6 | paid $48.6M on his current deal (signed 2023) |
| Michael Porter Jr. | 77.5 | 21.8 | 14.7 | 22.1 | |
| Jalen Green | 76.1 | 19.3 | 12.9 | 22.5 | |
| Dejounte Murray | 77.4 | 20.3 | 13.4 | 21.3 | |
| Brandon Ingram (injured) | 77.9 | 16.0 | 12.7 | 26.4 | |
| Jimmy Butler (injured, 37) | 81.6 | 16.0 | 12.5 | 36.1 | |
| Dereck Lively (rookie scale, injured) | 78.5 | 16.0 | 12.0 | 27.9 | |
| Cason Wallace (rookie scale) | 77.6 | 18.1 | 13.4 | 26.0 | |
| Jaylin Williams | 79.6 | 18.6 | 9.6 | 26.8 | now waits for free agency (limit far below) |
| Andrew Nembhard | 75.1 | 15.4 | 14.4 | 19.0 | |
| Haliburton, Towns, Giannis, Pritchard | | | | unchanged | (star labels) |

Eight players now wait for free agency (three before): Moses Moody, Okongwu, Avdija, Isaiah Joe, Jaylin Williams,
Isaiah Jackson, Kyle Filipowski, GG Jackson. All are paid far below their market value, so the most an extension may
pay them is under 90% of it.

### Against 82 real veteran deals (2025 and 2026 summers; real first-year salary / game price, median)
| Real salary | Deals | Before round 2 | Now | Middle half now |
|---|---|---|---|---|
| All | 82 | 1.03 | 0.97 | 0.71-1.19 |
| $30M+ | 18 | 1.19 | 1.19 | 1.05-1.38 |
| $15-30M | 24 | 1.42 | **1.11** | 0.92-1.25 |
| $5-15M | 40 | 0.82 | 0.71 | 0.50-0.90 |

Not fitted to any one deal. Deals that read as outliers rather than targets:
- **Consensus overpay:** Trae Young ($49.5M real, game $21.7M as a starter).
- **2026 bargains:** Kuminga $6.1M, Simons $6.0M, Melton $5.5M, Smart $6.1M real; the game prices them $15-18M. Day'Ron
  Sharpe ($10.0M, game $25.0M), Keon Ellis ($8.8M, $20.2M), Mark Williams ($11.7M, $21.7M) too. This is why the
  cheapest band moved the wrong way: the 2026 market had little cap room, which the game's ask does not know about. In
  free agency an ask with no bidders drops 10% a day, so these come down on their own. An extension has no such
  correction, but the team's limit above applies.
- **Porziņģis** ($19.5M real, game $39.3M): injured in the new save, so the healthy-minutes rule prices him as the
  starter his ratings say he is; his injury history takes only a little off. Worth watching.
- Real teams paid veterans more than the game: Draymond Green $27.7M (game $19.0M), Dillon Brooks $22.5M ($15.6M),
  McCollum $21.0M ($15.6M).

### Two-summer run (Stage 2, laptop, seed 20261126, 2026-11-30)
Ran alone at low priority in 24 minutes, no crash, peak memory 4.9 GB. The three audit errors are standing notes also
present at the start of a new save (players in an unlisted status, an award check, a staff-slot check).

Free-agent spending, first-year salaries of every signing June-September (millions):

| Summer | Before (current engine) | Round 1 (current engine) | Round 1 (Stage 2) | Round 2 (Stage 2) |
|---|---|---|---|---|
| 2027 | 433.7 | 427.6 | 368.4 | 387.4 (re-signings 2 deals $13.0M, open market 40 deals $374.4M) |
| 2028 | 478.8 | 579.0 | (run stopped) | 432.1 (re-signings 4 deals $64.9M, open market 38 deals $367.2M) |

Signed salary by displayed overall (re-signings and open-market deals; median, lowest-highest):

| Overall | Before 2027 | Before 2028 | Round 2 2027 | Round 2 2028 |
|---|---|---|---|---|
| 80-84 | 14.1 (11.4-28.3), 4 deals | 10.9 (7.3-25.9), 4 | 15.2 (7.5-24.2), 4 | 25.4 (16.1-25.8), 3 |
| 76-80 | 10.9 (3.8-21.5), 14 | 10.7 (3.4-21.5), 16 | 13.9 (3.6-16.7), 13 | 9.6 (3.8-25.9), 16 |
| 72-76 | 6.2 (1.9-22.8), 28 | 4.8 (1.9-21.5), 30 | 4.5 (1.9-18.6), 25 | 6.9 (0.0-20.5), 23 |

**What this says about TEN-SEASON-2's "everyone rated 60 to 70 signs for about $15M":** the asking price is fixed (a
starter now asks his contract-model price), but a player who changes teams still signs near the mid-level exception,
because almost no team has cap room when the market opens: none in summer 2027 of this run, two in 2028 (Brooklyn
$16.2M, Dallas $23.7M). A team over the cap can pay a newcomer at most the mid-level (about $15.6M), whatever his
price. That is the "likely cause" TEN-SEASON-2 named, now confirmed. Pricing cannot fix it; it is the league's
payroll level (how much room teams leave themselves each summer). Proposed as its own follow-up.

AI extensions per league year (target about 36: 9 rookie-scale, 27 veteran):

| Run | 2027-28 | 2028-29 (through Oct 1) |
|---|---|---|
| Before (current engine) | 33 (27 veteran, 6 rookie-scale) | 25 (16, 9) |
| Round 1 (current engine) | 33 (27, 6) | 32 (23, 9) |
| Round 1 (Stage 2) | 37 (27, 10) | (run stopped) |
| **Round 2 (Stage 2)** | **37 (27, 10)**; July 15, August 17, September 2, October 3 | **28 (20, 8)**; July 8, August 18, September 2 |

Stars who could extend in 2027-28 (top 40 by displayed overall), Stage 2: 12 of 18 extended (round 1: 14 of 19), so
neither all sign nor all wait. Extended: Dončić $54.2M, Edwards $54.7M, Haliburton $46.6M, Barnes $45.9M, Derrick White
$41.7M, Jalen Johnson $40.4M, Clingan $37.5M, Jarrett Allen $36.5M, Cunningham $36.2M, Castle $36.2M, Maxey $31.8M,
Markkanen $29.6M. Not extended: Anthony Davis, Embiid, Mobley, Morant, Zubac, Adebayo. The veteran ceiling (27) was
reached in 2027-28, so some of these were simply after it filled.

Tests: no code changed after the focused runs (152 tests across 13 touched modules, the new ones included, all pass). The
coordinator's full suite on main covers the merged star fix; round 2's full suite is for the merge.

### Tests (round 2)
New in `tests/test_star_fa_prices.py`: `StarterPriceTests` (4), `InjuredPlayerPriceTests` (2), `AITeamLimitTests` (2).
No test changed or deleted this round.

## TL;DR
- Stars no longer sign for about $16M. The contract model called many two-way stars "specialists", and that label had
  no star price, so their ask fell to minutes x $0.48M. In the before run Giannis signed with New York for $16.1M; with
  the fix Miami keeps him for $45.1M a year.
- Extensions now cost what the player could get on next summer's open market, less 5% for signing early. One rule for
  AI teams, contract talks and the old extension builder. The 95%/80% pay-cut floor and the 1.45 correction are gone
  (user decision, 2026-11-29).
- AI teams sign about as many extensions as before (33 a season on the current engine, 37 on Stage 2); about three
  stars in four who can extend do, the rest wait.

## What was wrong (bug 1)
- The contract model sorts players into role labels. A very good player who is not a high-usage shot creator is
  labelled an "elite specialist". On today's ratings that catches 22 of the 60 best players (Tatum, Mobley, Adebayo,
  Holmgren, Mikal Bridges, Jalen Williams, Anunoby, Towns, LaMelo Ball and others).
- The open-market star price (`contract_ai.star_market_ask_millions`) only covered the creator labels. A "specialist"
  got no star price, so his ask fell back to the old placeholder of minutes x $0.48M (35 minutes = $16.8M).
- Few teams have cap room when the market opens (2027: only Memphis, $34M; 2028: only Sacramento, $12.7M), so any
  team could pay that $16M with its mid-level exception. The star took it on the first days.
- It was not the September 1 roster pass, the daily ask drop, or his old team losing his rights.

Reproduced on a two-season hands-off run (current engine, seed 20261126, `output/star-fa-before`), stars = top 80 by
displayed overall at the end of that summer:

| Summer | Player | Age | Overall | Before: signed | Before: ask | After: signed | After: ask |
|---|---|---|---|---|---|---|---|
| 2027 | Kevin Durant | 39 | 82.0 | HOU $28.3M x2, own rights, Jul 2 | $30.1M | stayed on his contract (no free agency) | |
| 2027 | Giannis Antetokounmpo | 32 | 87.9 | (under contract) | | MIA $45.1M x4, own rights, Jul 2 | $44.4M |
| 2028 | Giannis Antetokounmpo | 33 | 85.7 | NYK $16.1M x3, mid-level, Jul 2 | $16.8M | (signed in 2027) | |
| 2028 | Kristaps Porziņģis | 33 | 85.8 | MIA $15.1M x3, mid-level, Jul 1 | $13.4M | Golden State keeps him, $33.0M x3 (re-signed in June) | |
| 2028 | Anthony Davis | 35 | 82.2 | (under contract) | | WAS keeps him, $26.0M x1, Jun 17 | |
| 2028 | Stephon Castle | 23 | 84.0 | (extended) | | SAS $26.1M x4, own rights (restricted) | $26.1M |
| 2028 | Derrick White | 34 | 81.5 | BOS $25.9M x4, own rights | $28.7M | BOS $25.8M x4, own rights | $28.6M |

Free-agent spending (first-year salaries of every contract signed June-September, current engine):

| Summer | Before | After | Where it moved |
|---|---|---|---|
| 2027 | $433.7M | $427.6M | about the same |
| 2028 | $478.7M | $579.0M | teams re-signing their own good players in June: $24M before, $158M after (Davis, Morant, Avdija, Jalen Green, Sabonis, Monk); open-market deals fell from $434M to $404M |

So the money moved to the right players (good players stay with their teams at fair prices instead of leaving for
mid-level deals). It did not inflate everyone else.

## What changed
1. **Star price on the open market** (`contract_ai.market_price_tier`): a specialist who starts (24+ minutes) is
   priced on the same ladder as creators: all-star value (player value 78+, on-court value 70+, 26+ minutes) as an
   all-star core player, otherwise as a high-end starter. The label itself is unchanged everywhere else (player
   preferences, salary comparisons). Free-agent asks now: Giannis $52.9M, Tatum $38.2M, Embiid $36.6M, Davis
   $36.7M, Wembanyama $42.7M (his maximum); all were about $15-17M.
2. **One extension price** (`contract_ai.extension_price`, used by `save.process_ai_extensions`, `contract_talks`
   and `app_actions.extension_offer_terms`): his open-market price next summer (`open_market_price_millions`: the same
   rules free agency uses, with the star fix), less a 5% early-signing discount, never above the first-year limit
   (his maximum; for a veteran also 140% of the greater of his salary and the average salary). He waits for free
   agency only when that limit is under 90% of his market value.
   - **AI teams:** who extends is still decided by the team's priority, its "we pass" check, the season ceilings
     (27 veteran, 14 rookie-scale) and the hard cap. The negotiation now only sets the deal's length; the salary is
     his extension price (it was the negotiation's result, then the pay-cut bar, then the 1.45 rescue). The small
     salary nudge for a hot or cold season is no longer applied to the salary. Removed: `ai_extension_rescue_offer`,
     `AI_EXTENSION_MODEL_UNDERPRICE`.
   - **Contract talks:** his ask is the extension price; your team's pull (88-104% of it), leverage and length still
     move his hidden number as before. The pay-cut floor is gone (`pay_cut_bar` removed).
   - **Old extension builder:** the price is the extension price. Its own 67-99% "flexibility" discount no longer
     lowers the price (flexibility still feeds his interest). The page's "x% of his ask, from his flexibility" hover
     text is now out of date (GUI file, not touched: follow-up).
3. **The 5% discount is a judgement call.** Real cases where players took far less than the market (Brunson 2024,
   Derrick White 2024) came from the extension limit, which the rule handles separately. I found no measurement of a
   voluntary discount beyond the limit; 5% is a year of security and no injury risk, and smaller than the game's own
   premium for non-guaranteed money (8%+).
4. **Determinism:** no new random draws; the AI still runs its negotiation for the deal's length, so the random
   order is unchanged. Outcomes change by design (prices, who extends, who re-signs).

## Extension prices, before and after (same 115 players)
Fresh 2026 save (seed 7), every extension-eligible player in the league (`scripts/extension_bar_report.py`).

| Ages | Players | Waited for free agency before | Wait now | New price / old price (median) | New price / current pay (median) |
|---|---|---|---|---|---|
| 24 and under | 32 | 1 | 0 | 0.81 | 1.92 |
| 25-30 | 64 | 14 | 3 | 0.83 | 0.92 |
| 31 and over | 19 | 8 | 0 | 0.87 | 0.71 |

Of the 92 who could extend before, 63 are now cheaper and 24 dearer. The three who now wait are underpaid players
whose limit sits below their market value: Okongwu ($23.6M limit), Avdija and Isaiah Joe ($19.8M).

| Player | Age | Paid now | Old price | Market value next summer | New price | Limit |
|---|---|---|---|---|---|---|
| Tyrese Haliburton | 26 | 55.7 | 52.9 | 52.5 | 49.9 | 58.5 |
| Karl-Anthony Towns | 30 | 61.0 | waited | 36.2 | 34.4 | 64.1 |
| Giannis Antetokounmpo | 31 | 62.8 | waited | 54.8 | 52.1 | 65.9 |
| Andrew Nembhard | 26 | 21.0 | 19.9 | 14.4 | 13.7 | 29.4 |
| Payton Pritchard | 28 | 8.3 | 22.9 | 19.7 | 18.7 | 19.8 |

## How the game's market price compares with real deals
Every real veteran deal of $5M+ signed in the 2025 and 2026 summers (82 deals, `scripts/market_price_vs_real.py`,
cap shares so cap growth does not count). Real / game, median and middle half:

| Real first-year salary | Deals | Real / game (median) | Middle half | Game within 20% |
|---|---|---|---|---|
| All | 82 | 1.03 | 0.77-1.34 | 34 |
| $30M and up | 18 | 1.19 | 1.05-1.38 | 10 |
| $15-30M | 24 | 1.44 | 0.99-1.90 | 7 |
| $5-15M | 40 | 0.81 | 0.56-1.01 | 17 |

- With the label fix, stars are close: Mitchell 1.02, Wembanyama 1.02, Jalen Williams 1.01, Kawhi 1.06, Duren 1.10,
  Holmgren 1.17, SGA 1.19. Some of the gap at the top is deals analysts call overpays (Fox, Banchero, Reaves around
  1.3-1.4); I did not fit to them. So there is no 1.45x underpricing left at the top; about 15% at most.
- Real underpricing remains in the middle: regular starters the model labels plain "starter" are still priced by
  minutes x $0.48M (Keyonte George 1.99, Christian Braun 1.63, Ayo Dosunmu 1.57, Coby White 2.18). Trae Young (3.3)
  is the extreme case: the model labels him a starter and prices him at $15.0M against a real $49.5M (a deal the user
  sees as an egregious overpay, so the right number is somewhere in between).
- Cheap veterans are priced a little high (median 0.81).
- Follow-up (not done here): give the plain "starter" label a price from the contract model instead of the minutes
  rule. That touches every mid-level free agent and every such extension, so it is its own task.

## AI extensions per season
Board baseline about 36 a season (9 rookie-scale, 27 veteran). Season ceilings 27 veteran, 14 rookie-scale.

| Run | League year | Rookie-scale | Veteran | Total | July | August | September | October |
|---|---|---|---|---|---|---|---|---|
| Before, current engine | 2027-28 | 6 | 27 | 33 | 12 | 12 | 2 | 7 |
| After, current engine | 2027-28 | 6 | 27 | 33 | 15 | 15 | 1 | 2 |
| After, Stage 2 | 2027-28 | 10 | 27 | 37 | 14 | 19 | 1 | 3 |
| Before, current engine | 2028-29 (to Oct 1) | 9 | 16 | 25 | 9 | 10 | 6 | - |
| After, current engine | 2028-29 (to Oct 1) | 9 | 23 | 32 | 14 | 17 | 1 | - |

Stars who could extend in 2027-28 (top 40 by displayed overall): before 13 of 18 extended; after 13 of 18 (current
engine) and 14 of 19 (Stage 2). After the change Dončić, Haliburton, Edwards, Barnes, Cade, Embiid and Jalen Johnson
extend; Davis, Durant, Mobley and Morant do not. Neither all extend nor all refuse.

The Stage 2 run was stopped by the cloud machine (out of memory) at the 2028 play-in, so Stage 2 gives one summer and
one full extension year. Its 2027 summer had no star free agents in this seed (the stars extended). The free-agent
before/after table therefore comes from the current engine; contract pricing does not depend on the game engine.

## Tests changed (none deleted)
- `tests/test_extension_builder_payload.py`: `test_shared_rule_equals_the_original_submit_math` became
  `test_price_is_his_market_value_less_the_early_signing_discount` (the old flexibility discount is gone); my earlier
  pay-cut-bar test was replaced; new `test_the_room_prices_from_his_market_value`; the waiting test now checks the
  limit against market value; the sample player for the price tests skips a player who waits.
- `tests/test_contract_talks.py`: `PayCutTests` became `ExtensionPriceTests` (his number follows his price, not his
  current pay; a limit far below market value means he waits); `ordinary()` and `make_facts()` no longer set a
  current pay.
- `tests/test_contract_talks_free_agents.py`: `test_his_number_has_no_pay_cut_bar_and_the_top_signs_at_once` asserts
  `waits_for_free_agency` is false instead of calling the removed `pay_cut_bar`.
- New `tests/test_star_fa_prices.py` (market tier and star ask).

Test run: `scripts/run_tests_parallel.py --match "free_agen|contract|extension" --workers 2` (122 modules):
1,637 tests, 0 failures, 0 errors, 46 skipped.

## Scripts (reruns)
`scripts/star_fa_report.py` (star signings, spending, cap room), `scripts/extension_counts.py`,
`scripts/star_extension_outcomes.py`, `scripts/extension_bar_report.py`, `scripts/market_price_vs_real.py`,
`scripts/season_almanac_run.py --engine stage2`. `scripts/star_fa_replay.py` replays a summer from a snapshot but
keeps the asks already set in June; use full runs for price changes.

## Follow-ups
- GUI (`gui/app.js`): the old extension builder's hover text "x% of his ask, from his flexibility with your team".
- The plain "starter" label's minutes x $0.48M price (see above).
- Stage 2 hands-off runs run out of memory in season 2 on a 16 GB worker (`gc.disable()` in the harness).

## Earlier notes (before the user decision)

## The no-pay-cut bar in numbers (for the user's decision; the rule is not settled)

Measured on a fresh 2026 save (seed 7), every extension-eligible player in the league (115), with
`scripts/extension_bar_report.py`. "Ask" is the contract model's price an extension starts from. "Bar" is 95% of his
current pay under 31, 80% from 31. The bar sets the price when it is above the ask. He waits for free agency when the
bar is more than 1.45 times the ask (AI teams' rule).

| Ages | Players | His pay / his ask (median) | Bar sets the price | Waits for free agency |
|---|---|---|---|---|
| 24 and under | 32 | 0.42 | 4 | 1 |
| 25-30 | 64 | 1.10 | 33 | 14 |
| 31 and over | 19 | 1.77 | 14 | 8 |
| All | 115 | | 51 (44%) | 23 (20%) |

Named examples (millions; the old builder's price without the bar was 67-99% of the ask, depending on his
flexibility with your team, typically about 80-90%):

| Player | Age | Paid now | Extension ask | Bar | Without the bar | With the bar (AI rule) | His free-agent ask next summer |
|---|---|---|---|---|---|---|---|
| Tyrese Haliburton | 26 | 55.7 | 42.5 | 52.9 | about 34-42 | 52.9 | 49.0 |
| Karl-Anthony Towns | 30 | 61.0 | 34.1 | 58.0 | about 27-34 | waits for free agency | 35.0 |
| Giannis Antetokounmpo | 31 | 62.8 | 32.0 | 50.2 | about 26-32 | waits for free agency | 52.9 (after the star-price fix; about 16 before) |
| Andrew Nembhard | 26 | 21.0 | 15.4 | 19.9 | about 12-15 | 19.9 | (not a star) |
| Payton Pritchard | 28 | 8.3 | 22.9 | 7.9 | about 18-23 | about 18-23 (bar does not bind) | (not a star) |

(The design note's Haliburton figure, $25.7M, came from an older save and older ratings. Today's fresh save asks
$42.5M. The pattern is the same.)

**What this says:**
- The bar mostly covers for extension asks that are too low. Many asks sit exactly on the contract model's per-role
  caps: $6.0M (the "depth" cap: Claxton, Monk, Grant Williams), $16.0M (the "rotation" cap: Butler, Ingram) and
  $32.0M (the "specialist" cap: Giannis, Anthony Davis). The role label, not the player, sets those numbers. Players 31
  and over are paid 1.77 times their ask at the median. Young players on rookie and minimum deals are paid far
  below their ask, so for them the bar never matters.
- The same label problem is why stars signed cheaply in free agency (below): the "specialist" label gave a star no
  market price at all, so his ask fell back to minutes x $0.48M. The free-agent fix prices those stars properly;
  it does not change extension asks, so this table is the same before and after it.

**A cleaner rule (proposal only, not built):** price an extension from what he could expect on the open market next
summer (the free-agent star price, `contract_ai.star_market_ask_millions` with `market_price_tier`, or the fitted
ask below star level), with a small discount for the security of signing early. He waits for free agency when your
price is clearly below that expected market price, not when it is below his current pay. A player on a bad
contract (Towns, Butler) would then extend at his market value instead of refusing, a cheap young player would ask
his market value (as now), and the 1.45 fudge factor and the 95%/80% bar could go. It needs the extension asks to
use the same tier fix as free agency first, or the low "specialist" and "rotation" caps would carry over.
