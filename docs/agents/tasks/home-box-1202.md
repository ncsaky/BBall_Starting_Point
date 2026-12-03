# HOME-BOX-1202

Progress: 6/6 - done, at review

## Objective
User note (2026-12-02): dislikes how Home shows injuries and morale; league-wide final scores should not be a permanent section but a sliding bar at the bottom (replacing the league-news bar, since "Around the league" covers news); Home should show the box score of the user's most recent played game.

## Boundaries
Files touched: `gui/home-front.js`, `gui/home-front.css`, `gui/app-season-cards.js` (bottom bar), `gui/card-pages.css` (bottom bar look), `gui/index.html` (cache versions), `tests/home_front.test.cjs`, `tests/final_sweep_fixes.test.cjs` (one pinned old rule). No Python changes. Not committed.

## What Home is now
- Top strip: next game, last five results, then one small strip: who is out (face, name, games left; "No injuries" when none) and a second line with the four team moods as coloured numbers (locker room, coach trust, job security when it moves, fans) plus up to two of your players who have spoken up (face, name, mood dot).
- Left column: "Last game" box score of your most recent game, both teams, final score in each team header, players who played sorted by minutes with MIN PTS REB AST STL BLK TO FG 3PT FT +/-. Standout lines are lightly marked: a faint amber row, and the standout numbers in amber with a hover note: 30+ points, 15+ rebounds, 12+ assists, 5+ steals or blocks, any triple-double. Heading opens the full box score pop-up; each name opens the player card. Whole rows only (rows that do not fit are left out, lowest minutes first).
- Middle column: Storylines, Around the league, and up to two "against expectation" lines. Right column: your conference table, Trade talk, Leaders (now one row of three).
- Before the first game and in the summer there is no box score and the old layout returns (nothing empty is shown).
- The permanent "Scores" section is gone. The bottom bar slides the latest day of final scores (winner bold, your team in blue, click opens that box score). Before any game is played (or in the summer) it falls back to the league news it showed before.

## Resume state
All done. Box score data comes from the existing `box_score` action, asked once per game when Home is on screen and never while a sim runs. Cache versions bumped to `box-6` (home-front.js/css), `box-1` (app-season-cards.js, card-pages.css).

## Verification
- Browser tests: every `tests/*.cjs` except `startup_video` (needs the git-ignored video): all pass. `home_front.test.cjs` has 21 tests (6 new: box score, standouts, strip, bottom bar).
- Looked at in the game on the scratch copy of the user's league (port 8783): 1280, 1440 and 1920 wide, in-season and preseason. Screenshots in `output/shots/`.
