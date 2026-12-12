# MARKET-VALUE: what rotation and depth players are worth on the open market

Progress: 6/7 - focused tests and one three-season cloud run (my change on the term-guess run's code)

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
7. Report, board row at review, commit.

## Report

**TL;DR**
- Computer teams now value bench and rotation players (ranked 61st-450th) the way the real market does: by rank,
  last season's minutes and age. Before, almost everyone ranked 200-450 was worth $8-10M whatever he played.
- Option decisions now land on real rates: players opt out 51% (real 50%, was 41%), teams decline 25% of fourth-year
  rookie options (real 24%, was 8%), teams keep 46% of team options (real 48%, was 49%).
- Extensions for these players are priced like real extensions (1.68 times the real free-agent price, as real ones
  are). Star and starter prices, the user's own decisions and all ratings are untouched.

### What changed
1. **Market value of rotation and depth players** (`contract_ai.py`). The old 84-deal salary fit barely read minutes
   and priced ranks 121-450 at 1.6-2.6 times real deals. These players' market value is now the real-price fit (the
   same one June re-signings use: rank, last season's minutes, age) times the opening-ask margin (1.10), inside the
   league's minimum and maximum. The old salary fit stays only for the top 60 (rotation players there are rare) and for
   a league too small to rank. Stars and starters keep their own models.
   - This value feeds option decisions, the extension price, and the cap on the June price and opening ask. The cap
     no longer pulls June prices under real: Mouhamed Gueye's case from the term-guess report (131st, 25.9 minutes)
     goes back from $9.7M to the real-like $12.4M.
   - Option decisions read this value instead of the stored 2026 research figure for these players, so it follows
     the player's current rank and minutes in later summers.
2. **Player options** (`offseason_decisions.py`). A player opts out when his market value is at least 80% of the
   option. The extra "and played 1,000 minutes" bar is gone: real players with few minutes opt out too (14 of 38 under
   1,000 minutes), mostly from near-minimum options. The injury rule is unchanged.
3. **Team options and fourth-year rookie options**: thresholds unchanged. With honest market values they already land
   on real rates (below).
4. **Extensions for rotation and depth players**: the average salary is the real-price fit times 1.68. Real
   extensions for players ranked 61-450 (51 deals, 2023-2026) average 1.68 times the real free-agent price for the same
   player; first seasons 1.58 (veterans 1.60, rookie-scale 1.46). Before, the game's price for them was 1.58-1.71 times
   real by accident of the old fit; now it is 1.68 for all bands. Few extensions are priced this way (2-3 of about 100
   in three seasons: the players teams extend are mostly starters).

### Static replays (the same league moments, old code against new)
Option decisions replayed with both versions of the code on 14 saved moments from two earlier three-season runs (three
summers and four autumns each; computer teams only):

| | Before | After | Real (2023-2026) |
|---|---|---|---|
| Player options declined | 79 of 195 (41%) | 99 of 195 (51%) | 45 of 90 (50%) |
| Team options kept | 49 of 99 (49%) | 46 of 99 (46%) | 63 of 131 (48%) |
| Fourth-year rookie options declined | 16 of 195 (8%) | 48 of 195 (25%) | 28 of 116 (24%) |
| Qualifying offers sent | 24-28% | unchanged (minutes rule only) | 47% |

Examples from the first summer and autumns of one run: Alijah Martin opts out of a $2.6M option (market $5.3M), Max
Christie keeps his $8.9M option (market $7.1M before, $6.5M now). Teams decline the fourth-year options of Terrence
Shannon Jr., Yves Missi, Ryan Dunn, Ja'Kobe Walter, Liam McNeeley and Thomas Sorber (market values $2.5-4.0M against
$5.0-7.8M options; the old fit had them at $6.6-11.7M).

Prices at the 2028 free-agency moment (434 rotation and depth players ranked 61-450), against what real players of the
same rank, minutes and age sign for:

| Ranks | 61-120 | 121-200 | 201-300 | 301-450 |
|---|---|---|---|---|
| Market value, before | 1.58x | 1.74x | 1.77x | 2.64x |
| Market value, after | 1.10x | 1.10x | 1.10x | 1.11x |
| Extension price (average salary), before | 1.58x | 1.69x | 1.62x | 1.71x |
| Extension price, after (real: 1.68x) | 1.68x | 1.68x | 1.68x | 1.68x |

- The middle 80% of market values for ranks 201-450: $8.2-9.6M before, $3.3-7.5M now (minutes count again).
- June prices sit on real in both versions; 10 that the old cap pulled down move back up (Onyeka Okongwu $11.5M to
  $19.5M, Rudy Gobert $11.7M to $17.9M, Isaiah Jackson $11.4M to $13.0M).
- None of the 346 stars' and starters' market values moved.

RUN-SECTION

### Tests
- New `tests/test_market_value.py` (11 tests): the price follows rank, minutes and age; the top 60 and a small league
  keep the old fit; starters keep theirs; the June price is not pulled under real; option decisions ignore the stale
  research figure for these players; a bench fourth-year rookie option is declined and a better one kept; the
  extension price is the fit times 1.68.
- `tests/test_offseason_decisions.py`: the player-option test now covers a low-minute veteran who opts out of a
  near-minimum option.
- 26 contract-related test modules pass locally (322 tests, 0 failures). The full suite has not been run; the coordinator
  runs it on GitHub before merging.

### Follow-ups (not done here)
- Qualifying offers still follow minutes alone: 24-28% sent against 47% real.
- Computer teams never keep a cheap team option on a low-minute player; real teams keep about 40% of those.
- The tier (rotation vs starter) reads projected minutes while the price reads last season's minutes; a player whose
  role changed can be priced by the other model.

## Resume state
- Measurement scripts and outputs in `output/market-value/` (git-ignored): `scripts/option_rows.py` + `sweep.py`
  (offline rule sweeps), `scripts/decisions_replay.py` (option decisions with this branch's code, or the starting commit
  with `SRC=` an export of c66ca308 in the scratchpad), `scripts/price_dump.py` + `price_compare.py` (prices).
- Snapshots: run A = `../musing-morse-f5a86f/output/term-guess/after/snapshots` (code becbfcf1), run B = the main
  checkout's `output/evening-base/before/snapshots` (code a0623c1e).
