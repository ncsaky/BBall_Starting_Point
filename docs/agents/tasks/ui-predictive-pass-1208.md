# UI predictive pass (Dec 8, afternoon)

Progress: 8/8 - done, committed; waiting on the user's feedback

**Ask (user, 2026-12-08, before leaving for a few hours):** take a predictive UI/UX step. Keep the bones (Home as one
sideways strip, pop-ups for tools), but polish, regroup and add what he would ask for next. His own pointers:
- Sidebar pages are becoming redundant; put **tools** there (trade builder, trade finder...), not information pages.
- Screen one should be the essentials: calendar, standings, a **small version of assigning minutes and seeing
  injuries**, the last game's box score, maybe some player stats.
- Another screen: trade assets, what is on the block, what you want; a **Recommended** button for the block and the
  wants, so one click approves them.
- Starting five and depth chart: good idea, but the layout inside each cell is rough with several boxes ticked;
  overall should sit with offense and defense, and **roles should be their own tick box**.
- A lot of Home "looks rough, doesn't fit the language, is laid out poorly, or should be next to different items".

## Plan (M = 8)
1. Look at the current state (done). 2. Screenshots before (done: scratchpad `shots/before`).
3. Home regrouping (`card-pages.js` `homeLayout`, `home-front.js`): Today = last game | rotation (new, compact
   minutes + injuries + season stats) + standings | calendar. Storylines moves to its own column beside the award
   races. Staff sits with Your job. Order: Today, Your team, Trades, League (storylines, awards), Prospects, Office.
4. A screen picker in Home's header (click to glide; follows the scroll).
5. Sidebar: a Tools group (trade builder / finder / market, find a player, payroll, draft picks, standings, leaders,
   storylines, staff), all pop-ups.
6. Trades screen: your assets by value, the block, the wants; **Recommended** for both (new read action
   `team_block_recommendation` in `app_actions.py`, from `transactions.trade_block_score`; wants use
   `trade_wants.suggested_wants`, already in the wants payload as `suggestions`).
7. Depth chart cells: Ratings = OVR / OFF / DEF; Roles its own box; labelled rows when several boxes are ticked.
8. Check in the game (test server `ui-test`, port 8790, saves in `output/ui-workbench/pass_saves`), browser tests,
   style guide + status + board, commit and push.

## Boundaries
- GUI files under `src/nba_gm_data/gui/`, plus one read-only action in `app_actions.py` (no save format change).
- Test only on port 8790 with the copied saves; never the user's 8781 / 8766 tabs. Hold the real-time clock
  (`localStorage nbaGmDayClock[save].paused`) or the test save plays days by itself.
- Screenshot tool: scratchpad `shoot.mjs <save> <outDir> <steps.json>` (headless Chrome, port 8790).

## Resume state (done 2026-12-08)
What shipped:
- **Six screens, each one page wide**, with a picker beside the date (`home-desk.js` `jump` / `sync` / `mark`;
  `homeLayout` `screen("today" | "team" | "trades" | "league" | "prospects" | "office", ...)`). The strip's width now
  counts the gaps, so no neighbour peeks in.
- **Today**: last game | Rotation (`HomeDepth.mini`: sliders, OUT with games left, PTS / REB / AST, Set minutes /
  Discard when changed) | standings; the month under the last two. Offseason: payroll strip, Biggest deals, Can be
  extended, Rotation.
- **Trades**: "Your assets" (`HomeDesk.assetsMarkup`, card `home-assets`) | Trade block, Wants, "On the market"
  (`league-block` is back on Home). **Recommended** on the block and the wants (`HomeDesk.openRecommended`).
  Server: `team_block_recommendation` (in `team_assets_payload` as `block_recommendation`, user's team only).
- **League**: Storylines band (card `home-stories`, `HomeFront.storiesPanel`) over the three award races.
- **Office**: Staff beside Your job.
- **Depth chart**: Ratings = OVR / OFF / DEF, Roles its own box, labelled rows when two or more boxes are ticked.
- **Sidebar Tools**: Find a player, Trade Finder / Builder / Market, Payroll, Seasons ahead, Draft picks, League
  leaders (`card-pages.js`, `data-pages-tool`, `data-pages-trade`).
- Fix: the Trades cards could stay on "Loading…" when the dashboard was redrawn while the assets were being read
  (`assets-desktop.js` `loadOpenedAssetsCard`).
- Style: `gui/home-pass.css` (new, loads last). It was typed in a short form and expanded once; the expanded file
  is the real one, edit it directly.

Checked: screenshots of every screen on three copied saves (Knicks in season, Nets training camp, Spurs preseason);
Recommended wants published three wants and the Add buttons listed two players and a pick on the copy; browser tests
(`node --test tests/*.cjs`, 700 pass, new `tests/home_desk.test.cjs`); Python `test_team_block`,
`test_team_wants_read_context`, `test_trade_wants` and the three tests that read the assets payload. The full Python
suite was not run (UI pass, one read-only server function).

Not done, for the user to decide:
- The Team and League sidebar pages are still there (Identity, Profile, standings...). They could become tools or go.
- Preseason Today: "Last game: No games yet." leaves its column empty until the first game.
- Office's lower half is empty; room for owner mood, job security history or the staff's work.
- The recommended block is empty for teams with nobody the computer would shop (the Knicks and Spurs copies); it says
  so. A softer second tier ("if you had to list someone") would be new behaviour to agree first.
- The wants rows still read as terms ("SG · OVR >= 74.2"); the Recommended pop-up has plain headlines, the list does not.
- Minute sliders on Today and sidebar tool clicks were checked by eye, not by an automated click test.
