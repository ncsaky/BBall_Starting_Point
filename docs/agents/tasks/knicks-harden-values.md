# KNICKS-HARDEN-VALUES: are the Knicks underrated and Harden's playoff value too high?

Progress: 5/5 - done: champion rule taken out; the playoff question became PLAYOFF-TRANSLATE (merged 2026-12-07)

Owner: Claude (TEAM-FIT session; user 2026-12-06: "look into the Knicks and Harden player values next"). Investigation
only so far; nothing in the engine or the ratings was changed. Probes in the scratchpad.

## Correction (2026-12-07, after reading RATINGS-PLAYTEST-1202)

An earlier session (`docs/agents/tasks/ratings-playtest-1202.md`, merged Dec 2) had already worked on this, and I
missed it:

- **A personal playoff change was tried and dropped** at the user's word ("small sample size"). The larger sample
  the user suggested (every 2025-26 game against playoff teams) showed no repeatable personal effect: a player's own
  drop in odd games does not predict it in even games (correlation -0.03). The measure below (playoff record against
  regular season) is the same kind of number. **So options 1 and 2 below are withdrawn.**
- **Stage 2 now plays playoff games like real playoffs, the same rules for everyone** (`stage2/playoffs.py`):
  slower (-2.5 possessions), fewer transition chances, worse shot-making, more fouls called away from the shot, a
  lower free-throw percentage, and fewer assisted shots. Fitted to 2025-26 playoff games against regular-season games
  between the same teams.
- **Stage 2 (the default engine since Dec 1) never reads the card's "playoff" rating** (`playoff_translation`); only
  the first engine and the AI's player values do. So the card shows a playoff number the default engine does not
  use, against the rule that what the user sees must match what the engine uses.
- **The Knicks' values were pulled toward the analysts** (same session): Brunson 18th, Towns 16th, Anunoby 32nd.
  The game's own preseason power rankings in a new save (`season_slides.build_preseason_outlook`) put the Knicks
  6th and Cleveland 10th.
- **The champion label rule was removed** at the user's word (a team that won two or more playoff rounds stayed
  labelled a contender). TEAM-FIT step 4b (merged Dec 6) then added two related pieces: a new league records the real
  2025-26 champion, and a reigning champion that reads past its peak or middle "goes for another title" (acts as a
  contender in trades). The Knicks read "past its peak" but trade like a contender because of it. This needs the
  user's decision: keep it or take it out.

**New proposal: measure playoff translatability from the engine.** Play the same matchups as regular-season and
playoff games in Stage 2 (the setup `scripts/research/s2_playoff_fit.py` already has for teams) and measure each
player's change. A player whose game leans on transition, assisted shots or free throws loses more; a half-court
self-creator loses less. That number would become the card's playoff rating and the AI's playoff value, so the card
shows what the engine does. Harden's real playoff drop since 2019-20 is only moderately worse than expected (below),
and the engine may not show him dropping at all; the measurement decides, not the reputation.

## TL;DR (first pass, 2026-12-07 morning)

- **The Knicks are no longer underrated.** My earlier numbers (14th in strength) came from code before Stage 2 became
  the default and team strength was rebuilt (TEAM-STRENGTH-1202). On today's main, a new save rates them 7th (real
  2025-26 rating: 5th), with Towns 15th, Brunson 18th and Anunoby 31st in on-court value. Cleveland is 9th (real: 9th).
- **Harden's playoff value measures playoff output level, not how his game holds up.** It predicts playoff
  production from his skills, so a high-output creator scores high. His real playoff record since 2019-20 drops more
  than expected for a player at his level, but only moderately (58th worst of 206); Embiid, Gilgeous-Alexander and
  Duren drop more, and Brunson, Anunoby, Mitchell and Leonard hold up much better than expected.
- **Proposal:** add each player's own playoff hold-up (how his playoff production compares with what his
  regular-season level predicts, shrunk by his playoff minutes) to the playoff value. Two ways, for the user to pick.

## The Knicks and Cleveland on today's main

New seed-7 save (user team Miami), team strength against the real 2025-26 simple rating (SRS, from
`data/research/real_team_srs_2013_2026.csv`):

| Team | Game strength (rank) | Real 2025-26 SRS (rank) |
|---|---|---|
| Oklahoma City | 76.9 (1) | +11.0 (1) |
| Knicks | 69.7 (7) | +6.0 (5) |
| Cleveland | 69.4 (9) | +3.8 (9) |

