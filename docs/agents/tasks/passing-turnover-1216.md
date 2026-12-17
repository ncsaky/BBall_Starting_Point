# PASSING-TURNOVER-1216 · Better passing must not cost a team turnovers

Progress: 8/8 - approved Dec 16; generated-player check clean, full Python and browser suites passed on GitHub; merged (see Merge status at the end)

Branch `fix/passing-turnover-1216` (worktree `.claude/worktrees/turnover-1216`), cut from `c657cf0c`. Commits: the interactions research (separate), its addendum (separate), then this correction. Nothing is merged or pushed. Owner: Claude Code (Sonnet, no workers). Boundaries: `src/nba_gm_data/stage2/cards.py` (the turnover rule), `stage2/loop_fit.py` (its term list), `stage2/game.py` (one league-level number), `scripts/research/s2_turnover_fit.py`, `scripts/research/turnover_1216/`, `tests/test_stage2_passing_turnover.py`. No player rating was changed.

## TL;DR
1. **The problem was real and it was a stand-in, not a skill effect.** The old rule charged every grade point of passing execution as extra turnovers. Swapping an elite passer's passing for a poor passer's *helped* his team by 0.8 to 1.9 points per 100 (all six tested). Passing execution was standing in for "plays the ball-handler's role": it is 0.82-0.92 correlated with pass frequency, risk appetite and attack recognition, and the rule had no term for what a player does with a possession (shoot, pass, post).
2. **The fix keeps accuracy and improves it.** Add the shot and post shares, forbid skills from raising turnovers and tendencies from lowering them, and passing execution ends at no direct effect (not a bonus). Held-out players: correlation .899 → .929, miss .284 → .224 turnovers per 36. Six elite passers now add 0.8 to 1.0 points per 100 to their team and no turnovers. Both scorecards hold or improve; the change costs no speed.
3. **Recommendation: ready for your review and a full-suite run; adopt after that.** One league-level number (`to_shift`) moves .17 → .21 so team turnovers stay at 14.05 per 100 (real 14.13). Six small trade-offs are listed under "What got worse".

## What was wrong, in basketball terms
A player's turnover chance comes from `cards.TURNOVER`, fitted so that replayed games give real 2025-26 turnovers per 36 (`scripts/research/s2_turnover_fit.py`). Two facts made passing execution look harmful in that fit:
- **Exposure, not ability.** Good passers handle the ball and throw more passes, so they turn it over more per 36. The engine only gives a turnover chance on the possessions a player ends, so the extra exposure has to be carried by his inputs. Execution carried it because it moves with the real exposure inputs (correlation with risk appetite .82, pass frequency .84, attack recognition .92, dribble persistence .76, involvement .69).
- **A missing behaviour term.** The old rule had pass frequency, drive frequency and risk appetite but not how often he shoots or posts. Shot-first players lose the ball less per chance (log T01.shoot comes out at -.71).

Collinear inputs also explain why simply deleting execution **moves the problem**: removing it and refitting the same terms doubled risk appetite (T07 .27 → .63) and flipped attack recognition (S20) from helping to hurting (+0.18 own turnovers per 100 for +10 grade points, the "second perverse input" Codex flagged). The shipped rule does not do that.

Also found: strength (P08) had a small positive coefficient (stronger player, more turnovers, +0.04 per 100 for +10); dribble manipulation (S16) too. Both are now zero or negative.

## Candidates compared (same replay trace, 1,231 games, 377 rotation players, 201 in the held-out half)
Fit on the fixed fit half, scored on the held-out half; also fitted on the held half and scored on the fit half, and 5-fold cross-validation (every player scored by a model that never saw him). Miss = mean absolute turnovers per 36.

