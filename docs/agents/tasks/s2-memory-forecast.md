# S2-MEMORY-FORECAST: memory growth over seasons, and Stage 2's own win forecast

Progress: 7/7 - done; waiting for the coordinator's review

## TL;DR

- **Memory:** Stage 2 kept a copy of every player's ratings for every league copy the game builds (several a day) and
  never let go, and it read the 300 MB ratings file a second time. Both fixed. By the start of season four the game
  holds 3.5 GB instead of 5.0 GB, and it now grows 0.35-0.5 GB a season instead of 0.6-1.0, levelling off by season
  five. Game results are unchanged (no wrong ratings were ever handed out; betting-odds spot check identical).
- **Forecast:** Stage 2 saves now predict each team's season wins from Stage 2's own projected net rating instead of the
  first engine's roster-strength number. In-game over five Stage 2 seasons: average miss 6.9 to 6.3 wins, teams within
  5 wins 40% to 46%, within 10 wins 74% to 80%. This number sets the owner's yearly plan, coach and general manager
  reviews, and Coach of the Year.
- **Speed is not fixed by this:** a November still takes about 50 s in season one and about 95 s by season three on an
  Azure machine (roughly a third less on the laptop), well over the 10-20 s budget. The memory fix did not change it
  measurably. Full suite passed (3,218 tests, 0 failures; all browser tests).

## 1. Memory

### Before and after

Hands-off Stage 2 seasons, Brooklyn as the empty chair, seed 20261126, Python's garbage collector on as in the game
window (the season harnesses turn it off). Memory in use at the start of each season, after a sweep:

| Season start | 2026-27 | 2027-28 | 2028-29 | 2029-30 | 2030-31 | 2031-32 |
|---|---:|---:|---:|---:|---:|---:|
| Before (main) | 0.86 GB | 3.35 GB | 4.32 GB | 4.99 GB | 5.59 GB | 6.25 GB |
| After the card fix only | 0.86 GB | 2.91 GB | 3.48 GB | 3.92 GB | 4.30 GB | 4.31 GB |
| After both fixes | 0.86 GB | 2.62 GB | 3.11 GB | 3.46 GB | | |

The "both fixes" run was three seasons; the five-season "card fix only" run shows the growth flattening by season five,
and the second fix lowers the whole line by about 0.3-0.45 GB on top. Most of the climb in season one (0.9 to 2.6 GB)
is caches filling to their limits and the league's own data; it is a one-time rise, not a leak.

### What held on

- **The leak: Stage 2's player cards** (`stage2/cards.py`). Before each game Stage 2 flattens each player's 94 inputs.
  The result was filed under the identity of the league copy being played. The game builds new league copies several
  times a day (and the AI builds many "what if" copies), so about 7,000 new entries a day piled up and were never freed:
  101,000 entries by the end of season one, 181,000 by season two, 252,000 by season three. At about 11 KB each that
  is roughly a gigabyte a season.
- **A correctness risk in the same code:** once a league copy was freed, Python could reuse its identity for a later
  copy, which would then have read a player's ratings from an older development state. A three-season check (every
  one of 457,000 lookups compared with a fresh calculation) found no such case, so results do not change.
- **A second copy of the ratings file:** Stage 2's input bridge parsed the 94-input file itself (306 MB in memory)
  although the ratings model already holds the same file parsed.
- **Not leaks:** six other caches (game feature vectors, rating derivations, flattened inputs for the box-score model)
  fill to their limits in season one and stay there; on a season-ten league they hold about 0.4 GB in total when full.
  The salary-ledger index keeps up to three league views (about 0.25-0.3 GB, by design). Several smaller caches grow
  toward limits of 6,000 to 50,000 small entries. The save itself grows about 4 MB a season on disk. Left as they are.
- **The old ten-season numbers overstated the growth.** Those runs turn the collector off and sweep only at phase
  changes, and report the peak, so a long regular season's uncollected garbage counted as held memory.

### The fixes (all exact: they only change what is remembered, never what is computed)

1. `stage2/cards.py`: flattened inputs are kept per effective-inputs record (the read-only record the ratings model
   hands out, one per player and development state), at most 2,048, least recently used first. Every league copy with
   the same player state shares one entry. The card cache keeps the flattened inputs it was built from and checks
   them, so a reused identity can never return another player's card; it keeps the 6,000 most recently used cards
   (it used to grow to 20,000 and then clear).
2. `stage2/league_inputs.py` reads the ratings model's parsed inputs file (`ratings_model.load_input_documents`, same
   file, same newer-file rule) instead of its own copy. Both only read it.

Tests: `tests/test_s2_memory.py` (7).

### Month speed (seconds per 30 days of the regular season, Azure 4-core machine, collector on, same seed)

| | Season 1 | Season 2 | Season 3 |
|---|---:|---:|---:|
| November-type month, before / after | 46 / 51 | 58 / 55 | 97 / 92 |
| December, before / after | 75 / 86 | 132 / 129 | 107 / 96 |
| Trade-deadline month, before / after | 200 / 218 | 272 / 275 | 222 / 255 |
| Offseason (re-signing to camp), s, before / after | 575 / 604 | 701 / 745 | 814 / 839 |

