# FA-OPENING-ASKS: free agents' opening asks start from real prices; June prices read last season's minutes

Progress: 6/6 - June star-price follow-up done; committed on `claude/strange-wilbur-6064ba` (not pushed or merged)

Owner: Claude (side session, worktree `strange-wilbur-6064ba`, branch `claude/strange-wilbur-6064ba` from `main` at
`61d30478`). Commits on this branch only; not pushed, not merged. The coordinator reviews and merges.

## TL;DR
- **Opening asks.** A free agent outside the league's 60 best now opens at what real players of his rank, last season's
  minutes and age signed for, plus 10%. Before, he opened at about twice that. Examples from the 2027 market:
  - Egor Dëmin (ranked 108th, 26 minutes a game): $31.0M → $14.9M (real price $13.4M).
  - Jordan Poole (413th, 17 minutes): $18.9M → $5.1M.
  - Nikola Vučević (283rd, 19 minutes, 36): $20.4M → $5.6M.
- **June re-signings of injured players.** These are now priced by the minutes the player actually played. Zach
  LaVine (ranked 251st, 30 minutes a game, injured at the season's end) re-signed for $4.1M before and $12.1M after
  (real price $11.6M).
- **Three seasons before and after, same seed:**
  - Opening asks for ranks 61-450 went from 1.5-2.2 times the real price to 1.02-1.11.
  - Deals still end near real prices.
  - Median payroll is equal or lower at every reading.
  - Rotation players left unsigned: 11 over three summers, against 19.
  - Players sign earlier in the week.
  - Stars are unchanged.
  - **Side effect:** open-market deals for these players bunch at two years (80%, against 35% of real deals). The cause
    is a separate rule that sets deal length in fixed dollars. It is a follow-up, not changed here.
- **The two asks the UI session flagged** (section 5):
  - **Kalkbrenner:** his ask is $16.0M in the user's save, not $3M. That is too high, and this change opens him at $12.9M
    (real price $11.7M). The $3M was the contract-talks page showing his old salary, a screen bug the UI session is
    fixing.
  - **Randle:** the max comes from the star rules (All-NBA First Team last season), which this task leaves alone.
- **Follow-up: stars shut down at the season's end** (section 6). The June pass now gives a star his star price when
  he played 24+ minutes a game last season, even if his coach shut him down. Before, Indiana's Tyrese Haliburton
  (ranked 12th, 36 minutes a game) re-signed for one year at his minimum ($4.3M) in a 2029 run. Now his June price is
  the max his own team can pay ($70.1M).

## 1. What was wrong

**Opening asks.** The free-agency room opens each free agent's ask once, when the market opens. That ask is what the
user sees and negotiates against, and what computer teams bid around (0.9 to about 1.2 times it). Outside the top 60
it came from two sources:
- **The 2026 research file's figure,** for anyone in it, reused unchanged in every later summer whatever his role had
  become. Matisse Thybulle asked $26.0M in each of the three summers of the before run (after: $4.1-4.8M).
- **The contract model's ask** for everyone else.

Against what real players of the same rank, last season's minutes and age signed for (the June fit,
`docs/agents/tasks/june-resign-prices.md`), the median ask for ranks 61-450 was 1.5 to 2.2 times the real price in
each summer of the before run (table in section 3). Deals mostly ended near real prices anyway, because few teams
could pay the asks. Players nobody could pay waited until the market's last day and often took a one-year deal near
the minimum: Lonzo Ball (real price $7.0M) signed for one year at $4.1M, and Cam Thomas ($6.5M) for one year at
$4.6M.

**June re-signings.** The June pass priced players by projected minutes. For a player injured at the season's end,
projected minutes read 0. Over the three before summers, five players who had played 15 or more minutes a game were
priced at under 10 projected minutes, for example:
- Zach LaVine (30 minutes): $4.1M.
- Quinten Post (22 minutes): $3.5M.

