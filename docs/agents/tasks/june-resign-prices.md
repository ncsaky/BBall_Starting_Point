# JUNE-RESIGN-PRICES: what computer teams pay their own free agents in June

Progress: 7/7 - done; one commit on `claude/dazzling-bouman-6b8dbb` (not pushed or merged)

Owner: Claude (side session, worktree `dazzling-bouman-6b8dbb`, branch `claude/dazzling-bouman-6b8dbb`). One commit on
this branch; not pushed, not merged. The coordinator reviews and merges with the user's go-ahead.

## TL;DR
- **Changed:** when a computer team re-signs its own free agent in June and he is outside the league's 60 best players,
  it now pays what real players of his rank, minutes and age signed for in the 2025 and 2026 summers. Before, it paid
  the higher of a fixed-dollar minutes rule and his opening ask. The stars' rules (top 60, All-NBA level) are untouched.
- **Result** (two-season runs, same seed): against real players of the same rank, minutes and age, June prices went
  from 1.04 / 1.41 / 2.42 times real (ranks 61-120 / 121-200 / 201-300) to 1.00 / 1.00 / 1.02. June deals outside the
  top 60 cost $133M and $141M in the two summers instead of $150M and $245M. That money now goes to the open market in
  July (summer 2028: 35 deals for $250M, against 30 for $187M), so payrolls end each summer where they did.
- **Measuring right matters:** teams keep the players they play, so June re-signings are mostly 28-35 minute players.
  Against all real deals of the same rank (mostly bench players) June medians still look high (10.6% of the cap against
  8.5% for ranks 61-120); against real players of the same rank and minutes they now match.

## 1. The problem, re-measured on today's main

Two hands-off seasons of today's main (`59350ac0`) on the Azure pool (seed 20261126, the default engine, Brooklyn
hands-off; `output/june-resign/before`), every new deal of each summer, players ranked by the game's on-court value at
the start of that summer; median first-season share of the cap (deals in brackets):

| Ranks | June re-signings | Open market | Real free-agent deals, 2023-26 |
|---|---|---|---|
| 61-120 | 12.9% (7) | 5.0% (8) | 8.5% (34) |
| 121-200 | 9.9% (9) | 2.6% (13) | 5.3% (68) |
| 201-300 | 2.3% (5) | 2.3% (21) | 2.9% (50) |
| 301-450 | 4.0% (5) | 2.1% (16) | 2.4% (42) |

June deals by players ranked 61-450 cost $66M (2027) and $95M (2028) more than the real median of their rank band.
Examples: Egor Dëmin (ranked 86th, 34 minutes) $31.9M, Moses Moody (91st, 38 minutes) $29.5M, Nickeil Alexander-Walker
(129th) $23.5M, Brandon Ingram (178th) $21.6M, Domantas Sabonis (304th, 30 minutes, 32) $20.0M. The payroll session's
numbers (its section 4: 13.7% and 12.4% for ranks 61-120 and 121-200) are the same picture from another run.

## 2. What real teams pay players outside the top 60

The real deals: `data/research/contract_structure_evidence.json`, free-agent deals of the 2023-2026 summers (rookie-scale
deals left out), each real player ranked by the game's own on-court value in a fresh 2026 save (the yardstick of the
star rules; `scripts/star_contract_measure.py`).

**Rank alone is the wrong yardstick for June.** A team keeps the players it plays: the June re-signings are mostly 28-35
minute players, while most real free-agent deals in the same rank band are bench players. Real deals depend on minutes
as much as on rank (median first-season share of the cap, 2023-2026, number of deals in brackets):

