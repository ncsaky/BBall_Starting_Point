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


class RelevanceTests(unittest.TestCase):
    def test_a_fringe_player_leaving_barely_registers(self):
        self.assertEqual(lr.relevance(30.0), 1.0)
        self.assertLess(lr.relevance(8.0), 0.3)


if __name__ == "__main__":
    unittest.main()
