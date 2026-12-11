"""Draft prospects' playstyle labels (now and at their peak) and "Plays like" (prospect_comps).

Two layers: made-up profiles where the nearest player is obvious (the measure, the prime-age pool, ties, no
production for a prospect), and the real 2027 class on the opening-day league, where every top prospect gets both
labels and three comparisons of his own size, and the same scouting read always gives the same answer.
"""
import json
from pathlib import Path
import unittest

from nba_gm_data import prospect_comps as pc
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
    def test_peak_is_at_26_and_at_least_three_seasons_away(self):
        self.assertEqual(pc.peak_years(19), 7)
        self.assertEqual(pc.peak_years(22.4), 4)
        self.assertEqual(pc.peak_years(24), 3)
        self.assertEqual(pc.peak_years(None), 6)

    def test_the_nearest_profile_wins_and_production_is_ignored(self):
        big = made_up(size=90, skill=40, style=30)
        table = {"guard": made_up(size=15, skill=60, style=80), "wing": made_up(size=55),
                 "big": made_up(size=88, skill=42, style=32, production=5),
                 "other_big": made_up(size=80, skill=45, style=40, production=50)}
        # A prospect has no production: the big's poor numbers must not push him down.
        self.assertEqual([pid for pid, _ in pc.plays_like(table, {**big, "production": [99] * 5})],
                         ["big", "other_big", "wing"])

    def test_only_the_pool_can_be_named_and_ties_go_by_id(self):
        table = {"b": made_up(skill=55), "a": made_up(skill=55), "c": made_up(skill=52), "young": made_up()}
        self.assertEqual([pid for pid, _ in pc.plays_like(table, made_up(), pool={"a", "b", "c"})], ["c", "a", "b"])
        self.assertEqual(pc.plays_like(table, made_up(), count=1, pool={"young"})[0], ("young", 0.0))

    def test_prime_pool_is_ages_23_to_32(self):
        league = {"players": [{"id": "rookie", "age": 20}, {"id": "prime", "display_age": 27, "age": 19},
                              {"id": "edge", "age": 32}, {"id": "veteran", "age": 36}, {"id": "unknown"}]}
        self.assertEqual(pc.prime_pool(league), {"prime", "edge"})

    def test_no_scouting_read_no_label(self):
        self.assertIsNone(pc.prospect_style({}, {"id": "x"}, {}))


@unittest.skipUnless((INPUTS.exists() or INPUTS.with_name(INPUTS.name + ".gz").exists()) and UNIVERSE.exists(),
                     "player inputs file not built yet")
class ClassTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from nba_gm_data.draft import draft_board_report
        from nba_gm_data.play import scouting_report_for
        cls.league = json.loads(UNIVERSE.read_text())
        rm.install_inputs_model(cls.league, ROOT)
        team = next(item for item in cls.league["teams"] if item["abbrev"] == "WAS")
        board = draft_board_report(cls.league, "WAS", "2027", limit=None)
        cls.prospects = []
        for entry in board["entries"][:10]:
            prospect = entry.get("prospect") or entry
            cls.prospects.append((prospect, scouting_report_for(cls.league, prospect["id"], team["id"], prospect=prospect)))
        cls.table = ps.profiles(cls.league, {})
        cls.pool = pc.prime_pool(cls.league)
        cls.players = {p["id"]: p for p in cls.league["players"]}
        cls.styles = [pc.prospect_style(cls.league, p, report, {}) for p, report in cls.prospects]

    def test_every_top_prospect_gets_both_labels_and_three_comps(self):
        for (prospect, _), style in zip(self.prospects, self.styles):
            with self.subTest(prospect["name"]):
                self.assertTrue(style["now"]["label"])
                self.assertTrue(style["peak"]["label"])
                self.assertLessEqual(len(style["peak"]["label"].split()), 7)
                self.assertGreaterEqual(style["peak_age"], 25)
                comps = pc.plays_like(self.table, style["peak_profile"], pool=self.pool)
                self.assertEqual(len(comps), 3)
                self.assertTrue(all(pid in self.pool for pid, _ in comps))

    def test_comps_are_his_size(self):
        # A center projects to play like bigs, a point guard like guards.
        group = {"C": {"C", "PF"}, "PG": {"PG", "SG"}}
        checked = 0
        for (prospect, _), style in zip(self.prospects, self.styles):
            wanted = group.get(str(prospect.get("position") or "").split("/")[0])
            if not wanted:
                continue
            checked += 1
            for pid, _ in pc.plays_like(self.table, style["peak_profile"], pool=self.pool):
                with self.subTest(prospect=prospect["name"], comp=self.players[pid]["name"]):
                    self.assertIn(str(self.players[pid].get("position") or "").split("-")[0].split("/")[0], wanted)
        self.assertGreater(checked, 0)

    def test_same_read_same_answer(self):
        pc._CACHE.clear()
        again = [pc.prospect_style(self.league, p, report, {}) for p, report in self.prospects]
        self.assertEqual(again, self.styles)


if __name__ == "__main__":
    unittest.main()
