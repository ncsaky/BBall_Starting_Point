"""TEAM-FIT: a team's importance tiers decide who it re-signs in June and extends, and for how long."""
import unittest
from unittest.mock import patch

from nba_gm_data import save as sv


def league(tier, phase="entering"):
    return {"meta": {"season": "2026-27", "seed": 7}, "team_records": {"team_a": {"wins": 41, "losses": 41}},
            "team_plans": {"team_a": {"window_phase": phase, "core_ids": [], "importance_tiers": {"p1": tier}}},
            "player_season_stats": {}}


def player(age=26.0, minutes=20.0):
    return {"id": "p1", "team_id": "team_a", "age": age, "display_age": age, "minutes_projection": minutes}


NO_TIE = {"icon": False, "star": False, "loyal": False}


class RetentionTest(unittest.TestCase):
    def keep(self, tier, phase="entering", age=26.0, minutes=20.0, seed=7):
        with patch.object(sv, "franchise_tie", return_value=NO_TIE), \
                patch.object(sv, "human_controlled_team_ids", return_value=set()):
            return sv.should_ai_retain_expiring_player(league(tier, phase), player(age, minutes), "2026-27", seed)

    def test_core_and_rising_pieces_are_kept(self):
        for seed in range(20):
            self.assertTrue(self.keep("long_term_core", seed=seed))
            self.assertTrue(self.keep("rising", age=21.0, minutes=12.0, seed=seed))

    def test_core_for_now_is_kept_unless_a_rebuilding_team_and_31_or_older(self):
        self.assertTrue(self.keep("core_for_now", age=33.0))
        self.assertTrue(self.keep("core_for_now", phase="rebuilding", age=29.0))
        self.assertFalse(self.keep("core_for_now", phase="rebuilding", age=32.0))

    def test_replaceable_players_are_kept_less_often_than_useful_ones(self):
        useful = sum(self.keep("useful", seed=s) for s in range(400))
        replaceable = sum(self.keep("replaceable", seed=s) for s in range(400))
        self.assertLess(replaceable, useful * 0.7)
        self.assertGreater(replaceable, 0)

    def test_without_tiers_nothing_changes(self):
        with patch.object(sv, "TIER_RE_SIGNING", False):
            plain = [self.keep("long_term_core", seed=s) for s in range(50)]
        self.assertFalse(all(plain))       # the ordinary June chance again


class TermsTest(unittest.TestCase):
    def years(self, tier, age, minutes=26.0):
        with patch.object(sv, "per_game_stat", return_value=0.0):
            return sv.ai_re_signing_contract_terms(league(tier), player(age, minutes), "2027-28")["years"]

    def test_core_for_now_signs_short_and_young_core_signs_long(self):
        self.assertLessEqual(self.years("core_for_now", 28.0), sv.TIER_SHORT_DEAL_YEARS)
        self.assertGreaterEqual(self.years("rising", 22.0, minutes=14.0), sv.TIER_YOUNG_CORE_MIN_YEARS)
        self.assertEqual(self.years("useful", 28.0), 3)     # the ordinary rule (29 or younger, 24+ minutes)


class ExtensionTest(unittest.TestCase):
    def test_priority_follows_the_tier(self):
        candidate = {"projected_aav_millions": 12.0}

        def priority(tier):
            return sv.ai_extension_priority(league(tier), candidate, player(25.0, 24.0), "team_a", seed=7)
        self.assertGreater(priority("long_term_core"), priority("useful"))
        self.assertGreater(priority("useful"), priority("replaceable"))
        self.assertAlmostEqual(priority("long_term_core") - priority("useful"), sv.TIER_EXTENSION_BONUS["long_term_core"])


if __name__ == "__main__":
    unittest.main()
