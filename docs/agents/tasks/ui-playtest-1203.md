# UI playtest notes, Dec 3 2026 (UI-PLAYTEST-1203)

Progress: 4/4 - contract names verified; waiting for the next notes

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

- Batch 1: Moved the Welcome slideshow's progress dots into the bottom of the card and centered them. Checked the title and team slides on port 8771 with a copied Denver save; the slideshow and onboarding tests passed (13 tests).
- Batch 2: Centered the Starting Five and Depth Chart headings and the positions above starter portraits; extended the depth chart to its panel edge and removed its last row border. Checked the Welcome team slide on port 8771 with a copied Denver save; slideshow and onboarding tests passed (13 tests). The shared team slide also appears in the preseason outlook.
- Batch 3: Centered the contract panel headings and mover-group labels, and moved the extension legend below its player rows. Checked the Welcome contracts slide on port 8771 with the copied Denver save; slideshow and onboarding tests passed (13 tests). This slide is also shared with the preseason outlook.
- Batch 4: Removed reasons and group subheadings from Could Be on the Move, leaving one continuous player list. Checked the Welcome contracts slide on port 8771 with the copied Denver save; slideshow and onboarding tests passed (13 tests). The slide is shared with the preseason outlook.
- Batch 5: Let player names wrap in the contract panels so they remain visible rather than being clipped. Checked the Welcome contracts slide with a copied Denver save on port 8771, including longer names across all three panels; slideshow and onboarding tests passed (13 tests). The slide is shared with the preseason outlook.

## For the coordinator

## Resume state

- Folder: `/Users/noahtyler/Developer/BBall_data/BBall_codex_ui_playtest_1202` (reused from the last round, so its name
  carries the old date).
- Batch 5 verified; waiting for the next notes. The separate Denver inspection save includes a copied history database.
