# PASS61-STOP · Pass 6.1 worker STOP: how long Stop really takes (Dec 15)

Progress: 8/8 - merging the pass branch, final tests and the report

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

## Plan (M = 8)
1. Read the Stop path (page, server, day loop, save write, rebuild of Home's data). (done)
2. Instruments: timed server wrapper, page probe, headless driver, timeline script (output/p61-stop/tools/). (done)
3. Baseline measurements on copies: Dec 19 (ordinary), Feb 2 (Feb 3-5 = busiest market days), playback. (done)
4. Find where the time goes (stopwatches). (done)
5. Implement safe, evidence-backed improvements. (done: first-day drop)
6. Determinism proof (stopped at D then continued == straight through) and save integrity checks.
7. Before/after, interleaved, old code on 8818 vs new on 8816.
8. Tests, report, WIP commit.

## Resume state
- Dec 15 20:45: worktree clean at 695f337a; task file made; reading code. Memory 71% free, disk 29 GB free.
- Dec 15 21:00: tools in `output/p61-stop/tools/`: `serve_stop.py` (server with stopwatches, log
  `logs/server-<new|old>.jsonl`), `probe.js` (page marks), `stopdrive.mjs` (one sim + one Stop), `run1.sh` (fresh copy
  per run), `batch.sh`, `server.sh <new|old>`, `timeline.py`. Local bases in `output/p61-stop/base/`: `stop_was_dec19`,
  `stop_was_feb05`, `stop_was_feb02` (dec19 simmed headless to Feb 2 2035; next three days are the busiest market
  days: 4, 7, 18 AI trade slots). Frozen old code: detached worktree `.claude/worktrees/p61-stop-before` (695f337a).
- First trace (Dec 19, Stop while day 3 shows): 7.3 s = finish the day's AI market 2.7 + save 1.0 + rebuild Home's
  data 3.0 + page 0.6. No pace waits (the server is behind the page on these days).
- Dec 15 21:40: batch b0 (10 runs, base code). Acknowledgment always instant; no pace waits; never an extra day
  begun after Stop. After Stop: finish the day in progress 0.8-12.8 s (busy days: the AI market), save write
  0.8-1.2 s, "Updating Home" 2.8 s (read 0.9 + Home's numbers 1.9), page 0.6 s. A Stop in the first ~2 s of a sim
  (date shown, no game yet) still played out the whole first day: 9.7 s on Dec 19, ~15 s on Feb 3.
- Dec 15 22:10: implemented the first-day drop (save.py drop_first_day_if_stopped and its three safe points;
  simulation_progress.SimulationStop: by_user, shown; app_server marks Stop-button stops and sent updates;
  app_actions passes drop_unshown_first_day for plain interactive sims). tests/test_stop_first_day.py (10) pass;
  test_simulation_consistency + test_simulation_pace pass. Proof tool: output/p61-stop/tools/drop_proof.py.
- Dec 15 23:10: same-seed proofs (one process, one shared league, runtime audit on; tools/drop_proof.py, logs
  runs/proof2-*.log): Dec 19 week: dropped at the date / dropped just before the first game / stopped after the first
  day then continued / run twice: all identical to straight through. Dec 23 -> 26 with Dec 24 (no games) dropped at
  either safe point: identical. Feb 2 -> 5 (busiest market days) dropped Feb 3: identical. A dropped request leaves
  every file of the save untouched (tools/drop_files.py: sizes, hashes, times). Found (not from this change): Feb 2 -> 5
  stopped after Feb 3 then continued differs from straight through in one recorded number of one trade negotiation
  (NOP-LAL over Noa Essengue, round gap 1.06 vs 0.55; trade_market.py observer); checking it on the old code.
- Dec 15 23:40: old code (p61-stop-before) shows the same one-number negotiation gap on Feb 2 -> 5 stopped after Feb 3:
  pre-existing, not from this pass. First before/after batch (b1) showed the Stop landing during the day's first game
  (its setup takes ~1.2 s) after the last safe point: added a third safe point once the first game is played but not
  yet recorded or shown. Proofs again (runs/proof4-*.log): Dec 19 week and Feb 2 -> 5 dropped there: identical.
  Batch b1 abandoned; b2 (same cases, one warm-up per server) is the before/after.
