# CONTRACT-TERM-GUESS: the contract model's own guess at a deal's length

Progress: 7/7 - done; at review (commits on `claude/musing-morse-f5a86f`, not pushed or merged)

Owner: Claude (side session, worktree `musing-morse-f5a86f`, branch `claude/musing-morse-f5a86f`). Commits on this
branch only; not pushed, not merged. The coordinator merges.

## TL;DR
- **The change.** When the contract model prices a rotation or depth player without knowing his deal's length, it
  now assumes the length the typical free agent of his age wants at that price (the fit on 387 real deals that
  FA-CONTRACT-YEARS added). The old rule was fixed dollars: $18M or more meant 4 years, $8M or more 3, else 2.
- **The effect is small.** In the first summer one option decision changed (Jarred Vanderbilt kept his $13.3M
  option) and one June re-signing price (Mouhamed Gueye $12.1M to $9.7M). Over three seasons, option and
  qualifying-offer rates, prices against real deals, stars at the max and payrolls all stay within run-to-run drift.
  Nothing fitted on the old figures needed refitting.
- **A bigger problem found (not changed):** this model prices rotation players at about twice what real players of
  the same rank, minutes and age sign for, and it ignores minutes: everyone ranked 200-450 is worth $8-10M to it.
  That keeps fourth-year rookie options from ever being declined: 3% of them, against 24% in the real league. It is
  a follow-up.

## 1. What changed
`contract_ai.model_term_guess(age, two_year_millions, season, service=...)` is now the years the typical free agent
wants at that two-year price: `market_offer_preferred_years` at the middle lean, not restricted. It reads the price
as a share of that season's cap; the age limits stay (at most 2 years from 35, 1 from 38). A 27-year-old wants
2 years up to about 6.3% of the cap, 3 above that, and 4 from about 28%. The old rule guessed 3 years from $8M, so
most rotation players (two-year prices of $8-12M, 4-6% of the cap) are now priced at two years, about a fifth lower.
Nothing else changed: no other price rule, no decision rule, no ratings, no random stream.

## 2. Where this price is used
This model sets the market value of rotation and depth players (the star and starter tiers have their own model):
- **Extension prices.** His market value next summer, less 5% for signing early.
- **Option decisions.** A player with 1,000+ minutes opts out when his market value is at least 0.8 of his option.
  A computer team keeps a team option for a player with 1,000+ minutes worth at least the option. It declines a
  fourth-year rookie option for a player under 850 minutes worth less than the option.
- **A cap on two prices.** The June re-signing price and the free-agency room's opening ask (both the real-price fit
  for his rank, minutes and age) never go above this market value.
- Qualifying offers are decided on minutes alone, so they don't use it.

## 3. Choosing the guess (measured on snapshots before the run)
Three guesses were compared on the snapshots of FA-CONTRACT-YEARS's three-season run: the old rule, the typical
player's years (chosen), and the price at the average years over all players. The option and rookie-option replays
reproduce that run's own decisions exactly with the old rule (145 of 145 option decisions).

| Check | Old rule | Typical player (chosen) | Average years |
|---|---|---|---|
| Price against real, ranks 61-450 rotation players, 2028 market (median) | 2.50x | 2.07x | 2.28x |
| Option decisions changed, three summers (of 145) | - | 2 | 1 |
| Fourth-year rookie options declined, two autumns | 7 | 7 | 3 |
| June prices or opening asks moved, of about 700 a summer | - | 4-9 (down 3-20%) | 3-12 (both ways) |
| Miss on the salary fit's own 84 held-out real deals | $6.94M | $6.66M | $6.82M |
| ... the 18 rotation and depth deals among them | $3.05M | $3.01M | $3.02M |

- The average-years guess raises young players' prices (they want longer deals), which would make rookie options even
  harder to decline. The real league declines 24%; the game already declines 3%.
- On the salary fit's own held-out deals all three are about equally good (18 rotation deals are too few to tell them
  apart). The typical player's guess moves the game's own rotation players closest to real prices.

## 4. Three seasons before and after
Same setup for both: `season_almanac_run.py --seasons 3 --engine default`, seed 20261126, Brooklyn hands-off, a 4-core
cloud machine. Before: the coordinator's shared baseline from a0623c1e. After: `becbfcf1` (that plus this change).
Neither run crashed. Both show the same end-of-season audit notes (award lists), so those come from the code both
runs share, not from this change.

**The runs are identical deal for deal through the whole first season,** including every extension signed in it.
They first differ on June 17, 2027. After that the leagues drift apart, so later differences are mostly a different
league, not this change.

