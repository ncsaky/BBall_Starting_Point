# PAYROLL-DRIFT: league payrolls climb above real levels

Progress: 7/7 - done; cap-growth fix committed on `claude/payroll-drift` (not pushed or merged)

Owner: Claude (side session, worktree `hopeful-northcutt-393054`, branch `claude/payroll-drift`). Not pushed, not
merged; the coordinator reviews and merges with the user's go-ahead.

## TL;DR
- **Cause:** the game grew the salary cap 3.5% a year; the league projects 6.7% for 2027-28 ($176M, tax line $213M).
  The real contracts the game starts with were signed for that faster growth, so against a slow cap they took a bigger
  share every season. In three-season runs the fix cuts the first year's climb from 7.5 to 3.5 points of the cap per
  team.
- **Fixed** (one setting, `cap_rules.ANNUAL_CAP_GROWTH_RATE` 0.035 to 0.067): at the start of 2027-28 the median AI
  payroll is 121.8% of the cap (today's code 125.8%, real 120.9%), teams over the first apron 4 (10; real 7); a year
  later 9 teams are over the tax line (13) and 10 at the end of that season (15; real 7-10).
- **Not fixed, proposed:** June re-signings pay players outside the top 60 two to three times what the open market and
  real teams pay players of the same standing (a minutes rule), while the open market pays less than real teams; and
  teams sign more guaranteed players than they have places and then cut them, so dead money climbs. The game's prices
  are not too high overall; the money sits in the wrong deals.

## 1. Real payrolls

- **2026-27, real** (Basketball-Reference contracts page, updated 2026-12-10, all 30 teams): median payroll 120.9% of
  the $164.961M cap, mean 119.7%, from 97% (Brooklyn) to 134% (Orlando); 13 teams over the tax line, 7 over the first
  apron, none over the second, 3 under the cap.
- **The game's opening data** (the 29 AI teams at the start of the 2026-27 regular season): median 120.7%, mean
  119.2%, from 74% to 135%; 13 over the tax, 9 over the first apron, 2 over the second, 3 under the cap. The opening
  data is the real league.
- **Earlier real seasons** (from sources already in the repo, `payroll_plan.py`): about 14 teams were projected over the
  tax before the February 2026 deadline and 7 after it; 10 teams paid the tax for 2024-25. So a realistic league opens
  a season with about 13-14 teams over the line and ends it with 7-10.
- **The cap** (league projection sent to teams in September 2026; The Athletic, reported by NBC Sports and Awful
  Announcing): 2027-28 cap $176M and tax line $213M, a 6.7% rise (the June projection was $174M, 5.5%). The real cap
  rose 6.7% in 2026-27 and 10% in 2025-26. **The game grew it 3.5% a year** ($170.7M and $207.4M for 2027-28).

## 2. What the game does

Two-season runs from the star-contracts task (seed 20261126, the default engine; `output/star-contracts/before` is the
code before that task, `final3` with it), AI teams only, payroll as a share of that season's cap:

| | Median | Mean | Over the tax | Over the 1st apron | Over the 2nd apron | Under the cap |
|---|---|---|---|---|---|---|
| Real 2026-27 | 120.9% | 119.7% | 13 of 30 | 7 | 0 | 3 |
| Game, start of 2026-27 (opening data) | 120.7% | 119.2% | 13 of 29 | 9 | 2 | 3 |
| Game, start of 2027-28, old code | 125.8% | 126.7% | 19 | 10 | 6 | 0 |
| Game, start of 2027-28, star fix | 124.5% | 126.7% | 20 | 11 | 4 | 0 |
| Game, 2028-29 preseason (camp deals still on), old code | 125.8% | 129.6% | 25 | 8 | 6 | 0 |
| Game, 2028-29 preseason, star fix | 125.9% | 129.4% | 23 | 10 | 6 | 0 |

The league is squeezed from both ends: no team stays under the cap after the first summer (the lowest is 112-114%,
against 74-99% for the four lowest at the opening), and the top climbs (Oklahoma City 131% to 147-161%, San Antonio
120% to 141-163%, Orlando 134% to 146-152%: the teams whose young stars' real extensions start).

## 3. Where the climb comes from

Every player on an AI payroll at the start of 2026-27 and of 2027-28, matched by name (`final3` run; each number is a
share of that season's cap per AI team, so the cap's growth is already taken out):

| Group | Players | 2026-27 | 2027-28 | Change |
|---|---|---|---|---|
| Same contract both years (real deals from the opening data) | 254 | 89.4 | 94.9 | **+5.5** |
| Re-priced by an in-game extension | 25 | 5.9 | 9.2 | **+3.3** |
| Re-signed with Bird rights in free agency | 15 | 2.3 | 3.9 | +1.6 |
| Re-signed in June | 14 | 6.8 | 6.0 | -0.8 |
| Other new deals for players already on AI teams | 26 | 3.2 | 2.5 | -0.7 |
| Left AI payrolls (expired and gone, retired, waived) | 101 | 11.2 | - | -11.2 |
| Joined AI payrolls (rookies 3.5, free agents 2.0, camp and fill deals 1.5) | 88 | - | 7.1 | +7.1 |
| Dead money | | 0.5 | 3.2 | **+2.7** |
| **Total** | | **119.2** | **126.7** | **+7.6** |

What each line is:
- **Same contract (+5.5).** Real contracts carry raises (5-8% a year), and some real deals step up sharply in 2027-28:
  the 2023 draft class's real rookie extensions (Wembanyama 10% of the cap to 26%, Amen Thompson 7% to 21%, Keyonte
  George 4% to 17%, Ausar Thompson 7% to 16%) and Gilgeous-Alexander's supermax (25% to 36%). Those step-ups are real.
  But measured against a cap that grows 3.5% a year, every real contract also gains about 3% of its size in cap share
  each season that it would not gain against the real projection (6.7%): about **2.9 of the 5.5 points** in the first
  year.
- **In-game extensions (+3.3).** 25 players re-priced, mostly young players coming off cheap deals (Cason Wallace 4.5%
  to 19.4%, Podziemski 3.4% to 13.3%, Brandon Miller 9.2% to 16.9%). Priced against real deals of players of the same
  standing (section 4), extensions are at or below real prices.
- **Dead money (+2.7).** The opening data carries almost no dead money (only Lillard's $22.5M, 0.5% of the cap a team),
  while real teams carry several million each (Basketball-Reference's real 2026-27 totals are $12-40M above the
  game's opening for Memphis, Phoenix, Dallas and Charlotte; most likely waived contracts the opening data leaves out,
  not checked player by player; the league medians agree because most teams match). By the start
  of 2027-28 the game's teams carry $158M (3.2%): $100M from the camp cutdown (Memphis waived Jerami Grant with $36.4M
  left, and two rookies), $35M from the February waivers (Patrick Williams $18M a year, stretched), and Lillard.
- **Turnover (-4.1 net).** Expiring deals worth 11.2 points left; their replacements cost 7.1. Real leagues renew this
  way each summer too.

## 4. Prices against real deals

Every in-game deal of the two summers by a player ranked 41-450 by the game's on-court value, against the median real
2023-2026 deal by a player of the same rank band and kind (`scripts/star_contract_measure.py --top 450`; the real
list is `data/research/contract_structure_evidence.json`), in dollars above (+) or below (-) the real median:

| Kind | Summer 2027 | Summer 2028 |
|---|---|---|
| Veteran extensions | 28 deals, -$74M | 20 deals, -$17M |
| Rookie-scale extensions | 13 deals, -$24M | 4 deals, -$7M |
| June re-signings | 11 deals, **+$46M** | 19 deals, **+$115M** |
| Open-market free agency | 41 deals, -$97M | 48 deals, -$136M |

Median share of the cap by rank band (both summers):

| Ranks | June re-signings | Open market | Real (all free-agent deals) |
|---|---|---|---|
| 41-60 | 16.3% (2) | 9.1% (5) | 8.3% (11) |
| 61-120 | 13.7% (12) | 4.6% (11) | 9.2% (29) |
| 121-200 | 12.4% (3) | 3.3% (20) | 6.6% (52) |
| 201-300 | 6.6% (9) | 4.2% (36) | 5.5% (31) |

So the game's new contracts are **not too expensive overall**: open-market deals and extensions are cheaper than real,
June re-signings dearer. The money is in the wrong place (a team's own free agents in June get 2-3 times what the open
market pays players of the same standing), not too much of it.

Why June re-signings are dear (`save.ai_re_signing_contract_terms`): the price is the higher of a minutes rule
($2.2M + $0.52M a projected minute + a scoring bonus, up to $32M, fixed dollars) and the player's opening asking price.
Both are above real prices for players outside the top 60. The minutes rule pays any 28-33 minute player $19-23M,
whatever his standing: Sabonis (ranked 305th in 2028) $19.9M, Schröder (261st, age 34) $19.2M, Monk (259th) $18.8M,
Ingram (181st) $23.0M. The opening asking price (`contract_ai.open_market_price_millions`, the price extensions use)
is lower than the minutes rule for most of them but still about 1.6 times the real median for players ranked 120th and
below (ranks 201-300: a median $15.9M against $9.7M real). On the open market those asks fall when nobody bids; in June
the own team pays them in full.

## 5. Realistic or a defect

| Cause | Size (first year, points of the cap per team) | Verdict |
|---|---|---|
| Real contracts' raises and real extensions starting | +5.5 | Realistic in itself; about 2.9 of it is the slow cap (below) |
| Cap growth 3.5% a year against the league's 6.7% projection | about +2.9 in year one, more each later year | **Defect** (an assumption with no source; now there is one). Fixed |
| In-game extensions | +3.3 | Realistic: prices at or below real deals of the same standing |
| June re-signings | -0.8 net (prices +$46M to +$115M a summer above real) | **Defect** in where the money goes (section 4); proposed, not fixed |
| Open-market deals | part of turnover (prices $97-136M a summer below real) | The other side of the same defect: too few buyers, asks too high for the middle |
| Dead money | +2.7 | Level near real teams' (the opening data lacks most real dead money); the way it arises is a **defect** (teams sign more guaranteed players than places and cut them: Memphis cut Jerami Grant, $36.4M). Proposed, not fixed |
| AI trades | 0 league-wide (they move salary between AI teams) | Not a source of the league-wide climb |
| Turnover (expiring deals replaced) | -4.1 | Realistic |

Not checked in depth: whether teams shed salary at the deadline as real ones do. The game's teams over the tax line
fall from 19 at the start of 2027-28 to 18 at its end (today's code) and from 17 to 14 with the fix; real seasons fall
from about 14 to 7-10.

## 6. The fix: the cap grows 6.7% a year

`cap_rules.ANNUAL_CAP_GROWTH_RATE` 0.035 to 0.067. That gives a 2027-28 cap of $176.0M and a tax line of $213.9M
(league projection: $176M and $213M). No projection exists past 2027-28; the same rate continues (the real cap's
ten-season average, 2016-17 to 2026-27, is 5.8% with the 2020-21 freeze; the first three seasons of the new media deal
are 10%, 6.7% and a projected 6.7%). Everything priced as a share of the cap (maximum and minimum salaries, exceptions,
rookie scale, the tax brackets, the aprons, asking prices from the contract model) grows with it; the 2026-27 figures
don't change. The in-game manual said "the cap grows 3.5% a year"; it now says 6.7%.

**Three-season runs** on the Azure pool (seed 20261126, the default engine, Brooklyn hands-off; `output/payroll-drift/
base` is today's code at `0eda7ff0`, `output/payroll-drift/cap` the fix; 29 AI teams, payroll as a share of that
season's cap):

| Moment | Run | Median | Mean | Over the tax | Over the 1st apron | Over the 2nd apron | Under the cap |
|---|---|---|---|---|---|---|---|
| Start of 2026-27 | both (opening data) | 120.7% | 119.2% | 13 | 9 | 2 | 3 |
| Start of 2027-28 | today's code | 125.8% | 126.7% | 19 | 10 | 6 | 0 |
| | **fix** | **121.8%** | **122.7%** | **17** | **4** | **3** | 0 |
| End of 2027-28 regular season | today's code | 124.5% | 127.4% | 18 | 11 | 4 | 0 |
| | **fix** | **121.3%** | **123.6%** | **14** | **5** | **3** | 0 |
| Start of 2028-29 | today's code | 121.3% | 125.4% | 13 | 6 | 5 | 0 |
| | **fix** | **120.3%** | **121.9%** | **9** | **4** | **3** | 0 |
| End of 2028-29 regular season | today's code | 121.8% | 126.2% | 15 | 6 | 5 | 0 |
| | **fix** | **121.0%** | **123.0%** | **10** | **5** | **3** | 0 |
| Real | 2026-27 start; a season's end | 120.9% | 119.7% | 13; 7-10 at the end | 7 | 0 | 3 |

First year's climb, same breakdown as section 3: real contracts +2.7 points (was +5.5), extensions +2.9 (+3.1 on
today's code in this run), dead money +2.9 (+3.2); total +3.5 (+7.5).

Free agency with the fix (three summers, deals from June 30 on by players ranked 41-450): 193 deals for $1,709M,
against 152 for $1,386M on today's code. The middle still signs for less than real players: ranks 41-120 a median
6.6% of the cap (today's code 9.1%; real 9.2%), ranks 121-250 4.9% (4.2%; real 6.6% for ranks 121-200). So the fix
brings payroll levels back to real but does not by itself fix the free-agent squeeze from the star-contracts task.

What stays off: **no team is under the cap** from the first summer on (real: 3), and the highest payrolls (Oklahoma
City, San Antonio, Orlando: their young stars' real extensions) stay high: the three highest at 135-142% of the cap
with the fix, 140-158% on today's code (the real highest is 134%). Dead money is higher with the fix in the third season ($253M, 4.6% of the cap a team,
against $154M): Orlando waived Nikola Vučević with $24.6M left and the Clippers stretched Bradley Beal; that is the
over-signing defect below.

## 7. Proposed next (not done here)

1. **June re-signing prices** (`save.ai_re_signing_contract_terms`). Price a team's own free agents in June the way
   extensions are priced (the open-market price, `contract_ai.open_market_price_millions`) instead of the minutes rule,
   and check that price against real 2023-26 deals of the same standing for players ranked 120th and below, where it is
   about 1.6 times the real median. Touches the same June code as the unmerged STAR-CONTRACTS branch: do it after that
   merges. Expected effect: $50-115M a summer less locked into June deals, more teams able to bid in July.
2. **Signing past the roster limit.** `contract_protection.roster_signing_plan` lets a team sign a free agent that
   pushes a guaranteed player off the 15 if the upgrade is worth part of the dead money; at the cutdown
   (`camp.ai_cutdown`) the team then cuts whoever its retention score values least, guaranteed money included
   (Jerami Grant $36.4M, Vučević $24.6M, two first-round rookies). 3-8 teams a summer end camp with 16-19 guaranteed
   contracts. Real teams trade the extra contract or don't sign the 16th.
3. **The bottom of the league.** Rebuilding teams keep only $20M below the tax line (`payroll_plan.PHASE_KEEP_ROOM`),
   about 110% of the cap, while real rebuilders sit at 97-104% (Brooklyn, Memphis, Chicago, Charlotte in 2026-27).
   Needs real payrolls of rebuilding teams over several seasons first.
4. **Fixed-dollar settings** that don't grow with the cap: the June minutes rule ($2.2M + $0.52M a minute, up to $32M),
   the fill salary ($2.25M), owners' tax budgets ($30M / $10M / $4M), room below the line ($3-20M), the minutes x
   $0.48M fallback ask. With the cap growing 6.7% they shrink faster against it than before (they shrank at 3.5% too).
   Scaling them by `growth_factor` is mechanical; each changes behavior a little, so measure it.

Measurement notes: Brooklyn (the hands-off team in these runs) ends each summer with about $136M of room and signs
nobody (noted by the star-contracts session), so the runs have one buyer fewer than a real summer; every figure above
counts the 29 AI teams only. Counting "teams able to add a $12M regular" on June 30 undercounts buyers: by then many
teams have their mid-level tied up in the morning's bids.

## 8. Checks

- **Tests:** the quick suite (`run_tests_parallel.py --quick --workers 2`): 3,526 tests, all pass (190 long
  simulations left out; **the full suite has not been run**: the GitHub runner pushes a branch, and this task's branch
  is not to be pushed). Browser tests: 769, all pass. Ten tests pinned 2027-28 and 2028-29 dollar figures to 3.5%
  growth; they now state their fixtures against the lines (`test_cap_ledger`, `test_offer_sheets`, `test_roster_edge`
  with `test_departure_reasons_camp_sign_and_trade`, `test_contenders_and_coaches`) or the new figure
  (`test_fitted_free_agent_salary`, `test_cap_ledger`'s exact-lines test). A trial merge with the STAR-CONTRACTS branch
  is clean except the cache tags in `gui/index.html`; its tests (`test_star_contracts`, `test_free_agency_bids`,
  `test_fitted_free_agent_salary`) pass with this change once the shared test above is updated.
- **Scorecards:** the real-stat report (`calibration_report.py --games 20`) and the betting-odds test
  (`validate-season-probabilities --runs 5 --limit 20`) give byte-for-byte the same output with and without the fix
  (neither one runs front offices).
- **Speed:** the three-season runs took 53.1 minutes with the fix and 53.2 without; free agency 15.1 and 14.9 minutes; a
  regular-season month a median 64 and 70 seconds (run-machine variation).
- **Ratings:** untouched. LeBron James' trade value: untouched.
- **Merge note:** `gui/index.html` changes one cache tag (`manual-content.js?v=man-5`); it will conflict with any other
  branch that bumps cache tags (STAR-CONTRACTS does).

## Boundaries
Files: `cap_rules.py`, `gui/manual-content.js` and its cache tag in `gui/index.html`, the five test files above, this
note, the board row. No rating changes.

## Resume state
- Runs (this worktree, git-ignored): `output/payroll-drift/cap` (the fix, full run with saves) and
  `output/payroll-drift/base` (today's code at `0eda7ff0`: snapshots and timings only), three seasons each, a gzipped
  save at every phase.
- Measuring scripts (not committed; `output/payroll-drift/scripts`, run with `<python> <script> <code root> ...`):
  `drift.py` payroll by contract origin at every snapshot, `flow.py` the player-by-player flow between two snapshots,
  `dead.py` dead money by player, `june_price.py` June prices against open-market and real prices, `analyze.sh` all of
  it for a run. Results in `output/payroll-drift/measurements`. Prices by rank: `scripts/star_contract_measure.py
  --top 450` on the STAR-CONTRACTS branch.
