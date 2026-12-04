# Suite result: FAILED

Commit 9ff4477ea6d903d034ca219db64b121b650551d7, branch ci/round5, run 47276119991.
Python tests: ran 3519, failures 0, errors 0, skipped 86.
Browser test files: 86 run, 1 failed.
Wall-clock 13.0 min; about 70 billed runner-minutes.

Skipped tests, by reason:
- 24 x local-only file not in this checkout: output/action-choice-consistency-2026-11-14/reference/targeted-input-overlay.json
- 10 x local-only file not in this checkout: output/settlement-materialization-pass/inputs/canonical.json.gz, output/settlement-materialization-pass/inputs/settlement-0.json.gz, output/settlement-materialization-pass/inputs/settlement-1.json.gz, output/settlement-materialization-pass/inputs/settlement-2.json.gz, output/settlement-materialization-pass/inputs/settlement-3.json.gz, output/settlement-materialization-pass/inputs/settlement-4.json.gz
- 6 x needs review: contract/roster-dependent fixture no longer has the assumed eligible player (board Curry contract now through 2028-29); needs controlled contract fixture
- 5 x needs review: frozen reference predates d7880ec scoring-efficiency change; with assists/fouls/rebounds/steals neutralized it still differs in scores, possessions, fga/fgm/fta/ftm, blocks, plus-minus, team rebounds (box-column neutralization already applied in the test, ready for a reference refresh)
- 5 x the workbench Boston save is not here
- 4 x needs review: board T3: seeded trade slots and stale asset fixtures; needs forced valid trade slot/current assets
- 4 x retired experimental engine: reference snapshot missing (deleted 2026-11-21, never in git): mixed-pop-validation-2026-11-16
- 3 x local-only file not in this checkout: output/player-input-pilot-2026-11-14/verified/initial-readiness-completion-layer.json
- 2 x local-only file not in this checkout: output/pilot-response-calibration-2026-11-14/reference/hashes.json, output/pilot-response-calibration-2026-11-14/reference/creation_passing.py.reference, output/pilot-response-calibration-2026-11-14/reference/offense_response.py.reference, output/pilot-response-calibration-2026-11-14/reference/interior_defense.py.reference, output/pilot-response-calibration-2026-11-14/reference/screen_navigation.py.reference, output/pilot-response-calibration-2026-11-14/reference/shot_geometry.py.reference, output/pilot-response-calibration-2026-11-14/reference/interior_game.py.reference, output/pilot-response-calibration-2026-11-14/reference/sim.py.reference
- 2 x retired experimental engine: reference snapshot missing (deleted 2026-11-21, never in git): mixed-pop-validation-2026-11-16, expanded-cohort-action-performance-2026-11-15
- 2 x retired experimental engine: reference snapshot missing (deleted 2026-11-21, never in git): expanded-cohort-action-performance-2026-11-15
- 2 x needs review: board T3: SAC owns no second-round picks; needs explicit owned-pick fixture
- 2 x old ratings only: they undervalue Luka (on-court 72) and keep Giannis just under the superstar ramp (100.4 vs 105). The new-ratings version is tests/test_star_market_value.py (2026-11-17)
- 2 x local-only file not in this checkout: data/research/bbi/captures/fanspo_tools/lebron/lebron_separate-seasons_raw_all-2010-2026.csv
- 1 x local Barttorvik tables not available
- 1 x needs review: data/canonical/universe_2026_27_offseason.json(+sqlite) is stale vs a fresh build_universe (BUG-B heights/source ids, 689933a prospect ranks, health tags, Lillard contract); regenerate after BUG-B, then unskip. Left skipped because regenerating shared canonical data while the output/t2b fixture builder runs is unsafe
- 1 x /home/runner/work/BBall_Starting_Point/BBall_Starting_Point/output/transaction-realism-audit fixtures are missing; regenerate the transaction-realism audit
- 1 x local-only file not in this checkout: output/offense-interior-interaction-2026-11-13/interior_game.py.reference
- 1 x local-only file not in this checkout (none of): data/canonical/injury_player_evidence_v4.json, data/canonical/injury_player_evidence_v3.json, data/canonical/injury_player_evidence_v2.json
- 1 x needs review: builder subprocess exceeds 45 seconds under current evidence/load; preserve determinism assertion and timeout pending isolated fixture design
- 1 x needs review: checked-in artifact includes BBI overlay but fixture builds without it; align evidence snapshot before byte comparison
- 1 x local-only file not in this checkout: output/defensive-scale-comparison-2026-11-10/canonical-before.json.gz
- 1 x needs review: mock removes upstream roster alignment required by five-player calibration; Cedric Coward baseline guard rejects fixture
- 1 x no player on this roster whose extension limit is far below his market value
- 1 x shot chart or Basketball Index data not present
- 1 x local-only file not in this checkout: output/player-input-pilot-2026-11-14/cost-audit/pre-optimization-source.json, output/player-input-pilot-2026-11-14/cost-audit/screen_navigation.pre-optimization.py
- 1 x needs review: board T3: selected expiring player was already cut; needs guaranteed rostered fixture

