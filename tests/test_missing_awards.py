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

    def test_all_nba_weighs_how_good_a_player_is_and_mvp_does_not(self):
        # ALL-NBA-AND-MAX: on the same record, Randle (rated about 60 in a new save) with a few more points a game than
        # Holmgren (about 71) wins the box-score MVP vote but ranks behind him for All-NBA.
        from nba_gm_data.dashboard_metrics import game_score_per_game

        save = deepcopy(self.base)
        randle, chet = self.player("julius randle"), self.player("chet holmgren")
        save["team_records"] = {team["id"]: {"wins": 53, "losses": 29} for team in self.active["teams"]}
        stats = {randle["id"]: season_line(points=1900, rebounds=600, assists=480, team_id=randle["team_id"]),
                 chet["id"]: season_line(points=1600, rebounds=600, assists=200, blocks=160, team_id=chet["team_id"])}
        self.assertGreater(game_score_per_game(stats[randle["id"]]) - game_score_per_game(stats[chet["id"]]), 2.0)
        save["player_season_stats"] = stats
        awards = self.run_awards(save)
        rank = {row["player_id"]: row["vote_rank"] for row in awards if row["award"].startswith("ALL_NBA")}
        self.assertLess(rank[chet["id"]], rank[randle["id"]])
        self.assertEqual(next(row["player_id"] for row in awards if row["award"] == "MVP"), randle["id"])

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


    # MISSING-AWARD-RACES: Home's award watch ranks every award "if the vote were today" with the vote's own scores
    # (without its small seeded noise) and its games minimums pro-rated to the season so far.
    def watch(self, save):
        from nba_gm_data.app_actions import dashboard_summary_leaders_payload
        from nba_gm_data.save import ensure_league_save_defaults

        if not hasattr(type(self), "ready"):   # the general managers and preseason award rankings a loaded save has
            type(self).ready = ensure_league_save_defaults(deepcopy(self.base), self.canonical)
        for key in ("general_managers", "award_preseason_baselines"):
            save.setdefault(key, deepcopy(self.ready.get(key)))
        active = canonical_with_save(self.canonical, save)
        payload = dashboard_summary_leaders_payload(self.canonical, Path(self.tmp.name) / "awards.json",
                                                    prepared_save=save, prepared_active=active)
        return payload["award_races"], payload["award_teams"]

    def full_season_save(self):
        save = deepcopy(self.base)
        save["team_records"] = {team["id"]: {"wins": 50, "losses": 32} for team in self.active["teams"]}
        stats = {}
        for name in ["rudy gobert", "chet holmgren", "evan mobley", "jarrett allen", "bam adebayo", "dyson daniels",
                     "amen thompson", "ausar thompson", "luguentz dort", "derrick white", "alex caruso", "jalen suggs",
                     "stephen curry", "nikola jokic", "luka doncic", "jayson tatum"]:
            player = self.player(name)
            stats[player["id"]] = season_line(team_id=player["team_id"], blocks=90 + 3 * len(stats), points=900 + 60 * len(stats))
        rookies = [p for p in self.active["players"] if p.get("team_id") and is_rookie_for_awards(p, SEASON, save)][:12]
        for index, rookie in enumerate(rookies):
            stats[rookie["id"]] = season_line(games=70, minutes=1800 + 30 * index, points=700 + 40 * index, team_id=rookie["team_id"])
        for index, name in enumerate(["tj mcconnell", "naz reid", "payton pritchard"]):
            player = self.player(name)
            line = season_line(games=70, minutes=1900, points=900 + 300 * index, team_id=player["team_id"])
            line.update(games_top_minutes=5, games_bench=65)
            stats[player["id"]] = line
        save["player_season_stats"] = stats
        return save

    def test_award_watch_uses_the_votes_own_scores(self):
        save = self.full_season_save()
        races, teams = self.watch(save)
        awards = self.run_awards(deepcopy(save))
        for prefix, noise in (("ALL_NBA", 0.45), ("ALL_DEF", 0.9), ("ALL_ROOKIE", 0.9)):
            watch = {row["player_id"]: row for team in teams[prefix] for row in team}
            self.assertEqual([len(team) for team in teams[prefix]], [5] * len(teams[prefix]))
            self.assertEqual([row["rank"] for team in teams[prefix] for row in team], list(range(1, 5 * len(teams[prefix]) + 1)))
            for vote in (row for row in awards if row["award"].startswith(prefix) and row["player_id"] in watch):
                # The same score up to the vote's noise (the DPOY winner's move to the First Team aside).
                self.assertLessEqual(abs(watch[vote["player_id"]]["score"] - vote["score"]), noise + 0.001, (prefix, vote["player_name"]))
        smoy = next(row for row in awards if row["award"] == "SMOY")
        self.assertEqual(races["SMOY"][0]["player_id"], smoy["player_id"])
        self.assertLessEqual(abs(races["SMOY"][0]["score"] - smoy["score"]), 0.901)
        self.assertEqual(races["SMOY"][0]["detail"], {"bench_games": 65, "starts": 5})
        self.assertEqual({row["player_id"] for row in races["SMOY"]},
                         {self.player(name)["id"] for name in ["tj mcconnell", "naz reid", "payton pritchard"]})

    def test_award_watch_prorates_the_games_rules_mid_season(self):
        save = deepcopy(self.base)
        save["team_records"] = {team["id"]: {"wins": 20, "losses": 21} for team in self.active["teams"]}   # half a season
        jokic, curry = self.player("nikola jokic"), self.player("stephen curry")
        save["player_season_stats"] = {
            jokic["id"]: season_line(games=38, minutes=1300, points=1000, team_id=jokic["team_id"]),
            # 25 of 41 games is a pace short of the 65-game rule: off All-NBA, though still in the MVP race.
            curry["id"]: season_line(games=25, minutes=850, points=800, team_id=curry["team_id"]),
        }
        races, teams = self.watch(save)
        chosen = {row["player_id"] for team in teams["ALL_NBA"] for row in team}
        self.assertIn(jokic["id"], chosen)
        self.assertNotIn(curry["id"], chosen)
        self.assertIn(curry["id"], {row["player_id"] for row in races["MVP"]})

    def test_award_watch_before_the_first_game(self):
        save = deepcopy(self.base)
        save["player_season_stats"] = {}
        races, teams = self.watch(save)
        for key in ("SMOY", "MIP", "COTY", "EOY"):
            self.assertEqual(races[key], [], key)
        baselines = save["award_preseason_baselines"][SEASON]
        self.assertEqual(teams["ALL_NBA"][0][0]["player_id"], min(baselines["MVP"], key=lambda pid: baselines["MVP"][pid]["rank"]))
        self.assertEqual(teams["ALL_ROOKIE"][0][0]["player_id"], races["ROTY"][0]["player_id"])
        self.assertEqual(len(teams["ALL_DEF"]), 2)

    def test_coach_and_executive_races_follow_their_votes(self):
        from nba_gm_data.coach_review import lost_wins_by_team, team_review
        from nba_gm_data.general_managers import USER_PERSON_ID, store
        from nba_gm_data.reputation import executive_of_the_year

        save, teams = self.coach_save({"BOS": 56, "OKC": 64, "WAS": 30, "GSW": 55}, {"BOS": 40, "OKC": 63, "WAS": 18, "GSW": 50})
        races, _teams = self.watch(save)
        coy = next(row for row in self.run_awards(deepcopy(save)) if row["award"] == "COY")
        self.assertEqual(races["COTY"][0]["team_id"], coy["team_id"])
        self.assertEqual(races["COTY"][0]["name"], coy["coach_name"])
        self.assertLessEqual(abs(races["COTY"][0]["score"] - coy["score"]), 0.751)
        self.assertEqual(races["COTY"][0]["stats"]["wins"], 56)
        value = store(save)
        self.assertIsNotNone(value)
        # The summer's review records each general manager's season; the vote then picks from those records.
        losses = lost_wins_by_team(save)
        for team_id, person_id in value["teams"].items():
            review = team_review(self.active, save, team_id, save["staff_preseason_expectations"][SEASON][team_id], losses)
            value["people"][person_id].setdefault("record", []).append(
                {"season": SEASON, "team_id": team_id, "wins": review["wins"], "losses": review["losses"],
                 "expected": review["expected_wins"], "gap": review["gap"], "series_wins": 0})
        winner = executive_of_the_year(deepcopy(save), SEASON)
        races_after, _ = self.watch(save)   # this season's records are not "last season": the same ranking
        self.assertEqual(races["EOY"][0]["person_id"], winner["person_id"])
        self.assertEqual([row["person_id"] for row in races_after["EOY"]], [row["person_id"] for row in races["EOY"]])
        user = [row for row in races["EOY"] if row["is_user"]]
        self.assertEqual([row["team_id"] for row in user], [teams["GSW"]])
        self.assertEqual(value["teams"][teams["GSW"]], USER_PERSON_ID)

if __name__ == "__main__":
    unittest.main()
