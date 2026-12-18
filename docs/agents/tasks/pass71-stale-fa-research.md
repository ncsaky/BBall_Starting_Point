# Pass 7.1: expire stale free-agent research

Progress: 7/7 - done (branch `codex/pass7-1-stale-fa-research-wt`; Codex reviewed it and checked Wallace on a disposable June 2035 save)

## What was wrong
The 353 rows in `canonical["free_agent_candidates"]` are the 2026 class's market research (price, years, tier, likely
suitors). Every later summer still read them through `play.canonical_free_agent_market_by_id`:
- opening asks (`opening_market` -> `with_star_market_ask` "keep researched asks"), June and July;
- AI bids' contract length (`max_years` = research `projected_years`, in the daily bids and in last call);
- restricted free agents' market ask (`save.annotate_star_asks`: max of star price and research price);
- QO / option pricing (`offseason_decisions.market_values`), summer plans, camp, user offer terms;
- the signing page's "likely suitor" fit bonus, and a fallback that listed all 353 research players when the pool was empty.

## The fix
`contract_ai.free_agent_research_applies(start_season)`: true only for the first season (2026-27).
`play.market_research_by_id(canonical, save)` is the one reader the game uses (empty in every later season). Every
consumer above goes through it (`annotate_star_asks` and the room payload test the season directly). The raw reader
`canonical_free_agent_market_by_id` stays for scripts. Stored asks, live offers and signed contracts are untouched
(asks are seeded once per summer; only unseeded players read the chain).

## Evidence (scripts/research/pass71_*.py; saves are copies under output/pass71)
Wallace June 2035 ask $25.4M -> $64.5M (contract model $64.5M,
comparables chart median ~$63.3M); Haliburton unchanged $70.4M; 2026 asks identical (0 of 609 differ at three 2026 dates).

## Exposure (rows still alive, then asks / contract lengths that change)
| Summer | Rows alive | Asks | Lengths |
|---|---|---|---|
| 2027 | 353 | 5 | 18 |
| 2029 | 276 | 4 | 5 |
| 2035 | 149 | 1 (Wallace) | 0 |
| 2037 | 96 | 1 (Brandon Miller $28.8M -> $79.5M) | 0 |

Every changed ask went up (the stale row only underpriced). A replay of the 2027 summer, before and after: 143 signings
both times, first-year money $465M -> $464M, teams over the tax 24 -> 22; only 1 of 333 opening asks changed (Lillard
$23.2M -> $41.9M, signed for $16M in both). The exposure counts read all living rows as if priced that summer, so they
are an upper bound for contracts that actually expire then.

## Goga Bitadze, unsigned in the corrected 2027 replay (saved results only, no new simulation)
- Not his price: his opening ask was $10.2M in both runs.
- Before: two teams bid on the last market day and he took Atlanta's $8M x2 from its mid-level.
- After: nobody made him an offer. Atlanta had used part of its mid-level on Max Christie by then and the market had
  diverged elsewhere. His ask fell to $6.1M (under the $8M bar for the last call, and he projects 2 minutes a game), and
  he signed a camp deal with Cleveland.
- Not the longer length he now asks for: on the saved market-open league, the same two teams can pay $6.1M at 2, 3 or
  4 years, and none can pay $10.2M at any length.
- The saved results do not show why each team passed on the last day, so that part is inference.
