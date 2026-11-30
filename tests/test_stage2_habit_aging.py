"""S2-READINESS: shot-location habit and age (Stage 2 saves only).

Players add threes from age 22 and generated players arrive shooting like real newcomers; today's engine's saves are
left exactly as they were."""
from __future__ import annotations

import os
import unittest
from unittest import mock

from nba_gm_data import ratings_model as rm
from nba_gm_data import save as save_module
from nba_gm_data.sim import SAVE_ENGINE_ENV


def _t02(three: float) -> dict:
    rest = (1.0 - three) / 3.0
    return {"T02": {"status": "estimated", "value": {"rows": [{"probabilities": {
        "rim": rest, "short_paint": rest, "midrange": rest, "three": three}}]}}}


def _three(inputs: dict) -> float:
    probs = inputs["T02"]["value"]["rows"][0]["probabilities"]
    return probs["three"] / sum(probs.values())


class ThreeShareShiftTest(unittest.TestCase):
    def test_no_shift_in_a_real_players_first_season_or_before_22(self) -> None:
        self.assertEqual(rm.three_share_shift(27, 0, False), 0.0)
        self.assertEqual(rm.three_share_shift(19, 3, False), 0.0)      # seasons at 19, 20, 21

    def test_one_step_a_year_from_22_and_the_newcomer_step(self) -> None:
        one = rm.three_share_shift(25, 1, False)
        self.assertAlmostEqual(rm.three_share_shift(25, 4, False), 4 * one, places=5)
        self.assertAlmostEqual(rm.three_share_shift(20, 4, False), 2 * one, places=5)   # seasons at 22 and 23 count
        newcomer = rm.three_share_shift(19, 0, True)
        self.assertGreater(newcomer, 0.0)
        self.assertAlmostEqual(rm.three_share_shift(22, 1, True), newcomer + one, places=5)

    def test_shift_moves_an_average_shooter_by_the_measured_points_and_barely_moves_a_non_shooter(self) -> None:
        one = rm.three_share_shift(25, 1, False)
        average = rm.apply_input_deltas(_t02(rm.THREE_SHARE_LEAGUE), {rm.HABIT_AGING_KEY: one})
        self.assertAlmostEqual(_three(average) - rm.THREE_SHARE_LEAGUE, rm.THREE_SHARE_POINTS_PER_YEAR, places=4)
        non_shooter = rm.apply_input_deltas(_t02(0.02), {rm.HABIT_AGING_KEY: one})
        self.assertLess(_three(non_shooter) - 0.02, 0.0004)
        probs = average["T02"]["value"]["rows"][0]["probabilities"]
        self.assertAlmostEqual(sum(probs.values()), 1.0, places=6)
        self.assertAlmostEqual(probs["rim"], probs["midrange"], places=8)    # other regions keep their proportions

    def test_missing_or_empty_mix_is_left_alone(self) -> None:
        self.assertEqual(rm.apply_input_deltas({}, {rm.HABIT_AGING_KEY: 0.1}), {})
        zero = _t02(0.0)
        self.assertEqual(rm.apply_input_deltas(zero, {rm.HABIT_AGING_KEY: 0.1}), zero)


class SaveGateTest(unittest.TestCase):
    def _canonical(self) -> dict:
        return {"players": [{"id": "p_old", "age_base_value": 27, "age": 30},
                            {"id": "p_gen", "age_base_value": 19, "age": 19}],
                rm.MODEL_KEY: {"generated": {"p_gen": "key"}, "input_deltas": {}}}

    def test_todays_engine_saves_are_untouched(self) -> None:
        canonical = self._canonical()
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop(SAVE_ENGINE_ENV, None)
            with mock.patch.object(rm, "apply_habit_aging") as apply:
                save_module.apply_stage2_habit_aging(canonical, {"meta": {}})
        apply.assert_not_called()

    def test_stage2_saves_get_the_shift_for_age_and_newcomers(self) -> None:
        canonical = self._canonical()
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop(SAVE_ENGINE_ENV, None)
            with mock.patch.object(rm, "apply_habit_aging") as apply:
                save_module.apply_stage2_habit_aging(canonical, {"meta": {"game_engine": "stage2"}})
        (_, shifts), kwargs = apply.call_args
        self.assertAlmostEqual(shifts["p_old"], rm.three_share_shift(27, 3, False))
        self.assertAlmostEqual(shifts["p_gen"], rm.three_share_shift(19, 0, True))
        self.assertEqual(kwargs, {"rederive": False})   # the league rebuild derives traits once, after development


class Stage2ForecastTest(unittest.TestCase):
    def test_stage2_saves_get_the_measured_lines_and_todays_saves_do_not(self) -> None:
        from nba_gm_data import four_factor_projection as ffp
        season = {"offense": {"efg": .57, "tov": .137, "oreb": .25, "ftr": .27},
                  "defense": {"efg": .567, "tov": .137, "oreb": .25, "ftr": .27},
                  "games": 58, "possessions": 100.0, "offensive_rating": 116.0, "defensive_rating": 116.0}
        moved = ffp.stage2_adjusted(season)
        self.assertAlmostEqual(moved["offense"]["efg"], .415 * .57 + .3074)
        self.assertAlmostEqual(moved["defense"]["ftr"], .2734)          # no relationship: Stage 2's league average
        self.assertLess(moved["offensive_rating"], 114.0)
        self.assertEqual(season["offense"]["efg"], .57)                 # the input is not edited
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop(SAVE_ENGINE_ENV, None)
            self.assertFalse(ffp._stage2_save({"meta": {}}))
            self.assertTrue(ffp._stage2_save({"meta": {"game_engine": "stage2"}}))


if __name__ == "__main__":
    unittest.main()
