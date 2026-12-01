# TEN-SEASON-S2: the ten-season check, repeated on Stage 2 with two seeds

Progress: 1/1 - findings written, waiting for the coordinator

## TL;DR

- Stage 2 fixes season one: 11 and 12 players at 25+ points (real 13; the old run had 6), home teams win 56% (real
  55%), scoring stays flat for ten years, turnovers and overtime games land on the real numbers.
- Still there on both seeds: star lines thin out from season three (by the later seasons 1 to 7 players at 25+ and 0 to
  3 ten-rebound seasons), no AI team is truly bad (1 to 3 at 25 wins or fewer; real 6), too few blowouts, memory grows.
- New on both seeds: free throws, fouls and offensive rebounds drift down while assists drift up; fewer players reach
  34+ minutes in later seasons; about 40% more injuries than the old run from season one (cause not traced).

Two runs, ten hands-off seasons each, Brooklyn as the empty user chair: **seed A** (20261126, the same seed as the old
run) and **seed B** (20261201). "Old run" means the 2026-11-29 run on today's engine (`ten-season-2.md`). Brooklyn is
left out of the team-record findings.

**What else changed between the runs.** The Stage 2 runs used main as of the evening of 2026-11-30. Besides the engine,
that code has the late-season speed work, each coach's own bench depth, even steps on the hidden rating scale and the
star free-agent price fix, none of which were in the old run. So not every difference below is Stage 2's doing; where it
matters, I say so.

## 1. The star stat-line table, every season

Players with 50+ games. "20+ shots per 36" counts players with 1,500+ minutes. "34+ min" is players averaging 34+
minutes (50+ games). The old run is from before the star stat-line fix, which only changes today's engine.

