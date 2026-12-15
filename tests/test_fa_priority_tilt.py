"""PASS 5: a free agent's own money and winning priorities tilt how he weighs a team's offer (play.fa_priority_tilt).

The tilt is his, the same for every team bidding on him; it is bounded, so it only decides close calls; the default
priorities change nothing; and it can be switched off.
"""
from __future__ import annotations

import unittest
from unittest import mock

from nba_gm_data import play


def league(money: float, winning: float) -> dict:
    return {"player_contract_preferences": [{"player_id": "p1", "priorities": {"money": money, "winning": winning}}]}


class PriorityTiltTests(unittest.TestCase):
    def test_default_priorities_change_nothing(self):
        with mock.patch.object(play, "FA_PRIORITY_TILT", True):
            self.assertEqual(play.fa_priority_tilt(league(62.0, 55.0), "p1"), (1.0, 0.0))

    def test_money_first_weighs_the_team_less_and_winning_first_weighs_winning_more(self):
        with mock.patch.object(play, "FA_PRIORITY_TILT", True):
            scale, shift = play.fa_priority_tilt(league(80.0, 55.0), "p1")
            self.assertLess(scale, 1.0)
            self.assertEqual(shift, 0.0)
            scale, shift = play.fa_priority_tilt(league(62.0, 70.0), "p1")
            self.assertEqual(scale, 1.0)
            self.assertGreater(shift, 0.0)

    def test_bounded_however_extreme(self):
        with mock.patch.object(play, "FA_PRIORITY_TILT", True):
            for money, winning in ((99.0, 99.0), (1.0, 1.0)):
                scale, shift = play.fa_priority_tilt(league(money, winning), "p1")
                self.assertGreaterEqual(scale, 1.0 - play.TILT_CONTEXT - 1e-9)
                self.assertLessEqual(scale, 1.0 + play.TILT_CONTEXT + 1e-9)
                self.assertLessEqual(abs(shift), play.TILT_WINNING + 1e-9)

    def test_off_switch(self):
        with mock.patch.object(play, "FA_PRIORITY_TILT", False):
            self.assertEqual(play.fa_priority_tilt(league(99.0, 99.0), "p1"), (1.0, 0.0))

    def test_each_length_scores_as_a_direct_call_with_the_tilt(self):
        # Review fix (Dec 15): user_offer_contexts swaps the security part of the 1-year score for each length; with
        # the tilt scaling the whole context around 50, the swapped part must be scaled too, or the user's 4-5 year
        # offers read up to ~0.5 context points off an identical AI bid.
        security = lambda years: play.clamp(34.0 + max(1, years) * 15.0, 30.0, 92.0) * 0.1
        for scale in (0.85, 1.0, 1.15):
            def direct(canonical, save, player, team, years, source, scale=scale):
                raw = 50.0 + (61.3 + security(years) - 50.0) * scale
                return {"context_raw": raw, "context_score": round(play.clamp(raw, 0.0, 100.0), 1), "tilt_scale": scale}
            with mock.patch.object(play, "free_agency_offer_context_score", direct):
                derived = play.user_offer_contexts({}, {}, {}, {})
                for years in range(1, 6):
                    self.assertAlmostEqual(derived[years], direct({}, {}, {}, {}, years, "user")["context_score"], places=6)


if __name__ == "__main__":
    unittest.main()
