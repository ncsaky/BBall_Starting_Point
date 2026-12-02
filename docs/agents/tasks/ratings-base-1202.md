# RATINGS-BASE-1202: the analysts' correction in the starting ratings; Porziņģis as a contract only

Progress: 7/7 - done, ready for the coordinator's review

Owner: Claude (side session, branch `claude/friendly-spence-59b4a8`, worktree `sleepy-feistel-a19319`). Coordinator reviews and
merges. From the user's answers of 2026-12-02 (items 6 and 7 in `overnight-questions-2026-12-02.md`).

## TL;DR

1. **The starting ratings are now fixed, not pulled.** The overnight "analysts' pull" (an extra amount added to 89
   players' value, fading by half each season) is gone. Instead each of those 89 players starts the save with his
   skills shifted, so the card, Stage 2's games and the computer teams all see the same, corrected player. From the
   second season on only the game's development moves him: nothing is added any more, in any season (tested).
2. **Same numbers on opening day.** Brunson 81.8 -> 84.5, Towns 82.3 -> 84.6, Anunoby 79.6 -> 82.8, Banchero 77.8 ->
   82.3, Suggs 83.0 -> 79.5: within 0.7 of the overnight pull for everyone. No other player moves.
3. **Porziņģis is a contract and a roster spot.** A data flag with his reason (out all of 2026-27 with an illness, no
   timeline) and your decision: he never plays, the computer teams give him no on-court value (last of 691 in trade
   value, out of Golden State's team strength: 8th -> 13th), the card says why, and he retires when no team holds his
   contract any more. He is the only player flagged.
4. **Scorecards (Stage 2, correction off -> on):** betting-odds test better on who wins (Brier .1943 -> .1913, log loss
   .5734 -> .5642; market .2077) and on spreads (miss 4.17 -> 3.86 points), **worse on game totals (miss 5.71 ->
   6.36)** (version 2; the final version's run is queued, see section 1): the corrected players are raised more than lowered on offense, so games score about 0.6 points more.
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
  handling, separation, driving, attack reads, post play, cutting, relocation and screening. Defense: all fourteen
  defensive skills. **Left as measured:** the directly measured shooting (catch-and-shoot, pull-up and movement threes,
  free throws, layups), the skills whose outcome the box score counts (foul drawing: free-throw rate; passing reads and
  delivery: assists), rebounding, physical tools, body measures and every tendency (shot choices, involvement).
  Physical tools and tendencies are separate layers (rule 7).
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
| Jarrett Allen | -1.08 | -0.88 | His defensive skills grade high (rim contests, help); his measured defensive impact is much lower. Lowering every defensive skill further would contradict the direct skill measures. |
| Zion Williamson | -0.86 | -0.67 | Same pattern: strong tools and contest grades, weak measured defensive impact. |
| Devin Vassell | -0.70 | -0.65 | Same. |

  Suggs needs exactly the limit on offense (-10) and reaches -1.10 of -1.12. Everyone else reaches the target (within
  0.03 per 100 possessions).
- **How the skill list was settled (each version checked against the scorecards and the full suite):**
  - Version 1 also moved foul drawing and passing. Raising foul drawing for poor free-throw shooters (Antetokounmpo,
    Williamson, Duren, Allen) sent them to the line more and took the league's free-throw percentage out of its real
    band (.773 -> .770; 20 of 21). Lowering passing with the rest of an over-rated offense cut Jokić's assists below
    the test floor (9.4 per 36, real 11.1) and let Jalen Williams take point guard from Gilgeous-Alexander.
  - Leaving every shooting and finishing skill out too was tried: eleven players then needed more than the limit on
    offense (Suggs would have reached two thirds of his drop).
  - Final: only the directly measured or directly counted skills stay out. 21 of 21; Jokić and the Oklahoma City
    lineup back as before.

### Before and after (opening day 2026-27, card OVR and rank among 691)

**Knicks** (top eight by rating)

| Player | Without correction: OVR (rank) | Overnight fading pull | Now: corrected starting skills | OFF | DEF | Skill shift, offense / defense (grade points) |
|---|---|---|---|---|---|---|
| Karl-Anthony Towns | 82.3 (34) | 84.6 (16) | 84.6 (17) | 81.9 -> 83.9 | 79.9 -> 80.4 | +6.8 / +0.3 |
| Jalen Brunson | 81.8 (38) | 84.5 (18) | 84.5 (19) | 88.2 -> 90.7 | 66.1 -> 66.7 | +6.1 / +0.9 |
| OG Anunoby | 79.6 (70) | 82.7 (32) | 82.8 (31) | 77.1 -> 79.6 | 84.1 -> 85.4 | +10.0 / +1.4 |
| Mikal Bridges | 78.3 (105) | 79.1 (94) | 79.1 (93) | 78.4 -> 80.0 | 78.8 -> 77.2 | +6.4 / -3.0 |
| Josh Hart | 78.0 (110) | 78.6 (106) | 78.6 (106) | 77.4 -> 77.0 | 80.3 -> 82.2 | -1.4 / +5.0 |
| Miles McBride | 75.2 (212) | 75.2 (219) | 75.2 (219) | 77.4 -> 77.4 | 74.7 -> 74.7 | - |
| Andre Drummond | 75.1 (226) | 75.1 (232) | 75.1 (232) | 74.4 -> 74.4 | 80.3 -> 80.3 | - |
| Jose Alvarado | 75.0 (231) | 75.0 (237) | 75.0 (237) | 76.4 -> 76.4 | 76.2 -> 76.2 | - |

**Magic** (top eight by rating)

| Player | Without correction: OVR (rank) | Overnight fading pull | Now: corrected starting skills | OFF | DEF | Skill shift, offense / defense (grade points) |
|---|---|---|---|---|---|---|
| Paolo Banchero | 77.8 (119) | 82.1 (37) | 82.3 (36) | 81.3 -> 83.8 | 72.0 -> 76.0 | +6.6 / +5.4 |
| Franz Wagner | 81.1 (49) | 82.1 (38) | 82.1 (38) | 82.3 -> 83.4 | 76.8 -> 76.4 | +3.2 / -1.1 |
| Desmond Bane | 78.9 (93) | 80.3 (63) | 80.2 (63) | 81.3 -> 81.9 | 74.3 -> 75.7 | +1.9 / +3.1 |
| Jonathan Isaac | 79.7 (67) | 79.7 (74) | 79.7 (74) | 74.8 -> 74.8 | 88.9 -> 88.9 | - |
| Goga Bitadze | 79.6 (74) | 79.6 (79) | 79.6 (79) | 76.7 -> 76.7 | 84.8 -> 84.8 | - |
| Jalen Suggs | 83.0 (29) | 79.5 (81) | 79.5 (81) | 81.0 -> 77.6 | 83.0 -> 82.7 | -10.0 / +0.2 |
| Wendell Carter Jr. | 79.1 (87) | 79.1 (96) | 79.1 (96) | 77.0 -> 77.0 | 83.1 -> 83.1 | - |
| Nikola Vučević | 76.4 (158) | 76.4 (168) | 76.4 (167) | 77.5 -> 77.5 | 76.8 -> 76.8 | - |

**Biggest movers league-wide**

| Player | Without correction: OVR (rank) | Overnight fading pull | Now: corrected starting skills | OFF | DEF | Skill shift, offense / defense (grade points) |
|---|---|---|---|---|---|---|
| Paolo Banchero | 77.8 (119) | 82.1 (37) | 82.3 (36) | 81.3 -> 83.8 | 72.0 -> 76.0 | +6.6 / +5.4 |
| Deni Avdija | 79.1 (86) | 83.1 (26) | 83.0 (27) | 82.1 -> 84.2 | 73.0 -> 76.6 | +5.5 / +7.8 |
| Jalen Suggs | 83.0 (29) | 79.5 (81) | 79.5 (81) | 81.0 -> 77.6 | 83.0 -> 82.7 | -10.0 / +0.2 |
| Tobias Harris | 74.4 (272) | 77.6 (127) | 77.7 (124) | 75.7 -> 78.2 | 76.4 -> 78.0 | +9.4 / +2.0 |
| Bam Adebayo | 80.7 (55) | 83.9 (23) | 84.0 (23) | 78.4 -> 80.2 | 83.6 -> 86.6 | +5.8 / +3.5 |
| Alperen Sengun | 79.5 (75) | 82.5 (34) | 82.7 (33) | 80.8 -> 81.7 | 76.4 -> 81.1 | +2.1 / +7.6 |
| Matas Buzelis | 73.8 (333) | 76.9 (145) | 77.0 (145) | 76.9 -> 78.5 | 72.8 -> 75.9 | +5.9 / +5.9 |
| OG Anunoby | 79.6 (70) | 82.7 (32) | 82.8 (31) | 77.1 -> 79.6 | 84.1 -> 85.4 | +10.0 / +1.4 |
| Trae Young | 76.8 (143) | 79.9 (70) | 79.9 (70) | 83.6 -> 86.0 | 65.3 -> 66.7 | +5.5 / +2.6 |
| Donovan Mitchell | 87.9 (7) | 84.8 (13) | 84.8 (13) | 89.7 -> 88.3 | 75.4 -> 72.1 | -3.1 / -7.8 |
| Cason Wallace | 77.6 (124) | 80.6 (57) | 80.6 (57) | 75.2 -> 76.0 | 83.8 -> 88.3 | +3.2 / +8.1 |
| Paul George | 82.0 (35) | 79.2 (93) | 79.1 (95) | 80.4 -> 79.7 | 82.3 -> 77.9 | -1.7 / -7.3 |
| Jalen Brunson | 81.8 (38) | 84.5 (18) | 84.5 (19) | 88.2 -> 90.7 | 66.1 -> 66.7 | +6.1 / +0.9 |
| Jaren Jackson Jr. | 82.9 (30) | 80.3 (61) | 80.2 (62) | 80.2 -> 78.4 | 84.5 -> 82.7 | -5.2 / -3.0 |
| Andrew Nembhard | 75.1 (218) | 77.7 (124) | 77.7 (125) | 79.0 -> 81.5 | 71.2 -> 71.5 | +7.7 / -0.2 |
| Dillon Brooks | 74.0 (304) | 76.6 (158) | 76.6 (158) | 76.7 -> 77.6 | 73.6 -> 77.0 | +2.5 / +8.5 |


Top 15 now: Wembanyama 95.4, Jokić 94.3, Gilgeous-Alexander 93.4, Dončić 90.7, Antetokounmpo 89.9, Leonard 89.0,
Cunningham 88.9, Haliburton 86.7, Holmgren 86.4, Tatum 86.4, Edwards 86.1, Porziņģis 85.7, Mitchell 84.8, Mobley 84.8,
Maxey 84.6. (Porziņģis's card rating still shows his ability; the flag below handles his availability and value.)

### Second season onward
- `impact_value.anchor_for` and the season factor are deleted: the value has no season input. A test values the same
  players in a 2028-29 league and gets exactly the 2026-27 value; another checks development adds on top of the
  corrected skills.
- The shooting profile the engine plays from is re-anchored to the corrected starting ratings, so the correction never
  reads as development.

### What Stage 2 does with it
Betting-odds test (`validate-season-probabilities --runs 40 --limit 300`, 300 games, 89 with market odds):

| | Correction off | On (version 2) | Market |
|---|---|---|---|
| Win probability, Brier (lower is better) | .1943 | .1913 | .2077 |
| Log loss | .5734 | .5642 | .5977 |
| Spread miss vs market (points) | 4.17 | 3.86 | |
| Total miss vs market (points) | 5.71 | 6.36 | |

Version 1 (foul drawing and passing moved too) gave .1935 / .5684 / 3.90 / 6.15. Version 2 is the final skill list
except that passing still moved. **The final version's run (job `rb-odds-3`) was still queued behind other chats'
jobs when this report was written**; its numbers replace this column when it finishes. Version 2 and the final
version differ only in passing skills, and the real-stat report moved little between them (points a game 116.4 ->
116.2).

Stage 2 plays the skills, so unlike the overnight pull this changes games: the corrected players now play to their
corrected skills. Real-stat report (1,230 games, Stage 2): 21 of 21 league numbers in band both ways; free throws
.772 (was .773, target .783), two-point percentage .563 (was .558, target .550), points a game 116.2 (was 115.8, real
115.6). Per player, the average miss per 36 minutes: points 2.12 -> 2.15, assists 0.57 -> 0.55.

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
- Existing tests updated on purpose:
  - `test_ratings_model` "today's players map exactly as the step map" now reads the evidence-built inputs the league
    tables are built from (the corrected players sit between table points by design).
  - `test_foundation` free-agency test: only the comment's example changed (100 now shows as 99.2, truncated).
  - The Oklahoma City starting-five test was loosened in an intermediate commit and restored to its original form once
    passing stayed as measured (Gilgeous-Alexander is back at point guard).
- Quick suite on the laptop: 3,210 tests, the only failure that test (fixed).
- **Full suite on GitHub Actions on the final commit 68b3fb0b: 3,400 tests and 77 browser test files, 0 failures.**
  Two earlier runs on intermediate commits found the problems described above (roster count, Jokić's assists, the
  card's 100.0, the trade-forecast check), all fixed in the final commit.
- One display fix came out of it: the card squeezes ratings carried above 99 into 99-100; rounding showed 100.0 once
  Wembanyama's rim protection passed about 108 (it is 108.6 now). Shown values in that band are now truncated to one
  decimal (99.9), so they stay below 100 and nothing is clipped.
- Scorecards on Azure (frozen copies of the commits; correction off vs on, same code): see the TL;DR. Outputs in the
  session scratchpad (`rb-odds-0/1/2`, `rb-cal-0/1/2`).

## Resume state (done)
- Commits on `claude/friendly-spence-59b4a8`: 8746ead9 (starting-skill correction, pull removed), 267258b7 (Porziņģis
  flag; foul drawing left as measured), f9c0349a (report, board), a16ead4f (roster spot kept), 68b3fb0b (passing left
  as measured; card top band), then this report update.
- Pending: the final version's betting-odds run (`rb-odds-3`, Azure queue).
