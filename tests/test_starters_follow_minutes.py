"""Setting minutes on the depth chart moves the starting five (user, 2026-12-07)."""
import unittest

from nba_gm_data.save import starting_five_after_minutes


def player(pid, position, height=79):
    return {"id": pid, "name": pid, "position": position, "height_inches": height}


class StartersFollowMinutesTests(unittest.TestCase):
    canonical = {"players": [
        player("pg", "PG", 75), player("sg", "SG", 77), player("sf", "SF", 79), player("pf", "PF", 81),
        player("c", "C", 83), player("forward", "PF", 81), player("guard", "PG", 74), player("big", "C", 84),
    ]}
    five = {"1": "pg", "2": "sg", "3": "sf", "4": "pf", "5": "c"}
    before = {"pg": 32, "sg": 30, "sf": 30, "pf": 31, "c": 30, "forward": 22, "guard": 16, "big": 18}

    def after(self, **changes):
        return starting_five_after_minutes(self.canonical, self.five, self.before, {**self.before, **changes}, set())

    def test_a_starter_cut_below_a_reserve_at_his_position_gives_up_the_spot(self):
        self.assertEqual(self.after(pf=14, forward=30)["4"], "forward")

    def test_a_reserve_at_another_position_does_not_take_the_spot(self):
        self.assertEqual(self.after(pf=14, forward=10, guard=33)["4"], "pf")

    def test_nothing_moves_while_the_starter_still_plays_more(self):
        self.assertEqual(self.after(pf=24, forward=23), self.five)

    def test_an_injured_reserve_is_not_promoted(self):
        after = {**self.before, "pf": 14, "forward": 30}
        five = starting_five_after_minutes(self.canonical, self.five, self.before, after, {"forward"})
        self.assertNotEqual(five["4"], "forward")

    def test_a_five_that_already_had_a_lighter_starter_is_left_alone(self):
        before = {**self.before, "pf": 12, "forward": 30}
        five = starting_five_after_minutes(self.canonical, self.five, before, {**before, "pg": 34}, set())
        self.assertEqual(five, self.five)


if __name__ == "__main__":
    unittest.main()
