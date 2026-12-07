# UI playtest notes, Dec 3 2026 (UI-PLAYTEST-1203)

Progress: 4/4 - deadline labels verified; waiting for the next notes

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
- Batch 6: Combined the current Welcome and preseason outlook into one Welcome slideshow, avoiding duplicate team slides and the automatic second outlook. Older-season outlooks remain available. Checked the team-to-league transition using the copied Denver save on port 8771; onboarding and slideshow tests passed (14 tests).
- Batch 7: Moved the power rankings page controls directly below the table. Checked both pages using the copied Denver save on port 8771; onboarding and slideshow tests passed (14 tests).
- Batch 8: Removed the leaders' View all buttons and expanded table, and centered each category heading. Checked the Welcome leaders slide with the copied Denver save on port 8771; onboarding and slideshow tests passed (14 tests).
- Batch 9: Added prospect height and the current scouts' estimates for overall today, ceiling, floor and expected peak, keeping the league-board range plot. The current-season slide joins the existing draft board by prospect ID; older saved outlooks show dashes because they do not store those fields. Checked the Welcome prospect slide with the copied Denver save on port 8771; focused onboarding, slideshow, clock and simulation tests passed (39 tests).
- Batch 10: Centered the Welcome header and removed its visible slide counter, retaining the slide number for screen readers. Checked the Welcome slide with the copied Denver save on port 8771; slideshow and onboarding tests passed (15 tests).
- Batch 11: Restored a light backing behind the Ohio State logo's transparent wordmark band. Checked it on the Welcome prospect slide with the copied Denver save on port 8771; slideshow and onboarding tests passed (15 tests).
- Batch 12: Put the prospect watch table in the same glass panel used for other slideshow tables, keeping its graph legend visible below. Checked the slide with the copied Denver save on port 8771; slideshow and onboarding tests passed (15 tests).
- Batch 13: Replaced the team logo heading with Starting five and included all players supplied by the current roster in the depth chart, including those outside the projected rotation. Checked the Welcome slide on port 8771 with the copied Denver save; slideshow and onboarding tests passed (16 tests). Historical outlook snapshots still contain their original rotation data.
- Batch 14: Added a keyboard-accessible information blurb explaining the tax payout share and the most recent payout or bill. Checked its open popover on the copied Denver save on port 8771; slideshow and onboarding tests passed (16 tests).
- Batch 20: Kept deadline labels at the edges of the year bar inside the page. Checked the first two marks with a separate copied Boston save on port 8772; all 28 focused sidebar tests passed.
- Batch 19: Added dated, keyboard-focusable deadline marks to the year bar, grouping deadlines on the same date. Marks use the available trade deadline and offseason calendar; the latter is only present when the game has loaded its checklist. Checked the trade mark with the copied Denver save on port 8771 and tested date placement with the sidebar tests (28 passed).
- Batch 18: Widened the prospect name column and kept prospect and school names on one line so table rows stay even. Checked all ten rows and the full table with the copied Denver save on port 8771; slideshow and onboarding tests passed (16 tests).
- Batch 17: Made prospect headshots bottom-aligned and scale to fill each row, including taller rows with wrapped names. Checked the prospect slide with the copied Denver save on port 8771; slideshow and onboarding tests passed (16 tests).
- Batch 16: Replaced the damaged Ohio State logo and straight white-band workaround with an intact curved-wordmark SVG (Wikimedia Commons, Buckeyes logo.svg). Checked the prospect slide with the copied Denver save on port 8771; slideshow and onboarding tests passed (16 tests).
- Batch 15: Made Prospect Watch fill its panel and compacted rows at shorter window heights so all ten rows and the legend fit. Checked at 1333 × 808 and 1280 × 720 with the copied Denver save on port 8771; slideshow and onboarding tests passed (16 tests).

## For the coordinator

- Batch 6: User also requested the old vertical overall-ratings plot and elite/starter/below-average bands. The earlier work in `BBall_codex_ratings_onboarding/docs/agents/tasks/ratings-onboarding-design.md` was a design study, not a shipped slide. It calls for a save-specific league-wide roster and role sample with correct displayed ratings, including two-way players, and dated replay data; this needs data/snapshot work beyond this UI-only round. No ratings plot or invented role cutoffs were added.
- Batch 15: User questioned prospect ceilings above 100 and unusually high expected peaks. The UI uses the existing scout projection, which converts estimates to the uncapped overall display scale; the plausibility and calibration of those estimates needs a separate model review. No engine or ratings change made.

- Batch 19: The dashboard does not always provide the offseason calendar, so its deadline marks cannot always be shown throughout the year. A consistently available year-wide calendar needs coordinator review; no engine or API changes made.

- Claude batch 5: player stats can't update while a sim runs, because the progress stream carries only final scores
  (`simulation_progress.py`). Home shows your results as they arrive; adding player lines to the stream is not a UI change.

- Claude batch 6: the user asked for "Stop when hurt" to be off by default, which needed a small non-UI change
  (`save.py`, `sim_watch.py`). Saves that already stored "starters" keep it.

## Resume state

- Dec 3, evening: a Claude Code session is taking the next batches while Codex is out of usage. Codex: check this
  file and `git status` before editing; only one of the two edits this branch at a time. Claude commits only after
  asking the user. Preview: the server already running on port 8771 (this folder's code and test saves). No UI
  changes yet.
- Folder: `/Users/noahtyler/Developer/BBall_data/BBall_codex_ui_playtest_1202` (reused from the last round, so its name
  carries the old date).
- Batch 20 verified; ratings plot and prospect projection calibration remain with the coordinator. The separate Denver inspection save includes a copied history database.
- Claude batch 1 (uncommitted): going back to save selection now closes an open season/welcome slideshow, and one still
  loading no longer appears on the start screen. Checked both on port 8771; slideshow and onboarding tests passed (16).
- Claude batch 2 (uncommitted): clock button no longer rebuilt or greyed, day bar glides and keeps moving while games
  play; extensions count and merged opening-roster row in the to-do list; minutes number level with slider; payroll
  title centred with cap figures under the chart; Risk and Runway removed from contracts; salary colours are text only,
  every year of a new deal purple, expiring now orange. Checked on port 8781. Browser tests: only the Ohio State logo
  test in `tests/seasonal_clipboard.test.cjs` fails (it still expects the old .png from before this round).
- Claude batch 3 (uncommitted): date over smaller time, centred; Home has no title and centred tabs; mood meters
  stacked; Home's standings heading opens an animated pop-up and the League Standings tab is gone; Roster opens sorted
  by OVR; team name centred on its logo; awards "Change" column widened. Checked on port 8781; same one old test fails.
- Claude batch 4 (uncommitted): Home's last-game tables sort by points and by any heading; "Last N" results strip gone;
  trade deadline is a to-do only on the day itself; offers pop-up has no boxed quiet moves, a centred title with no count
  line, a small empty view and a shrink animation when the last offer leaves (checked with a stand-in offer on 8781).
- Claude batch 5 (uncommitted): scores bar keeps its place across pages; box score grows out of Home's Last game and
  returns there; its two pages are the same height; Next game block and Leaders removed from Home; sidebar to-do lower;
  Last game lists your results live during a sim. Checked on port 8781; same one old test fails.
- Claude batch 6 (uncommitted): injury notices hide behind any pop-up; "Stop when hurt" is off for new saves.
