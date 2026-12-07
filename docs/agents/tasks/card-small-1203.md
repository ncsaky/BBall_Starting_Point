# CARD-SMALL-1203

Objective: four small user notes: (1) Minutes only under Home, not the To-do list; (2) fold the player card's rating categories; (3) fix overlapping header buttons on a player card opened from a trade talk; (4) clean up coach headshot backgrounds.

Progress: 5/5 - done, in review

## Resume state
All four done and checked in the game (port 8792, copied save; server stopped, tab closed). Browser tests: 604 pass, 0 fail. tests.test_headshots passes.

## Report
1. Minutes: removed the "Minutes" row from the To-do list (progress.js). No coach-rest or rotation warning lived in that row, so nothing else needed a new link; Home's Minutes tab is unchanged.
2. Ratings: each category header (Shooting, Finishing, Creation & handle, Post, Off-ball & screens, Passing, Defense, Rebounding, plus the two Tendencies groups) is a fold button with a chevron. Open by default; the folded set is remembered for the session and applies to every open card. The number beside a name is the game's own rating of that name (shooting, creation, passing, defense, rebounding from the player's ratings); Finishing, Post, Off-ball and the Tendencies groups show no number because the game has no rating of that name. Physical page left as one open list.
3. Trade card: the "Back to Trade Builder / Back to Offers" button (and the "Call ATL" button on other-team cards) sat in row 1 of the header grid on top of the DEF rating. They now get their own line under the header, right-aligned.
4. Coach headshots: Pillow is not installed, so none of the 30 real coach photos (all opaque JPEGs; 8 had plain white or black backgrounds, 22 busy Wikipedia backgrounds incl. Mark Daigneault) were cut out. Cut all 30 out with macOS's own foreground mask (scripts/cutout_headshots.swift) into transparent AVIFs (~15-25 KB each) in assets/headshots/real/coaches/cutout/. Manifest `file` now points at the cutout; `original_file` keeps the JPG, and all licence/author/source fields are untouched. Existing saves keep their old JPG URL (files still there).

Screenshots (output/card-small-1203/): trade-card-before.jpg, trade-card-after.jpg, call-button-card-after.jpg, ratings-dropdowns-open.jpg, ratings-shooting-folded.jpg, coach-originals-before.jpg, coach-cutouts-after.jpg, coach-cutouts-in-game.jpg.

Files: gui/progress.js, app-player-card.js, player-card-layers.css, player-page.css, index.html (cache versions), assets/headshots/real/manifest.json + coaches/cutout/*.avif, scripts/cutout_headshots.swift, tests/player_card_layers.test.cjs, tests/test_headshots.py.