| Last season's minutes | Ranks 61-120 | 121-200 | 201-300 | 301+ |
|---|---|---|---|---|
| under 15 | 1.6% (9) | 2.1% (14) | 1.6% (8) | 1.9% (56) |
| 15-20 | 5.7% (7) | 3.3% (17) | 2.7% (21) | 2.3% (31) |
| 20-25 | 8.6% (2) | 3.9% (10) | 3.8% (8) | 4.3% (35) |
| 25-30 | 12.1% (8) | 9.1% (18) | 7.4% (8) | 3.5% (33) |
| 30 and more | 23.8% (8) | 16.4% (9) | 12.7% (5) | 5.2% (9) |

So the payroll session's comparison (June re-signings against all real deals of the same rank: "two to three times")
overstates the gap; against real players of the same rank **and** minutes, today's June prices are about right for
ranks 61-120, 1.4 times real for ranks 121-200 and 2 to 2.4 times real past rank 200 (section 4).

**The fit** (`scripts/research/fit_re_signing_price.py`): the 182 real free-agent deals of the 2025 and 2026 summers by
players past the best 40 (own-team re-signings and new-team deals, minimum deals at the minimum). Only those two
summers: they are the current market (the 2023 agreement's aprons), and the 2026 ranking fits them best (a 2023 deal by
a player who has since declined reads as an overpay for his 2026 rank: 2023-24 deals come out 25% dearer for the same
2026 rank). The log of the first season's share of the cap is

    -2.61 - 0.44 ln(rank/100) + 0.927 m - 0.148 (age - 31, if older)/5 - 0.309 ln(rank/100) m,   m = (minutes - 25)/10

- Minutes count for more the better the player: a 30-minute player ranked 100th signs for about 12% of the cap, one
  ranked 250th about 7%, one ranked 400th about 5%; a 15-minute player about 3% whatever his rank.
