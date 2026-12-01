"""The record book (RECORD-BOOK): champions, awards, franchise records, league records and the user's résumé, read
from a save's finished seasons."""

from __future__ import annotations

import tempfile
import unittest
from copy import deepcopy
from pathlib import Path

from nba_gm_data.record_book import build_record_book, finished_seasons, live_season_finished, playoff_results

TEAMS = [
    {"id": "team_aaa", "abbrev": "BOS", "name": "Boston Celtics", "conference": "East"},
    {"id": "team_bbb", "abbrev": "NYK", "name": "New York Knicks", "conference": "East"},
    {"id": "team_ccc", "abbrev": "LAL", "name": "Los Angeles Lakers", "conference": "West"},
    {"id": "team_ddd", "abbrev": "DEN", "name": "Denver Nuggets", "conference": "West"},
]
# ESPN schedule ids for the abbreviations above (research.ESPN_TEAM_ID_TO_ABBREV).
ESPN = {"team_aaa": "2", "team_bbb": "18", "team_ccc": "13", "team_ddd": "7"}


def record(team_id: str, wins: int, losses: int) -> dict:
    abbrev = next(team["abbrev"] for team in TEAMS if team["id"] == team_id)
    return {"team_id": team_id, "team_abbrev": abbrev, "wins": wins, "losses": losses}


def stats(player_id: str, name: str, team_id: str, games: int, points: int, rebounds: int, assists: int, *, abbrevs=None, game_ids=None) -> dict:
    abbrev = next(team["abbrev"] for team in TEAMS if team["id"] == team_id)
    return {
        "player_id": player_id, "player_name": name, "team_id": team_id, "team_abbrev": abbrev,
        "team_abbrevs": abbrevs or [abbrev], "games": games, "points": float(points), "rebounds": float(rebounds),
        "assists": float(assists), "steals": 50.0, "blocks": 20.0, "fg3m": 80.0, "game_ids": game_ids or [],
    }


def playoffs(year: str, champion: str, runner_up: str, east_semi_loser: str, west_semi_loser: str, wins: tuple[int, int]) -> dict:
    return {
        "status": "completed", "round": "champion", "year": year, "champion_team_id": champion,
        "locked_seeds": {"East": {"1": "team_aaa", "2": "team_bbb"}, "West": {"1": "team_ccc", "2": "team_ddd"}},
        "play_in": {},
        "series": [
            {"round": "conference_finals", "conference": "East", "team_ids": ["team_aaa", "team_bbb"],
             "winner_team_id": champion if champion in ("team_aaa", "team_bbb") else runner_up, "status": "completed"},
            {"round": "conference_finals", "conference": "West", "team_ids": ["team_ccc", "team_ddd"],
             "winner_team_id": champion if champion in ("team_ccc", "team_ddd") else runner_up, "status": "completed"},
            {"round": "finals", "conference": "Finals", "team_ids": [champion, runner_up], "winner_team_id": champion,
             "status": "completed", "wins": {champion: wins[0], runner_up: wins[1]}},
        ],
    }


def award(season: str, code: str, label: str, player_id: str | None, name: str, team_id: str, **extra) -> dict:
    abbrev = next(team["abbrev"] for team in TEAMS if team["id"] == team_id)
    row = {"season": season, "award": code, "label": label, "team_id": team_id, "team_abbrev": abbrev, **extra}
    if player_id:
        row.update(player_id=player_id, player_name=name, stat_line={"pts": 30.1, "reb": 8.0, "ast": 6.2, "gp": 80})
    else:
        row["player_id"] = None
    return row


