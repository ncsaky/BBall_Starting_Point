"""The box score pop-up's data (save.box_score_view's flow, context and factors; gui/game-night.js draws it)."""
import unittest

from nba_gm_data.save import box_score_context, box_score_factors, box_score_flow, game_four_factors


class ScoreFlowTest(unittest.TestCase):
    def test_line_score_lead_changes_and_largest_leads(self):
        # Home 2 (0-2), away 3 (3-2), home 2 (3-4), away 2 in the second quarter (5-4), home 5 in overtime (5-9).
        flow = [30, 2, 120, -3, 719, 2, 800, -2, 2900, 5]
        out = box_score_flow(flow, overtime_periods=1)
        self.assertEqual(out["periods"], [[3, 4], [2, 0], [0, 0], [0, 0], [0, 5]])
        self.assertEqual(out["points"][0], [0, 0, 0])
        self.assertEqual(out["points"][-1], [2900, 5, 9])
        self.assertEqual(out["length"], 2880 + 300)
        self.assertEqual(out["lead_changes"], 4)
        self.assertEqual(out["times_tied"], 0)
        self.assertEqual(out["largest_lead"], {"away": 1, "home": 4})

    def test_ties_count_when_the_score_draws_level(self):
        # Away 2-0, tied 2-2, home 5-2: one tie, and the lead still changed hands (as the league counts it).
        out = box_score_flow([60, -2, 90, 2, 150, 3], 0)
        self.assertEqual(out["times_tied"], 1)
        self.assertEqual(out["lead_changes"], 1)

    def test_quarter_edges(self):
        out = box_score_flow([720, 2, 721, -2, 2880, 3], 0)
        self.assertEqual(out["periods"], [[0, 2], [2, 0], [0, 0], [0, 3]])

    def test_no_record_means_no_flow(self):
        self.assertIsNone(box_score_flow(None, 0))
        self.assertIsNone(box_score_flow([], 0))


class FourFactorsTest(unittest.TestCase):
    LINE = {"fga": 80, "fgm": 40, "fg3m": 10, "fta": 20, "turnovers": 12, "offensive_rebounds": 10, "defensive_rebounds": 30}
    OPP = {"fga": 90, "fgm": 36, "fg3m": 12, "fta": 16, "turnovers": 14, "offensive_rebounds": 12, "defensive_rebounds": 30}

    def test_the_season_cards_formulas(self):
        out = game_four_factors(self.LINE, self.OPP)
        self.assertEqual(out["efg"], 56.2)                                   # (40 + 5) / 80
        self.assertEqual(out["tov"], round(12 / (80 + 0.44 * 20 + 12) * 100, 1))
        self.assertEqual(out["oreb"], 25.0)                                  # 10 / (10 + 30)
        self.assertEqual(out["ftr"], 25.0)                                   # 20 / 80

    def test_league_spread_needs_enough_games(self):
        result = {"game_id": "sim_game_2026-27-1", "home_team_id": "h", "away_team_id": "a",
                  "team_lines": [dict(self.LINE, team_id="h"), dict(self.OPP, team_id="a")]}
        save = {"team_game_logs": []}
        out = box_score_factors(save, result)
        self.assertIsNone(out["league"])
        logs = []
        for n in range(30):
            gid = f"sim_game_2026-27-{n}"
            logs += [dict(self.LINE, game_id=gid, team_id="x"), dict(self.OPP, game_id=gid, team_id="y", fgm=30 + n % 7)]
        logs.append(dict(self.LINE, game_id="sim_game_2025-26-9", team_id="x"))   # another season: not counted
        out = box_score_factors({"team_game_logs": logs}, result)
        self.assertEqual(out["games"], 60)
        self.assertLessEqual(out["league"]["efg"]["low"], out["league"]["efg"]["median"])
        self.assertLessEqual(out["league"]["efg"]["median"], out["league"]["efg"]["high"])


class ContextTest(unittest.TestCase):
    def test_regular_season_records_count_games_through_this_date(self):
        result = {"game_id": "sim_game_2026-27-5", "home_team_id": "h", "away_team_id": "a"}
        logs = [
            {"game_id": "sim_game_2026-27-1", "team_id": "h", "date": "2026-10-21", "result": "W"},
            {"game_id": "sim_game_2026-27-1", "team_id": "a", "date": "2026-10-21", "result": "L"},
            {"game_id": "sim_game_2026-27-5", "team_id": "h", "date": "2026-10-23", "result": "L"},
            {"game_id": "sim_game_2026-27-5", "team_id": "a", "date": "2026-10-23", "result": "W"},
            {"game_id": "sim_game_2026-27-9", "team_id": "h", "date": "2026-10-25", "result": "W"},
        ]
        out = box_score_context({"team_game_logs": logs}, result, "2026-10-23")
        self.assertEqual(out["kind"], "season")
        self.assertEqual(out["records"], {"h": [1, 1], "a": [1, 1]})


if __name__ == "__main__":
    unittest.main()
