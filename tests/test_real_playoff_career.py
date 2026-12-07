"""CARD-LEVERAGE-1202: a player's career seasons carry his real playoff lines (2013-14 on) beside the regular season,
so the player card's Playoffs tab shows a real career, not only postseasons simulated in the save."""
import json
import unittest
from pathlib import Path

from nba_gm_data.career_stats import player_career_seasons, real_playoff_seasons

ROOT = Path(__file__).resolve().parents[1]


def a_player_with_playoffs():
    data = json.loads((ROOT / "data/research/player_playoff_stats.json").read_text())["players"]
    for espn_id, row in data.items():
        seasons = [s for s in (row.get("playoffs") or {}).get("seasons", []) if int(s.get("games") or 0) > 5]
        career = json.loads((ROOT / "data/research/player_career_stats.json").read_text())["players"].get(espn_id)
        if seasons and career and any(r["season"] == seasons[0]["season"] for r in career["seasons"]):
            return {"id": f"p_{espn_id}", "espn_player_id": espn_id, "name": row["name"]}, seasons[0]
    raise AssertionError("no player with real playoffs in the data")


class RealPlayoffCareerTests(unittest.TestCase):
    def test_real_playoff_seasons_are_read_from_the_research_file(self):
        player, first = a_player_with_playoffs()
        self.assertIn(first["season"], real_playoff_seasons(player))
        self.assertEqual(real_playoff_seasons({"name": "Nobody At All"}), {})

    def test_career_seasons_carry_the_real_playoff_line(self):
        player, first = a_player_with_playoffs()
        save = {"meta": {"season": "2026-27"}, "player_season_stats": {}, "playoff_player_stats": {}}
        rows = player_career_seasons(player, save, {"season": "2026-27"}, None)
        row = next(r for r in rows if r["season"] == first["season"])
        self.assertEqual(row["playoffs"]["games"], int(first["games"]))
        self.assertEqual(row["playoffs"]["ppg"], round(float(first["points"]) / int(first["games"]), 1))
        self.assertTrue(row["games"] > 0, "the regular season is still there")


if __name__ == "__main__":
    unittest.main()
