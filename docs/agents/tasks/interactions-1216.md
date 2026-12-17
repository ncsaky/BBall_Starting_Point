# INTERACTIONS-1216 · How much do teammates really interact in the active engine?

Progress: 8/8 - report written; ready for review (research only; nothing in `src/`, no saves, no commits)

## Executive summary (plain basketball language)

**The engine that runs.** Every new career and the Washington playtest save (`output/saves-work/was_565705397.json`, its meta says `game_engine: stage2`) play the Stage 2 possession engine (`src/nba_gm_data/stage2/`). The experimental engine (track C) is off and was not used.

**Short answer: the limit is mostly the engine, with the ratings behind it, not the picture.** The fit map shows the five relationships the engine really has. It looks predictable because the game itself gives teammates few ways to matter to each other. Almost everything a teammate does reaches the court as one of three things:

1. **A flat bonus on every shot.** The five's average creation and average three-point threat are added to every shot the five takes, the same size on a corner three, a drive, a hook and a putback. Four shooters around Ja Morant lift his rim drives 2.9 points *and his putbacks 3.0 points*. Each shooter adds the same 0.7, no matter how many are already there. They never change how often he drives.
2. **A share of the touches.** Each player's chance to end a possession is fixed; a teammate just changes the denominator. Adding a high-usage creator takes touches from a roller and from a spot-up shooter in the same proportion.
3. **A few real two-player rules**, all on defense or in the glass and screen details: rim protectors overlap (a second one adds almost nothing), who guards whom, which coverage a screen draws, rebounding.

**What the tests found** (10 questions, real 2025-26 players, millions of possessions each; details below):

