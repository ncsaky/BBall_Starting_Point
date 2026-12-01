# OWNER-PROOF: can a save change hands?

Progress: 4/6 - full Stage 2 proof run queued on Azure; build slices 2-6 written and unit-tested

Owner: Claude (side session, branch `claude/owner-proof-script-175a53`). Started 2026-12-01, overnight, while the user sleeps.
Step 1 of the build order in `owner-job-reputation-design.md`. A proof script only: no screens, no change to normal play.

## Objective

Hand the user's team to the AI in mid-season, sim a month, the trade deadline and the rest of the season out of work,
then point the save at another team before the draft and play through the summer. Check that the old team acts like an
AI team (trades, signings, extensions, cuts, draft picks, option decisions, its own minutes) with nothing left waiting
in the user's queues, and that the new team's options, staff window and draft board work for the user.

## Boundaries

- New files only: `scripts/probe_team_handover.py`, this file, outputs in `output/owner-proof/`.
- The "out of work" state does not exist yet. The script stands one in the least invasive way the design names: a
  marker in the save that takes the team out of `save.human_controlled_team_ids` (patched inside the script only).
- Gaps are written down, not fixed. Fixes wait for the user's go-ahead on the build.

## Steps

1. Read the design and the code that decides which team is the user's.
2. Write the script.
3. Short trial run (hand over in November, one month).
4. Full run with Stage 2, cleanup on; a second Stage 2 run with no cleanup (does the cleanup matter?); one on today's engine.
5. Write findings here and in the design file's resume state; board row to review.
6. Commit on this branch (not merged).

## Resume state

- 2026-12-01: script written. Smoke run on Azure (Sweden).