## FAIL: trade_builder_steps.test.cjs
```
not ok 7 - the ratings come from the game; nothing it cannot forecast is shown
  ---
  duration_ms: 2.913205
  type: 'test'
  location: '/home/runner/work/BBall_Starting_Point/BBall_Starting_Point/tests/trade_builder_steps.test.cjs:74:1'
  failureType: 'testCodeFailure'
  error: 'the copy drops the caches that index the real rosters'
  code: 'ERR_ASSERTION'
  name: 'AssertionError'
  expected:
  actual: |-
    def trade_team_impact_payload(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
        """Display only (the trade room's "what it does" page): the trading teams' ratings and league ranks before and
        after the proposed player moves.
    
        Runs team_identity_report (the numbers Team > Identity shows) on the league as it is, then on a copy in which
        each traded player wears his new team. Nothing is saved or changed. Picks do not move these ratings. Coaching,
        chemistry and morale are not re-simulated: the after column is the same arithmetic over the new roster and the
        minutes the coach's projection gives it."""
        save = ensure_league_save_defaults(load_save(save_path), canonical)
        active = canonical_with_save(canonical, save)
        teams_by_id = {team["id"]: team for team in active.get("teams", [])}
        players_by_id = {player.get("id"): player for player in active.get("players", [])}
        moves: dict[str, str] = {}
        involved: list[str] = []
    
        def note(team_id: str | None) -> None:
            if team_id in teams_by_id and team_id not in involved:
                involved.append(team_id)
    
        for query in payload.get("teams") or []:
            note(resolve_team(active, str(query))["id"])
        for leg in payload.get("moves") or []:
            destination = resolve_team(active, str(leg.get("to_team")))["id"]
            note(destination)
            for player_id in leg.get("player_ids") or []:
                player = players_by_id.get(str(player_id))
                if player is None or player.get("team_id") == destination:
                    continue
                note(player.get("team_id"))
                moves[str(player_id)] = destination
        before = team_identity_report(active, save)
        after = before
        hypothetical = active
        if moves:
            # A fresh league view: the internal caches (keys starting with "_") index the real rosters.
            # The ratings model stays: the team ratings before and after must come from the same player ratings.
            from .ratings_model import MODEL_KEY
            hypothetical = {key: value for key, value in active.items() if key == MODEL_KEY or not str(key).startswith("_")}
            hypothetical["players"] = [
                {**player, "team_id": moves[player["id"]]} if player.get("id") in moves else player
                for player in active.get("players", [])
            ]
            after = team_identity_report(hypothetical, save)
    
        def minutes(team_id: str) -> list[dict[str, Any]]:
            # The coach's projected minutes (the ones the ratings above are weighted by), now and with the new roster.
            now = team_rotation_projection(active, save, team_id, integer=False)
            then = team_rotation_projection(hypothetical, save, team_id, integer=False) if moves else now
            rows = []
```
