"""PASS7-LOCKER-ROOM: morale that fades, memories that last, trade reactions, and the conversation answers."""
import unittest

from nba_gm_data import locker_room as lr
from nba_gm_data import player_talk_ways as ways


def facts(**over):
    base = {"pid": "p", "voice": "ordinary", "ego": "ordinary", "age": 27.0, "top": "winning", "fair": False, "unfair": False,
            "gap": 4.0, "contender": True, "star_level": False, "broken_recently": 0, "history": [], "trust": 0.0,
            "stage": "restless", "seasons": 2, "starter_level": False, "voiced": "role", "again": False, "_save": None}
    base.update(over)
    return base


class FadeTests(unittest.TestCase):
    def test_a_winning_streak_cannot_pin_morale(self):
        player, team = {"overall": 56.0}, {"overall": 55.0, "chemistry": 55.0, "confidence": 55.0}
        for _ in range(400):          # five seasons of a 65-win team: about what a game adds on average (save.py)
            lr.fade_player(player)
            player["overall"] = min(100.0, player["overall"] + 0.4)
            lr.fade_team(team)
            team["overall"] = min(100.0, team["overall"] + 1.0)
        self.assertLess(player["overall"], 80.0)
        self.assertLess(team["overall"], 90.0)
        self.assertGreater(team["overall"], 70.0)           # a winner is still happier than a middling team

    def test_a_losing_team_recovers_toward_neutral(self):
        team = {"overall": 15.0, "chemistry": 20.0, "confidence": 10.0}
        for _ in range(60):
            lr.fade_team(team)
        self.assertGreater(team["overall"], 35.0)
        self.assertLess(team["overall"], 55.0)

    def test_the_curve_bends_instead_of_clipping(self):
        self.assertEqual(lr.soft_scale(60.0), 60.0)
        self.assertLess(lr.soft_scale(120.0), 100.0)
        self.assertGreater(lr.soft_scale(120.0), lr.soft_scale(100.0))        # elite stays apart from very good
        self.assertGreater(lr.soft_scale(-20.0), 0.0)
        self.assertLess(lr.soft_scale(-20.0), lr.soft_scale(5.0))

    def test_an_old_save_settles_once(self):
        save = {"player_morale": {"a": {"overall": 100.0}}, "team_morale": {"t": {"overall": 99.0, "chemistry": 99.0, "confidence": 99.0}},
                "player_people": {}}
        self.assertTrue(lr.settle_once(save))
        first = save["player_morale"]["a"]["overall"]
        self.assertTrue(75.0 < first < 85.0)
        self.assertFalse(lr.settle_once(save))
        self.assertEqual(save["player_morale"]["a"]["overall"], first)


class MemoryTests(unittest.TestCase):
    def setUp(self):
        self.save = {"state": {"current_date": "2034-12-07"}, "player_people": {}}

    def test_a_hurt_fades_but_trust_outlasts_it(self):
        lr.add_memory(self.save, "a", "friend", "2034-12-07", mood=-4.0, belief=-1.0, trust=-2.0, half_life=60.0)
        now = lr.totals(self.save, "a", "2034-12-07")
        later = lr.totals(self.save, "a", "2035-03-07")      # 90 days on
        self.assertAlmostEqual(now["mood"], -4.0, places=1)
        self.assertGreater(later["mood"], -2.0)                 # most of the hurt is gone ...
        self.assertLess(later["trust"], -1.2)                   # ... what he thinks of management is not

    def test_one_memory_per_event_and_day(self):
        self.assertIsNotNone(lr.add_memory(self.save, "a", "friend", "2034-12-07", mood=-2.0, about_id="x"))
        self.assertIsNone(lr.add_memory(self.save, "a", "friend", "2034-12-07", mood=-2.0, about_id="x"))

    def test_talking_it_through_takes_part_of_the_hurt_and_marks_it_voiced(self):
        entry = lr.add_memory(self.save, "a", "friend", "2034-12-07", mood=-4.0, belief=-1.0, about_id="x")
        self.assertIsNotNone(lr.grievance(self.save, "a", "2034-12-07"))
        lr.talked_about(self.save, "a", entry["id"], shrink=0.4)
        self.assertIsNone(lr.grievance(self.save, "a", "2034-12-07"))     # no second talk about the same hurt
        self.assertGreater(lr.totals(self.save, "a", "2034-12-07")["mood"], -2.5)

    def test_upkeep_drops_faded_memories_and_ones_about_a_team_he_left(self):
        lr.add_memory(self.save, "a", "friend", "2033-01-01", mood=-1.0, half_life=30.0, team_id="t")
        lr.add_memory(self.save, "b", "friend", "2034-12-01", mood=-3.0, half_life=90.0, team_id="old")
        lr.add_memory(self.save, "c", "friend", "2034-12-01", mood=-3.0, half_life=90.0, team_id="t")
        canonical = {"players": [{"id": pid, "team_id": team} for pid, team in (("a", "t"), ("b", "t"), ("c", "t"))]}
        self.save["roster_overrides"] = {}
        self.assertEqual(lr.upkeep(canonical, self.save, "2034-12-07"), 2)
        self.assertEqual(lr.memories_of(self.save, "a"), [])
        self.assertEqual(len(lr.memories_of(self.save, "c")), 1)


