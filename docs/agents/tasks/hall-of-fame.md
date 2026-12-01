# HALL-OF-FAME: send-offs, a Hall of Fame, championship banners

Progress: 8/8 - done; in review (banners built in the look the user picked)

**Objective** (board "Next up" item 4, the rest): a proper farewell when a great retires; a Hall of Fame with a yearly
class (record-book view, news, season-end slides); the user's championship banners hanging in the arena background
(mock-ups first; the user picks a treatment before the final build).

**Boundaries:** game results unchanged (selection reads stored careers only). New module `hall_of_fame.py`; small hooks
in `save.py` (retirement report, offseason); read-only app action; `season_slides.py` season-end flow only (the
after-sim recap chat owns its own slideshow); GUI: `record-book.js`, new `send-off.js`/`.css`, `arena-banners.js`
(mock stage, not loaded by the game yet).

## Report (2026-12-01)

**TL;DR.** When a real career ends, the game now sums it up and shows a farewell card that opens by itself in the
offseason (LeBron James: 24 seasons, 4 titles, 4 MVPs, 21 All-NBA teams, his season-by-season arc). Each summer a
Hall of Fame class is voted in from players retired three or more seasons, announced in the news and the year-end
recap, and kept in a new Hall of Fame view in the record book. Your team's championship banners (real ones and those
won in the save) now hang in its arena background, in the rafters look the user picked.

**Send-offs.** When a player retires (or an unsigned veteran's career quietly ends), his whole career is summed up once
and kept in the save: his real seasons before the save began, every season the save played, his awards and his titles.
A career that scores 45 or more on the Hall of Fame score (about 38 of today's players), or a franchise icon, gets a
send-off: a news item ("LeBron James retires after 24 seasons: 4 titles, 4 MVPs, 4 Finals MVPs.") and a farewell card.
The cards open once, as a short "Farewells" slideshow, when the offseason starts (re-signing or free agency), and can be
reopened from Settings with the other slideshows. Each card: picture, years and seasons, his teams with seasons at
each, career totals and per-game line, what he won (titles in gold), a bar a season (taller is a better season; gold
caps on title seasons; his best season bright) and his best season's line.

**Real awards.** The save has no real awards from before 2026, so they are now a data file:
`data/research/nba_awards_2004_2026.json`, read from Basketball-Reference's award pages on 2026-12-01 (All-NBA,
All-Defensive, MVP, Finals MVP, Defensive Player, Rookie, Sixth Man, Most Improved; 2003-04 to 2025-26, which covers every
season of every player in the 2026 league; 192 players; counts match 23 seasons exactly). Matched to game players by
name. Titles before 2026 come from the existing real champions file.

**The Hall of Fame score** (`hall_of_fame.py`, 95 = a sure thing on the first ballot, 57 = can get in):
career value x 0.30 + best five seasons x 0.45 + awards + titles. Career value is each season's box-score line
(scoring efficiency, points, rebounds, assists, steals and blocks, turnovers, minutes) weighted so a career adds up to
roughly real career win shares (fitted on 62 active players against Basketball-Reference: typical error 9; LeBron
246 against 278 real, Curry 160 against 149, Gobert 120 against 127). Awards: MVP 10, Finals MVP 5, Defensive Player 4,
All-NBA First/Second/Third 6/4.5/3, All-Defensive 2/1.25, Rookie and Sixth Man 1, Most Improved 0.5; each title 4.
Box-score value alone over-rated rebounding centres without recognition (Towns, Sabonis, Vučević, Jarrett Allen came
out near Klay Thompson and Draymond Green), so awards and titles carry more. Checked on today's players as if they
retired now: 12 sure things (LeBron 302 ... Westbrook 100), then Lillard 90, Embiid 85, Draymond 84, Butler 77,
George 72, DeRozan 63, Klay 58, Lowry 57 on the line, Love 55, Vučević 49, Conley 47 below: 28 at 57 or more, about the
number of today's players expected to get in.

**How many get in.** Basketball-Reference's list shows about 3.5 NBA players inducted a year since 2006 (2 to 7,
counting old-timers picked by committees; 2025 had two, 2026 one). Each summer: everyone eligible at 95 or more goes in
on his first ballot; then the best of the rest at 57 or more fill the class to three, so borderline careers wait a
few summers, as real ones do. A class can be empty.

**The waiting period: three full seasons** (the real rule is four, cut from five in 2015; briefly three for 2018). A
save is usually about ten seasons; with four, a star who retires in the first summer would only be eligible in the
fifth and most saves would see two or three classes.

**When.** The class is chosen when the Finals end (it reads only players retired three or more summers ago), so the
year-end recap has a "Hall of Fame class of 2031" slide with a plaque for each member, and the news carries it. The
summer's retirements are remembered when the offseason opens, after the recap.

**Record book > Hall of Fame:** Inductees (plaques by class, newest first), Farewells (every send-off, by summer) and
Waiting (retired careers above the bar not yet in, with the year each becomes eligible). A plaque opens the farewell card.

**Checked in the game** (preview on port 8779, copies of two saves in `output/hall-of-fame/saves/`):
- `pages_newleague` (Boston, June 2027): the real offseason hook remembered that summer's three retirees (LeBron James,
  Mike Conley, Brook Lopez), wrote three news items and queued the Farewells, which opened by themselves after the
  welcome. 0.24 s of processor time.
