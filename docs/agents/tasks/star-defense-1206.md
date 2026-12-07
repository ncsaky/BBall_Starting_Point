# STAR-DEFENSE-1206: Giannis, Tatum and Jokić on defense

Progress: 6/6 - round 2 built and checked; waiting for the user's review

Owner: Claude Code (UI playtest worktree). Started 2026-12-06 from the user: "Giannis and Tatum seem underrated on defense
while Jokic seems overrated. Investigate this and propose changes. Overall ratings need to be adjusted by adjusting the
inputs that make them up, not by adjusting them directly."

## Resume state

Round 2 built (user, 2026-12-06, after round 1: "There's no way in hell I will hear you out that Jokic is a better
defender than Giannis ... rely on analyst and reputable source opinions, not just data"). Uncommitted; commit only this
task's files (listed under "Round 2"). Note: another session's commit 1eb9ee1f ("Screen work of Dec 4-6", on
ci/consolidate-1206 only) swept in an early state of scripts/fit_analyst_anchor.py; this task's commit completes it.
Checks done (below). Next: user review, commit, full suite on GitHub, merge.

## Round 2: defense follows an analyst defender ranking (2026-12-06)

**Sources read** (paraphrased; full attributions in the files):
- The Sporting News top 100 defenders (Stephen Noh): 2026-27 edition (2026-10-20) has Antetokounmpo 19th, Tatum 46th,
  Jokic not listed; 2025-26 edition (2025-10-14) had Antetokounmpo 11th ("talented help defender, elite weak-side rim
  protection, below his Defensive Player of the Year level") and Jokic 93rd ("never looked like an elite defender;
  slow feet and limited vertical"; a deflections leader).
- Basketball Network (Bruno Feliks, 2026-11-27): Jokic never a standout rim protector; early 2026-27 opponents finish
  about 70% at the rim against him, worst among the 50 most frequent rim defenders.
- ESPN (Herring and MacMahon, 2025-04-04): Jokic an impact-metrics favourite despite being among the slowest players
  and a 17-inch standing vertical; praise for deflections, pocket-pass breakups and calling opponents' plays.
- The Ringer (Zach Kram, 2021-05-11): defensive metrics disagree on him (8th to 80th percentile); probably near
  average; Jokic himself said he is in the middle.
- All-Defensive teams: Jokic never; Antetokounmpo DPOY 2020 and first team 2019-2022.

**What changed**
1. `data/research/analyst_defense_rankings_2026.json`: the 2026-27 Sporting News list (100 names, source, method,
   the two article tables' differences at 48, 79-97 and 100).
2. `scripts/fit_analyst_anchor.py` (v4): the offense/defense split of each analyst-ranked player's opening-day target
   takes the defense side from the list (the list's Nth player in the fit sample gets the Nth best multi-year D-LEBRON,
   blended 60/40 with his own, the overall rule's weight); a player left off the list counts as just outside it and
   is only ever lowered. Offense takes the rest, so overall targets are unchanged. In that split a 2025-26 season under
   2,000 minutes counts by its minutes, with 2024-25 filling the rest (Antetokounmpo's 1,039-minute injury year).
   Applying that season rule to the overall targets too was tried and dropped: it moved overall ratings (Luka +1.4,
   Antetokounmpo +1.1, Barnes +0.9, Jokic -0.7) and changed who gets a correction (5 players).
3. `scripts/fit_base_rating_corrections.py`: a side held at its limit (10 grade points, or the claims) now leaves the
   overall target to the other side (`carried_by`); before, Holiday, Brooks, Nembhard and Siakam lost 0.4-1.5 overall
   because the defender list wanted more than 10 points of defense.
4. `data/research/analyst_claims_2026.json`: seven attributed claims. Jokic: below-average containment and contests
   with poor lateral mobility (Noh), below-average rim protection (Feliks; plus the 16-game rim figure as a
   small-sample claim), strong deflections, anticipation and communication (ESPN), weak speed (ESPN). Antetokounmpo:
   strong help defense and elite weak-side rim protection (Noh). Only the rim-protection claims change an input
   (Jokic's interior positioning 98th -> lower percentile); the rest agree with the inputs and act as limits.

**Result (opening day)**: Antetokounmpo DEF 83.4 (86th percentile of rotation players; 9th of 84 forwards), OFF 87.7,
OVR 89.9. Jokic DEF 78.9 (69th; 25th of 32 starting centers, was the median center), OFF 94.0, OVR 93.9 (94.3 today).
Tatum DEF 80.7 (list 46th). List-driven: Barnes 90.9, Ausar Thompson 89.9, Adebayo 89.3, Caruso 87.6, Mobley 88.0,
Aaron Gordon 78.8, Siakam 78.0; lowered: Okongwu 81.9, Jalen Johnson 79.9, Hartenstein 86.4, Holmgren 91.9. Claims
still hold where they and the list pull apart: Castle (list 21st) keeps his defense, because Nerd Sesh calls his
on-ball defense elite but his fouling, off-ball defense and rim help weak, and the correction moves all fourteen
defensive skills together (a follow-up could let it move only the skills no claim pins).

**Round 2 files:** round 1's files plus `scripts/fit_analyst_anchor.py`, `data/research/analyst_claims_2026.json`,
`data/research/analyst_defense_rankings_2026.json`, this file, the board row.

**Round 2 checks** (last commit 1eb9ee1f vs this change, both on the Azure pool).
- Quick suite: 3,396 tests, all pass. The full suite has not been run.
- New tests: every listed defender is a real player; the split follows the list and keeps each overall target;
  Jokic defends below Antetokounmpo on opening day; a side held at its limit leaves the overall to the other side.
- Betting-odds test (`--runs 40 --limit 300 --engine stage2`): Brier .1954 -> .1930, log loss .5728 -> .5673 (market
  .2077 / .5977), spread miss 4.41 -> 4.17, total miss 6.59 -> 6.32. Better on every line.
- Real-stat report (`--games 1230 --engine stage2`): 21/21 -> 20/21. Free-throw percentage .7717 -> .7704 against a
  range of .7708-.7948 (real .783): it was already at the range's edge and dropped 0.0012, less than one sampling
  error (about 59,000 free throws a run, so about +/-0.0017). No free-throw input changed (free-throw shooting and foul
  drawing are measured inputs the correction never moves); the move is the reshuffled games. Fouls 19.88 -> 20.02 and
  free-throw attempts 23.6 -> 23.9 per 100 possessions (real 19.4 and 22.9, both in range), two-point percentage .562
  -> .556, points 116.1 -> 115.7. Per-player miss per 36 minutes: points 2.11 -> 2.16, threes attempted .71 -> .67,
  free throws attempted .74 -> .78, rebounds .69 -> .66, assists .55 -> .57.

## Round 1 built (2026-12-06)

**What changed for the game.** Giannis's defense goes from 76.1 to 81.3 on opening day (80th percentile among rotation
players instead of 52nd); his offense from 91.4 to 88.8, his overall stays 89.9. Tatum (DEF 78.4 -> 78.3) and Jokić
(82.6 -> 82.5) are unchanged, as the investigation recommended. 35 players move by 1+ DEF or half a point of overall,
almost all toward what the analysts said about their defense: Mobley 85.4 -> 87.7, Aaron Gordon 73.2 -> 75.5, Trey
Murphy 72.0 -> 74.5, Jaren Jackson Jr. 82.7 -> 83.9; Şengün 81.1 -> 76.4, Banchero 76.0 -> 72.2, Trae Young 66.7 ->
64.8, Herro 71.3 -> 69.4, Dončić 74.0 -> 72.3. Players the analysts rank keep their overall (within 0.5), except
Banchero (82.3 -> 81.5: his offense would need more than the 10-point limit to carry the whole target).

**A. Analyst claims bound the opening-day correction** (`scripts/fit_base_rating_corrections.py`, version
`base_rating_corrections_v4_claims_2026_12_06`). For the 104 corrected players, the even defensive shift may not take a
skill an analyst praised below that praise's league band, or a criticised skill above the criticism's band. Only firm
claims count (strength 0.5 or more: both hosts, or one host on the regular season). When the limit binds, offense
carries the rest of the overall target. 16 players are bounded; each bounded row in
`data/canonical/base_rating_corrections.json` records the allowed range, the shifts it would have had and the claim ids.
`analyst_evidence.claim_strength` is split out of `claim_weight` (same numbers) so the script can read a claim's
strength before it is divided among its skills.

**B. Offensive IQ out of the defensive skills' estimates** (`src/nba_gm_data/input_estimator.py`). The defensive
skills' starting guesses no longer read the old scheme-IQ trait (passing and offensive reads), and Basketball IQ no
longer loads on the interior-defense and defensive-recognition families. Inputs rebuilt; identical to the experiment's
build. Made-up draft classes use the same links to find look-alike veterans, so generated prospects shift slightly.

**Files:** `src/nba_gm_data/input_estimator.py`, `src/nba_gm_data/analyst_evidence.py`,
`scripts/fit_base_rating_corrections.py`, `data/canonical/player_inputs_2026_27.json.gz`,
`data/canonical/analyst_anchor.json` (gaps move by at most 0.26, from B), `data/canonical/base_rating_corrections.json`,
`tests/test_input_estimator.py`, `tests/test_base_rating_corrections.py`, `tests/test_contract_import_separation.py`,
this file, the board row.

**Checks.**
- Focused tests (corrections, input estimator, analyst evidence): 86 OK. New tests: defensive skills never read scheme
  IQ; no firm claim's skill pushed past its band; the overall target still reached where the limit binds.
- Quick suite: 3,392 tests, 1 failure, now fixed: `test_contract_import_separation` compares two universes' player
  records and already set aside roles estimated from ratings for draftees; John Tonje's defensive role is estimated the
  same way (his imported label was implausible) and the new skills tipped a close vote (On-Ball Guard -> Mobile
  Forward). The test now sets that estimate aside too. The full suite has not been run.
- Real-stat report (`calibration_report.py --games 1230 --engine stage2`, last commit vs this change): 21 of 21 league
  numbers in range both ways. Fouls 19.9 -> 20.1 per 100 possessions (real 19.4), free-throw attempts 23.6 -> 24.1
  (real 22.9), both inside the range. Per-player average miss per 36 minutes: points 2.11 -> 2.09, threes attempted
  .71 -> .67, free throws attempted .74 -> .72, rebounds .69 -> .68.
- Betting-odds test (`validate-season-probabilities --runs 40 --limit 300 --engine stage2`): win-probability Brier
  .1954 -> .1957, log loss .5728 -> .5756 (market .2077 / .5977); spread miss 4.41 -> 4.44, total miss 6.59 -> 6.42.
  With 40 runs a game each game's probability wobbles about +/-0.08 from the random stream alone, so these moves are
  within run-to-run noise.

## TL;DR

1. **Giannis is underrated, and the cause is one step.** The opening-day correction toward the analysts also re-splits
   every listed player's value between offense and defense by one Basketball Index number (2025-26 multi-year D-LEBRON).
   Giannis's number was dragged down by an injury-shortened 1,039-minute season, so all 14 of his defensive skills are
   lowered 8.8 grade points (DEF 81.8 from his skills, 76.1 on the card). That also breaks the Nerd Sesh "high-end
   physical defense" claim on his containment. The same step overrides Nerd Sesh defensive claims for 18 other players.
2. **Tatum is about right.** Every measured defensive impact number puts him around the 60th-84th percentile; the card
   has him 69th-70th. What makes his number look low is the high-usage term every star pays (about -3 DEF).
3. **Jokić: the evidence doesn't support lowering him.** Every impact measure has his defense 85th-97th, and recent
   writing credits his positioning and hands. A real defect does inflate his defensive-awareness skills (offensive IQ
   leaks into them), but fixing it barely moves his card because the correction pins him to his D-LEBRON.

## What sets DEF for these three

DEF = 72 + 6 x defensive impact, from the fitted value formula (`impact_value.py`). Its biggest defensive weights: the
seven help/awareness skills (2.2 DEF per league spread), rim deterrence (0.8 plus a convex elite term), rebounding (0.8),
then perimeter skills (0.5) and interior skills (0.3). High offensive involvement costs about 1.3 DEF per spread.

Opening-day card (2026-27):

| | Giannis | Tatum | Jokić |
|---|---|---|---|
| DEF on the card (rotation percentile) | 76.1 (52nd) | 78.4 (70th) | 82.6 (85th) |
| DEF from his skills alone (correction off) | 81.8 (83rd) | 74.9 (45th) | 82.2 (84th) |
| Correction's defensive shift (grade points, all 14 skills) | -8.8 | +5.6 | +0.4 |
| High-usage term | -3.4 | -3.1 | -3.1 |
| Help/awareness group | 47.7 (23rd) | 63.5 (83rd) | 71.5 (96th) |
| Offensive skill groups counted toward defense (post, off-ball, passing reads) | +1.3 | +0.2 | +1.1 |

Measured evidence (Basketball Index captures, percentile among 600+ minute players; 2023-24 / 2024-25 / 2025-26):

| Measure | Giannis | Tatum | Jokić |
|---|---|---|---|
| Multi-year D-LEBRON (the correction's target) | 88 / 92 / 59 | 67 / 76 / 71 | 96 / 92 / 85 |
| Single-season D-LEBRON | 84 / 91 / 40 (1,039 min) | 66 / 84 / 79 (522 min) | 94 / 85 / 85 |
| Predictive D-LEBRON | 93 / 93 / 89 | 72 / 64 / 73 | 95 / 97 / 91 |
| D-DPM | 95 / 97 / 89 | 62 / 60 / 69 | 96 / 90 / 97 |
| Rim protection | 91 / 89 / 83 | 64 / 57 / 66 | 88 / 76 / 70 |
| Rim points saved | 90 / 80 / 92 | 46 / 41 / 57 | 35 / 27 / 48 |
| Perimeter isolation | 16 / 55 / 65 | 47 / 38 / 60 | 19 / 24 / 8 |
| Help effectiveness | 10 / 96 / 58 | 13 / 13 / 19 | 84 / 53 / 93 |
| Positional versatility | 43 / 52 / 53 | 90 / 97 / 56 | 3 / 3 / 15 |

Awards: Giannis DPOY 2019-20, All-Defense first team 2018-19 to 2021-22, none since; Tatum and Jokić never.
Analyst claims on file: Giannis "high-end physical defense though below 2020-21 peak" (Nerd Sesh, both hosts, strong);
Tatum "star-wing defense, switching onto centers, help rim protection" (Nerd Sesh, both hosts, strong); Jokić none on
defense. Outside writing on Jokić leans positive: ESPN (2025) calls him quietly the league's analytics defender; The
Ringer's 2023 Finals film notes he is almost never out of place; an older Ringer piece found one RAPM measure below average.

## The two defects found

1. **The correction overrides analyst defensive claims.** `fit_analyst_anchor.py` sets each side's target from that
   side's D-LEBRON plus a 30% share of the analysts' overall gap, and `fit_base_rating_corrections.py` shifts all 14
   defensive skills to hit it. The analysts only rank players overall, so the split is pure impact metric, and it beats
   attributed claims, against the project's rule that analysts lead when they disagree with data. Contradicted claims
   (opening-day inputs): Giannis, Mobley ("elite"), Aaron Gordon, Edwards, Trey Murphy, Vassell, Markkanen, Jaren
   Jackson Jr., Scottie Barnes, LeBron and Durant pushed down despite praise; Şengün ("defense is a major issue", +8.4),
   Dončić ("defensive liability"), Trae Young ("very poor defender"), Herro, Banchero, Castle, Garland pushed up despite
   criticism.
2. **Offensive IQ feeds the defensive-awareness skills.** Rotation reads, off-ball position, anticipation,
   interceptions, attention, communication, foul control and interior positioning take their starting estimate from (a)
   the old "scheme IQ" trait, built from Crafted NBA's Basketball IQ, passer rating, defensive DPM and an offense-or-defense
   role label, and (b) a family estimate that loads Basketball IQ at full weight. Basketball IQ tracks offense (0.44 with
   offensive impact, 0.39 with passer rating) and age (0.40) more than defense (0.21 with D-LEBRON). Four of the seven
   awareness skills have no direct measurement, so this is most of their value: Jokić's attention and communication sit
   at the 97th percentile on that alone. `PLAYER_RATINGS_BLUEPRINT_2026_11_11.md` already flags it.

## Options measured (whole league, opening day)

Each row re-solves the correction and recomputes every card. Cells: DEF (rotation percentile).

| Option | Giannis | Tatum | Jokić | Players whose DEF moves 1+ |
|---|---|---|---|---|
| Today (rebuilt baseline) | 76.2 (53) | 78.4 (69) | 82.6 (85) | - |
| A. Analyst claims limit the correction | 81.8 (82) | 78.4 (69) | 82.6 (85) | 11 |
| B. Offensive IQ out of defensive estimates | 76.3 (54) | 78.3 (69) | 82.5 (85) | 14 |
| **A + B (recommended)** | **81.3 (80)** | **78.3 (69)** | **82.5 (85)** | **29** |
| C. Short 2025-26 season blends in 2024-25, + B | 78.8 (70) | 79.0 (71) | 82.5 (85) | 20 |
| D. Skills decide the offense/defense split, + B | 81.6 (83) | 75.2 (46) | 80.9 (79) | 69 |

- **A:** the defensive shift may not push a claimed skill past the claim's band (the same one-sided bands
  `analyst_evidence.py` uses); the player's overall still reaches the analysts' target, so offense takes the rest
  (within the usual 10-point limit). Overall ratings unchanged except Banchero 82.3 -> 81.5 (offense limit).
- **A + B movers:** Giannis OFF 91.3 -> 88.8, DEF 76.2 -> 81.3; Şengün DEF 81.0 -> 76.4; Banchero 76.1 -> 72.2;
  Vassell +2.9; Edwards +2.9; Trey Murphy +2.5; Mobley +2.3; Gordon +2.3; Trae Young -1.9; Herro -1.8; Dončić -1.7;
  non-listed players: Javonte Green, Ronald Holland, Isaiah Jackson, Ryan Dunn, Zach Edey up 1-1.5; Lowry, Kevin Love,
  Tre Jones, Mason Plumlee down 1-1.5. Awareness skills fall 3-4.5 points for Kevin Love, Trae Young, Lowry, Giddey,
  Curry, Dončić, LeBron, Kyrie, Garland, Brunson (B), which the games read even where the card is held.
- **C** is a partial Giannis fix and also raises his OVR by 1. **D** drops Tatum to the 46th percentile against every
  measured number and reshuffles 69 players; not recommended.
- **Not proposed (value formula, not inputs):** the high-usage term (about -3 DEF for every star; it is in the
  defensive impact data) and offensive skill groups carrying small defensive weight (post play, off-ball movement,
  passing reads: Giannis +1.3, Jokić +1.1). Changing either is a refit, not an input change.

## Build steps (as proposed)

1. `src/nba_gm_data/input_estimator.py`: Basketball IQ loading 0 for the defensive-recognition and interior-defense
   families; defensive skills' old-trait links drop scheme IQ (S36 rim deterrence only; S38, S39, S41, S43, S44, S46
   defensive effort only; S45 none). Rebuild `data/canonical/player_inputs_2026_27.json.gz` (about 2.5 minutes).
2. `scripts/fit_base_rating_corrections.py`: claim limits on the defensive shift, offense re-solved to keep the
   overall target. Re-run `fit_analyst_anchor.py --write` then `fit_base_rating_corrections.py --write` (need the
   Basketball Index store and `output/ratings-consensus/raw`, main checkout only).
3. Tests for both rules; both scorecards (betting-odds test and real-stat report), since Stage 2 games read the skills;
   full suite on GitHub before merging.

## How it was measured

Scratch root: links to this worktree's code and data, the main checkout's `data/research/bbi`, and its own
`data/canonical` copy. The inputs build ran with a patched copy of the package (`--root <scratch> --output <file>`).
The correction was re-solved by importing `fit_analyst_anchor` and `fit_base_rating_corrections` with their `ROOT`
pointed at the scratch root (and `ratings_consensus.RAW` at the main checkout's rankings). Cards came from
`impact_value.predict` on the opening-day league with corrections on. A baseline build matched the committed inputs
to a median 0.01 grade points; the three players' defensive skills to 0.02.