| Candidate | Held r | Held miss | Held bias | High-usage quarter miss | Low-usage quarter miss | Guard / wing / big miss | 5-fold r / miss | Swapped r / miss |
|---|---|---|---|---|---|---|---|---|
| production (shipped rule) | .899 | .284 | +.096 | .374 | .220 | .296 / .282 / .257 | .909* / .266* | .920* / .246* |
| free refit, same terms (Codex "retain") | .898 | .266 | -.001 | .315 | .220 | .284 / .251 / .256 | .900 / .257 | .912 / .249 |
| execution forced to 0, same terms (Codex "exclude") | .882 | .281 | -.004 | .354 | .220 | .307 / .269 / .242 | .883 / .270 | .904 / .250 |
| sign limits only (abilities ≤ 0, behaviours ≥ 0) | .879 | .286 | +.003 | .361 | .223 | .304 / .279 / .256 | .886 / .269 | .899 / .251 |
| + shot and post mix, every sign free | .934 | .214 | +.001 | .259 | .159 | .239 / .200 / .184 | .930 / .213 | .937 / .202 |
| **+ shot and post mix, signs limited, execution 0 (shipped)** | **.929** | **.224** | **+.004** | **.278** | **.165** | **.247 / .215 / .183** | **.928 / .219** | **.933 / .206** |

*The production rule was itself fitted on the fit half, so its 5-fold and swapped numbers flatter it; compare the held column.

The first two rows reproduce Codex's numbers exactly (.899/.284, .898/.266, .882/.281). **The mix terms are what recover the accuracy**; the sign limits cost only about .01 of miss and .005 of correlation against the unrestricted mix fit.

**Coefficients** (log-odds; `F.execution` per grade point). A zero in the last column is a sign limit that bound:

| Term | production | free | exec = 0 | mix, signs free | **shipped** |
|---|---|---|---|---|---|
| risk appetite (log T07) | .270 | .348 | .632 | .156 | **.341** |
| pass frequency (log T01.pass) | .303 | .205 | .342 | .013 | **.077** |
| drive frequency (log T01.drive) | -.228 | -.228 | -.219 | -.172 | **-.168** |
| dribble persistence (log T06) | .274 | .348 | .374 | .073 | **.113** |
| involvement (log T08) | -.140 | -.187 | -.314 | .073 | **.079** |
| shot share (log T01.shoot) | - | - | - | -.633 | **-.707** |
| post share (log T01.post) | - | - | - | -.084 | **-.110** |
| dribble manipulation (S16) | .0031 | .0022 | .0020 | .0024 | **0** |
| handle security (S17) | -.0099 | -.0091 | -.0092 | -.0096 | **-.0094** |
| passing execution (F.execution) | **+.0194** | +.0260 | 0 | +.0133 | **0** |
| attack recognition (S20) | -.0052 | -.0093 | **+.0058** | -.0049 | **0** |
| separation craft (S18) | -.0009 | -.0015 | -.0012 | +.0004 | **0** |
| strength (P08) | **+.0015** | -.0010 | -.0011 | -.0010 | **-.0012** |
| balance (P09) | -.0275 | -.0251 | -.0276 | -.0127 | **-.0112** |

Risk appetite stays close to its old value instead of doubling: the transfer does not happen once the mix is in.

### What the evidence does and does not say about execution
- With the mix terms in, execution's coefficient halves (+.031 → +.014 in 200 resamples of the players) but **stays positive in 100% of resamples** (`bootstrap.py`). The data keep a small positive link between passing execution and turnovers per 36.
- I did not follow that sign. A player who is a better passer with the same shot and pass choices, risk appetite, body and teammates cannot lose the ball *because* he passes better; the residual link is almost certainly more exposure (a playmaker's grade stands for his role, and role is only partly covered by the tendency inputs). The cost of refusing it is small: .214 → .224 miss (4%), correlation .934 → .929.
- Nor did I make execution *reduce* turnovers: when it is allowed to be negative (and the mix is in) the fit puts it at exactly 0. So the evidence supports "no direct effect", not a protective effect. Ability stays in handle security (S17), balance (P09) and strength (P08); behaviour stays in risk appetite, dribble persistence, pass and drive frequency.
- Execution still helps teammates through the lineup creation term (a quarter of that index). That is unchanged and it is now the only way passing execution acts on a team: +0.16 points per 100 per +5 grade points and +0.32 per +10, the same for every player (see "What got worse", item 6).

A second pass confirms the rule is a fixed point: replaying the games with the new rule and refitting gives nearly the same coefficients (shoot share -.67, risk appetite .35) and the shipped rule scores r .932 / miss .224 on that fresh trace against .931 / .226 for the fresh refit.

## Basketball behaviour (possession lab, `behaviour.py`; 300,000 paired possessions per arm against three real fives)
**Elite passers: own passing grades against a poor passer's (Gafford's), team points per 100** (turnovers per 100 in the second line; ± about .01-.03):

