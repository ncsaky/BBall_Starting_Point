"""MONTH-SPEED-3: court-zone grids remembered while one unchanged league view is scored (spatial.spatial_fit_batch)."""
import unittest
from unittest.mock import patch

from nba_gm_data import sim, spatial


def grids(value):
    zone = {"frequency": 1 / len(spatial.ZONE_KEYS), "efficiency": value, "gravity": value, "intensity": value,
            "contest": value, "suppression": value, "frequency_influence": 50.0}
    return {group: {key: dict(zone) for key in spatial.ZONE_KEYS} for group in ("offense", "defense")}


class SpatialFitBatchTests(unittest.TestCase):
    def setUp(self):
        self.team_calls = []
        self.player_calls = []
        self.strength = {"a": 40.0, "b": 52.0}

        def team(canonical, team_id, *args, **kwargs):
            self.team_calls.append(team_id)
            return grids(self.strength[team_id])

        def player(canonical, row):
            self.player_calls.append(row["id"])
            return grids(row["grade"])

        for target, replacement in (("team_zone_grids", team), ("player_zone_grids_for", player)):
            patcher = patch.object(sim, target, side_effect=replacement)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.view = {}
        self.players = [{"id": "p", "grade": 80.0}, {"id": "q", "grade": 35.0}]

    def scores(self, view):
        return [spatial.spatial_fit_delta(view, team, row, cap=2.0) for row in self.players for team in ("a", "b")]

    def test_same_scores_with_each_team_and_player_built_once(self):
        plain = self.scores(self.view)
        self.assertEqual((len(self.team_calls), len(self.player_calls)), (4, 4))
        self.team_calls.clear()
        self.player_calls.clear()
        with spatial.spatial_fit_batch(self.view):
            self.assertEqual(self.scores(self.view), plain)
        self.assertEqual(sorted(self.team_calls), ["a", "b"])
        self.assertEqual(sorted(self.player_calls), ["p", "q"])
        self.assertEqual(self.view, {}, "the batch leaves nothing on the league view")

    def test_nothing_is_remembered_after_the_batch(self):
        with spatial.spatial_fit_batch(self.view):
            before = self.scores(self.view)
        self.strength["a"] = 70.0
        self.assertNotEqual(self.scores(self.view), before)

    def test_copied_view_does_not_read_the_batch(self):
        with spatial.spatial_fit_batch(self.view):
            self.scores(self.view)
            self.team_calls.clear()
            copy = dict(self.view)   # e.g. a trial league with different rosters
            self.scores(copy)
        self.assertEqual(len(self.team_calls), 4)

    def test_nested_batch_keeps_the_outer_one(self):
        with spatial.spatial_fit_batch(self.view):
            self.scores(self.view)
            with spatial.spatial_fit_batch(self.view):
                self.scores(self.view)
            self.scores(self.view)
        self.assertEqual(sorted(self.team_calls), ["a", "b"])

    def test_batch_is_removed_when_the_loop_raises(self):
        with self.assertRaises(RuntimeError):
            with spatial.spatial_fit_batch(self.view):
                self.scores(self.view)
                raise RuntimeError
        self.assertEqual(self.view, {})

    def test_replaced_record_with_the_same_id_is_rebuilt(self):
        with spatial.spatial_fit_batch(self.view):
            first = spatial.spatial_fit_delta(self.view, "a", self.players[0], cap=2.0)
            second = spatial.spatial_fit_delta(self.view, "a", {"id": "p", "grade": 20.0}, cap=2.0)
        self.assertNotEqual(first, second)

    def test_audit_mode_stops_on_a_stale_entry(self):
        with patch.object(spatial, "_FIT_BATCH_AUDIT", True), spatial.spatial_fit_batch(self.view):
            self.scores(self.view)
            self.strength["a"] = 70.0
            with self.assertRaises(AssertionError):
                self.scores(self.view)


if __name__ == "__main__":
    unittest.main()