def two_season_save() -> dict:
    """A save in its third season with two fake finished seasons in its history. The user runs BOS (team_aaa)."""
    games = [
        {"externalGameId": f"g{index}", "phase": "regular", "homeTeamId": ESPN[home], "awayTeamId": ESPN[away]}
        for index, (home, away) in enumerate([("team_aaa", "team_ccc")] * 6 + [("team_bbb", "team_ddd")] * 4)
    ]
    season_one = {
        "season": "2026-27",
        "team_records": {"team_aaa": record("team_aaa", 60, 22), "team_bbb": record("team_bbb", 50, 32),
                         "team_ccc": record("team_ccc", 55, 27), "team_ddd": record("team_ddd", 20, 62)},
        "player_season_stats": {
            "p_star": stats("p_star", "Ada Star", "team_aaa", 80, 2400, 500, 600),
            "p_big": stats("p_big", "Bo Big", "team_ccc", 78, 1500, 1000, 200),
            "p_low": stats("p_low", "Cy Bench", "team_ddd", 20, 100, 40, 10),
            # Traded from LAL to NYK: six games with LAL (team_ccc), four with NYK (team_bbb).
            "p_moved": stats("p_moved", "Dee Moved", "team_bbb", 10, 300, 100, 50, abbrevs=["LAL", "NYK"],
                             game_ids=[f"g{index}" for index in range(10)]),
        },
        "playoff_state": playoffs("2027", "team_aaa", "team_ccc", "team_bbb", "team_ddd", (4, 2)),
        "finals_mvp": {"player_id": "p_star", "player_name": "Ada Star", "team_id": "team_aaa", "team_abbrev": "BOS"},
        "awards": [
            award("2026-27", "MVP", "Most Valuable Player", "p_star", "Ada Star", "team_aaa"),
            award("2026-27", "ALL_NBA_1", "All-NBA First Team", "p_star", "Ada Star", "team_aaa"),
            award("2026-27", "ALL_NBA_1", "All-NBA First Team", "p_big", "Bo Big", "team_ccc"),
            award("2026-27", "ALL_NBA_2", "All-NBA Second Team", "p_moved", "Dee Moved", "team_bbb"),
        ],
    }
    season_two = {
        "season": "2027-28",
        "team_records": {"team_aaa": record("team_aaa", 30, 52), "team_bbb": record("team_bbb", 58, 24),
                         "team_ccc": record("team_ccc", 66, 16), "team_ddd": record("team_ddd", 40, 42)},
        "player_season_stats": {
            "p_star": stats("p_star", "Ada Star", "team_aaa", 70, 2000, 450, 500),
            "p_big": stats("p_big", "Bo Big", "team_ccc", 82, 2600, 1100, 250),
        },
        "playoff_state": playoffs("2028", "team_ccc", "team_bbb", "team_aaa", "team_ddd", (4, 3)),
        "finals_mvp": {"player_id": "p_big", "player_name": "Bo Big", "team_id": "team_ccc", "team_abbrev": "LAL"},
        "awards": [
            award("2027-28", "MVP", "Most Valuable Player", "p_big", "Bo Big", "team_ccc"),
            award("2027-28", "FMVP", "Finals MVP", "p_big", "Bo Big", "team_ccc"),
            # The coming Coach of the Year names a coach, not a player.
            award("2027-28", "COY", "Coach of the Year", None, "", "team_aaa", coach_id="coach_1", coach_name="Cal Coach"),
            award("2027-28", "ALL_DEF_1", "All-Defensive First Team", "p_star", "Ada Star", "team_aaa"),
        ],
    }
    return {
        "meta": {"season": "2028-29", "user_team_id": "team_aaa", "user_team_abbrev": "BOS"},
        "state": {"current_date": "2028-11-01", "phase": "regular_season"},
        "season_history": [season_one, season_two],
        "season_schedules": {"2026-27": {"games": games}},
        "league_awards": season_one["awards"] + season_two["awards"],
        "playoff_state": {},
        "team_records": {},
        "player_season_stats": {},
    }


