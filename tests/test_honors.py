from __future__ import annotations

import unittest

from nba_gm_data import honors
from nba_gm_data.hall_of_fame import trophy_case
from nba_gm_data.record_book import build_record_book

TEAMS = [{"id": "team_a", "abbrev": "AAA", "conference": "East"}, {"id": "team_b", "abbrev": "BBB", "conference": "West"}]
PLAYERS = [{"id": "star", "name": "Star One", "team_id": "team_a"}, {"id": "bench", "name": "Bench Two", "team_id": "team_a"},
           {"id": "kid", "name": "Kid Three", "team_id": "team_b", "draft_year": 2027}]
CANONICAL = {"players": PLAYERS, "teams": TEAMS}
POINTS = {"star": 32, "bench": 8, "kid": 21}


def lines(day: str, game: int, team_b_points: int = 0):
    rows = []
    for player in PLAYERS:
        rows.append({
            "id": f"log-{game}-{player['id']}", "game_id": f"sim_game_2027-28-{game}", "date": day, "player_id": player["id"],
            "player_name": player["name"], "team_id": player["team_id"], "team_abbrev": player["team_id"][-1].upper() * 3,
            "points": POINTS[player["id"]], "fgm": POINTS[player["id"]] / 2, "fga": POINTS[player["id"]] - 4,
            "ftm": 2, "fta": 2, "rebounds": 5, "assists": 4, "steals": 1, "blocks": 0, "turnovers": 2, "minutes": 30,
        })
    return rows


def a_save(today: str, season: str = "2027-28", days=("2027-10-26", "2027-10-28", "2027-10-30")):
    logs = [row for game, day in enumerate(days) for row in lines(day, game)]
    return {"meta": {"season": season, "user_team_id": "team_a"}, "state": {"current_date": today},
            "player_game_logs": logs, "season_history": [], "news_items": [], "league_events": [], "generated_players": []}


