# Beta helpers (difficulty choice, problem report, save backups)

Progress: 7/7 - done, full suite passed, ready for review

Owner: Claude (side chat "beta-helpers", branch `claude/confident-blackwell-125f5f`). Do not merge: the coordinator reviews.

Objective: three small friends-and-family beta helpers (from the coordinator's 2026-12-01 recommendation).

## What already existed
- Backups: one `.previous.nbagm.zip` rewritten on every save write; "Recover Previous" on the load screen (`save_recovery.py`).
- Report an Issue: a modal (Settings and start screen) that downloads a small JSON of screen info (`gui/feedback.js`). No save, no log, no zip.
- Difficulty: stored in the save (`meta.ai_difficulty`) and accepted by `create_save`; the start screen never asked, and in the GUI it changed nothing (its only effect was in the retired text trade finder).

## Report (plain language)

**TL;DR.** All three are built on this branch. Difficulty is now a real choice on the new-save screen (and in Settings),
"Report a problem" saves one ZIP on the tester's computer, and the game keeps the last five versions of each career with
a "Restore an earlier version" choice on the load screen. One thing to know first: before this, the difficulty setting
did nothing in the GUI, so I gave it its one real effect (below). Not merged.

### 1. Difficulty on the start screen
- New Save pane: an "AI difficulty" choice (Easy / Normal / Hard, Normal by default) with one line under it that changes
  with the choice. The choice is stored in the save (`meta.ai_difficulty`, it already was) and shown in Settings > Game as
  "AI difficulty: Hard" with a note that it is set when the save is made.
- What it really does (from the code): the old rule in `play.difficulty_filter_trade_candidates` hides trade-finder offers
  that are worth too much to you (by the AI's own value measure): Easy allows up to 34, Normal 26, Hard 12. That rule only
  ever ran in the retired text game; the GUI's Trade Builder never used it, so the setting changed nothing. I applied the
  same rule to the GUI's two finder actions (`find_trade`, `find_trade_for_assets`) in `app_actions.apply_difficulty_to_finder`.
  The lines say exactly that: Easy "shows you lopsided deals", Normal "hides the most one-sided deals", Hard "shows only
  close-to-fair deals".
- **Decision for you:** this also puts Normal's cap of 26 on the GUI finder, which had no cap. I could not measure how often
  26 cuts an offer (the old test saves gave the finder no offers on my machine). If you would rather Normal stay exactly as
  before, the fix is one line: skip the filter when the level is Normal (then Easy = Normal in the GUI).
- No other part of the game (AI trades the AI proposes to you, free agency, draft, sim) reads the difficulty. I did not invent more.

### 2. Report a problem
- There was already a "Report an Issue" dialog, but it only downloaded a tiny JSON of screen details (and browsers can
  block downloads). Now it is "Report a Problem": the tester types what went wrong (the other three boxes are optional), keeps
  "Include my save" ticked (shown only when a save is selected or open), and presses Save Problem Report. The game packs
  one ZIP and says where it saved it: `note.txt`, `runtime.json`, `screen-details.json` (the same allowlisted screen details as
  before), `server-log-recent.txt` (the last 400 server lines, plus error details for failed actions), `launcher.log`
  (the packaged app's log, last 300 KB, when it exists) and the save as a normal portable backup
  (`save/<name>.nbagm.zip`, restorable with Restore Backup). Nothing is sent anywhere.
- Where the file goes: the packaged app's data folder `.../NBA GM Sandbox/reports/` (and the app also reveals it in
  Finder/Explorer); a developer run uses `<saves folder>/problem-reports/`. The newest ten reports are kept.
- Works from the start screen (Load pane) and from Settings > Help. Blocked in multiplayer and public-test servers like
  the other local-only actions.

### 3. Automatic save backups
- Already existed: one "previous" backup, rewritten on every save write, and "Recover Previous". That covers a bad last step,
  not a long stretch.
- Added: "versions". When the previous backup is written, the game also copies it as a numbered version if the game date has
  moved on and at least 10 minutes of real time have passed since the last version; only the newest 5 are kept. It is a plain
  file copy of an archive that was already compressed (about 0.2 to 7 MB each in the saves I checked), so no extra compression
  time and at most about 35 MB per career. Names carry the real time and the game date.
- Load screen: when the chosen save has versions, a "Restore an earlier version" choice (a list like "Game date
  2026-11-09, kept Dec 1, 10:42 PM") and a Restore This Version button, with a plain confirmation. Restoring keeps what it
  replaced as the "previous" backup, so it can be undone with Recover Previous. Versions are also listed for a save whose
  main file is damaged or missing.
- The headless switch (`NBA_GM_HEADLESS=1`) still skips all of it.

### Checks
- New tests: `tests/test_save_versions.py` (6), `tests/test_problem_report.py` (5), `tests/test_ai_difficulty.py` (3); updated
  `tests/feedback.test.cjs` and `tests/save_recovery_ui.test.cjs` (+3). All 100 or so existing browser tests pass; the
  focused Python tests around saves, recovery, API security, multiplayer, packaging and trades pass.
- Checked in the real game on its own port (8793, copied saves only): the new-save screen, the hint changing, creating a Hard
  save and seeing "Hard" in Settings, saving a report (ZIP contents checked), the version list and a real rollback.
- **Full suite (GitHub Actions, commit 7f097ee6, run 46801067132): PASSED.** 3,219 Python tests, 0 failures, 0 errors, 86 skipped (the usual local-only-file skips); 75 browser test files, 0 failed. 12.3 minutes, about 73 runner-minutes.

### Overlap and notes for the coordinator
- Files touched in the GUI: `index.html` (new fields and a new stylesheet link, cache labels `beta-helpers-1/2` on
  `app.js`, `app-league-modals.js`, `app-modal.js`, `startup.css`, `window-icons.js`), `app.js`, `app-league-modals.js`,
  `app-modal.js`, `window-icons.js`, `startup.css`, new `beta-helpers.css`. Possible merge conflicts with Codex's
  `codex/ui-playtest-1201` in `index.html` (the cache-label lines) and `app.js` / `startup.css` if it touches the load or
  new-save panes.
- Python: `save_recovery.py`, `app_actions.py`, `app_server.py` (log capture), `multiplayer.py` (one set), new
  `problem_report.py`.
- A save can no longer be re-created under the name of a deleted save that still has versions beside it.
- Follow-up idea (not done): the packaged macOS "START HERE.txt" could mention the new Report a Problem button.

## Resume state
Done; full suite passed. Waiting for the coordinator's review.
