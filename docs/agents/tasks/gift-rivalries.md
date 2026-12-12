# GIFT-RIVALRIES: the game remembers who beat whom

Progress: 6/6 - at review

## Report (2026-12-12)

The game now keeps each pair of teams' history and tells you about it. Display and news only: no result or random
draw changes.

**Where you see it**
- **Any team page:** a "Rivals" table under the roster: top three rivals, why, the last playoff meeting, and last
  season's games against them.
- **Playoff bracket:** a line under a series that has happened before, such as "Rematch: last year's West semifinals
  (LAL won 4-0)". The same line is saved as a news item when a new series is set up.
- **Today's storylines** (with a new "Rivals" filter): a game against your top rival in the next five days, and
  rematches being played in the playoffs.

**Your save** (biggest rivalries in the league)
1. Lakers and Thunder: met in the playoffs 3 times since 2026; Oklahoma City won all 3.
2. Pacers and Raptors: 2 meetings since 2027; Toronto won both.
3. Nuggets and Lakers: 2 meetings since 2027; the Lakers won both.
4. Rockets and Timberwolves: 2 meetings since 2027; one each.
5. Pistons and Magic: 2 meetings since 2026; one each.

Washington has not been in the playoffs, so its rivals are its division (Miami first: they went 4-2 against you).

**How strength is worked out:** each playoff series counts (more if it was recent, long, or late in the bracket),
then same division or conference, then seasons in which both teams were good.

**Limits**
- Real history before the game is only the 2026 first and second rounds (12 series). The repo's box scores stop
  during the conference finals, so those and the Finals are left out rather than guessed.
- A save's very first season has real last-season games for comparison; later seasons use the game's own.
- **Seen on the way, not fixed:** from the second season the game's schedule is lopsided. In 2027-28 some teams met
  10 times and 29 pairs never played (real: 2 to 4 times each), so some "last season" records are thin.

**Checked:** browser tests 845/845; focused Python tests (rivalries, display payloads, team page, playoff stats and
stage 2 playoffs, missing awards, player people, the playoff scaffold test) pass. Full Python suite not run.
Screens were checked on copies of `was_565705397`. The save's real state (October 2028) shows the team page; the
storyline and bracket shots used a copy with its date moved back or forward to make those moments happen.

Screenshots in the main checkout, `output/ui-workbench/rivalries/`: `1-team-page-rivals.jpg`,
`2-storyline-rival-game.jpg`, `3-bracket-rematch.jpg`.

## Notes for the next person
- `rivalries.py` holds the history, the strength formula and the wording. Real series file is rebuilt by
  `scripts/build_playoff_series_2025_26.py`.
- `announce_rematches` in `save.py` adds the news line; it marks each series `rematch_note` so it is said once.
