# JULY-RFA-PRICES: what computer teams pay their own free agents in July, and restricted free agents

Progress: 6/6 - done; committed on `claude/laughing-germain-36f7a7` (not pushed or merged)

Owner: Claude (side session, worktree `laughing-germain-36f7a7`, branch `claude/laughing-germain-36f7a7` from `main` at
`50e28ec4`). Commits on this branch only; not pushed, not merged. The coordinator reviews and merges.

## TL;DR
- **Changed (computer teams only):** two kinds of deals for players outside the league's 60 best now use the June
  price (what real players of the same rank, minutes and age signed for in 2025 and 2026):
  1. **July re-signings.** When a team bids for its own free agent after he reached the market, it bids no more than
     that price.
  2. **Restricted free agents.** Their price now comes from that real-data price for the coming season, not the 2026
     research file.
- **Result (three seasons before and after, same seed):**
  - July re-signings went from 0.94 / 1.54 / 1.28 / 2.23 times real prices (ranks 61-120 / 121-200 / 201-300 / 301-450)
    to 0.98-0.99 in every band.
  - Restricted free agents went from 2.10 / 0.97 / 1.49 times real to 0.91 / 1.06 / 1.02.
  - Payrolls end each summer where they did, dead money isn't worse, and the stars are still paid the max.
- **Side effect:** the money saved goes to other teams' free agents in July (open-market spending on players ranked
  61-450 rose by $20-70M a summer). That is the same pattern as the June fix. More of these players also get real
  deals instead of camp contracts or nothing.

## 1. What was wrong

**July re-signings.** In July every team bids a player's asking price (times 0.9 to 1.15). Opening asks for players
ranked 61-450 are about **twice** what real players of their rank, minutes and age got. Measured at the 2027 and 2028
market openings of the June task's run, the median ask was 1.8-2.3 times the real price, whether it came from the 2026
research file or from the contract model.
- Other teams can rarely pay that: they are limited to cap room or an exception.
- His own team can, because Bird rights let it go over the cap. So it usually won, at the inflated price.
- Examples (before run):
  - Nikola Vučević (ranked 273rd, 19 minutes a game, 36): $22.8M a year.
  - Kris Dunn (418th): $14.2M.
  - Bennedict Mathurin (304th, 22 minutes): $15.7M.
  - Coby White (164th, 16 minutes): $11.7M.
  - Real players like them signed for $5-7M.

**Restricted free agents.** A restricted free agent's price (the "market figure" stored with his qualifying offer) was
the market's opening ask. That was the 2026 research file's figure in every later summer, not grown with the cap, or the
star tiers' ask.
- Ryan Dunn (ranked 73rd, 24 minutes) signed for $30.4M a year for five years.
- Bub Carrington (586th) and Brice Sensabaugh (205th) each signed for $16.1M.
- Scoot Henderson (216th) was priced at $21.7M.
- In the June task's run Tristen Newton (303rd) was paid $18.5M.

## 2. The change

- **The price** is the June price (`contract_ai.re_signing_role_price_millions`, the fit in
  `docs/agents/tasks/june-resign-prices.md`), for the season the deal starts. It is never more than his own asking
  price or his max, and never under his minimum. It is set in `contract_ai.summer_role_price_millions`:
  - **Rank:** his place among every valued player (he is off his roster by July).
  - **Minutes:** last season's minutes a game, the fit's own measure (`contract_ai.last_season_minutes`). Players with
    fewer than 10 games use their projected minutes instead. Projected minutes are no good in July: a free agent's
    projection is the role he had when he left the roster, so Mouhamed Gueye played 16 minutes a game and was projected
    for 4, and Moses Moody (28.5 minutes, injured at the end) for 0.
  - **Who keeps the old rules:** the top 60 and All-NBA-level players keep the star rules unchanged.
- **July re-signings** (`play.py`): in the daily bids and on the market's last call, the team holding his Bird rights
  bids no more than this price. It never raises a bid. Other teams' bids, the player's choice and the payroll checks are
  unchanged. In the real deals behind the price, teams paid their own free agents only about 5% more than other teams
  paid.
