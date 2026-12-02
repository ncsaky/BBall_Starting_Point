"""The MVP vote (S2-MVP-INJURIES): production with efficiency, an S-shaped team credit, voter fatigue."""
import unittest

from nba_gm_data.dashboard_metrics import (
    MVP_THIRD_STRAIGHT, award_watch_payload, game_score_per_game, mvp_base_score, mvp_fatigue, mvp_streaks,
    mvp_team_credit,
)


def line(points=2100, fga=1600, fgm=760, fta=500, ftm=420, rebounds=500, assists=500, steals=80, blocks=40,
         turnovers=230, games=72):
    return {"games": games, "points": points, "fga": fga, "fgm": fgm, "fta": fta, "ftm": ftm, "rebounds": rebounds,
            "assists": assists, "steals": steals, "blocks": blocks, "turnovers": turnovers}


class MvpScoreTests(unittest.TestCase):
    def test_game_score_rewards_efficiency_not_just_volume(self):
        efficient = line(points=2100, fga=1450, fgm=760)
        chucker = line(points=2160, fga=1750, fgm=780)   # 60 more points on 300 more shots
        self.assertGreater(game_score_per_game(efficient), game_score_per_game(chucker))
        self.assertGreater(mvp_base_score(efficient, 0.6), mvp_base_score(chucker, 0.6))

    def test_team_credit_matters_against_losing_teams_and_little_among_contenders(self):
        self.assertLess(mvp_team_credit(0.75) - mvp_team_credit(0.65), 1.0)
        self.assertGreater(mvp_team_credit(0.65) - mvp_team_credit(0.44), 4.0)
        self.assertAlmostEqual(mvp_team_credit(0.55), 3.0)

    def test_star_on_a_losing_team_loses_to_a_slightly_lesser_star_on_a_contender(self):
        star = line(points=2300, fgm=820)                 # about 3 Game Score a game more
        contender = line(points=2080, fgm=750)
        self.assertGreater(game_score_per_game(star) - game_score_per_game(contender), 2.5)
        self.assertGreater(mvp_base_score(contender, 60 / 82), mvp_base_score(star, 36 / 82))
        # Among good teams the better player wins: 50 wins against 60.
        self.assertGreater(mvp_base_score(star, 50 / 82), mvp_base_score(contender, 60 / 82))

    def test_preseason_uses_the_rating_until_games_are_played(self):
        self.assertGreater(mvp_base_score({}, 0.5, 92), mvp_base_score({}, 0.5, 80))
        self.assertEqual(mvp_base_score(line(), 0.5, 99), mvp_base_score(line(), 0.5, 40))

    def test_streaks_count_straight_wins_only(self):
        save = {"league_awards": [
            {"season": "2030-31", "award": "MVP", "player_id": "luka", "game_score": 24.0},
            {"season": "2031-32", "award": "MVP", "player_id": "luka", "game_score": 23.0},
            {"season": "2029-30", "award": "MVP", "player_id": "shai"},
            {"season": "2031-32", "award": "ALL_NBA_1", "player_id": "shai"},
        ]}
        self.assertEqual(mvp_streaks(save, "2032-33"), {"luka": (2, 23.0)})
        self.assertEqual(mvp_streaks(save, "2031-32"), {"luka": (1, 24.0)})
        self.assertEqual(mvp_streaks(save, "2033-34"), {})

    def test_voter_fatigue_for_a_declined_defending_mvp_and_a_third_straight(self):
        now = line()
        current = game_score_per_game(now)
        self.assertEqual(mvp_fatigue(now, 0, None), 0.0)
        self.assertEqual(mvp_fatigue(now, 1, current - 1.0), 0.0)                 # better than his MVP season
        self.assertAlmostEqual(mvp_fatigue(now, 1, current + 4.0), 2.0)            # half of a 4-point drop
        self.assertAlmostEqual(mvp_fatigue(now, 2, current), MVP_THIRD_STRAIGHT)
        self.assertEqual(mvp_fatigue({"games": 0}, 2, current), 0.0)

    def test_award_watch_applies_the_same_fatigue(self):
        stats = {"a": line(), "b": line(points=2060, fgm=745)}
        save = {"meta": {"season": "2032-33"}, "player_season_stats": stats,
                "team_records": {"was": {"wins": 30, "losses": 12}},
                "league_awards": [{"season": "2030-31", "award": "MVP", "player_id": "a"},
                                  {"season": "2031-32", "award": "MVP", "player_id": "a"}]}
        rows = [{"player_id": pid, "player_name": pid, "team_id": "was", "team_abbrev": "WAS", "headshot_url": None,
                 "rookie": False, "values": {"overall": 80}} for pid in ("a", "b")]
        order = [row["player_id"] for row in award_watch_payload(rows, save)["MVP"]]
        self.assertEqual(order, ["b", "a"])
        save["league_awards"] = []
        self.assertEqual([row["player_id"] for row in award_watch_payload(rows, save)["MVP"]], ["a", "b"])


if __name__ == "__main__":
    unittest.main()
