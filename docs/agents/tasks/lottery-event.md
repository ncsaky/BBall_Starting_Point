# Draft lottery as a mandatory May event (LOTTERY-EVENT)

Progress: 7/7 - done, ready for review

Owner: Claude (side session, branch `claude/lottery-event-fbea31`, own worktree). The coordinator reviews and merges.

User's answer (2026-12-01): "I want the lottery to be a mandatory event, but the user can choose to watch the reveal or
skip to the end result of it. Then go back to whatever else should be happening. Let it happen at the same calendar point
as IRL."

Boundaries: the sim stop (`save.py`, `app_actions.py` advance and lottery actions), the lottery window (new
`gui/lottery-event.js` and `.css`, hooks in `app-sim.js`, `app.js`, `sim-recap.js`, `index.html`), tests. Nothing under
ratings, the player model or Stage 2's engine; the draw itself is unchanged.

## Resume state

- Built and tested: engine stop, the hold, the two lottery requests, the draft room change, the window, focused Python
  tests (`tests/test_lottery_event.py`, `tests/test_draft_lottery_screen.py`) and a browser test
  (`tests/lottery_event.test.cjs`).
- GUI check done (both ways, screenshots in `output/lottery-event/`), engine comparison done (same results).
- Done: quick suite and browser tests pass; board row set to review; committed on the branch. Not merged.

## Report

**What changes for the player.** The draft lottery now happens on its real date, in the middle of the playoffs (the
conference semifinals): the Sunday between May 8 and 14, which is May 10 in 2026 and May 9 in 2027. Whatever sim
button you press (a day, a week, a month, the next playoff game, the rest of the round, the rest of the playoffs), the
sim stops on lottery day and the lottery opens over the game. It shows the odds and your chance at the first pick, with
two buttons: **Watch the reveal** (the envelopes open one by one, and you can still skip) or **Skip to the result**.
Either way the result is recorded the same way and you see where your pick landed. The last button, **Continue the
sim**, carries on with the sim you started (to the date you asked for, or the same playoff button again). When nothing
is left of that sim, the button reads **Back to the playoffs**. The game will not sim past the lottery until it has
been opened. Escape doesn't close it, and reloading the page opens it again. Draft night now opens straight on the
draft board. The lottery result can be looked back at in the draft room before draft night (the finished order) and in
the news ("Draft lottery: X wins the No. 1 pick"). On draft night the draft order list shows where every pick landed.

**Real dates checked:** May 12, 2024 (Sunday); May 12, 2025 (Monday); May 10, 2026 (Sunday). The game already drew the
lottery on the Sunday between May 8 and 14 (since FA-REAL slice 2). That was not changed; only the stop and the
window are new.

**Results: the same.** The lottery is drawn on the same day, with the same seed, as before. A sim that stops for it
and then carries on plays the same playoff games as one that never stopped (checked with stand-in games in the tests,
and on the real engine below). Scripted runs (probes, scorecards, the out-of-work runner) never stop for it, because
the stop only applies to the game's own sim buttons, the same rule that already holds them for an unanswered trade
request.

**Edge cases.**
- A save that starts after the lottery date (a new career in the summer) has no lottery event. It already has its
  order.
- In the lottery or not, the window opens. It says "You are not in the lottery" when your team made the playoffs. The
  result line names every lottery pick you own (your own or another team's), or says your own pick belongs to another
  team.
- Shared leagues and a manager out of work never wait for it. A draft that has already started never brings it back.
- The computer teams' trade logic is unchanged. They price picks by the lottery odds until the draw and by the exact
  pick number after it. The draw date is the same as before, and trades are closed during the playoffs, so nothing
  moves in between.
- The live sim stream: the stop is part of the sim itself, so a watched sim ends on lottery day like any stop. The
  after-sim recap is skipped for a stretch that ended at the lottery.
- The draft room's "Reveal the lottery" button can no longer draw the lottery early during the playoffs. Before the
  date it says when the lottery is drawn.

**Checked in the game** (a new Washington league simmed to April 26, 2027, first round, on its own preview server;
screenshots in `output/lottery-event/`):
- "Finish playoffs" stopped on **Sunday, May 9** with the lottery open: odds card, "You go in at No. 4…", the two
  buttons (1).
- Reloading the page brought it straight back (it had not been opened yet).
- **Watch the reveal:** envelopes from pick 16 up (2), then "You pick No. 8." and "Back to the playoffs" (3). The reload
  had dropped the sim that was running, so there was nothing to carry on. Afterwards "Sim one game per series" played
  May 11 normally (4).
- **Skip to the result**, on a fresh copy of the same April save: the same order at once, and "Continue the sim" (5). It
  carried on through the Finals (6) to the same champion, Oklahoma City (7).
- Not checked in the game: draft night itself. The test `test_draft_night_opens_on_the_board_with_the_lottery_to_look_back_at`
  covers it.

**Same results, on the real engine** (`summary_old.json` / `summary_new.json` in `output/lottery-event/`). From the
same April save: the code before this change simmed straight to the end of the playoffs, and this branch did it from
the game's buttons (stopped on May 9, opened the lottery, carried on). Both gave identical results: all 89 playoff
games and scores, every series, the champion, the first 30 picks of the 2027 order, and the final date.

**Seen, not changed (for the coordinator):** Washington (4th-worst record) and Utah show 0.0% at the first pick in the
2027 lottery. That comes from the 3-2-1 lottery's repeat-winner limits (LOTTERY-PLAYOFF-STATS), not from this change.
The window prints it as given ("…with a 0.0% chance at the first pick"). The UI-POLISH-PASS note "0.0% lottery rows
need a reason" is still open; a short reason on those rows would help.

**Tests.** New: `tests/test_lottery_event.py` (the stop for every sim button, the hold, the same games after carrying
on, scripted runs never stop, who never waits, the real lottery Sundays) and `tests/lottery_event.test.cjs` (the
window: odds and both buttons, skip, watch with skip part-way, what carries on). `tests/test_draft_lottery_screen.py`
changed: draft night now opens on the board; new checks cover the May event and no early draw. Quick run with browser
tests: 2,989 Python tests, 0 failures, 81 skipped; browser tests all pass. **The full suite has not been run** (190
slow tests left out). It touches shared save and sim code (`save.py` playoff days), so run it before merging.

**For the coordinator.**
- `index.html` cache versions changed for `app.js`, `app-sim.js`, `sim-recap.js` and `app-draft-offseason.js`. A
  merge that also touches them will conflict only on those lines.
- `app-draft-offseason.js` has no code change, only a new cache version. Its "lottery first" screen logic stays for
  saves with no May event (shared leagues).
- Stage 2: nothing engine-specific. The stop sits in the calendar and playoff-day loop that both engines share.
