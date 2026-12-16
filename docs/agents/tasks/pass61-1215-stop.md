# PASS61-STOP · Pass 6.1 worker STOP: how long Stop really takes (Dec 15)

Progress: 1/8 - reading the Stop path end to end

## Brief (from the coordinator, Dec 15; the user's words quoted)
"Independent investigation — simulation Stop. Measure the remaining delay from pressing Stop through acknowledgment,
completion of the current safe unit of work, saving and returning usable controls. Investigate ordinary days, active
trade-market days and playback. Implement safe improvements where supported by evidence. Preserve determinism and save
integrity."

How (coordinator):
1. Read the Stop path end to end: page (gui/app-sim.js, gui/simulation-presentation.js, gui/smooth.js, how controls
   are disabled and given back), server (app_server.py streaming progress, app_actions.py advance_save and its stop
   flag, request_lanes.py), what a "safe unit" is, and the save write at the end (save.py; backups; history database).
2. Instrument without changing behaviour: page marks (click, acknowledgment shown, sim reported stopped, save done,
   controls usable) and server log timestamps (stop received, day finished, save started/written, response sent).
   Headless-Chrome driver (clip.mjs style, DevTools port 9416/9418) that starts a sim, presses Stop at chosen moments
   and records the marks. Time from explicit marks and the server log, not a fetch wrapper.
3. Measure on copies: ordinary day (p61_was_dec19), busy trade-market days (p61_was_feb05, the week before the
   deadline) and playback. Stop early, mid-day, late in a day; several repeats; medians and ranges; machine load.
4. Find where the time goes (stopwatch wrappers) and implement only safe, evidence-backed improvements. Determinism:
   stopped at day D then continued == run straight through (same-seed save comparison); never save a half-finished day.
5. Before/after against a frozen copy of the base code on 8818, interleaved, same saves.

## Boundaries
- Worktree `.claude/worktrees/p61-stop`, branch `claude/p61-stop` (from 695f337a). Server 8816 (new), 8818 (before);
  DevTools 9416 / 9418; scratch `output/p61-stop/`.
- Owns: gui/app-sim.js, gui/simulation-presentation.js, gui/smooth.js (Stop parts), sim/stop parts of app_server.py and
  app_actions.py (advance_save path), request_lanes.py, save-timing parts of save.py only if evidence demands, tests.
- Not: gui/app-sim-watch.js, sim_watch.py (MONEY), Trade Room, contract files.

## Resume state
- Dec 15 20:45: worktree clean at 695f337a; task file made; reading code. Memory 71% free, disk 29 GB free.
