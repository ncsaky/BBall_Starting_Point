# PASS61-STOP · Pass 6.1 worker STOP: how long Stop really takes (Dec 15)

Progress: 8/8 - done: report written, waiting for review

## Report (Dec 16)

**TL;DR**
- Stop is acknowledged at once and the page's playback never holds it up. The wait comes from the server. It finishes
  the day it is on (1-4 s on an ordinary day, 9-13 s on the busy trade-market days before the deadline), saves the
  game (about 1 s), rebuilds Home's numbers (about 3 s every time), and then the page redraws (about 0.6 s).
- New: a Stop in the first second of a sim, before any score has appeared, now cancels that first day instead of
  playing it out. Nothing is saved, and the controls are back in 3.5 s instead of 8.4 s on an ordinary day, and in
  3.4 s instead of 15.8 s on a busy market day.
- Any later Stop works exactly as before. A same-seed comparison of the saves shows the league is identical either
  way. While checking, I found one small difference that comes from the older Stop code (below, for the trade
  market's owner).

### What a Stop costs (seconds after the press; medians, ranges; old and new interleaved on the same saves)
| When Stop is pressed | Code | Day finished | Saved | Result on page | Controls usable | Saved through |
|---|---|---|---|---|---|---|
| In the first second, ordinary day (Dec 19 sim) | old | 3.7 | 4.8 | 7.8 | **8.4** (7.7-9.6) | Dec 20 |
| | new | dropped at 0.7 | nothing | 3.0 | **3.5** (3.1-4.3) | Dec 19 |
| In the first second, busy market day (Feb 2 sim) | old | 11.3 | 12.2 | 15.2 | **15.8** (15.8-16.1)* | Feb 3 |
| | new | dropped at 0.4 | nothing | 2.9 | **3.4** (3.4-4.5) | Feb 2 |
| As the first scores come in, ordinary day | old / new | 4.4 / 3.0 | 5.3 / 5.2 | 8.3 / 8.3 | 8.9 / 8.9 | Dec 20 |
| As the first scores come in, busy day (Feb 3) | old / new | 9.5 / 11.5 | 10.8 / 12.5 | 14.2 / 15.7 | 14.8 / 16.3** | Feb 3 |
| During playback of later days (Dec 22) | old / new | 2.9 / 2.3 | 3.9 / 3.2 | 6.9 / 7.2 | 7.5 / 7.7 | Dec 22 |
| During a busy day's trade market (Feb 4) | old / new | 1.0 / 0.7 | 2.1 / 1.7 | 6.0 / 6.3 | 6.7 / 7.0 | Feb 4 |
| On deadline day (Feb 5; one run, old code) | old | 12.8 | 13.9 | 17.3 | 18.0 | Feb 5 |
| Before the first day starts (0.4 s in; old code) | old | nothing played | nothing | 2.2-2.5 | 2.8-3.1 | start day |

The press is acknowledged at once ("Stopping...", 0.00 s) in every run. Three runs per case for the first-second
cases, two for the others. The laptop was busy with other workers throughout (load 6-15, memory 36-74% free).
\* The third old run's Stop arrived before the day began: 3.6 s.
\*\* The new server's trade search on Feb 3 ran about 1.1 s slower in all five runs. Timed in fresh processes, the
same day takes the same time on both codes (search 7.5 s each, two runs each), so the gap came from the state of the
two long-running servers, not from this change.

### Where the time goes after a Stop
1. **The day in progress is always finished.** The loop only stops between days. On ordinary days what is left takes
   1-4 s. On the busy market days it takes 9-13 s: Feb 3 and Feb 4 take 10-12 s each, and the deadline day takes about
   25 s in all (trade search 7.6, carrying out trades 6.4, the deadline's last pass 5.5, games 2.5).
2. **Saving: 0.9-1.3 s** (copying the save 0.45, history database 0.2, encoding 0.3).
3. **"Updating Home": 2.8-3.4 s, every Stop and every sim end.** Reading the new save back takes 0.9 s (parsing 0.5,
   league view 0.4). Home's numbers take 1.9 s (transactions view 0.25, the two team pages 0.4, leaders 0.3, trends
   0.25, league activity 0.2, home 0.25). Storylines and the market take 0.2 s.
4. **The page: 0.5-0.6 s**, almost all of it redrawing Home.
5. **Playback is never in the way.** In every run the page had shown everything 2.6-3.7 s before the result arrived.
   The server never waited for the page (the longest pacing wait was 0.06 s) and never began another day after a Stop.
   The box score's 1.2 s pause and the result banner already end at once on Stop.

### What changed, and why it is safe
- A Stop pressed during a sim's first day, while nothing of that day but its date has reached the page, now drops
  that day. The engine checks at four safe points: once the day's date has turned; just before the first game; once
  the first game has been played but not yet recorded or shown (that first game carries about a second of setup); and
  before the trade market on a day without games. The sim then ends on the day it began, writes nothing, and Home is
  rebuilt from the unchanged save.
- The window is short. Once the game is warmed up, the first scores appear about 1 second after the click. On the
  first sim after the game starts, it is 2-3.5 s. So this helps a misclick or second thoughts. A Stop once scores
  are showing still finishes the day.
- When a day is never dropped: a stop the game asked for itself (a watched player hurt, an agent's call, a contract
  result to act on); anything beyond the date already shown (a score, an offer, a call); any day after the first;
  the playoffs and offseason; sims that follow an answer the same request carried (postseason exit or entry, draft
  entry, deadline confirmation); scripted and day-clock runs.
- **Determinism (same seed, one process sharing one league the way the game server does, with the engine's own
  check that the shared league data is not changed):**
  - Dec 19 to Dec 26, three ways: the first day dropped at the date, just before the first game, or after the first
    game was played. Each time the whole save, history included, matched a straight run. So did a sim stopped after
    Dec 20 and continued, and a second straight run.
  - Dec 23 to 26, with Dec 24 (no games) dropped at either of its safe points: identical.
  - Feb 2 to 5 (the busiest market days, ending at the deadline), with Feb 3 dropped at its date or after its first
    game: identical.
- **Save integrity:** a dropped request leaves every file of the save unchanged: sizes, contents and modification
  times. The only file a fresh copy ever gains is the empty lock file that any first read creates. Checked in the
  game too: Stop half a second in, then a fresh page load and a full week. The save stayed on Dec 19 (write counter
  unchanged at 1472), then reached Dec 26 (1473). Screenshots: `output/p61-stop/shots/second-dec19-drop.png` (Home on
  Dec 19, "Simulation stopped at Dec 19.") and `second-dec19-week.png`.
- No slowdown: the checks are a few variable reads per game. A fresh-process timing of the busiest day is equal on old
  and new code.

### Not changed, and why
- **Interrupting the trade market part-way through a day.** A day saved without its market differs from the same day
  played straight through.
- **Dropping a later day** (back to the last day already shown). The save would have to be copied at the end of every
  day, about 0.45 s a day on every sim, Stop or not.
- **Answering before the save is written, or saving part of a day.** Both risk a half-finished day.
- **A faster "Updating Home".** It is Home's own work, shared by every sim's end and every Home load, and outside these
  files. Reusing the sim's in-memory save instead of reading it back would save 0.5 s. It first needs proof that the
  two are identical (number keys and lists change in a round trip through the file).
- **The page.** Nothing there holds Stop up.

### Tests (the full suite was not run)
- New `tests/test_stop_first_day.py` (11 tests): drop only on a Stop-button stop with nothing shown, never a stop the
  game asked for, never after a score or offer was shown, only the first day, not for other phases or callers.
- After merging `claude/pass61-1215`: test_stop_first_day, test_simulation_progress, test_simulation_pace,
  test_simulation_consistency, test_request_lanes, test_sim_watch, test_api_security, test_pass2_server_1213,
  test_talk_offer_waiting, test_contract_results, test_talks_ask_again, test_day_clock, test_draft_year_gate,
  test_draft_lottery_screen, test_market_guard, test_overnight_market_health: 164 tests, all pass
- All browser tests (`node --test tests/*.test.cjs`): 1,131 tests, all pass. No page files changed, so there are no
  cache tags to bump.

### Open questions and decisions
1. **For the user:** keep the first-second drop? The date briefly shows the next day, then Home is back on the
   starting day with "Simulation stopped at Dec 19." The alternative is the old behaviour: finish day 1, 8-16 s.
2. **Found, and also present in the older code (for the trade market's owner):** Feb 2 to Feb 5 stopped after Feb 3
   and continued differs from the same sim run straight through in one recorded number of one trade negotiation
   (Pelicans-Lakers over Noa Essengue, the Lakers' gap in the first round: 1.06 straight through, 0.55 stopped and
   continued; `trade_market.py`'s market observer). Every trade and everything else is identical, and the old code
   shows the same difference. Reproduce with `output/p61-stop/tools/drop_proof.py <code root> feb02 2035-02-05
   straight stop-game`.
3. **"Updating Home" (about 3 s) is now the largest fixed cost** of every Stop and every sim end. It is the next lever,
   for whoever owns Home's numbers.
4. **For MONEY (app-sim-watch.js):** after a sim with offer notices, the page seems to ask for the inbox again
   (`user_trade_offers`, 0.9-2.3 s, a full read of the save), though the sim's result already carried a fresh inbox in
   `dashboard_snapshot.offers`. "View offer" pressed during a sim waits for that request before the inbox opens.

### Files touched
`src/nba_gm_data/simulation_progress.py` (a stop flag that knows whether the Stop button or the game set it, and
whether anything beyond the first date reached the page), `src/nba_gm_data/save.py` (the four safe points; the first
day's drop in `advance_save`), `src/nba_gm_data/app_server.py` (the Stop request and every sent update are marked),
`src/nba_gm_data/app_actions.py` (the game's plain sims allow the drop), `tests/test_stop_first_day.py`, this file.

### Seams for other workers
- `sim_watch.py` (MONEY): new update kinds count as "shown" automatically (anything but the start and the date).
  Any `request_simulation_stop_from_game()` marks the stop as the game's own. MONEY's new `watch_talk_result` does
  both, so it needs nothing.
- Tools, all in `output/p61-stop/tools/`: the timed server (`serve_stop.py`), page marks (`probe.js`), headless driver
  (`stopdrive.mjs`, one sim and one Stop per run), `timeline.py` and `summary.py` for tables, `drop_proof.py` for
  same-seed proofs, `drop_files.py` for the file check, `ab_day.py` for fresh-process timing, `make_base.py` to
  rebuild the test saves. Raw runs are in `output/p61-stop/runs/`. The frozen old code is at
  `.claude/worktrees/p61-stop-before` (630 MB; remove when done).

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
- Dec 16: merged claude/pass61-1215 (MONEY, DESK); MONEY's contract-result notices emit "talks" updates and use the
  game's own stop, so they never allow a drop. Final focused tests (164) and all browser tests (1,131) pass. Report at
  the top. Scratch saves deleted (base copies can be rebuilt with tools/make_base.py); servers stopped.
