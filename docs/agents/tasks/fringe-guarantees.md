# FRINGE-GUARANTEES: fringe and second-round deals are fully guaranteed, so camp cuts cost money

Progress: 7/7 - done: report written, change committed on its own branch for review

Owner: Claude (side session, worktree `elastic-knuth-bdb193`, branch `claude/fringe-guarantees` from
`codex/immersive-franchise-journey` at `ec8407c6`, which has the over-signing cuts fix). Not pushed, not merged; the
coordinator reviews and merges with the user's go-ahead.

## TL;DR
- **Three kinds of deal now carry real terms:** second-round rookie deals guarantee only their first season, two-way
  players promoted by AI teams get the next season unguaranteed until January 10, and 14 real minimum deals read
  their unguaranteed later seasons from the October 2026 contract table.
- **Effect:** priced under the new terms, the same camp cuts cost about a third less ($46.7M to $29.0M in 2027,
  $48.0M to $31.0M in 2028) and 4 fewer cuts a camp carry money. In a fresh run the 2028 camp still cut 15 paid deals,
  because AI teams still sign more guaranteed players than they have room for (the decisions, not the contract terms).

## What the game did
Whether a cut costs money depends on each contract season's `guaranteed_salary`, `guarantee_status` and
`guarantee_date`, which the waiver cost (`contract_protection.waiver_projection`) reads. A season with none of them
is charged in full. Every AI deal ended up charged in full:

- **Second-round rookie deals** (`draft.rookie_contract_projection`) were marked `guaranteed: False` for both seasons,
  but the waiver cost never reads that field, so both seasons were charged in full. The camp roster screen showed
  "Guaranteed (assumed)". (First-round deals had the same unread flag; their first two seasons are guaranteed anyway.)
- **Two-way players promoted to a standard deal** (`two_way.convert`) got two fully guaranteed seasons when under 26.
- **AI free-agent bids** (`play.build_free_agency_offer_record`) are always `guaranteed: True`, and **June
  re-signings** (`save.ai_re_signing_contract_terms`) always write the whole salary as guaranteed.
- **Real contracts** carried over from the starting data take their guarantees from Basketball Reference's October 2026
  table, but only when the "remaining guaranteed" figure equals the whole contract. A contract whose later seasons
  aren't guaranteed (most second-round deals) stayed "unknown" and was charged in full.

In the before run, the camp cuts that cost money were: real contracts (7 and 2 at the 2027 and 2028 camps),
second-round rookies (2 and 6), promoted two-ways (3 and 2), June re-signings (2 and 0), free-agent deals (1 and 2),
and injured players on camp deals (0 and 2).

## What real teams do
From `data/research/roster_edge_2023_2026.json` and `data/research/contract_guarantees_2026_10_27.json`:

- **Camp cuts:** 695 in 2023-2026, 5 on fully guaranteed deals (0, 0, 3 and 2 a camp), each owed 1.3-2.9% of the cap.
- **Second-round picks:** all 48 drafted that summer and signed to standard deals were still with their team on opening
  night (the other 49 were on two-ways). In the 2025 and 2026 classes on standard deals, all 24 first seasons are
  guaranteed, and 19 of the 21 multi-year deals end in seasons that are the team's choice: unguaranteed seasons or a
  team option. Will Richard (56th pick, 2025): $2,150,917 still guaranteed, exactly his 2026-27 pay, so 2027-28 is
  unguaranteed. Of 16 second-year second-rounders cut at camp, one held a fully guaranteed deal (Micah Peavy).
- **Promoted two-ways:** of 71 promoted in season who reached their next camp, 17 were cut there, none on a fully
  guaranteed deal (10 camp or unguaranteed deals, 7 of unknown type). Promotion deals keep the next season the team's
  choice: rest-of-season deals, a team option (4 of the 16 promoted in 2025-26 and still under contract in October
  2026), or unguaranteed later seasons (Jordan Miller, Kobe Sanders).
- **Veterans:** about half of summer signings of veterans were camp or unguaranteed deals (366 of 755), and every
  one-season minimum-level deal on a roster in late October 2026 with a known guarantee was guaranteed (42 of 42). So fringe veterans who make the
  team are guaranteed, and the ones who might not are on camp deals.

