# S2-BIGS-MINUTES: made-up big men's profiles and later-season heavy minutes (Stage 2)

Progress: 7/7 - done; full suite passed; both seeds' before runs in

Owner: Claude (side session, branch `claude/wizardly-mclean-ebfb3d`). Do not merge; the coordinator reviews.

## TL;DR

- **Cause 1 found and fixed in the inputs:** made-up prospects' draft profiles had the wrong shape by position (bigs'
  offensive rebounding and rim protection far under real bigs', guards' rim protection 20 points under). Made-up bigs
  crashed the glass on .44 of chances against .58 for real bigs of the same ability. A per-position correction moves
  what made-up players are good at to real players' shape (overall level unchanged): crashing .44 -> .49, rim
  protection 56 -> 65 (real 71), guards' shooting and rim protection within a point or two of real.
- **But the league numbers do not move in seven seasons, on either seed:** offensive-rebound share 25.4% -> 25.3%
  (seed B) and 25.2% -> 25.3% (seed A), seasons 2-7 (real 26.0%); the slide from season one is the same before and
  after, so the made-up bigs' entry profile is not what drives it. Free throws per shot .272 -> .279 and .273 -> .275.
- **Cause 2 (fewer 34+ minute players) found, fix built but switched off:** it is not second options losing roles;
  made-up team leaders have about 2 points less conditioning than real leaders (real players' conditioning is
  estimated from their real minutes) and play a minute less. "Conditioning follows workload" (user-approved) is built
  and tested, but in the season check it did not help (34+ players 17.7 -> 14.3 and 14.7 -> 13.7 a season), so it ships off
  (`ratings_model.WORKLOAD_CONDITIONING = False`).
- Both scorecards byte-identical (they replay last season with real rosters). No real player's rating changed.

## 1. Made-up big men: what was wrong

A made-up player's 94 inputs come from the real players nearest him in ability, position and his converted draft
profile (fifteen legacy traits made by `draft.nba_trait_values_from_prospect`). Converted profile minus ability, by
position, real NBA players against made-up prospects (top 60 of generated classes):

| Trait | Real bigs | Made-up bigs | Real guards | Made-up guards |
|---|---:|---:|---:|---:|
| Offensive rebounding | +30 | +14 | +2 | +1 |
| Rim deterrence | +33 | +14 | +1 | -24 |
| Handle | 0 | -16 | +10 | +8 |
| Shooting range | -4 | -18 | +11 | -2 |
| Stamina | -3 | +9 | -1 | +9 |
| All fifteen (level) | +7 | 0 | +7 | +3 |

So made-up bigs were matched with real players who crash and protect the rim far less. At the same ability (44-64),
made-up bigs' crash habit was .44 (real .58), rim protection 56 (real 71), help defence 57 (real 66).

## 2. The fix (`draft.PROSPECT_POSITION_SHAPE`)

- Per position and trait: real players' offset from their own mean profile minus made-up prospects' (fit script
  `scripts/fit_generated_position_shape.py`, twenty generated classes 2030-34 x four seeds). Each row sums to zero, so
  a made-up player's overall level is unchanged. On held-out classes the average gap to real players' shape drops from
  4.2 points to 1.5.
- **Left out, each tested:** a level lift for bigs (matched their skill grades but pushed made-up picks 11-30 past the
  real draft-outcome bands); real college prospects of 2027-29 (their profiles come from college evidence: correcting
  them weakened every college-numbers check, three-point percentage against shooting grades .44 -> .30); stamina
  (it sets conditioning; lowering it to real shape cut made-up conditioning about 3 points, against item 2).
- Growth room (career capacity) keeps the uncorrected profile, so development is not changed by the correction.
- Effects at entry (same ability, made-up against real): bigs' crash habit .44 -> .49 (real .58), rim protection
  56 -> 65 (71), wings' offensive-rebound technique 53.5 -> 55.8 (57.4), guards' rim protection 37 -> 41 (42) and
  catch-and-shoot threes 48 -> 53 (54). Severe weaknesses now at the real rate (a trait under 25: 10% of made-up
  players, as for real players of the same ability; 36% before).
