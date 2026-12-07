"""RATINGS-PLAYTEST-1202: the play-in and playoffs' own game in Stage 2 (stage2.playoffs)."""
import unittest
from pathlib import Path

from nba_gm_data import sim
from nba_gm_data.schema import to_plain
from nba_gm_data.stage2 import playoffs
from nba_gm_data.stage2.game import LOOP

ROOT = Path(__file__).resolve().parents[1]


class PlayoffLoopTest(unittest.TestCase):
    def test_shifts_move_the_regular_settings(self):
        loop = playoffs.playoff_loop()
        self.assertGreater(loop["hc_mean"], LOOP["hc_mean"])           # slower
        self.assertLess(loop["trans_dreb"], LOOP["trans_dreb"])        # fewer fast breaks
        # Worse shooting comes through the style terms (PLAYOFF-TRANSLATE): tougher closeouts on threes, defenses keying
        # on the main options, drawers finishing worse; the league-wide shift offsets part of them.
        self.assertGreater(loop["po_three"], 0.0)
        self.assertGreater(loop["po_key"], 0.0)
        self.assertGreater(loop["po_draw_make"], 0.0)
        self.assertGreater(loop["po_crash"], 0.0)                     # crashers boxed out
        self.assertLess(loop["po_drive_foul"], 0.0)                   # tighter whistle on contact plays
        self.assertLess(loop["ft_level"], 0.0)
        self.assertGreater(loop["ns_per_poss"], LOOP["ns_per_poss"])   # more fouls called away from the shot
        self.assertLess(loop["ast_scale"], LOOP["ast_scale"])
        self.assertEqual(LOOP["ft_level"], 0.0)
        for key in ("po_key", "po_drive_foul", "po_draw_foul", "po_crash", "po_three", "po_draw_make"):
            self.assertEqual(LOOP[key], 0.0)                           # off in the regular season

    def test_overrides_are_kept_and_moved(self):
        loop = playoffs.playoff_loop({"hc_mean": 20.0, "k_pace": 2.0})
        self.assertAlmostEqual(loop["hc_mean"], 20.0 + playoffs.SHIFTS["hc_mean"][1])
        self.assertEqual(loop["k_pace"], 2.0)


class EngineTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.context = sim.load_sim_context(ROOT)
        cls.context["indices"] = sim.build_sim_indices(cls.context)
        cls.game = cls.context["schedule"][0]

    def _play(self, phase):
        original = self.game.get("phase")
        self.game["phase"] = phase
        try:
            return to_plain(sim.sim_game_with_context(self.context, str(self.game["externalGameId"]),
                                                      mode="sandbox-sim", seed=7, engine="stage2"))
        finally:
            self.game["phase"] = original

    def test_regular_season_ignores_the_playoff_settings(self):
        normal = self._play("regular")
        saved = playoffs.SHIFTS
        playoffs.SHIFTS = {"make_level": ("add", -5.0)}   # would wreck scoring if it were read
        try:
            forced = self._play("regular")
        finally:
            playoffs.SHIFTS = saved
        self.assertEqual(normal, forced)

    def test_playoff_games_use_them(self):
        saved = playoffs.SHIFTS
        playoffs.SHIFTS = {"make_level": ("add", -5.0)}
        try:
            wrecked = self._play("playoffs")
        finally:
            playoffs.SHIFTS = saved
        self.assertLess(wrecked["home_score"] + wrecked["away_score"], 120)


if __name__ == "__main__":
    unittest.main()