| | Haliburton | Dončić | Cunningham | Harden | Young | Ball |
|---|---|---|---|---|---|---|
| shipped before | -0.78 | -1.92 | -1.72 | -1.79 | -1.11 | -1.21 |
| (turnovers) | +1.26 | +2.19 | +2.18 | +1.97 | +1.46 | +1.74 |
| free refit (Codex "retain") | -1.11 | -2.43 | -2.14 | -2.18 | -1.42 | -1.65 |
| execution forced to 0, same terms | +0.84 | +1.02 | +0.97 | +0.87 | +0.79 | +0.98 |
| **shipped now** | **+0.83** | **+1.02** | **+0.96** | **+0.87** | **+0.79** | **+0.98** |
| (turnovers) | -0.01 | -0.01 | -0.01 | -0.01 | -0.01 | -0.01 |

**Smaller, realistic changes: +5 and +10 grade points on all nine passing execution families**, 26 players (6 elite, 4 moderate, 4 weak passers, and the highest and lowest usage and risk appetite among guards, wings and bigs):
- Before: every player is hurt. Team points per 100: -0.01 to -0.51 for +5, -0.04 to -1.09 for +10; own turnovers +0.13 to +0.48 (+5) and +0.29 to +1.00 (+10) per 100. The harm grew with usage and risk appetite (Jokić -1.09, Dončić -0.94, LeBron -0.98 for +10; Champagnie -0.05).
- Now: **no player is hurt.** +0.15 to +0.17 (+5) and +0.29 to +0.34 (+10) points per 100, own and team turnovers unchanged (0.00), in every usage level, position and risk-appetite slot. A tiny constant effect everywhere: see item 6 below.

**Other skills, +10 grade points one at a time (mean over four players; points per 100 for the team / own turnovers per 100):**

| Skill | before | execution = 0, same terms | shipped now |
|---|---|---|---|
| handle security (S17) | +0.39 / -0.32 | +0.34 / -0.28 | +0.39 / -0.32 |
| dribble manipulation (S16) | +0.24 / +0.02 | +0.28 / -0.01 | +0.37 / -0.09 |
| separation craft (S18) | +0.35 / -0.03 | +0.36 / -0.04 | +0.31 / 0.00 |
| attack recognition (S20) | +0.52 / -0.17 | +0.08 / **+0.18** | +0.31 / 0.00 |
| strength (P08) | **-0.05** / **+0.05** | +0.05 / -0.03 | +0.06 / -0.04 |
| balance (P09) | +1.09 / -0.83 | +1.04 / -0.78 | +0.54 / -0.38 |
| passing execution | **-0.54** / **+0.69** | +0.32 / 0.00 | +0.31 / 0.00 |

No skill hurts its owner's team now. Attack recognition no longer helps through turnovers: with execution in the fit it carries -.005 (a benefit), with execution out it flips to +.003 to +.006 (a harm). The two grades are .92 correlated, so the data cannot separate them, and zero is the neutral choice; it still helps through creation and usage. Balance's value halved (the old fit used it to carry the same exposure); it is still the biggest single ability effect. Bold = a perverse sign.

## Validation in replayed games (`scorecards.py`, `compare_league.py`)
Paired against the unchanged production code (same games, seeds and real minutes; 8 seeds of 1,230 games; mean ± standard error of the 8 paired differences), with `to_shift` at .21:

