# TALENT-FLOW-1202: players in limbo and the league tightening over seasons

Progress: 7/7 - done, at review

Owner: Claude Code (side session, branch `claude/nostalgic-proskuriakova-25af58`). Started 2026-12-02.

## TL;DR

- **"Limbo" players weren't lost.** All 83 on a new save's first day are two-way players; the season audit didn't
  know two-way contracts exist. Audit fixed; it now finds 0. But a real problem sat next to it: **10-19 rotation-level
  players a season signed a training-camp deal, were cut at the October deadline (only a team's top-7 camp signee was
  kept) and stayed unsigned all season** (Goga Bitadze, Joan Beringer, Jonathan Isaac...). Fixed: a camp signee who is
  rotation-level and better than a teammate now competes for a roster spot. On four-season Azure runs of two seeds, those
  left unsigned all season fell from 10-19 a season to 1-5, rosters still 14-15.
- **The league tightening is mostly the league settling to a normal level.** The game starts from 2025-26, the most
  spread-out real season of the last 14 (gap between teams 6.1 points; real 2013-2026 average 4.8). Seasons two to four
  in the game average about 4.8. Talent still turns into wins at the same rate every season; no rule hands talent back
  to bad teams. Each summer pulls teams about 10% toward the middle, mostly through free agency, then the draft.
- **Found a save bug that inflated players:** opening the Social tab (narrative is on by default) re-added all archived
  development to players' ratings each time it saved: a season-three player went from +1.4 to +3.1 to +4.8. Fixed.
  The user's current playtest save may already carry inflated players if the Social tab was opened.

## 1. Players in limbo

**Who they were.** On a new save's first day the soak audit reported 83 "active players neither rostered, free agents,
retired, nor unsigned draft rights". Every one of them is a two-way player: the real 2026-27 opening-night two-ways the
game seeds (FA-REAL slice 4). They sit in the save's two-way book, not on the 15-man roster, and the game itself already
counts them as placed (`save.repair_unpooled_unrostered_players`). The audit (`scripts/ten_season_soak.py`) didn't.
It now counts two-way contracts, two-way qualifying offers and players on waivers as placed (`unplaced_player_ids`).
In every snapshot of two four-season Stage 2 runs (first day, each April, each October) nobody is left unplaced.

**Good players left unsigned.** "Rotation-level" here = among the league's best 300 by the game's own value (30 teams
x 10). Counted each April (who sat unsigned the whole season) on the two four-season runs from S2-SQUEEZED-LEAGUE
(`output/s2-squeezed/runs/sq-part2-a/b` in the main checkout):

