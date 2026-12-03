# COMPARE-PICK-1203: choose who to compare

Progress: 6/6 - done, in review

Objective: in the shared comparison window the user picks who is compared (search any player, remove any column), instead of the caller deciding.

Files: src/nba_gm_data/gui/player-compare.js, player-compare.css, index.html (cache version), tests/compare_pick_1203.test.cjs.

## Entry points (all go through PlayerCompare.open or data-compare-open)
- Player card Compare button (one id): card player pinned first, closest teammate at his position added as starting second.
- Offseason decisions tables, two Compare buttons (one id): same as the card.
- Contract talks / option page Compare pill (one id): same.
- Trade room "compare this side" (the deal's players, 2+): all removable.
- Free agency compare (2-3 selected free agents, plus Asking / Offers rows): all removable; caller's extra rows read by id so added players show "—" if the market has no row.

## How it works now
- Search box above the table: finds anyone in the league by name via the Player Finder list (all non-retired players, free agents included; draft prospects are not in that list). Accent-insensitive, name starts first, then rating.
- Up / Down moves, Enter adds the top match, Escape closes the list first, then the window.
- x on each column (not on the pinned card player). At the limit (3) the box is disabled and says to remove a player.
- A newly added player gets a pulsing placeholder column until his card data arrives (same loader as the card); one that fails to load is dropped.
- Last 4 added players show as quick-pick buttons (this session only).

## Resume state
Done. Not committed. Verified in the game on port 8787 (scratch save copy), screenshots in output/compare-pick/. `node --test tests/*.cjs`: 598 pass, 0 fail.
