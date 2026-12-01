"""Player value fitted to real impact keeps the existing rating scale and follows the fitted order."""
import unittest
from pathlib import Path

from nba_gm_data import impact_value as iv

ROOT = Path(__file__).resolve().parents[1]


class MappingTests(unittest.TestCase):
    def test_rank_mapping_keeps_the_target_scale_and_the_prediction_order(self):
        predictions = {f"p{i}": {"offense": i * 0.1, "defense": -i * 0.05, "overall": i * 0.05} for i in range(100)}
        target = [40.0 + i * 0.3 for i in range(100)]          # existing scale, e.g. legacy overall
        tables = iv.build_tables(predictions, {"overall": target, "defense": target})
        mapped = [iv.mapped(tables, predictions[f"p{i}"], "overall") for i in range(100)]
        self.assertEqual(mapped, sorted(mapped))                  # order follows the prediction
        self.assertGreaterEqual(min(mapped), min(target))         # stays inside the existing range
        self.assertLessEqual(max(mapped), max(target))
        self.assertAlmostEqual(sorted(mapped)[50], sorted(target)[50], delta=0.5)   # same middle
        defense = [iv.mapped(tables, predictions[f"p{i}"], "defense") for i in range(100)]
        self.assertEqual(defense, sorted(defense, reverse=True))  # defense side used for defense