- **Restricted free agents** (`offseason_decisions.py`, `save.py`, `play.py`):
  - The qualifying offer's market figure is this price (`market_basis: "standing"` on the record).
  - The June pass pays it.
  - The July market opens his asking price there, so his team's offers, his own price and outside offer sheets all
    start from it.
  - **Unchanged:** the qualifying offer itself (still the floor of every offer), the tender rule, matching, offer
    sheets, his team's rights, the October 1 deadline.
  - Applies to every team's restricted free agents, the user's too: it is the player's own asking price, also when
    the user's team talks to him. It limits nothing the user can do.

## 3. Three seasons before and after

Two runs on the Azure pool: seed 20261126, the default engine, Brooklyn hands-off, three seasons (summers 2027, 2028,
2029). The code was frozen at `50e28ec4` (before) and `7df87288` (after). The first season matches (same payrolls at its
start and end); the runs part at the first June pass, where restricted free agents' prices first differ.

Deals are measured as the first season's share of the cap, against what real players of the same rank, last season's
minutes and age signed for (the fit). The median ratio for players ranked 61-450 (number of deals in brackets):

| Kind of deal | Run | 61-120 | 121-200 | 201-300 | 301-450 |
|---|---|---|---|---|---|
| July re-signings | before | 0.94 (1) | 1.54 (6) | 1.28 (7) | 2.23 (3) |
| | after | 0.99 (3) | 0.99 (9) | 0.98 (13) | 0.98 (8) |
| Restricted free agents | before | 2.10 (3) | 0.97 (3) | 1.49 (4) | 0.56 (1) |
| | after | 0.91 (4) | 1.06 (3) | 1.02 (5) | 0.66 (2) |
| June re-signings (unchanged rule) | before | 0.87 (13) | 1.07 (18) | 1.04 (12) | 0.93 (10) |
| | after | 1.04 (12) | 1.11 (15) | 1.02 (11) | 0.90 (4) |
| Other teams in July (open market) | before | 1.06 (14) | 0.92 (18) | 0.85 (37) | 0.74 (22) |
| | after | 1.05 (13) | 1.14 (23) | 0.92 (40) | 1.21 (24) |

- **By minutes**, July re-signings after: 1.00 (under 15 minutes), 0.99 (15-24), 0.98 (24-30), 0.96 (30+). Before:
  1.59 / 1.61 / 1.38 / 1.04.
- **Restricted deals still above the price** sit at or just above their qualifying offer, which stays the floor
  (Ja'Kobe Walter: price $6.1M, qualifying offer $8.36M, signed for $8.4M).
- **Open market, ranks 301-450:** this band reads above 1 because of bench players: under 15 minutes a game the open
  market pays 1.59 times the fit (18 deals). Many sign for the minimum, which is more than the fit says for a 10-minute
  player (the June task found the same).

**Money, players ranked 61-450** (deals, dollars, and how far above (+) or below (-) the real price for their rank,
minutes and age):

| Summer | Run | July re-signings | Restricted free agents | Open market |
|---|---|---|---|---|
| 2027 | before | 5, $73M, +$29M | 3, $38M, +$16M | 30, $207M, -$3M |
| | after | 6, $51M, -$4M | 3, $24M, +$2M | 36, $250M, -$11M |
| 2028 | before | 6, $86M, +$13M | 3, $48M, +$18M | 30, $245M, +$11M |
| | after | 15, $113M, -$9M | 4, $35M, +$1M | 32, $265M, +$38M |
| 2029 | before | 6, $68M, +$24M | 5, $66M, +$14M | 31, $256M, +$2M |
| | after | 12, $89M, -$3M | 7, $52M, -$14M | 32, $323M, +$38M |

Adding June, July, restricted, offer-sheet and open-market deals together, players ranked 61-450 were paid $151M above real prices
over the three summers before, and $67M after.

**Examples.**
- July re-signings, before → after:
  - Vučević $22.8M → $5.0M.
  - Kris Dunn $14.2M → $6.4M.
  - Norman Powell (149th, 32 minutes, 34) $20.5M → $17.7M.
  - Brandon Williams $9.1M → $9.0M: already about right, unchanged.
- Restricted free agents, before → after:
  - Ryan Dunn $30.4M for five years → $11.6M for four.
  - Bub Carrington $16.1M → $6.7M.
  - Brice Sensabaugh $16.1M → $7.2M.
  - Scoot Henderson $12.8M → $9.0M.

**Where July's own free agents went** (unrestricted, ranked 61-450, his old team holding Bird rights when the market
opened; three summers added):

