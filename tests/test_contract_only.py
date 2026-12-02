"""RATINGS-BASE-1202: Porziņģis is a contract and a roster spot only (user, 2026-12-02), by an explicit data flag."""
import tempfile
import unittest
from pathlib import Path

from nba_gm_data import contract_only
from nba_gm_data import transactions as tx

ROOT = Path(__file__).resolve().parents[1]
PZ = "player_gsw-kristaps-porzingis"


class FlagTest(unittest.TestCase):
    def test_only_porzingis_with_reason_and_decision(self):
        table = contract_only.table()
        self.assertEqual(set(table), {PZ})
        entry = table[PZ]
        self.assertIn("illness", entry["reason"])
        self.assertIn("2026-12-02", entry["decision"])
        self.assertTrue(contract_only.is_contract_only({"id": PZ}))
        self.assertTrue(contract_only.is_contract_only({"player_id": PZ}))
        self.assertFalse(contract_only.is_contract_only("player_bos-jayson-tatum"))

    def test_retires_once_no_contract_holds_him(self):
        from nba_gm_data.save import should_retire
        self.assertTrue(should_retire({"id": PZ}, 31.0, 1, "2028-29"))
        self.assertFalse(should_retire({"id": "player_bos-jayson-tatum"}, 28.0, 1, "2028-29"))

    def test_never_in_the_rotation_or_a_game(self):
        from nba_gm_data.health import sandbox_health_adjusted_pool
        from nba_gm_data.save import player_unavailable_for_rotation
        self.assertTrue(player_unavailable_for_rotation({"player_id": PZ, "availability_status": "active"}))
        self.assertFalse(player_unavailable_for_rotation({"player_id": "x", "availability_status": "active"}))
        canonical = {"player_health_states": [{"player_id": PZ, "availability_status": "active"},
                                              {"player_id": "x", "availability_status": "active"}], "injury_events": []}
        pool = [{"player": {"id": PZ}, "minutes": 24.0}, {"player": {"id": "x"}, "minutes": 24.0}]
        self.assertEqual([i["player"]["id"] for i in sandbox_health_adjusted_pool(canonical, "2028-01-10", pool)], ["x"])


class SaveTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from nba_gm_data.save import canonical_with_save, create_league_save, load_save
        from nba_gm_data.storage import load_universe_json
        cls.folder = tempfile.TemporaryDirectory()
        cls.canonical = load_universe_json(ROOT / "data/canonical/universe_2026_27_offseason.json")
        cls.path = Path(cls.folder.name) / "nyk.json"
        create_league_save(ROOT, cls.canonical, "NYK", cls.path, seed=7)
        cls.save = load_save(cls.path)
        cls.active = canonical_with_save(cls.canonical, cls.save)
        cls.values = tx.build_player_asset_valuations(cls.active)
        cls.player = next(p for p in cls.active["players"] if p["id"] == PZ)

    @classmethod
    def tearDownClass(cls):
        cls.folder.cleanup()

    def test_ai_values_a_contract_only(self):
        value = next(v for v in self.values if v.player_id == PZ)
        self.assertEqual(value.on_court_value, 0.0)
        self.assertLess(value.contract_surplus, 0.0)   # about $20M a season for no basketball
        self.assertLessEqual(value.player_value, min(v.player_value for v in self.values) + 1e-9)
        self.assertEqual(tx.trade_value_role_minutes(self.player, {}), 0.0)
        self.assertEqual(tx.market_trade_target_value(self.player, {"player_value": 80.0}), 0.0)
        self.assertEqual(self.player["team_id"], "team_gsw")   # still on the roster, contract kept

    def test_team_strength_leaves_him_out_but_he_keeps_his_roster_spot(self):
        from nba_gm_data.roster_forecast import ForecastSnapshot
        self.assertIn(PZ, {p["id"] for p in ForecastSnapshot(self.active).roster("team_gsw")})   # counts for cuts
        rotation = tx.strategic_rotation_view(self.active, "team_gsw")
        self.assertNotIn(PZ, {p["id"] for p in rotation["players"]})
        self.assertGreaterEqual(len(rotation["players"]), 8)

    def test_card_and_health_label_say_why(self):
        from nba_gm_data.app_actions import player_card_payload
        from nba_gm_data.save import player_health_label
        card = player_card_payload(self.canonical, self.path, PZ)
        self.assertIn("illness", card["inputs_profile"]["coach"]["availability_note"])
        state = next(s for s in self.save["health_states"] if s["player_id"] == PZ)
        label = player_health_label(state, "2028-01-10")
        self.assertEqual(label["status"], "out")
        self.assertIsNone(label["days_left"])


if __name__ == "__main__":
    unittest.main()
