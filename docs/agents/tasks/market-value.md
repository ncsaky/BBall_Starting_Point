# MARKET-VALUE: what rotation and depth players are worth on the open market

Progress: 7/7 - done; board row at review

Owner: Claude (side session started by the CONTRACT-TERM-GUESS coordinator, worktree `bold-rosalind-d5f35c`, branch
`claude/bold-rosalind-d5f35c`). Commits on this branch only; the coordinator merges after a full GitHub suite run.

## Objective
The follow-up found by CONTRACT-TERM-GUESS (`docs/agents/tasks/contract-term-guess.md`, sections 3 and 6). The contract
model's market value for rotation and depth players (`contract_ai.fitted_free_agent_ask_millions`, the 84-deal salary
fit) gives ranks 121-450 1.6-2.2 times what real players of the same rank, minutes and age sign for, and barely reads
minutes. It feeds option decisions (`offseason_decisions.market_values`), extension prices, and the cap on the June
price and the opening ask (`re_signing_role_price_millions`). Price these players from the real-price fit, keep the
star and starter tiers, re-anchor the option thresholds to real rates (player opt-outs about 50%, team options kept
48%, fourth-year rookie options declined 24%), and check extension prices against real extensions (1.46-1.60 times the
fit).

## Boundaries
- Mine: `contract_ai.py` (rotation/depth market value, extension price for them), `offseason_decisions.py`
  (`market_values`, `RULES` thresholds), tests, this file, the board row.
- Not mine: `play.py` free agency and `contract_protection.roster_signing_plan`.
- AI pricing only; the user's decisions are never limited. Ratings untouched.
- Static replays first; a cloud run only if the budget allows (CA$72.22 of CA$75 on 2026-12-11).

## Plan
1. Read the code paths. (done)
2. Static measurement on snapshots of two three-season runs. (done)
3. Reprice rotation and depth players from the real-price fit. (done)
4. Re-anchor the option thresholds. (done)
5. Extension prices against real extensions. (done)
6. Unit tests; focused test modules. (done)
7. Report, board row at review, commit. (done)

## Report

**TL;DR**
- Computer teams now value every player outside the league's top 60 the way the real market does (rank, last
  season's minutes, age), the same figure the free-agency room already asks. Before, bench players ranked 200-450
  were worth $8-10M whatever they played, or $20-30M if projected for 18+ minutes.
- Option decisions now land near real rates: player opt-outs 48% (real 50%, was 41%), fourth-year rookie options
  declined 22% (real 24%, was 6%), team options kept 44% (real 48%, was 49%).
- Stars, the user's own decisions and all ratings are untouched. Left for a follow-up: the starter model still values
  players ranked 200-450 with 18+ projected minutes at about twice real; it now only sets their extension price.

### What changed
1. **Option decisions read the room's opening ask** (`offseason_decisions.market_values`). A player outside the top 60
   (and not at All-NBA level) is now worth what the free-agency room would open his ask at: what real players of his
   rank, last season's minutes a game and age signed for, plus the opening margin (1.10). Before, options read the
   contract model instead: the old 84-deal salary fit for bench players ($8-10M for almost everyone ranked 200-450, or
   the stored 2026 research figure) and the starter model for anyone projected for 18 or more minutes (Beckham Black,
   ranked 376th, $30.7M against $6.3M for real players like him). The top 60 keep the star and starter prices.
   - An injured player is valued at his healthy role, as the contract model already does. Without this, players out
     at the October deadline read as $2.5M players (Kyshawn George, Matas Buzelis) and lost their options.
2. **The contract model's price for rotation and depth players** (`contract_ai.py`): the same real-price figure
   replaces the 84-deal salary fit outside the top 60 (it stays for the top 60 and for a league too small to rank).
   This also lifts the cap it put on June prices, so June prices are no longer pulled under real (unit test: the
   Mouhamed Gueye case from the term-guess report). The star and starter models are unchanged.
3. **Their extension price**: the average salary is that real price times 1.68, what real extensions paid. Real
   extensions for players ranked 61-450 (51 deals, 2023-2026) averaged 1.68 times the real free-agent price for the same
   player; first seasons 1.58 (veterans 1.60, rookie-scale 1.46). Few extensions go through it (2-3 in three seasons):
   the players teams extend are mostly "starters" to the model.
