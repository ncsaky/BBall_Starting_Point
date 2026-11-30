"""STAR-FA-PRICES: a star the contract model labels a specialist still gets a star's price on the open market
(docs/agents/tasks/star-fa-prices.md)."""
import unittest
from unittest.mock import patch

from nba_gm_data import contract_ai as ca


class MarketPriceTierTests(unittest.TestCase):
    def test_a_two_way_star_is_priced_on_the_creator_ladder(self):
        star = {"minutes_projection": 33}
        value = {"player_value": 91.8, "on_court_value": 81.4}   # Tatum/Mobley-like: very good, not a high-usage creator
        self.assertEqual(ca.market_price_tier(star, value, "elite_specialist"), "all_star_core")
        good = {"player_value": 76.0, "on_court_value": 71.1}    # Derrick White-like starter
        self.assertEqual(ca.market_price_tier(star, good, "elite_specialist"), "high_end_starter")

    def test_a_bench_specialist_and_other_tiers_are_unchanged(self):
        bench = {"minutes_projection": 17}
        value = {"player_value": 91.8, "on_court_value": 81.4}
        self.assertEqual(ca.market_price_tier(bench, value, "elite_specialist"), "elite_specialist")
        for tier in ("franchise_anchor", "starter", "rotation", "depth", "legacy_star"):
            self.assertEqual(ca.market_price_tier({"minutes_projection": 33}, value, tier), tier)

    def test_star_ask_for_a_specialist_starter_is_a_star_price_not_the_minutes_rule(self):
        player = {"id": "s", "name": "Two-way star", "age": 28, "draft_year": 2017, "minutes_projection": 33}
        valuation = {"player_value": 91.8, "on_court_value": 81.4}
        with patch.object(ca, "valuation_for_player", return_value=valuation), \
             patch("nba_gm_data.sim.player_feature_vector") as features, \
             patch.object(ca, "contract_role_tier", return_value="elite_specialist"), \
             patch.object(ca, "contract_for_player", return_value={}):
            features.return_value.features = {"usage": 79, "shot_creation": 64, "scoring_usage": 67}
            ask = ca.star_market_ask_millions({}, player, "2027-28")
        self.assertIsNotNone(ask)               # was None, so his ask fell to 33 x $0.48M = $15.8M
        self.assertGreater(ask, 40.0)
        with patch.object(ca, "valuation_for_player", return_value=valuation), \
             patch("nba_gm_data.sim.player_feature_vector") as features, \
             patch.object(ca, "contract_role_tier", return_value="elite_specialist"):
            features.return_value.features = {}
            self.assertIsNone(ca.star_market_ask_millions({}, {**player, "minutes_projection": 16}, "2027-28"))


if __name__ == "__main__":
    unittest.main()
