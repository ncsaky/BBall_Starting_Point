# PLAYOFF-TRANSLATE: playoff translatability from the playoff engine, and a "performing under pressure" rating

Progress: 10/10 - team-aware Playoff level built, tested and merged (user: "Build team-aware level", "merge it once the rating is fitted")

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

## Step 4: do kinds of players change differently in real playoffs? (user 2026-12-07: "Yes, test playstyles")

`scripts/research/playoff_style_effects.py` (output in `output/playoff-translate/style_effects.txt`). Player-seasons
with 150+ playoff minutes and 500+ regular-season minutes, 2013-14 to 2025-26 (783 player-seasons, 227 players), from
`data/research/player_playoff_stats.json`. Each player's style is measured from his OTHER seasons, so a season's own
luck cannot sit in both the style and the change. Fit on odd seasons, checked on even seasons and the reverse; a
player-level bootstrap gives 90% ranges. A second pass adds NBA.com's 2025-26 play types (2021-22 to 2025-26, 380
player-seasons).

**How much style explains.** Out-of-sample correlation between the predicted and the real playoff change:

| Change | Out of sample |
|---|---|
| Game Score per 36 | 0.13-0.19 |
| points per 36 | 0.15-0.20 |
| true shooting | 0.08 |
| free throws per shot, three-point share, assists, turnovers | about 0 |

Real but modest: style explains a few percent of one player's playoff change; the rest is luck.

**The effects that hold in both halves** (per standard step of the style; "clear" = 90% range excludes zero):

| Style | Effect |
|---|---|
| Ball use (shots, free throws and turnovers per 36) | Game Score -0.63 (clear), points -3.0% (clear) |
| Three-point share | Game Score -0.38 (clear), points -1.8% (halves agree) |
| Free-throw drawing | true shooting -0.67 points (clear), Game Score -0.31 (clear) |
| Offensive rebounding | Game Score -0.47 (clear, halves differ in size), points -2.6% (clear) |
| Passing (assists per 36) | points +3.5% (clear) |
| Shot blocking | true shooting +0.55 (clear) |
| Isolation and post-up share (play types) | free throws per shot -2.6 and -1.9 points (clear, but weak out of sample) |

Read in basketball terms: defenses key on the players with the ball most; the whistle on drives, isolations and
post-ups is tighter, so free-throw drawers lose efficiency; jump-shot-heavy players lose more; passers and
interior defenders hold up. About 100 effects were tested, so a few "clear" ones may be chance; ball use, free-throw
drawing and passing are the strongest and make basketball sense.

**Predicted playoff change from style alone** (last five seasons, 439 players; Game Score per 36): Embiid -4.0 (1st),
Giannis -3.8, Towns -3.1, Doncic -3.2, Tatum -2.9, Mitchell -2.75, Gilgeous-Alexander -2.7, Jokić -2.6, Harden -2.4
(82nd), Leonard -2.35, Brunson -1.9 (208th), Anunoby -1.85, Bridges -1.4, Hart -1.2, Draymond Green -1.0 (414th).
Harden's style (heavy ball use, free-throw drawing, threes, isolation) points down on every count, which fits his
real record (moderately worse than expected). Mitchell's style predicts a drop his real record doesn't show: one
player's record is still mostly luck.

**Proposed playoff rules for Stage 2** (playoff games only; the regular season and both scorecards unchanged), each
sized so Stage 2's group effects match the table above:

1. Defenses key on the main options: in playoff games a shot-making penalty that grows with the shooter's share of his
   team's shots.
2. A tighter whistle on drives: fewer shooting fouls on drives, isolations and post-ups in playoff games (the
   non-shooting foul increase stays), so heavy free-throw drawers lose efficiency.
3. Passing translates: the assisted-share cut (`ast_scale` 0.93) reshaped so creators who pass keep more of their
   production, if the fit needs it.

Then measure each player's playoff change in Stage 2 again (`s2_player_playoff_change.py`): it should now repeat
between seed halves and follow style. That number becomes the card's playoff rating and the AI's playoff value.

## Step 5 built: playoff style rules in Stage 2 (user 2026-12-07: "Yes, build them")

`stage2/game.py` (new loop terms, 0 in the regular season) and `stage2/playoffs.py` (SHIFTS):