4. **Thresholds re-anchored** (`offseason_decisions.RULES`):
   - Player options: he opts out when his market value is at least 75% of the option (was 80% and 1,000 minutes last
     season; real players with few minutes opt out too, 14 of 38 under 1,000 minutes, mostly from near-minimum options).
   - Fourth-year rookie options: declined under 1,000 minutes last season (was 850; inside the 700-1,000 the fits on
     real decisions chose) when his market value is below the option. Real teams declined 24 of 44 under 1,000 minutes
     and 4 of 72 over it.
   - Team options: unchanged.

### Option decisions, before and after
Re-decided with the old and the final code on the same league moments of two earlier three-season runs (computer
teams; summers from the playoffs moved to June 17, autumns at the October deadline):

| | Before | After | Real (2023-2026) |
|---|---|---|---|
| Player options declined (six summers) | 79 of 195 (41%) | 94 of 195 (48%) | 45 of 90 (50%) |
| Team options kept (six summers) | 49 of 99 (49%) | 44 of 99 (44%) | 63 of 131 (48%) |
| Fourth-year rookie options declined (six autumns) | 8 of 134 (6%) | 30 of 134 (22%) | 28 of 116 (24%) |
| Qualifying offers sent | 24-28% | unchanged (minutes rule only) | 47 of 100 (47%) |

- Player opt-outs by minutes last season (under 500 / 500-1,000 / 1,000-1,500 / 1,500-2,000 / 2,000+): 5/17, 18/38,
  18/30, 23/41, 30/61; real 5/15, 9/23, 8/17, 11/15, 12/20. Regulars opt out a little less often than real ones.
- Fourth-year rookie options newly declined include Terrence Shannon Jr. and Yves Missi (2027), Carter Bryant, Liam
  McNeeley and Thomas Sorber (2028), Bennett Stirtz and Sergio de Larrea (2029): market values $2.7-5.1M against
  $5.1-8.0M options, all under 1,000 minutes. George and Buzelis, injured, keep theirs.
- An earlier replay from the preseason saves put rookie declines at 25%; the deadline is the right moment (projected
  minutes change in the first two weeks), and the numbers above use it.

### Prices against real (2028 free-agency moment)
Market value against what real players of the same rank, minutes and age sign for (median):

