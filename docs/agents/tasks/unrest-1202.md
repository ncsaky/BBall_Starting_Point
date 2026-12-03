# UNREST-1202: cancel a coach rest

Progress: 6/6 - done, at review

Objective: let the user cancel the modeled coach's planned rest for one of his own players ("un-rest"), for the specific game the coach planned it, saved with the save and undoable. Rest only, never injuries.

## Resume state
All done and uncommitted. Nothing left except coordinator review.

## Report

TL;DR
- When your coach has planned to rest a player (blue zZ next to his name), the zZ button next to his minutes now has "Keep playing on <date>" at the top. Click it and he plays his normal role in that game; click "Let the coach decide" to undo.
- It works only when "Coach rests players" is on (otherwise the coach only suggests and nothing is rested), only for coach rests (never injuries or rests you set yourself), and only for that one game.
- No-override results are identical (the override only acts when the note exists); focused tests pass.

How it works
- The coach's plan for the next game is already stored per player (`rest_suggestion`). The new action `set_rest_override` writes `rest_override` {game, date} on his health state and marks the suggestion "overridden".
- The daily health pass (`health.py`) skips the coach's rest decision for that exact game when the note matches (`user_rest_override`); a planned shutdown for the season is also ended. Notes for past games are dropped; they are also cleared at season rollover. The rested-players count for the coach's one-regular-a-game limit does not count him.
- `save.attach_rest_suggestions` keeps the suggestion but flags it so the screen shows it, and counts him as playing for the limit.
- Consequence: no new system. He plays with his real tip-off fatigue, which the engine already uses for his in-game performance and for injury risk (fatigue above normal raises injury risk), and the plan's reason (back-to-back, heavy workload) shows in the menu.
- Same seed, no override: unchanged. The tests compare the coach's rests with and without a stale override note.

Where the control is
- Minutes page (and every place the zZ button next to minutes shows): click zZ. Top of the menu: "Coach plans to rest him on <date>" and a blue "Keep playing on <date>" button. After using it the marker beside his name reads "zZ off" in grey and the menu offers "Let the coach decide".

Screenshots: output/unrest-shots/menu-keep-playing.png, output/unrest-shots/after-kept.png (test save: a copy of the Milwaukee preseason save with two coach plans injected, since no rest is planned in preseason; scratch saves in output/unrest-saves/).

Files changed: src/nba_gm_data/health.py, save.py, app_actions.py; gui/app.js, app-season-cards.js, app-dashboard-blocks.js, card-board.css, index.html (cache versions unrest-1); tests/test_fatigue_rest.py, tests/gui_small_fixes.test.cjs.

Tests: `tests.test_fatigue_rest` + `tests.test_injury_rest` (36, OK, includes a rested player playing with the override and sitting without, stale override changes nothing, the action); `node --test tests/gui_small_fixes.test.cjs tests/fatigue_rest.test.cjs` (16 pass). No full suite run.

Not covered / notes
- A player already shut down by the coach (a standing shutdown set earlier) shows no zZ suggestion, so there is no un-rest button for him; the override only ends a shutdown being planned for the upcoming game.
- The shared Browser pane was being used by another worker (it jumped to port 8785 once); I only used my own tab on 8784.