- Draft outcomes by year four (tests/test_prospect_realism quick sample): all bands hold; mid-first-round picks who
  wash out fall from 31% to 19% (real band 25-55%, test tolerance 8 points), top-10 picks who become starters 60% -> 68%
  (band 30-70%).

## 3. Minutes: what was wrong

- Each team's top-five minutes are flat across ten seasons (about 33.6 / 32.0 / 30.8 / 29.8 / 28.5; real 2025-26:
  33.8 / 31.7 / 30.1 / 28.6 / 27.2). Fewer players reach 34+ because team leaders' minutes get less spread out, and
  second options rarely reach 34 in any season (1-3 a season; real 4). Coaches' star-workload habits keep their real
  spread, so it is not the coaches.
- Made-up team leaders play 33.2 minutes against 34.2 for real team leaders and have conditioning 58.3 against 60.4
  (season-ten save of the old ten-season run). Real players' conditioning was estimated from their real minutes;
  among 138 real players, conditioning = 45.2 + .133 x ability + 8.36 x tanh((mpg - 24) / 14).
- Built (user-approved): after each season a drafted player's conditioning and recovery follow the minutes he played
  (`ratings_model.workload_shift`, `save.record_made_up_workload`, `save.apply_stage2_workload_conditioning`; Stage 2
  saves, players drafted 2027 on). Smoke test: 32+ minute players +3.3 conditioning, under 20 minutes -4.3.
- **Season check: it did not help**, so it is off by default (`WORKLOAD_CONDITIONING = False`; the season-end record is
  kept so it can be switched on without a new save). Made-up team leaders after: 32.7-33.5 minutes (before 33.0-34.1).
  A real cause I have not separated: in the game, a minute of conditioning may be swamped by blowout rest and foul
  trouble; a follow-up would need a per-player check of stint length against conditioning in saved games.

## 4. Before and after, by season (Stage 2, ten-season runs)

Seed B before (`s2bm-base-b`, main at 670cbc44 plus the injury evidence file), after (`s2bm-fix5-b`, both fixes on;
the conditioning change on in this run), and seed A after (`s2bm-fix5-a`); seed A before (`s2bm-base-a`) is in the
second table below. The after runs ran out of memory in season eight on 8 GB machines (the known memory growth: the before run
peaked at 9.1 GB in season ten on a 16 GB machine), so seasons one to seven. Star columns: players with 50+ games;
minutes columns: 20+ games. Data: `output/s2-bigs-minutes/`.

