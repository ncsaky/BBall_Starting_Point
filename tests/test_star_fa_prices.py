"""STAR-FA-PRICES: stars the contract model labels specialists, and regular starters, get the contract model's price on
the open market; an injured regular is priced at his healthy minutes (docs/agents/tasks/star-fa-prices.md)."""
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


class StarterPriceTests(unittest.TestCase):
    """Regular starters get the contract model's price on the open market, not minutes x $0.48M."""

    player = {"id": "s", "name": "Starter", "age": 25, "draft_year": 2021, "minutes_projection": 30}
    valuation = {"player_value": 77.0, "on_court_value": 63.0}

    def ask(self, tier, player=None, **kw):
        with patch.object(ca, "valuation_for_player", return_value=self.valuation), \
             patch("nba_gm_data.sim.player_feature_vector") as features, \
             patch.object(ca, "contract_role_tier", return_value=tier), \
             patch.object(ca, "contract_for_player", return_value={}):
            features.return_value.features = {}
            return ca.starter_market_ask_millions({}, player or self.player, "2027-28", **kw)

    def test_a_starter_gets_the_model_price_above_the_minutes_rule(self):
        ask = self.ask("starter")
        self.assertIsNotNone(ask)
        self.assertGreater(ask, 30 * 0.48 * 1.2)   # the minutes rule priced every 30-minute starter at $14.4M
        weaker = dict(self.valuation, player_value=55.0, on_court_value=55.0)
        with patch.object(ca, "valuation_for_player", return_value=weaker), \
             patch("nba_gm_data.sim.player_feature_vector") as features, \
             patch.object(ca, "contract_role_tier", return_value="starter"), \
             patch.object(ca, "contract_for_player", return_value={}):
            features.return_value.features = {}
            self.assertLess(ca.starter_market_ask_millions({}, self.player, "2027-28"), ask)   # priced by value

    def test_star_and_bench_tiers_are_left_to_their_own_rules(self):
        for tier in ("franchise_anchor", "high_end_starter", "rotation", "depth"):
            self.assertIsNone(self.ask(tier))
        self.assertIsNotNone(self.ask("elite_specialist", {**self.player, "minutes_projection": 16}))

    def test_the_open_market_price_uses_the_starter_price_with_the_minutes_rule_as_a_floor(self):
        with patch.object(ca, "star_market_ask_millions", return_value=None), \
             patch.object(ca, "starter_market_ask_millions", return_value=24.0):
            self.assertEqual(ca.open_market_price_millions({}, self.player, "2027-28"), 24.0)
        with patch.object(ca, "star_market_ask_millions", return_value=None), \
             patch.object(ca, "starter_market_ask_millions", return_value=9.0):
            self.assertEqual(ca.open_market_price_millions({}, self.player, "2027-28"), 14.4)

    def test_free_agency_asks_use_the_starter_price(self):
        from nba_gm_data import play
        saved = {"meta": {"season": "2027-28"}, "state": {"phase": "free_agency"}}
        with patch.object(ca, "star_market_ask_millions", return_value=None), \
             patch.object(ca, "starter_market_ask_millions", return_value=24.0), \
             patch.object(play, "display_minutes_projection", return_value=30.0):
            market = play.with_star_market_ask({}, saved, self.player, {})
        self.assertEqual(market["projected_aav_millions"], 24.0)
        self.assertEqual(market["ask_source"], "contract_market_starter")


class InjuredPlayerPriceTests(unittest.TestCase):
    """An injured regular is priced at his usual minutes, as trade values already read him."""

    def test_an_injured_starter_is_priced_at_his_healthy_minutes(self):
        hurt = {"id": "h", "minutes_projection": 0.0, "_trade_value_unavailable": True,
                "_trade_value_minutes_projection": 31.0}
        priced = ca.market_pricing_player(hurt, {"player_value": 70.0, "on_court_value": 62.0})
        self.assertEqual(priced["minutes_projection"], 31.0)
        self.assertEqual(hurt["minutes_projection"], 0.0)   # the league's own record is not changed

    def test_a_healthy_or_unknown_player_is_unchanged(self):
        healthy = {"id": "a", "minutes_projection": 22.0}
        self.assertIs(ca.market_pricing_player(healthy, {"player_value": 70.0}), healthy)
        bench = {"id": "b", "minutes_projection": 0.0, "_trade_value_unavailable": True,
                 "_trade_value_minutes_projection": 25.0}
        self.assertIs(ca.market_pricing_player(bench, {"player_value": 30.0, "on_court_value": 35.0}), bench)


class AITeamLimitTests(unittest.TestCase):
    """An AI team extends at his price only when that is within its own walk-away share of his market value."""

    def run_pass(self, team_share):
        from contextlib import ExitStack
        from nba_gm_data import save as sv
        player = {"id": "p1", "name": "Some Starter", "team_id": "team_a", "minutes_projection": 30, "age": 27}
        candidate = {"player_id": "p1", "team_id": "team_a", "eligible": True, "manual_review_required": False}
        canonical = {"players": [player], "teams": [{"id": "team_a", "abbrev": "AAA", "name": "Team A"}],
                     "extension_candidates": [candidate]}
        saved = {"meta": {"season": "2030-31", "user_team_id": "human"},
                 "ai_extension_volume": {"2030-31": {"rookie_scale": 0, "veteran": 0}}}

        def negotiate(context, player, team, *args):
            return {"accepted": False, "negotiation": {
                "team_walkaway": {"personality_multiplier": team_share},
                "offers": [{"annual_salary": 18_000_000, "years": 3, "team_id": team["id"], "start_season": "2031-32"}]},
                "decision": {}}

        with ExitStack() as stack:
            for name in ("with_extension_context", "with_contract_context"):
                stack.enter_context(patch.object(ca, name, side_effect=lambda context, *a: context))
            stack.enter_context(patch.object(ca, "extension_candidates_report", return_value={"candidates": [candidate]}))
            stack.enter_context(patch.object(ca, "negotiate_contract", side_effect=negotiate))
            stack.enter_context(patch.object(ca, "extension_price", return_value={
                "market_millions": 24.0, "price_millions": 22.8, "limit_millions": None, "waits_for_free_agency": False}))
            stack.enter_context(patch.object(ca, "merge_extension_offer_with_existing_contract", side_effect=lambda offer, _: offer))
            for name, value in (("ai_extension_priority", 90), ("ai_extension_due_date", "2030-10-01"),
                                ("ai_extension_team_pass_outlook", None), ("extension_offer_fits_hard_cap", True)):
                stack.enter_context(patch.object(sv, name, return_value=value))
            stack.enter_context(patch.object(sv, "ai_adjust_extension_offer_for_current_season",
                                             side_effect=lambda s, c, p, offer, priority: offer))
            stack.enter_context(patch.object(sv, "add_news"))
            stack.enter_context(patch.object(sv, "add_league_event"))
            result = sv.process_ai_extensions(canonical, saved, "2030-10-02", 17, prepared_active=True)
        return result, saved

    def test_a_willing_team_extends_at_his_price(self):
        result, saved = self.run_pass(1.0)
        self.assertEqual(result["applied_count"], 1)
        self.assertGreater(saved["contract_overrides"]["p1"]["annual_salary"], 18_000_000)   # his price, not the offer

    def test_a_team_whose_limit_is_below_his_price_passes(self):
        result, saved = self.run_pass(0.85)   # 0.85 x $24.0M = $20.4M, below his $22.8M price
        self.assertEqual(result["applied_count"], 0)
        self.assertNotIn("p1", saved.get("contract_overrides", {}))


if __name__ == "__main__":
    unittest.main()
