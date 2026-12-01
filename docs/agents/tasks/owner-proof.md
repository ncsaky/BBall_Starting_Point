# OWNER-PROOF: can a save change hands?

Progress: 4/7 - three end-to-end runs queued on Azure (all machines busy); every build slice written, unit-tested, committed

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

## Scope change (2026-12-01, 02:50)

The user said "Go ahead and build the owner, job and reputation" (relayed by the overnight coordinator). This task now
covers the whole build order, slice by slice on this branch. Gaps the proof finds are fixed as part of the build.

## What is built (branch `claude/owner-proof-script-175a53`)

- `general_managers.py`: the 30 real decision-makers as people; their front-office traits travel with them (the
  owner's spending habits stay with the team); summer reviews on a gentler curve than coaches (offline check,
  `scripts/probe_gm_turnover.py`: about 4.1 jobs change a season, median stay 4 to 5 seasons); retirements; a pool of
  assistants and fired GMs; news; the hot seat with composure (desperate or decisive).
- `reputation.py`: one reputation for every GM, the user included; Executive of the Year.
- `owner.py`: owner patience, spending, favourites; the yearly plan (offered in opening week, middle plan stands if
  not chosen in 3 weeks); the job-security meter is the Owner bar; stages (secure, under review, ultimatum, fired);
  first season protected; never fired without an ultimatum; favourite traded; money line; a title protects.
- `job_market.py`: fired (send-off, old team becomes a real AI team: `meta.out_of_work` leaves the human set, human
  settings and queues cleared, promises left behind), offers by reputation against each team's bar, a one-year
  floor, accepting a job, skip ahead (streamed, with Stop).
- League > Executives page: Your Job, General Managers, Candidates, Changes, Executive of the Year. New-save fields:
  your name, owner and job security on/off. Setting `owner_job` (on by default).
- Stage 2 saves only; today's-engine saves have no general managers and behave as before.

## Resume state

- 2026-12-01 ~03:30: build committed (latest 17821d07 plus the career probe); origin/main merged in. Checked in the
  browser on a fresh Stage 2 save: new-save fields, Your Job view, GM table and detail. Queued on Azure: the Stage 2
  hand-over proof (`output/owner-proof/stage2`), today's-engine proof (`.../current`), a two-season career with
  pressure (`.../career`). Next: read those results, fix what they find, full suite on Azure with `--workers 1`.
- Known gaps: the League tab strip is too narrow for nine tabs at 800 px (Executives sits half off the edge);
  no AI mid-season GM firings yet.
