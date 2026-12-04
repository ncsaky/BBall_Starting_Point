# User playtest notes, round 5 (Dec 4 2026): the bolded notes

The user asked for every **bolded** note to be fixed by parallel workers. The notes that are not bolded, and the
"Codex" list, are the user's own: they will annotate those one by one later. Do not fix them here.

Coordinator branch: `claude/playtest-round5-1204` (the Dec 3 UI branch plus a snapshot of its unsaved edits).

## Rules for every worker

1. You are in your own git worktree. First run `git checkout -B <your branch> claude/playtest-round5-1204`
   and confirm this file exists. Never edit another checkout, above all
   `/Users/noahtyler/Developer/BBall_data/BBall_codex_ui_playtest_1202`, where the user is annotating the UI.
2. Read `AGENTS.md` (product rules bind you); for anything on screen also `docs/UI_STYLE_GUIDE.md`. Little text, existing
   table and popup styles, readable contrast, plain words, no invented facts or figures.
3. Fix the cause, in the smallest change that does it. Reproduce the note first. Where the user's wording leaves a choice,
   pick the sensible option and say so in your report; do not stop to ask.
4. GUI files are being edited by the user's UI session at the same time: keep edits there tight, do no reformatting or
   moving of code, and put new screens in new files.
5. Python: `/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/.venv/bin/python` with `PYTHONPATH=src` (worktrees
   have no .venv). Browser tests: `node --test tests/<name>.test.cjs`. Known old failure: the Ohio State logo test in
   `tests/seasonal_clipboard.test.cjs`; `startup_video` fails in worktrees. Run focused tests only; the coordinator runs
   the full suite. No long simulations on the laptop: use `scripts/azure_worker.py` (see AGENTS.md).
6. To look at the game: run your own server on your port with COPIED saves in your worktree's `output/` (sources: the
   `mil_*`, `den_*`, `bos_*` files in the folder named in rule 1, `output/ui-playtest-1203/saves`). Never use ports 8770,
   8771, 8772 or 8781 or their saves. Take screenshots with headless Chrome; do not use the shared browser pane. Stop your
   server when done.
7. Bump `?v=` labels in `gui/index.html` for changed GUI files. Add a test for each behaviour fixed.
8. Leave changes uncommitted. Do not edit `BOARD.md` or this file; your report is your final message: for each note,
   what was wrong, what changed, how you checked it, anything not done. Plain language, under 40 lines.

## Who has what

| Worker | Port | The user's notes |
|---|---|---|
| RANKINGS | 8791 | "The power rankings feel disconnected from reality in season one. Knicks rated way too low when IRL they are probably the favourites to come out of the east (along with Boston). Orlando is rated way too highly. SAS are rated 6th despite being [in] the finals last year and expected to grow. GSW is power ranked as the second worst team in the league. IND feels slightly underrated at 15. MIN feels underrated at 13 with POR and CLE and ATL above them. LAL also feels overrated. Look at real life articles and power rankings and journalists and IRL performance and understand why our power rankings are so off (and also why the game performs so differently from the power rankings, are the power rankings just poor predictors?). This is the first thing you see that really breaks immersion." / "Jaden McDaniels seems underrated" |
| PROSPECTS | 8792 | "'Overall' scaling about 100 for prospects. 'Floor' should not be lower than their overall entering the league. All prospects are expected to grow. The floor is meant to represent the worst case scenario overall after they finish growth." |
| SMOOTH | 8793 | "In contract extensions when going from Contract Talks page to the career page or any other and back and forth there is a lag. I want this gone." / "It can be annoying throughout a day when trying to use buttons and they keep turning off when a sim action or something is happening. It's very annoying and choppy." |
| CALENDAR | 8794 | "What's the point of having rookie scale options due on Nov 2nd if they must be dealt with before simming is allowed past Oct 20" / "Traded for a player mid day, they did not play the game that evening and a player who was sent away did (trade done at 4pm ish in game)" / "League leaders should have a minimum GP as the league has more GP (Scottie Barnes played 1 game, got injured, but had 19 rebounds so stayed at the top of the leaders section for several weeks)" / "In welcome slideshow storylines 'best record returns' story in the bottom right is a shitty storyline" |
| CLARITY | 8795 | "Clearly define all used salary bits. I looked at MIL and they have 22.5M in waived salary for the next 4 years. I believe this is Damian Lillard's bought out contract" / "Consider removing Tax Payout Share (it's confusing)" / "Nested [pick] conditions are confusing ... using brackets would help ... unified ... consistency" / "In trade talks walking away and saying not interested seem to do the same thing" |
| CHEMISTRY | 8796 | "Adding icons for players that have good/bad chemistry or feelings towards each other" |
| MANUAL | 8797 | "The creation of a game manual/help center for things like contract definitions and NBA rules. For example, what are qualifying offers" |

## Pick wording (coordinator's design, for CLARITY)

One line per team, saying what that team ends up with, always in the words "best of" or "worst of"; a bracket is settled
first. No order-of-teams convention to remember. The user's example (2030 first round) becomes:

- POR: best of POR, MIL
- MIL: best of MIA, [worst of POR, MIL]
- MIA: worst of MIA, [worst of POR, MIL]
