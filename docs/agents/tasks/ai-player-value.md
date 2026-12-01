# AI-PLAYER-VALUE: why the AI front office's player values disagree with the user's taste

Progress: 5/5 - fixes 1 and 3 merged (2026-12-01); fixes 2, 4, 5 and 6 still wait for the user

Owner: Claude (side session started from TEAM-FIT; branch `claude/distracted-jemison-6b1f5f`). Investigation first, then the
two bug fixes the user approved (2026-11-30). Probe scripts were kept out of the repo (scratchpad).

## TL;DR

- Two clear engine bugs: a player who is out for the season counts as one of the league's *lowest* injury risks,
  and a young player's upside comes from his age alone (a 19-year-old with potential 40 gets almost the same upside as
  Darryn Peterson at 87).
- The on-court value itself is the engine's fitted impact (Basketball Index multi-year LEBRON blended 60% with the
  ESPN, Ringer and Nerd Sesh rankings), ranked. Paul Reed and Sandro Mamukelashvili are high because the real impact
  numbers like them. Suggs over Wagner, and Avdija, Banchero and Trae low, are the fit missing its own target by
  about one point of impact each. That is in how the value combines the ratings, not the ratings themselves.
- Proposed: fix the two bugs, and give foul drawing and ball security their own place in the value fit. That needs
  the two scorecards, because the same fit also drives the game sim and the ratings shown on the card.

## How the value is built (new ratings, which every new save uses)

`transactions.build_player_asset_valuations` makes four numbers per player:

- **On-court value.** `impact_value.remap_on_court` predicts each player's offensive and defensive impact per 100
  possessions from his hidden ratings, body, shooting profile and grouped input grades. The coefficients come from
  `data/canonical/impact_value_fit.json`, fitted by `scripts/fit_impact_value.py` to real 2025-26 multi-year
  O-/D-LEBRON, moved 60% of the way toward the analysts' order where an analyst list ranks the player. The predicted
  total is then ranked and placed on the old on-court scale. So **on-court value order = the order of the card's OVR**
  (the same prediction). It does not read minutes, role or availability: it means "how good he is per possession when
  he plays".
- **Development upside**: `player_development_upside` = (24 - age) x 2.3, plus a little if his impact is below 68,
  plus 2 if he plays 18+ minutes, plus 4 for a development-priority role. Capped at 22. Nothing else.
- **Health risk**: `injury_model.health_risk_scores` ranks expected injury games and places the rank on the old 0-34
  scale. It adds 1.25 if the player is not active, plus rust.
- **Player value** (trade value) = on-court + age + upside + contract surplus + scarcity + playoff translation -
  health risk, with floors for stars and drafted rookies.

The middle of the league is crowded. Ranks 29 to 141 span on-court values 69.9 to 59.5, which is card OVR 83.0 to
76.8. Being 20 or 40 places apart there is a small gap in value (Suggs 83.0 vs Wagner 81.1 on the card). The
importance tiers should use the value gaps, not ranks.

## Case by case

To separate the ratings from the value formula, I re-ran the fit's own sample (408 real players with 2025-26
minutes) and compared three numbers for each player:

- **real**: plain multi-year LEBRON;
- **target**: what the fit aims at, the real number blended with the analysts;
- **value**: what the fitted formula gives from his ratings.

Ranks are within those 408 players. Impact is in points per 100 possessions.

| Player | Real (rank) | Analyst rank | Target (rank) | Value (rank) | Value misses target by |
|---|---|---|---|---|---|
| Paul Reed | +4.22 (23) | not listed | +4.22 (23) | +3.03 (53) | -1.2 (already held down) |
| Sandro Mamukelashvili | +2.59 (69) | not listed | +2.59 (80) | +2.78 (62) | +0.2 |
| Jalen Suggs | +2.89 (57) | 92 | +2.59 (79) | +3.77 (33) | **+1.2 too high** |
| Franz Wagner | +3.52 (36) | 41 | +3.38 (43) | +3.07 (51) | -0.3 |
| Deni Avdija | +3.31 (38) | 27 | +3.71 (37) | +2.38 (89) | **-1.3 too low** |
| Paolo Banchero | +2.76 (62) | 34 | +3.27 (48) | +1.82 (130) | **-1.5 too low** |
| Trae Young | +2.41 (81) | 50-54 | +2.85 (61) | +1.81 (132) | **-1.0 too low** |
| Kristaps Porziņģis | +4.37 (19) | not listed | +4.37 (17) | +4.95 (10) | +0.6 |

