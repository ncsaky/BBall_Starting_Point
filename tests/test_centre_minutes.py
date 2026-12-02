"""MINUTES-CENTRE-1202: the AI coach keeps about one listed centre on the floor in his healthy plan."""
import unittest

from nba_gm_data import save as sv

CURVE = sv.AI_ROTATION_CURVE
STARTERS = ("g0", "g1", "f0", "f1", "c0")


def roster(centre_overall=(60.0, 55.0, 50.0), creation=50.0):
    """Ten non-centres (guards and forwards, strong creators) and three centres (weak creators)."""
    attrs = {f"g{i}": {"overall": 62.0 - i, "creation": 70.0, "stamina": 65.0} for i in range(5)}
    attrs.update({f"f{i}": {"overall": 61.5 - i, "creation": 62.0, "stamina": 62.0} for i in range(5)})
    attrs.update({f"c{i}": {"overall": o, "creation": creation, "stamina": 55.0} for i, o in enumerate(centre_overall)})
    return attrs, {pid: 0.0 for pid in attrs}


def centre_minutes(plan, centres):
    return sum(plan[pid] for pid in centres)


class CentreMinutesTests(unittest.TestCase):
    def test_without_centres_the_plan_is_unchanged(self):
        attrs, workloads = roster()
        self.assertEqual(sv.ai_coach_workloads(attrs, STARTERS, workloads),
                         sv.ai_coach_workloads(attrs, STARTERS, workloads, centres=frozenset()))

    def test_centres_behind_better_creators_are_moved_up_into_the_band(self):
        attrs, workloads = roster()
        centres = {"c0", "c1", "c2"}
        before = sv.ai_coach_workloads(attrs, (), workloads)
        after = sv.ai_coach_workloads(attrs, (), workloads, centres=centres)
        low, high = sv.CENTRE_MINUTES_BAND
        self.assertLess(centre_minutes(before, centres), low)        # creation and stamina put them last
        self.assertGreaterEqual(centre_minutes(after, centres), low)
        self.assertLessEqual(centre_minutes(after, centres), high)
        self.assertGreater(after["c0"], after["c1"])                   # the best centre plays most
        self.assertAlmostEqual(sum(after.values()), sum(before.values()), delta=.01)
        self.assertEqual(sorted(after.values()), sorted(before.values()))   # same minutes, different order

    def test_a_much_weaker_centre_is_not_forced_in(self):
        attrs, workloads = roster(centre_overall=(40.0, 38.0, 36.0))
        centres = {"c0", "c1", "c2"}
        after = sv.ai_coach_workloads(attrs, STARTERS, workloads, centres=centres)
        before = sv.ai_coach_workloads(attrs, STARTERS, workloads)
        # Every non-centre in the rotation is more than CENTRE_OVERALL_MARGIN points better: nothing moves.
        self.assertEqual(after, before)

    def test_the_better_centre_goes_first_even_behind_a_weaker_centre(self):
        attrs, workloads = roster(centre_overall=(41.0, 60.0, 40.0))
        order = sorted(attrs, key=lambda pid: (-(.35 * attrs[pid]["overall"] + .26 * attrs[pid]["creation"]
                                                 + .48 * attrs[pid]["stamina"]), pid))
        # Put the weak centre directly ahead of the good one, as the coach's order can.
        order.remove("c1")
        order.insert(order.index("c0") + 1, "c1")
        out = sv.balance_centre_minutes(order, attrs, {"c0", "c1", "c2"}, CURVE)
        self.assertLess(out.index("c1"), out.index("c0"))
        self.assertLess(out.index("c1"), 10)

    def test_too_many_centre_minutes_are_cut(self):
        attrs = {f"c{i}": {"overall": 66.0 - i, "creation": 50.0, "stamina": 60.0} for i in range(3)}
        attrs.update({f"g{i}": {"overall": 62.0 - .5 * i, "creation": 65.0, "stamina": 60.0} for i in range(9)})
        order = ["c0", "c1", "c2"] + [f"g{i}" for i in range(9)]
        centres = {"c0", "c1", "c2"}
        self.assertGreater(sum(CURVE[:3]), sv.CENTRE_MINUTES_BAND[1])
        out = sv.balance_centre_minutes(order, attrs, centres, CURVE)
        got = sum(CURVE[i] for i, pid in enumerate(out[:len(CURVE)]) if pid in centres)
        self.assertLessEqual(got, sv.CENTRE_MINUTES_BAND[1])
        self.assertEqual(out[0], "c0")                                   # the best centre keeps his place
        # ... and a centre is not cut behind a player more than CENTRE_OVERALL_MARGIN points worse.
        attrs["g6"]["overall"] = attrs["g7"]["overall"] = attrs["g8"]["overall"] = 40.0
        blocked = sv.balance_centre_minutes(order, attrs, centres, CURVE)
        self.assertLess(blocked.index("c1"), blocked.index("g6"))

    def test_a_plan_inside_the_band_is_left_alone(self):
        attrs = {f"p{i}": {"overall": 60.0 - i, "creation": 55.0, "stamina": 55.0} for i in range(12)}
        order = sorted(attrs)
        centres = {"p0", "p7"}    # 36 + 16.3 minutes: inside
        self.assertEqual(sv.balance_centre_minutes(order, attrs, centres, CURVE), order)

    def test_reassessment_passes_the_listed_centres(self):
        seen = {}
        original = sv.balance_centre_minutes

        def spy(order, attrs, centres, curve):
            seen.update({pid: pid in centres for pid in attrs})
            return original(order, attrs, centres, curve)

        players = [{"id": f"x{i}", "position": pos} for i, pos in enumerate(("C", "PF/C", "PF", "SG", "PG", "SF"))]
        attrs = {p["id"]: {"overall": 55.0, "creation": 55.0, "stamina": 55.0} for p in players}
        sv.balance_centre_minutes = spy
        try:
            from nba_gm_data.input_estimator import _position
            centres = frozenset(p["id"] for p in players if _position(p) == "big")
            sv.ai_coach_workloads(attrs, (), {pid: 0.0 for pid in attrs}, centres=centres)
        finally:
            sv.balance_centre_minutes = original
        self.assertEqual({pid for pid, c in seen.items() if c}, {"x0", "x1"})


if __name__ == "__main__":
    unittest.main()
