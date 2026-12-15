# PASS6-WANTS · Trade wants and other teams' pages (Pass 6 worker, Sonnet)

Progress: 0/6 - not started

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
