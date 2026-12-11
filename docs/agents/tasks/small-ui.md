# small-ui (UI notes 1, 7, 8, 9, 15, batch 2026-12-11 03:44)

Plain-language summary:
- Note 1: the signing page's Dead money line now takes a whole row, each name on its own line, nothing cut off.
- Note 7: the Trade Finder's scroll bug was the asset table's sticky header being see-through, so scrolled rows showed through it. It is solid now. The wants strip is now a "WAS wants" label with one line per want (Draft picks / Players) and a chip for each condition.
- Note 8: Record book is a sidebar tool (under Free agents). The button on Today is removed: the tool is on every page, so the button was a duplicate.
- Note 9: the sim notice's x is drawn with two bars instead of the typed glyph, so it is exactly centred.
- Note 15: the Trade block pop-up has "Your block | Other teams" tabs. Other teams has arrows and a drop-down (starts at the league's best players on a block); same pop-up size (660x686). Shows players only (the server sends no other-team picks).

Progress: 5/5 - done, ready for review.

Before shots are the user's N.png in output/ui-notes/batch-20261211-034459/. After shots: output/ui-workbench/small-ui-shots/ (cap-after, finder-scrolled, recordbook-open, home-sidebar, notice-x, block-mine, block-others, block-others-2).
Tests: tests/small_ui_1211.test.cjs (new); updated record_book and player_career tests. All browser tests pass.
Known leftover: in the finder, a stacked row's text can peek 1-2px under the solid header edge (old, minor).