| Player | On-court value (rank) | Playoff value (rank) |
|---|---|---|
| Karl-Anthony Towns | 71.8 (15) | 73.7 (37) |
| Jalen Brunson | 71.4 (18) | 70.5 (57) |
| OG Anunoby | 69.4 (31) | 73.7 (36) |
| Mikal Bridges | 63.5 (85) | 70.6 (56) |
| Josh Hart | 62.7 (102) | 56.2 (175) |
| Donovan Mitchell | 72.3 (13) | 76.0 (28) |
| Evan Mobley | 71.9 (14) | 73.7 (40) |
| James Harden | 65.4 (64) | 68.1 (67) |

The Knicks' remaining low spots are Bridges and Hart. Nothing here looks like a bug; Bridges is the one worth an
evidence check against his real impact numbers (not done).

## Harden's playoff value

**How it is built.** `playoff_translation` (trait_adapter, fitted 2026-11-19 by `scripts/fit_playoff_translation.py`)
predicts half recent playoff Game Score per 36 minutes and half Basketball Index's playoff offensive grades from a
player's skill and physical inputs only. So it is a playoff *level* from skills, and it cannot see how a particular
player's game has actually held up. The AI's playoff value is this trait. It also feeds the first engine's game sim
(18% of `player_impact_score`, star power), so a change to the trait changes games.

**What the evidence says** (`data/research/player_playoff_stats.json`, seasons 2019-20 to 2025-26, players with 250+
playoff minutes, 206 players). Playoff Game Score per 36 falls for nearly everyone (median -2.1), and more for
higher-output players: expected change = +0.07 - 0.148 x regular-season Game Score per 36. Against that:

| Player | Regular | Change | Expected | Beyond expected (rank, worst first) |
|---|---|---|---|---|
| James Harden | 20.6 | -4.1 | -3.0 | -1.1 (58) |
| Joel Embiid | 26.8 | -7.1 | -3.9 | -3.2 (8) |
| Shai Gilgeous-Alexander | 26.5 | -5.8 | -3.8 | -2.0 (30) |
| Karl-Anthony Towns | 19.7 | -3.2 | -2.8 | -0.3 (97) |
| Mikal Bridges | 13.4 | -2.1 | -1.9 | -0.2 (99) |
| Josh Hart | 12.9 | -1.6 | -1.8 | +0.3 (120) |
| OG Anunoby | 13.0 | -0.1 | -1.9 | +1.7 (174) |
| Donovan Mitchell | 20.4 | -1.0 | -2.9 | +1.9 (187) |
| Jalen Brunson | 18.8 | -0.4 | -2.7 | +2.3 (197) |
| Kawhi Leonard | 22.0 | +0.7 | -3.2 | +3.9 (203) |

Worst beyond expected with 600+ playoff minutes: Duren -6.3, Capela -3.8, D'Angelo Russell, Embiid, Niang and
Porziņģis -3.2, Kyrie Irving -2.9, Jerami Grant -2.8.

So the box scores support "Harden drops more than he should" only moderately. The analysts' distrust also rests on
things box totals don't hold (elimination games, late-game possessions, his age), and on his history before 2019-20.

## Options (withdrawn, see the correction above)

1. **Playoff hold-up in the AI's playoff value only** (`transactions.build_player_asset_valuations`): playoff value
   plus a hold-up term = (beyond expected) x minutes / (minutes + 1,000) x a scale. The scale would be measured from
   how the playoff value spreads against playoff Game Score; at an assumed two playoff-value points per point of Game
   Score per 36: Harden about -1.6, Embiid -4, Gilgeous-Alexander -3, Brunson +3.5, Mitchell +3, Leonard +4
   (estimates; not yet built). Changes only how the AI values players in trades and
   contracts, so no scorecards needed. The card's playoff rating would no longer match the AI's playoff value exactly.
2. **Playoff hold-up in the rating itself** (`playoff_translation`, so the card and the AI agree): the same term
   added to the trait as an evidence layer with its own attribution. It changes the first engine's game sim
   (impact and star power), so it needs both scorecards before merging.

Either way, no other rating changes. Players without a playoff sample get no term.

## Resume state

Findings done. Scripts: `playoff_drop.py`, `drop_residual.py`, `drop_vs_value.py`, `player_vals.py`,
`strength_vs_srs.py` in the session scratchpad (not in the repo).
