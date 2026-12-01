"""STAR-LINES (2026-11-30): how a team's points are shared when its players' scoring rates add up to more than it
scores. A proportional cut cost the best scorers the most shots (6 players at 25 points a game against a real 13);
the cut now falls mostly on the bottom of the rotation."""
from __future__ import annotations

import unittest
from unittest import mock

from nba_gm_data import sim

MINUTES = [36.0, 34.0, 32.0, 30.0, 28.0, 24.0, 20.0, 16.0, 12.0, 8.0]
RATES = [30.0, 22.0, 18.0, 15.0, 13.0, 16.0, 12.0, 11.0, 14.0, 10.0]


def fitted_points() -> float:
    return sum(m * r / 36.0 for m, r in zip(MINUTES, RATES))


class SharedScoringTests(unittest.TestCase):
    def shares(self, team_points: float, cut_power: float) -> list[float]:
        with mock.patch.object(sim, "SCORING_CUT_POWER", cut_power):
            return sim.shared_scoring_expectations(MINUTES, RATES, team_points)

    def test_switched_off_it_is_the_plain_proportion(self) -> None:
        team = 0.93 * fitted_points()
        plain = [team * m * r / 36.0 / fitted_points() for m, r in zip(MINUTES, RATES)]
        for got, want in zip(self.shares(team, 0.0), plain):
            self.assertAlmostEqual(got, want, places=9)

    def test_the_team_total_is_always_handed_out_exactly(self) -> None:
        for share in (0.6, 0.85, 0.93, 1.0, 1.1, 1.4):
            for cut_power in (0.0, 1.0, 2.0, 3.0):
                team = share * fitted_points()
                self.assertAlmostEqual(sum(self.shares(team, cut_power)), team, places=6, msg=(share, cut_power))

    def test_rates_that_add_up_to_the_team_total_are_left_alone(self) -> None:
        team = fitted_points()
        for got, m, r in zip(self.shares(team, 2.0), MINUTES, RATES):
            self.assertAlmostEqual(got, m * r / 36.0, places=6)

    def test_a_shortfall_comes_mostly_from_the_bottom_of_the_rotation(self) -> None:
        team = 0.93 * fitted_points()                       # the rates add up to 107.5% of what the team scores
        new, old = self.shares(team, 2.0), self.shares(team, 0.0)
        kept_new = [got / (m * r / 36.0) for got, m, r in zip(new, MINUTES, RATES)]
        self.assertAlmostEqual(old[0] / (MINUTES[0] * RATES[0] / 36.0), 0.93, places=6)   # plain: everyone keeps 93%
        self.assertGreater(kept_new[0], 0.97)               # the 30-point scorer keeps nearly all of his rate
        self.assertLess(kept_new[-1], 0.85)                 # the 10-point bench player gives up the most
        by_rate = sorted(zip(RATES, kept_new))
        self.assertEqual([kept for _, kept in by_rate], sorted(kept for _, kept in by_rate))   # more rate, more kept
        # Nobody passes anybody: points per minute still follow the rates' order.
        per_minute = sorted(zip(RATES, (got / m for got, m in zip(new, MINUTES))))
        self.assertEqual([value for _, value in per_minute], sorted(value for _, value in per_minute))

    def test_nobody_is_cut_below_the_floor_however_big_the_shortfall(self) -> None:
        team = 0.45 * fitted_points()
        shares = self.shares(team, 2.0)
        self.assertAlmostEqual(sum(shares), team, places=6)
        self.assertTrue(all(value > 0 for value in shares))

    def test_a_short_handed_night_scales_everyone_up_in_proportion(self) -> None:
        team = 1.2 * fitted_points()
        for got, m, r in zip(self.shares(team, 2.0), MINUTES, RATES):
            self.assertAlmostEqual(got, 1.2 * m * r / 36.0, places=6)

    def test_the_rule_is_on(self) -> None:
        self.assertEqual(sim.SCORING_CUT_POWER, 2.0)
        self.assertEqual(sim.SCORING_SHARE_POWER, 1.0)

    def test_an_empty_or_scoreless_group_gets_nothing(self) -> None:
        with mock.patch.object(sim, "SCORING_CUT_POWER", 2.0):
            self.assertEqual(sim.shared_scoring_expectations([], [], 100.0), [])
            self.assertEqual(sim.shared_scoring_expectations([10.0, 0.0], [0.0, 20.0], 100.0), [0.0, 0.0])


if __name__ == "__main__":
    unittest.main()
