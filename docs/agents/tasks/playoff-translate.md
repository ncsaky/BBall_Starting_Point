# PLAYOFF-TRANSLATE: playoff translatability from the playoff engine, and a "performing under pressure" rating

Progress: 3/6 - every 2025-26 game played both ways with 8 seeds on Azure (four pieces); research on pressure running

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

## Resume state

Started 2026-12-07.
