# Pass 9: the playoffs on Home

Progress: 0/6 - not started

Owner: a new session. This is the second item on the release plan. The user plays quickly, often a series at a time, and
lives on Home. When the playoffs start, Home should still feel like Home.

## What the player should notice

The bracket becomes one more screen in Home's existing sideways navigation. The depth chart stays the anchor. You can go
from the bracket to your minutes, last game and next game without leaving Home or losing your place.

## Read first

`AGENTS.md`, `docs/UI_STYLE_GUIDE.md`, `docs/UI_INTERACTION_GUIDE.md`, `docs/gui_architecture.md`, and "Pass 2" in
`docs/agents/tasks/season-playtest-1213.md`. Code to start from: `gui/app-phase-pages.js` (`playoffDashboardWorkspace`),
`gui/app-dashboard-blocks.js` (`playoffBracket`), `gui/app-sim.js` (playoff progress and flights), `gui/ui-polish.js`
(`fitBracket`), `gui/app-season-cards.js` and the `card-*.js` files for Home's screens.

## Build, in this order

1. **Look first.** On a throwaway save, take one playoff run from the play-in to the final. Write down what Home shows, what
   the separate playoff screen shows, and every place where you lose your position or a control. Ten lines at most.
2. **The bracket as a sibling screen.** Reuse the existing bracket, playoff stats and injuries. Keep rivalry text, Last game,
   calendar, injuries and minutes where they are. Do not copy code into a second bracket. The current route to the full
   playoff view keeps working.
3. **Preparing while you wait.** After winning a series with no opponent yet, the player can still set Next game minutes, and
   Home says who they might face.
4. **Next opponent, five against five.** Both projected starting fives side by side, position by position, using numbers the
   game really uses. Rival numbers stay as vague as elsewhere on Home. No made-up edge or win chance.
5. **Flicker.** Reproduce the highlight flicker in the bracket during a sim, find the cause and fix that cause.

Keep series simulation, the stop settings, and sim speed exactly as they are. Page requests made during a sim slow it down:
hold them until it ends.

**Not in this pass:** coach adjustments for a game or series (built before, does nothing you could feel), explanations of
upsets, a visual redesign, sounds.

## Taste rules the user has given

Few words; no kicker lines, piles of pills or repeated captions. Tables follow the shared table style and line up. Things
you can click look like buttons. Check contrast against the real background. Nothing that shifts players in place.

## Checks

Browser tests for the new screen, for returning to the same place, and for each playoff state: before the bracket, play-in,
series under way, waiting for an opponent, knocked out, missed the playoffs, champion. Look at each at 1280x720 and
1440x900, and take a screenshot of the bracket screen, the waiting state and the five-against-five. Note clicks from the
bracket to the minutes, before and after. Give new and changed `gui/` files the cache version bump the project uses.

## Overnight rules (Dec 23)

The user is asleep and asked for steady progress without crashes.

- Two 10-season runs own both heavy-job slots until late morning. **Run no test suite, season sim or other job longer than
  about two minutes** until the coordinator gives you the slot. Focused test modules and browser tests are fine.
- One preview server at most. Close it and its browser tab when you are not using it. Check `memory_pressure` before
  starting one; if free memory is under 25%, wait.
- Keep new files under 300 MB. Stop if free disk falls below 6 GB. Delete only files you made yourself.
- Copied or fresh throwaway saves only (`python -m nba_gm_data.save_copy`). Never open `output/saves-work`,
  `output/saves-final` or `output/pass80-coach`.
- Do not commit, push or merge. Work only in your own worktree. Use the main checkout's `.venv` Python with `PYTHONPATH=src`.
- If a choice is the user's, build the option you recommend where it is easy to change, and write the question down.
  Do not wait for an answer.

## Report (under 250 words, plain language, then stop)

What the player will notice, screenshots' paths, what still feels wrong, questions for the user, preview address and save
name. Keep detail and a Resume state in this file.
