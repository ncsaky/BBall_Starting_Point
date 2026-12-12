# AGING-CURVE-CHECK: do players improve too much in their 30s?

Progress: 6/6 - done; at review (commit on `claude/unruffled-kalam-db9db0`, not pushed or merged)

Owner: Claude (side session of the 2026-12-11 coordinator, worktree `unruffled-kalam-db9db0`). Trigger: in the user's
save Julius Randle rose from 31 to 33 and made All-NBA First Team at 33 (found by ALL-NBA-AND-MAX).

## TL;DR
- **The aging curve itself is right.** In played seasons the typical player loses about half an overall point a season
  at 30-32 and well over a point at 33-35, close to real players (Basketball Index). Nobody aged 30+ gained 3 overall
  points in a season (0 of 208). The game has *fewer* thirty-something risers than real life, not more.
- **Randle's rise was a bug in the good-year/bad-year luck, not aging.** The luck formula takes back part of the last
  two seasons' luck so it fades. At the start of a save it also took back luck for 2024-25 and 2025-26, seasons never
  played in the game. Randle's two made-up seasons were both the worst possible draw, so the game gave him a two-year
  "bounce back" from slumps that never happened: about 3.5 overall points. Without it he would be about 77.3 (around
  165th) in the user's save instead of 80.8 (66th), a small decline from 78.0 at 31, as real players his age show.
- **Fixed** (`health.py`): only seasons a player actually spent in the game are taken back. It changes the first two
  seasons of every new save and nothing after. Two-season changes for players aged 30+: before, 3 of 140 gained 2+
  points (Pascal Siakam +5.0 at 32); after, none. Average aging unchanged. No ratings were edited.

## What I measured

All numbers are the overall rating the user sees (3 overall points = 1 point of the engine's player value, which is on
Basketball Index's LEBRON scale). Sources: the coordinator's three-season baseline (`output/evening-base/before`,
seed 20261126, the Brooklyn hands-off run; snapshots each October 2026-2029) and a copy of the user's save
(`was_565705397`, October 2028). Players on a roster at both ends.

### One played season, baseline (three seasons pooled)

| Ages | Players | Median change | Worst tenth / best tenth | Gained 3+ |
|---|---:|---:|---|---:|
| 25-27 | 362 | 0.0 | -0.8 / +1.1 | 1 |
| 28-29 | 176 | 0.0 | -1.0 / +0.6 | 1 |
| 30-32 | 141 | -0.4 | -1.7 / +0.6 | 0 |
| 33-35 | 48 | -1.3 | -2.5 / +0.4 | 0 |
| 36+ | 19 | -2.0 | -3.3 / -1.2 | 0 |

By single age: 29 -0.1, 30 -0.4, 31 -0.4, 32 -0.7, 33 -1.2, 34 -1.3, 35 -1.8, 36 -1.7 (medians). Players with 20+
projected minutes look the same (30-32: -0.4; 33-35: -1.35).

### Against real players

Real changes per season from Basketball Index (LEBRON, players with 1,000+ minutes in both seasons, 2010-2026;
`data/research/development_evidence.json`), converted to overall points (x3):

| Ages | Real median | Real worst tenth / best tenth | Game median (played) |
|---|---:|---|---:|
| 30-32 | -0.65 | -5.6 / +4.5 | -0.4 |
| 33-35 | -1.57 | -5.8 / +3.5 | -1.3 |
| 36-39 | -1.46 | -6.5 / +2.3 | -2.0 |

- **Average aging:** close. The game is a touch gentler at 30-35 (by about a quarter of an overall point a season) and a little steeper at 36+, inside one
  seed's noise; DEV-CURVE fitted this curve to the same evidence and it measured on target in five seasons. Not changed.
- **Spread:** real season-to-season changes are much wider, partly because a single season's LEBRON is noisy (the
  user chose, 2026-11-19, to give players about two-thirds of the real swing; in the 30s the game ends up narrower
  still). More than one real player in ten aged 30-32 gains 1.5+ LEBRON points (4.5 overall) in a season; in the game
  none gained 3 overall points. So the game does not let 30-somethings improve too much.
- **What a real 32-year-old keeps:** about 99% of his overall from one season to the next (a 78 becomes about 77.4);
  at 34, about 98%. The game: 32-year-olds -0.7, 34-year-olds -1.3, about the same.

### Two seasons, the user's case (2026 to 2028)

| Ages | Baseline median (best tenth) | User's save median (best tenth) |
|---|---|---|
| 30-32 | -1.6 (+1.0) | -0.95 (+0.9) |
| 33-35 | -2.6 (+0.1) | -2.75 (-1.0) |

Biggest two-season risers aged 30+ in the user's save: **Julius Randle 78.0 → 80.8 (+2.8, the most in the league)**,
Myles Turner +2.1, Dillon Brooks +2.0, Jalen Brunson +0.9. In the baseline (a different seed) Randle went 78.0 → 78.0 →
75.2 → 74.0. The biggest one-season riser aged 30+ in the baseline was Kris Dunn, +2.6 at 33.

Randle's "116th to 48th" in the All-NBA note was on the AI's hidden rating scale, which is matched rank for rank to an
older scale and stretches moves in the crowded middle of the league. On the overall the user sees he went from 117th
to 66th: +2.8 points crosses about 50 players there.

## The cause