**The first summer, deal by deal:**
- **Options.** 13 of the summer's recorded market values moved: most fell about a fifth (De'Anthony Melton $12.1M to
  $9.7M) and a few young players' rose (Hugo González $7.8M to $9.7M). One decision changed: Jarred Vanderbilt
  ($13.3M player option, market $10.7M to $8.6M) keeps his option instead of opting out.
- **June re-signings.** Mouhamed Gueye (ranked 131st, 25.9 minutes a game) re-signed for $9.7M instead of $12.1M.
  Real players like him sign for about $12.4M. His real price is now capped by the lower market value: the one price
  that moved away from real.
- From the market's first day the two summers part ways: 164 of about 315 summer deals are identical.

**Option and qualifying-offer decisions** (computer teams; real league 2023-2026):

| | Before | After | Real |
|---|---|---|---|
| Player options declined | 39 of 98 (40%) | 39 of 95 (41%) | 45 of 90 (50%) |
| Team options kept | 23 of 48 (48%) | 27 of 51 (53%) | 63 of 131 (48%) |
| Fourth-year rookie options declined | 4 of 143 (3%) | 4 of 141 (3%) | 28 of 116 (24%) |
| Qualifying offers sent | 16 of 67 (24%) | 18 of 64 (28%) | 47 of 100 (47%) |

No threshold needed re-anchoring: the opt-out and team-option rates hold. The rookie-option and qualifying-offer
gaps were there before and don't move.

**Extensions:**

| | Before | After | Real |
|---|---|---|---|
| Extensions in three seasons | 105 | 102 | |
| Veteran extensions, ranks 61-450: count, median price against the free-agent price fit | 37, 1.12x | 36, 1.17x | 1.60x |
| Rookie-scale extensions, ranks 61-450 | 20, 1.61x | 19, 1.46x | 1.46x |
| Extension dollars, ranks 61-450, summers 2027 / 2028 / 2029 | $479M / $439M / $542M | $498M / $364M / $548M | |

- Almost no extension is priced by this model: the players teams extend are mostly starters, priced by the star
  and starter model. Isaiah Collier's $5.8M rookie-scale extension is the clear case, the same in both runs.
- Three later veteran extensions (Caruso, Toppin, Gafford) read as rotation players at the summer snapshot, but they
  signed for $20-27M first seasons, well above this model's $11-14M for them. A different price rule set them at
  signing (Toppin: $10.8M by this model on November 1, 2027, when he was projected for 7 minutes; signed December 1
  at $20.1M).