class NoHardTopTests(unittest.TestCase):
    """RATING-CEILING (2026-11-21): the AI's value map is continuous and has no top."""

    def setUp(self):
        self.predictions = {f"p{i}": {"offense": 0.0, "defense": 0.0, "overall": i * 0.1} for i in range(60)}
        # A summary-scale table rounded to 0.1 with tied runs, like the legacy league table.
        target = [round(50 + (i // 3) * 0.9, 1) for i in range(60)]
        self.target = target
        self.tables = iv.build_tables(self.predictions, {"overall": iv.unround(target)})

    def value(self, overall):
        return iv.mapped(self.tables, {"offense": 0.0, "defense": 0.0, "overall": overall}, "overall")

    def test_baseline_players_stay_close_and_the_ends_stay_exact(self):
        # RATING-STEPS (2026-11-30): the map's steps are evened out, so a baseline player may move by a little.
        for i in range(60):
            self.assertAlmostEqual(self.value(i * 0.1), sorted(self.target)[i], delta=0.95)
        spread = sorted(iv.unround(self.target))
        self.assertAlmostEqual(self.value(0.0), spread[0], places=9)
        self.assertAlmostEqual(self.value(5.9), spread[-1], places=9)

    def test_a_shelf_and_a_cliff_are_evened_out(self):
        # An opening-day league like the real one near the top: ten players on almost one number, then a gap.
        fitted = [i * 0.1 for i in range(40)]
        scale = [50 + i * 0.5 for i in range(20)] + [60.0 + i * 0.02 for i in range(10)] + [66 + i * 0.5 for i in range(10)]
        exact = {"source": fitted, "target": scale}
        xs, ys = iv.smooth_pairs(fitted, scale)
        self.assertEqual(xs, sorted(xs))
        self.assertEqual(ys, sorted(ys))

        def biggest_and_smallest_step(source, target):
            steps = [iv._carry(source, target, x / 100 + 0.2) - iv._carry(source, target, x / 100) for x in range(150, 360)]
            return max(steps), min(steps)

        old_big, old_small = biggest_and_smallest_step(exact["source"], exact["target"])
        new_big, new_small = biggest_and_smallest_step(xs, ys)
        self.assertGreater(old_big, 5.0)      # the gap, crossed in one small step
        self.assertLess(old_small, 0.05)      # the shelf: the same step worth almost nothing
        self.assertLess(new_big, old_big / 2)
        self.assertGreater(new_small, old_small * 5)

    def test_the_game_sims_own_scale_keeps_the_exact_rank_match(self):
        target = [float(i) ** 1.5 for i in range(60)]
        tables = iv.build_tables(self.predictions, {"sim_impact": target, "overall": target})
        self.assertEqual(tables["sim_impact"]["target"], sorted(target))
        self.assertNotEqual(tables["overall"]["target"], sorted(target))

    def test_no_flat_stretches_no_repeated_values_and_no_top(self):
        xs = [x / 100 for x in range(-200, 1200)]
        values = [self.value(x) for x in xs]
        self.assertTrue(all(b > a for a, b in zip(values, values[1:])))
        self.assertGreater(self.value(8.0), max(self.target) + 1.0)     # beyond the best baseline player: keeps rising
        self.assertLess(self.value(-1.0), min(self.target))

    def test_unround_stays_inside_each_rounding_interval(self):
        values = [74.2, 74.2, 73.9, 73.9, 73.9, 75.7]
        out = iv.unround(values)
        self.assertEqual([round(v, 1) for v in out], sorted(values))
        self.assertTrue(all(b > a for a, b in zip(out, out[1:])))
        self.assertEqual(iv.unround([1.0, 2.0]), [1.0, 2.0])

    def test_mapped_is_the_inverse_of_impact_from_summary(self):
        source, target = self.tables["overall"]["source"], self.tables["overall"]["target"]
        for x in (-1.0, 0.33, 2.71, 5.9, 7.5):
            self.assertAlmostEqual(iv._carry(target, source, self.value(x)), x, places=9)


@unittest.skipUnless((ROOT / iv.FIT_FILE).exists(), "impact fit not present")
class FitFileTests(unittest.TestCase):
    def test_fit_has_both_sides_and_reasonable_validation(self):
        fit = iv.load_fit(ROOT)
        self.assertEqual(set(fit["coefficients"]), {"offense", "defense"})
        for side in ("offense", "defense"):
            self.assertEqual(len(fit["coefficients"][side]["weights"]), len(iv.PREDICTORS))
        self.assertGreater(fit["cv_weighted_corr"]["overall"], 0.7)

    def test_rim_protector_beats_small_guard_on_defense(self):
        fit = iv.load_fit(ROOT)
        big = {t: 50.0 for t in iv.LEGACY_TRAITS}; big.update(rim_deterrence=95.0, defensive_effort=85.0)
        guard = {t: 50.0 for t in iv.LEGACY_TRAITS}; guard.update(rim_deterrence=20.0, defensive_effort=40.0)
        self.assertGreater(iv.predict(fit, big, {"height_inches": 85})["defense"],
                           iv.predict(fit, guard, {"height_inches": 74})["defense"])

    def test_involvement_pays_off_with_skill_and_better_skill_never_lowers_value(self):
        fit = iv.load_fit(ROOT)
        traits = {t: 50.0 for t in iv.LEGACY_TRAITS}

        def inputs(grade, involvement):
            ids = [i for group in ("in_shooting", "in_creation", "in_finishing") for i in iv.INPUT_GROUPS[group]]
            out = {i: {"value": {"grade": grade}} for i in ids}
            out["T08"] = {"value": {"probability": involvement}}
            return out

        def offense(grade, involvement):
            return iv.predict(fit, traits, {"height_inches": 78}, {}, inputs(grade, involvement))["offense"]

        for involvement in (0.12, 0.30, 0.50):
            values = [offense(g, involvement) for g in (30, 45, 60, 75, 90)]
            self.assertEqual(values, sorted(values), involvement)            # monotone in skill at every usage level
        # Taking on more of the offense is worth more to a skilled creator than to an unskilled one.
        self.assertGreater(offense(80, 0.45) - offense(80, 0.20), offense(40, 0.45) - offense(40, 0.20))

    def test_offensive_rebounding_adds_offense_only(self):
        fit = iv.load_fit(ROOT)
        traits = {t: 50.0 for t in iv.LEGACY_TRAITS}
        values = []
        for rating in (20.0, 60.0, 85.0, 95.0, 99.0):
            values.append(iv.predict(fit, {**traits, "offensive_rebounding": rating}, {"height_inches": 83}, {}, {}))
        offense = [v["offense"] for v in values]
        self.assertEqual(offense, sorted(offense))                       # a better rebounder never loses value
        self.assertGreater(offense[-1] - offense[2], 0.2)                # the top crashers separate (production scale)
        self.assertEqual(len({round(v["defense"], 9) for v in values}), 1)   # no defensive credit for crashing

    def test_defense_groups_count_for_defense_only_and_elite_rim_protection_separates(self):
        fit = iv.load_fit(ROOT)
        traits = {t: 50.0 for t in iv.LEGACY_TRAITS}

        def value(interior, rest=55.0, rim=50.0):
            inputs = {i: {"value": {"grade": rest}} for group in iv.DEFENSE_GROUPS for i in iv.INPUT_GROUPS[group]}
            inputs.update({i: {"value": {"grade": interior}} for i in iv.INPUT_GROUPS["in_def_interior"]})
            return iv.predict(fit, {**traits, "rim_deterrence": rim}, {"height_inches": 84}, {}, inputs)

        grades = (40.0, 50.0, 60.0, 70.0, 80.0, 90.0, 100.0)
        values = [value(g) for g in grades]
        self.assertEqual(len({round(v["offense"], 9) for v in values}), 1)      # defensive skill is not offense
        defense = [v["defense"] for v in values]
        self.assertEqual(defense, sorted(defense))                               # better never lowers value
        self.assertGreater(defense[-1] - defense[-3], defense[2] - defense[0])   # elite steps are worth more (convex)
        self.assertGreater(value(85.0, rim=105.0)["defense"], value(85.0, rim=95.0)["defense"])   # no cap at the top
        # A specialist with elite interior skills and ordinary perimeter skills is not averaged away: he beats an
        # all-round defender with the same average across the defensive skills.
        n_int = len(iv.INPUT_GROUPS["in_def_interior"])
        n_all = sum(len(iv.INPUT_GROUPS[g]) for g in iv.DEFENSE_GROUPS)
        rest = (60.0 * n_all - 90.0 * n_int) / (n_all - n_int)
        self.assertGreater(value(90.0, rest=rest, rim=70.0)["defense"], value(60.0, rest=60.0, rim=70.0)["defense"])

    def test_rebound_production_scale_is_monotone_and_not_clipped(self):
        points = [iv.orb_per75(x) for x in range(0, 111, 5)]
        self.assertEqual(points, sorted(points))
        self.assertGreater(iv.orb_per75(108.0), iv.orb_per75(103.0))  # beyond the last knot the top keeps rising


if __name__ == "__main__":
    unittest.main()
