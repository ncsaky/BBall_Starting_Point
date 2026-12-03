# ONBOARDING-1203: one logical Welcome / Outlook / Tutorial structure

Progress: 8/8 - done, in review (browser tests 606/606)

## Objective
The Welcome slideshow, the first-run tutorial and the Preseason Outlook overlap. Give each a single job, open the
Welcome on every new save (reopenable any time), add a short tour of the glass display, and move the page-specific
teaching to just-in-time tips shown once per save.

## Boundaries
May touch: `gui/app-tutorial.js`, new `gui/app-onboarding.js`, `gui/tutorial.css`, `gui/progress.css` (first-run rules only),
`gui/season-slideshow.js/.css` (kind labels, title slide), `gui/app-league-modals.js` (Settings Help, Slideshows menu),
`gui/app-modal.js` (Settings buttons), `gui/app.js` (new-save hook, slideshow click, commands), `gui/app-sim.js`
(slideshow auto-open ordering), `gui/card-pages.js` (Slideshows button always shown only), `gui/index.html` versions, tests.
Not touched (other workers): contract-talks.*, sim controls / bottom-right area, to-do Minutes entry, player-card ratings pages.

## Inventory (before the change)
Welcome (pages layout; `FIRST_RUN_STEPS`, drawn by `renderFirstRun`, its own dialog, not a slideshow). Opens by itself
once per BROWSER (one global localStorage flag `nbaGmFirstRunTutorialCompleted`, so a second new save got no welcome);
reopen only from Settings > Help > Replay Tutorial. Four screens:
1. Team: logo, projected rank, the starting five and depth chart (the same board the outlook's "Your team" slide draws).
2. The year: the year strip (Preseason ... Camp) and the phase line.
3. To do: a copy of the sidebar to-do list and the bottom-right button, "Red rows have to be done before you can sim".
4. Pages: the sidebar's pages and their tabs.
Then Next went to the Preseason Outlook, then Home.

Old tutorial (`GAME_TUTORIAL_STEPS`, 12 spotlight steps; spotlight renderer `renderGameTutorial`). Only shown in the Board layout
now (the Pages layout uses the welcome above). Steps: workspace, arranging cards, window controls and keys, set the
rotation (minutes), how performance is made, health and development, coaching staff, read the season (calendar),
weekly efficiency, trades, advance the league, shortcuts. Opens by itself after the welcome flag; Settings replays it.
Section tips (`PAGE_SECTION_TIPS`, behind the small "i" on page sections): minutes, signals, development, staff, week,
efficiency, league-block. The same sentences were ALSO in the 12 steps: duplicated.

Preseason Outlook (server `season_slides.build_preseason_outlook`; opens once at the start of each season, after the welcome).
Slides: Power rankings, Continuity, Last season's leaders, Your team (starting five + depth chart: DUPLICATE of the Welcome's
Team screen), Team profile (strengths radar, payroll, cap), Contracts to watch (extensions, expiring, trade candidates),
Prospect watch, Storylines, Stars starting on the sidelines. Reopen: sidebar Slideshows, command palette.

Reopen paths before: Welcome/tutorial only Settings > Help; Outlook/Recap from Slideshows (hidden until one exists).

## Plan (the structure)
- **Welcome** = you and your situation. A slideshow (same engine and Next/Back/Skip as the others): title slide (team),
  Your team (live starting five and depth chart), Strengths and payroll, Contracts to watch. Opens on every NEW save,
  once; "Welcome" is the first entry in sidebar Slideshows (always there) and in the command palette.
- **Preseason Outlook** = the league ahead: power rankings, continuity, last season's leaders, prospects, storylines,
  stars on the sidelines. On saves whose Welcome showed the team, the three team slides are dropped from it (one place for each fact).
- **Quick tour** (spotlight, 5 steps, no teaching of game rules): the sidebar pages and tabs, the to-do list, the year
  strip, the sim button, pop-ups/player pages and shortcuts. Shown once per save on the first visit to Home after the slideshows.
- **Page tips**: a small glass note at the bottom of a page the first time it is opened in a save: Trades, Minutes,
  Free agency, Contracts, Draft. "Got it" closes it; "Turn off tips" stops all. Settings > Help: Welcome, Quick tour, a
  Tips On/Off switch and "Reset tips".
- Removed: the four first-run screens (To do and Pages screens became the tour; The year too), the old "FRANCHISE FIELD
  GUIDE" kicker line, the global once-per-browser flag. The 12-step Board-layout tour stays as is for Board layout.
- Seen state per save: localStorage `nbaGmGuide:<save path>` = {due, welcome, tour, tips:{id:1}}; "due" is set when a new save is created.

## Resume state
Done and left uncommitted for review. Nothing pending. Server on port 8795 stopped, browser tab closed, scratch saves in output/onb-saves.

## Report
TL;DR: The Welcome is now a real slideshow (your team, strengths and payroll, contracts) that opens by itself on every new save and
is in Slideshows and Settings any time. The Preseason Outlook is league-only. The tutorial is a 6-step Quick tour plus one-line page tips.

Structure and when each shows:
- Welcome (4 slides: Welcome title with your team, starting five and depth chart, strengths and payroll, contracts to watch):
  opens on every NEW save only; reopen from sidebar Slideshows (always listed first), Settings > Help, or the command palette.
- Preseason Outlook (league ahead: power rankings, continuity, last season's leaders, prospects, storylines, stars on the sidelines):
  opens after the Welcome on a new save and at each season start. The three team slides it repeated (Your team, Team profile, Contracts)
  are dropped from it on saves whose Welcome showed them; older saves and fantasy leagues keep them.
- Quick tour (6 spotlight steps: pages and tabs, to do, the year, the sim button, names and pop-ups, help): once per save, on first Home visit after the slideshows.
  Replay from Settings > Help or the command palette.
- Page tips (Trades, Minutes, Free agency, Contracts, Draft): one line at the bottom of the page, once per save the first time the page is opened.
  "Got it" closes; "Turn off tips" stops all; Settings > Help has a Page tips On/Off and "Show page tips again".

Removed or moved: the four old welcome screens (the team screen became Welcome slides; The year, To do and Pages became tour steps);
the "FRANCHISE FIELD GUIDE" kicker line; the once-per-browser flag (seen state is now per save); the old minutes sentence that was in both the
12-step tour and the "i" mark (the "i" now holds only the facts the tip does not). The 12-step window tour stays for the Board layout only.
Not built: an owner/goals slide (the game has no owner-goal data at the start of a save; the owner's job-security meter only shows once it moves).

Screenshots (output/onboarding-shots/): welcome-1-title, welcome-2-team, welcome-3-profile, welcome-4-contracts, tour-1-pages,
tour-4-sim-button, tip-minutes, settings-help, slideshows-menu.

Files: gui/app-onboarding.js (new), app-tutorial.js, app.js, app-sim.js, app-modal.js, app-league-modals.js, card-pages.js (Slideshows button always shown),
season-slideshow.js/.css (Welcome kind, plain text slide), tutorial.css (dark glass tour card, tip), progress.css (old first-run rules removed), index.html (versions onb-*);
tests: new tests/onboarding.test.cjs; updated tutorial, first_hour_ui, season_slideshow, sidebar_pages, start_screen_preview.
Tests: node --test tests/*.cjs = 606 pass, 0 fail (no Python changed; no Python suite run).