| Question | What the engine does |
|---|---|
| Does an elite passer help a roller more than a stretch big? | **No pair effect, and passing is charged as a cost.** Swapping an elite passer's passing ratings for a center's *improves* his team by 0.8 to 1.9 points per 100 for all six passers tested (Haliburton, Dončić, Cunningham, Harden, Young, Ball), because the turnover formula charges more giveaways for better passing. This is the biggest finding. |
| Do shooters gain more beside a creator who draws attention? | **No attention mechanism.** A spot-up shooter's catch three gains 2.0 points beside Dončić, his pull-up three 2.3, a center's putback 1.5. A shooter is worth more beside a star only because he takes fewer of the star's shots (arithmetic). |
| Does an elite driver gain from shooters, and how does it grow? | **A flat, straight-line bonus.** +0.7 points per shooter, same for the first and the fourth. |
| Does a third shooter change a pick and roll? | **Essentially no.** |
| Can two creators coexist if one is good off the ball? | **Barely.** Off-ball skill is worth *less* next to a ball-dominant star (+1.19 vs +1.46 points per 100), because the star leaves him fewer shots and his shot mix never shifts toward catch shots. |
| Does a rim protector matter more behind weak perimeter defenders? | **No, slightly the reverse.** The engine's own design note says the help only matters when the driver is beaten; the code does not do that. |
| Do versatile defenders make switching work? | **No.** Switching cost a five of mobile defenders as much as or more than a slow one. |
| Does the best lineup depend on the opponent? | **Real but small.** Washington's best five was the best against all 12 opponents tested. |
| Redundant beside one teammate, complementary beside another? | **Yes, strongly, for rim protectors only** (Mobley's rim protection is worth 5.8 points per 100 beside Şengün and 1.0 beside Brook Lopez). Possibly too strong. |
| Does a stretch five pull the other team's shot blocker out of the paint? | **No.** The blocker's value does not depend on whom he guards. |

**One more thing the study found:** only 18% of the "pick-and-roll roll finishes" in the 30 current fives are finished by a big man. 43% are guards, 39% wings, because every player's catch-and-finish at the rim is treated as a roll in the share his habits give it, guard or not.

**Preserve what works.** The league-level results are convincing and the possession loop is clean, fast (about 25 microseconds a possession, 9 ms a game) and easy to experiment on. Nothing found here needs a rewrite. Four of the opportunities are small and local.

**The demonstration** (isolated script, nothing merged): add one term so that *catch* shots get easier beside teammates who create, using two numbers every card already has. Result: a spot-up shooter's catch three gains 5.2 points beside Dončić instead of 2.0; his pull-ups, drives and a center's putbacks are unchanged to the decimal; the shooter-vs-scorer difference beside a star grows from 1.2 to 1.7 points per 100. Over eight replayed seasons points per game moved −0.12 ± 0.06 and three-point % −0.07 ± 0.04; the betting-odds test improved slightly in both seeds; game simulation got 2.5% slower in this rough patch. Its size (K = 0.30) is a placeholder that must be fitted to real data before anyone adopts it.

## Where the limit is: picture, calculation, engine, or ratings?

- **Picture:** not the main limit. Pass 6.1 deliberately drew only relationships the engine plays (`tasks/pass61-1215-fit.md`). Codex's input audit (`tasks/input-impact-1215.md`) found the prototype showed less than the engine uses (24 of 74 inputs changed a label), so some presentation gain is possible, but only for *five-wide* facts.
- **Fit calculation:** honest. It cannot find a pair effect that is not in the engine.
- **Possession engine:** yes. Details in Part 1.
- **Ratings:** also yes, for passing. The nine passing families are nearly one number: across 279 rotation players the spread within a player is 1.5 grade points, between players 7.5, and the lob/pocket leaning and the kick-out/skip leaning correlate 0.90. Dončić's lob grade is tagged "fixed position/role prior; no direct evidence for this technique". Today no one could be rated "lob passer, not kick-out passer" from evidence. The earlier passing-by-type idea is blocked by evidence, not by code.

## Part 1 · How teammates reach the court (code, `stage2/`, commit c657cf0c)

Order of a half-court possession (`game.py:1096-1106`): **(1)** the finisher is drawn by `usage^1.3` among five (a fixed number per player); **(2)** a ball screen is attached to self-created shots, with a screener drawn by `scr_w` (`_screen`, `game.py:770`); **(3)** the turnover roll; **(4)** the shot kind is drawn from the finisher's own fixed menu (`cards.py:312`); **(5)** make chance = his own table for that shot + team terms + defender terms; **(6)** after a make, an assist is credited (`game.py:1364`).

| Kind of effect | Where | Notes |
|---|---|---|
| Individual only | usage, shot menu, make table, free throws, foul drawing, block weight, own turnover odds | A teammate cannot change what a player chooses to do. Shot kind is drawn before the defense or teammates are consulted (no deterrence, no passer-driven shot). |
| Lineup average, applied to every shot | `create`, `space` → `off_shift` (`game.py:527`, `1230`); perimeter, ball pressure, passing lanes, rotation, steal/block levels, fouls, pace | Same log-odds for every shot kind, even putbacks and heaves. Linear: the fifth shooter counts like the first. Includes the shooter himself. |
| Winner-take-most | rim: `0.6 × best + 0.4 × mean` (`game.py:529`); applied to every rim and short shot whoever the best protector is guarding and whether or not the driver beat his man (`game.py:1246`) | The strongest pair effect in the engine and the only offense/defense rule where a teammate's presence cancels another's value. |
| Real pair rules | usage share (any two, proportional); screener draw (handler + screener); coverage from the two defenders and the handler's pull-up threat (`screens.py:83`); rebound kernel; height-and-star assignment | Pass 6.1 measured these. Shares and coverage choices are facts; points differences are tiny (screens ≤ 0.03 points per play). |
| Three or more players | assignment over all five (`matchups.py:45`); rim max; rebound kernel over ten | |
| Opponent-dependent | assignment, matchup terms, coverage, ball pressure, rebounding, rim | Always additive terms; shot selection never reacts to the opponent. |
| Coach | scheme tilt (drop/trap and switching, `schemes.py`), matchup scale, minutes, playoff style terms; flat offense/defense log-odds | The coach never changes who shoots or what shots are taken. |

**Lost, duplicated, or too late** (cross-checked with `input-impact-1215.md`)
- Averaged: nine passing grades → one mean (`box_rates.py:122`) feeding creation, assist weight and turnovers. Creation (S16, S18, S20, passing) → one index for the whole five.
- Lost: 17 inputs have no independent effect (S13, S14, S21, S22, S25, S26, S46, T10 and the nine passing reads); straight-line speed is computed but switched off (`k_trans_speed` 0).
- Duplicated or sign-conflicting: passing execution enters creation (helps teammates, about 0.0008 make log-odds per grade point once averaged over the five), assist weight (credit), and **turnover odds (`cards.py:133`, +0.0194 per grade point, harms)**. S16 appears in usage, creation, burst and turnovers.
- Too late: assists are credit after the make; the roll handler is drawn after the roller's shot is already chosen and only affects coverage through his pull-up threat; the defense is consulted after the shot is chosen.
- Documented but not coded: `matchups.py` says a driver who is past his man meets the help, one who is not finishes over his own man. The code adds help and getting past additively on every drive (`game.py:1246`).

## Part 2 · Experiments

**Method.** `scripts/research/interactions_1216/lab.py` plays single possessions of a fixed five against a fixed five through the engine's own `Game.possession` (finisher, screens, matchups, turnover, shot, fouls, rebounds, second chances). Possession k of every arm uses the same random seed, so arms that differ in one player play most possessions identically; points are recorded minus (made − make chance) × value (same mean, less noise). Contrasts are formed per batch of 40, so each ± is a paired standard error. Each arm is 1.2 million possessions: 400,000 against each of three real opposing fives (OKC, DEN, NYK 2025-26 starters). Players are real 2025-26 players with the opening inputs a new career starts from. "Same player, one ability changed" means whole input records transplanted from another real player (named in the output). No coach, fatigue, substitutions or score effects: this measures what the possession rules do, not what a coached game does. Numbers are points per 100 possessions (pts/100) or percentage points (pp). Output rows are in `output/interactions-1216/*.json`.

**Controls.** (a) Swapping the eight unread skills (S13, S14, S21, S22, S25, S26, S46, T10) for Jokić's: bit-identical possessions. (b) Swapping all nine passing *reads* for Cam Thomas's: bit-identical. (c) Same five, unrelated seeds, no paired seeds: −0.18 ± 0.22 pts/100, the honest null for an unpaired run. (d) Positive control: the known rim-protector overlap shows up at +4.9 (H9). (e) `demo.py lab` with the patch off reproduces the engine.

| # | Question | Design | Result | Reading |
|---|---|---|---|---|
| H1 | Elite passer × roller vs stretch big | Haliburton with his own passing vs with Gafford's passing, beside Gafford (roller) or Turner (stretch) | Team: −0.79 beside Gafford, −0.59 beside Turner; interaction −0.20 ± 0.01. Center's make chance +0.40 vs +0.45 pp (−0.05). Catch threes +0.38 vs +0.46. Roll finishes per 100: 0.00 either way | The passer lifts both centers' shots equally (creation term) and no roll-specific effect exists. |
| H1b | Does passing help his team at all? | six passers, own passing vs Gafford's | −0.78 (Haliburton), −1.92 (Dončić), −1.72 (Cunningham), −1.79 (Harden), −1.11 (Young), −1.21 (Ball) pts/100; team turnovers +1.3 to +2.2 per 100 (each ±0.03) | Better passing is a net cost. Turnover odds rise 0.0194 per grade point on his own possessions, roughly eight times what the creation term gives back to teammates. |
| H2 | Catch-and-shoot specialist beside an attention-drawing creator | Hauser vs DeRozan; beside Dončić vs Caruso | Interaction +1.18 ± 0.06. Hauser's catch three +2.04 pp, pull-up three +2.30, rim drive +1.62, Allen's putback +1.53 (control) | Real gain, but from shot-share arithmetic. Not specific to catch shots. |
| H3 | Driver + 0..4 shooters | Morant, teammates given Hauser's three-point records one at a time | Drive share 30.4, 30.4, 30.4, 30.4, 30.3 %. Rim-drive make chance +0.72, +0.74, +0.68, +0.74 pp per shooter. Four shooters: rim +2.88, pull-up three +1.62, putbacks +2.98 | Linear, uniform, no change in what he does. |
| H4 | Third shooter on a pick and roll | Haliburton + Gafford, third man shooter or not | Haliburton's screened vs unscreened shots +1.84 vs +1.65 per 100 tries (interaction +0.18); Gafford's finishes +0.71 per 100 tries (about 0.02 pts/100 of team offense) | No pick-and-roll specific effect of meaning. |
| H5 | Two creators, one off-ball | Bane vs Harden beside Dončić vs Caruso; Bane's catch skill with and without | Interaction +0.24 ± 0.03. Bane's catch-and-shoot skill: +1.19 beside Dončić, +1.46 beside Caruso (−0.27). Catch share of shots 32.2% vs 32.1% | Off-ball skill is worth less beside a star. |
| H6 | Rim protector behind weak perimeter | Gobert vs Gobert[Şengün's rim records]; perimeter four with Daniels's or Clarkson's containment | Opponents' offense −7.90 vs −7.83 (interaction −0.07 ± 0.02). Rim-drive make chance −10.5 vs −12.6 pp (+2.1) | No interaction; per-drive value is slightly less behind weak defenders. Opponents' rim share 23.77 vs 23.77: no deterrence. |
| H7 | Versatile defenders and switching | Same five with mobile or slow containment, switch-heavy vs switch-light scheme; and two real fives | Switching cost +0.26 (mobile) vs +0.21 (slow), interaction +0.05; real fives +0.61 vs +0.46, interaction +0.15 ± 0.02. Switch share 88.6% vs 66.1% | Mobile fives switch more, not better. |
| H8 | Opponent dependence | 12 Washington fives × 12 opposing fives (Washington save league), 2 independent random streams | SD of lineup quality 5.10, of opponents 8.45, interaction 0.64 pts/100 (0.42% of the variance); split-half r of the interaction 0.84 | Real but tiny. Best five overall was the best against every opponent in both halves (0 of 24). |
| H9 | Redundant vs complementary | Mobley vs Mobley[Şengün's rim records] beside Brook Lopez or Şengün | Worth −0.95 beside Lopez, −5.85 beside Şengün; interaction +4.90 ± 0.03 | The one strong pair effect. May be too strong (a second rim protector at 84% less); no external data was used to judge it. |
| H10 | Stretch five and the opposing shot blocker | Turner vs Turner[Gafford's shot diet]; their center Gobert or Şengün-rim | Team: −0.09 vs −1.85; Morant's rim-drive make chance +0.46 vs +0.40 pp | The stretch five only helps because his own shots leave the rim. Gobert is not pulled away. |
| H11 | Who is the roller | 30 current Washington-save fives, 40,000 possessions each | Roll finishes by a big 17.9%, wing 39.2%, guard 42.9% | The roll rule does not check that the finisher is a screener. |

## Part 3 · Opportunities (ranked)

Categories: 1 measure or show, 2 use inputs already there, 3 local change to possession choices, 4 architecture. Scores 1 low to 5 high for realism gain, roster-decision value, implementation risk, speed cost, calibration risk.

| Rank | Opportunity | Cat | Realism | Roster value | Risk | Speed | Calibration risk | Evidence |
|---|---|---|---|---|---|---|---|---|
| 1 | **Stop charging passing as a turnover cost.** Refit `TURNOVER` without `F.execution` (keep T07 risk appetite, T01 pass, ball handling), refit the league level. Let passing help teammates through the gravity term below, and re-check assists. | 2 | 5 | 5 | 2 | 1 | 3 (turnover per-36 fit .906) | H1b: 6 of 6 elite passers net negative |
| 2 | **Catch-shot gravity (demonstrated).** Catch shots gain from teammates' creation, weighted by who has the ball. Replaces part of the flat creation bonus. | 3 | 4 | 4 | 2 | 1 | 2 (K needs real fitting) | Part 4 |
| 3 | **Beaten-driver rim help.** Weight the rim term by the chance the driver beat his man (designed in `matchups.py`, not coded). Rim protectors then matter more behind weak perimeter defenders. | 3 | 4 | 4 | 3 | 1 | 3 (rim make by zone is fitted) | H6 |
| 4 | **Only screeners roll.** Gate the roll branch by his screening frequency (`scr_w`, already on every card). Guards' catch-and-finish stops being a fake pick-and-roll roll. | 2-3 | 4 | 3 | 2 | 1 | 2 (screen assists are fitted; the mix of coverages moves) | H11 |
| 5 | **Fit-map and card honesty about five-wide terms:** say "adds to every shot" for spacing and creation; show rim-protector overlap (the only large pair effect) first; show shot-share swaps as share facts. | 1 | 3 | 3 | 1 | 0 | 0 | Parts 1-2 |
| 6 | **Rim protection that depends on the matchup.** Pull the best rim protector out when his man is a shooter (`assign` already has the "hide" term); fixes the five-out blind spot. | 3-4 | 4 | 3 | 4 | 2 | 4 | H10 |
| 7 | **Role-aware touches.** When a creator joins, rollers and spot-up shooters lose touches in different proportions. | 4 | 4 | 4 | 5 | 2 | 5 (usage fits) | H2, H5 |
| 8 | **Pass-type ratings evidence** (lob vs kick-out) before any engine use. | data | - | - | - | - | - | within-player SD 1.5 vs 7.5; r .90 |
| 9 | Offense that adapts shot selection to defense, passing chains | 4 | 5 | 5 | 5 | 4 | 5 | Parts 1-2 (not recommended now) |

Not recommended: opponent tailoring (H8: interaction 0.4% of variance; best five never changed), switching-versatility payoffs (small, hard to fit), and any named "chemistry" pairs. Where the engine already has a strong pair rule (rim overlap) the fix is to check its size, not add others.

## Part 4 · Demonstration (isolated, default off, nothing merged)

`demo.py` patches `TeamState._refresh` and `Game._shot` in its own process. For half-court catch shots (`three_corner`, `three_catch`, `mid_catch`) it adds `K × (gravity − reference)` to the make log-odds, where gravity is the usage-weighted average `create` of the shooter's four teammates (the cards' existing numbers), and the reference is the league's catch-attempt-weighted average over 20,000 minutes-weighted fives. K = 0.30 (placeholder). No new random draw (the random stream is unchanged; games differ only where a make chance moved). Putbacks, heaves, pull-ups, drives and post shots are untouched. K = 0 is the engine.

| Test | OFF | ON |
|---|---|---|
| Hauser's catch three, Dončić instead of Caruso (pp) | +2.04 ± 0.01 | **+5.23** ± 0.01 |
| Hauser's pull-up three (pp) | +2.30 | +2.30 |
| Hauser's rim drive (pp) | +1.62 | +1.62 |
| Allen's putback (pp) | +1.53 | +1.53 |
| Hauser instead of DeRozan, interaction with the star (pts/100) | +1.18 ± 0.06 | **+1.71** ± 0.05 |
| Bane instead of Harden, interaction (pts/100) | +0.24 ± 0.03 | +0.36 ± 0.03 |

League (full coached games, replay of real minutes, 1,230 games, 8 seeds; `demo.py league`): points per team game 116.17 → 116.05 (−0.12 ± 0.06); three-point % 35.32 → 35.25 (−0.07 ± 0.04); field-goal % −0.04 ± 0.03; three attempts per game +0.05 ± 0.02; turnovers +0.01 ± 0.01; per-36 scoring miss on 150 players 1.523 → 1.537 (+0.014 ± 0.009). Real-stat report in band: 20.9 → 21.0 of 21.
Betting odds (`validate-season-probabilities`, stage2, 20 runs a game, 1,231 games): seed 1 Brier .1988 → .1975, log loss .5846 → .5804, spread error 4.05 → 3.99, total error 6.36 → 6.50; seed 2 Brier .1979 → .1969, log loss .5826 → .5793, spread error 4.06 → 3.99, total error 6.38 → 6.53. A slight win on winners and spreads, a slight loss on totals; two seeds only.
Speed: 200 real-minute games, processor seconds, median of five alternating runs: 1.780 → 1.824 (+2.5%). A native change inside `_refresh` and `_shot` would be cheaper than this wrapper.

What this shows and does not show. It shows the intended interaction can be isolated to the right shots at no visible cost to either scorecard. It does not show that 0.30 is right: in the lab a primary creator is worth a 3.2 point extra catch-three lift over a role player, likely at the top of what real data would support. Real evidence (catch-and-shoot percentage against teammates' creation, from the Basketball Index captures already on disk) must set K. Gravity counts creation, which today also carries the passing-turnover problem; do opportunity 1 first or together.

## Recommended sequence and boundaries

1. **Passing fix** (opportunity 1). Files: `stage2/cards.py` (TURNOVER, then its refit script), nothing else. Accept: all six lab passers net positive or neutral; league turnovers per 100 and per-36 turnover fit unchanged; both scorecards flat. Small.
2. **Roll gate** (4). Files: `stage2/game.py` `_screen`, one test. Accept: roll finishes by bigs near 60-70%; screen-assist rate stays at the fitted 7.29; both scorecards.
3. **Catch gravity** (2) with K fitted to real catch-and-shoot data, done after 1. Files: `stage2/game.py` `_refresh` and `_shot`, one cached list per five (the five cache already exists). Accept: the six numbers in the Part 4 table, the 8-seed league check and the odds test.
4. **Beaten-driver rim help** (3). Files: `stage2/game.py` `_shot` and the existing `m_beat`. Accept: H6 shows rim protection worth more behind weak defenders; the zone make rates (rim 67.4%, etc.) remain in band.
5. **Fit map follows the engine,** one new relationship at a time and only when the lab shows a size for it: catch gravity as a "gives catch shots" link and the beaten-driver link are the two obvious ones; keep rim overlap as the loud one.
6. **Evidence work, no code:** pass-type ratings and the role-aware touches question (7) need data before design.
Do not start 6-9 of the table until 1-4 have shown whether players now read as different in context.

## Reproduce

Base commit c657cf0c, `src/` untouched. Engine file fingerprints (first 12 of sha256) in `output/interactions-1216/fingerprints.txt`. From the repository root, one core, `nice -n 10`:
```
.venv/bin/python -B scripts/research/interactions_1216/experiments.py all   # about 45 minutes (opponents alone 31)
.venv/bin/python -B scripts/research/interactions_1216/demo.py lab          # about 16 minutes
.venv/bin/python -B scripts/research/interactions_1216/demo.py league --games 1230 --seed 1   # 30 seconds; seeds 1-8
.venv/bin/python -B scripts/research/interactions_1216/demo.py odds --runs 20 --seed 1        # 8 minutes
.venv/bin/python -B scripts/research/interactions_1216/demo.py speed
```
`experiments.py opponents` and `rollers` read a dump of a copy of the Dec 19 2034 Washington save (`output/interactions-1216/cast.json`, `flats.json`, copied from the Pass 6.1 worktree). Files: `lab.py` (lab and statistics), `experiments.py` (all questions, controls), `demo.py` (patch and three checks).
Checks for a reviewer: the lab uses the engine's own `Game.possession`; the control rows prove unread inputs change nothing; try changing `K` to 0 in `demo.py` and the OFF rows return.

## Limits (disclosed)
- Fixed-five half-court possessions only: no coach, fatigue, substitutions, score or clock effects; results describe the possession rules.
- Real players are 2025-26 opening inputs. Transplants (named in the output) are synthetic, not claims about real players.
- A different support cast would change the sizes; signs held in the cases tried. Each question was tested with one design and one support cast.
- Odds test used two seeds at 20 runs a game; a larger run before any adoption.
- The lab measures what the engine does, not what real basketball does. H9's size and the sign of H1b are engine facts; whether real passers actually cost their team turnovers is not what the fitted rule was asked, and no new real data was used.
- Not run: full test suite (nothing changed), the Washington career's own games, a browser.

## Resume state
Done. Live save checksum before and after identical; `git status` shows only this file, the board row and `scripts/research/interactions_1216/` as new. Nothing committed.

## Addendum, 2026-12-16 (after Codex's independent review): two cautions for later steps

Codex verified the passing coefficient and the player input substitutions and agrees the passing-turnover problem is real. Two further findings are recorded here so they are not lost. **Neither is implemented.** The passing-turnover correction has its own task file, `tasks/passing-turnover-1216.md`, and its own commit.

### The roller correction has been tried before (read `tasks/s2-usage.md`, "Built, measured, off by default")
Stage 2 already carries the switch `MENU["roll_screen"]` (`cards.py`), 0 = off. It scales a player's roll finishes by how often he screens (screening share, `SCREEN_ASSISTS_INPUTS`). The earlier work measured it:
- It helped the layer it targets: finishes off a pass (cuts + rolls) against NBA.com play-type data, correlation .66 → .77. The notes' diagnosis matches this study's "only 18% of rolls are by bigs": "the roll habit (T11) is a split of what a player does in a ball screen, not how often he screens. Guards got roll finishes they never get."
- It hurt the scorecard that judges players: per-player points miss 1.47 → 1.53 per 36 (season points miss 11.4% → 11.6%, threes 10.4% → 10.9%). The extra finishes go to bigs whose usage the inputs already put above real (Jaren Jackson Jr. 25.8 / 22.7 per 36, Anthony Davis 25.9 / 23.6, Myles Turner 17.6 / 15.2, Zion Williamson 24.6 / 22.2). Refitting usage alongside the three action switches (transition, putbacks, rolls) did not rescue it: held-out points 8.5% → 8.9%, threes 12.9% → 14.5%. The betting test was unchanged.
- The earlier notes' recommended order: ratings questions first (does involvement carry a scoring share separate from creation? With real usage the points miss falls 9.0% → 7.1%), then switch transition, putbacks and rolls on **together**, refit usage jointly, judge on both scorecards **and** player props.

What this means for the future roller correction:
1. It is not a stand-alone gate. Gating rolls by screening moves points from guards and wings to bigs, which is what makes per-player points worse today. It has to be paired with the bigs' usage question (a ratings question; no rating is to be changed to hide it).
2. Judge it on per-player points and threes per 36 and on props, not on roll shares alone. Roll shares already improve; the risk is elsewhere.
3. It changes how many chances the bigs get, so the turnover rule (which is fitted on the chances each player receives in replayed games) must be refitted after it, with the same fit script. Any usage-side change has the same dependency: do the turnover refit last.
4. Passing: roll finishes are assisted finishes. After the passing-turnover correction the only route by which better passing helps teammates is the lineup creation term, so a roller change should be rechecked with the six-passer experiment in `scripts/research/turnover_1216/behaviour.py`.

### Catch-shot gravity may double count the creation bonus
The demonstration (`demo.py`) **added** `K × (gravity − reference)` to catch shots on top of the flat `off_shift = k_create × create + k_space × space` that every shot already receives. The creation part of that flat bonus is therefore counted twice on catch shots: once as a five-wide average (which includes the shooter himself), once as the creators' weighted attention. The league and betting checks stayed flat because the reference is centred, so the average level did not move, but the size of the lift (a catch three +5.2 points beside Dončić against +2.0 without it) is overstated by the overlap. A real implementation should **redistribute** rather than add: take the creation share out of the flat term for catch kinds (keep it for the other kinds, or fit a smaller flat share) and put it back through the creator-weighted term, then fit K and the split together on real catch-and-shoot data. Spacing (`k_space`) is untouched by this question. The gravity experiment stays separate and un-merged; it also depends on `F.execution` through the creation index, so it should be rechecked after the passing-turnover correction.
