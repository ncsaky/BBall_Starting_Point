# RATINGS-BASE-1202: analysts' correction in the starting ratings; Porziņģis as contract only

Progress: 4/7 - Porziņģis contract-only flag

Owner: Claude (side session, branch `claude/friendly-spence-59b4a8`, worktree `sleepy-feistel-a19319`). Coordinator reviews and merges.

## Objective (user answers 2026-12-02, items 6 and 7)
1. Replace the fading analysts' pull (`impact_value.anchor_for`) with a correction in each analyst-ranked player's
   starting inputs, so skills, card and engine agree and development alone moves him afterwards.
2. Porziņģis: explicit data flag (out all 2026-27 with an illness, no return timeline): AI values him as a contract and
   roster spot only, he does not play, the card says why. No general early-retirement rule.

## Boundaries
`ratings_model.py` (load-time correction layer), `impact_value.py` (pull removed), new `data/canonical/base_rating_corrections.json`
and its script, Porziņģis flag file and the readers that need it (trade value, team strength, planning, rotation, card),
tests, this file, the board row. The canonical universe file and the inputs file stay untouched.

## Resume state
- Before scorecards started on Azure (`output/rb-before`, `output/rb-before-cal`).
