"""The recap shown when a sim step ends (sim_recap.py): which stretches get one and what each slide reports."""
import unittest
from datetime import date, timedelta

from nba_gm_data.sim_recap import build_sim_recap, game_score, recap_eligible

TEAMS = [{"id": "team_usr", "abbrev": "USR", "name": "Users", "conference": "East"},
         {"id": "team_opp", "abbrev": "OPP", "name": "Others", "conference": "East"}]


def day(offset: int) -> str:
    return (date(2026, 11, 1) + timedelta(days=offset)).isoformat()


class League:
    """A two-team save built one game at a time. Every game is USR against OPP."""

    def __init__(self):
        self.players = [{"id": "p_star", "name": "Star", "team_id": "team_usr", "headshot_url": "star.png"},
                        {"id": "p_rookie", "name": "Rookie", "team_id": "team_opp"},
                        {"id": "p_vet", "name": "Veteran Without Seasons", "team_id": "team_opp"}]
        self.save = {"meta": {"season": "2026-27", "user_team_id": "team_usr"}, "season_history": [],
                     "team_game_logs": [], "player_game_logs": [], "player_season_stats": {},
                     "generated_players": [{"id": "p_star"}, {"id": "p_rookie"}, {"id": "p_vet"}],
                     "team_records": {team["id"]: {"wins": 0, "losses": 0, "points_for": 0, "points_against": 0}
                                      for team in TEAMS}}

    @property
    def active(self):
        return {"teams": TEAMS, "players": self.players}

    def game(self, offset: int, usr: int, opp: int, lines: dict[str, dict] | None = None):
        game_id = f"g{offset}"
        for team, other, points, against in (("team_usr", "team_opp", usr, opp), ("team_opp", "team_usr", opp, usr)):
            won = points > against
            self.save["team_game_logs"].append({"id": f"{game_id}:{team}", "game_id": game_id, "date": day(offset),
                                                "team_id": team, "opponent_team_id": other, "is_home": team == "team_usr",
                                                "points": points, "opponent_points": against, "result": "W" if won else "L"})
            record = self.save["team_records"][team]
            record["wins" if won else "losses"] += 1
            record["points_for"] += points
            record["points_against"] += against
        for player_id, stats in (lines or {}).items():
            team = next(p["team_id"] for p in self.players if p["id"] == player_id)
            row = {"id": f"{game_id}:{player_id}", "game_id": game_id, "date": day(offset), "player_id": player_id,
                   "team_id": team, "minutes": 30, "points": 0, "rebounds": 0, "assists": 0, "steals": 0, "blocks": 0,
                   "turnovers": 0, "fg3m": 0, "fgm": 0, "fga": 0, **stats}
            self.save["player_game_logs"].append(row)
            totals = self.save["player_season_stats"].setdefault(player_id, {"games": 0})
            totals["games"] += 1
            for key, value in row.items():
                if key in ("points", "rebounds", "assists", "steals", "blocks", "fg3m", "minutes"):
                    totals[key] = totals.get(key, 0) + value

    def recap(self, first: int, last: int):
        return build_sim_recap(self.active, self.save, None, day(first), day(last))


def slide(recap, key):
    return next((item for item in recap["slides"] if item["key"] == key), None)


def season_of_ten(league: League, **star):
    for index in range(10):
        league.game(index, 110, 100, {"p_star": {"points": 20, "rebounds": 5, "assists": 5, **star},
                                      "p_rookie": {"points": 8 + index, "rebounds": 3, "assists": 2}})


class EligibilityTests(unittest.TestCase):
    def test_one_day_or_one_game_has_no_recap(self):
        league = League()
        season_of_ten(league)
        self.assertFalse(recap_eligible(league.save, day(8), day(9)))
        self.assertIsNone(league.recap(8, 9))

    def test_two_of_your_games_make_a_stretch_and_the_start_day_is_not_counted(self):
        league = League()
        season_of_ten(league)
        self.assertTrue(recap_eligible(league.save, day(7), day(9)))
        recap = league.recap(7, 9)
        self.assertEqual((recap["from_date"], recap["through_date"]), (day(8), day(9)))
        self.assertEqual(slide(recap, "stretch_team")["wins"], 2)

    def test_no_games_means_no_recap(self):
        league = League()
        season_of_ten(league)
        self.assertIsNone(league.recap(20, 27))


