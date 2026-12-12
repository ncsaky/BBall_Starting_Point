"""Rivalries: history from real 2026 series and the save's own playoffs (display and news only)."""

import json
import unittest
from pathlib import Path

from nba_gm_data.rivalries import Rivalries, home_entries
from nba_gm_data.save import announce_rematches

ROOT = Path(__file__).resolve().parents[1]
TEAMS = json.loads((ROOT / "data/canonical/universe_2026_27_offseason.json").read_text())["teams"]


def series(a, b, winner, round_name="conference_semifinals", games=(4, 2), status="completed"):
    loser = b if winner == a else a
    return {"id": f"{a}-{b}-{round_name}", "conference": "East", "round": round_name, "status": status, "team_ids": [a, b],
            "wins": {winner: games[0], loser: games[1]}, "winner_team_id": winner if status == "completed" else None,
            "game_ids": []}


def history_save(season="2027-28", state=None):
    return {"meta": {"season": season, "user_team_id": "team_bos"}, "playoff_state": state or {},
            "season_history": [{"season": "2026-27", "team_records": {},
                                "playoff_state": {"year": 2027, "series": [series("team_bos", "team_mia", "team_bos")]}}],
            "game_result_summaries": [{"game_id": "sim_game_2027-28-1", "home_team_id": "team_bos",
                                       "away_team_id": "team_mia", "home_score": 100, "away_score": 90}]}


class RealHistoryTests(unittest.TestCase):
    def test_the_real_2026_series_are_finished_ones_only(self):
        history = Rivalries(ROOT, {"meta": {"season": "2026-27"}}, TEAMS)
        rows = [row for meetings in history.meetings.values() for row in meetings]
        self.assertEqual(len(rows), 12)
        self.assertTrue(all(row["wins"] == 4 and row["year"] == 2026 for row in rows))
        self.assertEqual(history.reason("team_bos", "team_phi"), "Met in the 2026 East first round; PHI won 4-3")
        self.assertIsNotNone(history.season_series("team_bos", "team_phi", 2026))


class SaveHistoryTests(unittest.TestCase):
    def test_a_series_in_the_save_counts_and_reads_back(self):
        history = Rivalries(ROOT, history_save(), TEAMS)
        self.assertEqual(history.rematch_line("team_mia", "team_bos", 2028),
                         "Rematch of last year's East semifinals (BOS won 4-2)")
        self.assertIsNone(history.rematch_line("team_mia", "team_bos", 2027))
        self.assertEqual(history.season_series("team_bos", "team_mia", 2028), [1, 0])
        row = history.team_rows("team_mia")[0]
        self.assertEqual((row["team"], row["playoffs"], row["last"]["won"], row["this_season"]), ("BOS", [0, 1], False, [0, 1]))

    def test_a_team_without_playoff_history_still_has_its_division(self):
        history = Rivalries(ROOT, {"meta": {"season": "2026-27"}}, TEAMS)
        self.assertIn("never met in the playoffs", history.team_rows("team_sac")[0]["reason"])

    def test_news_for_a_rematch_once(self):
        state = {"year": 2028, "series": [series("team_bos", "team_mia", "team_bos", status="scheduled", games=(0, 0))]}
        save = history_save(state=state)
        announce_rematches({"teams": TEAMS}, save, "unused.json", ROOT)
        announce_rematches({"teams": TEAMS}, save, "unused.json", ROOT)
        self.assertEqual([item["headline"] for item in save["news_items"]],
                         ["BOS vs MIA: Rematch of last year's East semifinals (BOS won 4-2)."])
        self.assertFalse(save.get("social_feed"))

    def test_todays_lines(self):
        history = Rivalries(ROOT, history_save(), TEAMS)
        top = history.rivals("team_bos", 1)[0]
        coming = [{"date": "2027-11-02", "opponent_id": top, "home": True}]
        lines = home_entries(history, "team_bos", "2027-10-30", coming, None)
        self.assertEqual((lines[0]["status"], lines[0]["date"]), ("Rival game", "2027-11-02"))
        self.assertEqual(home_entries(history, "team_bos", "2027-10-01", coming, None), [])
        state = {"year": 2028, "series": [series("team_bos", "team_mia", "team_bos", status="scheduled", games=(0, 0))]}
        lines = home_entries(history, "team_bos", "2028-05-01", [], state)
        self.assertEqual([line["status"] for line in lines], ["Rematch"])


if __name__ == "__main__":
    unittest.main()