Every season each player draws a good-or-bad year (`health._development_season_form`, one draw per player per season,
the same for all his skills). The formula adds this season's draw and takes back 0.65 of last season's and 0.35 of the
season before (`monthly_trait_delta`), so luck fades and a career returns to its age curve.

At the start of a save it also took back the draws for 2024-25 and 2025-26. Those seasons were never played in the game,
and opening ratings come from real multi-season evidence, so those draws were never added. Taking them back moved each
real player's level for good, by a random amount. Over a career the swings add up to this season's draw plus 0.35 of
last season's, *minus* the two phantom draws: a permanent shift about as large as a whole season's luck.

Randle in the user's save (seed 565705397): phantom draws -2.8 and -2.5 (both cut to the floor of -2.5), the largest
phantom bounce-back of the 691 players. His own draws in the save were ordinary (+0.27, +0.98). His yearly luck was
+2.77 and +1.68 draws instead of +0.27 and +0.81: about +8.5 hidden points on each fully weighted skill over the 20
months it covered, against a normal two-year decline of about -5. His development totals in the save are +6 to +9 on
most skills; in the baseline they are -4 to -7.

It is symmetric (as many players got a phantom slump as a phantom boost), so it never showed in the average curve. It
only widened the spread in the first two seasons, which is when one 31-year-old could jump.

## The fix

`health.development_season_form_change(seed, player, season)`: the draw for this season, less 0.65 and 0.35 of the two
before, counting only seasons from the player's first season in the game (`development_form_first_season`: 2026-27 for
real players, the draft year for drafted players and made-up draftees, the same rule the game uses for ages). The draws
themselves are unchanged. From a save's third season on, every player's development is exactly as before.

## Before and after (development only, no games, two seeds)

`scripts/research/dev_curve_talent.py`, four seasons, real players with 20+ projected minutes. Cloud season runs were
not possible: the cloud pool was at CA$72.66 of its CA$75 monthly cap.

| | Before | After |
|---|---|---|
| Two seasons, aged 30+: gained 3+ / gained 2+ | 1 / 3 of 140 | 0 / 0 of 140 |
| Two seasons, 30-32: median (worst tenth / best tenth) | -1.35 (-4.1 / +1.1) | -1.6 (-3.2 / +0.45) |
| Two seasons, 33-35 | -2.7 (-5.4 / -1.1) | -2.65 (-4.6 / -1.4) |
| One season, whole league, 2026-27 (worst / best tenth) | -1.7 / +2.05 | -1.5 / +1.8 |
| One season, 2028-29 and 2029-30 | unchanged | unchanged |

Biggest two-season risers aged 30+ before: Pascal Siakam +5.0 (32), Derrick White +2.7, Bobby Portis +2.0. After:
Randle +1.7 (seed 2, ordinary good luck), Cameron Johnson +1.3, Portis +1.2. Single-season risers at 30+ from the third
season on are unchanged (about 1% gain 3+, e.g. Jayson Tatum +3.8 at 30): that is ordinary luck, within the real spread.

**Randle in the user's save without the phantom bounce-back** (his development totals less the phantom part, 8 months
of 2026-27 and 12 of 2027-28): **77.3, around 165th**, instead of 80.8 (66th).

## What this changes, and what it doesn't

- **New saves:** the first two seasons' good and bad years are each player's own; nothing permanent comes from seasons
  before the save. Average aging and later seasons unchanged.
- **The user's current save** is in its third season, so the fix changes nothing in it; Randle keeps the boost already
  applied (ratings are never edited directly; old saves are not migrated).
- **Scorecards:** the betting test and the real-stat scorecard replay opening-day ratings, which development does not
  touch, so neither moves (as DEV-CURVE found).
- **Speed:** none (two extra comparisons per player-skill-month).
- **Determinism:** same random draws; outcomes in the first two seasons of a save change, on purpose.

## Tests

- New `tests/test_aging_form.py` (5 tests): first season rules (real players 2026, drafted players their draft year);
  nothing taken back for seasons before the save; luck never moves a career for good (the running sum is this
  season's draw plus 0.35 of last season's); Randle's case on the user's seed (his first season's swing is his own
  draw, about +0.9 hidden points, not about +9.3).
- Focused existing tests touching development: 226 tests in 28 modules pass (quick tier; their 18 long simulations,
  reload and parity checks, were left out). The full suite has not been run.

## Follow-ups noticed, not changed

- The game's decline at 30-35 is about a quarter of an overall point a season gentler than the real median in played seasons
  (one seed). Worth a look when DEV-CURVE is next re-measured over five seasons; not a cause of Randle's case.
- The AI's hidden rating scale (used in the All-NBA note) exaggerates moves in the middle of the league; the user sees
  the display overall. Known from RATING-STEPS.

## Files

- `src/nba_gm_data/health.py`: `FORM_FADE`, `development_form_first_season`, `development_season_form_change`;
  `monthly_trait_delta` uses them.
- `tests/test_aging_form.py` (new).
- Measurement scripts (not in the repo): shared notes folder `aging-curve-check/` (`measure.py`, `analyze.py`,
  `probe_compare.py`, `randle_counterfactual.py`).

## Resume state

- Done: measurement, cause, fix, tests, before/after probe, Randle counterfactual, report, board row, commit.
- Focused tests: 226 pass (quick tier). Full suite not run: the coordinator's pre-merge run (`gh_suite.py`).