- `was_2042924254` (Washington, four seasons, older save): its past retirements replayed through the same functions:
  class of 2029 Chris Paul; class of 2030 Damian Lillard, Draymond Green and Paul George; Jrue Holiday waiting.
- Screenshots in `output/hall-of-fame/`: `farewell-lebron-james.jpg`, `farewell-draymond-green.jpg`,
  `farewell-chris-paul.jpg`, `record-book-hall-of-fame.jpg`, `recap-class-slide-layout-check.jpg` (layout check with
  stand-in members, not a real class).

**Banners: the mock-ups (the user picked A, see the final section below).** Drawn in the browser into the team's arena picture (so they drift and blur
with it), lit like the room and softened to the photo's blur: `gui/arena-banners.js` (not loaded by the game yet).
Real titles from the arena tools' list (checked 2026-11-24 against Wikipedia) plus titles won in the save. Sheets:
`output/hall-of-fame/banners-mockups-background.jpg` (three looks x Boston, Golden State, Memphis) and
`banners-mockups-in-game.jpg` (Boston behind the game).
- A. Rafters: one banner a title in two staggered rows hung beside the scoreboard. Works from one title (Memphis) to
  nineteen (Boston).
- B. Close to the camera: the newest four, big and out of focus in a top corner. With one title it is a smear, and in
  the game it sits behind the sidebar.
- C. One combined banner listing every year. Clean; with one title it is mostly empty cloth.
- Found while mocking: the page glass covers almost the whole picture and the drifting picture crops its top ~5%, so
  banners must hang lower than real rafters to show; in the game all three are subtle. Several offseason photos are
  already close-ups of real banners (Chicago, Miami, the Lakers' retired jerseys, Orlando): the final build skips
  those or uses the season photo. Each arena photo needs its scoreboard position set by eye (59 pictures).

**Tests:** `tests/test_hall_of_fame.py` (11: season value, a real great on real data, real plus save careers, award
grouping, send-off once with its news, farewells open once, wait period / locks / bar / class size / empty class,
every lock goes in, the recap slide, the offseason hook), `tests/send_off.test.cjs` (5: card, card without honours or
picture, plaque, record book Hall of Fame view, slideshow slides), a new assertion in `tests/test_record_book.py`.
Quick suite and browser tests (`run_tests_parallel.py --quick --js --workers 2`): 2,795 Python tests, 0 failures, browser tests all passed. The full suite has not been run (a small hook in
`save.py` passes the save's folder to the offseason retirement step and calls `remember_careers`; no game result
changes).

**Speed:** nothing added to the season. Once a summer: one pass over the season archives when there are retirees
(0.24 s on a one-season save).

**Not done / follow-ups:** the final banner build (after the pick); real awards before 2003-04 are not needed for
today's league; the send-off card and plaques are shown in the game's dark glass only.

## Banners, final (user picked "A: Rafters", 2026-12-01)

**What it does.** Your team's arena picture now has its championship banners hanging in it: the franchise's real
titles plus every title it wins in the save, one banner a title, in two staggered rows hung beside the scoreboard,
oldest at the outer ends. A new title appears in the picture as soon as the Finals end. Screenshots:
`output/hall-of-fame/banners-final.jpg` (Boston 18, Golden State 7, Memphis with one title won in the save, Boston
behind the game).

**How.** `gui/arena-banners.js` paints the banners into the picture in the browser (lit like the room, softened to
the photo's blur without canvas filters, so it works in every browser), once a session per picture and set of titles;
`arena.js` swaps in the painted picture when it is ready, so the drift, lean and cross-fade carry on as before.
`gui/assets/arenas/banners.json`: real titles (79 NBA titles 1947-2026, every one but the defunct Baltimore Bullets'
1948, from the arena tools' list checked 2026-11-24 against Wikipedia; plus the Nets' and Pacers' 5 ABA titles, labelled
"ABA CHAMPIONS"; conference titles are not championships), team colours, and each of the 59 pictures' scoreboard
position, read by eye from a grid sheet. 14 pictures get no banners: they already show real banners or retired jerseys
(Chicago's season photo, the Lakers' season and offseason, Miami, Orlando and Brooklyn offseason, Toronto playoffs and
offseason, Charlotte's drawn arena) or are court-level close-ups with no roof in view (Boston, New York and Washington
offseason, Cleveland offseason, Detroit). On those the banners show in the team's other pictures. The save summary
sends `titles_in_save` (`hall_of_fame.titles_won_in_save`, from the franchise ledger the save keeps each summer, the
season history and a finished live season).

**Speed:** painting one picture takes a fraction of a second, once a session; nothing during a sim.

**Tests:** `tests/arena_banners.test.cjs` (4: every picture has settings and the real titles add up; real plus save
titles; pictures without banners and the no-titles case keep the plain file; banners never over the scoreboard and
every title hung for 1, 2, 7 and 19 titles), one more in `tests/test_hall_of_fame.py` (titles won in the save). All
532 browser tests: none failing (one existing skip). Quick suite rerun: 2,796 Python tests, 0 failures; full suite not run.

## Resume state
- Branch `claude/reverent-poitras-ad562d`. Preview: launch entry `hof-preview` (port 8779), saves in
  `output/hall-of-fame/saves/`. Mock helpers: load `/arena-banners.js` in the page, `ArenaBanners.compose(url, {style,
  years, main, second, clear})`.
- Banners built in the rafters look (user's pick). Nothing waiting on the user.
