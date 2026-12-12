# Gift: in-season honors

Progress: 7/7 - done, waiting for review and merge

## Report

Your league now hands out honors during the season, as the real one does:

- **Player of the Week**, East and West, every Monday.
- **Player of the Month** and **Rookie of the Month**, East and West (October/November together, December, January,
  February, March/April).

**Where you see them**
- Today's Storylines (and Storylines > Awards): "Jalen Brunson, Player of the Week, East: 38.3 points, 2-1".
- The player card: a medal with a count next to the playstyle label; hover lists the weeks or months.
- Record book > Awards: a table for each honor, plus "Most won".
- When one of your players wins, a small card with his picture appears at the top right. Click it to open him.

**Your save:** last season (2027-28) fills in the first time you open it: 70 winners, including Stefan Joksimovic
twice as East Rookie of the Month. The season before has no box scores left, so it stays empty. No old news is posted.

**Nothing in the games changes.** Winners are read from the box scores; no random numbers are drawn.

**Choices I made (easy to change)**
- March and April are one month, as in the real league. The All-Star week has no weekly winner.
- Player of the Week and Month go to a player with a non-losing record when there is one.
- Rookie of the Month is judged on his numbers only, like Rookie of the Year.
- There is no "voters are tired of him" rule, so a dominant player piles them up: Victor Wembanyama won 10 weeks
  last season, more than a real season usually allows.

**Checked:** on a copy of your save, simmed from Oct 1 to Dec 5, 2028. Player of the Week winners last season
averaged 32 points (22 to 43). No player of yours won during the sim, so the pop-up was checked with a made-up
winner in the test page. All browser tests and 36 related Python tests pass; the full Python suite has not been run.

Screenshots: `output/ui-workbench/gift-honors/` (main checkout).

## For the coordinator
- New: `honors.py`, `gui/honor-moment.js/.css`, `tests/test_honors.py`, `tests/honor_moment.test.cjs`.
- `save.py`: one call at the end of `advance_save_day` and on postseason days; `league_events_view(also=)`.
- New save key `period_honors` (kept apart from `league_awards`, which the season vote treats as already held).
- Full suite still to run before merging (shared save code).
