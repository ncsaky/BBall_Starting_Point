# CONTRACT-GAPS: extension quotes outside the top 60, and qualifying offers

Progress: 7/7 - done: report written, board row at review, committed

Owner: Claude (side session started by the coordinator, worktree `friendly-rubin-43b98a`, branch
`claude/friendly-rubin-43b98a`). Commit on this branch only; the coordinator merges.

## Report (2026-12-12)

**TL;DR**
- Computer teams now price an extension for anyone outside the top 60 the way real teams did in 2023-26: from what
  players of his rank, minutes and age sign for in free agency. Players ranked 200-450 no longer get starter money
  (Beckham Black: $27.3M down to $21.1M; Mouhamed Gueye $29.1M down to $15.2M). Players ranked 61-120 went from
  1.12 to 1.40 times their free-agent price in three replayed summers (real 1.43).
- Computer teams now send a qualifying offer about the size of a minimum salary after 800 minutes, not 1,000, as real
  teams do: 23% of eligible players to 35% in three replayed summers (real 47%). The rest of the gap is the game's
  fourth-year first-round picks, who rarely reach the 1,000 minutes real teams want for those offers.
- One of the eight added offers went wrong: Amari Allen took his offer, and a camp rule then moved him to a two-way
  deal, wiping $3.2M. The causes are outside this change; they're in the follow-ups. The "11-player rosters" were a
  counting mistake in my summary script.

### 1. Extension prices outside the top 60

**What was wrong.** For a player ranked 61st or lower, the extension price came from the contract model's tiers. Its
starter tier (any player projected for 18+ minutes) priced players ranked 200-450 at about twice what real players of
their rank, minutes and age signed for. The busiest players ranked 61-120 came out below what real extensions paid.

**What real teams did.** 51 real extensions in 2023-26 for players ranked 61-450, each set against what a free agent
of his rank, minutes and age signed for. Real extensions run above free agency (the team buys the years before he can
leave), and more so for the smaller deals:

| real extensions, by the free-agent price as a share of the cap | under 6% | 6-9% | 9-13% | 13-20% | 20%+ |
|---|---|---|---|---|---|
| extension / free-agent price (median) | 2.05 | 1.80 | 1.39 | 1.39 | 1.25 |
| extensions | 21 | 10 | 13 | 5 | 2 |

By rank there is no break at "starter": 61-120 1.43, 121-200 1.86, 201-300 1.72, 301-450 2.08.

**The change.** Outside the top 60 (and not a recent award winner), every player's extension price is now his
free-agent price times a ratio that slides with the deal's size: 2.16 for the smallest deals, 1.68 at 7% of the cap,
1.44 at 15%, 1.34 for the largest. It is fitted on the 51 extensions: the ratio drops about 13% each time the deal
doubles, and it matches the median real extension. With each summer predicted from the other three, it does about
as well as one flat ratio overall. It does better on the busiest players ranked 61-120 (28+ minutes): a flat ratio
prices their real extensions about 30% too high, the sliding one about 15% too high. The top 60 and award winners
keep the contract model's price.

One more piece: a player now holds out for free agency only when his team's limit falls well under what he would ask
for in free agency (before, it compared against the market price). Against the higher extension price, about 19 of
28 busy players ranked 61-120 would otherwise have waited, against 9 before. Against his free-agent ask, 10 do.

**Static check** (every player ranked 61-450 in a 2028 free-agency snapshot from the three-season run, 228 players;
extension price over his real free-agent price):

| | 61-120 | 121-200 | 201-300 | 301-450 |
|---|---|---|---|---|
| before, all players | 1.11 | 1.68 | 1.72 | 1.68 |
| before, starter-tier players | 1.07 | 1.53 | 2.11 | 2.25 |
| after, all players | 1.34 | 1.72 | 1.89 | 2.00 |
| after, starter-tier players | 1.26 | 1.60 | 1.81 | 1.86 |
| real extensions | 1.43 | 1.86 | 1.72 | 2.08 |
| players who would wait for free agency, before / after | 19 / 11 | 12 / 1 | 12 / 0 | 3 / 0 |

Examples (before, after): Beckham Black $27.3M (he waited), $21.1M; Mouhamed Gueye $29.1M, $15.2M; Jalen Smith
$27.5M, $14.1M; Will Riley $22.4M, $13.3M. Busy players near the top go up: Austin Reaves $36.1M, $53.4M (his free-agent
price is $38.4M); LaMelo Ball $40.2M, $49.9M; Naz Reid $30.5M, $39.8M. Starter-tier players ranked 201-450: $1,305M a
season in all, now $1,136M.

### 2. Qualifying offers

**What was wrong.** Computer teams sent an offer only after 1,000 minutes last season. Real teams use two bars. A
first-round pick's offer ($6-13M) goes to players near 1,000 minutes. A second-round or undrafted player's offer is
about his minimum salary, costs almost nothing, and goes out after about 800:

