# FA-CONTRACT-YEARS: how many years a free agent wants

Progress: 7/7 - done; committed on `claude/cool-pike-5853d3` (not pushed or merged)

Owner: Claude (side session, worktree `cool-pike-5853d3`, branch `claude/cool-pike-5853d3`). The branch carries
FA-OPENING-ASKS (`claude/strange-wilbur-6064ba`, merged in as its base because it is not on main yet), so merging this
branch merges both. Commits on this branch only; not pushed, not merged. The coordinator reviews and merges.

## TL;DR
- **The rule.** How many years a free agent wants now comes from real deals: his price as a share of the cap, his
  age, whether he is asking for the minimum, and whether he is a restricted free agent. Each player's own lean toward
  long deals is the same draw that sets the "Security" priority shown in contract talks. Before, the rule was fixed
  dollars ($18M or more: 4 years, $8M or more: 3, else 2), set when asks were twice real prices.
- **Result (three seasons, same seed).** Open-market deals for players ranked 61-450 went from 0 / 80 / 19 / 1% (one,
  two, three, four-plus years) to 31 / 50 / 12 / 7%. Real new-team deals of 2025-26: 30 / 36 / 18 / 15%. Every
  summer deal of those players: 30 / 42 / 15 / 14%, against 27 / 33 / 21 / 18% real (before: 9 / 59 / 22 / 10%).
- **Still short at the long end.** At the prices they signed for, the fit expects 30% three- and four-year deals
  (real deals at real prices: 29%). The game gave 19%. Most of that gap is who reaches the market, not the rule: the
  players who lean hardest toward short deals sign one-year deals and come back every summer.
- **Prices and payroll** are roughly unchanged. Open-market prices for ranks 61-120 read lower (0.81 of the real
  price, against 1.05), but the players differ after the first summer. Median payroll is higher at two summer starts
  and the mean is lower; neither moves in a clear direction. Buyouts rose from 5 to 22 over two seasons: more
  veterans are on one-year deals, as in the real league.
- **Found on the way:** Indiana shut Tyrese Haliburton down in March 2029, and the June pass then re-signed him for
  one year at the minimum ($4.3M). That is an older problem in the June pass (it reads projected minutes), not this
  change; follow-up below.

## 1. What was wrong
`contract_ai.market_offer_preferred_years(age, ask)` set the years a free agent wants from his ask in fixed dollars:
- ask of $18M or more: 4 years;
- $8M or more: 3;
- otherwise 2;
- at most 2 from age 35, 1 from age 38.

Every free-agent deal length passes through it. Computer teams bid exactly the years he wants (capped by the legal
limits). A bid shorter than he wants scores lower with him, and so does the user's offer. Contract talks show it.

The thresholds date from when free agents asked about twice real prices. FA-OPENING-ASKS moved the asks of players
ranked 61-450 to the real price plus 10%, and most rotation players then asked under $8M. In its three-season run
80% of their open-market deals were two years (real 35%), none were one year (real 32%), and the dollar thresholds
did not grow with the cap.

## 2. What real deals say
The real deals: `data/research/contract_structure_evidence.json`, every free-agent deal of the 2023-2026 summers (the
2023 agreement): own-team re-signings and new-team deals, 387 deals. Rookie-scale deals and extensions are left out.
Each player is ranked by the game's on-court value in a fresh 2026 save (the yardstick of the star rules and the June
price fit). Script: `scripts/research/fit_contract_years.py`.

**What sets the length** (shares of 1 / 2 / 3 / 4+ years):
- **Price.** Deals above the minimum: 18 / 62 / 18 / 2% at 3-5% of the cap, 8 / 36 / 34 / 22% at 5-8%,
  6 / 19 / 32 / 42% at 8-12%, 0 / 15 / 31 / 54% at 20-30%.
- **Minimum deals** are one or two years: 78 / 22 / 0 / 0%.
- **Age.** Older players sign shorter deals. From 35, 1 of 43 deals ran three years or more.
- **Restricted free agents** sign longer: 6 / 12 / 37 / 45% above the minimum (young players their teams keep).
- **Nothing else counts** once price, age and restricted status are in. Rank, last season's minutes and re-signing
  with one's own team add almost nothing (likelihood gains of 1.1, 0.0 and 1.4; about 2 would matter).

