# S2-MVP-INJURIES: injury count check and the MVP vote (TEN-SEASON-S2 fix order items 3 and 4)

Progress: 6/6 - done, at review

Branch `claude/s2-mvp-injuries-025e27` (own worktree). Coordinator reviews and merges.

## TL;DR

- **Injuries: Stage 2 was right; the old run was wrong.** Stage 2's ten seasons have 39-45 injuries a team that cost a
  game (real 40.5-45.6), steady every season. The old run had 29 in its first season because it ran from a git worktree,
  which has no copy of the real injury history file (git-ignored Basketball Index data). Fixed: worktree runs now find it.
- **MVP vote:** now judges the season's production with efficiency (Game Score), gives team record an S-shaped credit
  (a star on a losing team rarely wins; among good teams the better player does), drops the player's rating, and adds
  real voter fatigue. Six of thirty re-scored seasons change; Dončić keeps two of his three, loses the third straight.

## 1. Injuries

### What was measured

The injury model's own target (INJURY-ANCHOR, complete public records 2023-24 to 2025-26): **40.5-45.6 injuries a team
that cost a regular-season game**, 180-195 games lost a team, 30+ minute players' median 68 games. Counted the same way
on the three ten-season runs (in-season injuries, regular season, costing at least one game):

| Season | Old run: injuries a team | Games lost a team | Stage 2 seed A: injuries | Games lost | Stage 2 seed B: injuries | Games lost |
|---|---:|---:|---:|---:|---:|---:|
| 2026-27 | **28.7** | 178 | 41.2 | 250 | 42.0 | 232 |
| 2027-28 | 33.8 | 201 | 42.1 | 229 | 39.9 | 225 |
| 2028-29 | 35.1 | 187 | 39.4 | 237 | 42.3 | 265 |
| 2029-30 | 36.9 | 223 | 41.7 | 236 | 42.3 | 212 |
| 2030-31 | 39.1 | 243 | 42.2 | 227 | 42.3 | 258 |
| 2031-32 | 37.5 | 198 | 42.0 | 219 | 41.1 | 253 |
| 2032-33 | 40.5 | 212 | 39.6 | 229 | 40.7 | 207 |
| 2033-34 | 40.0 | 249 | 42.4 | 248 | 41.8 | 235 |
| 2034-35 | 41.5 | 220 | 40.9 | 212 | 41.6 | 204 |
| 2035-36 | 40.3 | 219 | 44.6 | 246 | 41.8 | 268 |
| **Real** | 40.5-45.6 | 180-195 | | | | |

- Stage 2 sits on the real count from season one and stays there. The old run starts a quarter low and climbs.
- Injury risk by minutes played (season one, per 82 games played, costing a game): old run 2.2-2.5 at every minutes
  level; Stage 2 3.4-3.7 for 20+ minutes (real 4.0-5.0). Old run's risk barely rose with minutes.
- The same twelve injury-prone stars (Embiid, Leonard, Davis, Williamson, Morant, Porziņģis and others) had 31 injuries
  in the old run's first season and 43 and 52 on Stage 2.

### The cause

`data/canonical/injury_player_evidence_v4.json` holds real players' injury history (who is injury-prone, recent
injuries, personal recovery speed). It is Basketball Index data, so it is git-ignored and exists only in the main
checkout (user decision 2026-11-18). A git worktree has no copy, and `injury_model.load_model` then silently loaded the
model without any real history. The old ten-season run ran from a worktree (`optimistic-elgamal-874c16`), so it played
with nobody injury-prone: fewer injuries, rising each season as the game's own injuries built a history. The Stage 2 runs
had the file. Nothing in the injury code or data changed between the runs (only a display line), and neither engine
draws injuries itself, so **Stage 2 is not the cause**.

The shipped beta is not affected: the build packages `data/` from the main checkout, which has the file.

### The fix

