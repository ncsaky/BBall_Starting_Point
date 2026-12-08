"""The win-now / youth minutes rule on Home's depth chart (user, 2026-12-07; minutes_rule.py)."""
import unittest
from unittest import mock

from nba_gm_data import minutes_rule
from nba_gm_data.save import starting_lineup_slots, team_rotation_projection

# id: (position, height, age, overall today, average overall over the next five seasons)
PLAYERS = {
    "vet_pg": ("PG", 75, 31, 84, 76), "vet_sg": ("SG", 77, 30, 82, 74), "vet_sf": ("SF", 79, 29, 80, 74),
    "vet_pf": ("PF", 81, 28, 81, 77), "vet_c": ("C", 83, 32, 83, 73), "vet_bench": ("SF", 79, 33, 74, 66),
    "kid_pg": ("PG", 75, 20, 68, 78), "kid_sg": ("SG", 77, 19, 66, 77), "kid_sf": ("SF", 79, 21, 70, 76),
    "kid_pf": ("PF", 81, 22, 69, 75), "kid_c": ("C", 83, 20, 67, 79), "kid_g": ("SG", 76, 22, 60, 63),
    "kid_f": ("PF", 80, 23, 61, 64),
}
VETERANS = {pid for pid in PLAYERS if pid.startswith("vet")}


def league():
    return {"meta": {"current_date": "2027-01-31"}, "players": [
        {"id": pid, "name": pid, "team_id": "t", "position": position, "height_inches": height, "age": age}
        for pid, (position, height, age, _, _) in PLAYERS.items()]}


def save(**extra):
    return {"meta": {"user_team_id": "t"}, "health_states": [], **extra}


class MinutesRuleTests(unittest.TestCase):
    def setUp(self):
        minutes_rule._FIVES.clear()
        for target, value in (
            ("nba_gm_data.save.player_display_attribute_summary", lambda _, pid: {"overall": PLAYERS[pid][3]}),
            ("nba_gm_data.save.player_attribute_summary", lambda _, pid: {"overall": PLAYERS[pid][3]}),
            ("nba_gm_data.minutes_rule.long_run_overall", lambda _, player, now: PLAYERS[player["id"]][4]),
        ):
            patcher = mock.patch(target, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def minutes(self, youth, **extra):
        return team_rotation_projection(league(), save(minutes_rules={"t": {"youth": youth}}, **extra), "t", integer=True)

    def test_win_now_starts_the_best_players_and_orders_the_bench_by_overall(self):
        state = save(minutes_rules={"t": {"youth": 0}})
        five = starting_lineup_slots(league(), state, "t", persist=False)
        self.assertEqual(set(five.values()), {"vet_pg", "vet_sg", "vet_sf", "vet_pf", "vet_c"})
        minutes = self.minutes(0)
        self.assertEqual(sum(minutes.values()), 240)
        self.assertGreater(minutes["vet_bench"], minutes["kid_sf"])

    def test_the_youth_end_plays_every_prospect_ahead_of_every_veteran(self):
        minutes = self.minutes(100)
        self.assertEqual(sum(minutes.values()), 240)
        self.assertEqual({pid for pid in VETERANS if minutes[pid]}, set())
        self.assertGreater(min(minutes[pid] for pid in PLAYERS if pid not in VETERANS), 0)

    def test_the_middle_keeps_veterans_in_the_rotation(self):
        minutes = self.minutes(50)
        self.assertEqual(sum(minutes.values()), 240)
        self.assertTrue(any(minutes[pid] >= 15 for pid in VETERANS))
        self.assertGreater(minutes["kid_c"], self.minutes(0)["kid_c"])

    def test_an_injured_player_gets_nothing_and_the_total_holds(self):
        hurt = [{"player_id": "vet_pg", "available": False, "games_remaining": 5, "status": "out"}]
        with mock.patch("nba_gm_data.save.player_unavailable_for_rotation", lambda state: bool(state)):
            minutes = team_rotation_projection(
                league(), save(minutes_rules={"t": {"youth": 0}}) | {"health_states": hurt}, "t", integer=True)
        self.assertEqual(minutes["vet_pg"], 0)
        self.assertEqual(sum(minutes.values()), 240)

    def test_switching_off_brings_back_your_own_minutes_and_five(self):
        mine = {pid: 0 for pid in PLAYERS} | {pid: 48 for pid in ("kid_pg", "kid_sg", "kid_sf", "kid_pf", "kid_c")}
        five = {"slots": {"1": "kid_pg", "2": "kid_sg", "3": "kid_sf", "4": "kid_pf", "5": "kid_c"}, "source": "user"}
        state = save(rotation_overrides={"t": mine}, starting_lineups={"t": five})
        minutes_rule.apply_plan(league(), state, "t", "rule", 0)
        self.assertLess(team_rotation_projection(league(), state, "t", integer=True)["kid_pg"], 48)
        self.assertEqual(state["starting_lineups"]["t"]["source"], "rule")
        minutes_rule.apply_plan(league(), state, "t", "rule", 20)   # moving the slider keeps the first five remembered
        minutes_rule.apply_plan(league(), state, "t", "off")
        self.assertEqual(state["starting_lineups"]["t"], five)
        self.assertEqual(team_rotation_projection(league(), state, "t", integer=True)["kid_pg"], 48)

    def test_previewing_on_a_copy_leaves_the_save_alone(self):
        state = save(rotation_overrides={"t": {"kid_pg": 48}}, starting_lineups={})
        plan = dict(state)
        minutes_rule.apply_plan(league(), plan, "t", "reset")
        self.assertEqual(state["rotation_overrides"], {"t": {"kid_pg": 48}})
        self.assertEqual(plan["rotation_overrides"], {})

    def test_taking_over_by_hand_keeps_the_rules_minutes(self):
        state = save(minutes_rules={"t": {"youth": 100}})
        ruled = minutes_rule.rule_minutes(league(), state, "t")
        minutes_rule.release_rule(league(), state, "t")
        self.assertNotIn("t", state["minutes_rules"])
        self.assertEqual(state["rotation_overrides"]["t"], ruled)


if __name__ == "__main__":
    unittest.main()
