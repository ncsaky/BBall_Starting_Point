# TEAM-STRENGTH-1202: the computer teams' sense of team strength from what Stage 2 plays, injuries counted

Progress: 7/7 - done, ready for the coordinator's review

Owner: Claude (side session, branch `claude/jovial-moser-a8f35c`). Coordinator reviews and merges.
User approval: answer 8 in `docs/agents/tasks/overnight-questions-2026-12-02.md`.

## TL;DR

1. In Stage 2 saves the computer teams now judge team strength by what Stage 2 plays: each player's value is fitted to
   22,000 Stage 2 games, the team is rated on the minutes its coach is actually playing, and injured players count
   only for the part of the season they are expected to play (Porziņģis, out for the season, counts as zero).
2. It predicts how Stage 2 teams then do clearly better than today's blend (two four-season runs, 232 team-seasons:
   correlation 0.78 against 0.72 at opening night, 0.75 against 0.67 in December, 0.66 against 0.56 in February; about
   a win less of average miss each time), and real 2025-26 results better when rated on who actually played (0.92
   against 0.90). Few labels change (9 of 232 opening nights); the ones that do were right (Boston up, Minnesota down).
3. Golden State: 6th -> 17th at opening night (they went 21-61 and 37-45 in the two runs). The Knicks stay about 15th
   and "exiting": Stage 2 doesn't play them as a top-ten team either (30-52 and 34-48 in the two runs).

## What changed (Stage 2 saves on the 94-input ratings only)

- **Player value** (`team_strength.player_value`): his Stage 2 margin per 48 minutes = 1.40 x the card's offensive
  impact + 2.02 x its defensive impact - 0.16 per year past 30. The card impact here is read from his skills without
  the analysts' pull, since Stage 2 plays the skills. Fitted by least squares on every 2025-26 game played six times by
  Stage 2 with that night's real minutes (`scripts/research/team_strength_s2_games.py`, `team_strength_fit.py`).
  What the fit says about Stage 2: defense counts about 45% more than the card weighs it, and players past 30 play
  below their card. Other value sets tried (fit quality on Stage 2 games, team level, healthy replays of the 2026-27
  league with the game's own rotations):

  | Player value | Stage 2 healthy replays (30 teams) |
  |---|---|
  | card offense + defense, skills only, + age (chosen) | 0.938 |
  | card offense + defense, skills only | 0.920 |
  | card offense + defense with the analysts' pull | 0.892 |
  | the AI's own player value (on-court value) | 0.881 |
  | the older hand-weighted overall | 0.878 |

- **The season's strength** (`TeamStrategicState.contention_ceiling`, which labels, windows, rankings, the contend
  line, signing posture and the draft read): the team's coach's minutes right now (who Stage 2 will put on the floor),
  with every player out now coming back for his expected share of the rest of the season (return date to mid-June; out
  for the season = 0; in the summer the coming season counts) at his minutes in the AI's healthy rotation.
- **A trade's effect** (`trade_roster.roster_projection`) and a key player's worth to the season forecast
  (`coach_review`): the AI's planned healthy rotation, rated the new way. The trade code's own injury rules (cover for
  an injured starter, an injured incoming player counting for part of the season) are unchanged on top.
- **Scale:** placed on the old scale (an average team 67.6, the old spread), so every fixed line the AI uses (contender
  and playoff lines, the contend line, contender shares) keeps its meaning.
- Unchanged: first-engine saves and saves on the older ratings (old blend); AI acceptance rules; ratings; LeBron's
  exception. `NBA_GM_OLD_TEAM_STRENGTH=1` switches Stage 2 saves back to the old blend for comparison runs.

## Checks

### Stage 2 seasons (the main test; not used in the fit)

Two hands-off four-season runs on today's code (`scripts/research/team_strength_census.py`, seeds 20261202 and
20261203; league copies at opening night, Dec 20 and Feb 10 of each season). Both estimates computed on each copy;
compared with each team's point margin over the rest of that regular season (`team_strength_check.py`; the run's own
hands-off team left out). Miss = average miss after the best straight line, in wins over 82.

| Checkpoint | team-seasons | today's r | new r | today's miss | new miss |
|---|---:|---:|---:|---:|---:|
| Opening night | 232 | 0.717 | 0.779 | 7.2 | 6.6 |
| Dec 20 | 232 | 0.673 | 0.749 | 8.3 | 7.5 |
| Feb 10 | 232 | 0.557 | 0.664 | 11.2 | 10.1 |

Each seed alone shows the same (seed A opening 0.69 -> 0.78, seed B 0.75 -> 0.78).

### Real 2025-26 results

