# OWNER-PROOF: can a save change hands?

Progress: 7/7 - done, in review: full suite passed (3,082 Python tests, 545 browser tests); not merged

## Report (2026-12-01)

TL;DR: a save can change hands cleanly, and the whole owner, job and reputation design is built on this branch for
Stage 2 saves. A two-season career runs end to end (plan, meter, ultimatum, fired, offer, new team). Full suite
passes. Not merged; the coordinator reviews.

- **Proof:** after you are fired, your old team is a real AI team (trades, signings, extension, cuts, options, its
  own minutes and trade wants); the new team's screens answer for the new team. One gap (press conferences kept
  coming for the old team) is fixed.
- **Built:** the 30 real general managers as people whose habits travel with them, summer reviews (about 4-6 job
  changes a season), reputation and Executive of the Year, your owner's yearly plan and the job-security meter (the
  Owner bar), stages, ultimatum, firing, between jobs, offers by reputation with a one-year floor, skip ahead, the
  hot seat (desperate or decisive). New page League > Executives; new-save name and on/off switch.
- **Checks:** full suite on Azure in four shares (3,082 Python tests, 0 failures); 545 browser tests pass; memory no
  higher than main (2.09 GB against 2.35 GB on the same heavy modules); the new work costs about a millisecond a month.
- **Open questions** are in `docs/agents/tasks/overnight-questions-2026-12-01.md`, item 9.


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

## Proof results (Stage 2, 2026-12-01; `scripts/probe_team_handover.py`, output `output/owner-proof/stage2/`)

A fresh Stage 2 save as Miami, typed minutes and nine locked players, played to January 12 2027. Then the user was
put out of work with the game's own status (`job_market.release_user_team`), the season, playoffs and draft played
out, and on June 17 the save was pointed at Atlanta and played on to November 15. No stall, no crash, 9.6 minutes.

What works:
- **The old team becomes a real AI team.** From January to November Miami traded 4 times (AI teams averaged 3.0),
  signed and re-signed players, gave an extension, cut 9 (AI average 7), took two-way and camp players, and decided
  its options like an AI team. It made no draft picks because it had traded both 2027 picks away.
- **Its coach plans its minutes.** After the hand-over the typed plan was gone and stayed gone; the coach used 33
  different starting fives in 63 games and about 10 players a game (before: the user's fixed plan).
- **It makes its own trade wants** (none were typed; the AI wrote its own after the hand-over).
- **The new team's screens answer for the new team**, asked without naming a team, as the game window does: home,
  team page, offseason checklist, staff room, draft board and draft room all showed Atlanta; editing minutes was
  allowed for Atlanta and refused for Miami.
- **Speed:** the new owner and general-manager work costs about a millisecond a month.

Gaps found, and what was done:
- **Press conferences for the old team** kept being queued while out of work (trade deadline, season's end), because
  those spots read the save's team directly. Fixed: no press conferences, drama events or roster-minimum reminders
  between jobs (506786be).
- **A save with no team at all breaks** (status and home screens fail, roster screen crashes, Golden State shows up
  as a stand-in). Confirms the design's route: keep the save pointing at the old team with an out-of-work status.
- **Options at the switch:** in the proof the switch came the day the offseason opened, after the AI had already
  decided Atlanta's options, so none waited for the user. In the game a new job is taken when the user accepts an
  offer; offers come when the playoffs end, a few days before options are decided. If the user waits past June 17
  the team's new general manager decides them. Small; left as is.
- **Staff window:** Atlanta had no staff contract ending, so the retention window could not be tried for the new team
  here; the window is chosen by the save's team (staff.py), the same lookup that made the other screens right.

## Career run (Stage 2, `scripts/probe_owner_career.py --seasons 2 --team WAS --pressure`)

You start as Washington's general manager on thin ice (meter 36, first season not protected) and always pick the
owner's hardest plan. Output `output/owner-proof/career` (first run) and `career2` (after the fixes).

First run found three problems, fixed in 77eb9670:
- Accepting one offer left the other teams that were holding their job for you without a general manager for a
  year. Now they hire as soon as you accept.
- A 30-win roster was only offered "reach the play-in", and lost 23 points in a season it beat its forecast by
  three wins. Weak rosters now get "win at least N games" (expected wins plus 3); the play-in target starts at about
  35 expected wins.
- One missed season could jump from secure straight to the ultimatum. A missed plan now costs less (scaled by how
  hard it was) and a season moves you down at most one stage.

Second run (after the fixes), no crash, 29 minutes on a busy laptop:
- 2026-27: 35-47 against 32 expected, missed "reach the play-in": secure to under review.
- 2027-28: 25-57; the ultimatum came in April ("win at least 32 games in 2028-29").
- 2028-29: 16-66, condition missed: fired on June 14 2029; Golden State's offer the same day; hired.
- League: 6, 5 and 5 general managers changed jobs in the three summers; Pat Riley stepped down after 32 seasons;
  Executives of the Year: Brian Wright (Spurs, 62-20 against 54 expected), Brad Stevens, and Josh Monroe (an
  assistant Detroit hired in 2027, champion two years later). All 30 teams ended with a general manager.
- Speed: the owner and general-manager work costs about a millisecond a month (timed on the proof save). Whole
  months took a median 32 s here, on a laptop shared with other jobs at low priority, so not comparable with the
  10-20 s budget; no like-for-like month timing yet.

## Resume state

- 2026-12-01 ~03:30: build committed (latest 17821d07 plus the career probe); origin/main merged in. Checked in the
  browser on a fresh Stage 2 save: new-save fields, Your Job view, GM table and detail. Queued on Azure: the Stage 2
  hand-over proof (`output/owner-proof/stage2`), today's-engine proof (`.../current`), a two-season career with
  pressure (`.../career`). Next: read those results, fix what they find, full suite on Azure with `--workers 1`.
- 2026-12-01 later: career runs done and fixed; browser-test fixes; full suite passed. In review.
- Known gaps (fixed: tab strip now scrolls): the League tab strip is too narrow for nine tabs at 800 px (Executives sits half off the edge);
  no AI mid-season GM firings yet.