class TeamAndStarTests(unittest.TestCase):
    def test_your_record_and_players_cover_only_the_stretch(self):
        league = League()
        season_of_ten(league)
        league.game(10, 90, 120, {"p_star": {"points": 40, "rebounds": 4, "assists": 4}})
        league.game(11, 99, 101, {"p_star": {"points": 30, "rebounds": 6, "assists": 6}})
        recap = league.recap(9, 11)
        team = slide(recap, "stretch_team")
        self.assertEqual((team["wins"], team["losses"], team["season_wins"], team["season_losses"]), (0, 2, 10, 2))
        self.assertEqual([game["result"] for game in team["games"]], ["L", "L"])
        star = team["players"][0]
        self.assertEqual((star["id"], star["games"], star["points"], star["points_before"]), ("p_star", 2, 35.0, 20.0))
        self.assertEqual(star["headshot_url"], "star.png")

    def test_your_best_games_and_injuries_are_yours_only(self):
        league = League()
        season_of_ten(league)
        league.game(10, 90, 120, {"p_star": {"points": 40}, "p_rookie": {"points": 50}})
        league.game(11, 99, 101, {"p_star": {"points": 30}})
        league.save["injury_events"] = [
            {"player_id": "p_star", "team_id": "team_usr", "start_date": day(11), "return_date": day(20), "diagnosis": "ankle sprain", "expected_games_missed": 4},
            {"player_id": "p_star", "team_id": "team_usr", "start_date": day(1), "return_date": day(10), "diagnosis": "illness"},
            {"player_id": "p_star", "team_id": "team_usr", "start_date": day(1), "return_date": day(3), "diagnosis": "old"},
            {"player_id": "p_rookie", "team_id": "team_opp", "start_date": day(10), "return_date": day(20), "diagnosis": "theirs"},
        ]
        recap = league.recap(9, 11)
        best = slide(recap, "stretch_team")["best_games"]
        self.assertEqual([(row["id"], row["points"]) for row in best], [("p_star", 40)])
        injuries = slide(recap, "stretch_injuries")["rows"]
        self.assertEqual([(row["status"], row["diagnosis"]) for row in injuries], [("new", "ankle sprain"), ("back", "illness")])

    def test_standings_move_is_reported_from_the_start_of_the_stretch(self):
        league = League()
        league.game(0, 100, 90)
        for index in range(1, 4):
            league.game(index, 80, 100)
        team = slide(league.recap(0, 3), "stretch_team")
        self.assertEqual((team["place_before"], team["place"]), (1, 2))

    def test_best_games_use_the_player_pages_game_score(self):
        league = League()
        season_of_ten(league)
        league.game(10, 90, 120, {"p_star": {"points": 12}, "p_rookie": {"points": 44, "rebounds": 9, "assists": 3}})
        league.game(11, 99, 101, {"p_star": {"points": 25}, "p_rookie": {"points": 10}})
        stars = slide(league.recap(9, 11), "stretch_stars")["rows"]
        self.assertEqual([row["id"] for row in stars], ["p_rookie", "p_star"])
        self.assertEqual(stars[0]["points"], 44)
        self.assertEqual(stars[0]["game_score"], game_score({"points": 44, "rebounds": 9, "assists": 3}))
        self.assertTrue(stars[1]["user"])


