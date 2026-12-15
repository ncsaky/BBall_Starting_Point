# PASS6-WANTS · Trade wants and other teams' pages (Pass 6 worker, Sonnet)

Progress: 6/6 - done, in review (report below)

## REPORT (Claude Sonnet worker, Dec 15)

### In plain words
- **Looking at another team no longer moves you.** Clicking a team in any standings table, the Home team picker, or the
  Trade Room's roster button now opens that team's page over whatever you were doing. Home and the management screens
  stay on your team. Real job changes still go through the job market (untouched).
- **Wants feel instant.** Adding, removing or re-ordering a want changes the screen at once and saves in the
  background; quick edits in a row go out as one save; a refused save puts the old list back with the reason.
  Measured on the Dec 16, 2034 Washington copy: an edit used to take about 4.2 s (2.0 s save plus 2.0 s reloading the
  assets list); the screen now updates in about 3 ms (redraw 1.6 ms) and three clicks in a row make one save
  (about 1.7 to 2.9 s, off to the side). The assets list is no longer reloaded per edit.
- **Recommended wants are one click.** Under your wants list, a short "Recommended" list shows what your team really
  needs, why in a few words, and an Add button (no editor, no Publish). Things the list already covers are not offered.
- **First-round pick swaps** are a kind of want ("First-round pick swap" in the editor and as a recommendation for a
  team that competes and still holds its own firsts). It matches swap rights in the chosen drafts where one of the two
  picks is the team's own. A swap want is refused for a team that holds none of its own firsts in those drafts. Matching
  only: how the AI values swap rights is unchanged.
- **Trade Room highlights:** a filled amber dot (and a faint amber row) on pieces of yours the other team's wants call
  for; an open green ring (faint green row) on their pieces that meet one of your wants. Hover says which want. No new
  captions; marks are put on rows in place, so lists never redraw.
- **Team pages:** the right column is now three tabs (Wants with what of yours fits, For sale, Core and roles). At
  1280x720 the wants and trading block used to be squeezed to zero height; now each has the room.

### Perspective paths found (all went through `switchDashboardTeam` or `openTeamRosterCard`)
1. Standings rows on Home (`data-dashboard-team-jump`, app-dashboard-blocks) -> reloaded the dashboard for that team.
2. The standings card on the Season page (same attribute, app-season-cards) -> same function.
3. The standings pop-up (app-modal.js and `wireStandingsPopup`) -> closed the pop-up then switched.
4. The Home "Dashboard team" picker and its Reset button -> same function.
5. Trade Room "roster" button (`openTeamRosterCard`) -> switched Home to the partner and opened its roster card.
Fix: `lookingAtAnotherTeam()` guard in `switchDashboardTeam` and `openTeamRosterCard`: another team opens the team page,
`state.dashboardTeam` stays yours, no reload. Test `tests/team_perspective.test.cjs` proves each path and scans every gui
file so nothing can set the dashboard team to anything but yours. Checked live: clicking a standings row opens the page,
`state.dashboardTeam` stays WAS, Home data stays WAS.

### Files
Python: `trade_wants.py` (swap flag, `swap_want_issue`, `_match_swap_want`, `recommended_wants`, `recommended` list in the
payload; `suggestions` kept for the Recommended pop-up in home-desk.js, now with the swap row), `app_actions.py` (swap
check on save, swap rights in team-page fits, 80 matched assets instead of 30, display conversion for `recommended`).
GUI: `gui/team-wants.js`, `gui/team-wants.css`, `gui/team-page.js`, `gui/team-page.css`, `gui/app-trade-tiles.js` (row mark),
`gui/app-dashboard-blocks.js`, `gui/app-modal.js`, `gui/assets-desktop.js`, `gui/index.html` (cache tags p6w1..p6w3).
Tests: `tests/team_perspective.test.cjs` (new), `tests/test_trade_wants_swaps.py` (new), `tests/team_wants.test.cjs`
(+13 tests; one existing test adjusted for the deferred save).

### Tests
`node --test tests/*.test.cjs`: 1076 pass. Python: test_trade_wants, test_trade_wants_swaps, test_team_wants_read_context,
test_team_page, test_gui_concept71 pass (41). Quick/full suites not run.

### Open
- The server still rewrites the whole 39 MB save on every wants save (about 2 s). Now invisible (background), but it
  also blocks a following action for that long; a lighter write path would be a separate task.
- The older "Recommended" pop-up (home-desk.js, not my file) still replaces all wants; it now also lists the swap.
- Dead code left: the Home team picker markup (`dashboardTeamSelect`) and "My Team" reset button only render when the
  dashboard team is not yours, which can no longer happen.
