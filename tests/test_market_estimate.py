"""PASS 5: free-agent market estimates (extension_analysis.market_estimate / market_deal_index) come from real signed
deals only: the median of players like him, a wider match when his position alone has too few, no figure at all when
even that is too few, and never under his minimum salary (rounded up to the tenth, as the offer slider shows it).
"""
from __future__ import annotations

import unittest
from pathlib import Path

from nba_gm_data import app_actions as aa
from nba_gm_data import extension_analysis as EA

ROOT = Path(__file__).resolve().parents[1]


def deal(group: str, overall: float, age: float, salary: float) -> dict:
    return {"player_id": f"{group}-{overall}-{age}-{salary}", "group": group, "overall": overall, "age": age,
            "signed_season": "2026-27", "annual_salary": salary}


class MarketEstimateTests(unittest.TestCase):
    def test_close_match_is_the_median_of_players_like_him(self):
        deals = [deal("Centers", 70 + i * 0.4, 28, s) for i, s in enumerate([8, 9, 10, 11, 30])]
        deals += [deal("Guards", 70, 28, 40.0)] * 5          # other positions don't count while his has enough
        est = EA.market_estimate(deals, "C", 70.5, 28, 2.3)
        self.assertEqual(est["basis"], "close")
        self.assertEqual(est["deals"], 5)
        self.assertEqual(est["millions"], 10)
        self.assertIn("Centers", est["words"])
        self.assertLessEqual(est["low"], est["millions"])
        self.assertGreaterEqual(est["high"], est["millions"])

    def test_too_few_at_his_position_widens_once_and_says_so(self):
        deals = [deal("Centers", 70, 28, 9.0)] * 2 + [deal("Forwards", 71, 29, s) for s in (5, 6, 7, 8)]
        est = EA.market_estimate(deals, "C", 70, 28, 2.3)
        self.assertEqual(est["basis"], "wider")
        self.assertEqual(est["deals"], 6)
        self.assertIn("any position", est["words"])

    def test_too_few_deals_gives_no_figure_only_his_minimum(self):
        deals = [deal("Centers", 70, 28, 9.0)] * 2 + [deal("Guards", 90, 22, 40.0)] * 10
        est = EA.market_estimate(deals, "C", 70, 28, 2.31)
        self.assertEqual(est["basis"], "few")
        self.assertIsNone(est["millions"])
        self.assertIn("$2.4M", est["words"])           # his minimum, rounded up: never a salary nobody can pay

    def test_never_under_his_minimum(self):
        deals = [deal("Guards", 60, 31, s) for s in (1.9, 2.0, 2.1, 2.2, 6.0)]
        est = EA.market_estimate(deals, "PG", 60, 31, 3.35)
        self.assertEqual(est["basis"], "minimum")
        self.assertEqual(est["millions"], 3.4)
        self.assertGreaterEqual(est["low"], 3.4)
        self.assertIn("$3.4M", est["words"])


class MarketDealIndexTests(unittest.TestCase):
    def test_index_holds_recent_veteran_deals_on_teams(self):
        active = aa.load_app_canonical(ROOT)          # the starting league (2026 offseason)
        season = "2026-27"
        rows = EA.market_deal_index(active, season, season)
        self.assertGreater(len(rows), 100)
        players = {p["id"]: p for p in active["players"]}
        for row in rows:
            player = players[row["player_id"]]
            self.assertTrue(player.get("team_id"))
            self.assertGreater(row["annual_salary"], 0)
            self.assertLessEqual(0, 2026 - int(row["signed_season"][:4]))
            self.assertLessEqual(2026 - int(row["signed_season"][:4]), 3)
            if player.get("draft_year"):
                self.assertGreaterEqual(2026 - int(player["draft_year"]), 5)    # no rookie-scale deals


if __name__ == "__main__":
    unittest.main()
