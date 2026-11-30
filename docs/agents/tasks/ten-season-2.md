# TEN-SEASON-2: does the league still feel real after ten years?

Progress: 4/6 - findings written; user agreed the fix order and put speed first (LATE-SEASON-SPEED)

Owner: Claude (coordinator session, worktree `optimistic-elgamal-874c16`, branch `claude/project-priorities-3c0439`).

## TL;DR

- Ten hands-off seasons ran without a crash, and the league stays alive: new superstars arrive, champions change,
  made-up players fill the league, top contracts look right.
- Three things break the illusion most: star stat lines shrink year by year (by 2035-36 nobody averages 10 rebounds or
  8 assists), ratings bunch onto a few exact numbers (the two best players both show 96.3, ten more sit between 85.9
  and 87.0), and every mid-level free agent signs for about $15M whatever his rating.
- Also found: MVPs going to faded veterans, coaches using too many players, almost no home advantage in season one,
  scoring creeping up, no truly bad teams, and months simulating twice as slowly by season ten.

One run, one random seed (20261126). Items marked **traced** are followed to the code that causes them; the rest are
measured only. Brooklyn was the empty user chair and is left out of every finding.

## What held up

- **No crashes** in ten seasons, 12,300 regular-season games, ten playoffs, drafts and free agencies.
- **The top of the league no longer flattens.** The best player is 80 to 83 on the engine's scale every season (96 on
  screen), with two or three superstars at a time: Gilgeous-Alexander and Jokić, then Wembanyama, then Flagg and
  Boozer. The Nov 21 run had nobody reach the top tier after the first stars aged.
- **Made-up players blend in.** By 2035-36, 10 of the 14 best players were drafted during the run.
- **Top contracts look right.** The best players sign for 22% to 30% of the tax line ($58M to $78M by the 2030s).
- **Champions change:** Oklahoma City three times, Atlanta three, San Antonio, Orlando, Boston, Memphis.
- **Trades** run at about 50 a season, extensions about 40, free-agent signings 65 to 85.
- **Growth by age is stable:** 22 and under gain 1.5 to 3.0 a season, 32 and over lose 2.4 to 2.8.

## Findings, worst first

### 1. Star stat lines shrink every year (measured; cause not traced)

| Regular season | Real 2025-26 | 2026-27 | 2030-31 | 2035-36 |
|---|---:|---:|---:|---:|
| Players at 25+ points a game (50+ games) | 12 | 6 | 5 | 1 |
| Players at 20+ points | 38 | 27 | 16 | 17 |
| Players at 10+ rebounds | 8 | 4 | 1 | 0 |
| Players at 8+ assists | 4 | 2 | 3 | 0 |
| Triple-doubles | 136 | 61 | 32 | 14 |
| 40-point games | 133 | 102 | 92 | 56 |
| Scoring leader | 33.5 | 29.9 | 30.8 | 27.4 |
| Rebounding leader | 12.9 | 12.7 | 10.5 | 9.6 |