| real 2023-26, minutes last season | under 500 | 500-800 | 800-1,000 | 1,000+ |
|---|---|---|---|---|
| first-round offers sent | 2 of 6 (both injured) | 1 of 3 | 0 of 6 | 21 of 26 |
| minimum-level offers sent | 2 of 29 | 3 of 9 | 5 of 6 | 12 of 14 |

Two bars get 84 of 99 real decisions right, with each summer predicted from the other three; the one bar gets 79.
The game's second-round and undrafted players also land in 500-1,000 minutes more often than real ones (24 of 41,
real 15 of 58), so the one bar cut them off hardest.

**The change.** An offer of at most 1.5 times his minimum salary now goes out after 800 minutes; others still need
1,000.

**Static check** (the qualifying-offer pass on three summers of the three-season run):

| | eligible | sent, before | sent, after | real |
|---|---|---|---|---|
| all | 69 | 16 (23%) | 24 (35%) | 47% |
| first-round offers | 28 | 10 (36%) | 10 (36%) | 59% |
| minimum-level offers | 41 | 6 (15%) | 14 (34%) | 38% |

The first-round gap is playing time. 11 of the game's 28 fourth-year first-round picks played 500-750 minutes, and
only 10 reached 1,000 (real: 26 of 41). Real teams don't send those offers below 1,000 minutes either (0 of 6 at
800-1,000), so lowering that bar would copy nothing real.

### 3. One-summer replays

Each replay runs from the end of a regular season in the three-season run to opening week (October 31), once on the
current code and once with this change. Three summers (2027, 2028, 2029), computer teams only (Brooklyn hands-off).

**Qualifying offers** (the replays match the static check exactly):

| | current code | this change | real 2023-26 |
|---|---|---|---|
| all eligible players | 16 of 69 (23%) | 24 of 69 (35%) | 47 of 100 (47%) |
| first-round picks (rookie-scale offers) | 10 of 28 | 10 of 28 | 24 of 41 |
| everyone else (nearly all minimum-level) | 6 of 41 | 14 of 41 | 22 of 58 (one more not in either group) |

By summer: 5 → 8 of 17, 5 → 8 of 25, 6 → 8 of 27.

**Restricted free agents' outcomes:**

| | current code (16 sent) | this change (24 sent) | real (47 sent) |
|---|---|---|---|
| re-signed with his team | 11 | 16 | 37 (3 by matching an offer sheet) |
| took the one-year offer | 2 | 5 | 4 |
| left on an offer sheet | 1 (Hugo González) | 1 (the same) | 1, plus 5 signed elsewhere |
| left loose (see follow-ups) | 2 | 2 (the same two) | - |

The eight offers this change adds: five players re-signed for 3-4 years at $3.3-5.6M. Three took the one-year offer:
Alijah Martin and Emanuel Sharp stayed on their teams, and Amari Allen is the case below.

**Extensions** (median extension price over the real free-agent price for his rank, minutes and age, three summers
pooled; number of extensions in brackets):

| | top 60 | 61-120 | 121-200 | 201-450 |
|---|---|---|---|---|
| current code | 0.92 (44) | 1.12 (27) | 1.70 (26) | 1.93 (9) |
| this change | 0.94 (45) | 1.40 (23) | 1.65 (29) | 1.89 (10) |
| real extensions | - | 1.43 (19) | 1.86 (16) | 1.78 (16) |

In the replays, the starter-tier overpricing mostly showed up as players turning extensions down to wait for free
agency, not as overpriced deals. With the change more players ranked 121 and below sign (35 extensions to 39), and
the busy players ranked 61-120 are now paid like real ones. The top 60 path is unchanged; its one extra deal is a
knock-on difference.

**Rosters and payroll** (three summers, current code / this change): paid cuts 10 ($37.8M) / 11 ($49.1M), with dead
money 0.72% / 0.73% of the cap per team. Teams over the tax 35 / 35, median payroll about 120% of the cap in both.
One paid cut traces to the change: Portland's Pavle Backo ($1.5M on October 1, when Amari Allen's acceptance put
Portland over the camp limit). The rest are different end-of-camp choices; the largest is Charlotte cutting Dorian
Finney-Smith ($13.3M) in 2028, where the current code cut Dennis Schröder ($7.1M).

**The two warning signs the coordinator asked about** (traced in the saves kept from the 2027 pair and a rerun of the
2029 replay with the change):
- **Amari Allen** (Portland, 837 minutes, $3.2M minimum-level offer, a 2027 second-round pick). He took the one-year
  offer on September 30. At the October 18 cut to 15, Portland picked him to go, with his $3.2M counted as owed. But
  the camp rule "a second-round pick owed money goes to a two-way place instead of being cut" caught him: his draft
  record never expires, so a third-year player counts as a rookie. The rule released Portland's 2029 pick Brady
  Pettigrew from his two-way place and moved Allen onto a two-way deal. His guaranteed $3.2M disappeared with
  nothing owed, so it was never priced in.
  - Why Portland had no place for him: it kept five draft picks and signed Josh Minott and Kobe Sanders to
    guaranteed deals in early July while his offer was open. Summer roster planning doesn't hold a place for a
    team's own unsigned restricted free agents.
  - Why not fix it in the offer rule: at offer time Allen was Portland's 12th of 13 players under contract for next
    season. That is the same standing as the other seven added offers (8th to 13th), who all stayed. Real teams send
    these offers (5 of 6 at 800-1,000 minutes). A keep test at offer time can't tell him apart, and it would undo
    most of the gain.
  - Both causes are in code this change doesn't touch, so they go to the follow-ups, per the coordinator.