**Free-agent prices against real** (all three summers; median ratio of the first-season salary to real players of
the same rank, last season's minutes and age; ranks 61-120 / 121-200 / 201-300 / 301-450):

| Kind of deal | Before | After |
|---|---|---|
| June re-signings | 1.00 / 1.00 / 1.01 / 1.02 | 1.00 / 1.00 / 1.01 / 1.02 |
| July re-signings | 0.84 / 1.00 / 0.91 / 0.99 | 0.82 / 0.99 / 0.90 / 0.97 |
| Restricted (own team) | 0.70 / 1.21 / 1.28 / 0.89 | 0.70 / 0.66 / 1.14 / 0.63 |
| Open market | 0.93 / 0.87 / 0.87 / 0.84 | 0.99 / 0.83 / 0.85 / 0.80 |

- Restricted free agents (2-6 deals a band): in both runs every restricted figure equals the real-price fit, so the cap
  never bound. The lower readings are deals signed below that figure after slow talks (Thomas Sorber $11.0M against
  $16.6M, Joan Beringer $10.0M against $13.6M), in a league that had already drifted apart.

**League payrolls** (29 computer teams, share of the cap):

| Moment | Run | Median | Mean | Over the tax | 1st apron | 2nd apron | Dead money |
|---|---|---|---|---|---|---|---|
| Start of 2027-28 | before | 125.2% | 124.5% | 20 | 8 | 1 | 0.5% |
| | after | 125.2% | 124.5% | 21 | 7 | 2 | 0.5% |
| End of 2027-28 regular season | before | 121.3% | 122.4% | 11 | 5 | 1 | 4.3% |
| | after | 120.9% | 122.2% | 12 | 4 | 1 | 3.3% |
| Start of 2028-29 | before | 124.8% | 121.5% | 16 | 6 | 4 | 0.4% |
| | after | 121.0% | 122.3% | 14 | 6 | 4 | 0.5% |
| End of 2028-29 regular season | before | 120.5% | 119.0% | 10 | 4 | 2 | 5.0% |
| | after | 118.4% | 119.0% | 7 | 5 | 3 | 3.6% |
| Start of 2029-30 | before | 125.8% | 122.0% | 18 | 9 | 5 | 0.4% |
| | after | 122.7% | 120.8% | 16 | 5 | 2 | 0.7% |

- The first summer's start, the one reading before the leagues drift apart, is identical in median and mean.
- Later medians are 0.4-3.8 points lower and means move both ways (-1.2 to +0.8). Earlier pairs of runs differed by
  as much (FA-CONTRACT-YEARS: medians +1.8 and +4.1, means both ways), so no clear direction.

**Stars at the max** (deals at the most the rules allow):
- Top 20: 6 of 6, 6 of 9 and 5 of 6 after; 6 of 6, 6 of 8 and 4 of 5 before.
- Ranks 21-60: 3 / 5 / 4 after; 3 / 4 / 4 before.

**Rotation players left unsigned** (ranked 61-450, 15+ minutes a game, no team on October 1): 7 / 4 / 1 (12) after,
6 / 5 / 3 (14) before.

## 5. Checks
- **New tests:** `tests/test_contract_term_guess.py` (9 tests) covers:
  - the guess is the typical free agent's wanted years;
  - rotation prices are two-year deals;
  - longer with price, shorter with age;
  - the age limits;
  - a price at the minimum is one year;
  - the cap share, not dollars;
  - the salary fit prices an unknown term at the guess;
  - a former three-year guess now prices two;
  - no player-specific input.
- **Updated test:** `tests/test_fa_contract_years.py` loses the test that pinned the old guess.
- **Focused tests:** 17 modules pass (contract talks, player, team and rookie options, qualifying offers, offer sheets,
  extensions and summer extension passes, free-agent bids, opening asks, June, July and restricted prices, star
  prices and contracts, trade volume).
- **Not run:** the quick suite. A first attempt died in the laptop's 21:12 restart (memory pressure), and the
  coordinator then asked for focused tests only; it runs the full suite on GitHub before merging.
- **Scorecards:** the real-stat targets and the betting-odds test don't run front offices, so they were not rerun.
- **Untouched:** ratings, LeBron James' trade value, `play.py` free agency and `contract_protection` (session
  ai-over-signing).
- **Cloud:** one run, about an hour on one 4-core machine (westus, now switched off). The restart killed the local
  watcher; the run finished on the machine, and its snapshots and final save were copied back by hand. The month
  stands at CA$72.22 of the CA$75 cap, shared with other sessions.

## 6. Follow-ups (not changed)
- **Rotation players' market value is about twice real.** The fitted contract model gives ranks 121-450 1.6-2.2 times
  the real price for their rank, minutes and age with the new guess (2.0-2.7 with the old one), and barely weighs
  on-court value or minutes. In June 2028 it valued Justin Champagnie (no minutes last season) at $9.8M and Bruce
  Branch III (22.3 minutes a game) at $8.5M; everyone ranked 200-450 sat between $8.1M and $9.5M (the middle 80%).
  It feeds:
  - option values: rotation players' option decisions come down to minutes;
  - rookie options: fourth-year declines at 3% against 24% real, because almost no young player is "worth less than
    his option";
  - the cap on June prices: where the model sits below the real price (Gueye), it pulls a correct price down.

  Pricing these players' market value from the real-price fit (the June price) would fix all three. The option rules
  would then need re-anchoring to real rates.
- **Qualifying offers:** computer teams send 24-28% against 47% real. The rule is minutes only (1,000 minutes last
  season), unaffected here.

## Objective
The follow-up named at the end of `docs/agents/tasks/fa-contract-years.md`. `contract_ai.model_term_guess`, the
length the contract model prices an unresearched rotation or depth player at (`free_agent_salary_fit_millions`),
still uses the old fixed-dollar rule (a two-year price of $18M+: 4 years, $8M+: 3, else 2). Make it consistent with
the real-deal years fit (`CONTRACT_YEARS_FIT`), check what moves downstream against real data (extension prices,
player-option opt-outs, team and rookie options, qualifying offers, open-market values), and refit or re-anchor
anything fitted on the old figures. Keep the old guess where the evidence says it is better.

## Boundaries
- Mine: `contract_ai.py` (`model_term_guess`, `free_agent_salary_fit_millions`, whatever is re-anchored there),
  `offseason_decisions.py` `RULES` thresholds if they need re-anchoring, tests, this file, the board row.
