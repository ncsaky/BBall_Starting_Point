"""MISSING-AWARDS: Coach of the Year, All-Defensive teams and All-Rookie teams are decided with the other season
awards, stored in the save, and shown on the year-end recap and the next preseason's award winners."""
from __future__ import annotations

import tempfile
import unittest
from copy import deepcopy
from pathlib import Path

from nba_gm_data.app_actions import load_app_canonical
from nba_gm_data.save import (
    AWARD_CRITERIA,
    AWARD_LABELS,
    already_a_star,
    award_base_code,
    canonical_with_save,
    create_league_save,
    generate_league_awards,
    is_rookie_for_awards,
    previous_season_wins,
)
from nba_gm_data.season_slides import (
    AWARD_ORDER,
    award_detail,
    build_year_end_recap,
)

ROOT = Path(__file__).resolve().parents[1]
SEASON = "2026-27"


def season_line(games=75, minutes=2400.0, points=1200, rebounds=400, assists=250, steals=70, blocks=40, team_id="team_gsw"):
    return {"games": games, "minutes": minutes, "points": points, "rebounds": rebounds, "assists": assists, "steals": steals,
            "blocks": blocks, "turnovers": 100, "team_id": team_id, "games_20_min": games, "games_15_min": 0,
            "games_top_minutes": games, "games_bench": 0}


class MissingAwardsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)
        cls.tmp = tempfile.TemporaryDirectory()
        cls.base = create_league_save(ROOT, cls.canonical, "GSW", Path(cls.tmp.name) / "awards.json", seed=31)
        cls.active = canonical_with_save(cls.canonical, cls.base)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def player(self, name):
        return next(p for p in self.canonical["players"] if p["normalized_name"] == name)

    def run_awards(self, save):
        save.setdefault("league_awards", [])
        save["league_awards"] = [row for row in save["league_awards"] if row.get("season") != SEASON]
        return generate_league_awards(self.canonical, save, SEASON, seed=7)

    def test_all_defense_is_ten_eligible_players_with_bigs_and_perimeter_stoppers(self):
        names = ["rudy gobert", "chet holmgren", "evan mobley", "jarrett allen", "jaren jackson jr", "bam adebayo",
                 "dyson daniels", "amen thompson", "ausar thompson", "luguentz dort", "toumani camara", "derrick white",
                 "draymond green", "alex caruso", "jalen suggs", "trae young"]
        save = deepcopy(self.base)
        stats = {}
        for name in names:
            player = self.player(name)
            stats[player["id"]] = season_line(team_id=player["team_id"], steals=110 if player.get("position") in {"PG", "SG", "SF"} else 60,
                                              blocks=150 if player.get("position") == "C" else 40)
        wemby = self.player("victor wembanyama")
        # The best defender in the league, but 63 games: the 65-game rule keeps him off.
        stats[wemby["id"]] = season_line(games=63, blocks=240, team_id=wemby["team_id"])
        save["player_season_stats"] = stats
        awards = self.run_awards(save)
        first = sorted((row for row in awards if row["award"] == "ALL_DEF_1"), key=lambda row: row["vote_rank"])
        second = sorted((row for row in awards if row["award"] == "ALL_DEF_2"), key=lambda row: row["vote_rank"])
        self.assertEqual((len(first), len(second)), (5, 5))
        self.assertEqual([row["vote_rank"] for row in first + second], list(range(1, 11)))
        chosen = {row["player_id"] for row in first + second}
        self.assertNotIn(wemby["id"], chosen)
        self.assertNotIn(self.player("trae young")["id"], chosen)
        dpoy = next(row for row in awards if row["award"] == "DPOY")
        self.assertIn(dpoy["player_id"], {row["player_id"] for row in first})
        positions = {p["id"]: p.get("position") for p in self.active["players"]}
        bigs = sum(positions.get(pid) in {"C", "PF"} for pid in chosen)
        self.assertTrue(3 <= bigs <= 7, f"position mix: {bigs} bigs of 10")
        self.assertIn(self.player("dyson daniels")["id"], chosen)
        self.assertTrue(all(row["criteria"] == AWARD_CRITERIA["ALL_DEF"] for row in first + second))
        self.assertEqual(award_base_code("ALL_DEF_2"), "ALL_DEF")
        self.assertEqual(award_base_code("ALL_ROOKIE_1"), "ALL_ROOKIE")
        self.assertEqual(award_base_code("MVP"), "MVP")

    def test_dpoy_always_makes_the_first_team(self):
        save = deepcopy(self.base)
        names = ["rudy gobert", "dyson daniels", "amen thompson", "ausar thompson", "luguentz dort", "toumani camara",
                 "derrick white", "alex caruso", "jalen suggs", "evan mobley"]
        stats = {self.player(name)["id"]: season_line(team_id=self.player(name)["team_id"]) for name in names}
        save["player_season_stats"] = stats
        awards = self.run_awards(save)
        dpoy = next(row for row in awards if row["award"] == "DPOY")
        self.assertIn(dpoy["player_id"], {row["player_id"] for row in awards if row["award"] == "ALL_DEF_1"})

    def test_all_rookie_is_rookies_only_led_by_the_rookie_of_the_year(self):
        save = deepcopy(self.base)
        rookies = [p for p in self.active["players"] if p.get("team_id") and is_rookie_for_awards(p, SEASON, save)]
        self.assertGreaterEqual(len(rookies), 12)
        stats = {}
        for index, rookie in enumerate(rookies[:12]):
            stats[rookie["id"]] = season_line(games=70, minutes=1800 + 30 * index, points=700 + 40 * index, team_id=rookie["team_id"])
        # Too few games for the rookie teams (35 games and 650 minutes, as for Rookie of the Year).
        short = rookies[12]
        stats[short["id"]] = season_line(games=30, points=900, team_id=short["team_id"])
        veteran = self.player("stephen curry")
        stats[veteran["id"]] = season_line(points=2000, team_id=veteran["team_id"])
        save["player_season_stats"] = stats
        awards = self.run_awards(save)
        rookie_rows = sorted((row for row in awards if row["award"].startswith("ALL_ROOKIE")), key=lambda row: row["vote_rank"])
        self.assertEqual(len(rookie_rows), 10)
        self.assertEqual([row["award"] for row in rookie_rows], ["ALL_ROOKIE_1"] * 5 + ["ALL_ROOKIE_2"] * 5)
        chosen = {row["player_id"] for row in rookie_rows}
        self.assertTrue(chosen <= {rookie["id"] for rookie in rookies[:12]})
        self.assertNotIn(short["id"], chosen)
        self.assertNotIn(veteran["id"], chosen)
        roty = next(row for row in awards if row["award"] == "ROTY")
        self.assertEqual(rookie_rows[0]["player_id"], roty["player_id"])

    def coach_save(self, wins_by_abbrev, expected_by_abbrev):
        save = deepcopy(self.base)
        teams = {team["abbrev"]: team["id"] for team in self.active["teams"]}
        save["team_records"] = {team_id: {"wins": 41, "losses": 41} for team_id in teams.values()}
        for abbrev, wins in wins_by_abbrev.items():
            save["team_records"][teams[abbrev]] = {"wins": wins, "losses": 82 - wins}
        save["staff_preseason_expectations"] = {SEASON: {team_id: 0.5 for team_id in teams.values()}}
        for abbrev, expected in expected_by_abbrev.items():
            save["staff_preseason_expectations"][SEASON][teams[abbrev]] = expected / 82
        save["staff_season_expectations"] = {}
        curry = self.player("stephen curry")   # the vote needs a season of player stats
        save["player_season_stats"] = {curry["id"]: season_line(team_id=curry["team_id"])}
        return save, teams

    def head_coach(self, save, team_id):
        return next(slot for slot in save["staff_slots"] if slot.get("team_id") == team_id and slot.get("slot") == "head_coach")

    def test_coach_of_the_year_beats_expectations_most(self):
        # Boston was expected to win 40 and won 56; Oklahoma City won 64 as expected. Voters reward the surprise.
        save, teams = self.coach_save({"BOS": 56, "OKC": 64, "WAS": 30}, {"BOS": 40, "OKC": 63, "WAS": 18})
        awards = self.run_awards(save)
        coy = next(row for row in awards if row["award"] == "COY")
        self.assertEqual(coy["team_id"], teams["BOS"])
        self.assertEqual(coy["coach_name"], self.head_coach(save, teams["BOS"])["name"])
        self.assertIsNone(coy["player_id"])
        self.assertEqual((coy["wins"], coy["losses"]), (56, 26))
        self.assertAlmostEqual(coy["wins_above_expected"], 16.0, places=1)
        self.assertEqual(coy["label"], AWARD_LABELS["COY"])
        self.assertIn(coy, save["league_awards"])
        self.assertTrue(any("Coach of the Year" in item.get("headline", "") for item in save.get("news_items", [])))
        self.assertIn("16 wins per 82 games above the 40 expected", award_detail(coy))
        # Deciding again returns the stored winner (the playoff-end and rollover calls agree).
        again = generate_league_awards(self.canonical, save, SEASON, seed=7)
        self.assertEqual(next(row for row in again if row["award"] == "COY")["team_id"], teams["BOS"])

    def test_a_coach_hired_during_the_season_is_not_eligible(self):
        save, teams = self.coach_save({"BOS": 56, "NYK": 50}, {"BOS": 40, "NYK": 44})
        self.head_coach(save, teams["BOS"])["staff_hired_on"] = "2027-01-10"
        coy = next(row for row in self.run_awards(save) if row["award"] == "COY")
        self.assertEqual(coy["team_id"], teams["NYK"])

    def test_first_season_improvement_uses_the_real_2025_26_records(self):
        save = deepcopy(self.base)
        previous = previous_season_wins(self.active, save, SEASON)
        self.assertEqual(len(previous), 30)
        teams = {team["abbrev"]: team["id"] for team in self.active["teams"]}
        self.assertAlmostEqual(previous[teams["BKN"]], 20.0, places=1)   # Brooklyn went 20-62 in 2025-26
        self.assertEqual(previous_season_wins(self.active, save, "2027-28"), {})

    def test_recap_and_outlook_show_the_new_awards(self):
        save, teams = self.coach_save({"BOS": 56}, {"BOS": 40})
        names = ["rudy gobert", "dyson daniels", "amen thompson", "ausar thompson", "luguentz dort", "toumani camara",
                 "derrick white", "alex caruso", "jalen suggs", "evan mobley", "chet holmgren"]
        save["player_season_stats"] = {self.player(name)["id"]: season_line(team_id=self.player(name)["team_id"]) for name in names}
        self.run_awards(save)
        recap = build_year_end_recap(self.canonical, save)
        slides = {slide["key"]: slide for slide in recap["slides"]}
        more = slides["more_awards"]
        self.assertFalse(more.get("unavailable"))
        self.assertEqual(more["coach"]["name"], self.head_coach(save, teams["BOS"])["name"])
        self.assertEqual(more["coach"]["team"]["abbrev"], "BOS")
        defense, rookies = more["teams"]
        self.assertEqual([row["label"] for row in defense["rows"]], [AWARD_LABELS["ALL_DEF_1"], AWARD_LABELS["ALL_DEF_2"]])
        self.assertEqual([len(row["players"]) for row in defense["rows"]], [5, 5])
        self.assertEqual([row["label"] for row in rookies["rows"]], [AWARD_LABELS["ALL_ROOKIE_1"], AWARD_LABELS["ALL_ROOKIE_2"]])
        self.assertIn("COY", AWARD_ORDER)   # next preseason's "award winners" list includes the coach

    def test_most_improved_passes_over_players_who_were_already_stars(self):
        save = {"league_awards": [{"award": "ALL_NBA_2", "player_id": "made_up_star", "season": "2026-27"}]}
        self.assertTrue(already_a_star({"id": "p1", "name": "Giannis Antetokounmpo"}, {}, SEASON, 20.0))   # real honours
        self.assertTrue(already_a_star({"id": "p2", "name": "Nobody Real"}, {}, SEASON, 30.0))             # star numbers
        self.assertTrue(already_a_star({"id": "made_up_star", "name": "Nobody Real"}, save, "2027-28", 20.0))
        self.assertFalse(already_a_star({"id": "made_up_star", "name": "Nobody Real"}, save, SEASON, 20.0))  # not yet earned
        self.assertFalse(already_a_star({"id": "p3", "name": "Nobody Real", "age": 24}, {}, SEASON, 14.0))
        self.assertTrue(already_a_star({"id": "p4", "name": "Nobody Real", "age": 37}, {}, SEASON, 14.0))           # veteran


if __name__ == "__main__":
    unittest.main()
