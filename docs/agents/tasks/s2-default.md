# S2-DEFAULT: Stage 2 becomes the default engine for new saves

Progress: 3/7 - full suite running on the Azure pool; speed comparison running on the laptop

Owner: Claude (side session, branch `claude/stage2-default-ca4e71`, worktree `optimistic-elgamal-874c16`).
User, 2026-12-01 (overnight questions, answer 11g): "Stage 2 is the default. Show these."

## Objective

- New saves play Stage 2 game by game (regular season, play-in, playoffs), with the AI front office and the offseason.
- The new-save screen shows "Your name" and "Owner and job security".
- Full suite passing (each changed test explained), a GUI check on a copied save folder with screenshots, a month's
  speed against today's engine, a short betting-odds run and the calibration report on Stage 2. No tuning.

## Boundaries

`src/nba_gm_data/sim.py` (the switch), tests that pin the old default, the new-save screen if needed, this file, the
board row. Not the owner meter's wording (owner follow-ups chat). Not the main checkout's `.claude/launch.json`.

## Resume state

- Step 1-2 done: `NEW_SAVE_ENGINE = "stage2"`; `DEFAULT_ENGINE = NEW_SAVE_ENGINE` (scorecards follow); the single-game
  call `sim_game_with_context` keeps "current" as its own default. Commit `db165feb`.
- The two new-save fields were never hidden in code (the overnight question asked whether to hide them); nothing to
  unhide.
- Suite: three Azure shards, logs `output/azure-suite-{1,2,3}.log`, results fetched to `output/s2suite-{1,2,3}`.
- Speed: `output/s2default-speed-{stage2,current}.json`.
