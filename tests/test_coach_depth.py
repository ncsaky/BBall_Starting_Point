import unittest
from statistics import mean

from nba_gm_data import coach_cards, save as sv, staff
from nba_gm_data.game_minutes import play_probability, tonight_rotation

POSITIONS = ["PG", "SG", "SF", "PF", "C", "PG", "SG", "SF", "PF", "C", "G", "F", "FC", "GF"]
PLAN = [36, 34, 32, 30, 28, 24, 20, 14, 10, 6, 4, 2, 0, 0]  # sums to 240


def make_pool(plan=PLAN):
    return [{"player": {"id": f"p{i}", "position": POSITIONS[i % len(POSITIONS)]}, "minutes": float(m)}
            for i, m in enumerate(plan)]


class CoachTraitTests(unittest.TestCase):
    def test_real_coaches_get_measured_values_and_others_a_fixed_draw(self):
        kerr = {"slot": "head_coach", "name": "Steve Kerr", "id": "a"}
        thibs = {"slot": "head_coach", "name": "Tom Thibodeau", "id": "b"}
        self.assertEqual(staff.coach_rotation_depth(kerr), staff.HEAD_COACH_ROTATION_DEPTH["steve kerr"])
        self.assertGreater(staff.coach_rotation_depth(kerr), 0.3)
        self.assertLess(staff.coach_rotation_depth(thibs), -0.4)
        self.assertEqual(staff.coach_rotation_depth({"slot": "offensive_coordinator", "name": "Steve Kerr"}), 0.0)
        coach = {"slot": "head_coach", "name": "Nolan Pierce", "id": "gameplay_staff_x"}
        values = [staff.coach_rotation_depth({**coach, "id": f"g{i}"}) for i in range(300)]
        self.assertEqual(staff.coach_rotation_depth(coach), staff.coach_rotation_depth(dict(coach)))
        self.assertLessEqual(max(abs(v) for v in values), staff.ROTATION_DEPTH_LIMIT)
        self.assertGreater(mean(abs(v) for v in values), 0.15)

    def test_card_shows_the_value_the_engine_uses(self):
        coach = {"slot": "head_coach", "name": "Steve Kerr", "id": "a", "skill_traits": {}, "personality_traits": {}}
        staff.ensure_rotation_depth(coach)
        depth = staff.coach_rotation_depth(coach)
        self.assertAlmostEqual(depth, staff.HEAD_COACH_ROTATION_DEPTH["steve kerr"], places=1)
        row = next(r for r in staff.staff_effect_rows(coach) if r["label"] == "Rotation depth")
        self.assertAlmostEqual(row["value"], staff.rotation_depth_score(depth), places=1)
        self.assertIn("Plays a deep bench", row["description"])
        card = coach_cards.coach_card_details(coach, [coach])
        self.assertAlmostEqual(card["staff"]["personality_traits"]["rotation_depth"], staff.rotation_depth_score(depth))
        self.assertIn("Plays a deep bench", card["descriptions"]["rotation_depth"])
        short = {"slot": "head_coach", "name": "Tom Thibodeau", "id": "b"}
        self.assertIn("Shortens his rotation", staff.rotation_depth_text(staff.coach_rotation_depth(short)))
        self.assertEqual(staff.staff_grade({**coach, "personality_traits": {}}), staff.staff_grade(coach))


class PlanTests(unittest.TestCase):
    def test_average_coach_plan_is_unchanged(self):
        self.assertEqual(sv.star_workload_curve(0.0, 0.0), sv.AI_ROTATION_CURVE)
        self.assertEqual(sv.star_workload_curve(1.3, 0.0), sv.star_workload_curve(1.3))

    def test_depth_moves_minutes_between_ranks_3_to_8_and_9_to_12(self):
        base = sv.AI_ROTATION_CURVE
        for depth in (-0.65, -0.3, 0.3, 0.6):
            curve = sv.star_workload_curve(0.0, depth)
            self.assertAlmostEqual(sum(curve), sum(base), places=9)
            self.assertEqual(curve[:2], base[:2])
            self.assertTrue(all(v >= 0 for v in curve))
            self.assertEqual(sum(curve[8:]) > sum(base[8:]), depth > 0)
            self.assertEqual(sum(curve[2:8]) < sum(base[2:8]), depth > 0)
        short = sv.star_workload_curve(0.0, -0.65)
        self.assertLess(short[8], base[8])
        self.assertGreater(short[6], base[6])

    def test_depth_and_star_workload_combine(self):
        curve = sv.star_workload_curve(1.5, 0.4)
        self.assertAlmostEqual(sum(curve), sum(sv.AI_ROTATION_CURVE), places=9)
        self.assertGreater(curve[0], sv.AI_ROTATION_CURVE[0])


class TonightTests(unittest.TestCase):
    def test_average_coach_rotation_is_identical(self):
        pool = make_pool()
        for i in range(50):
            self.assertEqual(tonight_rotation(pool, "t", f"g{i}", 3), tonight_rotation(pool, "t", f"g{i}", 3, None, 0.0))
        self.assertEqual(play_probability(5.0), play_probability(5.0, 0.0))

    def test_deep_coach_plays_the_end_of_the_bench_more_and_both_hold_the_plan(self):
        pool = make_pool()
        n = 2000
        played = {}
        avg = {}
        for name, depth in (("deep", 0.6), ("short", -0.6)):
            totals = [0.0] * len(pool)
            nights = [0] * len(pool)
            for i in range(n):
                for j, x in enumerate(tonight_rotation(pool, "t", f"g{i}", 13, None, depth)):
                    totals[j] += x["minutes"]
                    nights[j] += x["minutes"] > 0
            played[name], avg[name] = nights, [t / n for t in totals]
        for j in (9, 10, 11):  # plans of 6, 4 and 2 minutes
            self.assertGreater(played["deep"][j], played["short"][j] + 0.05 * n, msg=f"player {j}")
        for name in avg:
            for j, plan in enumerate(PLAN):
                # The end of the bench (plans 2 to 6) holds within 0.2. This pool has only 12 planned players, so the
                # eight-player floor sometimes brings a sitter back (more often for a short-rotation coach); the
                # players just above the bench read up to 1.2 high for that reason, and an average coach shows 0.5.
                self.assertAlmostEqual(avg[name][j], plan, delta=0.2 if 9 <= j <= 11 else 1.2, msg=f"{name} player {j}")
        self.assertGreater(sum(played["deep"][7:12]), sum(played["short"][7:12]))


class StaffGradeSpreadTests(unittest.TestCase):
    def test_spread_is_per_job_over_staff_teams_employ(self):
        rows = [{"id": f"h{i}", "slot": "head_coach", "team_id": "t", "grade": g} for i, g in enumerate([50, 60, 70, 80, 90])]
        rows += [{"id": "free", "slot": "head_coach", "team_id": "", "grade": 99},
                 {"id": "gone", "slot": "head_coach", "team_id": "t", "grade": 1, "market_status": "fired"},
                 {"id": "s1", "slot": "scouting_lead", "team_id": "t", "grade": 61}]
        spreads = coach_cards.league_grade_spreads(rows)
        self.assertEqual(spreads["head_coach"], [50.0, 60.0, 70.0, 80.0, 90.0])
        self.assertEqual(spreads["scouting_lead"], [61.0] * 5)


if __name__ == "__main__":
    unittest.main()