- Age counts only past 31 and only a little (most of an old player's drop is already in his rank and minutes).
- Typical miss: a factor of 1.56 either way (log 0.445). Fitted on the 2025 summer, it misses the 2026 deals by a
  median 2%; fitted on 2026, the 2025 deals by 3%.
- Own-team re-signings (42 of the 182): the fit's median miss is +1%. They are not dearer than new-team deals once rank
  and minutes are counted, so the June price uses the same fit.
- Minutes are taken no further than 36 (the most among the real deals).

**The game's minutes are comparable.** At the end of the playoffs, before the June pass, the game's projected minutes by
rank band match the fresh 2026 league (median 29.4 against 29.1 for ranks 61-120, 24.8 against 21.5 for 121-200, 15.6
against 16.0 for 201-300). (A snapshot taken after the June pass shows 3-5 more minutes a band: expiring players have
left the rosters by then. Prices use the minutes before the pass.)

## 3. The new June price

`contract_ai.re_signing_role_price_millions`, set for each expiring player in `save.annotate_star_asks` and used by
`save.ai_re_signing_contract_terms`:
- **Who:** a computer team's own free agent ranked past 60 by on-court value. The top 60 keep the star rules unchanged
  (max for the top 20, the 21-60 floor, the step-down; `max_contracts.py`). An All-NBA-level player (the award test)
  keeps the star rules at any rank. A restricted free agent keeps his own rules (his team's qualifying-offer price).
- **Price:** the fit's share of next season's cap, never more than his own open-market asking price (a player doesn't
  take more from his team than he asks for), never more than his max, never under his minimum. It replaces both the
  minutes rule ($2.2M + $0.52M a minute + a scoring bonus, up to $32M) and his opening ask. It grows with the cap.
- **Unchanged:** who is kept (the retention rules), the years and raises, the deal's shape, the cap and payroll-plan
  checks (a cheaper price passes them more often), free agency, extensions, stars.

Priced on the star-contracts task's run of today's code (`final3`), on its end-of-playoffs snapshots, for the players
its June passes kept (median share of the cap; the asking price before any step-down):

| Ranks | June 2027: today | new | June 2028: today | new | Real 2025-26, all deals |
|---|---|---|---|---|---|
| 61-120 | 17.0% (3) | 12.8% | 13.8% (9) | 9.5% | 8.5% (20) |
| 121-200 | 7.6% (2) | 6.4% | 12.2% (2) | 9.3% | 4.1% (41) |
| 201-300 | 6.6% (5) | 2.8% | 7.0% (4) | 4.1% | 2.4% (31) |
| 301+ | 2.4% (3) | 1.8% | 7.1% (3) | 3.2% | 2.3% (92) |

Examples (June 2028, the 2028-29 cap $176.7M): Sabonis (ranked 305th, 30 minutes, 31) $19.9M to $10.7M; Schröder
(261st, 29 minutes, 34) $19.2M to $10.2M; Monk (259th, 28.5 minutes) $18.8M to $10.7M; Ingram (181st, 33 minutes)
$23.0M to $18.1M. Aldama (82nd, 35 minutes) stays at his asking price, $25.6M (the fit says $38.5M: past rank 60 his
ask binds for the best high-minute players).

## 4. Two-season runs, before and after

Same seed, same settings, each from a frozen copy of the code: `output/june-resign/before` (today's main) and
`output/june-resign/after` (this change). The first season is identical in both (the end-of-playoffs saves match except
for their internal ids); they part at the first June pass.

**June re-signings outside the top 60**, median share of the cap (deals) and, beside it, the median ratio to what real
players of the same rank, minutes and age signed for (the fit):

| Ranks | Before | ratio | After | ratio | Real, all deals of the rank |
|---|---|---|---|---|---|
| 61-120 | 12.9% (7) | 1.04 | 10.6% (6) | 1.00 | 8.5% |
| 121-200 | 9.9% (9) | 1.41 | 8.3% (7) | 1.00 | 5.3% |
| 201-300 | 2.3% (5) | 2.42 | 2.5% (5) | 1.02 | 2.9% |
| 301-450 | 4.0% (5) | 2.00 | 2.0% (7) | 1.34 | 2.4% |

(Ranks 301-450 stay above 1: most of those deals are at the minimum, which is above what the fit says for a
5-minute player.) Examples after: Ingram $14.6M (was $21.6M), Alexander-Walker $21.3M (32 minutes), Dëmin $20.0M
(75th, 28 minutes), Siakam $19.0M for one year at 34; Sabonis, injured in this run (0 minutes), $4.2M. Still dear:
Tristen Newton (303rd, 28 minutes) $18.5M in both runs: a restricted free agent, priced by his own rules (below).

**Money by kind of deal**, players ranked 61-450 (deals, dollars; and above (+) or below (-) the real median of their
rank band):

| Summer | June re-signings | July Bird re-signings | Open market | Extensions |
|---|---|---|---|---|
| 2027 before | 11, $150M, +$66M | 8, $87M, +$33M | 28, $150M, -$59M | 13, $338M |
| 2027 after | 13, $133M, +$36M | 7, $91M, +$47M | 28, $153M, -$55M | 18, $471M |
| 2028 before | 15, $245M, +$95M | 13, $182M, +$68M | 30, $187M, -$14M | 18, $446M |
| 2028 after | 12, $141M, +$30M | 14, $205M, +$91M | 35, $250M, -$13M | 15, $373M |

(The "above real" figures for June compare with all deals of the rank band; against players of the same minutes the June
deals are at real prices, the ratio column above.) Open-market medians by rank moved up a little: ranks 61-120 5.0% to
5.6%, 121-200 2.6% to 3.0%, 201-300 2.3% to 2.4%.

**League payrolls** (29 AI teams, share of that season's cap): unchanged at the end of each summer.

| Moment | Run | Median | Mean | Over the tax | 1st apron | 2nd apron |
|---|---|---|---|---|---|---|
| Start of 2027-28 (preseason) | before | 126.6% | 129.8% | 25 | 14 | 9 |
| | after | 126.6% | 129.6% | 25 | 14 | 7 |
| End of the 2027-28 regular season | before | 125.7% | 127.1% | 19 | 11 | 3 |
| | after | 124.8% | 126.7% | 16 | 11 | 2 |
| Start of 2028-29 (preseason) | before | 126.2% | 128.8% | 22 | 11 | 6 |
| | after | 126.2% | 128.9% | 23 | 10 | 7 |

So this change moves money from June deals to the open market; it doesn't lower league payrolls. The payroll level is
the cap-growth fix's job (`claude/payroll-drift`, not merged); with it, these runs would show lower levels in both.

**Stars.** The star rules are untouched: on both summers' end-of-playoffs saves of the before run, every top-60
expiring player's June terms are the same with and without this change (4 of 4 in 2027, 7 of 7 in 2028), and in the
runs the top-60 June deals of the first summer are identical. Later top-60 deals differ in places because the league
differs after the first June (AI trades: Jarrett Allen extends with Memphis in one run, Boston in the other; LaMelo
Ball, Bam Adebayo and Derrick White extend in July 2027 in the before run only).

## 5. Checks

- **Tests:** new `tests/test_june_resign_prices.py` (14: the fit, who it applies to, the ask and max limits, the June
  terms, and on a new league's 2027 expiring contracts: everyone ranked, only players past 60 re-priced, the top 60's
  annotations and June terms identical with and without the change). The focused set `run_tests_parallel.py --match
  "free_agen|contract|re_sign|offseason|bird|june"` (173 test files, two workers): 2,236 tests, all pass
  (44 skipped). The full suite has not been run.
- **Speed:** both runs took 35.6 minutes on the same kind of Azure machine (2,136.9 s before, 2,136.4 s after). The new
  price is one formula and one asking-price look-up per expiring player in June.
- **Scorecards:** the real-stat targets and the betting-odds test don't run front offices; not rerun.
- **Ratings:** untouched. LeBron James' trade value: untouched.

**Not changed, found on the way (follow-ups):**
- **July Bird re-signings** (a team re-bidding for its own free agent after he reached the market) are also above real
  for players ranked 61-450 by rank band (+$47M and +$91M in the after run), and rose in the after run because more
  players reach July. Not measured against minutes; worth the same check.
- **Restricted free agents** keep their own price (the qualifying-offer market figure, from the 2026 research file even
  in later summers): Tristen Newton (303rd) $18.5M. Their price could use the same fit, together with the qualifying
  offer's market figure (`offseason_decisions`).
- **Extensions** of players ranked 61-450 were not re-checked here (the payroll session found them at or below real
  extension prices).

## Boundaries
Files: `src/nba_gm_data/contract_ai.py` (the price), `src/nba_gm_data/save.py` (`annotate_star_asks`,
`ai_re_signing_contract_terms`), `tests/test_june_resign_prices.py` (new), `scripts/research/fit_re_signing_price.py`
(new), this note, the board row. Not touched: `cap_rules.py`, `max_contracts.py`, the step-down, free agency,
extensions. No rating changes.

## Resume state
- Runs (git-ignored): `output/june-resign/before` (today's main, `59350ac0`) and `output/june-resign/after`, two seasons,
  seed 20261126, the default engine, Brooklyn hands-off, run from frozen copies of the code.
- Measurements: `output/june-resign/measure_before.txt` and `measure_after.txt` (deals by kind and rank band),
  `drift_before.txt` and `drift_after.txt` (payrolls), `static_2027*.txt` and `static_2028*.txt` (every expiring player's
  price on the star-contracts run's end-of-playoffs saves).
- Measuring scripts (not committed; `output/june-resign/scripts`): `real_ref.py` real deals by rank band (writes
  `real_rows.json`), `fit_real.py` the fit's variants, `june_measure.py <run>` deals by kind and rank band against real
  deals, `june_static.py <snapshot> [<june ids>]` every expiring player's price before and after, `minutes_by_rank.py`,
  `drift.py` payrolls (from the payroll-drift task).