| Season | Run | 25+ pts | 20+ pts | Leader | 10+ reb | 34+ min | 36+ min | Team #1 / #2 / #3 min | Team #1 min: real / made-up (n) | FT per shot | Fouls /100 | Off. reb. share | Assists /100 | Pts |
|---|---|---:|---:|---:|---:|---:|---:|---|---|---:|---:|---:|---:|---:|
| 2025-26 | **Real** | 13 | 38 | 33.5 | 8 | 19 | 3 | 33.8 / 31.7 / 30.1 | - | 0.264 | 19.4 | 26.0% | 26.1 | 115.6 |
| 2026-27 | before-B | 8 | 33 | 34.0 | 6 | 18 | 0 | 33.7 / 31.8 / 30.4 | 33.7 / - (0) | 0.273 | 20.1 | 26.3% | 26.2 | 115.3 |
| 2026-27 | after-B | 8 | 33 | 34.3 | 6 | 18 | 1 | 33.7 / 31.8 / 30.5 | 33.7 / - (0) | 0.273 | 20.1 | 26.3% | 26.2 | 115.2 |
| 2026-27 | after-A | 10 | 33 | 32.8 | 9 | 16 | 3 | 34.0 / 32.1 / 30.6 | 34.0 / - (0) | 0.273 | 20.1 | 26.1% | 26.2 | 114.6 |
| 2027-28 | before-B | 10 | 34 | 31.9 | 7 | 22 | 3 | 34.0 / 32.4 / 30.9 | 34.0 / 33.7 (2) | 0.272 | 19.9 | 25.7% | 26.2 | 115.1 |
| 2027-28 | after-B | 6 | 33 | 34.6 | 6 | 18 | 3 | 34.0 / 32.2 / 30.8 | 34.0 / 36.0 (1) | 0.272 | 20.0 | 25.4% | 26.2 | 114.9 |
| 2027-28 | after-A | 7 | 33 | 30.4 | 7 | 14 | 0 | 33.7 / 31.9 / 30.8 | 33.7 / 34.8 (1) | 0.279 | 20.2 | 25.5% | 26.3 | 115.3 |
| 2028-29 | before-B | 5 | 30 | 32.4 | 6 | 19 | 4 | 34.1 / 32.4 / 31.3 | 34.4 / 33.0 (7) | 0.277 | 20.1 | 25.5% | 26.5 | 115.0 |
| 2028-29 | after-B | 8 | 35 | 33.2 | 5 | 22 | 3 | 34.2 / 32.3 / 30.8 | 34.5 / 33.1 (7) | 0.280 | 20.3 | 25.3% | 26.3 | 114.7 |
| 2028-29 | after-A | 8 | 25 | 35.0 | 6 | 17 | 2 | 33.8 / 31.6 / 30.5 | 33.9 / 33.5 (7) | 0.274 | 19.9 | 25.3% | 26.2 | 114.3 |
| 2029-30 | before-B | 5 | 20 | 34.0 | 5 | 15 | 0 | 33.6 / 32.1 / 30.8 | 33.8 / 33.3 (14) | 0.275 | 20.0 | 25.3% | 26.5 | 115.1 |
| 2029-30 | after-B | 5 | 26 | 31.8 | 3 | 13 | 1 | 33.7 / 32.1 / 31.1 | 34.3 / 32.9 (13) | 0.282 | 20.3 | 25.3% | 26.4 | 114.7 |
| 2029-30 | after-A | 7 | 27 | 29.1 | 3 | 15 | 4 | 33.8 / 31.8 / 30.8 | 33.9 / 33.3 (7) | 0.275 | 20.0 | 25.7% | 26.4 | 114.3 |
| 2030-31 | before-B | 4 | 22 | 26.4 | 3 | 11 | 1 | 33.6 / 31.8 / 30.8 | 33.8 / 33.4 (19) | 0.264 | 19.6 | 25.2% | 26.5 | 114.5 |
| 2030-31 | after-B | 3 | 21 | 27.7 | 3 | 5 | 1 | 33.3 / 32.0 / 30.9 | 33.6 / 32.7 (12) | 0.280 | 20.2 | 25.0% | 26.5 | 114.8 |
| 2030-31 | after-A | 4 | 26 | 27.3 | 3 | 15 | 1 | 33.8 / 32.2 / 30.9 | 34.0 / 33.5 (13) | 0.276 | 20.1 | 25.2% | 26.6 | 114.9 |
| 2031-32 | before-B | 5 | 27 | 30.4 | 2 | 20 | 3 | 34.1 / 32.4 / 31.1 | 34.2 / 34.1 (18) | 0.274 | 19.9 | 25.4% | 26.7 | 114.9 |
| 2031-32 | after-B | 3 | 17 | 30.1 | 3 | 12 | 1 | 33.6 / 32.1 / 31.0 | 33.9 / 33.5 (21) | 0.283 | 20.3 | 25.6% | 26.5 | 115.4 |
| 2031-32 | after-A | 3 | 17 | 28.1 | 1 | 11 | 0 | 33.4 / 32.0 / 30.9 | 33.7 / 33.1 (17) | 0.276 | 20.0 | 25.5% | 26.4 | 114.4 |
| 2032-33 | before-B | 5 | 23 | 32.9 | 2 | 19 | 4 | 34.1 / 32.1 / 31.1 | 34.6 / 33.6 (15) | 0.267 | 19.6 | 25.2% | 26.8 | 114.4 |
| 2032-33 | after-B | 6 | 24 | 26.5 | 1 | 16 | 0 | 33.6 / 32.3 / 31.2 | 34.6 / 33.2 (21) | 0.277 | 19.9 | 25.2% | 26.5 | 115.0 |
| 2032-33 | after-A | 4 | 20 | 33.2 | 2 | 10 | 0 | 33.4 / 32.0 / 30.9 | 33.6 / 33.3 (21) | 0.270 | 19.7 | 24.8% | 26.6 | 114.0 |

