# Pass 6.1 worker rules (read first, and again after any context compaction)

You are a worker in Pass 6.1 of the NBA GM Sandbox (a deterministic NBA general-manager game: Python engine under
`src/nba_gm_data/`, browser GUI under `src/nba_gm_data/gui/`, HTTP layer in `app_server.py` / `app_actions.py`).
Claude Code (the coordinator) briefed you; it reviews, integrates, runs the full suite and commits to shared branches.

## Read first
- `AGENTS.md` at the repo root (all of it: product rules in section 2, writing rules in section 3).
- GUI work: `docs/UI_STYLE_GUIDE.md`, `docs/UI_INTERACTION_GUIDE.md`, `docs/gui_architecture.md`.
- The coordinator's notes: `/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/.claude/worktrees/pass61-1215/docs/agents/tasks/pass61-1215.md`
  (the user's brief in summary, who owns which files).
- Pass 6's report (what you build on): `docs/agents/PASS6_REPORT_2026_12_15.md` (in the main checkout,
  `/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/docs/agents/PASS6_REPORT_2026_12_15.md`) and the Pass 6
  worker notes in your worktree: `docs/agents/tasks/pass6-1215-{call,nego,fit,plan,wants,polish}.md`.

## Where you work
- Only in your own worktree `.claude/worktrees/p61-<name>` on branch `claude/p61-<name>` (made from
  `claude/pass61-1215` = Pass 6 tip a64a13c5 + the coordinator's notes). Absolute root:
  `/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/.claude/worktrees/p61-<name>`.
- Commit WIP checkpoints on your branch after each meaningful step (`WIP PASS61-<NAME>: ...`). Never push, merge,
  rebase other branches, or run destructive git commands (`reset --hard`, `checkout -- .`, `clean`, force push). Never
  use bare `git stash`. Don't edit files another worker owns (table in the coordinator's notes); if you must, keep the
  change tiny and list it in your report.
- Python: there is no `.venv` in worktrees. Use `PY=/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/.venv/bin/python`
  with `PYTHONPATH=src` (tests need `PYTHONPATH=src:tests`).

## Saves (protect the user's)
- Copy a pristine base into your own folder, never use a base directly:
  `PYTHONPATH=src $PY -m nba_gm_data.save_copy /Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/.claude/worktrees/pass61-1215/output/p61/base/<base>.json <your worktree>/output/p61-<name>/saves/`
  (copy-on-write: cheap; the copy gets its own history file and season archives). Bases: `p61_was_jul01` (Jul 1 2034,
  free-agency day), `p61_was_sep01` (Sep 1 2034), `p61_was_dec19` (Dec 19 2034, from the user's Pass 6 playtest),
  `p61_was_feb05` (Feb 5 2035, the day of the Kessler/Hines-for-Mokoena trade in the user's playtest).
- Never write to the base folder. Never touch `.claude/worktrees/pass6-1215/output/p6-preview/` (the user's own playtest
  save and dated backups; the server on port 8797 is the user's), nor `output/saves-final`, `output/saves-work` or any
  other save in the main checkout. You may READ the dated backups there by extracting a `.nbagm.zip` into a new folder
  of your own (each holds `save.json`, `history.sqlite3`, `backup.json`). Never hand-rename a save file (the manifest
  names its history file; use `save_copy`).
- Name any save you leave for the user clearly (for example `p61_desk_counter_demo`).

## Servers, browser, screenshots
- Your game server: `cd <worktree> && PYTHONPATH=src nice -n 10 $PY -m nba_gm_data.app_server --root <worktree> --save-dir <worktree>/output/p61-<name>/saves --port <your port>`
  (run it in the background). Stop it when you are not actively checking: each holds about 2 GB and the laptop has
  16 GB shared with five other workers. Never use ports 8797, 8766, 8781, 8795, 8809, 8810 or another worker's port.
- Do NOT use the Browser pane tools (`mcp__Claude_Browser__*`): that pane belongs to the coordinator. Use headless
  Chrome: copy `/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/output/ui-workbench/pages/clip.mjs` into your
  output folder and set its DevTools `PORT` to your DevTools port and its profile folder to one of your own, so headless
  instances never collide. It takes steps of `{"js": ..., "wait": ms}` and `{"shot": name, "clip": selector}`; window
  size from `SHOT_W`/`SHOT_H`. Check 1280x720 and 1440x900. A fresh profile shows the welcome tour: call
  `finishGameTutorial()` first. Write your own small drivers the same way when you need clicks and reads.
- Keep screenshots and scratch in `<worktree>/output/p61-<name>/` (git-ignored).

## Load (the laptop has crashed under too many heavy jobs)
- At most one heavy job of yours at a time (a probe, a multi-day sim, a big test run), always with `nice -n 10`.
- Never run `scripts/run_tests_parallel.py` (`--quick` or `--all`): the coordinator runs the full suite on GitHub.
  Run focused modules (`PYTHONPATH=src:tests nice -n 10 $PY -m unittest tests.test_x`) for what you touched, and the
  browser tests for touched GUI (`node --test tests/<file>.test.cjs`; all of them, `node --test tests/*.test.cjs`, take
  about a minute: once near the end).
- Azure is over its monthly cap: don't use it. Watch disk (`df -h /`): delete big scratch when done.

## Code rules
- AGENTS.md section 2 is binding: ratings first, keep all player-model dimensions, no clipping at 100, what the user
  sees must match what the engine uses, the experimental engine stays off, LeBron's exception stays. No engine,
  rating, simulation or financial-rule changes unless your brief allows them; if you find a real rule bug, report it
  with evidence instead of changing it.
- Determinism: keep RNG streams unless a change is meant to alter outcomes; say so when it is.
- GUI: match existing tables and controls (AGENTS.md rule 12, the style guide). The user dislikes pill-heavy layouts,
  boxed passive facts, kicker lines and explanatory filler; one tight subtext at most; graphics compare; clickables look
  like buttons; check contrast against the real background. Keep horizontal navigation, the fixed footer and the
  sidebar. No new screens or controls when existing ones can hold the work.
- New code in functions that browser tests extract into a bare `vm` context must use `globalThis.X?.`, not `window.X`.
- Bump the cache tags in `gui/index.html` for JS/CSS you change (the coordinator merges bumps).
- Requests made while a sim runs slow it (one Python process): new widgets wait for the sim to end.

## Reporting
- Keep `docs/agents/tasks/pass61-1215-<name>.md` in your worktree: your brief (copied from the prompt), boundaries, a
  `Progress: N/M - what you are doing now` line near the top (update it at each step), and a resume state.
- When done: put the report at the top of that file. Plain everyday language for the user (no internal IDs, no
  undefined jargon), a 3-line TL;DR, what changed for the player, evidence (before/after, numbers, screenshot paths),
  tests run (and that the full suite was not run), open questions and decisions for the user, files touched, and
  seams other workers need. Commit it as WIP. Your final message to the coordinator: a short summary and the path.
- Don't stop early to ask the coordinator unless truly blocked; make reasonable calls, write them down, and flag them.