- **The 11-player teams** were my summary script's mistake, not the game's. It left out camp signings who won a
  place, because they keep their camp flag. In the three saves checked (both 2027 replays and the 2029 rerun), every
  computer team carried 14 or 15 standard players on October 31. The one exception is Philadelphia at 13 in 2027, in
  both versions: it sits at its hard cap, where the game lets a team play short.

### Tests
- New `tests/test_contract_gaps.py` (7 tests):
  - a starter ranked 376th gets the real extension price;
  - the top 60 and award winners keep the old price;
  - the ratio's shape and limits;
  - a player waits only when his team's limit is well under his free-agent ask;
  - a minimum-level offer goes out at 850 minutes, not at 700;
  - a first-round offer goes out at 1,000, not at 850;
  - where minimum-level stops;
  - an offer with no season keeps the 1,000 bar.
- `tests/test_market_value.py`: the extension test now expects the sliding ratio. It also clears the on-court rank
  cache before each test, because one test failed only when run after others (the cache matched a stale league).
- 28 contract test modules (quick tier, one worker): 362 tests pass, 1 skipped. Full suite not run.

### Follow-ups
- **Second-round pick to a two-way** (`camp.second_round_pick_to_two_way`): this should only apply in a pick's
  first season, as its comment says. It matches any player with a second-round draft record, at any age. At the cut
  to 15 it can turn a guaranteed deal into a two-way with nothing owed (Amari Allen's $3.2M accepted qualifying
  offer in the 2029 replay), releasing another two-way player to make room.
- **Summer roster planning ignores a team's own restricted free agents.** Portland kept five draft picks and signed
  two guaranteed free agents while Amari Allen's offer was open. When he accepted on September 30 it was over the camp
  limit (cut Pavle Backo, $1.5M) and over 15 at the cutdown.
- **Restricted bookkeeping** (both in the current code too):
  - The Clippers renounced Asa Newell after sending him an offer, and his record still says "tendered".
  - Dallas signed Chicago's tendered Najai Hines to a two-way contract in July. Chicago's restricted rights should
    have blocked that. He ended the replay on no team.
- **Cheap restricted free agents take the one-year offer often**: 3 of the 8 offers this change adds, against 4 of
  47 tendered real players. Their talks with their team (`rfa_negotiate`) may leave too wide a gap at these prices.
- The computer's "should we extend before he reaches 29" check and its news text still read the contract model's
  projected price (`save.ai_extension_team_pass_outlook`), which is still high for starter-tier players ranked 200+.
  Only the wording and that one check use it; the price itself is fixed.
- The injured-player branch of the qualifying-offer rule reads projected minutes, which are zero for a player who is
  out, so it probably never fires (real teams sent two such offers).
- The game's fourth-year first-round picks play less than real ones (see above).
- The on-court rank cache matches leagues by list identity and can hand a test a stale ranking.

## Objective
Close the two contract gaps MARKET-VALUE left (`docs/agents/tasks/market-value.md`, follow-ups):
1. **Extension quotes.** The contract model's starter price still sets the extension price computer teams quote a
   player outside the top 60 projected for 18+ minutes: about twice what real players of his rank, minutes and age
   sign for in free agency (Beckham Black, ranked 376th, $30.7M). Price them like the rest of the league outside the
   top 60 (`standing_market_price_millions` with the real-extension ratio), or show from real extensions why they
   should differ.
2. **Qualifying offers.** Computer teams send them to 28-32% of eligible players; real teams 47%. Find the rule that
   holds them back (`offseason_decisions.py`) from the real decisions in `data/research/` and fix it.

## Boundaries
- Mine: `contract_ai.py` (extension price outside the top 60), `offseason_decisions.py` (qualifying-offer rule),
  tests, this file, the board row.
- AI rules only; the user's decisions are never limited (the user's extension screen shows the same price, as before).
- Ratings untouched. One heavy job on the laptop at a time; the cloud is nearly out of budget (CA$73.33 of 75).

## Plan
1. Read the code paths and MARKET-VALUE's report. (done)
2. Real qualifying-offer decisions against the game's (static pass on three summers). (done)
3. Real extensions by rank, minutes and deal size against the free-agent price. (done)
4. Code and focused tests. (done)
5. One-summer replays from the evening-base three-season run's phase saves, current code and this change. (done)
6. Report. (done)
7. Board row at review, commit. (done)

## Resume state
- Done. Code, tests, replays and report finished; committed on `claude/friendly-rubin-43b98a` for the coordinator to
  merge. Scratch replay saves deleted; summaries in `/private/tmp/claude-501/s/999288172606/scratchpad/results/`
  (not kept).