| Season | Run | 25+ pts | 20+ pts | Leader | 10th / 30th / 60th scorer | 10+ reb | 8+ ast | 20+ shots per 36 | 40-pt games | Triple-doubles | 34+ min | League pts |
|---|---|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 2025-26 | **Real** | 13 | 38 | 33.5 | 26.0 / 20.8 / 16.5 | 8 | 4 | 14 | 133 | 136 | 17 | 115.6 |
| 2026-27 | Old run (today's engine) | 6 | 27 | 29.9 | 23.6 / 19.7 / 16.5 | 4 | 2 | 5 | 102 | 61 | 15 | 116.0 |
|  | Stage 2, seed A | 12 | 32 | 33.8 | 26.0 / 20.7 / 17.0 | 8 | 5 | 7 | 175 | 82 | 16 | 115.1 |
|  | Stage 2, seed B | 11 | 33 | 33.6 | 25.7 / 20.5 / 16.6 | 5 | 4 | 10 | 155 | 76 | 17 | 115.5 |
| 2027-28 | Old run (today's engine) | 6 | 26 | 29.4 | 23.4 / 19.5 / 16.6 | 4 | 3 | 2 | 93 | 79 | 15 | 116.6 |
|  | Stage 2, seed A | 12 | 33 | 33.1 | 25.1 / 20.2 / 16.5 | 6 | 4 | 6 | 134 | 70 | 15 | 115.3 |
|  | Stage 2, seed B | 10 | 30 | 33.8 | 25.0 / 20.2 / 16.7 | 8 | 2 | 5 | 120 | 69 | 14 | 114.8 |
| 2028-29 | Old run (today's engine) | 5 | 26 | 30.6 | 23.5 / 19.3 / 16.2 | 4 | 2 | 3 | 97 | 75 | 18 | 116.3 |
|  | Stage 2, seed A | 5 | 24 | 33.4 | 23.9 / 19.0 / 16.4 | 2 | 5 | 6 | 99 | 64 | 11 | 114.2 |
|  | Stage 2, seed B | 7 | 29 | 32.8 | 24.3 / 19.9 / 16.8 | 6 | 2 | 7 | 119 | 81 | 18 | 114.8 |
| 2029-30 | Old run (today's engine) | 4 | 20 | 26.3 | 23.3 / 18.5 / 16.7 | 3 | 2 | 0 | 64 | 50 | 19 | 116.3 |
|  | Stage 2, seed A | 3 | 19 | 29.0 | 23.6 / 19.1 / 16.6 | 3 | 5 | 3 | 60 | 63 | 17 | 114.6 |
|  | Stage 2, seed B | 5 | 21 | 31.0 | 23.1 / 18.4 / 16.1 | 3 | 3 | 2 | 85 | 69 | 8 | 114.4 |
| 2030-31 | Old run (today's engine) | 5 | 16 | 30.8 | 22.6 / 18.4 / 15.9 | 1 | 3 | 2 | 92 | 32 | 19 | 116.9 |
|  | Stage 2, seed A | 6 | 22 | 31.8 | 23.0 / 19.0 / 16.3 | 3 | 2 | 4 | 80 | 61 | 11 | 114.9 |
|  | Stage 2, seed B | 5 | 16 | 26.9 | 22.5 / 18.1 / 15.9 | 3 | 1 | 4 | 62 | 70 | 7 | 114.5 |
| 2031-32 | Old run (today's engine) | 1 | 16 | 27.1 | 21.4 / 17.8 / 15.8 | 1 | 1 | 3 | 57 | 34 | 18 | 116.8 |
|  | Stage 2, seed A | 1 | 26 | 31.3 | 22.6 / 19.7 / 16.5 | 0 | 2 | 2 | 71 | 58 | 9 | 115.1 |
|  | Stage 2, seed B | 1 | 14 | 27.8 | 22.0 / 18.5 / 16.4 | 1 | 2 | 4 | 60 | 68 | 7 | 114.8 |
| 2032-33 | Old run (today's engine) | 2 | 19 | 28.6 | 21.8 / 18.5 / 16.6 | 0 | 2 | 5 | 60 | 32 | 18 | 117.5 |
|  | Stage 2, seed A | 6 | 19 | 27.1 | 21.8 / 18.8 / 16.2 | 0 | 3 | 4 | 58 | 43 | 12 | 114.1 |
|  | Stage 2, seed B | 5 | 17 | 29.9 | 22.4 / 18.7 / 15.9 | 2 | 3 | 4 | 71 | 57 | 12 | 115.4 |
| 2033-34 | Old run (today's engine) | 3 | 9 | 27.4 | 20.0 / 18.2 / 16.1 | 0 | 2 | 2 | 63 | 21 | 17 | 118.0 |
|  | Stage 2, seed A | 5 | 20 | 27.0 | 22.2 / 18.7 / 15.7 | 2 | 2 | 1 | 58 | 36 | 13 | 115.3 |
|  | Stage 2, seed B | 7 | 23 | 29.1 | 23.7 / 18.7 / 16.0 | 2 | 1 | 6 | 93 | 39 | 18 | 115.5 |
| 2034-35 | Old run (today's engine) | 0 | 13 | 24.6 | 20.6 / 18.0 / 16.1 | 0 | 1 | 3 | 61 | 27 | 16 | 118.5 |
|  | Stage 2, seed A | 4 | 25 | 29.0 | 23.7 / 19.1 / 16.6 | 1 | 1 | 4 | 57 | 27 | 11 | 115.5 |
|  | Stage 2, seed B | 5 | 20 | 31.0 | 22.9 / 18.8 / 16.4 | 1 | 2 | 3 | 79 | 27 | 16 | 115.8 |
| 2035-36 | Old run (today's engine) | 1 | 17 | 27.4 | 21.7 / 17.9 / 16.6 | 0 | 0 | 0 | 56 | 14 | 18 | 118.7 |
|  | Stage 2, seed A | 3 | 24 | 28.4 | 23.2 / 18.9 / 16.5 | 2 | 1 | 2 | 61 | 22 | 16 | 115.1 |
|  | Stage 2, seed B | 4 | 23 | 28.6 | 22.5 / 19.2 / 16.8 | 3 | 0 | 4 | 79 | 29 | 9 | 116.3 |

**How to read it.**

- **Seasons one and two look real on Stage 2** in both seeds: 10 to 12 players at 25+ points, 30 to 33 at 20+, a
  33-point scoring leader, the 10th/30th/60th scorers within half a point of real. Two misses even then: too many
  40-point games in season one (175 and 155 against 133) and about 60% of the real triple-doubles (82 and 76 against 136).
- **From season three the stars thin out**, in both seeds and at about the same rate. Seasons six to ten average 3.8
  (seed A) and 4.4 (seed B) players at 25+ against a real 13, and 23 and 19 at 20+ against 38. Ten-rebound seasons fall
  to 0 to 3 (real 8), eight-assist seasons to 0 to 3 (real 4), triple-doubles to 22 and 29 by season ten.
- **Stage 2 thins out less than the old run**: in seasons six to ten the old run averaged 1.4 players at 25+ and 15 at
  20+. The scoring leader stays at 27 to 32 throughout, so there are still one or two real stars; the gap is the next
  ten.

## 2. The old findings, checked on Stage 2

### Star lines thin out over seasons: **still there, a bit milder; both seeds agree**

See the table. The 30 best-rated players at the start of each season score 22.6 points a game in season one (both
seeds) and 19.0 (seed A) and 19.7 (seed B) in season ten; the old run went 21.0 to 17.3. About a third of that drop is
minutes (the same 30 play 32.7 and 32.2 minutes in season one, 30.2 and 30.8 in season ten); the rest is fewer points per
minute. Their games played look normal (median 54 to 66 a season; real top 30 about 64). So the later-season gap is not
injuries or minutes alone: the players who replace the real stars produce flatter lines. That matches the suspicion in
`star-lines.md` that made-up players' habits average out extreme profiles. Not traced yet.

### Players used per game: **gone (now slightly under real); both seeds agree**

Players used per team per game: 10.1 to 10.4 in every season of both seeds (real 10.8; old run 12.2 to 12.8). Players
with 70+ games: 85 to 118 a season (real 117; old run 202 to 251). Note that each coach's own bench depth was added
between the runs, so part of this is that change, not Stage 2. The 8th man now plays 21 to 22 minutes (old run 18.5 to
19.5).

### MVP vote going to faded veterans: **still there in seed A, a different odd pick in seed B**

- Seed A: Luka Dončić wins three straight from 2032-33 to 2034-35, at ages 33 to 35, on 26.3, 25.4 and 24.6 points
  (5th, 3rd and 6th in scoring). By the end of 2033-34 he is the 16th-best player by rating; he retires the summer after
  his third MVP. That is the same shape as the old run's Gilgeous-Alexander case. His Lakers won 52 to 60 games.
- Seed B: Jalen Johnson wins 2030-31 on 22.1 points (12th in scoring), 25th by rating at season's end, for the
  best-record team (Atlanta, 59 wins). The other nine MVPs in seed B are reasonable (Gilgeous-Alexander, Jokić,
  Dončić, Wembanyama twice, Flagg, the made-up star Cayden Daughtry three times as the scoring leader).
- Pattern across both seeds: the vote leans heavily on team record and on name carried over from earlier seasons. One
  odd pick in ten seasons is plausible; three straight for a fading 35-year-old is not.

### Home-court advantage in season one: **gone; both seeds agree**

Home teams won 56.3% (by 2.2 points) in seed A and 55.9% (by 2.2) in seed B in season one; real 55.3%. Across all ten
seasons: 53.0% to 57.8%. The old run's 49.9% was either chance or something in today's engine; either way Stage 2 does
not have it.

### Truly bad AI teams: **still missing; both seeds agree**

The worst AI team wins 16 to 24 games in seed A and 20 to 26 in seed B. AI teams at 25 wins or fewer: 1 to 3 a season
(seed B had none in 2030-31); real 6. The spread of wins is 9.4 to 12.8 against a real 13.6, and the spread of teams'
point margins is 4.1 to 5.4 against a real 6.1, so the whole league is squeezed toward the middle, not just the bottom.
Brooklyn (the empty chair) is the only team that sinks to real tanking depths (5 to 38 wins).

### Scoring creep and other league stats drifting: **scoring creep gone; other drifts are new (see section 3)**

Points per team game stay at 114.1 to 115.5 in seed A for all ten seasons and 114.4 to 116.3 in seed B (real 115.6; old
run 116.0 rising to 118.7). Points per 100 possessions 111.4 to 113.7 (real 112.7; old 115.2 to 116.3). Seed B's last
three seasons rise slightly (115.5, 115.8, 116.3), mostly from pace (101.0 to 102.0, real 102.0). Overtime: 3.1% to 5.9%
of games (real 4.4%; old run 1.7% to 3.0%), fixed. Games decided by 1 to 3 points: 14% to 17% (real 14%).

### Turnovers creeping up by season four: **gone; both seeds agree**

Turnovers per 100 possessions: 13.9 in season one, 13.6 to 13.7 by season ten in both seeds (real 14.1; old run 14.4
rising to 15.0). If anything they drift slightly down.

### Blowouts: **still too few; both seeds agree**

Games won by 20+: 16.2% to 19.6% in seed A and 15.0% to 19.4% in seed B, every season (real 22.8%; old run 18% to 23%).
Average final margin 11.1 to 12.2 points (real 13.3). This is already short in season one with real rosters (18.5% and
15.8%), so it is partly the engine, not only the squeezed league.

### Speed and memory by season: **better than the old run, still slows down; both seeds agree**

On the Azure machine (read as ratios; it is slower than the laptop):

| | Old run, season 1 to 10 | Seed A, season 1 to 10 | Seed B, season 1 to 10 |
|---|---|---|---|
| Regular season, seconds per 30 days | 71 to 168 (2.4 times) | 62 to 106 (1.7 times) | 61 to 97 (1.6 times) |
| Draft, re-signing, free agency and camp, seconds | 406 to 1,630 (4.0 times) | 312 to 593 (1.9 times) | 329 to 547 (1.7 times) |
| Whole season, minutes | 15.6 to 51.3 | 12.2 to 23.6 | 12.4 to 21.8 |
| Peak memory at season's end | 4.1 GB to 9.9 GB | 3.7 GB to 8.9 GB | 3.7 GB to 9.0 GB |

- The whole ten seasons took 3.6 hours each against the old run's 5.7. Most of the gain is likely the late-season speed
  work merged in between, not the engine.
- Months still get 60% to 70% slower by season ten and offseasons nearly twice as slow.
- Memory still climbs about 0.5 to 0.7 GB every season. From season six the offseason memory sweeps free nothing at
  all, so the growth is held data, not garbage.

## 3. New on Stage 2

- **League habits drift over the ten seasons (both seeds, same direction, same size).** Free throws per shot 0.275 to
  0.246 and 0.244 (real 0.264); fouls per 100 possessions 20.1 to 18.6 and 18.5 (real 19.4); offensive rebound share
  26.2% to 23.8% and 23.9% (real 26.0%); assists per 100 possessions 26.1 to 27.6 and 27.7 (real 26.1). Season one is on
  target for all four, so this follows the league turning over to drafted players. The old run did not show the
  free-throw or offensive-rebound slide. Likely the same root as the thinning star lines: made-up players' habits
  (drawing fouls, crashing the glass) come out milder than the real players they replace. Not traced.
- **Fewer players play heavy minutes in later seasons (both seeds).** Players at 34+ minutes (20+ games): 17 and 18 in
  season one (real 19), then 9 to 19 a season, averaging 13 and 14 in seasons six to ten (old run 18 to 20).
  Players at 36+: 0 to 5 a season (real 3). Each team's top player still averages 33 to 34 minutes, so this is the
  second and third options losing minutes, not the best player.
- **About 40% more injuries than the old run, from season one (both seeds).** Injuries a season: 1,456 and 1,483 in
  season one, 1,361 to 1,505 after (old run 1,057 rising to 1,399). Repeat injuries 436 and 455 in season one (old run
  87). Many code changes landed between the runs, so this may not be the engine; it needs a check against the injury
  target before blaming Stage 2. Top-30 players' games played still look normal (above).
- **The best team in season one is too dominant (both seeds, and the old run too).** Oklahoma City goes 66-16 (+15.9 a
  game) in seed A and 77-5 (+16.3) in seed B; the old run had 71 wins (+17.5). Real 2025-26's best margin was +11.1 and
  best record 64 wins. From season two the best team is 59 to 71 wins and +6.8 to +13.0, which is normal.
- **Hidden rating ties are mostly gone** (follow-up from old finding 2). Among the 30 best players at each season's end,
  at most 2 to 4 share the same hidden-scale value (old run 4 to 9). This is the even-steps change merged between the
  runs, not Stage 2.

## 4. Suggested fix order for Stage 2 (my recommendation)

1. **Later-season star lines and league habits together.** Both seeds show it, it is what the user sees most, and the
   habit drift (free throws, offensive rebounds, assists) points at the same place: how drafted players' habits are
   generated. Start by comparing the drafted stars' fitted shooting, rebounding, passing and foul-drawing rates against
   real stars of the same rating. One trace could explain sections 2.1 and 3.1.
2. **The squeezed league: too few bad teams and too few blowouts.** Both seeds, every season, and blowouts are short
   even in season one with real rosters, so it touches the betting-odds test too. Two parts to separate: does the engine
   compress margins between unequal teams (season-one blowouts say partly yes), and do AI front offices never strip down
   to a real tank.
3. **Injury count check.** 40% more than the old run from season one is large; measure against the injury target and
   find which change caused it. Cheap, and it feeds star games and minutes.
4. **MVP vote.** Small, self-contained: weigh the season's production more and team record and past reputation less.
   Seed A's three straight MVPs for a fading 35-year-old is the kind of thing a player notices.
5. **Second and third options' minutes in later seasons.** Check after 1 and 3; it may follow from them.
6. **Memory growth.** Speed is now acceptable as a ratio; memory still climbs 0.5 to 0.7 GB a season with nothing freed,
   which matters for a long sitting in the game window.

No action needed on Stage 2 for: season-one home court, scoring creep, turnovers, overtime, players used per game.

## The runs

- Azure jobs `s2-ten-1201a` (seed 20261126) and `s2-ten-1201b` (seed 20261201), Stage 2 engine, 10 seasons, Brooklyn as
  the empty chair; about 3.6 hours each; no crash.
- Results: `output/s2-ten-1201a/` and `output/s2-ten-1201b/` (box scores, final saves, `soak_audit.json`), the
  three-run comparison in `output/s2-ten-1201/comparison.md`, per-player season lines `lines_a.json` and `lines_b.json`.
  Timing and memory from `output/azure-s2-ten-1201a.log` and `...b.log` (the comparison's speed section is empty for
  Stage 2 because the runs' own speed file stayed on the Azure machine).
- Real reference values: `data/calibration/nba_2025_26_targets.json` and `star-lines.md`; players used per game (10.8)
  from `ten-season-2.md`.
- Analysis scripts were throwaway (session scratchpad). Not checked here: free-agent prices (the fixes for those were
  not all in these runs).
