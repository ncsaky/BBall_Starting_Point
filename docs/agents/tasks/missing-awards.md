# MISSING-AWARDS: Coach of the Year, All-Defensive teams, All-Rookie teams

Progress: 7/8 - quick and full test runs (queued behind two other suites)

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