| Run | Re-signed | Signed elsewhere | Camp, two-way or depth deal | Unsigned |
|---|---|---|---|---|
| before | 20 | 62 | 69 | 40 |
| after | 32 | 68 | 50 | 26 |

- A cheaper price passes the owner's payroll plan more often, so more teams keep their players.
- Players who leave are paid a little more than before: median 0.92 / 1.13 / 1.21 of the real price by summer, against
  1.03 / 0.89 / 0.85. Four of them signed for about $18.2M in 2029, the full mid-level exception.
- Everything these players and the restricted ones signed for, against the real price: 1.34 / 1.10 / 1.05 times by
  summer before, 1.02 / 1.06 / 1.02 after.

**League payrolls** (29 AI teams; share of that season's cap; dead money is the average per team):

| Moment | Run | Median | Mean | Over the tax | 1st apron | 2nd apron | Dead money |
|---|---|---|---|---|---|---|---|
| Start of 2027-28 | before | 125.9% | 127.3% | 22 | 12 | 7 | 0.52% |
| | after | 126.3% | 126.1% | 21 | 11 | 4 | 0.59% |
| End of 2027-28 regular season | before | 122.8% | 124.7% | 17 | 10 | 2 | 4.08% |
| | after | 121.6% | 123.8% | 15 | 8 | 1 | 4.43% |
| Start of 2028-29 | before | 125.4% | 125.8% | 19 | 10 | 5 | 0.78% |
| | after | 125.3% | 125.9% | 20 | 7 | 4 | 0.63% |
| End of 2028-29 regular season | before | 121.2% | 123.3% | 11 | 7 | 2 | 4.68% |
| | after | 121.0% | 122.4% | 10 | 4 | 3 | 3.93% |
| Start of 2029-30 | before | 125.4% | 125.6% | 20 | 8 | 4 | 0.91% |
| | after | 125.9% | 125.5% | 20 | 7 | 4 | 0.50% |

- **Payroll:** the median is within half a point. The mean is lower or within 0.1 point, and fewer teams are over the
  first apron.
- **Dead money:** lower in three of five readings, up 0.07 and 0.35 points in the other two.
- **Where the money is:** it moves from July re-signings (4.0 / 7.1 / 10.3% of the cap per team before, 2.0 / 6.5 /
  9.7% after) to open-market deals (4.2 / 8.7 / 10.2% → 5.2 / 9.9 / 13.2%). As with the June fix, the payroll level
  isn't this change's job.

**Stars.** The star rules are untouched (the top 60 and All-NBA-level players get no new price).
- **Top-20 deals at the most the rules allow:** 7 of 7, 7 of 8 and 4 of 6 before; 6 of 6, 6 of 7 and 4 of 6 after.
- **The ones below it** are the same in both runs: Kawhi Leonard's one-year deal (2028), Nikola Jokić's 2029
  extension ($68.3M of $75.0M), and Tyrese Maxey in 2029 ($59.1M before, $62.6M after).
- **Two star deals differ** because the league differs after the first July, not because of the rules:
  - Bam Adebayo extended with Miami in 2027 in the before run; in the after run he was traded to Atlanta and extended
    there in 2028.
  - Jarrett Allen extended in October 2028 in the before run; in the after run he re-signed with Memphis in June 2029
    at the max.

**Offer sheets and accepted qualifying offers stay rare** (by summer):
- Offer sheets: none / none / one (passed) before; none / none / one (matched) after.
- Qualifying offers taken: 0 / 0 / 4 before; 0 / 1 / 2 after.

## 4. Checks

- **Tests:** new `tests/test_july_rfa_prices.py` (15 tests) covers:
  - last season's minutes;
  - the summer price (top 60, the ask cap, the minimum);
  - the July bids and the last call with stand-ins;
  - the qualifying offer's market figure and the market's opening ask;
  - on a new league's 2027 expiring contracts, restricted free agents past 60 priced by the fit, and a restricted
    regular's June price.
- **Focused tests:** June prices, offer sheets, offseason decisions, free-agency bids, keep-stars, coaches and free
  agents, star contracts and others (145 tests) pass.
- **Quick suite** (`run_tests_parallel.py --quick --workers 2`): 3,654 tests, no failures.
  - One module errored because the laptop's disk filled for a moment during the run ("No space left on device"). It
    passes on its own (`tests.test_display_payloads`, 16 tests).
  - The full suite has not been run.
- **Speed:** the free-agency phases took 883 s over three summers after, against 913 s before. The whole runs took
  3,499 s and 3,576 s.
- **Results change on purpose** from the first July on: AI free-agent outcomes differ. No random stream was added or
  moved.
- **Scorecards:** the real-stat targets and the betting-odds test don't run front offices, so they were not rerun.
  Ratings are untouched, and so is LeBron James' trade value.

**Not changed, found on the way (follow-ups):**
- **Opening asks in July are about twice the real price** for players ranked 61-450 (median 1.8-2.3 times what real
  players of their rank, minutes and age got), and the 2026 research file's asks are reused in later summers. Deals
  mostly end near real prices anyway, because few teams can pay the asks. But the user sees and negotiates against
  these asks in the free-agency room. Opening asks could start from the same fit, with a margin above it.
- **The June pass still prices players by projected minutes,** which read 0 for a player injured at the end of the
  season (Domantas Sabonis $4.2M in the June task's run). By last season's minutes a game, June deals come out at 1.04 /
  1.11 / 1.02 / 0.90 times real by rank band, so the bands are right. Feeding June the same minutes as July would fix
  the injured cases.

## Boundaries
Files:
- `src/nba_gm_data/contract_ai.py`: `last_season_minutes`, `summer_role_price_millions`, and a `minutes` argument on
  `re_signing_role_price_millions`.
- `src/nba_gm_data/play.py`: July bids, last call, the restricted free agent's opening ask.
- `src/nba_gm_data/offseason_decisions.py`: `standing_market_values`, `standing_market_ask`, and the qualifying offer's
  market figure.
- `src/nba_gm_data/save.py`: a restricted regular's June price.
- `tests/test_july_rfa_prices.py` (new), this note, the board row.

Not touched: `max_contracts.py`, the step-down, `cap_rules.py`, the open market's asks and bids, extensions. No rating
changes.

## Resume state
- Runs (git-ignored, this worktree): `output/july-rfa/before` (`50e28ec4`) and `output/july-rfa/after` (`7df87288`),
  three seasons, seed 20261126, the default engine, Brooklyn hands-off. Logs: `output/july-rfa/before.log` and
  `after.log`.
- Measurements:
  - `output/july-rfa/measure_*.txt`: deals by kind, rank band and minutes against the fit.
  - `outcomes_*.txt`: where July's own free agents went.
  - `drift_*.txt` and `drift_*.json`: payrolls and dead money.
  - `stars_*.txt`: top-60 deals against the most allowed.
  - `quick.log`: the quick suite.
- Measuring scripts (not committed; `output/july-rfa/scripts`): `july_measure.py <run>`, `outcomes.py <run>`,
  `stars.py <run>`, `drift.py <root> <run> <snapshot prefixes>`, `rfa_static.py <end-of-playoffs snapshot>`,
  `july_static.py <free-agency snapshot>`.
