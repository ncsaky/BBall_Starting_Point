# UI playtest notes, Dec 3 2026 (UI-PLAYTEST-1203)

Progress: 0/1 - waiting for the user's notes

Owner: Codex, branch `codex/ui-playtest-1203`, cut from `main` on Dec 3 (real-time clock included). The coordinator
(Claude Code) reviews and merges. The last round is merged; its log is `ui-playtest-1202.md`.

## Objective

The user plays the game and sends UI/UX notes, often as annotated screenshots. Fix each note in small, verified batches.

## Boundaries

- The same as in `ui-playtest-1202.md` ("Boundaries"): UI and UX only, no engine, ratings, AI or save-format changes. A
  note that needs one goes under "For the coordinator" below, with no change made.
- Never use the user's playtest server (port 8770) or its saves. Use port 8771 and this copy's own saves.
- Bump `?v=` cache labels in `gui/index.html` for every changed file. Commit to this branch after each batch; don't merge
  or push to `main`.
- The real-time clock (`gui/day-clock.js`, notes in `real-time-clock.md`) redraws pages by itself while it runs. Pause it
  when comparing screenshots.

## Start the server (from this folder)

`PYTHONPATH=src .venv/bin/python -m nba_gm_data.app_server --root /Users/noahtyler/Developer/BBall_data/BBall_Starting_Point --save-dir "$PWD/output/ui-playtest-1203/saves" --port 8771`

## Notes

## For the coordinator

## Resume state

- Folder: `/Users/noahtyler/Developer/BBall_data/BBall_codex_ui_playtest_1202` (reused from the last round, so its name
  carries the old date).
