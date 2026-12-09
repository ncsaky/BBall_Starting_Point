# UI notes, evening of Dec 8 (31 notes on the Home tidy-up)

Progress: 8/8 - done: second commit removes the "More" button and the leftover pages; browser tests green

**Source:** `output/ui-notes/batch-20261208-210940/notes.md` (31 notes with screenshots), sent after the user looked at
the Home tidy-up (`ui-predictive-pass-1208.md`).

## What the notes say, grouped
- Depth chart cells (1-5, 18): Roster-moves row tidy; Ratings as a row in stacked bench rows; OFF/DEF coloured;
  Injured + Two-way band rebuilt; age and height; roster-limit footer only when needed. **Worker B (Sonnet).**
- Sidebar, Settings, trade room (6-11, 13-17, 31): Tools list holds only actions (Find a player, Trade Finder,
  Trade Builder, Trade block, Trade wants, Coach rest, Stop when hurt); Home / Team / League buttons and Slideshows
  button gone; trade room's Market tab gone; Settings loses Layout and Board background; real-time clock and sim
  recap off by default; "Players speak up" chosen at save creation. **Worker A (Sonnet).**
- More award races (30): Sixth Man, All-NBA, All-Defense, All-Rookie, Executive of the Year. **Worker D (Opus),
  server side only**; the lead builds the display.
- Home screens (19-30) and background movement (12): **lead.**

## Lead's design (Home becomes four screens)
- Today and Roster stay. The Trades screen goes: the block and the wants are tools (pop-ups from the sidebar);
  "Your assets" is the block tool's editor; "On the market" leaves Home (storylines and offers cover it).
- League: storylines beside one compact block with every award race (small tables, no hero cards).
- Office: prospects (compact table) beside Your job and Staff, all at Today's density. Executives loses Candidates,
  Changes and Executive of the Year tabs (the last joins the award races; the general managers list is a pop-up).
- The strip snaps to a screen, so a screen never rests half-scrolled.
- With the page buttons gone, the lead first kept the leftover pages behind a "More" button on the picker. The user
  then said "Remove those pages" (late Dec 8): Identity, Profile, News, the trade log and the Record Book are gone,
  with `news-page.js`, `trade-history.js/.css`, `record-book.js` and `team-profile.js/.css` and their browser tests.
  `record-book.css` stays: Your job is built from its `.rb-*` parts. The playoff tables are a Home tab during the
  playoffs. On a step screen the picker is a single "Home" button.

## Boundaries
- Test only on port 8790 (`ui-test`, saves in `output/ui-workbench/pass_saves`); never the user's 8781 / 8766 tabs.
- Workers leave changes uncommitted; the lead reviews, runs the browser tests, commits and pushes.

## Resume state
- Done (2026-12-08, late evening). All three helpers' work reviewed and kept; the lead built the League and Office
  screens, the two trade tools, the general managers pop-up, the "More" and "Home" buttons and the background movement.
- Lead's changes to helpers' work: the Roster-moves row puts the control beside its label with the two facts after it;
  the heading row of the depth chart no longer wraps in a narrow window; the two small tool pop-ups are 460px wide.
- Checked on the copy (port 8790, Knicks save in season) at 1665x926 and 1366x768: all four screens, both trade tools
  with Recommended, Coach rest, Stop when hurt, Settings, More, a page away from Home and back.
- Tests: `node --test tests/*.cjs` 706 of 706; Python `test_missing_awards`, `test_dashboard_metrics`,
  `test_day_clock`, `test_sim_recap`, `test_sim_watch`, `test_display_payloads` pass. The full Python suite was not run.
- Not done, by choice: existing saves keep their stored clock and recap settings (new defaults apply to new saves);
  the old award hero cards and the block / wants / market cards still exist in the code, off every page.
- Second commit (late Dec 8): the "More" button and the five pages removed. Server code is untouched (the save still
  records trades and their grades, champions, awards, Hall of Fame classes; `record_book` and `trade_history` actions
  still answer). To bring a view back, restore its module from the commit before this one and open it as a pop-up.
  `[` and `]` now step through Home's screens. The tour's first two steps point at the screens and the tools.
- Open for the user: whether MVP / DPOY / ROTY races should apply the games rule the award teams do (a player can lead
  a race and miss All-NBA today); whether any of the removed history should return as a pop-up on Home.