**Paul Reed (66.6, 58th; 5 projected minutes).** These are the real numbers, not an engine mistake. His real
multi-year LEBRON is 23rd of 408. The fit already holds him down to about 53rd. His ratings drive it: elite
offensive rebounding (94), rim deterrence (94), effort (96) and help-defense grades (70); his offense is near zero.
Two things look wrong but are working as designed. The value is per possession, so his 5 minutes (Detroit's depth
behind Duren and Stewart) do not lower it. And no analyst list ranks him, which the blend reads as "no opinion"
rather than "outside our top 100". Worth an evidence check (ratings track, not touched): his stamina rating is
**0.0**, so he cannot carry starter minutes, and the value ignores stamina entirely.

**Sandro Mamukelashvili (65.7, 66th).** Mostly the real numbers again: LEBRON 69th of 408. The fit nudges him up a
little through efficient twos, stretch-big three-point volume and offensive rebounds. Treating "missing from every
analyst list" as a signal moves his target from 80th to 90th, but his value barely moves (57th), because his ratings
are what they are.

**Jalen Suggs (69.9, 29th) above Franz Wagner (67.0, 49th).** This is the engine. Both the real numbers and the
analysts have Wagner clearly ahead (LEBRON 36th vs 57th; analysts 41st vs 92nd). The fit over-credits Suggs by
about 1.2 points:

- **Offense.** It pays for three-point volume (8.4 a game per 36), involvement and portability. It never charges
  for his handle security grade (**21**, among the league's worst), because ball security only enters as one
  sixth of the creation average.
- **Defense.** His help-defense grades (71.5) earn the largest single defensive weight in the fit.

Wagner's 2025-26 was injury-shortened (1,019 minutes), so he counts less in the fit. Suggs's overall rating is
grounded. It is the combining that is off.

**Deni Avdija (63.5, 86th) and Paolo Banchero (61.1, 119th).** The fit cannot reach them from their ratings.
Both miss by 0.6-0.7 on offense and 0.6 on defense.

- **Offense.** Both draw fouls at an elite level (foul-drawing grades 86 and 84), but that grade is averaged in
  with five other creation skills. Their poor handle security (28 and 39) sits in the same average and cancels it.
  Banchero's below-average shooting grade (44) is multiplied by his heavy involvement, which costs him another 0.25.
- **Defense.** Their defensive grades sit at or below league average (Avdija's perimeter 48 and help 52; Banchero's
  help 47), while their real defensive impact is modestly positive.

So this is partly the formula and partly a question for the evidence track: do those defensive grades undersell
them? I did not touch them.

**Trae Young (59.5, 141st).** The engine, on offense. Real O-LEBRON +3.41; predicted +2.93. In the current fit,
**passing has zero offensive weight**: the passing rating and every pass-reading grade were pushed to zero, because
they overlap with "heavy involvement x creation". His elite foul drawing (84) is averaged away as above. His defense
(-1.1) matches the real number (-1.0). (His *trade* value, 48.8, is low mostly because of his salary: contract
surplus -23.)

**Porziņģis: health risk 2.5 while out for the season.** This is an engine bug, plus a data difference between
checkouts:

- The injury model measures exposure by **projected minutes**. A player out for the season is projected for 0, so
  the model sees the league's least-exposed player. Without the real-world forecast he ranks at the **0th
  percentile** of risk. Given a normal 28 minutes he is at the 89th.
- The real-world injury forecast (`data/canonical/injury_player_evidence_v4.json`) is private and git-ignored, so
  it exists only in the main checkout. Worktree probes, including TEAM-FIT's, run without it. With it (the user's
  real game) Porziņģis's risk is 6.3, not 2.5: the forecast pulls him to the 97th percentile, but zero minutes still
  drags our model's half down.
- Separately, nothing in the value says "plays zero games this season". Being out adds a flat 1.25 risk points, and
  his on-court value (73.4, 11th) counts fully.

**Darryn Peterson (56.1, 223rd; potential 87).** This is the engine. His on-court value is right for *today*: his
fitted impact is +1.15, card OVR 75. The bug is development upside, which reads age only:

| Player | Age | Potential | Upside | Trade value (rank) |
|---|---|---|---|---|
| Darryn Peterson | 19 | 87.5 | 14.9 | 75.2 (60th) |
| AJ Dybantsa | 19 | 87.5 | 13.8 | 67.9 (160th) |
| Joan Beringer | 19 | 39.6 | 13.0 | 79.7 (30th) |
| Liam McNeeley | 21 | 44.7 | 12.3 | 75.4 (55th) |

