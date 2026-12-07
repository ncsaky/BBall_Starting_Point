# LINEUP-ROLES-1202

Progress: 6/6 - report written, awaiting review

Objective: fix AI starting fives (best playmaker at PG; a tall centre must not take a clearly better forward's PF slot) and
the wrong "Rim Protector" labels (Haliburton). No rating changes.

Files: src/nba_gm_data/save.py (starting_slot_score, auto_starting_five, put_playmaker_at_point),
src/nba_gm_data/role_estimate.py (implausible_rim_protector, label correction), tests/test_lineup_roles.py (new),
tests/test_lineup_performance.py (reference mirrors the new playmaker step).

## Report

TL;DR: Haliburton went to shooting guard because the slot search adds per-slot scores and the 2 slot rewards shooting.
Fixed: the best ball-handling PG among the chosen five now takes the 1 slot. The tall-centre height bonus at PF is capped.
Haliburton's Rim Protector label was bad source data (his rim rating is 45); nine such labels are corrected.

Cause
- Pacers (user's playtest save, in-season): Nembhard at PG, Haliburton at SG reproduced. Haliburton scored 103 at the 1 and 97 at the 2,
  Nembhard 92 and 84; the sum is higher with Nembhard at 1 (189.4 vs 187.6) because the 2 slot rewards spacing.
- Siakam benched for Huff did NOT reproduce in this save snapshot (Zubac C, Siakam PF started, Huff bench ~12 min). Structural cause found:
  slot 4 gave an uncapped height bonus plus a flat +12 for anyone 7'0"+, so at equal minutes Huff beat Siakam by ~14 points
  (the game uses projected minutes, so it shows up when Siakam's projected minutes dip: injury return, rotation changes).
- Rim Protector: the label is imported data (not computed). 14 non-centres carry it; Haliburton's rim rating is 44.6 (centres 50 to 98).

Fix
- Playmaker swap, +12 at slot 4 removed (kept at 5), height bonus at 4 capped at 6'10", -3 for a pure C at 4.
- Rim Protector on a non-centre with rim rating < 60 is re-estimated from the nearest veterans (keeps offence role, skips "Hidden").
  Nine players: Haliburton, Seth Curry, McLaughlin, McDermott, Love, Mamukelashvili, Gill, Tonje, Leons.

League counts (30 teams, playtest save): best PG not at PG: 2 (IND, GSW) -> 0. Pure C at the 4 slot: 7 -> 5
(BOS, SAS now start a forward). Guards/wings labelled Rim Protector: 6 -> 0 (bigger forwards with ratings 60+ keep it).
Pacers after: Haliburton PG, Nembhard SG, Oubre SF, Siakam PF, Zubac C.

Simulated results change for the same seed: yes (different starters on several teams; roles feed absence fill).
Tests: tests.test_lineup_roles (6), test_lineup_performance (5), test_role_estimate (2), test_defensive_alignment (18),
test_sim_watch (10), test_game_context_margins (15), test_spatial (8), test_season_speed_floor (10),
test_defensive_input_reconstruction (17), test_retired_players_aside (5): all OK. test_contract_import_separation errors on an
import path issue unrelated to this change. Quick/full suite not run.
