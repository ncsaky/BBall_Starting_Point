# AFTER-SIM-RECAP: recap, stop for injuries, live trade offers (Next up item 5)

Progress: 10/10 - done, waiting for review and merge

## Objective (user, 2026-11-29)

- "A mini slideshow every time a sim is complete."
- "A setting to pause the sim if any player from a list of players gets injured." Starters, not depth players.
- Trade offers "show whenever a trade offer comes in during the simulation, live", with a button to stop and look. No
  automatic stop for offers.

## What was built

**Recap** (`sim_recap.py`, action `sim_recap`, `gui/sim-recap.js` + `.css`)

- Opens when a sim of a week or longer finishes: your games must include at least two, or the league must have played
  most of a week. Not after a day, "sim to next game", a playoff step, or a sim that was stopped on the way.
- Up to five slides: your games (record, margins, conference place before and after, your players against their
  average before the stretch), best games, new highs, streaks, milestones and triple-doubles.
- Asked for once, when the step ends. Read-only. "Skip recap" closes it. Settings > Game > Recap after a sim turns it
  off. The year-end recap and its code (`season_slides.py`) are untouched; the slideshow card only learned to take a
  heading and a skip label.
- "Career high" is claimed only for players whose every NBA game is still in the save's box scores (mostly rookies and
  second-year players). Everyone else gets "Season high": the game has no game-by-game history for real careers.
- Milestones count real career totals from before the save plus every season played in it.

**Stop for injuries** (`sim_watch.py`)

- Settings > Game > Stop when hurt: Off, Starters (default, follows the saved starting five), My list (picked in a
  window that starts with the starters ticked).
- A listed player on your team who gets an injury costing at least one game stops the sim at the end of that day, the
  same way as the Stop button. Home opens with the reason, and a notice with a "Set minutes" button.
- Only a sim with a Stop button is ever stopped: scripted runs, probes and tests play through.

**Live offers** (`sim_watch.py`, `gui/app-sim-watch.js`)

- A new offer travels on the sim's own progress stream (one extra message on the days an offer arrives; no requests).
- A notice shows the team, what you would get and give, and "Stop and look" (stops the sim and opens the inbox). If
  the sim ends first it reads "View offer". Offers that lapsed or fell through by the end lose their notice.
- Before this, nothing sent offers mid-sim: the screen code was waiting for data the game never provided.

**Also changed:** a sim stopped before the trade deadline or the end of the season no longer reports that checkpoint
(pressing Stop used to show the deadline prompt on an earlier date).

## Files

`sim_recap.py`, `sim_watch.py` (new); `simulation_progress.py`, `save.py` (settings defaults and three one-line hooks),
`app_actions.py` (action, settings, response); `gui/sim-recap.js`, `gui/sim-recap.css`, `gui/app-sim-watch.js` (new),
small hooks in `gui/app-sim.js`, `app-modal.js`, `app-league-modals.js`, `app-helpers.js`, `app-shell.js`,
`season-slideshow.js`, `index.html`; `tests/test_sim_recap.py`, `tests/test_sim_watch.py`, `tests/sim_recap.test.cjs`.

## Checked

- In the browser on a new test career (`output/after-sim-recap/saves/`, preview port 8765): week and month sims, an
  injury stop, offers arriving mid-sim, Stop and look, the settings and the player list, 1440x900 and 1280x720.
  Screenshots in `output/after-sim-recap/`. The preview's save folder was pointed at the test career for the session
  and `.claude/launch.json` put back afterwards.
- No game results change: the new code reads, or asks the sim to stop; with no one watching it does nothing.

## Resume state

Done and committed, not merged. Next: the coordinator reviews and merges.

## Test results

- Browser tests: 534, none failing.
- Quick Python run (2026-11-30): 2,809 tests, 0 failures, 0 errors, 80 skipped, 190 slow tests left out.
- Full suite on Azure (2026-12-01, this branch's code): 2,999 tests, 0 failures, 0 errors, 75 skipped.
- Speed: on a save at the end of its second season (50,698 box-score lines) building a recap takes under half a
  second. The league it reads is the one the screen refresh after a sim has just built, so nothing is rebuilt.