No clear change either way: the differences go both ways and are within run-to-run noise (these machines share CPU
credits, and the forecast change alters which coaches are fired, so the leagues differ slightly). The Azure machines
run about 1.3-1.5 times slower than the laptop, and these runs pay for the memory checks at each phase change. Even so,
a season-one month is well over the 10-20 s budget and later seasons are about twice as slow; the memory fix was not a
speed fix. Where the time goes is in `month-speed-2.md` (league rebuilds and AI valuations).

## 2. Stage 2's own win forecast

### How the forecast connects to the owner

At the first in-season review (opening night) the game sets each team's expected wins for the season
(`coach_review.set_season_expectations`, stored as `staff_preseason_expectations[season]`). The owner's meeting
(`owner.start_season`) runs right after it and reads that number for the user's team: it picks which plans the owner
offers (58+, 50+, 42+, 35+ expected wins) and the win target in each. The same number judges head coaches and general
managers (wins against expectation, after an allowance for injuries to key players) and picks Coach of the Year. The
owner follow-ups chat changes how the owner uses it (meter, firings); this task changes only the number itself.

### What changed

- **Before:** every save used the first engine's healthy-roster contention strength, at 2.8 wins per strength point.
- **After, Stage 2 saves only:** the forecast comes from each team's projected net rating in Stage 2
  (`four_factor_projection.project_league_four_factors`, already moved onto Stage 2's measured levels), with every
  player healthy (injuries are allowed for separately in the reviews), at 2.6 wins per point of net rating against
  the league average (real NBA: about 2.7), on the same 16- to 64-win limits. First-engine saves are unchanged. The
  summer's provisional figure and the injury allowance per key player still use the strength scale, which already
  matches Stage 2 (best fit 2.67 against 2.8).
- Cost: one league projection per season at opening night (about 1-2 seconds).

### Forecast against actual wins, Stage 2 seasons

The user's hands-off team (Brooklyn) is left out.

| Data | Forecast | Average miss | Within 5 wins | Within 10 wins |
|---|---|---:|---:|---:|
| Two ten-season runs (580 team-seasons) | today's | 6.0 | 49% | |
| Opening-night inputs, two seeds, 8 seasons (232) | today's | 6.8 | 41% | 75% |
| Same | Stage 2 net rating | 5.9 | 50% | 81% |
| Fitted on seed A, scored on seed B (87) | today's / new | 6.6 / 5.6 | 44% / 53% | |
| Fitted on seed B, scored on seed A (145) | today's / new | 6.9 / 6.1 | 40% / 48% | |
| In-game, five seasons, seed 20261126 (145): the forecast the game itself set | before / after | 6.9 / 6.3 | 40% / 46% | 74% / 80% |

- No bias at the ends: teams forecast for about 30 wins won 32 on average, about 41 won 41, about 52 won 53.
- Also tried: adding last season's record (helps the strength forecast a little, nothing on top of net rating), a
  minutes-weighted roster rating (between the two), strength plus net rating (no better than net rating alone).
- The floor: even a perfect forecast misses by about 3.5 wins on average from the luck of 82 games, and injuries add
  more. Real preseason betting totals miss by about 6 to 7.
- If the squeezed-league work changes how far apart Stage 2 teams finish, refit the one number
  (`staff_lifecycle.STAGE2_WINS_PER_NET_POINT`) with `scripts/research/s2_win_forecast_fit.py`.

## 3. Checks

- Betting-odds test, Stage 2, 12 games x 40 runs: identical on main and this branch (summary and every game report).
  The real-stat scorecard replays real games the same way and does not reach either change.
- Focused tests: `tests/test_s2_memory.py` (7), `tests/test_s2_win_forecast.py` (6); owner, general managers, coach
  reviews, staff turnover, awards modules: 57 pass; Stage 2 engine modules pass.
- Full suite on GitHub Actions on the final code (commit d7fe3b5f): PASSED, 3,218 Python tests, 0 failures, 0 errors,
  86 skipped (local-only files and fixtures, as on main); 75 browser test files, 0 failed.
- Betting-odds spot check (Stage 2, 12 games x 40 runs) repeated on the final code: identical to main.

## Files

- `src/nba_gm_data/stage2/cards.py` (flattened-inputs and card caches), `stage2/league_inputs.py` and
  `ratings_model.py` (`load_input_documents`, one shared copy of the inputs file), `src/nba_gm_data/staff_lifecycle.py`
  (`STAGE2_WINS_PER_NET_POINT`, `net_rating_win_expectations`), `src/nba_gm_data/coach_review.py`
  (`stage2_expectations`, used by `set_season_expectations` for Stage 2 saves).
- `scripts/research/memory_census.py` (memory per phase, cache sizes, memory per holder, stale-input check, forecast
  inputs at opening night), `scripts/research/s2_win_forecast_fit.py` (forecast against actual wins, model fits).
- Runs (git-ignored, main checkout `output/`): `s2mem-census-a` (before, 5 seasons), `s2mem-attr-b` (before, 3 seasons,
  seed 20261201, stale check), `s2mem-trace-b` (line tracing, ran out of memory in season one), `s2mem-after-a` (card fix plus forecast, 5 seasons,
  with memory per holder), `s2mem-after2-a` (final code, 3 seasons).

## Resume state

- Done. Branch `claude/quirky-gates-160c4e`, commits a14cda37 and d7fe3b5f plus the report commit; not merged.
- Follow-ups (not done here): month speed is still well over budget in every season; refit
  `STAGE2_WINS_PER_NET_POINT` if the squeezed-league work changes how far apart Stage 2 teams finish.
