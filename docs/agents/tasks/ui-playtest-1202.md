# UI playtest notes, Dec 2 2026 (UI-PLAYTEST-1202)

Progress: 4/4 - batch 10 referred to the coordinator; waiting for the next notes

Owner: Codex, branch `codex/ui-playtest-1202` (cut from `main` at 4aba5a7f, the same commit as the user's playtest
branch `playtest/2026-12-02`). The coordinator (Claude Code) reviews and merges. Round 1 (`codex/ui-playtest-1201`) is
merged; its log is `docs/agents/tasks/ui-playtest-1201.md`. Round 1 left one unfinished, uncommitted edit to
`gui/contract-talks.css` in Codex's old worktree (`BBall_codex_ui_playtest_1201`): bring it over only if it still
applies (the player-card chat has since changed the leverage meter's headshot).

## Objective

The user plays `playtest/2026-12-02` (port 8770) and sends UI/UX notes, often as annotated screenshots. Fix each note in
small, verified batches on this branch.

## Boundaries

- UI and UX only: files under `src/nba_gm_data/gui/`, the GUI parts of `app_actions.py` only when a note needs data the
  screen lacks, and their tests. No engine, ratings, AI or save-format changes; a note that needs one goes under
  "For the coordinator" below, with no change made.
- Follow `docs/UI_STYLE_GUIDE.md` and `docs/UI_INTERACTION_GUIDE.md`, and AGENTS.md section 2 rule 12 (tables). The
  user's standing UI taste: little text (no kicker lines or captions that repeat the heading), clickable things look
  like buttons, check every text, button and hover against its real background (no grey on grey, no black on white
  fills), side-by-side tables line up, every table sorts.
- Other chats are working right now on: speed (engine), a small follow-up batch (lottery 0.0% marker, owner switch only
  at save creation, the coach hot-seat story, difficulty choice removed from the start screen), ratings, team strength,
  league talent flow, later-season minutes. Touch their screens only for the note at hand and say so in the note.
- Test on your own server port with copied saves, never the user's playtest server (port 8770) or saves.
- Bump `?v=` cache labels in `gui/index.html` for every changed file.
- Commit to this branch after each batch (the coordinator merges; don't merge or push to `main`).
- Tests for a batch: the focused browser tests for the changed screens (`node --test tests/<name>.test.cjs`) and
  `.venv/bin/python scripts/run_tests_parallel.py --js --match <module>` for touched Python; no full suite.

## Notes

- Batch 1: Back now sits immediately left of Next, and the preseason outlook progress dots are centered in the footer. Checked the title and power rankings slides on port 8771 using a copied Denver save. Focused slideshow tests: 7 passed. The dots remain in the footer, visible on every slide.
- Batch 2: Multi-team career seasons show the team logos side by side in the stored stint order, without abbreviations. Checked Bobby Portis's 2018–19 Chicago and Washington row on port 8771 with a copied Denver save; the first logo lines up with the other seasons. Focused career page tests: 11 passed.
- Batch 3: The Ratings > Defense page keeps all defense rows in the left column and Rebounding in the right. Checked Bobby Portis on port 8771 using a copied Denver save; all rows fit on screen. Focused player-card tests: 7 passed.
- Batch 4: The Health body-part table now has only Body part, Games a season vs typical, and Games; comparison bars are centered vertically in their rows. Checked Bobby Portis on port 8771 with a copied Denver save. Focused player-page and player-card tests: 12 passed.
- Batch 5: Sorting Opening Roster keeps standard and two-way players in separate sorted groups, with the two-way heading immediately above the latter. Checked the overall sort on port 8771 with a copied Denver save; focused table and roster tests: 10 passed.
- Batch 6: Opening Roster returns to Set The Roster when opened from that checklist; its button says Set The Roster. Direct access from Home still returns Home. Checked both routes on port 8771 using a copied Denver save; focused sidebar and checklist tests: 90 passed.
- Batch 7: Tightened contract-talks spacing so the leverage bar and interested-team logos fit vertically. Checked Julian Strawther's extension on port 8771 with a copied Denver save at 1280 × 720; focused contract and player talks tests: 40 passed. At that narrow size, the middle column's interest labels crowd each other horizontally; the logos themselves are visible.
- Batch 8: Centered the Player and Pick controls in empty Team Block rows by removing unused cells. Checked the Trades screen on port 8771 with a copied Denver save; focused asset and page tests: 45 passed.
- Batch 9: Gave each interested team its own compact logo/name and interest rows to prevent overlap. Checked Nikola Jokić's contract talks on port 8771 with a copied Denver save; focused contract talks and player-card tests: 41 passed.

## For the coordinator

- Batch 10: The user wants negotiation actions in the bottom-right action area instead of simulation controls, naming the four opening contract choices. Contract actions change across negotiation stages and tabs, while the trade builder is a full-screen dialog that covers the page footer and has its own multi-step controls. This needs a design for the remaining contract states and trade-dialog action area; no UI change made under this round's design boundary.

## Resume state

- Worktree: `/Users/noahtyler/Developer/BBall_data/BBall_codex_ui_playtest_1202`; branch `codex/ui-playtest-1202`.
- Server on port 8771, using the main checkout as root and this worktree's `output/ui-playtest-1202/saves` as its separate save directory. The virtual environment is linked and ignored startup videos are copied. Batch 10 referred to the coordinator; waiting for further notes.