## The change
1. **Second-round rookie deals** (`draft.py`): first season guaranteed, second season unguaranteed until January 10 of
   that season, so the team decides at the second camp. First-round deals now state their two guaranteed seasons
   (no change in cost). This applies to every team, the user's included: it adds a free choice at camp, and the
   unguaranteed salary doesn't count as outgoing salary in trades until January 10 (the game's existing trade rule).
2. **Two-way promotions by AI teams** (`two_way.py`): the rest of this season guaranteed, any later season unguaranteed
   until January 10. The user's own promotions keep fully guaranteed terms (no new screen choice was added).
3. **Real minimum deals** (`contract_protection.exact_guarantee_split`, applied when a new save reads the October 2026
   table): when the remaining guaranteed total equals, to the dollar, the pay of the first one to three fixed seasons,
   those seasons are guaranteed and the later fixed seasons are unguaranteed until January 10. Only minimum-scale
   contracts (every later season at or below the top of that season's minimum scale): 14 players, such as Will
   Richard, Sion James, Ryan Kalkbrenner, Bruce Thornton, Henri Veesaar's third season and Kobe Sanders's third.
   Seven bigger contracts have the same shape (John Collins, Isaiah Hartenstein's third season, Dennis Schröder,
   Moritz Wagner, Keon Ellis, Quinten Post, Jordan Miller); they usually guarantee on a summer date the table doesn't
   give, so they stay charged in full. A total that matches no such split stays unknown, as the research script
   requires (one, Michael Porter Jr.'s $12M of $40.8M, would otherwise read as a partial guarantee).

Not changed: AI free-agent bids and June re-signings (see "Not fixed"). No player ratings changed. No random-number
streams changed; AI roster decisions differ from the 2027 offseason on, because some cuts now cost less.

The camp roster screen shows the new terms ("Not guaranteed until 2028-01-10"), the same ones the waiver cost uses.

## Results
Three seasons before (`ec8407c6`) and after (`7244b06b`), seed 20261126, default engine, 29 AI teams (Brooklyn
hands-off), on the Azure pool. "Paid" means owed at least $0.5M when cut (each waiver record's money still owed).

| | Before | After |
|---|---|---|
| Paid cuts at the 2027 camp | 15, $46.7M (largest $4.99M) | 12, $30.7M (largest $4.30M) |
| Paid cuts at the 2028 camp | 14, $48.0M (largest $4.90M) | 15, $49.0M (largest $5.19M) |
| The before run's own camp cuts, priced under the new terms (2027 / 2028) | 15, $46.7M / 14, $48.0M | 11, $29.0M / 10, $31.0M |
| Promoted two-ways cut (paid) | 3, $8.7M / 2, $6.0M | 0 / 0 (3 cut at no cost) |
| Second-round rookies cut in their second season (paid) | 0 / 2, $3.4M | 0 / 0 (3 cut at no cost) |
| Second-round rookies cut at their first camp | 2, $7.3M / 4, $14.5M (about $3.6M each) | 3, $5.2M / 5, $8.3M (about $1.7M each) |
| June re-signings cut (paid) | 2, $7.1M / 0 | 2, $7.1M / 2, $8.8M |
| Free-agent deals cut (paid) | 1, $3.0M / 2, $9.3M | 1, $3.0M / 3, $11.9M |
| Real contracts cut (paid) | 7, $20.6M / 2, $6.7M | 6, $15.3M / 3, $12.0M |
| All AI camp cuts, including free ones (2027 / 2028) | 173 / 199 | 174 / 201 |
| In-season cuts with money owed (2027-28 / 2028-29) | 9, $24.3M / 13, $27.6M | 10, $27.3M / 11, $27.7M |
| Dead money in April, per team (2028 / 2029) | 2.6% / 4.1% of the cap | 2.9% / 3.8% |
| Median AI payroll in April (2028 / 2029) | 121.3% / 121.2% | 122.4% / 122.5% |
| Teams over the tax in April | 13 / 12 | 16 / 16 |
| AI trades / buyouts (2027-28, 2028-29) | 38, 50 / 2, 10 | 36, 46 / 7, 7 |
| Free-agent signings / two-way promotions | 49, 37 / 15, 23 | 49, 40 / 18, 21 |

What the numbers say:
- **The kinds of deal changed now cost what real ones do.** No promoted two-way and no second-year second-rounder was
  a paid cut; six were cut at no cost, as real teams do with unguaranteed deals. A first-season second-round pick
  costs half as much to cut.
- **The same cuts cost about a third less.** Pricing the before run's own cuts under the new terms removes the
  run-to-run noise: 4 fewer paid cuts a camp and $17-18M less owed.
- **The total in a fresh run fell at the 2027 camp and not at the 2028 camp.** The 2028 camp cut more June
  re-signings, free-agent deals and first-season rookies than the before run did. Different players end up on the
  bubble once AI decisions diverge. Those deals are guaranteed in the real league too. The cost there comes from
  teams signing past 15 and sorting it out at camp, which the contract terms can't fix.
- **Nothing else moved** beyond run-to-run variation: payrolls, trades, buyouts, signings, in-season cuts and dead
  money.
- **Speed:** unchanged by design (the new code runs once per draft pick, promotion or new save). The after run took
  58.3 s per regular-season month against 53.9 s, and offseasons 397/471/493 s against 377/409/520 s, on a 2-core
  worker against a 4-core one.

Checks:
- Quick test suite: 3,645 tests, 0 failures, 81 skipped (190 slow tests left out). **The full suite has not been
  run.** New tests: the exact split (Will Richard's shape, plus a shortfall, a big contract and a missing total that
  stay unknown, and a cut that costs nothing at the next camp), rookie terms for both rounds with their camp costs,
  and AI against user promotions (`test_contract_protection.py`, `test_roster_edge.py`).
- Neither scorecard (the betting-odds test and the real-stat targets) runs front offices, so neither was rerun.

## Not fixed (follow-ups)
- **AI teams still sign past 15 guaranteed deals and cut at camp** (12-15 paid cuts a camp, real 0-3). The rest are
  deals real teams guarantee too, so the fix belongs in the decisions:
  - *First-season second-round picks* (3-5 a camp, about $1.7M each). Real teams kept all 48 signed to standard
    deals. The game signs every pick to a standard deal at the draft and moves only picks 41 and later to two-ways
    when a place is free. A team with no room could keep a pick's rights unsigned (draft-and-stash) or hold a
    two-way place for him, as real teams do.
  - *June re-signings and free-agent deals of fringe players* (2-5 a camp). Real teams put many such players on camp
    deals: 24 of 78 own-team re-signings of limited-minutes players in 2023-2026, and 159 of 212 who joined a new
    team. The data can't say which standard re-signings were guaranteed, so this pass doesn't guess. Stopping AI teams
    at 15 guaranteed deals in summer would address this and the first point together.
  - *First-round picks in their third season* (Liam McNeeley, Alex Karaban, Sergio de Larrea, Bennett Stirtz) are
    cut at camp for their full pay. Real teams kept 238 of 240 first-round picks in their first two seasons; the
    third season wasn't measured here.
- **Injured players on camp deals** cost their full season when cut (Elijah Harkless, $3.99M, cut by two teams in one
  summer; Bryce McGowens in the over-signing runs). Not being able to cut an injured player for free is real, but a
  second team signing the same injured player and cutting him again looks wrong.
- **AI free-agent bids** are always fully guaranteed. Most bids that force a planned cut are rotation players at real
  prices ($6-28M), which real teams guarantee, so unguaranteed bids would change little. Only 3-5 minimum-level bids a
  summer forced a cut.

## Resume state
- Runs (git-ignored, about 770 MB each): before `output/fringe-guarantees/base` (code `ec8407c6`), after
  `output/fringe-guarantees/after` (commit `7244b06b`), both in this worktree. Their measurements are next to them
  (`camp_kinds_*.json`, `side_*.json`).
- Measuring scripts in the shared notes folder: `fringe-camp-kinds.py RUN_DIR` (camp cuts by contract kind, money
  owed from each waiver record; reads `scripts/s2_multiseason.py` phase saves: camp N from season N+1's April save,
  contracts from the October 1 save) and `fringe-side-metrics.py CODE_ROOT RUN_DIR` (payrolls, dead money, moves,
  in-season cuts, timing).
