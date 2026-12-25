"""Home's "Last game" in the playoffs: the play-in and playoff games count, last year's do not."""
import unittest

from nba_gm_data.save import postseason_team_logs

SAVE = {
    "playoff_state": {"games": [{"externalGameId": "p1", "gameDate": "2027-04-22"}]},
    "game_results": [{"game_id": "p1", "home_team_id": "atl", "away_team_id": "bos", "home_score": 99, "away_score": 108}],
}


class LastGameTests(unittest.TestCase):
    def test_a_playoff_game_comes_after_the_seasons_last(self):
        rows = postseason_team_logs(SAVE, "bos", [{"date": "2027-04-12"}])
        self.assertEqual([(r["game_id"], r["date"], r["result"], r["points"], r["opponent_points"], r["is_home"]) for r in rows],
                         [("p1", "2027-04-22", "W", 108, 99, False)])
        self.assertEqual(postseason_team_logs(SAVE, "nyk", [{"date": "2027-04-12"}]), [])

    def test_nothing_carries_into_a_new_season(self):
        self.assertEqual(postseason_team_logs(SAVE, "bos", []), [])
        self.assertEqual(postseason_team_logs(SAVE, "bos", [{"date": "2027-10-21"}]), [])


if __name__ == "__main__":
    unittest.main()