**The fit:** an ordered model of the four lengths on the minimum, the log of the price share, age past 30, youth
under 26, and restricted status (constants `contract_ai.CONTRACT_YEARS_FIT`, `CONTRACT_YEARS_CUTS`). Its expected
shares against real:

| | Real | Fit |
|---|---|---|
| All 387 deals | 38 / 31 / 16 / 14 | 38 / 31 / 17 / 14 |
| New-team deals, 2025-26, ranks 61-450 | 30 / 36 / 18 / 15 | 31 / 34 / 19 / 16 |
| Fitted on 2023-24 only, tested on 2025-26 new-team deals | 35 / 34 / 17 / 14 | 32 / 35 / 19 / 15 |
| Ranks 61-120 / 121-200 / 201-300 / 301-450 (4+ years) | 35 / 21 / 10 / 11 | 27 / 22 / 14 / 11 |

**Players differ at the same price and age.** For example, a 27-year-old at 6% of the cap: about 1 in 13 such players
want one year, 6 two years, 4 three and 2 four or more. Each player's place in that spread is his own lean
(`contract_years_lean`). It is the fixed draw behind the "Security" priority his contract preferences show in
contract talks, so a player who shows more interest in security wants more years at the same price. Across the
league's 691 players the 13 lean levels are evenly filled (41-63 players each).

## 3. The change
- **`contract_ai`:**
  - `wanted_contract_years(age, share, minimum, restricted, lean)`: the fit, with the old age limits kept (2 years
    from 35, 1 from 38).
  - `contract_years_lean(player_id)`: the lean.
  - `market_offer_preferred_years(age, ask, season, service, restricted, lean)`: reads the ask as a share of that
    season's cap. An ask at his minimum salary counts as a minimum deal.
- **`play.free_agency_preferred_years(player, ask, save)`:** adds the season a deal signed today starts in, his years
  of service, his restricted status (a live qualifying offer) and his lean. It writes nothing to the save. Its four
  callers pass the save:
  - the computer teams' daily bids;
  - the interest score of every bid;
  - the market's last day;
  - the terms the user's offer is judged against, which contract talks also read.
- **Kept as it was:** `model_term_guess`, the contract model's own guess at a deal's length when it prices a rotation
  or depth player (`free_agent_salary_fit_millions`). It stays on the old dollar rule because that price also sets
  extension prices and the market value that option and qualifying-offer decisions weigh
  (`open_market_price_millions`, `offseason_decisions.market_values`), and the opt-out rule was fitted on those
  figures. The new rule would lower that price about 20% for 149 of a 2028 market's 320 free agents. The opening ask
  moved for only one of them, since it is already lower. A follow-up, with its own measurement. (The first after run
  also moved this. I stopped it after 10 minutes and ran it again without the change.)
- **Unchanged:**
  - `max_contracts.py`, every price rule, the bid and acceptance rules;
  - June re-signing lengths (their own rule), extensions;
  - no ratings;
  - no random stream added or moved. Results change on purpose from the first free-agency market on.

## 4. Three seasons before and after
Two runs on the Azure pool, the same setup as FA-OPENING-ASKS: seed 20261126, the default engine, Brooklyn hands-off,
three seasons (summers 2027, 2028, 2029), the same machine size. Code: `7a142549` (before: main plus FA-OPENING-ASKS)
and `3470e178` (after). The before run reproduces FA-OPENING-ASKS' after run deal for deal. The runs part at the first
free-agency market.

**Open-market deals** (new team), shares of 1 / 2 / 3 / 4+ years (deals):

