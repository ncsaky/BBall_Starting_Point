# COACH-DEPTH: each head coach's own rotation depth

Progress: 0/7 - waiting for COACH-MINUTES to merge (shares `game_minutes.py` and `sim.py`)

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

## Resume state

Not started. Waiting for COACH-MINUTES.