- Season one is already short of big seasons, and it gets worse as real stars are replaced by drafted ones.
- Drafted stars produce less than their ratings say. Cameron Boozer was the best-rated player in the league from 2031
  to 2034 (higher than Gilgeous-Alexander's MVP peak) and never passed 24.6 points, 7.4 rebounds and 5.4 assists.
  Gilgeous-Alexander at the same rating scored 29.9.
- League scoring rises over the same years, so the points are being spread across the roster.
- Likely place to look: drafted players' habits (how often they shoot, rebound and pass) are built from several real
  neighbours, which would average out extreme profiles. Not confirmed.

### 2. Ratings bunch onto exact numbers, with jumps between them (traced to the rank map)

> **Corrected 2026-11-30 (RATING-STEPS, `docs/agents/tasks/rating-steps.md`).** The ratings on screen do not bunch:
> they follow the fitted value in a straight line. The numbers below that sit and jump are the hidden scale the AI
> reads, which did have uneven steps (now smoothed). The two 96.3s were a coincidence, and Mobley's flat seven years
> are real flat growth.

- On screen at the end: Flagg 96.3 and Boozer 96.3, Wembanyama 92.5, Harper 90.7, then **twelve players between 85.7
  and 87.0**. A dozen players show the same offense rating, 85.7.
- Players sit on one number for years and then jump. Evan Mobley is 69.3 or 69.4 for seven straight seasons. Boozer
  goes from 74.5 to 80.7 in one summer; Jokić falls from 79.5 to 74.7 in one.
- The same happens on opening day in smaller form: three players at 69.3 and three at 69.4.
- **Cause:** a player's rating is found by ranking his fitted value against the opening-day league and reading off the
  rating of the opening-day player at that rank (`impact_value.mapped`, tables built in `build_tables`). Where the
  opening-day league has several players on nearly the same rating, a wide range of real value maps to that one
  number; where it has a gap (75.4 to 79.3 is one rank step), a small gain crosses the whole gap. The Nov 21 fix
  removed the hard top and spread exact ties by a tenth of a point, which wasn't enough.
- This also explains much of "young players' growth looks flat": Edwards, Cunningham and Mobley hardly move from 24
  to 31. Their value may be changing while the number stays put. Not separated yet from real flat growth (players 23
  to 27 gain 0.0 to 0.3 a season on this scale).
- Product rules 3 and 7 (elite players stay distinguishable).

### 3. Free agents rated anywhere from 60 to 70 sign for the same money (measured; cause not traced)

| Rating at signing (engine scale) | Open-market signings | Median salary | Lowest | Highest |
|---|---:|---:|---:|---:|
| 74 and up | 4 | $62.6M | $57.7M | $65.1M |
| 70 to 74 | 4 | $39.8M | $15.1M | $64.3M |
| 67 to 70 | 15 | $14.9M | $4.9M | $32.7M |
| 64 to 67 | 41 | $14.6M | $5.3M | $36.5M |
| 60 to 64 | 89 | $14.5M | $4.2M | $37.7M |

- Stars who change teams take mid-level money: Giannis Antetokounmpo to New York for $16.1M a year (2028),
  Porziņģis to Miami for $15.1M, Egor Dëmin (72.1) to Orlando for $4.5M.
- Re-signings are erratic too: Chet Holmgren (73.0) re-signs for one year at $9.2M in 2033, then $41.4M a year later.
- Players who re-sign or extend are paid by quality (median $22.5M, $26.4M, $38.1M, $59.8M up the same bands).
- Likely cause: almost no team has cap room, so a player who leaves can only be paid an exception. Not confirmed.

### 4. The MVP goes to faded veterans (measured)

- 2031-32: Jokić at 36, the 23rd-best player by rating, on 23.3 points.
- 2033-34: Darryn Peterson, 35th by rating.
- 2034-35: Gilgeous-Alexander at 36 on 23.2 points, and he **retires that summer** after 75 games at 35 minutes.
- Follows partly from finding 1: the vote leans on points, rebounds and assists, and the younger stars' lines are muted.

### 5. Coaches use too many players and bench good older big men (measured)

| | Real | Run (all seasons) |
|---|---:|---:|
| Players used per team per game | 10.8 | 12.2 to 12.8 |
| Players given 5+ minutes | 10.1 | 10.9 to 11.2 |
| Players with 70+ games | 118 | 202 to 251 |
| 40-minute games in a season | 509 | 315 to 406 |

- The gap is players getting a minute or two; the 10-minute rotation matches (9.2 against 9.3).
- Top stars play 29 to 33 minutes (Wembanyama 28.8 to 34.5, Boozer about 32). Real stars play 34 to 36.
- Highly rated older big men lose their minutes: Holmgren (11th best) 19 a game at 33, Clingan 9, Murray-Boyles 10.

### 6. Season one has almost no home advantage (measured; could be partly luck)

- Home teams won 49.9% in 2026-27 by 0.55 points a game; real is 55.3%. Seasons two to ten: 53% to 57%, by 1.3 to
  2.5 points. One season is 1,230 games, so chance alone rarely gives this (about 3 in 1,000). Needs a second seed.
- It matters more than its rank suggests: season one is what every new save plays and what the betting test scores.

### 7. Scoring creeps up (measured)

- Points a team game 116.0 to 118.7 (real 115.6); points per 100 possessions 115.2 to 116.3 (real 112.7).
- Team games of 150+ points: 9 in season one, 23 in season ten, up to 165.
- Turnovers 14.4 to 15.0 per 100 (real 14.1). Overtime in 2.5% of games (real 4.4%), yet 17% of games end within
  three points (real 14%).

### 8. No AI team is ever really bad (measured)

- The worst AI team wins 19 to 29 games, usually 24 to 29. Real 2025-26 had six teams at 25 or fewer; the run has one
  to three counting Brooklyn. The spread of wins is 8.6 to 12.3 against a real 13.6.

### 9. Later seasons run slowly and use a lot of memory (measured on the Azure machine)

| | 2026-27 | 2030-31 | 2035-36 |
|---|---:|---:|---:|
| A full month of games, seconds | 68 | 116 | 150 |
| Draft, free agency and camp, seconds | 406 | 839 | 1,629 |

- The Azure machine is slower than the laptop, so read these as ratios: months take 2.2 times as long by season ten,
  the offseason four times. One free-agency day in 2036 took ten minutes.
- Memory in the one long process grew from 1.4 GB to 9.9 GB. The sweep freed nothing, so it is held data, not
  garbage. Whether the game window does the same in a long sitting is not checked.
- Lists in the save that only grow: injury events (14,048), made-up players' ratings (8,925), waived-salary records
  (2,067), staff negotiations (281 records, 2.7 MB).

### 10. Smaller things

- Injuries rise from 1,057 to 1,399 a season; repeat injuries rise from 87 to 431.
- Injury-prone stars last long: Kawhi Leonard and Anthony Davis retire at 39, Embiid at 37, Porziņģis at 39.
- The Miami 2027 protected pick fails validation from day one (already on the board).

## Suggested fix order

1. **Rating bunching (finding 2).** Already traced, self-contained, and a clean scale makes finding 1 measurable.
2. **Star stat lines (finding 1).** The most visible fault; needs a trace first.
3. **Free-agent prices (finding 3).**
4. Then minutes (5), the MVP vote (4), season-one home court (6) after a second seed, speed (9).

## The run

- Runner: `scripts/season_almanac_run.py --seasons 10` (the maintained hands-off driver; the coach sets every team's
  minutes). Seed 20261126, Brooklyn as the empty user chair. Code: main at `8fe917ef`.
- Azure job `ten-season-1129`: 5.7 hours, no crash, about US$0.85. The pool stood at 295.2 of 300 hours for November
  afterwards.
- Results: `output/ten-season-1129/` in this worktree (4.7 GB, not in git): `games.jsonl.gz` (every box score),
  `snapshots/` (the save at each of 90 phase changes), `phase_saves/`, `saves/` (final save and its history
  database), `soak_audit.json`, `comparison.md` (season-by-season tables against real 2025-26).
- Harness change (no game code): the runner sweeps memory once per phase and prints peak memory.
- The audit's own "errors" each season (unattached players, award list, Brooklyn's staff) are the stale checks and
  the empty chair, as SEASON-ALMANAC noted.

## Resume state

- 2026-11-29: run finished and read; findings above. Next: the user picks the fix order; each fix gets its own board
  row and task file. Analysis scripts were throwaway (session scratchpad); the numbers come from `games.jsonl.gz`,
  `soak_audit.json`, the final save and its history database.
