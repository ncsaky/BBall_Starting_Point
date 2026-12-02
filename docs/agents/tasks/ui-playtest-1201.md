# UI playtest notes, Dec 1 2026 (UI-PLAYTEST-1201)

Progress: 4/4 - twenty-second batch verified, waiting for more notes

Owner: Codex, branch `codex/ui-playtest-1201` (cut from `main` at 2f5f046b, the same commit as the user's playtest
branch `playtest/2026-12-01`). The coordinator (Claude Code) reviews and merges.

## Objective

The user plays `playtest/2026-12-01` (Stage 2 is the default for new saves; the draft lottery is a mid-May event) and
sends UI/UX notes, often as annotated screenshots. Fix each note in small, verified batches on this branch.

## Boundaries

- UI and UX only: files under `src/nba_gm_data/gui/`, the GUI parts of `app_actions.py` only when a note needs data the
  screen lacks, and their tests. No engine, ratings, AI or save-format changes; a note that needs one goes under
  "For the coordinator" below, with no change made.
- Follow `docs/UI_STYLE_GUIDE.md` and `docs/UI_INTERACTION_GUIDE.md`, and AGENTS.md section 2 rule 12 (tables). The
  user's standing UI taste: little text (no kicker lines or captions that repeat the heading), clickable things look
  like buttons, check every text, button and hover against its real background (no grey on grey, no black on white
  fills), side-by-side tables line up, every table sorts.
- Other chats are changing these areas right now; touch them only for the note at hand and say so in the note:
  trade talks (`gui/trade-talks.js`/`.css`, `gui/executives.js`/`.css`), the owner meter and press conferences
  (`gui/executives.*`, the owner parts of the Home page), the lottery window (`gui/lottery-event.*`).