- `injury_model.evidence_file`: looks under the game's folder, then under the main checkout when the folder is a git
  worktree. `load_model` uses it, and prints a warning once when no history file is found anywhere.
- `scripts/azure_worker.py`: a job copied from a worktree also gets the main checkout's history file.
- Tests: `tests/test_star_injuries.py` (worktree lookup, the worktree's own copy wins, missing-file warning).
- Game results: unchanged when run from the main checkout (the game, the beta, scorecards run there). Runs from worktrees
  now match them. So neither scorecard moves.

**Same-engine check.** Stage 2, the old run's own opening-day save (2026-10-20), same seed, run once with the history
file and once without, to the trade deadline (51 games a team; the sim stops there). Azure job `inj-hist-season3`,
results `output/inj/` in this worktree.

| | With real history (the fix) | Without (worktree runs before the fix) | Real |
|---|---:|---:|---:|
| Injuries costing a game, a team per 82 games | **41.4** | 28.5 | 40.5-45.6 |
| All injury draws to the deadline | 878 | 607 | |
| Games lost a team (injuries to the deadline, counted to their end) | 158 | 124 | |
| 30+ minute players: median / mean games of 51 | 44 / 42.0 | 47 / 44.6 | |
| 30+ minute players: minutes a game | 32.5 | 32.7 | |
| Players drawn for injury per game (the exposure) | 16,135 draws, 22.1 planned minutes | 16,432, 21.7 | |

- Without the history the count lands on the old run's 28.7; with it, on the real range. Exposure (who plays, planned
  minutes, tiredness) is the same in both, so the history alone makes the difference: 45% more injuries, the review's
  "about 40% more".
- Star games and minutes: heavy-minute players miss about three more games of 51 with the history (median 44 against
  47); their minutes a game do not change. Over the ten-season runs the Stage 2 heavy-minute median is 65-72 games
  (real 68), the old run's first season 72.

### Games lost: on target once counted like the real records (corrected by INJURY-LENGTHS)

This report first said games lost ran about a quarter high (204-268 a team against a real 180-195, from too many 21+
game absences). That compared two different counts: the "games lost" columns above sum `expected_games_missed`, the
whole absence including next season's games when a late injury runs over the summer, while the real figures count only
games missed before that season ends. Counted the real way (INJURY-LENGTHS, branch `claude/musing-boyd-988328`,
`docs/agents/tasks/injury-lengths.md`), the Stage 2 runs have 187 and 192 games lost a team (real 187) and 4.2-4.5% of
absences at 21+ games (real 3.8%). No change needed. Read the games-lost columns above as whole absences.

## 2. MVP vote

### What was wrong, measured

Among players who meet the 65-game rule, the old vote almost always picked the season's top Game Score player (the
review ranked against all players, including those who missed the rule). Dončić really was 1st, 2nd and 1st in Game
Score among eligible players in his three MVP seasons, on 56-, 52- and 60-win teams. What the old vote did unlike real
voters:

- Production was raw volume (1.25 x points + 1.08 x assists + 0.66 x rebounds): no shooting efficiency, turnovers,
  steals or blocks.
- The player's overall rating counted (0.42 x overall), which voters never see.
- Team record counted in a straight line (17 x winning share): small gaps between good teams decided races, while a
  star on a 36-win team still won (Jokić in the old run, twice).
- No voter fatigue: since 1980 eleven players won two straight and only Bird won a third.

### The new vote (`dashboard_metrics.py`, used by `save.generate_league_awards` and the in-season award watch)

- **Production:** Game Score per game (points and made shots, minus misses and turnovers, plus rebounds, assists, steals,
  blocks), the same measure as Finals MVP.
- **Team:** S-shaped credit worth up to 6 Game Score points: a .450 team earns 0.7, .550 earns 3.0, .650 earns 5.3, .750
  earns 5.9.
- **Games played:** up to 2 points (full at 70 games). 65-game rule unchanged.
- **Voter fatigue (MVP only, not All-NBA):** a defending MVP loses half of any drop in his Game Score per game from his
  MVP season; one going for a third straight loses 2.5 more.
