"""PASS 5: five on the floor (fit_map.py, action "lineup_fit"), on a new career's real rosters.

Every link comes from one of the game's own rules for the five on the floor and names both players; a bench swap reads
a different five; the pick-and-roll link only names a handler who draws traps clearly more often than most; a newcomer
gets the coach's projected minutes (PASS 6), and after a move the five now and the five after are each read on their
own; the read stores nothing; and the default five is the GM's own five.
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

    def outsider(self, position: str | None = None) -> str:
        from nba_gm_data.save import load_save
        save = load_save(Path(self.save_path))
        team = save["meta"]["user_team_id"]
        pool = [p for p in self.canonical["players"] if p.get("team_id") and p.get("team_id") != team
                and float(p.get("minutes_projection") or 0) > 20]
        same = [p for p in pool if position and str(p.get("position") or "") == position]
        return str(max(same or pool, key=lambda p: float(p.get("minutes_projection") or 0))["id"])

    def test_a_newcomer_gets_the_coachs_minutes_and_only_his_pairs_are_asked(self):
        """PASS 6: a player added to the roster gets the minutes the game will give him there (the coach's own minutes
        for him, from arrivals_view), never none and never his old team's; the GM's five is unchanged."""
        from nba_gm_data.save import canonical_with_save, load_save
        pid = self.outsider()
        read = self.call("lineup_fit", {"adding": [pid], "focus": [pid], "swaps": False})
        save = load_save(Path(self.save_path))
        active = canonical_with_save(self.canonical, save)
        after = aa._fit_projection(active, save, save["meta"]["user_team_id"], (), [pid])
        self.assertGreater(read["players"][pid]["minutes"], 0.0)
        self.assertAlmostEqual(read["players"][pid]["minutes"], round(after["minutes"][pid], 1))
        self.assertEqual(read["adding"], [pid])
        self.assertEqual(read["swaps"], {})
        for row in read["pairs"]:
            self.assertIn(pid, (row["a"], row["b"]))
        # The five is the one the game would play after the move: the GM's own five stays; the coach's five (this new
        # career has none of the GM's) may take him in.
        self.assertEqual(read["five"]["ids"], after["five"])
        self.assertTrue(read["projection"]["move"])

    # ---- PASS 6: the five now against the five after a move, each read on its own.
    def trade_read(self):
        if not hasattr(type(self), "_trade"):
            leaving = self.read["five"]["ids"][0]
            pid = self.outsider(str(self.read["players"][leaving].get("position") or ""))
            type(self)._trade = (leaving, pid, self.call("lineup_fit", {"without": [leaving], "adding": [pid]}))
        return type(self)._trade

    def test_an_arriving_starter_has_a_projected_role_never_zero(self):
        leaving, pid, read = self.trade_read()
        self.assertIn(pid, read["five"]["ids"], "the newcomer fills the place the departing starter leaves")
        plan = read["players"][pid]["plan"]
        self.assertTrue(plan["starts"])
        self.assertGreater(plan["minutes"], 0.0)
        self.assertRegex(plan["text"], r"^Starts, about \d+ min$")
        for other, row in read["players"].items():
            self.assertRegex(row["plan"]["text"], r"^(Starts, about \d+ min|Bench, about \d+ min|Out of the rotation|Leaves in the deal)$")
        self.assertEqual(read["players"][leaving]["plan"]["text"], "Leaves in the deal")
        self.assertTrue(read["players"][leaving]["leaving"])
        self.assertIn(leaving, read["before"])
        self.assertNotIn(pid, read["before"])
        self.assertTrue(read["projection"]["label"])

    def test_each_five_is_read_on_its_own(self):
        leaving, pid, read = self.trade_read()
        now, after = read["base_five"], read["five"]
        self.assertIn(leaving, now["ids"])
        self.assertNotIn(pid, now["ids"])
        self.assertIn(pid, after["ids"])
        self.assertNotIn(leaving, after["ids"])
        self.assertEqual(len(set(now["ids"]) & set(after["ids"])), 4, "the two fives share the four who stay")
        for five in (now, after):
            for row in five["links"]:
                self.assertTrue({row["a"], row["b"]} <= set(five["ids"]), row)
        # The player who leaves is read in the five now only: never in a pair, a swap or the bench after the move.
        for row in read["pairs"]:
            self.assertNotIn(leaving, (row["a"], row["b"]))
        for key, five in read["swaps"].items():
            self.assertNotIn(leaving, five["ids"])
        # A bench preview after the move is compared with the five now (the GM's own).
        self.assertIn("change", after)

    def test_a_pair_can_have_several_links_each_its_own_kind(self):
        """PASS 6.1: a pair can hold several relationships at once (each screens for the other, a screener who is also
        the handler's rival for shots, two rim protectors who also share the shots); each is its own row, once."""
        pairs, rows = {}, {}
        fives = [self.read["five"], *self.read["swaps"].values()]
        for five in fives:
            for row in five["links"]:
                pairs.setdefault((tuple(sorted(five["ids"])), min(row["a"], row["b"]), max(row["a"], row["b"])), []).append(row)
        for key, found in pairs.items():
            # Directional relationships (who sets whose screens) are one row each way; the rest once per pair.
            kinds = [(r["kind"], r["a"], r["b"]) if r["kind"] not in FM.SYMMETRIC else (r["kind"],) for r in found]
            self.assertEqual(len(kinds), len(set(kinds)), key)
        self.assertTrue(any(len(found) > 1 for found in pairs.values()), "some pair has more than one relationship")

    def test_numbers_only_inside_a_named_five(self):
        """Ball-screen and shot-share numbers are said only for the five on show (named on the panel); a pair read in
        its most likely five says it in words, since those fives differ pair by pair and the numbers would not add up."""
        for row in self.read["five"]["links"]:
            if row["kind"] in ("screens", "share"):
                self.assertRegex(row["text"], r"\d+ in 10", row)
        likely = [row for row in self.read["pairs"] if row.get("read_in") == "likely"]
        self.assertTrue(likely)
        for row in likely:
            if row["kind"] in ("screens", "share"):   # a handler's own traps ("roll") are his, in any five
                self.assertNotRegex(row["text"], r"\d+ in 10", row)

    def test_an_asked_five_is_read_against_an_asked_base(self):
        """The map's own fetch: a preview five after the move, compared with the five now."""
        leaving, pid, read = self.trade_read()
        after = list(read["five"]["ids"])
        bench = next(i for i, row in read["players"].items() if i not in after and not row.get("leaving"))
        ask = [bench if i == after[-1] else i for i in after]
        again = self.call("lineup_fit", {"without": [leaving], "adding": [pid], "five": ask, "base": read["base_five"]["ids"]})
        self.assertEqual(again["five"]["ids"], ask)
        self.assertEqual(again["base_five"]["ids"], read["base_five"]["ids"])
        self.assertEqual(again["players"][pid]["plan"]["minutes"], read["players"][pid]["plan"]["minutes"],
                         "a preview moves players in or out of the five, never their minutes")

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

    # ---- PASS 6.1: relationships with a tone and a strength in their own five; a group; another team.
    def test_each_relationship_has_a_tone_and_its_own_strength(self):
        """Ball screens and shot demand are neutral (who screens changes the coverage more than the points; shared
        shots cost nothing in themselves), an open roll and a cover help, two rim protectors cost; a cost or a worth in
        points comes from the game's own formula and is said in words."""
        tones = {"screens": "neutral", "share": "neutral", "roll": "helps", "cover": "helps", "rim_overlap": "costs"}
        self.assertNotIn("stopper", FM.KIND_CAT, "the stopper link is gone: the matchup rule reads it as cover")
        for row in self.rows():
            self.assertNotEqual(row["kind"], "stopper")
            self.assertEqual(row["tone"], tones[row["kind"]], row)
            self.assertGreaterEqual(row["strength"], 0.0, row)
            if row["kind"] in ("rim_overlap", "cover"):
                self.assertRegex(row["amount"], r"^Beside .* is worth (under 1 point|about \d+(\.5)? points?) per 100 possessions "
                                                r"(less|more) than beside an average (guard|wing|big)\.$", row)
                self.assertEqual("less" in row["amount"], row["kind"] == "rim_overlap", row)
            else:
                self.assertNotIn("amount", row, row)

    def test_a_relationship_has_its_own_strength_in_each_five(self):
        """The same two players in two fives: the strength is the one of the five it is read in (a screener sets more
        of a handler's screens when the other big sits), and its words match its own number."""
        def key(row):
            return (row["a"], row["b"], row["kind"])
        base = {key(row): row for row in self.read["five"]["links"]}
        differ = 0
        for five in self.read["swaps"].values():
            for row in five["links"]:
                if row["kind"] in ("screens", "share"):
                    n = max(1, round(row["n"] * 10))
                    self.assertIn("all" if n >= 10 else f"about {n} in 10", row["text"], row)
                mine = base.get(key(row))
                if mine and (mine.get("n"), mine.get("size")) != (row.get("n"), row.get("size")):
                    differ += 1
        self.assertGreater(differ, 0, "some relationship is in both fives at another strength")

    def test_a_shown_size_is_the_engine_rule_for_that_pair_in_that_five(self):
        """Review (Dec 15): the number on a relationship is the pair's interaction in the five it is read in, from the
        engine's own rule, and its sentence says exactly what it is. Washington's two rim protectors in their coach's
        five (Davis and Sarr in this career): the engine's rim term (stage2 TeamState: .6 x the five's best rim
        protection + .4 x its average) with both, each replaced by an average player of his size, and both replaced,
        times the points one unit of it takes off a typical offense."""
        from nba_gm_data import pair_fit as PF
        from nba_gm_data.save import canonical_with_save, load_save
        from nba_gm_data.stage2 import game as G
        from nba_gm_data.stage2.engine import league_constants
        lg = league_constants(ROOT)

        def engine_rim(cards):
            team = G.TeamState("t", "T", list(cards), [48.0] * 5, [0, 1, 2, 3, 4], [c.group for c in cards], 0.0, 0.0, lg)
            team.on = [0, 1, 2, 3, 4]
            team.refresh()
            return team.rim

        active = canonical_with_save(self.canonical, load_save(Path(self.save_path)))
        avg = PF._avg_cards(ROOT)
        read = self.call("lineup_fit", {"team": "WAS"})
        rows = [row for row in read["five"]["links"] if row["kind"] == "rim_overlap"]
        self.assertTrue(rows, "Washington's five holds two rim protectors in this career")
        row = rows[0]
        ids = list(read["five"]["ids"])
        cast = FM.players(ROOT, active, ids)
        cards = [cast[i].card for i in ids]
        i, j = ids.index(row["a"]), ids.index(row["b"])
        put = lambda rep: [rep.get(k, c) for k, c in enumerate(cards)]  # noqa: E731
        # Each replaced by an average player of his size (the group his listed position gives him).
        ai, aj = avg[cast[row["a"]].group], avg[cast[row["b"]].group]
        units = engine_rim(cards) - engine_rim(put({i: ai})) - engine_rim(put({j: aj})) + engine_rim(put({i: ai, j: aj}))
        size = units * FM._rim_points(ROOT)
        self.assertLess(size, -0.4)
        self.assertAlmostEqual(row["size"], size, places=2)
        hi, lo = sorted((cast[row["a"]], cast[row["b"]]), key=lambda p: (-p.card.rim_d, p.pid))
        self.assertEqual(row["amount"], f"Beside {hi.short}, {lo.short}'s rim protection is worth {FM.points(size)} per 100 "
                                        f"possessions less than beside an average {hi.group}.")
        # The same pair in another five (an average-sized third big beside them): its own number, from the same rule.
        bench = [pid for pid in read["players"] if pid not in ids]
        bigs = sorted((pid for pid in bench if FM.players(ROOT, active, [pid])[pid].group == "big"),
                      key=lambda pid: -read["players"][pid]["minutes"])
        if bigs:
            out = next(k for k in range(5) if k not in (i, j))
            other = ids[:out] + [bigs[0]] + ids[out + 1:]
            again = self.call("lineup_fit", {"team": "WAS", "five": other, "base": ids})
            cast2 = FM.players(ROOT, active, other)
            cards2 = [cast2[pid].card for pid in other]
            put2 = lambda rep: [rep.get(k, c) for k, c in enumerate(cards2)]  # noqa: E731
            want = (engine_rim(cards2) - engine_rim(put2({i: ai})) - engine_rim(put2({j: aj}))
                    + engine_rim(put2({i: ai, j: aj}))) * FM._rim_points(ROOT)
            same = [r for r in again["five"]["links"] if r["kind"] == "rim_overlap" and {r["a"], r["b"]} == {row["a"], row["b"]}]
            if want <= -0.4:
                self.assertEqual(len(same), 1)
                self.assertAlmostEqual(same[0]["size"], want, places=2)
            else:
                self.assertEqual(same, [], "below the smallest size worth a line")
        # A share's words are the sentence's own (the browser shows them, never its own rounding).
        for five in (read["five"], self.read["five"]):
            for r in five["links"]:
                if r["kind"] in ("screens", "share"):
                    self.assertIn(r["share"], r["text"], r)
        # The cover, when there is one, says from the stopper's side exactly what its number is.
        for r in read["five"]["links"] + self.read["five"]["links"]:
            if r["kind"] == "cover":
                self.assertRegex(r["amount"], r"^Beside \S.*, \S.* guarding their top scorer is worth (under 1 point|about \d+(\.5)? points?) "
                                              r"per 100 possessions more than beside an average (guard|wing|big)\.$")

    def test_ball_screens_are_named_only_in_a_named_five(self):
        """Who sets a handler's screens hangs on exactly who else plays: never said for a pair read in its likely five."""
        for row in self.read["pairs"]:
            if row.get("read_in") == "likely":
                self.assertNotEqual(row["kind"], "screens", row)

    def test_a_group_is_read_pair_by_pair_never_six_on_the_floor(self):
        five = list(self.read["five"]["ids"])
        bench = sorted((pid for pid in self.read["players"] if pid not in five), key=lambda pid: -self.read["players"][pid]["minutes"])
        for group in (five + bench[:2], five[:4]):
            with self.subTest(size=len(group)):
                read = self.call("lineup_fit", {"group": group, "swaps": False})
                self.assertEqual(read["group"]["ids"], group)
                self.assertNotIn("notes", read["group"], "nothing said about the group as one five")
                for row in read["group"]["pairs"]:
                    self.assertTrue({row["a"], row["b"]} <= set(group), row)
                    together = [row["a"], row["b"], *row["with"]]
                    self.assertEqual(len(together), 5, row)
                    self.assertEqual(len(set(together)), 5, "one five, never six on the floor")
                    if row["read_in"] == "five":
                        self.assertEqual(set(together), set(five), "two of the shown five are read in it")
                    else:
                        self.assertEqual(row["read_in"], "likely")
                        self.assertFalse({row["a"], row["b"]} <= set(five) and len(group) > 5)
                        if row["kind"] in ("screens", "share"):
                            self.assertNotRegex(row["text"], r"\d+ in 10", row)
        # A group of six reads each pair in a five drawn from the group first.
        six = five + bench[:1]
        read = self.call("lineup_fit", {"group": six, "swaps": False})
        for row in read["group"]["pairs"]:
            self.assertTrue(set(row["with"]) <= set(six) or len(six) < 5, row)

    def test_another_teams_read_is_theirs_and_leaves_yours_alone(self):
        from nba_gm_data.save import canonical_with_save, load_save
        before = hashlib.md5(Path(self.save_path).read_bytes()).hexdigest()
        save = load_save(Path(self.save_path))
        active = canonical_with_save(self.canonical, save)
        mine = save["meta"]["user_team_id"]
        other = next(t for t in active["teams"] if str(t.get("id")) != str(mine))
        theirs = {str(p["id"]) for p in active["players"] if p.get("team_id") == other["id"]}
        read = self.call("lineup_fit", {"team": other["abbrev"], "without": list(self.read["five"]["ids"][:1]), "adding": []})
        self.assertTrue(read["foreign"])
        self.assertEqual(read["team"]["abbrev"], other["abbrev"])
        self.assertEqual(read["team_id"], str(other["id"]))
        self.assertTrue(set(read["players"]) <= theirs, "their roster only")
        self.assertEqual(len(read["five"]["ids"]), 5)
        self.assertEqual(read["without"], [], "a move of yours never applies to their team")
        self.assertEqual(read["projection"]["source"], "theirs")
        self.assertEqual(read["projection"]["label"], "Their coach's minutes")
        self.assertEqual(hashlib.md5(Path(self.save_path).read_bytes()).hexdigest(), before, "looking stores nothing")
        again = self.call("lineup_fit", {})
        self.assertFalse(again["foreign"])
        self.assertEqual(again["five"]["ids"], self.read["five"]["ids"], "your own read is still yours")
        with self.assertRaises(ValueError):
            self.call("lineup_fit", {"team": "NOT-A-TEAM"})

    def test_shared_shot_demand_stays_neutral(self):
        self.assertIn("cost nothing in themselves", FM.WHY["share"])
        for row in self.rows():
            if row["kind"] == "share":
                self.assertNotRegex(row["text"].lower(), r"hurt|clash|conflict|worse|problem")


if __name__ == "__main__":
    unittest.main()