Seed A, before and after (seasons one and two are identical: the 2027 class is mostly real college prospects, which
the correction leaves alone, and the conditioning change needs a finished season):

| Season | Run | 25+ pts | 20+ pts | Leader | 10+ reb | 34+ min | 36+ min | Team #1 / #2 / #3 min | Team #1 min: real / made-up (n) | FT per shot | Fouls /100 | Off. reb. share | Assists /100 | Pts |
|---|---|---:|---:|---:|---:|---:|---:|---|---|---:|---:|---:|---:|---:|
| 2026-27 | before-A | 10 | 33 | 32.8 | 9 | 16 | 3 | 34.0 / 32.1 / 30.6 | 34.0 / - (0) | 0.273 | 20.1 | 26.1% | 26.2 | 114.6 |
| 2026-27 | after-A | 10 | 33 | 32.8 | 9 | 16 | 3 | 34.0 / 32.1 / 30.6 | 34.0 / - (0) | 0.273 | 20.1 | 26.1% | 26.2 | 114.6 |
| 2027-28 | before-A | 7 | 33 | 30.4 | 7 | 14 | 0 | 33.7 / 31.9 / 30.8 | 33.7 / 34.8 (1) | 0.279 | 20.2 | 25.5% | 26.3 | 115.3 |
| 2027-28 | after-A | 7 | 33 | 30.4 | 7 | 14 | 0 | 33.7 / 31.9 / 30.8 | 33.7 / 34.8 (1) | 0.279 | 20.2 | 25.5% | 26.3 | 115.3 |
| 2028-29 | before-A | 7 | 26 | 34.2 | 5 | 18 | 1 | 34.1 / 32.0 / 30.7 | 34.1 / 34.0 (6) | 0.272 | 19.8 | 25.5% | 26.2 | 114.1 |
| 2028-29 | after-A | 8 | 25 | 35.0 | 6 | 17 | 2 | 33.8 / 31.6 / 30.5 | 33.9 / 33.5 (7) | 0.274 | 19.9 | 25.3% | 26.2 | 114.3 |
| 2029-30 | before-A | 4 | 26 | 27.9 | 2 | 15 | 1 | 33.6 / 31.7 / 30.9 | 33.7 / 33.4 (9) | 0.279 | 20.1 | 25.6% | 26.2 | 113.8 |
| 2029-30 | after-A | 7 | 27 | 29.1 | 3 | 15 | 4 | 33.8 / 31.8 / 30.8 | 33.9 / 33.3 (7) | 0.275 | 20.0 | 25.7% | 26.4 | 114.3 |
| 2030-31 | before-A | 7 | 30 | 27.3 | 2 | 12 | 1 | 33.4 / 32.0 / 30.8 | 33.9 / 32.8 (13) | 0.277 | 20.0 | 25.2% | 26.5 | 114.5 |
| 2030-31 | after-A | 4 | 26 | 27.3 | 3 | 15 | 1 | 33.8 / 32.2 / 30.9 | 34.0 / 33.5 (13) | 0.276 | 20.1 | 25.2% | 26.6 | 114.9 |
| 2031-32 | before-A | 2 | 21 | 29.2 | 2 | 17 | 0 | 33.7 / 32.0 / 30.6 | 34.0 / 33.4 (15) | 0.265 | 19.4 | 24.8% | 26.6 | 113.9 |
| 2031-32 | after-A | 3 | 17 | 28.1 | 1 | 11 | 0 | 33.4 / 32.0 / 30.9 | 33.7 / 33.1 (17) | 0.276 | 20.0 | 25.5% | 26.4 | 114.4 |
| 2032-33 | before-A | 3 | 23 | 32.0 | 3 | 12 | 2 | 33.6 / 32.0 / 30.9 | 33.9 / 33.4 (16) | 0.265 | 19.5 | 24.8% | 26.7 | 114.1 |
| 2032-33 | after-A | 4 | 20 | 33.2 | 2 | 10 | 0 | 33.4 / 32.0 / 30.9 | 33.6 / 33.3 (21) | 0.270 | 19.7 | 24.8% | 26.6 | 114.0 |

