"""Starting five: the best ball-handling point guard starts at the point; a 7-footer does not take a better forward's slot.
Rim Protector labels follow the player's own rim rating (Indiana playtest 2026-12-02)."""
import unittest
from unittest.mock import patch

from nba_gm_data import save as engine
from nba_gm_data.role_estimate import assign_estimated_roles, implausible_rim_protector


def player(pid, position, height):
    return {"id": pid, "team_id": "t", "name": pid, "position": position, "height_inches": height}


def attrs(overall, creation=50, passing=50, handle=50, spacing=50, defense=50, rebounding=50, rim=50):
    return {"overall": overall, "creation": creation, "passing": passing, "handle": handle, "spacing": spacing,
            "defense": defense, "rebounding": rebounding, "rim_protection": rim}


def starting_five(players, ratings, minutes):
    canonical = {"players": players}
    with patch.object(engine, "team_rotation_projection", return_value=minutes), \
         patch.object(engine, "player_attribute_summary", side_effect=lambda _, pid: ratings[pid]), \
         patch.object(engine, "unavailable_player_ids_for_starting_five", return_value=set()):
        return engine.auto_starting_five(canonical, {}, "t")


class StartingFiveTests(unittest.TestCase):
    def indiana_like(self, siakam_minutes=30.0, huff_minutes=30.0):
        players = [player("hali", "PG", 77), player("nem", "PG", 76), player("oubre", "SF", 80),
                   player("siakam", "PF", 80), player("zubac", "C", 84), player("huff", "C", 85)]
        ratings = {
            "hali": attrs(71, creation=77, passing=88, handle=92, spacing=82, defense=43, rebounding=28, rim=45),
            "nem": attrs(60, creation=69, passing=79, handle=82, spacing=58, defense=42, rebounding=26, rim=25),
            "oubre": attrs(57, spacing=50, defense=55),
            "siakam": attrs(66, creation=66, passing=61, handle=73, spacing=49, defense=52, rebounding=60, rim=51),
            "zubac": attrs(63, spacing=5, defense=73, rebounding=81, rim=98),
            "huff": attrs(55, spacing=64, defense=58, rebounding=61, rim=90),
        }
        minutes = {"hali": 34, "nem": 30, "oubre": 30, "siakam": siakam_minutes, "zubac": 29, "huff": huff_minutes}
        return players, ratings, minutes

    def test_best_playmaker_starts_at_point_guard(self):
        five = starting_five(*self.indiana_like())
        self.assertEqual(five["1"], "hali")
        self.assertEqual(five["2"], "nem")

    def test_forward_is_not_benched_for_a_worse_centre_at_equal_minutes(self):
        five = starting_five(*self.indiana_like(siakam_minutes=25.0, huff_minutes=25.0))
        self.assertIn("siakam", five.values())
        self.assertEqual(five["4"], "siakam")

    def test_playmaker_swap_respects_position_rules(self):
        # A guard-sized lead playmaker never swaps into a slot the displaced player is barred from.
        self.assertTrue(engine.starting_slot_hard_violation("5", 76.0, ["PG"]))
        players, ratings, minutes = self.indiana_like()
        chosen = [(0, minutes[p["id"]], p["id"], p, ratings[p["id"]]) for p in players[:5]]
        slots = ["1", "2", "3", "4", "5"]
        # the point-guard-heavy player sits at the 5: displaced guard would land at 5, which is barred; no swap
        shuffled = [chosen[1], chosen[2], chosen[3], chosen[4], chosen[0]]
        self.assertEqual(engine.put_playmaker_at_point(slots, shuffled), shuffled)

    def test_point_guard_with_clearly_lesser_passing_does_not_displace(self):
        players, ratings, minutes = self.indiana_like()
        ratings["hali"] = attrs(71, creation=50, passing=50, handle=50, spacing=82, defense=43, rim=45)
        five = starting_five(players, ratings, minutes)
        self.assertEqual(five["1"], "nem")


class RimProtectorLabelTests(unittest.TestCase):
    def league(self):
        players, traits = [], {}
        for i in range(10):
            players.append({"id": f"g{i}", "draft_year": 2015, "position": "PG", "height_inches": 75,
                            "primary_off_role": "Primary Ball Handler", "primary_def_role": "On-Ball Guard"})
            traits[f"g{i}"] = {"shooting": 70 + i, "passing": 80, "rebounding": 40, "rim_deterrence": 30}
            players.append({"id": f"b{i}", "draft_year": 2015, "position": "C", "height_inches": 85,
                            "primary_off_role": "Rollman", "primary_def_role": "Rim Protector"})
            traits[f"b{i}"] = {"shooting": 40, "passing": 45, "rebounding": 85, "rim_deterrence": 85 + i}
        return players, traits

    def test_guard_with_low_rim_rating_loses_rim_protector_label_but_keeps_offence(self):
        players, traits = self.league()
        guard = {"id": "x", "draft_year": 2020, "position": "PG", "height_inches": 77,
                 "primary_off_role": "Primary Ball Handler", "primary_def_role": "Rim Protector"}
        players.append(guard)
        traits["x"] = {"shooting": 75, "passing": 85, "rebounding": 30, "rim_deterrence": 45}
        assign_estimated_roles({"players": players}, traits)
        self.assertEqual(guard["primary_off_role"], "Primary Ball Handler")
        self.assertEqual(guard["primary_def_role"], "On-Ball Guard")

    def test_real_big_men_and_high_rim_forwards_keep_the_label(self):
        players, traits = self.league()
        before = [p["primary_def_role"] for p in players]
        forward = {"id": "f", "draft_year": 2018, "position": "PF", "height_inches": 80,
                   "primary_off_role": "Rollman", "primary_def_role": "Rim Protector"}
        players.append(forward)
        traits["f"] = {"shooting": 40, "passing": 45, "rebounding": 80, "rim_deterrence": 88}
        assign_estimated_roles({"players": players}, traits)
        self.assertEqual(forward["primary_def_role"], "Rim Protector")
        self.assertEqual(before, [p["primary_def_role"] for p in players[:-1]])
        self.assertFalse(implausible_rim_protector({"primary_def_role": "Rim Protector", "position": "C"}, {"rim_deterrence": 40}))


if __name__ == "__main__":
    unittest.main()