Projected minutes also run above or below last season's in both directions, and the price fit is built on last
season's minutes. June prices by rank band were 1.03 / 1.22 / 0.74 / 0.95 times the real price.

## 2. The change

**Opening ask** (`play.opening_market`, `play.with_standing_ask`; `contract_ai.OPENING_ASK_MARGIN = 1.10`):
- **The price:** the June price (`contract_ai.summer_role_price_millions`: rank among every valued player, last
  season's minutes a game, age, for the season the deal starts) times 1.10.
- **Limits:** never above his contract-model ask or his max, never under his minimum.
- **Who keeps the old ask:** the top 60 and All-NBA-level players (the star rules, `max_contracts.py`, untouched).
- **Restricted free agents** keep their qualifying offer's market figure, which is the fit without a margin
  (JULY-RFA-PRICES; their deals already measured at real prices).
- **Summer cap-room plans** price their targets by the same rule (`summer_plans.market_price_millions`), so a team
  clears room for the ask the market will open at.
- **The user's side:** the rule is the player's own asking price, so it is also what the user sees when talking to
  free agents, his own included. It limits nothing the user can do.

**Why 10%.** I found no public record of real opening asks against signed deals (one web search; reporters mention
single cases only). So the margin follows the game's own market rules:
- A free agent never signs for less than 90% of his current ask (`USER_OFFER_MIN_SHARE_OF_ASK`). At 1.10, the least
  he takes is the real price (0.9 x 1.10 = 0.99).
- Computer teams bid 0.9 to about 1.2 times the ask, so a wanted player signs a little above the real price.
- An unwanted player's ask falls 10% a day, so it reaches the real price by the second day.
- The contract model's own asking margin is 8% (`asking_multiplier`).

**June minutes** (`save.annotate_star_asks`): the June price reads last season's minutes a game
(`contract_ai.last_season_minutes`, the same measure as July). Players with fewer than 10 games keep their projected
minutes.

**Unchanged:**
- The bid rules, the daily ask moves and the acceptance rules.
- July re-signing ceilings, qualifying offers and offer sheets.
- Extensions, `max_contracts.py`, `cap_rules.py`.
- Player options, rookie options and the decision to send a qualifying offer still weigh the old ask
  (`offseason_decisions.market_values`). The opt-out rule was fitted on those figures (see follow-ups).
- No rating changes.

## 3. Three seasons before and after

Two runs on the Azure pool, the July task's setup: seed 20261126, the default engine, Brooklyn hands-off, three seasons
(summers 2027, 2028, 2029). Code frozen at `61d30478` (main, before) and `cb40a235` (after). The first season matches
(same champion, same market pool); the runs part at the first June pass.

**Opening asks** (median ask on the market's first day against the real price for his rank, last season's minutes and
age, never under his minimum salary; unrestricted free agents):

| Ranks | 2027 before | after | 2028 before | after | 2029 before | after |
|---|---|---|---|---|---|---|
| 61-120 | 1.64 | 1.10 | 1.72 | 1.10 | 2.23 | 1.10 |
| 121-200 | 1.83 | 1.10 | 2.02 | 1.10 | 2.15 | 1.10 |
| 201-300 | 1.98 | 1.10 | 1.52 | 1.11 | 1.61 | 1.11 |
| 301-450 | 1.84 | 1.07 | 1.72 | 1.02 | 1.61 | 1.02 |
| Played 15+ minutes a game (ranks 61-450) | 1.89 | 1.11 | 1.62 | 1.11 | 1.87 | 1.11 |

- Ranks 301-450 read a little under 1.10 because many of those players ask the minimum salary.
- The asks added up: in 2027, $1,283M for ranks 61-450 against a real price of $703M before; $753M after.
- The top 60 are unchanged: the same ask for the same player in 2027.

**Signed prices** (median first-season salary against the real price, ranks 61-120 / 121-200 / 201-300 / 301-450,
three summers, deals in brackets):

| Kind of deal | Before | After |
|---|---|---|
| June re-signings | 1.03 (8) / 1.22 (13) / 0.74 (19) / 0.95 (5) | 1.00 (13) / 1.00 (16) / 1.01 (20) / 1.02 (4) |
| July re-signings | 0.87 (4) / 1.00 (7) / 0.97 (11) / 1.00 (4) | 0.67 (3) / 0.99 (7) / 0.94 (8) / 0.97 (4) |
| Open market | 0.88 (16) / 1.04 (22) / 0.79 (31) / 0.81 (23) | 1.05 (16) / 0.92 (28) / 0.87 (44) / 0.77 (19) |

- **June by last season's minutes** (under 15 / 15-24 / 24-30 / 30+): 0.95 / 0.71 / 1.15 / 0.95 before; 1.00 / 1.00
  / 1.00 / 0.98 after.
- **Open market by minutes:** 0.99 / 0.81 / 0.93 / 0.92 before; 1.01 / 0.83 / 0.92 / 1.07 after. Same as before.
- **July 61-120 at 0.67** is three deals, one of them Damian Lillard at 37, whose own ask sits under the fit.
- **Restricted free agents** (rule unchanged, 1-6 deals a band) stay near real: 1.03 / 0.65 / 1.26 / 0.87 after.
- **All summer deals of players ranked 61-450:** $1,638M before ($30M under real prices), $1,653M after ($112M under).
  The gap is mostly bench players who signed on the open market at 0.83 of the fit, as before, but more of them signed
  (107 deals against 92).

**Examples, same player, 2027** (opening ask before → after; what he signed):
- Egor Dëmin: $31.0M → $14.9M. Before he signed four years at $16.0M on the market's last day; after, three years at
  $14.4M on July 1.
- Jonathan Kuminga: $16.9M → $11.0M. Three years at $12.3M before, $9.3M after (real price $10.1M).
- Anfernee Simons: $18.4M → $9.7M. Before he waited until the last day and signed one year at $6.4M; after he signed
  three years at $8.8M on July 1 (real price $8.8M).
- Cam Thomas: $17.4M → $7.2M. One year at $4.6M before, two years at $3.7M after.

**League payrolls** (29 computer teams; share of that season's cap; dead money is the average per team):

| Moment | Run | Median | Mean | Over the tax | 1st apron | 2nd apron | Dead money |
|---|---|---|---|---|---|---|---|
| Start of 2027-28 | before | 125.5% | 125.5% | 20 | 9 | 4 | 0.5% |
| | after | 125.2% | 124.2% | 21 | 7 | 2 | 0.5% |
| End of 2027-28 regular season | before | 121.6% | 123.0% | 15 | 4 | 2 | 3.2% |
| | after | 121.4% | 122.3% | 14 | 6 | 2 | 3.7% |
| Start of 2028-29 | before | 125.1% | 123.3% | 16 | 9 | 2 | 0.4% |
| | after | 123.0% | 122.6% | 15 | 10 | 4 | 0.8% |
| End of 2028-29 regular season | before | 121.0% | 120.6% | 11 | 4 | 2 | 4.0% |
| | after | 120.4% | 119.2% | 9 | 5 | 2 | 3.7% |
| Start of 2029-30 | before | 123.7% | 124.1% | 18 | 11 | 5 | 0.4% |
| | after | 120.8% | 123.3% | 13 | 7 | 6 | 0.6% |

- **Payroll:** median and mean lower at every reading, fewer teams over the tax at four of five. The apron counts are
  mixed.
- **Dead money:** within half a point. Higher at three readings (+0.2 to +0.5), lower at one.

**Open-market spending** on players ranked 61-450: $744M for 92 deals before, $719M for 107 deals after (by summer
$220M / $268M / $255M before, $224M / $233M / $262M after). Counting every rank, 2028 is $103M lower after. Three top-60
players reached the market in the before run only: Deni Avdija $39.0M, Scotty Pippen Jr. $22.1M and Anthony Davis
$10.6M.

**Rotation players left unsigned** (ranked 61-450, 15+ minutes a game last season, still without a team on October 1):
4 / 8 / 7 before, 7 / 2 / 2 after. In 2027 the after run left De'Anthony Melton and Kentavious Caldwell-Pope unsigned;
Melton signed three years at $17.1M the next summer.

**Where July's own free agents went** (unrestricted, ranked 61-450, his old team holding Bird rights when the market
opened; three summers added): unsigned 31 before, 15 after. Camp, two-way or minimum deals: 66 before, 67 after.

**When they sign** (open-market and July re-signings of ranks 61-450): 58% on the market's last day before, 22% after.
Most now sign on the second and third days.

**June re-signings in 2029:** 26 deals for $325M after, against 15 for $170M before. Fewer contracts were expiring (86
players ranked 61-450 against 94). Teams kept a larger share (18 against 12 by the June ranking) because they had more
room: median payroll was 123.0% of the cap at the start of 2028-29, against 125.1%.

**Stars.** Top-20 deals at the most the rules allow: 6 of 6, 6 of 8 and 5 of 5 in both runs. Ranks 21-60 at the most
allowed: 3 / 4 / 3 before, 3 / 5 / 4 after.

**Side effect: contract lengths.** Open-market deals for ranks 61-450:

| | 1 year | 2 years | 3 years | 4+ years |
|---|---|---|---|---|
| Before | 23% | 39% | 34% | 4% |
| After | 0% | 80% | 19% | 1% |
| Real new-team deals, 2025-26 | 32% | 35% | 18% | 14% |

- **Cause:** the years a free agent wants come from his ask in fixed dollars (`contract_ai.market_offer_preferred_years`:
  under $8M two years, $8-18M three, over $18M four). Most rotation players now ask under $8M.
- **Before,** asks were inflated, so lengths came out spread. The one-year deals were mostly players nobody could pay
  taking a near-minimum deal on the last day.
- **Mean length** is unchanged (2.2 years).
- **Not changed here:** it needs its own fit on real deal lengths (see follow-ups).

## 4. Checks
- **Tests:** new `tests/test_fa_opening_asks.py` (12 tests) covers:
  - the margin and its limits;
  - the opening market row (the fit for ranks past 60, the top 60 unchanged, restricted free agents first, the
    minimum) and the stored ask;
  - summer plans using the same rule;
  - on a new league's 158 free agents, every ask past 60 between his July own-team price and 10% above it, never over
    his contract-model ask;
  - a June price for a player injured at the season's end, at last season's minutes.
- **Focused tests:** the June and July price tests, fitted asks, star free-agent prices, the trade-volume asks, summer
  plans, free-agency bids and offseason decisions (131 tests) pass.
- **Quick suite** (`run_tests_parallel.py --quick --workers 2`): 3,677 tests, no failures. The full suite has not been
  run.
- **Speed:** the free-agency phases took 910 s over three summers after, against 905 s before. The whole runs took
  3,194 s and 3,231 s on the same machine size.
- **Results change on purpose** from the first June on (June prices, then the market's asks). No random stream was
  added or moved.
- **Scorecards:** the real-stat targets and the betting-odds test don't run front offices, so they were not rerun.
  Ratings are untouched, and so is LeBron James' trade value.

**Not changed, found on the way (follow-ups):**
- **Contract lengths** (section 3): a free agent's wanted years come from his ask in fixed dollars, set when asks were
  inflated. They could come from a fit on real deal lengths by rank, minutes and age (and grow with the cap).
- **Option and qualifying-offer decisions** still weigh the old ask (`offseason_decisions.market_values`): a player
  ranked 61-450 compares his option with a market figure about twice the real price. The opt-out rule was fitted on
  those figures (26 of 59 declined against 47% real), so moving it to real prices needs a refit of that rule.

## 5. Two asks from the user's save (checked after the report, at the coordinator's request)
The UI session flagged two asks while playtesting. I checked both on read-only copies of the user's Washington save:
the live save (June 30, 2028, market day 1) and the UI session's copies from June 17 and June 27. No cloud runs.

**Ryan Kalkbrenner (shown as 80.9 overall, "asks about $3M").** His ask is too high, not too low.
- **What he is:** 26 years old, ranked 68th in the league by on-court value. Last season he played 21.8 minutes a game
  over 42 games.
- **Free agency:** the Lakers didn't give him a qualifying offer ($3.4M), so he is an unrestricted free agent.
- **His ask:** $16.0M in every copy. That is what the free-agency room and the Home free-agent card both show. It comes
  from the contract model's ask ($15.9M), about 1.4 times the real price for his rank, minutes and age ($11.7M).
- **Paths:** he is not on a minimum or rookie-scale path, and the 2026 research file has no figure for him.
- **With this change** he opens at $12.9M, 1.1 times the real price. So the change fixes his ask.
- **The $3M figure:** I found no page showing a $3M ask. Three nearby numbers are not his ask:
  - his current salary ($2.5M; the contract-talks screen shows it as his salary now);
  - the qualifying offer the Lakers declined ($3.4M);
  - the lowest his ask may fall to in the market ($2.9M). His ask drops 10% a day without offers, so over the
    five-day market it falls only to about $10M.

  **Confirmed by the coordinator:** the $3M was a screen bug. He won't choose a team on that day, so the
  contract-talks page had no price range and fell back to his old $2.5M salary. The UI session is fixing that page.

**Julius Randle (shown as 81.2 overall, "asks for the max").** He is on the star path, which is outside this task.
- **What he is:** ranked 59th, so inside the top 60.
- **Why he is a star:** in this league he made All-NBA Second Team in 2026 and First Team in 2027. That passes the
  All-NBA test (`max_contracts.recent_award_star`).
- **Where his price comes from:** the star price, `contract_ai.star_market_ask_millions`, which gives the max. June
  re-signing reaches it through `save.annotate_star_asks`, and the July market through `play.with_star_market_ask`.
  The 2026 research file has no figure for him.
- **What happened:** he signed with Boston for $65.7M a year, rising to $76.2M by 2030-31. That is 35% of the 2028-29
  cap, the normal max for a player with 10 or more years in the league.
- **This change** leaves him alone by design: the brief kept the top 60, All-NBA-level players and the max rules as they
  were. Whether a 32-year-old All-NBA First Team player should still get the full max is a question for the star rules
  (`max_contracts.py`, `contract_ai.star_market_ask_millions`). I did not change them.

**Ratings shown against ratings priced.** Prices don't read the overall shown in the game (80.9 and 81.2). They read
the on-court rank (68th and 59th) and last season's minutes.

Measuring scripts (not committed): `output/fa-asks/scripts/trace_two.py`, `room_two.py`, `home_fa_card.py`.

## 6. Follow-up: a star shut down at the season's end keeps his star price
**What was wrong.** The June re-signing pass gives the star price only to an expiring player at 24 or more minutes a
game, and it read only his projected minutes (`save.annotate_star_asks`). A star his coach shuts down for the season's
end reads 0 projected minutes. He then missed the star price, and the role price doesn't cover the top 60, so he
re-signed for one year at his minimum. The contract-lengths runs (FA-CONTRACT-YEARS) found it: Indiana shut Tyrese
Haliburton down on March 13, 2029, and the June pass re-signed him for $4.3M (the run before that change: four years
at $70.1M). Section 2's June fix had moved the role price to last season's minutes, but not this filter.

**The change.** The filter reads the higher of his projected minutes and last season's minutes a game
(`contract_ai.last_season_minutes`, the same measure the June and July prices use). The franchise-icon mark beside it
reads the same minutes. The star price itself already valued an injured or shut-down player at his healthy minutes
(`contract_ai.market_pricing_player`). Nothing else changes: no star rule, no price, no rating, no random stream.

**Check on the 2029 end-of-playoffs snapshot of that run** (no new cloud run). Six expiring players were in the top 60.
Two read 0 projected minutes and had no star price; both have one now:
- **Tyrese Haliburton** (12th, 36.1 minutes a game last season): the max his own team can pay, $70.1M (before: none,
  so he re-signed at his minimum).
- **Jarrett Allen** (43rd, 28.1 minutes, age 30): also $70.1M. In that league he made All-NBA Second Team in 2027,
  so the star rules give him the max, the same price a healthy Allen gets. It is the same rule as
  Randle's (section 5), outside this task.

The other four (Maxey, Kalkbrenner, Carter, Mark Williams) keep the same prices.

**Who else it reaches.** Only expiring players who played 24+ minutes last season but are projected under 24 now.
A healthy player whose role shrank still prices at his projected minutes inside the star price, so he gets no star
price unless he is injured or shut down. A restricted free agent in that spot now goes through the restricted path,
as a healthy one does.

**Tests.** Two new tests in `tests/test_fa_opening_asks.py`, on a new league:
- a top-20 star shut down by his coach (0 projected minutes) after 34 minutes a game keeps the healthy star price.
  This test fails without the fix (no price against $44.0M);
- one who played 10 minutes a game still gets no star price.

The related contract tests pass: 15 modules, 220 tests (the cap ledger, star, starter and fitted prices, June and July
prices, keeping stars, re-signing tiers, trade volume, contract years, option decisions, free-agency bids, summer plans),
plus the foundation test of the re-signing hard cap. The full suite has not been run.

## Boundaries
Files:
- `src/nba_gm_data/contract_ai.py`: `OPENING_ASK_MARGIN`; a `margin` argument on `re_signing_role_price_millions` and
  `summer_role_price_millions`.
- `src/nba_gm_data/play.py`: `with_standing_ask`, `opening_market`, `seed_free_agency_ask`.
- `src/nba_gm_data/summer_plans.py`: `market_price_millions`.
- `src/nba_gm_data/save.py`: `annotate_star_asks` (June minutes; section 6: the star filter's minutes).
- `tests/test_fa_opening_asks.py` (new), this note, the board row.

Not touched: `max_contracts.py`, the step-down, `cap_rules.py`, the bid and acceptance rules, `offseason_decisions.py`,
extensions. No rating changes.

## Resume state
- Runs (git-ignored, this worktree): `output/fa-asks/before` and `output/fa-asks/after` (links into
  `output/fa-asks/code-*/output/fa-asks/`). Each holds the snapshots and `final/s2ms_default.json.gz` (the final save
  with every deal record merged in; full saves were not copied back). Logs: `output/fa-asks/before.log`, `after.log`
  and `code-*/output/azure-fa-asks-*.log`.
- Measurements: `output/fa-asks/`:
  - `asks_*.txt`: opening asks by band, unsigned rotation players.
  - `measure_*.txt` and `.json`: deals by kind, rank band and minutes against the fit.
  - `outcomes_*.txt`: where July's own free agents went.
  - `stars_*.txt`: top-60 deals.
  - `drift_*.txt` and `.json`: payrolls.
  - `quick.log`: the quick suite.
- Measuring scripts (not committed; `output/fa-asks/scripts`):
  - `measure_all.sh <run>`: runs the set.
  - `asks_measure.py`, `june_keep.py`, `speed.py`.
  - `ask_static.py <free-agency snapshot>` and `june_static.py <end-of-playoffs snapshot>`: old against new rule on
    one save.
  - `fa_asks_extract.py`: run on the worker after the season run.
  - `june_stars.py <end-of-playoffs snapshot>`: the June star prices of the top 60 (section 6, run on
    `cool-pike-5853d3/output/fa-years/after/snapshots/22_2028-29_playoffs_2029-06-12.json.gz`); `star_quote.py`: why
    a player gets his star price.
