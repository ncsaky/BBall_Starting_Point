import unittest

from nba_gm_data.game_minutes import TONIGHT_MAX, tonight_rotation

POSITIONS = ["PG", "SG", "SF", "PF", "C", "PG", "SG", "SF", "PF", "C", "G", "F", "FC", "GF"]
PLAN = [36, 34, 32, 30, 28, 24, 20, 14, 10, 6, 4, 2, 0, 0]  # sums to 240


def make_pool(plan=PLAN):
    return [{"player": {"id": f"p{i}", "position": POSITIONS[i % len(POSITIONS)]}, "minutes": float(m)}
            for i, m in enumerate(plan)]


class TonightRotationTests(unittest.TestCase):
    def test_end_of_bench_sits_some_nights_and_averages_to_plan(self):
        pool = make_pool()
        nights = [tonight_rotation(pool, "t", f"g{i}", 3) for i in range(2000)]
        four = [n[10]["minutes"] for n in nights]
        self.assertTrue(any(m == 0 for m in four))
        self.assertTrue(any(m > 4 for m in four))
        self.assertAlmostEqual(sum(four) / len(four), 4, delta=0.2)

    def test_minutes_add_to_240_cap_and_zero_plan(self):
        pool = make_pool()
        for i in range(300):
            night = tonight_rotation(pool, "t", f"g{i}", 5)
            self.assertEqual(sum(round(x["minutes"] * 100) for x in night), 24000)
            self.assertTrue(all(0 <= x["minutes"] <= max(TONIGHT_MAX, 48) for x in night))
            self.assertTrue(all(x["minutes"] <= 48 for x in night))
            self.assertEqual(night[12]["minutes"], 0)
            self.assertEqual(night[13]["minutes"], 0)

    def test_nobody_sits_with_only_eight_players_planned(self):
        pool = make_pool([34, 32, 30, 28, 26, 24, 14, 6, 0, 0, 0, 0, 0, 0][:14])
        pool[6]["minutes"] = 16.0
        pool[7]["minutes"] = 6.0
        pool[0]["minutes"] = 36.0
        pool[5]["minutes"] = 24.0
        self.assertEqual(sum(x["minutes"] > 0 for x in pool), 8)
        for i in range(300):
            night = tonight_rotation(pool, "t", f"g{i}", 9)
            self.assertEqual(sum(x["minutes"] > 0 for x in night), 8)

    def test_other_players_keep_their_season_average(self):
        pool = make_pool()
        n = 2000
        totals = [0.0] * len(pool)
        for i in range(n):
            for j, x in enumerate(tonight_rotation(pool, "t", f"g{i}", 11)):
                totals[j] += x["minutes"]
        for j, plan in enumerate(PLAN):
            self.assertAlmostEqual(totals[j] / n, plan, delta=0.3, msg=f"player {j}")

    def test_same_seed_same_rotation_and_new_game_differs(self):
        pool = make_pool()
        a = tonight_rotation(pool, "t", "g1", 7)
        self.assertEqual(a, tonight_rotation(pool, "t", "g1", 7))
        self.assertNotEqual(a, tonight_rotation(pool, "t", "g2", 7))
        self.assertEqual([x["minutes"] for x in pool], [float(m) for m in PLAN])

    def test_short_handed_pool_is_returned_unchanged(self):
        pool = make_pool([48, 48, 48, 48, 48] + [0] * 9)
        self.assertEqual([x["minutes"] for x in tonight_rotation(pool, "t", "g1", 1)], [x["minutes"] for x in pool])

    def test_a_starter_never_sits(self):
        pool = make_pool()
        starters = {"p0", "p1", "p2", "p3", "p8"}  # a 10-minute plan who starts tonight
        for i in range(500):
            night = tonight_rotation(pool, "t", f"g{i}", 13, starters)
            self.assertGreater(night[8]["minutes"], 0)


if __name__ == "__main__":
    unittest.main()