class ConversationTests(unittest.TestCase):
    def test_two_players_take_the_same_answer_differently(self):
        vet = facts(age=34.0, ego="professional", voice="patient", top="loyalty")
        kid = facts(age=21.0, ego="difficult", voice="outspoken", top="role")
        self.assertGreater(ways.reaction_score("be_honest", vet), ways.reaction_score("be_honest", kid))
        self.assertGreater(ways.reaction_score("different_role", vet), ways.reaction_score("different_role", kid))
        self.assertEqual(ways.reaction("be_honest", vet)[1], ways.reaction("be_honest", vet)[1])     # no dice

    def test_no_answer_is_best_for_everyone(self):
        approaches = ("be_honest", "explain_value", "different_role", "give_look", "revisit", "firm_no", "shop")
        for who in (facts(age=34.0, ego="professional", top="loyalty"), facts(age=21.0, ego="difficult", top="role"),
                    facts(age=28.0, top="winning", contender=True, star_level=True)):
            best = max(approaches, key=lambda a: ways.reaction_score(a, who))
            self.assertIn(best, approaches)
        bests = {max(approaches, key=lambda a: ways.reaction_score(a, w)) for w in (
            facts(age=34.0, ego="professional", top="loyalty"), facts(age=21.0, ego="difficult", top="role"),
            facts(age=26.0, top="winning", star_level=True, gap=12.0))}
        self.assertGreater(len(bests), 1)

    def test_saying_the_same_thing_again_wears_thin(self):
        said = [{"approach": "be_honest", "reaction": "mixed", "date": "2034-12-01"}]
        self.assertLess(ways.reaction_score("be_honest", facts(history=said)), ways.reaction_score("be_honest", facts()))

    def test_a_broken_promise_makes_a_new_one_harder_to_believe(self):
        self.assertLess(ways.reaction_score("give_look", facts(broken_recently=1)), ways.reaction_score("give_look", facts()))

    def test_closing_the_talk_is_no_longer_the_only_good_answer(self):
        options = ways.pick_options("role", facts(expected=26.0, mpg=18.0, played=20), {}, "2034-12-07")
        keys = [o["key"] for o in options]
        self.assertGreaterEqual(len(keys), 5)
        self.assertIn("whats_wrong", keys)
        self.assertTrue(any(k in keys for k in ("be_honest", "explain_value", "different_role", "give_look", "firm_no")))


