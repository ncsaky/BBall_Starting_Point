# MISSING-AWARDS: Coach of the Year, All-Defensive teams, All-Rookie teams

Progress: 8/8 - done, waiting for review

## Objective
Board "Next up" item 8 (user 2026-11-29). Decide Coach of the Year, All-Defensive First/Second Teams (five each,
no positions) and All-Rookie First/Second Teams (five each) at season end, store them with the other league awards,
archive them with the season, and show them wherever MVP shows.

## Boundaries
- Branch `claude/missing-awards` (worktree `.claude/worktrees/missing-awards`). Coordinator merges.
- Files: `save.py` (`generate_league_awards` and award constants only), `season_slides.py` (awards slides, last
  season's winners), `gui/season-slideshow.js` + `.css` (award slides only), tests, this file, the board row.
- Not touched: `contract_ai.py`, `transactions.py`, `sim.py`, `gui/app.js` (other sessions).

## Resume state
- Existing awards: `save.generate_league_awards` (called at playoff end and at the rollover, returns early when the
  season already has awards). Stored in `save["league_awards"]`, copied into `season_history[*].awards`.
- On screen: year-end recap awards slide, the preseason outlook's "last season's leaders" award list, the news wire.
  There is no player-page award list or team award history in the GUI today.

## Report (2026-11-30)

**What changed.** Three new season awards are decided when the playoffs end, with MVP and the rest:

- **Coach of the Year.** The head coach whose team most beat the wins expected of its healthy roster before the
  season (the same expectation coaches are judged by for firing, allowing for injuries to the team's best players),
  plus credit for a winning record and for improving on last season. Recent real winners show all three (Atkinson
  2025, Daigneault 2024, Mike Brown 2023). A coach hired after opening night can't win it.
- **All-Defensive First and Second Teams.** Ten players, no positions (as in the real vote since 2024), 65-game rule.
  Each player is judged on the defensive job he does: a big on rim protection and blocks, a guard or wing on staying
  in front, getting through screens and steals; plus his overall defense rating, effort, blocks and steals per game,
  minutes and team winning. The Defensive Player of the Year is always on the First Team.
- **All-Rookie First and Second Teams.** Ten first-season players ranked by the Rookie of the Year score (35 games and
  650 minutes, as for Rookie of the Year). The Rookie of the Year leads the First Team.

**Where they show.** Stored with the other awards in the save and copied into the season's history when the season
rolls over; a news item for Coach of the Year (team awards get none, like All-NBA); a new year-end recap slide right
after Awards ("More awards": the coach with his photo, team, record against expectation, then the four teams in the
All-NBA layout); next preseason's "Last season's leaders" winners list adds Coach of the Year and where he coaches now.
There is no player-page award list or team award history in the game today, so there was nothing to add there.

**Check on a real finished season** (the Boston test league, 2026-27, simulated on Nov 24; awards redone with the new
code, same winners for two different vote seeds):
- Coach of the Year: Rick Carlisle, Indiana, 52-30, 10 wins above the 42 expected, after 19 wins the year before.
- All-Defensive First: Ausar Thompson, Chet Holmgren (also Defensive Player of the Year), Dyson Daniels, Scottie
  Barnes, Amen Thompson. Second: Collin Murray-Boyles, Rudy Gobert, Jarrett Allen, Cason Wallace, Anthony Davis.
  Five bigs and five guards or wings. Wembanyama played 63 games and Mobley 1, so the 65-game rule kept them off.
- All-Rookie First: Cameron Boozer, Keaton Wagler, Caleb Wilson, Darryn Peterson, Darius Acuff Jr. Second: AJ
  Dybantsa, Brayden Burries, Allen Graves, Mikel Brown Jr., Yaxel Lendeborg.
- Compared with the real 2025-26 picks: the real All-Defensive teams were Wembanyama, Holmgren, Ausar Thompson,
  Gobert, White / Adebayo, Anunoby, Barnes, Daniels, Wallace; six of those ten make the simulated teams a year later.
  Real Coach of the Year was Joe Mazzulla (Boston, a team that beat its expectation). All-Rookie can't be compared
  (the simulated season's rookies are the 2026 class).

**Results.** No game results change: the awards are chosen after the season from saved stats and ratings, with no
random draws. The Rookie of the Year formula is unchanged (moved into a named function).

**Tests.** `tests/test_missing_awards.py` (7 tests: the 65-game rule, position mix, Defensive Player of the Year on the
First Team, rookies only, Coach of the Year against expectations, a mid-season hire is not eligible, last season's
records for a new league, the recap slide). `tests/season_slideshow.test.cjs` renders the new slide.
`tests.test_season_slides` and `tests.test_game_context_margins` pass (40).
Quick run: 2,734 tests, no failures. Full suite (`--all --js --workers 2`): 2,924 Python tests, no failures
(80 skipped), all browser tests pass.

**Not done / follow-ups.** The in-season award watch on the Awards page still races only MVP, Defensive Player of the
Year and Rookie of the Year; a Coach of the Year race would need `gui/app.js` and card-layout changes (Codex has open
edits there). `gui/index.html` bumps the slideshow script's cache version.