| League per team game | before | after | change |
|---|---|---|---|
| points | 116.172 | 116.160 | -0.013 ± .084 |
| field-goal % | 47.37 | 47.35 | -0.020 ± .026 |
| three-point % | 35.32 | 35.31 | -0.016 ± .038 |
| turnovers | 14.461 | 14.431 | -0.030 ± .017 |
| assists | 26.309 | 26.323 | +0.013 ± .017 |
| steals | 8.389 | 8.357 | -0.032 ± .014 |
| rebounds | 43.85 | 43.91 | +0.057 ± .031 |

Real-stat calibration (`scripts/calibration_report.py` logic): league metrics within band **21 of 21 in all 8 seeds** (before: 20 of 21 in seed 1, where free-throw % missed; 21 in the rest). Turnovers per 100 14.05 (real 14.13; before 14.08).

**Player level** (279 rotation players, 8 seeds pooled; turnovers per 36 against the real season):

| | before r / miss / bias | after r / miss / bias |
|---|---|---|
| all rotation players | .912 / .261 / +.078 | **.936 / .226 / +.065** |
| held-out half only (158 players, never used to fit) | .906 / .274 / +.092 | **.933 / .234 / +.078** |
| fit half only (121) | .917 / .245 / +.069 | .939 / .216 / +.070 |
| highest-usage quarter | .847 / .340 / +.173 | .886 / .285 / +.095 |
| lowest-usage quarter | .885 / .217 / -.002 | .906 / .182 / -.000 |
| guards / wings / bigs (miss) | .274 / .261 / .236 | .244 / .221 / .201 |

A first replay with the new rule (before re-centering, `to_shift` .17) agrees: the 201 held-out-half players' replayed turnovers per 36 went r .853 / miss .334 / bias +.085 → .887 / .287 / .000.

**Betting odds** (`validate-season-probabilities`, stage 2, 20 runs per game, 1,231 games, 4 paired seeds; before → after, mean change ± SE):

| | before | after | change |
|---|---|---|---|
| Brier score (lower better) | .1988 / .1979 / .1978 / .1983 | .1991 / .1981 / .1971 / .1973 | -0.0003 ± .0003 (flat) |
| log loss | .5846 / .5826 / .5821 / .5830 | .5834 / .5817 / .5792 / .5799 | **-0.0020 ± .0006** |
| spread error vs market | 4.052 / 4.057 / 4.038 / 4.049 | 3.991 / 3.936 / 3.931 / 3.948 | **-0.098 ± .013** |
| total error vs market | 6.361 / 6.377 / 6.396 / 6.422 | 6.245 / 6.243 / 6.264 / 6.257 | **-0.137 ± .010** |

(Market benchmark Brier .1962, log loss .574. Seeds 1 and 2 of "before" match the earlier research exactly, so the pairing is sound. The player-props scorecard (`s2_props.py`) was not run.)

**Speed.** 200 coached games, processor seconds: unchanged code 1.826 (copy of the source in a scratch folder), branch 1.807: no cost (-1%, within noise). A first comparison against the main checkout's own source showed +5.6%; a control (the same unchanged code run from a different folder) reproduced the whole gap, so it was where the code was loaded from, not the change.

