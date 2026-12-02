# S2-MEMORY-FORECAST: memory growth over seasons, and Stage 2's own win forecast

Progress: 4/7 - forecast switched to Stage 2 net rating (multiplier pending both seeds); "after" memory run queued

## Objective

1. Memory climbs 0.5-0.7 GB a season (TEN-SEASON-S2). Find what holds on and free what can be freed without changing
   results. Report memory per season before/after and month speed in season 1 and a later season.
2. The season win forecast (expected wins: coach reviews, GM reviews, the owner's yearly plan) was built for the first
   engine. Fit it to what Stage 2 teams actually win; show forecast vs actual before and after.

## Boundaries

- No rating changes. Owner settings belong to the owner follow-ups chat; only the forecast's input is mine.
- No heavy jobs on the laptop: season runs on the Azure pool.

## Resume state

- Found (baseline census, seed 20261126, gc on): memory at each season start 0.86 / 3.35 / 4.32 GB. Unbounded and
  growing: `stage2.cards._LEAGUE` (flats keyed on id(league copy): 101k -> 181k entries, stale-input risk), smaller
  `save._SLOT_ROWS`, `transactions._UPSIDE_CACHE`, `team_planning._ICON_MEMO`. Capped and full from season one:
  four 4,096-entry caches holding input records (`sim._FEATURE_MEMO`, `box_rates._FLAT_CACHE`,
  `impact_value._FEATURE_CACHE`, `ratings_model._DERIVED_CACHE`) plus `_EFFECTIVE/_ROUTED_CACHE` (2,048).
- Fixed: `stage2/cards.py` flats keyed on the inputs record (LRU 2,048); card cache checks its flat object.
- Baseline code for Azure runs: worktree `.claude/worktrees/s2mem-baseline` (main 670cbc44 + census script).

- Azure jobs: `s2mem-census-a` (5 seasons, seed 20261126, gc on, no tracing) and `s2mem-trace-b` (3 seasons, seed
  20261201, line tracing). Logs `output/azure-s2mem-*.log` in the main checkout.
- Forecast data: the two ten-season Stage 2 saves `output/s2-ten-1201{a,b}/saves/s2ms_stage2.json` (580 team-seasons).
