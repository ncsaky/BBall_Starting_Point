"""S2-MEMORY-FORECAST: Stage 2's own season win forecast (projected net rating, coach_review.stage2_expectations)."""
from __future__ import annotations

import unittest
from unittest import mock

from nba_gm_data import coach_review
from nba_gm_data import staff_lifecycle as sl


class NetRatingForecastTests(unittest.TestCase):
    def test_wins_follow_net_rating_against_the_league(self):
        out = sl.net_rating_win_expectations({"a": 4.0, "b": 0.0, "c": -4.0})
        self.assertEqual(out["b"], 0.5)
        self.assertAlmostEqual(out["a"], round(0.5 + 4.0 * sl.STAGE2_WINS_PER_NET_POINT / 82, 4))
        self.assertAlmostEqual(out["a"] - 0.5, 0.5 - out["c"], places=4)

    def test_only_the_gap_to_the_league_counts(self):
        self.assertEqual(sl.net_rating_win_expectations({"a": 3.0, "b": 1.0}),
                         sl.net_rating_win_expectations({"a": 12.0, "b": 10.0}))

    def test_limits_hold(self):
        out = sl.net_rating_win_expectations({"a": 30.0, "b": -30.0})
        self.assertEqual((out["a"], out["b"]), (0.78, 0.2))

    def test_first_engine_forecast_unchanged(self):
        rows = [{"team_id": "a", "contention_ceiling": 70.0}, {"team_id": "b", "contention_ceiling": 66.0}]
        out = sl.staff_win_expectations(rows)
        self.assertAlmostEqual(out["a"], round(0.5 + 2.0 * sl.WINS_PER_STRENGTH_POINT / 82, 4))


class Stage2ExpectationsTests(unittest.TestCase):
    CANONICAL = {"teams": [{"id": "a"}, {"id": "b"}]}

    def test_projects_every_team_healthy(self):
        seen = {}

        def project(canonical, save):
            seen["health"] = save.get("health_states")
            return {"a": {"net_rating": 3.0}, "b": {"net_rating": -3.0}}

        save = {"health_states": [{"player_id": "p1", "status": "out"}]}
        with mock.patch("nba_gm_data.four_factor_projection.project_league_four_factors", project):
            out = coach_review.stage2_expectations(self.CANONICAL, save)
        self.assertEqual(seen["health"], [])
        self.assertEqual(save["health_states"], [{"player_id": "p1", "status": "out"}])   # the save is untouched
        self.assertGreater(out["a"], 0.5)
        self.assertLess(out["b"], 0.5)

    def test_missing_projection_leaves_the_strength_forecast(self):
        with mock.patch("nba_gm_data.four_factor_projection.project_league_four_factors",
                        lambda canonical, save: {"a": {"net_rating": 3.0}}):
            self.assertEqual(coach_review.stage2_expectations(self.CANONICAL, {}), {})


if __name__ == "__main__":
    unittest.main()
