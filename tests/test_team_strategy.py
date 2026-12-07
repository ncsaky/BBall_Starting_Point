"""TEAM-FIT step 4 (read-only): what a computer front office does about its window."""
import unittest

from nba_gm_data import team_strategy as ts


def info(window, best=None, tiers=None, urgency=50, patience=50, used=0, last_push=False):
    return {"window": window, "best": best, "tiers": tiers or {}, "urgency": urgency, "patience": patience,
            "seasons_in_middle": used, "last_push": last_push}


STAR_NOW = {"name": "Stephen Curry", "age": 38, "tier": "core_for_now", "star": True}
STAR_LASTS = {"name": "Nikola Jokic", "age": 31, "tier": "long_term_core", "star": True}
YOUNG_STAR = {"name": "Tyrese Haliburton", "age": 26, "tier": "long_term_core", "star": True}


class StrategyTest(unittest.TestCase):
    def strategy(self, **kw):
        return ts.choose_strategy(info(**kw))[0]

    def test_contenders_and_rising_teams_keep_their_plans(self):
        self.assertEqual(self.strategy(window="peak"), "contend")
        self.assertEqual(self.strategy(window="entering"), "build_up")

    def test_past_its_peak_is_not_selling(self):
        self.assertEqual(self.strategy(window="exiting", best=STAR_NOW, last_push=True), "push_now")
        self.assertEqual(self.strategy(window="exiting", best=STAR_NOW, urgency=70), "push_now")
        self.assertEqual(self.strategy(window="exiting", best=STAR_LASTS), "push_patient")
        self.assertEqual(self.strategy(window="exiting", best=STAR_NOW, tiers={"rising": 1}), "retool")
        # Two aging core players and a front office that won't tear it down: retool, not rebuild.
        self.assertEqual(self.strategy(window="exiting", tiers={"core_for_now": 2}, urgency=80), "retool")
        self.assertEqual(self.strategy(window="exiting", tiers={"core_for_now": 2}, urgency=30), "rebuild")

    def test_the_middle_is_a_place_teams_leave(self):
        self.assertEqual(self.strategy(window="middle", best=YOUNG_STAR, used=0), "push_up")
        # Clock: two seasons, one more for a patient office, one more for a young star.
        _, _, details = ts.choose_strategy(info("middle", best=YOUNG_STAR, patience=80))
        self.assertEqual(details["clock"], 4)
        _, _, details = ts.choose_strategy(info("middle", patience=20))
        self.assertEqual(details["clock"], 1)
        # Out of patience: build around a prime star, retool around a young core, or tear down.
        self.assertEqual(self.strategy(window="middle", best=YOUNG_STAR, tiers={"long_term_core": 1}, used=4), "push_patient")
        self.assertEqual(self.strategy(window="middle", tiers={"rising": 1}, used=2), "retool")
        self.assertEqual(self.strategy(window="middle", used=2), "rebuild")

    def test_a_star_who_may_walk_shortens_the_clock_and_may_be_sold(self):
        walking = {**YOUNG_STAR, "tier": "core_for_now", "age": 29, "unhappy": True, "years_left": 1}
        _, reason, details = ts.choose_strategy(info("middle", best=walking))
        self.assertEqual(details["clock"], 1)
        self.assertTrue(details["sell_star"])
        self.assertIn("rather trade him", reason)

    def test_rebuilding_is_not_tanking_and_sells_aging_stars(self):
        strategy, reason, details = ts.choose_strategy(info("rebuilding"))
        self.assertEqual(strategy, "rebuild")
        self.assertIn("improve each year", reason)
        _, reason, details = ts.choose_strategy(info("rebuilding", best={"name": "Anthony Davis", "tier": "core_for_now",
                                                                         "star": True, "age": 33}))
        self.assertTrue(details["sell_star"])
        self.assertIn("would trade Anthony Davis", reason)

    def test_last_seasons_title_does_not_set_the_strategy(self):
        # User 2026-12-07: a team is not a contender just because it won last year.
        for window, best in (("exiting", STAR_LASTS), ("middle", None), ("rebuilding", None)):
            plain = ts.choose_strategy(info(window, best=best, tiers={"core_for_now": 2}))
            after_title = ts.choose_strategy({**info(window, best=best, tiers={"core_for_now": 2}), "last_rounds": 4})
            self.assertEqual(plain[0], after_title[0])

    def test_a_protected_icon_or_cornerstone_is_not_named_for_sale(self):
        icon = {"name": "Stephen Curry", "tier": "core_for_now", "star": True, "age": 38, "protected": True}
        strategy, reason, details = ts.choose_strategy(info("rebuilding", best=icon))
        self.assertEqual(strategy, "rebuild")
        self.assertNotIn("Curry", reason)
        self.assertFalse(details.get("sell_star"))

    def test_middle_seasons(self):
        self.assertEqual(ts.middle_seasons("2026-27", "2028-29"), 2)
        self.assertEqual(ts.middle_seasons(None, "2028-29"), 0)
        self.assertEqual(set(ts.STRATEGY_PHASE), set(ts.STRATEGIES))


if __name__ == "__main__":
    unittest.main()
