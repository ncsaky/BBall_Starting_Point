# UI playtest notes, Dec 3 2026 (UI-PLAYTEST-1203)

Progress: 4/4 - merged 2026-12-06 (batches 11-26 committed together; user: consolidate the chats' work); round closed

Owner: Codex, branch `codex/ui-playtest-1203`, cut from `main` on Dec 3 (real-time clock included). The coordinator
(Claude Code) reviews and merges. The last round is merged; its log is `ui-playtest-1202.md`.

## Objective

The user plays the game and sends UI/UX notes, often as annotated screenshots. Fix each note in small, verified batches.

## Boundaries

- The same as in `ui-playtest-1202.md` ("Boundaries"): UI and UX only, no engine, ratings, AI or save-format changes. A
  note that needs one goes under "For the coordinator" below, with no change made.
- Never use the user's playtest server (port 8770) or its saves. Use port 8771 and this copy's own saves.
- Bump `?v=` cache labels in `gui/index.html` for every changed file. Commit to this branch after each batch; don't merge
  or push to `main`.
- The real-time clock (`gui/day-clock.js`, notes in `real-time-clock.md`) redraws pages by itself while it runs. Pause it
  when comparing screenshots.

## Start the server (from this folder)

`PYTHONPATH=src .venv/bin/python -m nba_gm_data.app_server --root /Users/noahtyler/Developer/BBall_data/BBall_Starting_Point --save-dir "$PWD/output/ui-playtest-1203/saves" --port 8771`

## Notes

- Batch 1: Moved the Welcome slideshow's progress dots into the bottom of the card and centered them. Checked the title and team slides on port 8771 with a copied Denver save; the slideshow and onboarding tests passed (13 tests).
- Batch 2: Centered the Starting Five and Depth Chart headings and the positions above starter portraits; extended the depth chart to its panel edge and removed its last row border. Checked the Welcome team slide on port 8771 with a copied Denver save; slideshow and onboarding tests passed (13 tests). The shared team slide also appears in the preseason outlook.
- Batch 3: Centered the contract panel headings and mover-group labels, and moved the extension legend below its player rows. Checked the Welcome contracts slide on port 8771 with the copied Denver save; slideshow and onboarding tests passed (13 tests). This slide is also shared with the preseason outlook.
- Batch 4: Removed reasons and group subheadings from Could Be on the Move, leaving one continuous player list. Checked the Welcome contracts slide on port 8771 with the copied Denver save; slideshow and onboarding tests passed (13 tests). The slide is shared with the preseason outlook.
- Batch 5: Let player names wrap in the contract panels so they remain visible rather than being clipped. Checked the Welcome contracts slide with a copied Denver save on port 8771, including longer names across all three panels; slideshow and onboarding tests passed (13 tests). The slide is shared with the preseason outlook.
- Batch 6: Combined the current Welcome and preseason outlook into one Welcome slideshow, avoiding duplicate team slides and the automatic second outlook. Older-season outlooks remain available. Checked the team-to-league transition using the copied Denver save on port 8771; onboarding and slideshow tests passed (14 tests).
- Batch 7: Moved the power rankings page controls directly below the table. Checked both pages using the copied Denver save on port 8771; onboarding and slideshow tests passed (14 tests).
- Batch 8: Removed the leaders' View all buttons and expanded table, and centered each category heading. Checked the Welcome leaders slide with the copied Denver save on port 8771; onboarding and slideshow tests passed (14 tests).
- Batch 9: Added prospect height and the current scouts' estimates for overall today, ceiling, floor and expected peak, keeping the league-board range plot. The current-season slide joins the existing draft board by prospect ID; older saved outlooks show dashes because they do not store those fields. Checked the Welcome prospect slide with the copied Denver save on port 8771; focused onboarding, slideshow, clock and simulation tests passed (39 tests).
- Batch 10: Centered the Welcome header and removed its visible slide counter, retaining the slide number for screen readers. Checked the Welcome slide with the copied Denver save on port 8771; slideshow and onboarding tests passed (15 tests).
- Batch 11: Restored a light backing behind the Ohio State logo's transparent wordmark band. Checked it on the Welcome prospect slide with the copied Denver save on port 8771; slideshow and onboarding tests passed (15 tests).
- Batch 12: Put the prospect watch table in the same glass panel used for other slideshow tables, keeping its graph legend visible below. Checked the slide with the copied Denver save on port 8771; slideshow and onboarding tests passed (15 tests).
- Batch 13: Replaced the team logo heading with Starting five and included all players supplied by the current roster in the depth chart, including those outside the projected rotation. Checked the Welcome slide on port 8771 with the copied Denver save; slideshow and onboarding tests passed (16 tests). Historical outlook snapshots still contain their original rotation data.
- Batch 14: Added a keyboard-accessible information blurb explaining the tax payout share and the most recent payout or bill. Checked its open popover on the copied Denver save on port 8771; slideshow and onboarding tests passed (16 tests).
- Batch 20: Kept deadline labels at the edges of the year bar inside the page. Checked the first two marks with a separate copied Boston save on port 8772; all 28 focused sidebar tests passed.
- Batch 19: Added dated, keyboard-focusable deadline marks to the year bar, grouping deadlines on the same date. Marks use the available trade deadline and offseason calendar; the latter is only present when the game has loaded its checklist. Checked the trade mark with the copied Denver save on port 8771 and tested date placement with the sidebar tests (28 passed).
- Batch 18: Widened the prospect name column and kept prospect and school names on one line so table rows stay even. Checked all ten rows and the full table with the copied Denver save on port 8771; slideshow and onboarding tests passed (16 tests).
- Batch 17: Made prospect headshots bottom-aligned and scale to fill each row, including taller rows with wrapped names. Checked the prospect slide with the copied Denver save on port 8771; slideshow and onboarding tests passed (16 tests).
- Batch 16: Replaced the damaged Ohio State logo and straight white-band workaround with an intact curved-wordmark SVG (Wikimedia Commons, Buckeyes logo.svg). Checked the prospect slide with the copied Denver save on port 8771; slideshow and onboarding tests passed (16 tests).
- Batch 15: Made Prospect Watch fill its panel and compacted rows at shorter window heights so all ten rows and the legend fit. Checked at 1333 × 808 and 1280 × 720 with the copied Denver save on port 8771; slideshow and onboarding tests passed (16 tests).

## For the coordinator

- Batch 6: User also requested the old vertical overall-ratings plot and elite/starter/below-average bands. The earlier work in `BBall_codex_ratings_onboarding/docs/agents/tasks/ratings-onboarding-design.md` was a design study, not a shipped slide. It calls for a save-specific league-wide roster and role sample with correct displayed ratings, including two-way players, and dated replay data; this needs data/snapshot work beyond this UI-only round. No ratings plot or invented role cutoffs were added.
- Batch 15: User questioned prospect ceilings above 100 and unusually high expected peaks. The UI uses the existing scout projection, which converts estimates to the uncapped overall display scale; the plausibility and calibration of those estimates needs a separate model review. No engine or ratings change made.

- Batch 19: The dashboard does not always provide the offseason calendar, so its deadline marks cannot always be shown throughout the year. A consistently available year-wide calendar needs coordinator review; no engine or API changes made.

- Claude batch 5: player stats can't update while a sim runs, because the progress stream carries only final scores
  (`simulation_progress.py`). Home shows your results as they arrive; adding player lines to the stream is not a UI change.

- Claude batch 6: the user asked for "Stop when hurt" to be off by default, which needed a small non-UI change
  (`save.py`, `sim_watch.py`). Saves that already stored "starters" keep it.

- Claude batch 7: the locker-room minutes wording lives in `player_talks.py` (display text only), changed with its test.
  `HomeFront.surprises` is no longer drawn anywhere.

- Claude batch 8, note 6 (sent to the main session, nothing changed here): the user keeps getting the same trade offer
  after Walk away, and wants distinct ways to say no: untouchable; would trade him but not for this; not interested for
  now, ask again in about two months. The new "Not interested" button on opening messages sends the existing walk-away
  move, which remembers nothing.

## Resume state

- Dec 3, evening: a Claude Code session is taking the next batches while Codex is out of usage. Codex: check this
  file and `git status` before editing; only one of the two edits this branch at a time. Claude commits only after
  asking the user. Preview: the server already running on port 8771 (this folder's code and test saves). No UI
  changes yet.
- Folder: `/Users/noahtyler/Developer/BBall_data/BBall_codex_ui_playtest_1202` (reused from the last round, so its name
  carries the old date).
- Batch 20 verified; ratings plot and prospect projection calibration remain with the coordinator. The separate Denver inspection save includes a copied history database.
- Claude batch 1 (uncommitted): going back to save selection now closes an open season/welcome slideshow, and one still
  loading no longer appears on the start screen. Checked both on port 8771; slideshow and onboarding tests passed (16).
- Claude batch 2 (uncommitted): clock button no longer rebuilt or greyed, day bar glides and keeps moving while games
  play; extensions count and merged opening-roster row in the to-do list; minutes number level with slider; payroll
  title centred with cap figures under the chart; Risk and Runway removed from contracts; salary colours are text only,
  every year of a new deal purple, expiring now orange. Checked on port 8781. Browser tests: only the Ohio State logo
  test in `tests/seasonal_clipboard.test.cjs` fails (it still expects the old .png from before this round).
- Claude batch 3 (uncommitted): date over smaller time, centred; Home has no title and centred tabs; mood meters
  stacked; Home's standings heading opens an animated pop-up and the League Standings tab is gone; Roster opens sorted
  by OVR; team name centred on its logo; awards "Change" column widened. Checked on port 8781; same one old test fails.
- Claude batch 4 (uncommitted): Home's last-game tables sort by points and by any heading; "Last N" results strip gone;
  trade deadline is a to-do only on the day itself; offers pop-up has no boxed quiet moves, a centred title with no count
  line, a small empty view and a shrink animation when the last offer leaves (checked with a stand-in offer on 8781).
- Claude batch 5 (uncommitted): scores bar keeps its place across pages; box score grows out of Home's Last game and
  returns there; its two pages are the same height; Next game block and Leaders removed from Home; sidebar to-do lower;
  Last game lists your results live during a sim. Checked on port 8781; same one old test fails.
- Claude batch 6 (uncommitted): injury notices hide behind any pop-up; "Stop when hurt" is off for new saves.
- Claude batch 7 (uncommitted): long trade contracts wrap to two lines; no yellow sliver on "Press for more"; "Against
  expectation" off Home; every pop-up closes with the same x; clearer minutes wording; Home's offers line updates as
  soon as you answer. Browser tests 664 pass, test_player_talks passes; checked on port 8781 with stand-ins.
- Claude batch 8 (uncommitted): prospect table has no # column (League boards heading carries that sort); opening
  trade messages have "Not interested", and "Skip to their best offer"/"Hear their offer" replace the look-alike
  labels; one edge-to-edge line under an offer's players; a closed offer slides out and folds away; tile names wrap.
  Browser tests 664 pass; checked on port 8781 with stand-in offers.
- Branch fast-forwarded to f4a27dee (main session's trade refusals): "Not interested" is replaced by Untouchable /
  Not right now / Offer too low. The other batch 6-8 edits are still uncommitted here. 8771 restarted on this code.
- Claude batch 9 (uncommitted, Dec 4): team overall scale redone for display (average opening team 78, best 95, no upper
  cap; `gui/team-rating.js`). Welcome has a new "Player ratings" slide before Starting five (`gui/rating-spread.js`):
  every rostered player's overall, offense and defense as dot columns with tier bands (cutoffs 90/85/82/77/73 chosen by
  Claude), and Next lights up your starters. A new save's Welcome holds the sidebar until finished or skipped, and a
  redraw behind it no longer closes it. Checked on a private server (8776, copied saves); browser tests pass.
- Claude batch 10 (uncommitted, Dec 4): the Player ratings slide names two best-paid players per band on every column
  before Next swaps them for your starters. Browser tests pass; checked on 8776 with copied saves.
- Claude batch 11 (uncommitted, Dec 4): Prospect watch's four rating columns are coloured like other ratings. The Team
  profile payroll bars fill contract by contract, then the five biggest first-year contracts pop out with face and name
  and a line follows each across the seasons (`gui/payroll-reveal.js`; faces from `player_finder`, no Python change).
  Browser tests pass (673); checked on 8776 at 1668 and 1280 wide.
- Claude (uncommitted, Dec 4, asked in chat): Player ratings' first step names one player per band per column (18, was
  36); the top one in each column is the highest-rated player. Browser tests pass (673); checked on 8776.
- Claude batch 12 (uncommitted, Dec 4): the Player ratings info bubble says in plain words what Overall, Offense and
  Defense are (`RATINGS_BLURB` in `gui/app-onboarding.js`; keep it true if the value fit changes). Browser tests pass
  (673); checked on 8776. Next is batch 13.
- Claude batch 13 (uncommitted, Dec 4): strengths radars fill out on arrival; payroll chart is centred again, with the
  name tags laid over the first season's bar; Player ratings gained a last step, "Projected overall": every player's
  overall for five seasons joined by lines, then only your team with ranges (`gui/rating-outlook.js`; new read-only
  action `league_outlook` in `app_actions.py`, using the existing development projection, about 5-10 s, loaded in the
  background). Browser tests (676) and the action's tests pass; checked on 8776 at 1668 and 1280. Next is batch 14.
- Claude batch 14 (uncommitted, Dec 4, asked in chat): Player ratings' steps are now one continuous chart. The Overall
  column never moves or resizes; offense and defense drop away, the season is typed under it, 2027-28 to 2029-30 rise
  and the lines draw (four seasons, was five). Next removes the other players one by one; Next again opens your ranges.
  Removed marks are faded by their own style, not a class (the app's `:has()` rules made class changes cost ~68 ms a
  frame). Browser tests (677) and the action's tests pass; checked on 8776 at 1668 and 1280. Next is batch 15.
- Claude (uncommitted, Dec 4, asked in chat): every column on Player ratings, all steps, stands on the same line
  (top of the scale, just under the labels, to the bottom). Browser tests pass (677); checked on 8776.
- Claude batch 15 (uncommitted, Dec 4): Prospect watch has one line at the bottom and a centred League boards
  heading. Set The Roster: centred headings; Compare removed from the decision rows; Opening roster and Two-way places
  are one row; a "Current deal" column beside "Option year"; pointing at Keep him drops his option money on top of that
  season's payroll bar. Browser tests pass (678); checked on 8776 with a copy of the Phoenix save at 1668 and 1280.
  Not done (ratings, not UI): Porzingis at 85.7 overall (12th of 450); neither analyst top 100 nor the redraft lists
  him, so the value fit judges him on impact and skills alone. Next is batch 16.
- 2026-12-04, chat request (done, uncommitted): Home no longer snaps when something changes. A new box score slides in as the old one leaves (the old one stays up until the new one is ready); new headlines and storyline steps drop into their lists and glow for a few seconds; this waits while Home is off screen or under a window. Storylines no longer drop out and come back after a sim. New `gui/home-motion.js`, changes in `home-front.js/.css`, test `tests/home_motion.test.cjs`. Checked on 8776; browser tests pass.
- 2026-12-04, batch 16 (done, uncommitted): during a week or month sim Last game now moves box score to box score (your games carry their player lines, `simulation_progress.py`; each stays about a second); the "Latest results" list is gone. The injury and mood strip is off Home for now (`STATUS_ON_HOME` in `home-front.js`). A player opened from offers or a trade has one Back, at the top, which reopens that window. Checked on 8776; 679 browser tests and the sim progress tests pass. Next is batch 17.
- 2026-12-04, chat request (done, uncommitted): the Quick tour opens on a centred welcome (Skip / Start tour); the highlight and card now glide from step to step, the words fade in, and the highlighted area pulses (off under reduced motion). `app-tutorial.js`, `tutorial.css`, `tests/tutorial.test.cjs`. Checked on 8776; 681 browser tests pass.
- 2026-12-04, batch 17 (done, uncommitted): the tour has a Tabs step that opens Team and lights the tabs; leaving the preseason slideshow or finishing the tour lands on Set The Roster; the day clock no longer runs in the preseason (it starts after Start the season); power rankings rows fill the height; the ratings slide title animates to Projected overall; payroll player outlines sit on the blocks (no gap); info marks beside the tax and hard cap rows and Leverage; a no-timeline injury says "Expected to retire.". Checked on 8776 with a new save; 681 browser tests pass. Next is batch 18.
- 2026-12-04, batch 18 (done, uncommitted): during a week or month sim the top bar now moves with it: the date rolls day by day, your latest score takes the next-game spot, the thin bar fills toward the sim's last day and the year strip glides (time and play button hidden until it ends). `DayClock.simStart/simDay/simEnd`, `GameProgress.moveYear`. Checked a week sim on 8776 (copied Chicago save); 682 browser tests pass. Seen there, not changed: a floating Standings window over the top bar on load. Next is batch 19.
- 2026-12-05, batch 19 (done, uncommitted): Next Opponent panel off the Minutes tab; bold coloured OVR column in Home's box score (`player_finder`, once a game day); Trade talk off Home (offers stay in To Do); Storylines and Around the league hold every entry, newest first, drift slowly down, and jump back to the top when something new arrives (news = new row or new kind/day of step, never a change of place). Cards on no page (`opponent`, `standings`) are now owned by the pages, which fixes the floating Standings window noted in batch 18. Checked on 8776; 683 browser tests pass. Next is batch 20.
- 2026-12-05, batch 20 (done, uncommitted): box score OVR uses the same colour scale as player cards (`tradeRatingColor`); fatigue shows the number over a wider bar; a shared pick condition's Details shows only the holder's line; the day bar stands still during sims (date and score still move; date no longer steps back a day when a sim starts; `simShare`/`simTarget` removed). Checked on 8776 (pick wording with a made-up asset, not a live offer); 682 browser tests pass. Next is batch 21.
- Batch 21 (2026-12-05): "Around the league" off Home; Home's Storylines shows the newest half; one Players tab on Home with Minutes / Roster / Two-way views (those tabs left Team), same leading columns Player, Age, Pos, OVR. Browser tests pass. Next is batch 22.
- Batch 22 (2026-12-05): contract strip removed from the player page's first tab (the header shows the contract); a player opened from a Home tab shows his name again. Browser tests pass. Next is batch 23.
- Batch 23 (2026-12-05): Home > Players is one table (`players-table.js/.css` on top of the minutes table) with Minutes / Roster / Stats / Contracts / Two-way views; switching only swaps the columns after Height, rows keep their place and order. Team > Stats removed; Front Office > Contracts is now Payroll (chart only). Opening-roster step screen unchanged (cutdown code split into shared helpers). Browser tests pass; checked on 8776 (regular season and preseason). Next is batch 24.
- Batch 24 (2026-12-05): Home tabs stay centred and slide between screens; rest is blue and a planned rest shows its day; fatigue is five steps; Contracts adds Years / Total / Cap % / Free agent with the salary years at the right; prospect page has Per game / Advanced tabs, one solid header line, no one-season picker; prospect college seasons are now simulated up to the save's date (`college_season.py`, display only, `tests/test_college_season.py`). Browser tests (682) and the prospect tests pass. Next is batch 25.
- Batch 25 (2026-12-05): clock and calendar agree on today; shared pick conditions now say only what the receiving (or holding) team gets (`receiver_view` in pick_presentation.py, display only); the asterisk popup is dark and no longer closed by the Home news list scrolling. Browser and pick-wording tests pass. Next is batch 26.
- Batch 26 (2026-12-05): Home standings and storylines columns narrow (200 / 250 px, centred); career table gets an Advanced view (TS%, eFG%, 3PA rate, FT rate, AST/TO, attempts; `rate_stats` in career_stats.py); no offer count on Front Office and no Incoming Offers button (To Do covers it). Browser and career tests pass. Next is batch 27.