| Ranks | Before | After | Real new-team deals, 2025-26 |
|---|---|---|---|
| 1-60 | 0 / 25 / 0 / 75 (4) | 0 / 0 / 100 / 0 (2) | 0 / 38 / 38 / 25 (8) |
| 61-120 | 0 / 62 / 38 / 0 (16) | 15 / 70 / 5 / 10 (20) | 0 / 20 / 40 / 40 (15) |
| 121-200 | 0 / 82 / 14 / 4 (28) | 29 / 50 / 14 / 7 (28) | 16 / 53 / 12 / 19 (32) |
| 201-300 | 0 / 80 / 20 / 0 (44) | 32 / 40 / 20 / 8 (40) | 56 / 26 / 11 / 7 (27) |
| 301-450 | 0 / 95 / 5 / 0 (19) | 53 / 47 / 0 / 0 (17) | 44 / 33 / 22 / 0 (18) |
| **61-450** | **0 / 80 / 19 / 1 (107)** | **31 / 50 / 12 / 7 (105)** | **30 / 36 / 18 / 15 (92)** |
| 61-450, minimum deals | 0 / 100 / 0 / 0 (19) | 77 / 23 / 0 / 0 (22) | 77 / 23 / 0 / 0 (31) |
| 61-450, above the minimum | 0 / 76 / 23 / 1 (88) | 19 / 57 / 16 / 8 (83) | 7 / 43 / 28 / 23 (61) |

- **By summer** (ranks 61-450): 32 / 51 / 11 / 5, 31 / 44 / 14 / 11 and 31 / 53 / 12 / 3 after; 0 / 80 / 20 / 0
  before in each.
- **By age,** older players now sign shorter deals: one-year shares of 30% under 25, 25-37% from 25 to 33, 50% from
  34 (before: none at any age).
- **Every summer deal of ranks 61-450** (June, July, restricted and open market): 30 / 42 / 15 / 14% after,
  9 / 59 / 22 / 10% before, 27 / 33 / 21 / 18% real.
- **Restricted free agents and offer sheets** (ranks 61-450): 6 / 12 / 25 / 56% after (16 deals), 21 / 0 / 36 / 43%
  before, 9 / 24 / 33 / 33% real.
- **July re-signings with his own team** (ranks 61-450): 22 / 50 / 11 / 17% after (18 deals), 5 / 59 / 36 / 0% before,
  36 / 29 / 18 / 18% real own-team deals.

**Why the long end is still short.** The game signs each player for the years he wants at his signing price in 88 of
105 open-market deals. Of the other 17:
- 5 were cut by the research file's length cap;
- 5 by an exception's year limit (the bi-annual, a room or taxpayer mid-level, the minimum);
- 7 went a year either way because his price on the day of the bid differed.

