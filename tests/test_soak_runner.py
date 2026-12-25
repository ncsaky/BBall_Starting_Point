"""The career verifier must follow mandatory phases and preserve history."""
import importlib.util
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import Mock

from nba_gm_data import save as engine


spec = importlib.util.spec_from_file_location("ten_season_soak", Path(__file__).resolve().parents[1]/"scripts/ten_season_soak.py")
soak = importlib.util.module_from_spec(spec)
spec.loader.exec_module(soak)


class SoakRunnerTests(unittest.TestCase):
    def test_phase_driver_uses_open_market_action_instead_of_skipping_resigning(self):
        runner = soak.SoakRunner.__new__(soak.SoakRunner)
        runner.args = SimpleNamespace(team="GSW", seed=7)
        runner.payload = {"save_path":"isolated.json"}
        runner.load = Mock(side_effect=[{"state":{"phase":"re_signing"}}, {"state":{"phase":"free_agency"}}])
        runner.action = Mock(return_value={"status":"open_market"})
        runner.advance_until_phase("free_agency")
        runner.action.assert_called_once_with("advance_re_signing", save_path="isolated.json", team="GSW", mode="open_market", seed=7)

    def test_a_season_confirms_the_deadline_day_and_plays_to_the_end(self):
        runner = soak.SoakRunner.__new__(soak.SoakRunner)
        runner.args = SimpleNamespace(team="GSW", seed=7, checkpoint_days=31)
        runner.payload = {"save_path":"isolated.json"}
        deadline = engine.trade_deadline_date(2026)
        runner.load = Mock(side_effect=[{"state":{"current_date":day}} for day in ("2026-10-20", deadline, "2027-04-13")])
        runner.action = Mock(return_value={})
        runner.advance_through_schedule(2026)
        self.assertNotIn("trade_deadline_confirmed", runner.action.call_args_list[0].kwargs)
        self.assertEqual(runner.action.call_args_list[1].kwargs["trade_deadline_confirmed"], deadline)

    def test_blocked_open_market_stops_the_driver_with_a_useful_error(self):
        runner = soak.SoakRunner.__new__(soak.SoakRunner)
        runner.args = SimpleNamespace(team="GSW", seed=7)
        runner.payload = {"save_path":"isolated.json"}
        runner.load = Mock(return_value={"state":{"phase":"re_signing"}})
        runner.action = Mock(return_value={"status":"blocked"})
        with self.assertRaisesRegex(RuntimeError,"Could not leave re-signing"):
            runner.advance_until_phase("free_agency")

    def test_phase_snapshot_contains_its_history_and_does_not_mutate_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            source = directory/"source.json"
            save = {"version":engine.SAVE_VERSION,"meta":{"id":"test","season":"2026-27"},
                    "state":{"current_date":"2027-04-15"},"game_results":[],"player_game_logs":[],"team_game_logs":[]}
            for i in range(12):
                save["game_results"].append({"game_id":f"game-{i}","home_team_id":"home","away_team_id":"away","home_score":100,"away_score":90})
            engine.write_save(source,save)
            before = source.read_bytes()
            runner = soak.SoakRunner.__new__(soak.SoakRunner)
            runner.payload = {"save_path":str(source)}
            runner.phase_save_dir = directory/"phases"
            runner.phase_save_dir.mkdir()
            runner.snapshot_save("playoffs.json")
            restored = engine.load_save(runner.phase_save_dir/"playoffs.json",include_history=True)
            self.assertEqual(len(restored["game_results"]),12)
            self.assertEqual(source.read_bytes(),before)
            # Replacement snapshots remain valid and self-contained.
            runner.snapshot_save("playoffs.json")
            self.assertEqual(len(engine.load_save(runner.phase_save_dir/"playoffs.json",include_history=True)["game_results"]),12)

    def test_audit_counts_two_way_and_waiver_players_as_placed(self):
        # TALENT-FLOW-1202: the audit flagged every two-way player as "in limbo" from a save's first day.
        players = [{"id": "p_roster", "team_id": "team_a"}, {"id": "p_two_way"}, {"id": "p_waivers"}, {"id": "p_qo"},
                   {"id": "p_fa"}, {"id": "p_rights"}, {"id": "p_lost"}]
        save = {"free_agent_player_ids": ["p_fa"], "retired_player_ids": [],
                "incoming_rookies": [{"player_id": "p_rights", "rights_status": "exclusive_unsigned_rights"}],
                "two_way": {"contracts": {"p_two_way": {"team_id": "team_a"}},
                            "qualifying_offers": {"p_qo": {"status": "pending"}}},
                "waiver_wire": [{"player_id": "p_waivers", "status": "pending"}]}
        self.assertEqual(soak.unplaced_player_ids(players, save), ["p_lost"])

    def test_award_audit_expects_every_award_the_game_gives(self):
        # ALL-NBA-AND-MAX: the audit expected only MVP, Defensive Player and Rookie of the Year, so every finished
        # season with the full fourteen awards was flagged.
        full = [{"award": name, "player_id": f"p_{name.lower()}"} for name in engine.AWARD_LABELS]
        full = [dict(row, player_id="p_rookie") if row["award"] == "ROTY" else row for row in full]
        save = {"incoming_rookies": [{"player_id": "p_rookie", "draft_year": "2026"}],
                "season_history": [{"season": "2026-27", "awards": full}]}
        self.assertEqual(soak.award_audit_errors(save), [])
        save["incoming_rookies"].append({"player_id": "p_rookie_2", "draft_year": "2027"})
        second = [dict(row, player_id="p_rookie_2") if row["award"] == "ROTY" else row for row in full if row["award"] != "DPOY"]
        save["season_history"].append({"season": "2027-28", "awards": second})
        self.assertEqual(soak.award_audit_errors(save), ["2027-28 missing awards=['DPOY']"])

if __name__ == "__main__":
    unittest.main()
