# PASS61-LOYALTY · Franchise loyalty and morale investigation (Pass 6.1 worker, Dec 15)

Progress: 6/7 - experiments done; dry run of the recommended design on the replayed trades

Owner: LOYALTY (Claude Code worker, Opus). Worktree `.claude/worktrees/p61-loyalty`, branch `claude/p61-loyalty`.
Server port 8815 (only if needed), headless-Chrome DevTools port 9415, scratch `output/p61-loyalty/`.

## Boundaries
- INVESTIGATION ONLY: no balancing or game changes. No edits under `src/`. Scripts under `scripts/research/` are fine.
- Saves: read the user's dated backups only by extracting a `.nbagm.zip` into a new folder of my own; experiments run
  on `save_copy` copies of the pristine bases `p61_was_dec19` / `p61_was_feb05` in `output/p61-loyalty/saves/`.
- Load: one heavy job at a time, `nice -n 10`. No Azure, no `run_tests_parallel.py`.

## The user's brief (verbatim)
"Investigate how the game responds to trading longstanding franchise players, recent extensions, popular teammates and
established champions. Examine morale saturation, confidence, chemistry, friendship, tenure and whether existing
consequences influence subsequent decisions. Codex reconstructed the February 5, 2035 Washington trade of Kessler and
Hines for Mokoena. Washington's morale and confidence stayed at 100, while chemistry moved from 100 to 99.03. Kessler had
signed an extension about seven weeks earlier. Washington was at 100 in every category on five of six sampled dates.
Investigate league-wide behavior, distinguish existing effects from missing ones, and recommend a carefully calibrated
design. Consider how surviving players might interpret the circumstances of a transaction. Investigation only, no
balancing changes yet."

## What to find (from the coordinator's brief)
1. Mechanics as they are: team morale / confidence / chemistry computation and updates; per-player mood inputs;
   what a trade does to survivors (friends, popular teammates, long-tenured franchise players, a just-extended player,
   a champion core); caps and saturation; decay; which later decisions read these numbers.
2. The Feb 5 2035 case (Kessler and Hines for Mokoena): before/after per player and team; why team numbers barely moved.
3. League-wide on the sampled dates: how often categories sit at the cap; how real trades in these saves moved them;
   whether any consequence fed a later decision.
4. A modest controlled experiment set on copies: long-tenured star, just-extended player, popular teammate, champion;
   2-4 week sim each, nice -n 10, one at a time.
5. Existing vs missing effects; a calibrated design recommendation (what survivors read into a trade, how strong, how
   long, what later decisions it touches, how it avoids saturation), sizes grounded in evidence where possible.

## Plan (M = 7)
1. Read rules, notes, and the code (mechanics map).
2. Extract the six dated backups; sample team and player values.
3. Reconstruct the Feb 5 2035 case.
4. League-wide: saturation counts and real trades in the transaction history.
5. Controlled experiments on copies.
6. Existing vs missing effects; design recommendation.
7. Write the report at the top of this file; commit WIP.

## Resume state
- Dec 15: task file created; code read (trade_morale, league_moods, player_people, player_friends, franchise_ties,
  team_place, owner, contract_talks promises, save.update_game_morale / apply_team_morale_delta).
- Backups extracted (save.json only) to `output/p61-loyalty/backups/<date>/`; current save copied with save_copy to
  `output/p61-loyalty/current/`. Script `scripts/research/loyalty_1215.py` (snapshots, feb05, trades, history).
- Outputs: `output/p61-loyalty/snapshots.json` (+ .log), `feb05_trade.json`, `trades_window.json` (+ .log),
  `trades_history.json` (+ .log).
- Findings so far: team triple is a clamped random walk of results (no decay, no season reset), 8-12 teams >=95 and
  3-5 <=5 on every sampled date; player stored "overall" and the shown mood pin at 100 for ~100 players. Feb 5 replay
  reproduces Codex (chemistry 100 -> 99.03, nothing else for WAS survivors). Real-rule gap: extension above the
  extend-and-trade limits (Kessler +35%) should block trades for six months (2023 CBA).
- Next: experiments (control + 4 trades on p61_was_feb05 copies, 21 days each), then the design and the report.
