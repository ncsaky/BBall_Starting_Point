# RATINGS-SPREAD-1203

Objective: (A) spread the head-coach ratings shown on the new-save team picker so the best real coaches reach the 90s, and make the picker show what the engine uses. (B) Check whether Yaxel Lendeborg is underrated.

Progress: 6/6 - done, ready for review

## Resume state
Done. Nothing pending.

## Report
TL;DR
- Coach ratings were squeezed twice: the picker showed the raw starting scaffold instead of the reputation-calibrated coach, and the calibration itself shrank the reputation grade by 1.75 (Kerr 93 became about 79).
- Fixed both. The best coaches now show 89-93, the weakest 53-57, in reputation order. Engine outcomes change slightly.
- Lendeborg: no change. He already rates 4th of 50 rookies (75.7), in line with the project's projection (5th).

Cause: (1) team_previews.py read the canonical starting head-coach slot, not the one a new save builds after apply_head_coach_reputation (Daigneault showed 49 where the engine uses higher). (2) apply_head_coach_reputation set the trait level to 60 + (grade-60)/1.75 and blended 25% of made-up scaffold values, so the top coach landed at 76-79.
Evidence used: the project's existing head-coach reputation grades (HEAD_COACH_REPUTATION_GRADES: Bleacher Report 2026 soft ranking; Fadeaway World 2026-27 ranking for the 2026 hires). No new evidence invented.
Fix: staff.py apply_head_coach_reputation: trait target = the grade itself (cap 99, was 92), scaffold blend 10% (was 25-45%), final cap 99 (was 96). team_previews.py: preview calibrates a copy of the slot the same way (_as_new_save_coach). The same function feeds new saves and replayed-season coach ratings, so display = engine.

Before (as shown) -> after, min/median/max:
- Rotation management 49/64/74 -> 53/68/89
- Player relations 48/63/81 -> 55/72/93
- Game management 48/62/78 -> 54/70/91
- Adaptability 46/60/79 -> 54/69/90
- Communication 47/61/81 -> 54/70/91
Top 5 player relations (after): Kerr 93, Spoelstra 92, Carlisle 88, Lue 87, Mazzulla 85. Bottom 5: May 55, Ott 56, Sweeney 56, Fernandez 59, Keefe 60.
Top 5 rotation management: Kerr 89, Spoelstra 88, Carlisle 84, Lue 83, Mazzulla 81. Bottom: May/Sweeney 53, Ott 54, Keefe/Fernandez 57.
Not changed: Hands-on with minutes, Rides his stars, Deep rotation (not from the reputation grade; the last two are measured from real minutes).
Game results change slightly: head-coach effects are 0.25 and 0.2 points per 100 possessions per star, so top coaches gain roughly +0.1 to +0.2 and bottom coaches lose a similar amount; game-plan minutes shift more; staff grades used for hiring and firing widen. Odds scorecard not rerun.

Lendeborg: Golden State, pick 11, 6'10 PF, age 24. Rating 75.7 overall: 4th of 50 rookies (Boozer 78.2, Graves 76.6, Ejiofor 75.9 above him), 200th of 691 rostered players. rookie_translation_2026.json projects him 5th of 50 rookies (college-based BPM -0.99), consensus board rank about 10.5; SI's preseason rookie list has him 5th and "most NBA-ready". His first 16 NBA games (BPM +0.6, 27% usage, .574 TS) are already blended in at weight 0.25. The game agrees with the evidence, so no change (rule 1). More NBA games would be the evidence to revisit.

Files: src/nba_gm_data/staff.py, src/nba_gm_data/team_previews.py, tests/test_team_previews.py (new spread test), this file.
Tests (all pass): test_team_previews (6), test_odds_coach, test_staff_lifecycle, test_staff_turnover, test_coaching_effects, test_coach_depth, test_stage2_coach, test_coaches_free_agents; node start_screen_preview.test.cjs. Full suite not run.
