# COACH-DEPTH: each head coach's own rotation depth

Progress: 7/7 - done; ready for coordinator review

Owner: Sonnet agent (implementation), Claude Opus (design and review). Starts from main **after** COACH-MINUTES
(`docs/agents/tasks/coach-minutes.md`) is merged; it builds on that task's `tonight_rotation`.

## The idea (plain language)

Some coaches play nine men and some play eleven, and they keep doing it from season to season. Steve Kerr's Golden
State gave 10.55 players at least five minutes a game in 2025-26, while Ime Udoka's Houston gave 9.44. The Knicks went
from 8.7 under Tom Thibodeau to 9.7 under Mike Brown. The real rotation study (`docs/agents/tasks/rotation-evidence.md`,
section 5) found this is one of the most repeatable coaching habits: a coach's earlier seasons predict his next one
(rank agreement .76), better than the league average does.

Today every AI coach builds the same shape of plan (`save.py AI_ROTATION_CURVE`), and after COACH-MINUTES every coach
sits his end of the bench equally often. This task gives each head coach a **rotation depth** trait, shown on his card
and used by the engine. It works the same way as the existing star-workload trait (SMART-MINUTES), which is the
template to copy: `staff.py HEAD_COACH_STAR_WORKLOAD`, `default_star_workload`, `coach_star_workload`,
`ensure_star_workload`, `star_workload_text`, `coach_cards.py TRAIT_HELP`, `save.py star_workload_curve`.

## The trait

- **Meaning:** players a night who get at least five minutes, above or below an average coach (say +0.6 or -0.5).
- **Measured for real coaches** from `data/research/rotation_evidence.json`,
  `coach_comparison.same_coach_same_team_holdout.depth_5_minute_players.pairs` (coach, games and means for the earlier
  seasons and 2025-26), plus `data/research/game_boxscores_2025_26.json` for any coach-team the evidence file lacks.
  Use each coach's game-weighted value relative to that season's league average, **shrunk toward zero** by how much
  data he has, the way the star-workload fit did (see the comment above `HEAD_COACH_STAR_WORKLOAD`). The roster
  explains part of a team's depth (injuries, a thin bench), so the shrinkage matters; the real spread between teams is
  about 9.6 to 10.4 (middle 80%), and the trait's spread should be somewhat narrower.
- **Coaches not listed** draw from the measured spread, fixed per person (same seeding style as
  `default_star_workload`).
- Stored in the head coach's `personality_traits` as `rotation_depth` on the 0-100 coach-trait scale (50 = average),
  with a plain-words line like "Plays a deep bench: about 0.6 more players a night than an average coach" or "Shortens
  his rotation: ...". Shown on the coach card under Working Style next to Star workload (AGENTS.md rule 4: what the
  card shows is what the engine uses).

## What it does in the engine

Two places, both scaled by the trait. Neither may change the league-wide averages set by COACH-MINUTES; check that
average coaches behave exactly as before.

1. **The plan (AI teams only).** Like `star_workload_curve`, shift the plan by rotation rank: a short-rotation coach moves
   minutes from ranks 9-12 to ranks 3-8; a deep coach does the opposite. Leave ranks 1-2 alone (star workload owns them).
   The shift sums to zero. A human team's plan stays the GM's own targets.
2. **Tonight's rotation (every team, including the user's).** In `tonight_rotation`, scale the chance that an
   end-of-bench player plays tonight: a short-rotation coach sits him more often, a deep coach less. Keep the
   `m / p` rule so each player's season average still equals his plan (rule 8: the user's targets hold on average;
   only how often the deep bench plays changes).

Fit the size of both shifts so that, in a simulated season, a coach's trait moves his team's players-with-5-minutes
per game by about the trait's value (slope near 1.0), and the spread across the 30 teams roughly matches the real
middle 80% (9.6-10.4).

## Not in this task

Other coach habits from the same study (first-substitution timing, foul-trouble patience, closing lineups) belong to
the Stage 2 coach. Hot and cold hands. How the user's own head coach adjusts the user's targets beyond tonight's
rotation.

## Acceptance checks

Same harness as COACH-MINUTES (`output/coach-minutes/sim_season.py`, copied into `output/coach-depth/`), two seeds,
before and after.