- No rating (before the first game the award watch's preseason list still estimates from the rating).
- Real 2025-26 check: Gilgeous-Alexander first by 3.8 points over Wembanyama (he won it).
- The award watch applies the same fatigue, so what the player sees matches the vote. All-NBA uses the same score
  without fatigue. The award's criteria text in the game is updated.

### Winners before and after (re-scored from each run's box scores; Game Score rank among eligible players)

**Stage 2, seed A**

| Season | Before | Line (pts / reb / ast), Game Score rank, team | After | Line, Game Score rank, team |
|---|---|---|---|---|
| 2026-27 | Shai Gilgeous-Alexander | 32.8 / 4.6 / 7.1, #2, OKC 66 wins (#1) | same |  |
| 2027-28 | Shai Gilgeous-Alexander | 33.1 / 5.3 / 7.0, #1, OKC 69 wins (#2) | same |  |
| 2028-29 | Shai Gilgeous-Alexander | 33.4 / 5.1 / 7.0, #1, OKC 59 wins (#2) | same |  |
| 2029-30 | Luka Dončić | 29.0 / 6.3 / 8.3, #2, LAL 55 wins (#4) | same |  |
| 2030-31 | Shai Gilgeous-Alexander | 31.8 / 4.7 / 6.4, #1, OKC 54 wins (#3) | same |  |
| 2031-32 | Cameron Boozer | 31.3 / 8.8 / 6.3, #1, MEM 70 wins (#1) | same |  |
| 2032-33 | Luka Dončić | 26.3 / 5.8 / 8.5, #1, LAL 56 wins (#3) | same |  |
| 2033-34 | Luka Dončić | 25.4 / 6.1 / 8.7, #2, LAL 52 wins (#6) | same |  |
| 2034-35 | Luka Dončić | 24.6 / 5.2 / 8.8, #1, LAL 60 wins (#2) | **Beckham Black** | 24.7 / 4.2 / 6.8, #4, ATL 63 wins (#1) |
| 2035-36 | Cooper Flagg | 28.4 / 10.4 / 5.6, #1, DAL 59 wins (#2) | same |  |

**Stage 2, seed B**

| Season | Before | Line (pts / reb / ast), Game Score rank, team | After | Line, Game Score rank, team |
|---|---|---|---|---|
| 2026-27 | Shai Gilgeous-Alexander | 33.6 / 4.4 / 6.4, #1, OKC 77 wins (#1) | same |  |
| 2027-28 | Nikola Jokić | 27.6 / 12.6 / 8.7, #1, DEN 47 wins (#8) | **Victor Wembanyama** | 27.6 / 11.3 / 4.4, #2, SAS 61 wins (#2) |
| 2028-29 | Luka Dončić | 32.8 / 6.9 / 8.1, #1, LAL 55 wins (#3) | same |  |
| 2029-30 | Victor Wembanyama | 31.0 / 13.7 / 4.4, #1, SAS 66 wins (#1) | same |  |
| 2030-31 | Jalen Johnson | 22.1 / 8.8 / 6.7, #1, ATL 59 wins (#1) | same |  |
| 2031-32 | Cooper Flagg | 24.6 / 9.9 / 6.5, #1, DAL 43 wins (#12) | same |  |
| 2032-33 | Cayden Daughtry | 29.9 / 4.8 / 6.1, #1, POR 59 wins (#3) | same |  |
| 2033-34 | Cayden Daughtry | 29.1 / 4.0 / 6.4, #1, POR 60 wins (#2) | same |  |
| 2034-35 | Cayden Daughtry | 31.0 / 4.5 / 6.4, #2, POR 62 wins (#2) | **Victor Wembanyama** | 28.3 / 13.1 / 3.9, #1, SAS 53 wins (#6) |
| 2035-36 | Victor Wembanyama | 27.8 / 11.3 / 3.9, #1, SAS 57 wins (#5) | same |  |

**Old run (today's engine, 2026-11-29)**

| Season | Before | Line (pts / reb / ast), Game Score rank, team | After | Line, Game Score rank, team |
|---|---|---|---|---|
| 2026-27 | Shai Gilgeous-Alexander | 29.9 / 4.2 / 7.9, #2, OKC 71 wins (#1) | same |  |
| 2027-28 | Nikola Jokić | 29.4 / 12.7 / 9.8, #1, DEN 48 wins (#5) | same |  |
| 2028-29 | Nikola Jokić | 28.1 / 12.3 / 10.6, #1, DEN 52 wins (#3) | same |  |
| 2029-30 | Nikola Jokić | 24.5 / 11.4 / 9.5, #1, DEN 40 wins (#18) | **Cade Cunningham** | 23.9 / 6.3 / 9.5, #4, DET 58 wins (#2) |
| 2030-31 | Shai Gilgeous-Alexander | 30.8 / 4.9 / 7.5, #1, OKC 56 wins (#3) | same |  |
| 2031-32 | Nikola Jokić | 23.3 / 10.8 / 8.6, #1, DEN 36 wins (#20) | **Donovan Mitchell** | 22.2 / 4.8 / 7.2, #5, CLE 60 wins (#4) |
| 2032-33 | Victor Wembanyama | 28.6 / 10.0 / 4.4, #1, SAS 58 wins (#2) | same |  |
| 2033-34 | Darryn Peterson | 27.4 / 6.8 / 4.0, #2, UTA 54 wins (#4) | **Dylan Harper** | 21.5 / 6.3 / 7.7, #1, BOS 57 wins (#2) |
| 2034-35 | Shai Gilgeous-Alexander | 23.2 / 4.1 / 7.7, #1, OKC 51 wins (#7) | same |  |
| 2035-36 | Cooper Flagg | 27.4 / 9.0 / 7.0, #1, DAL 51 wins (#5) | same |  |

How to read it:
- Dončić (seed A) keeps 2032-33 and 2033-34: he was the top or second producer among eligible players on a top-six team,
  which real voters reward. The third straight goes to the best player on the best team. His wins come mostly from a
  league short of stars in later seasons (the star-lines fix), not from the vote.
- Jalen Johnson (seed B, 2030-31) stays: he led eligible players in Game Score (21.3) on the best team; the scorers ahead
  of him were on 32- to 43-win teams or missed the 65-game rule.
- After: every winner is top five in Game Score among eligible players and all but one play for a top-six team (Flagg,
  43 wins, led by 3.1 Game Score).
- Re-scored without re-running: box scores give the totals and records; the run's seed gives the small random term. The
  saves did not keep each season's ratings, which the new vote does not use.

## 3. Tests and checks

- New: `tests/test_mvp_vote.py` (7), one test in `tests/test_season_slides.py`, two in `tests/test_star_injuries.py`.
- Quick suite (laptop, two workers): 2,990 tests, 0 failures, 80 skipped; full suite on GitHub Actions after merging main (commit `f6907805`, run 46786225566): 3,192 tests and 75 browser test files, 0 failures. (An Azure
  run of it lost one of two workers to memory on the 16 GB machine; its other half passed.)
- Scorecards: no game result changes from the main checkout (the vote runs after the season; the injury fix only changes
  runs from worktrees), so neither the betting-odds test nor the calibration report needs a rerun.

## Resume state
- 2026-12-01: done, at review. Commits on `claude/s2-mvp-injuries-025e27`. Not merged.
- The games-lost follow-up was a counting mismatch (INJURY-LENGTHS); nothing to fix.
- `probe_inj/` and `output/inj/` in the worktree are the throwaway probe and its results (not committed). Scratch
  scripts (session scratchpad): mvp_agg.py, mvp_rescore.py, inj_target.py, inj_rate.py, inj_bands.py.