Seasons two to seven, seed A before -> after: offensive-rebound share 25.2% -> 25.3%; free throws per shot .273 ->
.275; assists per 100 26.4 -> 26.4; players at 34+ minutes 14.7 -> 13.7 a season; 25+ scorers 30 -> 33, 20+ scorers
159 -> 148, 10-rebound seasons 21 -> 22 over the six seasons. Season seven: offensive-rebound share 24.8% in both.

Seasons two to seven, seed B before -> after: offensive-rebound share 25.4% -> 25.3%; free throws per shot .272 ->
.279; assists per 100 26.5 -> 26.4; fouls per 100 19.9 -> 20.2; players at 34+ minutes 17.7 -> 14.3 a season; 25+
scorers 34 -> 31 and 20+ scorers 156 -> 156 over the six seasons; 10-rebound seasons 25 -> 21. Season one is the same
league in both (no made-up players yet; small differences come from the extra draft-class work changing random
streams). One seed pair: differences of this size are inside the season-to-season noise (34+ players swing 11-22 within
a single run).

## 5. Both scorecards (before and after, Azure)

Byte-identical (`output/s2-bigs-minutes/s2bm-sc-base`, `s2bm-sc-fix4`): real-stat report (Stage 2, 1,230 games)
21/21 league metrics in band; betting-odds test (Stage 2, 40 runs x 300 games, 89 with market odds) Brier .1943, log
loss .5734 (market .2077 / .5977). Both replay 2025-26 with real rosters, which neither change touches.

## 6. Tests

New: `tests/test_prospect_position_shape.py` (shape against real on held-out classes, level unchanged, bigs crash
more, real prospects untouched, growth room uncorrected, stamina untouched), `tests/test_workload_conditioning.py`.
Changed: `tests/test_talent_balance.py` (hole count now judged against real players of the same ability). Focused
modules (13, 399 tests): one local failure, the Curry trade-finder test in `test_foundation`, which fails the same way
on the starting commit without these changes and passes on GitHub Actions (local environment, likely the git-ignored
injury evidence file). **Full suite on GitHub Actions (commit eb02045c): 3,217 tests, 0 failures, 0 errors, 86 skipped;
75 browser test files, 0 failed.**

## Left for the coordinator

