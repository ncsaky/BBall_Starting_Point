# S2-DEFAULT: Stage 2 becomes the default engine for new saves

Progress: 7/7 - done on the branch; ready for review

Owner: Claude (side session, branch `claude/stage2-default-ca4e71`, worktree `optimistic-elgamal-874c16`).
User, 2026-12-01 (overnight questions, answer 11g): "Stage 2 is the default. Show these."

## TL;DR

- Every new save now plays the Stage 2 engine: daily games, playoffs, the AI front office and the offseason. Saves made
  before today keep the engine they were made on (the user's current playtest save stays on the first engine).
- The new-save screen already showed "Your name" and "Owner and job security". Nothing was hidden, so there was
  nothing to unhide. Both work: a new save records the name, the owner switch and Stage 2.
- Full suite: 3,170 tests, 0 failures. Only the two tests that pinned the old default changed. A month takes ~12%
  longer on Stage 2 (28 s vs 25 s on a busy laptop). Stage 2 leads on the betting test and keeps all 21 league stats in range.

## What changed

- `src/nba_gm_data/sim.py`: `NEW_SAVE_ENGINE = "stage2"`. A new save records `meta.game_engine = "stage2"`, and its
  season loop plays every game with Stage 2. A save that recorded nothing still plays the first engine. Those are
  saves made before this change; leaving them alone follows the old-saves rule.
- **Scorecards follow the game:** `DEFAULT_ENGINE = NEW_SAVE_ENGINE`. With no `--engine` flag, the betting-odds test
  (`validate-season-probabilities`, `validate-game-probabilities`, `calibrate-market`, `explain-game-probability`) and
  `scripts/calibration_report.py` now judge Stage 2. Pass `--engine current` for the first engine.
- **One deliberate exception:** a bare `sim_game_with_context(...)` call with no `engine=` still plays the first engine.
  Many research scripts and tests call it that way to measure that engine. The game itself never relies on this
  default: a save's games go through `save.play_save_game`, which reads the save's own record. The CLI's `sim-game`
  and `validate` commands use this bare call too, so they stay on the first engine.
- `scripts/s2_multiseason.py`, `scripts/season_almanac_run.py`: new `--engine default` (harness only). It leaves the
  research switch unset, so the save records and plays the game's default, exactly as in the GUI.

## Is a new save really Stage 2 all the way through?

Yes. I ran two hands-off seasons from the same seed on Azure:
1. `--engine default`: no switch. The save picks its own engine, as in the GUI.
2. `--engine stage2`: the research switch forces Stage 2.

Results, through two regular seasons, play-in and playoffs, two drafts, free agency, AI trades and two offseasons:
- All 2,632 game results are identical.
- The final saves are identical except for the save's file name inside the season archive (same content hash), a
  random snapshot id and a folder-dependent data fingerprint.
- The no-switch save still says `game_engine: stage2` in October 2028.
- Neither run crashed. Both have the same 9 audit warnings, and those already appear before the first game (players
  in roster limbo, an award check), so this change did not cause them.

Folders: `output/s2season-default`, `output/s2season-stage2` (git-ignored).

## The new-save screen (GUI check)

I ran it on a separate preview server (port 8781, its own empty save folder `output/s2default/gui_saves`), not on
the user's game. Screenshots in `output/s2default/screens/`:
- `1-new-save-screen.jpg`: both fields showing under League format and Save name.
- `2-new-save-filled.jpg`: Boston, save name, "Test GM", owner and job security On.
- `3-home-after-first-week.jpg`: Home after the first sim week (Boston 3-1).

The created save recorded `game_engine: stage2`, `gm_name: Test GM` and `owner_job: true`. The general-managers
table holds 40 people, including the user as "Test GM". I played Oct 20 to Nov 1 in the GUI with no errors. All 76
games the save stored carry the Stage 2 engine's stamp. Both Month presses stopped early for an injury to a Boston
player (the injury-stop setting); that is normal.

No UI files changed. The owner meter's wording belongs to the owner follow-ups chat and was left alone.

## Tests

Full suite on the Azure pool, three shards, one worker each: **3,170 tests, 0 failures, 0 errors** (76 skipped).
Logs: `output/s2suite-{1,2,3}/`. I did not run the browser (JavaScript) tests: no GUI file changed.

Changed tests (both pinned the old default; neither was hiding a bug):
- `tests/test_save_engine_switch.py`
  - `test_default_is_todays_engine` is now `test_a_save_with_no_record_plays_the_first_engine`. It checks the same
    thing as before: a save with no recorded engine plays the first one. It used to compare against `DEFAULT_ENGINE`,
    which now means the scorecards' default.
  - `test_new_saves_record_todays_engine_until_the_default_changes` is now `test_new_saves_record_stage2`. New saves
    record Stage 2, and the scorecards follow. An explicit request, or the switch set to "current", still gives the
    first engine.
- `tests/test_stage2_seam.py`
  - `test_default_engine_is_today_and_unchanged` is now `test_single_game_default_is_the_first_engine_and_unchanged`.
    The scorecards' default is Stage 2; a bare single-game call is still exactly the first engine.
  - `test_betting_test_carries_the_engine`: the first-engine baseline now passes `engine="current"`. A new check: the
    no-flag betting report equals the Stage 2 report.
  - `test_only_the_saves_recorded_engine_selects_stage2`: now expects `NEW_SAVE_ENGINE == "stage2"`.

No other test pinned the first engine's numbers for new saves. The other tests that create saves now play Stage 2
and pass.

## Speed (budget: about 10-20 s a month)

`scripts/season_month_probe.py`: a new save (Miami, same seed), timed Oct 20 to Nov 30 (41 days, 299 games), the two
engines back to back. The laptop was busy with other chats.

| Engine | Seconds per 30 days | Processor seconds (41 days) |
|---|---|---|
| Stage 2 (new default) | 28.0 | 37.2 |
| First engine | 25.0 | 33.2 |

Stage 2 costs about 12% more processor time. On this busy laptop both engines ran over the 10-20 s budget. The
board's earlier quiet-machine figure for the first engine was ~17 s. By the same ratio, Stage 2 would be about 19 s
in season one, still inside the budget. Later seasons were already slower on both engines (late-season speed is a
separate item). In the GUI, the two Month presses took 10.9 s (Oct 21-27) and 12.5 s (Oct 27-Nov 1); both stopped early
for injuries.

## Scorecards (no tuning in this task)

Both run on Azure, 2025-26 replays. Outputs: `output/s2cards-s2/` (no `--engine` flag, so this also proves the
default) and `output/s2cards-cur/`.

**Betting-odds test** (`validate-season-probabilities --runs 40 --limit 300`: 300 games, 89 with market odds; lower is better):

| | Stage 2 (default) | First engine | Market |
|---|---|---|---|
| Win probability (Brier score) | **0.1943** | 0.1983 | 0.2077 |
| Log loss | **0.5734** | 0.5859 | 0.5977 |
| Spread miss vs market (points) | **4.17** | 4.45 | |
| Total miss vs market (points) | 5.71 | **5.27** | |

Stage 2's numbers match the S2-LATER-STAR-LINES run exactly, as they should. It beats the market and the first
engine on who wins and by how much, and is still behind on game totals (known).

**Calibration report** (`calibration_report.py --games 1230`, projected minutes):
- League stats in the real range: Stage 2 **21 of 21**; first engine 20 of 21 (two-point percentage 57.7% vs 55.0%).
- Big-night texture: Stage 2 2 of 6, first engine 1 of 6. Both play too many players and have too few 40-point games
  in this mode. The report itself says those are judged on real minutes or a full season.
- Player scoring: Stage 2's average per-36 miss is larger (points -1.5 vs -0.4; mean miss 2.2 vs 1.5). Stars
  under-shoot, for example Jaylen Brown 22.1 vs 30.0 per 36 and Tyrese Maxey 15.2 vs 20.3 shots per 36. Rim protectors
  block too much (Brook Lopez 3.4 vs 1.9). This is the known per-player scoring-split gap (inputs), not new.

## For the coordinator

- **The user's current saves stay on the first engine.** Saves made before this change recorded no engine. To play
  Stage 2, start a new save. Saves made on the `game-stage2` server (`output/ui-workbench/stage2_saves`) recorded
  Stage 2 and keep it on any server.
- **The `game-stage2` launch entry (port 8768)** in the main checkout's uncommitted `.claude/launch.json` is now
  redundant for new saves; I did not edit it. Careful: it sets the switch, and the switch wins over a save's own
  record, so an old first-engine save opened there would play Stage 2.
- **Text CLI** (`nba-gm-data play`, `new-save`): it follows the default, so new text-version saves also record Stage 2
  (simplest; no extra code). The `sim-game` and `validate` commands stay on the first engine (bare single-game call).
- After merging, update the memory note `stage2-playtest` and the board's "Stage 2 (off in normal play)" line. Both
  still say the default is the first engine.