| Season | Rotation-level players unsigned all season (run A / B) | Of those: camp deal, cut in October |
|---|---:|---:|
| 2026-27 | 11 / 12 | 0 / 0 (the rest: real players the starting data lists as free agents, e.g. Lonzo Ball, D'Angelo Russell) |
| 2027-28 | 10 / 14 | 10 / 12 |
| 2028-29 | 13 / 13 | 12 / 10 |
| 2029-30 | 21 / 14 | 19 / 13 |

By October (before the cut) only 0-6 rotation-level players are unsigned, mostly 34-35-year-olds or players just
above the line; overseas departures above the line: 0-2 a summer (Luka Garza, Josh Green, Thomas Bryant...).

**Why the camp path.** Camp invitations (July 16 onward) are meant for fringe players ("a rotation player waits for a
real offer"), but the check uses a free agent's projected minutes, which is often stale (an injury day reads 0), so
rotation-level players who are still unsigned in mid-July take camp deals. At the cut-down only a team's top-7 camp
signee survives. Replaying the October 2029 cut-down on run A: 19 rotation-level camp signees ranked 9th-15th on their
teams by the team's own keep-or-cut score, most of them above several teammates who stayed (Bitadze 10th of 19 at
Houston, Beringer 10th of 18 at the Lakers). After clearing waivers, the in-season market rarely signs anyone onto a
full roster (it needs a big upgrade over the man it would cut).

**Fix** (`camp.ai_cutdown`, `camp.camp_deals_worth_a_place`, `RULES["rotation_line_players"]`): a camp signee who is
rotation-level and whom the team's keep-or-cut score rates above at least one teammate on a standard deal is not waived
first; he competes for the 15 places with everyone else and the weakest players go. Fringe camp deals keep the
evidence's rule (real camp deals made an opening roster 0-1 times a year). The money nets out: the camp salary was
already on the books, and a waived teammate's guarantee stays as dead money either way. Result on the Azure runs: see
section 4.

**Not changed (minor):** the real free agents in the starting data (19 rotation-level on day one) are only looked at
again the next summer, because the in-season market considers players waived during the season. Realistic enough.

## 2. Why the league tightens

### Measured

`scripts/research/talent_flow.py` (snapshots each April and October; each team's top ten by value on a typical
rotation's minutes) and `scripts/research/talent_pay.py` (each team's value as its coach actually played it, against
its least-squares margin from that season's games). Value = the engine's fitted impact per 100 possessions from
current ratings, analysts' pull off. Brooklyn (the empty user chair) left out.

| Season | Run | Gap between teams in games | Talent as deployed: spread | Margin per point of talent | Talent vs results (correlation) |
|---|---|---:|---:|---:|---:|
| 2026-27 | A / B | 5.10 / 5.44 | 2.70 / 2.59 | 1.72 / 1.94 | 0.91 / 0.92 |
| 2027-28 | A / B | 5.66 / 4.84 | 2.53 / 2.47 | 1.84 / 1.63 | 0.82 / 0.83 |
| 2028-29 | A / B | 4.39 / 4.47 | 1.87 / 2.11 | 1.92 / 1.44 | 0.82 / 0.68 |
| 2029-30 | A / B | 4.85 / 4.90 | 2.11 / 2.36 | 1.88 / 1.67 | 0.82 / 0.80 |
| Real 2025-26 | | 6.11 | | | |
| Real 2012-13 to 2025-26 | | average 4.82 (range 3.95-6.11) | | | |

Real numbers: `data/research/real_team_srs_2013_2026.csv` (Basketball-Reference team margins, all 30 teams, 14
seasons). Real year to year, a team keeps about 0.59 of its margin edge, and new variety (about 4.0 points) keeps the
spread level.

Reading it:
1. **Talent still pays the same.** Each point of deployed talent is worth about 1.7-1.9 points of margin in every
   season (run B dips in 2028-29). The engine isn't flattening good teams; the spread of talent itself shrinks
   somewhat (2.6-2.7 to 1.9-2.4 as deployed), and margins follow.
2. **Where the game settles is the real league's normal.** 2025-26 was the most spread-out real season in 14
   (6.1; the real bottom tanked hard). The game's seasons two to four sit at 4.4-5.7, average 4.8, the same as the
   real 14-season average. The "5.5 to 4.4" in S2-SQUEEZED-LEAGUE is that settling plus one low season (real 2022-23
   was 3.95).

### Where talent comes and goes

Each team's change between snapshots split into channels by replaying the moves one channel at a time; the slope is the
change per point of starting talent above average (negative = takes from the strong, gives to the weak). Pooled over
both runs:

| Channel | Summer: slope | Summer: best 8 / worst 8 teams | Season: slope |
|---|---:|---:|---:|
| Signed in free agency | -0.040 | +0.36 / +0.58 | -0.004 |
| Left in free agency | -0.012 | -0.67 / -0.51 | +0.001 |
| Drafted rookies and new players | -0.022 | +0.20 / +0.33 | - |
| Traded for / traded away | -0.016 / +0.009 | +0.40 / +0.43, -0.33 / -0.30 | -0.017 / +0.006 |
| Aging (30 and over) / retirement | -0.008 / -0.007 | -0.18 / -0.10 | -0.008 |
| Development (24 and under) | 0.000 | +0.28 / +0.33 | -0.013 |
| **All channels** | **-0.098** | | **-0.037** |

So a team keeps about 87% of its edge over a year (real results keep about 59%, but that includes luck). No channel
is out of line: free agency is the biggest pull (worse teams have room and add a bit more), the draft helps the worst
teams most, trades are close to even, and contenders age. This matches what the user described liking (the bottom
tanks less, the top can't separate as much), and nothing here is a rule handing talent back for no reason. **Not
tuned.**

### Worth a follow-up (not changed here)

**New players' value may be worth less on the court (weak evidence).** Splitting each team's deployed value: real players'
first-day value is worth 1.78 points of margin per point; the value drafted and made-up players have when they enter
is worth 0.76; later development 1.31 (25 and under) and 2.14 (over 25). New players hold about 19% of minutes by
seasons two to four, so a growing share of every team's value turns into less difference on the court. Either the
value formula overrates new players' input mixes or Stage 2 plays them flatter; it's Track B work and touches the
team-strength and ratings chats (note left for them). Not a market rule, so not changed here. **Caveat:** on today's
code with the fixes (section 4) the same split gives 1.41 and 1.20 for new players, so this is noisy; worth a longer
run before acting.

## 3. The save bug (development counted again)

`load_save(path, include_history=True)` puts archived development events back in the save, although they are
already folded into the running development totals. The Social tab (`save.social_feed_view`, narrative on by default)
loads that way and writes the save back when it adds posts; each write re-added every archived event to the totals.
On a copy of a season-three save: Will Riley +1.43 -> +3.10 after one write -> +4.78 after two. Fixed in
`history_store.archive_save_history`: only events never archived before add to the totals. Test:
`tests/test_history_development_totals.py` (fails without the fix). This also misled my first measurement (I loaded
saves with history); all numbers above use the game's own loading.

## 4. Azure runs with the fixes

Four Stage 2 seasons per seed on today's code with both fixes (`scripts/research/talent_flow.py run`; seeds
20261201 = B and 20261126 = A; Brooklyn the empty chair). Summaries in the worktree's `output/tf/<seed>/flow`
(report.md, pay.md, snapshot cache).

**Seed B** (job `tf1202-b2`), against the same seed before the fix:

| Season | Rotation-level players unsigned all season, before / after | Of those, camp deal cut in October, before / after | Gap between teams in games, before / after |
|---|---:|---:|---:|
| 2026-27 | 12 / 15 | 0 / 0 | 5.44 / 5.13 |
| 2027-28 | 14 / 9 | 12 / 5 | 4.84 / 4.50 |
| 2028-29 | 13 / 2 | 10 / 1 | 4.47 / 4.42 |
| 2029-30 | 14 / 4 | 13 / 2 | 4.90 / 4.37 |

**Seed A** (job `tf1202-a`), against the same seed before the fix:

| Season | Rotation-level players unsigned all season, before / after | Of those, camp deal cut in October, before / after | Gap between teams in games, before / after |
|---|---:|---:|---:|
| 2026-27 | 11 / 10 | 0 / 0 | 5.10 / 5.50 |
| 2027-28 | 10 / 4 | 10 / 3 | 5.66 / 5.51 |
| 2028-29 | 13 / 6 | 12 / 5 | 4.39 / 3.95 |
| 2029-30 | 21 / 5 | 19 / 3 | 4.85 / 4.42 |

Both seeds: rotation-level players left unsigned all season through a camp cut fell from 10-19 a season to 1-5.
Season one's unsigned are the real free agents from the starting data (no camp cut is involved; unchanged). The few
camp players still cut are just above the line (ranked about 220-290) and rated by their own team below every
teammate. Rosters during the season are 14-15 for every team, as before. No one is in limbo at any snapshot.
Talent keeps paying the same (1.6-1.9 points of margin per point as deployed; correlation 0.78-0.92). The gap between
teams in seasons two to four averages 4.6 (seed A) and 4.4 (seed B), against 5.0 and 4.7 in the earlier runs of the same
seeds. Those earlier runs were on Dec 1 code, before several merges, so these runs can't separate the camp fix from the
merges (a cleaner test would be the same code with the fix switched off: two more Azure runs). The fix adds about 10-15
players near the rotation line to random teams' benches, which shouldn't pull teams together, and every season stays
inside the real range (3.95-6.11). Pull toward the middle: summer -0.11 (A) / -0.13 (B), mostly free-agent signings;
in season -0.05 / -0.01. Talent keeps paying 1.6-1.9 points of margin per point as deployed in both seeds. New players'
value pays 1.41 (A) and 1.20 (B) per point here, against 0.76 in the earlier runs: that follow-up finding is noisy and
needs more seasons before anyone acts on it.

## Overlaps with other chats today

- **Team strength (team-strength-1202):** new players' value pays about half on the court (section 2); a strength
  estimate built on value will overrate teams leaning on rookies and made-up players.
- **Ratings at the base (ratings-base-1202):** measured with the analysts' pull off, which matches that chat removing
  it. The save bug inflated development in any save whose Social tab was opened: worth knowing when judging ratings in
  playtest saves.
- **Speed:** the cut-down change adds one league-wide value pass a season (negligible).

## Files

- `src/nba_gm_data/camp.py`: `rotation_line`, `camp_deals_worth_a_place`, `ai_cutdown`, `RULES["rotation_line_players"]`.
- `src/nba_gm_data/history_store.py`: `_archived_record_ids`, `archive_save_history`.
- `scripts/ten_season_soak.py`: `unplaced_player_ids`.
- `scripts/research/talent_flow.py` (report / run), `scripts/research/talent_pay.py`;
  `data/research/real_team_srs_2013_2026.csv`.
- Tests: `tests/test_camp_rotation_cutdown.py` (3), `tests/test_history_development_totals.py` (1),
  `tests/test_soak_runner.py` (1 added).

## Tests

- Focused: the three new test files, `tests.test_roster_edge`, `tests.test_roster_edge_league`,
  `tests.test_departure_reasons_camp_sign_and_trade`, `tests.test_offseason_calendar`, `tests.test_save_persistence`,
  `tests.test_save_recovery`, `tests.test_development_coverage`: all pass.
- **Full suite on GitHub Actions** (run `talent-flow-1202`, commit 07e10740): 3,397 Python tests, 0 failures, 0 errors,
  86 skipped (the usual local-only files); 77 browser test files, 0 failed. Result in `output/gh-suite/talent-flow-1202.md`.

## Resume state

- Commits on the branch: b7d8fbc0 (audit, cut-down, scripts), b2885bf5 (save bug).
- Azure jobs `tf1202-a/b` launched from the worktree at b7d8fbc0's code (the save fix doesn't affect season runs);
  they fetch `output/tf/a|b/flow` (report.md, pay.md, snapshot cache, games, soak audit).
- Full suite passed. Run B's first try (`tf1202-b`) lost its machine to another chat's job ending; relaunched as `tf1202-b2`.
- Both runs read (section 4). Board row at review. Done.
