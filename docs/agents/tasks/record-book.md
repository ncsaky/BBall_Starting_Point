# RECORD-BOOK: the record book (board "Next up" item 4, first slice)

Progress: 7/7 - report written, row set to review

Owner: Claude (side session, branch `claude/priceless-wright-5d7886`, worktree `infallible-kowalevski-9641a3`). Started 2026-11-30.

## Report (plain language)

**What changed:** the League page has a new **Record Book** tab. It remembers what has happened in your save:

- **Champions:** every season's champion, their record and seed, who they beat in the Finals and how (4–2), and the
  Finals MVP. Above the table, a banner for every team that has won, with its number of titles.
- **Awards:** pick an award (MVP, Finals MVP, Defensive Player, Rookie, Sixth Man, Most Improved, All-NBA...) and see
  every winner by season with his line, plus a "Most won" list beside it. It reads whatever awards a season holds, so
  Coach of the Year, All-Defensive and All-Rookie (branch `claude/missing-awards`) appear on their own once that
  branch merges. Coach of the Year shows the coach, not a player.
- **Franchises:** all 30 logos in a row (a small number for titles); pick one to see its titles, Finals trips, playoff
  trips, best and worst records, every season with its result, and its top ten players in points, rebounds, assists
  and games, career or single season.
- **League Records:** the best single seasons by any player (per game; you must play 70% of the games, 58 of 82),
  and the best and worst team records.
- **Your Résumé:** your seasons as general manager, your record and win percentage, playoff trips, Finals, titles,
  and every award your players (or your coach) won.

A new save's first season has nothing finished, so the page says "No finished seasons yet" and shows no real-world
history. The live season counts once its Finals end (before the summer rollover files it away). Every table sorts by
clicking a heading; clicking a player opens his page; clicking a banner or logo opens that franchise.

**Checked on a real save** (`pages_newleague`, copied to a scratch folder, Boston, June 2027 after one finished
season): Lakers over Detroit 4–2, Dončić Finals MVP; all 22 award winners; Boston 45–37, lost in the second round.
Screenshots in `output/record-book/` (franchises, All-NBA, league records). The book takes about 0.1 s to build once
the save is open.

**One thing to know:** the saved season stats keep a traded player's whole season in one row (not split by team). The
record book shares such a season between his teams by the games he played for each (read from the schedule), for
career totals; a split season never counts as one team's single-season record. Exact per-team numbers would need the
game engine to store per-team season rows (not done; `sim.py` belongs to another chat).

**Speed:** nothing changes in normal play. The page asks the save only when it is on screen, and again only when the
save, season or phase changes; never during a sim.

## What was built

- `src/nba_gm_data/record_book.py`: reads `season_history` (with archived detail put back through
  `season_archive.full_season_history`) plus the live season once its Finals are over. Generic over award codes.
- `app_actions.py`: `record_book` action (`record_book_payload`), adds a picture for every person shown (from the
  universe, made-up players and staff in the save; it does not build the save's league, which took 18 s on this save).
- `gui/record-book.js` + `gui/record-book.css`: the page. Hooks: one line in `app.js` (the empty panel in the season
  dashboard), one card in `card-board.js`, one page in `card-pages.js` (League group, last tab), one icon in
  `window-icons.js`, two lines in `index.html`.
- Tests: `tests/test_record_book.py` (12: a save with two fake finished seasons, champions, generic awards with a
  coach award, an unknown award code, franchise records, a traded player's split season, league records, résumé,
  empty new save, live season, archived seasons, play-in results, and the app action on a new league save);
  `tests/record_book.test.cjs` (7: empty state, stale answer ignored, champions, sorting, awards, franchises, league
  records and résumé).

## Test results

- Focused: `tests.test_record_book` 12/12; `record_book.test.cjs` 7/7; all browser tests 518 pass, 0 fail.
- Quick run: see the board row (filled in at the end).
- Full suite not run (the change adds a module and one read-only action; no shared engine or save code changed).

## Follow-ups (not done)

- Per-team season stat rows in the engine, so traded players' franchise numbers are exact.
- Next slices of item 4: yearly trade re-grades, re-drafts, reporters grading trades, retirement send-offs, Hall of
  Fame, championship banners in the arena.
- `docs/agents/STATUS.md` not updated here (the coordinator keeps it).

## Resume state

Done. Branch committed, not merged. `.claude/launch.json` has a local `record-book-preview` entry (port 8781) that was
not committed.
