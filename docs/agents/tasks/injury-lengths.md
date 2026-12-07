# INJURY-LENGTHS: why long injuries looked half again too common in full careers (2026-12-01)

Progress: 6/6 - done, at review

Branch `claude/musing-boyd-988328` (worktree `lottery-event-fbea31`). Coordinator reviews and merges.

## TL;DR

- **Nothing in the game was wrong. The comparison counted two different things.** The real figures (3.7-4.0% of
  absences at 21+ games, 180-195 games lost a team) count only the games a player misses **before that season ends**.
  The game's career check counted each absence **whole**, including the next season's games when a late injury runs over
  the summer.
- **Counted the same way, the game is on target:** Stage 2 ten-season runs 4.2% / 4.5% at 21+ games and **187 / 192
  games lost a team** (real 3.8% and 187, three-season range 180-195). Injuries a team 41.6 (real 42.6).
- **No engine change, so game results, both scorecards and speed are untouched.** Added a check script that counts a
  career the real way, with tests, so the next review doesn't trip on this.

## 1. The two ways of counting

The complete public records (2023-24 to 2025-26) that the injury model is anchored to, counted both ways
(`scripts/research/injury_career_check.py --real`):

| Real records, % of absences: 1 / 2-5 / 6-10 / 11-20 / 21+ games | |
|---|---|
| This season only (the 3.7-4.0% figure; 187 games lost a team) | 47.4 / 33.3 / 9.3 / 6.2 / **3.8** |
| Whole absence (what the model's injury lengths are tuned to) | 46.8 / 32.0 / 9.0 / 6.1 / **6.1** |

- The injury model draws whole absences (a torn ligament in March is the same injury as one in November), so it is
  correctly tuned to the second row. Its draws give 5.8-5.9% at 21+ games in the careers, matching it.
- About 7% of real absences are still running at the team's last game. Those are cut short in the first row, and long
  injuries are the ones most often cut. That alone takes 21+ games from about 6% down to about 4%.
- The game's `expected_games_missed` is the whole absence. The S2-MVP-INJURIES review summed it and compared it with the
  first row.

## 2. The game counted both ways

Season-by-season, exact team schedules from each run's game file. "This season" is how the real records count.

| Run | Injuries a team | Whole: 21+ % | Whole: games lost a team | **This season: 21+ %** | **This season: games lost a team** |
|---|---:|---:|---:|---:|---:|
| Stage 2, seed A (`output/s2-ten-1201a`) | 41.6 | 5.8 | 233 | **4.2** | **187** |
| Stage 2, seed B (`output/s2-ten-1201b`) | 41.6 | 5.9 | 236 | **4.5** | **192** |
| Old engine (`ten-season-1129`, ran without the injury history file) | 37.3 | 6.0 | 213 | 4.4 | 173 |
| **Real** | 42.6 (40.5-45.6) | 6.1 | | **3.8** (3.7-4.0) | **187** (180-195) |

- Season to season the Stage 2 runs move between 167 and 215 games lost a team, around the real 180-195. Nothing grows
  over the ten seasons: season one is already the same as season ten, so the injury history building up, aging, and the
  body-part mix are not pushing lengths up.
- The lengths of each body part's injuries in the game match the model's tables (knee 9.0% at 21+ games against the
  table's 9.6%, ankle 4.9% against 4.9%). Staff and personal recovery speeds barely matter.
- The old run's low count is the missing-history problem S2-MVP-INJURIES already fixed.

## 3. The small leftover, not changed

At 21+ games the game sits 0.4-0.7 points above the real this-season count (4.2-4.5% against 3.8%), and games lost per
absence run 2-5% long (4.5-4.6 games against 4.4).

- **Where it comes from.** To recover the whole length of an absence still running at season's end, the model's builder
  assumes it would have lasted as long as similar absences that weren't cut off. Some late-season absences are teams out
  of the race shutting a player down, which would not have run long. Cut back at each real absence's season end, the
  model's tuned lengths give 4.3% at 21+ and 4.54 games an absence: the same as the game.
- **Why not changed.** The evidence for a lower target is mixed. Absences that start with 21+ games left (fully seen, no
  guessing) show 5.5% at 21+, against 6.1% from the full estimate, but within that group the later ones really are
  longer (6.4% for those starting with 21-41 games left, 4.9% for 42+). The game's 5.9% sits between the two, and games
  lost a team are already in the real range. Changing the model would move game results for a gain inside the
  season-to-season spread.
- **If it ever matters:** in `scripts/build_injury_model.py` `correct_recovery_lengths`, take each group's length mix
  from absences that start 21+ games before the season's end instead of Kaplan-Meier over all of them. Expected effect:
  21+ about 5.3% whole and 3.9% this season, games lost about 3% lower.

## 4. What changed

- New: `scripts/research/injury_career_check.py`. Counts a career save's injuries both ways (whole absence and this
  season only) by season, with exact team schedules from the run's `games.jsonl.gz` (or a date estimate without it);
  `--real` prints the public records both ways.
  ```sh
  PYTHONPATH=src .venv/bin/python scripts/research/injury_career_check.py output/s2-ten-1201a/saves/s2ms_stage2.json \
      --games output/s2-ten-1201a/games.jsonl.gz --real
  ```
- New: `tests/test_injury_career_check.py` (7 tests): games left to the season's end, an absence crossing the season
  end counted whole and cut, only the game's own regular-season injuries counted, the date estimate, the band summary,
  and the real records' two counts (this season under 4.5% at 21+, whole over 5.5%).
- No engine, model or data change. No Azure run needed: the existing ten-season runs are the before and after (the
  numbers above), and both scorecards are unchanged because game results are.

## 5. Tests

- `tests.test_injury_career_check`, `tests.test_injury_anchor`, `tests.test_star_injuries`: 19 tests OK.
- Quick suite and full suite not run: no game code changed.

## 6. Note for the coordinator

- The S2-MVP-INJURIES report (branch `claude/s2-mvp-injuries-025e27`, not merged) says "Not fixed here: games lost run
  about a quarter high" with 5.8-6.0% at 21+ games. Those were whole-absence counts against a this-season reference.
  Worth a one-line correction pointing here when that branch is merged.
