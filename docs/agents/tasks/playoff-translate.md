# PLAYOFF-TRANSLATE: playoff translatability from the playoff engine, and a "performing under pressure" rating

Progress: 5/6 - engine measurement and pressure research done; waiting for the user's direction

Owner: Claude (TEAM-FIT session, branch `claude/interesting-leakey-1cc19d`). User 2026-12-07.

## Objective

1. **Playoff translatability from the engine** (user: "I agree with your approach completely"). Stage 2 plays playoff
   games differently from regular-season games, the same rules for everyone (`stage2/playoffs.py`, RATINGS-PLAYTEST-1202:
   slower, fewer transition chances, worse shot-making, more fouls away from the shot, fewer assisted shots). The
   card's "playoff" rating (`playoff_translation`) is not read by Stage 2. Measure each player's own change by playing
   the same matchups as regular-season and as playoff games, check that it is stable, and make that the card's playoff
   rating and the AI's playoff value.
2. **"Performing under pressure"** (user: a mental rating that is "the closest thing to individual playoff
   droppers ... outside of their playstyle translating", built from research on reputations, playoff risers and
   droppers, weighting elimination and series-deciding games and final possessions most). A new rating, so research
   and a design for the user's approval first. Caution carried from RATINGS-PLAYTEST-1202: a player's own playoff drop
   did not repeat between halves of the data (correlation -0.03); the research must test whether pressure
   performance repeats before anything is rated on it.

## Rules

Ratings first (AGENTS.md 2.1): no rating moves to hit an outcome; a new rating needs evidence and its own attribution.
What the user sees must match what the engine uses (2.4). Regular-season games must stay unchanged unless a step says
otherwise; the two scorecards are regular-season measures.

## Plan

1. Research on pressure performance (background agent): evidence sources, measures, reliability, reputations.
2. Read how Stage 2 plays a playoff game and how `scripts/research/s2_playoff_fit.py` plays the same matchups both
   ways.
3. Measure each player's playoff change in Stage 2 (same matchups, many games, regular against playoff settings).
4. Check the measure: split-half stability, size against the league, examples (Harden, Brunson, Anunoby, Mitchell).
5. Report to the user: the table, and how it would replace the card's playoff rating and the AI's playoff value.
6. After approval: wire it in; then the pressure-rating design.

## Step 3 result: today's playoff engine treats every player the same (2026-12-07)

Every 2025-26 schedule game (1,230) played in Stage 2 under regular-season and under playoff rules, same seed, 8 seeds,
today's rosters (`scripts/research/s2_player_playoff_change.py`, four Azure pieces; `s2_player_playoff_report.py`).
League-wide the playoff version behaves as designed: points -4%, true shooting -1.0, fouls +10%, assists -10%.

Per player (410 players with 4,000+ minutes each way):

- Game Score per 36 falls by about 1 (median -0.98), a little more for higher-output players (expected change
  -0.38 - 0.044 x regular level).
- **What is left after that does not repeat:** the odd seeds against the even seeds correlate at **0.00**. The spread
  (10th to 90th percentile -0.69 to +0.61) is luck. By part: points +0.05, assists -0.01, free throws +0.12,
  shots -0.03, turnovers +0.09, rim attempts +0.10, true shooting -0.09; only personal fouls repeat a little (+0.28).
- Harden 145th of 410 (-0.17 beyond expected), Brunson 148th, Anunoby 263rd, Mitchell 167th: all noise.

Why: the playoff rules (`stage2/playoffs.py` SHIFTS) are the same for everyone and move each player in proportion:
a shot-making shift on every shot, fewer fast breaks, more non-shooting fouls, a lower assisted share. Nothing in them
depends on a player's skills, so a player's style cannot make him translate better or worse. **There is nothing to
measure yet.** The card's "playoff" rating therefore matches nothing the default engine does.

**Next (proposal):** find out from real data whether *kinds* of players change differently in the playoffs (group
effects, which are far more reliable than one player's record): jump shooters against rim attackers, high free-throw
drawers, heavy passers, players who score off assists or in transition, size and physicality. Data: 13 seasons of
playoff and regular-season box totals (`data/research/player_playoff_stats.json`), plus play types and shot zones for
2025-26. Test each effect out of sample. Where a real one exists, give Stage 2's playoff game a matching skill-dependent
rule (playoff games only; regular season unchanged), then measure each player's translatability again; that number
becomes the card's playoff rating and the AI's playoff value. Until then, the card's playoff rating could be hidden or
labelled as an estimate.

## Pressure research result (2026-12-07)

`docs/agents/tasks/pressure-rating-research.md`. Short version: individual big-game performance mostly does not
repeat (clutch shooting 0.03-0.14; elimination-game shooting 0.04-0.15; regular-season clutch does not predict
elimination games, -0.20 to +0.04). Who takes the late shots repeats strongly (0.80): a tendency, not a talent.
Harden is the one big name where every measure points down, but the reliable part is about -0.5 points per
elimination game. Recommendation: no full pressure rating; a smaller version (late-game free-throw pressure for
everyone, a late-game shot-share tendency, at most a tiny shrunk personal modifier that must pass its own check).

## Resume state

Started 2026-12-07.
