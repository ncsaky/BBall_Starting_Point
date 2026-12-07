# MONTH-SPEED-3

Progress: 7/7 - done, ready for review (changes uncommitted)

## Objective
Re-measure simulation speed before the user's playtest (reported far over budget on 2026-11-27), find where the time
goes, and fix what can be fixed with identical seeded results.

## Boundaries
Engine/front-office code, tests, this file, one board row. Not `gui/` or `app_actions.py` (other sessions are editing
them). Work on copied saves only. Changes left uncommitted for review.

## Report

**TL;DR**
- **The simulation itself has not slowed down.** On the same save, code from before the last day of merges runs just
  as fast. An early-season month takes 17.7 s per 30 days on this laptop, inside the 10-20 s target.
- **The new interface branch is what makes sims feel much slower.** Home re-asks for storylines and trade talk on
  every simulated day. A one-line fix (not applied, that branch belongs to another session) takes two weeks from
  26-31 s to 14-20 s.
- **Fixed here, same results:** extension offers answer about 3x faster, and advancing the calendar day by day
  through free agency is about 3x faster. In-season months are unchanged.

### Speed on this laptop (copies of the playtest saves; other apps running)

| What | Time |
|---|---|
| Early-season month (new league, November) | 17.7 s per 30 days |
| Dec 25 to Jan 8, first sim after starting the game | 21-22 s |
| Dec 25 to Jan 8, once warmed up | about 15 s (about 32 s a month) |
| Jan 23 to Feb 4, run-up to the trade deadline | 37 s (about 80 s a month) |
| One free-agency market day | about 20 s |
| "Continue to late summer" button | 47 s |
| Opening a save (first Home screen) | about 5 s |

The 36 s reported for Dec 25 to Jan 8 is higher than any run here (22 s at worst); the likely causes are a busier
machine and the first-sim warm-up. The 77-124 s months in the browser fit the interface requests above plus the
heavier deadline months.

### Where an in-season sim goes (Dec 25 to Jan 8, warmed up)
AI trade search about 40%; the games 14%; daily upkeep of the league (injuries, team plans, rebuilding the league)
about 15%; rebuilding the screen after the sim 7%; AI contract extensions 6%; daily refreshes and saving the rest.
The trade search was not cut (your call from 2026-11-22: no cutting how many offers the AI considers).

### What changed (engine)
The free-agent fit score rebuilt a team's court-zone picture for every player it scored against that team: thousands
of times for 30 different answers. `spatial.spatial_fit_batch` builds each once inside a loop that changes nothing,
and drops it afterwards. Used in two places: the league-wide contract valuation (`contract_ai.py`) and the AI's daily
free-agent bidding (`play.py`; that diff is mostly re-indentation, `git diff -w` shows 4 lines).

Old and new code on one quiet Azure machine (about half the laptop's speed), one after the other:

| What | Before | After |
|---|---|---|
| June 30 to Sept 1, advancing day by day | 553 s | 181 s |
| Your extension offer | 39 s | 12 s |
| Full free-agent list (command line and multiplayer, no screen) | 30 s | 3.3 s |
| Free-agency market day | 43-47 s | 43-45 s |
| In-season, Dec 25 to Feb 4 | 48 / 28 / 79 s | 48 / 28 / 80 s |
| New league, November (per 30 days) | 36.4 s | 35.1 s |
| Sept 1 to Oct 15; Oct 1 to 20, a year later | 95 / 36 / 62 s | 96 / 35 / 60 s |

On the laptop: summer 282 -> 89 s, extension offer 24 -> 6-8 s.

Limits: the "Finish first wave" and "Continue to late summer" buttons do **not** get faster (47 s before and after);
they skip the daily contract valuation. The summer gain applies when the calendar is advanced through the
free-agency days themselves.

### The interface fix for the other branch
Measured in the browser pane, 14 days from Dec 25, branch `claude/ui-polish-stage-a-1a8e03` at 478db38a:

| | First sim after loading | Next sim |
|---|---|---|
| Branch as is | 31.1 and 31.6 s | 25.8 s |
| With the fix (private copy) | 19.8 s | 14.0 s |
| Main's interface | 21.8 s | 14.8 s |

Cause: about 15 `home_storylines` and 15 `trade_market` requests during the sim (1-3 s each) share Python's single
processor lock with the sim. Fix: `refreshMarket` in `gui/home-front.js` returns early while a sim is running; the
sim's own clean-up then triggers one request. Patch: `output/speed3/home-front-pause-during-sim.patch`, also in the
parent session's shared notes folder. `git apply --check` passes. Browser tests not run on it.

### Evidence
- **Identical results:** every old-versus-new pair matched on the save (key order included) and history database:
  in-season Dec 25 to Feb 4, four free-agency days, June 30 to Oct 15, preseason a year later, extension offers.
  The November probe's compare matched too.
- **Self-check mode** (`NBA_GM_RUNTIME_AUDIT=1`, recomputes every remembered value and stops on a difference):
  passed on three free-agency market days and on June 30 to July 8.
- **Same-save regression check:** Dec 25 to Jan 8 with code d0a8d55e (2026-11-26 00:35) 22.1 / 14.7 s, today's main
  22.0 / 15.2 s. Browser pane and server match headless (21.8 / 14.8 s, 21.1 / 15.0 s).
- **Tests:** new `tests/test_month_speed_3.py` (7). Full Python suite on the new code: 263 modules, 2,756 tests, 0
  failures, 0 errors, 70 skipped. Browser tests not run (no interface files changed here).

### Not done (possible next steps, none applied)
- Python's memory clean-up: raising its trigger saved 16% on the Azure Python (3.14.10) but only about 3-6% on this
  laptop's 3.14.4.
- A short "sim to next game" spends 1-2 s rebuilding the screen afterwards (`app_actions.py`, being edited elsewhere).
- An extension offer still takes 6-8 s on the laptop; not profiled further.
- The 10-20 s target is still not met mid-season; what remains is mostly the AI trade search.

## Resume state
- `output/speed3/`: `seeds/` (save copies), `timeit_advance.py`, `server_time.py`, `sampler.py`, `compare.py`,
  `page_time.py`, `azure_job/` (script and `results_azure/summary.txt`). Older code trees were deleted afterwards
  (recreate with `git archive <ref> src | tar -x -C <folder>` and link `data/` next to it).
- Azure test runs: first (4 workers, one machine) had three workers killed, probably out of memory; the 197 modules
  they held were rerun as `month-speed-3-ta` and `-tb` (2 workers each; logs `output/tests-a`, `output/tests-b`), all
  passed.