class TalkLimitTests(unittest.TestCase):
    """Talking buys patience, not a way to dodge the problem: a repeat talk does less, and a pause does not rewind the clock."""

    def setup(self, **over):
        row = {"stage": "restless", "months": 1, "talks": [], "team_id": "t1", "since": "2034-12-01"}
        save = {"player_morale": {"p": {"overall": 50.0, "role_satisfaction": 40.0, "team_confidence": 50.0,
                                         "contract_satisfaction": 50.0}}, "player_people": {"ladder": {"p": row}}}
        f = facts(first="Pat", last="Lee", name="Pat Lee", team_id="t1", expected=26.0, mpg=18.0, played=20, minutes="18",
                  coach="Coach", ahead="", record="", wins=10, losses=10, **over)
        return save, row, f

    def talk(self, save, row, f, key, day="2034-12-07"):
        return ways.apply_way({"players": []}, save, {"id": "p", "name": "Pat Lee"}, row, key, day, f)

    def gain(self, save):
        return save["player_morale"]["p"]["role_satisfaction"] - 40.0

    def test_a_second_talk_does_less_than_the_first(self):
        save, row, f = self.setup(age=33.0, ego="professional", voice="patient", top="winning")
        first = self.talk(save, row, f, "be_honest")
        gained_first = self.gain(save)
        self.assertEqual(first["outcome"], "lands")
        save2, row2, f2 = self.setup(age=33.0, ego="professional", voice="patient", top="winning",
                                     history=[{"approach": "explain_value", "reaction": "lands", "date": "2034-11-20", "concern": "role"}])
        self.talk(save2, row2, f2, "be_honest")
        self.assertLess(self.gain(save2), gained_first * 0.6)

    def test_a_third_talk_in_a_row_gives_him_no_extra_patience(self):
        history = [{"approach": a, "reaction": "mixed", "date": "2034-11-2%d" % i, "concern": "role"}
                   for i, a in enumerate(("explain_value", "earn_it", "different_role"))]
        save, row, f = self.setup(age=33.0, ego="professional", voice="patient", top="winning", history=history)
        self.talk(save, row, f, "be_honest")
        self.assertNotIn("calm_until", row)

    def test_postponing_again_and_again_only_gets_a_waiting_date(self):
        history = [{"approach": "revisit", "reaction": "lands", "date": "2034-11-10", "concern": "role"}]
        save, row, f = self.setup(age=21.0, ego="difficult", voice="outspoken", top="role", history=history)
        done = self.talk(save, row, f, "revisit")
        self.assertEqual(done["outcome"], "sours")
        self.assertNotIn("calm_until", row)
        self.assertIn("revisit", row)


class TradeNoteTests(unittest.TestCase):
    """The trade room's locker-room note: a few plain lines, only about the user's team, never a number."""

    def setUp(self):
        self.save = {"meta": {"user_team_id": "me"}, "state": {"current_date": "2034-12-07"}}

    @staticmethod
    def ctx(**over):
        base = {"team_id": "me", "name": "Tom Star", "icon": False, "seasons": 2, "asked": False, "granted": False,
                "trouble": False, "deal": None, "expected": 30.0}
        base.update(over)
        return base

    def note(self, context, entries=()):
        return lr.trade_note({}, self.save, {"context": context, "locker": list(entries)})

    def test_an_ordinary_trade_says_nothing(self):
        self.assertEqual(self.note({"a": self.ctx()}), [])

    def test_the_face_of_the_team_is_named(self):
        lines = self.note({"a": self.ctx(icon=True)})
        self.assertEqual([line["kind"] for line in lines], ["cornerstone"])
        self.assertIn("Star", lines[0]["text"])

    def test_a_close_friend_is_named_without_a_number(self):
        entries = [{"team_id": "me", "about_id": "a", "kind": "friend", "name": "Sam Mate", "mood": -2.0}]
        lines = self.note({"a": self.ctx()}, entries)
        self.assertEqual(lines[0]["kind"], "friend")
        self.assertIn("Mate", lines[0]["text"])
        self.assertFalse(any(ch.isdigit() for ch in lines[0]["text"]))

    def test_another_teams_players_never_speak(self):
        self.assertEqual(self.note({"a": self.ctx(team_id="them", icon=True)}), [])

    def test_a_granted_request_reads_as_listening_and_comes_after_the_worries(self):
        context = {"a": self.ctx(granted=True, asked=True), "b": self.ctx(icon=True, name="Ben Face")}
        kinds = [line["kind"] for line in self.note(context)]
        self.assertEqual(kinds, ["cornerstone", "granted"])

    def test_it_never_runs_past_three_lines(self):
        context = {f"p{i}": self.ctx(icon=True, name=f"P{i} Name") for i in range(6)}
        context["g"] = self.ctx(granted=True, asked=True)
        context["t"] = self.ctx(trouble=True)
        self.assertLessEqual(len(self.note(context)), 3)


class RelevanceTests(unittest.TestCase):
    def test_a_fringe_player_leaving_barely_registers(self):
        self.assertEqual(lr.relevance(30.0), 1.0)
        self.assertLess(lr.relevance(8.0), 0.3)


if __name__ == "__main__":
    unittest.main()