- **Defenses key on the main options:** in playoff games a shooter's make log-odds fall by 0.8 per point of his share
  of his five's shots above an even fifth (a player at 30% of the shots: -0.08; below a fifth gains a little).
- **Tighter whistle on contact:** shooting fouls on drives and post-ups -0.1 log-odds, and 60% of a heavy
  foul-drawer's own shooting-foul edge taken back.

Tuned on two Azure rounds (`s2_player_playoff_change.py --shifts`, `s2_style_effects.py`): heavy ball users now lose
0.7 points of true shooting per style step (real 0.5) and 1.7% of their scoring (real 3.0%); free-throw drawers lose
0.16 points of true shooting (real 0.67: the whistle alone cannot reproduce the rest, probably tougher finishing at the
rim). League-wide playoff true shooting -1.2 (real -1.3); free throws per shot stay slightly up, as in real playoffs.
Not reproduced: the real three-point-share effect. Regular-season games unchanged (the terms are skipped at 0).

**Result: translatability now exists and repeats.** Full measurement again (8 seeds, every 2025-26 game both ways):
odd against even seeds r = 0.28 (was 0.00), full-sample reliability about 0.44. Share of Game Score kept in playoff
games, 410 players: Anunoby 96.6% (340th, worst first), Jokić 95.4%, Draymond 94.8%, Butler 93.6%, Harden 89.8% (118th),
Curry 89.1%, Giannis 89.0%, Gilgeous-Alexander 88.9%, Brunson 88.7%, Edwards 87.8%, Chris Paul 86.5%, Dončić 86.2%
(38th). Harden: below average, as his style predicts and his real record shows.

**Next (proposed):** run about 40 seeds (reliability about 0.8; about 20 Azure minutes); fit the card's "playoff"
rating (`playoff_translation`) to that engine-measured share kept from the player's skill and tendency inputs (as the
other trait recipes are fitted), so it is live for every player, generated and developing ones included; the AI's
playoff value follows it. The first engine also reads this rating (18% of player impact), so the scorecards are
checked before merging.

## Step 6: the 40-seed measure and the rating fit (user 2026-12-07: "Yes, fit the rating")

40 seeds, every 2025-26 game both ways (four Azure pieces, about 4 minutes each). Share of Game Score per 36 kept in
playoff games, 413 players with 8,000+ minutes each way: reliability (odd against even seeds, full sample) 0.75.

`scripts/fit_playoff_translation_engine.py`: league percentiles of the skill and body groups plus the tendencies the
playoff rules respond to, signed ridge, 5-fold. Out-of-fold r 0.750, the same as the measure's reliability: the
recipe captures what repeats. Recipe led by involvement (-0.18), then creation (+0.08), drive choice (-0.07), pass
choice (+0.07), pace (-0.06), shot difficulty (-0.06) and a dozen smaller terms.

**Held back, two problems:**

1. **What "share kept" means on a card.** It is driven by ball use: bench bigs keep the most (Batum, Kornet, Gobert,
   Clingan), high-usage guards the least (Fox, Morant, Kyrie Irving, Jalen Green); as a 0-100 "playoff" rating,
   Curry, Gilgeous-Alexander and Brunson would sit in the bottom fifth although they still produce far more in
   playoff games. Playoff *level* (what he produces in playoff games) keeps the stars on top and moves players a
   little: in Stage 2 now Jokić 4th -> 2nd, Mitchell 18th -> 25th, Harden 42nd -> 47th, Anunoby 128th -> 117th, bigs
   such as Kornet, Lively, Claxton and Hartenstein rise, Garland, Fox, Beal and Naz Reid fall.
2. **The engine reproduces only one real effect.** Group effects per style step, Game Score per 36, engine / real:
   ball use -0.41 / -0.63 (right); offensive rebounding +0.15 / -0.47, three-point share +0.08 / -0.38, passing
   -0.06 / +0.17 (wrong direction); free-throw drawing +0.03 / -0.31 (missing). A rating fitted to the engine now
   would build those wrong directions in (crashing bigs up, passers and shooters down).