| Ranks | 61-120 | 121-200 | 201-300 | 301-450 |
|---|---|---|---|---|
| Rotation and depth players, before | 1.58x | 1.74x | 1.77x | 2.64x |
| Rotation and depth players, after (the room's ask) | 1.10x | 1.10x | 1.10x | 1.11x |
| "Starters" (18+ projected minutes), contract model, unchanged | 1.36x | 1.75x | 2.19x | 2.44x |
| Rotation and depth extension price, before | 1.58x | 1.69x | 1.62x | 1.71x |
| Rotation and depth extension price, after (real 1.68x) | 1.68x | 1.68x | 1.68x | 1.68x |

The "starter" row is what option decisions now no longer read; it is the follow-up below.

### Three seasons in the cloud
One run on a 4-core cloud machine (seed 20261126, Brooklyn hands-off; 58 minutes, no crashes, about CA$0.20; the month
now stands at CA$73.02 of 75). Code: the CONTRACT-TERM-GUESS "after" run's code plus the **first version** of this
change (bench and rotation prices, the 0.8 opt-out bar without the minutes bar; option decisions still read the starter
model for 18+ minute players). It compares directly with that run. The run showed the starter-model gap at the October
deadline (rookie declines 15%, not the 25% the preseason replays predicted), which led to the final version; the final
version's rates are the replays above.

| | Term-guess run | This run (first version) | Real |
|---|---|---|---|
| Player options declined | 39 of 95 (41%) | 49 of 95 (52%) | 50% |
| Team options kept | 27 of 51 (53%) | 22 of 53 (42%) | 48% |
| Fourth-year rookie options declined | 4 of 66 (6%) | 10 of 67 (15%) | 24% |
| Qualifying offers sent | 18 of 64 (28%) | 22 of 68 (32%) | 47% |
| Veteran extensions ranked 61-450: count, median against the real price | 36, 1.17x | 37, 1.16x | 1.60x |
| Rookie-scale extensions ranked 61-450 | 19, 1.46x | 18, 1.37x | 1.46x |

- **Signed free-agent prices** (players ranked 61-120 / 121-200 / 201-300 / 301-450, median against real): June
  re-signings 1.00 / 1.00 / 1.01 / 1.02 in both runs; open market 1.05 / 0.87 / 0.85 / 0.79 (before 0.99 / 0.83 / 0.85 /
  0.80); July re-signings 0.83 / 0.92 / 0.97 / 0.98 (before 0.82 / 0.99 / 0.90 / 0.97); restricted free agents 1.00 /
  0.98 / 1.13 / 1.00 (before 0.70 / 0.66 / 1.14 / 0.63; 2-7 deals a band). No change beyond run-to-run drift.
- **League payrolls** (29 computer teams, median share of the cap, before -> this run): start of 2027-28 125.2% ->
  125.9%; end of 2027-28 120.9% -> 121.7%; start of 2028-29 121.0% -> 125.0%; end of 2028-29 118.4% -> 120.4%; start
  of 2029-30 122.7% -> 124.5%. Means move both ways (124.5 -> 124.8, 122.2 -> 122.1, 122.3 -> 121.4, 119.0 -> 118.3,
  120.8 -> 122.1). Teams over the tax 21/12/14/7/16 -> 22/15/16/10/15. Earlier pairs of runs differed by as much.
- **Stars at the max**: top 20 at the most allowed 6 of 6, 7 of 8, 5 of 5 (before 6 of 6, 6 of 9, 5 of 6); ranks 21-60
  3 / 5 / 5 (before 3 / 5 / 4).
- Extension prices as signed are not set by this model in practice: teams sign veterans ranked 61-450 at 1.16x the
  real price (real 1.60x) in both runs, through the extension pass's own team test.

### Tests
- New `tests/test_market_value.py` (13 tests): the price follows rank, minutes and age; the top 60 and a small league
  keep the old fit; the June price is not pulled under real; option decisions read the room's ask (for "starters"
  outside the top 60 too) and ignore the stale research figure; the top 60 keep their prices; an injured player is
  valued at his healthy role; a bench fourth-year option is declined under 1,000 minutes and kept over it or with a
  better price; the extension price is the real price times 1.68.
- `tests/test_offseason_decisions.py`: the player-option test covers a low-minute veteran opting out of a near-minimum
  option.
- After merging the main line (632e4d4c), 28 contract-related test modules pass locally on the final code (351 tests, 0 failures). The full suite
  has not been run; the coordinator runs it on GitHub before merging.

### Follow-ups (not done here)
- **The starter model's value for players ranked 200-450.** Anyone projected for 18 or more minutes counts as a
  "starter" to the contract model, which values players ranked 121-450 at 1.75-2.44 times real (ranks 201-450 about
  twice). Option decisions and the free-agency room no longer read it for anyone outside the top 60; it still sets the
  extension price computer teams quote such a player (that figure times 0.95). In practice extensions sign below it
  (1.16x real for veterans ranked 61-450), so the effect is small, but the figure is wrong.
- Qualifying offers still follow minutes alone: 28-32% sent against 47% real.
- Computer teams keep few cheap team options on low-minute players; real teams keep about 40% of those.

## Resume state
- Done; board row at review. Branch `claude/bold-rosalind-d5f35c` with the main line (632e4d4c) merged in.
- Measurement scripts and outputs in `output/market-value/` (git-ignored): `scripts/decisions_replay.py` (summer option
  decisions on a playoffs save moved to June 17), `scripts/rookie_deadline_check.py` (a run's recorded fourth-year
  rookie options re-decided at the October deadline save; `DUMP=` writes the inputs), `scripts/opt_out_sweep.py`
  (player opt-out bar, offline), `scripts/option_rows.py` + `sweep.py` (first-version sweeps), `scripts/price_dump.py` +
  `price_compare.py` (prices), `scripts/rookie_year_split.py`, `scripts/measure_all.sh` (the term-guess run measures).
- Cloud run: `output/market-value/code-after/output/market-value/after` (snapshots, final save; the code copy beside it
  is the term-guess run's code plus the first version of this change). Measures `output/market-value/*_after.txt`.
- Runs replayed: A = `../musing-morse-f5a86f/output/term-guess/after` (code becbfcf1), B = the main checkout's
  `output/evening-base/before` (code a0623c1e).
