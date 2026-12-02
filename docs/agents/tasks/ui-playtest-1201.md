# UI playtest notes, Dec 1 2026 (UI-PLAYTEST-1201)

Progress: 0/4 - waiting for the user's first notes

Owner: Codex, branch `codex/ui-playtest-1201` (cut from `main` at 2f5f046b, the same commit as the user's playtest
branch `playtest/2026-12-01`). The coordinator (Claude Code) reviews and merges.

## Objective

The user plays `playtest/2026-12-01` (Stage 2 is the default for new saves; the draft lottery is a mid-May event) and
sends UI/UX notes, often as annotated screenshots. Fix each note in small, verified batches on this branch.

## Boundaries

- UI and UX only: files under `src/nba_gm_data/gui/`, the GUI parts of `app_actions.py` only when a note needs data the
  screen lacks, and their tests. No engine, ratings, AI or save-format changes; a note that needs one goes under
  "For the coordinator" below, with no change made.
- Follow `docs/UI_STYLE_GUIDE.md` and `docs/UI_INTERACTION_GUIDE.md`, and AGENTS.md section 2 rule 12 (tables). The
  user's standing UI taste: little text (no kicker lines or captions that repeat the heading), clickable things look
  like buttons, check every text, button and hover against its real background (no grey on grey, no black on white
  fills), side-by-side tables line up, every table sorts.
- Other chats are changing these areas right now; touch them only for the note at hand and say so in the note:
  trade talks (`gui/trade-talks.js`/`.css`, `gui/executives.js`/`.css`), the owner meter and press conferences
  (`gui/executives.*`, the owner parts of the Home page), the lottery window (`gui/lottery-event.*`).
- Test on your own server port with copied saves, never the user's playtest server (port 8770) or saves.
- Bump `?v=` cache labels in `gui/index.html` for every changed file.
- Commit to this branch after each batch (the coordinator merges; don't merge or push to `main`).
- Tests for a batch: the focused browser tests for the changed screens (`node --test tests/<name>.test.cjs`) and
  `.venv/bin/python scripts/run_tests_parallel.py --js --match <module>` for touched Python; no full suite.

## Notes

(One entry per user note: what the user asked, what changed, files, and whether it was checked on screen.)

## For the coordinator

(Notes that need engine, AI or design decisions.)

## Resume state

- Branch created by the coordinator; no notes yet.