A 19-year-old with potential 40 gets almost the same upside as the two best prospects in the league. Only a
drafted rookie's value floor (`drafted_rookie_value_floor`) reads potential at all.

## What is the ratings and what is the engine

| Case | Cause |
|---|---|
| Reed | Real impact numbers (evidence). Value is per possession by design; stamina 0.0 worth an evidence check |
| Mamukelashvili | Mostly real impact numbers; small fit over-credit |
| Suggs over Wagner | Engine: the fit over-credits three-point volume and help defense, and never charges for ball security |
| Avdija, Banchero | Engine (foul drawing averaged away) plus an open evidence question on their defensive grades |
| Trae Young | Engine: passing and foul drawing carry no offensive weight |
| Porziņģis health | Engine bug (zero minutes = no exposure); worktrees also lack the private forecast file |
| Peterson upside | Engine bug (upside ignores potential) |

No rating was changed, and none should be to fix these.

## Things I measured but don't recommend alone

- **Treat "missing from every analyst top-100 list" as a ceiling.** Reasonable in principle, since those lists do
  rank the top 100. It pulls 18 players' targets down, but the fitted values barely move (Mamukelashvili stays 57th)
  and Reed is not covered (under 1,000 minutes). Fit quality unchanged (0.914 to 0.916 against the target).
- **Passing through "involvement x pass reading".** The fit gives it zero weight. Passing overlaps too much with
  creation in this sample to earn weight this way.

## Proposed fixes (for the user's approval)

1. **Injury risk for injured players** (`injury_model.health_risk_scores`): measure exposure with the minutes he
   plays when healthy (his last healthy projection, or his role's typical minutes), not today's 0. Small, safe,
   no effect on healthy players. Separately, warn probes that run in a worktree that the private injury forecast is
   missing.
2. **Missing games this season**: add an availability term from the injury's return date, applied to this season
   only. The trade value discounts the current season by the share he will miss; the importance tiers should treat
   a season-ending absence as "not part of this year's team". Future seasons stay at full value.
3. **Upside from the game's own projection** (`player_development_upside`): use the Player Development graph's
   median projection (`extension_analysis.ability_projection`, the same numbers the user sees) and take
   projected-peak-minus-today, discounted by years away. Keep a small age term. That projection is slower than the
   age formula, so cache it per player per season. Expected effect (not yet measured): Peterson and Dybantsa up; low-potential
   19-21-year-olds such as Beringer and McNeeley well down from their 12-13.
4. **Foul drawing and ball security as their own terms in the value fit** (`impact_value.py` predictors, refit with
   `scripts/fit_impact_value.py`). Both are approved inputs the engine already has (foul-drawing craft and handle
   security); today they are one sixth each of the creation average. Measured on the fit sample:

   | | Today | With the two terms |
   |---|---|---|
   | Fit quality vs plain LEBRON | 0.908 | 0.911 |
   | Fit quality vs the analyst blend | 0.914 | 0.918 |
   | Suggs | 36th | 42nd |
   | Wagner | 49th | 44th (roughly even with Suggs) |
   | Trae Young | 125th | 102nd |
   | Avdija, Banchero | unchanged | unchanged |

   **This fit also drives the game sim's player impact and the card's OVR**, so it changes games and shown ratings:
   it needs both scorecards (the betting-odds test and the real-stat targets) before merging.
5. **Not a value change, for the evidence track**: check Reed's stamina (0.0), Suggs's handle security (21) and
   pass reading (78), and Avdija's and Banchero's defensive grades against Basketball Index.
6. **For TEAM-FIT's tiers**: measure importance with projected minutes (the team-strength drop) and value gaps, not
   on-court rank. That handles Reed (5 minutes) without changing his per-possession value, which matches the
   evidence.

Suggested order: 1 and 3 (bugs, small), then 2, then 4 (needs the scorecards). 5 goes to the ratings track.

## Built (2026-11-30, user: "Yes, fix both bugs")

**1. Injury risk for injured players** (`injury_model.health_risk_scores`): exposure now uses the minutes he plays when
healthy (`_trade_value_minutes_projection`, the field the rest-day rules already read), not today's 0. It only changes
the 41 players who are out on opening night; the rest move slightly because risk is ranked across the league.
Porziņģis: 6.3 to **14.7** in the user's game (main checkout data); 2.5 to 4.3 in a worktree (no private forecast).
Kon Knueppel's base risk 1.5 to 6.3, Brandon Ingram's 1.3 to 4.7.

**2. Development upside from the engine's own growth** (`transactions.player_development_upside`,
`expected_development_gain`). Upside is now the overall gain the season's monthly development function expects from
today until age 25 (at most five years). It is the same forecast as the decline watch
(`development_outlook.expected_overall_change`), at his healthy minutes, and it is 0 from age 25. There is no ceiling
any more (it used to stop at 22). The card's 0-5 upside meter reads this number, so what the user sees moves with it.