## What got worse (honest list)
1. **League level needed re-centering.** The new rule is unbiased against real *player* turnovers, so league turnovers fell to 13.60 per 100 (steals 7.89 per 100, points per game +0.55) with the old `to_shift` .17; still in band but a visible drift. The same knob has been moved before for the same reason (S2-SCHEMES .11 → .17). At `to_shift` .21 the league level returns to 14.05; rotation players are then +0.065 per 36 over real (the old rule: +0.078). The remainder is real team turnovers that are not credited to any player; the engine has no such event.
2. **A few named creators moved the wrong way** (turnovers per 36, real / before / after): Dončić 4.01 / 4.06 / 3.59, Shai Gilgeous-Alexander 2.41 / 2.92 / 3.02, Gafford 1.90 / 1.82 / 2.18. Others improved: LeBron James 3.23 / 4.26 / 3.81, Jaylen Brown 3.82 / 4.19 / 3.60, Sengun 3.41 / 3.82 / 3.17, Jokić 3.87 / 4.13 / 3.77, Cunningham 3.92 / 4.44 / 4.25, Ball 3.61 / 3.26 / 3.43, Brunson 2.43 / 2.19 / 2.45. Nothing was set per player.
3. **High-usage players score a little more.** Fewer turnovers means more shots: their points per 36 bias goes +0.75 → +0.88 (the points miss in that quarter improves 1.47 → 1.46; the lowest-usage quarter's correlation .79 → .82). League points are unchanged.
4. **Assists per 36 are slightly worse for wings and low-usage players** (wing miss .362 → .393, lowest-usage quarter .402 → .420; all players .442 → .452, correlation .958 → .956). Assists are credit only; I did not trace the cause. Not clearly outside noise, but it is the one player-level stat that moved the wrong way.
5. **Bench players do not improve.** Players with 500-1,500 real minutes stay +0.13 per 36 over real (2.057 against 1.925, unchanged) and the lowest-minute players rise 2.11 → 2.16 with the league re-centering. Rotation players with 1,500+ minutes go 2.233 → 2.217 against real 2.172.
6. **Passing is worth the same to everyone.** Execution now acts only through the lineup creation average, so a low-usage center's +10 is worth the same +0.3 as Dončić's. That is a limit of the existing creation index (an equal-weight mean of five), not something this change added; the catch-shot gravity work is where it should be revisited.
7. **A skill the data supported was overruled** (execution's small positive link; see above) and attack recognition lost its turnover benefit. Both on basketball grounds and with the evidence shown.

## Preferred correction, and the alternatives I did not choose
**Shipped:** the rule `mix_signed` (signs limited, passing execution fixed at 0, shot and post shares added) with `to_shift` .17 → .21.
- *Execution forced to 0, same terms:* accuracy cost (.882 vs .929) and it creates the S20 reversal and doubles risk appetite. Rejected.
- *Free refit that keeps execution:* the fit improves bias but keeps the penalty (-1.1 to -2.4 points per 100 for elite passers), larger than before. Rejected.
- *Mix terms with every sign free:* .005 better correlation; leaves small positive S16 (+.0024) and S18 (+.0004) and keeps execution at +.013. Not chosen because it keeps the exposure artefact.
- *Execution × risk "weak passer attempting hard passes" term:* tried; the fit gave it zero. No support in the data.
- *Mechanistic alternative (not built):* attribute a turnover to the passer rather than to the possession's ender (bad-pass turnovers). That would carry the exposure the proxies stand for and would let execution lower the per-pass risk honestly. It changes the possession loop and the random stream, so it is a separate piece of work.

## Recommendation
**Adopt after your review.** The correction fixes the defect at its cause, passes both scorecards (real stats 21/21 in every seed; betting-odds log loss, spread and total error all better, Brier flat), improves every turnover accuracy measure including the held-out half and the high-usage creators, adds no speed cost, and moves no rating. Before it goes to `main`:
1. **Review** items 2-4 above; they are small but visible to a playtester who watches named players.
2. **Run the full suite** (`scripts/gh_suite.py run` on a pushed commit, or `run_tests_parallel.py --all`). I ran the focused set (below) only. Nothing is pushed.
3. Playtest note: the live Washington save is a Stage 2 career; after merge its turnovers, steals and scoring shift slightly (rates, not ratings). Old saves keep working; the card cache key includes the rule.

## Reproduce
From the branch worktree (or after merge), with `PYTHONPATH=src`:
```
.venv/bin/python scripts/research/s2_turnover_fit.py --cache output/turnover-1216/trace.pkl --candidates production,free,no_exec,signed,mix_free,mix_signed --apply mix_signed
.venv/bin/python scripts/research/turnover_1216/explore_terms.py output/turnover-1216/trace.pkl       # specifications tried
.venv/bin/python scripts/research/turnover_1216/bootstrap.py output/turnover-1216/trace.pkl           # sign stability, 200 resamples
.venv/bin/python scripts/research/turnover_1216/behaviour.py <production|no_exec|free|mix_signed|branch> [elite|dose|skills|all]
.venv/bin/python scripts/research/turnover_1216/scorecards.py league|odds|speed --label <base|cand> --seed N   # run once on unchanged src, once on the branch
.venv/bin/python scripts/research/turnover_1216/compare_league.py base final
.venv/bin/python scripts/research/turnover_1216/tables.py production no_exec mix_signed
```
The fit takes about 25 seconds with a cached trace (the first run replays 1,231 games). The behaviour experiments take about 17 minutes per rule on one core. Details in the file headers. Results are in the git-ignored `output/turnover-1216/`.

Tests: `tests/test_stage2_passing_turnover.py` (6 tests, 5 seconds): rule signs (abilities never raise turnovers, behaviours never lower them, execution zero, shot-first players lose it less); execution changes nothing in his turnover chance; +10 on any one skill never raises it; an elite passer is not worse than the same man with a poor passer's grades through the possession loop (before: -1.9 points and +2.2 turnovers per 100); the fit's sign limits hold even when the data push against them. All five rule and loop tests fail on the unchanged code.

## Generated players vs original players (Dec 17, bounded check, `scripts/research/turnover_1216/generated_check.py`)
The new rule leans harder on the shot and post shares, which are measured for original players and estimated for generated prospects. Check on the league dump of an isolated copy of the Washington save (Dec 2034, eighth season): 194 original players and 254 generated rookies. The live save was only copied, never opened for writing (checksum unchanged).

- **Action-mix distributions look alike.** Shot share (T01.shoot) median .198 original vs .195 generated, 5-95% range .140-.265 vs .141-.249, extremes .109-.332 vs .109-.293. Post share median .041 vs .042, max .214 vs .182. Pass share, drive share, risk appetite and handle security (S17) are likewise inside the original range; the generated range is a little narrower at the top (no extreme post bigs, fewer very high-involvement players). No generated player sits outside the originals' range on any of these, so the new terms cannot send a generated player somewhere an original never goes.
- **Projected turnover chance per possession he ends (neutral defence), old rule → new rule:** originals mean 0.134 → 0.134 (change -0.0005, spread .015); generated 0.132 → 0.135 (change +0.0026, spread .015). Extremes: originals .070-.251 → .077-.246; generated .061-.232 → .080-.232 (the new rule raises the lowest generated players, it does not create new highs). Highest new chances are mostly original bigs (Hartenstein .246, Ighodaro .232); lowest mix both.
- **Simulated turnovers**, each player in slot 0 of one fixed support five against three real fives, same random numbers (24,000 possessions each; per 100 team possessions, about 0.77 × the per-36 figure), old → new, original | generated:

| Position, usage | Original | Generated |
|---|---|---|
| guard, low | 2.82 → 2.67 (-5%) | 2.56 → 2.50 (-3%) |
| guard, mid | 3.56 → 3.59 (+1%) | 3.25 → 3.43 (+6%) |
| guard, high | 4.17 → 4.35 (+4%) | 3.62 → 3.98 (+10%) |
| wing, low | 2.97 → 2.86 (-4%) | 2.87 → 2.69 (-6%) |
| wing, mid | 3.29 → 3.16 (-4%) | 3.29 → 3.29 (0%) |
| wing, high | 4.05 → 4.10 (+1%) | 3.98 → 4.07 (+2%) |
| big, low | 3.00 → 2.92 (-3%) | 2.80 → 2.86 (+2%) |
| big, mid | 3.24 → 3.50 (+8%) | 3.51 → 3.68 (+5%) |
| big, high | 4.46 → 4.65 (+4%) | 3.31 → 3.45 (+4%) |
| all | 3.55 → 3.57 (+1.2% mean, sd 12%, -26% to +81%) | 3.24 → 3.32 (+2.8% mean, sd 11%, -22% to +39%) |

- **Reading.** Generated guards rise 3-6 points more than original guards at the same usage (the largest gap: high-usage guards +10% vs +4%, 3.62 → 3.98 against 4.17 → 4.35 per 100). That narrows an existing gap rather than opening one: generated guards were 13% below original guards at high usage and 9% below at mid usage before; they are 8% and 5% below now. Wings and bigs differ by 2 points or less on average, in both directions. The spread of changes is the same for both groups (sd 11-12%) and the generated range is tighter; the widest individual changes (simulated +81%; projected chance Rocco Zikarsky .070 → .128, Hunter Dickinson .088 → .141) are original bigs, not generated players. Shots per 100 are untouched by the rule (original 21.5, generated 19.9).
- **Verdict: no material effect on generated players or league integrity.** Cell sizes are 5-44 players and each player's rate has about ±3% sampling noise, so single cells (big, high usage: 5-6 players) are indicative only. Not a multi-season simulation: the 8-season replay in the validation section covers league totals.

## Follow-ups recorded (not part of this correction)
- **Wing assists (playmaking / creation investigation).** Codex's review found the wing assist regression in all eight seeds: pooled wing assist miss .362 → .393 per 36, with only 39 of 119 wings improving (all players .442 → .452; lowest-usage quarter .402 → .420). Assists are credit only and do not use the turnover rule, so the likely route is the shift in who keeps the ball and takes shots once turnovers move. To be explained and fixed in the playmaking / creation work, together with passing's flat lineup-average value (limit 6 above). Not attempted here.
- The roller correction and catch-shot gravity stay unstarted (addendum in `tasks/interactions-1216.md`); each needs the turnover rule refitted afterwards.

## Not done / limits
- The player-props scorecard (`s2_props.py`) was not run; the betting-odds test was.
- One engine (Stage 2), one season of real turnovers (2025-26); 377 rotation players (279 with ≥ 1,000 minutes in the replay checks). Names and per-game flows are one replay of real minutes, not coached seasons.
- The possession lab holds usage and minutes fixed: it cannot show second-order effects (a better passer getting more touches). It measures what the possession rules do.
- The bootstrap shows execution positive in every resample; the zero is a basketball decision, not a data result.
- The mechanistic fix (passer-attributed bad-pass turnovers) and the roller / gravity changes stay separate; see the addendum in `tasks/interactions-1216.md`. After any of them the turnover rule should be refitted with the same script, because the rule is fitted on the chances each player receives.

## Tests run
- Focused set: `scripts/run_tests_parallel.py --match "stage2|s2_|turnover|possession|ratings|player_model" --workers 2` on the branch, 141 modules, **1,662 tests, 26 minutes: 1 failure, 0 errors, 66 skipped.** The failure was `test_stage2_usage ... test_putbacks_go_to_long_rebounders_and_heaves_to_shooters`: it compares the share of heaves taken by non-shooters (1 or 2 events of about 50) between two runs. It passed on the unchanged code at its fixed seed but is a coin flip at the edge: over six seeds it fails on the unchanged code once (seed 15) and on the branch twice (11, 15); any change anywhere in the random stream moves it. Not a heave-rule regression. I changed the test (the one edit outside the turnover files) to pool three seeds (11, 12, 13); it passes on both the unchanged code and the branch.
- The new file `tests/test_stage2_passing_turnover.py` (6 tests) passes on the branch; five of the six fail on the unchanged code, as intended.
- **Full suite (Dec 17, GitHub Actions, free minutes, commit `094d2046`): PASSED.** 4,550 Python tests ran, 0 failures, 0 errors, 98 skipped (all for local-only files or earlier-documented reasons); 169 browser test files, 0 failed. 9.7 minutes, about 56 runner-minutes. The heave test (pooled seeds) passed in it. Details: `output/gh-suite/turnover-1216.md`.

## Resume state
Done. Branch `fix/passing-turnover-1216` (worktree `.claude/worktrees/turnover-1216`): commit 1 the interactions research, commit 2 its addendum, commit 3 this correction. Local only, not pushed, not merged. The files for commit 1 and 2 also exist as untracked copies in the main checkout (`scripts/research/interactions_1216/`, `docs/agents/tasks/interactions-1216.md`); delete those copies before merging the branch or Git will refuse to overwrite them. Board row added in the main checkout.
