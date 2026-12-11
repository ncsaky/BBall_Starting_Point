"""The career page's "Closest players" (UI note 12): nearest players by size, skill and playstyle, with production
counted lightly. Checks the measure itself on made-up profiles, then the real league for well-known players."""
import json
from pathlib import Path
import unittest

from nba_gm_data import player_similarity as ps
from nba_gm_data import ratings_model as rm

ROOT = Path(__file__).resolve().parents[1]
UNIVERSE = ROOT / "data/canonical/universe_2026_27_offseason.json"
INPUTS = ROOT / rm.INPUTS_FILE


def made_up(size=50.0, skill=50.0, style=50.0, production=50.0):
    return {"size": [size] * len(ps.SIZE_KEYS), "skill": [skill] * len(ps.SKILL_KEYS),
            "style": [style] * len(ps.STYLE_KEYS),
            "production": None if production is None else [production] * len(ps.PRODUCTION_KEYS)}


class MeasureTests(unittest.TestCase):
    def test_identical_players_are_zero_apart_and_the_gap_is_symmetric(self):
        a, b = made_up(), made_up(size=70, skill=40)
        self.assertEqual(ps.distance(a, a), 0.0)
        self.assertAlmostEqual(ps.distance(a, b), ps.distance(b, a))

    def test_production_counts_for_less_than_size_skill_or_style(self):
        base = made_up()
        by_block = {
            "size": ps.distance(base, made_up(size=70)),
            "skill": ps.distance(base, made_up(skill=70)),
            "style": ps.distance(base, made_up(style=70)),
            "production": ps.distance(base, made_up(production=70)),
        }
        self.assertAlmostEqual(by_block["size"], by_block["skill"])
        self.assertAlmostEqual(by_block["skill"], by_block["style"])
        self.assertLess(by_block["production"], by_block["size"] * 0.7)

    def test_a_player_without_production_is_compared_on_the_rest(self):
        self.assertEqual(ps.distance(made_up(production=None), made_up(production=90)), 0.0)

    def test_nearest_first_and_ties_broken_by_id(self):
        table = {"me": made_up(), "far": made_up(size=90), "b_tie": made_up(skill=55), "a_tie": made_up(skill=55),
                 "near": made_up(skill=52)}
        self.assertEqual([pid for pid, _ in ps.closest(table, "me")], ["near", "a_tie", "b_tie"])
        self.assertEqual(ps.closest(table, "nobody"), [])


@unittest.skipUnless((INPUTS.exists() or INPUTS.with_name(INPUTS.name + ".gz").exists()) and UNIVERSE.exists(),
                     "player inputs file not built yet")
class LeagueTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.league = json.loads(UNIVERSE.read_text())
        rm.install_inputs_model(cls.league, ROOT)
        cls.table = ps.profiles(cls.league, {})

    def names(self, pid):
        by_id = {p["id"]: p["name"] for p in self.league["players"]}
        return [by_id[other] for other, _ in ps.closest(self.table, pid)]

    def test_well_known_players(self):
        self.assertIn("Alperen Sengun", self.names("player_den-nikola-jokic"))
        self.assertTrue({"Mark Williams", "Walker Kessler", "Zach Edey"} & set(self.names("player_min-rudy-gobert")))
        self.assertIn("Lonzo Ball", self.names("player_okc-alex-caruso"))

    def test_same_league_same_answer(self):
        again = ps.profiles(self.league, {})
        for pid in ("player_den-nikola-jokic", "player_gsw-stephen-curry", "player_okc-alex-caruso"):
            self.assertEqual(ps.closest(self.table, pid), ps.closest(again, pid))


if __name__ == "__main__":
    unittest.main()