Seed-7 save, before and after:

| Player | Age | Potential | Upside | Trade value (rank) |
|---|---|---|---|---|
| AJ Dybantsa | 19 | 87 | 13.8 -> 25.3 | 67.9 -> 76.4 (44th) |
| Darryn Peterson | 19 | 87 | 14.9 -> 18.4 | 75.2 -> 78.1 (35th) |
| Cameron Boozer | 19 | 88 | 14.0 -> 16.7 | 79.6 -> 81.8 |
| Cooper Flagg | 19 | 86 | 13.6 -> 11.9 | 82.7 -> 81.3 (already good: less room to grow) |
| Joan Beringer | 19 | 40 | 13.0 -> 10.6 | 79.7 -> 77.9 |
| Liam McNeeley | 21 | 45 | 12.3 -> 4.2 | 75.4 -> 68.8 |
| Noah Penda | 21 | 48 | 12.4 -> 3.4 | 75.0 -> 67.2 |
| Paolo Banchero | 23 | 73 | 4.9 -> 1.6 | 69.1 -> 65.9 |

By age group (average upside / trade value):

| Age | Before | After |
|---|---|---|
| 18-19 | 15.7 / 71.7 | 16.5 / 72.3 |
| 20-21 | 11.5 / 69.7 | 6.9 / 65.9 |
| 22-23 | 6.2 / 66.2 | 1.7 / 62.2 |
| 24-26 | 1.8 / 60.0 | 0.2 / 58.7 |

**This is a real change in how the AI trades and signs.** The old rule credited every 20-23-year-old with growth that
the engine does not give them, so the AI now values most 20-23-year-olds about 4 points lower. Top 19-year-olds hold
or rise.

To keep it fast, the forecast:
- steps three months at a time through the same monthly function (within 0.1 of monthly on average, at most 0.7);
- uses minutes to the nearest two;
- sees only the player fields the development model and the overall rating read.

Its result depends only on its cache key, so it stays deterministic.

**Speed:** Oct 20 to Nov 30 month probe, processor time 33.4 s -> 34.4 s (+3%). Same seed; the two runs ran side by
side, so the wall-clock numbers are not comparable. The first valuation of a new league takes 1.5 s instead of 0.2 s;
later ones are unchanged (0.1 s).

**Not in scope, noticed:**
- The Player Development graph and the extension page (`extension_analysis.ability_projection`) show almost no
  growth for anyone. For example, Dybantsa stays at 73 over four years while the engine's forecast is +13. It passes
  projected ratings to the card's rating function, which in new-ratings mode appears to ignore them. Worth its own fix.
- In the engine, potential barely limits a real player's growth (there is no growth ceiling for players already in the
  league), which is why Beringer, at potential 40, still gets 10.6. If that is wrong, it is the development model's
  question, not the AI's.

**Tests:**
- New `tests/test_ai_player_value.py` (4 tests).
- Focused development, injury and upside tests (27) pass.
- Quick suite: 2,731 tests, 2 failures, both tests pinned to the old behaviour, now updated:
  - Knueppel's upside was asserted above 8 under the age rule; the engine expects about +5, so the test now asks for
    more than 3.
  - The Patrick Williams trade search lost its only offers (the Clippers sending back the injured Bradley Beal, whose
    injury risk now counts). It now shops Josh Giddey, who has a Milwaukee offer under both the old and new code.
  The three affected tests pass. **The full suite has not been run**, and neither scorecard has (the change is AI
  valuation only; game results are untouched until the AI makes a different move).
- **Merge note:** TEAM-FIT's branch changes the same two trade-finder lines to Zach Collins. Zach Collins has no
  offers on this branch alone, so whoever merges both should re-check which player has offers on the combined code.

## Resume state

- Seed-7 Miami save rebuilt twice: worktree data, and the main checkout's data via `root=`. On-court values are
  identical; only injury risk differs (private forecast file).
- Probes (scratchpad, not committed): dump each player's prediction contributions; re-run the fit sample with the
  real and target numbers; experiments A (analyst ceiling), B (pass-reading term) and C (foul drawing + handle
  security), each refitted with the same ridge and 5-fold check as `scripts/fit_impact_value.py`.
- Fixes 1 and 3 built and tested (quick suite; full suite not run). Fixes 2, 4, 5 and 6 still waiting for the user.
