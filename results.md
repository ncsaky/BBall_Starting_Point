# Suite result: PASSED

Commit 7e8682cc99153a0e3f54b05efca74d9ce3d1c8ae, branch ci/codex-immersive-franchise-journey, run 49350082386.
Python tests: ran 4276, failures 0, errors 0, skipped 97.
Browser test files: 140 run, 0 failed.
Wall-clock 10.3 min; about 66 billed runner-minutes.

Skipped tests, by reason:
- 24 x local-only file not in this checkout: output/action-choice-consistency-2026-11-14/reference/targeted-input-overlay.json
- 11 x PASS2-1213 fixture output/pass2-1213/base/feb05 not present
- 10 x local-only file not in this checkout: output/settlement-materialization-pass/inputs/canonical.json.gz, output/settlement-materialization-pass/inputs/settlement-0.json.gz, output/settlement-materialization-pass/inputs/settlement-1.json.gz, output/settlement-materialization-pass/inputs/settlement-2.json.gz, output/settlement-materialization-pass/inputs/settlement-3.json.gz, output/settlement-materialization-pass/inputs/settlement-4.json.gz
- 6 x needs review: contract/roster-dependent fixture no longer has the assumed eligible player (board Curry contract now through 2028-29); needs controlled contract fixture
- 5 x needs review: frozen reference predates d7880ec scoring-efficiency change; with assists/fouls/rebounds/steals neutralized it still differs in scores, possessions, fga/fgm/fta/ftm, blocks, plus-minus, team rebounds (box-column neutralization already applied in the test, ready for a reference refresh)
- 5 x the workbench Boston save is not here
- 4 x retired experimental engine: reference snapshot missing (deleted 2026-11-21, never in git): mixed-pop-validation-2026-11-16
- 4 x needs review: board T3: seeded trade slots and stale asset fixtures; needs forced valid trade slot/current assets
- 3 x local-only file not in this checkout: output/player-input-pilot-2026-11-14/verified/initial-readiness-completion-layer.json
- 2 x old ratings only: they undervalue Luka (on-court 72) and keep Giannis just under the superstar ramp (100.4 vs 105). The new-ratings version is tests/test_star_market_value.py (2026-11-17)
- 2 x local-only file not in this checkout: data/research/bbi/captures/fanspo_tools/lebron/lebron_separate-seasons_raw_all-2010-2026.csv
- 2 x retired experimental engine: reference snapshot missing (deleted 2026-11-21, never in git): mixed-pop-validation-2026-11-16, expanded-cohort-action-performance-2026-11-15
- 2 x needs review: board T3: SAC owns no second-round picks; needs explicit owned-pick fixture
- 2 x local-only file not in this checkout: output/pilot-response-calibration-2026-11-14/reference/hashes.json, output/pilot-response-calibration-2026-11-14/reference/creation_passing.py.reference, output/pilot-response-calibration-2026-11-14/reference/offense_response.py.reference, output/pilot-response-calibration-2026-11-14/reference/interior_defense.py.reference, output/pilot-response-calibration-2026-11-14/reference/screen_navigation.py.reference, output/pilot-response-calibration-2026-11-14/reference/shot_geometry.py.reference, output/pilot-response-calibration-2026-11-14/reference/interior_game.py.reference, output/pilot-response-calibration-2026-11-14/reference/sim.py.reference
- 2 x retired experimental engine: reference snapshot missing (deleted 2026-11-21, never in git): expanded-cohort-action-performance-2026-11-15
- 1 x needs review: board T3: selected expiring player was already cut; needs guaranteed rostered fixture
- 1 x needs review: data/canonical/universe_2026_27_offseason.json(+sqlite) is stale vs a fresh build_universe (BUG-B heights/source ids, 689933a prospect ranks, health tags, Lillard contract); regenerate after BUG-B, then unskip. Left skipped because regenerating shared canonical data while the output/t2b fixture builder runs is unsafe
- 1 x local-only file not in this checkout: output/defensive-scale-comparison-2026-11-10/canonical-before.json.gz
- 1 x local-only file not in this checkout: output/offense-interior-interaction-2026-11-13/interior_game.py.reference
- 1 x local Barttorvik tables not available
- 1 x shot chart or Basketball Index data not present
- 1 x local-only file not in this checkout (none of): data/canonical/injury_player_evidence_v4.json, data/canonical/injury_player_evidence_v3.json, data/canonical/injury_player_evidence_v2.json
- 1 x local-only file not in this checkout: output/player-input-pilot-2026-11-14/cost-audit/pre-optimization-source.json, output/player-input-pilot-2026-11-14/cost-audit/screen_navigation.pre-optimization.py
- 1 x needs review: builder subprocess exceeds 45 seconds under current evidence/load; preserve determinism assertion and timeout pending isolated fixture design
- 1 x needs review: checked-in artifact includes BBI overlay but fixture builds without it; align evidence snapshot before byte comparison
- 1 x /home/runner/work/BBall_Starting_Point/BBall_Starting_Point/output/transaction-realism-audit fixtures are missing; regenerate the transaction-realism audit
- 1 x needs review: mock removes upstream roster alignment required by five-player calibration; Cedric Coward baseline guard rejects fixture
- 1 x no player on this roster whose extension limit is far below his market value
