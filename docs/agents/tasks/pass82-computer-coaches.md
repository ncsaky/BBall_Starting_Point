# Pass 8.2: computer coaches keep playing their better players late in a career

Progress: 5/6 - centre limit added and checked on rosters; season ten and seed two on hold for disk

User go-ahead Dec 23: "Fix computer teams" (make the fix, then compare 10 seasons with and without it before any merge).
Owner: the session that wrote `ai-rotation-drift.md`. Coordinator reviews, commits and merges.

## What the player should notice

Long careers stay hard. Computer teams in 2032 and later play their better players about as sensibly as they do in a new
league, and stars still look like stars. Nothing changes in a new league's first season.

## Setup

Pass 8.1 is merged (`c6d9b12d`; notes on top, `0b265cc1`). Bring your worktree's branch up with
`git merge --ff-only origin/main`; your report and research scripts are untracked and do not clash. `rotation_drift.py`
patches a line in `ai_coach_workloads` that Pass 8.1 changed, so adapt it.

## The change

In `save.reassess_ai_roles`, pass `priority_weights=priority_weights(season_year, canonical_year)`, using the function
that `coach_view.py` already has. One rule for both kinds of coach: do not copy the numbers. Do not change the
draft-slot figure, the centre balance, the newcomer guard, the carry-over, development minutes, ratings, or the user's
coach. Do not add the coach habit leans to computer teams.

## Checks before the long run (stop and report if one fails)

1. **New league unchanged:** every computer team's plan in 2026-27 is identical before and after.
2. **Late edge:** on the 2035 Washington copy, refresh the computer teams' roles with the fix, then measure the user's
   coach against them again. It was +2.6 points a game (give or take 0.6); `output/pass81-review/edge3.py` in the main
   checkout does this. Expect most of it to go. Remember the plan carries over 20% of the last one, so say whether you
   measured one refresh or several.
3. Focused tests, with a new one for the change over seasons, then one quick suite.

## The 10-season comparison

`scripts/s2_multiseason.py run --engine default --seasons 10`, two seeds, before and after: four runs.

- **Season one is identical in both arms**, so play it once per seed and branch both arms from that save if the script
  allows it without a risky change. Otherwise run all four in full.
- **On the laptop only.** The Azure cap is already passed: do not start machines or raise it. At most two runs at once,
  at low priority, and one at a time if the user is playing or another heavy job is running. No test suites meanwhile.
- **Time one season first.** Before starting the rest, message the coordinator with the measured time per season and the
  total. If the total is over about 8 hours, wait for an answer.
- **Disk:** about 11 GB is free. Keep all runs under 3 GB in your worktree's `output/`, and stop if free space falls
  below 6 GB. Delete only files your own runs made.
- Write progress to a log so a stopped run can be read, and use background-run notices rather than wait loops.

Compare season by season, before against after, and against the first season:

| What | Why |
|---|---|
| Players at 20+ points, top scorer, tenth-best scorer | The main risk: the snapshot test lost six in two of three careers |
| Overall-to-minutes link and bad pairs per team | Is the problem fixed in a played career, not only in a snapshot? |
| Top-10 rookies' minutes | Real: about 28 on rebuilding teams, 23 elsewhere |
| Players at 30+ and 34+ minutes; centre minutes per team | Rotation shape (real centres about 41 a team) |
| Spread of team strength and wins | Do good teams run away with it? |
| Trades, extensions and development totals | Minutes feed all three |
| Seconds per simulated month | No slowdown |

**How to judge it.** Two seeds are few, so report the spread and do not call small differences real. Recommend merging if
the late-career link returns to about .74, and 20-point scorers from 2031-32 on average no more than about 10% fewer than
in the "before" runs. If they fall further, do not tune: report it, with a snapshot test of one alternative that keeps a
small creation weight. That would also change the user's coach, so it is a decision, not a fix to slip in.

## Boundaries

Files: `save.py` (that one call), a focused test, `scripts/research/rotation_drift*.py`, your report and this brief's
Progress line. Copied saves only (`python -m nba_gm_data.save_copy`); never open the user's saves. Do not touch the other
uncommitted files in the main checkout. Do not commit, push or merge.

## Report (under 250 words, plain language, then stop)

What changed for the player, the table above in short form, what surprised you, what is unproven, and a recommendation.
Put the detail in `ai-rotation-drift.md`.
