# Pass 7.1: expire stale free-agent research

Progress: 7/7 - done, in review (branch `codex/pass7-1-stale-fa-research-wt`, committed locally, not merged or pushed)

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
See the report in the commit message / chat. Short form: Wallace June 2035 ask $25.4M -> $64.5M (contract model $64.5M,
comparables chart median ~$63.3M); Haliburton unchanged $70.4M; 2026 asks identical (0 of 609 differ at three 2026 dates).