- Highlights are two-team Builder only (no marks in three-team mode or the Finder).
- Screenshots: `output/p6-wants/` (1280x720: team page wants, trade room marks, wants card, For sale tab; 1440x900: Denver's team page).

## Objective (the user's words, condensed)
Improve recommended wants and remove unnecessary work when configuring them. Support asking for first-round pick swaps
where that makes sense mechanically. Tastefully highlight assets in the Trade Builder that match the other team's wants,
and the other team's assets that match ours, with two distinguishable treatments. Investigate slow and choppy wants
updates. Show other teams' wants naturally on their team pages. Improve cramped layouts. Inspecting another team must
never accidentally change the user's whole Home or management perspective; keep the real capability for genuine job
changes. Precise information is a strength of this game: hide nothing.

## What exists (map, Dec 15; line numbers approximate)
- `trade_wants.py`: `wants_for_team` (~74; saved `team_trade_wants[tid].entries`, else cached `suggested_wants` ~291 for
  AI), `refresh_ai_wants` (~347), `normalize_wants` (~22; max 6; kinds player/picks/upgrade; picks: round, from/through,
  protection, quality), `match_want` (~128), `asset_matches` (~219, exact/near), `package_preference` (~242, used in
  valuation: transactions.py ~4440/4475; do NOT change how wants value assets). Pick swaps are not a want kind (~134).
- Actions: `team_wants_action` (app_actions ~2165): `team_wants` (read + matches), `set_team_wants` (revision check,
  own team only), `acknowledge_team_wants`; display helpers `wants_for_display`/`wants_from_display` (~1951/1971).
- GUI: `gui/team-wants.js` (`readTeamWants` ~34, `saveTeamWants` ~42: every add/remove/reorder awaits
  `set_team_wants`, then nulls `state.data.assetsDesktop`, awaits `loadAssetsDesktop()` and redraws via innerHTML: a full
  reload per click, no debounce), editor ~89-134, reminder ~136-165, `tradeWantsStrip` ~170 shown above each side's
  asset list (app-trades.js ~1426), `tradeWantsOfferSummary` ~181 from `candidate.wants_matches`.
- Team page: `gui/team-page.js` (pop-up, `team_page` action -> `team_page_payload` app_actions ~2000, wants ~2074-2102);
  read-only. But `switchDashboardTeam` (`gui/app-dashboard-blocks.js` ~2378, callers ~1921/2183/2188, app-modal.js ~248,
  assets-desktop.js ~58) reloads the dashboard for another team: find every path where looking at another team changes
  Home or the management screens' team, and make looking read-only. Real job changes (job_market.py) stay.

## Direction
1. Recommended wants: start from the team's real needs (the existing suggestion code), one click to accept a suggestion,
   sensible defaults so a want is usable without filling every field; fewer clicks overall. Explain each suggestion in
   a few words.
2. First-round pick swaps as a want where mechanically valid (a team that owns its own first and the partner's
   relevant first; honour Stepien/swap rules already in the code); matching only, no valuation change.
3. Builder highlights: their wants met by our assets (one treatment) and our wants met by their assets (another),
   readable at a glance, no new captions; the readout's wants summary stays.
4. Speed: make wants edits feel instant (update the screen at once, save in the background, coalesce rapid edits, no
   full assets reload per click); measure before and after.
5. Team pages: the other team's wants shown naturally (what they want, what they'd likely sell), uncramped layout at
   1280x720 and 1440x900. Looking at another team never switches Home's or the management screens' team.

## Boundaries
- Worktree `.claude/worktrees/p6-wants` (branch `claude/p6-wants`, from the Pass 6 integration branch as it is when
  you start). Commit WIP checkpoints on your branch; the coordinator merges.
- Files: `trade_wants.py` (display, suggestions, swap wants; matching only), `app_actions.py` (`team_wants_action`,
  `team_page_payload` wants part, display helpers), `gui/team-wants.js`, `gui/team-page.js` (+ its css), the
  perspective paths in `gui/app-dashboard-blocks.js` / `gui/app-modal.js` / `gui/assets-desktop.js`, `gui/app-trades.js`
  (`tradeWantsStrip` area and asset-row highlight classes only), `gui/app-trade-tiles.js` (asset row highlight classes
  only), css for those, `gui/index.html` (cache tags), new tests. Don't touch the Builder readout, offers/talks, fit map,
  pocketed deals or calendar code.
- No valuation, engine or rating changes. No AI trade behaviour changes. Test saves: copy with
  `nba_gm_data.save_copy` into `output/p6-wants/` (check `history_store.path`); never the user's saves or ports.
- Style: `docs/UI_STYLE_GUIDE.md`, `docs/UI_INTERACTION_GUIDE.md` (less text, buttons look like buttons, contrast).
- Laptop: focused tests only (`--workers 1`); one game server (port 8805), stopped when idle; your own browser tab.

## Acceptance
- Unit tests for swap wants and suggestions; browser tests for highlights and the instant edit; a test that opening
  another team's page leaves Home's team unchanged.
- Before/after timing of a wants edit; screenshots in `output/p6-wants/`.
- Report at the top of this file: plain-language summary first, then details, open questions. Then stop.
