"""S2-BIGS-MINUTES: drafted players' conditioning follows the minutes they carry (Stage 2 saves).

Real players' conditioning was estimated from their real minutes, so real heavy-minute players keep long stints; drafted
players started with the conditioning of real players at their draft-day ability and kept it as team leaders (33.2
minutes against 34.2 for real team leaders, ten-season runs)."""
import unittest
from unittest import mock

from nba_gm_data import ratings_model as rm
from nba_gm_data import save as save_module


def physical(grade):
    return {"status": "estimated", "value": {"display_grade": {"grade": grade}}}


class WorkloadShiftTests(unittest.TestCase):
    def test_shift_follows_the_real_league_relation(self):
        # Ability 55: real players at that ability average -3.8 + .541 x 55 = 25.96 minutes.
        self.assertGreater(rm.workload_shift(55, 70, 70 * 34.0), 0.3)
        self.assertAlmostEqual(rm.workload_shift(55, 70, 70 * 25.955), 0.0, places=3)
        self.assertLess(rm.workload_shift(55, 70, 70 * 14.0), -0.4)
        self.assertEqual(rm.workload_shift(55, 19, 19 * 36.0), 0.0)   # too few games to count

    def test_shift_moves_conditioning_and_recovery_only(self):
        inputs = {"P11": physical(55.0), "P12": physical(54.0), "P05": physical(60.0)}
        out = rm.apply_input_deltas(inputs, {rm.WORKLOAD_KEY: 0.4})
        self.assertAlmostEqual(out["P11"]["value"]["display_grade"]["grade"], 55.0 + 0.4 * rm.CONDITIONING_PER_WORKLOAD, places=2)
        self.assertAlmostEqual(out["P12"]["value"]["display_grade"]["grade"], 54.0 + 0.4 * rm.RECOVERY_PER_WORKLOAD, places=2)
        self.assertEqual(out["P05"], inputs["P05"])
        both = rm.apply_input_deltas(inputs, {"P11": 1.0, rm.WORKLOAD_KEY: 0.4})   # adds to development
        self.assertAlmostEqual(both["P11"]["value"]["display_grade"]["grade"], 56.0 + 0.4 * rm.CONDITIONING_PER_WORKLOAD, places=2)


class SaveWorkloadTests(unittest.TestCase):
    def setUp(self):
        switch = mock.patch.object(rm, "WORKLOAD_CONDITIONING", True)   # off by default; tested switched on
        switch.start()
        self.addCleanup(switch.stop)

    def test_switch_off_changes_nothing(self):
        save = {"made_up_workload": {"rookie_a": {"games": 60, "minutes": 2040.0}}}
        canonical = self.league()
        with mock.patch.object(rm, "WORKLOAD_CONDITIONING", False), \
                mock.patch.object(save_module, "save_game_engine", return_value="stage2"):
            self.assertEqual(save_module.apply_stage2_workload_conditioning(canonical, save), [])

    def test_season_end_keeps_drafted_players_with_enough_games(self):
        save = {"generated_players": [{"id": "rookie_a"}, {"id": "rookie_b"}],
                "player_season_stats": {"rookie_a": {"games": 60, "minutes": 2040.0},
                                        "rookie_b": {"games": 12, "minutes": 300.0},
                                        "player_real": {"games": 70, "minutes": 2500.0}},
                "made_up_workload": {"rookie_b": {"season": "2027-28", "games": 50, "minutes": 1500.0}}}
        save_module.record_made_up_workload(save, "2028-29")
        self.assertEqual(save["made_up_workload"]["rookie_a"], {"season": "2028-29", "games": 60, "minutes": 2040.0})
        self.assertEqual(save["made_up_workload"]["rookie_b"]["season"], "2027-28")   # short season: keep the old
        self.assertNotIn("player_real", save["made_up_workload"])

    def league(self):
        return {rm.MODEL_KEY: {"generated": {"rookie_a": "k", "rookie_c": "k"}, "input_deltas": {}},
                "players": [{"id": "rookie_a", "current_ability": 55}, {"id": "player_real", "current_ability": 60},
                            {"id": "rookie_c", "current_ability": 50}]}

    def test_stage2_save_sets_the_shift_for_drafted_players_only(self):
        save = {"meta": {"game_engine": "stage2"},
                "made_up_workload": {"rookie_a": {"games": 60, "minutes": 2040.0},
                                     "player_real": {"games": 70, "minutes": 2500.0}}}
        canonical = self.league()
        with mock.patch.object(save_module, "save_game_engine", return_value="stage2"), \
                mock.patch.object(rm, "_player_base_inputs", return_value={}):
            changed = save_module.apply_stage2_workload_conditioning(canonical, save)
            self.assertEqual(changed, ["rookie_a"])
            deltas = canonical[rm.MODEL_KEY]["input_deltas"]
            self.assertAlmostEqual(deltas["rookie_a"][rm.WORKLOAD_KEY], rm.workload_shift(55, 60, 2040.0))
            self.assertNotIn("player_real", deltas)
            # Set, not added: a second rebuild changes nothing.
            self.assertEqual(save_module.apply_stage2_workload_conditioning(canonical, save), [])

    def test_first_engine_saves_are_unchanged(self):
        save = {"made_up_workload": {"rookie_a": {"games": 60, "minutes": 2040.0}}}
        canonical = self.league()
        with mock.patch.object(save_module, "save_game_engine", return_value=save_module.SAVE_ENGINE_FALLBACK):
            self.assertEqual(save_module.apply_stage2_workload_conditioning(canonical, save), [])
        self.assertEqual(canonical[rm.MODEL_KEY]["input_deltas"], {})


if __name__ == "__main__":
    unittest.main()