class HonorTests(unittest.TestCase):
    def test_a_week_is_decided_on_the_next_monday_one_winner_a_conference(self):
        save = a_save("2027-10-31")
        self.assertEqual(honors.update(CANONICAL, save, None), [])
        save["state"]["current_date"] = "2027-11-01"
        new = honors.update(CANONICAL, save, None)
        self.assertEqual({(row["kind"], row["conference"], row["player_id"]) for row in new},
                         {("POTW", "East", "star"), ("POTW", "West", "kid")})
        east = next(row for row in new if row["conference"] == "East")
        self.assertEqual((east["date"], east["points"], east["wins"], east["losses"]), ("2027-11-01", 32.0, 3, 0))
        self.assertIn("Player of the Week (East): Star One, 32.0 points, 3-0", [item["headline"] for item in save["news_items"]])
        event = next(item for item in save["league_events"] if item["player_ids"] == ["star"])
        self.assertEqual((event["kind"], event["team_ids"]), ("honor", ["team_a"]))

    def test_deciding_again_changes_nothing(self):
        save = a_save("2027-11-01")
        honors.update(CANONICAL, save, None)
        before = (list(save[honors.KEY]["awards"]), len(save["news_items"]))
        self.assertEqual(honors.update(CANONICAL, save, None), [])
        self.assertEqual((save[honors.KEY]["awards"], len(save["news_items"])), before)

    def test_the_month_names_a_player_and_a_rookie_and_counts_in_the_trophy_case_and_record_book(self):
        save = a_save("2027-12-01", days=("2027-10-26", "2027-10-28", "2027-11-02", "2027-11-09"))
        honors.update(CANONICAL, save, None)
        kinds = {(row["kind"], row["player_id"]) for row in honors.awards(save)}
        self.assertIn(("POTM", "star"), kinds)
        self.assertIn(("ROTM", "kid"), kinds)
        star = {row["code"]: row for row in trophy_case(save, PLAYERS[0]) if row.get("count")}
        self.assertEqual(star["POTM"]["count"], 1)
        self.assertEqual(star["POTM"]["when"], ["October/November 2027"])
        self.assertEqual(star["POTM"]["label"], "Player of the Month")
        book = build_record_book(save, TEAMS)
        codes = [item["code"] for item in book["award_types"]]
        self.assertEqual(codes, ["POTM", "POTW", "ROTM"])
        weeks = [row for row in book["awards"] if row["code"] == "POTW" and row["id"] == "star"]
        self.assertEqual([row["start"] for row in weeks], sorted((row["start"] for row in weeks), reverse=True))

    def test_an_old_season_is_filled_in_without_news(self):
        save = a_save("2028-10-01", season="2028-29")
        save["season_history"] = [{"season": "2027-28"}]
        new = honors.update(CANONICAL, save, None)
        self.assertTrue(new)
        self.assertEqual((save["news_items"], save["league_events"]), ([], []))
        self.assertEqual({row["season"] for row in new}, {"2027-28"})

    def test_playoff_games_do_not_count(self):
        save = a_save("2027-11-01")
        for row in save["player_game_logs"]:
            row["game_id"] = "playoff_game_" + row["game_id"]
        self.assertEqual(honors.update(CANONICAL, save, None), [])

    def test_the_last_week_of_a_season_is_decided_once_the_playoffs_begin(self):
        save = a_save("2028-04-13", days=("2028-04-10", "2028-04-11", "2028-04-12"))
        new = honors.update(CANONICAL, save, None)
        self.assertEqual({row["kind"] for row in new}, {"POTW", "POTM", "ROTM"})
        self.assertEqual({row["date"] for row in new}, {"2028-04-13"})
        self.assertEqual({row["month"] for row in new if row["kind"] == "POTM"}, {"March/April"})

    def test_a_week_with_hardly_any_games_has_no_winner(self):
        save = a_save("2027-11-01", days=("2027-10-26",))
        self.assertEqual(honors.update(CANONICAL, save, None), [])
        self.assertIn("week:2027-10-25", save[honors.KEY]["done"])

    def test_a_player_award_goes_to_a_winner_over_a_bigger_line_on_a_losing_week(self):
        week = {"type": "week", "start": "2027-10-25", "end": "2027-10-31", "season": "2027-28", "name": ""}
        row = lambda pid, points, wins: {"player_id": pid, "team_id": "team_a", "games": 3, "wins": wins,  # noqa: E731
                                         **{key: 0.0 for key in honors.STATS}, "points": points * 3}
        totals = {"loser": row("loser", 45, 1), "winner": row("winner", 25, 2)}
        self.assertEqual([r["player_id"] for r in honors.pick_winners(week, totals, {"team_a": "East"}, set())], ["winner"])
        del totals["winner"]
        self.assertEqual([r["player_id"] for r in honors.pick_winners(week, totals, {"team_a": "East"}, set())], ["loser"])

    def test_a_recent_weekly_winner_must_clearly_beat_the_next_player(self):
        week = {"type": "week", "start": "2027-11-08", "end": "2027-11-14", "season": "2027-28", "name": ""}
        row = lambda pid, points: {"player_id": pid, "team_id": "team_a", "games": 3, "wins": 2,  # noqa: E731
                                   **{key: 0.0 for key in honors.STATS}, "points": points * 3}
        totals = {"champ": row("champ", 34), "next": row("next", 31)}
        winner = lambda past: honors.pick_winners(week, totals, {"team_a": "East"}, set(), past)[0]["player_id"]  # noqa: E731
        won = {"kind": "POTW", "season": "2027-28", "conference": "East", "start": "2027-11-01", "player_id": "champ"}
        self.assertEqual(winner([]), "champ")
        self.assertEqual(winner([won]), "next")                       # 3 points better is not enough the week after
        self.assertEqual(winner([{**won, "season": "2026-27"}]), "champ")
        totals["champ"] = row("champ", 40)
        self.assertEqual(winner([won]), "champ")                      # 9 points better is


if __name__ == "__main__":
    unittest.main()