- Test on your own server port with copied saves, never the user's playtest server (port 8770) or saves.
- Bump `?v=` cache labels in `gui/index.html` for every changed file.
- Commit to this branch after each batch (the coordinator merges; don't merge or push to `main`).
- Tests for a batch: the focused browser tests for the changed screens (`node --test tests/<name>.test.cjs`) and
  `.venv/bin/python scripts/run_tests_parallel.py --js --match <module>` for touched Python; no full suite.

## Notes

### Batch 1: Preseason Outlook, Power rankings

- **Comment 1.** Reduce the blank space between the Power rankings title and the table. Aligned the table with the top of the slide body. Files: `gui/season-slideshow.css` and its cache label in `gui/index.html`. Checked on screen at 1333 × 808 on port 8771 with the copied `fresh23.json` career. The gap fell from 59 px to 12 px on that save.
- **Comment 2.** Show the full text in the Note column. Let notes wrap to as many lines as needed and rows grow to fit. Same files. Checked on screen with the same save, including Boston's three-line note. Chrome measured 30 notes with no clipping at 1333 × 808 and 1100 × 700. The final row was reachable by scrolling at the smaller size.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 2: Preseason Outlook, Team profile

- **Comment 1.** Keep both Strengths and Payroll inside the card. Sized both panels to the available height and let the charts shrink to leave room for the radar legends and the payroll table. The slide scrolls when the window is too short or when the panels stack. Files: `gui/season-slideshow.css` and its cache label in `gui/index.html`. Checked on screen at 1333 × 808 on port 8771 using a copy of the Orlando career. Both panels fit, including the Defense legend and Tax payout share row. At 1333 × 620 and 1050 × 720, checked that the final payroll row is reachable by scrolling.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 3: Preseason Outlook, Power rankings and Continuity

- **Comment 1.** Give every Power rankings row the same height while keeping the full notes visible. Both tables share a row height sized to the longest wrapped note. Files: `gui/season-slideshow.js`, `gui/season-slideshow.css`, and their cache labels in `gui/index.html`. Checked on screen on port 8771 with the Orlando copy. All 30 rows were 60 px tall at 1333 × 808 and 33 px tall at 1050 × 720, with no clipped notes. Checked sorting across both tables, resizing, leaving and returning to the slide, and scrolling to the final row.
- **Comment 2.** Reduce the blank space under the Continuity heading. Moved its legend and chart to the top of the slide body. Files: `gui/season-slideshow.css` and its cache label in `gui/index.html`. Checked on screen with the same copy at 1333 × 808. The heading-to-legend gap dropped from 66 px to 12 px.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 4: Preseason Outlook, Last season's leaders

- **Comment 1.** Fit the nine preview tables without scrolling and show full player names and headings. Reduced each preview by one row, tightened the space between rows of tables, and let names and the stat heading wrap. Files: `gui/season-slideshow.js`, `gui/season-slideshow.css`, and their cache labels in `gui/index.html`. Checked on screen on port 8771 with the Orlando copy at 1333 × 808. All nine tables fit with four rows each and no clipped names or headings. Opened View all and returned to the previews. The copied season had no award-winners panel.
- **Comment 2.** Hide the destination abbreviation on team changes. Moved it into screen-reader text so the cell shows two logos and an arrow and still sorts by the destination abbreviation. Unchanged teams still show their logo and abbreviation. Files: `gui/season-slideshow.js` and its cache label in `gui/index.html`. Checked on screen on the same copy, including Jaylen Brown's move from Boston to Philadelphia.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 5: Preseason Outlook, Power rankings without scrolling

- **Comment 1.** Remove scrolling from Power rankings while keeping uniform rows and the full notes. Put the full league in a single wider table with Previous teams and Next teams controls. The number of rows per page follows the available height. Column headings still sort all 30 teams. Files: `gui/season-slideshow.js`, `gui/season-slideshow.css`, their cache labels in `gui/index.html`, and `tests/season_slideshow.test.cjs`. Checked both pages on screen at 1333 × 808 on port 8771 with the Orlando copy. All 30 teams appeared across two pages of 15 with uniform rows and no clipped notes or scrolling. Also checked all three pages at 1050 × 620, keyboard paging, and sorting across pages.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 6: Preseason Outlook, Power rankings hover

- **Comment 1.** Remove the misleading highlight when hovering over a Power rankings row. Scoped the change to the display rows of this table. Files: `gui/season-slideshow.css` and its cache label in `gui/index.html`. Checked on screen on port 8771 with the Orlando copy at 1333 × 808. Denver's row looked the same before and during hover. Sorting and paging still worked.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 7: Preseason Outlook, Power rankings bottom edge

- **Comment 1.** Remove the gap between the last row and its frame. Removed the panel's bottom padding and the last visible row's extra divider so the frame ends the table. Files: `gui/season-slideshow.css` and its cache label in `gui/index.html`. Checked both pages in Chrome on port 8771 with the Orlando copy at 1333 × 808. Both last rows reached the frame with 0 px of padding, the row above kept its divider, and neither page scrolled.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 8: Preseason Outlook, Leaders table bottom edges

- **Comment 1.** Remove the gap under the last row in every Leaders preview. Let each table fill its panel to the bottom and used the panel edge as the last divider. Files: `gui/season-slideshow.css` and its cache label in `gui/index.html`. Checked on screen on port 8771 with the Orlando copy at 1333 × 808. All nine tables ended flush with their frames. The preview still fit without scrolling, and View all opened and returned normally.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 9: Preseason Outlook, Payroll table bottom edge

- **Comment 1.** Remove the gap under the Payroll table's final row. Removed the bottom padding and used the panel edge in place of the last row's divider. Files: `gui/season-slideshow.css` and its cache label in `gui/index.html`. Checked on screen at 1333 × 808 on port 8771 with the Orlando copy. Tax payout share met the panel edge, the row above kept its divider, and the chart and table fit without scrolling at that size. Also checked the bottom edge and access to the final row in shorter and stacked layouts.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 10: Preseason Outlook, projected extensions

- **Comment 1.** Add an info icon that explains where projected extensions come from. Added an icon beside the Projected extension legend. Its tooltip explains how the market model estimates yearly salary and contract length, and that actual offers may differ. Verified the wording against `season_slides.py` and `contract_ai.py`. Files: `gui/season-slideshow.js`, `gui/season-slideshow.css`, and their cache labels in `gui/index.html`. Checked on screen at 1333 × 808 on port 8771 with the Orlando copy. The tooltip opened on pointer hover and keyboard focus and fit inside the panel.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 11: Preseason Outlook, Contracts to watch heading gap

- **Comment 1.** Reduce the blank space under the slide heading. Aligned the contract panels to the top of the slide body, matching Continuity. Files: `gui/season-slideshow.css` and its cache label in `gui/index.html`. Checked on screen at 1333 × 808 on port 8771 with the Orlando copy. The title-to-panel gap dropped from 68 px to 12 px, the slide fit without scrolling, and the projection tooltip still opened on hover and keyboard focus.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 12: Preseason Outlook, Starting Five headshots

- **Comment 1.** Remove the white line beneath the starting players' headshots. Removed the bottom border on the starter photo wrapper. Files: `gui/season-slideshow.css` and its cache label in `gui/index.html`. Checked all five photos on screen at 1333 × 808 on port 8771 with the Orlando copy. The lines were gone and the slide fit without scrolling.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 13: Preseason Outlook, Contracts to watch dividers

- **Comment 1.** Match the Contracts to watch row borders to the softer borders on the earlier slides. The extension, expiring-deal, and trade-candidate rows now use the same divider colour and width as Power rankings. Files: `gui/season-slideshow.css` and its cache label in `gui/index.html`. Checked all three panels on screen at 1333 × 808 on port 8771 with the Orlando copy. The dividers matched and the slide fit without scrolling.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 14: Preseason Outlook, Contracts to watch bottom edges

- **Comment 1.** Remove the gap between the last row and the frame of each Contracts to watch panel. Removed the bottom padding in populated panels and let the frame serve as the last divider. Files: `gui/season-slideshow.css` and its cache label in `gui/index.html`. Checked all three panels on screen at 1333 × 808 on port 8771 with the Orlando copy. The gaps measured 0 px, the other dividers kept the same subtle line, and the slide fit without scrolling.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 15: Preseason Outlook, Prospect watch copy

- **Comment 1.** Delete the sentence about the team's projected pick from Prospect watch. Removed the sentence under the board legend and updated the existing rendering test to check a prospect name instead. Files: `gui/season-slideshow.js`, its cache label in `gui/index.html`, and `tests/season_slideshow.test.cjs`. Checked on screen at 1333 × 808 on port 8771 with the Orlando copy. All ten prospect rows and the legend appeared without the sentence.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 16: Preseason Outlook, Prospect watch row links

- **Comment 1.** Let the user open a prospect card from Prospect watch. The style guide says a highlighted row opens its player from anywhere, so the whole row opens the existing prospect card and the name is a keyboard button. Back to Preseason Outlook keeps the sorted board and returns focus to that prospect's name. Files: `gui/season-slideshow.js`, `gui/season-slideshow.css`, `gui/app-phase-pages.js`, and their cache labels in `gui/index.html`. Checked on screen at 1333 × 808 on port 8771 with the Orlando copy. Clicking the Kansas cell opened Tyran Stokes, pressing Enter on Caleb Holt opened his card, and returning preserved the sort order.

All 72 checks in `node --test tests/season_slideshow.test.cjs tests/player_pages.test.cjs tests/seasonal_clipboard.test.cjs` passed.

### Batch 17: Preseason Outlook, Storylines grid

- **Comment 1.** Fit Storylines without scrolling and make the cards uniform down to the bottom. Show the first nine stories in three equal rows at the playtest size. Smaller layouts show fewer cards and stack the contents when narrow. Files: `gui/season-slideshow.js`, `gui/season-slideshow.css`, and their cache labels in `gui/index.html`. Checked on screen at 1333 × 808 on port 8771 with the Orlando copy. All nine cards were the same height and reached the bottom with no scrolling or clipped content. Also checked five smaller viewport sizes, including short and narrow windows.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 18: Preseason Outlook, injury grid

- **Comment 1.** Fit Stars starting on the sidelines without scrolling, as with Storylines. Reused the fitted grid and showed up to nine injury cards in their existing order. Smaller windows show fewer cards. Files: `gui/season-slideshow.js`, `gui/season-slideshow.css`, and their cache labels in `gui/index.html`. Checked on screen at 1333 × 808 on port 8771 with the Orlando copy. Nine equal cards filled the slide without scrolling or clipping. Checked both grids at five smaller sizes as well.

All four checks in `node --test tests/season_slideshow.test.cjs` passed.

### Batch 19: Preseason Outlook, injury card links

- **Comment 1.** Make each injury tile open the player's card on Health. The full tile highlights on hover or keyboard focus. Clicking it or activating the name button opens Health & Injury Outlook. Back to Preseason Outlook returns to the injury slide and focuses the same player. Files: `gui/season-slideshow.js`, `gui/season-slideshow.css`, `gui/app-player-card.js`, and their cache labels in `gui/index.html`. Checked on screen at 1333 × 808 on port 8771 with the Orlando copy. Clicked the games-out figure for Jimmy Butler III, reopened with Enter, and opened Mark Williams with Space. The correct Health tab and return path worked, and the injury slide still fit without scrolling.

All 72 checks in `node --test tests/season_slideshow.test.cjs tests/player_pages.test.cjs tests/seasonal_clipboard.test.cjs` passed.

### Batch 20: Preseason Outlook, open the first To Do on completion

- **Note.** Finishing the current season's Preseason Outlook opens the first actionable item in the sidebar's To Do order. The slideshow reports when the last slide is completed, and the sidebar uses the same action as clicking its first available item. Skip and Escape still dismiss the outlook. Files: `gui/season-slideshow.js`, `gui/card-pages.js`, and their cache labels in `gui/index.html`. Checked on screen on port 8771 with the Orlando copy. Finish opened Set The Roster for Tristan da Silva's rookie option, the first To Do item. Skip and Escape returned to the prior page.

All 30 checks in `node --test tests/season_slideshow.test.cjs tests/sidebar_pages.test.cjs` passed.

### Batch 21: Preseason To Do, group rookie decisions

- **Comment 1.** Combine individual rookie option rows into one row with the number still pending and the earliest deadline. In Orlando it shows Rookie options: 2, by Nov 2. The group still blocks the start of the season while options are pending.
- **Comment 2.** Give rookie extensions their own grouped row. In Orlando it shows Rookie extension: 1, due today. The two groups both open Set The Roster, which still lists each player.
- Files: `gui/progress.js`, its cache label in `gui/index.html`, and `tests/sidebar_pages.test.cjs`. Checked both rows on screen in Chrome on port 8771 with the Orlando copy. Both opened Set The Roster, and finishing Outlook still followed the first To Do. The focused test also covered different deadlines and a completed option.

All 39 checks in `node --test tests/sidebar_pages.test.cjs tests/playthrough_fixes.test.cjs tests/season_slideshow.test.cjs` passed.

### Batch 22: Player Career stats sorting

- **Comment 1.** Start the Career stats table with the newest season first. Checked on screen on port 8771 with the Orlando copy. Tristan da Silva's 25–26 row appeared above 24–25.
- **Comment 2.** Let every column sort from its heading. All 13 headings are keyboard and pointer controls. The white triangle shows direction, the selected sort survives the scope and rate switches, and Career totals stay at the bottom. Checked all headings in Chrome, including reversing Season with Enter and keeping the Points sort when switching to Per 36.
- Files: `gui/player-career.js`, `gui/player-page.css`, their cache labels in `gui/index.html`, and `tests/player_career.test.cjs`.

All 19 checks in `node --test tests/player_career.test.cjs tests/player_pages.test.cjs tests/player_page_style.test.cjs` passed.

## For the coordinator

(Notes that need engine, AI or design decisions.)

## Resume state

- Worktree: `/Users/noahtyler/Developer/BBall_data/BBall_codex_ui_playtest_1201`; branch `codex/ui-playtest-1201`.
- Independent server on port 8771, save directory `output/ui-playtest-1201/saves`; an older independent save is copied there. Use a suitable copied save for each screen check.
- Batches 1–22 ready for coordinator review. Screen captures are under `output/ui-playtest-1201/`. Waiting for the next batch.
