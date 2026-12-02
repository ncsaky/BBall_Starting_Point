# ASSETS-1202: banner-free arena pictures and Ben Simmons's face

Progress: 6/6 - done, at review (not merged)

## Summary for the user
- **Arenas:** the only banners now in the background are the ones the game paints. Eight pictures that showed real banners or retired jerseys were replaced, and four offseason close-ups of banners and jerseys were deleted (those teams now fall back to their regular picture in the offseason).
- **Ben Simmons:** his picture was a made-up stock face because he had no ESPN link in the player file. He now has his real ESPN headshot. The same gap hit 68 other players; all of them now have their own real headshots too.

## Arena pictures (gui/assets/arenas/)
Every picture was checked, brightened, and looked at. Pictures with real banners or jerseys, and what was done:

| Picture | Problem | Fix |
|---|---|---|
| CHI | rafter championship banners | new look from the United Center panorama (photo A of the earlier shortlist), ceiling cropped off |
| LAL | rafter banners and retired jerseys | Crypto.com Arena interior photo, top strip with plaques cropped off |
| MIA | four small banners beside the scoreboard | the red empty-arena photo, banner band cropped off |
| WAS | banners above the scoreboard | Capital One Arena photo, banner band cropped off |
| SAS | flags and banners along the roof | AT&T Center photo, banner strip cropped off |
| SAS playoffs | same | the 2014 playoff photo, strip cropped off |
| TOR playoffs | banners both sides | Air Canada Centre photo, banner band cropped off |
| CHA | not a photo: the drawn arena hung three made-up Hornets banners | redrawn with no banners (no licence question: it is drawn, not a photo) |
| BKN, LAL, MIA, ORL offseason | close-ups of retired numbers, jerseys, banners | **deleted**; removed from `phases.json`, `banners.json`, `credits.json` |

No new download was needed: the earlier shortlist already held clean photos from the same Wikimedia Commons sources; cropping the banner strip (CC BY / CC BY-SA / CC0 allow edits) was enough, and the same blur, team tint and brightness treatment as the other pictures was applied (arena tools in `output/ui-workbench/arena/`). I tried to find a real Charlotte arena photo on Commons: nothing usable (the files tagged Hornets are close-ups, other arenas or the outside of the building), so Charlotte stays drawn.
Credits (source, author, licence) are in `assets/arenas/credits.json` (shown in Settings > Photo credits). `banners.json` has the new scoreboard gaps for each replaced picture (CHI, LAL, MIA, WAS, SAS, SAS playoffs, TOR playoffs, CHA) so the game's own banners hang beside the scoreboard. Cache label bumped (`arena.js` version 3, `index.html` `?v=assets-1`). File sizes 49-77 KB, like the rest. Unchanged and left alone: pictures whose only clutter is scoreboards and sponsor boards.
Checked in the game behind the glass on port 8781 with a copied New York save: screenshots in `output/assets-1202/shots/` (`sheet.jpg` has all ten, including the Miami and Orlando offseason fallbacks). Before/after in `output/assets-1202/before-after.jpg`.

## Ben Simmons's face
- **Cause:** real players take their face from an ESPN link kept in `data/canonical/universe_2026_27_offseason.json` (filled from `data/research/espn_nba_player_metadata_2026_10_02.json`). That list was made on 2026-10-02 and 95 players had no link (Simmons among them), so the game gave them a made-up stock or generated face.
- **Fix:** new `scripts/fill_missing_espn_headshots.py` looks each missing player up on ESPN's public search and accepts a match only if the name matches exactly, it is an NBA player, the birth date agrees within a day, and the picture exists. It found **69 players** (Simmons, Kawhi Leonard, Klay Thompson, DeMar DeRozan, Brandon Ingram, Jonathan Kuminga and others); links are kept in the small file `data/overrides/headshot_links_2026_12_02.json` and applied when the game loads the league (`ingest.apply_headshot_link_overrides`), so the reviewed league file and the ESPN import are untouched (the first version edited the league file directly and broke four reviewed-baseline tests; fixed 2026-12-02). The remaining **26** have no ESPN picture at all (end-of-bench and two-way players, e.g. Isaac McKneely, Keba Keita); they keep a stock face. Report: `output/assets-1202/headshot_fill.json`.
- **Whole-roster check:** all 666 links were checked against ESPN's profile (name and birth date). No picture is shared between players, none belongs to the wrong person. Four birth dates differ by one month digit (Zach Edey, Nigel Hayes-Davis, Lindy Waters III, Michael Ajayi): typos in the game's birth date, the person is right (not changed here).
- Same ESPN reference-only links as every other player (not downloaded); the `headshot-gen-library` branch was not needed.

## Checks
- `tests/test_espn_player_metadata.py`, `tests/test_headshots.py`: 28 OK.
- Browser tests `arena_background`, `arena_banners`, `arena_layer`: pass (one test used Chicago as its "no banners painted" example; it now uses Detroit, whose picture still has none).
- Not run: the full Python suite. A new save from the worktree data reads Simmons's link.
- The four baseline modules (five-player calibration, contract import separation, rotation profile, roster alignment) pass with the league file unchanged; new test `test_headshot_link_overrides_fill_missing_real_players_only`.
