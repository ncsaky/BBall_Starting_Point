# UI screens, Dec 1-2 2026 (UI-SCREENS-1202)

Progress: 8/8 - all eight notes done and committed; waiting for the coordinator's review

Owner: Claude (side session, branch `claude/competent-dijkstra-43c65a`, cut from `claude/merge-codex-ui`). Not merged.

## Report (plain language)

**TL;DR.** All eight playtest notes are done, each checked on screen at 1333 x 808 on my own port with copied saves
(screenshots in `output/ui-screens-1202/`, git-ignored). Settings and other pop-ups now sit above a slideshow. Team
overall, offense, defense and depth show on one 25-99 scale. The New Save page shows each team's starting five, payroll bar
and front office. The start screen has one still arena picture instead of the film and the sliding photos. The first
career screen shows the starting five and depth chart. The preseason outlook has a title slide and Back / Next buttons.
Slideshows moved from Settings to a Slideshows button in the sidebar.

### 1. Settings opened behind the preseason outlook (bug)
- **Cause.** The sidebar stays live under a slideshow (on purpose), but pop-ups sat at a lower layer than the slideshow, so
  Settings (and Find a player, confirms, the command palette, messages) opened hidden behind it.
- **Fix.** While a slideshow or the lottery event is open, pop-ups, confirms and the command palette sit above it, and
  messages sit above everything. The slide ignores keys and focus while a pop-up is open (Escape closes only the pop-up) and
  is made inert behind it. Settings also refuses to open while the welcome holds the screen.
- **Other overlays.** The after-sim recap is drawn by the same slideshow, so it is fixed with it. The lottery event makes
  the whole game inert (nothing behind it can be clicked); its own pop-ups now sit above it. The welcome blocks clicks
  already; I added the keyboard guard. Checked on screen: Settings over the outlook, Escape closes only Settings.
- Files: `season-slideshow.css/.js`, `app-league-modals.js`; test in `tests/season_slideshow.test.cjs`.

### 2. Team overall on a 25-99 scale
- **One shared mapping:** `gui/team-rating.js` (`TeamRating.display / format`). It stretches the engine's team rating
  linearly: engine 45 shows 25, engine 75 shows 99 (each engine point is about 2.5 shown points); it is order-preserving,
  so ranks and everything the engine does are unchanged (AGENTS.md rule 4). Values outside are limited to 1-99, no other
  clipping. A league that sat at engine 51-65 now reads about 40-83 (OKC 77, BOS 68 in the test save).
- **Where it is used:** the Power rankings column (the sort uses the shown value), the team signals bars and tooltips, the
  team profile tiles (OVR, OFF, DEF, DEPTH), the journey scoreboard, the sim-time tooltips, and the four headline ratings in
  the trade "what it does" panel (before, after and change). Sub-ratings (spacing, creation and so on) stay as they are.
- Files: `team-rating.js` (new), `season-slideshow.js`, `app-dashboard-blocks.js`, `app-phase-pages.js`, `app-sim.js`,
  `app-season-cards.js`, `app-trades.js`; tests `tests/team_rating_scale.test.cjs`.

### 3. New Save: more about each team
- New server action `team_previews` (`src/nba_gm_data/team_previews.py`, hooked in `app_actions.py`): built once per server run
  (about 2-4 s) from the opening-day league with the same ratings model a new save installs, so the overalls match the first
  career screen (Curry 85, Porzingis 86 for Golden State). Starting five = the engine's own starting-lineup choice.
- The panel widens to two columns: the form on the left, on the right the starting five (headshot, name, position, age,
  coloured overall), a segmented payroll bar (one segment per player, ticks for the cap, the tax line and the second apron,
  "$28.1M over the tax line") and the general manager, head coach and owner (real names from the league data; 28 of 30 teams
  have an owner listed). The other two tiles step aside while it is open.
- Not shown: the staff's gameplay ratings (they are made up per save) and the owner's patience (rolled when the save is made).
- Tests: `tests/test_team_previews.py`, `tests/start_screen_preview.test.cjs`.

### 4. Start screen background; sliding images deleted
- The film (and its player, static clip and `startup-video.js`) and the sliding photo rail are gone, along with their CSS,
  markup and test. The picture is one still arena photo from the game's own set (`arena.js`): the chosen team's when you pick
  one in New Save, and a team picked at random for the visit while "Random team" is selected. It is held still, with a soft
  edge darkening, so the panels read on it. No new assets; the footer link now reads "Photo and music credits" and opens the
  game's credits window (the old links described the removed photos and film).
- The video files under `assets/startup/` are still on disk (git-ignored/packaging scripts untouched): safe to delete later.
- Files: `startup-backdrop.js` (new), `startup.css`, `index.html`, `app-shell.js`, `app.js`.

### 5. First screen of a new career
- The welcome's team screen draws the same "Your team" board the Preseason Outlook uses: the starting five as tiles, then the
  rotation as a depth chart (guards, wings, bigs), under the team name and projected finish. Files: `app-tutorial.js`,
  `progress.css`. (It reads the dashboard rows, so it matches the Minutes page.)

### 6. Preseason outlook title slide and buttons
- The outlook opens on a title slide (team mark, "Preseason Outlook", season and team). Back / Next are the welcome's pills
  (Next says Finish on the last slide); the two arrows are gone. The title slide is added in the page (no Python change), so
  the saved outlook and the sidebar's completed-outlook behaviour are unchanged.

### 7. Smoother opening of Load / New Save / Multiplayer
- The panels used to pop to full height at once while the width eased in, and re-wrapped on the way. Now width and height grow
  together over one curve (about 340 ms; instant with reduced motion), the contents are laid out at their final width the
  whole way, and the team wheel scrolls to the chosen team only after the move ends (it used to push the whole panel sideways).
  Checked by pausing the animation mid-move.

### 8. Slideshows out of Settings
- Settings no longer has the section. A Slideshows button sits in the sidebar above Settings (visible whenever the save has any
  slideshow, in every phase). It opens a small window: a row for each season, newest first, with one button for each kind
  (Preseason Outlook, Year-End Recap, Farewells), so one per season per kind. Choosing one replaces any slideshow already open.

## Checks
- `node --test tests/*.cjs`: 563 of 564 pass. The one failure (`table_style.test.cjs`, "every slideshow table header sorts...")
  also fails on this branch's base: the test expects `data-ss-split` markup that is not in `season-slideshow.js` here. Not
  from this work.
- `tests.test_team_previews` and `tests.test_api_security` pass. No full Python suite (UI-only plus one read-only action).
- Screens (1333 x 808, port 8827, copied saves): `output/ui-screens-1202/01..08`.

## For the coordinator
- `team_previews` is not in the public multiplayer-only action list in `app_server.py`; in that mode the panel says the
  details could not load. Irrelevant for the beta.
- Rebuild and merge note: `index.html` cache labels are `ui1202-N`; merge conflicts there are label-only.

## Resume state
- Worktree `.claude/worktrees/competent-dijkstra-43c65a`, branch `claude/competent-dijkstra-43c65a`. Test server on port 8827
  (stop it when done), saves in `output/ui-screens-1202/saves`.