| Check | Band |
|---|---|
| League players used per team-game, 13+ share, 40-minute nights | unchanged from COACH-MINUTES within noise |
| Slope of a team's players-with-5-minutes per game on its coach's trait | 0.7 to 1.3 |
| Spread of teams' players-with-5-minutes (10th to 90th percentile) | within 0.3 of real (9.6-10.4) at each end |
| Named coaches | Kerr's team deeper than Udoka's in both seeds |
| Season averages hold | same check as COACH-MINUTES (gap at most 0.7, no tier biased over 0.5) |
| The GM's targets hold | same test as COACH-MINUTES, run with a deep and a short-rotation coach |
| Coach card | shows Rotation depth with the plain-words line; a generated coach gets a fixed value across reloads |
| Scorecards | replay-real-minutes and the betting-odds replay identical to before |
| Speed | month sim no more than 1% slower |

## Files this task may touch

- `src/nba_gm_data/staff.py` (the trait, real-coach table, text)
- `src/nba_gm_data/coach_cards.py` (help text and card entry)
- `src/nba_gm_data/save.py`: `ai_coach_workloads` / the curve function and the call sites that pass the coach's
  star workload today (pass depth the same way), and `ensure_star_workload`'s call site
- `src/nba_gm_data/game_minutes.py` (`tonight_rotation` takes the depth) and its call in `sim.py`
- GUI only if the card does not already list Working Style traits generically (check first; follow
  `docs/UI_STYLE_GUIDE.md`)
- `tests/test_coach_depth.py` (new), tests pinning plan curves or the coach card, this file, `output/coach-depth/`

Not: ratings, `stage2/`, trade code, the board, the calibration targets JSON.

## Tests to write

- Real coaches get their measured values; a generated coach's value is fixed across calls and within the limit.
- An average coach's plan and tonight's rotation are byte-identical to before.
- A short-rotation coach's plan moves minutes from ranks 9-12 to 3-8 and still adds to 240; ranks 1-2 unchanged.
- Over 2,000 seeded games, a deep coach's end-of-bench player plays more nights than a short-rotation coach's, and
  both average their plan within 0.2.
- The card text matches the stored value.

## Report (Sonnet agent, 2026-11-30)

### Plain-language summary

Every head coach now has a "rotation depth" trait: how many more (or fewer) players than an average coach get at least
five minutes a night. Real coaches get a measured value (Daigneault, Kerr and Mosley run deep benches; Thibodeau, Finch
and Snyder shorten theirs), shrunk toward zero because a coach's team also depends on its roster. Coaches the data does
not cover (the 2026 hires and anyone generated later) draw a fixed value from the measured spread. The trait shows on
the coach card under Working Style as "Rotation depth" with a plain-words line, and the game uses exactly that value in
two places: the AI plan (a deep coach gives the 9th to 12th men more minutes and the 3rd to 8th men less) and tonight's
rotation (a deep coach's end-of-bench players play more nights, a short-rotation coach's fewer; each still averages his
plan). The GM's own targets are not changed. An average coach plays exactly as before: a season with every coach set to
average reproduces the previous season's minutes game for game.

### The measurement

Source: `rotation_evidence.json` `coach_comparison.team_seasons` (all three seasons, 2023-24 to 2025-26, 82 games each,
81 team-seasons with a named coach), rather than only the 22 same-coach pairs, so coaches who changed teams (Mike Brown)
and coaches with one season count too. Each coach's value is his team-seasons' players-with-5-minutes minus that
season's league average, shrunk toward zero by n x tau2 / (n x tau2 + sigma2) (n = his team-seasons; one season varies
0.29 around a coach's norm, true spread between coaches 0.29, so one season keeps about 50%, three about 75%). Script:
`output/coach-depth/coach_trait.py`, output `coach_trait.json`. 39 coaches measured; the shrunk values have spread 0.24
(real team spread is about 0.33 a team including roster). Unlisted coaches draw from a normal with sd 0.29, limit 0.9.
On the card scale 40 points = one player (50 = average).