| Test | today's r / miss (points) | new r / miss |
|---|---|---|
| Each 2025-26 team rated on the players who actually played, at their real minutes | 0.898 / 2.21 | 0.923 / 1.90 |
| The earlier test: 2026-27 opening rosters (with this season's injuries) against 2025-26 margins | 0.792 / 3.18 | 0.779 / 3.08 |

The second test is the one behind the earlier 0.79. It compares this season's rosters, injuries included, with last
season's results, so counting this season's injuries (Porziņģis, Butler, DiVincenzo) can only cost: the new estimate
rated healthy scores 0.759 there. On it the new estimate misses less but correlates a little lower. On the first test,
which rates the same thing the AI rates (who will play and how much), it is better on both counts.

### Teams at opening night 2026-27

| Team | today's rank, label | new rank, label | Stage 2 seasons (two runs) |
|---|---|---|---|
| Golden State | 6th, exiting | 17th, exiting | 21-61, 37-45 |
| Knicks | 14th, exiting | 15th, exiting | 30-52, 34-48 |
| Boston | 8th, exiting | 3rd, peak | 55 and 63 wins |
| Minnesota | 5th, peak | 11th, exiting | 37 and 48 wins |
| LA Lakers | 11th | 6th | |
| Charlotte | 19th | 23rd | |

Labels changed at opening night: 9 of 232 team-seasons (exiting -> peak 3, peak -> exiting 2, peak -> entering 2,
exiting -> entering 1, rebuilding -> entering 1).

The Knicks: Stage 2's healthy replays of the opening league (six times each) put them 10th (+2.2 a game), the new
estimate 14th-15th; summing player values misses them by about two points (a team effect Stage 2 has that a player sum
does not catch). In the two hands-off runs they finished well below both.

### Speed

A month of play (Nov 1-30, fresh save, 213 games, Azure 4-core machine, `scripts/season_month_probe.py`), old blend
against the new estimate, twice each: 46.2 / 46.9 s against 50.4 / 50.4 s (with the value cache; 51.6 / 51.7 s
before it). The difference is not the strength code: profiled, building the AI's league picture costs the same per
build (0.62 s against 0.65 s), and on the laptop it is faster (0.26 s against 0.34-0.40 s: the new rating is a sum over
ten players instead of the old feature blend). The extra seconds are different AI decisions that month on this seed:
one AI trade that forced a roster cut and a waiver claim, about 40% more buyer package searches (189 -> 265) and one
more trade offer to the user team. So no added cost per team-strength read; whether the market is busier in general is
checked in the multi-season run below.

### Multi-season Stage 2 check with the new code

Three hands-off seasons on the branch (`output/tsc-new-a`, seed 20261202, the same seed as the old-code run
`tsc-a`): no crashes; the same audit messages as the old-code run (award audit, unsigned active players: existing).

| | old code (tsc-a) | new code (tsc-new-a) |
|---|---|---|
| Trades per season | 13, 16, 13 | 12, 14, 13 |
| Champions | OKC, OKC, DET | SAS, OKC, DET |
| Labels at opening night (peak / entering / exiting / rebuilding) | 5/10/5/9, 6/11/3/9, 5/11/5/8 | 5/10/5/9, 5/12/3/9, 6/14/4/5 |
| Regular-season seconds per sim step | 94.4 | 93.8 |

Champions the next summer: San Antonio (2027) peak, 1st, then 56 wins; Oklahoma City (2028) peak, 7th, then 56
wins. On this run's own league copies the new estimate again predicts the rest of the season better (opening 0.856
against 0.805, December 0.791 against 0.764, February 0.726 against 0.676). Worth watching: in the third season five
low-ranked teams (Orlando 20th, Clippers 21st, Atlanta 22nd, Denver 23rd, Indiana 26th) read "entering" and only five
"rebuilding" (eight in the old-code run); those labels come from the window projection (young cores, picks), which
this task did not change.

### Tests

- Full suite on GitHub Actions, commit 41d5212f: 3,405 Python tests and 77 browser test files, 0 failures. (The first
  run, on 8b27fb9e, failed one test: forecast snapshots kept the whole league, so a private forecast was not freed when
  done (`test_released_fa_opportunity`); they now keep only the ratings model, the league meta and the save's engine.
  Team strengths identical before and after.)
- `tests/test_team_strength.py` (13): season shares (out for the season = 0, summer plans for the coming season),
  the season rating (out-for-season keeps the coach's minutes, a returning player takes his minutes back evenly), scale,
  first-engine saves keep the old blend, a player ruled out lowers his team, the planned rotation stays healthy,
  determinism.
- Locally, `test_foundation ... test_trade_finder_preserves_untouchables_and_bounded_multi_asset_packages` (Curry gets
  2 trade candidates) fails the same way on the code before this task (4aba5a7f); it passes on GitHub. Not caused here.

## Overlaps with other chats

- Speed chat: this changes `transactions.contention_ceiling` / `_rotation_strength` / the contention memo and adds
  `game_engine` to the two planning-save views in `save.py`; the value cache is in `team_strength.py`.
- Ratings chat: the player value calls `impact_value.predict` (skills-only, no analysts' pull); a change to the impact
  fit changes the values, and the three weights should be refitted (`team_strength_fit.py`, ~5 min of games).

## Resume state
- Commits e35a7be3, 40f499d7 (value cache), 8b27fb9e (report), 41d5212f (snapshot fix). Data: `output/ts/` (games, fit, checks), `output/tsc-a`, `output/tsc-b`
  (old-code runs with league copies), `output/tsm*` (month timings), `output/tsc-new-a` (new-code 3 seasons).
