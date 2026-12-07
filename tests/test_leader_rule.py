"""One qualifying rule for every per-game leaders list (round 5: a one-game 19-rebound night topped the list for weeks)."""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from nba_gm_data import leader_rule, save as engine
from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
from nba_gm_data.resource_paths import game_resource_root

ROOT = Path(game_resource_root())


class RuleTests(unittest.TestCase):
    def test_minimum_games_grow_with_the_season(self):
        self.assertEqual([leader_rule.minimum_games(n) for n in (0, 1, 2, 3, 10, 20, 41, 82)], [1, 1, 2, 3, 8, 15, 29, 58])

    def test_percentage_makes_scale_too(self):
        self.assertEqual(leader_rule.minimum_makes("fg3_pct", 82), 82)
        self.assertEqual(leader_rule.minimum_makes("ft_pct", 82), 125)
        self.assertEqual(leader_rule.minimum_makes("fg_pct", 82), 300)
        self.assertEqual(leader_rule.minimum_makes("ft_pct", 1), 2)
        self.assertFalse(leader_rule.qualifies({"games": 20, "fg3m": 3}, 20, "fg3_pct"))
        self.assertTrue(leader_rule.qualifies({"games": 20, "fg3m": 25}, 20, "fg3_pct"))

    def test_first_days_are_not_empty(self):
        self.assertTrue(leader_rule.qualifies({"games": 1, "points": 30}, 1))
        self.assertTrue(leader_rule.qualifies({"games": 3}, 3))
        self.assertFalse(leader_rule.qualifies({"games": 1, "rebounds": 19}, 20))


class ListsTests(unittest.TestCase):
    def test_league_page_and_home_leave_out_the_one_game_wonder(self):
        canonical = load_app_canonical(ROOT)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "leaders.json"
            saved = engine.create_league_save(ROOT, canonical, "GSW", path, seed=17)
            ids = [p["id"] for p in canonical["players"] if p.get("team_id") == "team_bos"][:2]
            wonder, regular = ids
            saved["team_records"]["team_bos"].update({"wins": 12, "losses": 8})
            for pid, games, rebounds in ((wonder, 1, 19), (regular, 18, 90)):
                saved["player_season_stats"][pid] = {"player_id": pid, "team_id": "team_bos", "team_abbrev": "BOS", "games": games,
                                                     "rebounds": rebounds, "minutes": games * 30.0, "points": games * 8.0}
            engine.write_save(path, saved)

            def act(name, **payload):
                return dispatch_app_action(name, {"save_path": str(path), **payload}, root=ROOT, save_dir=Path(directory), canonical=canonical)

            league = act("league_leaders", stat="rebounds", limit=30)["leaders"]
            shown = [row["player"]["id"] for row in league]
            self.assertIn(regular, shown)
            self.assertNotIn(wonder, shown)
            home = act("dashboard_summary_leaders", limit=10)
            rebounds = next(field for field in home["fields"] if field["key"] == "rebounds")["leaders"]
            self.assertNotIn(wonder, [row["player_id"] for row in rebounds])
            self.assertIn(regular, [row["player_id"] for row in rebounds])


if __name__ == "__main__":
    unittest.main()