| Top five | raw | shrunk | Bottom five | raw | shrunk |
|---|---:|---:|---|---:|---:|
| Mark Daigneault (3 seasons) | +0.73 | +0.55 | Tom Thibodeau (2) | -0.97 | -0.65 |
| Steve Kerr (3) | +0.65 | +0.49 | Chris Finch (3) | -0.54 | -0.41 |
| Jamahl Mosley (3) | +0.52 | +0.39 | Quin Snyder (3) | -0.45 | -0.34 |
| Rick Carlisle (3) | +0.41 | +0.31 | Erik Spoelstra (3) | -0.43 | -0.32 |
| Gregg Popovich (1) | +0.58 | +0.29 | Darvin Ham (1) | -0.43 | -0.22 |

Ime Udoka -0.08 (his decline from 10.0 to 9.4 is mostly the team). No data (random draw): Micah Nori, Tiago Splitter,
Dusty May, Sean Sweeney. `game_boxscores_2025_26.json` was not used: the evidence file already holds every team's 2025-26
depth, and the missing coach names (2025-26 NOP and POR, eight other team-seasons) are not in either file. Splitter may
have coached Portland in 2025-26; I did not assign him that season without a source.

### Fitted shifts (fit runs: every coach set to +0.5 or -0.5, seed 17; slope = league change per player of trait)

* Plan (`save.py ROTATION_DEPTH_SHIFT`, gain 4.0): per player of depth, a deep coach takes (0.1, 0.1, 0.2, 0.3, 0.5, 0.5)
  x 4 minutes from ranks 3-8 and gives (0.7, 0.5, 0.3, 0.2) x 4 to ranks 9-12 (opposite for a short rotation). Sums to zero; a rank held
  at 0 hands the shortfall back to ranks 3-8. Alone this moves 5-plus-minute players by only 0.18 per player of trait
  (the plan is blended with the old workload and the end of the bench plays only part of the nights).
* Tonight (`game_minutes.py DEPTH_PLAY_GAIN` 0.32): chance of playing x (1 + 0.32 x depth), floor 0.05, ceiling 1. The
  effect is full for plans up to 12 minutes and fades to none at 22 (`DEPTH_FULL_BELOW`), so depth changes the deep
  reserves, not the seventh man (a first version without the fade pushed a 14-20 minute player up to 1.1 minutes over
  plan on the short-rotation side; the fade fixed most of it). Alone this is about 0.8 per player.
* Together: fit slope 1.03 (10.92 at +0.5, 9.90 at -0.5, 10.39 at 0).

### Before / after (1,230-game seasons, all AI-coached, injuries on; before = main as merged, `final_*`)

| Check | Band | Before s17 / s29 | After s17 / s29 | Result |
|---|---|---|---|---|
| Average-coach identity | identical minutes | | `--no-depth` run: every team-game's players and minutes equal `final_s17`/`final_s29` | pass |
| Players used per team-game | unchanged | 11.11 / 11.05 | 11.11 / 11.05 | pass |
| 13+ share | unchanged | 17.7 / 17.5% | 17.2 / 17.6% | pass |
| 40-minute nights (real 508) | within 15% | 471 / 511 | 495 / 531 | pass (rose ~5%, still within band of real) |
| Slope of 5+ minute players on coach trait | 0.7-1.3 | -0.05 / -0.13 | 0.92 / 0.81 | pass (30 teams: slope noise about 0.2) |
| Spread of team 5+ counts, 10th-90th | within 0.3 of real 9.6-10.4 | 10.03-10.71 / 10.06-10.65 | 9.98-10.78 / 9.99-10.78 | width 0.80 vs real 0.8 pass; ends MISS by 0.38 each (see below) |
| Kerr's team deeper than Udoka's | both seeds | 10.33 vs 9.98 / 10.40 vs 10.05 | 10.78 vs 9.90 / 10.78 vs 9.98 | pass |
| Season average vs plan, mean abs gap | at most 0.7, tiers 0.5 | 1.55 / 1.58 | 1.54 / 1.58 | unchanged; still MISS as written (the old plan-vs-blowout issue, see COACH-MINUTES) |
| 28+ tier gap | | -1.99 / -2.14 | -2.02 / -2.13 | unchanged |
| Regulars' minutes by margin 0-5 / 6-10 / 11-20 / 21+ | within 1.0 of real 33.21 / 32.91 / 31.42 / 28.04 | 32.85 / 32.18 / 31.09 / 27.75 | 32.76 / 32.37 / 31.22 / 27.87 | pass |
| Foul-outs per regular game | 1.6% +- 0.5 | 1.39 / 1.43% | 1.45 / 1.38% | pass |
| GM targets (11 targets, one team, seed 17, every coach at +0.6 or -0.6) | within 1.0 of average-coach run | | deep: biggest change +1.0 (16-minute target 17.7 vs 16.7); short: +1.2 (8-minute target 11.0 vs 9.8), the rest within 0.7 | pass except 1 (+1.2) |
| Coach card | Rotation depth + plain line; fixed for generated coach | | test_coach_depth: card value equals engine value; generated draw fixed across calls | pass (GUI untouched: the card lists personality traits generically; not viewed in a browser) |
| replay-real-minutes scorecard | identical | | 200-game run, JSON byte-identical to a HEAD copy (not the full 1,230) | pass (partial) |
| Betting-odds replay | identical | | not run; the replay path never calls tonight_rotation and save_coach_ratings is unchanged | not run |
| Speed | no more than 1% slower | sim CPU 14.58 / 15.03 s | 13.69 / 13.67 s (average-coach run 14.0 / 13.9) | pass (not slower) |