So the gap is in who signs and at what price:
- **Who signs.** The players with the lowest lean are 14% of the open-market deals (7% of the league). Four of them
  (Ryan Dunn, D'Angelo Russell, Danny Wolf, Jaden Ivey) signed one-year deals in two summers each: a one-year player
  is back on the market every summer.
- **Price.** The game's deals above the minimum are cheaper than real (median 3.6% of the cap against 5.4%). At the
  prices actually signed, the fit expects 25 / 46 / 20 / 10%; the game gave 31 / 50 / 12 / 7%.
- **Ranks 61-120** read shortest against real (15% four-plus against 80% real three-plus), because the game's
  61-120 open-market players are 16-25 minute players at 3-6% of the cap. Real players of that rank who change teams
  cost about 8.5%.

**Signed prices** (median first season against the real price for his rank, last season's minutes and age;
ranks 61-120 / 121-200 / 201-300 / 301-450):

| Kind of deal | Before | After |
|---|---|---|
| June re-signings | 1.00 / 1.00 / 1.01 / 1.02 | 1.00 / 1.00 / 1.01 / 1.02 |
| July re-signings | 0.67 / 0.99 / 0.94 / 0.97 | 0.86 / 0.89 / 0.98 / 0.98 |
| Restricted (own team) | 1.03 / 0.65 / 1.26 / 0.87 | 0.89 / 1.05 / 1.20 / 0.87 |
| Open market | 1.05 / 0.92 / 0.87 / 0.77 | 0.81 / 0.87 / 0.85 / 0.82 |

- **Open market, ranks 61-450:** median 0.85 after against 0.88 before. Spending was $768M for 105 deals after,
  against $719M for 107.
- **2027 market:** nearly the same deals and prices in both runs (Egor Dëmin: three years at $14.4M before, two years
  at $12.9M after).
- **Ranks 61-120 from 2028:** different players reached the market. Moses Moody and Onyeka Okongwu signed late in
  the week at 0.60 of the real price.

**League payrolls** (29 computer teams; share of that season's cap):

| Moment | Run | Median | Mean | Over the tax | 1st apron | 2nd apron | Dead money |
|---|---|---|---|---|---|---|---|
| Start of 2027-28 | before | 125.2% | 124.2% | 21 | 7 | 2 | 0.5% |
| | after | 125.2% | 124.5% | 20 | 8 | 1 | 0.5% |
| End of 2027-28 regular season | before | 121.4% | 122.3% | 14 | 6 | 2 | 3.7% |
| | after | 121.3% | 122.4% | 11 | 5 | 1 | 4.3% |
| Start of 2028-29 | before | 123.0% | 122.6% | 15 | 10 | 4 | 0.8% |
| | after | 124.8% | 121.5% | 18 | 7 | 3 | 0.4% |
| End of 2028-29 regular season | before | 120.4% | 119.2% | 9 | 5 | 2 | 3.7% |
| | after | 120.3% | 119.1% | 9 | 5 | 2 | 5.4% |
| Start of 2029-30 | before | 120.8% | 123.3% | 13 | 7 | 6 | 0.6% |
| | after | 124.9% | 121.2% | 16 | 6 | 4 | 0.8% |

- **Payroll:**
  - Median higher at two summer starts (+1.8 and +4.1 points).
  - Mean lower at three readings, slightly higher at two (+0.3 and +0.1).
  - Teams over the tax: fewer at the first two readings, more at the two later summer starts.
  - Over the second apron: fewer teams at four readings, the same at one. Over the first: fewer at three, more at one.
  - No clear direction either way.
- **Dead money** at the end of each season (+0.6 and +1.7 points) is buyouts: 10 in 2027-28 and 12 in 2028-29, against
  4 and 1. The game buys out a veteran of 29 or more on an expiring deal who plays under 8 minutes on a full roster.
  More veterans are on one-year deals now, as in the real league, which has roughly 10-15 buyouts a season. His
  remaining salary moves to dead money, so the payroll barely changes.

**Rotation players left unsigned** (ranked 61-450, 15+ minutes a game last season, without a team on October 1):
- After: 6 / 3 / 5 (14), of 52 / 68 / 74 in the pool (7.2%).
- Before: 7 / 2 / 2 (11), of 52 / 55 / 60 (6.6%).
- More players reach the market each summer because more deals are one year.

**Own free agents** (ranked 61-450, his team holding Bird rights at the market's opening):
- Unsigned: 17 after, 15 before, from a larger pool (218 against 189).
- Camp, two-way or minimum deals: 91 after, 67 before.

**Stars** (deals at the most the rules allow):
- Top 20: 6 of 6, 6 of 8 and 3 of 5 after; 6 of 6, 6 of 8 and 5 of 5 before.
- Ranks 21-60: 3 / 4 / 4 after; 3 / 5 / 4 before.
- The 2029 top-20 difference is Tyrese Haliburton and Tyrese Maxey:
  - **Haliburton:** Indiana shut him down on March 13, 2029 (team out of the race). The June pass then read his
    projected minutes as 0 and re-signed him for one year at his minimum ($4.3M; before: four years at $70.1M). An
    older problem (below), reached here because the runs differ.
  - **Maxey** signed at 95% of his max.

**Speed:** the free-agency phases took 862 s over three summers after, against 927 s before. Whole runs: 3,163 s and
3,226 s on the same machine size.

## 5. Checks
- **New tests:** `tests/test_fa_contract_years.py` (12 tests) covers:
  - longer deals at higher prices;
  - minimum deals one or two years;
  - older players shorter;
  - restricted players longer;
  - the 13 leans spreading players like the fit;
  - the lean is the security priority's draw;
  - the share of the cap, not dollars;
  - an ask at the minimum counting as a minimum deal;
  - the contract model's term guess unchanged;
  - the helper reading restricted status and lean, and writing nothing to the save.
- **Updated test:** `tests/test_free_agency_bids.py` passes the save to the helper.
- **Focused tests:** free-agency bids, fitted prices, star free-agent prices and opening asks (64 tests) pass.
- **Quick suite** (`run_tests_parallel.py --quick --workers 2`, on the final code): 3,703 tests, no failures. The full
  suite has not been run.
- **Scorecards:** the real-stat targets and the betting-odds test don't run front offices, so they were not rerun.
- **Untouched:** ratings, LeBron James' trade value.
- **Azure:** about CA$0.86 for the two runs and the stopped one. The month stands at CA$71.3 of the CA$75 cap.

## Follow-ups found on the way (not changed)
- **A shut-down star re-signs at the minimum.** The June pass gives the star price only to players projected at 24+
  minutes (`save.annotate_star_asks`, the `expiring` filter). When a team shuts a star down for the season's end, his
  projected minutes read 0, so he is priced like a bench player and re-signed for one year at his minimum
  (Haliburton, 2029). FA-OPENING-ASKS moved the June role price to last season's minutes but not this filter.
- **The research file's length cap.** The 2026 research file's projected length for each of its 353 players
  (`max_years`: 118 at two years, 29 at three, 17 at one) still caps computer teams' bids in every later summer
  (`play.process_ai_free_agency_offers_for_day_state`, the last call). It cut 5 of 105 deals short here. The opening
  asks stopped reusing the same file's prices (FA-OPENING-ASKS).
- **The contract model's term guess** (`model_term_guess`) still uses the old dollar rule. Switching it lowers
  extension prices and option values for rotation players, so it needs its own run against the opt-out fit.
- **Leans never change.** A player's lean is fixed for his career, so the few with the lowest lean sign one-year deals
  every summer. A part that changes each summer would spread lengths closer to real. It would also weaken the link
  to the security priority shown in talks.
- **Open-market prices** for players above the minimum stay below real (0.81-0.87 of the real price), as
  FA-OPENING-ASKS found. Cheaper deals are also shorter deals.

## Boundaries
- `src/nba_gm_data/contract_ai.py`: `CONTRACT_YEARS_FIT`, `CONTRACT_YEARS_CUTS`, `CONTRACT_YEARS_SHARE_BASE`,
  `CONTRACT_YEARS_AGE_LIMITS`, `contract_years_lean`, `wanted_contract_years`, `market_offer_preferred_years`,
  `model_term_guess`.
- `src/nba_gm_data/play.py`: `free_agency_preferred_years` and its four callers.
- `scripts/research/fit_contract_years.py` (new), `tests/test_fa_contract_years.py` (new),
  `tests/test_free_agency_bids.py` (one call), this file, the board row.
- Not touched: `max_contracts.py`, prices, bid and acceptance rules, June re-signing lengths, extensions, ratings.

## Resume state
- Fit: `PYTHONPATH=src .venv/bin/python scripts/research/fit_contract_years.py [--json out.json]` (needs
  `output/star-contracts/fresh_seed7.json`, copied from the `dazzling-bouman-6b8dbb` worktree; it makes one otherwise).
- Runs (git-ignored, this worktree):
  - `output/fa-years/before` and `after` link into `code-*/output/fa-years/`.
  - Logs: `before.log`, `after.log`, and `code-*/output/azure-fa-years-*.log` (the after run is `fa-years-after2`).
- Measurements in `output/fa-years/`:
  - `years_compare.txt`: lengths against real.
  - `measure_*`: prices by kind.
  - `asks_*`: unsigned rotation players.
  - `drift_*`: payrolls.
  - `outcomes_*`, `stars_*`.
  - `quick2.log`: the final quick suite.
- Scripts in `output/fa-years/scripts`:
  - `years_measure.py`: lengths against real.
  - `years_static.py`: wanted years on one snapshot, old rule against new.
  - `model_ask_static.py`: the contract model's price, old term guess against new.
  - The rest come from FA-OPENING-ASKS; `july_measure.py` now marks minimum deals.
