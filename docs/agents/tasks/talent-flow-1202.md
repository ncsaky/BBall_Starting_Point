# TALENT-FLOW-1202: players in limbo and the league tightening over seasons

Progress: 5/7 - four-season Stage 2 runs with the camp-cut fix on the Azure pool

Owner: Claude Code (side session, branch `claude/nostalgic-proskuriakova-25af58`). Started 2026-12-02.

## Objective

1. Players "in limbo" (overnight question 4): find who the audit's unplaced players are and why; make sure no good
   player ends a summer unsigned.
2. The league tightening (question 9): measure per season where each team's talent comes from and goes; explain the
   compression; fix only clearly unrealistic mechanisms. Do not tune toward historical spread (user, 2026-12-02).

## Resume state

- Limbo: all 83 day-one "limbo" players are two-way contracts; the soak audit didn't know about two-ways (the game
  itself already counts them). Audit fixed in `scripts/ten_season_soak.py`.
- Real reference saved: `data/research/real_team_srs_2013_2026.csv` (Basketball-Reference team margins).
- Measurement script: `scripts/research/talent_flow.py report` on `output/s2-squeezed/runs/sq-part2-{a,b}` (main checkout).
