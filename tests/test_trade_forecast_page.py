"""The Trade Room's numbers for a deal (trade_forecast.py, lineup_fit's `trade` flag, shooting in the asset rows)."""
from copy import deepcopy
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class TradeForecastPageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from nba_gm_data import app_actions
        from nba_gm_data.save import create_league_save
        cls.actions = app_actions
        cls.tmp = tempfile.TemporaryDirectory()
        cls.canonical = app_actions.load_app_canonical(ROOT)
        cls.path = Path(cls.tmp.name) / "desk.json"
        create_league_save(ROOT, cls.canonical, "MIN", cls.path, seed=17)
        active = app_actions.dashboard_read_context(cls.canonical, cls.path)["active"]
        teams = {team["abbrev"]: team["id"] for team in active["teams"]}
        best = lambda abbrev: sorted((p for p in active["players"] if p.get("team_id") == teams[abbrev]),
                                     key=lambda p: (-float((p.get("ratings") or {}).get("overall") or 0), p["id"]))
        cls.mine, cls.theirs = best("MIN")[0]["id"], [p["id"] for p in best("BOS")[:6]]
        cls.deal = {"teams": ["MIN", "BOS"], "moves": [{"to_team": "BOS", "player_ids": [cls.mine]},
                                                       {"to_team": "MIN", "player_ids": cls.theirs[:1]}]}

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def ask(self, name, payload):
        return self.actions.dispatch_save_action(name, payload, ROOT, self.canonical, self.path)

    def test_minutes_are_the_trade_rooms_own_and_nothing_is_saved(self):
        before = self.path.read_bytes()
        forecast, impact = self.ask("trade_forecast", self.deal), self.ask("trade_team_impact", self.deal)
        self.assertEqual(before, self.path.read_bytes())
        for ours, theirs in zip(forecast["teams"], impact["teams"]):
            shown = {row["player_id"]: (row["before"], row["after"]) for row in theirs["minutes"]}
            played = {row["player_id"]: (row["before"], row["after"]) for row in ours["minutes"] if row["before"] or row["after"]}
            self.assertEqual({key: value for key, value in shown.items() if value[0] or value[1]}, played)
            for side in ("before", "after"):
                numbers = ours[side]
                self.assertAlmostEqual(numbers["net"], numbers["offense"] - numbers["defense"], delta=0.11)
                self.assertEqual({"efg", "tov", "oreb", "ftr"}, set(numbers["own"]) & {"efg", "tov", "oreb", "ftr"})
            self.assertTrue(all(1 <= row[side] <= 30 for row in ours["seasons"] for side in ("before", "after")))

    def test_the_same_deal_reads_the_same_whatever_page_was_open_before(self):
        # The team page reads the coach's view into the shared save without building the shared league again.
        from nba_gm_data.coach_view import read_current
        from nba_gm_data.trade_forecast import coach_base, league_four_factors
        context = self.actions.dashboard_read_context(self.canonical, self.path)
        team_id = context["save"]["meta"]["user_team_id"]
        old = deepcopy(context["save"])
        for view in (old.get("coach_view") or {}).values():
            view["roster"] = []          # a view from before the last move
            view["roles"] = {}
        fresh = {"save": deepcopy(old), "active": context["active"]}
        read = {"save": deepcopy(old), "active": context["active"]}
        read_current(read["active"], read["save"], team_id)
        numbers = [league_four_factors(*coach_base(self.canonical, item), [team_id]) for item in (fresh, read)]
        self.assertEqual(numbers[0], numbers[1])
        self.assertIsNot(coach_base(self.canonical, read)[0], read["active"])

    def test_the_court_reads_both_teams_after_the_deal(self):
        ours = self.ask("lineup_fit", {"trade": True, "swaps": False, "without": [self.mine], "adding": self.theirs})
        self.assertTrue(set(self.theirs) <= set(ours["players"]), "every arriving player is on the court, not four")
        other = self.ask("lineup_fit", {"team": "BOS", "trade": True, "swaps": False, "without": self.theirs[:1], "adding": [self.mine]})
        self.assertIn(self.mine, other["players"])
        self.assertNotIn(self.theirs[0], other["five"]["ids"])
        plain = self.ask("lineup_fit", {"team": "BOS", "swaps": False, "without": self.theirs[:1], "adding": [self.mine]})
        self.assertNotIn(self.mine, plain["players"], "without the flag another team is read as it is")

    def test_shooting_numbers(self):
        line = self.actions.shooting_line({"fgm": 5, "fga": 10, "fg3m": 2, "fg3a": 5, "ftm": 4, "fta": 5, "points": 16})
        self.assertEqual({"fg_pct", "fg3_pct", "ts_pct"}, set(line))
        row = self.ask("team_assets", {"team": "MIN"})["players"][0]
        self.assertTrue({"fg_pct", "fg3_pct", "ts_pct"} <= set(row))

    def test_season_minutes(self):
        self.assertEqual(19.5, self.actions.season_minutes({"minutes": 39, "games": 2}))
        self.assertEqual(0.0, self.actions.season_minutes({}))
        self.assertIn("season_mpg", self.ask("team_assets", {"team": "MIN"})["players"][0])


    def test_the_cap_note_is_the_assistants_own(self):
        from nba_gm_data.cap_consequences import for_trade
        context = self.actions.dashboard_read_context(self.canonical, self.path)
        league = self.actions.transaction_read_active(context)
        teams = {team["abbrev"]: team["id"] for team in league["teams"]}
        proposal = {"from_team_id": teams["MIN"], "to_team_id": teams["BOS"],
                    "from_assets": [{"kind": "player", "id": self.mine}],
                    "to_assets": [{"kind": "player", "id": self.theirs[0]}]}
        expected = for_trade(league, context["save"], teams["MIN"], {"proposal": proposal})
        self.assertIsNotNone(expected, "a star swap changes the tax or a limit")
        self.assertEqual(expected, self.ask("trade_forecast", self.deal)["cap_note"])

if __name__ == "__main__":
    unittest.main()