class HighTests(unittest.TestCase):
    def test_a_career_high_is_claimed_when_every_game_he_played_is_in_the_save(self):
        league = League()
        season_of_ten(league)
        league.game(10, 90, 120, {"p_rookie": {"points": 31}})
        league.game(11, 99, 101, {"p_rookie": {"points": 12}})
        row = slide(league.recap(9, 11), "stretch_highs")["rows"][0]
        self.assertEqual((row["id"], row["kind"], row["value"], row["previous"]), ("p_rookie", "career", 31, 17))
        self.assertEqual(row["history"][-1], 31)

    def test_a_player_with_older_seasons_gets_a_season_high_only(self):
        league = League()
        season_of_ten(league)
        # Season 2024-25 is older than the box scores the save keeps.
        league.save["season_history"] = [{"season": "2024-25", "player_season_stats": {"p_rookie": {"games": 60}}}]
        league.game(10, 90, 120, {"p_rookie": {"points": 33}})
        league.game(11, 99, 101, {"p_rookie": {"points": 12}})
        row = slide(league.recap(9, 11), "stretch_highs")["rows"][0]
        self.assertEqual((row["kind"], row["value"]), ("season", 33))

    def test_a_new_best_needs_earlier_games_to_beat(self):
        league = League()
        league.game(0, 100, 90, {"p_rookie": {"points": 8}})
        league.game(1, 100, 90, {"p_rookie": {"points": 40}})
        self.assertIsNone(slide(league.recap(-1, 1), "stretch_highs"))


class StreakAndMilestoneTests(unittest.TestCase):
    def test_team_streaks_and_scoring_runs_end_on_the_last_day(self):
        league = League()
        league.game(0, 90, 100, {"p_star": {"points": 10}})
        for index in range(1, 6):
            league.game(index, 120, 100, {"p_star": {"points": 31 + index}})
        streaks = slide(league.recap(2, 5), "stretch_streaks")
        mine = streaks["teams"][0]
        self.assertEqual((mine["team"]["abbrev"], mine["result"], mine["length"], mine["user"]), ("USR", "W", 5, True))
        self.assertEqual(streaks["teams"][1]["result"], "L")   # the other side of a five-game run
        scorer = streaks["players"][0]
        self.assertEqual((scorer["id"], scorer["threshold"], scorer["length"]), ("p_star", 30, 5))
        self.assertEqual(scorer["values"], [32, 33, 34, 35, 36])

    def test_a_broken_run_is_not_reported(self):
        league = League()
        for index in range(4):
            league.game(index, 120, 100, {"p_star": {"points": 35}})
        league.game(4, 90, 100, {"p_star": {"points": 5}})
        streaks = slide(league.recap(1, 4), "stretch_streaks")
        self.assertFalse([row for row in (streaks or {}).get("players", [])])
        self.assertFalse([row for row in (streaks or {}).get("teams", []) if row["user"]])

    def test_career_milestone_counts_earlier_seasons_and_is_dated_to_the_game(self):
        league = League()
        league.save["season_history"] = [{"season": "2025-26", "player_season_stats": {"p_star": {"games": 70, "points": 4970}}}]
        league.game(0, 100, 90, {"p_star": {"points": 20}})
        league.game(1, 100, 90, {"p_star": {"points": 15}})   # 5,005: crosses 5,000 here
        league.game(2, 100, 90, {"p_star": {"points": 22}})
        row = slide(league.recap(0, 2), "stretch_milestones")["milestones"][0]
        self.assertEqual((row["step"], row["total"], row["label"], row["game"]["date"]), (5000, 5027, "points", day(1)))

    def test_a_threshold_already_passed_is_not_news(self):
        league = League()
        league.save["season_history"] = [{"season": "2025-26", "player_season_stats": {"p_star": {"games": 70, "points": 5100}}}]
        league.game(0, 100, 90, {"p_star": {"points": 20}})
        league.game(1, 100, 90, {"p_star": {"points": 15}})
        self.assertIsNone(slide(league.recap(-1, 1), "stretch_milestones"))

    def test_triple_doubles_are_counted_for_the_stretch_and_the_season(self):
        league = League()
        big = {"points": 12, "rebounds": 11, "assists": 10}
        league.game(0, 100, 90, {"p_star": big})
        league.game(1, 100, 90, {"p_star": {"points": 30}})
        league.game(2, 100, 90, {"p_star": big})
        row = slide(league.recap(0, 2), "stretch_milestones")["triple_doubles"][0]
        self.assertEqual((row["id"], row["count"], row["season_count"], row["rebounds"]), ("p_star", 1, 2, 11))

    def test_building_a_recap_changes_nothing(self):
        from copy import deepcopy
        league = League()
        season_of_ten(league)
        before = deepcopy(league.save)
        self.assertIsNotNone(league.recap(2, 9))
        self.assertEqual(league.save, before)


if __name__ == "__main__":
    unittest.main()
