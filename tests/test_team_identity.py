"""A team's playstyle identity (team_identity.py): made-up stat lines map to the expected analyst phrases, the same
answer every run, and a new save gives all 30 teams words of their own from the engine's inputs alone."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from nba_gm_data import team_identity as TI

ROOT = Path(__file__).resolve().parents[1]


def game(gid, home, away, h, a):
    """Two team game logs and their player logs for one made-up game. h and a: per-team stat lines."""
    team_logs, player_logs = [], []
    for me, them, line, other in ((home, away, h, a), (away, home, a, h)):
        team_logs.append({"game_id": gid, "team_id": me, "date": "2027-11-01", "possessions": line["poss"],
                          "offensive_rebounds": line["oreb"], "defensive_rebounds": line["dreb"],
                          "turnovers": line["tov"], "fta": line["fta"], "fga": line["fga"]})
        # One player carries `star` of the shots; the rest is split between four teammates.
        shares = [line.get("star", .2)] + [(1 - line.get("star", .2)) / 4] * 4
        for i, share in enumerate(shares):
            player_logs.append({"game_id": gid, "team_id": me, "player_id": f"{me}-p{i}", "date": "2027-11-01",
                                "fga": line["fga"] * share, "fg3a": line["fg3a"] * share, "fgm": line["fgm"] * share,
                                "fta": line["fta"] * share, "turnovers": line["tov"] * share,
                                "assists": line["ast"] * share, "rim_attempts": line["rim"] * share,
                                "blocks": line.get("blk", 5) * share, "steals": 7 * share, "minutes": 48 * share})
    return team_logs, player_logs


AVERAGE = {"poss": 99, "fga": 88, "fg3a": 35, "rim": 28, "fgm": 41, "ast": 26, "fta": 22, "tov": 14, "oreb": 11,
           "dreb": 33, "star": .22, "blk": 5}


class PhraseTests(unittest.TestCase):
    """The words for made-up league z-scores (0 = league average, 1 = one spread above)."""

    def words(self, hub=None, **z):
        return TI.describe(z, hub)

    def test_offense_phrases(self):
        luka = {"name": "Luka Dončić", "size": "guard", "label": "Glass-Cleaning 3-Level Offensive Engine"}
        jokic = {"name": "Nikola Jokić", "size": "big", "label": "Post-Scoring Point Center"}
        self.assertEqual(self.words(luka, heli=2.0)["offense"], "Heliocentric through Dončić")
        self.assertEqual(self.words(luka, heli=.9)["offense"], "Runs through Dončić")
        self.assertEqual(self.words(jokic, heli=1.5)["offense"], "Post-hub through Jokić")
        self.assertEqual(self.words(pace=1.2, three=1.2)["offense"], "Pace-and-space")
        self.assertEqual(self.words(three=.9, rim=.8, mid=-1.4)["offense"], "Five-out, drive-and-kick")
        self.assertEqual(self.words(rim=1.6, three=-.5)["offense"], "Paint-first, attack the rim")
        zion = {"name": "Zion Williamson", "size": "wing", "label": "Post-Scoring Bulldozer"}
        self.assertEqual(self.words(zion, heli=.8, rim=2.5, three=-1.5)["offense"], "Runs through Williamson, paint-first")
        self.assertEqual(self.words(mid=1.5, oreb=1.2)["offense"], "Midrange shot-makers, crash the offensive glass")
        self.assertEqual(self.words(ball=1.4, heli=-.8)["offense"], "Share-the-ball motion")
        self.assertEqual(self.words()["offense"], "Balanced half court")

    def test_defense_phrases(self):
        self.assertEqual(self.words(drop=1.3, rim_d=1.1)["defense"], "Drop coverage, protect the rim")
        self.assertEqual(self.words(switch=1.8)["defense"], "Switch-everything")
        self.assertEqual(self.words(switch=1.0)["defense"], "Switch-heavy")
        self.assertEqual(self.words(pressure=1.6)["defense"], "Ball-pressure, force turnovers")
        self.assertEqual(self.words(aggr=1.5, rim_d=.9)["defense"], "Blitz and hedge ball screens, shot-blocking backline")
        self.assertEqual(self.words(aggr=1.5, pressure=.4)["defense"], "Blitz and hedge ball screens")   # too mild to add
        self.assertEqual(self.words(paint=1.2, arc=-.8)["defense"], "Pack the paint, concede threes")
        self.assertEqual(self.words(foul=1.5)["defense"], "Foul-prone, physical")
        self.assertEqual(self.words(arc=1.5, foul=1.2)["defense"], "Run shooters off the line, foul-prone")
        self.assertEqual(self.words()["defense"], "Stay home, no frills")

    def test_a_phrase_keeps_to_one_comma(self):
        words = self.words(three=.9, rim=.8, mid=-1.4, oreb=1.5, pace=-1.5)
        self.assertEqual(words["offense"].count(","), 1)

    def test_short_names_drop_suffixes(self):
        self.assertEqual(TI.short_name("Jaren Jackson Jr."), "Jackson")
        self.assertEqual(TI.short_name("Shai Gilgeous-Alexander"), "Gilgeous-Alexander")


class SeasonTests(unittest.TestCase):
    """Made-up box scores: the season measures, and the phrases they lead to against a league."""

    def league(self, lines):
        team_logs, player_logs = [], []
        teams = list(lines)
        n = 0
        # Every team plays every other twice, so each meets the same league.
        for _ in range(2):
            for i, home in enumerate(teams):
                for away in teams[i + 1:]:
                    n += 1
                    t, p = game(f"g{n}", home, away, lines[home], lines[away])
                    team_logs += t
                    player_logs += p
        return TI.season_measures(team_logs, player_logs)

    def test_measures_read_the_box_scores(self):
        season = self.league({"a": dict(AVERAGE, fg3a=44, poss=104), "b": AVERAGE})
        a = season["a"]["values"]
        self.assertEqual(season["a"]["games"], 2)
        self.assertAlmostEqual(a["pace"], 104)
        self.assertAlmostEqual(a["three"], 44 / 88)
        self.assertAlmostEqual(a["rim"], 28 / 88)
        self.assertAlmostEqual(a["ball"], 26 / 41)
        self.assertAlmostEqual(a["oreb"], 11 / 44)
        self.assertAlmostEqual(a["pressure"], 100 * 14 / 99)     # b's turnovers over b's possessions

    def test_made_up_teams_get_their_words(self):
        lines = {f"avg{i}": dict(AVERAGE) for i in range(6)}
        lines["spacers"] = dict(AVERAGE, poss=106, fg3a=48, rim=24)
        lines["bruisers"] = dict(AVERAGE, poss=95, fg3a=22, rim=42)
        lines["crashers"] = dict(AVERAGE, oreb=18)
        lines["star"] = dict(AVERAGE, star=.55, ast=20)
        lines["thieves"] = dict(AVERAGE)
        season = self.league(lines)
        # The thieves' opponents turn it over far more: raise the thieves' forced turnovers directly.
        season["thieves"]["values"]["pressure"] *= 1.6
        z = TI.blend(season, {})
        hub = lambda name: {"name": name, "size": "guard", "label": "Offensive Engine"}
        # The same turnovers a game over more possessions: a low turnover rate, which the phrase picks up too.
        self.assertEqual(TI.describe(z["spacers"], None)["offense"], "Pace-and-space, take care of the ball")
        self.assertTrue(TI.describe(z["bruisers"], None)["offense"].startswith("Paint-first, attack the rim"))
        self.assertTrue(TI.describe(z["crashers"], None)["offense"].startswith("Crash the offensive glass"))
        self.assertEqual(TI.describe(z["star"], hub("Luka Doncic"))["offense"], "Heliocentric through Doncic")
        self.assertTrue(TI.describe(z["thieves"], None)["defense"].startswith("Ball-pressure, force turnovers"))

    def test_blend_moves_from_inputs_to_the_season(self):
        season = {"a": {"games": 0, "values": {"pace": 110}}, "b": {"games": 0, "values": {"pace": 90}}}
        inputs = {"a": {"values": {"pace": .3}}, "b": {"values": {"pace": .7}}}
        self.assertLess(TI.blend(season, inputs)["a"]["pace"], 0)          # no games: the roster's habits decide
        for team in season.values():
            team["games"] = 60
        self.assertGreater(TI.blend(season, inputs)["a"]["pace"], 0)       # a season in: the box scores decide


class LeagueTests(unittest.TestCase):
    """A new save (no games yet): every team has an identity from the engine's inputs, the same every run."""

    @classmethod
    def setUpClass(cls):
        from nba_gm_data import app_actions as aa
        cls.aa = aa
        cls.tmp = tempfile.TemporaryDirectory()
        cls.save_dir = Path(cls.tmp.name)
        cls.canonical = aa.load_app_canonical(ROOT)
        created = aa.dispatch_app_action("create_save", {"team": "PHI", "name": "identity", "seed": 7}, root=ROOT,
                                         save_dir=cls.save_dir, canonical=cls.canonical)
        cls.save_path = str(created["save_path"])

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_every_team_has_its_own_words(self):
        from nba_gm_data.player_archetype import player_archetype
        context = self.aa.dashboard_read_context(self.canonical, Path(self.save_path))
        active = self.aa.transaction_read_active(context)
        first = TI.league_identities(ROOT, active, context["save"], [], label_for=lambda pid: player_archetype(active, pid))
        second = TI.league_identities(ROOT, active, context["save"], [], label_for=lambda pid: player_archetype(active, pid))
        self.assertEqual(first, second)
        self.assertEqual(len(first), 30)
        offense = {row["offense"] for row in first.values()}
        defense = {row["defense"] for row in first.values()}
        self.assertGreaterEqual(len(offense), 10, offense)
        self.assertGreaterEqual(len(defense), 8, defense)
        for row in first.values():
            self.assertEqual(row["games"], 0)
            self.assertTrue(row["built_around"])
            self.assertEqual([bar["key"] for bar in row["chart"]], ["pace", "three", "rim", "ball", "oreb", "pressure"])
            self.assertTrue(all(1 <= bar["rank"] <= 30 for bar in row["chart"]))

    def test_the_team_page_and_home_carry_it(self):
        page = self.aa.dispatch_app_action("team_page", {"save_path": self.save_path, "team": "BOS"}, root=ROOT,
                                           save_dir=self.save_dir, canonical=self.canonical)
        self.assertTrue(page["identity"]["offense"])
        mine = self.aa.dispatch_app_action("team_identity", {"save_path": self.save_path}, root=ROOT,
                                           save_dir=self.save_dir, canonical=self.canonical)
        self.assertEqual(mine["team"]["abbrev"], "PHI")
        self.assertTrue(mine["identity"]["defense"])


if __name__ == "__main__":
    unittest.main()
