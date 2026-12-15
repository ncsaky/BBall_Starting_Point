"""PASS 5: five on the floor (fit_map.py, action "lineup_fit"), on a new career's real rosters.

Every link comes from one of the game's own rules for the five on the floor and names both players; a bench swap reads
a different five; the pick-and-roll link only names a handler who draws traps clearly more often than most; a newcomer
gets no minutes of his own; the read stores nothing; and the default five is the GM's own five.
"""
from __future__ import annotations

import hashlib
import tempfile
import unittest
from pathlib import Path

from nba_gm_data import app_actions as aa
from nba_gm_data import fit_map as FM

ROOT = Path(__file__).resolve().parents[1]


class FitMapTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.save_dir = Path(cls.tmp.name)
        cls.canonical = aa.load_app_canonical(ROOT)
        created = aa.dispatch_app_action("create_save", {"team": "DEN", "name": "fit", "seed": 7}, root=ROOT, save_dir=cls.save_dir, canonical=cls.canonical)
        cls.save_path = created["save_path"]
        before = hashlib.md5(Path(cls.save_path).read_bytes()).hexdigest()
        cls.read = cls.call("lineup_fit", {})
        cls.unchanged = before == hashlib.md5(Path(cls.save_path).read_bytes()).hexdigest()

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    @classmethod
    def call(cls, action: str, payload: dict) -> dict:
        return aa.dispatch_app_action(action, {"save_path": cls.save_path, **payload}, root=ROOT, save_dir=cls.save_dir, canonical=cls.canonical)

    def rows(self):
        yield from self.read["five"]["links"]
        yield from self.read["pairs"]
        for five in self.read["swaps"].values():
            yield from five["links"]

    def test_looking_stores_nothing(self):
        self.assertTrue(self.unchanged, "the save file is byte for byte the same")

    def test_the_default_five_is_the_gms_own(self):
        from nba_gm_data.save import canonical_with_save, load_save, starting_five_rows
        save = load_save(Path(self.save_path))
        active = canonical_with_save(self.canonical, save)
        team = save["meta"]["user_team_id"]
        saved = {str(r.get("in_for") or r.get("player_id")) for r in starting_five_rows(active, save, team, persist=False)}
        self.assertEqual(set(self.read["five"]["ids"]), saved)

    def test_every_link_is_a_known_rule_and_names_both_players(self):
        seen = 0
        for row in self.rows():
            seen += 1
            self.assertIn(row["kind"], FM.KIND_CAT)
            self.assertEqual(row["cat"], FM.KIND_CAT[row["kind"]])
            self.assertEqual(row["side"], FM.KIND_SIDE[row["kind"]])
            names = [self.read["players"][pid]["short"] for pid in (row["a"], row["b"])]
            for name in names:
                self.assertIn(name, row["text"], row)
            if row["kind"] in FM.SYMMETRIC:
                self.assertLess(row["a"], row["b"])
        self.assertGreater(seen, 0)

    def test_no_grade_and_no_prediction_in_the_words(self):
        for row in self.rows():
            words = " ".join([row["text"], row.get("detail") or ""]).lower()
            for banned in ("/100", "grade", "points a game", "wins", "chemistry", "will play"):
                self.assertNotIn(banned, words, row)

    def test_a_bench_swap_reads_a_different_five(self):
        five = list(self.read["five"]["ids"])
        self.assertTrue(self.read["swaps"])
        for key, read in self.read["swaps"].items():
            out, came = key.split(">")
            self.assertIn(out, five)
            self.assertNotIn(came, five)
            self.assertEqual(set(read["ids"]), (set(five) - {out}) | {came})
            for row in read["links"]:
                self.assertTrue({row["a"], row["b"]} <= set(read["ids"]))

    def test_a_pick_and_roll_link_names_a_handler_who_draws_traps(self):
        typical = FM._typical_show(ROOT)
        for row in self.rows():
            if row["kind"] == "roll":
                self.assertGreaterEqual(row["n"], FM.GATE["roll_show"] * typical - 1e-3, row)

    def test_a_newcomer_gets_no_minutes_and_only_his_pairs_are_asked(self):
        from nba_gm_data.save import load_save
        save = load_save(Path(self.save_path))
        team = save["meta"]["user_team_id"]
        other = next(p for p in self.canonical["players"] if p.get("team_id") and p.get("team_id") != team
                     and float(p.get("minutes_projection") or 0) > 20)
        pid = str(other["id"])
        read = self.call("lineup_fit", {"adding": [pid], "focus": [pid], "swaps": False})
        self.assertEqual(read["players"][pid]["minutes"], 0.0)
        self.assertEqual(read["adding"], [pid])
        self.assertEqual(read["swaps"], {})
        for row in read["pairs"]:
            self.assertIn(pid, (row["a"], row["b"]))
        self.assertNotIn(pid, read["five"]["ids"])

    def test_roles_are_short_and_say_what_they_compare_with(self):
        for pid, player in self.read["players"].items():
            roles = player.get("roles") or []
            self.assertLessEqual(len(roles), 3)
            for role in roles:
                if "%" in role["text"]:
                    self.assertRegex(role["text"], r"\((guards|wings|bigs): \d+%\)")

    def test_a_swap_says_what_changes_against_your_five_and_never_which_wins(self):
        """Codex's input audit (Dec 15): a substitution trades three-point threat against creation and moves shots to
        the players who stay; the preview says that, from the engine's five-man averages, and stops short of a verdict."""
        five = set(self.read["five"]["ids"])
        self.assertNotIn("change", self.read["five"], "your own five changes nothing")
        spoke = 0
        for read in self.read["swaps"].values():
            for row in read.get("change") or []:
                spoke += 1
                self.assertIn(row["key"], ("mix", "shots"))
                words = " ".join([row["text"], row.get("detail") or ""]).lower()
                for banned in ("better", "worse", "wins", "lob", "pocket", "penalty", "points a game"):
                    self.assertNotIn(banned, words, row)
                if row["key"] == "shots":
                    self.assertRegex(row["text"], r"^(More|Less) of the offense runs through .+: \d+%.* of the shots, from \d+%")
        self.assertGreater(spoke, 0)
        # A second swap is still compared with your five, not with the five in between.
        key, first = next(iter(self.read["swaps"].items()))
        out, came = key.split(">")
        other = next(pid for pid in five if pid != out)
        bench = [pid for pid in self.read["players"] if pid not in five and pid != came]
        second = [came if pid == out else pid for pid in self.read["five"]["ids"]]
        second = [bench[0] if pid == other else pid for pid in second]
        chained = self.call("lineup_fit", {"five": second, "base": list(self.read["five"]["ids"])})
        self.assertIn("change", chained["five"])
        shorts = [chained["players"][pid]["short"] for pid in (came, bench[0])]
        for row in chained["five"]["change"]:
            if row["key"] == "mix":
                who = row["text"].split(":")[0]
                for short in shorts:
                    self.assertIn(short, who, "both players who came in are named against your five")
        # Without `base` the fetched five is its own reference: nothing to compare.
        alone = self.call("lineup_fit", {"five": second})
        self.assertNotIn("change", alone["five"])

    def test_five_notes_stay_quiet_for_most_fives(self):
        reads = [self.read["five"], *self.read["swaps"].values()]
        spoke = sum(any(n["key"] in ("threes", "create") for n in r["notes"]["off"]) for r in reads)
        self.assertLess(spoke, len(reads) / 2, "three-point threat and creation are said only for unusual fives")
        for r in reads:
            for n in r["notes"]["off"]:
                self.assertNotIn("in volume", n["text"])

    def test_shared_shot_demand_stays_neutral(self):
        self.assertIn("not a problem", FM.WHY["share"])
        for row in self.rows():
            if row["kind"] == "share":
                self.assertNotRegex(row["text"].lower(), r"hurt|clash|conflict|worse|problem")


if __name__ == "__main__":
    unittest.main()