**Proposal:** first give Stage 2's playoffs rules for the effects it misses, each sized to the real data and checked
the same way (offensive rebounding harder against playoff box-outs, tougher closeouts on three-point-heavy shooters,
the assisted-share cut moved off creators who pass, and the finishing side of the free-throw drawers' drop); then
fit the rating to the engine. On the card: "Playoff" as the playoff level (his production in playoff games, so stars
stay on top), with the share of his game he keeps shown beside it; the AI's playoff value follows the level.

## Step 7 built: the missing playoff effects (user 2026-12-07: "Yes, add the rules")

New playoff-only terms in `stage2/game.py` / `stage2/playoffs.py`: offensive rebounds move away from heavy crashers to
their teammates (team total unchanged), a make penalty on three-point shots (tougher closeouts; the league-wide make
shift moved up to offset it), and a make penalty on drives and post-ups for heavy foul-drawers; "key on main options"
raised to 1.6. Two Azure rounds, then a 40-seed confirmation:

| Style (per step, Game Score per 36) | Engine | Real |
|---|---|---|
| heavy ball use | -0.57 (scoring -3.3%) | -0.63 (-3.0%) |
| offensive rebounding | -0.37 | -0.47 |
| three-point share | -0.15 | -0.38 |
| free-throw drawing | -0.09 | -0.31 |
| passing | -0.05 | +0.17 (not reproduced) |

League playoff true shooting -1.37 (real 2025-26 -1.3). Each player's playoff change now repeats: odd against even
seeds 0.78 (full-sample reliability 0.88). The card label was renamed "Playoff level" (user).

## Step 8: fitting the card rating (user: "fit the rating once it's done") - not wired in

Tried three ways (`scripts/fit_playoff_translation_engine.py --target kept|level|onc|regular`):

- One recipe for playoff Game Score: out-of-fold 0.86, but creators misplaced (Brunson 12th in the engine, 89th by
  the recipe).
- One recipe for on-court value x share kept: out-of-fold 0.89, creators misplaced worse (Brunson 33rd -> 208th,
  Trae Young 70th -> 326th, Dončić 49th -> 6th): skill-group recipes cannot rebuild the on-court value's own detail.
- Two parts, the card's overall x a share-kept recipe from skills and tendencies (saved as
  `output/playoff-translate/signed_spec.patch`, not committed): the share-kept rating explains only part of the
  engine's share kept (r 0.56 in a new save) and misses the stars: Curry keeps 81% and Dončić 80% in the engine, the
  rating says about 91%.

**Why:** how much a player keeps depends mostly on his role on his team (his share of his five's shots, which the
"key on main options" rule reads), not only on his own skills: the same player drops more as a team's first option than
as its third. A rating from his own inputs cannot see that.

**Options for the user:**
A. A team-aware Playoff level: his overall times a share kept from his style and his expected share of his team's
   shots (it moves when he is traded or his role changes, as the playoff game does).
B. Merge the playoff rules and the label now; the card's Playoff level stays the current evidence-based rating (real
   playoff production and Basketball Index playoff grades) until A is built.

## Step 9 built: team-aware Playoff level (user 2026-12-07: "Build team-aware level") - merged

`src/nba_gm_data/playoff_level.py`, fitted by `scripts/fit_playoff_level.py` to the 40-seed measure
(`output/playoff-translate/players_final.json`): the share of his game a player keeps under the playoff rules is
predicted from his Stage 2 card (foul-drawing edge, three-point tendency, offensive-rebound crashing, passing,
transition, rebounding) and his share of his team's shots (his usage against his top-9 rotation teammates').
Out-of-fold r 0.80 against the measure's own reliability 0.91 (skills alone reached 0.56-0.69).

- **Card:** Playoff level = 40 + (overall - 40) x kept / league-average kept. Jokić 94.3 -> 88.2, SGA 93.4 -> 86.9,
  Wembanyama 95.4 -> 91.6, Curry 84.9 -> 79.9, Brunson 84.5 -> 80.9, Harden 80.0 -> 77.1, Anunoby 82.8 -> 83.6,
  Draymond 76.4 -> 77.9. It moves when a player is traded or his role changes.
- **AI:** the trade market's playoff value follows the same order, placed by rank on the old playoff rating's scale
  so the AI's playoff rules keep their meaning (`transactions.PLAYOFF_LEVEL_VALUES`). Costs about 0.03 s per
  valuation pass.
- Unchanged: the `playoff_translation` rating itself and the first engine that reads it; both scorecards (regular
  season, first engine) don't read the new value.

## Resume state

Started 2026-12-07. Done 2026-12-07: steps 1-9 merged to main. The pressure rating was researched and not built
(big-game performance doesn't repeat; see `pressure-rating-research.md`).