- Not mine: `play.py` free agency and `contract_protection.roster_signing_plan` (session `ai-over-signing`).
- AI pricing only; the user's decisions are never limited. Ratings untouched.
- One cloud run only (after), compared with the coordinator's shared baseline
  (`/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/output/evening-base/before`, code a0623c1e).

## Plan (all done)
1. Read the code paths.
2. Static measurement on snapshots: who moves, extension prices, option decisions, opening asks.
3. Change the guess; refit or re-anchor what needs it (nothing needed it).
4. Unit tests.
5. Focused tests (the quick suite was dropped at the coordinator's request after the laptop restart).
6. One cloud run after; measure against the baseline.
7. Report, board row at review, commit.

## Where the guess flows (step 1)
`free_agent_salary_fit_millions` (unknown term) -> `fitted_free_agent_ask_millions` (rotation and depth tiers only) ->
- `open_market_price_millions`: extension prices (`extension_price`), the $30M star test of the extension count, the
  cap on the June price and the opening ask (`re_signing_role_price_millions`), season slides;
- `play.with_star_market_ask` -> `offseason_decisions.market_values`: player options (opt out with 1,000+ minutes and a
  market of 0.8x the option), AI team options (keep with 1,000+ minutes and a market of the option), fourth-year
  rookie options (decline under 850 minutes and a market under the option), the top 60's qualifying-offer figure.
- Qualifying-offer decisions go by minutes only (unaffected).

## Static findings (step 2; snapshots of the FA-CONTRACT-YEARS after run, code 3470e178, measured with this branch)
Variants: old (dollar rule), typical (the fit's middle lean), expected (the price at the average years over every lean,
a fixed point). Scripts in `output/term-guess/scripts/` (git-ignored).
- **Prices** (2028 free-agency snapshot, 215 rotation/depth players ranked 61-450): the fitted price is a median 2.50x
  the real price for rank, last season's minutes and age (old), 2.07 (typical), 2.28 (expected). By band, old: 1.44 /
  2.00 / 2.23 / 2.73 (61-120 / 121-200 / 201-300 / 301-450). Everyone ranked 200-450 is priced $10-11M whatever his
  minutes. The term guess is a fifth of that gap at most.
- **Real extensions** run 1.46-1.60x the free-agent price fit at the same rank, minutes and age (36 veteran, 15
  rookie-scale, ranks 61-450, 2023-2026); real non-minimum free-agent deals 1.24x.
- **Extensions in the run:** 2 of 106 read as priced by the fitted model at the summer snapshot (Caruso, Collier); the
  rest are star and starter tiers. Caruso signed above anything this model gives him, so at most one.
- **Option decisions** (replayed from each playoffs snapshot moved to June 17; the old guess reproduces the run's 145
  decisions exactly): typical flips 2 (Vanderbilt keeps his $13.3M option; his team declines Luke Kornet's $9.3M team option),
  expected 1 (Vanderbilt).
- **Rookie-scale options** (replayed at each October deadline): typical changes none; expected cuts declines from 7 to 3
  over two autumns (the run already declines 4 of 143 against real 28 of 116).
- **June price and opening ask** (capped by the open-market price): typical moves 4-9 of about 700 players a summer
  (down 3-20%: Okongwu 14.4 -> 11.6, R. Williams III 16.2 -> 13.0); expected 3-12, smaller, both directions.
- **The salary fit's own held-out deals** (84 real 2025-26 deals, 18 rotation/depth): mean miss $6.94M old, $6.66M
  typical, $6.82M expected ($3.05 / $3.01 / $3.02M for rotation and depth). No real difference at 18 deals.
- **Chosen: typical.** Closest to real in the game's own population, rookie options unchanged, lowest held-out miss.

## Resume state
- Commit `becbfcf1` (code, tests, this file); the report commit follows it.
- After run: `output/term-guess/after` (snapshots, final save with every deal record, run log; 54 MB, git-ignored).
  The exported code copy was deleted (rebuild with `git archive becbfcf1`). Launch log `output/term-guess/after.log`;
  the hand-finish log `output/term-guess/finish.log` (script `output/term-guess/scripts/finish_remote.py`).
- Baseline: `/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/output/evening-base/before`.
- Measure scripts: `output/term-guess/scripts/` (measure_all.sh runs ext_measure, decisions_measure and the copied
  FA-CONTRACT-YEARS scripts in `output/term-guess/fa-scripts/`: july_measure, stars, asks_measure, drift). Outputs
  `output/term-guess/*_before.txt` and `*_after.txt`. Static replays: price_static, options_static, rookie_static,
  asks_static, salary_fit_heldout, real_ext_vs_fit, ext_replay.