class RecordBookTests(unittest.TestCase):
    def setUp(self):
        self.save = two_season_save()
        self.book = build_record_book(self.save, TEAMS)

    def franchise(self, abbrev: str) -> dict:
        return next(row for row in self.book["franchises"] if row["team"]["abbrev"] == abbrev)

    def test_champions_and_finals_by_season(self):
        champions = self.book["champions"]
        self.assertEqual([row["season"] for row in champions], ["2027-28", "2026-27"])
        latest, first = champions
        self.assertEqual((latest["champion"]["abbrev"], latest["runner_up"]["abbrev"], latest["series"]), ("LAL", "NYK", "4–3"))
        self.assertEqual((latest["wins"], latest["losses"]), (66, 16))
        self.assertEqual(latest["finals_mvp"]["name"], "Bo Big")
        # The first season's awards list has no Finals MVP; it comes from the season's own record.
        self.assertEqual((first["champion"]["abbrev"], first["series"], first["finals_mvp"]["name"]), ("BOS", "4–2", "Ada Star"))
        self.assertEqual([(row["team"]["abbrev"], row["titles"]) for row in self.book["titles"]], [("BOS", 1), ("LAL", 1)])

    def test_awards_are_generic_over_codes_including_a_coach(self):
        types = [row["code"] for row in self.book["award_types"]]
        self.assertEqual(types, ["MVP", "FMVP", "COY", "ALL_NBA", "ALL_DEF"])
        coach = next(row for row in self.book["awards"] if row["code"] == "COY")
        self.assertEqual((coach["kind"], coach["name"], coach["id"], coach["team"]["abbrev"]), ("coach", "Cal Coach", "coach_1", "BOS"))
        all_nba = [(row["season"], row["team_rank"], row["name"]) for row in self.book["awards"] if row["group"] == "ALL_NBA"]
        self.assertIn(("2026-27", "First", "Ada Star"), all_nba)
        self.assertIn(("2026-27", "Second", "Dee Moved"), all_nba)
        fmvp = [row["name"] for row in self.book["awards"] if row["code"] == "FMVP"]
        self.assertEqual(sorted(fmvp), ["Ada Star", "Bo Big"])

    def test_unknown_award_codes_still_appear(self):
        self.save["season_history"][1]["awards"].append(award("2027-28", "CLUTCH", "Clutch Player of the Year", "p_star", "Ada Star", "team_aaa"))
        book = build_record_book(self.save, TEAMS)
        self.assertEqual(book["award_types"][-1]["code"], "CLUTCH")
        self.assertEqual(book["award_types"][-1]["label"], "Clutch Player of the Year")

    def test_franchise_records(self):
        boston = self.franchise("BOS")
        self.assertEqual((boston["titles"], boston["finals"], boston["playoffs"]), (1, 1, 2))
        self.assertEqual((boston["best"]["season"], boston["best"]["wins"]), ("2026-27", 60))
        self.assertEqual((boston["worst"]["season"], boston["worst"]["wins"]), ("2027-28", 30))
        self.assertEqual([row["result"] for row in boston["seasons"]], ["Lost in conference finals", "Won title"])
        career = {row["name"]: row for row in boston["career_leaders"]}
        self.assertEqual((career["Ada Star"]["points"], career["Ada Star"]["games"], career["Ada Star"]["seasons"]), (4400, 150, 2))
        singles = [(row["season"], row["points"]) for row in boston["season_leaders"]]
        self.assertEqual(singles, [("2026-27", 2400), ("2027-28", 2000)])
        denver = self.franchise("DEN")
        self.assertEqual((denver["titles"], denver["playoffs"]), (0, 2))
        self.assertEqual(self.franchise("LAL")["best"]["wins"], 66)

    def test_a_traded_players_season_is_shared_by_games(self):
        lakers = {row["name"]: row for row in self.franchise("LAL")["career_leaders"]}
        knicks = {row["name"]: row for row in self.franchise("NYK")["career_leaders"]}
        self.assertEqual((lakers["Dee Moved"]["games"], lakers["Dee Moved"]["points"]), (6, 180))
        self.assertEqual((knicks["Dee Moved"]["games"], knicks["Dee Moved"]["points"]), (4, 120))
        # A split season is never one team's single-season record.
        for abbrev in ("LAL", "NYK"):
            self.assertNotIn("Dee Moved", [row["name"] for row in self.franchise(abbrev)["season_leaders"]])

    def test_league_single_season_records(self):
        rows = self.book["league"]["player_seasons"]
        self.assertEqual((rows[0]["name"], rows[0]["season"], rows[0]["points"]), ("Bo Big", "2027-28", round(2600 / 82, 1)))
        # Twenty games of an 82-game season do not qualify for a per-game record.
        self.assertNotIn("Cy Bench", [row["name"] for row in rows])
        best = self.book["league"]["best_teams"][0]
        worst = self.book["league"]["worst_teams"][0]
        self.assertEqual((best["team"]["abbrev"], best["season"], best["wins"]), ("LAL", "2027-28", 66))
        self.assertEqual((worst["team"]["abbrev"], worst["season"], worst["wins"]), ("DEN", "2026-27", 20))

    def test_the_users_resume(self):
        resume = self.book["resume"]
        self.assertEqual(resume["team"]["abbrev"], "BOS")
        self.assertEqual(resume["totals"], {"seasons": 2, "wins": 90, "losses": 74, "win_pct": round(90 / 164, 3),
                                            "playoffs": 2, "finals": 1, "titles": 1})
        awards = [(row["season"], row["code"], row["name"]) for row in resume["awards"]]
        self.assertEqual(awards, [("2027-28", "COY", "Cal Coach"), ("2027-28", "ALL_DEF_1", "Ada Star"),
                                  ("2026-27", "MVP", "Ada Star"), ("2026-27", "FMVP", "Ada Star"), ("2026-27", "ALL_NBA_1", "Ada Star")])

    def test_a_new_save_has_an_empty_book(self):
        save = {"meta": {"season": "2026-27", "user_team_id": "team_aaa"}, "season_history": [], "league_awards": [],
                "playoff_state": {}, "team_records": {"team_aaa": record("team_aaa", 3, 1)}, "player_season_stats": {}}
        book = build_record_book(save, TEAMS)
        self.assertEqual((book["seasons"], book["champions"], book["awards"], book["titles"]), ([], [], [], []))
        self.assertEqual(book["league"], {"player_seasons": [], "best_teams": [], "worst_teams": []})
        self.assertEqual(book["resume"]["totals"]["seasons"], 0)
        self.assertTrue(all(not row["seasons"] and row["best"] is None and not row["career_leaders"] for row in book["franchises"]))

    def test_the_live_season_counts_once_its_finals_are_over(self):
        save = two_season_save()
        third = deepcopy(save["season_history"][1])
        save["season_history"] = save["season_history"][:1]
        save["meta"]["season"] = "2027-28"
        save.update(team_records=third["team_records"], player_season_stats=third["player_season_stats"],
                    finals_mvp=third["finals_mvp"])
        save["playoff_state"] = {**third["playoff_state"], "status": "in_progress", "champion_team_id": None}
        self.assertFalse(live_season_finished(save))
        self.assertEqual([row["season"] for row in finished_seasons(save)], ["2026-27"])
        save["playoff_state"] = third["playoff_state"]
        self.assertTrue(live_season_finished(save))
        book = build_record_book(save, TEAMS)
        self.assertEqual(book["seasons"], ["2026-27", "2027-28"])
        self.assertEqual(book["champions"][0]["champion"]["abbrev"], "LAL")
        self.assertIn("COY", [row["code"] for row in book["award_types"]])

    def test_archived_seasons_are_read_back(self):
        from nba_gm_data.season_archive import archive_finished_seasons

        save = two_season_save()
        expected = build_record_book(save, TEAMS)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "league.json"
            moved = archive_finished_seasons(path, save)
            self.assertTrue(moved)
            self.assertNotIn("playoff_state", save["season_history"][0])
            book = build_record_book(save, TEAMS, path)
        self.assertEqual(book["champions"], expected["champions"])
        self.assertEqual(book["franchises"], expected["franchises"])

    def test_playoff_results_cover_the_play_in(self):
        state = {"locked_seeds": {"East": {"1": "team_aaa"}},
                 "play_in": {"East": {"teams": {"7": "team_bbb", "8": "team_ddd"}, "seed_8_team_id": "team_bbb"}},
                 "series": [{"round": "first_round", "team_ids": ["team_aaa", "team_bbb"], "winner_team_id": "team_aaa"}]}
        results = playoff_results(state)
        self.assertEqual(results["team_bbb"], {"rank": 2, "result": "Lost in first round", "seed": 8})
        self.assertEqual(results["team_ddd"], {"rank": 1, "result": "Out in play-in", "seed": None})
        self.assertEqual(results["team_aaa"]["seed"], 1)


class RecordBookActionTests(unittest.TestCase):
    def test_a_new_league_save_serves_an_empty_book(self):
        from nba_gm_data import save as sv
        from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical

        root = Path(__file__).resolve().parents[1]
        canonical = load_app_canonical(root)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "league.json"
            sv.create_league_save(root, canonical, "TOR", path, seed=11)
            book = dispatch_app_action("record_book", {"save_path": str(path)}, root=root, save_dir=folder, canonical=canonical)
        self.assertEqual((book["seasons"], book["champions"], book["awards"]), ([], [], []))
        self.assertEqual(len(book["franchises"]), 30)
        self.assertEqual(book["resume"]["team"]["abbrev"], "TOR")
        # HALL-OF-FAME: the Hall of Fame view rides along, empty in a new save.
        self.assertEqual((book["hall_of_fame"]["classes"], book["hall_of_fame"]["send_offs"]), ([], []))


if __name__ == "__main__":
    unittest.main()