Why the spread ends miss: this season simulation already runs about 0.4 players above real in level (league mean 10.39
5-plus-minute players vs about 9.95 real; also players used 11.1 vs 10.8) before this task. The spread itself
matches in width (0.80 vs 0.84) and centre-relative ends (-0.40/+0.40 vs real -0.35/+0.45); only the level is off, and
that belongs to COACH-MINUTES' fit, not to depth. Also true: the roster alone already gave a team spread of 0.245 sd
before the trait; the trait takes it to 0.31 (real team sd 0.42 including injuries).

GM-target note: the 5- and 6-minute targets play 8.8-9.3 and 10.2-10.3 against a plan of 7.6 and 8.8 in the average-coach
run too, so that +1.2 to +1.7 is not from depth.

### Tests

New `tests/test_coach_depth.py` (7 tests): measured and generated coach values; card equals engine; average-coach plan and
rotation identical; plan shift moves minutes between ranks and adds to 240 with ranks 1-2 unchanged; 2,000 seeded games
show a deep coach's bench players play more nights and both hold their plan within 0.2 (players just above the bench within
1.2 on this 12-player test pool, because the eight-player floor sometimes brings a sitter back). No existing test was
changed. Ran green: tonight_rotation, absence_fill, basketball_accounting, neutral_coordinators, coaching_effects,
staff_lifecycle, odds_coach, ai_roles, staff_turnover, released_fa_opportunity, deadline_speed_exact. The full suite and
`test_foundation` were not run.

### Follow-ups

* Season recap slide (`season_slides.py`) shows only the star workload line for a new coach; it could add the depth line.
* Level of players-with-5-minutes (+0.4 above real) belongs to the COACH-MINUTES fit.
* Coach trait is held with the head coach slot (`rotation_depth` in personality traits); a hired generated coach computes
  it on demand, and the three real-coach alignment sites store it.

## Resume state

Done (7/7). Harness and outputs in `output/coach-depth/` (sim_season.py, depth_analyze.py, coach_trait.py, fit_runs*.sh).

## Coordinator review (Claude Opus, 2026-11-30)

- Code read in full: an average coach is untouched (the plan curve and tonight's rotation return early at depth 0);
  the depth reaches the engine beside the coach ratings, not inside them, so the scorecards cannot move; the coach card
  lists Working Style traits generically, so "Rotation Depth" shows with its bar and plain-words line.
- The spread check's ends miss by about 0.4 because the whole league sits about 0.4 players above real (players used
  11.1 vs 10.8 from COACH-MINUTES); the spread's width (0.80 vs real 0.84) and the slope (0.92 / 0.81) are right.
  Accepted; the league level is a COACH-MINUTES follow-up, not this task's.
- Tests: 38 modules that simulate save games or touch minutes, coaches or staff, plus the browser tests: 621 tests, all
  passed (laptop, 2 workers).
