# RATINGS-BASE-1202: the analysts' correction in the starting ratings; Porziņģis as a contract only

Progress: 7/7 - done, ready for the coordinator's review

Owner: Claude (side session, branch `claude/friendly-spence-59b4a8`, worktree `sleepy-feistel-a19319`). Coordinator reviews and
merges. From the user's answers of 2026-12-02 (items 6 and 7 in `overnight-questions-2026-12-02.md`).

## TL;DR

1. **The starting ratings are now fixed, not pulled.** The overnight "analysts' pull" (an extra amount added to 89
   players' value, fading by half each season) is gone. Instead each of those 89 players starts the save with his
   skills shifted, so the card, Stage 2's games and the computer teams all see the same, corrected player. From the
   second season on only the game's development moves him: nothing is added any more, in any season (tested).
2. **Same numbers on opening day.** Brunson 81.8 -> 84.5, Towns 82.3 -> 84.7, Anunoby 79.6 -> 82.7, Banchero 77.8 ->
   82.2, Suggs 83.0 -> 79.5: within 0.7 of the overnight pull for everyone. No other player moves.
3. **Porziņģis is a contract and a roster spot.** A data flag with his reason (out all of 2026-27 with an illness, no
   timeline) and your decision: he never plays, the computer teams give him no on-court value (last of 691 in trade
   value, out of Golden State's team strength: 8th -> 13th), the card says why, and he retires when no team holds his
   contract any more. He is the only player flagged.
4. **Scorecards (Stage 2, correction off -> on):** betting-odds test better on who wins (Brier .1943 -> .1913, log loss
   .5734 -> .5642; market .2077) and on spreads (miss 4.17 -> 3.86 points), **worse on game totals (miss 5.71 ->
   6.36)**: the corrected players are raised more than lowered on offense, so games score about 0.6 points more.
   Real-stat report 21 of 21 league numbers in band both ways. Not hidden: a follow-up could re-centre the league's
   scoring level (not done here; it would be an engine change, not a rating change).

## 1. The correction in the starting skills

### How it works
- **Evidence (unchanged from the overnight task):** the value formula aims at a target that is 60% the analysts' order
  (ESPN NBA Rank, The Ringer top 100, the Nerd Sesh redraft) and 40% Basketball Index multi-year LEBRON, but it can
  only reach it through a player's skills. For the 89 analyst-ranked players the miss at his 2025-26 skills is
  stored as offense and defense (`data/canonical/analyst_anchor.json`, `scripts/fit_analyst_anchor.py`).
- **Correction (new):** `scripts/fit_base_rating_corrections.py` finds, for each of them, one even shift of his
  offensive skills and one of his defensive skills (grade points, the same for every skill in the group) that makes
  the formula's value equal that target. Result: `data/canonical/base_rating_corrections.json`. An even shift says
  "his offensive skills as a whole are better (or worse) than the evidence for each one showed", without picking
  which skill carries it.
- **Which skills move.** Offense: midrange, release and range technique, floaters, dunks, catching, contact finishing,
  handling, separation, driving, attack reads, post play, cutting, relocation, screening and every passing read and
  delivery. Defense: all fourteen defensive skills. **Left as measured:** the directly measured shooting (catch-and-
  shoot, pull-up and movement threes, free throws, layups), foul drawing (free-throw rate is counted directly),
  rebounding, physical tools, body measures and every tendency (shot choices, involvement). Physical tools and
  tendencies are separate layers (rule 7).
- **Where it lives.** Applied to the starting inputs when they are read (`ratings_model.base_corrections`), in
  the opening-day league and in the 2025-26 replay the scorecards use. Each moved skill records the step as
  evidence. The league-wide tables (the trait adapter, Stage 2's league norms) keep using the evidence-built file,
  so no other player's ratings change at all (tested). The inputs file and the canonical universe file are
  untouched, so the four locked data checks are unaffected. `NBA_GM_BASE_CORRECTIONS=0` switches it off for research.
  The value-formula fit script now runs with it off (fitting on the corrected skills would be circular).
- **Limit.** A shift is at most 10 grade points (about 0.7 of a skill's league spread). Three players need more on
  defense and keep the limit, reaching most of their target:

| Player | Defensive target vs value | Reached | Why |
|---|---|---|---|
| Jarrett Allen | -1.08 | -0.86 | His defensive skills grade high (rim contests, help); his measured defensive impact is much lower. Lowering every defensive skill further would contradict the direct skill measures. |
| Zion Williamson | -0.86 | -0.66 | Same pattern: strong tools and contest grades, weak measured defensive impact. |
| Devin Vassell | -0.70 | -0.63 | Same. |

  Everyone else reaches the target (within 0.03 per 100 possessions).
- **A first version also shifted foul drawing.** Raising it for poor free-throw shooters (Antetokounmpo, Williamson,
  Duren, Allen) sent them to the line more and took the league's free-throw percentage out of its real band (.773 ->
  .770; 20 of 21). Foul drawing now stays as measured: 21 of 21. Leaving every shooting and finishing skill out was
  also tried; then eleven players hit the limit on offense (Suggs would reach two thirds of his drop), so only the
  directly measured ones stay out.

### Before and after (opening day 2026-27, card OVR and rank among 691)

**Knicks** (top eight by rating)

| Player | Without correction: OVR (rank) | Overnight fading pull | Now: corrected starting skills | OFF | DEF | Skill shift, offense / defense (grade points) |
|---|---|---|---|---|---|---|
| Karl-Anthony Towns | 82.3 (34) | 84.6 (16) | 84.7 (15) | 81.9 -> 84.0 | 79.9 -> 80.4 | +6.3 / +0.2 |
| Jalen Brunson | 81.8 (38) | 84.5 (18) | 84.5 (19) | 88.2 -> 90.7 | 66.1 -> 66.7 | +6.1 / +0.7 |
| OG Anunoby | 79.6 (70) | 82.7 (32) | 82.7 (32) | 77.1 -> 79.5 | 84.1 -> 85.4 | +9.2 / +1.2 |
| Mikal Bridges | 78.3 (105) | 79.1 (94) | 79.1 (93) | 78.4 -> 80.0 | 78.8 -> 77.2 | +6.4 / -3.1 |
| Josh Hart | 78.0 (110) | 78.6 (106) | 78.6 (106) | 77.4 -> 77.0 | 80.3 -> 82.2 | -1.4 / +5.0 |
| Miles McBride | 75.2 (212) | 75.2 (219) | 75.2 (219) | 77.4 -> 77.4 | 74.7 -> 74.7 | - |
| Andre Drummond | 75.1 (226) | 75.1 (232) | 75.1 (232) | 74.4 -> 74.4 | 80.3 -> 80.3 | - |
| Jose Alvarado | 75.0 (231) | 75.0 (237) | 75.0 (237) | 76.4 -> 76.4 | 76.2 -> 76.2 | - |

**Magic** (top eight by rating)

| Player | Without correction: OVR (rank) | Overnight fading pull | Now: corrected starting skills | OFF | DEF | Skill shift, offense / defense (grade points) |
|---|---|---|---|---|---|---|
| Paolo Banchero | 77.8 (119) | 82.1 (37) | 82.2 (36) | 81.3 -> 83.8 | 72.0 -> 75.9 | +6.4 / +5.3 |
| Franz Wagner | 81.1 (49) | 82.1 (38) | 82.1 (38) | 82.3 -> 83.4 | 76.8 -> 76.4 | +3.1 / -1.2 |
| Desmond Bane | 78.9 (93) | 80.3 (63) | 80.2 (64) | 81.3 -> 81.9 | 74.3 -> 75.7 | +1.9 / +3.0 |
| Jonathan Isaac | 79.7 (67) | 79.7 (74) | 79.7 (74) | 74.8 -> 74.8 | 88.9 -> 88.9 | - |
| Goga Bitadze | 79.6 (74) | 79.6 (79) | 79.6 (79) | 76.7 -> 76.7 | 84.8 -> 84.8 | - |
| Jalen Suggs | 83.0 (29) | 79.5 (81) | 79.5 (80) | 81.0 -> 77.6 | 83.0 -> 82.8 | -9.7 / +0.4 |
| Wendell Carter Jr. | 79.1 (87) | 79.1 (96) | 79.1 (96) | 77.0 -> 77.0 | 83.1 -> 83.1 | - |
| Nikola Vučević | 76.4 (158) | 76.4 (168) | 76.4 (167) | 77.5 -> 77.5 | 76.8 -> 76.8 | - |

**Biggest movers league-wide**

| Player | Without correction: OVR (rank) | Overnight fading pull | Now: corrected starting skills | OFF | DEF | Skill shift, offense / defense (grade points) |
|---|---|---|---|---|---|---|
| Paolo Banchero | 77.8 (119) | 82.1 (37) | 82.2 (36) | 81.3 -> 83.8 | 72.0 -> 75.9 | +6.4 / +5.3 |
| Deni Avdija | 79.1 (86) | 83.1 (26) | 83.0 (27) | 82.1 -> 84.2 | 73.0 -> 76.6 | +5.4 / +7.7 |
| Jalen Suggs | 83.0 (29) | 79.5 (81) | 79.5 (80) | 81.0 -> 77.6 | 83.0 -> 82.8 | -9.7 / +0.4 |
| Tobias Harris | 74.4 (272) | 77.6 (127) | 77.8 (122) | 75.7 -> 78.3 | 76.4 -> 78.1 | +9.1 / +1.8 |
| Bam Adebayo | 80.7 (55) | 83.9 (23) | 84.0 (23) | 78.4 -> 80.2 | 83.6 -> 86.6 | +5.5 / +3.4 |
| Matas Buzelis | 73.8 (333) | 76.9 (145) | 77.0 (145) | 76.9 -> 78.6 | 72.8 -> 75.9 | +5.4 / +5.8 |
| Alperen Sengun | 79.5 (75) | 82.5 (34) | 82.7 (33) | 80.8 -> 81.7 | 76.4 -> 81.0 | +2.0 / +7.5 |
| Trae Young | 76.8 (143) | 79.9 (70) | 79.9 (69) | 83.6 -> 86.0 | 65.3 -> 66.7 | +5.4 / +2.5 |
| OG Anunoby | 79.6 (70) | 82.7 (32) | 82.7 (32) | 77.1 -> 79.5 | 84.1 -> 85.4 | +9.2 / +1.2 |
| Donovan Mitchell | 87.9 (7) | 84.8 (13) | 84.8 (13) | 89.7 -> 88.2 | 75.4 -> 72.1 | -3.0 / -7.7 |
| Cason Wallace | 77.6 (124) | 80.6 (57) | 80.6 (57) | 75.2 -> 76.0 | 83.8 -> 88.3 | +3.1 / +8.1 |
| Paul George | 82.0 (35) | 79.2 (93) | 79.1 (94) | 80.4 -> 79.6 | 82.3 -> 78.0 | -1.6 / -7.2 |
| Jalen Brunson | 81.8 (38) | 84.5 (18) | 84.5 (19) | 88.2 -> 90.7 | 66.1 -> 66.7 | +6.1 / +0.7 |
| Jaren Jackson Jr. | 82.9 (30) | 80.3 (61) | 80.3 (62) | 80.2 -> 78.4 | 84.5 -> 82.7 | -5.0 / -2.9 |
| Andrew Nembhard | 75.1 (218) | 77.7 (124) | 77.8 (125) | 79.0 -> 81.5 | 71.2 -> 71.5 | +7.7 / -0.4 |
| Jalen Duren | 81.7 (40) | 84.2 (22) | 84.3 (21) | 80.2 -> 82.8 | 82.0 -> 81.9 | +9.5 / -1.5 |


Top 15 now: Wembanyama 95.4, Jokić 94.3, Gilgeous-Alexander 93.4, Dončić 90.7, Antetokounmpo 89.9, Leonard 89.0,
Cunningham 88.9, Haliburton 86.7, Tatum 86.4, Holmgren 86.4, Edwards 86.1, Porziņģis 85.7, Mitchell 84.8, Mobley 84.8,
Towns 84.7. (Porziņģis's card rating still shows his ability; the flag below handles his availability and value.)

### Second season onward
- `impact_value.anchor_for` and the season factor are deleted: the value has no season input. A test values the same
  players in a 2028-29 league and gets exactly the 2026-27 value; another checks development adds on top of the
  corrected skills.
- The shooting profile the engine plays from is re-anchored to the corrected starting ratings, so the correction never
  reads as development.

### What Stage 2 does with it
Betting-odds test (\`validate-season-probabilities --runs 40 --limit 300\`, 300 games, 89 with market odds):

| | Correction off | On (final) | Market |
|---|---|---|---|
| Win probability, Brier (lower is better) | .1943 | .1913 | .2077 |
| Log loss | .5734 | .5642 | .5977 |
| Spread miss vs market (points) | 4.17 | 3.86 | |
| Total miss vs market (points) | 5.71 | 6.36 | |

The first version (foul drawing moved too) gave .1935 / .5684 / 3.90 / 6.15.

Stage 2 plays the skills, so unlike the overnight pull this changes games: the corrected players now play to their
corrected skills. Real-stat report (1,230 games, Stage 2): 21 of 21 league numbers in band both ways; free throws
.772 (was .773), two-point percentage .564 (was .558, target .550, in band); players' average scoring miss per 36
minutes 2.12 -> 2.10.

## 2. Porziņģis

- **Flag:** `data/canonical/contract_only_players.json` (one entry: reason, evidence from the opening-night injury
  report and your note of 2026-11-23, your decision of 2026-12-02 quoted), read by `nba_gm_data/contract_only.py`.
  No general rule; nobody else can land there without a new entry.
- **He never plays:** skipped in every game's health pass (both engines, including the short-handed recall) and
  always out of the coach's rotation (`save.player_unavailable_for_rotation`).
- **AI value = a contract only:** on-court value 0, no upside, role or playoff value; his worth is his contract's cost
  (surplus -17.5, value 1.0: last of 691; was 76.1, 58th). Trade minutes 0, market trade value 0 (he can still move
  as salary in a trade). Team strength and planning leave him out of the forecast rotation: Golden State's AI team
  strength 70.4 (8th) -> 68.8 (13th). Golden State's window label is unchanged ("exiting" both ways). He still counts
  as one of the team's roster spots (roster limits and cut decisions include him; a first version dropped him from the
  roster count too, which the full suite caught).
- **Card:** "Out indefinitely with an illness (no timeline for a return). Not expected to play again; his team
  carries his contract." Health label "Out indefinitely (illness)", never "back in N games".
- **Retirement:** he retires at the first offseason in which no team holds his contract (his runs through 2027-28;
  released earlier, he retires that offseason).
- **For the team-strength chat:** anything that counts injuries through the rotation check or the health pass gets him
  as zero automatically. Code that reads injury return dates directly should also check `is_contract_only`: his
  opening-night injury ends June 30, 2027. Hand-over note in the shared notes folder (`ratings-base-1202.md`).

## Checks
- Focused tests: `tests/test_base_rating_corrections.py` (7), `tests/test_contract_only.py` (6); the old
  `tests/test_analyst_anchor.py` is removed with the pull.
- Two existing tests updated on purpose:
  - `test_ratings_model` "today's players map exactly as the step map" now reads the evidence-built inputs the league
    tables are built from.
  - `test_foundation` starting-five test for Oklahoma City: Gilgeous-Alexander must be in a guard slot (1 or 2), no
    longer exactly the 1. **Visible change, worth a look:** the even offensive shift lowers his passing grades along
    with his creation (his offense is above the analysts' target), so Jalen Williams's passing now edges his and the
    lineup picker starts Williams at point guard, Gilgeous-Alexander at shooting guard, and Ajay Mitchell (defense
    raised) instead of Cason Wallace. Both stars still start. If you want him listed at the 1, that is the lineup
    picker's call (a small weight on ball-handling volume), not a rating change.
- Quick suite on the laptop: 3,210 tests, the only failure that test (fixed). SUITE_LINE
- Scorecards on Azure (frozen copies of the commits; correction off vs on, same code): see the TL;DR. Outputs in the
  session scratchpad (`rb-odds-0/1/2`, `rb-cal-0/1/2`).

## Resume state (done)
- Commits on `claude/friendly-spence-59b4a8`: 8746ead9 (starting-skill correction, pull removed), 267258b7 (Porziņģis
  flag; foul drawing left as measured), then the report and board commit.