- Both seeds agree: the league's offensive-rebound slide (26.1-26.3% in season one to about 24.8-25.2% by season seven)
  is the same before and after, so the made-up bigs' profile is not what drives it. Next suspects: drafted players'
  development (made-up bigs' crash habit and technique after a few seasons, not at entry) and who gets the minutes at
  centre. Not traced here.
- Decide whether to keep the profile correction (inputs now match real players by position; league numbers move
  little in seven seasons) and whether to try the conditioning change again with a longer check.

## Resume state

- 2026-12-01: before runs queued on Azure from a frozen copy (`scratchpad/base`): `s2bm-base-a` (seed 20261126) and
  `s2bm-base-b` (seed 20261201), ten seasons, Stage 2, `--no-snapshots`; logs `output/azure-s2bm-base-*.log` in the
  main checkout; results land in the frozen copy's `output/`.
- 2026-12-01 ~23:30: cause traced (made-up prospects' converted profiles have the wrong shape by position: bigs'
  offensive rebounding +14 over ability vs real +30, rim deterrence +14 vs +33; crash habit .44 vs real bigs' .58 at
  the same ability). Fix: `draft.PROSPECT_POSITION_SHAPE` (zero-sum per position, made-up prospects only; real
  2027-29 prospects excluded) applied in `nba_trait_values_from_prospect`; growth room from the uncorrected profile.
  Fit script `scripts/fit_generated_position_shape.py`. Rejected: a level lift for bigs (breaks draft-outcome bands),
  correcting real prospects (weakens college-evidence checks). Runs aborted on in-between code: `s2bm-fix-a/b`, `s2bm-fix2-*`
  (ignore). Stamina was then left as generated (see below). Aborted: `s2bm-fix3-*`. Current after runs: `s2bm-fix4-a/b`
  and scorecards `s2bm-sc-fix4` from frozen copy `scratchpad/fix2`;
  before: `s2bm-base-a/b`, scorecards `s2bm-sc-base` from `scratchpad/base`. New test file
  `tests/test_prospect_position_shape.py`; `tests/test_talent_balance.py` hole count now judged against real players.
  Injury evidence file copied into both frozen copies (git-ignored; see s2-mvp-injuries note).
- Minutes (item 2) traced on the old ten-season runs: per-team top-five minutes are flat across seasons (#1 ~33.6,
  #2 ~32.0, #3 ~30.8); real 2025-26: 33.8 / 31.7 / 30.1 / 28.6 / 27.2. The 34+ count falls because top players'
  minutes get less spread out (team #1 spread 1.7-1.9 in seasons 1-2, 1.2-1.5 later; real 1.8) and second options
  rarely reach 34 in any season (1-3 a season; real 4). Coaches' star workload keeps its real spread (not the cause).
- Minutes cause (season-ten save of the old seed-A run): made-up team leaders have conditioning 58.3 against 60.4 for
  real team leaders and play 33.2 against 34.2 minutes. Real players' conditioning (P11) and recovery (P12) priors are
  built from their real minutes (estimator 'workload' signal); among 138 real players, P11 = 45.2 + .133 x ability +
  8.36 x tanh((mpg - 24) / 14), P12 = 47.7 + .079 x ability + 4.59 x tanh(...). Made-up players get the conditioning of
  real players at their entry ability (typical 24-28 mpg) and keep it when they become team leaders. Stamina is left
  out of the shape correction (lowering it would cut made-up conditioning about 3 points).
- 2026-12-01 ~23:10: user approved "conditioning follows workload". Built: `ratings_model.workload_shift` /
  `apply_workload_conditioning` (input_deltas key `P11.workload`, moves P11 by 8.36 and P12 by 4.59 per unit of the
  workload signal), `save.record_made_up_workload` (season end, new save field `made_up_workload`) and
  `save.apply_stage2_workload_conditioning` (league rebuild, Stage 2 saves, players drafted 2027 on). Smoke test on the
  old season-ten save: 32+ minute drafted players +3.3 conditioning, under 20 minutes -4.3, no real player changed.
  Tests `tests/test_workload_conditioning.py`. After runs now `s2bm-fix5-a/b` (both fixes); `s2bm-fix4-*` pulled.
- Focused tests (13 modules, 399 tests): one failure, `test_foundation ... test_trade_finder_preserves_untouchables...`
  (Curry trade finder finds 2 packages, expects 0). Pre-existing: fails the same on the frozen copy of the starting
  commit 670cbc44 without my changes.
- 2026-12-02 00:30: both scorecards identical before and after (Azure `s2bm-sc-base`, `s2bm-sc-fix4`; outputs copied to
  `output/s2-bigs-minutes/`): calibration report Stage 2 1,230 games, 21/21 league metrics in band, JSON byte-identical
  (text differs only in the run time); betting-odds test Stage 2 40 runs x 300 games byte-identical: Brier .1943, log
  loss .5734, market .2077 / .5977. (`s2bm-sc-fix4` ran from the frozen copy after the workload change was synced.)
